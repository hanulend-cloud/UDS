// 형상 종류별로 입광면 후보가 실제로 움직이는가(2026-11-05): node test/shape-room.mjs
// 재발 방지: 입광면이 다른 부품에 닿아 있으면 모드 후보가 전부 간섭으로 탈락해 형상이 조용히 안 움직였음(기본 예제 11/11).
// 조건: 모든 모드·양방향에서 (1) 간섭 없음 (2) 살두께 지킴 (3) 움직일 여유가 있는 형상이면 실제로 움직임
import { edgeCandidates, swingCandidates, lensCandidates, sideLitEnds, wedgeCandidates, fieldThickness, fieldRoom, clampField, deformPart, refinedFor, heightsFor, partFrame, lineVarH, minThickness } from '../src/engine/mech3d/shape-opt.js';
import { shapeModes } from '../src/engine/mech3d/autodesign.js';
import { newInterference, interferenceKeys } from '../src/engine/mech3d/clearance.js';
import { transformMesh } from '../src/engine/mech3d/xform.js';
import { insidePart } from '../src/engine/mech3d/checks.js';
import { buildBvh } from '../src/engine/mech3d/bvh.js';
import { boxMesh, ok, done } from './mech3d-util.mjs';

const F0 = { u: [1, 0, 0], v: [0, 1, 0], d: [0, 0, 1] }, L = 100, W = 8, ns = 21, nw = 5, minWall = 0.8, ledS = [10, 30, 50, 70, 90], A = 1.5;
const path = Array.from({ length: L + 1 }, (_, i) => [i, 0]), P = { path, halfW: W, closed: false, L };
const plate = (t = 2) => boxMesh(0, -W, 0, L, 2 * W, t);
const leds = (top) => ledS.map((x) => boxMesh(x - 2, -2, top - 1, 4, 4, 1));

function run(part, others, lp = [], F = F0) {
  const H = heightsFor(part, F, 0.5), T = fieldThickness(H, P, ns, nw), room = fieldRoom(H, P, F, ns, nw, [...others, ...lp]), rows = [];
  const zero = { dt: 0, h: 0, R: 1, e: 0, c: 0, centers: [], cell: 0.5, path, halfW: W, closed: false, L, ell: 20, frame: F };
  const before = new Map(); for (const [k, v] of interferenceKeys(part, others, lp, [])) before.set(k, v ?? 0);
  for (const md of shapeModes(ledS, L, W, false, ns, nw)) for (const sign of [1, -1]) {
    const kF = clampField({ ns, nw, v: md.v.map((x) => sign * A * x) }, T, minWall, H.t0 / 2, room), mod = { ...zero, kF }, peak = Math.max(...kF.v.map(Math.abs));
    const mesh = deformPart(refinedFor(part, F, [], 1, 0.125, lineVarH(mod)), F, H, mod);
    rows.push({ name: md.name, sign, peak, kF, clash: newInterference(mesh, others, lp, before, 0.05), thin: minThickness(H, mod) });
  }
  return { rows, room, T, H };
}
const clean = (R) => R.rows.filter((r) => r.clash != null).map((r) => `${r.name}${r.sign > 0 ? '+' : '−'}:${r.clash}`);
const moved = (R) => new Set(R.rows.filter((r) => r.peak > 0.01).map((r) => r.name)).size;
const cases = [
  ['아래 판에 맞닿음(기본 예제)', plate(), [boxMesh(0, -W, -3, L, 2 * W, 3)], [], 11],
  ['아래 판과 틈 1 mm', plate(), [boxMesh(0, -W, -4, L, 2 * W, 3)], [], 11],
  ['LED 몸체가 입광면에 닿음', plate(), [], leds(0), 11],
  ['LED 가 입광면에 0.3 mm 박힘', plate(), [], leds(0.3), 11],
  ['받침 벽 위에 얹힘(가운데 빔)', plate(), [boxMesh(0, -W, -3, 2, 2 * W, 3), boxMesh(98, -W, -3, 2, 2 * W, 3)], [], 11],
  ['상자 바닥·옆벽에 끼움', plate(), [boxMesh(-2, -W - 2, -3, L + 4, 2 * W + 4, 3), boxMesh(-2, -W - 2, 0, 2, 2 * W + 4, 2), boxMesh(L, -W - 2, 0, 2, 2 * W + 4, 2)], [], 11],
  ['옆면 4개가 케이스 벽에 끼움(기본 예제 부품 2)', plate(), [boxMesh(-2, -W - 2, -6, L + 4, 2 * W + 4, 5.9), boxMesh(-2, -W - 2, -0.1, 2, 2 * W + 4, 2.1), boxMesh(L, -W - 2, -0.1, 2, 2 * W + 4, 2.1), boxMesh(0, -W - 2, -0.1, L, 2, 2.1), boxMesh(0, W, -0.1, L, 2, 2.1)], [], 11],
  ['얇은 판(1.2 mm)에 맞닿음', plate(1.2), [boxMesh(0, -W, -3, L, 2 * W, 3)], [], 11],
];
for (const [name, part, others, lp, want] of cases) {
  const R = run(part, others, lp), c = clean(R);
  ok(!c.length, `${name}: 간섭 없음${c.length ? ` (${c.slice(0, 3).join(', ')})` : ''}`);
  ok(R.rows.every((r) => r.thin >= minWall - 0.01), `${name}: 살두께 ≥ ${minWall} (최소 ${Math.min(...R.rows.map((r) => r.thin)).toFixed(2)})`);
  ok(moved(R) === want, `${name}: 모드 ${want}개 모두 움직임(${moved(R)}개)`);
}
{ // 기울어진 판(10°) — 관측 방향과 입광면 법선이 달라도 같음
  const rot = (m) => transformMesh(m, [0, 0, 0], [0, 10, 0]), part = rot(plate()), F = partFrame(part, F0), R = run(part, [rot(boxMesh(0, -W, -3, L, 2 * W, 3))], [], F);
  ok(!clean(R).length && moved(R) === 11, `기울어진 판 맞닿음: 간섭 ${clean(R).length} · 움직인 모드 ${moved(R)}`);
}
{ // 충분히 떨어져 있으면 지금까지와 똑같아야 함(굴곡 확산판처럼 잘 되던 도면이 바뀌면 안 됨)
  const part = plate(), H = heightsFor(part, F0, 0.5), T = fieldThickness(H, P, ns, nw), room = fieldRoom(H, P, F0, ns, nw, [boxMesh(0, -W, -9, L, 2 * W, 3)]);
  const md = shapeModes(ledS, L, W, false, ns, nw)[0], kF = { ns, nw, v: md.v.map((x) => A * x) };
  ok(JSON.stringify(clampField(kF, T, minWall, H.t0 / 2, room)) === JSON.stringify(clampField(kF, T, minWall, H.t0 / 2)), '틈이 넉넉하면 제한 없음 = 예전과 동일');
  ok(JSON.stringify(clampField(kF, T, minWall, H.t0 / 2, fieldRoom(H, P, F0, ns, nw, []))) === JSON.stringify(clampField(kF, T, minWall, H.t0 / 2)), '주변 부품 없음 = 예전과 동일');
}
{ // 입광면 쪽 여유: 맞닿음 = 0, 틈 = 틈 − 여유, 위쪽 부품은 제한 아님
  const part = plate(), H = heightsFor(part, F0, 0.5), at = (m) => fieldRoom(H, P, F0, ns, nw, m);
  ok(at([boxMesh(0, -W, -3, L, 2 * W, 3)]).every((v) => v === 0), '맞닿음 → 더할 여유 0');
  ok(at([boxMesh(0, -W, -4, L, 2 * W, 3)]).every((v) => Math.abs(v - 0.98) < 1e-6), '틈 1 mm → 0.98');
  ok(at([boxMesh(0, -W, 2, L, 2 * W, 3)]).every((v) => v === Infinity), '위쪽(관측 쪽) 부품은 제한 아님');
  const pk = at([boxMesh(40, -2, -1, 4, 4, 1)]);
  ok(pk.some((v) => v === 0) && pk.some((v) => v === Infinity), '일부만 닿으면 그 자리만 0');
}
{ // 움직일 여유가 전혀 없는 판(살두께 = 두께 + 맞닿음) — 간섭 없이 '안 움직임'으로 끝남(원인은 결과 문구로)
  const R = run(plate(0.8), [boxMesh(0, -W, -3, L, 2 * W, 3)]);
  ok(!clean(R).length && moved(R) === 0, `0.8 mm 판 맞닿음: 움직일 곳 없음(모드 ${moved(R)}개)`);
}
{ // 안/밖 판정: 광선이 모서리·꼭짓점을 정확히 지나도 틀리면 안 됨(기본 예제: 빈 공간의 점이 케이스 안으로 판정 → 끝단 모드 간섭 오탐)
  const solid = (m) => ({ ...m, bvh: buildBvh(m.positions, m.triangles) }), d = [0.48, 0.6, 0.64];
  const wall = solid(boxMesh(0, 18, 0, 120, 2, 12)), P0 = [8.947916666666666, 16.125, 10];   // 첫 광선이 윗모서리(y=18, z=12)를 정확히 지남
  ok(Math.abs(P0[2] + d[2] * ((18 - P0[1]) / d[1]) - 12) < 1e-9, '시험 점: 광선이 모서리를 정확히 지남');
  ok(!insidePart(wall, P0), '모서리를 지나는 바깥 점 = 밖');
  ok(insidePart(wall, [60, 19, 6]) && !insidePart(wall, [60, 17, 6]) && !insidePart(wall, [60, 19, 13]), '보통 점은 그대로');
  let bad = 0; const box = solid(boxMesh(0, 0, 0, 8, 8, 8));   // 격자 점에서 쏘면 모서리·꼭짓점을 자주 지남
  for (let i = -8; i <= 24; i++) for (let j = -8; j <= 24; j++) for (let k = -8; k <= 24; k++) { const p = [i / 2 + 1e-9, j / 2 + 1e-9, k / 2 + 1e-9], inside = p.every((v) => v > 0 && v < 8); if (p.some((v) => Math.abs(v) < 1e-6 || Math.abs(v - 8) < 1e-6)) continue; if (insidePart(box, p) !== inside) bad++; }
  ok(bad === 0, `격자 점 안/밖 오판 ${bad}개`);
}
{ // 빠른 형상(2026-11-05): 두께(간섭·살두께 범위) × LED 중심 렌즈 후보
  const L3 = lensCandidates({ thick: 2, minWall: 0.8, pitch: 12, roomOut: 1.5 });
  const dts = [...new Set(L3.map((q) => q.dt))].sort((a, b) => a - b), Rs = new Set(L3.filter((q) => q.h > 0).map((q) => q.R));
  ok(L3[0].dt === 0 && L3[0].h === 0, '첫 후보 = 변경 없음');
  ok(dts.at(-1) === 1.5 && dts.includes(1) && dts[0] < 0 && dts[0] >= -(2 - 0.8), `두께 범위 ${dts.join(', ')}: 더하기 = 앞 여유까지, 빼기 = 살두께까지`);
  ok(L3.every((q) => 2 + q.dt - q.h >= 0.8 - 1e-9), '어느 후보든 LED 위 남는 두께 ≥ 최소 살두께');
  ok(Rs.size === 3 && Math.min(...Rs) === 1.5 && Math.max(...Rs) === 6, `반경 ${[...Rs].join(', ')}: 겹치지 않는 범위(피치 ½ 까지)`);
  const deep = L3.filter((q) => q.dt === 1.5), near = L3.filter((q) => q.dt === 0);
  ok(Math.max(...deep.map((q) => q.h)) > Math.max(...near.map((q) => q.h)), '두꺼워지면 렌즈를 더 깊게 팔 수 있음');
  ok(L3.some((q) => q.dt > 0 && q.h === 0), '렌즈 없이 두께만 바꾸는 후보도 있음');
  { const wide = lensCandidates({ thick: 1.15, minWall: 0.8, pitch: 12, roomOut: 6.24 }), up = [...new Set(wide.map((q) => q.dt))].filter((v) => v > 0).sort((a, b) => a - b);
    ok(up.join() === '0.575,1.15,2.3,6.24', `앞 여유가 커도 작은 쪽을 촘촘히: 두께 +${up.join(', +')}`);
    ok(wide.length <= 42, `후보 수 ${wide.length} ≤ 42(빠른 탐색)`); }

  ok(new Set(L3.map((q) => JSON.stringify(q))).size === L3.length, '중복 후보 없음');
  const none = lensCandidates({ thick: 0.8, minWall: 0.8, pitch: 12, roomOut: 0 });
  ok(none.length === 0, '살두께 여유도 앞 여유도 없으면 후보 없음');
  const out = lensCandidates({ thick: 0.8, minWall: 0.8, pitch: 12, roomOut: 1 });
  ok(out.length > 0 && out.every((q) => q.dt >= 0), '지금은 살두께 여유가 없어도 두꺼워질 수 있으면 후보 있음');
  ok(Math.max(...lensCandidates({ thick: 2, minWall: 0.8, pitch: 12 }).map((q) => q.dt)) === 0, '앞 여유를 모르면 두껍게 하지 않음');
}
{ // 스윙(2026-11-05): 형상을 크게 바꿔 보는 소수 후보 — 가능성만 빠르게. 맨 앞 = 변경 없음
  const S = swingCandidates({ thick: 1.15, minWall: 0.8, pitch: 11.6, roomOut: 6.24 });
  ok(S[0].h === 0 && S[0].dt === 0 && S.length <= 10 && S.length >= 6, `후보 ${S.length}개`);
  ok(S.some((q) => q.dt === 1.15 && q.h > 1 && q.R === 5.8), '두께 +1배 · 깊은 렌즈(예제에서 효과가 컸던 형상)가 들어 있음');
  ok(S.some((q) => q.dt === 6.24) && S.some((q) => q.dt === 2.3) && S.some((q) => q.dt === 0 && q.h > 0) && S.some((q) => q.dt > 0 && q.h === 0), '렌즈만 · 두께만 · 2배 · 간섭 직전까지 크게');
  ok(S.every((q) => 1.15 + q.dt - q.h >= 0.8 - 1e-9), '남는 두께 ≥ 최소 살두께');
  ok(new Set(S.map((q) => JSON.stringify(q))).size === S.length, '중복 없음');
  ok(swingCandidates({ thick: 0.8, minWall: 0.8, pitch: 12, roomOut: 0 }).length === 0, '여유가 없으면 후보 없음');
  const tiny = swingCandidates({ thick: 2, minWall: 0.8, pitch: 12, roomOut: 0 });
  ok(tiny.length >= 3 && tiny.every((q) => q.dt === 0), '앞 여유가 없으면 렌즈만');
}
{ // 가장자리 두껍게(2026-12-19 사용자) — 폭 가장자리가 어두울 때. 가장 두꺼운 곳도 앞 여유 안, 가운데는 지금보다 얇아지지 않음
  const E = edgeCandidates({ thick: 2, roomOut: 5 });
  ok(E.some((q) => q.dt === 1.2 && q.c === 0.8), '두께 +1.2 · 가장자리 +0.8(링 예제에서 효과가 컸던 형상)이 들어 있음');
  ok(E.length >= 2 && E.length <= 3 && E.every((q) => q.c > 0 && q.dt >= 0 && q.h === 0 && q.dt + q.c <= 2 + 1e-9), `후보 ${E.length}개 — 가장자리 총 두께 증가 ≤ 지금 두께`);
  ok(edgeCandidates({ thick: 2, roomOut: 0.5 }).every((q) => q.dt + q.c <= 0.5 + 1e-9), '앞 여유가 좁으면 그 안에서');
  ok(edgeCandidates({ thick: 2, roomOut: 0 }).length === 0 && edgeCandidates({ thick: 2 }).length === 0, '앞 여유가 없거나 모르면 없음');
}
{ // 측면 입광 쐐기(2026-12-15) — 입광 끝에서 멀수록 아랫면을 얇게, ⅔ 넘게 깎지 않음(사용자 지정), 살두께 남김
  const L2 = 184, side = (s, along, normal = 0) => ({ s, along, normal });
  const both = sideLitEnds([side(-5.5, 1), side(-5.5, 1), side(189.5, -1), side(189.5, -1)], L2);
  ok(both?.left && both?.right, '양 끝에서 안쪽으로 쏘면 양쪽 측면 입광');
  const one = sideLitEnds([side(-3, 1), side(-3, 1)], L2);
  ok(one?.left && !one?.right, '한쪽 끝만 = 왼쪽 측면 입광');
  ok(sideLitEnds([side(-3, 0.1, 0.99), side(190, -0.1, 0.99)], L2) === null, '관측 쪽으로 쏘면(직하) 측면 입광 아님');
  ok(sideLitEnds([side(-3, 1), side(90, 1)], L2) === null, '가운데에 LED 가 있으면 측면 입광 아님');
  ok(sideLitEnds([side(-3, -1)], L2) === null, '바깥쪽으로 쏘면 측면 입광 아님');
  ok(sideLitEnds([], L2) === null, 'LED 없음 = null');
  const W2 = wedgeCandidates({ thick: 3, minWall: 0.8, ends: both, R: 5 });
  const mid = (q) => q.kL[(q.kL.length - 1) / 2], lin = W2.filter((q) => q.kL.length === 5), cur = W2.filter((q) => q.kL.length > 5);
  ok(lin.length === 2 && cur.length === 4 && W2.every((q) => q.dt === 0 && q.h === 0 && q.R <= 4), '휜 쐐기 4깊이 + 직선 V 2깊이(½·⅔) · 두께·렌즈 그대로');
  ok(W2.every((q) => q.kL[0] === 0 && q.kL.at(-1) === 0 && mid(q) === Math.min(...q.kL) && mid(q) < 0 && q.kL.every((v, i) => v === q.kL[q.kL.length - 1 - i])), '양쪽 입광 = 가운데가 가장 얇고 좌우 대칭, 끝은 그대로');
  { // 휜 쐐기(2026-12-15): 직선 V 는 ¼ 지점에서 먼저 빠져 가운데가 어둡고, 뾰족하면 꼭짓점이 밝음 — 실측 최고 = 지수 1.35 + 가운데 6% 평평
    const q = cur.find((c) => Math.abs(mid(c) + 2) < 1e-9), n = q.kL.length, at = (u) => q.kL[Math.round((u * (n - 1)) / 2)] / mid(q);
    ok(at(0.5) < 0.46 && at(0.5) > 0.38 && q.kL[(n - 1) / 2 - 1] / mid(q) > 0.99, `¼ 지점은 직선보다 덜 깎고(${at(0.5).toFixed(2)} < 0.5) 가운데는 평평`);
  }
  ok(W2.every((q) => -mid(q) <= 2 + 1e-9) && [1.5, 2].every((a) => [lin, cur].every((g) => g.some((q) => Math.abs(mid(q) + a) < 1e-9))), '가장 많이 깎아도 두께의 ⅔(3 → 1 mm), ½ 도 그대로');
  const W1 = wedgeCandidates({ thick: 3, minWall: 0.8, ends: one, R: 5 });
  ok(W1.length === 6 && W1.every((q) => q.kL[0] === 0 && q.kL.at(-1) === Math.min(...q.kL) && q.kL.every((v, i) => !i || v <= q.kL[i - 1])), '한쪽 입광 = 먼 끝으로 갈수록 얇게');
  const thin = wedgeCandidates({ thick: 1.2, minWall: 0.8, ends: both, R: 5 });
  ok(thin.length > 0 && thin.every((q) => 1.2 + Math.min(...q.kL) >= 0.82 - 1e-9), '살두께 + 0.02 mm 는 남김');
  const WM = wedgeCandidates({ thick: 3, minWall: 0.8, ends: both, R: 5, milky: 0.5 });
  ok(WM.length === 10 && WM.filter((q) => q.gm === 0.3).length === 4 && WM.filter((q) => q.gm != null).every((q) => q.kL.length > 5), '빛 확산 소재면 휜 쐐기마다 그 부품 Milky ×0.6 안도(쐐기가 빛을 빼내는 몫만큼 낮춤)');
  ok(wedgeCandidates({ thick: 3, minWall: 0.8, ends: both, R: 5, milky: 0 }).every((q) => q.gm == null), 'Milky 0(투명)이면 Milky 안 바꿈');
  ok(wedgeCandidates({ thick: 0.81, minWall: 0.8, ends: both, R: 5 }).length === 0 && wedgeCandidates({ thick: 3, minWall: 0.8, ends: null, R: 5 }).length === 0, '여유 없음 · 측면 입광 아님 = 후보 없음');
}
done();
