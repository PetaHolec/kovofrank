/**
 * Frézování v Three.js. Horní plocha bloku se v pixelovém shaderu „prošlapává“ polem času řezu:
 * buňka je odebraná, když t ≤ postup. Paprsek se trasuje do kapsy, takže stěny jsou ostré
 * a vše jde obousměrně. Nástroj se točí podle času, dráhu řídí jen posun stránky.
 */
import {
  Scene, PerspectiveCamera, Group, Mesh, BoxGeometry, CylinderGeometry, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, Color, DataTexture, RGBAFormat, HalfFloatType, LinearFilter,
  ClampToEdgeWrapping, DataUtils, Vector3, DirectionalLight, LatheGeometry, Vector2,
} from 'three';
import { makeRenderer, compile, workshopEnv, noiseTexture, chipGeometry, Chips, disposeScene } from './gl';
import type { SceneCtx, GLScene } from './shared';
import { SceneUI } from './ui';
import {
  BLOCK, POCKET, BOSS_R, HOLES, DRILL_R, CUTTER_R, FIELD_W, FIELD_H, buildField, toolAt, stageOf, heightAt,
} from './milling-model';

const TWO_PI = Math.PI * 2;
const ALU = new Color().setRGB(0.6, 0.62, 0.64);

export async function create(ctx: SceneCtx): Promise<GLScene> {
  const renderer = makeRenderer(ctx.host);
  const scene = new Scene();
  const env = workshopEnv(renderer, { axis: 'y' });
  scene.environment = env;
  const camera = new PerspectiveCamera(24, 16 / 10, 20, 3000);
  const ui = new SceneUI(ctx.section);
  const noise = noiseTexture();

  /* ---------- pole času řezu → textura ---------- */
  const field = await buildField();
  const N = FIELD_W * FIELD_H;
  const half = new Uint16Array(N * 4);
  for (let c = 0; c < N; c++) {
    half[c * 4] = DataUtils.toHalfFloat(field.t[c]);
    half[c * 4 + 1] = DataUtils.toHalfFloat(field.d[c]);
    half[c * 4 + 2] = DataUtils.toHalfFloat(field.mc[c]);
    half[c * 4 + 3] = DataUtils.toHalfFloat(field.ms[c]);
  }
  const tex = new DataTexture(half, FIELD_W, FIELD_H, RGBAFormat, HalfFloatType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  /* ---------- materiály ---------- */
  const dark = new MeshStandardMaterial({ color: 0x1e2326, metalness: 0.2, roughness: 0.75, envMapIntensity: 0.35 });
  const steelDark = new MeshStandardMaterial({ color: 0x3b4044, metalness: 0.7, roughness: 0.5, envMapIntensity: 0.5 });
  const ground = new MeshStandardMaterial({ color: 0x4a4f53, metalness: 0.85, roughness: 0.38, envMapIntensity: 0.6 });
  const hss = new MeshStandardMaterial({ color: 0xd4d8db, metalness: 1, roughness: 0.3, envMapIntensity: 1.6 });
  const sideMat = new MeshStandardMaterial({ color: ALU, metalness: 0.9, roughness: 0.42, envMapIntensity: 0.8 });
  const uP = { value: 0 };
  const top = new MeshStandardMaterial({ color: ALU, metalness: 0.9, roughness: 0.4, envMapIntensity: 0.9 });
  top.onBeforeCompile = (sh) => {
    sh.uniforms.uField = { value: tex };
    sh.uniforms.uNoise = { value: noise };
    sh.uniforms.uP = uP;
    sh.uniforms.uHalf = { value: new Vector2(BLOCK.hx, BLOCK.hz) };
    sh.uniforms.uCamL = { value: camLocal };
    sh.uniforms.uBlock = { value: blockPos };
    sh.uniforms.uProj = { value: camera.projectionMatrix };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLoc;
        uniform sampler2D uField, uNoise;
        uniform float uP;
        uniform vec2 uHalf;
        uniform vec3 uCamL, uBlock;
        uniform mat4 uProj;
        vec4 F(vec2 q) { return texture2D(uField, q / (2.0 * uHalf) + 0.5); }
        float Hh(vec2 q) { vec4 f = F(q); return f.r <= uP ? -f.g : 0.0; }
        float sdRR(vec2 q, vec2 b, float r) { vec2 d = abs(q) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
        float sdAll(vec2 q) {
          float s = max(sdRR(q, vec2(${POCKET.hx.toFixed(1)}, ${POCKET.hz.toFixed(1)}), ${POCKET.rc.toFixed(1)}), ${BOSS_R.toFixed(1)} - length(q));
          ${HOLES.map(([x, z]) => `s = min(s, length(q - vec2(${x.toFixed(1)}, ${z.toFixed(1)})) - ${DRILL_R.toFixed(1)});`).join('\n')}
          return s;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // paprsek z kamery přes horní plochu do pole
        vec3 ro = vLoc;
        vec3 rd = normalize(vLoc - uCamL);
        vec3 hp = ro;
        float kind = 0.0; // 0 horní plocha, 1 dno, 2 stěna
        if (Hh(ro.xz) < -0.01) {
          float tMax = 26.0 / max(-rd.y, 0.05);
          float t0 = 0.0, t1 = tMax;
          bool hit = false;
          for (int i = 1; i <= 40; i++) {
            float t = tMax * float(i) / 40.0;
            vec3 q = ro + rd * t;
            if (q.y <= Hh(q.xz)) { t1 = t; hit = true; break; }
            t0 = t;
          }
          for (int i = 0; i < 7; i++) {
            float tm = 0.5 * (t0 + t1);
            vec3 q = ro + rd * tm;
            if (q.y <= Hh(q.xz)) t1 = tm; else t0 = tm;
          }
          hp = ro + rd * t1;
          vec4 f = F(hp.xz);
          kind = (f.r <= uP && hp.y <= -f.g + 0.35) ? 1.0 : 2.0;
        }
        vec3 nL = vec3(0.0, 1.0, 0.0);
        float sd = sdAll(hp.xz);
        vec4 nz = texture2D(uNoise, hp.xz * 0.012);
        vec4 nz2 = texture2D(uNoise, vec2(hp.x * 0.004, hp.z * 0.12));
        float rough = 0.4;
        vec3 col = diffuseColor.rgb;
        if (kind < 0.5) {
          // surová horní plocha: matnější, jemné podélné rýhy z řezání
          col *= 0.78 + 0.1 * nz.r + 0.06 * nz2.g;
          rough = 0.46 + 0.1 * nz.g;
          // hrana kapsy chytá světlo
          float rim = 1.0 - smoothstep(0.0, 0.35, abs(sd));
          vec4 fe = F(hp.xz + vec2(0.6, 0.0)) + F(hp.xz - vec2(0.6, 0.0)) + F(hp.xz + vec2(0.0, 0.6)) + F(hp.xz - vec2(0.0, 0.6));
          if (fe.r < 8.0 - 0.01 && min(min(F(hp.xz + vec2(0.6,0.)).r, F(hp.xz - vec2(0.6,0.)).r), min(F(hp.xz + vec2(0.,0.6)).r, F(hp.xz - vec2(0.,0.6)).r)) <= uP) {
            col *= 1.25; rough = 0.25;
          }
          col *= 1.0 + rim * 0.0;
        } else if (kind < 1.5) {
          // dno: stopy po zubech (oblouky), světlejší než surový povrch
          vec4 f = F(hp.xz);
          float m = f.b; // cos fáze
          col *= 1.05 + 0.014 * m + 0.04 * nz.r;
          rough = 0.26 + 0.05 * (0.5 + 0.5 * m);
          vec2 g = vec2(F(hp.xz + vec2(0.25, 0.0)).b - F(hp.xz - vec2(0.25, 0.0)).b, F(hp.xz + vec2(0.0, 0.25)).b - F(hp.xz - vec2(0.0, 0.25)).b);
          nL = normalize(vec3(-g.x * 0.008, 1.0, -g.y * 0.008));
          // stín u stěny
          float ao = 0.0;
          for (int k = 0; k < 8; k++) {
            float a = float(k) * 0.785398;
            vec2 o = vec2(cos(a), sin(a)) * 3.0;
            ao += F(hp.xz + o).r <= uP ? 0.0 : 1.0;
          }
          col *= 1.0 - ao * 0.055;
        } else {
          // stěna: normála z analytického tvaru u konečné kontury, jinak z pole
          vec2 n2;
          if (abs(sd) < 0.6) {
            float e = 0.05;
            n2 = vec2(sdAll(hp.xz + vec2(e, 0.0)) - sdAll(hp.xz - vec2(e, 0.0)), sdAll(hp.xz + vec2(0.0, e)) - sdAll(hp.xz - vec2(0.0, e)));
            n2 = -n2;
          } else {
            float e = 0.35;
            n2 = vec2(F(hp.xz + vec2(e, 0.0)).r - F(hp.xz - vec2(e, 0.0)).r, F(hp.xz + vec2(0.0, e)).r - F(hp.xz - vec2(0.0, e)).r);
            n2 = -n2;
          }
          n2 = normalize(n2 + 1e-5);
          nL = normalize(vec3(n2.x, 0.0, n2.y));
          // svislé stopy po šroubovici břitu
          float ang = atan(hp.z, hp.x);
          col *= 1.05 + 0.05 * sin(ang * 60.0 + hp.y * 2.0 + nz.b * 6.0);
          rough = 0.52;
        }
        diffuseColor.rgb = col;
        vec3 hitW = hp + uBlock;
        vec4 clip = uProj * viewMatrix * vec4(hitW, 1.0);
        gl_FragDepth = 0.5 * clip.z / clip.w + 0.5;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * nL);');
  };

  /* ---------- blok, svěrák, stůl ---------- */
  const blockPos = new Vector3(0, 0, 0);
  const blockGeo = new BoxGeometry(2 * BLOCK.hx, BLOCK.h, 2 * BLOCK.hz).translate(0, -BLOCK.h / 2, 0);
  const block = new Mesh(blockGeo, [sideMat, sideMat, top, sideMat, sideMat, sideMat]);
  scene.add(block);
  const camLocal = new Vector3();

  const vice = new Group();
  const jawH = 32, jawT = 24;
  const fixedJaw = new Mesh(new BoxGeometry(170, jawH, jawT).translate(0, -8 - jawH / 2, -BLOCK.hz - jawT / 2), ground);
  const moveJaw = new Mesh(new BoxGeometry(170, jawH, jawT).translate(0, -8 - jawH / 2, BLOCK.hz + jawT / 2), ground);
  const viceBody = new Mesh(new BoxGeometry(190, 30, 260).translate(0, -40 - 15 - 6, 30), dark);
  const fixedBack = new Mesh(new BoxGeometry(170, 50, 40).translate(0, -30, -BLOCK.hz - jawT - 20), dark);
  const screwBlk = new Mesh(new BoxGeometry(90, 40, 50).translate(0, -40, BLOCK.hz + jawT + 70), dark);
  const screw = new Mesh(new CylinderGeometry(9, 9, 80, 24).rotateX(Math.PI / 2).translate(0, -36, BLOCK.hz + jawT + 130), steelDark);
  const parallel1 = new Mesh(new BoxGeometry(150, 6, 10).translate(0, -BLOCK.h - 3, -BLOCK.hz + 12), ground);
  const parallel2 = new Mesh(new BoxGeometry(150, 6, 10).translate(0, -BLOCK.h - 3, BLOCK.hz - 12), ground);
  vice.add(fixedJaw, moveJaw, viceBody, fixedBack, screwBlk, screw, parallel1, parallel2);
  scene.add(vice);
  const table = new Group();
  const slab = new Mesh(new BoxGeometry(900, 40, 360).translate(0, -67 - 20, 0), new MeshStandardMaterial({ color: 0x15191b, metalness: 0.2, roughness: 0.85, envMapIntensity: 0.2 }));
  table.add(slab);
  scene.add(table);

  /* ---------- vřeteno, fréza, vrták ---------- */
  const head = new Group();
  scene.add(head);
  const quill = new Mesh(new CylinderGeometry(30, 30, 300, 48).translate(0, 96 + 150, 0), dark);
  const nose = new Mesh(new CylinderGeometry(22, 26, 26, 48).translate(0, 83, 0), steelDark);
  const collet = new Mesh(new CylinderGeometry(12, 16, 22, 6).translate(0, 59, 0), steelDark);
  head.add(quill, nose, collet);
  const spinner = new Group();
  head.add(spinner);
  const cutter = new Mesh(endMillGeometry(CUTTER_R, 22, 43), hss);
  const drill = new Mesh(drillGeometry(DRILL_R, 36, 43), hss);
  const cutEdge = new Mesh(new CylinderGeometry(CUTTER_R + 0.02, CUTTER_R + 0.02, 0.6, 32, 1, true).translate(0, 0.3, 0), new MeshBasicMaterial({ color: 0xf28c28, toneMapped: false }));
  spinner.add(cutter, drill, cutEdge);

  const key = new DirectionalLight(0xffffff, 0.9);
  key.position.set(-200, 500, 200);
  scene.add(key);

  /* ---------- třísky ---------- */
  let pNow = 0;
  const chips = new Chips({
    count: 160,
    geometry: chipGeometry(3.2, 1.3, 1.4, 0.45, 6, 0.08),
    material: new MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.28, envMapIntensity: 1.2 }),
    floorY: (x, z) => {
      const h = heightAt(field, pNow, x, z);
      return h === -Infinity ? -66 : h + 0.4;
    },
    gravity: 1400,
    baseColor: ALU,
    life: 6,
  });
  scene.add(chips.mesh);

  /* ---------- překryv: osa vřetena ---------- */
  const ov = ctx.overlay;
  let axisEl: SVGLineElement | null = null;
  if (ov) {
    ov.innerHTML = '';
    axisEl = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    axisEl.setAttribute('class', 'ms-axis');
    ov.appendChild(axisEl);
  }
  let W = 1, H = 1;
  const pv = new Vector3();
  const proj = (x: number, y: number, z: number) => {
    pv.set(x, y, z).project(camera);
    return [((pv.x + 1) / 2) * W, ((1 - pv.y) / 2) * H];
  };

  function frame() {
    const asp = W / H;
    const shift = asp > 1.3 ? W * 0.17 : 0;
    const F = W + 2 * shift;
    camera.aspect = F / H;
    camera.fov = 23;
    const el = (44 * Math.PI) / 180, az = (27 * Math.PI) / 180, Dd = 470;
    camera.position.set(Dd * Math.cos(el) * Math.sin(az), Dd * Math.sin(el) - 20, Dd * Math.cos(el) * Math.cos(az));
    camera.lookAt(0, -14, 6);
    camera.setViewOffset(F, H, 0, 0, W, H);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camLocal.copy(camera.position).sub(blockPos);
    if (ov) ov.setAttribute('viewBox', `0 0 ${W} ${H}`);
  }

  const api: GLScene = {
    update(p, dt, moving) {
      pNow = p;
      uP.value = p;
      const t = toolAt(p);
      head.position.set(t.x, t.y, t.z);
      // vřeteno se točí ve směru hodin shora
      spinner.rotation.y -= dt * 1.6 * TWO_PI;
      cutter.visible = cutEdge.visible = t.tool === 0;
      drill.visible = t.tool === 1;
      if (moving && t.cutting && dt > 0) {
        const a = Math.random() * TWO_PI;
        const R = t.tool ? DRILL_R : CUTTER_R;
        const at = new Vector3(t.x + Math.cos(a) * R, Math.min(t.y + 2, 0.5), t.z + Math.sin(a) * R);
        const v = new Vector3(Math.cos(a) * 120 - Math.sin(a) * 90, 110, Math.sin(a) * 120 + Math.cos(a) * 90);
        chips.emit(dt, t.tool ? 30 : 60, at, v, 60);
      }
      chips.update(dt);
      if (axisEl) {
        const a = proj(t.x, t.y + 90, t.z), b = proj(t.x, Math.min(t.y, 0) - 30, t.z);
        axisEl.setAttribute('x1', String(a[0])); axisEl.setAttribute('y1', String(a[1]));
        axisEl.setAttribute('x2', String(b[0])); axisEl.setAttribute('y2', String(b[1]));
      }
      ui.step(stageOf(p));
      ui.read(t.label);
    },
    render() {
      renderer.render(scene, camera);
    },
    resize(w, h, dpr) {
      W = w; H = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      frame();
    },
    dispose() {
      disposeScene(scene);
      env.dispose();
      tex.dispose();
      noise.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      if (ov) ov.innerHTML = '';
    },
  };
  api.ready = (async () => {
    frame();
    await compile(renderer, scene, camera);
  })();
  return api;
}

/** Stopková fréza, 4 zuby, šroubovice 30° pravá. Špička v y = 0. */
function endMillGeometry(R: number, flute: number, total: number): BufferGeometry {
  const SEG = 96, ROWS = 44;
  const tw = Math.tan((30 * Math.PI) / 180) / R;
  const core = 0.58 * R;
  const prof = (phi: number) => {
    // jeden zub = 90°: fazetka na plném R, pak drážka
    let u = (phi / (Math.PI / 2)) % 1;
    if (u < 0) u += 1;
    if (u < 0.16) return R;
    const g = (u - 0.16) / 0.84;
    return R - (R - core) * Math.sin(Math.PI * Math.pow(g, 0.7));
  };
  const pos: number[] = [];
  const idx: number[] = [];
  const COLS = SEG + 1;
  for (let i = 0; i <= ROWS; i++) {
    const y = (i / ROWS) * flute;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * TWO_PI;
      const r = prof(a);
      const w = a + y * tw;
      pos.push(Math.sin(w) * r, y, Math.cos(w) * r);
    }
  }
  for (let i = 0; i < ROWS; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  // čelo (špička)
  const ci = pos.length / 3;
  pos.push(0, 0.2, 0);
  for (let j = 0; j < SEG; j++) idx.push(ci, j + 1, j);
  // stopka
  const base = pos.length / 3;
  for (const [y, r] of [[flute, R * 0.98], [flute + 2, R * 0.96], [total, R * 0.96]] as const)
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * TWO_PI;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < SEG; j++) {
      const a = base + i * COLS + j, b = a + 1, c = a + COLS, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Šroubovitý vrták, 2 drážky, vrcholový úhel 118°. */
function drillGeometry(R: number, flute: number, total: number): BufferGeometry {
  const pts: Vector2[] = [new Vector2(0, 0), new Vector2(R, R / Math.tan((59 * Math.PI) / 180)), new Vector2(R, total)];
  const g = new LatheGeometry(pts, 48);
  const p = g.attributes.position as BufferAttribute;
  const tw = Math.tan((30 * Math.PI) / 180) / R;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > flute) continue;
    const a = Math.atan2(x, z) - y * tw;
    const r = Math.hypot(x, z);
    const k = 1 - 0.32 * Math.pow(Math.abs(Math.sin(a)), 3);
    const rr = r * (y > 1 ? k : 1);
    p.setXYZ(i, (x / (r || 1)) * rr, y, (z / (r || 1)) * rr);
  }
  g.computeVertexNormals();
  return g;
}
