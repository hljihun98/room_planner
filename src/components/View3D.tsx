import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { floorLevelAt, KEY, ROOM, ROUTE_POINTS, type FloorPlan } from '../data/floorplan';
import { staticObstacles, wallSnap, type CheckResult } from '../lib/checks';
import { circlePolyPush, itemPoly, polyAabb, rectPoly, snap, type Poly } from '../lib/geometry';
import { useItems, useStore } from '../lib/store';
import type { Item } from '../lib/types';
import { Room3D } from '../three/Room3D';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Furniture3D } from '../three/Furniture3D';

const M = 0.001;
const CX = (ROOM.width / 2) * M;
const CZ = (ROOM.depth / 2) * M;
const EYE = 1600;
const RADIUS = 200;
const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/** 1인칭 입력 상태 (DOM 오버레이 ↔ 캔버스 루프 공유) */
const fp = {
  x: ROUTE_POINTS.start.x,
  z: ROUTE_POINTS.start.z,
  yaw: 0,
  pitch: -0.05,
  keys: new Set<string>(),
  joy: { x: 0, y: 0 },
  look: { dx: 0, dy: 0 },
  dot: null as HTMLDivElement | null,
};

export default function View3D({ check, firstPerson }: { check: CheckResult; firstPerson: boolean }) {
  const plan = useStore((s) => s.plan);
  const cutaway = useStore((s) => s.cutaway);
  const items = useItems();
  const controls = useRef<OrbitImpl | null>(null);
  const [preset, setPreset] = useState(0);

  return (
    <div className="view3d">
      <Canvas
        shadows
        dpr={[1, isTouch ? 1.5 : 2]}
        gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, preserveDrawingBuffer: false, powerPreference: 'high-performance' }}
        camera={{ fov: firstPerson ? 70 : 45, near: 0.05, far: 60, position: [5.6, 6.2, 8.4] }}
        onPointerMissed={() => !firstPerson && useStore.getState().select(null)}
      >
        <color attach="background" args={['#eceae5']} />
        <Lights />
        <Room3D plan={plan} cutaway={!firstPerson && cutaway} ceiling={firstPerson} />
        <FurnitureLayer items={items} plan={plan} check={check} interactive={!firstPerson} controls={controls} />
        {firstPerson ? (
          <FirstPerson plan={plan} items={items} />
        ) : (
          <>
            <OrbitControls ref={controls as never} makeDefault target={[CX, 0.6, CZ]} maxPolarAngle={Math.PI / 2 - 0.02} minDistance={1} maxDistance={18} enableDamping dampingFactor={0.12} />
            <CameraPreset preset={preset} controls={controls} />
          </>
        )}
      </Canvas>

      {!firstPerson && (
        <div className="cam-presets">
          <button onClick={() => setPreset((p) => (p % 2 === 0 ? p + 2 : p + 1))}>기본 시점</button>
          <button onClick={() => setPreset((p) => (p % 2 === 1 ? p + 2 : p + 1))}>위에서 보기</button>
          <button onClick={() => useStore.getState().set({ cutaway: !useStore.getState().cutaway })}>{cutaway ? '벽 올리기' : '벽 낮추기'}</button>
        </div>
      )}
      {firstPerson && <FpOverlay />}
    </div>
  );
}

/* ------------------------------------------------------------------ 조명 */

function Lights() {
  const dir = useRef<THREE.DirectionalLight>(null);
  const { scene, gl } = useThree();
  // 오프라인 반사 환경맵 (스텐·거울·유리 질감용, 네트워크 불필요)
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.32;
    return () => {
      scene.environment = null;
      env.dispose();
      pm.dispose();
    };
  }, [scene, gl]);
  useEffect(() => {
    const l = dir.current;
    if (!l) return;
    l.target.position.set(CX, 0, CZ);
    scene.add(l.target);
    return () => {
      scene.remove(l.target);
    };
  }, [scene]);
  const size = isTouch ? 1024 : 2048;
  return (
    <>
      <ambientLight intensity={0.3} />
      <hemisphereLight args={['#ffffff', '#cfc6b8', 0.45]} />
      <directionalLight
        ref={dir}
        castShadow
        position={[0.8, 5.5, 2.4]}
        intensity={1.0}
        shadow-mapSize={[size, size]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={12}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* 천장등 */}
      <pointLight position={[CX, 2.15, CZ]} intensity={3.2} distance={7} decay={2} color="#fff6ea" />
      <pointLight position={[1.6, 2.15, 0.6]} intensity={1.2} distance={4} decay={2} color="#fff6ea" />
      <pointLight position={[(KEY.bathX1 / 2) * M, 2.05, ((KEY.hallZ0 + ROOM.depth) / 2) * M]} intensity={1.0} distance={3} decay={2} color="#ffffff" />
      <pointLight position={[((KEY.bathX1 + ROOM.width) / 2) * M, 2.15, (KEY.hallZ0 + KEY.frontDepth / 2) * M]} intensity={1.2} distance={4} decay={2} color="#fff6ea" />
    </>
  );
}

/* ------------------------------------------------------------------ 궤도 시점 프리셋 */

function CameraPreset({ preset, controls }: { preset: number; controls: React.MutableRefObject<OrbitImpl | null> }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const c = controls.current;
    const portrait = size.height > size.width;
    if (preset % 2 === 1) {
      camera.position.set(CX, portrait ? 10.5 : 9, CZ + 0.0001);
      c?.target.set(CX, 0, CZ);
    } else {
      camera.position.set(portrait ? 6.5 : 5.6, portrait ? 8 : 6.2, portrait ? 9.8 : 8.4);
      c?.target.set(CX, 0.6, CZ);
    }
    c?.update();
  }, [preset, camera, controls, size.width, size.height]);
  return null;
}

/* ------------------------------------------------------------------ 가구 + 3D 드래그 */

function FurnitureLayer({ items, plan, check, interactive, controls }: { items: Item[]; plan: FloorPlan; check: CheckResult; interactive: boolean; controls: React.MutableRefObject<OrbitImpl | null> }) {
  const selectedId = useStore((s) => s.selectedId);
  const { camera, gl } = useThree();

  const onDown = useCallback(
    (id: string, e: { stopPropagation: () => void; nativeEvent: PointerEvent }) => {
      const s = useStore.getState();
      if (s.mode !== 'furniture') return;
      e.stopPropagation();
      s.select(id);
      const it = s.items().find((i) => i.id === id);
      if (!it) return;
      const ray = new THREE.Raycaster();
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = new THREE.Vector3();
      const ndc = new THREE.Vector2();
      const pick = (ev: PointerEvent) => {
        const r = gl.domElement.getBoundingClientRect();
        ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        return ray.ray.intersectPlane(plane, hit) ? { x: hit.x / M, z: hit.z / M } : null;
      };
      const p0 = pick(e.nativeEvent);
      if (!p0) return;
      const off = { x: it.x - p0.x, z: it.z - p0.z };
      let moved = false;
      if (controls.current) controls.current.enabled = false;
      s.checkpoint();
      const move = (ev: PointerEvent) => {
        const p = pick(ev);
        if (!p) return;
        const st = useStore.getState();
        const cur = st.items().find((i) => i.id === id);
        if (!cur) return;
        let nx = p.x + off.x;
        let nz = p.z + off.z;
        if (st.snapGrid) {
          const bb = polyAabb(itemPoly({ ...cur, x: nx, z: nz }));
          nx += snap(bb.x0, 50) - bb.x0;
          nz += snap(bb.z0, 50) - bb.z0;
        }
        if (st.snapWall) {
          const w = wallSnap(st.plan, { ...cur, x: nx, z: nz }, 120);
          nx = w.x;
          nz = w.z;
        }
        moved = true;
        st.updateItem(id, { x: Math.round(nx), z: Math.round(nz) });
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (controls.current) controls.current.enabled = true;
        if (!moved) {
          const st = useStore.getState();
          st.set({ past: st.past.slice(0, -1) });
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    [camera, gl, controls],
  );

  return (
    <>
      {items.map((it) => (
        <Furniture3D
          key={it.id}
          it={it}
          level={floorLevelAt(plan, it.x, it.z)}
          state={check.conflictIds.has(it.id) ? 'conflict' : it.id === selectedId ? 'selected' : check.cautionIds.has(it.id) ? 'caution' : 'normal'}
          onDown={interactive ? onDown : undefined}
        />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ 1인칭 */

function FirstPerson({ plan, items }: { plan: FloorPlan; items: Item[] }) {
  const { camera, gl } = useThree();
  const obstacles = useMemo(() => {
    const out: Poly[] = staticObstacles(plan, true).map((o) => o.poly);
    // 안쪽으로 열린 화장실 문짝
    const bd = plan.walls.flatMap((w) => w.openings).find((o) => o.id === 'door-bath');
    if (bd && bd.hingeAt !== undefined) {
      const r = bd.to - bd.from;
      out.push(rectPoly({ x0: bd.hingeAt - 45, x1: bd.hingeAt, z0: KEY.hallZ0, z1: KEY.hallZ0 + r }));
    }
    for (const it of items) if (!it.flat && it.h >= 100) out.push(itemPoly(it));
    // 바운딩 박스는 미리 계산 (매 프레임 할당 없이)
    return out.map((poly) => ({ poly, bb: polyAabb(poly) }));
  }, [plan, items]);

  // 키보드
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT') return;
      fp.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => fp.keys.delete(e.code);
    const blur = () => fp.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      fp.keys.clear();
    };
  }, []);

  // PC: 클릭 → 포인터 잠금, 마우스로 시점
  useEffect(() => {
    if (isTouch) return;
    const el = gl.domElement;
    const click = () => el.requestPointerLock?.();
    const mm = (e: MouseEvent) => {
      if (document.pointerLockElement !== el) return;
      fp.look.dx += e.movementX;
      fp.look.dy += e.movementY;
    };
    el.addEventListener('click', click);
    document.addEventListener('mousemove', mm);
    return () => {
      el.removeEventListener('click', click);
      document.removeEventListener('mousemove', mm);
      if (document.pointerLockElement === el) document.exitPointerLock();
    };
  }, [gl]);

  useEffect(() => {
    (camera as THREE.PerspectiveCamera).fov = 70;
    camera.rotation.order = 'YXZ';
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    return () => {
      (camera as THREE.PerspectiveCamera).fov = 45;
      camera.rotation.set(0, 0, 0);
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    };
  }, [camera]);

  const eyeY = useRef(EYE);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    // 시점 회전
    const sens = isTouch ? 0.005 : 0.0022;
    fp.yaw -= fp.look.dx * sens;
    fp.pitch = Math.max(-1.3, Math.min(1.3, fp.pitch - fp.look.dy * sens));
    fp.look.dx = fp.look.dy = 0;
    const k = fp.keys;
    if (k.has('KeyQ')) fp.yaw += 1.8 * dt;
    if (k.has('KeyE')) fp.yaw -= 1.8 * dt;

    // 이동 입력 (앞 = 카메라가 보는 방향)
    let fwd = fp.joy.y;
    let side = fp.joy.x;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD')) side += 1;
    if (k.has('KeyA')) side -= 1;
    if (k.has('ArrowLeft')) fp.yaw += 1.8 * dt;
    if (k.has('ArrowRight')) fp.yaw -= 1.8 * dt;
    const len = Math.hypot(fwd, side);
    if (len > 1) {
      fwd /= len;
      side /= len;
    }
    const speed = (k.has('ShiftLeft') ? 2200 : 1300) * dt;
    const sy = Math.sin(fp.yaw);
    const cy = Math.cos(fp.yaw);
    // three: yaw 0 → -z 방향
    let nx = fp.x + (-sy * fwd + cy * side) * speed;
    let nz = fp.z + (-cy * fwd - sy * side) * speed;

    // 충돌 해소 (원 vs 다각형, 몇 번 반복)
    for (let iter = 0; iter < 3; iter++) {
      let pushed = false;
      for (const { poly, bb } of obstacles) {
        if (nx + RADIUS < bb.x0 || nx - RADIUS > bb.x1 || nz + RADIUS < bb.z0 || nz - RADIUS > bb.z1) continue;
        const p = circlePolyPush(nx, nz, RADIUS, poly);
        if (p) {
          nx += p.x;
          nz += p.z;
          pushed = true;
        }
      }
      if (!pushed) break;
    }
    nx = Math.max(RADIUS, Math.min(ROOM.width - RADIUS, nx));
    nz = Math.max(RADIUS, Math.min(ROOM.depth - RADIUS, nz));
    fp.x = nx;
    fp.z = nz;

    // 바닥 단차를 부드럽게 따라감
    const target = floorLevelAt(plan, nx, nz) + EYE;
    eyeY.current += (target - eyeY.current) * Math.min(1, dt * 10);
    camera.position.set(nx * M, eyeY.current * M, nz * M);
    camera.rotation.set(fp.pitch, fp.yaw, 0, 'YXZ');

    if (fp.dot) {
      fp.dot.style.left = `${(nx / ROOM.width) * 100}%`;
      fp.dot.style.top = `${(nz / ROOM.depth) * 100}%`;
      fp.dot.style.transform = `translate(-50%,-50%) rotate(${-fp.yaw}rad)`;
    }
  });
  return null;
}

function FpOverlay() {
  const knob = useRef<HTMLElement>(null);
  const joyId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });
  const lookId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  useEffect(
    () => () => {
      fp.joy.x = fp.joy.y = 0;
    },
    [],
  );

  const joyMove = (e: React.PointerEvent) => {
    if (joyId.current !== e.pointerId) return;
    const R = 50;
    let dx = e.clientX - joyCenter.current.x;
    let dy = e.clientY - joyCenter.current.y;
    const l = Math.hypot(dx, dy);
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    fp.joy.x = dx / R;
    fp.joy.y = -dy / R;
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const joyEnd = (e: React.PointerEvent) => {
    if (joyId.current !== e.pointerId) return;
    joyId.current = null;
    fp.joy.x = fp.joy.y = 0;
    if (knob.current) knob.current.style.transform = '';
  };

  return (
    <>
      {isTouch && (
        <>
          <div
            className="look-pad"
            onPointerDown={(e) => {
              lookId.current = e.pointerId;
              lookLast.current = { x: e.clientX, y: e.clientY };
              (e.target as Element).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (lookId.current !== e.pointerId) return;
              fp.look.dx += e.clientX - lookLast.current.x;
              fp.look.dy += e.clientY - lookLast.current.y;
              lookLast.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={() => (lookId.current = null)}
            onPointerCancel={() => (lookId.current = null)}
          />
          <div
            className="joystick"
            onPointerDown={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              joyCenter.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              joyId.current = e.pointerId;
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              joyMove(e);
            }}
            onPointerMove={joyMove}
            onPointerUp={joyEnd}
            onPointerCancel={joyEnd}
          >
            <i ref={knob} />
          </div>
        </>
      )}
      <div className="fp-help">{isTouch ? '왼쪽 조이스틱 이동 · 오른쪽 화면 끌어서 둘러보기' : '화면 클릭 → 마우스로 둘러보기 · WASD 이동 · Shift 빠르게 · Esc 해제'}</div>
      {!isTouch && <div className="crosshair" />}
      <div className="minimap">
        <MiniPlan />
        <div
          ref={(el) => (fp.dot = el)}
          style={{ position: 'absolute', width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: '10px solid #2f6fde' }}
        />
      </div>
    </>
  );
}

function MiniPlan() {
  const items = useItems();
  const plan = useStore((s) => s.plan);
  return (
    <svg viewBox={`0 0 ${ROOM.width} ${ROOM.depth}`} width="100%" height="100%" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
      {staticObstacles(plan, true).map((o) => {
        const b = polyAabb(o.poly);
        return <rect key={o.id} x={b.x0} y={b.z0} width={b.x1 - b.x0} height={b.z1 - b.z0} fill={o.kind === 'wall' ? '#555' : '#bbb'} />;
      })}
      {items
        .filter((i) => !i.flat)
        .map((i) => (
          <polygon key={i.id} points={itemPoly(i).map((p) => `${p.x},${p.z}`).join(' ')} fill={i.color} stroke="#0006" strokeWidth={20} />
        ))}
    </svg>
  );
}
