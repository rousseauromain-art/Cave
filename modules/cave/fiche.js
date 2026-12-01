// Fiche d'un produit : photo avec drapeau/note/compteur, sections dépliables au style de la carte MyOeno.
import { produitEnrichi, nomComplet } from '../../core/inventaire.js';
import { historique } from '../../core/degustations.js';
import { lireCepages } from '../../core/identification.js';
import { ligneDegustation } from '../../core/ui/degustation.js';
import { drapeau, pastille, note } from '../../core/ui/badges.js';
import { urlPhoto } from '../../core/photos.js';
import { radar, moyenne } from '../../core/ui/radar.js';
import { contenuStock } from './stock.js';
import { dessinerCourbe } from '../../core/ui/courbe.js';
import { DRAPEAUX } from '../../data/drapeaux.js';
import { silhouette, formeDe } from '../../core/ui/etagere.js';
import { lire, ecrire } from '../../core/kv.js';
import { EN_CAVE, libelleNiveau, versesRestants } from '../../core/inventaire.js';
import { PHASES, SERVICE, MODELES, aerationPour, temperaturePour, reglagesService, prerequis, estimer, chargerTable } from '../../core/apogee.js';

// Sections repliées par défaut (la synthèse de tête répond à l'essentiel) ; celles qu'on ouvre restent ouvertes sur cet appareil.
const ouverts = new Set(lire('sections_ouvertes', []));

// Informations utilisées par un calcul (apogée, aération) : présentes, manquantes, et ce qui est supposé à défaut.
function listePrerequis(core, p, quoi) {
  const { h } = core;
  const l = prerequis(p, quoi);
  const manque = l.some((x) => !x.ok);
  return h('div', { class: 'prerequis' },
    h('p', { class: 'libelle' }, 'Calculée à partir de'),
    h('ul', {}, l.map((x) => h('li', { class: x.ok ? 'ok' : x.requis ? 'manque requis' : 'manque' },
      h('span', { 'aria-hidden': 'true', class: 'marque' }, x.ok ? '✓' : x.requis ? '!' : '–'),
      h('span', {}, h('strong', {}, x.libelle), x.ok && x.valeur ? ` : ${x.valeur}` : x.requis ? ' : obligatoire' : x.aide ? ` : ${x.aide}` : '')))),
    manque ? h('a', { href: `#/produit/${p.id}/modifier`, class: 'lien-completer' }, 'Compléter la fiche') : null);
}

// Anneau d'aération (échelle de l'appareil choisi).
function anneau(heures, hmax = 24) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 74 74'); svg.setAttribute('width', '84'); svg.setAttribute('height', '84'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'anneau');
  const f = Math.min(1, heures / hmax), a1 = -Math.PI / 2 + f * 2 * Math.PI;
  const fond = document.createElementNS(NS, 'circle');
  fond.setAttribute('cx', 37); fond.setAttribute('cy', 37); fond.setAttribute('r', 30); fond.setAttribute('class', 'anneau-fond');
  svg.append(fond);
  if (f > 0) {
    const arc = document.createElementNS(NS, 'path');
    arc.setAttribute('d', f >= 1 ? 'M37 7a30 30 0 1 1 -0.01 0' : `M37 7 A30 30 0 ${f > 0.5 ? 1 : 0} 1 ${(37 + 30 * Math.cos(a1)).toFixed(1)} ${(37 + 30 * Math.sin(a1)).toFixed(1)}`);
    arc.setAttribute('class', 'anneau-arc');
    svg.append(arc);
  }
  const t = document.createElementNS(NS, 'text');
  t.setAttribute('x', 37); t.setAttribute('y', 42); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'anneau-texte');
  t.textContent = `${heures} h`;
  svg.append(t);
  return svg;
} // sections ouvertes par défaut, mémorisées le temps de la session

// Rangement en une ligne : « Placard entrée · n° 1 et 2 ».
function resumeRangement(p, rangements) {
  const parLieu = new Map();
  for (const b of (p.bouteilles || []).filter((x) => EN_CAVE.includes(x.etat))) {
    const nom = rangements.get(b.rangement_id)?.nom || 'Non rangée';
    if (!parLieu.has(nom)) parLieu.set(nom, []);
    if (b.numero) parLieu.get(nom).push(b.numero);
  }
  const et = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l.at(-1)}` : String(l[0]));
  return [...parLieu.entries()].map(([nom, n]) => (n.length ? `${nom} · n° ${et(n.sort((a, b) => a - b))}` : nom)).join(' ; ');
}

// Frise jeunesse → apogée → déclin, aujourd'hui marqué.
function frise(core, p) {
  const { h } = core;
  const debut = p.millesime || p.apogee.debut - 2, fin = p.apogee.fin + Math.max(2, Math.round((p.apogee.fin - p.apogee.debut) / 2));
  const pos = (an) => `${Math.max(0, Math.min(100, ((an - debut) / (fin - debut)) * 100))}%`;
  const aujourdhui = new Date().getFullYear() + new Date().getMonth() / 12;
  const f = h('div', { class: 'frise', 'aria-hidden': 'true' }, h('i', { style: { left: pos(aujourdhui) } }));
  f.style.setProperty('--j', pos(p.apogee.debut));
  f.style.setProperty('--d', pos(p.apogee.fin + 1));
  return f;
}

// Synthèse de tête : identité, cépages, trois réponses (vin : quand, comment, profil ; spiritueux : reste, goût, dégustations), accords.
function synthese(core, p, { moyStyle, motsFiche, lignesDeg }) {
  const { h } = core;
  const vin = p.profil === 'vin';
  const cl = Number(p.extra?.volume_cl) || (vin ? 75 : 70);
  const lieu = vin ? [p.appellation, p.region].filter(Boolean)
    : [p.region, DRAPEAUX[p.pays]?.nom].filter(Boolean);
  const cepages = lireCepages(p.cepages);
  const avecParts = cepages.length > 0 && cepages.every((c) => c.part);
  const puce = (c) => h('a', { class: 'puce-mot', href: `#/cave?cepage=${encodeURIComponent(c.nom)}`, 'aria-label': `${c.nom}${c.part ? ` ${c.part} %` : ''} : voir les vins de ce cépage` }, c.nom, c.part ? h('span', { class: 'part' }, ` ${c.part} %`) : null);
  const identite = h('section', { class: 'identite' },
    h('h2', {}, nomComplet(p)),
    p.producteur || p.cuvee ? h('span', { class: 'sous-titre' }, [p.producteur, p.cuvee].filter(Boolean).join(' · ')) : null,
    lieu.length || p.pays ? h('div', { class: 'lieu' }, p.pays ? drapeau(p.pays, 18) : null, lieu.join(' · ')) : null,
    h('div', { class: 'ruban' },
      p.styleInfo ? h('span', {}, pastille(p.styleInfo), p.styleInfo.titre) : null,
      p.degre ? h('span', {}, `${String(p.degre).replace('.', ',')} %`) : null,
      h('span', {}, `${cl} cl`),
      h('span', {}, `${p.stock} bouteille${p.stock > 1 ? 's' : ''}`),
      p.note ? h('span', {}, `★ ${String(p.note).replace('.', ',')}`) : null),
    avecParts ? h('div', { class: 'cepages-barre', 'aria-label': 'Cépages' }, cepages.map((c, i) => h('a', {
      href: `#/cave?cepage=${encodeURIComponent(c.nom)}`, style: { flex: `${c.part} 1 0`, opacity: String(1 - i * 0.18) }, 'aria-label': `${c.nom} ${c.part} % : voir les vins de ce cépage`
    }, `${c.nom} ${c.part} %`)))
      : cepages.length ? h('div', { class: 'puces-mots lecture cepages-fiche', 'aria-label': 'Cépages' }, cepages.map(puce)) : null);

  const carte = (cle, titre, ...contenu) => h('div', { class: `reponse ${cle}` }, h('small', {}, titre), ...contenu);
  let reponses;
  if (vin) {
    const heures = p.style ? aerationPour(p) : null;
    const temp = temperaturePour(p);
    reponses = [
      carte('quand', 'Quand ?', ...(p.apogee
        ? [h('strong', { class: `phase-${p.phase}` }, { jeunesse: 'À attendre', apogee: 'À son apogée', declin: 'À boire vite' }[p.phase]), h('span', {}, `Apogée ${p.apogee.debut}–${p.apogee.fin}`), frise(core, p)]
        : [h('strong', {}, 'À compléter'), h('a', { href: `#/produit/${p.id}/modifier` }, 'Ajouter le millésime')])),
      carte('comment', 'Comment ?', ...(p.style
        ? [h('strong', {}, heures ? `Aérer ${String(heures).replace('.', ',')} h` : 'Sans aération'), temp ? h('span', {}, `Service ${temp[0]}–${temp[1]} °C`) : null, h('a', { href: `#/servir/${p.id}` }, 'Préparer')]
        : [h('strong', {}, 'À compléter'), h('a', { href: `#/produit/${p.id}/modifier` }, 'Ajouter la couleur')])),
      carte('profil', 'Profil', ...(p.mesure
        ? [radar(p.mesure, { taille: 96, etiquettes: false, fantome: moyStyle }), h('span', { class: 'pvt' }, `P ${p.mesure.puissance} · T ${p.mesure.tanins} · V ${p.mesure.vivacite}`)]
        : [h('strong', {}, 'À mesurer'), h('span', {}, 'avec la sonde MyOeno')]),
        h('a', { href: `#/mesure?produit=${p.id}`, class: 'mesurer' }, 'Mesurer'))
    ];
  } else {
    const ouverte = (p.bouteilles || []).find((b) => b.etat === 'ouverte');
    const niveau = ouverte ? ouverte.niveau ?? 100 : 100;
    const derniere = lignesDeg[0]?.degustation;
    reponses = [
      carte('reste', 'Reste', h('strong', {}, ouverte ? `${libelleNiveau(niveau)} bouteille` : 'Pleine'), h('span', {}, `≈ ${versesRestants(niveau, cl)} verres de 4 cl`), h('div', { class: 'jauge-reste' }, h('i', { style: { width: `${niveau}%` } }))),
      carte('gout', 'Goût', h('strong', {}, motsFiche.slice(0, 2).join(', ') || 'À déguster'), motsFiche.length > 2 ? h('span', {}, motsFiche.slice(2, 5).join(', ')) : null),
      carte('degustations', 'Dégustations', h('strong', {}, p.note ? `★ ${String(p.note).replace('.', ',')}` : 'Aucune'),
        lignesDeg.length ? h('span', {}, `${lignesDeg.length} note${lignesDeg.length > 1 ? 's' : ''}`) : null,
        derniere?.le ? h('span', {}, `dernière le ${String(derniere.le).slice(0, 10).split('-').reverse().slice(0, 2).join('/')}`) : null,
        h('a', { href: `#/mesure?produit=${p.id}`, class: 'mesurer' }, 'Déguster'))
    ];
  }
  const accords = (p.commentaire || '').match(/^Accords\s*:\s*(.+)$/im)?.[1];
  return [identite, h('div', { class: 'reponses' }, reponses), accords ? h('section', { class: 'accords' }, h('small', {}, 'Accords'), accords) : null];
}

function section(core, id, titre, resume, ...contenu) {
  const { h } = core;
  const d = h('details', { class: 'section', 'data-section': id, open: ouverts.has(id) },
    h('summary', {}, h('span', { class: 'section-titre' }, titre), resume ? h('span', { class: 'section-resume' }, resume) : null),
    h('div', { class: 'section-corps' }, ...contenu));
  d.addEventListener('toggle', () => { d.open ? ouverts.add(id) : ouverts.delete(id); ecrire('sections_ouvertes', [...ouverts]); });
  return d;
}

export async function ecranFiche(core, el, { id }) {
  const { h } = core;
  const p = await produitEnrichi(core.store, id);
  if (!p) {
    el.append(h('section', { class: 'carte' }, h('h2', {}, 'Introuvable'), h('p', {}, 'Ce produit n’existe plus.'), h('a', { href: '#/cave' }, 'Retour à la cave')));
    return;
  }
  core.titre(p.profil === 'vin' ? 'Fiche vin' : 'Fiche spiritueux');
  const rangements = new Map((await core.store.list('rangements')).map((r) => [r.id, r]));
  const message = h('p', { class: 'message', role: 'status' });
  const style = p.styleInfo;
  // Profil : moyenne des vins du même style (pointillés) et mots-clés des dégustations de ce vin.
  const [mesures, degustations, tousProduits] = await Promise.all([core.store.list('mesures'), core.store.list('degustations'), core.store.list('produits')]);
  const nbMesures = mesures.filter((m) => m.produit_id === p.id).length;
  const memeStyle = new Set(tousProduits.filter((x) => p.style && x.style === p.style && x.id !== p.id).map((x) => x.id));
  const moyStyle = moyenne(mesures.filter((m) => memeStyle.has(m.produit_id)));
  const lignesDeg = await historique(core.store, { produitId: p.id });
  // Ce que donnerait le calcul si on effaçait les années enregistrées.
  const recalcul = p.profil === 'vin' && p.apogee_debut ? estimer({ ...p, apogee_debut: null }, await chargerTable()) : null;
  const motsFiche = [...new Set(degustations.filter((d) => d.produit_id === p.id).flatMap((d) => d.mots_cles || []))];

  // En-tête photo
  const photo = h('div', { class: 'fiche-photo', style: style ? { background: style.fond, color: style.texte } : null },
    h('span', { class: 'fiche-bouteille' }, silhouette(formeDe(p), { produit: p, bouteille: { numero: '', etat: 'stock' } })),
    h('span', { class: 'fiche-haut' },
      style ? pastille(style) : null,
      h('a', { href: `#/produit/${p.id}/modifier`, class: 'bouton-rond clair', 'aria-label': 'Modifier la fiche' }, core.icone('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>', 19))),
    h('span', { class: 'fiche-bas' }, drapeau(p.pays, 30), note(p.note), h('span', { class: 'fois' }, `×${p.stock}`)));
  urlPhoto(core.store, p.id).then((url) => { if (url) photo.prepend(h('img', { src: url, alt: `Étiquette ${p.nom}` })); });

  const stock = await contenuStock(core, p, rangements);

  const sections = [
    section(core, 'stock', 'Stock & rangement', resumeRangement(p, rangements) || `${p.stock} bouteille${p.stock > 1 ? 's' : ''}`, ...stock),
    section(core, 'profil', p.profil === 'vin' ? 'Profil MyOeno' : 'Dégustations',
      p.mesure ? `${nbMesures} mesure${nbMesures > 1 ? 's' : ''}` : lignesDeg.length ? `${lignesDeg.length} dégustation${lignesDeg.length > 1 ? 's' : ''}` : p.profil === 'vin' ? 'à mesurer' : 'à déguster',
      p.mesure
        ? h('div', { class: 'profil-fiche' },
          radar(p.mesure, { taille: 220, fantome: moyStyle, legende: moyStyle ? 'la moyenne de vos vins du même style' : '' }),
          h('div', { class: 'indices' }, h('span', {}, 'Évolution ', h('strong', {}, String(p.mesure.evolution ?? '–'))), h('span', {}, 'Garde ', h('strong', {}, String(p.mesure.garde ?? '–'))), moyStyle ? h('span', { class: 'discret' }, '- - - même style') : null),
          motsFiche.length ? h('div', { class: 'puces-mots lecture' }, motsFiche.map((m) => h('span', { class: 'puce-mot', 'aria-pressed': 'true' }, m))) : null,
          h('p', { class: 'discret' }, p.stock > 1 ? `Ce profil vaut pour ses ${p.stock} bouteilles.` : 'Ce profil vaut pour toutes ses bouteilles.'))
        : p.profil === 'vin' && !lignesDeg.length ? h('p', { class: 'discret' }, 'Pas encore de mesure. Le profil vaudra pour toutes les bouteilles de ce vin.') : null,
      lignesDeg.length ? h('ul', { class: 'historique dans-fiche' }, lignesDeg.map((l) => ligneDegustation(core, l, { avecNom: false, lien: false, surSuppression: () => core.aller(`/fiche/${p.id}`) })))
        : p.profil === 'vin' ? null : h('p', { class: 'discret' }, 'Pas encore dégusté.'),
      h('a', { href: `#/mesure?produit=${p.id}`, class: 'bouton' }, p.profil === 'vin' ? 'Scanner avec MyOeno' : 'Déguster')),
    p.profil === 'vin' ? section(core, 'apogee', 'Apogée', p.phase ? h('span', { class: `statut ${p.phase}` }, PHASES[p.phase]) : 'à compléter',
      p.apogee && p.millesime ? dessinerCourbe(p.millesime, p.apogee.debut, p.apogee.fin) : null,
      p.apogee
        ? h('p', { class: 'phrase' }, { jeunesse: `Encore jeune : idéal à partir de ${p.apogee.debut}.`, apogee: `À son apogée jusqu'en ${p.apogee.fin}.`, declin: `Plateau passé depuis ${p.apogee.fin} : à boire sans attendre.` }[p.phase])
        : null,
      p.apogee?.source ? h('p', { class: 'discret' }, `${p.apogee.estimee ? 'Estimation — ' : 'Retenue — '}${p.apogee.source}`) : !p.apogee ? null : h('p', { class: 'discret' }, 'Années saisies dans la fiche.'),
      listePrerequis(core, p, 'apogee'),
      h('div', { class: 'boutons' },
        p.apogee?.estimee ? h('button', {
          type: 'button', class: 'bouton', onclick: async () => {
            const brut = await core.store.get('produits', p.id);
            await core.store.put('produits', { ...brut, apogee_debut: p.apogee.debut, apogee_fin: p.apogee.fin, extra: { ...(brut.extra || {}), apogee_source: p.apogee.source } });
            core.aller(`/fiche/${p.id}`);
          }
        }, `Retenir ${p.apogee.debut}–${p.apogee.fin}`) : null,
        // Années enregistrées (retenues, saisies ou lues par l'IA) : on peut repartir du calcul.
        p.apogee && !p.apogee.estimee ? h('button', {
          type: 'button', class: 'bouton', onclick: async () => {
            const brut = await core.store.get('produits', p.id);
            const { apogee_source, ...extra } = brut.extra || {};
            await core.store.put('produits', { ...brut, apogee_debut: null, apogee_fin: null, extra });
            core.aller(`/fiche/${p.id}`);
          }
        }, recalcul ? `Recalculer (${recalcul.debut}–${recalcul.fin})` : 'Recalculer') : null)) : null,
    p.profil === 'vin' ? (() => {
      const heures = p.style ? aerationPour(p) : null;
      const temp = temperaturePour(p);
      return section(core, 'aeration', 'Aération', !p.style ? 'à compléter' : heures ? `${heures} h` : 'aucune',
        p.style ? h('div', { class: 'aeration-ligne' },
          anneau(heures, MODELES[reglagesService().modele]?.hmax ?? 24),
          h('div', {}, h('p', { class: 'phrase gauche' }, heures ? `${heures} h d’aération conseillée.` : 'Pas d’aération : se sert directement.'),
            temp ? h('p', { class: 'discret' }, `Service à ${temp[0]}–${temp[1]} °C`) : null)) : null,
        listePrerequis(core, p, 'aeration'),
        p.style ? h('a', { href: `#/servir/${p.id}`, class: 'bouton principal' }, 'Préparer le service') : null);
    })() : null,
    section(core, 'notes', 'Notes', p.commentaire || p.extra?.lien ? '' : 'vide',
      h('p', { class: 'notes-texte' }, p.commentaire || 'Aucune note.'),
      p.extra?.lien && /^https:\/\//.test(p.extra.lien) ? h('div', { class: 'boutons' },
        h('a', { href: p.extra.lien, target: '_blank', rel: 'noopener noreferrer', class: 'bouton' }, 'Ouvrir la page ↗'),
        h('a', { href: `#/scanner?lien=${encodeURIComponent(p.extra.lien)}&produit=${p.id}`, class: 'bouton' }, 'Compléter depuis la page')) : null),
    p.extra?.texte_lu?.recto || p.extra?.texte_lu?.verso ? section(core, 'texte-lu', 'Texte de l’étiquette', p.extra.texte_lu.verso ? 'recto et verso' : 'recto',
      h('pre', { class: 'texte-etiquette' }, [p.extra.texte_lu.recto, p.extra.texte_lu.verso && `— Verso —\n${p.extra.texte_lu.verso}`].filter(Boolean).join('\n\n'))) : null
  ];

  photo.dataset.vt = `b-${p.id}`;
  el.append(
    photo,
    h('div', { class: 'fiche-corps' },
      ...synthese(core, p, { moyStyle, motsFiche, lignesDeg }),
      sections)
  );
}
