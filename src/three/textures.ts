import * as THREE from 'three';
import type { MaterialKey } from '../data/floorplan';

/**
 * 외부 이미지 없이 캔버스로 만드는 재질 텍스처.
 * UV 는 미터 단위로 만들고(geometry.ts), 텍스처 하나가 덮는 실제 크기(size, m)로 repeat 를 맞춘다.
 */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  return c;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number, dark = '0,0,0', light = '255,255,255') {
  const r = rng(seed);
  const n = Math.floor(w * h * amount);
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const a = r() * 0.09;
    g.fillStyle = r() > 0.5 ? `rgba(${dark},${a})` : `rgba(${light},${a})`;
    g.fillRect(x, y, 1 + r() * 1.5, 1 + r() * 1.5);
  }
}

/** 그레이 톤 오크 마루: 1.2m × 0.9m 에 폭 150 판 6줄 */
function woodCanvas() {
  return canvas(1024, 768, (g, w, h) => {
    const r = rng(7);
    const rows = 6;
    const rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const offset = (i % 3) * (w / 3) + r() * 80;
      for (let k = -1; k < 2; k++) {
        const x0 = offset + k * w;
        const base = 205 + Math.floor(r() * 14);
        g.fillStyle = `rgb(${base},${base - 4},${base - 11})`;
        g.fillRect(x0, i * rh, w, rh);
        // 결 무늬
        for (let l = 0; l < 26; l++) {
          const y = i * rh + r() * rh;
          g.strokeStyle = `rgba(110,100,90,${0.04 + r() * 0.07})`;
          g.lineWidth = 0.6 + r() * 1.6;
          g.beginPath();
          g.moveTo(x0, y);
          for (let x = 0; x <= w; x += 64) g.lineTo(x0 + x, y + Math.sin((x + l * 37) * 0.01) * 3 + (r() - 0.5) * 2);
          g.stroke();
        }
        // 이음매
        g.fillStyle = 'rgba(90,85,78,0.35)';
        g.fillRect(x0, i * rh, 2, rh);
      }
      g.fillStyle = 'rgba(90,85,78,0.3)';
      g.fillRect(0, i * rh, w, 1.5);
    }
    noise(g, w, h, 0.05, 3);
  });
}

function tileCanvas(cols: number, rows: number, color: string, grout: string, groutPx: number, seed: number, px = 512) {
  return canvas(px, px, (g, w, h) => {
    g.fillStyle = grout;
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    const tw = w / cols;
    const th = h / rows;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        g.fillStyle = color;
        g.fillRect(i * tw + groutPx / 2, j * th + groutPx / 2, tw - groutPx, th - groutPx);
        g.fillStyle = `rgba(255,255,255,${r() * 0.05})`;
        g.fillRect(i * tw + groutPx / 2, j * th + groutPx / 2, tw - groutPx, th - groutPx);
      }
    noise(g, w, h, 0.06, seed);
  });
}

function sprayCanvas() {
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#bebebc';
    g.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let i = 0; i < 26000; i++) {
      const v = Math.floor(150 + r() * 100);
      g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.4})`;
      const s = 1 + r() * 2.2;
      g.fillRect(r() * w, r() * h, s, s);
    }
  });
}

function wallpaperCanvas() {
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#e6e3dd';
    g.fillRect(0, 0, w, h);
    noise(g, w, h, 0.35, 21, '120,110,100', '255,255,250');
  });
}

export interface TexSpec {
  map: THREE.Texture;
  /** 텍스처 1장이 덮는 실제 크기 (m) */
  size: [number, number];
}

let cache: Partial<Record<MaterialKey, THREE.Material>> | null = null;

function tex(c: HTMLCanvasElement, sizeU: number, sizeV: number, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / sizeU, 1 / sizeV);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** 구조물 재질 (공유) */
export function structureMaterials(): Record<MaterialKey, THREE.Material> {
  if (cache) return cache as Record<MaterialKey, THREE.Material>;
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  cache = {
    wood: std({ map: tex(woodCanvas(), 1.2, 0.9), roughness: 0.62 }),
    tileDark: std({ map: tex(tileCanvas(2, 2, '#6c6f73', '#57595c', 6, 5), 0.6, 0.6), roughness: 0.5 }),
    tileEntry: std({ map: tex(tileCanvas(2, 2, '#b8b4ad', '#9c978f', 6, 9), 0.6, 0.6), roughness: 0.55 }),
    wallpaper: std({ map: tex(wallpaperCanvas(), 0.5, 0.5), roughness: 0.92 }),
    spray: std({ map: tex(sprayCanvas(), 0.5, 0.5), roughness: 1 }),
    tileWall: std({ map: tex(tileCanvas(1, 2, '#d9d4cc', '#efebe5', 5, 13), 0.6, 0.6), roughness: 0.35 }),
    white: std({ color: '#f4f4f2', roughness: 0.55 }),
    whiteGloss: std({ color: '#fbfbfa', roughness: 0.12, metalness: 0.05 }),
    beige: std({ color: '#e6dcc8', roughness: 0.45 }),
    steel: std({ color: '#c9ccd0', roughness: 0.25, metalness: 0.75 }),
    glassMint: std({ color: '#a8ddd3', roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    glassFrost: std({ color: '#f6fbfc', emissive: '#e8f2f6', emissiveIntensity: 0.55, roughness: 0.3, transparent: true, opacity: 0.88, side: THREE.DoubleSide }),
    red: std({ color: '#c8262c', roughness: 0.4 }),
    darkGray: std({ color: '#6a6661', roughness: 0.45, metalness: 0.2 }),
  };
  return cache as Record<MaterialKey, THREE.Material>;
}

/** 박스 지오메트리 UV 를 면 크기(m) 기준으로 변환 → 텍스처가 늘어나지 않음 */
export function worldBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // 면 순서: +x, -x, +y, -y, +z, -z (각 4 정점)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  uv.needsUpdate = true;
  return g;
}
