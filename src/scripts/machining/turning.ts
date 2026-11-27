/**
 * Soustružení v Three.js. Posun stránky řídí jen polohu nože (Z, X);
 * při závitování se natočení vřetena počítá: φ = 2π · Z / stoupání.
 * Mimo závitování se vřeteno volně točí, dokud je scéna vidět.
 */
import {
  Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute, Float32BufferAttribute,
  MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, Color, DirectionalLight,
  LatheGeometry, BoxGeometry, CylinderGeometry, Vector2, Vector3, ExtrudeGeometry, Shape,
  PCFShadowMap, DynamicDrawUsage, type WebGLRenderer, type Texture,
} from 'three';
import { makeRenderer, compile, workshopEnv, noiseTexture, chipGeometry, Chips, disposeScene } from './gl';
import type { SceneCtx, GLScene } from './shared';
import { SceneUI } from './ui';
import {
  LEAD, PITCH, R_RAW, X_JAW, X_RAW_END, X_COLLAR_END, X_END, R_THREAD, TAN15, ROOT_HALF, Z_THREAD1,
  TAB_X0, TAB_DX, TAB_N, P_LOCK, STAGE_AT, X_JOURNAL, profileAt, toolAt, threadPhi, helixPhase, stageOf, rawR, type Profile,
} from './turning-model';

const TWO_PI = Math.PI * 2;
const SEG = 72; // úseky po obvodu
const COLS = SEG + 1;
const BRONZE = new Color().setRGB(0.78, 0.56, 0.3); // lineární
const HOT = new Color().setRGB(0.89, 0.26, 0.02); // #F28C28 lineárně

/* ---------- řádky sítě ----------
 * V oblasti závitu jsou řádky stočené podél šroubovice (x = u − s·stoupání·θ/2π),
 * takže hrany boků závitu leží přesně na řádcích a nejsou zubaté.
 * Zdvojené řádky (split) dávají ostré hrany: levý bere normálu zleva, pravý zprava.
 */
const PATTERN: [number, number][] = [
  [-4.08, 0], [-3.17, 1], [-3.17, 2], [-2.43, 0], [-1.7, 1], [-1.7, 2], [-0.85, 0], [0, 0],
  [0.85, 0], [1.7, 1], [1.7, 2], [2.43, 0], [3.17, 1], [3.17, 2], [4.08, 0], [5, 0],
];
const U_PAT0 = 104.05, U_PAT1 = 221.95, N_PAT = 192;
const END_ROWS = 9;
type Row = { u: number; s: number; split: number; ov: number };

function shear(u: number) {
  if (u <= U_PAT0) return 0;
  if (u < 126) return (u - U_PAT0) / (126 - U_PAT0);
  if (u <= 200) return 1;
  if (u < 222) return 1 - (u - 200) / 22;
  return 0;
}

function buildRows(c: number): Row[] {
  const rows: Row[] = [];
  const plain = (u: number, split = 0, ov = NaN) => rows.push({ u, s: shear(u), split, ov });
  for (let u = -8; u < X_RAW_END - 1; u += 2) plain(u);
  plain(X_RAW_END - 0.05, 1); plain(X_RAW_END - 0.05, 2); plain(X_RAW_END + 0.05, 1); plain(X_RAW_END + 0.05, 2);
  for (let u = 58; u < X_COLLAR_END - 1; u += 2) plain(u);
  plain(X_COLLAR_END - 0.05, 1); plain(X_COLLAR_END - 0.05, 2); plain(X_COLLAR_END + 0.05, 1); plain(X_COLLAR_END + 0.05, 2);
  // vzor závitu: středy drážek tam, kde ψ = 2πu/stoupání + c ≡ 0 (mod π)
  let ug = ((-c * LEAD) / TWO_PI) % PITCH;
  if (ug < 0) ug += PITCH;
  const pat: Row[] = [];
  for (let m = Math.floor((U_PAT0 - ug) / PITCH) - 1; pat.length < N_PAT + 40; m++) {
    for (const [a, sp] of PATTERN) {
      const u = ug + m * PITCH + a;
      if (u > U_PAT0 + 0.02 && u < U_PAT1) pat.push({ u, s: shear(u), split: sp, ov: NaN });
    }
    if (ug + m * PITCH > U_PAT1 + PITCH) break;
  }
  while (pat.length < N_PAT) pat.push({ u: U_PAT1, s: shear(U_PAT1), split: 0, ov: NaN });
  pat.length = N_PAT;
  rows.push(...pat);
  // konec: čep, sražení, čelo, důlek pro hrot
  plain(222.6); plain(224.2);
  plain(X_END - 0.1, 1); plain(X_END - 0.1, 2);
  plain(X_END, 0, -1); // sražení 1,5 mm
  plain(X_END, 1, 4.6); plain(X_END, 2, 4.6);
  plain(X_END - 8, 0, 0);
  plain(X_END - 8, 0, 0);
  return rows;
}
const N_ROWS = buildRows(0).length;

export async function create(ctx: SceneCtx): Promise<GLScene> {
  const renderer = makeRenderer(ctx.host);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const env = workshopEnv(renderer, { axis: 'x' });
  scene.environment = env;
  const camera = new PerspectiveCamera(22, 16 / 10, 20, 4000);
  const ui = new SceneUI(ctx.section);
  const noise = noiseTexture();

  /* ---------- materiály ---------- */
  const dark = new MeshStandardMaterial({ color: 0x24282b, metalness: 0.35, roughness: 0.62, envMapIntensity: 0.6 });
  const paint = new MeshStandardMaterial({ color: 0x20262a, metalness: 0.1, roughness: 0.78, envMapIntensity: 0.35 });
  const shadowy = new MeshStandardMaterial({ color: 0x0e1012, metalness: 0, roughness: 1, envMapIntensity: 0.05 });
  const steel = new MeshStandardMaterial({ color: 0x6f7478, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.55 });
  const jawSteel = new MeshStandardMaterial({ color: 0x55595d, metalness: 0.7, roughness: 0.5, envMapIntensity: 0.35 });
  const steelDark = new MeshStandardMaterial({ color: 0x3a3e42, metalness: 0.7, roughness: 0.55, envMapIntensity: 0.45 });
  const carbide = new MeshStandardMaterial({ color: 0x303436, metalness: 0.6, roughness: 0.35 });
  const edgeMat = new MeshBasicMaterial({ color: 0xf28c28, toneMapped: false });

  const part = new MeshPhysicalMaterial({
    color: BRONZE, metalness: 1, roughness: 0.3, envMapIntensity: 1.15,
    clearcoat: 0, specularIntensity: 1,
  });
  part.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noise };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCut;\nattribute float aTh;\nvarying float vCut;\nvarying float vTh;\nvarying vec3 vObj;\nvarying vec3 vAxisV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = aCut; vTh = aTh; vObj = position; vAxisV = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying float vCut;\nvarying float vTh;\nvarying vec3 vObj;\nvarying vec3 vAxisV;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 nzA = texture2D(uNoise, vec2(vObj.x * 0.011, vTh * 2.0));
        vec4 nzB = texture2D(uNoise, vec2(vObj.x * 0.16, vTh * 14.0));
        float cutK = smoothstep(0.02, 0.3, vCut);
        // surová tyč: tmavý oxid, skvrny
        vec3 oxide = vec3(0.12, 0.092, 0.06) * (0.75 + 0.45 * nzB.r) * (0.8 + 0.4 * nzA.g) + vec3(0.012, 0.018, 0.014) * nzA.b;
        diffuseColor.rgb = mix(oxide, diffuseColor.rgb * (0.94 + 0.12 * nzA.r), cutK);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float finK = smoothstep(0.6, 1.0, vCut);
        roughnessFactor = mix(0.78 + 0.15 * nzB.g, mix(0.36, 0.2, finK) + (nzA.b - 0.5) * 0.08, cutK);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(0.25, 1.0, cutK);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 ax = normalize(vAxisV);
          vec3 circ = normalize(cross(normal, ax));
          float fw = max(fwidth(vObj.x), 1e-4);
          float x = vObj.x;
          // stopy nože po obvodu: hrubování hrubší, načisto jemné
          float rough = 1.0 - finK;
          float k1 = 6.2832 / 1.6, k2 = 6.2832 / 0.9, k3 = 6.2832 / 3.3;
          float f1 = 1.0 - smoothstep(0.15, 0.45, fw * k1 / 6.2832);
          float f2 = 1.0 - smoothstep(0.15, 0.45, fw * k2 / 6.2832);
          float tA = 0.0;
          tA += 0.09 * rough * f1 * cos(x * k1 + nzA.b * 2.0);
          tA += 0.035 * f2 * cos(x * k2 + nzA.g * 3.0);
          tA += 0.02 * cos(x * k3 + nzB.a * 4.0);
          // nepatrné házení po obvodu: odlesky kloužou, když se díl točí
          float tC = (nzA.r - 0.5) * 0.06 + (nzB.b - 0.5) * 0.03;
          // okuje: hrubé hrbolky
          vec2 rawT = (nzB.gb - 0.5) * 0.4 + (nzA.ga - 0.5) * 0.3;
          tA = mix(rawT.x, tA, cutK);
          tC = mix(rawT.y, tC, cutK);
          normal = normalize(normal + ax * tA + circ * tC);
        }`);
  };

  /* ---------- obrobek ---------- */
  const N = N_ROWS * COLS;
  const pos = new Float32Array(N * 3);
  const nor = new Float32Array(N * 3);
  const cut = new Float32Array(N);
  const th = new Float32Array(N);
  for (let i = 0; i < N_ROWS; i++) for (let j = 0; j < COLS; j++) th[i * COLS + j] = j / SEG;
  const idx: number[] = [];
  for (let i = 0; i < N_ROWS - 1; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const geo = new BufferGeometry();
  const posA = new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage);
  const norA = new BufferAttribute(nor, 3).setUsage(DynamicDrawUsage);
  const cutA = new BufferAttribute(cut, 1).setUsage(DynamicDrawUsage);
  geo.setAttribute('position', posA);
  geo.setAttribute('normal', norA);
  geo.setAttribute('aCut', cutA);
  geo.setAttribute('aTh', new BufferAttribute(th, 1));
  geo.setIndex(idx);
  const work = new Mesh(geo, part);
  work.castShadow = true;
  work.receiveShadow = true;
  work.frustumCulled = false;
  // tmavé jádro, aby případná vlasová spára ve švu nebyla vidět
  const core = new Mesh(new CylinderGeometry(20, 20, 250, 24, 1, true).rotateZ(Math.PI / 2).translate(110, 0, 0), new MeshBasicMaterial({ color: 0x0b0c0d }));

  const spindle = new Group(); // vše, co se točí s vřetenem
  spindle.add(work, core);
  scene.add(spindle);

  let rows: Row[] = buildRows(0);
  let cPhase = 0;
  const prof: Profile = profileAt(0);
  const cosT = new Float32Array(COLS), sinT = new Float32Array(COLS);
  for (let j = 0; j < COLS; j++) {
    cosT[j] = Math.cos((j / SEG) * TWO_PI);
    sinT[j] = Math.sin((j / SEG) * TWO_PI);
  }

  let T = prof.thread;
  /** Bod plochy v řádku i při úhlu theta (smí být i mimo 0..2π kvůli švu). */
  const ev = { x: 0, r: 0, q: 0 };
  function evalAt(row: Row, theta: number) {
    const pr = prof.r, pq = prof.q;
    const x = row.u - (row.s * LEAD * theta) / TWO_PI;
    let r: number, q: number;
    const k = Math.round((x - TAB_X0) / TAB_DX);
    const er = k >= 0 && k < TAB_N ? pr[k] : 1e3;
    const eq = k >= 0 && k < TAB_N ? pq[k] : 0;
    const raw = rawR(x, theta);
    if (!Number.isNaN(row.ov)) {
      r = row.ov < 0 ? Math.min(er, raw) - 1.5 : row.ov;
      q = er < raw ? 1 : 0;
    } else {
      if (raw <= er) { r = raw; q = 0; } else { r = er; q = eq; }
      if (x > X_COLLAR_END && x < Z_THREAD1 + 4) {
        const psi = theta + (TWO_PI * x) / LEAD + cPhase;
        for (let s = 0; s < 2; s++) {
          const d = T.actStart === s && x <= T.front ? Math.max(T.act[s], T.done[s]) : T.done[s];
          if (d <= 0) continue;
          let w = (psi - s * Math.PI) / TWO_PI;
          w -= Math.round(w);
          const ex = Math.abs(w * LEAD) - ROOT_HALF;
          const rt = R_THREAD - d + (ex > 0 ? ex / TAN15 : 0);
          if (rt < r - 1e-4) { r = rt; q = 1; }
        }
      }
    }
    ev.x = x; ev.r = r; ev.q = q;
    return ev;
  }

  function surface(p: number) {
    profileAt(p, prof);
    T = prof.thread;
    for (let i = 0; i < N_ROWS; i++) {
      const row = rows[i];
      for (let j = 0; j < COLS; j++) {
        const e = evalAt(row, (j / SEG) * TWO_PI);
        const v = i * COLS + j;
        pos[v * 3] = e.x;
        pos[v * 3 + 1] = e.r * cosT[j];
        pos[v * 3 + 2] = e.r * sinT[j];
        cut[v] = e.q;
      }
    }
    normals();
    posA.needsUpdate = norA.needsUpdate = cutA.needsUpdate = true;
  }

  const ti = new Vector3(), tj = new Vector3(), nn = new Vector3(), pa = new Vector3(), pb = new Vector3();
  function P(v: number, out: Vector3) {
    return out.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
  }
  function normals() {
    for (let i = 0; i < N_ROWS; i++) {
      const sp = rows[i].split;
      for (let j = 0; j < COLS; j++) {
        const v = i * COLS + j;
        // podél osy
        let lo = sp === 2 ? i : Math.max(0, i - 1), hi = sp === 1 ? i : Math.min(N_ROWS - 1, i + 1);
        P(hi * COLS + j, pa); P(lo * COLS + j, pb);
        ti.subVectors(pa, pb);
        if (ti.lengthSq() < 1e-10) {
          // zdvojený řádek: zkus druhou stranu
          lo = Math.max(0, i - 2); hi = Math.min(N_ROWS - 1, i + 2);
          P(hi * COLS + j, pa); P(lo * COLS + j, pb);
          ti.subVectors(pa, pb);
          if (ti.lengthSq() < 1e-10) ti.set(1, 0, 0);
        }
        // po obvodu (přes šev s posunem o s·stoupání)
        // po obvodu; ve švu se soused dopočítá z plochy (θ = −dθ, 2π + dθ)
        const dth = TWO_PI / SEG;
        if (j === SEG) {
          const e = evalAt(rows[i], TWO_PI + dth);
          pa.set(e.x, e.r * Math.cos(dth), e.r * Math.sin(dth));
        } else P(i * COLS + j + 1, pa);
        if (j === 0) {
          const e = evalAt(rows[i], -dth);
          pb.set(e.x, e.r * Math.cos(dth), -e.r * Math.sin(dth));
        } else P(i * COLS + j - 1, pb);
        tj.subVectors(pa, pb);
        nn.crossVectors(tj, ti);
        if (nn.lengthSq() < 1e-12) nn.set(0, cosT[j], sinT[j]);
        nn.normalize();
        nor[v * 3] = nn.x; nor[v * 3 + 1] = nn.y; nor[v * 3 + 2] = nn.z;
      }
    }
  }

  /* ---------- sklíčidlo ---------- */
  const lathe = (pts: [number, number][], seg = 64) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg).rotateZ(-Math.PI / 2);
  // LatheGeometry rotuje kolem Y; po otočení o −90° kolem Z je y → x
  const chuck = new Group();
  const chuckBody = new Mesh(lathe([[0, -78], [92, -78], [100, -70], [100, -12], [96, -5], [0, -5]]), steelDark);
  chuckBody.castShadow = chuckBody.receiveShadow = true;
  chuck.add(chuckBody);
  const jawGeoA = new BoxGeometry(35, 26, 22).translate(12.5, 40 + 13, 0);
  const jawGeoB = new BoxGeometry(17, 22, 22).translate(3.5, 66 + 11, 0);
  const jawGeoC = new BoxGeometry(10, 12, 22).translate(-1, 88 + 6, 0);
  for (let k = 0; k < 3; k++) {
    const jaw = new Group();
    for (const g of [jawGeoA, jawGeoB, jawGeoC]) {
      const m = new Mesh(g, jawSteel);
      m.castShadow = m.receiveShadow = true;
      jaw.add(m);
    }
    // zdířka pro klíč mezi čelistmi
    const key = new Mesh(new BoxGeometry(2, 9, 9).translate(-4.5, 80, 0), dark);
    key.rotation.x = Math.PI / 3;
    jaw.add(key);
    jaw.rotation.x = (k * TWO_PI) / 3 + 0.4;
    chuck.add(jaw);
  }
  spindle.add(chuck);
  // vřeteník (nerotuje)
  const head = new Mesh(new BoxGeometry(260, 360, 330).translate(-80 - 130, -10, -10), shadowy);
  head.receiveShadow = true;
  scene.add(head);
  const nose = new Mesh(lathe([[0, -100], [70, -100], [70, -78], [0, -78]], 48), steelDark);
  scene.add(nose);

  /* ---------- koník a otočný hrot ---------- */
  const tip = 0;
  const liveCentre = new Mesh(
    lathe([[0, X_END - 8], [3.2, X_END - 2.5], [10, X_END + 9], [10, X_END + 16], [24, X_END + 18], [24, X_END + 60], [21, X_END + 64], [0, X_END + 64]], 48),
    steelDark,
  );
  liveCentre.castShadow = true;
  scene.add(liveCentre);
  const quill = new Mesh(lathe([[0, X_END + 64], [27, X_END + 64], [27, X_END + 150], [0, X_END + 150]], 48), steelDark);
  scene.add(quill);
  const tail = new Mesh(new BoxGeometry(200, 240, 220).translate(X_END + 150 + 100, -40, -10), paint);
  tail.receiveShadow = true;
  scene.add(tail);
  void tip;

  /* ---------- lože ---------- */
  const bed = new Group();
  const way1 = new Mesh(new BoxGeometry(900, 40, 60).translate(80, -175, -95), paint);
  const way2 = new Mesh(new BoxGeometry(900, 40, 60).translate(80, -175, 85), paint);
  const tray = new Mesh(new BoxGeometry(900, 10, 300).translate(80, -232, 0), dark);
  for (const m of [way1, way2, tray]) { m.receiveShadow = true; bed.add(m); }
  scene.add(bed);

  /* ---------- suport, nožová hlava, nože ---------- */
  const slide = new Group(); // příčný suport (pohyb X = svět z) na saních (pohyb Z = svět x)
  scene.add(slide);
  const post = new Group();
  slide.add(post);
  const POST_L = 62;
  const postBody = new Mesh(new BoxGeometry(64, 26, 64).translate(0, -34, 0), steelDark);
  const postTop = new Mesh(new BoxGeometry(64, 14, 64).translate(0, 8, 0), steelDark);
  const postCol = new Mesh(new BoxGeometry(30, 18, 30).translate(0, -12, 0), steelDark);
  post.add(postBody, postTop, postCol);
  // upínací šrouby nahoře
  for (const [sx, sz] of [[-16, -20], [16, -20], [-16, 20], [16, 20], [20, -16], [20, 16]] as const) {
    const s = new Mesh(new CylinderGeometry(5, 5, 9, 16).translate(sx, 19.5, sz), dark);
    post.add(s);
  }
  for (const m of [postBody, postTop, postCol]) { m.castShadow = true; m.receiveShadow = true; }
  // hrubovací nůž: vyměnitelná destička 80°, špička v ose (y = 0), hrot míří k ose (−z)
  const roughTool = new Group();
  {
    const e1 = new Vector2(0.7, 10), e2 = new Vector2(9.6, 1.7);
    const sh = new Shape([new Vector2(0, 0), e2, new Vector2(e1.x + e2.x, e1.y + e2.y), e1]);
    const ins = new Mesh(new ExtrudeGeometry(sh, { depth: 4.8, bevelEnabled: false }).rotateX(Math.PI / 2), carbide);
    // Shape v rovině xy → po otočení: x = x, y(shape) → z; vytažení do −y
    ins.castShadow = true;
    roughTool.add(ins);
    const edge = new Mesh(new BufferGeometry().setFromPoints([new Vector3(0, 0.05, 0), new Vector3(e1.x * 0.3, 0.05, e1.y * 0.3), new Vector3(e2.x * 0.22, 0.05, e2.y * 0.22)]), edgeMat);
    edge.geometry.setIndex([0, 1, 2]);
    roughTool.add(edge);
    const shank = new Mesh(new BoxGeometry(16, 16, 74).translate(6, -12.8, 8 + 37), steel);
    shank.castShadow = true;
    roughTool.add(shank);
    roughTool.position.set(0, 0, -POST_L);
  }
  // závitový nůž: rychlořezná ocel, tvar trapézu 30°, dno 3,4 mm
  const threadTool = new Group();
  {
    const h = 7, w0 = ROOT_HALF, w1 = ROOT_HALF + h * TAN15;
    const sh = new Shape([new Vector2(-w0, 0), new Vector2(w0, 0), new Vector2(w1, h), new Vector2(5, h + 3), new Vector2(5, 70), new Vector2(-5, 70), new Vector2(-5, h + 3), new Vector2(-w1, h)]);
    const blade = new Mesh(new ExtrudeGeometry(sh, { depth: 14, bevelEnabled: false }).rotateX(Math.PI / 2), steel);
    blade.castShadow = true;
    threadTool.add(blade);
    const edge = new Mesh(new BoxGeometry(w0 * 2, 0.4, 1.0).translate(0, 0.21, 0.5), edgeMat);
    threadTool.add(edge);
    // na pravé stěně nožové hlavy, míří do +x
    threadTool.rotation.y = -Math.PI / 2;
    threadTool.position.set(POST_L, 0, 0);
  }
  post.add(roughTool, threadTool);
  const cross = new Mesh(new BoxGeometry(110, 34, 230).translate(0, -64, 50), paint);
  const compound = new Mesh(new BoxGeometry(90, 20, 110).translate(0, -37, 10), paint);
  cross.castShadow = cross.receiveShadow = compound.receiveShadow = compound.castShadow = true;
  slide.add(cross, compound);
  const saddle = new Mesh(new BoxGeometry(200, 40, 320).translate(0, -101, 60), paint);
  saddle.receiveShadow = true;
  const saddleG = new Group();
  saddleG.add(saddle);
  scene.add(saddleG);

  /* ---------- světlo ---------- */
  const key = new DirectionalLight(0xfff4e8, 1.4);
  key.position.set(-120, 420, 260);
  key.target.position.set(110, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  const sc = key.shadow.camera;
  sc.left = -260; sc.right = 260; sc.top = 220; sc.bottom = -200; sc.near = 100; sc.far = 1200;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.6;
  scene.add(key, key.target);

  /* ---------- třísky ---------- */
  const chipMat = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.95, roughness: 0.32, envMapIntensity: 1.1 });
  const chips = new Chips({
    count: 150,
    geometry: chipGeometry(9, 1.6, 2.4, 0.85),
    material: chipMat,
    floorY: (x, z) => (Math.abs(x - toolX) < 100 && z > 30 && z < 160 ? -47 + 0 * z : -227),
    gravity: 1500,
    baseColor: BRONZE,
    hot: HOT,
    life: 7,
  });
  chips.mesh.castShadow = true;
  scene.add(chips.mesh);
  let toolX = 0;

  /* ---------- překryv: osa a kóta ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const ov = ctx.overlay;
  let axisEl: SVGLineElement | null = null;
  let dimG: SVGGElement | null = null;
  if (ov) {
    ov.innerHTML = '';
    axisEl = document.createElementNS(NS, 'line');
    axisEl.setAttribute('class', 'ms-axis');
    ov.appendChild(axisEl);
    dimG = document.createElementNS(NS, 'g');
    dimG.setAttribute('class', 'ms-dim');
    ov.appendChild(dimG);
  }
  let W = 1, H = 1;
  const proj = (x: number, y: number, z: number) => {
    const v = new Vector3(x, y, z).project(camera);
    return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as const;
  };
  function drawOverlay() {
    if (!ov || !axisEl || !dimG) return;
    ov.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const a = proj(-60, 0, 0), b = proj(X_END + 120, 0, 0);
    axisEl.setAttribute('x1', String(a[0])); axisEl.setAttribute('y1', String(a[1]));
    axisEl.setAttribute('x2', String(b[0])); axisEl.setAttribute('y2', String(b[1]));
    // kóta d 65 mm u konce závitu: obrysové body válce kolmo k pohledu
    const xd = 168, xl = X_JOURNAL + 34;
    const cam = camera.position;
    const vdir = new Vector3(cam.x - xd, cam.y, cam.z).normalize();
    const n = new Vector3(1, 0, 0).cross(vdir).normalize();
    if (n.y < 0) n.negate();
    const top = proj(xd, n.y * R_THREAD, n.z * R_THREAD), bot = proj(xd, -n.y * R_THREAD, -n.z * R_THREAD);
    const topL = proj(xl, n.y * R_THREAD, n.z * R_THREAD), botL = proj(xl, -n.y * R_THREAD, -n.z * R_THREAD);
    const ext = (p: readonly [number, number], q: readonly [number, number]) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      return `M${p[0] + (dx / l) * 4} ${p[1] + (dy / l) * 4}L${q[0] + (dx / l) * 10} ${q[1] + (dy / l) * 10}`;
    };
    const ar = (p: readonly [number, number], q: readonly [number, number]) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      const L = 9, Wd = 2.6;
      return `M${p[0]} ${p[1]}L${p[0] + ux * L - uy * Wd} ${p[1] + uy * L + ux * Wd}L${p[0] + ux * L + uy * Wd} ${p[1] + uy * L - ux * Wd}Z`;
    };
    const mx = (topL[0] + botL[0]) / 2, my = (topL[1] + botL[1]) / 2;
    const ang = (Math.atan2(botL[1] - topL[1], botL[0] - topL[0]) * 180) / Math.PI;
    dimG.innerHTML =
      `<path class="ms-thin" d="${ext(top, topL)}${ext(bot, botL)}M${topL[0]} ${topL[1]}L${botL[0]} ${botL[1]}"/>` +
      `<path class="ms-arrow" d="${ar(topL, botL)}${ar(botL, topL)}"/>` +
      `<text class="ms-num" transform="translate(${mx + 14} ${my}) rotate(${ang - 180})" text-anchor="middle">d 65 mm</text>`;
  }

  /* ---------- stav ---------- */
  let phiTime = 0;
  let phi0: number | null = null;
  let lastP = -1;
  let qual = 0;

  function frame() {
    // pohled obsluhy: shora asi 45°, jako když člověk stojí u stroje; kompozice posunutá doprava,
    // aby text ležel nad tmavým vřeteníkem
    const asp = W / H;
    const shift = asp > 1.3 ? W * 0.16 : 0;
    const F = W + 2 * shift;
    camera.aspect = F / H;
    camera.fov = asp > 1.3 ? 21 : 30;
    const tx = 118, el = (44 * Math.PI) / 180, az = (9 * Math.PI) / 180, D = 820;
    camera.position.set(tx + D * Math.cos(el) * Math.sin(az), D * Math.sin(el), D * Math.cos(el) * Math.cos(az));
    camera.lookAt(tx, -12, 0);
    camera.setViewOffset(F, H, 0, 0, W, H);
    camera.updateProjectionMatrix();
  }

  const api: GLScene = {
    update(p, dt, moving) {
      const lock = threadPhi(p);
      let phi: number;
      if (lock === null) {
        phi0 = null;
        phiTime += dt * 0.42 * TWO_PI;
        phi = phiTime;
      } else {
        if (phi0 === null) {
          phi0 = phiTime;
          const c = helixPhase(phi0);
          if (c !== cPhase) { cPhase = c; rows = buildRows(c); lastP = -1; }
        }
        phi = phi0 + lock;
        phiTime = phi0 + (p <= P_LOCK + 1e-4 ? 0 : 0);
      }
      spindle.rotation.x = phi;
      liveCentre.rotation.x = phi;

      if (p !== lastP) {
        surface(p);
        lastP = p;
      }
      const t = toolAt(p);
      toolX = t.x;
      slide.position.set(t.x, 0, t.r + POST_L);
      saddleG.position.set(t.x, 0, 0);
      post.rotation.y = (t.threadTool * Math.PI) / 2;
      // třísky jen při řezu a pohybu
      if (moving && t.cutting && dt > 0) {
        const tipW = new Vector3(t.x, 0.5, t.r + 0.5);
        const thread = t.kind === 'thread';
        const v = thread ? new Vector3(-30, 160, 120) : new Vector3(70, 170, 110);
        chips.emit(dt, thread ? 26 : 46, tipW, v, 80);
      }
      chips.update(dt);
      ui.step(stageOf(p));
      ui.read(t.label);
      if (dimG) dimG.style.opacity = p >= STAGE_AT[2] ? '1' : '0';
    },
    render() {
      renderer.render(scene, camera);
    },
    resize(w, h, dpr) {
      W = w; H = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      frame();
      drawOverlay();
    },
    setQuality(l) {
      qual = l;
      renderer.shadowMap.enabled = qual < 1;
      part.needsUpdate = true;
    },
    dispose() {
      disposeScene(scene);
      (env as Texture).dispose();
      noise.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      if (ov) ov.innerHTML = '';
    },
  };
  api.ready = (async () => {
    surface(0);
    frame();
    await compile(renderer as WebGLRenderer, scene, camera);
  })();
  return api;
}

void [R_RAW, X_JAW];
