// 부품 ↔ 원본 STEP 솔리드 짝짓기(순수, 2026-12-14 3-2 원본 곡면 STEP 내보내기).
// 부품 메시(불러올 때 원본 솔리드를 삼각화)와 원본 솔리드는 외곽 상자·부피가 거의 같음 — 가장 가까운 쌍부터 하나씩(한 솔리드 = 한 부품).
// parts·solids = [{ volume, lo:[x,y,z], hi:[x,y,z] }] → 부품마다 솔리드 번호 | -1(짝 없음 = 삼각형으로)
// 허용: 상자 모서리 차이 ≤ max(0.1 mm, 대각선 1%) · 부피 차이 ≤ 2%(삼각화 오차 — 곡면이 많을수록 메시 부피가 조금 작음)
export function matchSolids(parts, solids, { volTol = 0.02, boxRel = 0.01, boxAbs = 0.1 } = {}) {
  const pairs = [];
  parts.forEach((p, i) => {
    if (!p) return;
    const diag = Math.hypot(...[0, 1, 2].map((k) => p.hi[k] - p.lo[k])), tol = Math.max(boxAbs, boxRel * diag);
    solids.forEach((s, j) => {
      const dBox = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(p.lo[k] - s.lo[k]), Math.abs(p.hi[k] - s.hi[k])]));
      const dVol = Math.abs(p.volume - s.volume) / Math.max(1e-9, Math.abs(s.volume));
      if (dBox <= tol && dVol <= volTol) pairs.push([dBox / tol + dVol / volTol, i, j]);
    });
  });
  pairs.sort((a, b) => a[0] - b[0]);
  const out = parts.map(() => -1), used = new Set();
  for (const [, i, j] of pairs) if (out[i] < 0 && !used.has(j)) { out[i] = j; used.add(j); }
  return out;
}
// 크기·위치 변경(xform) → 점 변환 p' = c + s·(p − c) + t (scaleMoveMesh 와 같음) — { scale:[sx,sy,sz], move:[tx,ty,tz] } 로. 배율이 모두 1이면 scale = null(정확한 평행 이동)
export function xformAffine(xf, c) {
  const s = xf?.scale ?? [1, 1, 1], t = xf?.offset ?? [0, 0, 0];
  const move = [0, 1, 2].map((k) => c[k] - s[k] * c[k] + t[k]);
  return { scale: s.every((v) => Math.abs(v - 1) < 1e-12) ? null : s, move };
}
// 메시 b 가 메시 a 를 평행 이동만 한 것인가(LED 배치 복사본 → 원본 LED 솔리드 + 이동) → [tx,ty,tz] | null. 정점 수·순서가 같아야 함
export function translationOf(a, b, tol = 1e-3) {
  const P = a?.positions, Q = b?.positions;
  if (!P || !Q || P.length !== Q.length || !P.length) return null;
  const t = [Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) if (Math.abs(Q[i + k] - P[i + k] - t[k]) > tol) return null;
  return t;
}
// 내보내기 결과 요약(완료 알림) — how = ['exact'|'xform'|'spline'|'mesh'], names = 부품 이름. 삼각형 근사 부품은 이름까지(원본 CAD 에서 고칠 곳)
export function stepHowNote(how, names = []) {
  const n = (k) => how.filter((h) => h === k).length, mesh = how.map((h, i) => (h === 'mesh' ? names[i] ?? `부품 ${i + 1}` : null)).filter(Boolean);
  const t = [n('exact') && `원본 곡면 ${n('exact')}`, n('xform') && `원본 + 이동·크기 ${n('xform')}`, n('spline') && `곡면 맞춤 ${n('spline')}`, mesh.length && `삼각형 근사 ${mesh.length}(${mesh.slice(0, 4).join(', ')}${mesh.length > 4 ? ' …' : ''})`].filter(Boolean);
  return t.join(' · ');
}
