import type { Rect } from '../data/floorplan';
import type { Item } from './types';

export type Pt = { x: number; z: number };
export type Poly = Pt[];

const DEG = Math.PI / 180;

/** 로컬(u: 가로, v: 세로/앞쪽 +) → 월드. 평면도(z 아래) 기준 시계 방향 회전 */
export function toWorld(item: Pick<Item, 'x' | 'z' | 'rot'>, u: number, v: number): Pt {
  const c = Math.cos(item.rot * DEG);
  const s = Math.sin(item.rot * DEG);
  return { x: item.x + u * c - v * s, z: item.z + u * s + v * c };
}

export function toLocal(item: Pick<Item, 'x' | 'z' | 'rot'>, p: Pt): { u: number; v: number } {
  const c = Math.cos(item.rot * DEG);
  const s = Math.sin(item.rot * DEG);
  const dx = p.x - item.x;
  const dz = p.z - item.z;
  return { u: dx * c + dz * s, v: -dx * s + dz * c };
}

export function circlePoly(cx: number, cz: number, r: number, n = 20): Poly {
  const out: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
  }
  return out;
}

/** 가구 본체 평면 다각형 */
export function itemPoly(item: Item): Poly {
  if (item.round) {
    // 타원 근사
    const out: Poly = [];
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push(toWorld(item, (Math.cos(a) * item.w) / 2, (Math.sin(a) * item.d) / 2));
    }
    return out;
  }
  const hw = item.w / 2;
  const hd = item.d / 2;
  return [toWorld(item, -hw, -hd), toWorld(item, hw, -hd), toWorld(item, hw, hd), toWorld(item, -hw, hd)];
}

/** 가구 사용 공간 다각형 (앞쪽 사각형 또는 원형 반경) */
export function clearPoly(item: Item): Poly | null {
  const c = item.clear;
  if (!c) return null;
  if (c.radius) return circlePoly(item.x, item.z, c.radius, 24);
  if (c.front && c.front > 0) {
    const hw = item.w / 2;
    const hd = item.d / 2;
    return [toWorld(item, -hw, hd), toWorld(item, hw, hd), toWorld(item, hw, hd + c.front), toWorld(item, -hw, hd + c.front)];
  }
  return null;
}

export function rectPoly(r: Rect): Poly {
  return [
    { x: r.x0, z: r.z0 },
    { x: r.x1, z: r.z0 },
    { x: r.x1, z: r.z1 },
    { x: r.x0, z: r.z1 },
  ];
}

export function polyAabb(p: Poly): Rect {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const q of p) {
    if (q.x < x0) x0 = q.x;
    if (q.x > x1) x1 = q.x;
    if (q.z < z0) z0 = q.z;
    if (q.z > z1) z1 = q.z;
  }
  return { x0, x1, z0, z1 };
}

function project(p: Poly, ax: number, az: number): [number, number] {
  let mn = Infinity,
    mx = -Infinity;
  for (const q of p) {
    const d = q.x * ax + q.z * az;
    if (d < mn) mn = d;
    if (d > mx) mx = d;
  }
  return [mn, mx];
}

/**
 * 볼록 다각형 SAT 교차 검사. tol 만큼 파고들어야 교차로 본다 (벽에 딱 붙인 경우 경고 방지).
 * 반환값: 최소 침투 깊이 (교차하지 않으면 0)
 */
export function polyOverlap(a: Poly, b: Poly, tol = 1): number {
  let minPen = Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      let ax = -(p2.z - p1.z);
      let az = p2.x - p1.x;
      const len = Math.hypot(ax, az);
      if (len < 1e-9) continue;
      ax /= len;
      az /= len;
      const [a0, a1] = project(a, ax, az);
      const [b0, b1] = project(b, ax, az);
      const pen = Math.min(a1, b1) - Math.max(a0, b0);
      if (pen <= tol) return 0;
      if (pen < minPen) minPen = pen;
    }
  }
  return minPen === Infinity ? 0 : minPen;
}

export function pointInPoly(p: Pt, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function rectsOverlap(a: Rect, b: Rect, tol = 0): boolean {
  return a.x0 < b.x1 - tol && a.x1 > b.x0 + tol && a.z0 < b.z1 - tol && a.z1 > b.z0 + tol;
}

/** 원(cx, cz, r)과 볼록 다각형 충돌 시 밀어낼 벡터. 충돌 없으면 null */
export function circlePolyPush(cx: number, cz: number, r: number, poly: Poly): Pt | null {
  const inside = pointInPoly({ x: cx, z: cz }, poly);
  let best = Infinity;
  let bx = 0,
    bz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 0 ? ((cx - a.x) * ex + (cz - a.z) * ez) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + ex * t;
    const pz = a.z + ez * t;
    const d = Math.hypot(cx - px, cz - pz);
    if (d < best) {
      best = d;
      bx = px;
      bz = pz;
    }
  }
  if (inside) {
    const dx = bx - cx;
    const dz = bz - cz;
    const l = Math.hypot(dx, dz) || 1;
    return { x: (dx / l) * (best + r), z: (dz / l) * (best + r) };
  }
  if (best >= r) return null;
  const dx = cx - bx;
  const dz = cz - bz;
  const l = Math.hypot(dx, dz) || 1;
  return { x: (dx / l) * (r - best), z: (dz / l) * (r - best) };
}

/** 다각형 면적 (shoelace) */
export function polyArea(p: Poly): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    const r = p[(i + 1) % p.length];
    a += q.x * r.z - r.x * q.z;
  }
  return Math.abs(a) / 2;
}

export const snap = (v: number, step: number) => Math.round(v / step) * step;
export const normDeg = (d: number) => ((Math.round(d) % 360) + 360) % 360;
