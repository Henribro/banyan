// User-facing text, in English and French.
//
// The language is the one last chosen in the app, otherwise the browser's.
// Every string shown to the user goes through t(); the code itself stays in English.
// To add a string: add it to `en`, then to `fr` (TypeScript flags a missing one).

export type Lang = 'en' | 'fr';

const en = {
  // Model errors
  'err.tooManyParents': "A family can't have more than two parents.",
  'err.missingPerson': "Link to a person who doesn't exist ({id}).",
  'err.ownParent': "Someone can't be their own parent.",
  'err.twoParentFamilies': '{name} would have two different sets of parents.',
  'err.cycle': 'This link would make someone their own ancestor.',
  'err.parentsDiffer': 'Not possible: these people already have different parents.',
  'err.self': "A person can't be linked to themselves.",
  'err.notFound': 'Person not found.',
  'err.exists': 'This link already exists.',
  'err.twoParents': 'This person already has two parents.',
  'err.samePerson': "That's the same person.",
  'err.mergeGender': "Can't merge two people of different genders.",
  'union.with': 'with {name}',
  'union.unknown': 'with an unknown parent',
  'union.new': 'with another (unknown) parent',

  // Files and storage
  'err.notJson': "This file can't be read (it isn't valid JSON).",
  'err.notTree': "This file isn't a Banyan tree.",
  'err.notImage': "This file isn't an image.",
  'err.badImage': 'Unreadable image (accepted formats: JPEG, PNG, WebP…).',
  'err.convert': 'Conversion failed.',
  'err.http': 'Error {status}',
  'file.defaultName': 'tree',

  // Trees
  'tree.defaultName': 'My tree',
  'tree.newPlaceholder': 'New tree',
  'tree.unnamed': 'Untitled tree',
  'tree.this': 'this tree',
  'tree.sample': 'Example',
  'tree.nameTitle': 'Tree name: click to rename',
  'trees.title': 'My trees',
  'trees.new': 'New tree',
  'trees.import': 'Import a file…',
  'trees.export': 'Export this tree',
  'trees.openFolder': 'Open my trees folder',
  'trees.delete': 'Delete this tree',
  'trees.people.one': '{n} person',
  'trees.people.other': '{n} people',
  'trees.confirmDelete': 'Delete “{name}”? It will be moved to Banyan’s trash (the .trash folder, see “Open my trees folder”).',

  // Add menu
  'rel.parent': 'Parent',
  'rel.parent.M': 'Father',
  'rel.parent.F': 'Mother',
  'rel.parent.X': 'Non-binary parent',
  'rel.parent.word': 'parent',
  'rel.sibling': 'Sibling',
  'rel.sibling.M': 'Brother',
  'rel.sibling.F': 'Sister',
  'rel.sibling.X': 'Non-binary sibling',
  'rel.sibling.word': 'sibling',
  'rel.child': 'Child',
  'rel.child.M': 'Son',
  'rel.child.F': 'Daughter',
  'rel.child.X': 'Non-binary child',
  'rel.child.word': 'child',
  'rel.spouse': 'Partner',
  'rel.spouse.M': 'Husband',
  'rel.spouse.F': 'Wife',
  'rel.spouse.X': 'Non-binary partner',
  'rel.spouse.word': 'partner',
  'menu.addTo': 'Add to ',
  'menu.linkExisting': 'Link to someone already in the tree',
  'menu.childOf': 'Child of ',
  'menu.back': 'Back',
  'card.add': 'Add a relative',

  // "Click on a person" mode
  'pick.link': 'Click the person to link as {word} of {name}',
  'pick.merge': 'Click the duplicate of {name}: their details will be merged into this record',
  'pick.cancel': 'Cancel (Esc)',

  // Side panel
  'panel.noDates': 'Dates unknown',
  'panel.close': 'Close (Esc)',
  'panel.main': 'Main person',
  'photo.add': 'Add a photo (click or drop an image)',
  'photo.change': 'Change photo',
  'photo.remove': 'Remove',
  'photo.error': "Couldn't add the photo: {msg}",
  'sex.M': 'Male',
  'sex.F': 'Female',
  'sex.X': 'Non-binary',
  'field.firstName': 'First name(s)',
  'field.lastName': 'Last name',
  'field.birthDate': 'Birth',
  'field.birthDate.hint': 'e.g. 1850, about 1850',
  'field.birthPlace': 'Place of birth',
  'field.deathDate': 'Death',
  'field.deathPlace': 'Place of death',
  'field.notes': 'Notes',
  'field.occupation': 'Occupation',
  'field.verify': 'To check',
  'field.verify.title': 'Flag this person: some information needs confirming',
  'list.parents': 'Parents',
  'list.spouses': 'Partners',
  'list.children': 'Children',
  'list.siblings': 'Siblings',
  'list.add': 'Add: {who}',
  'list.none': 'None yet',
  'act.center': 'Center',
  'act.setMain': 'Main person',
  'act.setMain.title': 'The bottom-right button centers on them; gold border on their card',
  'act.merge': 'Merge…',
  'act.merge.title': 'When two records are actually the same person',
  'act.delete': 'Delete',
  'toast.merged': 'Records merged',
  'toast.deleted': '{name} deleted',
  'toast.deletedUnknown': 'Person deleted',
  'toast.undo': 'Undo',

  // Toolbar and corner buttons
  'tool.undo': 'Undo (Ctrl+Z)',
  'tool.redo': 'Redo (Ctrl+Shift+Z)',
  'menu.title': 'Menu',
  'menu.language': 'Language',
  'menu.darkTheme': 'Dark theme',
  'menu.couples': 'Couples',
  'couples.F': 'Woman on the left',
  'couples.M': 'Man on the left',
  'couples.free': 'Fewest crossings',
  'menu.lineage': 'Direct ancestors only',
  'menu.toCheck': 'To check',
  'toCheck.none': 'Nobody is flagged',
  'toast.lineageOff': 'The whole tree is shown again',
  'tool.focusMain': 'Center on the main person',
  'tool.fit': 'Show the whole tree',
  'status.saving': 'Saving…',
  'status.saved': 'Saved',
  'status.error': "Can't save: is Banyan still running?",
  'toast.saveError': "Couldn't save: was the Banyan window closed? Retrying…",
  'toast.saveRecovered': 'Saving works again',
  'toast.openError': "Couldn't open this tree: {msg}",

  // Welcome screen
  'empty.lead': 'Start with a first person. Only their gender is needed: the rest can come later.',
  'empty.M': 'A man',
  'empty.F': 'A woman',
  'empty.X': 'or a non-binary person',
  'empty.import': 'Import a file…',
  'empty.sample': 'See an example',
  'offline':
    'Banyan must be started with its launch script to save your trees: start.command (Mac), start.bat (Windows) or start.sh (Linux), in the Banyan folder.',
  hint: 'Drag: move · Wheel: zoom · Hover a card then +: add a relative · Click: details · Double-click: center',

  // Example tree
  'sample.about1855': 'about 1855',
  'sample.motherUnknown': 'Mother unknown.',
};

export type Key = keyof typeof en;

/** Each language's name, written in that language (as language pickers usually show it). */
export const LANG_NAMES: Record<Lang, string> = { fr: 'Français', en: 'English' };

const fr: Record<Key, string> = {
  'err.tooManyParents': 'Une famille ne peut pas avoir plus de deux parents.',
  'err.missingPerson': 'Lien vers une personne inexistante ({id}).',
  'err.ownParent': 'Une personne ne peut pas être son propre parent.',
  'err.twoParentFamilies': '{name} aurait deux couples de parents différents.',
  'err.cycle': "Ce lien ferait de quelqu'un son propre ancêtre.",
  'err.parentsDiffer': 'Impossible : ces personnes ont déjà des parents différents.',
  'err.self': 'Une personne ne peut pas être liée à elle-même.',
  'err.notFound': 'Personne introuvable.',
  'err.exists': 'Ce lien existe déjà.',
  'err.twoParents': 'Cette personne a déjà deux parents.',
  'err.samePerson': "C'est la même personne.",
  'err.mergeGender': 'Impossible de fusionner deux personnes de genre différent.',
  'union.with': 'avec {name}',
  'union.unknown': 'avec un parent inconnu',
  'union.new': 'avec un autre parent (inconnu)',

  'err.notJson': "Ce fichier est illisible (ce n'est pas du JSON valide).",
  'err.notTree': "Ce fichier n'est pas un arbre Banyan.",
  'err.notImage': "Ce fichier n'est pas une image.",
  'err.badImage': 'Image illisible (formats acceptés : JPEG, PNG, WebP…).',
  'err.convert': 'Conversion impossible.',
  'err.http': 'Erreur {status}',
  'file.defaultName': 'arbre',

  'tree.defaultName': 'Mon arbre',
  'tree.newPlaceholder': 'Nouvel arbre',
  'tree.unnamed': 'Arbre sans nom',
  'tree.this': 'cet arbre',
  'tree.sample': 'Exemple',
  'tree.nameTitle': 'Nom de l’arbre : cliquez pour le renommer',
  'trees.title': 'Mes arbres',
  'trees.new': 'Nouvel arbre',
  'trees.import': 'Importer un fichier…',
  'trees.export': 'Exporter cet arbre',
  'trees.openFolder': 'Ouvrir le dossier de mes arbres',
  'trees.delete': 'Supprimer cet arbre',
  'trees.people.one': '{n} personne',
  'trees.people.other': '{n} personnes',
  'trees.confirmDelete': 'Supprimer « {name} » ? Il sera rangé dans la corbeille de Banyan (dossier .trash, voir « Ouvrir le dossier de mes arbres »).',

  'rel.parent': 'Parent',
  'rel.parent.M': 'Père',
  'rel.parent.F': 'Mère',
  'rel.parent.X': 'Parent non binaire',
  'rel.parent.word': 'parent',
  'rel.sibling': 'Frère / sœur',
  'rel.sibling.M': 'Frère',
  'rel.sibling.F': 'Sœur',
  'rel.sibling.X': 'Adelphe non binaire',
  'rel.sibling.word': 'frère ou sœur',
  'rel.child': 'Enfant',
  'rel.child.M': 'Fils',
  'rel.child.F': 'Fille',
  'rel.child.X': 'Enfant non binaire',
  'rel.child.word': 'enfant',
  'rel.spouse': 'Conjoint·e',
  'rel.spouse.M': 'Conjoint',
  'rel.spouse.F': 'Conjointe',
  'rel.spouse.X': 'Conjoint·e non binaire',
  'rel.spouse.word': 'conjoint·e',
  'menu.addTo': 'Ajouter à ',
  'menu.linkExisting': 'Relier à une personne déjà présente dans l’arbre',
  'menu.childOf': 'Enfant de ',
  'menu.back': 'Retour',
  'card.add': 'Ajouter un proche',

  'pick.link': 'Cliquez sur la personne à relier comme {word} de {name}',
  'pick.merge': 'Cliquez sur le doublon de {name} : ses informations seront fusionnées dans cette fiche',
  'pick.cancel': 'Annuler (Échap)',

  'panel.noDates': 'Dates inconnues',
  'panel.close': 'Fermer (Échap)',
  'panel.main': 'Personne principale',
  'photo.add': 'Ajouter une photo (cliquez ou déposez une image)',
  'photo.change': 'Changer la photo',
  'photo.remove': 'Retirer',
  'photo.error': "Impossible d'ajouter la photo : {msg}",
  'sex.M': 'Homme',
  'sex.F': 'Femme',
  'sex.X': 'Non binaire',
  'field.firstName': 'Prénom(s)',
  'field.lastName': 'Nom',
  'field.birthDate': 'Naissance',
  'field.birthDate.hint': 'ex. 1850, vers 1850',
  'field.birthPlace': 'Lieu de naissance',
  'field.deathDate': 'Décès',
  'field.deathPlace': 'Lieu de décès',
  'field.notes': 'Notes',
  'field.occupation': 'Profession',
  'field.verify': 'À vérifier',
  'field.verify.title': 'Marquer cette personne : des informations sont à confirmer',
  'list.parents': 'Parents',
  'list.spouses': 'Conjoint·e·s',
  'list.children': 'Enfants',
  'list.siblings': 'Adelphes',
  'list.add': 'Ajouter : {who}',
  'list.none': 'Aucun pour l’instant',
  'act.center': 'Centrer',
  'act.setMain': 'Personne principale',
  'act.setMain.title': 'Le bouton en bas à droite recentre sur elle ; liseré doré sur sa carte',
  'act.merge': 'Fusionner…',
  'act.merge.title': 'Quand deux fiches désignent en fait la même personne',
  'act.delete': 'Supprimer',
  'toast.merged': 'Fiches fusionnées',
  'toast.deleted': '{name} supprimé·e',
  'toast.deletedUnknown': 'Personne supprimée',
  'toast.undo': 'Annuler',

  'tool.undo': 'Annuler (Ctrl+Z)',
  'tool.redo': 'Rétablir (Ctrl+Maj+Z)',
  'menu.title': 'Menu',
  'menu.language': 'Langue',
  'menu.darkTheme': 'Thème sombre',
  'menu.couples': 'Couples',
  'couples.F': 'Femme à gauche',
  'couples.M': 'Homme à gauche',
  'couples.free': 'Au plus lisible',
  'menu.lineage': 'Ancêtres directs seulement',
  'menu.toCheck': 'À vérifier',
  'toCheck.none': 'Personne n’est marqué',
  'toast.lineageOff': 'Tout l’arbre est de nouveau affiché',
  'tool.focusMain': 'Centrer sur la personne principale',
  'tool.fit': 'Voir tout l’arbre',
  'status.saving': 'Enregistrement…',
  'status.saved': 'Enregistré',
  'status.error': 'Enregistrement impossible : Banyan est-il toujours lancé ?',
  'toast.saveError': "Impossible d'enregistrer : la fenêtre de Banyan a-t-elle été fermée ? Nouvel essai en cours…",
  'toast.saveRecovered': 'Enregistrement rétabli',
  'toast.openError': "Impossible d'ouvrir cet arbre : {msg}",

  'empty.lead': 'Commencez par une première personne. Seul son genre est nécessaire : le reste pourra venir plus tard.',
  'empty.M': 'Un homme',
  'empty.F': 'Une femme',
  'empty.X': 'ou une personne non binaire',
  'empty.import': 'Importer un fichier…',
  'empty.sample': 'Voir un exemple',
  'offline':
    'Banyan doit être lancé avec son script de démarrage pour pouvoir enregistrer vos arbres : start.command (Mac), start.bat (Windows) ou start.sh (Linux), dans le dossier de Banyan.',
  hint: 'Glisser : déplacer · Molette : zoomer · Survoler une carte puis + : ajouter un proche · Clic : fiche · Double-clic : centrer',

  'sample.about1855': 'vers 1855',
  'sample.motherUnknown': 'Mère inconnue.',
};

const DICTS: Record<Lang, Record<Key, string>> = { en, fr };
const STORAGE_KEY = 'banyan.lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    /* private browsing: fall back to the browser language */
  }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export let lang: Lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

/** Text for `key` in the current language; `{name}` placeholders are filled from `vars`. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return DICTS[lang][key].replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Singular or plural form: `key.one` or `key.other`, with `{n}` filled in. */
export const plural = (key: 'trees.people', n: number) => t(n === 1 ? `${key}.one` : `${key}.other`, { n });

/** Remembers the language; the caller reloads the page to apply it everywhere. */
export function saveLang(next: Lang): void {
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* private browsing: the choice simply isn't remembered */
  }
}

/**
 * Fills the static HTML: data-i18n="key" sets the text, data-i18n-title and
 * data-i18n-placeholder set those attributes.
 */
export function translatePage(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n as Key)));
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle as Key)));
  root
    .querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')
    .forEach((el) => (el.placeholder = t(el.dataset.i18nPlaceholder as Key)));
}
