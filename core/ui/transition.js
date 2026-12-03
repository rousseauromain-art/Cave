// Transitions animées dans un même écran (View Transitions natives). Sans prise en charge, ou si l'utilisateur
// réduit les animations, la mise à jour se fait directement.
export const transitionsPossibles = () => !!document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// Nom temporaire d'un élément pour la transition (retiré à la fin).
export function nommerVT(el, nom) {
  if (!el) return;
  el.style.viewTransitionName = nom;
  el.dataset.vtTemp = '';
}

// maj() met l'écran à jour ; nommer('avant' | 'apres') pose les noms sur l'ancien puis sur le nouvel état.
export function transition(maj, nommer = () => {}) {
  if (!transitionsPossibles()) { maj(); return; }
  nommer('avant');
  const t = document.startViewTransition(() => { maj(); nommer('apres'); });
  t.finished.finally(() => document.querySelectorAll('[data-vt-temp]').forEach((e) => { e.style.viewTransitionName = ''; delete e.dataset.vtTemp; }));
}
