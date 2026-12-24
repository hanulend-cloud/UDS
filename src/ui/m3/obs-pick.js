// 관측면 클릭 규칙(순수, 2026-11-30 사용자: 관측면을 눌렀을 때만 관측면이 잡히고, 부품의 다른 면을 누르면 그 부품)
// pp = 가장 가까운 부품 교차 { part, face, t } | null, obsSet = '부품|면' 키, obsHit = 관측면 채움(가상 관측면 포함) 교차 { distance } | null
// 관측면 = 맞힌 가장 가까운 면이 관측면이거나, 관측면 채움이 그 부품보다 앞(가상 관측면이 떠 있음)일 때만
export function obsPickWins(pp, obsSet, obsHit) {
  if (pp && obsSet.has(`${pp.part}|${pp.face}`)) return true;
  if (!obsHit) return false;
  return !pp || obsHit.distance < pp.t;
}
// 관측면 선택 표시(순수, 2026-12-24 사용자: 골랐는지 3D 에서 안 보임) — 관측면 노드를 골랐거나 면을 고르는 중
export const obsSelected = (S) => S?.node === 'obs' || S?.pick === 'obs';
// 테두리 색·두께(px)·이름표. 선택 = 부품 선택과 같은 주황 — 색지도 색은 건드리지 않음
export const obsLook = (on) => (on ? { color: 0xffb020, inner: 3.2, outer: 5.5, label: '관측면 선택됨' } : { color: 0x2ee6ff, inner: 1.2, outer: 2.5, label: '관측면' });
