// Modèle de données de Banyan.
//
// Une personne n'a qu'un champ obligatoire : son genre. Tout le reste est optionnel.
// Les liens ne sont jamais stockés comme « frère » ou « parent » : on stocke des
// familles (0 à 2 parents, N enfants), à la manière de GEDCOM. Frères, sœurs,
// conjoints et parents s'en déduisent, et une même personne n'existe qu'une fois,
// ce qui permet les boucles (implexe, endogamie) sans dupliquer personne.

/** Genre : homme, femme, ou non binaire (X). */
export type Sex = 'M' | 'F' | 'X';
export type Relation = 'parent' | 'sibling' | 'child' | 'spouse';

export interface Person {
  id: string;
  sex: Sex;
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  birthPlace?: string;
  deathDate?: string;
  deathPlace?: string;
  notes?: string;
  /** Identifiant de la photo dans arbres/photos.jsonl (tiré de son contenu). */
  photo?: string;
}

export type PersonField = Exclude<keyof Person, 'id' | 'sex'>;
export const PERSON_FIELDS: PersonField[] = [
  'firstName', 'lastName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'notes', 'photo',
];

export interface Family {
  id: string;
  parents: string[]; // 0, 1 ou 2
  children: string[];
}

export interface Tree {
  app: 'banyan';
  version: 1;
  name?: string;
  /** Personne principale (liseré doré). Absente : la première personne entrée. */
  root?: string;
  people: Record<string, Person>;
  families: Record<string, Family>;
}

/** Erreur « métier » : son message est montré tel quel à l'utilisateur. */
export class TreeError extends Error {}

export interface OpResult {
  tree: Tree;
  created?: string;
}

const uniq = <T>(xs: T[]) => [...new Set(xs)];

export const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function emptyTree(name?: string): Tree {
  return { app: 'banyan', version: 1, name, people: {}, families: {} };
}

// ---------------------------------------------------------------- Requêtes

export function parentFamily(t: Tree, id: string): Family | undefined {
  for (const f of Object.values(t.families)) if (f.children.includes(id)) return f;
  return undefined;
}

/** Familles dans lesquelles la personne est parent (ses unions). */
export function unions(t: Tree, id: string): Family[] {
  return Object.values(t.families).filter((f) => f.parents.includes(id));
}

export function parentsOf(t: Tree, id: string): string[] {
  return parentFamily(t, id)?.parents ?? [];
}

export function childrenOf(t: Tree, id: string): string[] {
  return uniq(unions(t, id).flatMap((f) => f.children));
}

export function spousesOf(t: Tree, id: string): string[] {
  return uniq(unions(t, id).flatMap((f) => f.parents)).filter((p) => p !== id);
}

/** Frères et sœurs, demi-frères et demi-sœurs compris. */
export function siblingsOf(t: Tree, id: string): string[] {
  const pf = parentFamily(t, id);
  if (!pf) return [];
  const viaParents = pf.parents.flatMap((p) => childrenOf(t, p));
  return uniq([...pf.children, ...viaParents]).filter((c) => c !== id);
}

export function relativesOf(t: Tree, id: string): string[] {
  return uniq([...parentsOf(t, id), ...spousesOf(t, id), ...childrenOf(t, id), ...siblingsOf(t, id)]);
}

/** La personne principale : celle choisie, sinon la première entrée dans l'arbre. */
export function mainPerson(t: Tree): string | null {
  if (t.root && t.people[t.root]) return t.root;
  return Object.keys(t.people)[0] ?? null;
}

export function displayName(p?: Person): string {
  if (!p) return '?';
  return [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || '?';
}

export const isUnknown = (p: Person) => !p.firstName && !p.lastName;

const yearOf = (s?: string) => s?.match(/\d{3,4}/)?.[0];

/** « 1850 – 1920 », « ° 1850 », « † 1920 » ou chaîne vide. Les dates sont du texte libre. */
export function lifespan(p: Person): string {
  const b = yearOf(p.birthDate);
  const d = yearOf(p.deathDate);
  if (b && d) return `${b} – ${d}`;
  if (b) return `${b} –`;
  if (d) return `? – ${d}`;
  return '';
}

// ------------------------------------------------- Cohérence de l'arbre

/** Vérifie les invariants. Lève une TreeError au premier problème. */
export function validate(t: Tree): void {
  const childOf = new Map<string, string>();
  const kids = new Map<string, string[]>();
  for (const f of Object.values(t.families)) {
    if (f.parents.length > 2) throw new TreeError('Une famille ne peut pas avoir plus de deux parents.');
    for (const id of [...f.parents, ...f.children]) {
      if (!t.people[id]) throw new TreeError(`Lien vers une personne inexistante (${id}).`);
    }
    for (const c of f.children) {
      if (f.parents.includes(c)) throw new TreeError('Une personne ne peut pas être son propre parent.');
      const other = childOf.get(c);
      if (other && other !== f.id) {
        throw new TreeError(`${displayName(t.people[c])} aurait deux couples de parents différents.`);
      }
      childOf.set(c, f.id);
    }
    for (const p of f.parents) kids.set(p, [...(kids.get(p) ?? []), ...f.children]);
  }

  // Aucun cycle : personne ne peut être son propre ancêtre.
  // Les boucles « en losange » (implexe) restent permises : ce n'est pas un cycle.
  const state = new Map<string, 1 | 2>(); // 1 = en cours, 2 = terminé
  for (const start of Object.keys(t.people)) {
    if (state.has(start)) continue;
    state.set(start, 1);
    const stack: [string, number][] = [[start, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const ks = kids.get(top[0]) ?? [];
      if (top[1] < ks.length) {
        const k = ks[top[1]++];
        const s = state.get(k);
        if (s === 1) throw new TreeError("Ce lien ferait de quelqu'un son propre ancêtre.");
        if (!s) {
          state.set(k, 1);
          stack.push([k, 0]);
        }
      } else {
        state.set(top[0], 2);
        stack.pop();
      }
    }
  }
}

/** Nettoie l'arbre : doublons, familles vides ou redondantes. */
export function normalize(t: Tree): void {
  if (t.root && !t.people[t.root]) delete t.root; // personne principale supprimée
  for (const f of Object.values(t.families)) {
    f.parents = uniq(f.parents.filter((id) => t.people[id]));
    f.children = uniq(f.children.filter((id) => t.people[id]));
  }
  // Un même couple = une seule famille.
  const byCouple = new Map<string, Family>();
  for (const f of Object.values(t.families)) {
    if (f.parents.length !== 2) continue;
    const key = [...f.parents].sort().join('|');
    const other = byCouple.get(key);
    if (other) {
      other.children = uniq([...other.children, ...f.children]);
      delete t.families[f.id];
    } else byCouple.set(key, f);
  }
  for (const f of Object.values(t.families)) {
    const useless =
      (f.parents.length === 0 && f.children.length <= 1) || // pas de parent, pas de fratrie
      (f.parents.length === 1 && f.children.length === 0); // « union » avec personne, sans enfant
    if (useless) delete t.families[f.id];
  }
}

// ---------------------------------------------------------- Opérations
// Chaque opération travaille sur une copie, la nettoie et la valide :
// en cas d'erreur, l'arbre d'origine n'est jamais touché.

function finish(t: Tree, created?: string): OpResult {
  normalize(t);
  validate(t);
  return { tree: t, created };
}

function newPerson(t: Tree, sex: Sex): string {
  const id = uid('p');
  t.people[id] = { id, sex };
  return id;
}

function newFamily(t: Tree, parents: string[], children: string[]): Family {
  const f: Family = { id: uid('f'), parents, children };
  t.families[f.id] = f;
  return f;
}

function ensureParentFamily(t: Tree, id: string): Family {
  return parentFamily(t, id) ?? newFamily(t, [], [id]);
}

/** Fusionne la famille b dans a, si leurs parents sont compatibles (2 au plus en tout). */
function mergeFamilies(t: Tree, a: Family, b: Family): void {
  if (a === b) return;
  const parents = uniq([...a.parents, ...b.parents]);
  if (parents.length > 2) {
    throw new TreeError('Impossible : ces personnes ont déjà des parents différents.');
  }
  a.parents = parents;
  a.children = uniq([...a.children, ...b.children]);
  delete t.families[b.id];
}

function attachChild(t: Tree, f: Family, child: string): void {
  const pf = parentFamily(t, child);
  if (pf) mergeFamilies(t, f, pf);
  else f.children.push(child);
}

export function createRoot(t: Tree, sex: Sex): OpResult {
  const tt = structuredClone(t);
  return finish(tt, newPerson(tt, sex));
}

/**
 * Ajoute un proche à `anchor` : une nouvelle personne (on donne son genre),
 * ou une personne déjà présente ({ existing }), ce qui permet de refermer des boucles.
 * Pour un enfant, `unionId` choisit le couple parent ('new' = autre parent inconnu).
 */
export function addRelative(
  t: Tree,
  anchor: string,
  rel: Relation,
  target: Sex | { existing: string },
  unionId?: string,
): OpResult {
  const tt = structuredClone(t);
  const x = typeof target === 'string' ? newPerson(tt, target) : target.existing;
  if (x === anchor) throw new TreeError('Une personne ne peut pas être liée à elle-même.');
  if (!tt.people[x]) throw new TreeError('Personne introuvable.');

  switch (rel) {
    case 'parent': {
      const f = ensureParentFamily(tt, anchor);
      if (f.parents.includes(x)) throw new TreeError('Ce lien existe déjà.');
      if (f.parents.length >= 2) throw new TreeError('Cette personne a déjà deux parents.');
      f.parents.push(x);
      break;
    }
    case 'sibling': {
      if (siblingsOf(tt, anchor).includes(x)) throw new TreeError('Ce lien existe déjà.');
      attachChild(tt, ensureParentFamily(tt, anchor), x);
      break;
    }
    case 'child': {
      let f: Family | undefined;
      if (unionId && unionId !== 'new') f = tt.families[unionId];
      else if (!unionId) f = unions(tt, anchor)[0];
      f ??= newFamily(tt, [anchor], []);
      if (f.children.includes(x)) throw new TreeError('Ce lien existe déjà.');
      attachChild(tt, f, x);
      break;
    }
    case 'spouse': {
      if (spousesOf(tt, anchor).includes(x)) throw new TreeError('Ce lien existe déjà.');
      // Si anchor a des enfants avec un parent inconnu, ce conjoint devient cet autre parent.
      const solo = unions(tt, anchor).find((f) => f.parents.length === 1);
      if (solo) solo.parents.push(x);
      else newFamily(tt, [anchor, x], []);
      break;
    }
  }
  return finish(tt, x);
}

export interface UnionChoice {
  id: string; // id de famille, ou 'new'
  label: string;
}

/** Pour ajouter un enfant : faut-il demander avec qui ? null = choix évident. */
export function childUnionChoices(t: Tree, id: string): UnionChoice[] | null {
  const us = unions(t, id);
  if (us.length === 0) return null;
  const solo = us.find((f) => f.parents.length === 1);
  if (us.length === 1 && solo) return null;
  const choices: UnionChoice[] = us.map((f) => {
    const sp = f.parents.find((p) => p !== id);
    return { id: f.id, label: sp ? `avec ${displayName(t.people[sp])}` : 'avec un parent inconnu' };
  });
  if (!solo) choices.push({ id: 'new', label: 'avec un autre parent (inconnu)' });
  return choices;
}

export function setMainPerson(t: Tree, id: string): OpResult {
  if (!t.people[id]) throw new TreeError('Personne introuvable.');
  return finish({ ...structuredClone(t), root: id });
}

export function updatePerson(t: Tree, id: string, patch: Partial<Omit<Person, 'id'>>): OpResult {
  const tt = structuredClone(t);
  const p = tt.people[id] as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === '' || v === undefined || v === null) delete p[k];
    else p[k] = v;
  }
  return finish(tt);
}

export function removePerson(t: Tree, id: string): OpResult {
  const tt = structuredClone(t);
  delete tt.people[id];
  return finish(tt);
}

/**
 * Fusionne `drop` dans `keep` : utile quand on découvre que deux fiches sont
 * la même personne, ce qui est la façon naturelle dont les boucles apparaissent.
 */
export function mergePeople(t: Tree, keep: string, drop: string): OpResult {
  if (keep === drop) throw new TreeError("C'est la même personne.");
  const tt = structuredClone(t);
  const k = tt.people[keep];
  const d = tt.people[drop];
  if (!k || !d) throw new TreeError('Personne introuvable.');
  if (k.sex !== d.sex) throw new TreeError('Impossible de fusionner deux personnes de genre différent.');

  for (const f of PERSON_FIELDS) {
    if (f === 'notes' && k.notes && d.notes) k.notes = `${k.notes}\n\n${d.notes}`;
    else if (!k[f] && d[f]) k[f] = d[f];
  }

  const pk = parentFamily(tt, keep);
  const pd = parentFamily(tt, drop);
  const swap = (ids: string[]) => uniq(ids.map((i) => (i === drop ? keep : i)));
  for (const f of Object.values(tt.families)) {
    f.parents = swap(f.parents);
    f.children = swap(f.children);
  }
  if (pk && pd && pk !== pd) mergeFamilies(tt, pk, pd);
  if (mainPerson(tt) === drop) tt.root = keep; // le doublon était la personne principale
  delete tt.people[drop];
  return finish(tt);
}
