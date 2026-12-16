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

/**
 * Generation level of each person: increasing toward descendants.
 *
 * 1. Partners are grouped to share a level, unless that would make the order
 *    impossible (e.g. a union across generations of the same family): that
 *    couple is then simply linked diagonally.
 * 2. Top-down: each group right below its parents.
 * 3. Bottom-up: each group right above its children, which brings "married-in"
 *    lineages (no known ancestors) to the right level.
 * 4. People without children settle back under their parents.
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
  for (const x of [...g.order].reverse()) {
    const ks = [...g.kids.get(x)!];
    if (ks.length) L.set(x, Math.min(...ks.map(lv)) - 1);
  }
  for (const x of g.order) {
    const ps = [...g.parents.get(x)!];
    if (!g.kids.get(x)!.size && ps.length) L.set(x, Math.max(...ps.map(lv)) + 1);
  }
  return new Map(ids.map((id) => [id, L.get(find(id))!]));
}

export class Layout {
  /** Target x of each card's center. */
  readonly x = new Map<string, number>();
  levels = new Map<string, number>();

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
    const shape = JSON.stringify([Object.keys(t.people).sort(), Object.values(t.families).map((f) => [f.parents, f.children])]);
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
    // Final pass, generation by generation from the top: put each block back in
    // the order of its parents (siblings stay grouped under their parents, even
    // if a child was added on the wrong side), then pack without overlap.
    const lv = (b: string[]) => this.levels.get(b[0]) ?? 0;
    rows.sort((a, b) => lv(a[0]) - lv(b[0]));
    const famOf = new Map<string, Family>();
    for (const fam of fams) for (const c of fam.children) famOf.set(c, fam);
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
        if (b.length < 2) continue;
        const c = wantOf(b);
        const cost = (order: string[]) =>
          order.reduce((sum, id, i) => {
            const w = want(id);
            return sum + (w === undefined ? 0 : Math.abs(c + (i - (order.length - 1) / 2) * SLOT - w));
          }, 0);
        if (cost([...b].reverse()) < cost(b)) b.reverse();
      }
      const items = row
        .map((b) => ({ b, want: wantOf(b), now: avg(b) }))
        .sort((u, v) => u.want - v.want || u.now - v.now);
      this.pack(items.map((i) => i.b), items.map((i) => i.want));
    }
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
        if (b.length > 1 && cost([...b].reverse()) < cost(b)) b.reverse();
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
