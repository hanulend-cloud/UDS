// 저·중화질 폭 안내(2026-12-16 사용자) — 칸보다 좁은 밝은 띠·어두운 띠가 있으면 고화질(0.5 mm)에서 폭이 더 낮을 수 있음: node test/mech3d-width-fine.mjs
// 판정 값은 바꾸지 않음. 라이트바 예제 실측: 저 86.9 / 중 82.2 / 고 75.8%
import { tallyStats, fineWidth, widthFineOf, FINE_DROP } from '../src/engine/mech3d/tally.js';
import { symStats, symFineWidth } from '../src/engine/mech3d/symmetry.js';
import { fineWidthHint, uniTagHtml } from '../src/ui/m3/results-panel.js';
import { ok, done, rng } from './mech3d-util.mjs';

const W = 9, L = 45;
// 폭 모양 f(w), w = -4.5~4.5. 칸 평균은 0.02 mm 로 적분
const grid = (cell) => { const nw = Math.round(W / cell), ns = Math.round(L / cell); return { ns, nw, ds: cell, cell, w0: -W / 2, L, closed: false, winS: 5, valid: new Uint8Array(ns * nw).fill(1), area: new Float64Array(ns * nw).fill(cell * cell) }; };
const accsOf = (G, f, noise, r, B = 8) => {
  const col = Array.from({ length: G.nw }, (_, j) => { let s = 0; const n = Math.round(G.cell / 0.02); for (let q = 0; q < n; q++) s += f(G.w0 + j * G.cell + (q + 0.5) * 0.02); return s / n; });
  return Array.from({ length: B }, () => { const a = new Float64Array(G.ns * G.nw); for (let i = 0; i < G.ns; i++) for (let j = 0; j < G.nw; j++) a[i * G.nw + j] = G.area[i * G.nw + j] * col[j] * (1 + noise * Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r())); return a; });
};
const obs = (smooth = 'tri3') => ({ targetLen: 0.8, targetWid: 0.8, smooth });
// 라이트바 0.1 mm 실측 모양(가운데 = 1)
const P = [[0, 1], [1.35, 1.005], [2.15, 1.012], [2.95, 1.055], [3.45, 1.102], [3.65, 1.137], [3.85, 1.211], [3.95, 1.287], [4.15, 1.376], [4.35, 1.407], [4.5, 1.375]];
const bar = (w) => { const x = Math.abs(w); for (let k = 1; k < P.length; k++) if (x <= P[k][0]) { const [a, A] = P[k - 1], [b, B] = P[k]; return A + ((B - A) * (x - a)) / (b - a); } return P.at(-1)[1]; };
const run = (f, cell, noise = 0.02, seed = 1, smooth = 'tri3', targetWid = 0.7) => { const O = { ...obs(smooth), targetWid }, G = grid(cell), a = accsOf(G, f, noise, rng(seed)), st = tallyStats(G, a, O); return { st, h: fineWidth(G, a, O, st) }; };
const hi = (f, smooth) => run(f, 0.5, 0, 1, smooth).st.rawUwid, pc = (v) => (100 * v).toFixed(1);

for (const smooth of ['', 'tri3', 'box3']) for (const cell of [1.5, 1]) {
  const t = hi(bar, smooth), { st, h } = run(bar, cell, 0, 1, smooth);
  ok(h && Math.abs(h.U - t) < 0.04 && h.drop > FINE_DROP, `라이트바 모양 ${cell} mm(평활 ${smooth || '끔'}): 판정 ${pc(st.Uwid)} → 어림 ${pc(h?.U)} · 실제 고화질 ${pc(t)}%`);
}
{
  const dark = (w) => 2 - bar(w), r = run(dark, 1.5, 0);
  ok(r.h && r.h.drop > FINE_DROP, `가장자리가 좁게 어두운 모양도 안내: ${pc(r.st.Uwid)} → ${pc(r.h?.U)}% (실제 ${pc(hi(dark))}%)`);
  // 안내가 뜨는 기준 = 고화질 값이 실제로 3%p 넘게 낮아지는가(완만한 봉우리도 많이 휘면 실제로 낮아짐)
  for (const [n, f] of [['평평', () => 1], ['완만한 경사', (w) => 1 - 0.02 * w], ['낮은 봉우리', (w) => 1 - 0.06 * (w / 4.5) ** 2], ['높은 봉우리', (w) => 1 - 0.25 * (w / 4.5) ** 2]]) for (const cell of [1.5, 1]) { const r = run(f, cell, 0), d = r.st.rawUwid - hi(f); ok(!!r.h === d >= FINE_DROP, `${n} ${cell} mm: 실제 차이 ${pc(d)}%p → 안내 ${r.h ? '있음' : '없음'}`); }
  ok(run(bar, 0.5).h === null, '고화질(0.5 mm)에서는 안내 없음');
}
{ // 노이즈: 있는 띠는 찾고, 평평한 면에서는 거의 안 뜸
  let hit = 0, hm = 0, miss = 0; const N = 80;
  for (let s = 1; s <= N; s++) { if (run(bar, 1.5, 0.2, s).h) hit++; if (run(bar, 1, 0.1, s).h) hm++; for (const c of [1.5, 1]) if (run(() => 1, c, 0.2, 1000 + s).h) miss++; }
  const rel = run(() => 1, 1.5, 0.2).st.relNoise;
  ok(hit >= 0.75 * N && hm >= 0.9 * N, `노이즈가 있어도 안내: 저(노이즈 ${pc(rel)}%) ${hit}/${N} · 중(1%) ${hm}/${N}`);
  ok(miss <= 0.03 * 2 * N, `평평한 면의 잘못된 안내 ${miss}/${2 * N}`);
  // 대칭 합치기 — 짝 칸 평균으로 봄
  const sym = { len: true, wid: true, rot: 0 }; let hs = 0;
  for (let s = 1; s <= N; s++) { const G = grid(1.5), a = accsOf(G, bar, 0.3, rng(s)), st = symStats(G, a, obs(), null, { ...sym }); if (symFineWidth(G, a, obs(), st, sym)) hs++; }
  ok(hs >= 0.85 * N, `대칭 합치기 안내 ${hs}/${N}(칸 노이즈 1.5배에서도)`);
}
{ // 길이 한 곳(15~25 mm)에만 좁은 띠 — 구간별 검사가 찾음
  let hit = 0; const N = 40;
  for (let s = 1; s <= N; s++) { const G = grid(1.5), A = accsOf(G, bar, 0.08, rng(s)), F = accsOf(G, () => 1, 0.08, rng(500 + s)), a = A.map((x, b) => x.map((v, k) => { const mm = (Math.floor(k / G.nw) + 0.5) * G.ds; return mm > 15 && mm < 25 ? v : F[b][k]; })); if (fineWidth(G, a, obs(), tallyStats(G, a, obs()))) hit++; }
  ok(hit >= 0.7 * N, `한 곳에만 있는 띠 ${hit}/${N}`);
}
{ // 좁은 면(로고 4 mm) — 끝 칸이 절반만 걸치고 가운데 칸이 오목함. 실측 저 91.7 → 고 88.9%(3%p 미만)인데 처음 식은 77.8% 로 어림했음
  const G = { ...grid(0.93), ns: 60, nw: 4, ds: 0.93, w0: -1.86, L: 55.8, valid: new Uint8Array(240).fill(1), area: new Float64Array(240) }, c = [0.55, 0.94, 0.92, 0.52], v = [0.998, 0.992, 0.9, 1.085];
  for (let k = 0; k < 240; k++) G.area[k] = 0.93 * 0.93 * c[k % 4];
  const r = rng(5), a = Array.from({ length: 8 }, () => G.area.map((A, k) => A * v[k % 4] * (1 + 0.02 * (r() - 0.5)))), st = tallyStats(G, a, obs()), h = fineWidth(G, a, obs(), st);
  ok(!h || h.U > 0.85, `좁은 면: 판정 ${pc(st.Uwid)} · ${h ? `어림 ${pc(h.U)}%` : '안내 없음'}`);
  const x = widthFineOf([1, 0.9, 1.1, 1.2], 2, [0.5, 1, 1, 0.5]); ok(Number.isNaN(x[0]) && Number.isNaN(x[7]) && x[1] === 1 && x[2] === 0.9 && x[3] === 0.9, `절반 걸친 칸은 안쪽 절반만 · 오목한 칸은 더 깊게 보지 않음: ${[...x].map((y) => y.toFixed(2))}`);
  ok(run(bar, 1.5, 0, 1, 'tri3', 0.95).h === null && run(bar, 1.5, 0, 1, 'tri3', 0.8).h, '이미 뚜렷한 미달이면 안내 없음');
}
{ // 판정 전 값에는 없음 · 폭 판정 없는 면 없음
  const G = grid(1.5), a = accsOf(G, bar, 0.02, rng(3)), st = tallyStats(G, a, obs());
  ok(fineWidth(G, a, obs(), { ...st, preview: true }) === null && fineWidth(G, a, obs(), { ...st, narrow: true, Uwid: null }) === null && fineWidth(G, a, obs(), { ...st, relNoise: 0.06 }) === null && fineWidth(G, a.slice(0, 2), obs(), st) === null, 'Quick · 폭 판정 없음 · 노이즈 큼 · 묶음 부족 = 안내 없음');
  const m = widthFineOf([1, 2, 4], 3); ok(m.length === 9 && [0, 1, 2].every((j) => Math.abs((m[3 * j] + m[3 * j + 1] + m[3 * j + 2]) / 3 - [1, 2, 4][j]) < 1e-12), '나눈 칸의 평균 = 원래 칸 값(빛의 양 그대로)');
}
{ // 화면 글 — 판정 값·색은 그대로, 짧은 표시 + 툴팁
  const st = { Uwid: 0.869, seWid: 0.01, relNoise: 0.01, Ulen: 0.9, widFine: { U: 0.78, drop: 0.09, se: 0.01 } }, h = fineWidthHint(st, 0.8);
  ok(h.text === '⚠ 고화질 확인' && /약 78%/.test(h.tip) && /미달이 될 수 있음/.test(h.tip), h.tip);
  ok(!/미달/.test(fineWidthHint(st, 0.7).tip) && fineWidthHint({ ...st, widFine: null }, 0.8) === null && fineWidthHint({ ...st, preview: true }, 0.8) === null, '목표를 넘으면 미달 말 없음 · 해당 없으면 표시 없음');
  const w = uniTagHtml('폭', st, 0.8); ok(/m3-uni ok/.test(w) && /86\.9%/.test(w) && /m3-wfine/.test(w) && !/m3-wfine/.test(uniTagHtml('길이', st, 0.8)), '폭 1D 제목 옆에만 · 판정 색 그대로');
}
done();
