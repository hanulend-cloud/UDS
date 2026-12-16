// 폭 판정 구간 = 화질과 무관하게 같은 mm 위치(2026-12-16 사용자): node test/mech3d-width-window.mjs
// 전에는 구간을 길이 칸 수로 반올림해 저·중화질 8개, 고화질 9개로 갈렸음 — 로고 예제 폭이 93.7 / 93.3 / 87.2% 로 다르게 나옴
import { tallyGeometry, tallyStats, windowProfile, widthWindows, regionStats } from '../src/engine/mech3d/tally.js';
import { symStats, foldPlan } from '../src/engine/mech3d/symmetry.js';
import { recognizeLine } from '../src/engine/mech3d/line.js';
import { topFaceMesh, ok, done } from './mech3d-util.mjs';

const rect = (L, W) => recognizeLine([topFaceMesh([[[0, 0], [L, 0], [L, W]], [[0, 0], [L, W], [0, W]]], 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
const obsOf = (q, more = {}) => ({ faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 30, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.8, quality: q, smooth: '', ...more });
// 밝기 f(s, w) 를 판정 픽셀마다 더함(노이즈 없음)
const fill = (G, line, f) => { const a = new Float64Array(G.ns * G.nw), P = G.pix; for (let y = 0; y < P.ny; y++) for (let x = 0; x < P.nx; x++) { if (!G.pixOk[y * P.nx + x]) continue; const [s, w] = line.toSW(P.x0 + (x + 0.5) * P.cell, P.y0 + (y + 0.5) * P.cell), i = Math.min(G.ns - 1, Math.floor(s / G.ds)), j = Math.floor((w - G.w0) / G.cell); if (i >= 0 && j >= 0 && j < G.nw) a[i * G.nw + j] += f(s, w) * P.cell * P.cell; } return a; };
{
  for (const L of [47.3, 55.1, 63, 120, 301.7]) {
    const line = rect(L, 10), W = ['low', 'mid', 'high'].map((q) => widthWindows(tallyGeometry(line, obsOf(q))));
    const same = W.every((w) => w.length === W[0].length && w.every((x, k) => Math.abs(x.a - W[0][k].a) < 1e-9 && Math.abs(x.b - W[0][k].b) < 1e-9));
    ok(same, `길이 ${L} mm: 세 화질 구간 같음 — ${W.map((w) => w.length).join('/')}개, 첫 구간 ${W[0][0].a.toFixed(2)}~${W[0][0].b.toFixed(2)} mm`);
  }
}
{ // 길이 가운데 9 mm 만 폭 한쪽이 어두운 면(로고 꼭지점과 같은 상황)
  const L = 55.1, line = rect(L, 10), f = (s, w) => (Math.abs(s - L / 2) < 4.5 && w > 0 ? 0.6 : 1);
  const U = ['low', 'mid', 'high'].map((q) => { const o = obsOf(q), G = tallyGeometry(line, o); return tallyStats(G, [fill(G, line, f)], o).rawUwid; });
  ok(Math.max(...U) - Math.min(...U) < 0.02, `가운데만 어두운 면: 폭 저/중/고 ${U.map((u) => (100 * u).toFixed(1)).join(' / ')}%`);
}
const grid = (ns, nw, { closed = false, ds = 1, winS = 5.5 } = {}) => ({ ns, nw, ds, cell: 1, w0: -nw / 2, L: ns * ds, closed, winS, valid: new Uint8Array(ns * nw).fill(1), area: new Float64Array(ns * nw).fill(ds) });
const obs = { targetLen: 0.8, targetWid: 0.8 };
const fieldOf = (G, f) => { const a = new Float64Array(G.ns * G.nw); for (let i = 0; i < G.ns; i++) for (let j = 0; j < G.nw; j++) a[i * G.nw + j] = G.area[i * G.nw + j] * f(i, j); return a; };
{ // 대칭으로 합쳐도 전체와 같은 구간 → 노이즈 없으면 값이 똑같아야 함(칸 수 짝수·홀수, 구간 수 짝수·홀수)
  for (const [ns, nw] of [[60, 10], [61, 9], [50, 10], [49, 8]]) {
    const G = grid(ns, nw), d = (i) => Math.min(i, ns - 1 - i), e = (j) => Math.abs(j - (nw - 1) / 2) / nw, f = (i, j) => 1 - (0.2 + 0.5 * (d(i) > ns / 2 - 4)) * e(j) - 0.1 * Math.sin(d(i));
    const full = tallyStats(G, [fieldOf(G, f)], obs), st = symStats(G, [fieldOf(G, f)], obs, null, { len: true, wid: true, rot: 0 });
    ok(st.sym?.factor === 4 && Math.abs(full.rawUwid - st.rawUwid) < 1e-9 && Math.abs(Math.min(full.sWorst, ns - full.sWorst) - st.sWorst) < 1e-6, `길이·폭 ½ ${ns}×${nw}: 전체 ${full.rawUwid.toFixed(4)} @${full.sWorst.toFixed(1)} = 합침 ${st.rawUwid.toFixed(4)} @${st.sWorst.toFixed(1)}`);
  }
  for (const [ns, rot] of [[60, 12], [60, 4], [48, 3]]) {
    const G = grid(ns, 10, { closed: true }), P = ns / rot, f = (i, j) => 1 - 0.4 * (1 + Math.cos((2 * Math.PI * (i + 0.5)) / P)) * Math.abs(j - 4.5) / 10;
    const full = tallyStats(G, [fieldOf(G, f)], obs), st = symStats(G, [fieldOf(G, f)], obs, null, { len: false, wid: false, rot });
    ok(st.sym?.factor === rot && Math.abs(full.rawUwid - st.rawUwid) < 1e-9, `회전 1/${rot}(칸 ${ns}): 전체 ${full.rawUwid.toFixed(4)} = 합침 ${st.rawUwid.toFixed(4)}`);
  }
}
{ // 화면 그래프 = 판정한 구간 그대로(경계에 걸친 줄은 걸친 만큼) · 닫힌 경로는 순환
  const G = grid(37, 6, { ds: 1.489 }), a = fieldOf(G, (i, j) => 1 + 0.02 * i * (j % 3)), st = tallyStats(G, [a], obs), v = [...windowProfile(G, a, st.win[0], st.win[1])].filter(Number.isFinite);
  ok(Math.abs(Math.min(...v) / Math.max(...v) - st.rawUwid) < 1e-12 && Math.abs(((st.win[0] + st.win[1]) / 2) * G.ds - st.sWorst) < 1e-9, '최저 구간 그래프의 최저÷최고 = 판정 값');
  const p = windowProfile(grid(4, 1), Float64Array.from([1, 2, 3, 4]), 0.5, 2.5); ok(Math.abs(p[0] - 2) < 1e-12, `걸친 줄은 비율만큼: ${p[0]}`);
  const c = windowProfile(grid(4, 1, { closed: true }), Float64Array.from([1, 2, 3, 4]), 3, 5); ok(Math.abs(c[0] - 2.5) < 1e-12, `닫힌 경로 순환: ${c[0]}`);
  ok(widthWindows({ ...grid(37, 6, { ds: 1.489 }), winS: 0.5 }).every((w) => w.b - w.a >= 1.489 - 1e-9), '구간은 길이 칸 하나보다 짧지 않음');
  const line = rect(80, 10), o = obsOf('mid'), T = tallyGeometry(line, o), r = regionStats(T, [fill(T, line, () => 1)], o, { s0: 20, s1: 40, w0: -3, w1: 3 });
  ok(Math.abs(r.rawUwid - 1) < 0.02, `고른 영역의 폭 균일도도 그 영역 안 구간으로: ${r.rawUwid.toFixed(3)}`);
}
done();
