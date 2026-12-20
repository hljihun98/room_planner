import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { runChecks } from '../lib/checks';
import { Plan2D } from './Plan2D';
import type { Layout } from '../lib/types';

export function Compare({ onClose }: { onClose: () => void }) {
  const layouts = useStore((s) => s.layouts);
  const ids = useStore((s) => s.compareIds);
  const list = ids.map((id) => layouts.find((l) => l.id === id)).filter(Boolean) as Layout[];
  return (
    <div className="modal" role="dialog" aria-label="배치안 비교">
      <div className="modal-head">
        <b>배치안 비교</b>
        <button className="btn" onClick={onClose}>
          닫기
        </button>
      </div>
      <div className="compare-grid" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {list.map((l) => (
          <CompareCol key={l.id} layout={l} onPick={onClose} />
        ))}
      </div>
    </div>
  );
}

function CompareCol({ layout, onPick }: { layout: Layout; onPick: () => void }) {
  const plan = useStore((s) => s.plan);
  const switchLayout = useStore((s) => s.switchLayout);
  const check = useMemo(() => runChecks(plan, layout.items), [plan, layout.items]);
  const errs = check.warnings.filter((w) => w.level === 'error').length;
  const warns = check.warnings.filter((w) => w.level === 'warn').length;
  return (
    <div className="compare-col">
      <div className="compare-title">
        <b>{layout.name}</b>
        <button
          className="btn small"
          onClick={() => {
            switchLayout(layout.id);
            onPick();
          }}
        >
          이 안 편집
        </button>
      </div>
      <div className="compare-plan">
        <Plan2D check={check} readOnly itemsOverride={layout.items} />
      </div>
      <dl className="compare-stats">
        <dt>남은 바닥</dt>
        <dd>{check.area.free.toFixed(2)}㎡</dd>
        <dt>점유율</dt>
        <dd>{Math.round(check.area.ratio * 100)}%</dd>
        <dt>겹침 / 경고</dt>
        <dd>
          {errs} / {warns}
        </dd>
        <dt>최소 통로</dt>
        <dd>{(() => {
          const w = Math.min(...check.routes.filter((r) => r.reachable).map((r) => r.width));
          return w >= 5000 ? '여유' : `${Math.round(w / 10)}cm`;
        })()}</dd>
        <dt>가구</dt>
        <dd>{layout.items.map((i) => i.name).join(', ') || '없음'}</dd>
      </dl>
    </div>
  );
}
