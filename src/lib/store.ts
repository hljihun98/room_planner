import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { CATALOG, type CatalogEntry } from '../data/catalog';
import { DEFAULT_PLAN, ROOM_CENTER, FIXTURES, type Fixture, type FloorPlan } from '../data/floorplan';
import type { EditMode, Item, Layout, Tool, ViewTab } from './types';
import { normDeg } from './geometry';

export const uid = (p = 'i') => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export type FixtureOverride = Partial<Pick<Fixture, 'x0' | 'x1' | 'z0' | 'z1' | 'y0' | 'y1'>>;

export function applyOverrides(over: Record<string, FixtureOverride>): FloorPlan {
  return {
    ...DEFAULT_PLAN,
    fixtures: FIXTURES.map((f) => (over[f.id] ? { ...f, ...over[f.id] } : f)),
  };
}

export function itemFromEntry(e: CatalogEntry, x: number, z: number): Item {
  return {
    id: uid('it'),
    catalogId: e.id,
    name: e.name,
    category: e.category,
    model: e.model,
    w: e.w,
    d: e.d,
    h: e.h,
    x,
    z,
    rot: 0,
    color: e.color,
    material: e.material,
    clear: e.clear ? { ...e.clear } : undefined,
    flat: e.flat,
    round: e.round,
    bedFrame: e.bedFrame,
    isBed: e.isBed,
  };
}

const newLayout = (name: string, items: Item[] = []): Layout => ({
  id: uid('lay'),
  name,
  items,
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

const HISTORY_MAX = 100;

export interface AppState {
  // 저장되는 상태
  layouts: Layout[];
  currentId: string;
  fixtureOverrides: Record<string, FixtureOverride>;
  customCatalog: CatalogEntry[];
  snapGrid: boolean;
  snapWall: boolean;
  showClearances: boolean;
  showGaps: boolean;
  cutaway: boolean;

  // 세션 상태
  plan: FloorPlan;
  view: ViewTab;
  tool: Tool;
  mode: EditMode;
  selectedId: string | null;
  past: Item[][];
  future: Item[][];
  compareIds: string[];
  measure: { x: number; z: number }[];

  // 가구
  items: () => Item[];
  addItem: (e: CatalogEntry, x?: number, z?: number) => string;
  updateItem: (id: string, patch: Partial<Item>) => void;
  /** 되돌리기 지점 기록 (드래그 시작, 수치 입력 직전 등) */
  checkpoint: () => void;
  removeItem: (id: string) => void;
  duplicateItem: (id: string) => void;
  rotateItem: (id: string, delta: number) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;

  // 배치안
  createLayout: (name?: string) => void;
  duplicateLayout: (id: string) => void;
  renameLayout: (id: string, name: string) => void;
  deleteLayout: (id: string) => void;
  switchLayout: (id: string) => void;
  toggleCompare: (id: string) => void;

  // 구조 편집
  updateFixture: (id: string, patch: FixtureOverride) => void;
  resetFixtures: () => void;

  // 카탈로그
  addCustomEntry: (name: string, w: number, d: number, h: number) => void;
  removeCustomEntry: (id: string) => void;

  // 기타
  set: (p: Partial<AppState>) => void;
  importData: (json: unknown) => string | null;
  exportData: () => object;
}

const first = newLayout('배치안 1');

export const useStore = create<AppState>()(
  persist(
    (set, get) => {
      /** 현재 배치안의 items 를 교체 */
      const setItems = (fn: (items: Item[]) => Item[], record: boolean) => {
        const { layouts, currentId, past } = get();
        const lay = layouts.find((l) => l.id === currentId);
        if (!lay) return;
        const next = fn(lay.items);
        set({
          layouts: layouts.map((l) => (l.id === currentId ? { ...l, items: next, updatedAt: Date.now() } : l)),
          ...(record ? { past: [...past, lay.items].slice(-HISTORY_MAX), future: [] } : {}),
        });
      };

      return {
        layouts: [first],
        currentId: first.id,
        fixtureOverrides: {},
        customCatalog: [],
        snapGrid: true,
        snapWall: true,
        showClearances: true,
        showGaps: true,
        cutaway: false,

        plan: DEFAULT_PLAN,
        view: '2d',
        tool: 'select',
        mode: 'furniture',
        selectedId: null,
        past: [],
        future: [],
        compareIds: [],
        measure: [],

        items: () => get().layouts.find((l) => l.id === get().currentId)?.items ?? [],

        addItem: (e, x = ROOM_CENTER.x, z = ROOM_CENTER.z) => {
          const it = itemFromEntry(e, x, z);
          setItems((items) => [...items, it], true);
          set({ selectedId: it.id, mode: 'furniture' });
          return it.id;
        },
        updateItem: (id, patch) => setItems((items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)), false),
        checkpoint: () => {
          const lay = get().layouts.find((l) => l.id === get().currentId);
          if (!lay) return;
          set({ past: [...get().past, lay.items].slice(-HISTORY_MAX), future: [] });
        },
        removeItem: (id) => {
          setItems((items) => items.filter((i) => i.id !== id), true);
          if (get().selectedId === id) set({ selectedId: null });
        },
        duplicateItem: (id) => {
          const src = get()
            .items()
            .find((i) => i.id === id);
          if (!src) return;
          const copy = { ...src, id: uid('it'), x: src.x + 200, z: src.z + 200 };
          setItems((items) => [...items, copy], true);
          set({ selectedId: copy.id });
        },
        rotateItem: (id, delta) => setItems((items) => items.map((i) => (i.id === id ? { ...i, rot: normDeg(i.rot + delta) } : i)), true),
        undo: () => {
          const { past, future, layouts, currentId } = get();
          if (!past.length) return;
          const lay = layouts.find((l) => l.id === currentId)!;
          const prev = past[past.length - 1];
          set({
            past: past.slice(0, -1),
            future: [lay.items, ...future].slice(0, HISTORY_MAX),
            layouts: layouts.map((l) => (l.id === currentId ? { ...l, items: prev, updatedAt: Date.now() } : l)),
          });
        },
        redo: () => {
          const { past, future, layouts, currentId } = get();
          if (!future.length) return;
          const lay = layouts.find((l) => l.id === currentId)!;
          const next = future[0];
          set({
            future: future.slice(1),
            past: [...past, lay.items].slice(-HISTORY_MAX),
            layouts: layouts.map((l) => (l.id === currentId ? { ...l, items: next, updatedAt: Date.now() } : l)),
          });
        },
        select: (id) => set({ selectedId: id }),

        createLayout: (name) => {
          const l = newLayout(name ?? `배치안 ${get().layouts.length + 1}`);
          set({ layouts: [...get().layouts, l], currentId: l.id, past: [], future: [], selectedId: null });
        },
        duplicateLayout: (id) => {
          const src = get().layouts.find((l) => l.id === id);
          if (!src) return;
          const l = newLayout(`${src.name} 복사본`, src.items.map((i) => ({ ...i, id: uid('it') })));
          set({ layouts: [...get().layouts, l], currentId: l.id, past: [], future: [], selectedId: null });
        },
        renameLayout: (id, name) => set({ layouts: get().layouts.map((l) => (l.id === id ? { ...l, name, updatedAt: Date.now() } : l)) }),
        deleteLayout: (id) => {
          const rest = get().layouts.filter((l) => l.id !== id);
          if (!rest.length) rest.push(newLayout('배치안 1'));
          const currentId = get().currentId === id ? rest[0].id : get().currentId;
          set({ layouts: rest, currentId, past: [], future: [], selectedId: null, compareIds: get().compareIds.filter((c) => c !== id) });
        },
        switchLayout: (id) => set({ currentId: id, past: [], future: [], selectedId: null }),
        toggleCompare: (id) => {
          const c = get().compareIds;
          set({ compareIds: c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-3) });
        },

        updateFixture: (id, patch) => {
          const over = { ...get().fixtureOverrides, [id]: { ...get().fixtureOverrides[id], ...patch } };
          set({ fixtureOverrides: over, plan: applyOverrides(over) });
        },
        resetFixtures: () => set({ fixtureOverrides: {}, plan: applyOverrides({}) }),

        addCustomEntry: (name, w, d, h) => {
          const e: CatalogEntry = {
            id: uid('custom'),
            name: name || '사용자 가구',
            category: '사용자 정의',
            model: 'box',
            w,
            d,
            h,
            color: '#b9c4cf',
            material: 'matte',
          };
          set({ customCatalog: [...get().customCatalog, e] });
          get().addItem(e);
        },
        removeCustomEntry: (id) => set({ customCatalog: get().customCatalog.filter((c) => c.id !== id) }),

        set: (p) => set(p),

        exportData: () => {
          const s = get();
          return {
            app: 'room-planner',
            version: 1,
            exportedAt: new Date().toISOString(),
            layouts: s.layouts,
            currentId: s.currentId,
            fixtureOverrides: s.fixtureOverrides,
            customCatalog: s.customCatalog,
          };
        },
        importData: (json) => {
          const d = json as Partial<ReturnType<AppState['exportData']> & { layouts: Layout[]; currentId: string; fixtureOverrides: Record<string, FixtureOverride>; customCatalog: CatalogEntry[] }>;
          if (!d || typeof d !== 'object' || !Array.isArray(d.layouts) || !d.layouts.length) return '배치안 데이터를 찾을 수 없습니다.';
          for (const l of d.layouts) {
            if (!l.id || !Array.isArray(l.items)) return '배치안 형식이 올바르지 않습니다.';
          }
          const over = d.fixtureOverrides ?? {};
          set({
            layouts: d.layouts,
            currentId: d.layouts.some((l) => l.id === d.currentId) ? d.currentId! : d.layouts[0].id,
            fixtureOverrides: over,
            plan: applyOverrides(over),
            customCatalog: d.customCatalog ?? [],
            past: [],
            future: [],
            selectedId: null,
            compareIds: [],
          });
          return null;
        },
      };
    },
    {
      name: 'room-planner-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        layouts: s.layouts,
        currentId: s.currentId,
        fixtureOverrides: s.fixtureOverrides,
        customCatalog: s.customCatalog,
        snapGrid: s.snapGrid,
        snapWall: s.snapWall,
        showClearances: s.showClearances,
        showGaps: s.showGaps,
        cutaway: s.cutaway,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const layouts = Array.isArray(p.layouts) && p.layouts.length ? p.layouts : current.layouts;
        return {
          ...current,
          ...p,
          layouts,
          currentId: layouts.some((l) => l.id === p.currentId) ? p.currentId! : layouts[0].id,
          plan: applyOverrides(p.fixtureOverrides ?? {}),
        };
      },
    },
  ),
);

/** 현재 배치안 가구 목록 훅 */
export const useItems = () => useStore((s) => s.layouts.find((l) => l.id === s.currentId)?.items ?? EMPTY);
const EMPTY: Item[] = [];

export const allCatalog = (custom: CatalogEntry[]) => [...CATALOG, ...custom];
