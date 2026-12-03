// Rangements : placards, étagères, casiers. Vue en grille (culs de bouteille) avec recherche et halo jaune.
import { remplacer } from '../../core/ui/dom.js';
import { ICONES } from '../../core/ui/icones.js';
import { inventaire, aGrille, emplacementsGrille, emplacementsLibres, EN_CAVE, libelleNiveau, versesRestants, nomComplet } from '../../core/inventaire.js';
import { CONSEILS_PHASE } from '../../core/apogee.js';
import { transition, nommerVT } from '../../core/ui/transition.js';
import { STYLES } from '../../data/styles.js';
import { emplacement, drapeau, pastille } from '../../core/ui/badges.js';
import { DRAPEAUX } from '../../data/drapeaux.js';
import { TYPES, COLLECTIONS, typesPour, collectionDe, visibleDans, libelleEmplacement, vueDe } from '../../core/rangements.js';
import { dessinerBar, silhouette, formeDe } from '../../core/ui/etagere.js';
const STYLE_INCONNU = { titre: 'Non précisé', fond: 'var(--c-bord-fort)', texte: 'var(--c-texte)' };

async function contenu(store) {
  const [rangements, bouteilles] = await Promise.all([store.list('rangements'), store.list('bouteilles')]);
  const produits = new Map([...(await inventaire(store, 'vin')), ...(await inventaire(store, 'spiritueux'))].map((p) => [p.id, p]));
  const enCave = bouteilles.filter((b) => EN_CAVE.includes(b.etat));
  return { rangements, enCave, produits };
}

async function ecranListe(core, el) {
  const { h } = core;
  const profil = core.profilCourant();
  const { rangements: tous, enCave, produits } = await contenu(core.store);
  const rangements = tous.filter((r) => visibleDans(r, profil));
  const duProfil = (b) => produits.get(b.produit_id)?.profil === profil;
  const sans = enCave.filter((b) => !b.rangement_id && duProfil(b)).length;
  const message = h('p', { class: 'message', role: 'alert' });
  const type = h('select', { name: 'type' }, typesPour(profil).map(([k, t]) => h('option', { value: k }, t.titre)));
  const collection = h('select', { name: 'profil' }, Object.entries(COLLECTIONS).map(([k, t]) => h('option', { value: k, selected: k === profil }, t)));
  const libLignes = h('span', { class: 'libelle' }), libColonnes = h('span', { class: 'libelle' });
  const lignes = h('input', { name: 'lignes', type: 'number', min: '1', max: '30' });
  const colonnes = h('input', { name: 'colonnes', type: 'number', min: '1', max: '30' });
  const dims = h('div', { class: 'deux dimensions', hidden: true },
    h('label', { class: 'champ' }, libLignes, lignes), h('label', { class: 'champ' }, libColonnes, colonnes));
  const majType = () => {
    const t = TYPES[type.value];
    dims.hidden = !t.grille;
    libLignes.textContent = 'Rangées';
    libColonnes.textContent = 'Emplacements par rangée';
    lignes.value = '8'; colonnes.value = '6';
    if (t.collection !== 'mixte') collection.value = t.collection;
  };
  type.addEventListener('change', majType);
  if (profil === 'spiritueux') type.value = 'bar';
  majType();

  const form = h('form', { class: 'carte formulaire' },
    h('h2', {}, 'Nouveau rangement'),
    h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Nom'), h('input', { name: 'nom', required: true, placeholder: 'Placard du salon' })),
    h('div', { class: 'deux' },
      h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Type'), type),
      h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Collection'), collection)),
    h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Lieu'), h('input', { name: 'lieu', placeholder: 'Rennes' })),
    dims, message,
    h('button', { type: 'submit', class: 'bouton principal' }, 'Créer'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (!d.nom.trim()) { message.textContent = 'Donnez un nom au rangement.'; return; }
    const grille = !!TYPES[d.type].grille;
    await core.store.put('rangements', {
      nom: d.nom.trim(), type: d.type, profil: d.profil, lieu: d.lieu.trim() || null,
      lignes: grille ? Number(d.lignes) : null, colonnes: grille ? Number(d.colonnes) : null
    });
    core.aller('/rangements');
  });

  el.append(
    h('div', { class: 'bandeau' }, core.selecteurProfil()),
    h('ul', { class: 'liste-rangements' },
      rangements.map((r) => {
        const n = enCave.filter((b) => b.rangement_id === r.id && duProfil(b)).length;
        return h('li', {}, h('a', { href: `#/rangement/${r.id}`, class: 'carte rangement' },
          h('span', { class: 'rangement-nom' }, r.nom),
          h('span', { class: 'discret' }, [TYPES[r.type]?.titre, collectionDe(r) === 'mixte' ? 'mixte' : null, r.lieu, aGrille(r) ? `${n} / ${r.lignes * r.colonnes}` : `${n} bouteille${n > 1 ? 's' : ''}`].filter(Boolean).join(' · '))));
      }),
      sans ? h('li', {}, h('div', { class: 'carte rangement' }, h('span', { class: 'rangement-nom' }, 'Sans rangement'), h('span', { class: 'discret' }, `${sans} bouteille${sans > 1 ? 's' : ''}`))) : null),
    form);
}

// Regroupements des étagères : spiritueux par pays, catégorie ou niveau ; vins par région, couleur ou apogée.
const parNombre = (a, b) => b.places.length - a.places.length;
const REGROUPEMENTS_VIN = {
  // Famille de région (Rhône réunit Côtes du Rhône et Grignan-les-Adhémar) ; une région saisie mais inconnue est signalée.
  region: {
    titre: 'Région', ordre: parNombre,
    cle: (b, p) => (p?.famille ? [`f:${sansAccents(p.famille.nom)}`, p.famille.nom, p.pays ? drapeau(p.pays, 22) : null]
      : p?.region || p?.appellation ? [sansAccents(p.region || p.appellation), p.region || p.appellation, p.pays ? drapeau(p.pays, 22) : null, true]
        : p?.pays ? [p.pays, DRAPEAUX[p.pays]?.nom || p.pays, drapeau(p.pays, 22)] : ['?', 'Région inconnue', null])
  },
  couleur: { titre: 'Couleur', cle: (b, p) => (p?.style ? [p.style, p.styleInfo?.titre || p.style, pastille(p.styleInfo)] : ['?', 'Couleur non précisée', null]), ordre: parNombre },
  apogee: { titre: 'Apogée', cle: (b, p) => (p?.phase ? [{ declin: 'a', apogee: 'b', jeunesse: 'c' }[p.phase], { declin: 'À boire vite (déclin)', apogee: 'À leur apogée', jeunesse: 'À attendre (jeunesse)' }[p.phase], null] : ['?', 'Apogée inconnue', null]), ordre: () => 0 }
};
const sansAccents = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const REGROUPEMENTS = {
  pays: { titre: 'Pays', cle: (b, p) => (p?.pays ? [p.pays, DRAPEAUX[p.pays]?.nom || p.pays, drapeau(p.pays, 22)] : ['?', 'Origine inconnue', null]), ordre: (a, b) => b.places.length - a.places.length },
  categorie: { titre: 'Catégorie', cle: (b, p) => (p?.style ? [p.style, p.styleInfo?.titre || p.style, pastille(p.styleInfo)] : ['?', 'Non précisée', null]), ordre: (a, b) => b.places.length - a.places.length },
  niveau: { titre: 'Niveau', cle: (b) => (b.etat === 'ouverte' ? ['a', 'Entamées', null] : ['b', 'Pleines', null]), ordre: (a, b) => a.titre.localeCompare(b.titre) }
};
const triBar = { spiritueux: 'pays', vin: 'region' };
const vuesChoisies = new Map();
const depliesParRangement = new Map(); // rangées dépliées, par rangement (pour la session)

const normaliser = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function ecranDetail(core, el, { id }) {
  const { h } = core;
  const { rangements, enCave, produits } = await contenu(core.store);
  const r = rangements.find((x) => x.id === id);
  if (!r) { el.append(h('p', {}, 'Rangement introuvable.')); return; }
  core.titre(r.nom);
  const ici = enCave.filter((b) => b.rangement_id === r.id);
  // Sans grille, on peut passer des étagères illustrées à la liste (choix retenu pour la session).
  const vueParDefaut = vueDe(r, core.profilCourant());
  const vue = () => (vueParDefaut === 'casier' ? 'casier' : vuesChoisies.get(r.id) || vueParDefaut);
  const cible = Number(core.requete().b) || null;
  let recherche = '';
  let choisi = cible;

  const styleDe = (b) => produits.get(b.produit_id)?.styleInfo || STYLE_INCONNU;
  const nomDe = (b) => produits.get(b.produit_id)?.nom || 'Inconnu';
  const correspond = (b) => (choisi ? b.numero === choisi : recherche && normaliser(nomDe(b)).includes(normaliser(recherche)));

  const zone = h('div');
  const panneau = h('div', { class: 'panneau-choix' });
  if (!depliesParRangement.has(r.id)) depliesParRangement.set(r.id, new Set());
  const deplies = depliesParRangement.get(r.id);
  let groupesAffiches = [];
  const groupeDe = (b) => groupesAffiches.find((g) => g.places.some((pl) => pl.bouteille === b));
  // Une rangée est dépliée à la main, ou parce qu'on y regarde une bouteille (choisie ou trouvée).
  const ouvert = (g) => deplies.has(g.cle) || g.places.some((pl) => pl.bouteille.numero === choisi) || (!!recherche && g.places.some((pl) => pl.trouve));
  const sel = (g, n) => zone.querySelector(`[data-groupe="${CSS.escape(g.cle)}"]${n === undefined ? '' : ` [data-numero="${n}"]`}`);
  // Noms de transition : les bouteilles de la rangée gardent leur place (cul → bouteille debout), la choisie monte au panneau.
  const nommerRangee = (g, sauf) => (etape) => {
    sel(g)?.querySelectorAll('[data-numero]').forEach((e) => { if (Number(e.dataset.numero) !== sauf) nommerVT(e, `n${e.dataset.numero}`); });
    if (sauf === undefined) return;
    if (etape === 'avant') nommerVT(sel(g, sauf), 'choisie');
    else nommerVT(panneau.querySelector('.dessin'), 'choisie');
  };

  function dessiner() {
    const trouves = ici.filter(correspond);
    const bascule = vueParDefaut === 'casier' ? null : h('div', { class: 'segments', role: 'group', 'aria-label': 'Affichage' },
      [['bar', 'Étagères'], ['liste', 'Liste']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(vue() === k), onclick: () => { vuesChoisies.set(r.id, k); dessiner(); } }, t)));
    groupesAffiches = [];
    if (vue() === 'bar') {
      const groupes = new Map();
      // Les étagères dessinent le profil affiché ; l'autre profil d'un rangement mixte reste dans la liste.
      const profilVue = core.profilCourant();
      const regroupements = profilVue === 'vin' ? REGROUPEMENTS_VIN : REGROUPEMENTS;
      const tri = regroupements[triBar[profilVue]] ? triBar[profilVue] : Object.keys(regroupements)[0];
      const dessinees = ici.filter((b) => produits.get(b.produit_id)?.profil === profilVue);
      const autres = ici.length - dessinees.length;
      for (const b of dessinees) {
        const p = produits.get(b.produit_id);
        const [cle, titre, entete, inconnue] = regroupements[tri].cle(b, p);
        if (!groupes.has(cle)) groupes.set(cle, { cle, titre, entete, inconnue: !!inconnue, places: [] });
        groupes.get(cle).places.push({ bouteille: b, produit: p, trouve: !!correspond(b) });
      }
      groupesAffiches = [...groupes.entries()].sort(([ka, a], [kb, b]) => (ka === '?') - (kb === '?') || a.inconnue - b.inconnue || regroupements[tri].ordre(a, b) || (tri === 'apogee' ? ka.localeCompare(kb) : a.titre.localeCompare(b.titre)))
        .map(([, g]) => {
          const saisies = [...new Set(g.places.map((pl) => pl.produit?.appellation || pl.produit?.region).filter((x) => x && x !== g.titre))];
          const sous = tri === 'region' && profilVue === 'vin' ? (g.inconnue ? 'Région non reconnue · à corriger dans la fiche' : saisies.join(' · ')) : '';
          return { ...g, sous, resume: `${g.places.length} bouteille${g.places.length > 1 ? 's' : ''}`, places: g.places.sort((x, y) => (x.produit?.nom || '').localeCompare(y.produit?.nom || '') || (x.bouteille.numero ?? 0) - (y.bouteille.numero ?? 0)) };
        });
      const commandes = h('div', { class: 'commandes-rangement' }, bascule,
        h('div', { class: 'segments', role: 'group', 'aria-label': 'Ranger par' },
          Object.entries(regroupements).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === tri), onclick: () => { triBar[profilVue] = k; dessiner(); } }, t.titre))));
      remplacer(zone, commandes,
        h('div', { class: 'carte bar-carte' }, groupesAffiches.length ? dessinerBar(groupesAffiches, {
          choisi, ouvert,
          surChoix: (pl, g) => {
            const n = pl.bouteille.numero;
            transition(() => { choisi = n; recherche = ''; champ.value = ''; deplies.add(g.cle); dessiner(); }, nommerRangee(g, n));
          },
          surDeplier: (g) => {
            transition(() => { if (ouvert(g)) { deplies.delete(g.cle); if (g.places.some((pl) => pl.bouteille.numero === choisi)) choisi = null; } else deplies.add(g.cle); dessiner(); }, nommerRangee(g));
          }
        }) : h('p', { class: 'discret' }, 'Aucune bouteille ici : rangez-en depuis leur fiche ou ci-dessous.')),
        autres ? h('p', { class: 'discret autres-profil' }, `+ ${autres} bouteille${autres > 1 ? 's' : ''} de ${profilVue === 'vin' ? 'spiritueux' : 'vin'} ici (voir la liste ou passez en ${profilVue === 'vin' ? 'Spiritueux' : 'Vins'}).`) : null);
    } else if (aGrille(r)) {
      const parEmplacement = new Map(ici.map((b) => [b.emplacement, b]));
      const rangs = [];
      for (let ligne = r.lignes; ligne >= 1; ligne--) {
        const cases = [];
        for (let e = 1; e <= r.colonnes; e++) {
          const b = parEmplacement.get(`R${ligne}-E${e}`);
          if (!b) { cases.push(h('span', { class: 'emplacement libre', role: 'img', 'aria-label': `R${ligne}-E${e} libre` })); continue; }
          const rond = emplacement(b.numero, styleDe(b), { trouve: correspond(b) });
          cases.push(h('button', {
            type: 'button', class: 'case', 'aria-label': `Bouteille ${b.numero}, ${nomDe(b)}, R${ligne}-E${e}`,
            onclick: () => { choisi = b.numero; recherche = ''; champ.value = ''; dessiner(); }
          }, rond));
        }
        rangs.push(h('div', { class: 'rangee' }, h('span', { class: 'rangee-nom' }, `R${ligne}`), cases));
      }
      const horsGrille = ici.filter((b) => !emplacementsGrille(r).includes(b.emplacement));
      core.ajouter(core.vider(zone), [
        h('div', { class: 'carte grille-casier' }, h('div', { class: 'grille-titre' }, h('strong', {}, 'Vue de face'), h('span', { class: 'discret' }, 'Culs de bouteille · touchez pour identifier')), rangs),
        horsGrille.length ? h('p', { class: 'discret' }, `${horsGrille.length} bouteille(s) sans emplacement précis.`) : null]);
    } else {
      const lignes = [...new Set(ici.map((b) => b.produit_id))].map((pid) => {
        const bt = ici.filter((b) => b.produit_id === pid);
        const trouve = bt.some(correspond);
        return h('li', { class: trouve ? 'trouve' : null }, h('a', { href: `#/fiche/${pid}` }, nomDe(bt[0])), h('span', { class: 'discret' }, ` · ${bt.length} · n° ${bt.map((b) => b.numero).join(', ')}`));
      });
      remplacer(zone, bascule ? h('div', { class: 'commandes-rangement' }, bascule) : null, h('div', { class: 'carte' }, lignes.length ? h('ul', { class: 'liste-simple' }, lignes) : h('p', { class: 'discret' }, 'Aucune bouteille ici.')));
    }
    const premier = trouves[0];
    resultat.textContent = choisi || recherche ? `${trouves.length} bouteille${trouves.length > 1 ? 's' : ''}${premier?.emplacement ? ` · ${libelleEmplacement(r, premier.emplacement)}` : ''}` : '';
    dessinerPanneau(premier);
  }

  // Panneau du haut : la bouteille choisie (ou la première trouvée), sinon la composition du rangement.
  function dessinerPanneau(b) {
    if (!b) {
      const profilVue = core.profilCourant();
      const dessinees = ici.filter((x) => produits.get(x.produit_id)?.profil === profilVue);
      const parStyle = new Map();
      for (const x of dessinees) { const s = styleDe(x); parStyle.set(s.titre, { s, n: (parStyle.get(s.titre)?.n || 0) + 1 }); }
      const parts = [...parStyle.values()].sort((a, c) => c.n - a.n);
      remplacer(panneau, h('div', { class: 'carte resume-rangement' },
        h('strong', {}, `${dessinees.length} bouteille${dessinees.length > 1 ? 's' : ''}`),
        h('span', { class: 'discret' }, dessinees.length ? 'Touchez une bouteille pour l’afficher ici.' : 'Rien à afficher pour ce profil.'),
        parts.length ? h('div', { class: 'composition', role: 'img', 'aria-label': parts.map(({ s, n }) => `${n} ${s.titre}`).join(', ') },
          parts.map(({ s, n }) => { const d = h('div', { title: s.titre }, `${n} ${s.titre.toLowerCase()}`); d.style.flex = String(n); d.style.background = s.fond; d.style.color = s.texte; return d; })) : null));
      return;
    }
    const p = produits.get(b.produit_id);
    const visuel = h('div', { class: 'dessin' });
    visuel.append(silhouette(formeDe(p), { produit: p, bouteille: b }));
    const memes = ici.filter((x) => x.produit_id === b.produit_id).length;
    const ou = vue() === 'bar' ? groupeDe(b)?.titre : libelleEmplacement(r, b.emplacement);
    remplacer(panneau, h('div', { class: 'carte bouteille-choisie' },
      visuel,
      h('div', { class: 'texte' },
        h('span', { class: 'numero' }, [`N° ${b.numero}`, ou].filter(Boolean).join(' · ')),
        h('strong', {}, p ? nomComplet(p) : 'Inconnu'),
        h('span', { class: 'discret bloc' }, detailChoix(b)),
        h('span', { class: `etat-choix${p?.phase ? ` phase-${p.phase}` : ''}` }, [p?.phase ? CONSEILS_PHASE[p.phase] : null, `${memes} ici`].filter(Boolean).join(' · '))),
      h('div', { class: 'actions-choix' },
        h('a', { href: `#/fiche/${b.produit_id}`, class: 'bouton principal' }, 'Ouvrir la fiche'),
        h('button', { type: 'button', class: 'bouton', onclick: () => { choisi = null; recherche = ''; champ.value = ''; dessiner(); } }, 'Fermer'))));
  }

  // Sous-titre de la bouteille choisie : appellation et couleur (vin), origine et niveau (spiritueux), ou lieu.
  function detailChoix(b) {
    const p = produits.get(b.produit_id);
    if (vue() !== 'bar') return `${libelleEmplacement(r, b.emplacement) || r.nom} · voir le détail dans l'inventaire`;
    if (p?.profil === 'vin') return [p.producteur, p.appellation || p.region, p.styleInfo?.titre?.toLowerCase()].filter(Boolean).join(' · ');
    const cl = Number(p?.extra?.volume_cl) || 70, niveau = b.etat === 'ouverte' ? b.niveau ?? 100 : 100;
    return [p?.region || DRAPEAUX[p?.pays]?.nom, b.etat === 'ouverte' ? `reste ${libelleNiveau(niveau)}` : 'pleine', `≈ ${versesRestants(niveau, cl)} verres`].filter(Boolean).join(' · ');
  }

  const resultat = h('span', { class: 'discret' });
  const champ = h('input', {
    type: 'search', placeholder: 'Chercher une bouteille ici', 'aria-label': 'Chercher un vin dans ce rangement',
    oninput: (e) => { recherche = e.target.value; choisi = null; dessiner(); }
  });
  // Ranger ici des bouteilles qui n'ont pas encore de rangement (profil courant).
  const profil = core.profilCourant();
  const sansRangement = enCave.filter((b) => !b.rangement_id && produits.get(b.produit_id)?.profil === profil);
  const parProduit = [...new Set(sansRangement.map((b) => b.produit_id))].map((pid) => ({ p: produits.get(pid), bt: sansRangement.filter((b) => b.produit_id === pid) }));
  const msgRanger = h('p', { class: 'message', role: 'alert' });
  const rangerIci = parProduit.length ? h('details', { class: 'section', 'data-carte': 'ranger-ici' },
    h('summary', {}, h('span', { class: 'section-titre' }, 'Ranger ici'), h('span', { class: 'section-resume' }, `${sansRangement.length} sans rangement`)),
    h('div', { class: 'section-corps' },
      h('ul', { class: 'liste-cocher' }, parProduit.map(({ p, bt }) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', value: p.id }), ` ${p.nom}`, h('span', { class: 'discret' }, ` · ${bt.length}`))))),
      h('button', {
        type: 'button', class: 'bouton principal', onclick: async (e) => {
          const choisis = [...e.currentTarget.closest('.section-corps').querySelectorAll('input:checked')].map((x) => x.value);
          const aRanger = sansRangement.filter((b) => choisis.includes(b.produit_id));
          if (!aRanger.length) { msgRanger.textContent = 'Cochez au moins un produit.'; return; }
          const libres = aGrille(r) ? await emplacementsLibres(core.store, r) : [];
          if (aGrille(r) && libres.length < aRanger.length) { msgRanger.textContent = `Plus que ${libres.length} emplacement(s) libre(s).`; return; }
          for (const [i, b] of aRanger.entries()) await core.store.put('bouteilles', { ...b, rangement_id: r.id, emplacement: libres[i] || b.emplacement || null });
          core.aller(`/rangement/${r.id}`);
        }
      }, 'Ranger ici'),
      msgRanger)) : null;

  // Modifier / supprimer le rangement
  const msgModif = h('p', { class: 'message', role: 'alert' });
  const grilleR = !!TYPES[r.type]?.grille;
  const formModif = h('form', { class: 'formulaire' },
    h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Nom'), h('input', { name: 'nom', value: r.nom, required: true })),
    h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Lieu'), h('input', { name: 'lieu', value: r.lieu || '' })),
    h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Collection'),
      h('select', { name: 'profil' }, Object.entries(COLLECTIONS).map(([k, t]) => h('option', { value: k, selected: k === collectionDe(r) }, t)))),
    grilleR ? h('div', { class: 'deux' },
      h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Rangées'), h('input', { name: 'lignes', type: 'number', min: '1', max: '30', value: String(r.lignes) })),
      h('label', { class: 'champ' }, h('span', { class: 'libelle' }, 'Emplacements par rangée'), h('input', { name: 'colonnes', type: 'number', min: '1', max: '30', value: String(r.colonnes) }))) : null,
    msgModif,
    h('div', { class: 'boutons' },
      h('button', { type: 'submit', class: 'bouton principal' }, 'Enregistrer'),
      h('button', {
        type: 'button', class: 'bouton danger', onclick: async () => {
          if (ici.length) { msgModif.textContent = `Videz d\u2019abord le rangement (${ici.length} bouteille(s)).`; return; }
          await core.store.remove('rangements', r.id);
          core.aller('/rangements');
        }
      }, 'Supprimer ce rangement')));
  formModif.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(formModif));
    if (!d.nom.trim()) { msgModif.textContent = 'Le nom est obligatoire.'; return; }
    await core.store.put('rangements', { ...r, nom: d.nom.trim(), lieu: d.lieu.trim() || null, profil: d.profil, ...(grilleR ? { lignes: Number(d.lignes), colonnes: Number(d.colonnes) } : {}) });
    core.aller(`/rangement/${r.id}`);
  });
  const modifier = h('details', { class: 'section', 'data-carte': 'modifier-rangement' },
    h('summary', {}, h('span', { class: 'section-titre' }, 'Modifier le rangement')),
    h('div', { class: 'section-corps' }, formModif));

  const lienConnecte = r.type === 'montrouge' && core.moduleActif('montrouge')
    ? h('a', { href: `#/montrouge/${r.id}`, class: 'bouton principal grand' }, 'Casier connecté : capteurs en direct') : null;
  core.ajouter(el, [lienConnecte, panneau, h('div', { class: 'recherche-casier' }, champ, resultat), zone, rangerIci, modifier]);
  dessiner();
}

export default {
  id: 'rangements',
  titre: 'Rangements',
  flag: { defaut: true, experimental: false },
  ecrans: [
    { route: '/rangements', titre: 'Rangements', icone: ICONES.casier, place: 'nav', ordre: 50, rendu: ecranListe },
    { route: '/rangement/:id', titre: 'Rangement', onglet: '/rangements', rendu: ecranDetail }
  ],
  tables: ['rangements', 'bouteilles']
};
