import {
  AIRCON_WIND_ZONE,
  FLOOR_ZONES,
  PASSAGE_ZONES,
  ROOM,
  ROUTE_POINTS,
  WINDOW_CHECKS,
  solidWallRects,
  type Clearance,
  type FloorPlan,
  type Rect,
} from '../data/floorplan';
import { clearPoly, itemPoly, polyAabb, polyOverlap, rectPoly, toWorld, pointInPoly, type Poly } from './geometry';
import type { Item, Warning } from './types';

export interface Obstacle {
  id: string;
  name: string;
  poly: Poly;
  kind: 'wall' | 'fixture';
}

/** 바닥을 막는 고정 장애물 (벽 + 바닥 설비) */
export function staticObstacles(plan: FloorPlan, glassBlocks = true): Obstacle[] {
  const out: Obstacle[] = [];
  for (const w of plan.walls) {
    solidWallRects(w, { glassBlocks }).forEach((r, i) => out.push({ id: `${w.id}#${i}`, name: w.name, poly: rectPoly(r), kind: 'wall' }));
  }
  for (const f of plan.fixtures) {
    if (!f.floor) continue;
    out.push({ id: f.id, name: f.name, poly: rectPoly(f), kind: 'fixture' });
  }
  return out;
}

function clearanceZones(plan: FloorPlan): Clearance[] {
  const zs: Clearance[] = [...PASSAGE_ZONES.filter((z) => z.id !== 'pz-entry')];
  for (const f of plan.fixtures) if (f.clearances) zs.push(...f.clearances);
  return zs;
}

/** 사분원 클리어런스는 부채꼴 다각형으로 */
function zonePoly(z: Clearance): Poly {
  if (z.draw === 'arc' && z.cx !== undefined && z.cz !== undefined && z.r && z.a0 !== undefined && z.a1 !== undefined) {
    const pts: Poly = [{ x: z.cx, z: z.cz }];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const a = ((z.a0 + ((z.a1 - z.a0) * i) / n) * Math.PI) / 180;
      pts.push({ x: z.cx + Math.cos(a) * z.r, z: z.cz + Math.sin(a) * z.r });
    }
    return pts;
  }
  return rectPoly(z);
}

/* ------------------------------------------------------------------ 격자 (동선·면적) */

export const CELL = 50;
const GW = Math.ceil(ROOM.width / CELL);
const GH = Math.ceil(ROOM.depth / CELL);

export interface Grid {
  w: number;
  h: number;
  /** 0 = 비어있음, 1 = 막힘 */
  blocked: Uint8Array;
  /** 가장 가까운 장애물(벽·설비·가구)까지 거리(mm) */
  dist: Float32Array;
  /** 가장 가까운 가구까지 거리(mm) */
  distF: Float32Array;
}

function rasterize(blocked: Uint8Array, poly: Poly, value = 1) {
  const bb = polyAabb(poly);
  const i0 = Math.max(0, Math.floor(bb.x0 / CELL));
  const i1 = Math.min(GW - 1, Math.floor((bb.x1 - 0.01) / CELL));
  const j0 = Math.max(0, Math.floor(bb.z0 / CELL));
  const j1 = Math.min(GH - 1, Math.floor((bb.z1 - 0.01) / CELL));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (pointInPoly({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }, poly)) blocked[j * GW + i] = value;
    }
  }
}

/** 2-pass chamfer 거리 변환. border: 격자 바깥 값 */
function distanceField(mask: Uint8Array, border: number): Float32Array {
  const INF = 1e9;
  const dist = new Float32Array(GW * GH);
  for (let k = 0; k < dist.length; k++) dist[k] = mask[k] ? 0 : INF;
  const a = CELL;
  const b = CELL * Math.SQRT2;
  const get = (i: number, j: number) => (i < 0 || j < 0 || i >= GW || j >= GH ? border : dist[j * GW + i]);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const k = j * GW + i;
      if (!dist[k]) continue;
      dist[k] = Math.min(dist[k], get(i - 1, j) + a, get(i, j - 1) + a, get(i - 1, j - 1) + b, get(i + 1, j - 1) + b);
    }
  for (let j = GH - 1; j >= 0; j--)
    for (let i = GW - 1; i >= 0; i--) {
      const k = j * GW + i;
      if (!dist[k]) continue;
      dist[k] = Math.min(dist[k], get(i + 1, j) + a, get(i, j + 1) + a, get(i + 1, j + 1) + b, get(i - 1, j + 1) + b);
    }
  return dist;
}

/** 장애물 격자 + 거리장 */
export function buildGrid(plan: FloorPlan, items: Item[]): Grid {
  const blocked = new Uint8Array(GW * GH);
  const furn = new Uint8Array(GW * GH);
  // 통행용으로는 미닫이 유리도 막힌 것으로 본다
  for (const o of staticObstacles(plan, true)) rasterize(blocked, o.poly);
  for (const it of items) if (!it.flat) rasterize(furn, itemPoly(it));
  for (let k = 0; k < blocked.length; k++) if (furn[k]) blocked[k] = 1;
  // 셀 중심 기준이므로 장애물 경계까지 거리 = 셀 거리 - CELL/2
  const dist = distanceField(blocked, -CELL / 2).map((d) => Math.max(0, d - CELL / 2));
  const distF = distanceField(furn, 1e9).map((d) => Math.max(0, d - CELL / 2));
  return { w: GW, h: GH, blocked, dist, distF };
}

/**
 * 최대 병목 경로(widest path): 출발점에서 목표까지 가는 경로 중
 * '가장 좁은 곳'이 가장 넓은 경로를 찾는다. 반환: 통로 폭(mm)과 병목 셀
 */
export function widestPath(g: Grid, sx: number, sz: number, tx: number, tz: number): { width: number; bottleneck: { x: number; z: number }[]; reachable: boolean } {
  const si = Math.min(GW - 1, Math.max(0, Math.floor(sx / CELL)));
  const sj = Math.min(GH - 1, Math.max(0, Math.floor(sz / CELL)));
  const ti = Math.min(GW - 1, Math.max(0, Math.floor(tx / CELL)));
  const tj = Math.min(GH - 1, Math.max(0, Math.floor(tz / CELL)));
  const N = GW * GH;
  const best = new Float32Array(N).fill(-1);
  const prev = new Int32Array(N).fill(-1);
  // 단순 이진 힙 (최대 힙)
  const heap: [number, number][] = [];
  const push = (v: number, k: number) => {
    heap.push([v, k]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] >= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] > heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] > heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  // 통로 폭 판정 지표: 가구가 가장 가까운 장애물 중 하나일 때만 그 거리를 센다.
  // (중문 개구부 450처럼 구조 자체가 좁은 곳은 가구 탓이 아니므로 제외)
  const CAP = 5000;
  const metric = (k: number) => (g.distF[k] <= g.dist[k] + CELL ? g.dist[k] : CAP);
  const sk = sj * GW + si;
  const tk = tj * GW + ti;
  best[sk] = metric(sk);
  push(best[sk], sk);
  while (heap.length) {
    const [v, k] = pop();
    if (v < best[k]) continue;
    if (k === tk) break;
    const i = k % GW;
    const j = (k - i) / GW;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
        const nk = nj * GW + ni;
        if (g.blocked[nk]) continue;
        // 대각선은 양옆이 모두 열려 있어야 통과
        if (di && dj && (g.blocked[j * GW + ni] || g.blocked[nj * GW + i])) continue;
        const nv = Math.min(v, metric(nk));
        if (nv > best[nk]) {
          best[nk] = nv;
          prev[nk] = k;
          push(nv, nk);
        }
      }
  }
  if (g.blocked[sk] || g.blocked[tk] || (prev[tk] === -1 && tk !== sk)) return { width: 0, bottleneck: [], reachable: false };
  // 목표 바로 앞(설비 앞 작업 위치)은 원래 좁을 수 있으므로 경로 양 끝 300mm 는 제외
  const path: number[] = [];
  for (let k = tk; k !== -1; k = prev[k]) path.push(k);
  const trim = Math.round(300 / CELL);
  const core = path.length > trim * 2 + 1 ? path.slice(trim, path.length - trim) : path;
  let minD = CAP;
  for (const k of core) minD = Math.min(minD, metric(k));
  if (minD >= CAP) return { width: CAP, bottleneck: [], reachable: true };
  // 셀 중심 샘플링 보정 (+CELL)
  const width = Math.max(0, Math.round((minD * 2 + CELL) / 10) * 10);
  const bottleneck = core.filter((k) => metric(k) <= minD + CELL / 2).map((k) => ({ x: ((k % GW) + 0.5) * CELL, z: (Math.floor(k / GW) + 0.5) * CELL }));
  return { width, bottleneck, reachable: true };
}

/* ------------------------------------------------------------------ 면적 */

export interface AreaStats {
  total: number; // ㎡
  occupied: number;
  free: number;
  ratio: number; // 0~1
}

/** 방(마루) 영역의 남은 바닥 면적. 고정 설비(옷장)는 전체 면적에서 제외 */
export function roomArea(plan: FloorPlan, items: Item[]): AreaStats {
  const room = FLOOR_ZONES.find((z) => z.countArea)!;
  const r: Rect = { x0: room.x0, x1: room.x1, z0: room.z0 + 100, z1: room.z1 - 50 }; // 칸막이 두께 제외
  const step = 25;
  let total = 0;
  let occ = 0;
  const fixed = plan.fixtures.filter((f) => f.floor).map((f) => rectPoly(f));
  const polys = items.filter((i) => !i.flat).map(itemPoly);
  const bbs = polys.map(polyAabb);
  for (let z = r.z0 + step / 2; z < r.z1; z += step) {
    for (let x = r.x0 + step / 2; x < r.x1; x += step) {
      const p = { x, z };
      if (fixed.some((f) => pointInPoly(p, f))) continue;
      total++;
      for (let k = 0; k < polys.length; k++) {
        const bb = bbs[k];
        if (x < bb.x0 || x > bb.x1 || z < bb.z0 || z > bb.z1) continue;
        if (pointInPoly(p, polys[k])) {
          occ++;
          break;
        }
      }
    }
  }
  const cellM2 = (step * step) / 1e6;
  return { total: total * cellM2, occupied: occ * cellM2, free: (total - occ) * cellM2, ratio: total ? occ / total : 0 };
}

/* ------------------------------------------------------------------ 종합 검사 */

export interface CheckResult {
  warnings: Warning[];
  /** 겹침(빨간색) 가구 */
  conflictIds: Set<string>;
  /** 경고(주황) 가구 */
  cautionIds: Set<string>;
  area: AreaStats;
  routes: { id: string; name: string; width: number; reachable: boolean; ok: boolean }[];
}

export function bedHead(it: Item) {
  return toWorld(it, 0, -it.d / 2 + 250);
}

export function runChecks(plan: FloorPlan, items: Item[]): CheckResult {
  const warnings: Warning[] = [];
  const conflict = new Set<string>();
  const caution = new Set<string>();
  const solid = items.filter((i) => !i.flat);
  const polys = new Map(items.map((i) => [i.id, itemPoly(i)]));
  const obstacles = staticObstacles(plan, false); // 배치 검사: 벽·설비 본체만 (유리 경로는 별도 구역으로)
  const glassLeaves = staticObstacles(plan, true).filter((o) => o.kind === 'wall' && !obstacles.some((p) => p.id === o.id));

  // 1) 가구 ↔ 가구
  for (let a = 0; a < solid.length; a++)
    for (let b = a + 1; b < solid.length; b++) {
      const A = solid[a];
      const B = solid[b];
      const pen = polyOverlap(polys.get(A.id)!, polys.get(B.id)!, 5);
      if (pen > 0) {
        conflict.add(A.id).add(B.id);
        warnings.push({ id: `ov-${A.id}-${B.id}`, level: 'error', message: `${A.name}와(과) ${B.name}이(가) 겹칩니다 (${Math.round(pen / 10)}cm)`, itemIds: [A.id, B.id] });
      }
    }

  // 2) 가구 ↔ 벽·고정 설비 / 실내 범위
  for (const it of solid) {
    const p = polys.get(it.id)!;
    for (const o of [...obstacles, ...glassLeaves]) {
      const pen = polyOverlap(p, o.poly, 5);
      if (pen > 0) {
        conflict.add(it.id);
        warnings.push({ id: `ob-${it.id}-${o.id}`, level: 'error', message: `${it.name}이(가) ${o.name}에 ${Math.round(pen / 10)}cm 겹칩니다`, itemIds: [it.id] });
      }
    }
    const bb = polyAabb(p);
    if (bb.x0 < -5 || bb.z0 < -5 || bb.x1 > ROOM.width + 5 || bb.z1 > ROOM.depth + 5) {
      conflict.add(it.id);
      warnings.push({ id: `out-${it.id}`, level: 'error', message: `${it.name}이(가) 실내 범위를 벗어났습니다`, itemIds: [it.id] });
    }
  }

  // 3) 가구 ↔ 문 열림 / 동선 구역
  for (const z of clearanceZones(plan)) {
    const zp = zonePoly(z);
    for (const it of solid) {
      if (it.h < 30) continue;
      if (polyOverlap(polys.get(it.id)!, zp, 20) > 0) {
        caution.add(it.id);
        warnings.push({ id: `cz-${z.id}-${it.id}`, level: 'warn', message: `${it.name}이(가) ${z.label}을(를) 침범합니다`, itemIds: [it.id] });
      }
    }
  }

  // 4) 가구 자체 사용 공간 (책상 앞 의자 공간, 서랍 여는 공간 등)
  for (const it of solid) {
    const cp = clearPoly(it);
    if (!cp) continue;
    const label = it.clear?.label ?? '사용 공간';
    const blockers: string[] = [];
    for (const o of solid) {
      if (o.id === it.id) continue;
      // 의자는 책상/식탁 사용 공간 안에 있는 게 정상
      if (o.model === 'chair' && (it.model === 'desk' || it.model === 'foldTable')) continue;
      if (it.model === 'chair' && (o.model === 'desk' || o.model === 'foldTable')) continue;
      if (polyOverlap(cp, polys.get(o.id)!, 30) > 0) blockers.push(o.name);
    }
    for (const o of obstacles) if (polyOverlap(cp, o.poly, 30) > 0) blockers.push(o.name);
    if (blockers.length) {
      caution.add(it.id);
      warnings.push({ id: `uc-${it.id}`, level: 'warn', message: `${it.name}의 ${label}이(가) ${[...new Set(blockers)].join(', ')}에 막힙니다`, itemIds: [it.id] });
    }
  }

  // 5) 통로 폭 600 미만 / 동선 막힘
  const grid = buildGrid(plan, items);
  const routes: CheckResult['routes'] = [];
  for (const t of ROUTE_POINTS.targets) {
    const r = widestPath(grid, ROUTE_POINTS.start.x, ROUTE_POINTS.start.z, t.x, t.z);
    const ok = r.reachable && r.width >= 600;
    routes.push({ id: t.id, name: t.name, width: r.width, reachable: r.reachable, ok });
    if (!r.reachable) {
      warnings.push({ id: `rt-${t.id}`, level: t.severity === 'info' ? 'info' : 'error', message: `현관에서 ${t.name}까지 가는 길이 막혔습니다`, itemIds: [] });
    } else if (r.width < 600) {
      warnings.push({
        id: `rt-${t.id}`,
        level: t.severity,
        message: `${t.name} 가는 통로 폭이 ${Math.round(r.width / 10)}cm 입니다 (권장 60cm 이상)`,
        itemIds: [],
        cells: r.bottleneck,
      });
    }
  }

  // 6) 에어컨 바람 직격 (침대 머리)
  const wz = AIRCON_WIND_ZONE;
  for (const it of items.filter((i) => i.isBed)) {
    const h = bedHead(it);
    if (h.x >= wz.x0 && h.x <= wz.x1 && h.z >= wz.z0 && h.z <= wz.z1) {
      warnings.push({ id: `ac-${it.id}`, level: 'info', message: `${it.name} 머리 쪽이 에어컨 바람 직격 구역에 있습니다. 머리 방향을 바꾸는 것을 고려해 보세요`, itemIds: [it.id] });
    }
  }

  // 7) 창문 가림
  for (const w of WINDOW_CHECKS) {
    for (const it of solid) {
      if (it.h <= w.sill) continue;
      const bb = polyAabb(polys.get(it.id)!);
      const near = w.wall === 'left' ? bb.x0 < w.depth && bb.z1 > w.from && bb.z0 < w.to : bb.z0 < w.depth && bb.x1 > w.from && bb.x0 < w.to;
      if (near) {
        const cover = w.wall === 'left' ? Math.min(bb.z1, w.to) - Math.max(bb.z0, w.from) : Math.min(bb.x1, w.to) - Math.max(bb.x0, w.from);
        const pct = Math.round((cover / (w.to - w.from)) * 100);
        warnings.push({
          id: `win-${w.id}-${it.id}`,
          level: 'info',
          message: `${it.name}(높이 ${Math.round(it.h / 10)}cm)이(가) ${w.name}을(를) 약 ${pct}% 가립니다 (창턱 ${w.sill / 10}cm)`,
          itemIds: [it.id],
        });
      }
    }
  }

  const order = { error: 0, warn: 1, info: 2 } as const;
  warnings.sort((a, b) => order[a.level] - order[b.level]);
  return { warnings, conflictIds: conflict, cautionIds: caution, area: roomArea(plan, items), routes };
}

/* ------------------------------------------------------------------ 간격 표시 */

export interface Gap {
  dir: 'left' | 'right' | 'up' | 'down';
  from: { x: number; z: number };
  to: { x: number; z: number };
  dist: number;
}

/** 선택 가구의 바운딩 박스에서 4방향으로 가장 가까운 벽/설비/가구까지 간격 */
export function itemGaps(plan: FloorPlan, items: Item[], it: Item): Gap[] {
  const bb = polyAabb(itemPoly(it));
  const rects: Rect[] = [];
  for (const o of staticObstacles(plan, true)) rects.push(polyAabb(o.poly));
  for (const o of items) if (o.id !== it.id && !o.flat) rects.push(polyAabb(itemPoly(o)));
  const cx = (bb.x0 + bb.x1) / 2;
  const cz = (bb.z0 + bb.z1) / 2;
  const out: Gap[] = [];
  const minOverlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 1;

  let best = Infinity;
  for (const r of rects) if (minOverlap(bb.z0, bb.z1, r.z0, r.z1) && r.x1 <= bb.x0 + 1) best = Math.min(best, bb.x0 - r.x1);
  if (best < 2500 && best > 0) out.push({ dir: 'left', from: { x: bb.x0 - best, z: cz }, to: { x: bb.x0, z: cz }, dist: best });
  best = Infinity;
  for (const r of rects) if (minOverlap(bb.z0, bb.z1, r.z0, r.z1) && r.x0 >= bb.x1 - 1) best = Math.min(best, r.x0 - bb.x1);
  if (best < 2500 && best > 0) out.push({ dir: 'right', from: { x: bb.x1, z: cz }, to: { x: bb.x1 + best, z: cz }, dist: best });
  best = Infinity;
  for (const r of rects) if (minOverlap(bb.x0, bb.x1, r.x0, r.x1) && r.z1 <= bb.z0 + 1) best = Math.min(best, bb.z0 - r.z1);
  if (best < 2500 && best > 0) out.push({ dir: 'up', from: { x: cx, z: bb.z0 - best }, to: { x: cx, z: bb.z0 }, dist: best });
  best = Infinity;
  for (const r of rects) if (minOverlap(bb.x0, bb.x1, r.x0, r.x1) && r.z0 >= bb.z1 - 1) best = Math.min(best, r.z0 - bb.z1);
  if (best < 2500 && best > 0) out.push({ dir: 'down', from: { x: cx, z: bb.z1 }, to: { x: cx, z: bb.z1 + best }, dist: best });
  return out;
}

/* ------------------------------------------------------------------ 벽 스냅 */

/** 가구 바운딩 박스가 벽/설비 면에 snapDist 이내면 딱 붙도록 보정한 중심 좌표 */
export function wallSnap(plan: FloorPlan, it: Item, snapDist = 120): { x: number; z: number } {
  const bb = polyAabb(itemPoly(it));
  const rects = staticObstacles(plan, true).map((o) => polyAabb(o.poly));
  let dx = 0,
    dz = 0;
  let bx = snapDist,
    bz = snapDist;
  for (const r of rects) {
    const zo = Math.min(bb.z1, r.z1) - Math.max(bb.z0, r.z0) > 0;
    const xo = Math.min(bb.x1, r.x1) - Math.max(bb.x0, r.x0) > 0;
    if (zo) {
      const dl = r.x1 - bb.x0; // 왼쪽 벽 면
      if (Math.abs(dl) < bx && r.x1 <= bb.x0 + snapDist && r.x0 < bb.x0) {
        bx = Math.abs(dl);
        dx = dl;
      }
      const dr = r.x0 - bb.x1;
      if (Math.abs(dr) < bx && r.x0 >= bb.x1 - snapDist && r.x1 > bb.x1) {
        bx = Math.abs(dr);
        dx = dr;
      }
    }
    if (xo) {
      const du = r.z1 - bb.z0;
      if (Math.abs(du) < bz && r.z1 <= bb.z0 + snapDist && r.z0 < bb.z0) {
        bz = Math.abs(du);
        dz = du;
      }
      const dd = r.z0 - bb.z1;
      if (Math.abs(dd) < bz && r.z0 >= bb.z1 - snapDist && r.z1 > bb.z1) {
        bz = Math.abs(dd);
        dz = dd;
      }
    }
  }
  return { x: it.x + dx, z: it.z + dz };
}

export { zonePoly };
