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
  ok(r.feasible && r.best.milky >= 1.85 - 1e-9 && r.best.milky <= 1.95 + 1e-9, `형상 없이도 목표 바로 위: Milky ${r.best.milky} (필요 1.8 + 1~3%p, 0.1 안쪽은 더 안 낮춤)`); }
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
{ // 형상으로 통과한 뒤 Milky 를 다시 낮춤(2026-12-18 사용자: 사양을 만족하면 확산도 최소) — 일반 경로
  const shapeCands = [{ dt: 0, h: 0, R: 3, e: 0, c: 0 }, { dt: 0, h: 0.5, R: 3, e: 0, c: 0 }];
  // 형상 없으면 최고 여유 Milky 에서도 미달, 형상이 있으면 정밀 값 = 0.7 + 0.03·Milky(목표 80% + 1%p = 3.67). 빠른 값은 정밀보다 shift 만큼 다름
  const run = async ({ shift = 0, P = (m) => 0.7 + 0.03 * m, flat = 0.6, late = null, se = 0, full = null, mark = true, stages = { milky: true, shape: true } } = {}) => {
    const judged = [], U = (d, m) => (d.shape ? P(m) + shift : flat + 0.01 * m);
    const io = { milkyRows: async (d, ms) => rows(ms, (m) => U(d, m)), evalShapes: async (d, cs) => cs.map((cand) => ({ cand, ok: true, stats: st(cand.h ? 0.9 : 0.6), eff: 0.5 })),
      verify: async (d, o = {}) => { if (d.shape) judged.push(d.milky); if (d.shape && o.screen) full?.push(d.milky); return { stats: { ...st(d.shape ? (late ?? P)(d.milky) : flat), seLen: se }, eff: 1 - d.milky / 20, screen: mark && !!o.screen }; }, progress() {}, cancelled: () => false };
    const r = await runAutoDesign({ stages, obs, current: { ...base, milky: 2 }, shapePart: 0, curve: false, schedule: [[3, 1, 1]], shapeCands, screenGrid: !!full }, io);
    return { r, judged };
  };
  const a = await run();
  ok(a.r.feasible && a.r.best.shape && a.r.best.milky >= 3.66 && a.r.best.milky <= 4, `형상 통과 뒤 Milky ${a.judged[0]} → ${a.r.best.milky} (목표 + 1%p = 3.67)`);
  ok(a.r.steps.some((x) => x.stage === 'milkyRecheck' && x.design.milky === a.judged[0]), '처음 통과한 높은 Milky 안은 지난 후보로 남음');
  for (const shift of [-0.08, 0.04]) { const b = await run({ shift }); ok(b.r.feasible && b.r.best.milky >= 3.66 && b.r.best.milky <= 4, `빠른 값이 정밀보다 ${shift * 100}%p 달라도 보정: ${b.r.best.milky}`); }
  const c = await run({ late: (m) => (m >= 6 ? 0.7 + 0.03 * m : 0.75) });   // 빠른 값은 통과로 보이지만 정밀 판정은 미달
  ok(c.r.feasible && c.r.best.milky >= 6 && c.r.verified.stats.Ulen >= 0.8, `낮춘 안이 정밀 판정 미달이면 통과한 안을 유지: ${c.judged.join(' → ')} → ${c.r.best.milky}`);
  ok(c.judged.length <= 6, `정밀 재판정 횟수 제한: ${c.judged.length}`);
  ok(c.judged.slice(1).every((m, i, A) => A.indexOf(m) === i && (i === 0 || m > c.judged[1] + 1)), '빗나간 뒤에는 미달 값 바로 옆을 다시 재지 않음');
  // 라이트바 실측(2026-12-19): 빠른 값이 낮은 쪽에서만 크게 어긋남 — 첫 낮춤(2.15)이 조금 미달이면 그 사이를 좁혀 목표 바로 위까지(예전 6.45 → 5.88 에서 멈춤)
  { const L = (m) => 0.8 + (m < 2.4 ? 0.07 * (m - 2.4) : 0.06 * (1 - Math.exp(-(m - 2.4) / 1.2))), q = await run({ late: L, P: (m) => 0.86 - 0.004 * Math.max(0, 6 - m), flat: 0.6 });
    const g = L(q.r.best.milky) - 0.8; ok(q.r.feasible && g >= 0.01 && g <= 0.03, `미달·통과 사이를 좁힘: ${q.judged.map((m) => m.toFixed(2)).join(' → ')} → ${q.r.best.milky} (여유 ${(g * 100).toFixed(1)}%p)`); }
  { const G = { ns: 2, nw: 1, ds: 1, cell: 1, w0: -0.5, L: 2, closed: false, winS: 5, area: new Float64Array([1, 1]), valid: new Uint8Array([1, 1]) }, P = (m) => 0.7 + 0.03 * m;   // LED 단계에서 목표를 넘어 Milky·형상을 건너뛰어도 Milky 는 최소로
    const io = { basis: async () => ({ cand: [0, 1, 2], maps: [0, 1, 2].map(() => Float32Array.from([1, 1])), emitted: 1 }), milkyRows: async (d, ms) => rows(ms, P), verify: async (d) => ({ stats: st(P(d.milky)), eff: 1 }), progress() {}, cancelled: () => false, skip() {} };
    const r = await runAutoDesign({ stopOnTarget: true, stages: { leds: true, milky: true, shape: true }, obs, current: { ...base, milky: 6 }, G, line: { length: 2, closed: false }, nMax: 4, shapePart: 0, curve: false, schedule: [[3, 1, 1]], shapeCands }, io), s = r.steps.find((x) => x.stage === 'targetMet');
    ok(r.feasible && r.best.milky >= 3.66 && r.best.milky <= 4 && s?.after === 'leds' && s.skipped.join() === 'shape', `LED 만으로 통과해도 Milky 6 → ${r.best.milky} · 건너뜀 = ${s?.skipped}`); }
  // 2026-12-20 라이트바 실측: 여유 3.2%p · 오차 ±1.9%p(3분 더 재도 안 줄어듦)인 안을 '오차 2배' 조건으로 버리고 더 높은 Milky 를 골랐음
  { const q = await run({ se: 0.0187, late: (m) => (m < 3 ? 0.832 : 0.87) }); ok(q.r.feasible && q.r.best.milky < 3, `여유가 오차보다 크면 받아들임: ${q.judged.map((m) => m.toFixed(2)).join(' → ')} → ${q.r.best.milky}`); }
  { const full = [], q = await run({ full, late: (m) => (m < 3 ? 0.7 : 0.87), P: (m) => 0.86 }); ok(q.r.feasible && q.judged.some((m) => m < 3) && full.length && full.every((m) => m >= 3), `짧은 추정에서 크게 미달인 값은 정밀 계산 안 함: 정밀 ${[...new Set(full)].map((m) => m.toFixed(2))}`); }
  { const q = await run({ full: [], mark: false, P: () => 0.86 }); ok(!q.r.feasible, '고화질 계산으로 확인되지 않은 값은 목표를 넘어도 통과로 안 봄'); }
  const e = await run({ P: () => 0.815 });
  ok(e.judged.length === 1, '여유가 작은 통과안은 더 낮추지 않음');
  const f = await run({ stages: { shape: true } });
  ok(f.r.best.milky === 2, 'Milky 를 고르지 않았으면 그대로'); }
console.log(nf ? `${nf} FAIL` : 'ALL PASS');
