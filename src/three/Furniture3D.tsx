import { memo, useMemo } from 'react';
import * as THREE from 'three';
import type { MaterialStyle } from '../data/catalog';
import type { Item } from '../lib/types';

const M = 0.001;

const STYLE: Record<MaterialStyle, { roughness: number; metalness: number }> = {
  wood: { roughness: 0.65, metalness: 0 },
  fabric: { roughness: 1, metalness: 0 },
  metal: { roughness: 0.35, metalness: 0.6 },
  matte: { roughness: 0.8, metalness: 0 },
  gloss: { roughness: 0.15, metalness: 0.05 },
};

const shared = {
  white: new THREE.MeshStandardMaterial({ color: '#f7f6f3', roughness: 0.9 }),
  linen: new THREE.MeshStandardMaterial({ color: '#efece6', roughness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: '#202124', roughness: 0.4 }),
  screen: new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.15, metalness: 0.3 }),
  chrome: new THREE.MeshStandardMaterial({ color: '#c8cbcf', roughness: 0.25, metalness: 0.8 }),
  mirror: new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.03, metalness: 0.6 }),
  shade: new THREE.MeshStandardMaterial({ color: '#fff7e6', emissive: '#ffe9c2', emissiveIntensity: 0.6, roughness: 0.9, side: THREE.DoubleSide }),
  clothA: new THREE.MeshStandardMaterial({ color: '#7d8b99', roughness: 1 }),
  clothB: new THREE.MeshStandardMaterial({ color: '#d7c9b3', roughness: 1 }),
  clothC: new THREE.MeshStandardMaterial({ color: '#3f4a56', roughness: 1 }),
  books: ['#9c6b4e', '#47627a', '#c9b38c', '#6e7f62', '#b65c4a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })),
};

/** 로컬 좌표(mm, 중심 기준 u/v, 바닥 y=0) 박스 */
function B({ u0, u1, y0, y1, v0, v1, mat, cast = true }: { u0: number; u1: number; y0: number; y1: number; v0: number; v1: number; mat: THREE.Material; cast?: boolean }) {
  return (
    <mesh position={[((u0 + u1) / 2) * M, ((y0 + y1) / 2) * M, ((v0 + v1) / 2) * M]} material={mat} castShadow={cast} receiveShadow>
      <boxGeometry args={[Math.max(1, u1 - u0) * M, Math.max(1, y1 - y0) * M, Math.max(1, v1 - v0) * M]} />
    </mesh>
  );
}

function Cyl({ u, v, y0, y1, r, r2, mat, seg = 20 }: { u: number; v: number; y0: number; y1: number; r: number; r2?: number; mat: THREE.Material; seg?: number }) {
  return (
    <mesh position={[u * M, ((y0 + y1) / 2) * M, v * M]} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[(r2 ?? r) * M, r * M, (y1 - y0) * M, seg]} />
    </mesh>
  );
}

function Model({ it, mat }: { it: Item; mat: THREE.Material }) {
  const { w, d, h } = it;
  const hw = w / 2;
  const hd = d / 2;
  switch (it.model) {
    case 'bed': {
      const frame = it.bedFrame ?? 'standard';
      const mattT = Math.min(250, h * 0.55);
      const base = h - mattT;
      return (
        <group>
          {frame === 'low' ? (
            <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={base} mat={mat} />
          ) : frame === 'storage' ? (
            <>
              <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={base} mat={mat} />
              {[0, 1].map((i) => (
                <B key={i} u0={hw} u1={hw + 3} v0={-hd + 200 + i * 850} v1={-hd + 1000 + i * 850} y0={40} y1={base - 30} mat={shared.dark} cast={false} />
              ))}
            </>
          ) : (
            <>
              <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={120} y1={base} mat={mat} />
              {[
                [-hw + 40, -hd + 40],
                [hw - 40, -hd + 40],
                [-hw + 40, hd - 40],
                [hw - 40, hd - 40],
              ].map(([u, v], i) => (
                <B key={i} u0={u - 30} u1={u + 30} v0={v - 30} v1={v + 30} y0={0} y1={120} mat={mat} />
              ))}
            </>
          )}
          <B u0={-hw + 15} u1={hw - 15} v0={-hd + 15} v1={hd - 15} y0={base} y1={h} mat={shared.white} />
          {/* 헤드보드 (머리 = -v) */}
          {frame !== 'low' && <B u0={-hw} u1={hw} v0={-hd} v1={-hd + 50} y0={0} y1={h + 450} mat={mat} />}
          {/* 베개 */}
          <B u0={-hw + 100} u1={hw - 100} v0={-hd + 80} v1={-hd + 420} y0={h} y1={h + 110} mat={shared.linen} />
          {/* 이불 */}
          <B u0={-hw + 5} u1={hw - 5} v0={-hd + 520} v1={hd - 5} y0={h - 60} y1={h + 40} mat={shared.clothB} />
        </group>
      );
    }
    case 'mattress':
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <B u0={-hw + 100} u1={hw - 100} v0={-hd + 80} v1={-hd + 420} y0={h} y1={h + 110} mat={shared.linen} />
        </group>
      );
    case 'desk':
    case 'foldTable': {
      const t = 25;
      const legs: [number, number][] = [
        [-hw + 40, -hd + 40],
        [hw - 40, -hd + 40],
        [-hw + 40, hd - 40],
        [hw - 40, hd - 40],
      ];
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={h - t} y1={h} mat={mat} />
          {legs.map(([u, v], i) => (
            <B key={i} u0={u - 20} u1={u + 20} v0={v - 20} v1={v + 20} y0={0} y1={h - t} mat={it.model === 'desk' ? shared.dark : mat} />
          ))}
        </group>
      );
    }
    case 'chair': {
      const seat = Math.min(460, h * 0.52);
      return (
        <group>
          <B u0={-hw + 20} u1={hw - 20} v0={-hd + 40} v1={hd - 20} y0={seat - 50} y1={seat} mat={mat} />
          <B u0={-hw + 30} u1={hw - 30} v0={-hd + 20} v1={-hd + 60} y0={seat} y1={h} mat={mat} />
          {it.catalogId === 'chair' ? (
            <>
              <Cyl u={0} v={0} y0={80} y1={seat - 50} r={22} mat={shared.chrome} />
              <B u0={-hw + 30} u1={hw - 30} v0={-15} v1={15} y0={40} y1={80} mat={shared.dark} />
              <B u0={-15} u1={15} v0={-hd + 30} v1={hd - 30} y0={40} y1={80} mat={shared.dark} />
            </>
          ) : (
            [
              [-hw + 40, -hd + 40],
              [hw - 40, -hd + 40],
              [-hw + 40, hd - 40],
              [hw - 40, hd - 40],
            ].map(([u, v], i) => <B key={i} u0={u - 15} u1={u + 15} v0={v - 15} v1={v + 15} y0={0} y1={seat - 50} mat={mat} />)
          )}
        </group>
      );
    }
    case 'sofa': {
      const arm = 150;
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={60} y1={380} mat={mat} />
          <B u0={-hw + arm} u1={hw - arm} v0={-hd + 200} v1={hd} y0={380} y1={460} mat={mat} />
          <B u0={-hw} u1={hw} v0={-hd} v1={-hd + 200} y0={380} y1={h} mat={mat} />
          <B u0={-hw} u1={-hw + arm} v0={-hd} v1={hd} y0={380} y1={620} mat={mat} />
          <B u0={hw - arm} u1={hw} v0={-hd} v1={hd} y0={380} y1={620} mat={mat} />
          <B u0={-hw + 30} u1={hw - 30} v0={-hd + 30} v1={hd - 30} y0={0} y1={60} mat={shared.dark} />
        </group>
      );
    }
    case 'beanbag':
      return (
        <mesh position={[0, (h / 2) * M, 0]} scale={[hw * M, (h / 2) * M, hd * M]} material={mat} castShadow receiveShadow>
          <sphereGeometry args={[1, 28, 16]} />
        </mesh>
      );
    case 'drawer':
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd - 18} y0={40} y1={h} mat={mat} />
          {[0, 1, 2].map((i) => {
            const y0 = 50 + ((h - 60) / 3) * i;
            const y1 = y0 + (h - 60) / 3 - 10;
            return (
              <group key={i}>
                <B u0={-hw + 15} u1={hw - 15} v0={hd - 18} v1={hd} y0={y0} y1={y1} mat={mat} />
                <B u0={-80} u1={80} v0={hd} v1={hd + 15} y0={(y0 + y1) / 2 - 10} y1={(y0 + y1) / 2 + 10} mat={shared.chrome} />
              </group>
            );
          })}
        </group>
      );
    case 'hanger':
      return (
        <group>
          {[-hw + 20, hw - 20].map((u, i) => (
            <group key={i}>
              <Cyl u={u} v={0} y0={0} y1={h} r={14} mat={mat} />
              <B u0={u - 15} u1={u + 15} v0={-hd} v1={hd} y0={0} y1={30} mat={mat} />
            </group>
          ))}
          <Cyl u={0} v={0} y0={h - 14} y1={h + 14} r={14} mat={mat} />
          <B u0={-hw + 20} u1={hw - 20} v0={-hd + 20} v1={hd - 20} y0={150} y1={170} mat={mat} />
          {/* 걸린 옷 */}
          {Array.from({ length: Math.max(2, Math.floor((w - 150) / 90)) }).map((_, i, a) => {
            const u = -hw + 80 + ((w - 160) / Math.max(1, a.length - 1)) * i;
            const mats = [shared.clothA, shared.clothB, shared.clothC];
            return <B key={i} u0={u - 30} u1={u + 30} v0={-hd + 60} v1={hd - 60} y0={h - 900 + (i % 3) * 120} y1={h - 60} mat={mats[i % 3]} />;
          })}
        </group>
      );
    case 'bookshelf': {
      const n = Math.max(3, Math.round(h / 360));
      return (
        <group>
          <B u0={-hw} u1={-hw + 18} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <B u0={hw - 18} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <B u0={-hw} u1={hw} v0={-hd} v1={-hd + 8} y0={0} y1={h} mat={mat} />
          {Array.from({ length: n + 1 }).map((_, i) => (
            <B key={i} u0={-hw + 18} u1={hw - 18} v0={-hd} v1={hd} y0={(h / n) * i - (i === n ? 18 : 0)} y1={(h / n) * i + (i === n ? 0 : 18)} mat={mat} />
          ))}
          {Array.from({ length: n }).map((_, i) =>
            i % 2 === 0 ? (
              <group key={`b${i}`}>
                {Array.from({ length: Math.floor((w - 60) / 70) }).map((__, k) => (
                  <B key={k} u0={-hw + 30 + k * 70} u1={-hw + 30 + k * 70 + 55} v0={-hd + 20} v1={hd - 30} y0={(h / n) * i + 18} y1={(h / n) * i + 18 + 200 + (k % 3) * 30} mat={shared.books[(k + i) % shared.books.length]} cast={false} />
                ))}
              </group>
            ) : null,
          )}
        </group>
      );
    }
    case 'tv':
      return (
        <group>
          <B u0={-250} u1={250} v0={-hd} v1={hd} y0={0} y1={30} mat={shared.dark} />
          <Cyl u={0} v={0} y0={30} y1={h - 300} r={30} mat={shared.dark} />
          <B u0={-hw} u1={hw} v0={20} v1={60} y0={h - w * 0.58} y1={h} mat={shared.screen} />
        </group>
      );
    case 'monitor':
      return (
        <group>
          <B u0={-120} u1={120} v0={-hd} v1={hd - 50} y0={0} y1={15} mat={shared.dark} />
          <Cyl u={0} v={-hd + 60} y0={15} y1={h - 150} r={18} mat={shared.chrome} />
          <B u0={-hw} u1={hw} v0={-hd + 80} v1={-hd + 105} y0={h - w * 0.58} y1={h} mat={shared.screen} />
        </group>
      );
    case 'sideTable':
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <B u0={-hw + 20} u1={hw - 20} v0={hd} v1={hd + 3} y0={h - 180} y1={h - 30} mat={shared.white} cast={false} />
        </group>
      );
    case 'rug':
      return <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={Math.max(8, h)} mat={mat} cast={false} />;
    case 'rugRound':
      return (
        <mesh position={[0, (Math.max(8, h) / 2) * M, 0]} scale={[hw * M, 1, hd * M]} material={mat} receiveShadow>
          <cylinderGeometry args={[1, 1, Math.max(8, h) * M, 48]} />
        </mesh>
      );
    case 'mirror':
      return (
        <group rotation-x={-0.08} position={[0, 0, 0.03]}>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <B u0={-hw + 30} u1={hw - 30} v0={hd} v1={hd + 3} y0={30} y1={h - 30} mat={shared.mirror} cast={false} />
        </group>
      );
    case 'dryRack':
      return (
        <group>
          {[-hw, hw].map((u, i) => (
            <group key={i}>
              <B u0={u - 10} u1={u + 10} v0={-hd} v1={-hd + 20} y0={0} y1={h} mat={mat} />
              <B u0={u - 10} u1={u + 10} v0={hd - 20} v1={hd} y0={0} y1={h} mat={mat} />
            </group>
          ))}
          {Array.from({ length: 8 }).map((_, i) => (
            <B key={i} u0={-hw} u1={hw} v0={-hd + (d / 7) * i - 5} v1={-hd + (d / 7) * i + 5} y0={h - 10} y1={h} mat={mat} cast={false} />
          ))}
          <B u0={-hw + 200} u1={-hw + 600} v0={-20} v1={20} y0={h - 500} y1={h} mat={shared.clothA} />
        </group>
      );
    case 'microShelf':
      return (
        <group>
          {[
            [-hw + 15, -hd + 15],
            [hw - 15, -hd + 15],
            [-hw + 15, hd - 15],
            [hw - 15, hd - 15],
          ].map(([u, v], i) => (
            <Cyl key={i} u={u} v={v} y0={0} y1={h} r={12} mat={mat} />
          ))}
          {[150, 550, h - 20].map((y) => (
            <B key={y} u0={-hw} u1={hw} v0={-hd} v1={hd} y0={y} y1={y + 20} mat={mat} />
          ))}
          <B u0={-hw + 40} u1={hw - 40} v0={-hd + 30} v1={hd - 30} y0={570} y1={850} mat={shared.white} />
          <B u0={-hw + 80} u1={hw - 160} v0={hd - 30} v1={hd - 28} y0={600} y1={820} mat={shared.screen} cast={false} />
        </group>
      );
    case 'trash':
      return <Cyl u={0} v={0} y0={0} y1={h} r={Math.min(hw, hd)} r2={Math.min(hw, hd) * 1.05} mat={mat} />;
    case 'purifier':
      return (
        <group>
          <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />
          <Cyl u={0} v={0} y0={h} y1={h + 4} r={Math.min(hw, hd) * 0.8} mat={shared.dark} />
        </group>
      );
    case 'lamp':
      return (
        <group>
          <Cyl u={0} v={0} y0={0} y1={25} r={Math.min(hw, hd) * 0.7} mat={mat} />
          <Cyl u={0} v={0} y0={25} y1={h - 250} r={10} mat={mat} />
          <mesh position={[0, (h - 130) * M, 0]} material={shared.shade} castShadow>
            <cylinderGeometry args={[Math.min(hw, hd) * 0.55 * M, Math.min(hw, hd) * M, 0.26, 28, 1, true]} />
          </mesh>
        </group>
      );
    case 'storageBox':
    case 'box':
    default:
      return <B u0={-hw} u1={hw} v0={-hd} v1={hd} y0={0} y1={h} mat={mat} />;
  }
}

type Down = (id: string, e: { stopPropagation: () => void; nativeEvent: PointerEvent }) => void;

function FurnitureInner({ it, level, state, onDown }: { it: Item; level: number; state: 'normal' | 'selected' | 'conflict' | 'caution'; onDown?: Down }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: it.color, ...STYLE[it.material] }), [it.color, it.material]);
  const outline = state === 'normal' ? null : state === 'selected' ? '#2f6fde' : state === 'conflict' ? '#e5484d' : '#f08c00';
  const boxH = it.flat ? 30 : it.h + (it.model === 'bed' && it.bedFrame !== 'low' ? 450 : 0);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w * M + 0.02, boxH * M + 0.02, it.d * M + 0.02)), [it.w, it.d, boxH]);
  return (
    <group position={[it.x * M, level * M, it.z * M]} rotation-y={(-it.rot * Math.PI) / 180} onPointerDown={onDown ? (e) => onDown(it.id, e) : undefined}>
      <Model it={it} mat={mat} />
      {outline && (
        <lineSegments geometry={edges} position={[0, (boxH * M) / 2, 0]}>
          <lineBasicMaterial color={outline} linewidth={2} depthTest={false} transparent />
        </lineSegments>
      )}
      {state === 'conflict' && (
        <mesh position={[0, (boxH * M) / 2, 0]}>
          <boxGeometry args={[it.w * M + 0.01, boxH * M + 0.01, it.d * M + 0.01]} />
          <meshBasicMaterial color="#e5484d" transparent opacity={0.22} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

export const Furniture3D = memo(FurnitureInner);
