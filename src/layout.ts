// Placing cards on the board.
//
// - Vertical: the generation, computed from constraints (a child is always
//   below their parents, partners are aligned when possible). We don't count
//   from a root: with endogamy, a person can be at different distances
//   depending on the path, and that must stay consistent.
// - Horizontal: each child is pulled under their parents, each couple side by
//   side, then cards on a row are spread apart so they don't overlap. We start
//   from the previous positions: adding someone doesn't reshuffle everything.

import { Family, Tree, relativesOf } from './model';

export const CARD_W = 200;
export const CARD_H = 62;
export const ROW_H = 130;
const SLOT = CARD_W + 28; // minimum distance between two card centers on a row

/** Typical gap between a parent's and a child's birth, to place unrelated branches. */
const GENERATION_YEARS = 28;

/**
 * Generation level of each person: increasing toward descendants.
 *
 * 1. Partners are grouped to share a level, unless that would make the order
 *    impossible (e.g. a union across generations of the same family): that
 *    couple is then simply linked diagonally.
 * 2. A first valid placement: each group right below its parents.
 * 3. Then whole branches slide up or down as long as it shortens parent-child
 *    links: a lineage that only joins the tree through a marriage many
 *    generations down comes down to the right row, a childless person settles
 *    under their parents. (The "network simplex" idea used to draw graphs:
 *    the sum of parent-to-child gaps is made as small as possible.)
 * 4. Branches that aren't connected at all are aligned by birth years.
 */
export function computeLevels(t: Tree): Map<string, number> {
  const ids = Object.keys(t.people);
  const fams = Object.values(t.families);

  // Union-find of couples.
  const root = new Map(ids.map((id) => [id, id]));
  const find = (id: string): string => {
    let r = id;
    while (root.get(r) !== r) r = root.get(r)!; // no path compression: a merge must be undoable
    return r;
  };

  const groupGraph = () => {
    const kids = new Map<string, Set<string>>();
    const parents = new Map<string, Set<string>>();
    for (const id of ids) {
      const g = find(id);
      if (!kids.has(g)) {
        kids.set(g, new Set());
        parents.set(g, new Set());
      }
    }
    for (const f of fams) {
      for (const p of f.parents) {
        for (const c of f.children) {
          const gp = find(p);
          const gc = find(c);
          kids.get(gp)!.add(gc);
          parents.get(gc)!.add(gp);
        }
      }
    }
    // Topological order; null if there's a cycle (or a group that is its own parent).
    const indeg = new Map([...parents].map(([g, ps]) => [g, ps.size]));
    const order: string[] = [];
    const queue = [...indeg].filter(([, d]) => d === 0).map(([g]) => g);
    while (queue.length) {
      const g = queue.shift()!;
      order.push(g);
      for (const k of kids.get(g)!) {
        indeg.set(k, indeg.get(k)! - 1);
        if (indeg.get(k) === 0) queue.push(k);
      }
    }
    return order.length === kids.size ? { kids, parents, order } : null;
  };

  for (const f of fams) {
    if (f.parents.length !== 2) continue;
    const [a, b] = f.parents.map(find);
    if (a === b) continue;
    root.set(b, a);
    if (!groupGraph()) root.set(b, b); // this grouping would be contradictory: undo it
  }

  const g = groupGraph()!;
  const L = new Map<string, number>();
  const lv = (x: string) => L.get(x)!;
  for (const x of g.order) {
    const ps = [...g.parents.get(x)!];
    L.set(x, ps.length ? Math.max(...ps.map(lv)) + 1 : 0);
  }

  // Parent → child links between groups, weighted by how many people they join.
  const weight = new Map<string, number>();
  for (const f of fams) {
    for (const p of f.parents) {
      for (const c of f.children) {
        const k = find(p) + '\n' + find(c);
        weight.set(k, (weight.get(k) ?? 0) + 1);
      }
    }
  }
  const edges = [...weight].map(([k, w]) => {
    const [p, c] = k.split('\n');
    return { p, c, w };
  });
  const slack = (e: { p: string; c: string }) => lv(e.c) - lv(e.p) - 1;

  // Slide branches: a "branch" is a set of groups whose links are all at their
  // shortest; moving it as one keeps those, and changes only the links to the
  // rest. Each move strictly lowers the total gap, so this ends.
  for (let round = 0; round < 10 * g.order.length + 10; round++) {
    const comp = new Map(g.order.map((x) => [x, x]));
    const top = (x: string): string => {
      let r = x;
      while (comp.get(r) !== r) r = comp.get(r)!;
      comp.set(x, r);
      return r;
    };
    for (const e of edges) {
      if (slack(e) !== 0) continue;
      const a = top(e.p);
      const b = top(e.c);
      if (a !== b) comp.set(a, b);
    }
    // The links of each branch to the rest of the tree.
    const members = new Map<string, string[]>();
    for (const x of g.order) members.set(top(x), [...(members.get(top(x)) ?? []), x]);
    const outer = new Map<string, typeof edges>();
    for (const e of edges) {
      const cp = top(e.p);
      const cc = top(e.c);
      if (cp === cc) continue;
      outer.set(cp, [...(outer.get(cp) ?? []), e]);
      outer.set(cc, [...(outer.get(cc) ?? []), e]);
    }
    let moved = false;
    for (const [c, es] of outer) {
      // Measured now: an earlier move in this round may have changed these links.
      let inW = 0, outW = 0, inMin = Infinity, outMin = Infinity;
      for (const e of es) {
        const s = slack(e);
        if (top(e.p) === c) (outW += e.w), (outMin = Math.min(outMin, s));
        else (inW += e.w), (inMin = Math.min(inMin, s));
      }
      const d = outW > inW && outMin > 0 ? outMin : inW > outW && inMin > 0 ? -inMin : 0;
      if (!d) continue;
      for (const x of members.get(c)!) L.set(x, lv(x) + d);
      moved = true;
    }
    if (!moved) break;
  }

  const levels = new Map(ids.map((id) => [id, L.get(find(id))!]));
  alignByBirth(t, levels);
  const min = Math.min(...levels.values());
  for (const [id, l] of levels) levels.set(id, l - min);
  return levels;
}

const birthYear = (t: Tree, id: string): number | undefined => {
  const y = t.people[id].birthDate?.match(/\d{4}/)?.[0];
  return y ? Number(y) : undefined;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Separate trees in one file (no link between them) are shifted so that people
 * born around the same time sit on the same row, using the biggest one as reference.
 */
function alignByBirth(t: Tree, levels: Map<string, number>): void {
  const adj = new Map<string, string[]>(Object.keys(t.people).map((id) => [id, []]));
  for (const f of Object.values(t.families)) {
    const all = [...f.parents, ...f.children];
    for (const a of all) for (const b of all) if (a !== b) adj.get(a)!.push(b);
  }
  const seen = new Set<string>();
  const comps: string[][] = [];
  for (const id of adj.keys()) {
    if (seen.has(id)) continue;
    const comp: string[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const c = stack.pop()!;
      comp.push(c);
      for (const n of adj.get(c)!) if (!seen.has(n)) (seen.add(n), stack.push(n));
    }
    comps.push(comp);
  }
  if (comps.length < 2) return;
  const dated = (comp: string[]) => comp.filter((id) => birthYear(t, id) !== undefined);
  comps.sort((a, b) => dated(b).length - dated(a).length || b.length - a.length);
  const ref = dated(comps[0]);
  if (!ref.length) return;
  // Year a person of level 0 would be born, in the reference tree.
  const base = median(ref.map((id) => birthYear(t, id)! - GENERATION_YEARS * levels.get(id)!));
  for (const comp of comps.slice(1)) {
    const ds = dated(comp);
    if (!ds.length) continue;
    const shift = Math.round(median(ds.map((id) => (birthYear(t, id)! - base) / GENERATION_YEARS - levels.get(id)!)));
    for (const id of comp) levels.set(id, levels.get(id)! + shift);
  }
}

/** Who stands on the left in a woman-man couple; `null`: whichever crosses fewer lines. */
export type CoupleSide = 'F' | 'M' | null;

export class Layout {
  /** Target x of each card's center. */
  readonly x = new Map<string, number>();
  levels = new Map<string, number>();
  coupleSide: CoupleSide = 'F';
  /** Couples whose direction is fixed by `coupleSide`. */
  private locked = new Set<string[]>();

  /** Y of a card's center. */
  y(id: string): number {
    return (this.levels.get(id) ?? 0) * ROW_H;
  }

  reset(): void {
    this.x.clear();
    this.shape = '';
  }

  private shape = '';

  /** Recomputes positions; a new card starts from `anchor` or from a relative. */
  setTree(t: Tree, anchor?: string): void {
    // Editing a name, a date or a photo doesn't change the layout: we only
    // recompute when family links changed (otherwise the tree drifts).
    const sexes = this.coupleSide ? Object.values(t.people).map((p) => p.sex).join('') : '';
    const shape = JSON.stringify([
      Object.keys(t.people).sort(),
      Object.values(t.families).map((f) => [f.parents, f.children]),
      this.coupleSide,
      sexes,
    ]);
    if (shape === this.shape) return;
    this.shape = shape;

    this.levels = computeLevels(t);
    for (const id of [...this.x.keys()]) if (!t.people[id]) this.x.delete(id);
    const kept = [...this.x.keys()];
    const mean = (ids: string[]) => ids.reduce((s, id) => s + this.x.get(id)!, 0) / ids.length;
    const before = kept.length ? mean(kept) : 0;

    let next = 0;
    for (const id of Object.keys(t.people)) {
      if (this.x.has(id)) continue;
      const base = [anchor, ...relativesOf(t, id)].map((r) => (r ? this.x.get(r) : undefined)).find((v) => v !== undefined);
      this.x.set(id, base !== undefined ? base + SLOT * 0.6 : next++ * SLOT);
    }
    this.relax(t);
    // Cards already there stay, on average, where they were: no overall drift.
    if (kept.length) {
      const dx = before - mean(kept);
      for (const [id, v] of this.x) this.x.set(id, v + dx);
    }
  }

  private relax(t: Tree): void {
    const ids = Object.keys(t.people);
    const fams = Object.values(t.families);
    const X = this.x;
    const rows = this.blocks(t);
    this.locked.clear();
    if (this.coupleSide) {
      for (const row of rows) {
        for (const b of row) {
          if (b.length !== 2) continue;
          const s = b.map((id) => t.people[id].sex);
          if (!s.includes('F') || !s.includes('M')) continue;
          if (s[0] !== this.coupleSide) b.reverse();
          this.locked.add(b);
        }
      }
    }
    const avg = (xs: string[]) => xs.reduce((s, id) => s + X.get(id)!, 0) / xs.length;

    for (let iter = 0; iter < 300; iter++) {
      const f = new Map(ids.map((id) => [id, 0]));
      const push = (id: string, v: number) => f.set(id, f.get(id)! + v);
      for (const fam of fams) {
        if (!fam.parents.length && fam.children.length > 1) {
          // Siblings with unknown parents: they pull toward each other.
          const cx = avg(fam.children);
          for (const c of fam.children) push(c, (cx - X.get(c)!) * 0.1);
        }
        if (!fam.parents.length || !fam.children.length) continue;
        const px = avg(fam.parents);
        const cx = avg(fam.children);
        for (const c of fam.children) push(c, (px - X.get(c)!) * 0.15);
        for (const p of fam.parents) push(p, (cx - X.get(p)!) * 0.08);
      }
      for (const id of ids) X.set(id, X.get(id)! + f.get(id)!);
      // Where each person would like to be: under their parents, otherwise where they are.
      const pref = new Map(ids.map((id) => [id, X.get(id)!]));
      for (const fam of fams) if (fam.parents.length) for (const c of fam.children) pref.set(c, avg(fam.parents));
      this.separate(rows, iter === 299 ? 50 : 3, pref);
    }
    // Final passes. From the top: each block back in the order of its parents
    // (siblings stay grouped under their parents, even if a child was added on
    // the wrong side), packed without overlap. Then from the bottom, so that
    // couples with no known parents line up above their children; then from
    // the top again, which decides.
    const lv = (b: string[]) => this.levels.get(b[0]) ?? 0;
    rows.sort((a, b) => lv(a[0]) - lv(b[0]));
    const famOf = new Map<string, Family>();
    for (const fam of fams) for (const c of fam.children) famOf.set(c, fam);
    const kidsOf = new Map<string, string[]>();
    for (const fam of fams) for (const p of fam.parents) kidsOf.set(p, [...(kidsOf.get(p) ?? []), ...fam.children]);
    const down = () => {
      for (const row of rows) {
        // Wanted position: under their parents; otherwise near their siblings;
        // otherwise (married in) none: the rest of the block decides.
        const want = (id: string): number | undefined => {
          const fam = famOf.get(id);
          if (!fam) return undefined;
          if (fam.parents.length) return avg(fam.parents);
          const sibs = fam.children.filter((c) => c !== id);
          return sibs.length ? avg(sibs) : undefined;
        };
        const wantOf = (b: string[]) => {
          const ws = b.map(want).filter((w): w is number => w !== undefined);
          return ws.length ? ws.reduce((s, w) => s + w, 0) / ws.length : avg(b);
        };
        // Direction of each couple: each partner on their own family's side.
        for (const b of row) {
          if (b.length < 2 || this.locked.has(b)) continue;
          const c = wantOf(b);
          const cost = (order: string[]) =>
            order.reduce((sum, id, i) => {
              const w = want(id);
              return sum + (w === undefined ? 0 : Math.abs(c + (i - (order.length - 1) / 2) * SLOT - w));
            }, 0);
          if (cost([...b].reverse()) < cost(b)) b.reverse();
        }
        this.place(row, wantOf);
      }
    };
    const up = () => {
      for (const row of [...rows].reverse()) {
        this.place(row, (b) => {
          const kids = b.flatMap((id) => kidsOf.get(id) ?? []);
          return kids.length ? avg(kids) : avg(b);
        });
      }
    };
    down();
    up();
    down();

    // Couples with no known parents can stand anywhere on their row: try other
    // places, keep what crosses fewer lines. (With "woman on the left",
    // it's often the wife's family that has to move to the left.)
    const free = (b: string[]) =>
      b.every((id) => {
        const fam = famOf.get(id);
        return !fam || !fam.parents.length;
      });
    // (siblings with unknown parents move along)
    const withSibs = (b: string[]) => [...new Set(b.flatMap((id) => [id, ...(famOf.get(id)?.children ?? [])]))];
    let best = this.crossings(fams);
    const deadline = Date.now() + 120; // big trees: stop searching, keep the best found so far
    for (let pass = 0; pass < 3 && best > 0 && Date.now() < deadline; pass++) {
      let improved = false;
      for (const row of rows) {
        for (const A of row.filter(free)) {
          // Try it just left and just right of each other block of the row.
          for (const B of row) {
            if (B === A || best === 0 || Date.now() > deadline) continue;
            for (const side of [-1, 1]) {
              const target = avg(B) + side * (((A.length + B.length) * SLOT) / 2 + 1);
              const d = target - avg(A);
              const saved = new Map(X);
              for (const id of withSibs(A)) X.set(id, X.get(id)! + d);
              down();
              const c = this.crossings(fams);
              if (c < best) {
                best = c;
                improved = true;
              } else for (const [id, v] of saved) X.set(id, v);
            }
          }
        }
      }
      if (!improved) break;
    }
  }

  /** How many parent-to-child lines cross between consecutive rows. */
  private crossings(fams: Family[]): number {
    const lv = (id: string) => this.levels.get(id) ?? 0;
    const byRow = new Map<number, { px: number; cx: number; fam: string }[]>();
    for (const f of fams) {
      if (!f.parents.length) continue;
      const px = f.parents.reduce((s, p) => s + this.x.get(p)!, 0) / f.parents.length;
      const l = Math.max(...f.parents.map(lv));
      for (const c of f.children) {
        if (lv(c) !== l + 1) continue;
        byRow.set(l, [...(byRow.get(l) ?? []), { px, cx: this.x.get(c)!, fam: f.id }]);
      }
    }
    let n = 0;
    for (const segs of byRow.values()) {
      for (let i = 0; i < segs.length; i++) {
        for (let j = i + 1; j < segs.length; j++) {
          const a = segs[i], b = segs[j];
          if (a.fam !== b.fam && (a.px - b.px) * (a.cx - b.cx) < 0) n++;
        }
      }
    }
    return n;
  }

  /** Orders a row's blocks by wanted position, then packs them. */
  private place(row: string[][], wantOf: (b: string[]) => number): void {
    const now = (b: string[]) => b.reduce((s, id) => s + this.x.get(id)!, 0) / b.length;
    const items = row.map((b) => ({ b, want: wantOf(b), now: now(b) })).sort((u, v) => u.want - v.want || u.now - v.now);
    this.pack(
      items.map((i) => i.b),
      items.map((i) => i.want),
    );
  }

  /**
   * Places blocks in a fixed order, each as close as possible to its wanted
   * position, without overlap (groups that collide merge and center together).
   */
  private pack(blocks: string[][], want: number[]): void {
    type G = { first: number; last: number; width: number; sum: number; n: number; start: number };
    // ("pool adjacent violators" algorithm: the least-squares optimum)
    const groups: G[] = [];
    let offset = 0;
    const offs: number[] = [];
    blocks.forEach((b, i) => {
      offs.push(offset);
      offset += b.length * SLOT;
      // Block i sits at S + offs[i]; S wanted by this block alone, then averaged over the group.
      let g: G = { first: i, last: i, width: b.length * SLOT, sum: want[i] - ((b.length - 1) * SLOT) / 2 - offs[i], n: 1, start: 0 };
      g.start = g.sum / g.n;
      while (groups.length) {
        const prev = groups[groups.length - 1];
        if (prev.start <= g.start) break; // each block is at start + offs[i]: increasing shift = no overlap
        groups.pop();
        g = { first: prev.first, last: g.last, width: prev.width + g.width, sum: prev.sum + g.sum, n: prev.n + g.n, start: 0 };
        g.start = g.sum / g.n;
      }
      groups.push(g);
    });
    for (const g of groups) {
      for (let i = g.first; i <= g.last; i++) {
        const x0 = g.start + offs[i];
        blocks[i].forEach((id, k) => this.x.set(id, x0 + k * SLOT));
      }
    }
  }

  /**
   * Splits each row into blocks: a couple (or a chain of remarriages) on the
   * same row forms a block whose cards stay together, partners side by side.
   */
  private blocks(t: Tree): string[][][] {
    const lv = (id: string) => this.levels.get(id) ?? 0;
    const adj = new Map<string, string[]>(Object.keys(t.people).map((id) => [id, []]));
    for (const f of Object.values(t.families)) {
      if (f.parents.length !== 2) continue;
      const [a, b] = f.parents;
      if (lv(a) !== lv(b)) continue;
      adj.get(a)!.push(b);
      adj.get(b)!.push(a);
    }
    const seen = new Set<string>();
    const rows = new Map<number, string[][]>();
    for (const id of adj.keys()) {
      if (seen.has(id)) continue;
      const comp: string[] = [];
      const stack = [id];
      seen.add(id);
      while (stack.length) {
        const c = stack.pop()!;
        comp.push(c);
        for (const n of adj.get(c)!) if (!seen.has(n)) (seen.add(n), stack.push(n));
      }
      // A chain (A–B–C) keeps its traversal order, so B stays in the middle.
      const isPath = comp.every((c) => adj.get(c)!.length <= 2) && comp.some((c) => adj.get(c)!.length <= 1);
      let block = comp;
      if (isPath && comp.length > 2) {
        block = [comp.find((c) => adj.get(c)!.length <= 1)!];
        while (block.length < comp.length) {
          const last = block[block.length - 1];
          block.push(adj.get(last)!.find((n) => !block.includes(n))!);
        }
      }
      rows.set(lv(id), [...(rows.get(lv(id)) ?? []), block]);
    }
    return [...rows.values()];
  }

  /** Glues each block back together, then spreads overlapping neighbours apart. */
  private separate(rows: string[][][], passes: number, pref: Map<string, number>): void {
    const X = this.x;
    for (const row of rows) {
      const center = new Map<string[], number>();
      for (const b of row) {
        const c = b.reduce((s, id) => s + X.get(id)!, 0) / b.length;
        // Block direction: the one that puts everyone closest to their preferred spot
        // (keeps two partners from each ending up under the other's family).
        const cost = (order: string[]) =>
          order.reduce((s, id, i) => s + Math.abs(c + (i - (order.length - 1) / 2) * SLOT - pref.get(id)!), 0);
        if (b.length > 1 && !this.locked.has(b) && cost([...b].reverse()) < cost(b)) b.reverse();
        center.set(b, c);
      }
      for (let k = 0; k < passes; k++) {
        row.sort((a, b) => center.get(a)! - center.get(b)!);
        let moved = false;
        for (let i = 0; i + 1 < row.length; i++) {
          const A = row[i], B = row[i + 1];
          const o = ((A.length + B.length) * SLOT) / 2 - (center.get(B)! - center.get(A)!);
          if (o > 0.5) {
            center.set(A, center.get(A)! - o / 2);
            center.set(B, center.get(B)! + o / 2);
            moved = true;
          }
        }
        if (!moved) break;
      }
      for (const b of row) {
        const start = center.get(b)! - ((b.length - 1) * SLOT) / 2;
        b.forEach((id, i) => X.set(id, start + i * SLOT));
      }
    }
  }
}
