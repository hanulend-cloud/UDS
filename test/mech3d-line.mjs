// 라인 인식(V3D-5): node test/mech3d-line.mjs
import { recognizeLine, obsDirection, lineFromData, lightData, widthDirection, ledRowAxis } from '../src/engine/mech3d/line.js';
import { topFaceMesh, cylinderSideMesh, rectTris, annulusTris, rng, ok, done } from './mech3d-util.mjs';

const faces = [{ part: 0, face: 1 }];
// s 방향(어느 끝이 시작인지)·w 부호는 인식 결과에 따라 정해지므로, 첫 점으로 방향을 정해 나머지를 같은 방향으로 판정(열린 경로용)
function checkPoints(L, pts, label) {
  const sw = pts.map(([x, y]) => L.toSW(...L.to2D([x, y, 2])));
  const flipS = Math.abs(sw[0][0] - pts[0][2]) > Math.abs(L.length - sw[0][0] - pts[0][2]);
  const k = pts.findIndex((p) => p[3] !== 0), flipW = sw[k][1] * pts[k][3] < 0;
  let e = 0;
  sw.forEach(([s, w], i) => { e = Math.max(e, Math.abs((flipS ? L.length - s : s) - pts[i][2]), Math.abs((flipW ? -w : w) - pts[i][3])); });
  ok(e <= 0.2, `${label}: (s,w) 최대 오차 ${e.toFixed(3)}mm (≤0.2)`);
}

{   // 직선 띠 100×6
  const parts = [topFaceMesh(rectTris(0, 0, 100, 6))];
  const d = obsDirection(parts, faces);
  ok(Math.abs(d[2] - 1) < 1e-9, `관측 방향 = 면 법선 ${d.map((v) => v.toFixed(3))}`);
  const L = recognizeLine(parts, faces, d);
  ok(L.kind === 'line' && !L.closed && Math.abs(L.length - 100) <= 0.2 && Math.abs(L.width - 6) <= 0.2, `직선: ${L.kind}, 길이 ${L.length.toFixed(3)}, 폭 ${L.width.toFixed(3)}`);
  checkPoints(L, [[5, 3, 5, 0], [37, 4.5, 37, 1.5], [95, 1.5, 95, -1.5], [50, 3, 50, 0]], 'V3D-5 직선');
  const back = lineFromData(JSON.parse(JSON.stringify(L.data)));
  const a = L.toSW(...L.to2D([37, 4.5, 2])), b = back.toSW(...back.to2D([37, 4.5, 2]));
  ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, '직렬화 왕복(Worker 전달) 동일');
  const [x, y] = L.fromSW(37, 1.5), sw = L.toSW(x, y);
  ok(Math.abs(sw[0] - 37) < 1e-9 && Math.abs(sw[1] - 1.5) < 1e-9, 'fromSW ↔ toSW 역관계');
}
{   // 원형 링 R40, 폭 6
  const parts = [topFaceMesh(annulusTris(0, 0, 37, 43))];
  const L = recognizeLine(parts, faces, [0, 0, 1]);
  ok(L.kind === 'circle' && L.closed && Math.abs(L.length - 2 * Math.PI * 40) <= 0.2 && Math.abs(L.width - 6) <= 0.2, `원: ${L.kind}, 둘레 ${L.length.toFixed(3)} (해석 ${(2 * Math.PI * 40).toFixed(3)}), 폭 ${L.width.toFixed(3)}`);
  const s1 = L.toSW(...L.to2D([40, 0, 2]))[0], s2 = L.toSW(...L.to2D([40 * Math.cos(1), 40 * Math.sin(1), 2]))[0];
  const ds = Math.abs(((s2 - s1) % L.length + L.length) % L.length), want = 40;   // 1 rad 호 = 40mm (방향에 따라 L−40)
  ok(Math.min(Math.abs(ds - want), Math.abs(L.length - ds - want)) <= 0.2, `V3D-5 원: 1rad 호 길이 ${Math.min(ds, L.length - ds).toFixed(3)} (해석 40)`);
  const w = Math.abs(L.toSW(...L.to2D([0, 42, 2]))[1]);
  ok(Math.abs(w - 2) <= 0.2, `V3D-5 원: 폭 방향 |w| ${w.toFixed(3)} (해석 2)`);
  const sx = L.toSW(...L.to2D([40, 0, 2]))[0], sy = L.toSW(...L.to2D([0, 40, 2]))[0];
  const dx = widthDirection(L, sx, [0, 0, 1]), dy = widthDirection(L, sy, [0, 0, 1]), dp = Math.abs(dx[0] * dy[0] + dx[1] * dy[1] + dx[2] * dy[2]);
  ok(dp < 0.02 && Math.abs(Math.hypot(...dx) - 1) < 1e-9 && Math.abs(Math.hypot(...dy) - 1) < 1e-9,
    `링 로컬 폭 방향: 0° ${dx.map((v) => v.toFixed(2))} · 90° ${dy.map((v) => v.toFixed(2))} (X·Y 방향이 함께 회전)`);
}
{   // 링 바깥 원통 측면: 법선 평균은 0이지만 전체 원주를 펼쳐 인식
  const parts = [cylinderSideMesh(40, 6)], d = obsDirection(parts, faces), L = recognizeLine(parts, faces, d);
  const a = L.toSW(...L.to2D([40, 0, 0]))[0], b = L.toSW(...L.to2D([0, 40, 2]))[0], ds = ((b - a) % L.length + L.length) % L.length;
  const back = lineFromData(JSON.parse(JSON.stringify(L.data))), n = back.normalAt([-40, 0, 0]);
  ok(Math.hypot(...d) < 1e-6 && L.data.surface === 'cylinder' && L.closed && Math.abs(L.length - 80 * Math.PI) < 0.1 && Math.abs(L.width - 6) < 0.01, '원통 측면 전체: 둘레 ' + L.length.toFixed(3) + ' · 높이 ' + L.width.toFixed(3));
  const mp = back.mapSW(back.length / 4, 0);
  ok(Math.min(Math.abs(ds - 20 * Math.PI), Math.abs(L.length - ds - 20 * Math.PI)) < 0.1 && Math.abs(n[0] + 1) < 1e-6, '원통 펼침·직렬화: 90° 호와 뒷면 지역 법선');
  ok(Math.abs(mp[0]) < 1e-6 && Math.abs(mp[1] - 40) < 1e-6, '원통 2D 표시 방향: s=0 오른쪽 · 1/4 둘레 위쪽(+Y)');
}
    // 반경 3 의 1/4 원호 → x=57 (y≥6). 길이 = 54 + 1.5π + 40 = 98.712 (직각 꺾음 100 이 아님 — 폭 중심을 지키는 실제 중심선)
{   // ㄱ자 띠: 가로 0..60×0..6 + 세로 54..60×6..46. 중심선 = 중앙축(medial axis): y=3 (x≤54) → 안쪽 모서리 (54,6) 둘레
  const parts = [topFaceMesh([...rectTris(0, 0, 60, 6), ...rectTris(54, 6, 60, 46)])];
  const L = recognizeLine(parts, faces, [0, 0, 1]), arc = 54 + 1.5 * Math.PI;
  ok(L.kind === 'path' && !L.closed && Math.abs(L.length - (arc + 40)) <= 0.3, `ㄱ자: ${L.kind}, 길이 ${L.length.toFixed(3)} (중앙축 ${(arc + 40).toFixed(3)})`);
  checkPoints(L, [[20, 3, 20, 0], [40, 4, 40, 1], [57, 30, arc + 24, 0], [56, 40, arc + 34, 1]], 'V3D-5 ㄱ자(모서리 ±6mm 밖)');
}
// ---- 견고성(리뷰 C1–C3, I1–I4, M1, M5) ----
const rot = (tris, a) => tris.map((tr) => tr.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]));
// 중심선 c(t), 법선 nrm(t), 왼쪽/오른쪽 반폭 hl(t)/hr(t) 인 띠 삼각형
function strip(N, c, nrm, hl, hr) {
  const P = (k) => { const t = k / N, [x, y] = c(t), [nx, ny] = nrm(t); return [[x + hl(t) * nx, y + hl(t) * ny], [x - hr(t) * nx, y - hr(t) * ny]]; };
  const tris = []; for (let k = 0; k < N; k++) { const [a1, a2] = P(k), [b1, b2] = P(k + 1); tris.push([a1, a2, b2], [a1, b2, b1]); }
  return tris;
}
const recog = (tris) => recognizeLine([topFaceMesh(tris)], faces, [0, 0, 1]);
const maxDev = (L, f, keep = () => true) => { let m = 0; for (let k = 0; k <= 2000; k++) { const [x, y] = L.fromSW((L.length * k) / 2000, 0); if (keep(x, y)) m = Math.max(m, Math.abs(f(x, y))); } return m; };
for (const deg of [10, 30, 60]) {   // C1: 회전한 직선 띠
  const a = (deg * Math.PI) / 180, L = recog(rot(rectTris(0, -3, 100, 3), a));
  ok(L.kind === 'line' && !L.closed && Math.abs(L.length - 100) <= 0.2 && Math.abs(L.width - 6) <= 0.05, `직선 ${deg}°: ${L.kind}, closed=${L.closed}, 길이 ${L.length.toFixed(3)}, 폭 ${L.width.toFixed(3)} (6±0.05)`);
  const R = (x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  checkPoints(L, [[...R(5, 0), 5, 0], [...R(37, 1.5), 37, 1.5], [...R(95, -1.5), 95, -1.5], [...R(50, 0), 50, 0]], `V3D-5 직선 ${deg}°`);
}
for (const deg of [30, 90, 120, 180]) {   // C1/C2: 열린 호 R30 폭 6
  const A = (deg * Math.PI) / 180, L = recog(strip(360, (t) => [30 * Math.cos(A * t), 30 * Math.sin(A * t)], (t) => [Math.cos(A * t), Math.sin(A * t)], () => 3, () => 3));
  ok(!L.closed && Math.abs(L.length - 30 * A) <= 0.2, `호 ${deg}°: ${L.kind}, closed=${L.closed}, 길이 ${L.length.toFixed(3)} (해석 ${(30 * A).toFixed(3)})`);
  const P = (r, th) => [r * Math.cos(th), r * Math.sin(th)];
  checkPoints(L, [[...P(31.5, A / 4), 7.5 * A, -1.5], [...P(30, A / 2), 15 * A, 0], [...P(28.5, (3 * A) / 4), 22.5 * A, 1.5]], `V3D-5 호 ${deg}°`);
}
{   // C3/I1: 대칭 테이퍼 4→10
  const L = recog(strip(200, (t) => [100 * t, 0], () => [0, 1], (t) => 2 + 3 * t, (t) => 2 + 3 * t));
  const d = maxDev(L, (x, y) => y);
  ok(!L.closed && Math.abs(L.length - 100) <= 0.3 && d <= 0.1, `테이퍼 4→10: ${L.kind}, 길이 ${L.length.toFixed(3)}, 중심선 최대 편차 ${d.toFixed(3)} (≤0.1)`);
}
{   // C3: 폭이 다른 ㄱ자(가로 6, 세로 10) — 모서리에서 먼 곳은 각 팔의 중심선
  const L = recog([...rectTris(0, 0, 60, 6), ...rectTris(50, 6, 60, 46)]);
  const d1 = maxDev(L, (x, y) => y - 3, (x) => x < 40), d2 = maxDev(L, (x) => x - 55, (x, y) => y > 16);
  ok(!L.closed && d1 <= 0.2 && d2 <= 0.2, `ㄱ자 6/10: 가로 팔 편차 ${d1.toFixed(3)}, 세로 팔 편차 ${d2.toFixed(3)} (≤0.2)`);
}
{   // M5: 한쪽 혹(10×6)
  const L = recog([...rectTris(0, -3, 100, 3), ...rectTris(45, 3, 55, 9)]);
  const d = maxDev(L, (x, y) => y, (x) => x < 40 || x > 60);
  let mono = true, prev = null, sg = 0;
  for (let k = 0; k <= 2000; k++) { const x = L.fromSW((L.length * k) / 2000, 0)[0]; if (prev !== null && Math.abs(x - prev) > 1e-9) { const s = Math.sign(x - prev); if (sg && s !== sg) mono = false; sg = s; } prev = x; }
  ok(!L.closed && d <= 0.05 && mono && Math.abs(L.length - 100) <= 1, `혹: 혹 밖 편차 ${d.toFixed(3)} (≤0.05), 단조=${mono}, 길이 ${L.length.toFixed(3)} (100±1)`);
}
{   // I2: 떨어진 면(2026-12-22 사용자: 끊어진 관측면도 확인) — 전에는 오류. 이제 틈을 메워 중심선만 찾고, 판정 마스크는 원래 면 그대로(틈 = 판정에서 빠짐)
  const inM = (L, x, y) => { const R = L.data.raster, i = Math.floor((x - R.x0) / R.cell), j = Math.floor((y - R.y0) / R.cell); return !!R.mask[j * R.nx + i]; };
  // 한 줄로 늘어선 조각 3개(틈 5 mm) → 길이 100 · 폭 6 인 하나의 라인, 틈은 마스크 밖
  const A = recog([...rectTris(0, 0, 30, 6), ...rectTris(35, 0, 65, 6), ...rectTris(70, 0, 100, 6)]);
  ok(!A.closed && Math.abs(A.length - 100) <= 1 && Math.abs(A.width - 6) <= 0.3 && A.data.pieces === 3, `한 줄 조각 3개 → 라인 길이 ${A.length.toFixed(1)} · 폭 ${A.width.toFixed(2)} · 조각 ${A.data.pieces}`);
  ok(!inM(A, 32.5, 3) && !inM(A, 67.5, 3) && inM(A, 15, 3) && inM(A, 50, 3) && inM(A, 85, 3), '틈(30~35, 65~70)은 판정 마스크 밖 · 조각은 안');
  // 나란한 두 띠(틈 14 mm) → 오류 없이 하나로(두 띠를 덮는 폭), 틈은 마스크 밖
  const B = recog([...rectTris(0, 0, 50, 6), ...rectTris(0, 20, 50, 26)]);
  ok(B.data.pieces === 2 && B.width > 20 && !inM(B, 25, 13) && inM(B, 25, 3) && inM(B, 25, 23), `나란한 두 띠 → 하나의 관측면(폭 ${B.width.toFixed(1)}) · 틈은 판정 밖`);
  // 이어진 면은 그대로(조각 1)
  ok(recog(rectTris(0, 0, 100, 6)).data.pieces == null, '이어진 면 = 조각 표시 없음(지금과 같음)');
}
{   // I4: 300×300 판 → 5 s 안에 판(plate)으로 인식(2026-11-30 사용자: 넓은 판도 관측면으로 — 전에는 거부)
  const t0 = performance.now(); let L = null, msg = '';
  try { L = recog(rectTris(0, 0, 300, 300)); } catch (e) { msg = e.message; }
  const dt = (performance.now() - t0) / 1000;
  ok(L && L.data.plate && L.kind === 'line' && Math.abs(L.length - 300) < 1 && Math.abs(L.width - 300) < 1 && dt <= 5, `300×300 판 → 판 ${dt.toFixed(2)}s: ${L ? `길이 ${L.length.toFixed(1)} × 폭 ${L.width.toFixed(1)}` : msg}`);
}
{   // 넓은 판(2026-11-30 사용자) — 길이 방향 = LED 가 늘어선 방향(hint), 없으면 판의 긴 쪽. 면 안 점의 (s,w) 가 판 좌표와 맞음
  const plate = [topFaceMesh(rectTris(0, 0, 80, 100))];
  const a = recognizeLine(plate, faces, [0, 0, 1]);
  ok(a.data.plate && Math.abs(a.length - 100) < 0.5 && Math.abs(a.width - 80) < 0.5 && Math.abs(Math.abs(a.tangentAt(0)[1]) - 1) < 1e-6, `힌트 없음: 긴 쪽(y) = 길이 ${a.length.toFixed(1)} × 폭 ${a.width.toFixed(1)}`);
  const b = recognizeLine(plate, faces, [0, 0, 1], { axis: [1, 0.02, 0] });
  ok(b.data.plate && Math.abs(b.length - 80) < 0.5 && Math.abs(b.width - 100) < 0.5 && Math.abs(Math.abs(b.tangentAt(0)[0]) - 1) < 1e-6, `LED 방향 x: 길이 ${b.length.toFixed(1)} × 폭 ${b.width.toFixed(1)} (축에 맞춰 반올림)`);
  const [s, w] = b.toSW(...b.to2D([40, 50, 0])); ok(Math.abs(s - 40) < 0.5 && Math.abs(w) < 0.5, `판 가운데 = (s ${s.toFixed(2)}, w ${w.toFixed(2)}) ≈ (40, 0)`);
  ok(b.inside(...b.to2D([10, 90, 0])) && !b.inside(...b.to2D([90, 50, 0])), '판 안/밖');
  const ringT = recognizeLine([topFaceMesh(annulusTris(0, 0, 33, 39))], faces, [0, 0, 1]);
  ok(!ringT.data.plate && ringT.closed && Math.abs(ringT.length - 2 * Math.PI * 36) < 2, '띠·링은 그대로(판 아님)');
  const bar = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6))], faces, [0, 0, 1], { axis: [0, 1, 0] });
  ok(!bar.data.plate && Math.abs(bar.length - 100) < 0.5, '띠는 LED 방향 힌트와 상관없이 그대로');
  const ax = ledRowAxis([[0, 0, 5], [10, 1, 5], [20, -1, 5], [30, 0, 5]]);
  ok(ax && Math.abs(Math.abs(ax[0]) - 1) < 0.01, `LED 배열 방향 = 주축(x) ${ax?.map((v) => v.toFixed(3))}`);
  ok(ledRowAxis([[1, 2, 3]]) === null && ledRowAxis([]) === null, 'LED 1개 이하 = 방향 없음');
}
{   // I3: path 종류 JSON 왕복 + 가벼운 data
  const L = recog([...rectTris(0, 0, 60, 6), ...rectTris(54, 6, 60, 46)]);
  const back = lineFromData(JSON.parse(JSON.stringify(L.data))), lite = lineFromData(JSON.parse(JSON.stringify(lightData(L))));
  let e = 0; for (const [x, y] of [[20, 3], [40, 4], [57, 30], [56, 40], [58, 3]]) for (const M of [back, lite]) { const a = L.toSW(x, y), b = M.toSW(x, y); e = Math.max(e, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
  let threw = false; try { lite.inside(20, 3); } catch { threw = true; }
  ok(back.kind === 'path' && e < 1e-9 && back.inside(20, 3) && threw && !('mask' in lightData(L).raster), `path JSON 왕복 오차 ${e}, lightData 래스터 제외·inside 오류=${threw}`);
}
// ---- 재검토(N1–N3, b–d) ----
// 참 중심선 c(t) → 촘촘한 꺾은선(호 길이 s 로 조회)
function truth(c, N = 20000) {
  const P = []; for (let k = 0; k <= N; k++) P.push(c(k / N));
  const cum = [0]; for (let k = 1; k <= N; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
  const at = (s) => { let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } const l = cum[hi] - cum[lo] || 1e-12, t = (s - cum[lo]) / l, tx = (P[hi][0] - P[lo][0]) / l, ty = (P[hi][1] - P[lo][1]) / l; return [P[lo][0] + t * (P[hi][0] - P[lo][0]), P[lo][1] + t * (P[hi][1] - P[lo][1]), tx, ty]; };
  return { L: cum[N], at };
}
// 참 중심선을 따라 (s, w = f·반폭) 표본 → checkPoints 형식 [x, y, s, w]
function samples(T, half, { skip = () => false, fr = [0, 0.4, -0.4, 0.8, -0.8], margin = 0.5, step = 1 } = {}) {
  const out = [];
  for (let s = margin; s <= T.L - margin; s += step) { if (skip(s)) continue; const [x, y, tx, ty] = T.at(s); for (const f of fr) { const w = f * half; out.push([x - w * ty, y + w * tx, s, w]); } }
  return out;
}
// 참 중심선 + 양쪽 반폭 h 의 띠, 가장자리 N 분할, 꼭짓점 흔들림 ±jit
function jstrip(T, h, N, jit = 0, seed = 1) {
  const r = rng(seed), J = () => (r() * 2 - 1) * jit, E = [];
  for (let k = 0; k <= N; k++) { const [x, y, tx, ty] = T.at(Math.min((T.L * k) / N, T.L - 1e-9)); E.push([[x - h * ty + J(), y + h * tx + J()], [x + h * ty + J(), y - h * tx + J()]]); }
  const tris = []; for (let k = 0; k < N; k++) { const [a1, a2] = E[k], [b1, b2] = E[k + 1]; tris.push([a1, a2, b2], [a1, b2, b1]); }
  return tris;
}
const Lw = 54 + 1.5 * Math.PI + 40, Lc = (t) => { const s = t * Lw; if (s <= 54) return [s, 3]; if (s <= 54 + 1.5 * Math.PI) { const th = -Math.PI / 2 + (s - 54) / 3; return [54 + 3 * Math.cos(th), 6 + 3 * Math.sin(th)]; } return [57, 6 + s - 54 - 1.5 * Math.PI]; };
for (let deg = 0; deg <= 90; deg += 5) {   // N1: 회전한 ㄱ자, w = 0, ±0.4, ±0.8 × 반폭 (모서리 ±8.5mm 제외)
  const a = (deg * Math.PI) / 180, R = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const T = truth((t) => R(Lc(t))), L = recog(rot([...rectTris(0, 0, 60, 6), ...rectTris(54, 6, 60, 46)], a));
  ok(Math.abs(L.length - Lw) <= 0.3, `ㄱ자 ${deg}°: 길이 ${L.length.toFixed(3)} (${Lw.toFixed(3)}±0.3)`);
  checkPoints(L, samples(T, 3, { skip: (s) => Math.abs(s - 56.36) < 8.5 }), `V3D-5 ㄱ자 ${deg}°`);
}
{   // N1: 가장자리 흔들림(1000 분할) — 직선은 여전히 'line', (s,w) ≤ 0.2
  const cases = [['직선', truth((t) => [100 * t, 0], 100)], ['직선 30°', truth((t) => [100 * t * Math.cos(0.5236), 100 * t * Math.sin(0.5236)], 100)], ['호 R30 120°', truth((t) => [30 * Math.cos(2.0944 * t), 30 * Math.sin(2.0944 * t)])]];
  for (const [lab, T] of cases) for (const j of [0.02, 0.05]) {
    const L = recog(jstrip(T, 3, 1000, j, 11));
    if (lab !== '호 R30 120°') ok(L.kind === 'line', `흔들림 ±${j} ${lab}: ${L.kind} (line)`);
    checkPoints(L, samples(T, 3), `V3D-5 흔들림 ±${j} ${lab}`);
  }
}
{   // N1: 혹 30° 회전(혹 ±10mm 밖), S자 R30
  const a = Math.PI / 6, T = truth((t) => [100 * t * Math.cos(a), 100 * t * Math.sin(a)], 100);
  checkPoints(recog(rot([...rectTris(0, -3, 100, 3), ...rectTris(45, 3, 55, 9)], a)), samples(T, 3, { skip: (s) => s > 40 && s < 60 }), 'V3D-5 혹 30°');
  const c = (t) => (t < 0.5 ? [30 * Math.sin(Math.PI * t), 30 - 30 * Math.cos(Math.PI * t)] : [60 - 30 * Math.sin(Math.PI * (1 - t)), 30 + 30 * Math.cos(Math.PI * (1 - t))]);
  const S = truth(c);
  checkPoints(recog(jstrip(S, 3, 400)), samples(S, 3), 'V3D-5 S자 R30');
}
{   // N2: 양쪽 대칭 원형 패드 D20
  const L = recog([...rectTris(0, -3, 100, 3), ...annulusTris(50, 0, 0.001, 10, 128)]);
  let d = 0; for (let x = 40; x <= 60; x += 0.5) d = Math.max(d, Math.abs(L.fromSW(L.toSW(x, 0)[0], 0)[1]));
  ok(!L.closed && d <= 0.2 && Math.abs(L.length - 100) <= 1, `대칭 패드 D20: 패드 중심선 |y| 최대 ${d.toFixed(3)} (≤0.2), 길이 ${L.length.toFixed(3)} (100±1)`);
}
for (const len of [10, 20, 30]) {   // N2: 한쪽 혹(폭 12, 길이 10/20/30)
  const L = recog([...rectTris(0, -3, 100, 3), ...rectTris(50 - len / 2, 3, 50 + len / 2, 9)]);
  const d = maxDev(L, (x, y) => y, (x) => Math.abs(x - 50) > len / 2 + 6);
  let mono = true, prev = null, sg = 0;
  for (let k = 0; k <= 2000; k++) { const x = L.fromSW((L.length * k) / 2000, 0)[0]; if (prev !== null && Math.abs(x - prev) > 1e-9) { const s = Math.sign(x - prev); if (sg && s !== sg) mono = false; sg = s; } prev = x; }
  ok(mono && Math.abs(L.length - 100) <= 1 && d <= 0.05, `한쪽 혹 ${len}mm: 단조=${mono}, 길이 ${L.length.toFixed(3)} (100±1), 혹 밖 편차 ${d.toFixed(3)} (≤0.05)`);
}
for (const rh of [0.5, 1.5, 3]) {   // N3: 띠 안의 작은 구멍(나사 보스) — 고리 아님, 집계에서는 구멍 제외
  const cx = 50, cy = 5, sq = 4, tris = [...rectTris(0, 0, cx - sq, 10), ...rectTris(cx + sq, 0, 100, 10), ...rectTris(cx - sq, 0, cx + sq, cy - sq), ...rectTris(cx - sq, cy + sq, cx + sq, 10)];
  const sqp = (t) => { const m = Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))); return [cx + (sq * Math.cos(t)) / m, cy + (sq * Math.sin(t)) / m]; }, cp = (t) => [cx + rh * Math.cos(t), cy + rh * Math.sin(t)];
  for (let k = 0; k < 128; k++) { const a = (2 * Math.PI * k) / 128, b = (2 * Math.PI * (k + 1)) / 128; tris.push([cp(a), sqp(a), sqp(b)], [cp(a), sqp(b), cp(b)]); }
  let L = null, msg = ''; try { L = recog(tris); } catch (e) { msg = e.message; }
  const d = L ? maxDev(L, (x, y) => y - 5) : NaN;
  ok(L && L.kind === 'line' && !L.closed && d <= 0.05 && !L.inside(cx, cy), `구멍 r${rh}: ${L ? `${L.kind}, 중심선 편차 ${d.toFixed(3)} (≤0.05), inside(구멍 중심)=${L.inside(cx, cy)}` : msg}`);
}
{   // (c) 짧은 창 10×6 은 통과, (d) 양 끝 대칭(축 정렬 100×6: 끝점 정확)
  let L = null, msg = ''; try { L = recog(rectTris(0, 0, 10, 6)); } catch (e) { msg = e.message; }
  ok(L && Math.abs(L.length - 10) <= 0.2, `짧은 창 10×6: ${L ? `${L.kind}, 길이 ${L.length.toFixed(3)}` : msg}`);
  L = recog(rectTris(0, -3, 100, 3));
  const s0 = L.toSW(0, 0)[0], s1 = L.toSW(100, 0)[0], e = Math.max(Math.abs(Math.min(s0, s1)), Math.abs(Math.max(s0, s1) - 100), Math.abs(L.length - 100));
  ok(e <= 0.01, `양 끝 대칭: s(0,0)=${s0.toFixed(4)}, s(100,0)=${s1.toFixed(4)}, 길이 ${L.length.toFixed(4)} (오차 ≤0.01)`);
}
{   // (b) 경주로 260+R20 폭 6 — 셀 상한 W/60 → (s,w) < 0.1 (닫힌 경로: 표본 사이 s 차이로 판정)
  const Ls = 260, Rc = 20, Pt = 2 * Ls + 2 * Math.PI * Rc;
  const c = (t) => { let s = t * Pt; if (s < Ls) return [s, -Rc]; s -= Ls; if (s < Math.PI * Rc) { const a = -Math.PI / 2 + s / Rc; return [Ls + Rc * Math.cos(a), Rc * Math.sin(a)]; } s -= Math.PI * Rc; if (s < Ls) return [Ls - s, Rc]; s -= Ls; const a = Math.PI / 2 + s / Rc; return [Rc * Math.cos(a), Rc * Math.sin(a)]; };
  const T = truth(c, 40000), E = []; for (let k = 0; k < 2400; k++) { const [x, y, tx, ty] = T.at((T.L * k) / 2400); E.push([[x - 3 * ty, y + 3 * tx], [x + 3 * ty, y - 3 * tx]]); }
  const tris = []; for (let k = 0; k < 2400; k++) { const [a1, a2] = E[k], [b1, b2] = E[(k + 1) % 2400]; tris.push([a1, a2, b2], [a1, b2, b1]); }
  const t0 = performance.now(), L = recog(tris), ms = performance.now() - t0;
  const P = samples(T, 3, { step: 2.7 }), sw = P.map(([x, y]) => L.toSW(x, y));
  let dir = 0; for (let i = 5; i < P.length; i += 5) { let d = sw[i][0] - sw[i - 5][0]; d -= L.length * Math.round(d / L.length); dir += Math.sign(d); }
  const k = P.findIndex((p) => p[3] !== 0), fw = sw[k][1] * P[k][3] < 0 ? -1 : 1, sg = dir < 0 ? -1 : 1;
  let e = 0; P.forEach((p, i) => { let ds = sg * (sw[i][0] - sw[0][0]) - (p[2] - P[0][2]); ds -= L.length * Math.round(ds / L.length); e = Math.max(e, Math.abs(ds), Math.abs(fw * sw[i][1] - p[3])); });
  ok(L.closed && e < 0.1, `경주로 260+R20: 셀 ${L.data.raster.cell.toFixed(3)}, (s,w) 최대 오차 ${e.toFixed(3)} (<0.1), ${ms.toFixed(0)}ms`);
}
{   // 넓은 고리 R20 폭 16(r 12..28): 구멍 지름 24 ≥ 폭 16 → 닫힌 고리
  let L = null, msg = ''; try { L = recog(annulusTris(0, 0, 12, 28, 512)); } catch (e) { msg = e.message; }
  ok(L && L.kind === 'circle' && L.closed && Math.abs(L.length - 40 * Math.PI) <= 0.3, `넓은 고리 R20 폭 16: ${L ? `${L.kind}, closed=${L.closed}, 둘레 ${L.length.toFixed(3)} (${(40 * Math.PI).toFixed(3)}±0.3)` : msg}`);
  if (L) {
    const P = []; for (let k = 0; k < 24; k++) { const th = (2 * Math.PI * k) / 24; for (const f of [0, 0.4, -0.4]) { const r = 20 + f * 8; P.push([r * Math.cos(th), r * Math.sin(th), 20 * th, -f * 8]); } }
    const sw = P.map(([x, y]) => L.toSW(x, y)); let d = sw[3][0] - sw[0][0]; d -= L.length * Math.round(d / L.length); const sg = d < 0 ? -1 : 1;
    const k = P.findIndex((p) => p[3] !== 0), fw = sw[k][1] * P[k][3] < 0 ? -1 : 1;
    let e = 0; P.forEach((p, i) => { let ds = sg * (sw[i][0] - sw[0][0]) - (p[2] - P[0][2]); ds -= L.length * Math.round(ds / L.length); e = Math.max(e, Math.abs(ds), Math.abs(fw * sw[i][1] - p[3])); });
    ok(e <= 0.2, `V3D-5 넓은 고리 R20 폭 16: (s,w) 최대 오차 ${e.toFixed(3)} (≤0.2)`);
  }
}
{ // 가운데 1/3 만 얇은 띠(한쪽 모서리 x=0 은 곧음) — 중심선이 그 구간만 꺾이지 않아야(2D 지도·폭 위치가 밀려 보이던 문제)
  const P = [], T = [], F = [];
  const quad = (x0, x1, y0, y1) => { const n = P.length / 3; P.push(x0, y0, 30, x1, y0, 30, x1, y1, 30, x0, y1, 30); T.push(n, n + 1, n + 2, n, n + 2, n + 3); F.push(0, 0); };
  quad(-5.5, 0, 0, 147); quad(-3.5, 0, 147, 293); quad(-5.5, 0, 293, 440);
  const ln = recognizeLine([{ positions: new Float32Array(P), triangles: new Uint32Array(T), faceIds: new Uint32Array(F) }], [{ part: 0, face: 0 }], [0, 0, 1]);
  const wE = [50, 200, 350].map((y) => ln.toSW(...ln.to2D([0, y, 30]))[1]);
  ok(Math.max(...wE) - Math.min(...wE) < 0.05 && Math.abs(wE[0] - 2.75) < 0.1, `가운데만 얇은 띠: 곧은 모서리 w ${wE.map((v) => v.toFixed(2)).join(' / ')} (같아야)`);
}
done();
