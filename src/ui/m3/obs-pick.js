// 관측면 클릭 규칙(순수, 2026-11-30 사용자: 관측면을 눌렀을 때만 관측면이 잡히고, 부품의 다른 면을 누르면 그 부품)
// pp = 가장 가까운 부품 교차 { part, face, t } | null, obsSet = '부품|면' 키, obsHit = 관측면 채움(가상 관측면 포함) 교차 { distance } | null
// 관측면 = 맞힌 가장 가까운 면이 관측면이거나, 관측면 채움이 그 부품보다 앞(가상 관측면이 떠 있음)일 때만
export function obsPickWins(pp, obsSet, obsHit) {
  if (pp && obsSet.has(`${pp.part}|${pp.face}`)) return true;
  if (!obsHit) return false;
  return !pp || obsHit.distance < pp.t;
}
