// 관측 집계: node test/mech3d-tally.mjs
import { widthWindows, edgeOf, autoWidthCell, LUM_CONE, fmtJudge, nearTarget, judgeNoise, JUDGE_NOISE, sharpNoise, PASS_SE, tallyGeometry, makeAccumulator, tallyStats, windowProfile, autoCells } from '../src/engine/mech3d/tally.js';
import { recognizeLine, lightData, lineFromData } from '../src/engine/mech3d/line.js';
import { rng } from '../src/engine/l2/mc-slab.js';
import { runMC3D } from '../src/engine/mech3d/mc3d.js';
import { buildTraceScene } from '../src/engine/mech3d/scene3d.js';
import { setMech3dMesh, getMech3d } from '../src/engine/mech3d/runtime.js';
import { defaultPart, setPartMaterial } from '../src/engine/mech3d/materials.js';
import { loadTable } from './l2-util.mjs';
import { topFaceMesh, cylinderSideMesh, rectTris, annulusTris, boxMesh, ok, done } from './mech3d-util.mjs';

const line = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
const obs = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.5, cellS: 1, cellW: 0.75 };   // 격자 직접 지정(아래 값 검증이 1 mm 칸 기준)
const G = tallyGeometry(line, obs);
const nV = G.valid.reduce((a, b) => a + b, 0);
ok(G.ns === 100 && Math.abs(G.cell - 0.75) < 1e-9 && G.nw === 12 && nV === 100 * 6, `지정 격자: s ${G.ns}칸(1mm), w 칸 ${G.cell}mm ×${G.nw}, 유효 셀 ${nV} (끝 칸도 면적 ≥ 50% → 100×6)`);
// 합성 출사: 밝기 ∝ (20 + x) — 길이 방향 선형 경사, 폭 방향 균일
const r = rng(1), B = 10, accs = [];
for (let b = 0; b < B; b++) {
  const a = makeAccumulator(G, line, obs);
  for (let k = 0; k < 200000; k++) {
    const x = r() * 100, y = r() * 6, w = (20 + x) / 120;
    a.onExit(0, 1, x, y, 2, 0, 0, 1, w, k); a.onEscape(x, y, 2.5, 0, 0, 1, w, k);
    a.onExit(0, 1, x, y, 2, 0.5, 0, Math.sqrt(0.75), w, k); a.onEscape(x, y, 3, 0.5, 0, Math.sqrt(0.75), w, k);   // 30° → 원뿔(10°) 밖
    a.onExit(0, 0, x, y, 0, 0, 0, -1, w, k); a.onEscape(x, y, -1, 0, 0, 1, w, k);                                 // 관측면 아닌 면
    a.onEscape(x, y, 5, 0, 0, 1, w, k + 1e9);                                                                        // 관측면 출사 기록 없음
  }
  accs.push(a.acc);
}
const S = tallyStats(G, accs, obs), want = (20 + 0.75) / (20 + 99.25);   // 끝 칸은 [0.5,1] 만 집계 → 무게중심 0.75 / 99.25
ok(Math.abs(S.Ulen - want) < 0.01, `길이 방향 U ${S.Ulen.toFixed(4)} (해석 ${want.toFixed(4)}), σ ${S.seLen.toFixed(4)}`);
{   // 원통 측면은 고정 정면이 아니라 출사 위치의 지역 법선으로 360° 전체 집계
  const parts = [cylinderSideMesh(40, 6)], fs = [{ part: 0, face: 1 }], cyl = recognizeLine(parts, fs, [0, 0, 0]);
  const ob = { faces: fs, dir: null, localDir: true, cone: 10, edgeExcl: 0 }, gc = tallyGeometry(cyl, ob), a = makeAccumulator(gc, cyl, ob);
  for (const [k, p] of [[1, [40, 0, 0, 1, 0, 0]], [2, [-40, 0, 0, -1, 0, 0]], [3, [0, 40, 0, 0, 1, 0]], [4, [0, -40, 0, 0, -1, 0]]]) {
    a.onExit(0, 1, p[0], p[1], p[2], p[3], p[4], p[5], 1, k);
    a.onEscape(...p, 1, k);
  }
  ok(a.accAll.reduce((x, y) => x + y, 0) === 4, '원통 관측면: 앞·뒤·좌·우 전체 출사 집계');
}
{   // 휘도 집계 ±10°(2026-11-11) — 판정 각도와 따로, 제외 구역은 뺌
  const at = (deg) => [Math.sin(deg * Math.PI / 180), 0, Math.cos(deg * Math.PI / 180)], sum = (v) => v.reduce((x, y) => x + y, 0);
  const shoot = (a, k, deg, y = 3, face = 1) => { const d = at(deg); a.onExit(0, face, 50, y, 2, ...d, 1, k); return a.onEscape(50, y, 3, ...d, 1, k); };
  const a = makeAccumulator(G, line, { ...obs, cone: 90 });
  shoot(a, 1, 5); shoot(a, 2, 20);
  ok(LUM_CONE === 10 && a.lumEsc === 1 && sum(a.acc) === 2, `판정 ±90°: 5°·20° 모두 판정에, 휘도에는 5°만 (${a.lumEsc} / ${sum(a.acc)})`);
  const b = makeAccumulator(G, line, { ...obs, cone: 5 }), got = shoot(b, 1, 8);
  ok(!got && b.lumEsc === 1 && sum(b.acc) === 0 && sum(b.accAll) === 0, '판정 ±5°보다 넓은 8°: 판정에는 없고 휘도에는 들어감');
  const c = makeAccumulator(G, line, { ...obs, cone: 90 });
  shoot(c, 1, 5, 0.1);
  ok(c.lumEsc === 0 && sum(c.accAll) === 1 && sum(c.acc) === 0, '가장자리 제외 구역: 휘도에 안 셈(면적과 같은 규칙)');
  const e = makeAccumulator(G, line, { ...obs, cone: 90 });
  shoot(e, 1, 5, 3, 0);
  ok(e.lumEsc === 0, '관측면 아닌 면: 휘도에 안 셈');
}

ok(S.Uwid > 0.7 && S.Uwid <= 1, `폭 방향 최저 U ${S.Uwid.toFixed(3)} @ s=${S.sWorst.toFixed(1)}mm (균일 + 셀 노이즈)`);
const rr = S.profile[75] / S.profile[25], r2 = Math.max(rr, 1 / rr), want2 = (20 + 75.5) / (20 + 25.5);   // 라인 진행 방향과 무관하게 비교
ok(!S.passLen && S.profile.length === 100 && Math.abs(r2 / want2 - 1) < 0.03, `판정·프로파일(길이 ${S.passLen ? '합격' : '불합격'}, 칸 75/25 비 ${r2.toFixed(3)} / 해석 ${want2.toFixed(3)})`);
ok(S.counted === nV && S.noiseWarn === false, `집계 셀 ${S.counted}, 노이즈 경고 없음(상대 노이즈 ${S.relNoise.toFixed(4)})`);
{   // 광자별 상태: 광자 0 이 관측면을 나간 뒤 사라지고, 광자 1 이 탈출해도 광자 0 의 지점에 집계되면 안 됨
  const a = makeAccumulator(G, line, obs);
  a.onExit(0, 1, 50, 3, 2, 0, 0, 1, 1, 0); a.onEscape(50, 3, 5, 0, 0, 1, 1, 1);
  ok(a.acc.reduce((x, y) => x + y, 0) === 0, '다른 광자의 탈출은 집계 안 함');
  a.onExit(0, 1, 50, 3, 2, 0, 0, 1, 1, 7); a.onEscape(50, 3, 5, 0, 0, 1, 1, 7);
  ok(a.acc.reduce((x, y) => x + y, 0) === 1, '같은 광자는 집계');
  const table = loadTable();
  setMech3dMesh('t', [boxMesh(0, 0, 0, 10, 10, 2)]);
  const S = buildTraceScene(getMech3d(), { name: 't', parts: [setPartMaterial(defaultPart(0, 'p0', 1), 'clear')], contacts: [] }, { table });
  const ps = new Set(); let bad = 0;
  runMC3D(S, { source: { flux: 1, sample: (r) => [4.5 + r(), 4.5 + r(), -1, 0, 0, 1] }, N: 200, seed: 5, onExit: (...v) => { if (!Number.isInteger(v[9])) bad++; ps.add(v[9]); }, onEscape: (...v) => { if (!Number.isInteger(v[7])) bad++; ps.add(v[7]); } });
  ok(bad === 0 && ps.size > 100, `runMC3D 가 광자 번호 p 를 전달: 서로 다른 p ${ps.size}개`);
}
{ // 관측면 = 검출면(2026-11-30 사용자: 면 상태와 상관없이) — runMC3D onCross: 바깥에서 닿을 때(모두) · 안에서 굴절로 나올 때. 안쪽 반사는 아님
  const table = loadTable();
  setMech3dMesh('t', [boxMesh(0, 0, 0, 10, 10, 2)]);
  const S = buildTraceScene(getMech3d(), { name: 't', parts: [setPartMaterial(defaultPart(0, 'p0', 1), 'clear')], contacts: [] }, { table });
  const xs = [];
  runMC3D(S, { source: { flux: 1, sample: (r) => [4.5 + r(), 4.5 + r(), -1, 0, 0, 1] }, N: 300, seed: 5, onCross: (...v) => xs.push(v) });
  const inB = xs.filter((v) => v[10] && Math.abs(v[4]) < 1e-6 && v[7] > 0.99), outT = xs.filter((v) => !v[10] && Math.abs(v[4] - 2) < 1e-6 && v[7] > 0.99);
  ok(inB.length === 300 && outT.length > 250 && xs.every((v) => v[0] === 0 && Number.isInteger(v[9])), `onCross: 아랫면으로 들어감 ${inB.length} · 윗면으로 나감 ${outT.length} (반사 빼고)`);
  ok(inB.length === 300, `면 상태와 상관없이(2026-11-30 사용자) 바깥에서 닿는 빛은 모두 — 반사될 몫도: ${inB.length}/300`);
}
{ // 불투명·반사 코팅 면(2026-11-30 사용자: 어떤 소재·표면이라도 관측면이 보이게) — 지나갈 수 없는 면은 바깥에서 닿을 때 onCross(entering, 닿는 방향)
  const table = loadTable();
  setMech3dMesh('t', [boxMesh(0, 0, 0, 10, 10, 2)]);
  const S = buildTraceScene(getMech3d(), { name: 't', parts: [defaultPart(0, 'p0', 1)], contacts: [] }, { table });   // 기본 = 불투명
  const xs = [];
  runMC3D(S, { source: { flux: 1, sample: (r) => [4.5 + r(), 4.5 + r(), -1, 0, 0, 1] }, N: 200, seed: 5, onCross: (...v) => xs.push(v) });
  const bot = xs.filter((v) => v[10] && Math.abs(v[4]) < 1e-6 && v[7] > 0.99);
  ok(bot.length === 200, `불투명: 아랫면에 닿은 광자 ${bot.length}/200 (닿는 방향 +z)`);
}
{ // 집계기 onCross — 들어가든 나가든 관측면을 지나면 셈. 보는 각도는 |cos| (양쪽 같은 기준)
  const sum = (a) => a.acc.reduce((t, v) => t + v, 0), cellOf = (a) => a.acc.findIndex((v) => v > 0);
  const a = makeAccumulator(G, line, obs);
  ok(a.onCross(0, 1, 40, 3, 2, 0, 0, 1, 1, 1, false) === true && sum(a) === 1, '나가며 통과 = 셈');
  const b0 = makeAccumulator(G, line, obs); b0.onExit(0, 1, 40, 3, 2, 0, 0, 1, 1, 7); b0.onEscape(40, 3, 2, 0, 0, 1, 1, 7);
  ok(cellOf(a) === cellOf(b0), '같은 자리 = 예전 집계와 같은 칸');
  ok(a.onCross(0, 1, 40, 3, 2, 0, 0, -1, 1, 2, true) === true && sum(a) === 2, '들어가며 통과 = 셈(같은 규칙)');
  ok(!a.onCross(0, 1, 40, 3, 2, 0.8, 0, 0.6, 1, 3, false) && !a.onCross(0, 1, 40, 3, 2, 0.8, 0, -0.6, 1, 4, true) && sum(a) === 2, '보는 각도 밖은 양쪽 다 안 셈');
  ok(!a.onCross(0, 0, 40, 3, 2, 0, 0, 1, 1, 5, false) && sum(a) === 2, '다른 면은 안 셈');
  // 확산면 = 전체 각도, 광택면 = ±보는 각도(2026-11-30 사용자: 확산면과 광택면에서 퍼짐이 다르게 보이는 게 현실적)
  const dw = makeAccumulator(G, line, obs, null, { wide: new Map([['0|1', 1]]) });
  ok(dw.onCross(0, 1, 40, 3, 2, 0.8, 0, 0.6, 1, 3, false) === true && sum(dw) === 1, '확산면: 보는 각도 밖(53°)도 셈');
  const dg = makeAccumulator(G, line, obs, null, { wide: new Map([['0|0', 1]]) });
  ok(!dg.onCross(0, 1, 40, 3, 2, 0.8, 0, 0.6, 1, 3, false) && sum(dg) === 0, '광택면(확산 목록에 없음): 보는 각도 밖은 안 셈');
  // 2026-12-01 사용자(1번): 산란 세기만큼 넓힘 — wide = Map('부품|면' → 0~1). 보는 각도 밖 빛은 그 비율만큼, 안은 그대로 1
  const dp = makeAccumulator(G, line, obs, null, { wide: new Map([['0|1', 0.25]]) });
  ok(dp.onCross(0, 1, 40, 3, 2, 0.8, 0, 0.6, 1, 3, false) === true && Math.abs(sum(dp) - 0.25) < 1e-12, `산란 25%: 보는 각도 밖 = 0.25 만큼 셈 → ${sum(dp)}`);
  ok(dp.onCross(0, 1, 40, 3, 2, 0, 0, 1, 1, 4, false) === true && Math.abs(sum(dp) - 1.25) < 1e-12, '산란 25%: 보는 각도 안 = 1 그대로');
  // 재가중(Milky 후보)도 후보마다 넓힘 비율이 다름 — C.wide = Map('부품|면' → 후보별 비율)
  const C = { n: 2, lr: new Float64Array(2), dm: new Float64Array(2), wide: new Map([['0|1', new Float64Array([0.1, 0.6])]]) };
  const dr = makeAccumulator(G, line, obs, { C }, { wide: new Map([['0|1', 0.25]]) });
  dr.onCross(0, 1, 40, 3, 2, 0.8, 0, 0.6, 1, 3, false);
  const rs = (j) => dr.rw.acc.slice(j * dr.acc.length, (j + 1) * dr.acc.length).reduce((t, v) => t + v, 0);
  ok(Math.abs(rs(0) - 0.1) < 1e-12 && Math.abs(rs(1) - 0.6) < 1e-12, `재가중: 보는 각도 밖 = 후보별 비율 ${rs(0)}, ${rs(1)}`);
  const f = makeAccumulator(G, line, { ...obs, dist: 10 });
  ok(f.onCross(0, 1, 50, 3, 2, 0.5, 0, Math.sqrt(0.75), 1, 6, false) === true, '거리: 나가는 빛은 앞으로 평면까지(모든 각도)');
  ok(f.onCross(0, 1, 50, 3, 2, 0, 0, -1, 1, 7, true) === true && sum(f) === 2, '거리: 들어오는 빛은 지나온 평면에서(같은 평면)');
  const v = makeAccumulator(G, line, obs, null, { virtual: true }); ok(v.onEscape(50, 3, 0, 0, 0, 1, 1, 9) === true, '가상 관측면(부품 제외)은 그대로 탈출 광선으로');
}
{   // 곡선 영역 셀 면적: 균일 면 발광 링(37–43) — 안쪽/바깥쪽 셀이 같은 밝기여야 함
  const ringL = recognizeLine([topFaceMesh(annulusTris(0, 0, 37, 43), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  const ob = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.8 };
  const GR = tallyGeometry(ringL, ob), rr = rng(7), accs2 = [], cn = [];
  for (let b = 0; b < 10; b++) {
    const a = makeAccumulator(GR, ringL, ob);
    for (let k = 0; k < 4000000; k++) {
      const rad = Math.sqrt(37 * 37 + rr() * (43 * 43 - 37 * 37)), th = rr() * 2 * Math.PI, x = rad * Math.cos(th), y = rad * Math.sin(th);
      a.onExit(0, 1, x, y, 2, 0, 0, 1, 1, k); a.onEscape(x, y, 3, 0, 0, 1, 1, k);
    }
    accs2.push(a.acc); cn.push(a.cnt);
  }
  const SR = tallyStats(GR, accs2, ob, cn);
  const cols = []; for (let j = 0; j < GR.nw; j++) { let s = 0, c = 0; for (let i = 0; i < GR.ns; i++) if (GR.valid[i * GR.nw + j]) { s += SR.map[i * GR.nw + j]; c++; } if (c > GR.ns / 2) cols.push(s / c); }
  ok(SR.Uwid >= 0.95 && Math.abs(cols[0] / cols[cols.length - 1] - 1) < 0.02, `링 균일 발광: 창 평균 폭 균일도 ${SR.Uwid.toFixed(3)} @ ${SR.sWorst.toFixed(0)}mm, 안/바깥 열 비 ${(cols[0] / cols[cols.length - 1]).toFixed(4)} (열 ${cols.length}개)`);
}
{   // 테이퍼 4→12: 영역 안 모든 픽셀이 w 격자 안
  const tap = recognizeLine([topFaceMesh([[[0, -2], [100, -6], [100, 6]], [[0, -2], [100, 6], [0, 2]]], 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  const GT = tallyGeometry(tap, { cell: 0.5, edgeExcl: 0.5 }), Rr = tap.data.raster; let out = 0, n = 0;
  for (let j = 0; j < Rr.ny; j++) for (let i = 0; i < Rr.nx; i++) if (Rr.mask[j * Rr.nx + i]) {
    n++; const [, w] = tap.toSW(Rr.x0 + (i + 0.5) * Rr.cell, Rr.y0 + (j + 0.5) * Rr.cell), jj = Math.floor((w - GT.w0) / GT.cell);
    if (jj < 0 || jj >= GT.nw) out++;
  }
  ok(n > 0 && out === 0, `테이퍼 4→12: 격자 밖 픽셀 ${out}/${n}, w 열 ${GT.nw}`);
}
{   // 희박 데이터(합성 출사 2000개): 칸 노이즈가 커서 경고를 내야 함
  const r2 = rng(3), ac = [];
  for (let b = 0; b < 10; b++) { const a = makeAccumulator(G, line, obs); for (let k = 0; k < 200; k++) { const x = r2() * 100, y = r2() * 6; a.onExit(0, 1, x, y, 2, 0, 0, 1, 1, k); a.onEscape(x, y, 3, 0, 0, 1, 1, k); } ac.push(a.acc); }
  const sp = tallyStats(G, ac, obs);
  ok(sp.noiseWarn === true && sp.relNoise > 0.1, `희박 데이터(2000개) → 노이즈 경고, 상대 노이즈 ${sp.relNoise.toFixed(2)}`);
  const two = tallyStats(G, ac.slice(0, 2), obs);
  ok(two.seLen === null && two.seWid === null, '배치 <3 → seLen/seWid null');
}
{   // 경계 처리
  const e = tallyStats(G, [new Float64Array(G.ns * G.nw), new Float64Array(G.ns * G.nw)], obs);
  ok(e.noiseWarn === true && e.counted === 0, '집계 0 → 노이즈 경고');
  const one = tallyStats(G, [new Float64Array(G.ns * G.nw).fill(1)], obs);
  ok(one.noiseWarn === true, '배치 1개 → 노이즈 경고');
  const noDir = makeAccumulator(G, line, { ...obs, dir: null }); noDir.onExit(0, 1, 50, 3, 2, 0, 0, 1, 1, 0); noDir.onEscape(50, 3, 5, 0, 0, 1, 1, 0);
  ok(noDir.acc.some((v) => v > 0), 'obs.dir null → 라인 관측 방향 사용');
  const nar = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 0.4), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  const GN = tallyGeometry(nar, { ...obs, cellW: 0.5 }), sn = tallyStats(GN, [new Float64Array(GN.ns * GN.nw).fill(1), new Float64Array(GN.ns * GN.nw).fill(1)], obs);
  ok(sn.narrow === true && sn.Uwid === null, `좁은 띠(유효 열 <2): narrow, Uwid null`);
  const emptyG = tallyGeometry(nar, { ...obs, cellW: 5 }), se = tallyStats(emptyG, [new Float64Array(emptyG.ns * emptyG.nw), new Float64Array(emptyG.ns * emptyG.nw)], obs);
  ok(se.empty === true && se.sWorst === null, '유효 셀 없음(폭 칸이 띠보다 훨씬 큼) → empty');   // 가장자리 제외 = 폭의 10% 까지라 제외만으로는 비지 않음(2026-11-18)
}
{   // Worker 경로: 래스터 없는 lightData 선으로 같은 집계 — G 는 메인에서 전체 선으로 만든 것
  const light = lineFromData(structuredClone(lightData(line))), A = makeAccumulator(G, line, obs), Bq = makeAccumulator(G, light, obs), q = rng(5);
  for (let k = 0; k < 20000; k++) {
    const x = q() * 102 - 1, y = q() * 8 - 1, w = 0.5 + q(), p = k;   // 가장자리·영역 밖 포함
    for (const a of [A, Bq]) { a.onExit(0, 1, x, y, 2, 0, 0, 1, w, p); a.onEscape(x, y, 3, 0, 0, 1, w, p); }
  }
  const sum = A.acc.reduce((x, y) => x + y, 0);
  ok(sum > 0 && A.acc.every((v, k) => v === Bq.acc[k]) && A.cnt.every((v, k) => v === Bq.cnt[k]), `lightData 선 집계 = 전체 선 집계(합 ${sum.toFixed(1)})`);
}
{   // 폭 판정 창 프로파일: 최저 창의 min/max = tallyStats 의 폭 균일도
  const sum = new Float64Array(G.ns * G.nw); for (const a of accs) for (let k = 0; k < sum.length; k++) sum[k] += a[k];
  const wp = windowProfile(G, sum, S.win[0], S.win[1]), f = Array.from(wp).filter(Number.isFinite);
  const lo = Math.min(...widthWindows(G).map(({ a, b }) => { const v = [...windowProfile(G, sum, a / G.ds, b / G.ds)].filter(Number.isFinite); return Math.min(...v) / Math.max(...v); }));
  // S.win = 보정 뒤 최저 구간이라, 거의 균일한 면에서는 보정 전 최저 구간과 다를 수 있음 → 모든 구간 중 최저와 비교(2026-12-16)
  // 판정값 Uwid 는 노이즈 보정값(2026-11-15) — 그래프(windowProfile)의 최저÷최고는 보정 전 값(rawUwid)과 같아야 함
  ok(Array.isArray(S.win) && wp.length === G.nw && f.length >= 2 && Math.abs(lo - S.rawUwid) < 1e-12,
    `windowProfile: 창 [${S.win.map((v) => v.toFixed(1))}] 유효 ${f.length}칸, min/max = 보정 전 폭 균일도 ${S.rawUwid.toFixed(4)}`);
}
{ // 노이즈 = U 를 만드는 줄·열 기준 — 2D 칸 하나보다 작다(폭 방향 칸 수만큼 합쳐짐). 같은 광자 수면 √nw 쯤
  const r = rng(7), B = 10, accs3 = Array.from({ length: B }, () => { const a = new Float64Array(G.ns * G.nw); for (let k = 0; k < a.length; k++) if (G.valid[k]) { let s = 0; for (let n = 0; n < 50; n++) s += r() < 0.5 ? 1 : 0; a[k] = (s / 50) * G.area[k]; } return a; });
  const S3 = tallyStats(G, accs3, obs);
  ok(S3.relNoise > 0 && S3.relNoiseCell > 0 && S3.relNoise < S3.relNoiseCell * 0.8, `노이즈: 줄·열 ${(S3.relNoise * 100).toFixed(2)}% < 칸 ${(S3.relNoiseCell * 100).toFixed(2)}%`);
}
// 화질(2026-10-30) = 정사각 칸 크기: 저 1.5 · 중 1.0 · 고 0.5 mm. 짧은 면은 길이 10칸 이상, 좁은 면은 폭 4칸 이상이 되게 더 잘게
{
  const c = (q) => autoCells(440, 16, q), lo = c('low'), mi = c('mid'), hi = c('high');
  ok(lo.cellS === 1.5 && lo.cellW === 1.5 && mi.cellS === 1 && mi.cellW === 1 && hi.cellS === 0.5 && hi.cellW === 0.5, `화질 칸: 저 ${lo.cellS}×${lo.cellW} · 중 ${mi.cellS}×${mi.cellW} · 고 ${hi.cellS}×${hi.cellW} mm`);
  const sh = autoCells(10, 5.5, 'low');
  ok(sh.cellS === 1 && sh.cellW === 1.375 && autoCells(40, 16, undefined).cellS === 1.5, `짧은·좁은 면: ${sh.cellS}×${sh.cellW} mm · 화질 없음 = 저화질(기존 저장 설계)`);
  const GA = tallyGeometry(line, { ...obs, cellS: null, cellW: null, quality: 'mid' });
  ok(GA.ds === 1 && GA.cell === 1, `자동 격자(중): 칸 ${GA.ds}×${GA.cell} mm`);
}
{ // 면 전체 집계(2026-11-02): 판정(acc)은 가장자리 제외 그대로, 2D 표시·TXT 용 accAll 은 가장자리까지 — 제외 구역 광자도 accAll 에만 들어감
  const GF = tallyGeometry(line, { ...obs, cellS: 2, cellW: 1.5, edgeExcl: 0.5 });
  const a = makeAccumulator(GF, line, { ...obs, cone: 90 });
  a.onExit(0, 1, 50, 3, 2, 0, 0, 1, 1, 1); a.onEscape(50, 3, 2.5, 0, 0, 1, 1, 1);        // 가운데
  a.onExit(0, 1, 50, 0.2, 2, 0, 0, 1, 1, 2); a.onEscape(50, 0.2, 2.5, 0, 0, 1, 1, 2);    // 폭 가장자리 0.2 mm(제외 구역)
  const sum = (v) => v.reduce((x, y) => x + y, 0);
  let aOld = 0, aAll = 0; for (let k = 0; k < GF.area.length; k++) { aOld += GF.area[k]; aAll += GF.areaAll[k]; }
  ok(sum(a.acc) === 1 && sum(a.accAll) === 2 && Math.abs(aAll - 600) < 1 && aOld < aAll, `면 전체: 판정 acc ${sum(a.acc)} · 전체 accAll ${sum(a.accAll)} · 면적 ${aOld.toFixed(0)} → ${aAll.toFixed(0)} mm²`);
  const jj = new Set(); for (let k = 0; k < GF.validAll.length; k++) if (GF.validAll[k]) jj.add(k % GF.nw);
  const wr = [...jj].sort((x, y) => x - y), w0 = GF.w0 + wr[0] * GF.cell, w1 = GF.w0 + (wr[wr.length - 1] + 1) * GF.cell;
  ok(w1 - w0 >= 6 - 1e-9, `면 전체 유효 칸: 폭 ${w0}~${w1} mm(면 폭 6 mm 를 덮음)`);
}
{ // 끝 칸 규칙(2026-11-02): 화질마다 판정 구간이 달라지면 안 됨 — 가장자리 제외 뒤 남은 길이 기준으로 면적 절반 이상이면 유효. 남은 길이가 칸의 25% 미만인 조각은 뺌
  const rows = (cellS) => { const g = tallyGeometry(line, { ...obs, cellS, cellW: 1.5, edgeExcl: 0.5 }), r = []; for (let i = 0; i < g.ns; i++) { let v = false; for (let j = 0; j < g.nw; j++) if (g.valid[i * g.nw + j]) v = true; if (v) r.push(i); } return { g, a: r[0], b: r[r.length - 1] }; };
  const m = rows(1.25), h = rows(0.5), f = rows(0.625);   // 1.25: 첫 칸 남은 0.75 · 0.5: 첫 칸 남은 0(뺌) · 0.625: 첫 칸 남은 0.125 = 20%(뺌)
  ok(m.a === 0 && m.b === m.g.ns - 1, `끝 칸: 1.25 mm 칸 — 첫·끝 칸 포함(${m.a}, ${m.b}/${m.g.ns - 1})`);
  ok(h.a === 1 && h.b === h.g.ns - 2 && f.a === 1 && f.b === f.g.ns - 2, `끝 칸: 남은 길이 없거나 너무 짧으면 뺌(0.5 mm: ${h.a}, 0.625 mm: ${f.a})`);
  const half = tallyGeometry(line, { ...obs, cellS: 2, cellW: 1.5, edgeExcl: 1.5 });   // 첫 칸 남은 0.5 = 25% → 포함(면적 25% 라 예전 규칙이면 빠짐)
  let v0 = false; for (let j = 0; j < half.nw; j++) if (half.valid[j]) v0 = true;
  ok(v0, '끝 칸: 칸의 25% 남은 끝 칸도 판정에 포함');
}
{ // 폭 칸이 행마다 같아야 함(2026-11-02) — 폭 가장자리 칸이 딱 절반 걸치면 픽셀 세기 오차로 일부 행(19·57번)만 빠져, 그 행이 튀고(어두운 가장자리 제외) LED 봉우리가 불규칙해 보였음
  const L1 = recognizeLine([topFaceMesh(rectTris(0, 0, 116, 16), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  for (const quality of ['low', 'mid', 'high']) {
    const Gq = tallyGeometry(L1, { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.5, quality });
    const cols = []; for (let i = 1; i < Gq.ns - 1; i++) { const c = []; for (let j = 0; j < Gq.nw; j++) if (Gq.valid[i * Gq.nw + j]) c.push(j); cols.push(c.join()); }
    const uniq = new Set(cols);
    ok(uniq.size === 1, `${quality}: 안쪽 ${cols.length}행의 폭 칸 구성 ${uniq.size}가지 (${[...uniq].map((u) => u.split(',').length).join('/')}칸)`);
  }
  // 정말 좁은 면(모든 칸이 일부만 걸침)은 예전 기준 그대로 — 절반 미만이면 칸을 만들지 않음
  const N = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 0.8), 2)], [{ part: 0, face: 1 }], [0, 0, 1]), Gn = tallyGeometry(N, { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.5, cellS: 1, cellW: 2 });   // 2026-11-18: 가장자리 제외 = 폭 10% 라 띠 0.64 mm ÷ 칸 2 mm = 32%
  let nv = 0; for (let k = 0; k < Gn.valid.length; k++) nv += Gn.valid[k];
  ok(nv === 0, `좁은 면: 칸의 절반 미만만 걸치면 칸 없음 (유효 ${nv})`);
}
{ // 판정 노이즈(2026-11-03): 칸 최저÷최고는 노이즈만큼 낮게 나옴(실측 1%: 0.78~0.79, 0.5%: 0.81) — 목표 바로 아래면 0.5% 까지, 통과·먼 미달은 그대로
  const O = { targetLen: 0.8, targetWid: 0.8 };
  ok(nearTarget({ Ulen: 0.78, Uwid: 0.85 }, O) && nearTarget({ Ulen: 0.9, Uwid: 0.78 }, O), '목표 바로 아래 = 근처(낮은 쪽 기준)');
  ok(!nearTarget({ Ulen: 0.81, Uwid: 0.85 }, O) && !nearTarget({ Ulen: 0.6, Uwid: 0.85 }, O) && !nearTarget({ Ulen: 0.78, Uwid: 0.5 }, O) && !nearTarget({ empty: true, Ulen: 0.78 }, O), '통과·먼 미달·빈 결과 = 근처 아님');
  ok(judgeNoise({ Ulen: 0.78, Uwid: 0.85 }, O, 0.01) === JUDGE_NOISE && judgeNoise({ Ulen: 0.81, Uwid: 0.85 }, O, 0.01) === 0.01 && judgeNoise({ Ulen: 0.78, Uwid: 0.85 }, O, 0.002) === 0.002, '근처만 0.5% 로 · 사용자가 더 낮게 정했으면 그 값');
  // 겨우 통과(목표 + 표준오차 2배 안)도 판정이 흔들림(2026-11-17 사용자: 링 같은 설계 78.6% / 80.3% — 표준오차 1.7%p) → 1% 까지
  // 2026-11-17 사용자: 노이즈 1% 대신 판정 오차(표준오차) ±1.0%p 까지 — 1%p 낮은 안이 통과로 나올 확률 약 16%. 오차는 노이즈에 비례 → 필요한 노이즈 = 지금 노이즈 × 1.0%p ÷ 지금 오차
  { const t = sharpNoise({ Ulen: 0.8028, seLen: 0.017, relNoise: 0.02, Uwid: 0.9, seWid: 0.01 }, O);
    ok(PASS_SE === 0.01 && Math.abs(t - 0.02 * 0.01 / 0.017) < 1e-9, `겨우 통과(±1.7%p, 노이즈 2%) → 노이즈 ${(t * 100).toFixed(2)}% 까지(오차 ±1.0%p)`); }
  ok(sharpNoise({ Ulen: 0.805, seLen: 0.0095, relNoise: 0.011, Uwid: 0.9, seWid: 0.005 }, O) === null, '이미 오차 ±1.0%p 안이면 더 안 잼(근처로 표시)');
  ok(sharpNoise({ Ulen: 0.81, seLen: 0.1, relNoise: 0.02, Uwid: 0.9, seWid: 0.005 }, O) === JUDGE_NOISE, '계산된 노이즈가 0.5% 보다 낮으면 0.5%');
  ok(sharpNoise({ Ulen: 0.8028, seLen: 0.017, Uwid: 0.9, seWid: 0.01 }, O) === null, '노이즈 모르면 더 안 잼');
  ok(sharpNoise({ Ulen: 0.85, seLen: 0.005, Uwid: 0.9, seWid: 0.005 }, O) === null && sharpNoise({ Ulen: 0.6, seLen: 0.01, Uwid: 0.9 }, O) === null, '확실한 통과·먼 미달 = 더 안 잼');
  ok(sharpNoise({ Ulen: 0.79, seLen: 0.01, Uwid: 0.9 }, O) === JUDGE_NOISE, '목표 바로 아래는 지금처럼 0.5%');
  { const S = { Ulen: 0.8028, seLen: 0.017, relNoise: 0.02, Uwid: 0.9, seWid: 0.01 }; ok(Math.abs(judgeNoise(S, O, 0.02) - 0.02 * 0.01 / 0.017) < 1e-9 && judgeNoise(S, O, 0.005) === 0.005, '④ 도 같은 규칙 · 더 낮게 정했으면 그 값'); }
}
{ // 목표 바로 아래 값이 반올림으로 목표처럼 보이지 않게
  ok(fmtJudge(0.7952, 0.8) === '79.5%' && fmtJudge(0.7886, 0.8) === '78.8%' && fmtJudge(0.7999, 0.8) === '79.9%' && fmtJudge(0.81, 0.8) === '81.0%' && fmtJudge(0.72, 0.8) === '72.0%' && fmtJudge(0.8, 0.8) === '80.0%' && fmtJudge(NaN, 0.8) === '–' && fmtJudge(0.7952) === '79.5%', '균일도 표시 = 내림 — 미달이 0.80 으로 보이지 않고, 화면과 같은 값');
}
{ // 가상 관측면(2026-11-05): 관측 부품이 빛 계산에서 빠져도 그 자리 평면에서 잼 — 어느 면으로 나왔든 탈출 광선이 평면을 지나는 점으로
  const hit = (a, x, y, z, dx, dy, dz, w = 1, p = 1) => a.onEscape(x, y, z, dx, dy, dz, w, p);
  const sum = (a) => a.acc.reduce((t, v) => t + v, 0), l = Math.hypot(0.1, 1);
  const off = makeAccumulator(G, line, obs), on = makeAccumulator(G, line, obs, null, { virtual: true });
  ok(!hit(off, 50, 0, 0, 0, 0, 1) && sum(off) === 0, '기본: 관측면으로 나오지 않은 빛은 안 셈');
  ok(hit(on, 50, 3, 0, 0, 0, 1) === true && sum(on) === 1, '가상: 평면 아래에서 나온 빛을 평면에서 셈');
  const k0 = on.acc.findIndex((v) => v > 0); ok(k0 === 50 * G.nw + Math.floor((0 - G.w0) / G.cell), `수직 광선 = 바로 위 칸 (${k0})`);
  const on2 = makeAccumulator(G, line, obs, null, { virtual: true }); hit(on2, 50, 3, 0, 0.1 / l, 0, 1 / l);
  ok(on2.acc.findIndex((v) => v > 0) === 49 * G.nw + Math.floor((0 - G.w0) / G.cell), '기울어진 광선 = 평면을 지나는 점(z 0→2, x +0.2 — 이 라인은 s 가 x 반대 방향)');
  const on3 = makeAccumulator(G, line, obs, null, { virtual: true });
  ok(!hit(on3, 50, 3, 5, 0, 0, 1) && sum(on3) === 0, '평면 위에서 나온 빛은 안 셈');
  ok(!hit(on3, 50, 3, 0, 0, 0, -1) && !hit(on3, 50, 3, 0, 0.8, 0, 0.6) && sum(on3) === 0, '아래로 가는 빛 · 관측 원뿔 밖은 안 셈');
  ok(!hit(on3, 500, 3, 0, 0, 0, 1) && sum(on3) === 0, '관측면 밖은 안 셈');
  const on4 = makeAccumulator(G, line, obs, null, { virtual: true }); on4.onExit(0, 1, 40, 3, 2, 0, 0, 1, 1, 7); on4.onEscape(40, 3, 2, 0, 0, 1, 1, 7);
  const nm = makeAccumulator(G, line, obs); nm.onExit(0, 1, 40, 3, 2, 0, 0, 1, 1, 7); nm.onEscape(40, 3, 2, 0, 0, 1, 1, 7);
  ok(sum(on4) === 1 && on4.acc.findIndex((v) => v > 0) === nm.acc.findIndex((v) => v > 0), '관측면으로 나온 빛은 한 번만 · 보통 집계와 같은 칸');
}
{ // 관측 거리(2026-11-30 사용자: 멀리 떨어진 곳의 광분포) — obs.dist > 0 이면 관측면 출사 광선을 그 거리만큼 띄운 평면까지 연장해 같은 (s,w) 격자에 셈
  const sum = (a) => a.acc.reduce((t, v) => t + v, 0), cellOf = (a) => a.acc.findIndex((v) => v > 0);
  const shot = (a, x, y, z, dx, dy, dz, p = 1) => { a.onExit(0, 1, x, y, z, dx, dy, dz, 1, p); return a.onEscape(x, y, z + 0.1, dx, dy, dz, 1, p); };
  const far = { ...obs, dist: 10 }, l = Math.hypot(0.1, 1);
  const a0 = makeAccumulator(G, line, obs), a1 = makeAccumulator(G, line, far);
  shot(a0, 40, 3, 2, 0, 0, 1); shot(a1, 40, 3, 2, 0, 0, 1);
  ok(sum(a1) === 1 && cellOf(a1) === cellOf(a0), '거리: 수직 광선은 같은 칸');
  const a2 = makeAccumulator(G, line, far); shot(a2, 50.5, 3, 2, 0.1 / l, 0, 1 / l);
  ok(cellOf(a2) === 48 * G.nw + Math.floor((0 - G.w0) / G.cell), `거리: 기운 광선 = 10 mm 위 평면을 지나는 점(x +1 → s 칸 48), 칸 ${Math.floor(cellOf(a2) / G.nw)}`);
  const a3 = makeAccumulator(G, line, far); shot(a3, 50, 3, 2, 0.5, 0, Math.sqrt(0.75));
  const a3b = makeAccumulator(G, line, { ...obs, dist: 1 }); shot(a3b, 50, 3, 2, 0.5, 0, Math.sqrt(0.75));
  ok(sum(a3b) === 1, '거리: 보는 각도 밖(30°) 빛도 셈 — 스크린 조도는 모든 각도');
  ok(sum(a3) === 1, '거리 10: 30° 광선이 x +5.8 로 관측면 범위 안이면 셈');
  const a4 = makeAccumulator(G, line, far); shot(a4, 50, 3, 2, 0, 0.5, Math.sqrt(0.75));
  ok(sum(a4) === 0, '거리: 관측면 범위(폭 6 mm) 밖에 떨어지면 안 셈');
  const a5 = makeAccumulator(G, line, far); shot(a5, 50, 3, 2, 0, 0, -1);
  ok(sum(a5) === 0, '거리: 아래로 가는 빛은 안 셈');
  const a6 = makeAccumulator(G, line, far, null, { virtual: true }); a6.onEscape(50, 3, 0, 0, 0, 1, 1, 9);
  ok(sum(a6) === 1, '거리 + 가상 관측면: 탈출 광선을 띄운 평면에서 셈');
  const a7 = makeAccumulator(G, line, { ...obs, dist: 0 }); shot(a7, 50, 3, 2, 0.5, 0, Math.sqrt(0.75));
  ok(sum(a7) === 0, '거리 0 = 지금 그대로(보는 각도 밖은 안 셈)');
  // 퍼짐 표시(2026-11-30 사용자: Milky 확산이 멀리까지 퍼지는지) — 거리 > 0 이면 2D 격자를 폭 방향으로 넓혀(min(거리, 5×폭)) 관측면 밖에 떨어진 빛도 2D 에만 셈. 판정 칸은 그대로
  const Gf = tallyGeometry(line, far), sumV = (v) => v.reduce((a, b) => a + b, 0);
  ok(Gf.nw > G.nw && sumV(Gf.valid) === sumV(G.valid), `거리: 2D 격자 폭 ${G.nw}→${Gf.nw}칸, 판정 칸 수 그대로 ${sumV(Gf.valid)}`);
  ok(Gf.validAll.every((v) => v === 1), '거리: 넓힌 2D 칸은 모두 표시(스크린 = 빈 곳 없는 평면)');
  const a8 = makeAccumulator(Gf, line, far); shot(a8, 50, 3, 2, 0, 0.5, Math.sqrt(0.75));
  const kk = a8.accAll.findIndex((v) => v > 0), wj = kk % Gf.nw, wc = Gf.w0 + (wj + 0.5) * Gf.cell;
  ok(sum(a8) === 0 && kk >= 0 && Math.abs(Math.abs(wc) - 5.77) < Gf.cell, `거리: 관측면 밖(폭 +5.8 mm)에 떨어진 빛은 2D 에만(판정 0), w ${wc.toFixed(2)}`);
  const Gc = tallyGeometry(line, obs);
  ok(Gc.nw === G.nw && Gc.validAll.every((v, k) => v === G.validAll[k]), '거리 없음: 격자 그대로');
  const ringL = recognizeLine([topFaceMesh(annulusTris(0, 0, 33, 39), 2)], [{ part: 0, face: 1 }], [0, 0, 1]), Gr = tallyGeometry(ringL, { ...obs, cellS: null, cellW: null, dist: 200 });
  const wMax = Math.max(Math.abs(Gr.w0), Math.abs(Gr.w0 + Gr.nw * Gr.cell));
  ok(wMax <= 36 + 1e-6, `닫힌 링: 넓힌 폭이 링 중심을 넘지 않음(반경 36, |w| ≤ ${wMax.toFixed(2)})`);
  // 스크린 크기 조절(2026-11-30 사용자) — obs.screenW = 관측면 양옆으로 넓히는 폭(mm, 빈칸 = 자동)
  const Gs = tallyGeometry(line, { ...far, screenW: 20 }), half = Math.max(Math.abs(Gs.w0), Math.abs(Gs.w0 + Gs.nw * Gs.cell));
  ok(half >= 3 + 20 - 1e-6 && half <= 3 + 20 + 2 * Gs.cell + 1e-6 && sumV(Gs.valid) === sumV(G.valid), `스크린 넓힘 20 mm → 폭 ±${half.toFixed(2)} (면 ±3 + 20), 판정 칸 그대로`);
  const G0 = tallyGeometry(line, { ...far, screenW: 0 });
  ok(G0.nw === G.nw, '스크린 넓힘 0 = 면 크기 그대로');
  const Gr2 = tallyGeometry(ringL, { ...obs, cellS: null, cellW: null, dist: 50, screenW: 100 });
  ok(Math.max(Math.abs(Gr2.w0), Math.abs(Gr2.w0 + Gr2.nw * Gr2.cell)) <= 36 + 1e-6, '링: 크게 넣어도 중심까지만');
}
// 2026-11-18 사용자: 길이 방향 밝기 차이가 크면 폭 판정값(노이즈 보정)이 실제보다 낮게 나옴(실제 100% → 93.4%, 보정 전 97.4% 보다도 낮음)
// 원인 = 폭 칸마다 창 값을 길이 방향으로 보정할 때 공통 경사까지 보정해 끝 창이 칸마다 다르게 틀어짐 → 창 평균으로 나눠 폭 모양만 보정
{ const wid = (grad, N) => {
    const o2 = { ...obs }, G2 = tallyGeometry(line, o2), q = rng(1), A2 = [];
    for (let b = 0; b < 10; b++) { const a = makeAccumulator(G2, line, o2); for (let k = 0; k < N; k++) { const x = q() * 100, y = q() * 6, w = grad ? (20 + x) / 120 : 1; a.onExit(0, 1, x, y, 2, 0, 0, 1, w, k); a.onEscape(x, y, 2.5, 0, 0, 1, w, k); } A2.push(a.acc); }
    return tallyStats(G2, A2, o2);
  };
  const g = wid(1, 200000), u = wid(0, 200000);
  ok(g.Uwid >= g.rawUwid - 0.005 && g.Uwid >= 0.975, `길이 경사 있음: 폭 판정값 ${(g.Uwid * 100).toFixed(1)}% ≥ 보정 전 ${(g.rawUwid * 100).toFixed(1)}% · 실제 100% 에 가까움`);
  ok(u.Uwid >= 0.98, `완전 균일: 폭 판정값 ${(u.Uwid * 100).toFixed(1)}% (전과 같이 100% 가까움)`);
}
// 2026-11-18 점검: 밝기가 급히 바뀌는 곳(계단)이 있으면 길이 보정값이 보정 전보다 낮게 나옴(링 경사 · 광선 40만: 12.5% vs 보정 전 17.2%)
// 원인 = 주기 성분으로 다듬을 때 계단 양옆이 넘침(최저 더 낮게 · 최고 더 높게) → 다듬은 값은 칸 평균의 최저~최고 안으로
{ const ringL = recognizeLine([topFaceMesh(annulusTris(0, 0, 37, 43), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  const ob = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.5 };
  const GR = tallyGeometry(ringL, ob), L = GR.L ?? ringL.length, q = rng(3), A3 = [];
  for (let b = 0; b < 10; b++) { const a = makeAccumulator(GR, ringL, ob); for (let k = 0; k < 40000; k++) { const rad = Math.sqrt(37 * 37 + q() * (43 * 43 - 37 * 37)), th = q() * 2 * Math.PI, x = rad * Math.cos(th), y = rad * Math.sin(th), w = 20 + 100 * th / (2 * Math.PI); a.onExit(0, 1, x, y, 2, 0, 0, 1, w, k); a.onEscape(x, y, 2.5, 0, 0, 1, w, k); } A3.push(a.acc); }
  const SR = tallyStats(GR, A3, ob);
  ok(SR.Ulen >= SR.rawUlen - 0.015, `계단 있는 링: 길이 판정값 ${(SR.Ulen * 100).toFixed(1)}% — 보정 전 ${(SR.rawUlen * 100).toFixed(1)}% 보다 크게 낮지 않음`);
}
// 2026-11-18 사용자: 폭이 좁은 링(예: 2 mm)은 반지름(폭) 방향을 못 잡아 폭 판정을 못 함 — 칸 0.5 mm 인데 가장자리 0.5 mm 씩 빼면 1 mm 만 남고
// 칸이 그 띠에 안 맞아 유효 열이 1개뿐이었음 → 좁으면 남은 띠를 4칸으로 나누고 칸 경계를 띠 가장자리에 맞춤(넓은 면은 그대로)
{ const ring = (W, q) => {
    const R0 = 40 - W / 2, R1 = 40 + W / 2, L2 = recognizeLine([topFaceMesh(annulusTris(0, 0, R0, R1), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
    const ob = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 10, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.8, quality: q };
    const G2 = tallyGeometry(L2, ob), q2 = rng(2), A4 = [];
    for (let b = 0; b < 10; b++) { const a = makeAccumulator(G2, L2, ob); for (let k = 0; k < 400000; k++) { const rad = Math.sqrt(R0 * R0 + q2() * (R1 * R1 - R0 * R0)), th = q2() * 2 * Math.PI, x = rad * Math.cos(th), y = rad * Math.sin(th), w = 1 + (rad - R0) / W; a.onExit(0, 1, x, y, 2, 0, 0, 1, w, k); a.onEscape(x, y, 2.5, 0, 0, 1, w, k); } A4.push(a.acc); }
    const cols = []; for (let j = 0; j < G2.nw; j++) { let c = 0; for (let i = 0; i < G2.ns; i++) if (G2.valid[i * G2.nw + j]) c++; if (c > G2.ns * 0.9) cols.push(j); }
    return { G: G2, S: tallyStats(G2, A4, ob), cols };
  };
  const r2 = ring(2, 'low'), want2 = (1 + 0.4 / 2) / (1 + 1.6 / 2);   // 가장자리 제외 0.2 mm(폭 10%) → 남은 띠 [0.2, 1.8] mm 를 0.4 mm 4칸 → 칸 중심 0.4 · 1.6
  ok(r2.cols.length >= 4 && r2.S.Uwid != null && Math.abs(r2.S.rawUwid - want2) < 0.03, `2 mm 링: 폭 칸 ${r2.G.cell.toFixed(2)} mm · 유효 열 ${r2.cols.length} · 폭 균일도 ${r2.S.Uwid == null ? '판정 불가' : (r2.S.rawUwid * 100).toFixed(1) + '%'} (칸 평균 참값 ${(want2 * 100).toFixed(1)}%)`);
  const r20 = ring(20, 'low');
  ok(Math.abs(r20.G.cell - 19 / 13) < 0.01, `넓은 링(20 mm)은 자동 칸(1.5 mm)에 가까운 값으로 띠 19 mm 를 나눔: ${r20.G.cell.toFixed(3)} mm`);
  const L2 = recognizeLine([topFaceMesh(annulusTris(0, 0, 39, 41), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  ok(Math.abs(autoWidthCell(L2, { edgeExcl: 0.5, quality: 'low' }) - r2.G.cell) < 1e-12, '화면의 자동 폭 칸 안내 = 실제 쓰는 칸');
}
// 2026-11-18 사용자: 2~3 mm 좁은 면은 가장자리 제외를 폭의 10% 정도로 — 0.5 mm 씩 빼면 2.3 mm 링은 1.3 mm(칸 4개)만 남아 평균 곡선이 가운데만 그려짐.
// 제외 = min(설정값, 폭 × 10%) → 폭 5 mm 이상은 그대로
{ const ringL = (W) => recognizeLine([topFaceMesh(annulusTris(0, 0, 90.63 - W / 2, 90.63 + W / 2), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  const L23 = ringL(2.3), L20 = ringL(20);
  ok(Math.abs(edgeOf(L23, { edgeExcl: 0.5 }) - 0.23) < 1e-6 && edgeOf(L20, { edgeExcl: 0.5 }) === 0.5 && edgeOf(L23, { edgeExcl: 0 }) === 0 && edgeOf(L23, {}) > 0.2, `가장자리 제외: 2.3 mm → ${edgeOf(L23, { edgeExcl: 0.5 }).toFixed(2)} mm · 20 mm → 0.5 mm · 0 은 0`);
  // 2026-12-22 사용자: 가장자리 제외가 잘 안 됨 — 폭 16 mm 면에 3 mm 를 넣어도 폭 10%(1.6 mm)에서 막혔음. 10% 상한은 폭 5 mm 미만 좁은 면만(툴팁과 같게)
  const F16 = recognizeLine([topFaceMesh(rectTris(0, 0, 116, 16), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
  ok(edgeOf(F16, { edgeExcl: 3 }) === 3 && edgeOf(F16, { edgeExcl: 0.5 }) === 0.5, `넓은 면(16 mm) 가장자리 제외 3 mm 그대로 (${edgeOf(F16, { edgeExcl: 3 })})`);
  { const g = tallyGeometry(F16, { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], edgeExcl: 3, quality: 'low' }); let a = 1e9, b = -1e9;
    for (let i = 0; i < g.ns; i++) for (let j = 0; j < g.nw; j++) if (g.valid[i * g.nw + j]) { a = Math.min(a, g.w0 + j * g.cell); b = Math.max(b, g.w0 + (j + 1) * g.cell); }
    ok(Math.abs(b - a - 10) < 0.05 && Math.abs(g.span[0] - 3) < 0.1 && Math.abs(g.span[1] - 113) < 0.1, `판정 범위 = 폭 ${(b - a).toFixed(2)} mm(16 − 2×3) · 길이 ${g.span.map((x) => x.toFixed(1)).join('~')} mm`); }
  // 끊어진 관측면(2026-12-22) — 조각 사이 틈(30~35 mm)의 행은 판정 칸이 없음 · 조각 안은 있음
  { const P3 = recognizeLine([topFaceMesh([...rectTris(0, 0, 30, 6), ...rectTris(35, 0, 65, 6), ...rectTris(70, 0, 100, 6)], 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
    const g = tallyGeometry(P3, { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], edgeExcl: 0.5, cellS: 1, cellW: 1 });
    const rowOk = (s) => { const i = Math.floor(s / g.ds); let v = false; for (let j = 0; j < g.nw; j++) if (g.valid[i * g.nw + j]) v = true; return v; };
    ok(!rowOk(32.5) && !rowOk(67.5) && rowOk(15) && rowOk(50) && rowOk(85), '끊어진 관측면: 틈 행은 판정에서 빠짐 · 조각 행은 판정'); }
  const G = tallyGeometry(L23, { edgeExcl: 0.5, quality: 'low' }); let wmin = 1e9, wmax = -1e9;
  for (let j = 0; j < G.nw; j++) { let c = 0; for (let i = 0; i < G.ns; i++) if (G.valid[i * G.nw + j]) c++; if (c > G.ns * 0.9) { wmin = Math.min(wmin, G.w0 + j * G.cell); wmax = Math.max(wmax, G.w0 + (j + 1) * G.cell); } }
  ok(wmax - wmin > 1.7 && wmax - wmin < 1.95, `2.3 mm 링 판정 폭 ${(wmax - wmin).toFixed(2)} mm (2.3 − 2×0.23 = 1.84)`);
}
// 2026-12-16 사용자: 화질에 따라 균일도가 급격하게 변하면 안 됨 — 넓은 면도 폭 칸 경계를 판정 띠(가장자리 제외 뒤 남은 폭) 가장자리에 맞춤.
// 전에는 면 폭에 따라 가장자리 칸이 들어가기도 빠지기도 해 화질 사이 13%p 까지 뛰고 순서(저 ≥ 중 ≥ 고)도 뒤집혔음
{ const O = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 30, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.8, smooth: 'tri3' };
  let rev = 0, jump = 0, out = 0, badCell = 0, asym = 0; const prev = {}; let widthJump = 0;
  for (let h = 6; h <= 14.01; h += 0.5) {
    const L2 = recognizeLine([topFaceMesh(rectTris(0, 0, 60, h), 2)], [{ part: 0, face: 1 }], [0, 0, 1]), u = {};
    for (const quality of ['low', 'mid', 'high']) {
      const ob = { ...O, quality }, g = tallyGeometry(L2, ob), P = g.pix, a = new Float64Array(g.ns * g.nw), mid = g.ns >> 1;
      for (let j = 0; j < P.ny; j++) for (let i = 0; i < P.nx; i++) {   // 가장자리로 갈수록 어두운 면(노이즈 없음)
        if (!g.pixOk[j * P.nx + i]) continue;
        const [s, w] = L2.toSW(P.x0 + (i + 0.5) * P.cell, P.y0 + (j + 0.5) * P.cell), e = Math.max(0, h / 2 - Math.abs(w)), si = Math.floor(s / g.ds), wj = Math.floor((w - g.w0) / g.cell);
        if (si >= 0 && si < g.ns && wj >= 0 && wj < g.nw) a[si * g.nw + wj] += P.cell * P.cell * (1 - 0.4 * Math.exp(-e / 1.5));
      }
      let used = 0; for (let j = 0; j < g.nw; j++) { if (g.valid[mid * g.nw + j]) used += g.cell; if (g.valid[mid * g.nw + j] !== g.valid[mid * g.nw + g.nw - 1 - j]) asym++; }
      out = Math.max(out, Math.abs(used - (h - 1)));   // 판정하는 폭 = 면 폭 − 가장자리 제외 양쪽
      if (Math.abs(autoWidthCell(L2, ob) - g.cell) > 1e-12) badCell++;
      u[quality] = tallyStats(g, [a], ob).rawUwid;
      if (prev[quality]) widthJump = Math.max(widthJump, Math.abs(u[quality] - prev[quality])); prev[quality] = u[quality];
    }
    if (u.low < u.mid - 0.002 || u.mid < u.high - 0.002) rev++;
    jump = Math.max(jump, u.low - u.mid, u.mid - u.high);
  }
  ok(out < 0.15 && asym === 0, `넓은 면 판정 폭 = 면 폭 − 1 mm(최대 차이 ${out.toFixed(2)} mm), 좌우 대칭`);
  ok(rev === 0 && jump < 0.09, `화질 저 ≥ 중 ≥ 고(뒤집힘 ${rev}), 이웃 화질 차이 최대 ${(jump * 100).toFixed(1)}%p`);
  ok(widthJump < 0.05, `면 폭 0.5 mm 차이에 폭 균일도가 뛰지 않음: 최대 ${(widthJump * 100).toFixed(1)}%p`);
  ok(badCell === 0, '화면의 자동 폭 칸 안내 = 실제 쓰는 칸(넓은 면)');
}
done();
