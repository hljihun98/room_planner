import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../data/catalog';
import { DEFAULT_PLAN } from '../../data/floorplan';
import { runChecks, wallSnap } from '../checks';
import { itemFromEntry } from '../store';

const entry = (id: string) => CATALOG.find((c) => c.id === id)!;

describe('runChecks', () => {
  it('빈 방은 경고가 없다', () => {
    const r = runChecks(DEFAULT_PLAN, []);
    expect(r.warnings.filter((w) => w.level !== 'info')).toEqual([]);
    expect(r.routes.every((x) => x.ok)).toBe(true);
    // [실측] 방 3.25 × 2.95 ≈ 9.6㎡ 에서 옷장 0.48㎡ 제외
    expect(r.area.total).toBeGreaterThan(8.7);
    expect(r.area.total).toBeLessThan(9.6);
  });

  it('슈퍼싱글 침대를 옷장 앞에 두면 옷장 문 열림 공간 침범 경고', () => {
    const bed = itemFromEntry(entry('bed-ss'), 2400, 2700); // x 1850~2950, z 1700~3700 (옷장 앞 z1540~1990)
    const r = runChecks(DEFAULT_PLAN, [bed]);
    expect(r.warnings.some((w) => w.message.includes('옷장 문 열림 공간'))).toBe(true);
    expect(r.cautionIds.has(bed.id)).toBe(true);
    expect(r.conflictIds.has(bed.id)).toBe(false);
  });

  it('왼쪽 벽에 붙인 침대는 겹침 경고가 없다', () => {
    const bed = itemFromEntry(entry('bed-ss'), 550, 2800); // x 0~1100, z 1800~3800
    const r = runChecks(DEFAULT_PLAN, [bed]);
    expect(r.conflictIds.size).toBe(0);
  });

  it('가구끼리 겹치면 빨간 경고', () => {
    const a = itemFromEntry(entry('bed-ss'), 550, 3000);
    const b = itemFromEntry(entry('desk-1000'), 900, 3000);
    const r = runChecks(DEFAULT_PLAN, [a, b]);
    expect(r.conflictIds.has(a.id) && r.conflictIds.has(b.id)).toBe(true);
  });

  it('벽을 뚫으면 겹침 경고', () => {
    const bed = itemFromEntry(entry('bed-ss'), 300, 3000);
    expect(runChecks(DEFAULT_PLAN, [bed]).conflictIds.has(bed.id)).toBe(true);
  });

  it('통로 폭 600 미만이면 경고', () => {
    // 침대(왼쪽 벽) + 책장들로 방 가로를 막아 400mm 틈만 남긴다
    const bed = itemFromEntry(entry('bed-queen'), 750, 2900); // x 0~1500
    const shelf = { ...itemFromEntry(entry('drawer-3'), 0, 2900), w: 1300, d: 450 };
    shelf.x = 1500 + 400 + 650; // x 1900~3200
    const r = runChecks(DEFAULT_PLAN, [bed, shelf]);
    const w = r.warnings.find((x) => x.message.includes('통로 폭'));
    expect(w).toBeTruthy();
    expect(w!.message).toMatch(/40cm|35cm|45cm/);
  });

  it('침대 머리가 에어컨 아래면 안내', () => {
    const bed = itemFromEntry(entry('bed-ss'), 550, 2300); // 머리 z≈1550
    const r = runChecks(DEFAULT_PLAN, [bed]);
    expect(r.warnings.some((w) => w.message.includes('에어컨'))).toBe(true);
  });

  it('창문 앞 키 큰 가구는 가림 안내', () => {
    const shelf = { ...itemFromEntry(entry('bookshelf'), 150, 2950), rot: 90 };
    const r = runChecks(DEFAULT_PLAN, [shelf]);
    expect(r.warnings.some((w) => w.message.includes('방 창문'))).toBe(true);
  });
});

describe('wallSnap', () => {
  it('벽 근처 가구를 벽에 붙인다', () => {
    const bed = itemFromEntry(entry('bed-ss'), 620, 3000); // x0 = 70
    expect(wallSnap(DEFAULT_PLAN, bed).x).toBe(550);
  });
});
