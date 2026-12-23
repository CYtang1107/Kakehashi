// Small pictures of the furniture for the "Add furniture" list, drawn from the same shapes as the 3D house.
// Usage (from apps/mobile): npx tsx scripts/make-furniture-pictures.ts
import path from 'node:path';
import sharp from 'sharp';
import * as THREE from 'three';
import { PIECES, type PieceKind } from '@kakehashi/shared';
import { drawPiece } from '../src/furniture';

const SIZE = 192, FINE = 3, N = SIZE * FINE; // drawn three times larger, then made smaller for smooth edges
const eye = new THREE.Matrix4().makeRotationX(0.62).multiply(new THREE.Matrix4().makeRotationY(-0.55));
const sun = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();

async function picture(kind: PieceKind) {
  const { body, line } = drawPiece(kind, []);
  const seen = (g: THREE.BufferGeometry) => { const p = g.attributes.position, out: THREE.Vector3[] = []; for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(eye)); return out; };
  const outline = seen(line), front = seen(body), box = new THREE.Box3().setFromPoints(outline);
  const k = (N * 0.94) / Math.max(box.max.x - box.min.x, box.max.y - box.min.y), cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2;
  const px = Buffer.alloc(N * N * 4), depth = new Float32Array(N * N).fill(-Infinity);
  const paint = (points: THREE.Vector3[], shade: (i: number) => [number, number, number], back: boolean) => {
    for (let i = 0; i < points.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => ({ x: (points[i + j].x - cx) * k + N / 2, y: N / 2 - (points[i + j].y - cy) * k, z: points[i + j].z }));
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (!area || (area > 0) !== back) continue; // the line is the far side of a slightly larger shape
      const rgb = shade(i);
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= Math.min(N - 1, Math.ceil(Math.max(a.y, b.y, c.y))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= Math.min(N - 1, Math.ceil(Math.max(a.x, b.x, c.x))); x++) {
          const X = x + 0.5, Y = y + 0.5;
          const u = ((b.x - X) * (c.y - Y) - (b.y - Y) * (c.x - X)) / area, v = ((c.x - X) * (a.y - Y) - (c.y - Y) * (a.x - X)) / area, w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const z = u * a.z + v * b.z + w * c.z, n = y * N + x;
          if (z <= depth[n]) continue;
          depth[n] = z;
          px.set([...rgb, 255], n * 4);
        }
      }
    }
  };
  const { normal, color } = body.attributes, n = new THREE.Vector3(), c = new THREE.Color();
  paint(outline, () => [91, 62, 43], true);
  paint(front, (i) => {
    n.fromBufferAttribute(normal, i);
    c.fromBufferAttribute(color, i).multiplyScalar(0.72 + 0.34 * Math.max(0, n.dot(sun)));
    const s = c.clone().convertLinearToSRGB();
    return [s.r, s.g, s.b].map((v) => Math.round(Math.min(1, v) * 255)) as [number, number, number];
  }, false);
  await sharp(px, { raw: { width: N, height: N, channels: 4 } }).resize(SIZE, SIZE).png({ palette: true, colours: 96 }).toFile(path.join(__dirname, '..', 'assets', 'furniture', `${kind}.png`));
}

(async () => { for (const kind of Object.keys(PIECES) as PieceKind[]) await picture(kind); })();
