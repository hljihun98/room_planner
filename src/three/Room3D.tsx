import { useMemo } from 'react';
import * as THREE from 'three';
import { FIXTURES, FLOOR_ZONES, KEY, WALLS, MARKERS, OUTLETS, ROOM, type Fixture, type FloorPlan, type MaterialKey, type Wall } from '../data/floorplan';
import { structureMaterials, worldBox } from './textures';

const M = 0.001; // mm → m

/** mm 단위 박스 (x0..x1, y0..y1, z0..z1) */
function Box({ x0, x1, y0, y1, z0, z1, mat, cast = false, receive = true }: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; mat: THREE.Material | THREE.Material[]; cast?: boolean; receive?: boolean }) {
  const w = Math.max(1, x1 - x0) * M;
  const h = Math.max(1, y1 - y0) * M;
  const d = Math.max(1, z1 - z0) * M;
  const geo = useMemo(() => worldBox(w, h, d), [w, h, d]);
  return <mesh geometry={geo} material={mat} position={[((x0 + x1) / 2) * M, ((y0 + y1) / 2) * M, ((z0 + z1) / 2) * M]} castShadow={cast} receiveShadow={receive} />;
}

/** 지점이 속한 바닥 구역 → 그 쪽 벽 마감 */
function finishAt(x: number, z: number): MaterialKey {
  if (x < 0 || z < 0 || x > ROOM.width || z > ROOM.depth) return 'white';
  const zn = FLOOR_ZONES.find((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1);
  if (!zn) return 'wallpaper';
  if (zn.id === 'laundry') return 'spray';
  if (zn.id === 'bath') return 'tileWall';
  return 'wallpaper';
}

interface Seg {
  a: number;
  b: number;
  y0: number;
  y1: number;
}

/** 벽을 개구부와 구역 경계로 잘라 박스 조각들로 */
function wallSegments(w: Wall, top: number): Seg[] {
  const breaks = new Set<number>([w.from, w.to]);
  const zoneEdges = w.axis === 'x' ? [KEY.bathX1, KEY.bathX1 + ROOM.wallT, KEY.laundryX1] : [KEY.laundryZ1, KEY.roomZ0, KEY.roomZ1, KEY.hallZ0];
  zoneEdges.forEach((e) => e > w.from && e < w.to && breaks.add(e));
  w.openings.forEach((o) => {
    breaks.add(o.from);
    breaks.add(o.to);
  });
  const xs = [...breaks].sort((a, b) => a - b);
  const out: Seg[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    const mid = (a + b) / 2;
    const o = w.openings.find((op) => mid > op.from && mid < op.to);
    if (!o) out.push({ a, b, y0: 0, y1: top });
    else {
      if (o.y0 > 0) out.push({ a, b, y0: 0, y1: Math.min(o.y0, top) });
      if (o.y1 < top) out.push({ a, b, y0: o.y1, y1: top });
    }
  }
  return out.filter((s) => s.y1 > s.y0);
}

function WallMesh({ w, top }: { w: Wall; top: number }) {
  const mats = structureMaterials();
  const segs = wallSegments(w, top);
  const h = w.thickness / 2;
  return (
    <>
      {segs.map((s, i) => {
        const mid = (s.a + s.b) / 2;
        // 면 순서 +x, -x, +y, -y, +z, -z
        let arr: THREE.Material[];
        if (w.axis === 'x') {
          const plus = mats[finishAt(mid, w.at + h + 20)];
          const minus = mats[finishAt(mid, w.at - h - 20)];
          arr = [mats.white, mats.white, mats.white, mats.white, plus, minus];
        } else {
          const plus = mats[finishAt(w.at + h + 20, mid)];
          const minus = mats[finishAt(w.at - h - 20, mid)];
          arr = [plus, minus, mats.white, mats.white, mats.white, mats.white];
        }
        return w.axis === 'x' ? (
          <Box key={i} x0={s.a} x1={s.b} z0={w.at - h} z1={w.at + h} y0={s.y0} y1={s.y1} mat={arr} />
        ) : (
          <Box key={i} z0={s.a} z1={s.b} x0={w.at - h} x1={w.at + h} y0={s.y0} y1={s.y1} mat={arr} />
        );
      })}
      <Openings w={w} top={top} />
    </>
  );
}

/** 창문·문·미닫이 유리 */
function Openings({ w, top }: { w: Wall; top: number }) {
  const mats = structureMaterials();
  const h = w.thickness / 2;
  const F = 45; // 프레임 두께
  const along = (a: number, b: number, y0: number, y1: number, t0: number, t1: number, mat: THREE.Material, key: string) =>
    w.axis === 'x' ? <Box key={key} x0={a} x1={b} y0={y0} y1={y1} z0={w.at + t0} z1={w.at + t1} mat={mat} /> : <Box key={key} z0={a} z1={b} y0={y0} y1={y1} x0={w.at + t0} x1={w.at + t1} mat={mat} />;

  return (
    <>
      {w.openings.map((o) => {
        if (o.y0 >= top) return null;
        const y1 = Math.min(o.y1, top);
        const parts: JSX.Element[] = [];
        if (o.kind === 'window') {
          const panes = o.panes ?? 2;
          const mid = (o.from + o.to) / 2;
          // 바깥 프레임
          parts.push(along(o.from, o.to, o.y0, o.y0 + F, -h, h, mats.white, 'fb'));
          if (o.y1 <= top) parts.push(along(o.from, o.to, y1 - F, y1, -h, h, mats.white, 'ft'));
          parts.push(along(o.from, o.from + F, o.y0, y1, -h, h, mats.white, 'fl'));
          parts.push(along(o.to - F, o.to, o.y0, y1, -h, h, mats.white, 'fr'));
          // 창턱 (실내 쪽으로 살짝 돌출)
          // 미서기 2짝: 앞뒤로 엇갈린 문짝
          for (let p = 0; p < panes; p++) {
            const a = p === 0 ? o.from + F : mid - 40;
            const b = p === 0 ? mid + 40 : o.to - F;
            const t = p === 0 ? -25 : 15;
            parts.push(along(a, b, o.y0 + F, o.y0 + F + 40, t - 5, t + 15, mats.white, `sb${p}`));
            parts.push(along(a, b, y1 - F - 40, y1 - F, t - 5, t + 15, mats.white, `st${p}`));
            parts.push(along(a, a + 40, o.y0 + F, y1 - F, t - 5, t + 15, mats.white, `sl${p}`));
            parts.push(along(b - 40, b, o.y0 + F, y1 - F, t - 5, t + 15, mats.white, `sr${p}`));
            parts.push(along(a + 40, b - 40, o.y0 + F + 40, y1 - F - 40, t, t + 6, mats[o.glass ?? 'glassFrost'], `g${p}`));
          }
        } else if (o.kind === 'door' && o.hingeAt !== undefined) {
          const len = o.to - o.from;
          // 문틀
          parts.push(along(o.from, o.from + 40, 0, o.y1, -h - 10, h + 10, mats.white, 'jl'));
          parts.push(along(o.to - 40, o.to, 0, o.y1, -h - 10, h + 10, mats.white, 'jr'));
          parts.push(along(o.from, o.to, o.y1 - 40, o.y1, -h - 10, h + 10, mats.white, 'jt'));
          if (o.id === 'door-entry') {
            // 현관문: 닫힌 상태
            parts.push(along(o.from + 40, o.to - 40, 0, o.y1 - 40, -20, 30, mats.darkGray, 'leaf'));
          } else {
            // 화장실 문: 안쪽으로 열린 상태 (경첩 쪽 벽선을 따라 세움)
            const side = o.swingSide ?? 1;
            const face = w.at + side * h;
            const z0 = side > 0 ? face : face - len;
            const z1 = side > 0 ? face + len : face;
            const x = o.hingeAt;
            if (w.axis === 'x') parts.push(<Box key="leaf" x0={x - 40} x1={x - 5} z0={z0} z1={z1} y0={10} y1={o.y1 - 50} mat={mats.white} cast />);
          }
        } else if (o.kind === 'slidingGlass' && o.leafFrom !== undefined && o.leafTo !== undefined) {
          // 문틀(위·양옆) + 레일
          parts.push(along(o.from, o.from + 40, 0, o.y1, -h - 10, h + 10, mats.white, 'jl'));
          parts.push(along(o.to - 40, o.to, 0, o.y1, -h - 10, h + 10, mats.white, 'jr'));
          if (o.y1 <= top) parts.push(along(o.from, o.to, o.y1 - 50, o.y1, -h - 10, h + 10, mats.white, 'jt'));
          parts.push(along(o.from, o.to, 0, 12, -h, h, mats.white, 'rail'));
          // 유리 문짝: 흰 프레임 + 민트 반투명 유리 + 가로 띠
          const a = o.leafFrom + (o.leafFrom === o.from ? 40 : 0);
          const b = o.leafTo - (o.leafTo === o.to ? 40 : 0);
          const top2 = Math.min(o.y1 - 50, top);
          parts.push(along(a, a + 50, 12, top2, -20, 20, mats.white, 'lf1'));
          parts.push(along(b - 50, b, 12, top2, -20, 20, mats.white, 'lf2'));
          parts.push(along(a, b, 12, 80, -20, 20, mats.white, 'lf3'));
          if (o.y1 - 50 <= top) parts.push(along(a, b, top2 - 50, top2, -20, 20, mats.white, 'lf4'));
          parts.push(along(a + 50, b - 50, 80, top2 - 50, -6, 6, mats[o.leafMaterial ?? 'glassMint'], 'glass'));
        }
        return <group key={o.id}>{parts}</group>;
      })}
    </>
  );
}

/* ------------------------------------------------------------------ 고정 설비 모델 */

/** 모델이 원래 바라보는 방향 — 설비의 facing이 다르면 돌려서 그린다 */
const NATIVE_FACING: Partial<Record<Fixture['shape'], NonNullable<Fixture['facing']>>> = {
  fridge: '-x',
  wardrobe: '-x',
  kitchen: '+z',
  upperCabinet: '+z',
  shoeCabinet: '+x',
};
const FACING_ANGLE = { '+x': 0, '-z': Math.PI / 2, '-x': Math.PI, '+z': -Math.PI / 2 } as const;

function FixtureMesh({ f }: { f: Fixture }) {
  const native = NATIVE_FACING[f.shape];
  if (!native || !f.facing || f.facing === native) return <FixtureModel f={f} />;
  const theta = FACING_ANGLE[f.facing] - FACING_ANGLE[native];
  const quarter = Math.abs(Math.round(theta / (Math.PI / 2))) % 2 === 1;
  const w = f.x1 - f.x0;
  const d = f.z1 - f.z0;
  const lw = quarter ? d : w;
  const ld = quarter ? w : d;
  const local: Fixture = { ...f, x0: -lw / 2, x1: lw / 2, z0: -ld / 2, z1: ld / 2, facing: native };
  return (
    <group position={[((f.x0 + f.x1) / 2) * M, 0, ((f.z0 + f.z1) / 2) * M]} rotation-y={theta}>
      <FixtureModel f={local} />
    </group>
  );
}

function FixtureModel({ f }: { f: Fixture }) {
  const m = structureMaterials();
  const { x0, x1, z0, z1, y0, y1 } = f;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const mats = useMemo(
    () => ({
      beigeLid: new THREE.MeshStandardMaterial({ color: '#e6dcc0', roughness: 0.4 }),
      panel: new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: 0.4 }),
      black: new THREE.MeshStandardMaterial({ color: '#1d1e20', roughness: 0.25 }),
      mirror: new THREE.MeshStandardMaterial({ color: '#d8e0e4', roughness: 0.04, metalness: 0.6 }),
      woodShelf: new THREE.MeshStandardMaterial({ color: '#b08d68', roughness: 0.6 }),
      flex: new THREE.MeshStandardMaterial({ color: '#b5b9bd', roughness: 0.3, metalness: 0.6 }),
      orange: new THREE.MeshStandardMaterial({ color: '#e0711f', roughness: 0.5 }),
      label: new THREE.MeshStandardMaterial({ color: '#e2d3c0', roughness: 0.6 }),
    }),
    [],
  );
  const B = (p: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }, mat: THREE.Material, k: string, cast = true) => <Box key={k} {...p} mat={mat} cast={cast} />;

  switch (f.shape) {
    case 'washer':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0: 0, y1: y1 - 40 }, m.white, 'body')}
          {B({ x0: x0 + 10, x1: x1 - 10, z0: z0 + 10, z1: z1 - 120, y0: y1 - 40, y1 }, mats.beigeLid, 'lid')}
          {B({ x0: x0 + 10, x1: x1 - 10, z0: z1 - 120, z1: z1 - 10, y0: y1 - 40, y1: y1 + 60 }, mats.panel, 'panel')}
        </group>
      );
    case 'fridge': {
      const split = y0 + (y1 - y0) * 0.66;
      return (
        <group>
          {B({ x0: x0 + 20, x1, z0, z1, y0, y1 }, m.white, 'body')}
          {B({ x0, x1: x0 + 20, z0, z1, y0, y1: split - 8 }, m.whiteGloss, 'door1')}
          {B({ x0, x1: x0 + 20, z0, z1, y0: split + 8, y1 }, m.whiteGloss, 'door2')}
          {/* 손잡이: 경첩(+z) 반대쪽 */}
          {B({ x0: x0 - 30, x1: x0, z0: z0 + 30, z1: z0 + 55, y0: split - 420, y1: split - 60 }, m.steel, 'h1')}
          {B({ x0: x0 - 30, x1: x0, z0: z0 + 30, z1: z0 + 55, y0: split + 60, y1: split + 300 }, m.steel, 'h2')}
        </group>
      );
    }
    case 'boiler':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0, y1 }, m.white, 'body')}
          {B({ x0: x1, x1: x1 + 2, z0: z0 + 40, z1: z0 + 200, y0: y1 - 140, y1: y1 - 60 }, m.red, 'lbl')}
          {B({ x0: x1, x1: x1 + 2, z0: z0 + 220, z1: z1 - 40, y0: y1 - 300, y1: y1 - 80 }, mats.label, 'lbl2')}
          {/* 연도 → 천장 */}
          <mesh position={[(x0 + 120) * M, ((y1 + ROOM.ceiling) / 2) * M, (cz - 60) * M]} material={mats.flex}>
            <cylinderGeometry args={[0.05, 0.05, (ROOM.ceiling - y1) * M, 16]} />
          </mesh>
          {/* 배관 */}
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[(x0 + 140) * M, ((y0 - 350) / 2 + 175) * M, (z0 + 80 + i * 80) * M]} material={i === 3 ? mats.orange : mats.flex}>
              <cylinderGeometry args={[0.018, 0.018, 0.35, 10]} />
            </mesh>
          ))}
        </group>
      );
    case 'extinguisher':
      return (
        <group position={[cx * M, 0, cz * M]}>
          <mesh position={[0, 0.2, 0]} material={m.red} castShadow>
            <cylinderGeometry args={[0.065, 0.065, 0.4, 20]} />
          </mesh>
          <mesh position={[0, 0.45, 0]} material={mats.black}>
            <cylinderGeometry args={[0.025, 0.04, 0.1, 12]} />
          </mesh>
        </group>
      );
    case 'aircon':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0: y0 + 30, y1 }, m.white, 'body')}
          {B({ x0: x0 + 20, x1, z0: z0 + 10, z1: z1 - 10, y0, y1: y0 + 30 }, m.white, 'lip')}
          {B({ x0: x1 - 40, x1: x1 + 1, z0: z0 + 30, z1: z1 - 30, y0: y0 + 35, y1: y0 + 55 }, mats.black, 'vent')}
        </group>
      );
    case 'wardrobe':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0, y1 }, m.white, 'body')}
          {/* 문 이음선 (정면 -x) */}
          {B({ x0: x0 - 2, x1: x0, z0: cz - 3, z1: cz + 3, y0: 30, y1: y1 - 30 }, mats.panel, 'seam')}
          {/* 세로 바 손잡이: 칸막이(-z) 쪽 끝 */}
          {B({ x0: x0 - 30, x1: x0, z0: z0 + 50, z1: z0 + 70, y0: 600, y1: 1500 }, m.whiteGloss, 'handle')}
          {B({ x0: x0 - 30, x1: x0, z0: cz + 30, z1: cz + 50, y0: 600, y1: 1500 }, m.whiteGloss, 'handle2')}
        </group>
      );
    case 'toilet':
      return (
        <group position={[cx * M, 0, 0]}>
          <mesh position={[0, 0.2, (z1 - 420) * M]} material={m.white} castShadow>
            <cylinderGeometry args={[0.15, 0.12, 0.4, 24]} />
          </mesh>
          <mesh position={[0, 0.4, (z1 - 430) * M]} scale={[1, 0.25, 1.3]} material={m.white} castShadow>
            <sphereGeometry args={[0.18, 24, 12]} />
          </mesh>
          <mesh position={[0, 0.6, (z1 - 100) * M]} material={m.white} castShadow>
            <boxGeometry args={[0.38, 0.4, 0.18]} />
          </mesh>
        </group>
      );
    case 'basin':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0, y1 }, m.white, 'body')}
          {B({ x0: x0 + 50, x1: x1 - 50, z0: z0 + 50, z1: z1 - 100, y0: y1 - 5, y1: y1 + 1 }, mats.panel, 'bowl', false)}
          {B({ x0: cx - 15, x1: cx + 15, z0: z1 - 90, z1: z1 - 60, y0: y1, y1: y1 + 140 }, m.steel, 'tap')}
        </group>
      );
    case 'mirror':
      return B({ x0, x1, z0, z1, y0, y1 }, mats.mirror, 'm', false);
    case 'mirrorCabinet':
      return (
        <group>
          {B({ x0, x1, z0: z0 + 20, z1, y0, y1 }, mats.woodShelf, 'body')}
          {B({ x0, x1, z0, z1: z0 + 20, y0, y1 }, mats.mirror, 'door', false)}
        </group>
      );
    case 'shower':
      return (
        <group>
          {B({ x0, x1: x0 + 60, z0, z1, y0: 900, y1: 980 }, m.steel, 'valve')}
          <mesh position={[(x0 + 50) * M, 1.45, cz * M]} material={m.steel}>
            <cylinderGeometry args={[0.008, 0.008, 1.0, 8]} />
          </mesh>
          {B({ x0, x1: x0 + 120, z0: cz - 30, z1: cz + 30, y0: 1850, y1: 1950 }, m.steel, 'head')}
        </group>
      );
    case 'towelBar':
      return B({ x0, x1, z0, z1, y0, y1 }, m.steel, 't', false);
    case 'intercom':
      return (
        <group>
          {B({ x0: x1 - 25, x1, z0, z1: z0 + 90, y0: 1350, y1: 1600 }, m.white, 'phone')}
          {B({ x0: x1 - 15, x1, z0: z0 + 10, z1: z0 + 80, y0: 1170, y1: 1300 }, m.white, 'panel')}
          {B({ x0: x1 - 12, x1, z0: z0 + 100, z1: z1, y0: 1150, y1: 1270 }, m.white, 'switch')}
        </group>
      );
    case 'kitchen': {
      const doorMat = m.white;
      return (
        <group>
          {B({ x0, x1, z0, z1: z1 - 30, y0: 100, y1: y1 - 30 }, doorMat, 'base')}
          {B({ x0: x0 + 20, x1: x1 - 20, z0, z1: z1 - 60, y0: 0, y1: 100 }, mats.panel, 'kick')}
          {/* 상판 (베이지) — 싱크 자리 제외 */}
          {B({ x0, x1: x0 + 420, z0, z1, y0: y1 - 30, y1 }, m.beige, 'top1')}
          {B({ x0: x0 + 750, x1, z0, z1, y0: y1 - 30, y1 }, m.beige, 'top2')}
          {B({ x0: x0 + 420, x1: x0 + 750, z0, z1: z0 + 120, y0: y1 - 30, y1 }, m.beige, 'top3')}
          {B({ x0: x0 + 420, x1: x0 + 750, z0: z0 + 420, z1, y0: y1 - 30, y1 }, m.beige, 'top4')}
          {/* 스텐 싱크(오른쪽) */}
          {B({ x0: x0 + 420, x1: x0 + 750, z0: z0 + 120, z1: z0 + 420, y0: y1 - 180, y1: y1 - 170 }, m.steel, 'sink')}
          {B({ x0: x0 + 560, x1: x0 + 600, z0: z0 + 30, z1: z0 + 70, y0: y1, y1: y1 + 220 }, m.steel, 'tap')}
          {/* 전기레인지(왼쪽) */}
          {B({ x0: x0 + 30, x1: x0 + 390, z0: z0 + 60, z1: z0 + 460, y0: y1, y1: y1 + 8 }, mats.black, 'range')}
          {/* 문 이음선 */}
          {B({ x0: cx - 2, x1: cx + 2, z0: z1 - 31, z1: z1 - 29, y0: 110, y1: y1 - 40 }, mats.panel, 'seam')}
        </group>
      );
    }
    case 'upperCabinet':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0, y1 }, m.whiteGloss, 'body')}
          {B({ x0: cx - 2, x1: cx + 2, z0: z1, z1: z1 + 2, y0: y0 + 10, y1: y1 - 10 }, mats.panel, 'seam')}
          {/* 슬림 후드: 왼쪽 아래 */}
          {B({ x0: x0 + 10, x1: x0 + 600, z0, z1: z1 + 20, y0: y0 - 90, y1: y0 }, m.white, 'hood')}
          {B({ x0: x0 + 40, x1: x0 + 100, z0: z1 + 20, z1: z1 + 22, y0: y0 - 60, y1: y0 - 30 }, mats.black, 'btn')}
        </group>
      );
    case 'shoeCabinet':
      return (
        <group>
          {B({ x0, x1, z0, z1, y0, y1 }, m.white, 'body')}
          {B({ x0: x1, x1: x1 + 2, z0: cz - 2, z1: cz + 2, y0: 20, y1: y1 - 20 }, mats.panel, 'seam')}
        </group>
      );
    default:
      return B({ x0, x1, z0, z1, y0, y1 }, m.white, 'box');
  }
}

/* ------------------------------------------------------------------ 점 요소 */

function Markers({ lights }: { lights: boolean }) {
  const m = structureMaterials();
  const mats = useMemo(
    () => ({
      cord: new THREE.MeshStandardMaterial({ color: '#4a4a4a', roughness: 0.6 }),
      light: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6e5', emissiveIntensity: 1.2 }),
      drain: new THREE.MeshStandardMaterial({ color: '#7d7f82', roughness: 0.4, metalness: 0.5 }),
      hole: new THREE.MeshStandardMaterial({ color: '#222' }),
    }),
    [],
  );
  const wallPlate = (id: string, x: number, z: number, y: number, wall: string | undefined, w: number, h: number) => {
    const t = 10;
    const pos: [number, number, number] =
      wall === 'left' ? [(x + t / 2) * M, y * M, z * M] : wall === 'right' ? [(x - t / 2) * M, y * M, z * M] : wall === 'back' ? [x * M, y * M, (z + t / 2) * M] : wall === 'p4600' ? [x * M, y * M, (z - t / 2) * M] : [x * M, y * M, (z + t / 2) * M];
    const vertical = wall === 'left' || wall === 'right';
    return (
      <mesh key={id} position={pos} material={m.white}>
        <boxGeometry args={vertical ? [t * M, h * M, w * M] : [w * M, h * M, t * M]} />
      </mesh>
    );
  };
  return (
    <>
      {OUTLETS.map((o) => wallPlate(o.id, o.x, o.z, o.y, o.wall, 70, 110))}
      {MARKERS.map((k) => {
        if (k.kind === 'switch') return wallPlate(k.id, k.x, k.z, k.y, k.wall, 75, 120);
        if (k.kind === 'cord')
          return (
            <group key={k.id}>
              <mesh position={[(k.x + 25) * M, ((k.y + (k.yEnd ?? 0)) / 2) * M, k.z * M]} material={mats.cord}>
                <cylinderGeometry args={[0.004, 0.004, (k.y - (k.yEnd ?? 0)) * M, 6]} />
              </mesh>
              <mesh position={[(k.x + 25) * M, ((k.yEnd ?? 0) - 30) * M, k.z * M]} material={m.white}>
                <boxGeometry args={[0.03, 0.06, 0.03]} />
              </mesh>
            </group>
          );
        if (k.kind === 'drain')
          return (
            <mesh key={k.id} position={[k.x * M, -0.038, k.z * M]} rotation-x={-Math.PI / 2} material={mats.drain}>
              <planeGeometry args={[0.15, 0.15]} />
            </mesh>
          );
        if (k.kind === 'light' && lights)
          return (
            <mesh key={k.id} position={[k.x * M, k.y * M - 0.012, k.z * M]} material={mats.light}>
              <cylinderGeometry args={[k.id === 'l-room' ? 0.25 : 0.12, k.id === 'l-room' ? 0.25 : 0.12, 0.02, 32]} />
            </mesh>
          );
        return null;
      })}
      {/* 다용도실 급수관 (창 아래 흰 보온관) */}
      <mesh position={[0.45, 0.9, 0.04]} rotation-z={Math.PI / 2} material={m.white}>
        <cylinderGeometry args={[0.02, 0.02, 0.8, 10]} />
      </mesh>
    </>
  );
}

/* ------------------------------------------------------------------ 바닥·천장 */

function Floors() {
  const mats = structureMaterials();
  return (
    <>
      {FLOOR_ZONES.map((z) => (
        <Box key={z.id} x0={z.x0} x1={z.x1} z0={z.z0} z1={z.z1} y0={-100} y1={z.level} mat={mats[z.material]} />
      ))}
      {/* 걸레받이 (방 둘레, 흰색) */}
      {baseboards().map((b, i) => (
        <Box key={i} {...b} y0={0} y1={70} mat={mats.white} receive={false} />
      ))}
    </>
  );
}

function Ceiling() {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f3f2ef', roughness: 0.95, side: THREE.DoubleSide }), []);
  return (
    <>
      <mesh position={[(ROOM.width / 2) * M, ROOM.ceiling * M, ((KEY.hallZ0 + KEY.frontDepth) / 2) * M]} rotation-x={Math.PI / 2} material={mat}>
        <planeGeometry args={[(ROOM.width + 200) * M, (KEY.hallZ0 + KEY.frontDepth + 200) * M]} />
      </mesh>
      {/* 화장실 낮은 천장 */}
      <mesh position={[(KEY.bathX1 / 2) * M, (ROOM.ceiling - 100) * M, ((KEY.hallZ0 + ROOM.depth) / 2) * M]} rotation-x={Math.PI / 2} material={mat}>
        <planeGeometry args={[KEY.bathX1 * M, (ROOM.depth - KEY.hallZ0) * M]} />
      </mesh>
    </>
  );
}

/* ------------------------------------------------------------------ 전체 */

export function Room3D({ plan, cutaway, ceiling }: { plan: FloorPlan; cutaway: boolean; ceiling: boolean }) {
  const top = cutaway ? 1000 : ROOM.ceiling;
  return (
    <group>
      <Floors />
      {plan.walls.map((w) => (
        <WallMesh key={w.id} w={w} top={top} />
      ))}
      {plan.fixtures
        .filter((f) => !cutaway || f.y0 < top)
        .map((f) => (
          <FixtureMesh key={f.id} f={f} />
        ))}
      {!cutaway && <Markers lights={ceiling} />}
      {ceiling && <Ceiling />}
    </group>
  );
}

/** 방 둘레 걸레받이 — 벽 면을 따라 개구부와 바닥 설비(옷장 등)를 비켜 간다 */
function baseboards() {
  const t = 12;
  const out: { x0: number; x1: number; z0: number; z1: number }[] = [];
  const cut = (a: number, b: number, holes: [number, number][]) => {
    const segs: [number, number][] = [];
    let cur = a;
    for (const [h0, h1] of holes.sort((p, q) => p[0] - q[0])) {
      if (h1 <= cur || h0 >= b) continue;
      if (h0 > cur) segs.push([cur, h0]);
      cur = Math.max(cur, h1);
    }
    if (cur < b) segs.push([cur, b]);
    return segs;
  };
  const z0 = KEY.roomZ0;
  const z1 = KEY.roomZ1;
  const fx = FIXTURES.filter((f) => f.floor);
  const wallHoles = (id: string): [number, number][] => (WALLS.find((w) => w.id === id)?.openings ?? []).filter((o) => o.y0 === 0).map((o) => [o.from, o.to]);
  for (const [a, b] of cut(z0, z1, fx.filter((f) => f.x0 <= 0).map((f) => [f.z0, f.z1]))) out.push({ x0: 0, x1: t, z0: a, z1: b });
  for (const [a, b] of cut(z0, z1, fx.filter((f) => f.x1 >= ROOM.width && f.z1 > z0).map((f) => [f.z0, f.z1]))) out.push({ x0: ROOM.width - t, x1: ROOM.width, z0: a, z1: b });
  for (const [a, b] of cut(0, ROOM.width, [...wallHoles('w-laundry'), ...fx.filter((f) => f.z0 <= z0 && f.z1 > z0).map((f) => [f.x0, f.x1] as [number, number])])) out.push({ x0: a, x1: b, z0, z1: z0 + t });
  for (const [a, b] of cut(0, ROOM.width, wallHoles('w-hall'))) out.push({ x0: a, x1: b, z0: z1 - t, z1 });
  return out;
}
