import { BED_FRAME_LABEL, MATERIAL_LABEL, type BedFrame, type MaterialStyle } from '../data/catalog';
import { FIXTURES } from '../data/floorplan';
import { useItems, useStore } from '../lib/store';
import { normDeg } from '../lib/geometry';
import type { CheckResult } from '../lib/checks';
import type { Item } from '../lib/types';
import { CmField } from './ui';

const SWATCHES = ['#f3f1ec', '#e8e2d6', '#d9c7a8', '#c8a77e', '#8b6a4a', '#9aa3a0', '#7f8c9a', '#4a4f57', '#26282c', '#c9b79c', '#e3b7a0', '#b9c4cf'];

export function Inspector({ check, hideHead }: { check: CheckResult; hideHead?: boolean }) {
  const selectedId = useStore((s) => s.selectedId);
  const items = useItems();
  if (selectedId?.startsWith('fx:')) return <FixtureInspector id={selectedId.slice(3)} />;
  const it = items.find((i) => i.id === selectedId);
  if (!it) return null;
  return <ItemInspector it={it} check={check} hideHead={hideHead} />;
}

function ItemInspector({ it, check, hideHead }: { it: Item; check: CheckResult; hideHead?: boolean }) {
  const s = useStore();
  const patch = (p: Partial<Item>) => {
    s.checkpoint();
    s.updateItem(it.id, p);
  };
  const warns = check.warnings.filter((w) => w.itemIds.includes(it.id));

  return (
    <div className="inspector">
      <div className="insp-head" hidden={hideHead}>
        <input className="name-input" value={it.name} onFocus={() => s.checkpoint()} onChange={(e) => s.updateItem(it.id, { name: e.target.value })} aria-label="가구 이름" />
        <button className="icon-btn" onClick={() => s.select(null)} aria-label="선택 해제">
          ✕
        </button>
      </div>

      {warns.length > 0 && !hideHead && (
        <ul className="warn-list mini">
          {warns.map((w) => (
            <li key={w.id} className={w.level}>
              {w.message}
            </li>
          ))}
        </ul>
      )}

      <div className="grid3">
        <CmField label="가로" mm={it.w} onCommit={(v) => patch({ w: v })} />
        <CmField label="세로" mm={it.d} onCommit={(v) => patch({ d: v })} />
        <CmField label="높이" mm={it.h} onCommit={(v) => patch({ h: v })} />
      </div>
      <div className="grid3">
        <CmField label="X (중심)" mm={it.x} min={-2000} max={8000} onCommit={(v) => patch({ x: v })} />
        <CmField label="Z (중심)" mm={it.z} min={-2000} max={8000} onCommit={(v) => patch({ z: v })} />
        <CmField label="회전" mm={it.rot} divisor={1} unit="°" min={-720} max={720} onCommit={(v) => patch({ rot: normDeg(v) })} />
      </div>

      <div className="rot-row">
        <button className="btn" onClick={() => s.rotateItem(it.id, -90)}>
          ↺ 90°
        </button>
        <input
          type="range"
          min={0}
          max={359}
          value={it.rot}
          onPointerDown={() => s.checkpoint()}
          onChange={(e) => s.updateItem(it.id, { rot: Number(e.target.value) })}
          aria-label="자유 회전"
        />
        <button className="btn" onClick={() => s.rotateItem(it.id, 90)}>
          ↻ 90°
        </button>
      </div>

      <div className="field">
        <span>색상</span>
        <div className="swatches">
          {SWATCHES.map((c) => (
            <button key={c} className={`sw ${it.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => patch({ color: c })} aria-label={c} />
          ))}
          <input type="color" value={it.color} onChange={(e) => s.updateItem(it.id, { color: e.target.value })} onFocus={() => s.checkpoint()} aria-label="직접 선택" />
        </div>
      </div>

      <div className="grid2">
        <label className="field">
          <span>재질</span>
          <select value={it.material} onChange={(e) => patch({ material: e.target.value as MaterialStyle })}>
            {Object.entries(MATERIAL_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {it.model === 'bed' ? (
          <label className="field">
            <span>프레임</span>
            <select
              value={it.bedFrame ?? 'standard'}
              onChange={(e) => {
                const f = e.target.value as BedFrame;
                patch({ bedFrame: f, h: f === 'low' ? 300 : f === 'storage' ? 550 : 450 });
              }}
            >
              {Object.entries(BED_FRAME_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        ) : it.clear?.radius ? (
          <CmField label="사용 반경" mm={it.clear.radius} min={0} onCommit={(v) => patch({ clear: { ...it.clear, radius: v } })} />
        ) : (
          <CmField label="앞 사용 공간" mm={it.clear?.front ?? 0} min={0} onCommit={(v) => patch({ clear: { ...it.clear, front: v } })} />
        )}
      </div>

      {hideHead && (
        <label className="field">
          <span>이름</span>
          <div className="field-input">
            <input value={it.name} onFocus={() => s.checkpoint()} onChange={(e) => s.updateItem(it.id, { name: e.target.value })} />
          </div>
        </label>
      )}
      <div className="btn-row" hidden={hideHead}>
        <button className="btn" onClick={() => s.duplicateItem(it.id)}>
          복제
        </button>
        <button className="btn danger" onClick={() => s.removeItem(it.id)}>
          삭제
        </button>
      </div>
      <p className="hint desktop-only">평면도에서 끌어 이동 · 파란 손잡이로 자유 회전 (15° 단위, Shift 누르면 1°) · 단축키 R 회전, Del 삭제, Ctrl+D 복제</p>
    </div>
  );
}

function FixtureInspector({ id }: { id: string }) {
  const s = useStore();
  const f = s.plan.fixtures.find((x) => x.id === id);
  const orig = FIXTURES.find((x) => x.id === id);
  if (!f || !orig) return null;
  const set = (k: 'x0' | 'x1' | 'z0' | 'z1' | 'y0' | 'y1', v: number) => s.updateFixture(id, { [k]: v });
  return (
    <div className="inspector">
      <div className="insp-head">
        <b className="name-input">{f.name}</b>
        <button className="icon-btn" onClick={() => s.select(null)} aria-label="선택 해제">
          ✕
        </button>
      </div>
      <p className="hint">고정 설비 위치(mm). 실측값으로 고치면 저장되고, 영구 반영하려면 src/data/floorplan.ts 를 수정하세요.</p>
      <div className="grid2">
        <CmField label="x 시작" mm={f.x0} divisor={1} unit="mm" min={-200} onCommit={(v) => set('x0', v)} />
        <CmField label="x 끝" mm={f.x1} divisor={1} unit="mm" min={-200} onCommit={(v) => set('x1', v)} />
        <CmField label="z 시작" mm={f.z0} divisor={1} unit="mm" min={-200} onCommit={(v) => set('z0', v)} />
        <CmField label="z 끝" mm={f.z1} divisor={1} unit="mm" min={-200} onCommit={(v) => set('z1', v)} />
        <CmField label="y 아래" mm={f.y0} divisor={1} unit="mm" min={0} onCommit={(v) => set('y0', v)} />
        <CmField label="y 위" mm={f.y1} divisor={1} unit="mm" min={0} onCommit={(v) => set('y1', v)} />
      </div>
      {f.note && <p className="hint">{f.note}</p>}
      <div className="btn-row">
        <button className="btn" onClick={() => s.updateFixture(id, { x0: orig.x0, x1: orig.x1, z0: orig.z0, z1: orig.z1, y0: orig.y0, y1: orig.y1 })}>
          원래 값으로
        </button>
      </div>
    </div>
  );
}
