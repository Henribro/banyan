// A person's avatar: their photo circled in their gender's colour,
// or, without a photo, an empty frame with the gender icon.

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

/** Updates the avatar; doesn't reload the image if nothing changed. */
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
  img.onerror = empty; // photo not found: fall back to the frame
  img.src = photoUrl(p.photo);
  el.replaceChildren(img);
}
