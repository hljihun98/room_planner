/**
 * 원룸 고정 구조 정의 — 이 파일 하나만 고치면 2D/3D/검사 로직이 모두 따라온다.
 *
 * 좌표계 (단위: mm 정수)
 *  - 원점: 다용도실 뒷벽-왼쪽 벽 내부 모서리 (평면도 좌상단)
 *  - x: 왼쪽 → 오른쪽 (0 ~ 3200)
 *  - z: 다용도실 → 현관 (0 ~ 6200)
 *  - y: 바닥 → 천장 (0 ~ 2300)
 *  - 외벽은 실내 영역(0~3200, 0~6200) 바깥쪽에 두께 100으로 붙는다.
 *  - 내부 칸막이는 기준선을 중심으로 두께 100 (예: z=1200 칸막이는 z1150~1250).
 *
 * [추정] 표시가 붙은 값은 실측 전 추정치. 실측 후 숫자만 바꾸면 된다.
 * [영상] 표시는 2026-12 현장 영상 분석으로 확인/보정한 값.
 */

export const ROOM = {
  width: 3200, // x
  depth: 6200, // z
  ceiling: 2300,
  wallT: 100,
  doorHeight: 2100,
} as const;

export type MaterialKey =
  | 'wood' // 그레이 톤 마루
  | 'tileDark' // 진회색 바닥 타일
  | 'tileEntry' // 현관 타일
  | 'wallpaper' // 방 벽지 (연한 웜그레이)
  | 'spray' // 다용도실 회색 뿜칠
  | 'tileWall' // 화장실 벽 타일 300×600 웜그레이
  | 'white'
  | 'whiteGloss'
  | 'beige'
  | 'steel'
  | 'glassMint'
  | 'glassFrost'
  | 'red'
  | 'darkGray';

/* ------------------------------------------------------------------ 바닥 구역 */

export interface FloorZone {
  id: string;
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** 바닥 높이 (mm, 방 마루 = 0) */
  level: number;
  material: MaterialKey;
  /** 남은 면적/점유율 계산 대상인지 */
  countArea?: boolean;
}

export const FLOOR_ZONES: FloorZone[] = [
  { id: 'laundry', name: '다용도실', x0: 0, x1: 3200, z0: 0, z1: 1150, level: -40, material: 'tileDark' },
  { id: 'room', name: '방', x0: 0, x1: 3200, z0: 1150, z1: 4600, level: 0, material: 'wood', countArea: true },
  // [추정] 화장실 바닥 단차 — 영상상 문턱이 있으나 높이 불명
  { id: 'bath', name: '화장실', x0: 0, x1: 1300, z0: 4600, z1: 6200, level: -20, material: 'tileDark' },
  { id: 'hall', name: '복도·주방', x0: 1300, x1: 3200, z0: 4600, z1: 5750, level: 0, material: 'wood' },
  // [추정] 현관 타일 범위
  { id: 'entry', name: '현관', x0: 1300, x1: 3200, z0: 5750, z1: 6200, level: -30, material: 'tileEntry' },
];

/* ------------------------------------------------------------------ 벽과 개구부 */

export type OpeningKind =
  | 'window' // 창문 (y0 > 0)
  | 'door' // 여닫이문
  | 'opening' // 문 없는 통행 개구부
  | 'slidingGlass'; // 미닫이 유리문 (유리 + 통행부)

export interface Opening {
  id: string;
  name: string;
  kind: OpeningKind;
  /** 벽 진행 방향 좌표 구간 */
  from: number;
  to: number;
  y0: number;
  y1: number;
  /** 창문: 2짝 미서기 여부 */
  panes?: number;
  /** 창문 유리 재질 */
  glass?: MaterialKey;
  /** 움푹 들어간(니치) 창문 깊이 */
  recess?: number;
  /** 여닫이문: 경첩 위치(벽 진행 좌표)와 열리는 방향(+1: 좌표 증가 쪽 / -1) */
  hingeAt?: number;
  swingSide?: 1 | -1;
  /** 미닫이: 유리(문짝)가 평소에 있는 구간, 나머지는 통행부 */
  leafFrom?: number;
  leafTo?: number;
  /** 미닫이 유리 색 */
  leafMaterial?: MaterialKey;
  /** 통행 가능한지 (1인칭 충돌/동선 검사용) */
  passable: boolean;
  note?: string;
}

export interface Wall {
  id: string;
  name: string;
  /** 'x': x축과 평행(가로) 벽 → 위치는 z / 'z': z축과 평행(세로) 벽 → 위치는 x */
  axis: 'x' | 'z';
  /** 벽 중심선 좌표 */
  at: number;
  from: number;
  to: number;
  thickness: number;
  /** 방 쪽 마감 (두 면 중 실내 대표 마감) */
  material: MaterialKey;
  /** 반대쪽 면 마감 */
  materialB?: MaterialKey;
  openings: Opening[];
  exterior?: boolean;
}

const T = ROOM.wallT;
const H = ROOM.doorHeight;

export const WALLS: Wall[] = [
  {
    id: 'w-back',
    name: '다용도실 뒷벽',
    axis: 'x',
    at: -T / 2,
    from: -T,
    to: ROOM.width + T,
    thickness: T,
    material: 'spray',
    exterior: true,
    openings: [
      // [영상] 2짝 미서기, 불투명 필름 + 빨간 띠, 창턱은 세탁기 상판 바로 위
      { id: 'win-laundry', name: '다용도실 창문', kind: 'window', from: 800, to: 2300, y0: 1000, y1: 2000, panes: 2, glass: 'glassFrost', passable: false },
    ],
  },
  {
    id: 'w-left',
    name: '왼쪽 외벽',
    axis: 'z',
    at: -T / 2,
    from: -T,
    to: ROOM.depth + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [
      // [영상] 흰 PVC 2짝 미서기, 불투명 필름 (밖이 보이지 않음)
      { id: 'win-room', name: '방 창문', kind: 'window', from: 2350, to: 3550, y0: 950, y1: 2050, panes: 2, glass: 'glassFrost', passable: false },
      // [영상] 화장실 왼쪽 벽 가운데, 높은 위치의 움푹 들어간 창 / [추정] z 범위
      { id: 'win-bath', name: '화장실 창문', kind: 'window', from: 5150, to: 5650, y0: 1600, y1: 2050, panes: 2, glass: 'glassFrost', recess: 150, passable: false },
    ],
  },
  {
    id: 'w-right',
    name: '오른쪽 외벽',
    axis: 'z',
    at: ROOM.width + T / 2,
    from: -T,
    to: ROOM.depth + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [],
  },
  {
    id: 'w-front',
    name: '현관 앞벽',
    axis: 'x',
    at: ROOM.depth + T / 2,
    from: -T,
    to: ROOM.width + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [
      // [추정] 현관문 위치 — 영상에 나오지 않음. 바깥으로 열린다고 가정
      { id: 'door-entry', name: '현관문', kind: 'door', from: 2300, to: 3100, y0: 0, y1: H, hingeAt: 3100, swingSide: 1, passable: true, note: '[추정]' },
    ],
  },
  {
    id: 'w-laundry',
    name: '방↔다용도실 칸막이',
    axis: 'x',
    at: 1200,
    from: 0,
    to: ROOM.width,
    thickness: T,
    material: 'wallpaper',
    materialB: 'spray',
    openings: [
      // [영상] 흰 문틀 하나가 개구부와 유리를 같이 감싸고, 유리 세로틀에 손잡이 홈이 보임
      //        → 고정 유리가 아니라 미닫이 유리문 1짝일 가능성이 높음 (왼쪽으로 밀면 개구부를 닫음)
      {
        id: 'slide-laundry',
        name: '다용도실 미닫이(유리)',
        kind: 'slidingGlass',
        from: 1000,
        to: 3000,
        y0: 0,
        y1: H,
        leafFrom: 1850,
        leafTo: 3000,
        leafMaterial: 'glassMint',
        passable: true,
        note: '통행부 x1000~1850 / 유리 x1850~3000',
      },
    ],
  },
  {
    id: 'w-hall',
    name: '방↔복도 칸막이',
    axis: 'x',
    at: 4600,
    from: 0,
    to: ROOM.width,
    thickness: T,
    material: 'wallpaper',
    openings: [
      // [영상] 경첩은 x=1050(변기 쪽), 화장실 안쪽(+z)으로 열려 변기 쪽 벽에 붙음
      { id: 'door-bath', name: '화장실 문', kind: 'door', from: 350, to: 1050, y0: 0, y1: H, hingeAt: 1050, swingSide: 1, passable: true },
      // [영상] 현관 쪽에서 보면 왼쪽이 유리, 오른쪽(인터폰 쪽)이 통행부
      {
        id: 'slide-main',
        name: '중문',
        kind: 'slidingGlass',
        from: 2150,
        to: 3150,
        y0: 0,
        y1: H,
        leafFrom: 2150,
        leafTo: 2700,
        leafMaterial: 'glassMint',
        passable: true,
        note: '유리 x2150~2700 / 통행 개구부 x2700~3150',
      },
    ],
  },
  {
    id: 'w-bath',
    name: '화장실↔복도 벽',
    axis: 'z',
    at: 1300,
    from: 4650,
    to: ROOM.depth,
    thickness: T,
    material: 'tileWall',
    materialB: 'wallpaper',
    openings: [],
  },
];

/* ------------------------------------------------------------------ 고정 설비 */

export type FixtureShape =
  | 'box'
  | 'washer'
  | 'fridge'
  | 'boiler'
  | 'aircon'
  | 'wardrobe'
  | 'toilet'
  | 'basin'
  | 'mirror'
  | 'mirrorCabinet'
  | 'kitchen'
  | 'upperCabinet'
  | 'shoeCabinet'
  | 'extinguisher'
  | 'intercom'
  | 'shower'
  | 'towelBar';

export interface Clearance {
  id: string;
  name: string;
  /** 경고 문구에 쓰는 이름. 예: '옷장 문 열림 공간' */
  label: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** 2D 점선 표시 형태 */
  draw: 'rect' | 'arc' | 'slide';
  /** arc: 중심/반지름/시작·끝 각도(도, +x=0°, +z=90°) */
  cx?: number;
  cz?: number;
  r?: number;
  a0?: number;
  a1?: number;
}

export interface Fixture {
  id: string;
  name: string;
  shape: FixtureShape;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** 바닥에서 띄운 높이 */
  y0: number;
  y1: number;
  /** 바닥을 점유하는지 (가구 겹침/동선 검사 대상) */
  floor: boolean;
  /** 정면 방향 (문·사용면이 향하는 쪽) */
  facing?: '+x' | '-x' | '+z' | '-z';
  material: MaterialKey;
  color?: string;
  clearances?: Clearance[];
  note?: string;
}

export const FIXTURES: Fixture[] = [
  /* ---------- 다용도실 ---------- */
  // [영상] 통돌이(상판 베이지), 창턱 바로 아래, 뒤로 흰 급수관이 지나감
  { id: 'washer', name: '세탁기(통돌이)', shape: 'washer', x0: 100, x1: 700, z0: 150, z1: 750, y0: 0, y1: 950, floor: true, facing: '+z', material: 'white' },
  // [영상] 오른쪽 벽에 붙어 정면이 -x. 경첩은 칸막이 쪽(+z)
  {
    id: 'fridge',
    name: '냉장고(2도어)',
    shape: 'fridge',
    x0: 2500,
    x1: 3120,
    z0: 150,
    z1: 750,
    y0: 0,
    y1: 1550,
    floor: true,
    facing: '-x',
    material: 'white',
    clearances: [
      { id: 'cl-fridge', name: '냉장고 문', label: '냉장고 문 여는 공간', x0: 1900, x1: 2500, z0: 150, z1: 750, draw: 'arc', cx: 2500, cz: 750, r: 600, a0: 180, a1: 270 },
    ],
  },
  // [영상] 세탁기 위 왼쪽 벽, 연도가 천장까지 올라감
  { id: 'boiler', name: '가스보일러', shape: 'boiler', x0: 0, x1: 300, z0: 280, z1: 680, y0: 1350, y1: 2000, floor: false, facing: '+x', material: 'white' },
  // [영상] 세탁기 오른쪽 바로 옆
  { id: 'extinguisher', name: '소화기', shape: 'extinguisher', x0: 730, x1: 880, z0: 560, z1: 710, y0: 0, y1: 500, floor: true, material: 'red' },

  /* ---------- 방 ---------- */
  // [영상] 칸막이 모서리에 거의 붙어 있음. 전원선은 모서리 쪽 끝에서 아래로
  {
    id: 'aircon',
    name: '벽걸이 에어컨',
    shape: 'aircon',
    x0: 0,
    x1: 220,
    z0: 1350,
    z1: 2150,
    y0: 1950,
    y1: 2250,
    floor: false,
    facing: '+x',
    material: 'white',
  },
  // [영상] 정면 -x, 손잡이는 칸막이 쪽 끝 세로 바. 높이는 문틀(2100)보다 약간 낮음 → 1950 [추정]
  {
    id: 'wardrobe',
    name: '붙박이 옷장',
    shape: 'wardrobe',
    x0: 2700,
    x1: 3150,
    z0: 1300,
    z1: 2100,
    y0: 0,
    y1: 1950,
    floor: true,
    facing: '-x',
    material: 'white',
    clearances: [{ id: 'cl-wardrobe', name: '옷장 문', label: '옷장 문 열림 공간', x0: 2100, x1: 2700, z0: 1300, z1: 2100, draw: 'rect' }],
  },
  // 오른쪽 벽 인터폰 + 스위치
  { id: 'intercom', name: '인터폰·스위치', shape: 'intercom', x0: 3150, x1: 3200, z0: 4250, z1: 4400, y0: 1150, y1: 1600, floor: false, facing: '-x', material: 'white' },

  /* ---------- 화장실 ---------- */
  { id: 'toilet', name: '변기', shape: 'toilet', x0: 800, x1: 1200, z0: 5500, z1: 6200, y0: 0, y1: 780, floor: true, facing: '-z', material: 'white' },
  // [영상] 벽걸이형 (받침 없음)
  { id: 'basin', name: '세면대', shape: 'basin', x0: 280, x1: 760, z0: 5760, z1: 6200, y0: 650, y1: 850, floor: true, facing: '-z', material: 'white' },
  // [영상] 거울은 세면대 위, 수납장(나무 선반)은 변기 위
  { id: 'mirror', name: '거울', shape: 'mirror', x0: 200, x1: 800, z0: 6180, z1: 6200, y0: 1050, y1: 1850, floor: false, facing: '-z', material: 'steel' },
  { id: 'mirror-cab', name: '거울 수납장', shape: 'mirrorCabinet', x0: 810, x1: 1250, z0: 6050, z1: 6200, y0: 1150, y1: 1850, floor: false, facing: '-z', material: 'white' },
  // [영상] 왼쪽 벽, 뒷벽 모서리 쪽
  { id: 'shower', name: '샤워 수전', shape: 'shower', x0: 0, x1: 120, z0: 5850, z1: 5950, y0: 900, y1: 2000, floor: false, facing: '+x', material: 'steel' },
  { id: 'towel-1', name: '수건걸이 1', shape: 'towelBar', x0: 0, x1: 60, z0: 4750, z1: 5050, y0: 1200, y1: 1230, floor: false, facing: '+x', material: 'steel', note: '[추정]' },
  { id: 'towel-2', name: '수건걸이 2', shape: 'towelBar', x0: 1240, x1: 1300, z0: 4800, z1: 5200, y0: 1300, y1: 1330, floor: false, facing: '-x', material: 'steel', note: '[추정]' },

  /* ---------- 복도·주방 ---------- */
  // 칸막이(z=4600) 복도 쪽 면에 붙음. 상판 베이지, 전기레인지 왼쪽, 스텐 싱크 오른쪽
  { id: 'kitchen', name: '싱크대', shape: 'kitchen', x0: 1350, x1: 2150, z0: 4650, z1: 5250, y0: 0, y1: 850, floor: true, facing: '+z', material: 'beige' },
  // [영상] 흰 하이글로시 상부장 2짝, 왼쪽 아래 슬림 후드(버튼 2개)
  { id: 'upper-cab', name: '상부장 + 슬림후드', shape: 'upperCabinet', x0: 1350, x1: 2150, z0: 4650, z1: 4980, y0: 1450, y1: 2150, floor: false, facing: '+z', material: 'whiteGloss' },
  // [추정] 신발장
  { id: 'shoe', name: '신발장', shape: 'shoeCabinet', x0: 1350, x1: 2100, z0: 5850, z1: 6200, y0: 0, y1: 1000, floor: true, facing: '+x', material: 'white', note: '[추정]' },
];

/* ------------------------------------------------------------------ 점 요소 */

export interface PointMarker {
  id: string;
  name: string;
  kind: 'outlet' | 'switch' | 'drain' | 'light' | 'cord';
  /** 벽 부착이면 벽 면, 바닥/천장이면 생략 */
  wall?: 'left' | 'right' | 'back' | 'front' | 'p1200' | 'p4600' | 'p4600b' | 'bath';
  x: number;
  z: number;
  y: number;
  /** 전원선처럼 세로로 늘어진 요소의 아래 끝 */
  yEnd?: number;
}

/** 콘센트 — 위치 배열로 관리. 실측 후 추가/수정 */
export const OUTLETS: PointMarker[] = [
  // [영상] 에어컨 창문 쪽 끝 아래, 높은 위치 (에어컨 전용)
  { id: 'o-ac', name: '에어컨 전용 콘센트', kind: 'outlet', wall: 'left', x: 0, z: 2230, y: 1850 },
  // [영상] 방 창문 아래 왼쪽(현관 쪽) 하단
  { id: 'o-win', name: '콘센트(창 아래)', kind: 'outlet', wall: 'left', x: 0, z: 3200, y: 300 },
  // [추정] 에어컨 아래 하단
  { id: 'o-ac-low', name: '콘센트(에어컨 아래)', kind: 'outlet', wall: 'left', x: 0, z: 1750, y: 300 },
  // [영상] 칸막이(z=1200) 방 쪽, 다용도실 개구부 왼쪽 하단
  { id: 'o-p1', name: '콘센트(칸막이)', kind: 'outlet', wall: 'p1200', x: 600, z: 1250, y: 300 },
  // [영상] 칸막이(z=4600) 방 쪽, 화장실 문 오른쪽 하단
  { id: 'o-p2', name: '콘센트(화장실 문 옆)', kind: 'outlet', wall: 'p4600', x: 1400, z: 4550, y: 300 },
  // [영상] 싱크대 벽면(백스플래시) 왼쪽
  { id: 'o-kit', name: '콘센트(주방)', kind: 'outlet', wall: 'p4600b', x: 1450, z: 4650, y: 1100 },
  // 다용도실 세탁기·냉장고용 [추정]
  { id: 'o-wash', name: '콘센트(세탁기)', kind: 'outlet', wall: 'back', x: 750, z: 0, y: 1200 },
  { id: 'o-fridge', name: '콘센트(냉장고)', kind: 'outlet', wall: 'right', x: 3200, z: 900, y: 1200 },
];

export const MARKERS: PointMarker[] = [
  // [영상] 화장실 문 왼쪽, 모서리 사이 좁은 벽면
  { id: 's-room', name: '방 조명 스위치', kind: 'switch', wall: 'p4600', x: 180, z: 4550, y: 1200 },
  // [영상] 세탁기 앞 오른쪽
  { id: 'drain', name: '배수구', kind: 'drain', x: 820, z: 900, y: 0 },
  // [영상] 에어컨 전원선: 모서리 쪽 끝에서 내려와 약 1m 높이에 플러그가 매달림
  { id: 'ac-cord', name: '에어컨 전원선', kind: 'cord', wall: 'left', x: 0, z: 1330, y: 1950, yEnd: 1000 },
  { id: 'l-room', name: '방 천장등', kind: 'light', x: 1600, z: 2900, y: ROOM.ceiling },
  { id: 'l-laundry', name: '다용도실 등', kind: 'light', x: 1600, z: 580, y: ROOM.ceiling },
  { id: 'l-bath', name: '화장실 등', kind: 'light', x: 650, z: 5400, y: ROOM.ceiling - 100 },
  { id: 'l-hall', name: '복도 등', kind: 'light', x: 2250, z: 5400, y: ROOM.ceiling },
];

/* ------------------------------------------------------------------ 동선·사용 공간 */

/** 벽 개구부/설비 앞에 확보해야 하는 공간 (가구가 들어가면 경고) */
export const PASSAGE_ZONES: Clearance[] = [
  { id: 'pz-laundry', name: '다용도실 출입', label: '다용도실 출입 동선', x0: 1000, x1: 1850, z0: 1250, z1: 1850, draw: 'rect' },
  { id: 'pz-main', name: '중문 통행', label: '중문 출입 동선', x0: 2700, x1: 3150, z0: 3950, z1: 4550, draw: 'rect' },
  { id: 'pz-bath', name: '화장실 출입', label: '화장실 문 앞 동선', x0: 350, x1: 1050, z0: 3950, z1: 4550, draw: 'rect' },
  // 중문 유리 슬라이딩 경로 (칸막이 두께 안)
  { id: 'pz-slide-main', name: '중문 슬라이딩 경로', label: '중문 슬라이딩 경로', x0: 2150, x1: 3150, z0: 4550, z1: 4650, draw: 'slide' },
  { id: 'pz-slide-laundry', name: '다용도실 미닫이 경로', label: '다용도실 미닫이 경로', x0: 1000, x1: 3000, z0: 1150, z1: 1250, draw: 'slide' },
  // 화장실 문 열림 (안쪽)
  { id: 'pz-bathdoor', name: '화장실 문 열림', label: '화장실 문 열림 반경', x0: 350, x1: 1050, z0: 4650, z1: 5350, draw: 'arc', cx: 1050, cz: 4650, r: 700, a0: 90, a1: 180 },
  // 현관문 (바깥 열림) — 실내 검사 대상 아님, 표시만
  { id: 'pz-entry', name: '현관 출입', label: '현관 출입 동선', x0: 2300, x1: 3100, z0: 5450, z1: 6200, draw: 'rect' },
];

/** 동선 검사용 핵심 지점 — 현관에서 각 지점까지 600mm 폭 통로가 있는지 본다 */
export const ROUTE_POINTS = {
  start: { name: '현관', x: 2700, z: 5500 },
  targets: [
    { id: 'r-laundry', name: '다용도실', x: 1425, z: 900, severity: 'warn' as const },
    { id: 'r-bath', name: '화장실', x: 700, z: 4900, severity: 'warn' as const },
    { id: 'r-wardrobe', name: '옷장 앞', x: 2400, z: 1700, severity: 'warn' as const },
    { id: 'r-window', name: '방 창문 앞', x: 300, z: 2950, severity: 'info' as const },
  ],
};

/** 에어컨 바람 직격 구역 (침대 머리 위치 검사) */
export const AIRCON_WIND_ZONE = { x0: 0, x1: 2300, z0: 1250, z1: 2350 };

/** 창문 가림 검사 대상 */
export const WINDOW_CHECKS = [
  { id: 'win-room', name: '방 창문', wall: 'left' as const, from: 2350, to: 3550, sill: 950, depth: 450 },
  { id: 'win-laundry', name: '다용도실 창문', wall: 'back' as const, from: 800, to: 2300, sill: 1000, depth: 450 },
];

/* ------------------------------------------------------------------ 편의 함수 */

export interface FloorPlan {
  walls: Wall[];
  fixtures: Fixture[];
  zones: FloorZone[];
}

export const DEFAULT_PLAN: FloorPlan = { walls: WALLS, fixtures: FIXTURES, zones: FLOOR_ZONES };

export function floorLevelAt(plan: FloorPlan, x: number, z: number): number {
  for (const zn of plan.zones) {
    if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) return zn.level;
  }
  return 0;
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** 벽의 평면 사각형 */
export function wallRect(w: Wall): Rect {
  const h = w.thickness / 2;
  return w.axis === 'x' ? { x0: w.from, x1: w.to, z0: w.at - h, z1: w.at + h } : { x0: w.at - h, x1: w.at + h, z0: w.from, z1: w.to };
}

/** 벽을 개구부로 잘라 바닥에서 막힌(통과 불가) 구간 사각형들을 돌려준다 */
export function solidWallRects(w: Wall, opts: { glassBlocks: boolean } = { glassBlocks: true }): Rect[] {
  const gaps: [number, number][] = [];
  for (const o of w.openings) {
    if (o.y0 > 0) continue; // 창문은 바닥에서 막힘
    if (o.kind === 'slidingGlass' && opts.glassBlocks && o.leafFrom !== undefined && o.leafTo !== undefined) {
      // 유리 부분은 막힘, 나머지만 통과
      if (o.from < o.leafFrom) gaps.push([o.from, o.leafFrom]);
      if (o.leafTo < o.to) gaps.push([o.leafTo, o.to]);
    } else if (o.passable) {
      gaps.push([o.from, o.to]);
    }
  }
  gaps.sort((a, b) => a[0] - b[0]);
  const segs: [number, number][] = [];
  let cur = w.from;
  for (const [a, b] of gaps) {
    if (a > cur) segs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < w.to) segs.push([cur, w.to]);
  const h = w.thickness / 2;
  return segs.map(([a, b]) => (w.axis === 'x' ? { x0: a, x1: b, z0: w.at - h, z1: w.at + h } : { x0: w.at - h, x1: w.at + h, z0: a, z1: b }));
}
