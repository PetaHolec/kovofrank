/**
 * Sdílený řadič obráběcích scén.
 *
 * Režimy (třídy nastavuje inline skript v SceneShell.astro co nejdřív):
 *  - html.motion: sticky scéna s Three.js (≥1024 px, pointer: fine, výška ≥700 px,
 *    WebGL2, bez Save-Data a bez reduced motion)
 *  - jinak SVG v normálním toku, posun řídí stav; reduced motion = statický finální stav
 *  - bez JS: fotky a text
 *
 * Three.js i scény se načítají dynamicky jeden viewport předem, renderuje se jen
 * scéna, která je vidět, a daleko od viewportu se scéna uvolní.
 */

export interface SceneCtx {
  section: HTMLElement;
  stage: HTMLElement;
  host: HTMLElement; // obal pro canvas
  overlay: SVGSVGElement | null;
}
export interface GLScene {
  /** p = postup 0..1, dt v sekundách, moving = posouvá se právě scroll */
  update(p: number, dt: number, moving: boolean): void;
  render(): void;
  resize(w: number, h: number, dpr: number): void;
  /** 0 = plná kvalita, 1 = bez stínů a dražších efektů */
  setQuality?(level: number): void;
  ready?: Promise<void>;
  dispose(): void;
}
export interface SvgScene {
  update(p: number): void;
}

type Name = 'turning' | 'milling' | 'prototype';
const glLoaders: Record<Name, () => Promise<{ create(ctx: SceneCtx): Promise<GLScene> }>> = {
  turning: () => import('./turning'),
  milling: () => import('./milling'),
  prototype: () => import('./prototype'),
};
const svgLoaders: Record<Name, () => Promise<{ create(section: HTMLElement): SvgScene }>> = {
  turning: () => import('./turning-svg'),
  milling: () => import('./milling-svg'),
  prototype: () => import('./prototype-svg'),
};

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const MAX_DPR = 1.5;

interface Entry {
  name: Name;
  section: HTMLElement;
  track: HTMLElement;
  stage: HTMLElement;
  fig: HTMLElement;
  mode: 'gl' | 'svg';
  near: boolean;
  visible: boolean;
  loading: boolean;
  gl?: GLScene;
  svg?: SvgScene;
  pTarget: number;
  p: number;
  lastP: number;
  dprLevel: number;
  quality: number;
  frames: number[];
  failed?: boolean;
}

const entries: Entry[] = [];
let raf = 0;
let last = 0;

function progressOf(e: Entry): number {
  const vh = innerHeight;
  if (e.mode === 'gl') {
    const r = e.track.getBoundingClientRect();
    const span = r.height - vh;
    return span > 0 ? clamp(-r.top / span) : 0;
  }
  // SVG v normálním toku: postup během průchodu figurou (ne celou sekcí) přes viewport
  const r = e.fig.getBoundingClientRect();
  return clamp((vh * 0.85 - r.top) / (vh * 0.6));
}
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function dprFor(e: Entry) {
  return Math.min(devicePixelRatio || 1, MAX_DPR - e.dprLevel * 0.25);
}

function resize(e: Entry) {
  if (!e.gl) return;
  const r = e.stage.getBoundingClientRect();
  e.gl.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)), dprFor(e));
}

async function loadGL(e: Entry) {
  if (e.gl || e.loading || e.failed) return;
  e.loading = true;
  try {
    const mod = await glLoaders[e.name]();
    if (!e.near) return;
    const host = e.section.querySelector<HTMLElement>('[data-gl]')!;
    const overlay = e.section.querySelector<SVGSVGElement>('[data-overlay]');
    const scene = await mod.create({ section: e.section, stage: e.stage, host, overlay });
    e.gl = scene;
    resize(e);
    e.p = e.pTarget = progressOf(e);
    scene.update(e.p, 0, false);
    await scene.ready;
    scene.render();
    e.section.classList.add('is-gl');
    if (!e.near) dispose(e);
  } catch (err) {
    console.error('[machining] WebGL scéna se nenačetla, přepínám na SVG', err);
    e.failed = true;
    fallbackToSvg(e);
  } finally {
    e.loading = false;
  }
}

function fallbackToSvg(e: Entry) {
  e.mode = 'svg';
  e.section.classList.add('is-fallback');
  e.section.classList.remove('is-gl');
  if (e.gl) dispose(e);
  loadSvg(e);
}

async function loadSvg(e: Entry) {
  if (e.svg || e.loading) return;
  e.loading = true;
  try {
    const mod = await svgLoaders[e.name]();
    e.svg = mod.create(e.section);
    e.p = e.pTarget = progressOf(e);
    e.svg.update(e.p);
  } finally {
    e.loading = false;
  }
}

function dispose(e: Entry) {
  if (!e.gl) return;
  e.gl.dispose();
  e.gl = undefined;
  e.section.classList.remove('is-gl');
}

function tick(now: number) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  let keep = false;
  for (const e of entries) {
    if (!e.visible) continue;
    e.pTarget = progressOf(e);
    // tlumené sledování scrollu (scrub), obousměrné
    const k = 1 - Math.exp(-dt / (e.mode === 'gl' ? 0.14 : 0.08));
    e.p += (e.pTarget - e.p) * k;
    if (Math.abs(e.pTarget - e.p) < 1e-5) e.p = e.pTarget;
    const moving = Math.abs(e.p - e.lastP) > 1e-6;
    if (e.gl) {
      const t0 = performance.now();
      e.gl.update(e.p, dt, moving);
      e.gl.render();
      adapt(e, dt, performance.now() - t0);
      keep = true; // vřeteno se točí, dokud je scéna vidět
    } else if (e.svg) {
      if (moving || e.lastP < 0) e.svg.update(e.p);
      if (e.p !== e.pTarget) keep = true;
    }
    e.lastP = e.p;
  }
  if (keep) schedule();
}

/** Když je snímek dlouho pomalý, sníží se DPR a pak kvalita. */
function adapt(e: Entry, dt: number, _cpu: number) {
  e.frames.push(dt);
  if (e.frames.length < 90) return;
  const avg = e.frames.reduce((a, b) => a + b, 0) / e.frames.length;
  e.frames.length = 0;
  if (avg > 1 / 40) {
    if (dprFor(e) > 1) {
      e.dprLevel++;
      resize(e);
    } else if (e.quality < 1) {
      e.quality++;
      e.gl?.setQuality?.(e.quality);
    }
  }
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(tick);
}

function onScroll() {
  schedule();
}

export function boot() {
  const sections = document.querySelectorAll<HTMLElement>('[data-machining]');
  if (!sections.length) return;
  const motion = root.classList.contains('motion');
  const still = reduced.matches;

  for (const section of sections) {
    if (section.dataset.booted) continue;
    section.dataset.booted = '1';
    const name = section.dataset.machining as Name;
    const e: Entry = {
      name,
      section,
      track: section.querySelector<HTMLElement>('[data-track]')!,
      stage: section.querySelector<HTMLElement>('[data-stage]')!,
      fig: section.querySelector<HTMLElement>('.ms__alt') ?? section,
      mode: motion ? 'gl' : 'svg',
      near: false,
      visible: false,
      loading: false,
      pTarget: 0,
      p: 0,
      lastP: -1,
      dprLevel: 0,
      quality: 0,
      frames: [],
    };
    entries.push(e);
    if (still && !motion) continue; // reduced motion: statický finální stav ze serveru

    // jeden viewport předem: načíst
    new IntersectionObserver(
      ([en]) => {
        e.near = en.isIntersecting;
        if (e.near) (e.mode === 'gl' ? loadGL(e) : loadSvg(e));
      },
      { rootMargin: '100% 0px 100% 0px' },
    ).observe(e.track);
    // daleko: uvolnit GPU
    new IntersectionObserver(
      ([en]) => {
        if (!en.isIntersecting && e.gl && !e.loading) dispose(e);
      },
      { rootMargin: '300% 0px 300% 0px' },
    ).observe(e.track);
    // vidět: renderovat
    new IntersectionObserver(
      ([en]) => {
        e.visible = en.isIntersecting;
        e.frames.length = 0;
        if (e.visible) schedule();
      },
      { rootMargin: '0px' },
    ).observe(e.mode === 'gl' ? e.track : e.fig);
  }

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => {
    for (const e of entries) resize(e);
    schedule();
  });

  // ladění: ?p=0.5 → posune na daný postup první scény (jen pro testy)
  (window as any).__machining = {
    entries,
    seek(name: Name, p: number) {
      const e = entries.find((x) => x.name === name);
      if (!e) return;
      const target = e.mode === 'gl' ? e.track : e.fig;
      const top = target.getBoundingClientRect().top + scrollY;
      const span = e.mode === 'gl' ? target.offsetHeight - innerHeight : innerHeight * 0.6;
      const y = e.mode === 'gl' ? top + span * p : top - innerHeight * 0.85 + span * p;
      root.style.scrollBehavior = 'auto';
      scrollTo(0, y);
      e.p = e.pTarget = p;
      e.lastP = -1;
      schedule();
    },
  };
}
