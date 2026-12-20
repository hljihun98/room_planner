import type { BedFrame, Category, Clear, MaterialStyle, ModelKind } from '../data/catalog';

export interface Item {
  id: string;
  catalogId: string;
  name: string;
  category: Category;
  model: ModelKind;
  /** 가로(로컬 u), 세로(로컬 v), 높이 — mm */
  w: number;
  d: number;
  h: number;
  /** 중심 좌표 mm */
  x: number;
  z: number;
  /** 회전(도), 평면도 기준 시계 방향 */
  rot: number;
  color: string;
  material: MaterialStyle;
  clear?: Clear;
  flat?: boolean;
  round?: boolean;
  bedFrame?: BedFrame;
  isBed?: boolean;
}

export interface Layout {
  id: string;
  name: string;
  items: Item[];
  createdAt: number;
  updatedAt: number;
}

export type ViewTab = '2d' | '3d' | 'fp';
export type Tool = 'select' | 'measure';
export type EditMode = 'furniture' | 'structure';

export interface Warning {
  id: string;
  level: 'error' | 'warn' | 'info';
  message: string;
  /** 관련 가구 id (빨간 표시 대상) */
  itemIds: string[];
  /** 문제 구간 표시용 점들 (통로 병목 등) */
  cells?: { x: number; z: number }[];
}
