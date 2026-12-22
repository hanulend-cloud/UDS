// ② LED 배치 Solver: node test/mech3d-layout-solver.mjs
import { solveLayout, solveLayoutAsync, uniformPositions, compressedPositions, layoutText, SNAP } from '../src/engine/mech3d/layout-solver.js';
import { candidateGrid, searchLeds2, ledFirstUp, LED_GAIN } from '../src/engine/mech3d/basis.js';
import { pacer, yieldNow } from '../src/engine/mech3d/yield.js';
import { ok, done } from './mech3d-util.mjs';

const line = { length: 100, closed: false };
const G = { ns: 100, nw: 1, ds: 1, cell: 1, w0: -0.5, L: 100, closed: false, winS: 10, area: new Float64Array(100).fill(1), valid: new Uint8Array(100).fill(1) };
const cand = candidateGrid(line, { sStep: 2 });
// 후보 지도 = 가우시안(σ 6) × 끝 감쇠(att: 벽 근처 어두움)
const mk = (att) => cand.map(({ s }) => Float32Array.from({ length: 100 }, (_, i) => { const x = i + 0.5, edge = Math.min(x, 100 - x); return Math.exp(-((x - s) ** 2) / 72) * (1 - att * Math.exp(-edge / 6)); }));
const ss = (r) => r.positions.map((q) => q.s).sort((a, b) => a - b);
const sym = (r) => { const s = ss(r); return s.every((x, i) => Math.abs(x + s[s.length - 1 - i] - 100) < 1e-9); };
const grid = (r) => ss(r).every((x) => Math.abs(((x - 50) / SNAP) - Math.round((x - 50) / SNAP)) < 1e-9);
const gapsOk = (r, g) => ss(r).every((x, i, a) => i === 0 || x - a[i - 1] >= g - 1e-9);

{ const s = uniformPositions(100, 5, 10), c = compressedPositions(100, 6, 5, 0.4), gp = c.slice(1).map((x, i) => x - c[i]);
  ok(s.join() === '10,30,50,70,90' && uniformPositions(100, 1, 0).join() === '50', '같은 피치: 끝 여백 e 에서 가운데 대칭');
  ok(Math.abs(c[0] - 5) < 1e-9 && Math.abs(c.at(-1) - 95) < 1e-9 && gp[0] < gp[2] && Math.abs(gp[0] - gp[4]) < 1e-9, `끝 압축: 양 끝 고정 · 끝 간격 < 가운데 · 대칭 (${gp.map((x) => x.toFixed(1))})`); }
{ // 끝 감쇠 없음: 균등(반 피치 여백) 은 U ≈ 0.54 에서 막힘 → 끝 여백을 고르면 같은 피치로 통과, 개수 적음
  const maps = mk(0), obs = { targetLen: 0.7, targetWid: 0 };
  const r = solveLayout({ G, obs, line, cand, maps, rowsOptions: [1], nMax: 30 }), old = searchLeds2({ G, obs, line, cand, maps, rowsOptions: [1], pitches: [0], nMax: 30 });
  ok(r.feasible && r.kind === 'uniform' && !old.feasible && r.total === 7 && r.pitch > 0, `끝 여백 최적화: ${layoutText(r)} (기존 균등 = 미달)`);
  ok(sym(r) && (r.kind === 'uniform' || grid(r)) && gapsOk(r, 2) && r.positions.every((q) => q.w === 0), '대칭 · 비균등은 0.25 mm 격자 · 최소 간격 2 mm · 1열');
  ok(r.alts.length >= 1 && r.alts.every((a) => a.positions?.length), '대안(검증 미달 때) 있음'); }
{ // 강한 끝 감쇠: 같은 피치로는 안 되고 끝을 촘촘히 해야 통과
  const maps = mk(0.4), obs = { targetLen: 0.7, targetWid: 0 };
  const r = solveLayout({ G, obs, line, cand, maps, rowsOptions: [1], nMax: 30 });
  const s = ss(r), g = s.slice(1).map((x, i) => x - s[i]);
  ok(r.feasible && r.kind !== 'uniform' && g[0] < g[Math.floor(g.length / 2)], `끝 감쇠: ${layoutText(r)} — 끝 간격 ${g[0].toFixed(1)} < 가운데 ${g[Math.floor(g.length / 2)].toFixed(1)}`);
  ok(sym(r) && grid(r) && gapsOk(r, 2), '비균등도 대칭 · 격자 · 최소 간격');
  const u = solveLayout({ G, obs, line, cand, maps, rowsOptions: [1], nMax: r.total, timeBudget: 500, now: ((t) => () => (t += 1000))(0) });
  ok(!u.feasible, '시간 예산 넘음 = 그때까지 최선 → 미달(가장 가까운 안)'); }
{ // 불가: 가장 가까운 안 + 이유
  const r = solveLayout({ G, obs: { targetLen: 0.95, targetWid: 0 }, line, cand, maps: mk(0.4), rowsOptions: [1], nMax: 12 });
  ok(!r.feasible && r.positions.length > 0 && /목표 미달 — 가장 가까운/.test(r.reason) && /권장/.test(r.reason), `불가: ${r.reason}`); }
{ // 사용자 피치 범위: 같은 피치는 그 범위 안
  const r = solveLayout({ G, obs: { targetLen: 0.5, targetWid: 0 }, line, cand, maps: mk(0), rowsOptions: [1], nMax: 30, pitchRange: { min: 10, max: 12 } });
  ok(r.feasible && r.kind === 'uniform' && r.pitch >= 10 - 0.5 && r.pitch <= 12 + 0.5 && gapsOk(r, 10 - 0.5), `피치 범위 10~12: ${layoutText(r)}`); }
{ // 닫힌 라인: 균등(L/n)
  const ring = { length: 100, closed: true }, Gc = { ...G, closed: true }, cc = candidateGrid(ring, { sStep: 2 });
  const maps = cc.map(({ s }) => Float32Array.from({ length: 100 }, (_, i) => { const d = Math.min(Math.abs(i + 0.5 - s), 100 - Math.abs(i + 0.5 - s)); return Math.exp(-(d * d) / 72); }));
  const r = solveLayout({ G: Gc, obs: { targetLen: 0.8, targetWid: 0 }, line: ring, cand: cc, maps, rowsOptions: [1], nMax: 30 }), s = ss(r);
  ok(r.feasible && r.kind === 'uniform' && s.every((x, i) => i === 0 || Math.abs(x - s[i - 1] - 100 / s.length) < 0.3), `닫힌 라인 균등: ${s.length}개`);
  // 링은 간격이 정확히 같아야 함(2026-11-17 사용자: 0.25 mm 격자 맞춤으로 5.75/6.00 섞임 → 이음매 포함 모든 간격 = L/n)
  const r7 = r.atCount?.(7), s7 = r7 ? [...new Set(r7.positions.map((q) => q.s))].sort((a, b) => a - b) : [];
  const g7 = s7.map((x, i) => (i ? x - s7[i - 1] : x + 100 - s7.at(-1)));
  ok(s7.length === 7 && g7.every((g) => Math.abs(g - 100 / 7) < 1e-6), `링 7개(100/7 mm): 간격 모두 같음 ${g7.map((g) => g.toFixed(3)).join('/')}`); }
{ // 끝 여유(sMargin): LED 몸체가 끝벽에 닿지 않게 첫·끝 LED 중심 ≥ 여유
  const r = solveLayout({ G, obs: { targetLen: 0.7, targetWid: 0 }, line, cand, maps: mk(0.4), rowsOptions: [1], nMax: 30, sMargin: 4 }), s = r.positions.map((q) => q.s);
  ok(r.positions.length > 0 && Math.min(...s) >= 4 - 1e-9 && Math.max(...s) <= 96 + 1e-9, `끝 여유 4 mm: ${Math.min(...s)}~${Math.max(...s)} (${r.feasible ? '통과' : '미달'})`); }
{ // 폭 위치 이동(wCenter, 2026-10-30): 후보 격자 w = c, c±g 에서 1열 = c, 2열 = c ± g 로 배치 · 문구에 폭 위치
  const c = -12, cg = candidateGrid(line, { sStep: 2, wOffsets: [c, c - 3, c + 3] }), maps = cg.map(({ s }) => Float32Array.from({ length: 100 }, (_, i) => Math.exp(-((i + 0.5 - s) ** 2) / 72)));
  const r1 = solveLayout({ G, obs: { targetLen: 0.7, targetWid: 0 }, line, cand: cg, maps, rowsOptions: [1], nMax: 30, wCenter: c });
  const r2 = solveLayout({ G, obs: { targetLen: 0.7, targetWid: 0 }, line, cand: cg, maps, rowsOptions: [2], gaps: [3], nMax: 30, wCenter: c });
  ok(r1.feasible && r1.positions.every((q) => q.w === c) && r1.wCenter === c && layoutText(r1).includes('폭 위치 −12.0 mm')
    && r2.feasible && r2.positions.every((q) => q.w === c - 3 || q.w === c + 3) && layoutText(r2).includes('폭 위치 −12.0 mm') && !layoutText({ ...r1, wCenter: 0 }).includes('폭 위치'),
    `폭 위치 이동: ${layoutText(r1)} / ${layoutText(r2)}`);
}
{ // atCount(n): 정한 개수의 1열 최선 배치 — 개수 늘리기용 · minGap 아래로 좁히지 않음
  const r = solveLayout({ G, obs: { targetLen: 0.5, targetWid: 0 }, line, cand, maps: mk(0), rowsOptions: [1], nMax: 40 });
  const e = r.atCount(r.n + 2), p = (x) => x.positions.map((q) => q.s).sort((a, b) => a - b);
  ok(e.n === r.n + 2 && e.rows === 1 && new Set(e.positions.map((q) => q.w)).size === 1 && e.margin >= r.margin - 0.05, `atCount(${r.n + 2}) = 1열 ${e.n}개`);
  const t = solveLayout({ G, obs: { targetLen: 0.5, targetWid: 0 }, line, cand, maps: mk(0), rowsOptions: [1], nMax: 40, minGap: 30 });
  const q = t.atCount(3), w = t.atCount(5);
  ok(q && p(q).every((v, i, a) => !i || v - a[i - 1] >= 30 - 1e-9) && w === null, 'minGap 30: 3개는 간격 지킴 · 5개는 배치 없음(null)');
}

{ // 폭은 어떤 개수로도 못 닿음 → limit 'wid' · 길이를 통과하는 가장 적은 개수(폭 때문에 개수를 잔뜩 늘리지 않음)
  const G2 = { ...G, nw: 2, w0: -1, area: new Float64Array(200).fill(1), valid: new Uint8Array(200).fill(1) };
  const m2 = cand.map(({ s: c }) => { const a = new Float32Array(200); for (let i = 0; i < 100; i++) { const v = Math.exp(-((i + 0.5 - c) ** 2) / 72); a[2 * i] = v; a[2 * i + 1] = 0.5 * v; } return a; });
  const pass = solveLayout({ G: G2, obs: { targetLen: 0.8, targetWid: 0.3 }, line, cand, maps: m2, rowsOptions: [1], nMax: 40 });
  const r = solveLayout({ G: G2, obs: { targetLen: 0.8, targetWid: 0.95 }, line, cand, maps: m2, rowsOptions: [1], nMax: 40 });
  ok(pass.feasible && !r.feasible && r.limit === 'wid' && r.n === pass.n && r.stats.Ulen >= 0.8, `폭 못 닿음: 길이 통과 최소 ${r.n}개 (폭 조건 없을 때 ${pass.n}개) · limit ${r.limit}`);
  const both = solveLayout({ G: G2, obs: { targetLen: 1.5, targetWid: 0.95 }, line, cand, maps: m2, rowsOptions: [1], nMax: 40 });
  ok(!both.feasible && both.limit === 'wid' && both.positions.length > 0, `양쪽 다 못 닿음: 가장 가까운 안 ${both.n}개`);
}

{ // 균일한 피치 원칙: uniformOnly = 끝이 어두워도 끝 압축·자유 배치를 안 하고, 간격이 소수까지 정확히 같음
  const r = solveLayout({ G, obs: { targetLen: 0.8, targetWid: 0 }, line, cand, maps: mk(0.4), rowsOptions: [1], nMax: 30, uniformOnly: true }), s = ss(r), g = s.slice(1).map((x, i) => x - s[i]);
  ok(r.kind === 'uniform' && Math.max(...g) - Math.min(...g) < 1e-9 && sym(r), `같은 피치만: ${layoutText(r)} · 간격 차 ${(Math.max(...g) - Math.min(...g)).toExponential(1)}`);
  const f = solveLayout({ G, obs: { targetLen: 0.8, targetWid: 0 }, line, cand, maps: mk(0.4), rowsOptions: [1], nMax: 30 });
  ok(r.atCount(r.n + 1).kind === 'uniform' && (f.kind !== 'uniform' || f.n === r.n), `개수 늘리기도 같은 피치 · 제한 없을 때 ${layoutText(f)}`);
}

{ // 화면 양보(2026-11-03): 비동기 풀이 = 동기 풀이와 같은 결과, 도중에 차례를 넘김 · 중지 가능
  const A = { G, obs: { targetLen: 0.8, targetWid: 0 }, line, cand, maps: mk(0.3), rowsOptions: [1], nMax: 12, uniformOnly: true, timeBudget: 1e9 };
  const key = ({ atCount, ...r }) => JSON.stringify(r);
  const fixed = solveLayout({ ...A, fixedCount: 7 });
  ok(fixed.positions.length === 7 && fixed.alts.every(x => x.positions.length === 7), '개수 유지 옵션은 후보와 대안 모두에 적용');
  const r0 = solveLayout(A); let ticks = 0;
  const r1 = await solveLayoutAsync(A, { tick: async () => { ticks++; } });
  ok(key(r0) === key(r1) && r1.evals > 10 && ticks > 0.9 * r1.evals, `같은 결과 · 평가 ${r1.evals}회 · 양보 기회 ${ticks}회`);
  ok(JSON.stringify(r1.atCount(5).positions) === JSON.stringify(r0.atCount(5).positions), '개수 지정 풀이도 같음');
  let n = 0; const r2 = await solveLayoutAsync(A, { tick: async () => {}, cancelled: () => ++n > 5 });
  ok(r2 === null && n === 6, '중지하면 바로 멈춤(null)');
  let t = 0, yields = 0; const tick = pacer(30, () => t, async () => { yields++; });
  await tick(); t = 29; await tick(); const y0 = yields; t = 31; await tick(); await tick();
  ok(y0 === 0 && yields === 1, '30 ms 가 지났을 때만 차례를 넘김');
  await yieldNow(); ok(true, 'yieldNow 끝남');
}
{ // 폭이 어떤 배치로도 목표 미달: 고른 안은 1열(길이만 통과) — 계산해 둔 2열 중 폭이 가장 높은 안을 twoRow 로 함께 돌려줌(2026-11-16)
  const nw = 4, G4 = { ns: 100, nw, ds: 1, cell: 2, w0: -4, L: 100, closed: false, winS: 10, area: new Float64Array(100 * nw).fill(1), valid: new Uint8Array(100 * nw).fill(1) };
  const wc = [-3, -1, 1, 3], gs = [1, 2, 3], sw = 1.5, c4 = candidateGrid(line, { sStep: 2, wOffsets: [0, ...gs.flatMap((d) => [-d, d])] });
  const m4 = c4.map(({ s, w }) => Float32Array.from({ length: 100 * nw }, (_, k) => Math.exp(-(((k / nw | 0) + 0.5 - s) ** 2) / 72) * Math.exp(-((wc[k % nw] - w) ** 2) / (2 * sw * sw))));
  const Uw = (ws) => { const f = wc.map((x) => ws.reduce((a, w) => a + Math.exp(-((x - w) ** 2) / (2 * sw * sw)), 0)); return Math.min(...f) / Math.max(...f); };
  const bg = gs.reduce((a, d) => (Uw([-d, d]) > Uw([-a, a]) ? d : a)), o4 = { targetLen: 0.5, targetWid: 0.99 };
  const r = solveLayout({ G: G4, obs: o4, line, cand: c4, maps: m4, rowsOptions: [1, 2], gaps: gs, nMax: 40, uniformOnly: true });
  ok(!r.feasible && r.rows === 1 && r.limit === 'wid', `폭 미달: 고른 안은 1열 (${layoutText(r)})`);
  ok(r.twoRow && r.twoRow.rows === 2 && r.twoRow.rowGap === bg && Math.abs(r.twoRow.stats.Uwid - Uw([-bg, bg])) < 1e-3 && r.twoRow.stats.Uwid > r.stats.Uwid + 0.05 && r.twoRow.stats.Ulen >= o4.targetLen && r.twoRow.positions.length === r.twoRow.total,
    `2열 대안: ${r.twoRow ? `${layoutText(r.twoRow)} 폭 ${r.twoRow.stats.Uwid.toFixed(3)} (1열 ${r.stats.Uwid.toFixed(3)})` : '없음'}`);
  const r1 = solveLayout({ G: G4, obs: o4, line, cand: c4, maps: m4, rowsOptions: [1], gaps: [], nMax: 40, uniformOnly: true });
  ok(r1.twoRow == null, '1열만이면 2열 대안 없음');
  const r2 = solveLayout({ G: G4, obs: { targetLen: 0.5, targetWid: 0.8 }, line, cand: c4, maps: m4, rowsOptions: [1, 2], gaps: gs, nMax: 40, uniformOnly: true });
  ok(r2.feasible && r2.rows === 2 && r2.twoRow == null, '2열로 통과하면 대안 따로 없음');
}
{ // 2열 엇갈림(2026-12-19 사용자): 나란한 2열이 길이 미달일 때만 둘째 열을 반 피치 밀어 봄 — 열마다 간격은 같음
  const nw = 2, GW = { ns: 100, nw, ds: 1, cell: 2, w0: -2, L: 100, closed: false, winS: 10, area: new Float64Array(200).fill(1), valid: new Uint8Array(200).fill(1) };
  const mkW = (c, closed) => c.map(({ s }) => Float32Array.from({ length: 200 }, (_, k) => { const x = Math.abs((k >> 1) + 0.5 - s), d = closed ? Math.min(x, 100 - x) : x; return Math.exp(-(d * d) / 72); }));
  const byRow = (r) => [...new Set(r.positions.map((q) => q.w))].map((w) => r.positions.filter((q) => q.w === w).map((q) => q.s).sort((a, b) => a - b));
  const same = (s, L = 0) => { const g = s.map((x, i) => (i ? x - s[i - 1] : L ? x + L - s.at(-1) : null)).filter((x) => x != null); return Math.max(...g) - Math.min(...g) < 1e-6; };
  for (const closed of [true, false]) {
    const ln = { length: 100, closed }, c2 = candidateGrid(ln, { sStep: 2, wOffsets: [0, -2, 2] }), A = { G: { ...GW, closed }, line: ln, cand: c2, maps: mkW(c2, closed), gaps: [2], uniformOnly: true, rowsOptions: [2], nMax: 40 };
    const r = solveLayout({ ...A, obs: { targetLen: 0.8, targetWid: 0 } }), [a, b] = byRow(r), p = a[1] - a[0];
    const al = [...Array(20)].map((_, i) => solveLayout({ ...A, obs: { targetLen: 0.8, targetWid: 0 }, fixedCount: 2 * (i + 1), noStagger: true })).find((x) => x.feasible);
    ok(r.feasible && r.stagger === true && r.total < al.total, `${closed ? '링' : '직선'} 엇갈림 ${r.total}개로 통과 (나란히는 ${al.total}개)`);
    ok(a.length === b.length && same(a, closed ? 100 : 0) && same(b, closed ? 100 : 0) && b.some((x) => Math.abs(x - a[0] - p / 2) < 1e-6), '열마다 같은 간격 · 둘째 열은 반 피치 밀림');
    ok(layoutText(r).includes('엇갈림') && layoutText(r).includes(`같은 피치 ${p.toFixed(1)} mm`) && r.positions.every((q) => q.s >= 0 && q.s <= 100), layoutText(r));
    ok(r.atCount(r.n + 1, 2, 2, true).stagger === true, '개수를 늘려도 엇갈림 유지');
    const w = solveLayout({ ...A, obs: { targetLen: 0.8, targetWid: 0 }, fixedCount: 2 * al.n });
    ok(w.feasible && !w.stagger, `나란히로 통과하는 개수(${w.total}개)면 나란히`);
  }
  { const ln = { length: 100, closed: true }, c2 = candidateGrid(ln, { sStep: 2, wOffsets: [0, -2, 2] }), r = solveLayout({ G: { ...GW, closed: true }, line: ln, cand: c2, maps: mkW(c2, true), gaps: [2], uniformOnly: true, rowsOptions: [1, 2], nMax: 40, obs: { targetLen: 0.8, targetWid: 0 } });
    ok(r.feasible && r.rows === 1, '폭 목표가 없으면 1열 그대로(엇갈린 2열로 바뀌지 않음)'); }
  const ln = { length: 100, closed: false }, c2 = candidateGrid(ln, { sStep: 2, wOffsets: [0, -2, 2] }), m = solveLayout({ G: GW, line: ln, cand: c2, maps: mkW(c2, false), gaps: [2], uniformOnly: true, rowsOptions: [2], nMax: 40, sMargin: 4, obs: { targetLen: 0.8, targetWid: 0 } }), q = m.positions.map((x) => x.s);
  ok(Math.min(...q) >= 4 - 1e-9 && Math.max(...q) <= 96 + 1e-9 && Math.abs(Math.min(...q) + Math.max(...q) - 100) < 1e-6, '직선 엇갈림도 양 끝 여유 · 좌우 끝 여백 같음');
}
{ // 엇갈림 간격이 성기면 자리마다 한 열만 비쳐 폭이 무너짐 — 그런 엇갈림은 고르지 않음
  const nw = 4, G4 = { ns: 100, nw, ds: 1, cell: 2, w0: -4, L: 100, closed: false, winS: 10, area: new Float64Array(400).fill(1), valid: new Uint8Array(400).fill(1) };
  const wc = [-3, -1, 1, 3], gs = [1, 2, 3], c4 = candidateGrid(line, { sStep: 2, wOffsets: [0, ...gs.flatMap((d) => [-d, d])] });
  const m4 = c4.map(({ s, w }) => Float32Array.from({ length: 400 }, (_, k) => Math.exp(-(((k >> 2) + 0.5 - s) ** 2) / 72) * Math.exp(-((wc[k % nw] - w) ** 2) / 4.5)));
  for (const t of [0.5, 0.8, 0.9]) {
    const r = solveLayout({ G: G4, obs: { targetLen: t, targetWid: 0.8 }, line, cand: c4, maps: m4, rowsOptions: [2], gaps: [2], nMax: 60, uniformOnly: true });
    ok(r.feasible && r.stats.Uwid >= 0.8, `길이 ${t}: ${layoutText(r)} · 폭 ${r.stats.Uwid.toFixed(3)}`);
    const q = solveLayout({ G: G4, obs: { targetLen: t, targetWid: null }, line, cand: c4, maps: m4, rowsOptions: [2], gaps: [2], nMax: 60, uniformOnly: true });
    ok(q.stats.Uwid >= 0.83, `폭 목표 없이 풀어도 폭 유지 ${q.stats.Uwid.toFixed(3)} (${layoutText(q)})`);
  }
}
{ // LED 우선(2026-12-22 사용자: Milky 는 실물로 만들기 어려움) — 목표 미달이면 한 단계 늘릴 때 0.5%p 이상 오르는 동안 개수를 늘림
  ok(LED_GAIN === 0.005, 'LED 우선 기준 0.5%p');
  const P = [[5, -0.10], [6, -0.09], [7, -0.082], [8, -0.079], [9, -0.06]].map(([total, margin]) => ({ total, rows: 1, rowGap: 0, margin }));
  ok(ledFirstUp(P[0], P).total === 7, `오름폭 ≥0.5%p 동안 늘림, 0.3%p 에서 멈춤 → 7개 (${ledFirstUp(P[0], P).total})`);
  const P2 = [{ total: 4, rows: 2, rowGap: 6, margin: -0.1 }, { total: 6, rows: 2, rowGap: 6, margin: -0.08 }, { total: 6, rows: 2, rowGap: 8, margin: -0.01 }, { total: 5, rows: 1, rowGap: 0, margin: 0 }];
  ok(ledFirstUp(P2[0], P2) === P2[1], '같은 열 수·열 간격으로 열 수만큼씩 늘림');
  // Solver: 어떤 개수로도 미달이면, 고른 개수에서 한 개 더 늘려도 0.5%p 미만만 오름
  // σ 6 가우시안: 옛 규칙(최고에서 1%p 안 중 가장 적은 개수)은 8개에서 멈췄음 — 9개가 0.95%p 더 높음
  const m6 = cand.map(({ s }) => Float32Array.from({ length: 100 }, (_, i) => Math.exp(-((i + 0.5 - s) ** 2) / 72)));
  const obs = { targetLen: 0.995, targetWid: 0 }, r = solveLayout({ G, obs, line, cand, maps: m6, rowsOptions: [1], nMax: 30, uniformOnly: true });
  const nx = r.atCount(r.n + 1), m = (q) => Math.min(q.stats.Ulen - obs.targetLen, 1);
  ok(!r.feasible && r.n >= 9 && (r.n >= 30 || !nx || m(nx) - m(r) < LED_GAIN), `미달: LED 우선 ${r.n}개 (다음 개수 오름 ${nx ? ((m(nx) - m(r)) * 100).toFixed(2) : '-'}%p)`); }
done();
