// Banyan's data model.
//
// A person has a single required field: their gender. Everything else is optional.
// Links are never stored as "brother" or "parent": we store families (0 to 2
// parents, N children), GEDCOM-style. Siblings, partners and parents are derived
// from them, and each person exists only once, which allows loops (pedigree
// collapse, endogamy) without duplicating anyone.

import { t as tr } from './i18n';

/** Gender: male, female, or non-binary (X). */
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
  occupation?: string;
  notes?: string;
  /** Flagged as needing a check (doubtful information, to confirm). */
  verify?: boolean;
  /** Id of the photo in trees/photos.jsonl (derived from its content). */
  photo?: string;
}

export type PersonField = Exclude<keyof Person, 'id' | 'sex'>;
/** The fields typed as text. */
export type TextField = Exclude<PersonField, 'verify'>;
export const PERSON_FIELDS: PersonField[] = [
  'firstName', 'lastName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'occupation', 'notes', 'photo', 'verify',
];

export interface Family {
  id: string;
  parents: string[]; // 0, 1 or 2
  children: string[];
}

export interface Tree {
  app: 'banyan';
  version: 1;
  name?: string;
  /** Main person (gold border). Missing: the first person entered. */
  root?: string;
  people: Record<string, Person>;
  families: Record<string, Family>;
}

/** A domain error: its (translated) message is shown to the user as is. */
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

// ---------------------------------------------------------------- Queries

export function parentFamily(t: Tree, id: string): Family | undefined {
  for (const f of Object.values(t.families)) if (f.children.includes(id)) return f;
  return undefined;
}

/** Families in which the person is a parent (their unions). */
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

/** Siblings, half-siblings included. */
export function siblingsOf(t: Tree, id: string): string[] {
  const pf = parentFamily(t, id);
  if (!pf) return [];
  const viaParents = pf.parents.flatMap((p) => childrenOf(t, p));
  return uniq([...pf.children, ...viaParents]).filter((c) => c !== id);
}

export function relativesOf(t: Tree, id: string): string[] {
  return uniq([...parentsOf(t, id), ...spousesOf(t, id), ...childrenOf(t, id), ...siblingsOf(t, id)]);
}

/** The main person: the one chosen, otherwise the first one entered. */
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

/** "1850 – 1920", "1850 –", "? – 1920" or empty. Dates are free text. */
export function lifespan(p: Person): string {
  const b = yearOf(p.birthDate);
  const d = yearOf(p.deathDate);
  if (b && d) return `${b} – ${d}`;
  if (b) return `${b} –`;
  if (d) return `? – ${d}`;
  return '';
}

// ------------------------------------------------- Tree consistency

/** Checks the invariants. Throws a TreeError on the first problem. */
export function validate(t: Tree): void {
  const childOf = new Map<string, string>();
  const kids = new Map<string, string[]>();
  for (const f of Object.values(t.families)) {
    if (f.parents.length > 2) throw new TreeError(tr('err.tooManyParents'));
    for (const id of [...f.parents, ...f.children]) {
      if (!t.people[id]) throw new TreeError(tr('err.missingPerson', { id }));
    }
    for (const c of f.children) {
      if (f.parents.includes(c)) throw new TreeError(tr('err.ownParent'));
      const other = childOf.get(c);
      if (other && other !== f.id) {
        throw new TreeError(tr('err.twoParentFamilies', { name: displayName(t.people[c]) }));
      }
      childOf.set(c, f.id);
    }
    for (const p of f.parents) kids.set(p, [...(kids.get(p) ?? []), ...f.children]);
  }

  // No cycle: nobody can be their own ancestor.
  // Diamond-shaped loops (pedigree collapse) are allowed: they aren't cycles.
  const state = new Map<string, 1 | 2>(); // 1 = in progress, 2 = done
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
        if (s === 1) throw new TreeError(tr('err.cycle'));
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

/** Cleans the tree up: duplicates, empty or redundant families. */
export function normalize(t: Tree): void {
  if (t.root && !t.people[t.root]) delete t.root; // main person was deleted
  for (const f of Object.values(t.families)) {
    f.parents = uniq(f.parents.filter((id) => t.people[id]));
    f.children = uniq(f.children.filter((id) => t.people[id]));
  }
  // One couple = one family.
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
      (f.parents.length === 0 && f.children.length <= 1) || // no parent, no siblings
      (f.parents.length === 1 && f.children.length === 0); // "union" with nobody, no child
    if (useless) delete t.families[f.id];
  }
}

// ---------------------------------------------------------- Operations
// Each operation works on a copy, cleans it up and validates it:
// on error, the original tree is never touched.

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

/** Merges family b into a, if their parents are compatible (2 at most in total). */
function mergeFamilies(t: Tree, a: Family, b: Family): void {
  if (a === b) return;
  const parents = uniq([...a.parents, ...b.parents]);
  if (parents.length > 2) {
    throw new TreeError(tr('err.parentsDiffer'));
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
 * Adds a relative to `anchor`: a new person (given their gender), or someone
 * already in the tree ({ existing }), which is how loops get closed.
 * For a child, `unionId` picks the parent couple ('new' = another, unknown parent).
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
  if (x === anchor) throw new TreeError(tr('err.self'));
  if (!tt.people[x]) throw new TreeError(tr('err.notFound'));

  switch (rel) {
    case 'parent': {
      const f = ensureParentFamily(tt, anchor);
      if (f.parents.includes(x)) throw new TreeError(tr('err.exists'));
      if (f.parents.length >= 2) throw new TreeError(tr('err.twoParents'));
      f.parents.push(x);
      break;
    }
    case 'sibling': {
      if (siblingsOf(tt, anchor).includes(x)) throw new TreeError(tr('err.exists'));
      attachChild(tt, ensureParentFamily(tt, anchor), x);
      break;
    }
    case 'child': {
      let f: Family | undefined;
      if (unionId && unionId !== 'new') f = tt.families[unionId];
      else if (!unionId) f = unions(tt, anchor)[0];
      f ??= newFamily(tt, [anchor], []);
      if (f.children.includes(x)) throw new TreeError(tr('err.exists'));
      attachChild(tt, f, x);
      break;
    }
    case 'spouse': {
      if (spousesOf(tt, anchor).includes(x)) throw new TreeError(tr('err.exists'));
      // If anchor has children with an unknown parent, this partner becomes that other parent.
      const solo = unions(tt, anchor).find((f) => f.parents.length === 1);
      if (solo) solo.parents.push(x);
      else newFamily(tt, [anchor, x], []);
      break;
    }
  }
  return finish(tt, x);
}

export interface UnionChoice {
  id: string; // family id, or 'new'
  label: string;
}

/** When adding a child: do we need to ask with whom? null = obvious choice. */
export function childUnionChoices(t: Tree, id: string): UnionChoice[] | null {
  const us = unions(t, id);
  if (us.length === 0) return null;
  const solo = us.find((f) => f.parents.length === 1);
  if (us.length === 1 && solo) return null;
  const choices: UnionChoice[] = us.map((f) => {
    const sp = f.parents.find((p) => p !== id);
    return { id: f.id, label: sp ? tr('union.with', { name: displayName(t.people[sp]) }) : tr('union.unknown') };
  });
  if (!solo) choices.push({ id: 'new', label: tr('union.new') });
  return choices;
}

export function setMainPerson(t: Tree, id: string): OpResult {
  if (!t.people[id]) throw new TreeError(tr('err.notFound'));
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
 * Merges `drop` into `keep`: for when two records turn out to be the same
 * person, which is the natural way loops appear.
 */
export function mergePeople(t: Tree, keep: string, drop: string): OpResult {
  if (keep === drop) throw new TreeError(tr('err.samePerson'));
  const tt = structuredClone(t);
  const k = tt.people[keep];
  const d = tt.people[drop];
  if (!k || !d) throw new TreeError(tr('err.notFound'));
  if (k.sex !== d.sex) throw new TreeError(tr('err.mergeGender'));

  for (const f of PERSON_FIELDS) {
    if (f === 'notes' && k.notes && d.notes) k.notes = `${k.notes}\n\n${d.notes}`;
    else if (!k[f] && d[f]) (k as unknown as Record<string, unknown>)[f] = d[f];
  }

  const pk = parentFamily(tt, keep);
  const pd = parentFamily(tt, drop);
  const swap = (ids: string[]) => uniq(ids.map((i) => (i === drop ? keep : i)));
  for (const f of Object.values(tt.families)) {
    f.parents = swap(f.parents);
    f.children = swap(f.children);
  }
  if (pk && pd && pk !== pd) mergeFamilies(tt, pk, pd);
  if (mainPerson(tt) === drop) tt.root = keep; // the duplicate was the main person
  delete tt.people[drop];
  return finish(tt);
}
