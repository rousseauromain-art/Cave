// S7 : fonctions de base — quantité, bouteille par bouteille, rangement des spiritueux, annulation, profils distincts.
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/**', (r) => r.abort());
  await page.goto('./#/cave');
  await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const { ajouterBouteilles } = await import('/core/inventaire.js');
    const s = creerStore('cave');
    window.ids = {};
    window.ids.etagere = (await s.put('rangements', { nom: 'Étagère bar', type: 'etagere' })).id;
    window.ids.casier = (await s.put('rangements', { nom: 'Petit casier', type: 'casier', lignes: 2, colonnes: 2 })).id;
    window.ids.bar = (await s.put('rangements', { nom: 'Bar test', type: 'bar', lignes: 2, colonnes: 3 })).id;
    const w = await s.put('produits', { profil: 'spiritueux', nom: 'Whisky Test', style: 'malt', pays: 'SC' });
    await ajouterBouteilles(s, w.id, 2);
    window.ids.whisky = w.id;
    const v = await s.put('produits', { profil: 'vin', nom: 'Vin Test', style: 'rouge' });
    await ajouterBouteilles(s, v.id, 3, { rangement_id: window.ids.etagere });
    window.ids.vin = v.id;
  });
});

const id = (page, k) => page.evaluate((x) => window.ids[x], k);
const enCave = (page) => page.locator('.liste-bouteilles.en-cave > li');

test('S7-01 quantité : + ajoute dans le même rangement, − demande la raison, annulation', async ({ page }) => {
  await page.goto(`./#/fiche/${await id(page, 'vin')}`);
  await expect(page.locator('.compteur-stock')).toContainText('3 bouteilles');
  await page.getByRole('button', { name: 'Ajouter une bouteille' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('4 bouteilles');
  await expect(enCave(page).last()).toContainText('Étagère bar');
  await page.getByRole('button', { name: 'Retirer une bouteille' }).click();
  await page.getByRole('button', { name: 'Offerte' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('3 bouteilles');
  await expect(page.locator('.sorties summary')).toHaveText('1 bouteille(s) sortie(s)');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('4 bouteilles');
  await page.getByRole('button', { name: 'Retirer une bouteille' }).click();
  await page.getByRole('button', { name: 'Erreur de saisie' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('3 bouteilles');
  await expect(page.locator('.sorties')).toHaveCount(0);
});

test('S7-02 whisky rangé dans un rangement existant (groupé puis bouteille par bouteille)', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await page.goto(`./#/fiche/${await id(page, 'whisky')}`);
  await expect(enCave(page).first()).toContainText('Sans rangement');
  await page.getByLabel('Ranger les bouteilles sans rangement dans').selectOption({ label: 'Étagère bar' });
  await page.getByRole('button', { name: 'Ranger les 2' }).click();
  await expect(enCave(page)).toHaveText([/Étagère bar/, /Étagère bar/]);
  // Déplacer la 2e bouteille dans le bar (pas d'emplacement précis : le bar est une vue de l'inventaire)
  await page.getByRole('button', { name: /^Modifier la bouteille/ }).nth(1).click();
  const options = await page.locator('.editeur-bouteille').getByLabel(/^Rangement de la bouteille/).locator('option').allTextContents();
  expect(options).not.toContain('Petit casier'); // casier à vin non proposé pour un whisky
  await page.locator('.editeur-bouteille').getByLabel(/^Rangement de la bouteille/).selectOption({ label: 'Bar test' });
  await expect(page.locator('.editeur-bouteille select[aria-label="Emplacement"]')).toHaveCount(0);
  await page.locator('.editeur-bouteille').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(enCave(page).nth(1)).toContainText('Bar test');
  await expect(page.getByRole('link', { name: /Localiser la bouteille/ })).toHaveCount(2); // étagère et bar s'affichent en étagères côté spiritueux
  await page.goto(`./#/rangement/${await id(page, 'etagere')}`);
  await expect(page.locator('#vue')).toContainText('Whisky Test');
});

test('S7-03 bouteille par bouteille : état ouverte puis remise en stock depuis l’historique', async ({ page }) => {
  await page.goto(`./#/fiche/${await id(page, 'vin')}`);
  await page.getByRole('button', { name: /^Modifier la bouteille/ }).first().click();
  await page.locator('.editeur-bouteille').getByLabel('État').selectOption('bue');
  await page.locator('.editeur-bouteille').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(enCave(page)).toHaveCount(2);
  await page.locator('.sorties summary').click();
  await page.getByRole('button', { name: 'Remettre en stock' }).click();
  await expect(enCave(page)).toHaveCount(3);
});

test('S7-04 le défilement est conservé après une action sur la fiche', async ({ page }) => {
  await page.goto(`./#/fiche/${await id(page, 'vin')}`);
  await page.getByRole('button', { name: 'Ajouter une bouteille' }).scrollIntoViewIfNeeded();
  const avant = await page.evaluate(() => scrollY);
  await page.getByRole('button', { name: 'Ajouter une bouteille' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('4 bouteilles');
  expect(Math.abs((await page.evaluate(() => scrollY)) - avant)).toBeLessThan(40);
});

test('S7-05 profils distincts : sélecteur, onglet, couleurs, contenus séparés', async ({ page }) => {
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Vins', exact: true })).toBeVisible();
  await expect(page.locator('.tuile')).toHaveCount(1);
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await expect(page.locator('#titre')).toHaveText('Spiritueux');
  await expect(page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Spiritueux', exact: true })).toBeVisible();
  await expect(page.locator('.entete')).toHaveCSS('background-color', 'rgb(122, 69, 18)');
  await expect(page.locator('.tuile')).toHaveCount(1);
  await expect(page.locator('.tuile-nom')).toHaveText('Whisky Test');
  await expect(page.locator('[data-profil-choix="spiritueux"]')).toHaveAttribute('aria-checked', 'true');
});

test('S7-06 rangement : y ranger des bouteilles sans rangement, le renommer, suppression bloquée s’il n’est pas vide', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await page.goto(`./#/rangement/${await id(page, 'casier')}`);
  await page.locator('[data-carte="ranger-ici"] summary').click();
  await page.getByLabel(/Whisky Test/).check();
  await page.getByRole('button', { name: 'Ranger ici' }).click();
  await expect(page.locator('.case')).toHaveCount(2);
  await expect(page.locator('.emplacement.libre')).toHaveCount(2);
  await page.locator('[data-carte="modifier-rangement"] summary').click();
  await page.locator('[data-carte="modifier-rangement"] input[name="nom"]').fill('Casier whisky');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('#titre')).toHaveText('Casier whisky');
  await page.locator('[data-carte="modifier-rangement"] summary').click();
  await page.getByRole('button', { name: 'Supprimer ce rangement' }).click();
  await expect(page.locator('[data-carte="modifier-rangement"] .message')).toContainText('Videz d’abord le rangement (2 bouteille(s))');
});

test('S7-07 création d’un doublon : la fiche existante est proposée', async ({ page }) => {
  await page.goto('./#/produit/nouveau');
  await page.getByLabel('Nom *').fill('vin test');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('link', { name: 'ouvrir sa fiche pour ajouter des bouteilles' })).toBeVisible();
  await page.getByRole('link', { name: 'ouvrir sa fiche pour ajouter des bouteilles' }).click();
  await expect(page.locator('.compteur-stock')).toContainText('3 bouteilles');
});

test('S9-01 bar en lecture seule : étagères par pays, 6 par planche, nom et niveau, halo, autres regroupements', async ({ page }) => {
  await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const { ajouterBouteilles } = await import('/core/inventaire.js');
    const s = creerStore('cave');
    const bt = (await s.list('bouteilles')).filter((b) => b.produit_id === window.ids.whisky).sort((a, b) => a.numero - b.numero);
    await s.put('bouteilles', { ...bt[0], rangement_id: window.ids.bar, emplacement: 'R2-E1', etat: 'ouverte', niveau: 25 });
    await s.put('bouteilles', { ...bt[1], rangement_id: window.ids.bar });
    const j = await s.put('produits', { profil: 'spiritueux', nom: 'Nikka Test', style: 'blend', pays: 'JP', extra: { forme: 'ronde' } });
    await ajouterBouteilles(s, j.id, 1, { rangement_id: window.ids.bar });
    const b = await s.put('produits', { profil: 'spiritueux', nom: 'Breton Test', style: 'tourbe', pays: 'BZH' });
    await ajouterBouteilles(s, b.id, 7, { rangement_id: window.ids.bar });
  });
  await page.goto('./#/rangements');
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await expect(page.getByText('Petit casier')).toHaveCount(0); // rangement de la collection Vins
  await page.getByText('Bar test').click();
  // Pays : le plus fourni d'abord ; 7 bouteilles bretonnes = 2 planches de 6
  await expect(page.locator('.bar-entete strong')).toHaveText(['Bretagne', 'Écosse', 'Japon']);
  // S18 : rangées repliées en culs de bouteille, dépliées par leur titre
  await expect(page.locator('.bar-groupe.replie')).toHaveCount(3);
  await expect(page.locator('.bar-cul')).toHaveCount(10);
  await page.getByRole('button', { name: /^Bretagne/ }).click();
  await page.getByRole('button', { name: /^Écosse/ }).click();
  await page.getByRole('button', { name: /^Japon/ }).click();
  await expect(page.locator('.bar-groupe').first().locator('.bar-planche-rang')).toHaveCount(2);
  await expect(page.locator('.bar-planche-rang').first().locator('.bar-place')).toHaveCount(6);
  await expect(page.getByRole('button', { name: /Whisky Test, reste ¼/ })).toBeVisible();
  await expect(page.locator('.bar-groupe').nth(1).locator('.bar-nom')).toHaveText(['Whisky Test', 'Whisky Test']);
  await expect(page.locator('.bar-groupe').nth(1).locator('.bar-niveau')).toHaveText(['¼', 'Pleine']); // triées par n° (S18)
  // La forme choisie dans la fiche est dessinée
  const formeNikka = await page.evaluate(async () => (await import('/core/ui/etagere.js')).FORMES.ronde.contour);
  await expect(page.locator(`.bar-groupe:nth-child(3) path[d="${formeNikka}"]`).first()).toBeAttached();
  // Recherche et sélection
  await page.getByLabel('Chercher un vin dans ce rangement').fill('whisky');
  await expect(page.locator('.bar-halo')).toHaveCount(2);
  await page.getByRole('button', { name: /reste ¼/ }).click();
  await expect(page.locator('.bar-halo')).toHaveCount(1);
  await expect(page.locator('.bouteille-choisie')).toContainText('Écosse · reste ¼ · ≈ 4 verres');
  // Autres regroupements
  await page.getByRole('button', { name: 'Niveau', exact: true }).click();
  await expect(page.locator('.bar-entete strong')).toHaveText(['Entamées', 'Pleines']);
  await page.getByRole('button', { name: 'Catégorie', exact: true }).click();
  await expect(page.locator('.bar-entete strong')).toHaveCount(3);
});

test('S9-06 placard côté spiritueux : étagères par défaut (spiritueux seuls), bascule vers la liste', async ({ page }) => {
  await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const s = creerStore('cave');
    for (const b of (await s.list('bouteilles')).filter((x) => x.produit_id === window.ids.whisky)) await s.put('bouteilles', { ...b, rangement_id: window.ids.etagere });
  });
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await page.goto(`./#/rangement/${await id(page, 'etagere')}`);
  await expect(page.locator('.bar-entete strong')).toHaveText(['Écosse']);
  await page.getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(page.locator('.liste-simple')).toContainText('Whisky Test');
  await page.getByRole('button', { name: 'Étagères', exact: true }).click();
  await expect(page.locator('.bar')).toBeVisible();
  await expect(page.getByText('+ 3 bouteilles de vin ici (voir la liste ou passez en Vins).')).toBeVisible();
});

test('S9-02 forme de la bouteille choisie dans la fiche (création et modification)', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await page.goto(`./#/produit/${await id(page, 'whisky')}/modifier`);
  await expect(page.locator('.formes button[aria-pressed="true"]')).toHaveText('Haute');
  await page.locator('.formes button[data-forme="carafe"]').click();
  await expect(page.locator('.formes button[aria-pressed="true"]')).toHaveText('Carafe');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/fiche\//);
  const forme = await page.evaluate(async (x) => (await (await import('/core/store.js')).creerStore('cave').get('produits', x)).extra.forme, await id(page, 'whisky'));
  expect(forme).toBe('carafe');
  await page.goto('./#/produit/nouveau');
  await expect(page.locator('.formes button')).toHaveCount(6);
});

test('S8-02 création d\u2019un rangement : types et collection selon le profil', async ({ page }) => {
  await page.goto('./#/rangements');
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await expect(page.locator('select[name="type"]')).toHaveValue('bar');
  const types = await page.locator('select[name="type"] option').allTextContents();
  expect(types).toContain('Bar');
  expect(types).not.toContain('Casier Montrouge (connecté)');
  await expect(page.locator('select[name="profil"]')).toHaveValue('spiritueux');
  await expect(page.locator('input[name="lignes"]')).toBeHidden(); // le bar n'a pas de grille
  await page.getByLabel('Nom').fill('Vitrine salon');
  await page.locator('select[name="type"]').selectOption('vitrine');
  await page.getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByText('Vitrine salon')).toBeVisible();
  await page.locator('[data-profil-choix="vin"]').click();
  await expect(page.getByText('Vitrine salon')).toHaveCount(0);
});

test('S10-01 dégustation d’un whisky : visible dans la fiche, supprimable (fiche et historique)', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click();
  const w = await id(page, 'whisky');
  for (const [note, mot] of [[4, 'Tourbé'], [2, 'Iodé']]) {
    await page.goto(`./#/mesure?produit=${w}`);
    await page.getByRole('radio', { name: `${note} sur 5` }).click();
    await page.getByLabel('Ajouter un mot-clé').fill(mot);
    await page.getByLabel('Ajouter un mot-clé').press('Enter');
    await page.getByLabel('Commentaire').fill(`Essai ${mot}`);
    await page.getByRole('button', { name: 'Enregistrer la dégustation' }).click();
    await expect(page).toHaveURL(/#\/fiche\//);
  }
  await page.locator('[data-section="profil"]').evaluate((d) => { d.open = true; });
  await expect(page.locator('.dans-fiche .item-degustation')).toHaveCount(2);
  await expect(page.locator('.dans-fiche')).toContainText('Essai Tourbé');
  // Suppression en deux touches ; la note du whisky revient à la dégustation restante
  const btn = page.locator('.dans-fiche .bouton-supprimer').first();
  await btn.click();
  await expect(btn).toHaveText('Supprimer ?');
  await btn.click();
  await expect(page.locator('.dans-fiche .item-degustation')).toHaveCount(1);
  const note = await page.evaluate(async (x) => (await (await import('/core/store.js')).creerStore('cave').get('produits', x)).note, w);
  expect(note).toBe(4);
  // Depuis l'écran Dégustations
  await page.goto('./#/degustations');
  await expect(page.locator('.historique .item-degustation')).toHaveCount(1);
  await page.locator('.historique .bouton-supprimer').click();
  await page.locator('.historique .bouton-supprimer').click();
  await expect(page.locator('.historique .item-degustation')).toHaveCount(0);
});

test('S10-02 catégories : Brut de fût intégré, catégorie personnelle créée et réutilisée, filtre', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click();
  await page.goto(`./#/produit/${await id(page, 'whisky')}/modifier`);
  await page.locator('select[name="style"]').selectOption({ label: 'Brut de fût (cask strength)' });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/fiche\//);
  await page.goto('./#/produit/nouveau');
  await page.locator('input[name="nom"]').fill('Finition Test');
  await page.locator('select[name="style"]').selectOption('__nouvelle');
  await expect(page.locator('.nouvelle-categorie')).toBeVisible();
  await page.locator('input[name="style_titre"]').fill('Finition vin');
  await page.getByLabel('Couleur 3').check();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/fiche\//);
  await page.goto('./#/produit/nouveau');
  await expect(page.locator('select[name="style"] option', { hasText: 'Finition vin' })).toHaveCount(1);
  await page.goto('./#/cave');
  await page.getByRole('button', { name: 'Brut de fût', exact: true }).click();
  await expect(page.locator('.matrice')).toContainText('Whisky Test');
  await page.getByRole('button', { name: 'Finition vin', exact: true }).click();
  await expect(page.locator('.matrice')).toContainText('Finition Test');
});

test('S14-02 cépages en mots-clés : puces sur la fiche, filtre de la cave, saisie normalisée', async ({ page }) => {
  await page.goto(`./#/produit/${await id(page, 'vin')}/modifier`);
  await page.getByLabel('Cépages').fill('grenache 60%, syrah 40%');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/fiche\//);
  await expect(page.locator('.cepages-barre a')).toHaveText(['Grenache 60 %', 'Syrah 40 %']);
  await page.locator('.cepages-barre a').first().click();
  await expect(page).toHaveURL(/#\/cave\?cepage=Grenache/);
  await expect(page.locator('.cepages-cave .puce-mot[aria-pressed="true"]')).toHaveText('Grenache · 1');
  await expect(page.locator('.matrice [role="listitem"]')).toHaveCount(1);
  await page.locator('.cepages-cave .puce-mot[aria-pressed="true"]').click();
  await expect(page.locator('.cepages-cave .puce-mot[aria-pressed="true"]')).toHaveCount(0);
  await page.getByPlaceholder(/cépage/).fill('syrah');
  await expect(page.locator('.matrice [role="listitem"]')).toHaveCount(1);
});

test('S16-01 étagères des vins : forme selon la région, regroupement par région, couleur, apogée', async ({ page }) => {
  const formes = await page.evaluate(async () => {
    const { formeDe } = await import('/core/ui/etagere.js');
    return [
      formeDe({ profil: 'vin', region: 'Bordeaux' }), formeDe({ profil: 'vin', appellation: 'Pommard' }),
      formeDe({ profil: 'vin', appellation: 'Grignan-les-Adhémar', apogee: { source: "Table d'apogée Caveasy : France > Rhône > Grignan-les-Adhémar" } }),
      formeDe({ profil: 'vin', style: 'champagne' }), formeDe({ profil: 'vin', appellation: 'Crémant de Loire' }),
      formeDe({ profil: 'vin', region: 'Alsace' }), formeDe({ profil: 'vin', region: 'Bourgogne', extra: { forme: 'champenoise' } }), formeDe({ profil: 'vin', extra: { forme: 'haute' } })
    ];
  });
  expect(formes).toEqual(['bordelaise', 'bourguignonne', 'rhodanienne', 'champenoise', 'champenoise', 'bordelaise', 'champenoise', 'bordelaise']);
  await page.goto(`./#/rangement/${await id(page, 'etagere')}`);
  await expect(page.locator('.bar .bar-cul')).not.toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Région', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Couleur', exact: true }).click();
  await expect(page.locator('.bar-entete strong').first()).not.toBeEmpty();
  await page.getByRole('button', { name: 'Apogée', exact: true }).click();
  await expect(page.locator('.bar-groupe')).not.toHaveCount(0);
  await page.goto(`./#/produit/${await id(page, 'vin')}/modifier`);
  await expect(page.locator('.formes button')).toHaveText(['Bordeaux', 'Bourgogne', 'Côtes du Rhône', 'Champagne']);
});

test('S17-01 fiche : synthèse (identité, cépages, quand, comment, profil, accords), rangement en section', async ({ page }) => {
  const pid = await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const { ajouterBouteilles } = await import('/core/inventaire.js');
    const s = creerStore('cave');
    const p = await s.put('produits', { profil: 'vin', nom: 'Rabassière', millesime: 2024, style: 'rouge', appellation: 'Grignan-les-Adhémar', region: 'Rhône', pays: 'FR', degre: 14, cepages: 'Grenache 60 %, Syrah 40 %', commentaire: 'Accords : truffe du Tricastin, viandes grillées.' });
    await ajouterBouteilles(s, p.id, 2, { rangement_id: window.ids.etagere });
    return p.id;
  });
  await page.goto(`./#/fiche/${pid}`);
  const id = page.locator('.identite');
  await expect(id.locator('h2')).toHaveText('Rabassière 2024');
  await expect(id.locator('.ruban')).toContainText('14 %');
  await expect(id.locator('.ruban')).toContainText('75 cl');
  await expect(page.locator('.cepages-barre a')).toHaveText(['Grenache 60 %', 'Syrah 40 %']);
  await expect(page.locator('.reponse.quand strong')).not.toHaveText('À compléter');
  await expect(page.locator('.reponse.quand .frise i')).toHaveCount(1);
  await expect(page.locator('.reponse.comment strong')).toContainText(/Aérer|Sans aération/);
  await expect(page.locator('.reponse.profil')).toContainText('À mesurer');
  await expect(page.locator('.reponse.profil a.mesurer')).toHaveAttribute('href', `#/mesure?produit=${pid}`);
  await expect(page.locator('.accords')).toContainText('truffe du Tricastin');
  await expect(page.locator('[data-section="stock"] .section-resume')).toContainText('n° ');
  await page.evaluate(() => localStorage.removeItem('cave.sections_ouvertes'));
  await page.reload();
  await expect(page.locator('details.section[open]')).toHaveCount(0); // repliées par défaut
  await expect(page.locator('.fiche-photo')).toHaveAttribute('data-vt', `b-${pid}`);
});

test('S17-02 vignettes : état d’un coup d’œil, transition vers la fiche', async ({ page }) => {
  await page.locator('[data-profil-choix="spiritueux"]').click().catch(() => {});
  const wid = await id(page, 'whisky');
  await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const s = creerStore('cave');
    const b = (await s.list('bouteilles')).find((x) => x.produit_id === window.ids.whisky);
    await s.put('bouteilles', { ...b, etat: 'ouverte', niveau: 50 });
  });
  await page.reload();
  const tuile = page.locator(`.tuile[data-produit="${wid}"]`);
  await expect(tuile.locator('.etat-tuile')).toHaveText('Reste ½');
  await tuile.click();
  await expect(page).toHaveURL(/#\/fiche\//);
  await expect(page.locator('.reponse.reste strong')).toHaveText('½ bouteille');
});

test('S17-03 page d’entrée : premier lancement, choix du monde retenu, retour par les réglages', async ({ page }) => {
  await page.evaluate(() => localStorage.removeItem('cave.entree_faite'));
  await page.goto('./');
  await expect(page).toHaveURL(/#\/entree/);
  await expect(page.locator('.porte')).toHaveCount(2);
  await expect(page.locator('#nav')).toBeHidden();
  await expect(page.locator('.porte-spiritueux .porte-compte')).toContainText('bouteille');
  await page.locator('.porte-spiritueux').click();
  await expect(page).toHaveURL(/#\/cave/);
  await expect(page.locator('html')).toHaveAttribute('data-profil', 'spiritueux');
  await page.goto('./');
  await expect(page).not.toHaveURL(/#\/entree/);
  await page.goto('./#/reglages');
  await page.getByRole('link', { name: 'Revoir la page d’entrée' }).click();
  await expect(page.locator('.porte')).toHaveCount(2);
});

test('S18-01 rangement : régions regroupées, culs de bouteille, bouteille choisie en haut, rangée dépliée', async ({ page }) => {
  const ids = await page.evaluate(async () => {
    const { creerStore } = await import('/core/store.js');
    const { ajouterBouteilles } = await import('/core/inventaire.js');
    const s = creerStore('cave');
    const r = await s.put('rangements', { nom: 'Placard entrée', type: 'placard', profil: 'vin' });
    const a = await s.put('produits', { profil: 'vin', nom: 'Rabassière', style: 'rouge', millesime: 2024, appellation: 'Grignan-les-Adhémar', pays: 'FR' });
    const b = await s.put('produits', { profil: 'vin', nom: 'Côtes du Rhône Guigal', style: 'rouge', millesime: 2021, appellation: 'Côtes du Rhône', pays: 'FR' });
    const c = await s.put('produits', { profil: 'vin', nom: 'Le Dahu', style: 'blanc', millesime: 2023, region: 'Haut de Brems', pays: 'FR' });
    const [x] = await ajouterBouteilles(s, a.id, 1, { rangement_id: r.id });
    await ajouterBouteilles(s, b.id, 2, { rangement_id: r.id });
    await ajouterBouteilles(s, c.id, 3, { rangement_id: r.id });
    return { r: r.id, numero: x.numero };
  });
  await page.goto(`./#/rangement/${ids.r}`);
  // Rhône réunit Grignan-les-Adhémar et Côtes du Rhône ; la région inconnue est signalée
  await expect(page.locator('.bar-entete strong')).toHaveText(['Rhône', 'Haut de Brems']);
  await expect(page.locator('.bar-sous').first()).toContainText('Côtes du Rhône');
  await expect(page.locator('.bar-sous.inconnue')).toContainText('Région non reconnue');
  // Tout replié : culs de bouteille avec trait de phase ; panneau du haut = composition
  await expect(page.locator('.bar-cul')).toHaveCount(6);
  await expect(page.locator('.bar-place:not(.vide)')).toHaveCount(0);
  await expect(page.locator('.panneau-choix')).toContainText('6 bouteilles');
  await expect(page.locator('.panneau-choix .composition')).toBeVisible();
  // Choisir un cul : la rangée se déplie, la bouteille monte dans le panneau (avant les étagères)
  await page.getByRole('button', { name: new RegExp(`^Bouteille ${ids.numero}, Rabassière 2024`) }).click();
  await expect(page.locator('.bar-groupe').first()).not.toHaveClass(/replie/);
  await expect(page.locator('.bar-place.choisie')).toHaveCount(1);
  await expect(page.locator('.bouteille-choisie')).toContainText(`N° ${ids.numero} · Rhône`);
  await expect(page.locator('.bouteille-choisie')).toContainText('Rabassière 2024');
  await expect(page.locator('.bouteille-choisie .etat-choix')).toContainText('1 ici');
  const ordre = await page.evaluate(() => { const p = document.querySelector('.panneau-choix'), b = document.querySelector('.bar'); return !!(p.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
  expect(ordre).toBe(true);
  await expect(page.locator('.panneau-choix')).toHaveCSS('position', 'sticky');
  // Fermer : la rangée reste dépliée ; le titre la replie
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(page.locator('.panneau-choix')).toContainText('6 bouteilles');
  await page.locator('button.bar-entete', { hasText: 'Rhône' }).click();
  await expect(page.locator('.bar-groupe.replie')).toHaveCount(2);
  // Arriver avec une bouteille (Localiser, Ce soir) : sa rangée est dépliée, elle est choisie
  await page.goto(`./#/rangements`);
  await page.goto(`./#/rangement/${ids.r}?b=${ids.numero}`);
  await expect(page.locator('.bar-place.choisie')).toHaveCount(1);
  await expect(page.locator('.bar-groupe.replie')).toHaveCount(1);
  // Ouvrir la fiche
  await page.getByRole('link', { name: 'Ouvrir la fiche' }).click();
  await expect(page).toHaveURL(/#\/fiche\//);
});

test('S18-02 famille de région lue dans la table d’apogée', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { familleRegion, chargerTable } = await import('/core/apogee.js');
    const t = await chargerTable();
    return [
      familleRegion({ apogee: { source: "Table d'apogée Caveasy : France > Rhône > Grignan-les-Adhémar" } }, t)?.nom,
      familleRegion({ apogee: { source: 'Médiane des appellations France > Bourgogne (40)' } }, t)?.nom,
      familleRegion({ appellation: 'Pauillac' }, t)?.nom, familleRegion({ region: 'Rhône' }, t)?.nom,
      familleRegion({ region: 'Haut de Brems' }, t)
    ];
  });
  expect(r).toEqual(['Rhône', 'Bourgogne', 'Bordeaux', 'Rhône', null]);
});
