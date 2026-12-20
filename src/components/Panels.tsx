import { ROOM } from '../data/floorplan';
import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import type { CheckResult } from '../lib/checks';
import { download, stamp } from './ui';

const LEVEL_ICON = { error: '⛔', warn: '⚠️', info: 'ℹ️' } as const;

export function CheckPanel({ check }: { check: CheckResult }) {
  const select = useStore((s) => s.select);
  const { area } = check;
  const counts = { error: 0, warn: 0, info: 0 };
  check.warnings.forEach((w) => counts[w.level]++);
  return (
    <section className="panel">
      <h3>공간 검사</h3>
      <div className="stats">
        <div>
          <small>방 남은 바닥</small>
          <b>{area.free.toFixed(2)}㎡</b>
        </div>
        <div>
          <small>점유율</small>
          <b>{Math.round(area.ratio * 100)}%</b>
        </div>
        <div>
          <small>방 바닥 전체</small>
          <b>{area.total.toFixed(2)}㎡</b>
        </div>
      </div>
      <div className="meter" aria-label={`점유율 ${Math.round(area.ratio * 100)}%`}>
        <i style={{ width: `${Math.min(100, area.ratio * 100)}%`, background: area.ratio > 0.55 ? '#e5484d' : area.ratio > 0.4 ? '#f08c00' : '#2f9e6e' }} />
      </div>
      <ul className="routes">
        {check.routes.map((r) => (
          <li key={r.id} className={r.ok ? 'ok' : 'bad'}>
            <span>현관 → {r.name}</span>
            <b>{!r.reachable ? '막힘' : r.width >= 5000 ? '여유' : `${Math.round(r.width / 10)}cm`}</b>
          </li>
        ))}
      </ul>
      {check.warnings.length === 0 ? (
        <p className="ok-msg">✅ 겹침이나 동선 문제가 없습니다</p>
      ) : (
        <>
          <p className="count-line">
            {counts.error > 0 && <span className="error">겹침 {counts.error}</span>}
            {counts.warn > 0 && <span className="warn">경고 {counts.warn}</span>}
            {counts.info > 0 && <span className="info">안내 {counts.info}</span>}
          </p>
          <ul className="warn-list">
            {check.warnings.map((w) => (
              <li key={w.id} className={w.level} onClick={() => w.itemIds[0] && select(w.itemIds[0])}>
                <span aria-hidden>{LEVEL_ICON[w.level]}</span> {w.message}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function LayoutPanel({ onCompare }: { onCompare: () => void }) {
  const s = useStore();
  const [editing, setEditing] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(s.exportData(), null, 2)], { type: 'application/json' });
    download(`room-layouts-${stamp()}.json`, blob);
  };
  const importJson = async (f: File) => {
    try {
      const err = s.importData(JSON.parse(await f.text()));
      setMsg(err ?? '불러왔습니다');
    } catch {
      setMsg('JSON 파일을 읽을 수 없습니다');
    }
    setTimeout(() => setMsg(null), 3000);
  };

  return (
    <section className="panel">
      <h3>배치안</h3>
      <ul className="layouts">
        {s.layouts.map((l) => (
          <li key={l.id} className={l.id === s.currentId ? 'on' : ''}>
            <input type="checkbox" checked={s.compareIds.includes(l.id)} onChange={() => s.toggleCompare(l.id)} aria-label="비교에 포함" title="비교에 포함 (최대 3개)" />
            {editing === l.id ? (
              <input
                autoFocus
                className="rename"
                defaultValue={l.name}
                onBlur={(e) => {
                  s.renameLayout(l.id, e.target.value.trim() || l.name);
                  setEditing(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <button className="lay-name" onClick={() => s.switchLayout(l.id)} onDoubleClick={() => setEditing(l.id)}>
                {l.name}
                <small>가구 {l.items.length}개</small>
              </button>
            )}
            <button className="icon-btn" title="이름 바꾸기" onClick={() => setEditing(l.id)}>
              ✎
            </button>
            <button className="icon-btn" title="복제" onClick={() => s.duplicateLayout(l.id)}>
              ⧉
            </button>
            <button
              className="icon-btn"
              title="삭제"
              onClick={() => {
                if (confirm(`'${l.name}' 배치안을 삭제할까요?`)) s.deleteLayout(l.id);
              }}
            >
              🗑
            </button>
          </li>
        ))}
      </ul>
      <div className="btn-row">
        <button className="btn primary" onClick={() => s.createLayout()}>
          + 새 배치안
        </button>
        <button className="btn" disabled={s.compareIds.length < 2} onClick={onCompare} title="체크한 배치안 2~3개를 나란히 비교">
          비교 ({s.compareIds.length})
        </button>
      </div>
      <h4>내보내기</h4>
      <div className="btn-row wrap">
        <button className="btn" onClick={() => exportPlanPng()}>
          평면도 PNG
        </button>
        <button className="btn" onClick={exportJson}>
          JSON 저장
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          JSON 불러오기
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importJson(f);
            e.target.value = '';
          }}
        />
      </div>
      {msg && <p className="hint">{msg}</p>}
      <p className="hint">배치안은 이 브라우저에 자동 저장됩니다.</p>
    </section>
  );
}

/** 현재 2D 평면도를 PNG 로 저장 (방 전체가 보이도록 viewBox 고정) */
export async function exportPlanPng(svgId = 'plan-svg') {
  const src = document.getElementById(svgId) as SVGSVGElement | null;
  if (!src) {
    alert('2D 탭에서 내보낼 수 있어요');
    return;
  }
  const clone = src.cloneNode(true) as SVGSVGElement;
  const W = 1600;
  const vb = [-900, -900, ROOM.width + 1800, ROOM.depth + 1800];
  const H = Math.round((W * vb[3]) / vb[2]);
  clone.setAttribute('viewBox', vb.join(' '));
  clone.setAttribute('width', String(W));
  clone.setAttribute('height', String(H));
  const xml = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f7f6f3';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0);
  const s = useStore.getState();
  const name = s.layouts.find((l) => l.id === s.currentId)?.name ?? '평면도';
  ctx.fillStyle = '#333';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(name, 24, 44);
  // 일부 브라우저는 한글 파일명을 무시하므로 ASCII 파일명 사용 (배치안 이름은 이미지 안에 표기)
  const idx = s.layouts.findIndex((l) => l.id === s.currentId) + 1;
  c.toBlob((b) => b && download(`room-plan-${idx}-${stamp()}.png`, b), 'image/png');
}
