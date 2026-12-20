import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KEY, MARKERS, WALLS, WINDOW_CHECKS, OUTLETS, PASSAGE_ZONES, ROOM, wallRect, type Clearance, type Fixture, type FloorPlan, type Wall } from '../data/floorplan';
import { allCatalog, useItems, useStore } from '../lib/store';
import { itemGaps, wallSnap, type CheckResult } from '../lib/checks';
import { clearPoly, itemPoly, normDeg, polyAabb, snap, toWorld, type Poly } from '../lib/geometry';
import type { Item } from '../lib/types';

const MAT_FILL: Record<string, string> = {
  wood: '#e7e3dc',
  tileDark: '#a9abad',
  tileEntry: '#c9c6c0',
};

const pts = (p: Poly) => p.map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)}`).join(' ');
const cm = (mm: number) => `${Math.round(mm / 10)}`;

interface Props {
  check: CheckResult;
  /** 비교 화면용 읽기 전용 */
  readOnly?: boolean;
  itemsOverride?: Item[];
  svgId?: string;
}

export function Plan2D({ check, readOnly, itemsOverride, svgId }: Props) {
  const liveItems = useItems();
  const items = itemsOverride ?? liveItems;
  const plan = useStore((s) => s.plan);
  const selectedId = useStore((s) => s.selectedId);
  const mode = useStore((s) => s.mode);
  const tool = useStore((s) => s.tool);
  const measure = useStore((s) => s.measure);
  const showClear = useStore((s) => s.showClearances);
  const showGaps = useStore((s) => s.showGaps);

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 400, h: 600 });
  // 보기: 중심(mm), 배율(px/mm)
  const [view, setView] = useState<{ cx: number; cz: number; k: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  /** 사용자가 직접 확대/이동했는지 — 아니면 화면 크기·방향이 바뀔 때마다 다시 맞춤 */
  const userAdjusted = useRef(false);
  const fit = useCallback(() => {
    userAdjusted.current = false;
    const pad = readOnly ? 150 : 480;
    const k = Math.min(size.w / (ROOM.width + pad * 2), size.h / (ROOM.depth + pad * 2));
    setView({ cx: ROOM.width / 2, cz: ROOM.depth / 2, k });
  }, [size, readOnly]);

  useEffect(() => {
    if (!view || readOnly || !userAdjusted.current) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h]);

  const v = view ?? { cx: ROOM.width / 2, cz: ROOM.depth / 2, k: 0.1 };
  const vbW = size.w / v.k;
  const vbH = size.h / v.k;
  const vb = `${v.cx - vbW / 2} ${v.cz - vbH / 2} ${vbW} ${vbH}`;
  /** 화면 1px 에 해당하는 mm */
  const px = 1 / v.k;

  const toMm = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current!;
      const r = svg.getBoundingClientRect();
      return { x: v.cx - vbW / 2 + (clientX - r.left) * px, z: v.cz - vbH / 2 + (clientY - r.top) * px };
    },
    [v.cx, v.cz, vbW, vbH, px],
  );

  /* ---------------------------------------------------------- 상호작용 */
  type Drag =
    | { type: 'item'; id: string; dx: number; dz: number; moved: boolean }
    | { type: 'rotate'; id: string }
    | { type: 'fixture'; id: string; dx: number; dz: number; w: number; d: number }
    | { type: 'pan'; sx: number; sy: number; cx: number; cz: number }
    | null;
  const drag = useRef<Drag>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);

  const onItemDown = (e: React.PointerEvent, it: Item) => {
    if (readOnly || tool === 'measure' || mode !== 'furniture') return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const s = useStore.getState();
    s.select(it.id);
    s.checkpoint();
    const p = toMm(e.clientX, e.clientY);
    drag.current = { type: 'item', id: it.id, dx: it.x - p.x, dz: it.z - p.z, moved: false };
  };

  const onRotateDown = (e: React.PointerEvent, it: Item) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    useStore.getState().checkpoint();
    drag.current = { type: 'rotate', id: it.id };
  };

  const onFixtureDown = (e: React.PointerEvent, f: Fixture) => {
    if (readOnly || mode !== 'structure' || tool === 'measure') return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    useStore.getState().select(`fx:${f.id}`);
    const p = toMm(e.clientX, e.clientY);
    drag.current = { type: 'fixture', id: f.id, dx: f.x0 - p.x, dz: f.z0 - p.z, w: f.x1 - f.x0, d: f.z1 - f.z0 };
  };

  const onBgDown = (e: React.PointerEvent) => {
    if (readOnly) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: v.k };
      drag.current = null;
      return;
    }
    if (tool === 'measure') {
      const p = toMm(e.clientX, e.clientY);
      const s = useStore.getState();
      const sn = { x: snap(p.x, 10), z: snap(p.z, 10) };
      s.set({ measure: s.measure.length >= 2 ? [sn] : [...s.measure, sn] });
      return;
    }
    useStore.getState().select(null);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, cx: v.cx, cz: v.cz };
  };

  const onMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const k = Math.min(1, Math.max(0.03, (pinch.current.k * d) / pinch.current.d));
      userAdjusted.current = true;
      setView({ ...v, k });
      return;
    }
    const dr = drag.current;
    if (!dr) return;
    const s = useStore.getState();
    if (dr.type === 'pan') {
      userAdjusted.current = true;
      setView({ ...v, cx: dr.cx - (e.clientX - dr.sx) * px, cz: dr.cz - (e.clientY - dr.sy) * px });
      return;
    }
    const p = toMm(e.clientX, e.clientY);
    if (dr.type === 'item') {
      const it = s.items().find((i) => i.id === dr.id);
      if (!it) return;
      let nx = p.x + dr.dx;
      let nz = p.z + dr.dz;
      if (s.snapGrid) {
        // 바운딩 박스 왼쪽·위 모서리를 100mm 격자에 맞춤
        const bb = polyAabb(itemPoly({ ...it, x: nx, z: nz }));
        nx += snap(bb.x0, 100) - bb.x0;
        nz += snap(bb.z0, 100) - bb.z0;
      }
      if (s.snapWall) {
        const w = wallSnap(s.plan, { ...it, x: nx, z: nz }, 150);
        nx = w.x;
        nz = w.z;
      }
      dr.moved = true;
      s.updateItem(dr.id, { x: Math.round(nx), z: Math.round(nz) });
    } else if (dr.type === 'rotate') {
      const it = s.items().find((i) => i.id === dr.id);
      if (!it) return;
      // 회전 손잡이는 머리(-v) 방향 → atan2 기준 -90° 보정
      let a = (Math.atan2(p.z - it.z, p.x - it.x) * 180) / Math.PI + 90;
      a = e.shiftKey ? Math.round(a) : snap(a, 15);
      s.updateItem(dr.id, { rot: normDeg(a) });
    } else if (dr.type === 'fixture') {
      const x0 = snap(p.x + dr.dx, 50);
      const z0 = snap(p.z + dr.dz, 50);
      s.updateFixture(dr.id, { x0, x1: x0 + dr.w, z0, z1: z0 + dr.d });
    }
  };

  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const dr = drag.current;
    if (dr?.type === 'item' && !dr.moved) {
      // 클릭만 했으면 체크포인트 제거
      const s = useStore.getState();
      s.set({ past: s.past.slice(0, -1) });
    }
    drag.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    if (readOnly) return;
    const p = toMm(e.clientX, e.clientY);
    const f = Math.exp(-e.deltaY * 0.0015);
    const k = Math.min(1, Math.max(0.03, v.k * f));
    userAdjusted.current = true;
    // 커서 위치 고정 줌
    setView({ k, cx: p.x - (p.x - v.cx) * (v.k / k), cz: p.z - (p.z - v.cz) * (v.k / k) });
  };

  // 카탈로그에서 드래그&드롭
  const onDrop = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData('text/catalog');
    if (!id) return;
    e.preventDefault();
    const s = useStore.getState();
    const entry = allCatalog(s.customCatalog).find((c) => c.id === id);
    if (!entry) return;
    const p = toMm(e.clientX, e.clientY);
    s.addItem(entry, snap(p.x, 50), snap(p.z, 50));
  };

  /* ---------------------------------------------------------- 그리기 */
  const selItem = items.find((i) => i.id === selectedId);
  const gaps = useMemo(() => (selItem && showGaps && !readOnly ? itemGaps(plan, items, selItem) : []), [plan, items, selItem, showGaps, readOnly]);
  const fs = Math.max(60, Math.min(140, 11 * px)); // 기본 글자 크기(mm)

  return (
    <div ref={wrapRef} className={`plan-wrap ${tool === 'measure' ? 'measuring' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <svg
        id={svgId}
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        width={size.w}
        height={size.h}
        viewBox={vb}
        onPointerDown={onBgDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        style={{ touchAction: 'none', display: 'block', background: '#f7f6f3', fontFamily: 'Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif' }}
      >
        <defs>
          <pattern id="hatch" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="60" height="60" fill="#d4d4d2" />
            <line x1="0" y1="0" x2="0" y2="60" stroke="#9e9e9b" strokeWidth="14" />
          </pattern>
          <pattern id="grid100" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M100 0H0V100" fill="none" stroke="#000" strokeOpacity="0.06" strokeWidth={px * 0.8} />
          </pattern>
          <pattern id="grid1000" width="1000" height="1000" patternUnits="userSpaceOnUse">
            <path d="M1000 0H0V1000" fill="none" stroke="#000" strokeOpacity="0.14" strokeWidth={px} />
          </pattern>
          <pattern id="tile" width="300" height="300" patternUnits="userSpaceOnUse">
            <rect width="300" height="300" fill="#a9abad" />
            <path d="M300 0H0V300" fill="none" stroke="#8d8f92" strokeWidth="8" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="#3a8f86" />
          </marker>
        </defs>

        {/* 바닥 */}
        {plan.zones.map((z) => (
          <rect key={z.id} x={z.x0} y={z.z0} width={z.x1 - z.x0} height={z.z1 - z.z0} fill={z.material === 'tileDark' ? 'url(#tile)' : MAT_FILL[z.material]} />
        ))}
        <rect x={0} y={0} width={ROOM.width} height={ROOM.depth} fill="url(#grid100)" pointerEvents="none" />
        <rect x={0} y={0} width={ROOM.width} height={ROOM.depth} fill="url(#grid1000)" pointerEvents="none" />
        {/* 집 밖 (현관문 너머) */}
        <rect x={KEY.bathX1 + ROOM.wallT} y={KEY.hallZ0 + KEY.hallDepth + ROOM.wallT} width={ROOM.width - KEY.bathX1} height={ROOM.depth - KEY.hallZ0 - KEY.hallDepth} fill="#f4f3f0" pointerEvents="none" />
        <text x={(KEY.bathX1 + ROOM.width) / 2 + 50} y={KEY.hallZ0 + KEY.hallDepth + 520} fontSize={fs * 0.9} textAnchor="middle" fill="#00000040" pointerEvents="none">
          집 밖 (공용 복도)
        </text>
        {plan.zones.map((z) => (
          <text key={z.id} x={z.id === 'entry' || z.id === 'hall' ? z.x1 - 500 : (z.x0 + z.x1) / 2} y={z.id === 'room' ? z.z1 - 250 : z.id === 'laundry' ? z.z1 - 120 : z.id === 'hall' ? z.z1 - 200 : (z.z0 + z.z1) / 2} fontSize={fs * 1.1} textAnchor="middle" fill="#00000055" fontWeight={600} pointerEvents="none">
            {z.name}
            {z.level !== 0 ? ` (${z.level / 10}cm)` : ''}
          </text>
        ))}

        {/* 동선·문 열림 공간 (점선) */}
        {showClear && <ClearanceLayer zones={[...PASSAGE_ZONES, ...plan.fixtures.flatMap((f) => f.clearances ?? [])]} px={px} fs={fs} />}

        {/* 고정 설비 */}
        {plan.fixtures.map((f) => (
          <FixtureShape2D key={f.id} f={f} px={px} fs={fs} selected={selectedId === `fx:${f.id}`} editable={mode === 'structure'} onDown={(e) => onFixtureDown(e, f)} />
        ))}

        {/* 벽 */}
        {plan.walls.map((w) => (
          <WallShape key={w.id} w={w} px={px} />
        ))}

        {/* 콘센트·스위치 등 */}
        <MarkerLayer fs={fs} px={px} />

        {/* 가구 */}
        {[...items]
          .sort((a, b) => Number(!a.flat) - Number(!b.flat))
          .map((it) => (
            <ItemShape
              key={it.id}
              it={it}
              px={px}
              fs={fs}
              selected={it.id === selectedId}
              conflict={check.conflictIds.has(it.id)}
              caution={check.cautionIds.has(it.id)}
              showClear={showClear}
              onDown={(e) => onItemDown(e, it)}
              onRotate={(e) => onRotateDown(e, it)}
              readOnly={!!readOnly}
            />
          ))}

        {/* 통로 병목 */}
        {check.warnings
          .filter((w) => w.cells?.length)
          .flatMap((w) => w.cells!.map((c, i) => <circle key={`${w.id}-${i}`} cx={c.x} cy={c.z} r={30} fill="#e5484d" fillOpacity={0.6} pointerEvents="none" />))}

        {/* 간격 표시 */}
        {gaps.map((g) => (
          <DimLine key={g.dir} a={g.from} b={g.to} label={`${cm(g.dist)}`} px={px} fs={fs * 0.9} color="#2f6fde" />
        ))}

        {/* 측정 */}
        {!readOnly && measure.map((m, i) => (
          <circle key={i} cx={m.x} cy={m.z} r={5 * px} fill="#d6336c" />
        ))}
        {!readOnly && measure.length === 2 && <DimLine a={measure[0]} b={measure[1]} label={`${(Math.hypot(measure[1].x - measure[0].x, measure[1].z - measure[0].z) / 10).toFixed(1)}cm`} px={px} fs={fs * 1.1} color="#d6336c" />}

        {/* 외곽 치수 */}
        {!readOnly && <OuterDims px={px} fs={fs} />}
      </svg>
      {!readOnly && (
        <div className="plan-zoom">
          <button onClick={() => ((userAdjusted.current = true), setView({ ...v, k: Math.min(1, v.k * 1.25) }))} aria-label="확대">＋</button>
          <button onClick={() => ((userAdjusted.current = true), setView({ ...v, k: Math.max(0.03, v.k / 1.25) }))} aria-label="축소">－</button>
          <button onClick={fit} aria-label="화면 맞춤">⤢</button>
        </div>
      )}
    </div>
  );
}

/* ================================================================ 하위 요소 */

function DimLine({ a, b, label, px, fs, color }: { a: { x: number; z: number }; b: { x: number; z: number }; label: string; px: number; fs: number; color: string }) {
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const tw = label.length * fs * 0.62 + fs * 0.6;
  return (
    <g pointerEvents="none">
      <line x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke={color} strokeWidth={1.5 * px} />
      <circle cx={a.x} cy={a.z} r={3 * px} fill={color} />
      <circle cx={b.x} cy={b.z} r={3 * px} fill={color} />
      <rect x={mx - tw / 2} y={mz - fs * 0.75} width={tw} height={fs * 1.4} rx={fs * 0.3} fill="#fff" stroke={color} strokeWidth={px} />
      <text x={mx} y={mz + fs * 0.35} fontSize={fs} textAnchor="middle" fill={color} fontWeight={700}>
        {label}
      </text>
    </g>
  );
}

function OuterDims({ px, fs }: { px: number; fs: number }) {
  const c = '#6b6b6b';
  const off = 350;
  const tick = (x: number, z: number, horiz: boolean) => (horiz ? <line x1={x} y1={z - 60} x2={x} y2={z + 60} stroke={c} strokeWidth={px} /> : <line x1={x - 60} y1={z} x2={x + 60} y2={z} stroke={c} strokeWidth={px} />);
  const chainH = (z: number, xs: number[]) => (
    <g>
      <line x1={xs[0]} y1={z} x2={xs[xs.length - 1]} y2={z} stroke={c} strokeWidth={px} />
      {xs.map((x) => (
        <g key={x}>{tick(x, z, true)}</g>
      ))}
      {xs.slice(1).map((x, i) => (
        <text key={x} x={(x + xs[i]) / 2} y={z - 40} fontSize={fs * 0.85} textAnchor="middle" fill={c}>
          {cm(x - xs[i])}
        </text>
      ))}
    </g>
  );
  const chainV = (x: number, zs: number[], left: boolean) => (
    <g>
      <line x1={x} y1={zs[0]} x2={x} y2={zs[zs.length - 1]} stroke={c} strokeWidth={px} />
      {zs.map((z) => (
        <g key={z}>{tick(x, z, false)}</g>
      ))}
      {zs.slice(1).map((z, i) => (
        <text key={z} x={x + (left ? -50 : 50)} y={(z + zs[i]) / 2} fontSize={fs * 0.85} textAnchor="middle" fill={c} transform={`rotate(-90 ${x + (left ? -50 : 50)} ${(z + zs[i]) / 2})`}>
          {cm(z - zs[i])}
        </text>
      ))}
    </g>
  );
  return (
    <g pointerEvents="none">
      {chainH(-off, uniq([0, ...WINDOW_CHECKS.filter((w) => w.wall === 'back').flatMap((w) => [w.from, w.to]), KEY.laundryX1, ROOM.width]))}
      {chainH(-off - 280, [0, ROOM.width])}
      {chainH(ROOM.depth + off, uniq([0, KEY.bathX1 + ROOM.wallT / 2]))}
      {chainH(KEY.hallZ0 + KEY.hallDepth + off, uniq([KEY.bathX1 + ROOM.wallT / 2, ...doorX(), ROOM.width]))}
      {chainV(-off, uniq([0, KEY.laundryZ1, KEY.roomZ0, ...WINDOW_CHECKS.filter((w) => w.wall === 'left').flatMap((w) => [w.from, w.to]), KEY.roomZ1, KEY.hallZ0, ROOM.depth]), true)}
      {chainV(ROOM.width + off, uniq([0, KEY.laundryZ1, KEY.roomZ0, KEY.roomZ1, KEY.hallZ0, KEY.hallZ0 + KEY.hallDepth]), false)}
    </g>
  );
}

function ClearanceLayer({ zones, px, fs }: { zones: Clearance[]; px: number; fs: number }) {
  return (
    <g pointerEvents="none">
      {zones.map((z) => {
        const stroke = z.id.includes('slide') ? '#3a8f86' : '#8a7f72';
        if (z.draw === 'arc' && z.cx !== undefined && z.cz !== undefined && z.r && z.a0 !== undefined && z.a1 !== undefined) {
          const a0 = (z.a0 * Math.PI) / 180;
          const a1 = (z.a1 * Math.PI) / 180;
          const p0 = { x: z.cx + Math.cos(a0) * z.r, z: z.cz + Math.sin(a0) * z.r };
          const p1 = { x: z.cx + Math.cos(a1) * z.r, z: z.cz + Math.sin(a1) * z.r };
          return (
            <g key={z.id}>
              <path d={`M${z.cx} ${z.cz}L${p0.x} ${p0.z}A${z.r} ${z.r} 0 0 1 ${p1.x} ${p1.z}Z`} fill="#8a7f72" fillOpacity={0.06} stroke={stroke} strokeWidth={1.2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />
            </g>
          );
        }
        if (z.draw === 'slide') {
          const zc = (z.z0 + z.z1) / 2;
          return <line key={z.id} x1={z.x0 + 40} y1={zc} x2={z.x1 - 40} y2={zc} stroke={stroke} strokeWidth={1.5 * px} strokeDasharray={`${6 * px} ${4 * px}`} markerStart="url(#arrow)" markerEnd="url(#arrow)" />;
        }
        return (
          <g key={z.id}>
            <rect x={z.x0} y={z.z0} width={z.x1 - z.x0} height={z.z1 - z.z0} fill="#8a7f72" fillOpacity={0.06} stroke={stroke} strokeWidth={1.2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />
            <text x={(z.x0 + z.x1) / 2} y={(z.z0 + z.z1) / 2 + fs * 0.3} fontSize={fs * 0.7} textAnchor="middle" fill="#8a7f72">
              {z.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function FixtureShape2D({ f, px, fs, selected, editable, onDown }: { f: Fixture; px: number; fs: number; selected: boolean; editable: boolean; onDown: (e: React.PointerEvent) => void }) {
  const w = f.x1 - f.x0;
  const d = f.z1 - f.z0;
  const wallMounted = !f.floor;
  // 벽부착 설비(보일러·에어컨 등)는 아래 바닥 설비 라벨과 겹치지 않게 벽 옆에 작게
  const small = Math.min(w, d) < 200 || wallMounted;
  return (
    <g onPointerDown={onDown} style={{ cursor: editable ? 'move' : 'default' }}>
      <rect
        x={f.x0}
        y={f.z0}
        width={w}
        height={d}
        fill={wallMounted ? '#ffffff' : 'url(#hatch)'}
        fillOpacity={wallMounted ? 0.7 : 1}
        stroke={selected ? '#2f6fde' : '#6e6e6c'}
        strokeWidth={(selected ? 2.5 : 1) * px}
        strokeDasharray={wallMounted ? `${4 * px} ${3 * px}` : undefined}
      />
      {f.shape === 'toilet' && <ellipse cx={(f.x0 + f.x1) / 2} cy={f.z0 + d * 0.42} rx={w * 0.35} ry={d * 0.3} fill="#fff" stroke="#6e6e6c" strokeWidth={px} />}
      {f.shape === 'basin' && <ellipse cx={(f.x0 + f.x1) / 2} cy={f.z0 + d * 0.45} rx={w * 0.38} ry={d * 0.3} fill="#fff" stroke="#6e6e6c" strokeWidth={px} />}
      {f.shape === 'washer' && <circle cx={(f.x0 + f.x1) / 2} cy={(f.z0 + f.z1) / 2} r={w * 0.32} fill="#fff" stroke="#6e6e6c" strokeWidth={px} />}
      {f.shape === 'kitchen' && (
        <g>
          {(() => {
            // 모델 좌표 (u: 정면에서 볼 때 왼쪽→오른쪽, v: 벽→앞) 를 평면 좌표로
            const P = (u: number, v: number) =>
              f.facing === '+x' ? { x: f.x0 + v, z: f.z1 - u } : f.facing === '-x' ? { x: f.x1 - v, z: f.z0 + u } : f.facing === '-z' ? { x: f.x1 - u, z: f.z1 - v } : { x: f.x0 + u, z: f.z0 + v };
            const a = P(420, 120);
            const b = P(750, 420);
            const c1 = P(120, 280);
            const c2 = P(290, 280);
            return (
              <>
                <rect x={Math.min(a.x, b.x)} y={Math.min(a.z, b.z)} width={Math.abs(b.x - a.x)} height={Math.abs(b.z - a.z)} rx={30} fill="#dfe3e6" stroke="#6e6e6c" strokeWidth={px} />
                <circle cx={c1.x} cy={c1.z} r={90} fill="none" stroke="#333" strokeWidth={px * 1.5} />
                <circle cx={c2.x} cy={c2.z} r={70} fill="none" stroke="#333" strokeWidth={px * 1.5} />
              </>
            );
          })()}
        </g>
      )}
      {!small && (
        <text x={(f.x0 + f.x1) / 2} y={(f.z0 + f.z1) / 2 + fs * 0.3} fontSize={Math.min(fs * 0.8, w / 5)} textAnchor="middle" fill="#3d3d3b" pointerEvents="none" fontWeight={600}>
          {f.name}
        </text>
      )}
      {small && f.shape !== 'towelBar' && (
        <text x={f.x0 < 100 ? f.x1 + 30 : f.x0 - 30} y={(f.z0 + f.z1) / 2 + fs * 0.25} fontSize={fs * 0.65} textAnchor={f.x0 < 100 ? 'start' : 'end'} fill="#6e6e6c" pointerEvents="none">
          {f.name}
        </text>
      )}
    </g>
  );
}

function WallShape({ w, px }: { w: Wall; px: number }) {
  const r = wallRect(w);
  const along = (a: number, b: number) =>
    w.axis === 'x' ? { x: a, y: r.z0, width: b - a, height: r.z1 - r.z0 } : { x: r.x0, y: a, width: r.x1 - r.x0, height: b - a };
  // 벽 몸체 (개구부 제외)
  const cuts = [...w.openings].sort((a, b) => a.from - b.from);
  const solids: [number, number][] = [];
  let cur = w.from;
  for (const o of cuts) {
    if (o.from > cur) solids.push([cur, o.from]);
    cur = Math.max(cur, o.to);
  }
  if (cur < w.to) solids.push([cur, w.to]);
  const t = w.thickness;
  const c = w.at;
  return (
    <g pointerEvents="none">
      {solids.map(([a, b]) => (
        <rect key={a} {...along(a, b)} fill="#3b3b3a" />
      ))}
      {w.openings.map((o) => {
        const box = along(o.from, o.to);
        if (o.kind === 'window') {
          return (
            <g key={o.id}>
              <rect {...box} fill="#fff" stroke="#3b3b3a" strokeWidth={px} />
              {w.axis === 'x' ? (
                <>
                  <line x1={o.from} y1={c - t / 6} x2={(o.from + o.to) / 2 + 40} y2={c - t / 6} stroke="#5aa6c8" strokeWidth={2 * px} />
                  <line x1={(o.from + o.to) / 2 - 40} y1={c + t / 6} x2={o.to} y2={c + t / 6} stroke="#5aa6c8" strokeWidth={2 * px} />
                </>
              ) : (
                <>
                  <line y1={o.from} x1={c - t / 6} y2={(o.from + o.to) / 2 + 40} x2={c - t / 6} stroke="#5aa6c8" strokeWidth={2 * px} />
                  <line y1={(o.from + o.to) / 2 - 40} x1={c + t / 6} y2={o.to} x2={c + t / 6} stroke="#5aa6c8" strokeWidth={2 * px} />
                </>
              )}
            </g>
          );
        }
        if (o.kind === 'door' && o.hingeAt !== undefined) {
          const len = o.to - o.from;
          const other = o.hingeAt === o.to ? o.from : o.to;
          const side = o.swingSide ?? 1;
          const face = c + (side * t) / 2;
          // 가로벽(axis x): 문은 z 방향으로 열린다
          const hx = w.axis === 'x' ? o.hingeAt : face;
          const hz = w.axis === 'x' ? face : o.hingeAt;
          const leafEnd = w.axis === 'x' ? { x: hx, z: hz + side * len } : { x: hx + side * len, z: hz };
          const closed = w.axis === 'x' ? { x: other, z: face } : { x: face, z: other };
          const sweep = (o.hingeAt === o.to ? 1 : 0) ^ (side === 1 ? 0 : 1) ^ (w.axis === 'z' ? 1 : 0);
          return (
            <g key={o.id}>
              <line x1={hx} y1={hz} x2={leafEnd.x} y2={leafEnd.z} stroke="#3b3b3a" strokeWidth={2.5 * px} />
              <path d={`M${leafEnd.x} ${leafEnd.z}A${len} ${len} 0 0 ${sweep} ${closed.x} ${closed.z}`} fill="none" stroke="#3b3b3a" strokeWidth={px} strokeDasharray={`${5 * px} ${4 * px}`} />
            </g>
          );
        }
        if (o.kind === 'slidingGlass' && o.leafFrom !== undefined && o.leafTo !== undefined) {
          return (
            <g key={o.id}>
              {/* 문틀 */}
              <rect {...along(o.from, o.from + 30)} fill="#fff" stroke="#3b3b3a" strokeWidth={px} />
              <rect {...along(o.to - 30, o.to)} fill="#fff" stroke="#3b3b3a" strokeWidth={px} />
              {/* 유리 문짝 */}
              {w.axis === 'x' ? (
                <rect x={o.leafFrom} y={c - 22} width={o.leafTo - o.leafFrom} height={44} fill="#a9dcd3" stroke="#3a8f86" strokeWidth={1.5 * px} />
              ) : (
                <rect y={o.leafFrom} x={c - 22} height={o.leafTo - o.leafFrom} width={44} fill="#a9dcd3" stroke="#3a8f86" strokeWidth={1.5 * px} />
              )}
            </g>
          );
        }
        return null;
      })}
    </g>
  );
}

function MarkerLayer({ fs, px }: { fs: number; px: number }) {
  return (
    <g pointerEvents="none">
      {OUTLETS.map((o) => {
        const off = o.wall === 'left' ? { x: 45, z: 0 } : o.wall === 'right' ? { x: -45, z: 0 } : o.wall === 'back' ? { x: 0, z: 45 } : o.wall === 'p4600' ? { x: 0, z: -15 } : { x: 0, z: 15 };
        return (
          <g key={o.id} transform={`translate(${o.x + off.x} ${o.z + off.z})`}>
            <circle r={42} fill="#fff" stroke="#c2410c" strokeWidth={1.5 * px} />
            <line x1={-14} y1={-12} x2={-14} y2={12} stroke="#c2410c" strokeWidth={1.5 * px} />
            <line x1={14} y1={-12} x2={14} y2={12} stroke="#c2410c" strokeWidth={1.5 * px} />
            {o.y > 1000 && (
              <text x={60} y={fs * 0.25} fontSize={fs * 0.55} fill="#c2410c">
                H{cm(o.y)}
              </text>
            )}
          </g>
        );
      })}
      {MARKERS.filter((m) => m.kind !== 'light').map((m) => {
        if (m.kind === 'drain')
          return (
            <g key={m.id}>
              <rect x={m.x - 75} y={m.z - 75} width={150} height={150} fill="#7d7f82" stroke="#555" strokeWidth={px} />
              <path d={`M${m.x - 50} ${m.z - 40}h100M${m.x - 50} ${m.z}h100M${m.x - 50} ${m.z + 40}h100`} stroke="#444" strokeWidth={px} />
            </g>
          );
        if (m.kind === 'switch') return <rect key={m.id} x={m.x - 40} y={m.z - 40} width={80} height={60} fill="#fff" stroke="#555" strokeWidth={1.5 * px} />;
        if (m.kind === 'cord') return <circle key={m.id} cx={m.x + 40} cy={m.z} r={20} fill="#777" />;
        return null;
      })}
    </g>
  );
}

function ItemShape({
  it,
  px,
  fs,
  selected,
  conflict,
  caution,
  showClear,
  onDown,
  onRotate,
  readOnly,
}: {
  it: Item;
  px: number;
  fs: number;
  selected: boolean;
  conflict: boolean;
  caution: boolean;
  showClear: boolean;
  onDown: (e: React.PointerEvent) => void;
  onRotate: (e: React.PointerEvent) => void;
  readOnly: boolean;
}) {
  const poly = itemPoly(it);
  const cp = clearPoly(it);
  const stroke = conflict ? '#e5484d' : selected ? '#2f6fde' : caution ? '#f08c00' : '#4b4b49';
  const label = Math.min(fs, it.w / 4.5, it.d / 2.2);
  const handle = toWorld(it, 0, -it.d / 2 - 280);
  const top = toWorld(it, 0, -it.d / 2);
  return (
    <g>
      {cp && showClear && <polygon points={pts(cp)} fill={caution ? '#f08c00' : '#2f6fde'} fillOpacity={0.06} stroke={caution ? '#f08c00' : '#2f6fde'} strokeOpacity={0.6} strokeWidth={px} strokeDasharray={`${5 * px} ${4 * px}`} pointerEvents="none" />}
      <g onPointerDown={onDown} style={{ cursor: readOnly ? 'default' : 'grab' }}>
        <polygon points={pts(poly)} fill={it.color} fillOpacity={it.flat ? 0.55 : 0.92} stroke={stroke} strokeWidth={(selected || conflict ? 2.5 : 1.2) * px} />
        {conflict && <polygon points={pts(poly)} fill="#e5484d" fillOpacity={0.28} pointerEvents="none" />}
        {/* 침대 베개 (머리 쪽) */}
        {it.isBed && <polygon points={pts([toWorld(it, -it.w / 2 + 80, -it.d / 2 + 70), toWorld(it, it.w / 2 - 80, -it.d / 2 + 70), toWorld(it, it.w / 2 - 80, -it.d / 2 + 380), toWorld(it, -it.w / 2 + 80, -it.d / 2 + 380)])} fill="#fff" fillOpacity={0.85} stroke="#0003" strokeWidth={px} pointerEvents="none" />}
        {/* 앞쪽 표시 */}
        {!it.round && !it.isBed && !it.flat && <line {...lineAttrs(toWorld(it, -it.w / 2 + 40, it.d / 2 - 35), toWorld(it, it.w / 2 - 40, it.d / 2 - 35))} stroke="#0004" strokeWidth={2 * px} pointerEvents="none" />}
        <text x={it.x} y={it.z - label * 0.15} fontSize={label} textAnchor="middle" fill="#1f1f1e" fontWeight={700} pointerEvents="none">
          {it.name}
        </text>
        <text x={it.x} y={it.z + label * 1.05} fontSize={label * 0.82} textAnchor="middle" fill="#3d3d3b" pointerEvents="none">
          {cm(it.w)}×{cm(it.d)}
        </text>
      </g>
      {selected && !readOnly && (
        <g>
          <line x1={top.x} y1={top.z} x2={handle.x} y2={handle.z} stroke="#2f6fde" strokeWidth={1.5 * px} />
          <circle cx={handle.x} cy={handle.z} r={Math.max(70, 11 * px)} fill="#fff" stroke="#2f6fde" strokeWidth={2 * px} onPointerDown={onRotate} style={{ cursor: 'grab' }} />
          <text x={handle.x} y={handle.z + fs * 0.3} fontSize={fs * 0.8} textAnchor="middle" fill="#2f6fde" pointerEvents="none">
            ⟳
          </text>
        </g>
      )}
    </g>
  );
}

const lineAttrs = (a: { x: number; z: number }, b: { x: number; z: number }) => ({ x1: a.x, y1: a.z, x2: b.x, y2: b.z });

export type { FloorPlan };

function uniq(v: number[]) {
  return [...new Set(v.map((n) => Math.round(n)))].sort((a, b) => a - b);
}
function doorX() {
  const w = WALLS.find((x) => x.id === 'w-entry');
  return w ? w.openings.flatMap((o) => [o.from, o.to]) : [];
}
