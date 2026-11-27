import {
  WebGLRenderer, Scene, PMREMGenerator, Mesh, BoxGeometry, PlaneGeometry, MeshBasicMaterial, Color,
  DataTexture, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, UnsignedByteType,
  BufferGeometry, Float32BufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, Vector3,
  InstancedBufferAttribute, DynamicDrawUsage, ACESFilmicToneMapping, SRGBColorSpace, BackSide, Texture,
  type Camera,
} from 'three';
const MAX_DPR = 1.5;

export function makeRenderer(host: HTMLElement, opts: { alpha?: boolean; clear?: number } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: !!opts.alpha, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MAX_DPR));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  if (opts.alpha) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(opts.clear ?? 0x101214, 1);
  const c = renderer.domElement;
  c.setAttribute('aria-hidden', 'true');
  c.setAttribute('tabindex', '-1');
  host.appendChild(c);
  return renderer;
}

/** Kompilace shaderů bez dlouhé úlohy, kde to jde. */
export async function compile(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  const r = renderer as WebGLRenderer & { compileAsync?: (s: Scene, c: Camera) => Promise<unknown> };
  if (r.compileAsync) await r.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
}

/**
 * Prostředí dílny pro odrazy: tmavá hala, dlouhé zářivky nad strojem rovnoběžně s osou,
 * okno vlevo a světlejší strop. Válec pak dostane ostrý podélný pruh jako skutečné soustružené tyče.
 */
export function workshopEnv(renderer: WebGLRenderer, opts: { axis?: 'x' | 'y'; warm?: boolean; studio?: boolean } = {}): Texture {
  const s = new Scene();
  const room = new Mesh(new BoxGeometry(60, 30, 60), new MeshBasicMaterial({ color: new Color(opts.studio ? 0.32 : 0.035, opts.studio ? 0.33 : 0.036, opts.studio ? 0.33 : 0.038), side: BackSide }));
  s.add(room);
  const lamp = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, k: number, warm = false) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: warm ? new Color(k, k * 0.86, k * 0.7) : new Color(k, k, k * 1.02) }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    s.add(m);
  };
  const along = opts.axis !== 'y';
  if (opts.studio) {
    // fotostudio produktů: velký softbox nahoře, světlé pozadí
    lamp(40, 14, 0, 14.9, 2, Math.PI / 2, 0, 3.2);
    lamp(40, 6, 0, -6, 29.9, 0, Math.PI, 1.4);
    lamp(40, 8, 0, 4, -29.9, 0, 0, 1.8);
    lamp(30, 10, 0, -14.9, 0, -Math.PI / 2, 0, 0.5);
  } else if (along) {
    // dvě zářivky nad osou (osa x), jedna nad obsluhou
    lamp(34, 0.9, 0, 14.9, -3, Math.PI / 2, 0, 9);
    lamp(34, 0.9, 0, 14.9, 6, Math.PI / 2, 0, 6);
    lamp(14, 9, -29.9, 4, 8, 0, Math.PI / 2, 1.6, true); // okno vlevo
    lamp(40, 6, 0, 2, 29.9, 0, Math.PI, 0.35); // světlá stěna za obsluhou
    lamp(40, 10, 0, -14.9, 0, -Math.PI / 2, 0, 0.12); // podlaha
  } else {
    lamp(1, 30, -4, 14.9, 0, Math.PI / 2, 0, 8);
    lamp(1, 30, 6, 14.9, 0, Math.PI / 2, 0, 6);
    lamp(24, 9, 0, 5, 29.9, 0, Math.PI, 0.6);
    lamp(14, 9, -29.9, 4, 0, 0, Math.PI / 2, 1.6, true);
    lamp(40, 10, 0, -14.9, 0, -Math.PI / 2, 0, 0.12);
  }
  const pm = new PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  s.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
  });
  return rt.texture;
}

/** Šum 256² RGBA (hodnotový, hladký), dlaždicový. */
export function noiseTexture(size = 256): DataTexture {
  const n = size * size;
  const data = new Uint8Array(n * 4);
  const layers = [8, 16, 32, 64];
  const grids = layers.map((g) => {
    const a = new Float32Array(g * g * 4);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    return a;
  });
  const sample = (gi: number, u: number, v: number, ch: number) => {
    const g = layers[gi], a = grids[gi];
    const x = u * g, y = v * g;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => a[(((j % g) + g) % g * g + (((i % g) + g) % g)) * 4 + ch];
    return at(x0, y0) * (1 - sx) * (1 - sy) + at(x0 + 1, y0) * sx * (1 - sy) + at(x0, y0 + 1) * (1 - sx) * sy + at(x0 + 1, y0 + 1) * sx * sy;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let ch = 0; ch < 4; ch++) {
        const u = x / size, v = y / size;
        const val = sample(0, u, v, ch) * 0.45 + sample(1, u, v, ch) * 0.28 + sample(2, u, v, ch) * 0.17 + sample(3, u, v, ch) * 0.1;
        data[(y * size + x) * 4 + ch] = Math.round(val * 255);
      }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/* ---------- třísky ---------- */

/** Stočená třísková stužka (šroubovice), délka ~ len, poloměr zakřivení rad. */
export function chipGeometry(len: number, width: number, rad: number, turns = 0.8, seg = 10, thick = 0.12): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = t * turns * Math.PI * 2;
    const cx = Math.cos(a) * rad, cy = Math.sin(a) * rad, cz = t * len * 0.35;
    const w = width * (0.75 + 0.25 * Math.sin(t * Math.PI));
    pos.push(cx, cy, cz - w / 2, cx, cy, cz + w / 2);
    pos.push(cx * (1 - thick / rad), cy * (1 - thick / rad), cz - w / 2, cx * (1 - thick / rad), cy * (1 - thick / rad), cz + w / 2);
    if (i < seg) {
      const b = i * 4;
      idx.push(b, b + 1, b + 4, b + 1, b + 5, b + 4); // vnější
      idx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7); // vnitřní
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.center();
  return g;
}

export interface ChipOpts {
  count: number;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
  floorY: number | ((x: number, z: number) => number);
  gravity: number;
  baseColor: Color;
  hot?: Color; // krátké zabarvení po vzniku
  life: number;
}

/** Instancované třísky s jednoduchou gravitací, fond pevné velikosti. */
export class Chips {
  mesh: InstancedMesh;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private age: Float32Array;
  private rest: Uint8Array;
  private next = 0;
  private o = new Object3D();
  private c = new Color();
  private acc = 0;
  constructor(private opt: ChipOpts) {
    const n = opt.count;
    this.mesh = new InstancedMesh(opt.geometry, opt.material, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.rot = new Float32Array(n * 3);
    this.spin = new Float32Array(n * 3);
    this.age = new Float32Array(n).fill(1e9);
    this.rest = new Uint8Array(n);
    this.mesh.count = n;
    for (let i = 0; i < n; i++) this.hide(i);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  private hide(i: number) {
    this.o.position.set(0, -1e5, 0);
    this.o.scale.setScalar(0.0001);
    this.o.updateMatrix();
    this.mesh.setMatrixAt(i, this.o.matrix);
  }
  /** rate = třísek za sekundu */
  emit(dt: number, rate: number, at: Vector3, v: Vector3, spread: number) {
    this.acc += rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      const i = this.next;
      this.next = (this.next + 1) % this.opt.count;
      const j = i * 3;
      this.pos[j] = at.x; this.pos[j + 1] = at.y; this.pos[j + 2] = at.z;
      this.vel[j] = v.x + (Math.random() - 0.5) * spread;
      this.vel[j + 1] = v.y + (Math.random() - 0.3) * spread;
      this.vel[j + 2] = v.z + (Math.random() - 0.5) * spread;
      for (let k = 0; k < 3; k++) {
        this.rot[j + k] = Math.random() * 6.28;
        this.spin[j + k] = (Math.random() - 0.5) * 18;
      }
      this.age[i] = 0;
      this.rest[i] = 0;
    }
  }
  update(dt: number) {
    const { count, gravity, life, baseColor, hot } = this.opt;
    const floor = this.opt.floorY;
    for (let i = 0; i < count; i++) {
      if (this.age[i] > life) continue;
      this.age[i] += dt;
      const j = i * 3;
      if (!this.rest[i]) {
        this.vel[j + 1] -= gravity * dt;
        this.pos[j] += this.vel[j] * dt;
        this.pos[j + 1] += this.vel[j + 1] * dt;
        this.pos[j + 2] += this.vel[j + 2] * dt;
        for (let k = 0; k < 3; k++) this.rot[j + k] += this.spin[j + k] * dt;
        const fy = typeof floor === 'number' ? floor : floor(this.pos[j], this.pos[j + 2]);
        if (this.pos[j + 1] < fy) {
          this.pos[j + 1] = fy;
          this.rest[i] = 1; // tříska leží
          this.rot[j] = Math.round(this.rot[j] / Math.PI) * Math.PI + 0.3;
        }
      }
      if (this.age[i] > life) {
        this.hide(i);
        continue;
      }
      this.o.position.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]);
      this.o.rotation.set(this.rot[j], this.rot[j + 1], this.rot[j + 2]);
      this.o.scale.setScalar(1);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
      const h = hot ? Math.max(0, 1 - this.age[i] / 0.22) : 0;
      this.c.copy(baseColor);
      if (h > 0 && hot) this.c.lerp(hot, h * h);
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export function disposeScene(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as unknown;
    const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const x of list as MeshStandardMaterial[]) {
      for (const k of Object.keys(x)) {
        const v = (x as unknown as Record<string, unknown>)[k];
        if (v && (v as Texture).isTexture) (v as Texture).dispose();
      }
      x.dispose();
    }
  });
}
