/**
 * Soustružení: čistá kinematika a tvar dílu (bez DOM a bez three).
 * Používá ji 3D scéna, SVG alternativa i SSR finálního stavu.
 *
 * Souřadnice v mm. x = osa vřetena, 0 = čelo čelistí sklíčidla, + ke koníku.
 * Nůž stojí na straně obsluhy, špička ve výšce osy. r = poloměr řezu.
 *
 * Závit: dvouchodý trapézový, levý (jako skutečný díl d 65 mm z fotogalerie).
 * Levý závit při chodu vřetena vpřed: nůž jede od sklíčidla ke koníku.
 * Rozteč a stoupání nejsou nikde vypsané, jen d 65 mm. Ostatní míry jsou schéma.
 */

export const LEAD = 20; // stoupání (dvouchodý: 2 × rozteč)
export const PITCH = LEAD / 2;
export const STARTS = 2;
export const R_THREAD = 32.5; // d 65 mm
export const H3 = 5.5; // hloubka profilu
export const ROOT_HALF = 1.7; // polovina šířky dna profilu
export const TAN15 = Math.tan((15 * Math.PI) / 180); // trapéz 30°

export const R_RAW = 40;
export const X_JAW = 30;
export const X_RAW_END = 56;
export const R_COLLAR = 37;
export const X_COLLAR_END = 104;
export const R_GROOVE = 25.5;
export const X_THREAD_START = 116; // začátek sražení závitu
export const X_JOURNAL = 180; // čep za závitem
export const R_JOURNAL = 24;
export const X_END = 226;
export const Z_THREAD0 = 110; // nůž začíná ve výběhu (zápich)
export const Z_THREAD1 = Z_THREAD0 + 4 * LEAD; // 4 otáčky na průchod
export const R_CLEAR = 36;

export const STAGE_AT = [0, 0.22, 0.44]; // hrubování, osazení, závit

type Kind = 'rapid' | 'cut' | 'thread' | 'index';
export interface Way {
  p: number;
  x: number;
  r: number;
  kind: Kind; // pohyb z předchozího bodu do tohoto
  q?: number; // jakost povrchu po řezu 0..1
  start?: number; // chod závitu
  depth?: number;
  label?: string; // odečet
}

const W: Way[] = [];
const add = (p: number, x: number, r: number, kind: Kind, extra: Partial<Way> = {}) => W.push({ p, x, r, kind, ...extra });

// Hrubování: 2 průchody ke sklíčidlu
add(0, 236, 46, 'rapid');
add(0.02, 236, 46, 'rapid');
add(0.035, 236, 38.6, 'rapid', { label: 'průchod 1/2' });
add(0.1, X_RAW_END, 38.6, 'cut', { q: 0.5, label: 'průchod 1/2' });
add(0.107, X_RAW_END, 41, 'rapid', { label: 'odjezd X' });
add(0.122, 236, 41, 'rapid', { label: 'návrat Z' });
add(0.13, 236, R_COLLAR, 'rapid', { label: 'průchod 2/2' });
add(0.2, X_RAW_END, R_COLLAR, 'cut', { q: 0.68, label: 'průchod 2/2' });
add(0.207, X_RAW_END, 41, 'rapid', { label: 'odjezd X' });
add(0.22, 236, 41, 'rapid', { label: 'návrat Z' });
// Osazení
add(0.232, 236, 33, 'rapid', { label: 'průchod 1/4' });
add(0.28, X_COLLAR_END, 33, 'cut', { q: 0.72, label: 'průchod 1/4' });
add(0.29, X_COLLAR_END, R_GROOVE, 'cut', { q: 0.9, label: 'zápich 2/4' });
add(0.302, X_THREAD_START, R_GROOVE, 'cut', { q: 0.9, label: 'zápich 2/4' });
add(0.308, X_THREAD_START, R_CLEAR, 'rapid', { label: 'odjezd X' });
add(0.322, 236, R_CLEAR, 'rapid', { label: 'návrat Z' });
add(0.328, 236, R_THREAD, 'rapid', { label: 'průchod 3/4' });
add(0.358, X_THREAD_START + (R_THREAD - R_GROOVE), R_THREAD, 'cut', { q: 1, label: 'průchod 3/4' });
add(0.364, X_THREAD_START, R_GROOVE, 'cut', { q: 1, label: 'sražení' });
add(0.37, X_THREAD_START, R_CLEAR, 'rapid', { label: 'odjezd X' });
add(0.384, 236, R_CLEAR, 'rapid', { label: 'návrat Z' });
add(0.39, 236, R_JOURNAL, 'rapid', { label: 'průchod 4/4' });
add(0.405, X_JOURNAL, R_JOURNAL, 'cut', { q: 1, label: 'průchod 4/4' });
add(0.411, X_JOURNAL - (R_THREAD - R_JOURNAL), R_THREAD, 'cut', { q: 1, label: 'sražení' });
add(0.416, X_JOURNAL - (R_THREAD - R_JOURNAL), 44, 'rapid', { label: 'odjezd X' });
// Výměna nože: otočení nožové hlavy
add(0.424, Z_THREAD0 + 30, 46, 'rapid', { label: 'nožová hlava' });
add(0.44, Z_THREAD0 + 30, 46, 'index', { label: 'nožová hlava' });
add(0.448, Z_THREAD0, R_CLEAR, 'rapid', { label: 'převody na stoupání' });

// Závit: škrábací průchod, 1. chod na hloubku, dělení, 2. chod
const passes = [
  { start: 0, depth: 0.15 },
  { start: 0, depth: 2.72 },
  { start: 0, depth: H3 },
  { start: 1, depth: 2.72 },
  { start: 1, depth: H3 },
];
export const THREAD_PASSES = passes.length;
let p = 0.448;
passes.forEach((ps, i) => {
  const lab = (i === 0 ? 'škrábací průchod' : `průchod ${i + 1}/${passes.length}`) + ` · chod ${ps.start + 1}/2`;
  if (i === 3) {
    // dělení: nůž odjetý, vřeteno se pootočí o půl otáčky
    p += 0.016;
    add(p, Z_THREAD0, R_CLEAR, 'thread', { start: -1, label: 'dělení na 2. chod' });
  }
  p += 0.006;
  add(p, Z_THREAD0, R_THREAD - ps.depth, 'rapid', { label: lab });
  p += 0.072;
  add(p, Z_THREAD1, R_THREAD - ps.depth, 'thread', { start: ps.start, depth: ps.depth, label: lab });
  p += 0.006;
  add(p, Z_THREAD1, R_CLEAR, 'rapid', { label: 'odjezd X' });
  if (i < passes.length - 1) {
    p += 0.02;
    add(p, Z_THREAD0, R_CLEAR, 'rapid', { label: 'návrat Z' });
  }
});
add(1, Z_THREAD1, R_CLEAR, 'rapid', { label: `hotovo · chod 2/2` });
export const WAYS = W;
export const P_INDEX = [W.find((w) => w.start === -1)!.p - 0.016, W.find((w) => w.start === -1)!.p];

export function stageOf(p: number): number {
  return p >= STAGE_AT[2] ? 2 : p >= STAGE_AT[1] ? 1 : 0;
}

export interface ToolState {
  x: number;
  r: number;
  seg: number; // index cílového bodu
  t: number; // 0..1 v segmentu
  kind: Kind;
  cutting: boolean;
  label: string;
  threadTool: number; // 0 = hrubovací nůž, 1 = závitový (natočení hlavy)
  indexTurn: number; // 0..1 dělení na 2. chod
}

export function toolAt(p: number): ToolState {
  p = Math.min(1, Math.max(0, p));
  let i = 1;
  while (i < W.length - 1 && W[i].p < p) i++;
  const a = W[i - 1], b = W[i];
  const t = b.p > a.p ? Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p))) : 1;
  const iw = W.findIndex((w) => w.kind === 'index');
  const threadTool = p <= W[iw - 1].p ? 0 : p >= W[iw].p ? 1 : (p - W[iw - 1].p) / (W[iw].p - W[iw - 1].p);
  const [i0, i1] = P_INDEX;
  const indexTurn = p <= i0 ? 0 : p >= i1 ? 1 : (p - i0) / (i1 - i0);
  return {
    x: a.x + (b.x - a.x) * t,
    r: a.r + (b.r - a.r) * t,
    seg: i,
    t,
    kind: b.kind,
    cutting: (b.kind === 'cut' || (b.kind === 'thread' && (b.start ?? -1) >= 0)) && t > 0 && t < 1,
    label: b.label ?? '',
    threadTool: ease(threadTool),
    indexTurn: ease(indexTurn),
  };
}
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Natočení vřetena při závitu: φ = 2π · Z / stoupání (+ π po dělení).
 * Vrací null mimo závitování (tam se vřeteno točí volně podle času).
 */
export const P_LOCK = 0.448; // od zde je vřeteno spřažené s posuvem (matice vodicího šroubu)
export function threadPhi(p: number): number | null {
  if (p < P_LOCK) return null;
  const tool = toolAt(p);
  return (2 * Math.PI * (tool.x - Z_THREAD0)) / LEAD + Math.PI * tool.indexTurn;
}

/* ---------- tvar dílu ---------- */

/** Obálka po soustružení (bez závitu) jako tabulka po 0,1 mm. */
export const TAB_X0 = -12, TAB_DX = 0.1, TAB_N = 2600;
export interface Profile {
  r: Float32Array; // poloměr obálky
  q: Float32Array; // jakost (0 = surová tyč)
  thread: { done: number[]; act: number[]; front: number; actStart: number };
}

export function profileAt(p: number, out?: Profile): Profile {
  const prof = out ?? { r: new Float32Array(TAB_N), q: new Float32Array(TAB_N), thread: { done: [0, 0], act: [0, 0], front: -1e9, actStart: -1 } };
  prof.r.fill(1e3);
  prof.q.fill(0);
  const th = prof.thread;
  th.done[0] = th.done[1] = 0;
  th.act[0] = th.act[1] = 0;
  th.front = -1e9;
  th.actStart = -1;
  for (let i = 1; i < W.length; i++) {
    const a = W[i - 1], b = W[i];
    if (b.p <= a.p || p <= a.p) break;
    const t = Math.min(1, (p - a.p) / (b.p - a.p));
    if (b.kind === 'cut') {
      const xb = a.x + (b.x - a.x) * t, rb = a.r + (b.r - a.r) * t;
      let x0 = Math.min(a.x, xb), x1 = Math.max(a.x, xb);
      if (Math.abs(b.x - a.x) < 1e-6) x1 = x0 + 2.4; // zapichování: šířka břitu
      const i0 = Math.max(0, Math.floor((x0 - TAB_X0) / TAB_DX));
      const i1 = Math.min(TAB_N - 1, Math.ceil((x1 - TAB_X0) / TAB_DX));
      for (let k = i0; k <= i1; k++) {
        const x = TAB_X0 + k * TAB_DX;
        const rr = Math.abs(b.x - a.x) < 1e-6 ? rb : a.r + ((x - a.x) / (b.x - a.x)) * (b.r - a.r);
        if (rr < prof.r[k] - 1e-4) {
          prof.r[k] = rr;
          prof.q[k] = b.q ?? 1;
        }
      }
    } else if (b.kind === 'thread' && b.start !== undefined && b.start >= 0) {
      const s = b.start, d = b.depth ?? 0;
      if (t >= 1) th.done[s] = Math.max(th.done[s], d);
      else {
        th.act[s] = d;
        th.front = a.x + (b.x - a.x) * t;
        th.actStart = s;
      }
    }
  }
  return prof;
}

/** Surová tyč: lehce nekulatá, okujená. */
export function rawR(x: number, theta: number): number {
  return R_RAW + 0.12 * Math.sin(theta * 3 + x * 0.05) + 0.07 * Math.sin(theta * 7 - x * 0.13 + 1.3);
}

export function envR(prof: Profile, x: number): { r: number; q: number } {
  const k = Math.round((x - TAB_X0) / TAB_DX);
  if (k < 0 || k >= TAB_N) return { r: 1e3, q: 0 };
  return { r: prof.r[k], q: prof.q[k] };
}

const TWO_PI = Math.PI * 2;
/** Profil závitového nože: poloměr dna a boků v osové vzdálenosti a od středu drážky. */
export function toolFormR(depth: number, a: number): number {
  const ex = Math.abs(a) - ROOT_HALF;
  return R_THREAD - depth + (ex > 0 ? ex / TAN15 : 0);
}

/**
 * Poloměr povrchu v bodě (x, θ) v souřadnicích dílu.
 * c = fázový posun šroubovice (podle natočení vřetena na začátku závitování).
 * Vrací poloměr a jakost (0 surová tyč, 1 čistý řez).
 */
export function surfaceR(prof: Profile, x: number, theta: number, c: number, raw = rawR(x, theta)): [number, number] {
  const e = envR(prof, x);
  let r = e.r, q = e.q;
  if (raw <= r) {
    r = raw;
    q = 0;
  }
  if (x > X_COLLAR_END && x < Z_THREAD1 + 4) {
    const th = prof.thread;
    const psi = theta + (TWO_PI * x) / LEAD + c;
    for (let s = 0; s < STARTS; s++) {
      const d = th.actStart === s && x <= th.front ? Math.max(th.act[s], th.done[s]) : th.done[s];
      if (d <= 0) continue;
      let w = (psi - s * Math.PI) / TWO_PI;
      w -= Math.round(w);
      const rt = toolFormR(d, w * LEAD);
      if (rt < r - 1e-4) {
        r = rt;
        q = 1;
      }
    }
  }
  return [r, q];
}

/** Fáze šroubovice v souřadnicích dílu, aby nůž (vpředu, θ_svět = π/2) seděl v drážce 1. chodu. */
export function helixPhase(phi0: number): number {
  return -Math.PI / 2 + phi0 - (TWO_PI * Z_THREAD0) / LEAD;
}

/** Řez osou pro SVG: horní polovina (zadní strana) a dolní (strana obsluhy, nůž). */
export function sectionPath(prof: Profile, phi: number, c: number, scale: number, ox: number, oy: number): string {
  const xs: number[] = [];
  for (let x = X_JAW - 2; x <= X_END; x += x > X_COLLAR_END - 2 && x < Z_THREAD1 ? 0.5 : 2) xs.push(x);
  for (const f of [X_RAW_END, X_COLLAR_END, X_THREAD_START, X_JOURNAL, X_END - 1.5]) xs.push(f - 0.05, f + 0.05);
  xs.sort((a, b) => a - b);
  // dolní polovina = strana obsluhy (θ_svět = π/2), horní = zadní (θ_svět = 3π/2)
  const half = (thW: number) =>
    xs.map((x) => {
      const thP = thW - phi;
      const [r] = surfaceR(prof, x, thP, c, R_RAW);
      return [x, Math.min(r, R_RAW)] as const;
    });
  const top = half((3 * Math.PI) / 2), bot = half(Math.PI / 2);
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(ox + (X_JAW - 2) * scale)} ${f(oy)}`;
  for (const [x, r] of top) d += `L${f(ox + x * scale)} ${f(oy - r * scale)}`;
  d += `L${f(ox + X_END * scale)} ${f(oy - (R_JOURNAL - 1.5) * scale)}L${f(ox + X_END * scale)} ${f(oy + (R_JOURNAL - 1.5) * scale)}`;
  for (let i = bot.length - 1; i >= 0; i--) d += `L${f(ox + bot[i][0] * scale)} ${f(oy + bot[i][1] * scale)}`;
  return d + 'Z';
}
