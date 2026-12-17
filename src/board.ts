// The board: one HTML card per person, SVG links per family.
// Dragging pans the view, the wheel zooms around the cursor.

import { t } from './i18n';
import { Family, Person, Tree, displayName, emptyTree, isUnknown, lifespan } from './model';
import { CARD_H, CARD_W, Layout, ROW_H } from './layout';
import { icon } from './icons';
import { avatar, fillAvatar } from './avatar';

export interface BoardEvents {
  click(id: string): void;
  dblclick(id: string): void;
  background(): void;
  plus(id: string, button: HTMLElement): void;
  photo(id: string, file: File): void;
}

interface CardView {
  el: HTMLDivElement;
  x: number; // displayed position (glides toward the target)
  y: number;
}

const SVG = 'http://www.w3.org/2000/svg';
const AVATAR = 40; // avatar size on a card, in pixels

export class Board {
  readonly layout = new Layout();

  private world = document.createElement('div');
  private bands = document.createElement('div');
  private svg = document.createElementNS(SVG, 'svg');
  private cards = new Map<string, CardView>();
  private links: { fam: Family; path: SVGPathElement; couple: SVGPathElement }[] = [];
  private tree: Tree = emptyTree();
  private selected: string | null = null;
  private main: string | null = null;

  // View: translation, then zoom.
  private tx = 0;
  private ty = 0;
  private k = 1;
  private camGoal: { tx: number; ty: number; k: number } | null = null;
  private animating = false;

  constructor(private el: HTMLElement, private ev: BoardEvents) {
    el.classList.add('board');
    this.world.className = 'world';
    this.svg.classList.add('links');
    this.bands.className = 'bands';
    this.world.append(this.bands, this.svg);
    el.append(this.world);

    let drag: { x: number; y: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      drag = { x: e.clientX, y: e.clientY, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      el.classList.add('panning');
      this.camGoal = null;
      this.tx += dx;
      this.ty += dy;
      drag.x = e.clientX;
      drag.y = e.clientY;
      this.applyView();
    });
    el.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const wasClick = !drag.moved;
      drag = null;
      el.classList.remove('panning');
      if (!wasClick) return;
      const id = this.cardAt(e);
      if (id) this.ev.click(id);
      else this.ev.background();
    });
    el.addEventListener('dblclick', (e) => {
      const id = this.cardAt(e);
      if (id) this.ev.dblclick(id);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    this.applyView();
  }

  // ------------------------------------------------------------ Public API

  setTree(t: Tree, anchor?: string): void {
    this.tree = t;
    this.layout.setTree(t, anchor);

    for (const [id, c] of this.cards) {
      if (t.people[id]) continue;
      c.el.remove();
      this.cards.delete(id);
    }
    for (const p of Object.values(t.people)) {
      let c = this.cards.get(p.id);
      if (!c) {
        // A new card appears where the person it was added from is.
        const from = anchor ? this.cards.get(anchor) : undefined;
        c = { el: this.createCard(p.id), x: from?.x ?? this.layout.x.get(p.id)!, y: from?.y ?? this.layout.y(p.id) };
        this.cards.set(p.id, c);
      }
      this.styleCard(c.el, p);
    }
    this.drawBands(t);

    this.svg.replaceChildren();
    this.links = Object.values(t.families).map((fam) => {
      const couple = document.createElementNS(SVG, 'path');
      couple.classList.add('couple');
      const path = document.createElementNS(SVG, 'path');
      path.classList.add('kin');
      this.svg.append(couple, path);
      return { fam, path, couple };
    });
    this.animate();
  }

  /** Loads a whole tree, without animation, and frames it. */
  load(t: Tree): void {
    this.layout.reset();
    for (const c of this.cards.values()) c.el.remove();
    this.cards.clear();
    this.setTree(t);
    for (const [id, c] of this.cards) {
      c.x = this.layout.x.get(id)!;
      c.y = this.layout.y(id);
    }
    this.draw();
    this.fit(false);
  }

  setSelected(id: string | null): void {
    this.selected = id;
    for (const [cid, c] of this.cards) c.el.classList.toggle('selected', cid === id);
  }

  /** Main person: gold border. */
  setMain(id: string | null): void {
    this.main = id;
    for (const [cid, c] of this.cards) c.el.classList.toggle('main', cid === id);
  }

  /** Centers the view on a person (changing the zoom if `k` is given). */
  focus(id: string, k = this.k): void {
    const x = this.layout.x.get(id);
    if (x === undefined) return;
    const { width, height } = this.el.getBoundingClientRect();
    this.camGoal = { k, tx: width / 2 - x * k, ty: height / 2 - this.layout.y(id) * k };
    this.animate();
  }

  /** Frames the whole tree. */
  fit(smooth = true): void {
    const ids = [...this.cards.keys()];
    const { width, height } = this.el.getBoundingClientRect();
    if (!ids.length) {
      this.camGoal = { k: 1, tx: width / 2, ty: height / 2 };
    } else {
      const xs = ids.map((id) => this.layout.x.get(id)!);
      const ys = ids.map((id) => this.layout.y(id));
      const x0 = Math.min(...xs) - CARD_W / 2 - 110, x1 = Math.max(...xs) + CARD_W / 2;
      const y0 = Math.min(...ys) - CARD_H / 2, y1 = Math.max(...ys) + CARD_H / 2;
      const k = Math.min(1.1, (width - 120) / (x1 - x0), (height - 160) / (y1 - y0));
      this.camGoal = { k, tx: width / 2 - ((x0 + x1) / 2) * k, ty: height / 2 + 20 - ((y0 + y1) / 2) * k };
    }
    if (smooth) this.animate();
    else {
      Object.assign(this, this.camGoal);
      this.camGoal = null;
      this.applyView();
    }
  }

  // ----------------------------------------------------------------- Internals

  private createCard(id: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.id = id;
    el.style.width = `${CARD_W}px`;
    el.style.height = `${CARD_H}px`;
    const plus = document.createElement('button');
    plus.className = 'add';
    plus.title = t('card.add');
    plus.append(icon('plus', 14));
    plus.addEventListener('click', (e) => {
      e.stopPropagation();
      this.ev.plus(id, plus);
    });
    const text = document.createElement('div');
    text.className = 'text';
    text.append(document.createElement('div'), document.createElement('div'));
    text.children[0].className = 'name';
    text.children[1].className = 'dates';
    const flag = document.createElement('span');
    flag.className = 'flag';
    flag.title = t('field.verify');
    flag.append(icon('flag', 11));
    el.append(avatar(this.tree.people[id], AVATAR), text, plus, flag);
    // Dropping an image on a card makes it the person's photo.
    el.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      el.classList.add('drop');
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drop');
      const f = e.dataTransfer?.files[0];
      if (f) this.ev.photo(id, f);
    });
    this.world.append(el);
    return el;
  }

  private styleCard(el: HTMLDivElement, p: Person): void {
    for (const s of ['M', 'F', 'X']) el.classList.toggle(s, p.sex === s);
    el.classList.toggle('unknown', isUnknown(p));
    el.classList.toggle('selected', p.id === this.selected);
    el.classList.toggle('main', p.id === this.main);
    el.classList.toggle('verify', !!p.verify);
    fillAvatar(el.children[0] as HTMLElement, p, AVATAR);
    const text = el.children[1];
    text.children[0].textContent = displayName(p);
    text.children[1].textContent = [lifespan(p), p.occupation].filter(Boolean).join(' · ');
    el.title = [displayName(p), p.occupation, p.verify ? `⚑ ${t('field.verify')}` : ''].filter(Boolean).join('\n');
  }

  /**
   * One band per generation, every other one lightly shaded, with the range of
   * birth years of the row on the left: generations read at a glance.
   */
  private drawBands(t: Tree): void {
    const L = this.layout;
    const ids = Object.keys(t.people);
    this.bands.replaceChildren();
    if (!ids.length) return;
    const xs = ids.map((id) => L.x.get(id)!);
    const left = Math.min(...xs) - CARD_W / 2 - 40;
    const right = Math.max(...xs) + CARD_W / 2 + 40;
    const rows = new Map<number, number[]>();
    for (const id of ids) {
      const l = L.levels.get(id) ?? 0;
      const y = t.people[id].birthDate?.match(/\d{4}/)?.[0];
      rows.set(l, [...(rows.get(l) ?? []), ...(y ? [Number(y)] : [])]);
    }
    for (const [l, years] of rows) {
      const band = document.createElement('div');
      band.className = 'band' + (l % 2 ? ' odd' : '');
      band.style.transform = `translate(${left}px, ${l * ROW_H - ROW_H / 2}px)`;
      band.style.width = `${right - left}px`;
      band.style.height = `${ROW_H}px`;
      if (years.length) {
        const a = Math.min(...years), b = Math.max(...years);
        const label = document.createElement('span');
        label.textContent = a === b ? String(a) : `${a} – ${b}`;
        band.append(label);
      }
      this.bands.append(band);
    }
  }

  private cardAt(e: MouseEvent): string | null {
    const card = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('.card');
    return card?.dataset.id ?? null;
  }

  private zoomAt(mx: number, my: number, factor: number): void {
    const k = Math.min(2.5, Math.max(0.12, this.k * factor));
    this.camGoal = null;
    this.tx = mx - ((mx - this.tx) * k) / this.k;
    this.ty = my - ((my - this.ty) * k) / this.k;
    this.k = k;
    this.applyView();
  }

  private applyView(): void {
    this.world.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.k})`;
  }

  /** Glides cards and view toward their targets, then stops. */
  private animate(): void {
    if (this.animating) return;
    this.animating = true;
    const step = () => {
      let moving = false;
      for (const [id, c] of this.cards) {
        const gx = this.layout.x.get(id)!;
        const gy = this.layout.y(id);
        c.x += (gx - c.x) * 0.2;
        c.y += (gy - c.y) * 0.2;
        if (Math.abs(gx - c.x) > 0.3 || Math.abs(gy - c.y) > 0.3) moving = true;
        else {
          c.x = gx;
          c.y = gy;
        }
      }
      if (this.camGoal) {
        const g = this.camGoal;
        this.tx += (g.tx - this.tx) * 0.2;
        this.ty += (g.ty - this.ty) * 0.2;
        this.k += (g.k - this.k) * 0.2;
        if (Math.abs(g.tx - this.tx) + Math.abs(g.ty - this.ty) + Math.abs(g.k - this.k) * 100 < 0.5) {
          Object.assign(this, g);
          this.camGoal = null;
        } else moving = true;
        this.applyView();
      }
      this.draw();
      if (moving) requestAnimationFrame(step);
      else this.animating = false;
    };
    requestAnimationFrame(step);
  }

  /**
   * Two sibling groups on the same row whose bars overlap must not blur
   * together: their bars are shifted vertically (one "lane" each).
   */
  private lanes(gap: number): Map<string, number> {
    const pos = (id: string) => this.cards.get(id)!;
    const rows = new Map<number, { id: string; a: number; b: number }[]>();
    for (const { fam } of this.links) {
      if (!fam.children.length) continue;
      const C = fam.children.map(pos);
      const xs = C.map((c) => c.x);
      const P = fam.parents.map(pos);
      xs.push(P.length ? P.reduce((s, p) => s + p.x, 0) / P.length : xs[0]);
      const key = Math.round(Math.min(...C.map((c) => c.y)) / 10);
      rows.set(key, [...(rows.get(key) ?? []), { id: fam.id, a: Math.min(...xs), b: Math.max(...xs) }]);
    }
    const out = new Map<string, number>();
    for (const bars of rows.values()) {
      bars.sort((u, v) => u.a - v.a);
      // Groups of overlapping bars; within each, one lane per bar.
      let group: typeof bars = [];
      let end = -Infinity;
      const flush = () => {
        const step = Math.min(10, (gap * 0.6) / Math.max(1, group.length - 1));
        group.forEach((g, i) => out.set(g.id, (i - (group.length - 1) / 2) * step));
        group = [];
      };
      for (const bar of bars) {
        if (bar.a > end + 2) flush();
        group.push(bar);
        end = Math.max(end, bar.b);
      }
      flush();
    }
    return out;
  }

  private draw(): void {
    for (const c of this.cards.values()) {
      c.el.style.transform = `translate(${c.x - CARD_W / 2}px, ${c.y - CARD_H / 2}px)`;
    }
    const pos = (id: string) => this.cards.get(id)!;
    const gap = ROW_H - CARD_H;
    const lanes = this.lanes(gap);
    for (const { fam, path, couple } of this.links) {
      const off = lanes.get(fam.id) ?? 0;
      const P = fam.parents.map(pos);
      const C = fam.children.map(pos);
      let d = '';
      let jx: number, jy: number;
      if (P.length) {
        jx = P.reduce((s, p) => s + p.x, 0) / P.length;
        jy = Math.max(...P.map((p) => p.y)) + CARD_H / 2 + gap / 2;
        if (C.length) jy = Math.min(...C.map((c) => c.y)) - CARD_H / 2 - gap / 2 + off;
        if (P.length === 2 && Math.abs(P[0].y - P[1].y) < 1) {
          // Couple on the same row: a line between the cards; descendants start from its middle.
          const [l, r] = P[0].x < P[1].x ? [P[0], P[1]] : [P[1], P[0]];
          couple.setAttribute('d', `M${l.x + CARD_W / 2},${l.y}H${r.x - CARD_W / 2}`);
          if (C.length) d += `M${jx},${l.y}V${jy}`;
        } else {
          couple.setAttribute('d', P.length === 2 ? `M${P[0].x},${P[0].y}L${P[1].x},${P[1].y}` : '');
          if (C.length) for (const p of P) d += `M${p.x},${p.y + CARD_H / 2}V${jy}H${jx}`;
        }
      } else {
        // Siblings with unknown parents: a plain bar above the children.
        couple.setAttribute('d', '');
        jx = C.reduce((s, c) => s + c.x, 0) / C.length;
        jy = Math.min(...C.map((c) => c.y)) - CARD_H / 2 - gap / 2 + off;
      }
      for (const c of C) {
        const top = c.y - CARD_H / 2;
        d += `M${jx},${jy}V${Math.max(jy, top - gap / 2 + off)}H${c.x}V${top}`;
      }
      path.setAttribute('d', d);
    }
  }
}
