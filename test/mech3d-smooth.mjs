// 결과 격자 평활(LightTools 수신기 smoothing 3 bin 비교용, 2026-12-08): node test/mech3d-smooth.mjs
import { smoothAccs, tallyStats, windowProfile, regionStats } from '../src/engine/mech3d/tally.js';
import { symStats } from '../src/engine/mech3d/symmetry.js';
import { ok, done } from './mech3d-util.mjs';
import { defaultObserve, migrateMech3d } from '../src/engine/mech3d/defs.js';

const grid = (ns, nw, closed = false) => ({ ns, nw, ds: 1, cell: 1, w0: 0, closed, winS: ns, valid: new Uint8Array(ns * nw).fill(1), area: new Float64Array(ns * nw).fill(1) });
const near = (a, b, e = 1e-12) => Math.abs(a - b) < e;
const spike = (G, i, j, v = 1) => { const a = new Float64Array(G.ns * G.nw); a[i * G.nw + j] = v; return a; };

{ // 끔 = 같은 배열 그대로
  const G = grid(5, 5), a = spike(G, 2, 2);
  ok(smoothAccs(G, [a], {})[0] === a && smoothAccs(G, [a], { smooth: '' })[0] === a, '평활 끔: 원래 배열 그대로');
}
{ // 3칸 1:2:1 (길이·폭 각각) — 가운데 1/4, 옆 1/8, 대각 1/16
  const G = grid(5, 5), [b] = smoothAccs(G, [spike(G, 2, 2)], { smooth: 'tri3' }), at = (i, j) => b[i * 5 + j];
  ok(near(at(2, 2), 0.25) && near(at(2, 1), 0.125) && near(at(1, 2), 0.125) && near(at(1, 1), 0.0625) && at(0, 2) === 0, `1:2:1 커널: ${at(2, 2)} ${at(2, 1)} ${at(1, 1)}`);
}
{ // 3칸 평균 — 3×3 모두 1/9
  const G = grid(5, 5), [b] = smoothAccs(G, [spike(G, 2, 2)], { smooth: 'box3' });
  ok(near(b[2 * 5 + 2], 1 / 9) && near(b[1 * 5 + 1], 1 / 9) && b[0] === 0, '3칸 평균 커널: 1/9');
}
{ // 가장자리 = 있는 이웃끼리 다시 나눔(고른 값은 그대로)
  const G = grid(4, 6), a = new Float64Array(24).fill(3), [b] = smoothAccs(G, [a], { smooth: 'tri3' });
  ok(b.every((v) => near(v, 3)), '고른 분포는 가장자리 포함 그대로');
}
{ // 안 쓰는 칸은 이웃으로 안 쓰고 값도 0
  const G = grid(3, 5); G.valid[1 * 5 + 1] = 0;
  const a = new Float64Array(15).fill(2); a[1 * 5 + 1] = 100;
  const [b] = smoothAccs(G, [a], { smooth: 'box3' });
  ok(b[1 * 5 + 1] === 0 && near(b[1 * 5 + 2], 2), '안 쓰는 칸 제외');
}
{ // 면적이 다른 칸 — 밝기(값/면적)를 평활하고 면적을 다시 곱함
  const G = grid(1, 3); G.area[0] = 0.5; const a = Float64Array.from([1, 2, 2]);   // 밝기 2,2,2
  const [b] = smoothAccs(G, [a], { smooth: 'tri3' });
  ok(near(b[0], 1) && near(b[1], 2) && near(b[2], 2), `면적 가중: ${Array.from(b)}`);
}
{ // 닫힌 경로(링) — 길이 방향은 처음·끝이 이웃
  const G = grid(6, 1, true), [b] = smoothAccs(G, [spike(G, 0, 0)], { smooth: 'tri3' });
  ok(near(b[0], 0.5) && near(b[5], 0.25) && near(b[1], 0.25), '닫힌 경로 순환');
}
{ // 판정 통계에 반영 · 한 번만(대칭 합치기 경로도 두 번 평활 안 함)
  const G = grid(12, 9), mk = (s) => { const a = new Float64Array(G.ns * G.nw); for (let i = 0; i < G.ns; i++) for (let j = 0; j < G.nw; j++) a[i * G.nw + j] = (j === 4 ? 10 : 1) * (1 + 0.01 * s); return a; };
  const accs = [mk(0), mk(1), mk(2)], obs = { targetLen: 0.8, targetWid: 0.8, smooth: 'tri3' };
  const raw = tallyStats(G, accs, { ...obs, smooth: '' }), sm = tallyStats(G, accs, obs), pre = tallyStats(G, smoothAccs(G, accs, obs), { ...obs, smooth: '' }), sy = symStats(G, accs, obs, null, null);
  ok(sm.rawUwid > raw.rawUwid + 0.05, `폭 판정에 평활 반영: ${raw.rawUwid.toFixed(3)} → ${sm.rawUwid.toFixed(3)}`);
  ok(sm.map.every((v, k) => near(v, pre.map[k], 1e-9)) && sy.map.every((v, k) => near(v, pre.map[k], 1e-9)), '평활은 한 번만');
}
{ // 기본 = 3칸 1:2:1(2026-12-08 사용자: LT 와 가장 비슷) · 값 없는 예전 파일도 1:2:1 · 직접 끈 값('')은 그대로
  ok(defaultObserve().smooth === 'tri3', '새 프로젝트 기본 평활 = tri3');
  const a = migrateMech3d({ observe: { ...defaultObserve(), smooth: undefined } }), b = migrateMech3d({ observe: { ...defaultObserve(), smooth: '' } }), c = migrateMech3d({ observe: { ...defaultObserve(), smooth: 'x' } });
  ok(a.observe.smooth === 'tri3' && b.observe.smooth === '' && c.observe.smooth === 'tri3', `이전 파일 tri3 · 끔 유지 · 잘못된 값 tri3: ${a.observe.smooth}/${b.observe.smooth}/${c.observe.smooth}`);
}
{ // 폭 판정은 쓰는 칸(valid)의 빛·면적만 셈(2026-12-16) — 반쪽도 안 걸친 가장자리 칸은 평활에서 빛이 0 이 되는데 면적은 남아 폭이 낮게 나왔음(로고 예제 고화질 72% ↔ 89%)
  const G = grid(12, 9), bump = (i, j) => 1 + 0.001 * i + (j === 4 ? 0.1 : 0);
  for (let i = 0; i < 12; i++) if (i % 3 === 0) for (const j of [0, 8]) { G.area[i * 9 + j] = 0.4; G.valid[i * 9 + j] = 0; }   // 비스듬한 모서리: 세 줄에 한 번 40% 만 걸침
  const flat = () => Float64Array.from(G.area), accs = [flat(), flat(), flat()], obs = { targetLen: 0.8, targetWid: 0.8 };
  for (const smooth of ['', 'tri3', 'box3']) {
    const st = tallyStats(G, accs, { ...obs, smooth }), sm = smoothAccs(G, [flat()], { smooth })[0], wp = windowProfile(G, sm, 0, 12), rg = regionStats(G, accs, { ...obs, smooth }, { s0: 0, s1: 12, w0: 0, w1: 9 });
    ok(near(st.rawUwid, 1, 1e-9) && near(st.Uwid, 1, 1e-9) && near(rg.rawUwid, 1, 1e-9), `고른 밝기 + 걸친 가장자리 칸, 평활 '${smooth}': 폭 ${st.rawUwid.toFixed(3)} · 영역 ${rg.rawUwid.toFixed(3)} = 1`);
    ok(wp.every((v) => near(v, 1, 1e-9)), `폭 그래프도 고름, 평활 '${smooth}': 가장자리 ${wp[0].toFixed(3)}`);
  }
  // 안 쓰는 칸의 빛은 평활을 꺼도 폭에 안 들어감(길이 판정·대칭 합치기와 같은 규칙)
  const a = Float64Array.from(G.area, (v, k) => v * bump(Math.floor(k / 9), k % 9)), b = Float64Array.from(a, (v, k) => (G.valid[k] ? v : 0)), x = tallyStats(G, [a], obs), y = tallyStats(G, [b], obs);
  ok(near(x.rawUwid, y.rawUwid) && near(x.rawUlen, y.rawUlen), `안 쓰는 칸의 빛은 폭·길이 모두 제외: ${x.rawUwid.toFixed(4)} = ${y.rawUwid.toFixed(4)}`);
}
done();
