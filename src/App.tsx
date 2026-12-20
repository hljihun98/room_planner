import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Plan2D } from './components/Plan2D';
import { Catalog } from './components/Catalog';
import { Inspector } from './components/Inspector';
import { CheckPanel, LayoutPanel } from './components/Panels';
import { Compare } from './components/Compare';
import { Toggle } from './components/ui';
import { useItems, useStore } from './lib/store';
import { runChecks } from './lib/checks';
import type { ViewTab } from './lib/types';

const View3D = lazy(() => import('./components/View3D'));

const TABS: { id: ViewTab; label: string }[] = [
  { id: '2d', label: '2D 평면도' },
  { id: '3d', label: '3D' },
  { id: 'fp', label: '1인칭' },
];

function useIsDesktop() {
  const q = '(min-width: 960px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

export default function App() {
  const s = useStore();
  const items = useItems();
  const check = useMemo(() => runChecks(s.plan, items), [s.plan, items]);
  const desktop = useIsDesktop();
  const [sheet, setSheet] = useState<'catalog' | 'check' | 'layouts' | null>(null);
  const [comparing, setComparing] = useState(false);
  const [detail, setDetail] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const fpMobile = !desktop && s.view === 'fp';

  // 키보드 단축키
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return;
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (st.view === 'fp') {
        return; // 1인칭에서는 WASD 이동 우선
      } else if (mod && e.key.toLowerCase() === 'd' && st.selectedId && !st.selectedId.startsWith('fx:')) {
        e.preventDefault();
        st.duplicateItem(st.selectedId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && st.selectedId && !st.selectedId.startsWith('fx:')) {
        st.removeItem(st.selectedId);
      } else if (e.key.toLowerCase() === 'r' && st.selectedId && !st.selectedId.startsWith('fx:')) {
        st.rotateItem(st.selectedId, e.shiftKey ? -90 : 90);
      } else if (e.key === 'Escape') {
        st.select(null);
        st.set({ tool: 'select', measure: [] });
      } else if (e.key.toLowerCase() === 'm') {
        st.set({ tool: st.tool === 'measure' ? 'select' : 'measure', measure: [] });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selected = s.selectedId !== null;
  const errCount = check.warnings.filter((w) => w.level !== 'info').length;
  const layoutName = s.layouts.find((l) => l.id === s.currentId)?.name;

  const toggles = (
    <>
      {s.view === '2d' && (
        <>
          <Toggle on={s.snapGrid} onChange={(v) => s.set({ snapGrid: v })}>
            격자 스냅
          </Toggle>
          <Toggle on={s.snapWall} onChange={(v) => s.set({ snapWall: v })}>
            벽 스냅
          </Toggle>
          <Toggle on={s.showClearances} onChange={(v) => s.set({ showClearances: v })}>
            사용공간
          </Toggle>
          <Toggle on={s.showGaps} onChange={(v) => s.set({ showGaps: v })}>
            간격
          </Toggle>
        </>
      )}
      {s.view === '3d' && (
        <>
          <Toggle on={s.cutaway} onChange={(v) => s.set({ cutaway: v })}>
            벽 낮추기
          </Toggle>
          <Toggle on={s.snapGrid} onChange={(v) => s.set({ snapGrid: v })}>
            격자 스냅
          </Toggle>
        </>
      )}
      {s.view !== 'fp' && (
        <Toggle
          on={s.mode === 'structure'}
          onChange={(v) => {
            s.set({ mode: v ? 'structure' : 'furniture' });
            s.select(null);
          }}
        >
          구조 편집
        </Toggle>
      )}
      {s.mode === 'structure' && Object.keys(s.fixtureOverrides).length > 0 && (
        <button className="tool-btn" onClick={() => confirm('고정 설비 위치를 floorplan.ts 기본값으로 되돌릴까요?') && s.resetFixtures()}>
          구조 초기화
        </button>
      )}
    </>
  );

  const toolbar = (
    <div className="toolbar">
      <button className="icon-btn" onClick={s.undo} disabled={!s.past.length} title="실행 취소 (Ctrl+Z)" aria-label="실행 취소">
        ↶
      </button>
      <button className="icon-btn" onClick={s.redo} disabled={!s.future.length} title="다시 실행 (Ctrl+Shift+Z)" aria-label="다시 실행">
        ↷
      </button>
      {s.view === '2d' && (
        <>
          <span className="sep" />
          <button className={`tool-btn ${s.tool === 'measure' ? 'on' : ''}`} onClick={() => s.set({ tool: s.tool === 'measure' ? 'select' : 'measure', measure: [] })} title="두 점을 클릭해 거리 측정 (M)">
            📏 측정
          </button>
        </>
      )}
      <span className="sep" />
      {desktop ? (
        toggles
      ) : (
        <>
          {s.mode === 'structure' && <span className="mode-pill">구조 편집 중</span>}
          <button className={`tool-btn ${settingsOpen ? 'on-soft' : ''}`} onClick={() => setSettingsOpen(!settingsOpen)} aria-expanded={settingsOpen}>
            ⚙︎ 보기 설정
          </button>
        </>
      )}
      {!desktop && settingsOpen && (
        <>
          <div className="popover-backdrop" onClick={() => setSettingsOpen(false)} />
          <div className="popover" role="dialog" aria-label="보기 설정">
            {toggles}
          </div>
        </>
      )}
    </div>
  );

  const view = (
    <div className="view">
      {s.view === '2d' ? (
        <Plan2D check={check} svgId="plan-svg" />
      ) : (
        <Suspense fallback={<div className="loading">3D 불러오는 중…</div>}>
          <View3D check={check} firstPerson={s.view === 'fp'} />
        </Suspense>
      )}
      {s.mode === 'structure' && <div className="banner">구조 편집 모드 · 고정 설비를 끌어 옮기거나 수치를 고칠 수 있어요 (가구는 잠금)</div>}
      {s.tool === 'measure' && s.view === '2d' && <div className="banner measure">측정: 두 점을 차례로 클릭하세요 {s.measure.length === 2 ? '· 다시 클릭하면 새로 측정' : ''}</div>}
      {!desktop && !fpMobile && (
        <button className={`status-chip ${errCount ? 'bad' : 'good'}`} onClick={() => setSheet(sheet === 'check' ? null : 'check')}>
          {errCount ? `⚠️ ${errCount}` : '✅'} · 남은 {check.area.free.toFixed(1)}㎡
        </button>
      )}
    </div>
  );

  return (
    <div className={`app ${desktop ? 'desktop' : 'mobile'} ${fpMobile ? 'fp-full' : ''}`}>
      <header className="top">
        <div className="brand">
          <b>원룸 배치</b>
          {desktop && <small>{layoutName}</small>}
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={s.view === t.id} className={s.view === t.id ? 'on' : ''} onClick={() => s.set({ view: t.id, tool: 'select', measure: [] })}>
              {t.label}
            </button>
          ))}
        </nav>
        {!desktop && (
          <button className="icon-btn" onClick={() => setSheet(sheet === 'layouts' ? null : 'layouts')} aria-label="배치안">
            ☰
          </button>
        )}
      </header>

      {desktop ? (
        <div className="cols">
          <aside className="left">
            <h3>가구 카탈로그</h3>
            <Catalog />
          </aside>
          <main className="center">
            {toolbar}
            {view}
          </main>
          <aside className="right">
            {selected && <Inspector check={check} />}
            <CheckPanel check={check} />
            <LayoutPanel onCompare={() => setComparing(true)} />
          </aside>
        </div>
      ) : (
        <>
          <main className="center">
            {!fpMobile && toolbar}
            {view}
          </main>
          {!fpMobile && (
            <div className={`sheet ${selected ? 'inspect' : sheet ?? 'closed'} ${selected && detail ? 'expanded' : ''}`}>
              {selected ? (
                <>
                  <QuickBar check={check} detail={detail} onDetail={() => setDetail(!detail)} />
                  {detail && <Inspector check={check} hideHead />}
                </>
              ) : (
                <>
                  <div className="sheet-tabs">
                    <button className={sheet === 'catalog' ? 'on' : ''} onClick={() => setSheet(sheet === 'catalog' ? null : 'catalog')}>
                      🛋 가구 추가
                    </button>
                    <button className={sheet === 'check' ? 'on' : ''} onClick={() => setSheet(sheet === 'check' ? null : 'check')}>
                      검사 {errCount ? `(${errCount})` : ''}
                    </button>
                    <button className={sheet === 'layouts' ? 'on' : ''} onClick={() => setSheet(sheet === 'layouts' ? null : 'layouts')}>
                      배치안
                    </button>
                  </div>
                  {sheet === 'catalog' && <Catalog compact />}
                  {sheet === 'check' && <CheckPanel check={check} />}
                  {sheet === 'layouts' && <LayoutPanel onCompare={() => setComparing(true)} />}
                </>
              )}
            </div>
          )}
        </>
      )}
      {comparing && <Compare onClose={() => setComparing(false)} />}
    </div>
  );
}

/** 모바일: 선택한 가구의 한 줄 요약 + 자주 쓰는 동작 */
function QuickBar({ check, detail, onDetail }: { check: ReturnType<typeof runChecks>; detail: boolean; onDetail: () => void }) {
  const s = useStore();
  const items = useItems();
  const sel = s.selectedId;
  if (sel?.startsWith('fx:')) {
    return (
      <div className="quickbar">
        <b className="qb-name">{s.plan.fixtures.find((f) => `fx:${f.id}` === sel)?.name}</b>
        <button className="qb-btn" onClick={onDetail}>
          {detail ? '접기 ▾' : '수치 ▴'}
        </button>
        <button className="qb-btn" onClick={() => s.select(null)} aria-label="선택 해제">
          ✕
        </button>
      </div>
    );
  }
  const it = items.find((i) => i.id === sel);
  if (!it) return null;
  const warns = check.warnings.filter((w) => w.itemIds.includes(it.id));
  const worst = warns.find((w) => w.level === 'error') ?? warns.find((w) => w.level === 'warn') ?? warns[0];
  return (
    <div className="quickbar-wrap">
      <div className="quickbar">
        <div className="qb-name">
          <b>{it.name}</b>
          <small>
            {Math.round(it.w / 10)}×{Math.round(it.d / 10)}×{Math.round(it.h / 10)}cm · {it.rot}°
          </small>
        </div>
        <button className="qb-btn" onClick={() => s.rotateItem(it.id, 90)} aria-label="90도 회전">
          ↻
        </button>
        <button className="qb-btn" onClick={() => s.duplicateItem(it.id)} aria-label="복제">
          ⧉
        </button>
        <button className="qb-btn danger" onClick={() => s.removeItem(it.id)} aria-label="삭제">
          🗑
        </button>
        <button className="qb-btn wide" onClick={onDetail} aria-expanded={detail}>
          {detail ? '접기' : '편집'}
        </button>
        <button className="qb-btn" onClick={() => s.select(null)} aria-label="선택 해제">
          ✕
        </button>
      </div>
      {worst && <p className={`qb-warn ${worst.level}`}>{worst.message}{warns.length > 1 ? ` 외 ${warns.length - 1}건` : ''}</p>}
    </div>
  );
}
