// Icons: Lucide (https://lucide.dev, ISC licence).
// Only the icons imported here end up in banyan.html.
// To add one: find its name on lucide.dev, import it and add it to ICONS.

import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CloudOff,
  Crosshair,
  Download,
  Languages,
  FilePlus2,
  Flag,
  FolderOpen,
  GitFork,
  ImageMinus,
  ImagePlus,
  Link2,
  LoaderCircle,
  LocateFixed,
  Mars,
  Maximize,
  Menu,
  Merge,
  Moon,
  NonBinary,
  Plus,
  Redo2,
  Star,
  Sun,
  Shuffle,
  Trash2,
  Network,
  Upload,
  Undo2,
  Users,
  Venus,
  X,
  createElement,
} from 'lucide';

export const ICONS = {
  back: ArrowLeft,
  check: Check,
  chevron: ChevronDown,
  chevronRight: ChevronRight,
  offline: CloudOff,
  center: Crosshair,
  export: Download,
  language: Languages,
  newTree: FilePlus2,
  folder: FolderOpen,
  flag: Flag,
  lineage: GitFork,
  couple: Users,
  shuffle: Shuffle,
  addPhoto: ImagePlus,
  removePhoto: ImageMinus,
  link: Link2,
  loader: LoaderCircle,
  locate: LocateFixed,
  male: Mars,
  fit: Maximize,
  menu: Menu,
  merge: Merge,
  moon: Moon,
  nonBinary: NonBinary,
  plus: Plus,
  redo: Redo2,
  star: Star,
  sun: Sun,
  trash: Trash2,
  trees: Network,
  import: Upload,
  undo: Undo2,
  female: Venus,
  close: X,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 16): SVGElement {
  return createElement(ICONS[name], { width: size, height: size, 'stroke-width': 2, class: 'ic', 'aria-hidden': 'true' });
}

/** Fills elements marked data-icon="…" in the static HTML. */
export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => el.prepend(icon(el.dataset.icon as IconName)));
}
