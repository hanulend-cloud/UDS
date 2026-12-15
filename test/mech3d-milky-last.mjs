// Milky 는 가장 나중에, 목표에 필요한 만큼만(2026-12-15 사용자): node test/mech3d-milky-last.mjs
import { runAutoDesign, lowestEnough } from '../src/engine/mech3d/autodesign.js';
let nf = 0; const ok = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) { nf++; process.exitCode = 1; } };
const st = (Ulen, Uwid = 0.9) => ({ Ulen, Uwid, empty: false, relNoise: 0.001, seLen: 0, seWid: 0 }), obs = { targetLen: 0.8, targetWid: 0.6 };
const rows = (ms, U) => ms.map((m) => ({ milky: m, Ulen: U(m), Uwid: 0.9, eff: 1 - m / 20, ess: 1, trusted: true, margin: U(m) - 0.8 }));
const row = (milky, margin, trusted = true) => ({ milky, margin, trusted });
ok(lowestEnough([row(1, -0.01), row(1.1, 0.01), row(1.2, 0.031), row(1.3, 0.06)])?.milky === 1.2, '여유 3%p 를 넘는 가장 낮은 Milky(더 높은 값이 더 좋아도 안 올림)');
ok(lowestEnough([row(1, 0.005), row(1.1, 0.02), row(1.2, 0.01)])?.milky === 1.1, '여유 3%p 인 값이 없으면 여유가 가장 큰 것');
ok(lowestEnough([row(1, 0.05, false), row(1.1, -0.1)]) === null, '믿지 못하는 값·미달은 뺌');
const base = { count: 5, pitch: 0, shape: null };
{ // 위치 단계는 지금 Milky 에서 — 높은 Milky 를 전제로 LED 수를 정하지 않음
  const G = { ns: 2, nw: 1, ds: 1, cell: 1, w0: -0.5, L: 2, closed: false, winS: 5, area: new Float64Array([1, 1]), valid: new Uint8Array([1, 1]) }, at = [], order = [];
  const io = { basis: async (d) => { at.push(d.milky); order.push('leds'); return { cand: [0, 1, 2], maps: [0, 1, 2].map(() => Float32Array.from([1, 1])), emitted: 1 }; },
    milkyRows: async (d, ms) => { order.push('milky'); return rows(ms, (m) => 0.5 + 0.12 * m); }, verify: async (d) => ({ stats: st(0.5 + 0.12 * d.milky), eff: 1 }), progress() {}, cancelled: () => false };
  await runAutoDesign({ stages: { leds: true, milky: true }, obs, current: { ...base, milky: 1.2 }, G, line: { length: 2, closed: false }, nMax: 4 }, io);
  ok(at.join() === '1.2' && order[0] === 'leds' && order.at(-1) === 'milky', `위치 계산 Milky = 지금 값 ${at} · 순서 ${[...new Set(order)]}`); }
{ // 지금 Milky 에서 이미 통과면 올리지 않음
  const U = (m) => 0.8 + 0.02 * m, io = { milkyRows: async (d, ms) => rows(ms, U), verify: async (d) => ({ stats: st(U(d.milky)), eff: 1 - d.milky / 20 }), progress() {}, cancelled: () => false };
  const r = await runAutoDesign({ stages: { milky: true }, obs, current: { ...base, milky: 2 } }, io);
  ok(r.feasible && r.best.milky <= 2, `이미 통과 → Milky ${r.best.milky} (지금 2, 올리지 않음)`); }
{ // 창 사이 빈 구간까지 봐서 필요한 만큼만: 필요한 값 1.9(+여유) 는 1.5 창(~1.75)과 2.5 창(2.25~) 사이
  const U = (m) => 0.8 + 0.2 * (m - 1.8), io = { milkyRows: async (d, ms) => rows(ms, U), verify: async (d) => ({ stats: st(U(d.milky)), eff: 1 - d.milky / 20 }), progress() {}, cancelled: () => false };
  const r = await runAutoDesign({ stages: { milky: true }, obs, current: { ...base, milky: 0.5 } }, io);
  ok(r.feasible && Math.abs(r.best.milky - 1.95) < 0.03, `필요한 만큼만: Milky ${r.best.milky} (필요 1.8 + 여유 3%p = 1.95)`); }
{ // 고른 값이 정밀 판정에서 조금 모자라면 다음 높은 값으로 올려 통과 — 그 안이 최종안, 앞 안은 지난 후보
  const U = (m) => 0.5 + 0.12 * m, P = (m) => U(m) - 0.045;   // 정밀 값이 4.5%p 낮음
  const io = { milkyRows: async (d, ms) => rows(ms, (m) => U(m) + (m > 2.8 ? 0.02 : 0)), verify: async (d) => ({ stats: st(d.milky > 3.2 ? 0.82 : P(d.milky)), eff: 1 - d.milky / 20 }), progress() {}, cancelled: () => false };
  const io2 = { ...io, milkyRows: async (d, ms) => rows(ms, (m) => (m < 3.25 ? 0.79 : m < 3.4 ? 0.835 : 0.86)), verify: async (d) => ({ stats: st(d.milky < 3.4 ? 0.79 : 0.82), eff: 1 - d.milky / 20 }) };
  const r = await runAutoDesign({ stages: { milky: true }, obs, current: { ...base, milky: 0.5 } }, io2), k = r.steps.find((x) => x.stage === 'milkyRecheck');
  ok(r.feasible && r.best.milky >= 3.4 && r.verified.stats.Ulen === 0.82, `정밀 판정 79.0% → Milky ${r.best.milky} 로 올려 통과`);
  ok(k && k.design.milky < 3.4 && k.verified.stats.Ulen === 0.79 && !/적용\]/.test(r.reason), `앞 안(Milky ${k?.design.milky})은 지난 후보로 남음`); }
{ // 후보 단계는 통과인데 정밀 판정이 8%p 모자람(로고 예제 실측) → 모자란 만큼 Milky 를 더 올려 통과할 때까지, 상한 안에서
  const U = (m) => 0.5 + 0.12 * m, P = (m) => 0.5 + 0.08 * m, seen = [];
  const io = { milkyRows: async (d, ms) => rows(ms, U), verify: async (d) => { seen.push(d.milky); return { stats: st(0.9, P(d.milky)), eff: 1 - d.milky / 20 }; }, progress() {}, cancelled: () => false };
  const r = await runAutoDesign({ stages: { milky: true }, obs: { targetLen: 0.8, targetWid: 0.8 }, current: { ...base, milky: 0.5 } }, io);
  ok(r.feasible && r.best.milky >= 3.75 && r.best.milky <= 5, `정밀 판정 통과까지 올림: Milky ${[...new Set(seen)].join(' → ')} (필요 3.75)`);
  const top = { ...io, verify: async (d) => ({ stats: st(0.9, 0.74 + (d.milky > 3 ? -0.02 : 0)), eff: 1 }) }, r2 = await runAutoDesign({ stages: { milky: true }, obs: { targetLen: 0.8, targetWid: 0.8 }, current: { ...base, milky: 0.5 } }, top);
  const tr = r2.steps.filter((x) => x.stage === 'milkyRecheck').length;
  ok(!r2.feasible && tr === 1, `올려도 나빠지면 바로 멈춤(시도 ${tr}회)`); }
console.log(nf ? `${nf} FAIL` : 'ALL PASS');
