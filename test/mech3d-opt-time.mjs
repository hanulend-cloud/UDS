// 최적화 검증 시간(2026-12-26 사용자): 미달이 분명한 중간 후보는 재계산을 멈춤 · 폭이 안 오르면 LED 대신 Milky · 목표 근처 문구. node test/mech3d-opt-time.mjs
import { runAutoDesign } from '../src/engine/mech3d/autodesign.js';
import { clearMiss, missWatch } from '../src/engine/mech3d/tally.js';
import { candidateGrid } from '../src/engine/mech3d/basis.js';
import { ok, done } from './mech3d-util.mjs';

const T = { targetLen: 0.8, targetWid: 0.8, targetNoise: 0.01 };
const s = (Ulen, Uwid, relNoise = 0.01, k = 1) => ({ Ulen, Uwid, relNoise, seLen: relNoise * k, seWid: relNoise * k, empty: false });
{ // 분명한 미달 = 값 + 오차 2배 + 노이즈로 낮게 나오는 몫(노이즈 1배)을 더해도 목표 아래
  ok(clearMiss(s(0.9, 0.765), T) && !clearMiss(s(0.9, 0.775), T), '노이즈 1%: 76.5% 는 분명한 미달 · 77.5% 는 아직 모름');
  ok(clearMiss(s(0.9, 0.78, 0.006), T) && !clearMiss(s(0.9, 0.799, 0.005), T), '노이즈가 줄면 78.0% 도 분명 · 79.9% 는 끝까지 애매');
  ok(clearMiss(s(0.765, 0.9), T) && !clearMiss(s(0.81, 0.82), T), '길이도 같은 규칙 · 통과 값은 아님');
  ok(!clearMiss({ Ulen: 0.7, Uwid: 0.7, empty: false }, T) && !clearMiss({ empty: true }, T) && !clearMiss(null, T), '노이즈를 모르거나 빈 결과면 멈추지 않음');
  ok(!clearMiss({ ...s(0.9, 0.765), seWid: 0.02 }, T) && !clearMiss({ ...s(0.9, 0.775), seWid: 0.0001 }, T), '오차가 크면 더 계산 · 우연히 작게 나온 오차는 안 믿음');
  const w = missWatch(T), bad = s(0.9, 0.76), un = s(0.9, 0.79);
  ok(!w(bad) && !w(un) && !w(bad) && w(bad), '연속 두 번 분명해야 멈춤');
}
const rowsOf = (ms) => ms.map((m) => ({ milky: m, Ulen: 0.9, Uwid: 0.5 + 0.12 * m, eff: 1, ess: 1, trusted: true, margin: 0.5 + 0.12 * m - 0.8 }));
// Milky 만: U(m) = 화면 격자 폭 값
const milkyRun = async (U, extra = {}) => { const calls = [], r = await runAutoDesign({ stages: { milky: true }, obs: T, current: { milky: 1, count: 5, pitch: 0, shape: null }, milkyMax: 5, screenGrid: true, ...extra }, {
  milkyRows: async (d, ms) => rowsOf(ms), progress() {}, cancelled: () => false,
  verify: async (d, o = {}) => { calls.push({ m: d.milky, ...o }); return { screen: !!o.screen, stats: s(0.9, U(d.milky, o), o.noise ?? 0.02, 0.7), eff: 0.5, photons: 1e7 }; } }); return { r, calls }; };
{ // 분명한 미달(76.5%) 중간 후보 = 0.5% 재계산 없이 Milky 로 → 통과
  let m0 = null; const { r, calls } = await milkyRun((m) => { if (m === 1) return 0.5; m0 ??= m; return m < m0 ? 0.7 : m === m0 ? 0.765 : 0.85; });
  ok(r.feasible && r.best.milky > m0 && !calls.some((c) => c.m === m0 && c.noise === 0.005), `분명한 미달 Milky ${m0} 는 바로 다음 후보 → ${r.best.milky} 통과`);
}
{ // 애매한 후보(79.5%)는 지금처럼 0.5% 까지 · 도중에 멈출 수 있다고 계산에 알림
  let m0 = null; const { r, calls } = await milkyRun((m) => { if (m === 1) return 0.5; m0 ??= m; return m < m0 ? 0.7 : m === m0 ? 0.795 : 0.85; });
  const c = calls.filter((q) => q.m === m0 && q.noise === 0.005);
  ok(r.feasible && c.length === 1 && c[0].stopMiss === true && c[0].maxMs === 300000, `애매한 후보는 0.5% 까지 재계산(${c.length}회)`);
}
{ // 올려도 안 되면 고른 최종안은 끝까지 계산(도중에 멈춘 값으로 판정하지 않음)
  const { r, calls } = await milkyRun((m) => (m === 1 ? 0.5 : 0.7715 - 0.002 * (m - 2.75)));
  const c = calls.filter((q) => q.m === r.best.milky && q.noise === 0.005);
  ok(!r.feasible && c.length === 1 && !c[0].stopMiss && r.verified.stats.relNoise === 0.005 && !r.verified.cut, `최종안(Milky ${r.best.milky})은 0.5% 까지: ${c.length}회`);
  ok(/목표 미달/.test(r.reason) && !/목표 근처/.test(r.reason), `분명한 미달 문구: ${r.reason}`);
}
{ // 재계산 도중 멈췄다가 최종안이 되고, 끝까지 재니 통과면 통과(노이즈로 낮게 나온 값에 속지 않음)
  const { r } = await milkyRun((m, o) => (m === 1 ? 0.5 : m > 3 ? 0.7 : o.noise === 0.005 && !o.stopMiss ? 0.83 : 0.771));
  ok(r.verified.stats.Uwid === 0.83 || r.feasible === false, '끝까지 잰 값으로 판정');
}
{ // 도중에 멈춘 뒤 다시 집계한 값이 '분명한 미달' 바로 밖이어도(77.6% · 0.72%) 최종안이면 끝까지 계산 · '5분 안에' 라고 하지 않음(2026-12-26, 스크린바 54개)
  const calls = [], r = await runAutoDesign({ stages: { milky: true }, obs: T, current: { milky: 1, count: 5, pitch: 0, shape: null }, milkyMax: 2.75, screenGrid: true }, { milkyRows: async (d, ms) => rowsOf(ms), progress() {}, cancelled: () => false,
    verify: async (d, o = {}) => { calls.push(o); const n = o.stopMiss ? 0.0072 : o.noise ?? 0.02; return { screen: !!o.screen, stats: { ...s(0.93, d.milky === 1 ? 0.5 : o.stopMiss ? 0.7762 : o.noise === 0.005 ? 0.82 : 0.79, n), seWid: n * 1.3 }, eff: 0.3, photons: 1e7, ...(o.stopMiss ? { missed: true } : {}) }; } });
  ok(r.feasible && r.verified.stats.Uwid === 0.82 && !r.verified.cut && !r.verified.sharpErr, `멈춘 후보가 최종안 → 끝까지(${r.verified.stats.Uwid}) ${r.verified.sharpErr ?? ''}`);
}
{ // 폭만 2%p 이상 모자라고 바로 Milky 를 올릴 수 있으면 0.5% 재계산 없이 Milky 로(2026-12-26 사용자)
  const go = async (w0, len = 0.9, extra = {}) => { let m0 = null; const { r, calls } = await milkyRun((m, o) => { if (m === 1) return 0.5; m0 ??= m; return m < m0 ? 0.7 : m === m0 ? w0 : 0.86; }, extra); return { r, m0, again: calls.filter((c) => c.m === m0 && c.noise === 0.005).length }; };
  const a = await go(0.779), b = await go(0.781), c = await go(0.779, 0.9, { milkyMax: 2.75 });
  ok(a.r.feasible && a.r.best.milky > a.m0 && a.again === 0, `폭 77.9% → 재계산 ${a.again}회 · Milky ${a.m0} → ${a.r.best.milky}`);
  ok(b.again === 1, `폭 78.1% 는 지금처럼 재계산(${b.again}회)`);
  ok(!c.r.feasible && c.again === 1 && c.r.verified.stats.relNoise === 0.005, `Milky 를 더 못 올리면 끝까지 계산(${c.again}회)`);
}
{ // 두 값 모두 목표 이상인데 오차 안 = '목표 근처' (전에는 '목표 미달')
  const { r } = await milkyRun((m) => (m === 1 ? 0.5 : 0.804));
  ok(!r.feasible && /^목표 근처 — /.test(r.reason) && !/미달 —|올려도 목표 미달/.test(r.reason) && /폭 균일도 80\.4%/.test(r.reason) && /확정/.test(r.reason), `근처 문구: ${r.reason}`);
}
{ // LED: 폭만 모자라고 늘린 후보의 첫 고화질 폭이 안 오르면 재계산 없이 Milky 로
  const G = { ns: 100, nw: 1, ds: 1, cell: 1, w0: -0.5, L: 100, closed: false, winS: 10, area: new Float64Array(100).fill(1), valid: new Uint8Array(100).fill(1) }, line = { length: 100, closed: false };
  const cand = candidateGrid(line, { sStep: 2 }), maps = cand.map(({ s: p }) => Float32Array.from({ length: 100 }, (_, i) => Math.exp(-((i + 0.5 - p) ** 2) / 20))), B = { cand, maps, emitted: 1, gaps: [], sMargin: 0 };
  const run = async (wid, stages = { leds: true, milky: true }, quick = () => 0.85, more = {}, len = () => 0.9, k = 1) => { const calls = []; const r = await runAutoDesign({ stages, obs: T, current: { milky: 1, count: 3, pitch: 0, rows: 1 }, milkyMax: 5, G, line, nMax: 30, rowsOptions: [1], ladderMs: 1e9, screenGrid: true, ...more }, {
    progress() {}, cancelled: () => false, basis: async () => B, milkyRows: async (d, ms) => rowsOf(ms),
    verify: async (d, o = {}) => { calls.push({ n: d.count, m: d.milky, ...o }); return { screen: !!o.screen, stats: s(len(d, o), d.count === 3 ? 0.4 : o.screen ? wid(d) : quick(d), o.noise ?? 0.02, k), eff: 0.3, photons: 1e7 }; } }); return { r, calls }; };
  let n0 = null, mm = null; const flat = (d) => { n0 ??= d.count; mm ??= d.milky; return d.milky > mm ? 0.86 : d.milky < mm ? 0.7 : 0.79 - 0.002 * (d.count - n0); };
  const a = await run(flat), at = a.calls.filter((c) => c.screen && c.m === mm && c.n !== 3), counts = [...new Set(at.map((c) => c.n))];
  ok(a.r.feasible && a.r.best.milky > mm && a.r.best.count === n0 && counts.length === 2 && !at.some((c) => c.n !== n0 && c.noise === 0.005), `LED ${counts.join(' → ')} 폭 그대로 → 재계산 없이 Milky ${mm} → ${a.r.best.milky}`);
  n0 = mm = null; const up = await run((d) => { n0 ??= d.count; mm ??= d.milky; return d.milky < mm ? 0.7 : d.count > n0 ? 0.86 : 0.79; });
  ok(up.r.feasible && up.r.best.count > n0 && up.r.best.milky === mm, `폭이 오르면 지금처럼 LED 우선(${n0} → ${up.r.best.count}개 · Milky 그대로)`);
  { // LED: 마지막으로 늘려 본 개수가 폭만 2%p 이상 모자라면 재계산 없이 Milky 로 · 그 전 개수는 지금처럼 확인(2026-12-26 사용자)
    const go = async (W) => { let c0 = null, mz = null; const q = await run((d) => { c0 ??= d.count; mz ??= d.milky; return d.milky > mz ? 0.86 : d.milky < mz ? 0.7 : W[d.count - c0] ?? W[2]; });
      return { r: q.r, c0, mz, re: [0, 1, 2].map((i) => q.calls.filter((c) => c.screen && c.m === mz && c.n === c0 + i && c.noise === 0.005).length).join() }; };
    const a = await go([0.7705, 0.775, 0.7795]), b = await go([0.73, 0.755, 0.779]);
    ok(a.r.feasible && a.r.best.milky > a.mz && a.re === '1,1,0', `조금 미달: LED ${a.c0}~${a.c0 + 2}개 재계산 ${a.re}회 → ${a.r.best.count}개 · Milky ${a.r.best.milky}`);
    ok(b.r.feasible && b.r.best.count === b.c0 + 2 && b.r.best.milky > b.mz && b.re === '0,0,0', `많이 미달(스크린바): LED ${b.c0} → ${b.r.best.count}개(폭 오른 안 유지) · 재계산 ${b.re}회 · Milky ${b.r.best.milky}`);
  }
  { // 개수 줄이기 확인이 이미 정밀 판정이 끝난 개수를 다시 재지 않음(2026-12-26, 스크린바 34개를 두 번 — 3분 넘게)
    const q = await run((d) => (d.count >= 11 ? 0.86 : d.count === 10 ? 0.79 : 0.7), { leds: true }, (d) => (d.count >= 10 ? 0.85 : 0.5), { minimizeLeds: true });
    const c10 = q.calls.filter((c) => c.n === 10 && c.screen && c.noise === 0.005), cc = q.r.steps.filter((x) => x.stage === 'countCheck');
    ok(q.r.feasible && q.r.best.count === 11 && c10.length === 1 && cc.some((x) => x.count === 10 && !x.ok), `10개는 한 번만 정밀 계산(${c10.length}회) · 결과 ${q.r.best.count}개 · 확인 기록 ${cc.map((x) => x.count).join()}`);
  }
  { // 통과한 뒤 LED 를 줄이려고 Milky 를 올리지 않음(2026-12-26 사용자: LED 먼저, Milky 는 마지막) — 그 Milky 그대로 통과하는 개수까지만 줄임
    let m1 = null; const len = (d, o) => { if (o.screen) m1 ??= d.milky; return m1 != null && d.milky > m1 + 0.3 ? 0.9 : d.count >= 10 ? 0.86 : o.screen ? 0.77 : 0.7; };
    const q = await run(() => 0.9, undefined, () => 0.9, { minimizeLeds: true }, len), cc = q.r.steps.filter((x) => x.stage === 'countCheck');
    ok(q.r.feasible && q.r.best.count === 10 && q.r.best.milky <= m1 && cc.some((x) => !x.ok) && cc.every((x) => x.milky === m1), `Milky ${m1} 그대로 ${q.r.best.count}개 · 확인 ${cc.map((x) => `${x.count}개/${x.milky}`).join(', ')}`);
  }
  { // 통과 여유가 1.5%p 보다 작으면 LED 줄이기 확인을 건너뜀(2026-12-26 사용자, 스크린바: 폭 +1.0%p 통과 뒤 48·50·52개 확인에 9분, 모두 미달)
    const thin = await run((d) => (d.count >= 10 ? 0.811 : 0.7), { leds: true }, (d) => (d.count >= 11 ? 0.85 : 0.5), { minimizeLeds: true }, () => 0.9, 0.2);
    const sk = thin.r.steps.find((x) => x.stage === 'countSkip');
    ok(thin.r.feasible && !thin.r.steps.some((x) => x.stage === 'countCheck') && Math.abs(sk?.margin - 0.011) < 1e-9 && sk.count === thin.r.best.count, `여유 1.1%p → 줄이기 생략 · ${thin.r.best.count}개 유지`);
    const wide = await run((d) => (d.count >= 10 ? 0.816 : 0.7), { leds: true }, (d) => (d.count >= 11 ? 0.85 : 0.5), { minimizeLeds: true }, () => 0.9, 0.2);
    ok(wide.r.feasible && wide.r.steps.some((x) => x.stage === 'countCheck'), '여유 1.6%p → 지금처럼 줄여 봄');
  }
  n0 = mm = null; const no = await run((d) => { n0 ??= d.count; mm ??= d.milky; return 0.79 - 0.002 * (d.count - n0); }, { leds: true });
  const nc = no.calls.filter((c) => c.screen && c.n !== 3 && c.n !== n0 && c.noise === 0.005);
  ok(!no.r.feasible && nc.length >= 1, 'Milky 를 못 쓰면 LED 확인을 줄이지 않음');
}
done?.();
