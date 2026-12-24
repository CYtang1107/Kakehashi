import * as THREE from 'three';

// Cartoon surfaces for the 3D house: flat colours with soft lines, worked out pixel by pixel so they look the
// same on the web and on a phone (a phone has no canvas to draw on).
const DETAIL = 64; // pixels per block
type Paint = (x: number, y: number, w: number, h: number) => string;

const line = (v: number, every: number, thick: number) => v % every < thick;
const planks = (board: string, gap: string): Paint => (x, y) => {
  const row = Math.floor(y / 24);
  return line(y, 24, 2) || (x + (row % 3) * 38) % 112 < 2 ? gap : board;
};
const checks = (a: string, b: string, size: number): Paint => (x, y) => ((Math.floor(x / size) + Math.floor(y / size)) % 2 ? a : b);
// Tatami mats: fine straw lines with a dark green cloth edge, laid in the usual staggered way.
const tatami: Paint = (x, y, w, h) => {
  const a = w / 3, b = h / 3, edge = 4;
  const near = (v: number, at: number) => Math.abs(v - at) < edge;
  const seam = x < edge || y < edge || x > w - edge || y > h - edge
    || (near(x, a) && y < 2 * b) || (near(x, 2 * a) && y > b) || (near(y, b) && x > a) || (near(y, 2 * b) && x < 2 * a);
  return seam ? '#73855A' : line(y, 6, 1) ? '#C3C98B' : '#CDD298';
};
const FLOORS: Record<string, Paint> = {
  living: planks('#DDAE7B', '#CB9966'), bedroom: planks('#E8C598', '#D9B07F'), storage: planks('#C09470', '#AC805D'),
  kitchen: checks('#F3EEE3', '#E6DECE', 30), bath: checks('#D8EBEF', '#C7E0E6', 18), washitsu: tatami,
  stairs: () => '#D9B282',
};

const cache = new Map<string, THREE.DataTexture>();
export function floorTexture(roomId: string, w: number, d: number): THREE.DataTexture {
  const key = `${roomId} ${w} ${d}`;
  const old = cache.get(key);
  if (old) return old;
  const paint = FLOORS[roomId] ?? FLOORS.living, W = Math.round(w * DETAIL), H = Math.round(d * DETAIL);
  const data = new Uint8Array(W * H * 4), colour = new Map<string, number[]>();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = paint(x, y, W, H);
    let rgb = colour.get(c);
    if (!rgb) colour.set(c, rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    data.set([rgb[0], rgb[1], rgb[2], 255], ((H - 1 - y) * W + x) * 4); // the texture's first row is the bottom one
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

// A rounded slab for the garden.
export function roundedSlab(w: number, d: number, r: number, h: number): THREE.ExtrudeGeometry {
  const a = w / 2, b = d / 2, s = new THREE.Shape();
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r);
  s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r);
  s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
}

// Item pictures, loaded once. A picture that cannot load is tried again next time.
const pictures = new Map<string, Promise<THREE.Texture>>();
export function loadPicture(uri: string): Promise<THREE.Texture> {
  const old = pictures.get(uri);
  if (old) return old;
  const next = new Promise<THREE.Texture>((resolve, reject) => {
    new THREE.TextureLoader().load(uri, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      resolve(tex);
    }, undefined, reject);
  });
  pictures.set(uri, next);
  next.catch(() => pictures.delete(uri));
  return next;
}

// A round badge drawn pixel by pixel: a white disc with a coloured ring, and a plus for a place that is still free.
const badges = new Map<string, THREE.DataTexture>();
export function badge(color: string, plus = false): THREE.DataTexture {
  const key = `${color} ${plus}`, old = badges.get(key);
  if (old) return old;
  const N = 96, data = new Uint8Array(N * N * 4), ring = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const soft = (v: number) => Math.min(1, Math.max(0, v + 0.5));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - N / 2, dy = y + 0.5 - N / 2, r = Math.hypot(dx, dy), edge = N / 2 - 2;
    const cross = plus && Math.min(Math.max(Math.abs(dx) / 4.5, Math.abs(dy) / 20), Math.max(Math.abs(dy) / 4.5, Math.abs(dx) / 20)) < 1 ? 1 : 0;
    const ink = Math.max(soft(r - (edge - (plus ? 8 : 6))), cross);
    data.set([...ring.map((c) => Math.round(255 + (c - 255) * ink)), Math.round(255 * soft(edge - r) * (ink || plus ? 1 : 0.86))], (y * N + x) * 4);
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  badges.set(key, tex);
  return tex;
}

// How an item's picture is drawn. In or on furniture it comes a little nearer, so the back of a shelf or the top of
// a chest never cuts into it, while a board or a drawer front in front of it still does.
// One that has left is a pale shape with a soft line round it, where it used to be kept.
export function itemMaterial({ gone, kept }: { gone?: boolean; kept?: boolean }): THREE.SpriteMaterial {
  const material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.02 });
  material.onBeforeCompile = (shader) => {
    if (kept) shader.vertexShader = shader.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
      vec4 nearer = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + 0.17, 1.0);
      gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
    if (gone) shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
      float inkAt(vec2 uv) { return uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ? 0.0 : texture2D(map, uv).a; }
      void main() {`).replace('#include <map_fragment>', `
      float shape = inkAt(vMapUv), inside = shape;
      for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; inside = min(inside, inkAt(vMapUv + 0.035 * vec2(cos(a), sin(a)))); }
      float edge = shape - inside;
      float light = smoothstep(0.12, 0.7, dot(texture2D(map, vMapUv).rgb, vec3(0.3, 0.6, 0.1))); // a faint memory of what it was
      vec3 faint = mix(vec3(0.62, 0.48, 0.37), vec3(1.0, 0.97, 0.91), light);
      diffuseColor = vec4(mix(faint, vec3(0.36, 0.22, 0.13), edge), shape * mix(0.52, 0.78, edge));`);
  };
  material.customProgramCacheKey = () => `item ${gone ? 'gone' : ''} ${kept ? 'kept' : ''}`;
  return material;
}

// The same for an item with a body: lit like the furniture, or pale once it has left.
export function bodyMaterial(gone?: boolean): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ transparent: Boolean(gone) });
  material.onBeforeCompile = (shader) => { // the sides are painted with a blurred copy of the picture, so they are plain and not striped
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float side; varying float vSide;\nvoid main() { vSide = side;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vSide;\nvoid main() {').replace('#include <map_fragment>', `
      vec4 sharpOne = texture2D(map, vMapUv), softOne = texture2D(map, vMapUv, 3.5);
      vec3 paint = mix(sharpOne.rgb, softOne.rgb / max(softOne.a, 0.3), smoothstep(0.35, 0.9, vSide));
      ${gone ? `float light = smoothstep(0.08, 0.6, dot(paint, vec3(0.3, 0.6, 0.1)));
      diffuseColor = vec4(mix(vec3(0.6, 0.47, 0.37), vec3(0.95, 0.92, 0.86), light), 0.6);` : 'diffuseColor.rgb *= paint;'}`);
  };
  material.customProgramCacheKey = () => `body ${gone ? 'gone' : ''}`;
  return material;
}
