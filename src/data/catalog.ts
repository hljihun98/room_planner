/** 가구 카탈로그. 크기는 배치 후 속성 패널에서 자유롭게 수정 가능. */

export type Category = '침대' | '책상·의자' | '소파' | '수납' | '가전·조명' | '테이블' | '생활' | '사용자 정의';

export type ModelKind =
  | 'bed'
  | 'mattress'
  | 'desk'
  | 'chair'
  | 'sofa'
  | 'beanbag'
  | 'drawer'
  | 'hanger'
  | 'bookshelf'
  | 'storageBox'
  | 'tv'
  | 'monitor'
  | 'sideTable'
  | 'foldTable'
  | 'rug'
  | 'rugRound'
  | 'mirror'
  | 'dryRack'
  | 'microShelf'
  | 'trash'
  | 'purifier'
  | 'lamp'
  | 'box';

export type MaterialStyle = 'wood' | 'fabric' | 'metal' | 'matte' | 'gloss';

export const MATERIAL_LABEL: Record<MaterialStyle, string> = {
  wood: '원목',
  fabric: '패브릭',
  metal: '메탈',
  matte: '무광',
  gloss: '하이글로시',
};

export type BedFrame = 'standard' | 'low' | 'storage';
export const BED_FRAME_LABEL: Record<BedFrame, string> = { standard: '일반형', low: '저상형', storage: '수납형' };

export interface Clear {
  /** 앞쪽(로컬 +d 방향) 사용 공간 깊이 */
  front?: number;
  /** 원형 사용 반경 (의자 등) — 중심 기준 */
  radius?: number;
  /** 경고 문구용 이름 */
  label?: string;
}

export interface CatalogEntry {
  id: string;
  name: string;
  category: Category;
  model: ModelKind;
  w: number;
  d: number;
  h: number;
  color: string;
  material: MaterialStyle;
  clear?: Clear;
  /** 러그처럼 다른 가구와 겹쳐도 되는 바닥 깔개 */
  flat?: boolean;
  /** 둥근 평면 */
  round?: boolean;
  /** 침대 프레임 */
  bedFrame?: BedFrame;
  /** 침대 머리 표시 */
  isBed?: boolean;
}

export const CATALOG: CatalogEntry[] = [
  // 침대 — 로컬 -d 쪽이 머리
  { id: 'bed-single', name: '싱글 침대', category: '침대', model: 'bed', w: 1000, d: 2000, h: 450, color: '#d9c7a8', material: 'wood', bedFrame: 'standard', isBed: true },
  { id: 'bed-ss', name: '슈퍼싱글 침대', category: '침대', model: 'bed', w: 1100, d: 2000, h: 450, color: '#d9c7a8', material: 'wood', bedFrame: 'standard', isBed: true },
  { id: 'bed-queen', name: '퀸 침대', category: '침대', model: 'bed', w: 1500, d: 2000, h: 450, color: '#d9c7a8', material: 'wood', bedFrame: 'standard', isBed: true },
  { id: 'bed-ss-low', name: '슈퍼싱글 저상형', category: '침대', model: 'bed', w: 1100, d: 2000, h: 300, color: '#e8e2d6', material: 'wood', bedFrame: 'low', isBed: true },
  { id: 'bed-ss-storage', name: '슈퍼싱글 수납형', category: '침대', model: 'bed', w: 1100, d: 2000, h: 550, color: '#f1efea', material: 'matte', bedFrame: 'storage', isBed: true, clear: { front: 0 } },
  { id: 'mattress-ss', name: '매트리스만(SS)', category: '침대', model: 'mattress', w: 1100, d: 2000, h: 250, color: '#f4f2ee', material: 'fabric', isBed: true },

  // 책상·의자
  { id: 'desk-1000', name: '책상 1000', category: '책상·의자', model: 'desk', w: 1000, d: 600, h: 730, color: '#c8a77e', material: 'wood', clear: { front: 700, label: '의자 사용 공간' } },
  { id: 'desk-1200', name: '책상 1200', category: '책상·의자', model: 'desk', w: 1200, d: 600, h: 730, color: '#c8a77e', material: 'wood', clear: { front: 700, label: '의자 사용 공간' } },
  { id: 'desk-1400', name: '책상 1400', category: '책상·의자', model: 'desk', w: 1400, d: 700, h: 730, color: '#efece6', material: 'matte', clear: { front: 700, label: '의자 사용 공간' } },
  { id: 'chair', name: '의자', category: '책상·의자', model: 'chair', w: 500, d: 500, h: 900, color: '#4a4f57', material: 'fabric', clear: { radius: 450, label: '의자 사용 반경' } },

  // 소파
  { id: 'sofa-1', name: '1인 소파', category: '소파', model: 'sofa', w: 800, d: 800, h: 800, color: '#9aa3a0', material: 'fabric', clear: { front: 400, label: '소파 앞 공간' } },
  { id: 'sofa-2', name: '2인 소파', category: '소파', model: 'sofa', w: 1400, d: 800, h: 800, color: '#9aa3a0', material: 'fabric', clear: { front: 400, label: '소파 앞 공간' } },
  { id: 'beanbag', name: '빈백', category: '소파', model: 'beanbag', w: 800, d: 800, h: 700, color: '#c9b79c', material: 'fabric', round: true },

  // 수납
  { id: 'drawer-3', name: '3단 서랍장', category: '수납', model: 'drawer', w: 800, d: 450, h: 800, color: '#f3f1ec', material: 'matte', clear: { front: 450, label: '서랍 여는 공간' } },
  { id: 'hanger', name: '행거', category: '수납', model: 'hanger', w: 1000, d: 450, h: 1700, color: '#2f3237', material: 'metal', clear: { front: 400, label: '행거 앞 공간' } },
  { id: 'bookshelf', name: '책장', category: '수납', model: 'bookshelf', w: 800, d: 300, h: 1800, color: '#efe9df', material: 'wood', clear: { front: 300 } },
  { id: 'box', name: '수납 박스', category: '수납', model: 'storageBox', w: 450, d: 350, h: 300, color: '#dcd6cb', material: 'matte' },

  // 가전·조명
  { id: 'tv-stand', name: 'TV + 거치대', category: '가전·조명', model: 'tv', w: 1000, d: 400, h: 1200, color: '#26282c', material: 'metal' },
  { id: 'monitor', name: '모니터 + 암', category: '가전·조명', model: 'monitor', w: 600, d: 250, h: 450, color: '#202226', material: 'metal' },
  { id: 'purifier', name: '공기청정기', category: '가전·조명', model: 'purifier', w: 300, d: 300, h: 600, color: '#f5f5f3', material: 'matte' },
  { id: 'lamp', name: '스탠드 조명', category: '가전·조명', model: 'lamp', w: 350, d: 350, h: 1500, color: '#eae4d6', material: 'metal', round: true },
  { id: 'micro-shelf', name: '전자레인지 선반', category: '가전·조명', model: 'microShelf', w: 600, d: 400, h: 1200, color: '#ffffff', material: 'metal' },

  // 테이블
  { id: 'side-table', name: '협탁', category: '테이블', model: 'sideTable', w: 400, d: 400, h: 500, color: '#c8a77e', material: 'wood' },
  { id: 'fold-table', name: '접이식 식탁', category: '테이블', model: 'foldTable', w: 800, d: 600, h: 720, color: '#f0ede7', material: 'matte', clear: { front: 600, label: '식탁 의자 공간' } },
  { id: 'fold-chair', name: '식탁 의자', category: '테이블', model: 'chair', w: 420, d: 450, h: 800, color: '#d7cfc2', material: 'wood', clear: { radius: 400, label: '의자 사용 반경' } },

  // 생활
  { id: 'rug-rect', name: '사각 러그', category: '생활', model: 'rug', w: 1400, d: 2000, h: 10, color: '#e3ddd2', material: 'fabric', flat: true },
  { id: 'rug-round', name: '원형 러그', category: '생활', model: 'rugRound', w: 1200, d: 1200, h: 10, color: '#d8d2c6', material: 'fabric', flat: true, round: true },
  { id: 'mirror', name: '전신거울', category: '생활', model: 'mirror', w: 500, d: 50, h: 1600, color: '#f2f0ec', material: 'matte', clear: { front: 600, label: '거울 앞 공간' } },
  { id: 'dry-rack', name: '빨래건조대', category: '생활', model: 'dryRack', w: 1500, d: 600, h: 1000, color: '#e9e9e9', material: 'metal' },
  { id: 'trash', name: '쓰레기통', category: '생활', model: 'trash', w: 300, d: 300, h: 450, color: '#bfc4c8', material: 'matte', round: true },
];

export const CATEGORIES: Category[] = ['침대', '책상·의자', '소파', '수납', '테이블', '가전·조명', '생활', '사용자 정의'];
