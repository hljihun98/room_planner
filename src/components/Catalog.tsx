import { useState } from 'react';
import { CATEGORIES, type Category, type CatalogEntry } from '../data/catalog';
import { allCatalog, useItems, useStore } from '../lib/store';
import { itemPoly, polyAabb, rectsOverlap } from '../lib/geometry';
import { itemFromEntry } from '../lib/store';
import { KEY, PASSAGE_ZONES, ROOM, ROOM_CENTER, type Rect } from '../data/floorplan';

/** 방 안에서 가구·설비·동선 구역과 겹치지 않는 빈 자리를 찾는다 (벽에 붙는 자리 우선) */
function findSpot(entry: CatalogEntry, taken: Rect[]) {
  const plan = useStore.getState().plan;
  const avoid: Rect[] = [
    ...taken,
    ...plan.fixtures.filter((f) => f.floor).map((f) => ({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 })),
    ...plan.fixtures.flatMap((f) => f.clearances ?? []),
    ...PASSAGE_ZONES.filter((z) => z.draw === 'rect'),
  ];
  const zs: number[] = [];
  for (let z = KEY.roomZ0 + entry.d / 2; z <= KEY.roomZ1 - entry.d / 2; z += 50) zs.push(z);
  const xs: number[] = [];
  for (let x = entry.w / 2; x <= ROOM.width - entry.w / 2; x += 50) xs.push(x);
  for (const z of zs)
    for (const x of xs) {
      const bb = polyAabb(itemPoly(itemFromEntry(entry, x, z)));
      if (!avoid.some((t) => rectsOverlap(t, bb, 1))) return { x, z };
    }
  return ROOM_CENTER;
}

export function Catalog({ compact }: { compact?: boolean }) {
  const custom = useStore((s) => s.customCatalog);
  const items = useItems();
  const addItem = useStore((s) => s.addItem);
  const addCustom = useStore((s) => s.addCustomEntry);
  const removeCustom = useStore((s) => s.removeCustomEntry);
  const [cat, setCat] = useState<Category | '전체'>('전체');
  const [form, setForm] = useState({ name: '', w: '60', d: '40', h: '80' });

  const list = allCatalog(custom).filter((c) => cat === '전체' || c.category === cat);

  const add = (e: CatalogEntry) => {
    const taken = items.filter((i) => !i.flat).map((i) => polyAabb(itemPoly(i)));
    const p = e.flat ? ROOM_CENTER : findSpot(e, taken);
    addItem(e, p.x, p.z);
  };

  return (
    <div className={`catalog ${compact ? 'compact' : ''}`}>
      <div className="chips" role="tablist">
        {(['전체', ...CATEGORIES] as const).map((c) => (
          <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>

      {cat === '사용자 정의' && (
        <form
          className="custom-form"
          onSubmit={(ev) => {
            ev.preventDefault();
            const w = Math.round(Number(form.w) * 10);
            const d = Math.round(Number(form.d) * 10);
            const h = Math.round(Number(form.h) * 10);
            if (!(w > 0 && d > 0 && h > 0)) return;
            addCustom(form.name.trim(), w, d, h);
            setForm({ ...form, name: '' });
          }}
        >
          <input placeholder="이름 (예: 수납장)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="row3">
            <label>
              가로<input inputMode="decimal" value={form.w} onChange={(e) => setForm({ ...form, w: e.target.value })} />
            </label>
            <label>
              세로<input inputMode="decimal" value={form.d} onChange={(e) => setForm({ ...form, d: e.target.value })} />
            </label>
            <label>
              높이<input inputMode="decimal" value={form.h} onChange={(e) => setForm({ ...form, h: e.target.value })} />
            </label>
          </div>
          <button className="btn primary" type="submit">
            박스 가구 만들기 (cm)
          </button>
        </form>
      )}

      <div className="cat-grid">
        {list.map((e) => (
          <div
            key={e.id}
            className="cat-item"
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.setData('text/catalog', e.id);
              ev.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => add(e)}
            role="button"
            tabIndex={0}
            onKeyDown={(ev) => ev.key === 'Enter' && add(e)}
            title="클릭하면 방에 추가, 평면도로 끌어다 놓을 수도 있어요"
          >
            <Swatch e={e} />
            <div className="cat-text">
              <b>{e.name}</b>
              <small>
                {e.w / 10}×{e.d / 10}
                {e.h > 20 ? `×${e.h / 10}` : ''}
              </small>
            </div>
            {e.category === '사용자 정의' && (
              <button
                className="x"
                aria-label="삭제"
                onClick={(ev) => {
                  ev.stopPropagation();
                  removeCustom(e.id);
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 카탈로그 미니 평면 아이콘 */
function Swatch({ e }: { e: CatalogEntry }) {
  const s = 34 / Math.max(e.w, e.d);
  const w = Math.max(4, e.w * s);
  const d = Math.max(4, e.d * s);
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
      {e.round ? <ellipse cx="20" cy="20" rx={w / 2} ry={d / 2} fill={e.color} stroke="#0005" /> : <rect x={20 - w / 2} y={20 - d / 2} width={w} height={d} rx="1.5" fill={e.color} stroke="#0005" />}
      {e.isBed && <rect x={20 - w / 2 + 2} y={20 - d / 2 + 2} width={w - 4} height={Math.max(2, d * 0.17)} fill="#fff" stroke="#0003" />}
    </svg>
  );
}
