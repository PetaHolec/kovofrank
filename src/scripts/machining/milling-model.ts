/**
 * Frézování: dráha nástroje pro kapsu s kruhovým ostrůvkem a vrtání (bez DOM a bez three).
 * Souřadnice bloku v mm: x vpravo, z k obsluze, y nahoru, horní plocha y = 0. Rozměry jsou schéma.
 * Ruční frézka: kontura sousledně se nedělá (vůle šroubu), proto nesousledně:
 * stěna kapsy ve směru hodin při pohledu shora, ostrůvek proti směru.
 */
export const BLOCK = { hx: 60, hz: 50, h: 40 };
export const POCKET = { hx: 42, hz: 34, rc: 10, depth: 14 };
export const BOSS_R = 14;
export const CUTTER_R = 5;
export const DRILL_R = 4;
export const HOLE_DEPTH = 24;
export const HOLES: [number, number][] = [[-51, -41], [51, -41], [51, 41], [-51, 41]];
export const CLEAR = 6;
export const STAGE_AT = [0, 0.14, 0.74];

export interface PathPt { x: number; y: number; z: number; p: number; cut: boolean; tool: 0 | 1; label: string }

const ALLOW = 0.8;
const pts: { x: number; y: number; z: number; cut: boolean; tool: 0 | 1; label: string; stage: number; w: number }[] = [];
const add = (x: number, y: number, z: number, cut: boolean, label: string, stage: number, tool: 0 | 1 = 0, w = 1) =>
  pts.push({ x, y, z, cut, tool, label, stage, w });

const D = -POCKET.depth;
const ix = POCKET.hx - CUTTER_R - ALLOW, iz = POCKET.hz - CUTTER_R - ALLOW;
const icr = POCKET.rc - CUTTER_R - ALLOW; // poloměr rohu pro střed nástroje
const bossOff = BOSS_R + CUTTER_R + ALLOW;

// najetí: nad začátek, rampa podél x
add(-34, 40, -24, false, 'najetí', 0, 0, 0.4);
add(-34, 2, -24, false, 'najetí', 0, 0, 0.6);
add(-4, D, -24, true, 'rampa do hloubky', 0);
add(-34, D, -24, true, 'rampa do hloubky', 0, 0, 0.5);

// kapsa: řádky podél x, mezi nimi krok po z, kolem ostrůvku po oblouku
const rows: number[] = [];
for (let z = -iz; z <= iz + 1e-6; z += (2 * iz) / 8) rows.push(z);
const xLimit = (z: number) => {
  const ex = Math.abs(z) - (iz - icr);
  return ex > 0 ? ix - icr + Math.sqrt(Math.max(0, icr * icr - ex * ex)) : ix;
};
rows.forEach((z, k) => {
  const xl = xLimit(z);
  const dir = k % 2 === 0 ? 1 : -1;
  const lab = `kapsa · řádek ${k + 1}/${rows.length}`;
  const a = -dir * xl, b = dir * xl;
  if (Math.abs(z) < bossOff) {
    const bx = Math.sqrt(bossOff * bossOff - z * z);
    add(a, D, z, true, lab, 1);
    add(-dir * bx, D, z, true, lab, 1);
    // oblouk kolem ostrůvku po vzdálenější straně
    const a0 = Math.atan2(z, -dir * bx), a1 = Math.atan2(z, dir * bx);
    let da = a1 - a0;
    const side = z >= 0 ? 1 : -1; // jít přes kladné z, když je řádek v kladném z
    if (Math.sign(Math.sin(a0 + da / 2)) !== side) da = da > 0 ? da - 2 * Math.PI : da + 2 * Math.PI;
    for (let i = 1; i <= 16; i++) {
      const t = a0 + (da * i) / 16;
      add(Math.cos(t) * bossOff, D, Math.sin(t) * bossOff, true, lab, 1);
    }
    add(b, D, z, true, lab, 1);
  } else {
    add(a, D, z, true, lab, 1);
    add(b, D, z, true, lab, 1);
  }
});

// kontura stěny: středem nástroje po ofsetu R, ve směru hodin při pohledu shora (+x, +z, −x, −z)
const cx = POCKET.hx - CUTTER_R, cz = POCKET.hz - CUTTER_R, cr = POCKET.rc - CUTTER_R;
const contour: [number, number][] = [];
const arc = (ox: number, oz: number, a0: number, a1: number) => {
  for (let i = 0; i <= 6; i++) {
    const t = a0 + ((a1 - a0) * i) / 6;
    contour.push([ox + Math.cos(t) * cr, oz + Math.sin(t) * cr]);
  }
};
// start vpředu vpravo, kde skončil poslední řádek; ve směru hodin shora: vpředu −x, vlevo −z, vzadu +x, vpravo +z
contour.push([cx - cr, cz]);
arc(-(cx - cr), cz - cr, Math.PI / 2, Math.PI);
arc(-(cx - cr), -(cz - cr), Math.PI, (3 * Math.PI) / 2);
arc(cx - cr, -(cz - cr), -Math.PI / 2, 0);
arc(cx - cr, cz - cr, 0, Math.PI / 2);
for (const [x, z] of contour) add(x, D, z, true, 'kontura kapsy', 1);
// k ostrůvku přes vyčištěnou plochu (mimo ostrůvek), pak kolem proti směru hodin shora
const br = BOSS_R + CUTTER_R;
add(br + 4, D, 0, true, 'kontura ostrůvku', 1);
for (let i = 0; i <= 40; i++) {
  const t = -(i / 40) * 2 * Math.PI; // z míří k obsluze (na půdorysu dolů): klesající úhel = proti směru hodin
  add(Math.cos(t) * br, D, Math.sin(t) * br, true, 'kontura ostrůvku', 1);
}
add(br + 3, D, 0, true, 'kontura ostrůvku', 1, 0, 0.3);
add(br + 3, 60, 0, false, 'výjezd, výměna nástroje', 2, 0, 0.8);
// vrták
add(HOLES[0][0], 60, HOLES[0][1], false, 'výměna nástroje', 2, 1, 0.8);
HOLES.forEach(([x, z], i) => {
  const lab = `díra ${i + 1}/${HOLES.length}`;
  add(x, 2, z, false, lab, 2, 1, 0.4);
  add(x, -HOLE_DEPTH, z, true, lab, 2, 1, 1);
  add(x, 4, z, false, lab, 2, 1, 0.4);
  if (i < HOLES.length - 1) add(HOLES[i + 1][0], 4, HOLES[i + 1][1], false, lab, 2, 1, 0.5);
});
add(HOLES[3][0], 40, HOLES[3][1], false, 'hotovo', 2, 1, 0.4);

// čas: každá fáze má svůj úsek postupu, uvnitř podle délky (s váhou)
const stageRange: [number, number][] = [[0.015, 0.14], [0.14, 0.72], [0.74, 0.985]];
export const PATH: PathPt[] = [];
{
  const len: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    len.push(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * b.w);
  }
  for (let s = 0; s < 3; s++) {
    const idx = pts.map((q, i) => i).filter((i) => pts[i].stage === s);
    const total = idx.reduce((acc, i) => acc + len[i], 0);
    let acc = 0;
    for (const i of idx) {
      acc += len[i];
      const [p0, p1] = stageRange[s];
      PATH[i] = { ...pts[i], p: p0 + (p1 - p0) * (acc / total) };
    }
  }
  PATH[0].p = 0;
}

export interface ToolPos { x: number; y: number; z: number; tool: number; cutting: boolean; label: string; i: number; t: number }
export function toolAt(p: number): ToolPos {
  p = Math.min(1, Math.max(0, p));
  let lo = 1, hi = PATH.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (PATH[m].p < p) lo = m + 1;
    else hi = m;
  }
  const b = PATH[lo], a = PATH[lo - 1];
  const t = b.p > a.p ? Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p))) : 1;
  // výměna nástroje: přepnout až nahoře
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    tool: b.tool === a.tool ? b.tool : t < 0.5 ? a.tool : b.tool,
    cutting: b.cut && t > 0 && t < 1, label: b.label, i: lo, t,
  };
}
export function stageOf(p: number) {
  return p >= STAGE_AT[2] ? 2 : p >= STAGE_AT[1] ? 1 : 0;
}

/* ---------- pole „čas řezu“ ---------- */
export const FIELD_W = 512, FIELD_H = 428;
export const UNCUT = 2;
export interface Field { t: Float32Array; d: Float32Array; mc: Float32Array; ms: Float32Array }
let cached: Field | null = null;

/** Razítkuje kruh nástroje podél dráhy: t = první postup, kdy je buňka odebraná; d = hloubka. */
export async function buildField(): Promise<Field> {
  if (cached) return cached;
  let slice = performance.now();
  const N = FIELD_W * FIELD_H;
  const f: Field = { t: new Float32Array(N).fill(UNCUT), d: new Float32Array(N), mc: new Float32Array(N), ms: new Float32Array(N) };
  const sx = FIELD_W / (2 * BLOCK.hx), sz = FIELD_H / (2 * BLOCK.hz);
  const MARK = 1.25; // rozteč stop po zubech (mm), jen vizuální
  let s = 0;
  for (let i = 1; i < PATH.length; i++) {
    const a = PATH[i - 1], b = PATH[i];
    if (!b.cut) continue;
    if (performance.now() - slice > 12) {
      await new Promise((r) => setTimeout(r, 0));
      slice = performance.now();
    }
    const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const Lxz = Math.hypot(b.x - a.x, b.z - a.z) || 1e-6;
    const dx = (b.x - a.x) / Lxz, dz = (b.z - a.z) / Lxz;
    const steps = Math.max(1, Math.ceil(L / 0.25));
    const R = b.tool ? DRILL_R : CUTTER_R;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const cx = a.x + (b.x - a.x) * u, cy = a.y + (b.y - a.y) * u, cz = a.z + (b.z - a.z) * u;
      if (cy >= 0) continue;
      const pt = a.p + (b.p - a.p) * u;
      const sc = s + Lxz * u;
      const i0 = Math.max(0, Math.floor((cx - R + BLOCK.hx) * sx) - 1), i1 = Math.min(FIELD_W - 1, Math.ceil((cx + R + BLOCK.hx) * sx) + 1);
      const j0 = Math.max(0, Math.floor((cz - R + BLOCK.hz) * sz) - 1), j1 = Math.min(FIELD_H - 1, Math.ceil((cz + R + BLOCK.hz) * sz) + 1);
      for (let j = j0; j <= j1; j++) {
        const qz = (j + 0.5) / sz - BLOCK.hz - cz;
        for (let ii = i0; ii <= i1; ii++) {
          const qx = (ii + 0.5) / sx - BLOCK.hx - cx;
          const r2 = qx * qx + qz * qz;
          if (r2 > R * R) continue;
          const c = j * FIELD_W + ii;
          if (pt < f.t[c]) f.t[c] = pt;
          if (-cy > f.d[c]) f.d[c] = -cy;
          if (!b.tool) {
            const lat = -qx * dz + qz * dx, al = qx * dx + qz * dz;
            const ph = ((sc + al - Math.sqrt(Math.max(0, R * R - lat * lat))) / MARK) * Math.PI * 2;
            f.mc[c] = Math.cos(ph);
            f.ms[c] = Math.sin(ph);
          }
        }
      }
    }
    s += Lxz;
  }
  // hloubku rozšířit o 2 buňky ven, ať bilineární filtr nezvedá dno u stěny
  for (let it = 0; it < 2; it++) {
    const d0 = f.d.slice();
    for (let j = 1; j < FIELD_H - 1; j++)
      for (let i = 1; i < FIELD_W - 1; i++) {
        const c = j * FIELD_W + i;
        if (d0[c] > 0) continue;
        const m = Math.max(d0[c - 1], d0[c + 1], d0[c - FIELD_W], d0[c + FIELD_W]);
        if (m > 0) f.d[c] = m;
      }
  }
  cached = f;
  return f;
}

/** Výška povrchu v bodě (pro dopad třísek). */
export function heightAt(f: Field, p: number, x: number, z: number): number {
  const i = Math.floor(((x + BLOCK.hx) / (2 * BLOCK.hx)) * FIELD_W), j = Math.floor(((z + BLOCK.hz) / (2 * BLOCK.hz)) * FIELD_H);
  if (i < 0 || j < 0 || i >= FIELD_W || j >= FIELD_H) return -Infinity;
  const c = j * FIELD_W + i;
  return f.t[c] <= p ? -f.d[c] : 0;
}

/** Dráha shora pro SVG: jen řezné úseky (hloubka), jako seznam bodů s postupem. */
export function planPolyline(): { x: number; z: number; p: number; cut: boolean; tool: number }[] {
  return PATH.map((q) => ({ x: q.x, z: q.z, p: q.p, cut: q.cut && q.y < 0, tool: q.tool }));
}
