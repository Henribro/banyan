// Icônes : Lucide (https://lucide.dev, licence ISC).
// Seules les icônes importées ici finissent dans banyan.html.
// Pour en ajouter une : trouver son nom sur lucide.dev, l'importer et l'ajouter à ICONS.

import {
  ArrowLeft,
  Check,
  ChevronDown,
  CloudOff,
  Crosshair,
  Download,
  FilePlus2,
  ImageMinus,
  ImagePlus,
  Link2,
  LoaderCircle,
  LocateFixed,
  Mars,
  Maximize,
  Merge,
  Moon,
  NonBinary,
  Plus,
  Redo2,
  Star,
  Sun,
  Trash2,
  Upload,
  Undo2,
  Venus,
  X,
  createElement,
} from 'lucide';

export const ICONS = {
  back: ArrowLeft,
  check: Check,
  chevron: ChevronDown,
  offline: CloudOff,
  center: Crosshair,
  export: Download,
  newTree: FilePlus2,
  addPhoto: ImagePlus,
  removePhoto: ImageMinus,
  link: Link2,
  loader: LoaderCircle,
  locate: LocateFixed,
  male: Mars,
  fit: Maximize,
  merge: Merge,
  moon: Moon,
  nonBinary: NonBinary,
  plus: Plus,
  redo: Redo2,
  star: Star,
  sun: Sun,
  trash: Trash2,
  import: Upload,
  undo: Undo2,
  female: Venus,
  close: X,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 16): SVGElement {
  return createElement(ICONS[name], { width: size, height: size, 'stroke-width': 2, class: 'ic', 'aria-hidden': 'true' });
}

/** Remplit les éléments marqués data-icon="…" dans le HTML statique. */
export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => el.prepend(icon(el.dataset.icon as IconName)));
}
