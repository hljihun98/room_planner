/**
 * 원룸 고정 구조 정의 — 이 파일 하나만 고치면 2D/3D/검사 로직이 모두 따라온다.
 *
 * 좌표계 (단위: mm 정수)
 *  - 원점: 다용도실 뒷벽-왼쪽 벽 내부 모서리 (평면도 좌상단)
 *  - x: 왼쪽 → 오른쪽 (0 ~ ROOM.width)
 *  - z: 다용도실 → 현관 (0 ~ ROOM.depth)
 *  - y: 바닥 → 천장 (0 ~ 2300)
 *  - 외벽은 실내 영역 바깥쪽에 두께 100으로 붙는다. 내부 칸막이는 기준선 중심 두께 100.
 *
 * 출처 표시
 *  [실측] 2026-12 줄자 사진으로 잰 값 (사진 번호는 대화에 올린 순서)
 *  [영상] 현장 영상으로 위치·형태만 확인한 값
 *  [추정] 아직 재지 않은 값 — 숫자만 바꾸면 된다
 */

/* ------------------------------------------------------------------ 기준 치수
 * 아래 KEY 값만 바꾸면 벽·구역·문·동선이 함께 움직인다. */

const T = 100; // 벽 두께
export const KEY = {
  /** [실측 B·D] 다용도실 뒷벽 → 미닫이 레일 앞 타일 끝 835 */
  laundryZ1: 840,
  /** [실측 C·E·15] 다용도실 오른쪽 벽 면 (= 다용도실 문틀 오른쪽 끝, 옷장 왼쪽) */
  laundryX1: 2050,
  /** 방 시작 = 다용도실 칸막이 방 쪽 면 */
  roomZ0: 840 + T,
  /** [실측 5~7] 왼쪽 벽 길이 (칸막이 → 끝 칸막이) 약 295cm */
  roomZ1: 840 + T + 2950,
  /** 복도·화장실 시작 */
  hallZ0: 840 + T + 2950 + T,
  /** [추정] 화장실 안쪽 폭 — 화장실 문(실측 x 740~1440) 오른쪽에 벽 */
  bathX1: 1500,
  /** [추정] 화장실·복도·현관 깊이 (미측정, 기존 추정 1550 유지) */
  frontDepth: 1550,
  /** [사용자 확인] 집은 싱크대 끝까지 — 그 앞은 현관문 / [추정] 싱크대 100 + 10 */
  hallDepth: 1100,
} as const;

export const ROOM = {
  /** [실측 10·11] 왼쪽 걸레받이 기준 약 324~325cm */
  width: 3250,
  depth: KEY.hallZ0 + KEY.frontDepth,
  ceiling: 2300,
  wallT: T,
  doorHeight: 2100,
} as const;

/** 방 가운데 (가구 기본 배치 위치) */
export const ROOM_CENTER = { x: Math.round(ROOM.width / 2), z: Math.round((KEY.roomZ0 + KEY.roomZ1) / 2) };

const W = ROOM.width;
const D = ROOM.depth;
const H = ROOM.doorHeight;
const P1 = KEY.laundryZ1 + T / 2; // 다용도실 칸막이 중심
const P2 = KEY.roomZ1 + T / 2; // 방↔복도 칸막이 중심
const HZ = KEY.hallZ0;
const HZ1 = KEY.hallZ0 + KEY.hallDepth; // 현관문 벽 안쪽 면
const HX = KEY.bathX1 + T; // 복도 시작 x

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
  { id: 'laundry', name: '다용도실', x0: 0, x1: KEY.laundryX1, z0: 0, z1: KEY.laundryZ1, level: -40, material: 'tileDark' },
  { id: 'room', name: '방', x0: 0, x1: W, z0: KEY.laundryZ1, z1: P2, level: 0, material: 'wood', countArea: true },
  // [추정] 화장실 바닥 단차 — 문턱이 있으나 높이 불명
  { id: 'bath', name: '화장실', x0: 0, x1: KEY.bathX1 + T / 2, z0: HZ - T / 2, z1: D, level: -20, material: 'tileDark' },
  { id: 'hall', name: '주방', x0: KEY.bathX1 + T / 2, x1: W, z0: HZ - T / 2, z1: HZ1 - 500, level: 0, material: 'wood' },
  { id: 'hall-k', name: '', x0: KEY.bathX1 + T / 2, x1: HX + 550, z0: HZ1 - 500, z1: HZ1, level: 0, material: 'wood' },
  // [추정] 현관 타일 — 싱크대 옆, 현관문 앞
  { id: 'entry', name: '현관', x0: HX + 550, x1: W, z0: HZ1 - 500, z1: HZ1, level: -30, material: 'tileEntry' },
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

export const WALLS: Wall[] = [
  {
    id: 'w-back',
    name: '다용도실 뒷벽',
    axis: 'x',
    at: -T / 2,
    from: -T,
    to: W + T,
    thickness: T,
    material: 'spray',
    exterior: true,
    openings: [
      // [영상·사진 A] 2짝 미서기, 불투명 필름 / [추정] x 범위
      { id: 'win-laundry', name: '다용도실 창문', kind: 'window', from: 450, to: 1950, y0: 1000, y1: 2000, panes: 2, glass: 'glassFrost', passable: false },
    ],
  },
  {
    id: 'w-left',
    name: '왼쪽 외벽',
    axis: 'z',
    at: -T / 2,
    from: -T,
    to: D + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [
      // [실측 3·4] 창틀 아래 100cm(유리틀 108), 현관 쪽 끝은 끝 칸막이에서 약 17cm / [추정] 폭 120cm
      { id: 'win-room', name: '방 창문', kind: 'window', from: KEY.roomZ1 - 175 - 1200, to: KEY.roomZ1 - 175, y0: 1000, y1: 2100, panes: 2, glass: 'glassFrost', passable: false },
      // [영상] 화장실 왼쪽 벽 가운데, 높은 위치의 움푹 들어간 창 / [추정] z 범위
      { id: 'win-bath', name: '화장실 창문', kind: 'window', from: HZ + 500, to: HZ + 1000, y0: 1600, y1: 2050, panes: 2, glass: 'glassFrost', recess: 150, passable: false },
    ],
  },
  {
    id: 'w-right',
    name: '오른쪽 외벽',
    axis: 'z',
    at: W + T / 2,
    from: -T,
    to: HZ1 + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [],
  },
  {
    id: 'w-front',
    name: '화장실 앞벽',
    axis: 'x',
    at: D + T / 2,
    from: -T,
    to: KEY.bathX1 + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [],
  },
  {
    // [사용자 확인] 싱크대 끝이 집의 끝, 그 벽에 현관문 / [추정] 문 위치·폭, 바깥으로 열림
    id: 'w-entry',
    name: '현관문 벽',
    axis: 'x',
    at: HZ1 + T / 2,
    from: KEY.bathX1 + T,
    to: W + T,
    thickness: T,
    material: 'wallpaper',
    exterior: true,
    openings: [
      { id: 'door-entry', name: '현관문', kind: 'door', from: W - 900, to: W - 100, y0: 0, y1: H, hingeAt: W - 100, swingSide: 1, passable: true, note: '[추정]' },
    ],
  },
  {
    // [실측 C·D·E·15] 다용도실은 방보다 좁다. 문틀 오른쪽 끝에 다용도실 오른쪽 벽이 있고
    //   그 너머(옷장·TV장 뒤)는 들어갈 수 없는 공간 → 막힌 덩어리로 둔다 [추정: 안쪽 용도]
    id: 'w-laundry-r',
    name: '다용도실 오른쪽 벽',
    axis: 'z',
    at: (KEY.laundryX1 + W) / 2,
    from: 0,
    to: KEY.laundryZ1,
    thickness: W - KEY.laundryX1,
    material: 'spray',
    materialB: 'spray',
    openings: [],
  },
  {
    id: 'w-laundry',
    name: '방↔다용도실 칸막이',
    axis: 'x',
    at: P1,
    from: 0,
    to: W,
    thickness: T,
    material: 'wallpaper',
    materialB: 'spray',
    openings: [
      // [사진 A·15] 유리 미닫이 1짝, 평소 왼쪽(세탁기 앞)에 밀어 둠. 오른쪽 끝은 다용도실 오른쪽 벽
      //   [사진 B] 통행부로 들어서면 바로 앞이 냉장고 / [추정] 문틀 왼쪽 끝 x150
      {
        id: 'slide-laundry',
        name: '다용도실 미닫이(유리)',
        kind: 'slidingGlass',
        from: 150,
        to: KEY.laundryX1,
        y0: 0,
        y1: H,
        leafFrom: 150,
        leafTo: 1100,
        leafMaterial: 'glassMint',
        passable: true,
        note: '유리 x150~1100 / 통행부 x1100~2050',
      },
    ],
  },
  {
    id: 'w-hall',
    name: '방↔복도 칸막이',
    axis: 'x',
    at: P2,
    from: 0,
    to: W,
    thickness: T,
    material: 'wallpaper',
    openings: [
      // [실측 1·2] 문틀이 왼쪽 벽 모서리에서 72~74cm / [추정] 문 폭 70cm, 경첩은 오른쪽
      { id: 'door-bath', name: '화장실 문', kind: 'door', from: 740, to: 1440, y0: 0, y1: H, hingeAt: 1440, swingSide: 1, passable: true },
      // [영상 0~3초·사진 9] 화장실 문 바로 오른쪽(좁은 벽 하나 사이)에서 시작.
      //   현관 쪽에서 보면 왼쪽(싱크대 쪽)이 유리, 오른쪽(인터폰 쪽)이 통행부
      //   [추정] 전체 폭 120cm(유리 60 + 통행 60), 오른쪽 외벽까지 45cm 벽이 남음
      {
        id: 'slide-main',
        name: '중문',
        kind: 'slidingGlass',
        from: HX,
        to: HX + 1200,
        y0: 0,
        y1: H,
        leafFrom: HX,
        leafTo: HX + 600,
        leafMaterial: 'glassMint',
        passable: true,
        note: '[추정] 유리 600 / 통행 개구부 600',
      },
    ],
  },
  {
    id: 'w-bath',
    name: '화장실↔복도 벽',
    axis: 'z',
    at: KEY.bathX1 + T / 2,
    from: HZ,
    to: D,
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
  // [사진 A] 대우 통돌이, 왼쪽 벽·뒷벽 모서리, 뒤로 흰 급수관 / [추정] 60×60
  { id: 'washer', name: '세탁기(통돌이)', shape: 'washer', x0: 30, x1: 630, z0: 30, z1: 630, y0: 0, y1: 950, floor: true, facing: '+z', material: 'white' },
  // [실측 C·D·E·G] LG 2도어 189L: 폭 약 55.5 · 깊이 약 61 · 높이 약 144cm
  //   뒷벽에 붙고 정면이 미닫이 쪽(+z). 오른쪽 옆면은 다용도실 오른쪽 벽에서 24cm.
  //   앞쪽에 인조석 문턱(뒷벽에서 65~71cm)이 냉장고 자리를 나눔. 경첩(뚜껑 캡) 오른쪽
  {
    id: 'fridge',
    name: '냉장고(2도어)',
    shape: 'fridge',
    x0: KEY.laundryX1 - 240 - 555,
    x1: KEY.laundryX1 - 240,
    z0: 20,
    z1: 630,
    y0: 0,
    y1: 1440,
    floor: true,
    facing: '+z',
    material: 'white',
    clearances: [
      // 문이 칸막이(z840)에 닿아 90°까지는 못 연다 → 앞 공간 전체를 사용 공간으로
      { id: 'cl-fridge', name: '냉장고 문', label: '냉장고 문 여는 공간', x0: KEY.laundryX1 - 240 - 555, x1: KEY.laundryX1 - 240, z0: 630, z1: KEY.laundryZ1, draw: 'rect' },
    ],
  },
  // [영상·사진 A] 세탁기 위 왼쪽 벽, 가스관·연도 / [추정] 크기
  { id: 'boiler', name: '가스보일러', shape: 'boiler', x0: 0, x1: 300, z0: 180, z1: 580, y0: 1350, y1: 2000, floor: false, facing: '+x', material: 'white' },
  // [사진 A] 세탁기 오른쪽, 뒷벽 쪽 모서리
  { id: 'extinguisher', name: '소화기', shape: 'extinguisher', x0: 650, x1: 800, z0: 380, z1: 530, y0: 0, y1: 500, floor: true, material: 'red' },

  /* ---------- 방 ---------- */
  // [영상] 칸막이 모서리에 거의 붙어 있음. 전원선은 모서리 쪽 끝에서 아래로
  { id: 'aircon', name: '벽걸이 에어컨', shape: 'aircon', x0: 0, x1: 220, z0: KEY.roomZ0 + 100, z1: KEY.roomZ0 + 900, y0: 1950, y1: 2250, floor: false, facing: '+x', material: 'white' },
  // [실측 15~20] 붙박이가 아니라 2도어+서랍 2단 옷장. 칸막이에 등을 대고 정면이 방(+z)
  //   폭 80 · 깊이 약 60 · 높이 약 188cm, 다용도실 문틀 바로 오른쪽
  {
    id: 'wardrobe',
    name: '옷장(2도어+서랍)',
    shape: 'wardrobe',
    x0: KEY.laundryX1 + 100,
    x1: KEY.laundryX1 + 900,
    z0: KEY.roomZ0,
    z1: KEY.roomZ0 + 600,
    y0: 0,
    y1: 1880,
    floor: true,
    facing: '+z',
    material: 'white',
    clearances: [{ id: 'cl-wardrobe', name: '옷장 문', label: '옷장 문 열림 공간', x0: KEY.laundryX1 + 100, x1: KEY.laundryX1 + 900, z0: KEY.roomZ0 + 600, z1: KEY.roomZ0 + 1050, draw: 'rect' }],
  },
  // 오른쪽 벽 인터폰 + 스위치 (중문 옆) [추정] 위치
  { id: 'intercom', name: '인터폰·스위치', shape: 'intercom', x0: W - 50, x1: W, z0: KEY.roomZ1 - 350, z1: KEY.roomZ1 - 200, y0: 1150, y1: 1600, floor: false, facing: '-x', material: 'white' },

  /* ---------- 화장실 [추정: 내부 미측정] ---------- */
  { id: 'toilet', name: '변기', shape: 'toilet', x0: KEY.bathX1 - 500, x1: KEY.bathX1 - 100, z0: D - 700, z1: D, y0: 0, y1: 780, floor: true, facing: '-z', material: 'white' },
  // [영상] 벽걸이형 (받침 없음)
  { id: 'basin', name: '세면대', shape: 'basin', x0: 280, x1: 760, z0: D - 440, z1: D, y0: 650, y1: 850, floor: true, facing: '-z', material: 'white' },
  // [영상] 거울은 세면대 위, 수납장(나무 선반)은 변기 위
  { id: 'mirror', name: '거울', shape: 'mirror', x0: 200, x1: 800, z0: D - 20, z1: D, y0: 1050, y1: 1850, floor: false, facing: '-z', material: 'steel' },
  { id: 'mirror-cab', name: '거울 수납장', shape: 'mirrorCabinet', x0: KEY.bathX1 - 490, x1: KEY.bathX1 - 50, z0: D - 150, z1: D, y0: 1150, y1: 1850, floor: false, facing: '-z', material: 'white' },
  // [영상] 왼쪽 벽, 뒷벽 모서리 쪽
  { id: 'shower', name: '샤워 수전', shape: 'shower', x0: 0, x1: 120, z0: D - 350, z1: D - 250, y0: 900, y1: 2000, floor: false, facing: '+x', material: 'steel' },
  { id: 'towel-1', name: '수건걸이 1', shape: 'towelBar', x0: 0, x1: 60, z0: HZ + 100, z1: HZ + 400, y0: 1200, y1: 1230, floor: false, facing: '+x', material: 'steel', note: '[추정]' },
  { id: 'towel-2', name: '수건걸이 2', shape: 'towelBar', x0: KEY.bathX1 - 60, x1: KEY.bathX1, z0: HZ + 150, z1: HZ + 550, y0: 1300, y1: 1330, floor: false, facing: '-x', material: 'steel', note: '[추정]' },

  /* ---------- 복도·주방 ---------- */
  // [영상 0~3초] 싱크대는 칸막이가 아니라 화장실 벽(복도 쪽 면)에 붙어 현관 쪽(+x)을 본다.
  //   중문 유리와 직각 모서리에서 시작, 중문 쪽에 스텐 싱크·반대쪽에 전기레인지
  //   [추정] 길이 100cm · 깊이 55cm
  { id: 'kitchen', name: '싱크대', shape: 'kitchen', x0: HX, x1: HX + 550, z0: HZ, z1: HZ + 1000, y0: 0, y1: 850, floor: true, facing: '+x', material: 'beige', note: '[추정] 길이' },
  // [영상] 흰 하이글로시 상부장 2짝, 레인지 쪽 아래 슬림 후드(버튼 2개)
  { id: 'upper-cab', name: '상부장 + 슬림후드', shape: 'upperCabinet', x0: HX, x1: HX + 330, z0: HZ, z1: HZ + 1000, y0: 1450, y1: 2150, floor: false, facing: '+x', material: 'whiteGloss' },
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
  { id: 'o-ac', name: '에어컨 전용 콘센트', kind: 'outlet', wall: 'left', x: 0, z: KEY.roomZ0 + 980, y: 1850 },
  // [실측 3·4] 창 현관 쪽 끝에서 약 23cm 안쪽, 바닥에서 약 30cm
  { id: 'o-win', name: '콘센트(창 아래)', kind: 'outlet', wall: 'left', x: 0, z: KEY.roomZ1 - 175 - 230, y: 300 },
  // [추정] 에어컨 아래 하단
  { id: 'o-ac-low', name: '콘센트(에어컨 아래)', kind: 'outlet', wall: 'left', x: 0, z: KEY.roomZ0 + 500, y: 300 },
  // [영상] 다용도실 칸막이 방 쪽, 미닫이 문틀 왼쪽 [추정: 위치 재확인 필요]
  { id: 'o-p1', name: '콘센트(칸막이)', kind: 'outlet', wall: 'p1200', x: 90, z: KEY.roomZ0, y: 300 },
  // [영상] 끝 칸막이 방 쪽, 화장실 문 오른쪽 하단
  { id: 'o-p2', name: '콘센트(화장실 문 옆)', kind: 'outlet', wall: 'p4600', x: 1540, z: KEY.roomZ1, y: 300 },
  // [영상] 싱크대 벽면(백스플래시), 레인지 쪽
  { id: 'o-kit', name: '콘센트(주방)', kind: 'outlet', wall: 'left', x: HX, z: HZ + 850, y: 1100 },
  // 다용도실 세탁기용 [추정]
  { id: 'o-wash', name: '콘센트(세탁기)', kind: 'outlet', wall: 'back', x: 700, z: 0, y: 1200 },
  // [사진 C·G] 냉장고 오른쪽 벽(다용도실 오른쪽 벽)에 전원선 / [추정] 높이
  { id: 'o-fridge', name: '콘센트(냉장고)', kind: 'outlet', wall: 'right', x: KEY.laundryX1, z: 450, y: 1200 },
];

export const MARKERS: PointMarker[] = [
  // [실측 1·2] 2구 스위치, 왼쪽 벽 모서리에서 약 62cm (화장실 문틀 왼쪽)
  { id: 's-room', name: '방 조명 스위치', kind: 'switch', wall: 'p4600', x: 620, z: KEY.roomZ1, y: 1200 },
  // [사진 A] 세탁기 앞 오른쪽 모서리
  { id: 'drain', name: '배수구', kind: 'drain', x: 720, z: 720, y: 0 },
  // [영상] 에어컨 전원선: 모서리 쪽 끝에서 내려와 약 1m 높이에 플러그가 매달림
  { id: 'ac-cord', name: '에어컨 전원선', kind: 'cord', wall: 'left', x: 0, z: KEY.roomZ0 + 80, y: 1950, yEnd: 1000 },
  { id: 'l-room', name: '방 천장등', kind: 'light', x: W / 2, z: (KEY.roomZ0 + KEY.roomZ1) / 2, y: ROOM.ceiling },
  { id: 'l-laundry', name: '다용도실 등', kind: 'light', x: KEY.laundryX1 / 2, z: KEY.laundryZ1 / 2, y: ROOM.ceiling },
  { id: 'l-bath', name: '화장실 등', kind: 'light', x: KEY.bathX1 / 2, z: (HZ + D) / 2, y: ROOM.ceiling - 100 },
  { id: 'l-hall', name: '주방·현관 등', kind: 'light', x: (HX + W) / 2, z: (HZ + HZ1) / 2, y: ROOM.ceiling },
];

/* ------------------------------------------------------------------ 동선·사용 공간 */

const slideLaundry = WALLS.find((w) => w.id === 'w-laundry')!.openings[0];
const slideMain = WALLS.find((w) => w.id === 'w-hall')!.openings.find((o) => o.id === 'slide-main')!;
const doorBath = WALLS.find((w) => w.id === 'w-hall')!.openings.find((o) => o.id === 'door-bath')!;
const doorEntry = WALLS.find((w) => w.id === 'w-entry')!.openings[0];

/** 벽 개구부/설비 앞에 확보해야 하는 공간 (가구가 들어가면 경고) */
export const PASSAGE_ZONES: Clearance[] = [
  { id: 'pz-laundry', name: '다용도실 출입', label: '다용도실 출입 동선', x0: slideLaundry.leafTo!, x1: slideLaundry.to, z0: KEY.roomZ0, z1: KEY.roomZ0 + 600, draw: 'rect' },
  { id: 'pz-main', name: '중문 통행', label: '중문 출입 동선', x0: slideMain.leafTo!, x1: slideMain.to, z0: KEY.roomZ1 - 600, z1: KEY.roomZ1, draw: 'rect' },
  { id: 'pz-bath', name: '화장실 출입', label: '화장실 문 앞 동선', x0: doorBath.from, x1: doorBath.to, z0: KEY.roomZ1 - 600, z1: KEY.roomZ1, draw: 'rect' },
  // 미닫이 유리 슬라이딩 경로 (칸막이 두께 안)
  { id: 'pz-slide-main', name: '중문 슬라이딩 경로', label: '중문 슬라이딩 경로', x0: slideMain.from, x1: slideMain.to, z0: KEY.roomZ1, z1: HZ, draw: 'slide' },
  { id: 'pz-slide-laundry', name: '다용도실 미닫이 경로', label: '다용도실 미닫이 경로', x0: slideLaundry.from, x1: slideLaundry.to, z0: KEY.laundryZ1, z1: KEY.roomZ0, draw: 'slide' },
  // 화장실 문 열림 (안쪽)
  (() => {
    const r = doorBath.to - doorBath.from;
    return { id: 'pz-bathdoor', name: '화장실 문 열림', label: '화장실 문 열림 반경', x0: doorBath.from, x1: doorBath.to, z0: HZ, z1: HZ + r, draw: 'arc' as const, cx: doorBath.hingeAt!, cz: HZ, r, a0: 90, a1: 180 };
  })(),
  // 현관문 (바깥 열림) — 실내 검사 대상 아님, 표시만
  { id: 'pz-entry', name: '현관 출입', label: '현관 출입 동선', x0: doorEntry.from, x1: doorEntry.to, z0: HZ1 - 600, z1: HZ1, draw: 'rect' },
];

/** 동선 검사용 핵심 지점 — 현관에서 각 지점까지 600mm 폭 통로가 있는지 본다 */
export const ROUTE_POINTS = {
  start: { name: '현관', x: W - 500, z: HZ1 - 300 },
  targets: [
    { id: 'r-laundry', name: '다용도실', x: 900, z: 720, severity: 'warn' as const },
    { id: 'r-bath', name: '화장실', x: (doorBath.from + doorBath.to) / 2, z: HZ + 300, severity: 'warn' as const },
    { id: 'r-wardrobe', name: '옷장 앞', x: KEY.laundryX1 + 500, z: KEY.roomZ0 + 850, severity: 'warn' as const },
    { id: 'r-window', name: '방 창문 앞', x: 300, z: KEY.roomZ1 - 775, severity: 'info' as const },
  ],
};

/** 에어컨 바람 직격 구역 (침대 머리 위치 검사) */
export const AIRCON_WIND_ZONE = { x0: 0, x1: 2300, z0: KEY.roomZ0, z1: KEY.roomZ0 + 1100 };

const winRoom = WALLS.find((w) => w.id === 'w-left')!.openings[0];
const winLaundry = WALLS.find((w) => w.id === 'w-back')!.openings[0];
/** 창문 가림 검사 대상 */
export const WINDOW_CHECKS = [
  { id: 'win-room', name: '방 창문', wall: 'left' as const, from: winRoom.from, to: winRoom.to, sill: winRoom.y0, depth: 450 },
  { id: 'win-laundry', name: '다용도실 창문', wall: 'back' as const, from: winLaundry.from, to: winLaundry.to, sill: winLaundry.y0, depth: 450 },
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
