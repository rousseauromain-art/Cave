// Page d'entrée : deux portes plein écran, Vins et Spiritueux. Montrée au premier lancement, puis à la demande
// (appui long sur le titre, ou Réglages). Le choix est retenu.
import { h } from './ui/dom.js';
import { lire, ecrire } from './kv.js';
import { EN_CAVE } from './inventaire.js';

export const entreeFaite = () => !!lire('entree_faite');

const NS = 'http://www.w3.org/2000/svg';
const dessin = (svg) => { const t = document.createElement('template'); t.innerHTML = svg.trim(); return t.content.firstChild; };
const VERRE = `<svg viewBox="0 0 120 170" aria-hidden="true" class="porte-dessin"><defs><clipPath id="coupe-vin"><path d="M28 20 h64 c4 30 2 58 -32 66 c-34 -8 -36 -36 -32 -66z"/></clipPath></defs>
  <g clip-path="url(#coupe-vin)"><rect class="vin-niveau" x="20" y="44" width="80" height="50" fill="#B0214A"/></g>
  <path d="M28 20 h64 c4 30 2 58 -32 66 c-34 -8 -36 -36 -32 -66z M60 86 v52 M38 140 h44" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const TUMBLER = `<svg viewBox="0 0 120 170" aria-hidden="true" class="porte-dessin"><ellipse class="lueur" cx="60" cy="112" rx="56" ry="40" fill="#FFC56B"/>
  <path d="M30 70 h60 l-6 66 a6 6 0 0 1 -6 6 h-36 a6 6 0 0 1 -6 -6z" fill="rgba(255,255,255,.12)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
  <path d="M34 104 h52 l-3 32 a4 4 0 0 1 -4 4 h-38 a4 4 0 0 1 -4 -4z" fill="#E7A23E"/><rect x="44" y="84" width="22" height="20" rx="4" fill="rgba(255,255,255,.55)" transform="rotate(-12 55 94)"/></svg>`;

export async function ecranEntree(core, el, changerProfil) {
  const [produits, bouteilles] = await Promise.all([core.store.list('produits'), core.store.list('bouteilles')]);
  const profilDe = new Map(produits.map((p) => [p.id, p.profil]));
  const compte = { vin: { b: 0, p: new Set() }, spiritueux: { b: 0, p: new Set() } };
  for (const b of bouteilles.filter((x) => EN_CAVE.includes(x.etat))) {
    const pr = profilDe.get(b.produit_id);
    if (compte[pr]) { compte[pr].b++; compte[pr].p.add(b.produit_id); }
  }
  const resume = (pr, mot) => `${compte[pr].b} bouteille${compte[pr].b > 1 ? 's' : ''} · ${compte[pr].p.size} ${mot}${compte[pr].p.size > 1 ? 's' : ''}`;
  const choisir = (pr) => { ecrire('entree_faite', true); changerProfil(pr); core.aller('/cave'); };
  const porte = (pr, titre, texte, mot, svg) => h('button', { type: 'button', class: `porte porte-${pr}`, 'data-porte': pr, onclick: () => choisir(pr) },
    h('span', { class: 'porte-texte' }, h('span', { class: 'porte-titre' }, titre), h('span', { class: 'porte-phrase' }, texte), h('span', { class: 'porte-compte' }, resume(pr, mot))),
    dessin(svg));
  el.append(h('div', { class: 'entree' },
    h('div', { class: 'entree-marque' }, 'Cave', h('span', {}, 'Choisissez votre monde')),
    porte('vin', 'Vins', 'Que boire ce soir, où est la bouteille, comment la servir.', 'vin', VERRE),
    porte('spiritueux', 'Spiritueux', 'Le bar, par pays, avec le niveau de chaque bouteille.', 'référence', TUMBLER)));
}
