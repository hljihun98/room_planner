import { useEffect, useState } from 'react';

/** mm 값을 cm 로 보여주고 입력받는 숫자 필드. 확정(Enter/blur) 시에만 onCommit */
export function CmField({ label, mm, onCommit, min = 1, max = 10000, step = 1, unit = 'cm', divisor = 10 }: { label: string; mm: number; onCommit: (mm: number) => void; min?: number; max?: number; step?: number; unit?: string; divisor?: number }) {
  const fmt = (v: number) => String(Math.round((v / divisor) * 10) / 10);
  const [text, setText] = useState(fmt(mm));
  useEffect(() => setText(fmt(mm)), [mm]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const n = Number(text);
    if (!Number.isFinite(n)) return setText(fmt(mm));
    const v = Math.round(Math.min(max, Math.max(min, n * divisor)));
    if (v !== mm) onCommit(v);
    else setText(fmt(mm));
  };
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-input">
        <input inputMode="decimal" value={text} step={step} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <em>{unit}</em>
      </div>
    </label>
  );
}

export function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} aria-pressed={on}>
      <i />
      {children}
    </button>
  );
}

export function download(name: string, data: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.appendChild(a);
  a.rel = 'noopener';
  a.click();
  // 다운로드가 시작되기 전에 지우면 파일명이 무시되는 브라우저가 있어 지연 정리
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(a.href);
  }, 4000);
}

export const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
