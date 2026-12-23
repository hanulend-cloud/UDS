// LED STEP 가상 배치: node test/mech3d-virtual-leds.mjs
import { virtualLayout, virtualEmittersAt, rotateAbout, stepLayoutOf, stepRefEmitter } from '../src/engine/mech3d/virtual-leds.js';
import { ledSPositions } from '../src/engine/mech3d/placement.js';
import { recognizeLine } from '../src/engine/mech3d/line.js';
import { bounds } from '../src/engine/mech3d/mesh.js';
import { topFaceMesh, rectTris, annulusTris, boxMesh, ok, done } from './mech3d-util.mjs';

const faces = [{ part: 0, face: 1 }];
const strip = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6), 12)], faces, [0, 0, 1]);
// LED STEP 부품: 0 = PCB(큰 판), 1·2 = LED 몸체(2×2×1.5), 3 = 기타(나사)
const pcb = boxMesh(-5, -5, 0, 110, 16, 1), led = (x) => boxMesh(x - 1, 2, 1, 2, 2, 1.5), screw = boxMesh(-4, -4, 1, 1, 1, 3);
const parts = [pcb, led(20), led(60), screw];
const step = { leds: [1, 2], pcb: 0, excluded: [], emitters: [{ part: 1, pos: [20, 3, 2.5], axis: [0, 0, 1], xAxis: [1, 0, 0] }, { part: 2, pos: [60, 3, 2.5], axis: [0, 0, 1], xAxis: [1, 0, 0] }] };
{ const v = virtualLayout({ parts, step, line: strip, count: 5, pitch: 0 }), s = ledSPositions(strip, 5, 0);
  ok(v.parts.length === 2 + 5 && v.pcb === 0 && v.leds.join() === '2,3,4,5,6' && v.parts[1] === screw, '부품: PCB·기타 유지, 원래 LED 몸체 빼고 복사 5개 뒤에');
  ok(v.emitters.length === 5 && v.emitters.every((e, k) => Math.abs(e.pos[0] - strip.fromSW(s[k], 0)[0]) < 1e-6 && Math.abs(e.pos[1] - 3) < 1e-6 && Math.abs(e.pos[2] - 2.5) < 1e-6 && e.part === v.leds[k]), '발광점: s 위치(이 직선 라인은 s 가 -x 방향), w·h 는 기준 LED 값');
  const b0 = bounds(led(20).positions), bk = bounds(v.parts[v.leds[2]].positions);
  ok([0, 1, 2, 3, 4, 5].every((i) => Math.abs(bk[i] - b0[i] - (i % 3 === 0 ? strip.fromSW(s[2], 0)[0] - 20 : 0)) < 1e-5), '몸체 복사 = 기준 몸체를 s 차이만큼 이동(직선)'); }
{ const v = virtualLayout({ parts, step: { ...step, excluded: [1] }, line: strip, count: 2, pitch: 30 });
  ok(Math.abs(Math.abs(v.emitters[1].pos[0] - v.emitters[0].pos[0]) - 30) < 1e-6 && v.ref === 2, '제외된 LED 는 기준이 안 됨 → 다음 LED 가 기준, 피치 30'); }
{ // count 0 = LED 몸체 없음(PCB·기타만) · 발광점 위치 지정(기구 최적화 ② 후보)
  const z = virtualLayout({ parts, step, line: strip, count: 0 });
  ok(z.parts.length === 2 && z.leds.length === 0 && z.emitters.length === 0 && z.pcb === 0 && z.parts[1] === screw, 'count 0: LED 몸체 없이 PCB·기타만');
  const full = virtualLayout({ parts, step, line: strip, count: 3, pitch: 10 }), s3 = full.emitters.map((e) => e.s);
  const at = virtualEmittersAt({ parts, step, line: strip, positions: s3 });
  ok(at.length === 3 && at.every((e, k) => e.part === null && e.pos.every((c, j) => Math.abs(c - full.emitters[k].pos[j]) < 1e-9) && e.axis.every((c, j) => Math.abs(c - full.emitters[k].axis[j]) < 1e-9)), 'virtualEmittersAt: 같은 s 면 전체 배치의 발광점과 같음(몸체 없음)');
  const p1 = virtualLayout({ parts, step, line: strip, positions: [s3[1]] });
  ok(p1.leds.length === 1 && p1.parts.length === 3 && Math.abs(p1.emitters[0].pos[0] - full.emitters[1].pos[0]) < 1e-9, 'positions: 지정한 s 에만 복사'); }
{ const r = rotateAbout([1, 0, 0], [0, 0, 0], [0, 0, 1], Math.PI / 2);
  ok(Math.abs(r[0]) < 1e-12 && Math.abs(r[1] - 1) < 1e-12, 'rotateAbout: d 축 90°'); }
{ // 원 라인: 기준 LED 를 라인 위 다른 각으로 옮기면 xAxis 가 접선을 따라 돈다
  const ring = recognizeLine([topFaceMesh(annulusTris(0, 0, 37, 43), 12)], faces, [0, 0, 1]);
  const em = { part: 1, pos: [40, 0, 2.5], axis: [0, 0, 1], xAxis: [0, 1, 0] }, P = [pcb, boxMesh(39, -1, 1, 2, 2, 1.5)];
  const v = virtualLayout({ parts: P, step: { leds: [1], pcb: 0, excluded: [], emitters: [em] }, line: ring, count: 4, pitch: 0 });
  ok(v.emitters.every((e) => Math.abs(Math.hypot(e.pos[0], e.pos[1]) - 40) < 0.2 && Math.abs(e.xAxis[0] * e.pos[0] + e.xAxis[1] * e.pos[1]) < 0.05 * 40), '원 라인: 반경 유지, xAxis ⟂ 반지름(접선)');
  const seam = virtualLayout({ parts: P, step: { leds: [1], pcb: 0, excluded: [], emitters: [em] }, line: ring, positions: [{ s: 0, w: -1 }, { s: 0, w: 1 }, { s: ring.length, w: -1 }, { s: ring.length, w: 1 }] });
  ok(seam.emitters.length === 4 && seam.emitters.every((e, i) => Math.abs(e.s - (i < 2 ? 0 : ring.length / 2)) < 1e-9) && new Set(seam.emitters.map((e) => e.pos.map((v) => v.toFixed(4)).join())).size === 4, '닫힌 링 이음매: s=0·s=L 중첩 두 열을 반대편으로 옮겨 LED 수 유지');
  const freeSeam = virtualLayout({ parts: P, step: { leds: [1], pcb: 0, excluded: [], emitters: [em] }, line: ring, positions: [0, 0.2 * ring.length, 0.6 * ring.length, ring.length] });
  ok(freeSeam.emitters.length === 4 && new Set(freeSeam.emitters.map((e) => e.pos.map((v) => v.toFixed(4)).join())).size === 4, '닫힌 링 자유 배치: 이음매 중복만 가장 넓은 빈 구간으로 이동 · 개수 유지');
}
{ // 원 라인: 몸체도 접선을 따라 돈다 — 접선 방향으로 긴 몸체(1×4)는 복사 뒤에도 접선 방향 길이 ≈ 4, 반지름 방향 ≈ 1
  const ring = recognizeLine([topFaceMesh(annulusTris(0, 0, 37, 43), 12)], faces, [0, 0, 1]);
  const em = { part: 1, pos: [40, 0, 2.5], axis: [0, 0, 1], xAxis: [0, 1, 0] }, P = [pcb, boxMesh(39.5, -2, 1, 1, 4, 1.5)];
  const v = virtualLayout({ parts: P, step: { leds: [1], pcb: 0, excluded: [], emitters: [em] }, line: ring, count: 4, pitch: 0 });
  const ext = (Q, a) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < Q.length; i += 3) { const t = Q[i] * a[0] + Q[i + 1] * a[1]; lo = Math.min(lo, t); hi = Math.max(hi, t); } return hi - lo; };
  ok(v.leds.every((k, i) => { const e = v.emitters[i], r = Math.hypot(e.pos[0], e.pos[1]), rad = [e.pos[0] / r, e.pos[1] / r], tan = [-rad[1], rad[0]], Q = v.parts[k].positions;
    return Math.abs(ext(Q, tan) - 4) < 0.3 && Math.abs(ext(Q, rad) - 1) < 0.3; }), '원 라인: 복사 몸체가 접선을 따라 회전(긴 쪽 = 접선)'); }
{ // 기준 LED 가 중심선에서 벗어나 있으면(w0 ≠ 0) 복사도 같은 w 오프셋
  const off = (x) => boxMesh(x - 1, 3.5, 1, 2, 2, 1.5), P = [pcb, off(20), off(60)];
  const stp = { leds: [1, 2], pcb: 0, excluded: [], emitters: [{ part: 1, pos: [20, 4.5, 2.5], axis: [0, 0, 1], xAxis: [1, 0, 0] }] };
  const v = virtualLayout({ parts: P, step: stp, line: strip, count: 4, pitch: 0 }), c = strip.fromSW(strip.length / 2, 0)[1];
  ok(Math.abs(c - 3) < 0.2 && v.emitters.every((e) => Math.abs(e.pos[1] - 4.5) < 1e-6) && v.leds.every((k) => { const b = bounds(v.parts[k].positions); return Math.abs(b[1] - 3.5) < 1e-5 && Math.abs(b[4] - 5.5) < 1e-5; }), 'w0 ≠ 0: 발광점·몸체가 기준 LED 의 중심선 오프셋 유지'); }
{ // stepLayoutOf: 원래/가상 하나로
  const o = stepLayoutOf({ parts, step: { ...step, excluded: [2], virtual: null }, line: strip });
  ok(o.parts === parts && o.virtual === null && o.leds.join() === '1,2' && o.excluded.join() === '2' && o.emitters.length === 1 && o.emitters[0].part === 1 && o.pcb === 0, '원래 배치: 부품 그대로 · 제외 뺀 발광점');
  const n = stepLayoutOf({ parts, step: { ...step, virtual: { count: 3, pitch: 0 } }, line: null });
  ok(n.virtual === null && n.parts === parts, '라인 없음 → 원래 배치');
  const v = stepLayoutOf({ parts, step: { ...step, excluded: [1], virtual: { count: 3, pitch: 10 } }, line: strip });
  ok(v.virtual?.count === 3 && v.parts.length === 5 && v.leds.join() === '2,3,4' && v.excluded.length === 0 && v.emitters.length === 3 && v.ref === 2 && v.pcb === 0, '가상 배치: 복사 3개 · 제외 없음');
  const e = stepLayoutOf({ parts, step: { ...step, emitters: [], virtual: { count: 3, pitch: 0 } }, line: strip });
  ok(e.virtual === null && e.err && e.emitters.length === 0, '기준 LED 없음 → 원래 배치 + 오류 문구');
  const t = stepLayoutOf({ parts, step: { ...step, virtual: { count: 3, pitch: 80 } }, line: strip });
  ok(t.virtual === null && /라인 길이/.test(t.err ?? '') && t.parts === parts && t.emitters.length === 2, `피치가 너무 김 → 원래 배치 + 오류: ${t.err}`); }
ok(stepRefEmitter({ excluded: [1], emitters: [{ part: 0, needsCheck: true }, { part: 1 }, { part: 2 }] })?.part === 2 && stepRefEmitter({ emitters: [] }) === null && stepRefEmitter(null) === null, 'stepRefEmitter: 확인 필요·제외 아닌 첫 발광점');
{ // 폭 방향 2열: 기준 w0 ± δ(w0 ≠ 0 이면 그 오프셋 유지) · 2·count 개 · 순서 s 오름차순, −δ → +δ
  const off = (x) => boxMesh(x - 1, 3.5, 1, 2, 2, 1.5), P = [pcb, off(20), off(60)];
  const stp = { leds: [1, 2], pcb: 0, excluded: [], emitters: [{ part: 1, pos: [20, 4.5, 2.5], axis: [0, 0, 1], xAxis: [1, 0, 0] }] };
  const v = virtualLayout({ parts: P, step: stp, line: strip, count: 3, pitch: 20, rows: 2, rowGap: 1 }), w0 = strip.toSW(20, 4.5)[1], s = ledSPositions(strip, 3, 20);
  const ok2 = v.emitters.length === 6 && v.leds.length === 6 && v.emitters.every((e, k) => { const q = strip.fromSW(s[k >> 1], w0 + (k & 1 ? 1 : -1)); return Math.abs(e.s - s[k >> 1]) < 1e-9 && Math.abs(e.pos[0] - q[0]) < 1e-6 && Math.abs(e.pos[1] - q[1]) < 1e-6 && Math.abs(e.pos[2] - 2.5) < 1e-6; });
  const ys = v.emitters.map((e) => e.pos[1].toFixed(2));
  ok(ok2 && new Set(ys).size === 2 && ys.includes('3.50') && ys.includes('5.50'), `2열 발광점: y ${ys.join()}`);
  ok(v.leds.every((k, i) => { const b = bounds(v.parts[k].positions), e = v.emitters[i]; return Math.abs(b[1] - (e.pos[1] - 1)) < 1e-5 && Math.abs(b[4] - (e.pos[1] + 1)) < 1e-5 && Math.abs((b[0] + b[3]) / 2 - e.pos[0]) < 1e-5; }), '2열 몸체 = 발광점 따라 이동');
  const at = virtualEmittersAt({ parts: P, step: stp, line: strip, positions: [{ s: s[1], w: 1 }] });
  { // 후보 순서 그대로(2026-11-16): 위치 후보 격자는 w 줄마다 s 순서 — 정렬해서 돌려주면 후보와 지도가 어긋나 ① 위치/개수 예상값이 모두 0 근처가 됐음(11-09 부터, LED STEP)
    const grid = [1, -1].flatMap((w) => [s[2], s[0], s[1]].map((sv) => ({ s: sv, w }))), eg = virtualEmittersAt({ parts: P, step: stp, line: strip, positions: grid });
    const one = (q) => virtualEmittersAt({ parts: P, step: stp, line: strip, positions: [q] })[0];
    ok(eg.length === grid.length && eg.every((e, k) => e.pos.every((c, a) => Math.abs(c - one(grid[k]).pos[a]) < 1e-9)), '후보 발광점: 넘긴 순서 그대로, 후보마다 하나'); }
  ok(at.length === 1 && at[0].pos.every((c, j) => Math.abs(c - v.emitters[3].pos[j]) < 1e-9), 'positions {s, w}: w = 기준 w0 에서의 오프셋');
  const big = virtualLayout({ parts: P, step: stp, line: strip, count: 1, rows: 2, rowGap: 9 }), hw = strip.width / 2 - 0.5;
  ok(Math.abs(Math.abs(big.emitters[1].pos[1] - big.emitters[0].pos[1]) - 2 * hw) < 1e-6, `열 간격 제한 ±${hw.toFixed(2)}`);
  const one = virtualLayout({ parts: P, step: stp, line: strip, count: 3, pitch: 20, rows: 1, rowGap: 1 });
  ok(one.emitters.length === 3 && one.emitters.every((e) => Math.abs(e.pos[1] - 4.5) < 1e-6), '1열이면 열 간격 무시');
  const L = stepLayoutOf({ parts: P, step: { ...stp, virtual: { count: 3, pitch: 20, rows: 2, rowGap: 1 } }, line: strip });
  ok(L.emitters.length === 6 && L.leds.length === 6 && L.virtual.rows === 2, 'stepLayoutOf: virtual.rows·rowGap 전달'); }
{ // 관측 좌표가 PCB 와 기울어 있을 때(꺾인 확산판 — 14.5°) 2열의 폭 오프셋은 PCB 면(LED 축 ⟂) 안으로: 두 열 높이 같음 · 간격 = 2δ
  // (전에는 관측 u 축을 따라가 한 열은 PCB 속 0.6 mm, 다른 열은 0.6 mm 위 — 간섭 13건, 2026-10-30)
  const a = 0.2531, tilt = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6), 12)], faces, [-Math.sin(a), 0, Math.cos(a)]);
  const v = virtualLayout({ parts, step, line: tilt, count: 2, pitch: 40, rows: 2, rowGap: 2 });
  const z = v.emitters.map((e) => e.pos[2]), same = v.emitters.filter((e) => Math.abs(e.s - v.emitters[0].s) < 1e-9);
  const gap = Math.hypot(...same[0].pos.map((c, k) => c - same[1].pos[k]));
  // 관측 라인 점에서 관측 방향 d 로 PCB 면까지 — 길이 방향이 기울면 피치는 40/cos, 폭(열)은 그대로 2δ(여기서는 폭 축이 수평)
  const pitch = Math.abs(v.emitters[2].pos[0] - v.emitters[0].pos[0]);
  ok(z.every((x) => Math.abs(x - 2.5) < 1e-6) && same.length === 2 && Math.abs(gap - 4) < 1e-6 && Math.abs(pitch - 40 / Math.cos(a)) < 1e-6, `기울어진 관측 좌표: 높이 ${z.map((x) => x.toFixed(3))} · 열 간격 ${gap.toFixed(3)} · 피치 ${pitch.toFixed(3)}`);
  const tw = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6), 12)], faces, [0, -Math.sin(a), Math.cos(a)]), w2 = virtualLayout({ parts, step, line: tw, count: 2, pitch: 40, rows: 2, rowGap: 2 });
  const sw = w2.emitters.filter((e) => Math.abs(e.s - w2.emitters[0].s) < 1e-9), gw = Math.hypot(...sw[0].pos.map((c, k) => c - sw[1].pos[k]));
  ok(w2.emitters.every((e) => Math.abs(e.pos[2] - 2.5) < 1e-6) && Math.abs(gw - 4 / Math.cos(a)) < 1e-6, `폭 방향이 기운 경우(실제 도면): 두 열 높이 같음 · 열 간격 ${gw.toFixed(3)} = 2δ/cos`);
  const v0 = virtualLayout({ parts, step, line: strip, count: 2, pitch: 40, rows: 2, rowGap: 2 }), g0 = Math.hypot(...v0.emitters[0].pos.map((c, k) => c - v0.emitters[1].pos[k]));
  ok(v0.emitters.every((e) => Math.abs(e.pos[2] - 2.5) < 1e-6) && Math.abs(g0 - 4) < 1e-6, '평행(기울지 않음) = 기존과 같음');
}
{
  const { ledMounts, xyPositions } = await import('../src/engine/mech3d/virtual-leds.js');
  const { manualLeds } = await import('../src/engine/mech3d/placement.js');
  const { migrateMech3d } = await import('../src/engine/mech3d/defs.js');
  const ring = recognizeLine([topFaceMesh(annulusTris(0, 0, 37, 43), 12)], faces, [0, 0, 1]);
  const e = { part: 1, pos: [40, 0, 2.5], axis: [-1, 0, 0], xAxis: [0, 1, 0] };
  const src = { leds: [1], pcb: 0, excluded: [], emitters: [e] };
  const P = [pcb, boxMesh(39.5, -2, 1, 1, 4, 1.5)];
  const targets = [0.05, 0.3, 0.55, 0.8].map(f => ({ s: ring.length * f, w: 0.5 }));
  const mounts = ledMounts(ring, [e], src);
  const locked = xyPositions(ring, targets, mounts, { lockRotation: true });
  const fixed = stepLayoutOf({ parts: P, step: { ...src, virtual: { positions: JSON.parse(JSON.stringify(locked)) } }, line: ring });
  ok(fixed.emitters.length === targets.length && fixed.emitters.every(q =>
    q.pos[2] === e.pos[2] && q.axis.every((v,j) => v === e.axis[j]) && q.xAxis.every((v,j) => v === e.xAxis[j]) &&
    P[1].positions.every((v,j) => Math.abs(fixed.parts[q.part].positions[j] - q.pos[j%3] - v + e.pos[j%3]) < 1e-4)),
    '회전 고정 링 배치의 LED 축과 실물 정점은 평행 이동만 허용');
  const positions = xyPositions(ring, targets, mounts);
  const grid = virtualEmittersAt({ parts: P, step: src, line: ring, positions: xyPositions(ring, targets, mounts, true) });
  const model = { light: { kind: 'step', step: { ...src, virtual: { positions } } }, parts: [] };
  const saved = JSON.parse(JSON.stringify(model));
  migrateMech3d(saved);
  const stepSaved = saved.light.step;
  const layout = stepLayoutOf({ parts: P, step: stepSaved, line: ring });
  const equal = (a,b) => a.every((v,j) => Math.abs(v-b[j]) < 1e-6);
  ok(!layout.err && layout.emitters.length === 4 && layout.emitters.every((q,i) =>
    equal(q.pos, grid[i].pos) && equal(q.axis,grid[i].axis) && equal(q.xAxis,grid[i].xAxis) && q.pos[2] === e.pos[2]), '링: 후보와 저장 후 배치가 같고 Z 높이 유지');
  // 링에서는 LED 가 경로를 따라 돎(2026-12-18 사용자: 회전 기능은 살려 둠) — 기준 LED 처럼 모두 안쪽(중심)을 봄
  const inward = (p, a) => { const r = Math.hypot(p[0], p[1]); return a[0] * -p[0] / r + a[1] * -p[1] / r; }, rot = (t) => [Math.cos(t), Math.sin(t)];
  ok(layout.emitters.every(q => inward(q.pos, q.axis) > 0.99999 && Math.abs(q.axis[0] * q.xAxis[0] + q.axis[1] * q.xAxis[1]) < 1e-6), '링: 옮긴 LED 의 발광축이 모두 중심을 봄 · X축도 함께 돎');
  ok(layout.emitters.every(q => { const t = Math.atan2(q.pos[1], q.pos[0]), [c, s] = rot(t), Q = layout.parts[q.part].positions;
    return P[1].positions.every((_, j) => { if (j % 3) return true; const x = P[1].positions[j] - e.pos[0], y = P[1].positions[j + 1] - e.pos[1];
      return Math.abs(Q[j] - q.pos[0] - (x * c - y * s)) < 1e-4 && Math.abs(Q[j + 1] - q.pos[1] - (x * s + y * c)) < 1e-4; }); }), '링: 직사각형 몸체도 발광축과 같은 각도로 돎');
  const again = ledMounts(ring, layout.emitters, stepSaved), re = virtualEmittersAt({ parts: P, step: stepSaved, line: ring, positions: xyPositions(ring, targets.map(q => ({ ...q, s: q.s + 3 })), again) });
  ok(again.every(q => q.mount.source === 1) && re.every(q => inward(q.pos, q.axis) > 0.99999), '다시 최적화해도 회전이 쌓이지 않고 중심을 봄');
  const parallel = [0, 0.25, 0.5, 0.75].map((f, i) => { const [x, y] = ring.fromSW(ring.length * f, 0); return { part: i + 1, pos: [x, y, 2.5], axis: [0, 0, 1], xAxis: [1, 0, 0] }; });
  const pm = xyPositions(ring, [0.1, 0.4, 0.6, 0.9].map(f => ({ s: ring.length * f })), ledMounts(ring, parallel, { ...src, leds: [1,2,3,4], emitters: parallel }));
  const dA = pm.map(q => { const [tx, ty] = ring.tangentAt(q.s), x = q.mount.xAxis; return Math.atan2(tx * x[1] - ty * x[0], tx * x[0] + ty * x[1]); });
  ok(dA.every(x => Math.abs(Math.atan2(Math.sin(x - dA[0]), Math.cos(x - dA[0]))) < 1e-6), '링: 원본이 모두 같은 방향이어도 새 배치는 경로 기준 각도가 같음');
  const opp = { ...step, emitters: [step.emitters[0], { ...step.emitters[1], axis: [0, 0, -1], xAxis: [-1,0,0], pos: [60,3,3] }] };
  const m = ledMounts(strip, opp.emitters, opp);
  const mixed = [{ ...m[0], s:0 }, { ...m[1], s:100 }];
  const targets3 = [5,10,95], simultaneous = xyPositions(strip, targets3, mixed);
  ok(simultaneous.every((q,i) => q.mount === mixed[i < 2 ? 0 : 1].mount && q.mount === xyPositions(strip,[targets3[i]],mixed)[0].mount), '혼합 방향 LED 후보와 최종 배치의 원본 일치');
  const two = xyPositions(strip, m.map(q => ({ s: q.s + 1, w: 0.4 })), m);
  const moved = virtualLayout({ parts, step: opp, line: strip, positions: two });
  ok(moved.emitters.every(q => {
    const orig = opp.emitters[q.mount.source - 1];
    return equal(q.axis,orig.axis) && equal(q.xAxis,orig.xAxis) && q.pos[2] === orig.pos[2];
  }) && new Set(moved.emitters.map(q => q.mount.source)).size === 2, '서로 다른 실장 방향과 Z 높이를 개별 유지');
  const manual = { count: 1, pcb: { kind: 'depth', depth: 7 }, side: 'left' };
  const origin = manualLeds(ring, manual)[0];
  const manualOut = manualLeds(ring, { ...manual, positions: xyPositions(ring, targets, ledMounts(ring,[origin])) });
  ok(manualOut.every(q => (q.axis[0] * q.pos[0] + q.axis[1] * q.pos[1]) / Math.hypot(q.pos[0], q.pos[1]) * Math.sign(origin.axis[0] * origin.pos[0] + origin.axis[1] * origin.pos[1]) > 0.999 && q.pos[2] === origin.pos[2]), '직접 배치 측면 LED도 링을 따라 돎 · Z 유지');
}
done();
