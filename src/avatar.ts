// Avatar d'une personne : sa photo cerclée de la couleur de son genre,
// ou, sans photo, un cadre vide avec l'icône du genre.

import { Person } from './model';
import { IconName, icon } from './icons';
import { photoUrl } from './storage';

export const SEX_ICON: Record<Person['sex'], IconName> = { M: 'male', F: 'female', X: 'nonBinary' };

export function avatar(p: Person, size: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = el.style.height = `${size}px`;
  fillAvatar(el, p, size);
  return el;
}

/** Met l'avatar à jour ; ne recharge pas l'image si rien n'a changé. */
export function fillAvatar(el: HTMLElement, p: Person, size: number): void {
  const key = `${p.sex}:${p.photo ?? ''}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  const empty = () => {
    el.className = `avatar ${p.sex} empty`;
    el.replaceChildren(icon(SEX_ICON[p.sex], Math.round(size * 0.5)));
  };
  if (!p.photo) return empty();
  el.className = `avatar ${p.sex} photo`;
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.onerror = empty; // photo introuvable : on retombe sur le cadre
  img.src = photoUrl(p.photo);
  el.replaceChildren(img);
}
