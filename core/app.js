// Point d'entrée : assemble modules, navigation, thème et écran Réglages.
import { remplacer } from './ui/dom.js';
import { MODULES } from './registry.js';
import { VERSION } from './version.js';
import { sur, emettre } from './evenements.js';
import { estActif, definir } from './flags.js';
import { appliquer, profilCourant, basculerProfil, changerProfil, PROFILS } from './theme.js';
import { aller, routeCourante, demarrer, correspondance, requete } from './router.js';
import { h, icone, vider, ajouter } from './ui/dom.js';
import { ICONES } from './ui/icones.js';
import { initialiserSauvegarde } from './sauvegarde.js';
import { selecteurProfil } from './ui/profils.js';
import { ecranEntree, entreeFaite } from './entree.js';

const sauvegarde = initialiserSauvegarde();
const core = {
  selecteurProfil: () => selecteurProfil(profilCourant(), changerProfil),
  h, icone, ajouter, vider, ICONES, aller, sur, emettre, VERSION, profilCourant, basculerProfil, requete,
  store: sauvegarde.store,
  // Un écran peut préciser son titre (ex. le nom du vin sur une fiche).
  titre: (texte) => { document.getElementById('titre').textContent = texte; },
  moduleActif: (id) => { const m = MODULES.find((x) => x.id === id); return !!m && disponible(m) && estActif(m); }
};

// Page d'entrée (deux mondes) : hors barre de navigation, plein écran.
const ecranEntreeDef = { route: '/entree', titre: 'Cave', place: 'aucune', pleinEcran: true, rendu: (c, el) => ecranEntree(c, el, changerProfil) };

const ecranReglages = {
  route: '/reglages', titre: 'Réglages', icone: ICONES.reglages, place: 'entete', ordre: 99,
  rendu: (c, el) => rendreReglages(el)
};

// Titre et icône d'un écran : texte fixe, ou fonction du profil (« Vins » / « Spiritueux »).
const libelle = (e) => (typeof e.titre === 'function' ? e.titre(profilCourant()) : e.titre);
const pictogramme = (e) => (typeof e.icone === 'function' ? e.icone(profilCourant()) : e.icone);

function disponible(module) {
  return !module.profils || module.profils.includes(profilCourant());
}

function modulesActifs() {
  return MODULES.filter((m) => disponible(m) && estActif(m));
}

function ecrans() {
  return [...modulesActifs().flatMap((m) => m.ecrans || []), ecranReglages, ecranEntreeDef]
    .sort((a, b) => (a.ordre ?? 50) - (b.ordre ?? 50));
}

function rendreNav() {
  const nav = vider(document.getElementById('nav'));
  const ecran = trouver(routeCourante())?.ecran;
  const onglet = ecran?.onglet || ecran?.route;
  for (const e of ecrans().filter((x) => x.place === 'nav' || x.place === 'centre')) {
    const actif = e.route === onglet;
    const lien = h('a', {
      href: '#' + e.route, class: `onglet${e.place === 'centre' ? ' onglet-centre' : ''}${actif ? ' actif' : ''}`,
      'aria-current': actif ? 'page' : false
    });
    lien.append(e.place === 'centre' ? h('span', { class: 'rond' }, icone(pictogramme(e), 26)) : icone(pictogramme(e)), libelle(e));
    nav.append(lien);
  }
}

function rendreEntete(ecran) {
  document.getElementById('titre').textContent = libelle(ecran);
  document.title = `${libelle(ecran)} · Cave`;
  const actions = vider(document.getElementById('actions'));
  actions.append(sauvegarde.indicateur());
  for (const e of ecrans().filter((x) => x.place === 'entete')) {
    const b = h('a', { href: '#' + e.route, class: 'bouton-rond', 'aria-label': libelle(e) });
    b.append(icone(pictogramme(e), 20));
    actions.append(b);
  }
}

function trouver(chemin) {
  for (const ecran of ecrans()) {
    const params = correspondance(ecran.route, chemin);
    if (params) return { ecran, params };
  }
  return null;
}

let rendus = 0;
let derniereRoute = null;
// Transition « la vignette devient la fiche » : l'élément touché et son pendant sur l'écran suivant
// partagent un view-transition-name (data-vt identique). Sans support du navigateur, rien ne change.
let vtEnCours = null;
document.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-vt]');
  if (!el) return;
  document.querySelectorAll('[data-vt]').forEach((x) => { x.style.viewTransitionName = ''; });
  el.style.viewTransitionName = 'bouteille';
  vtEnCours = el.dataset.vt;
}, true);
const transitionsPossibles = () => !!document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches;
async function rendre() {
  const trouve = trouver(routeCourante());
  if (!trouve) {
    const liste = ecrans();
    const premier = liste.find((e) => e.place === 'nav') || liste[0];
    history.replaceState(null, '', '#' + premier.route);
    return rendre();
  }
  const { ecran, params } = trouve;
  const numero = ++rendus;
  rendreEntete(ecran);
  rendreNav();
  const vue = document.getElementById('vue');
  const neuf = h('div', { class: 'ecran' });
  try {
    await ecran.rendu(core, neuf, params);
  } catch (e) {
    remplacer(neuf, h('section', { class: 'carte' }, h('h2', {}, 'Oups'), h('p', {}, e.message)));
    console.error(e);
  }
  if (numero !== rendus) return; // un rendu plus récent a pris la main
  // Même écran redessiné (après une action) : on garde la position de défilement.
  const memeEcran = derniereRoute === routeCourante();
  const y = scrollY;
  const echanger = () => {
    vider(vue).append(neuf);
    vue.dataset.route = ecran.route;
    document.body.classList.toggle('plein-ecran', !!ecran.pleinEcran);
    derniereRoute = routeCourante();
    if (cible) cible.style.viewTransitionName = 'bouteille';
    vue.focus({ preventScroll: true });
    scrollTo(0, memeEcran ? y : 0);
  };
  // Transition seulement quand l'écran suivant contient le pendant de l'élément touché (vignette ↔ fiche).
  const cible = vtEnCours ? neuf.querySelector(`[data-vt="${CSS.escape(vtEnCours)}"]`) : null;
  if (!memeEcran && cible && transitionsPossibles()) document.startViewTransition(echanger);
  else echanger();
}

function rendreReglages(el) {
  const profil = profilCourant();
  sauvegarde.carte(el);
  // Réglages propres aux modules actifs (ex. clés d'identification).
  for (const m of modulesActifs()) m.reglages?.(core, el);
  el.append(
    h('section', { class: 'carte' },
      h('h2', {}, 'Profil'),
      h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Profil' },
        Object.entries(PROFILS).map(([id, p]) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(id === profil), class: 'segment',
          onclick: () => changerProfil(id)
        }, p.titre))),
      h('a', { href: '#/entree', class: 'bouton' }, 'Revoir la page d’entrée')),
    h('section', { class: 'carte' },
      h('h2', {}, 'Modules'),
      h('ul', { class: 'liste-modules' },
        MODULES.map((m) => {
          const id = `flag-${m.id}`;
          const hors = !disponible(m);
          return h('li', {},
            h('label', { for: id },
              h('span', { class: 'nom' }, m.titre, m.flag?.experimental ? h('span', { class: 'badge' }, 'expérimental') : null),
              hors ? h('span', { class: 'discret' }, `Profil ${m.profils.map((p) => PROFILS[p].titre).join(', ')}`) : null),
            h('input', {
              id, type: 'checkbox', role: 'switch', class: 'interrupteur', 'data-module': m.id,
              checked: estActif(m), onchange: (ev) => definir(m.id, ev.target.checked)
            }));
        }))),
    h('p', { class: 'discret version' }, `Cave · version ${VERSION}`)
  );
}

// Page partagée depuis Android (« Partager » → Cave) : l'adresse arrive en ?lien= ou dans le texte.
const partage = new URLSearchParams(location.search);
const lienPartage = partage.get('lien') || (partage.get('texte') || '').match(/https:\/\/\S+/)?.[0];
if (lienPartage) history.replaceState(null, '', `${location.pathname}#/scanner?lien=${encodeURIComponent(lienPartage)}`);

for (const m of MODULES) m.init?.(core);
appliquer();
// Retour d'un lien de connexion : laisser Supabase lire le jeton avant que le routeur ne réécrive l'URL.
const retourLien = /access_token=|error_description=/.test(location.hash);
if (retourLien) await sauvegarde.demarrer();
// Premier lancement sans écran demandé : page d'entrée.
if (!retourLien && !entreeFaite() && (!location.hash || location.hash === '#/' || location.hash === '#')) history.replaceState(null, '', '#/entree');
demarrer();
sur('route', rendre);
// Appui long sur le titre : retour à la page d'entrée.
{
  let minuterie = null;
  const titre = document.getElementById('titre');
  titre.addEventListener('pointerdown', () => { minuterie = setTimeout(() => aller('/entree'), 650); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) titre.addEventListener(ev, () => clearTimeout(minuterie));
}
// Données arrivées d'ailleurs (synchro, import) : l'écran courant se redessine.
sur('donnees', (d) => { if (d.distant || d.import) rendre(); });
sur('flags', rendre);
sur('profil', rendre);
rendre();
if (!retourLien) sauvegarde.demarrer();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
