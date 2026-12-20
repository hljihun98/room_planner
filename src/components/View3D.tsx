import type { CheckResult } from '../lib/checks';
export default function View3D(_: { check: CheckResult; firstPerson: boolean }) {
  return <div className="loading">3D 준비 중</div>;
}
