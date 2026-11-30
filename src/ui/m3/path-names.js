// 광경로 이름표 자리(순수, 2026-11-30 사용자: 광경로 표시에 각 부품 이름) — 실제 광자 경로의 꺾인 점 pts 중
// 부품마다 그 부품 상자(min·max) 안에 처음 들어간 점의 번호. 앞 이름표 자리보다 뒤에서만 찾고, 없으면 상자 중심에 가장 가까운 점.
// (예전: 들어간 횟수가 부품 수와 다르면 이름표를 통째로 뺌 → 같은 부품을 두 번 지나는 경로에서 이름이 안 보였음)
export function nameIndices(pts, boxes) {
  if (!pts?.length) return [];
  const out = []; let from = 0;
  for (const b of boxes) {
    const tol = 1e-3 + 0.01 * Math.hypot(...b.max.map((v, k) => v - b.min[k]));
    const inside = (p) => p.every((v, k) => v >= b.min[k] - tol && v <= b.max[k] + tol);
    let i = pts.findIndex((p, k) => k >= from && inside(p));
    if (i < 0) {
      const c = b.min.map((v, k) => (v + b.max[k]) / 2);
      let best = Infinity;
      for (let k = from; k < pts.length; k++) { const d = Math.hypot(...pts[k].map((v, j) => v - c[j])); if (d < best) { best = d; i = k; } }
      if (i < 0) i = pts.length - 1;
    }
    out.push(i); from = i;
  }
  return out;
}
// 지나간 부품 [[이름, 점 번호]] + 반사한 부품 [[이름, 점 번호]] → 경로 순서(점 번호)대로 { names, at }. 반사 부품은 이름 뒤 '반사'(2026-11-30 사용자: 광경로에 각 부품 이름)
export function mergeNames(through, refl) {
  const all = [...through.map(([n, i], k) => ({ n, i, k })), ...refl.map(([n, i], k) => ({ n: `${n} 반사`, i, k: through.length + k }))];
  all.sort((a, b) => a.i - b.i || a.k - b.k);
  return { names: all.map((x) => x.n), at: all.map((x) => x.i) };
}
