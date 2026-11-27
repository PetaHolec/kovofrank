/**
 * Prototyp: výkres → 3D model → skutečná fotka v přesném soutisku.
 * Svět = pixely fotky (x vpravo, y nahoru od osy, z k divákovi). Kamera je ortografická
 * (jako výkres) a před prolnutím do fotky plynule přejde na perspektivu fotky (κ = 1 / vzdálenost).
 */
import {
  Scene, OrthographicCamera, Group, Mesh, LatheGeometry, Vector2, MeshPhysicalMaterial, MeshStandardMaterial,
  BufferGeometry, BufferAttribute, Float32BufferAttribute, LineSegments, LineBasicMaterial, Color, Plane, Vector3,
  DirectionalLight,
} from 'three';
import { makeRenderer, compile, workshopEnv, disposeScene } from './gl';
import type { SceneCtx, GLScene } from './shared';
import { SceneUI } from './ui';
import { drawing } from './prototype-svg';
import { NUT, SHAFT_R, SHAFT_R_MINOR, SHAFT_X0, LEAD_PX, PITCH_PX, PHOTO_D } from './prototype-model';

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);
const TWO_PI = Math.PI * 2;
const PIV = 420;
const PAPER = new Color('#f1f0ec'), INK = new Color('#101214');
const LINE_PAPER = new Color('#1a1d20'), LINE_INK = new Color('#a5aaae');
const TAN15 = Math.tan((15 * Math.PI) / 180);
const ROOT_HALF = 3.9;

export async function create(ctx: SceneCtx): Promise<GLScene> {
  const section = ctx.section;
  const box = section.querySelector<HTMLElement>('[data-pr-gl]')!;
  const photo = section.querySelector<HTMLElement>('[data-pr-photo]')!;
  const tag = section.querySelector<HTMLElement>('[data-pr-tag]')!;
  const dwg = drawing(section);
  const ui = new SceneUI(section);

  const renderer = makeRenderer(box, { alpha: true });
  renderer.localClippingEnabled = true;
  const scene = new Scene();
  const env = workshopEnv(renderer, { studio: true });
  scene.environment = env;
  const camera = new OrthographicCamera(-400, 400, 300, -300, -1000, 1000);

  const pivot = new Group();
  pivot.position.set(PIV, 0, 0);
  scene.add(pivot);
  const fillPlane = new Plane(new Vector3(-1, 0, 0), 0);

  // matice
  const bronze = new MeshPhysicalMaterial({
    color: new Color().setRGB(0.62, 0.42, 0.2), metalness: 1, roughness: 0.3, envMapIntensity: 0.85,
    clippingPlanes: [fillPlane], transparent: true,
  });
  const nutGeo = new LatheGeometry(NUT.map(([x, r]) => new Vector2(r, x)), 128).rotateZ(-Math.PI / 2).translate(-PIV, 0, 0);
  // LatheGeometry: osa y → po otočení osa x (rotačně symetrické, znaménko poloměru nevadí)
  nutGeo.computeVertexNormals();
  const nut = new Mesh(nutGeo, bronze);
  nut.frustumCulled = false;
  pivot.add(nut);

  // šroub: dvouchodý levý trapézový závit, řádky sítě podél šroubovice, normály analyticky
  const steel = new MeshStandardMaterial({
    color: new Color().setRGB(0.05, 0.052, 0.055), metalness: 0.7, roughness: 0.42, envMapIntensity: 0.55,
    clippingPlanes: [fillPlane], transparent: true,
  });
  const shaft = new Mesh(shaftGeometry(), steel);
  shaft.frustumCulled = false;
  pivot.add(shaft);

  // drátový model: kružnice ve vrcholech obrysu a povrchové přímky
  const lineMat = new LineBasicMaterial({ color: LINE_PAPER.clone(), transparent: true, opacity: 0, depthWrite: false });
  const edges = new LineSegments(edgeGeometry(), lineMat);
  edges.frustumCulled = false;
  pivot.add(edges);

  const key = new DirectionalLight(0xffffff, 0.6);
  key.position.set(-200, 600, 500);
  scene.add(key);

  let W = 1, H = 1;
  function project(kappa: number) {
    // ortho ↔ perspektiva fotky; hlavní bod (400, 300) fotky = (400, 0) ve světě
    const m = camera.projectionMatrix;
    m.set(
      1 / 400, 0, 0, -1,
      0, 1 / 300, 0, 0,
      0, 0, -1 / 600, 0,
      0, 0, -kappa, 1,
    );
    camera.projectionMatrixInverse.copy(m).invert();
  }
  project(0);

  const bg = new Color();
  const api: GLScene = {
    update(p) {
      // 1. výkres
      dwg.draw(span(p, 0, 0.26));
      dwg.svg.style.opacity = String(1 - span(p, 0.32, 0.44));
      // 2. model: hrany, tma, výplň, pootočení a návrat
      const dark = smooth(span(p, 0.34, 0.46));
      bg.copy(PAPER).lerp(INK, dark);
      ctx.stage.style.backgroundColor = `#${bg.getHexString()}`;
      section.classList.toggle('is-dark', dark > 0.5);
      lineMat.color.copy(LINE_PAPER).lerp(LINE_INK, dark);
      lineMat.opacity = span(p, 0.27, 0.33) * (1 - 0.88 * span(p, 0.5, 0.6));
      const fill = smooth(span(p, 0.44, 0.58));
      fillPlane.constant = 20 + fill * 900; // drží x < konstanta
      nut.visible = shaft.visible = fill > 0;
      const r = span(p, 0.58, 0.76);
      pivot.rotation.set(Math.sin(Math.PI * r) * 0.55, Math.sin(Math.PI * r) * 0.2, 0);
      project(smooth(span(p, 0.68, 0.8)) / PHOTO_D);
      // 3. skutečná fotka
      const ph = smooth(span(p, 0.78, 0.9));
      photo.style.opacity = String(ph);
      renderer.domElement.style.opacity = String(1 - span(p, 0.86, 0.95));
      tag.textContent = ph > 0.5 ? 'skutečný výrobek' : 'ilustrační';
      ui.step(p < 0.28 ? 0 : p < 0.78 ? 1 : 2);
    },
    render() {
      renderer.render(scene, camera);
    },
    resize(_w, _h, dpr) {
      const rc = box.getBoundingClientRect();
      W = Math.max(1, Math.round(rc.width));
      H = Math.max(1, Math.round(rc.height));
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
    },
    dispose() {
      ro.disconnect();
      disposeScene(scene);
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      ctx.stage.style.backgroundColor = '';
      section.classList.remove('is-dark');
      photo.style.opacity = '';
      dwg.svg.style.opacity = '';
    },
  };
  const ro = new ResizeObserver(() => api.resize(W, H, renderer.getPixelRatio()));
  ro.observe(box);
  api.ready = compile(renderer, scene, camera).then(() => undefined);
  return api;
}

function shaftGeometry(): BufferGeometry {
  // vzor řádků v jedné rozteči (střed drážky = 0), zdvojené řádky = ostré hrany
  const fl = ROOT_HALF + (SHAFT_R - SHAFT_R_MINOR) * TAN15;
  const half = PITCH_PX / 2;
  const pat: [number, number][] = [
    [-half + 0.001, 0], [-(half + fl) / 2, 0], [-fl, 1], [-fl, 2], [-(fl + ROOT_HALF) / 2, 0], [-ROOT_HALF, 1], [-ROOT_HALF, 2],
    [0, 0], [ROOT_HALF, 1], [ROOT_HALF, 2], [(fl + ROOT_HALF) / 2, 0], [fl, 1], [fl, 2], [(half + fl) / 2, 0],
  ];
  const rOf = (a: number) => Math.min(SHAFT_R, SHAFT_R_MINOR + Math.max(0, Math.abs(a) - ROOT_HALF) / TAN15);
  const drOf = (a: number, side: number) => {
    const ex = Math.abs(a) - ROOT_HALF;
    const onFlank = side === 0 ? ex > 0.01 && rOf(a) < SHAFT_R - 0.01 : side === 1 ? ex > 0.01 && ex <= fl - ROOT_HALF + 0.01 : ex >= -0.01 && ex < fl - ROOT_HALF - 0.01;
    return onFlank ? Math.sign(a) / TAN15 : 0;
  };
  const rows: { u: number; a: number; side: number }[] = [];
  for (let m = 0; ; m++) {
    const base = 560 + m * PITCH_PX;
    if (base > 900) break;
    for (const [a, side] of pat) rows.push({ u: base + a, a, side });
  }
  const SEG = 96, COLS = SEG + 1;
  const pos = new Float32Array(rows.length * COLS * 3);
  const nor = new Float32Array(rows.length * COLS * 3);
  const k = LEAD_PX / TWO_PI;
  rows.forEach((row, i) => {
    const r = rOf(row.a);
    const dr = drOf(row.a, row.side);
    for (let j = 0; j < COLS; j++) {
      const th = (j / SEG) * TWO_PI, c = Math.cos(th), s = Math.sin(th);
      const v = (i * COLS + j) * 3;
      // levý závit: ψ = θ + 2πx/stoupání = konst. → x = u − stoupání·θ/2π
      pos[v] = row.u - k * th - PIV;
      pos[v + 1] = r * c;
      pos[v + 2] = r * s;
      const n = new Vector3(-r * dr, r * c + k * dr * s, -k * dr * c + r * s).normalize();
      nor[v] = n.x; nor[v + 1] = n.y; nor[v + 2] = n.z;
    }
  });
  const idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function edgeGeometry(): BufferGeometry {
  const pts: number[] = [];
  const seg = 96;
  const ring = (x: number, r: number) => {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TWO_PI, b = ((j + 1) / seg) * TWO_PI;
      pts.push(x - PIV, r * Math.cos(a), r * Math.sin(a), x - PIV, r * Math.cos(b), r * Math.sin(b));
    }
  };
  for (const [x, r] of NUT) if (r > 0) ring(x, r);
  const gens = 16;
  for (let g = 0; g < gens; g++) {
    const a = (g / gens) * TWO_PI, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < NUT.length - 1; i++) {
      const [x0, r0] = NUT[i], [x1, r1] = NUT[i + 1];
      if (r0 === 0 && r1 === 0) continue;
      pts.push(x0 - PIV, r0 * c, r0 * s, x1 - PIV, r1 * c, r1 * s);
    }
    // šroub: velký a malý průměr
    for (const r of [SHAFT_R, SHAFT_R_MINOR]) pts.push(SHAFT_X0 - PIV, r * c, r * s, 784 - PIV, r * c, r * s);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return g;
}
