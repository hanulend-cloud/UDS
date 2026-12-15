// 2D 광량 분포 모양대로 그리기(2026-11-06): node test/map-shape.mjs
import { mapShape, shapeLayout } from '../src/ui/m3/map-shape.js';
import { ok, done } from './mech3d-util.mjs';

// 반지름 30 mm 링(반시계), 폭 ±4 mm — line.fromSW 와 같은 규칙(+w = 진행 방향 왼쪽 = 안쪽)
const R = 30, L = 2 * Math.PI * R;
const ring = { closed: true, fromSW: (s, w) => { const f = s / R, tx = -Math.sin(f), ty = Math.cos(f); return [R * Math.cos(f) - w * ty, R * Math.sin(f) + w * tx]; } };
const G = { ns: 72, nw: 8, ds: L / 72, w0: -4, cell: 1, L, closed: true };
const sh = mapShape(ring, G);
ok(sh.closed && sh.ccw && sh.wOut === -1, `링 정보: 닫힘 · 반시계 · +w = 안쪽 (${sh.wOut})`);
ok(Math.abs(sh.xy[0] - 34) < 1e-4 && Math.abs(sh.xy[1]) < 1e-4, '칸 모서리 = 실제 좌표(s 0, w −4 → 반지름 34)');
const box = { x: 0, y: 0, w: 400, h: 300 };
for (const mode of ['ring', 'real']) {
  const Ly = shapeLayout(G, sh, box, [0, 7], mode);
  let back = 0, n = 0;
  for (let i = 0; i < G.ns; i += 7) for (let j = 0; j < 8; j += 3) { const q = Ly.quad(i, j), c = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], r = Ly.at(c[0], c[1]); n++; if (r && r[0] === i && r[1] === j) back++; }
  ok(back === n, `${mode}: 칸 가운데 → 같은 칸 ${back}/${n}`);
  ok(!Ly.at(-50, -50) && !Ly.at(200, 150), `${mode}: 그림 밖·링 가운데 구멍 = 칸 없음`);
  const [x, y] = Ly.toPx(G.ds * 10.5, -3.5), q = Ly.quad(10, 0);
  ok(Math.min(...q.map((p) => p[0])) - 1e-6 <= x && x <= Math.max(...q.map((p) => p[0])) + 1e-6 && Math.min(...q.map((p) => p[1])) - 1e-6 <= y && y <= Math.max(...q.map((p) => p[1])) + 1e-6, `${mode}: 점 → 그 칸 안`);
}
{ const Lr = shapeLayout(G, sh, box, [0, 7], 'ring'), Le = shapeLayout(G, sh, box, [0, 7], 'real');
  const thick = (Ly) => { const a = Ly.P(0, 0), b = Ly.P(0, 8); return Math.hypot(a[0] - b[0], a[1] - b[1]); }, dia = (Ly) => { const a = Ly.P(0, 4), b = Ly.P(36, 4); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  ok(thick(Lr) / dia(Lr) > 1.5 * (thick(Le) / dia(Le)), `링 = 두께를 키움 (두께/지름 ${(thick(Lr) / dia(Lr)).toFixed(2)} vs 실제 ${(thick(Le) / dia(Le)).toFixed(2)})`);
  ok(Math.abs(Le.info.mm[0] - Le.info.mm[1]) < 0.5 && Math.abs(Le.info.mm[0] - 68) < 0.5, `실제 모양 = 지름 68 mm 원(가로 ${Le.info.mm[0].toFixed(1)} · 세로 ${Le.info.mm[1].toFixed(1)})`);
  const rIn = (Ly, j) => { const p = Ly.P(5, j), c = Lr.info.center; return Math.hypot(p[0] - c[0], p[1] - c[1]); };
  ok(rIn(Lr, 8) < rIn(Lr, 0), '링: +w 쪽이 안쪽(실제와 같은 방향)');
  const pr = Lr.P(0, 4), pe = Le.P(0, 4), ce = Le.P(36, 4), mid = [(pe[0] + ce[0]) / 2, (pe[1] + ce[1]) / 2];
  ok(pr[0] > Lr.info.center[0] && pe[0] > mid[0], '시작점이 같은 쪽(오른쪽)');
  const q1 = Lr.P(18, 4), e1 = Le.P(18, 4);
  ok(q1[1] < Lr.info.center[1] && e1[1] < mid[1], '돌아가는 방향도 같음(반시계 → 화면에서 위로)');
}
{ // 열린 ㄱ자 라인 — 실제 모양
  const lshape = { closed: false, fromSW: (s, w) => (s <= 50 ? [s, w] : [50 - w, s - 50]) };
  const G2 = { ns: 20, nw: 4, ds: 5, w0: -2, cell: 1, L: 100, closed: false }, s2 = mapShape(lshape, G2), Ly = shapeLayout(G2, s2, box, [0, 3], 'real');
  ok(Math.abs(Ly.info.mm[0] - 52) < 0.5 && Math.abs(Ly.info.mm[1] - 52) < 0.5, `ㄱ자 실제 크기 ${Ly.info.mm.map((v) => v.toFixed(0)).join('×')}`);
{ // 원통은 계산용 펼침(fromSW)이 아니라 물리 원주 표시(mapSW)를 사용 — 3D·2D·실제 비율 방향 일치
  const cyl = { closed: true, fromSW: (s, w) => [s, w], mapSW: (s, w) => { const a = s / R; return [(R + w) * Math.cos(a), (R + w) * Math.sin(a)]; } };
  const sc = mapShape(cyl, G), Lr = shapeLayout(G, sc, box, [0, 7], 'ring'), Le = shapeLayout(G, sc, box, [0, 7], 'real');
  const cr = Lr.info.center, er = Le.info.mm, pr = Lr.P(18, 4), pe = Le.P(18, 4), p0 = Le.P(0, 4), p2 = Le.P(36, 4), ce = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
  ok(sc.ccw && sc.wOut === 1, '원통 표시 좌표: +s 반시계 · +w 바깥쪽');
  ok(pr[1] < cr[1] && pe[1] < ce[1], '원통 밝기 방향: 기본 2D·실제 비율 모두 3D +Y를 화면 위로 표시');
  ok(Math.abs(er[0] - er[1]) < 0.5 && Math.abs(er[0] - 68) < 0.5, '원통 실제 비율 = 지름 68 mm 링(' + er.map((v) => v.toFixed(1)).join('×') + ')');
}

}
// 링 2D 그림 속도(2026-11-19) — 칸(고화질 6.8만 칸)마다 fill·stroke 하던 것이 갱신(1초)마다 1초 넘게 화면을 잡아 '화면이 9초 동안 멈춤'.
// 화소 → 칸 표를 배치가 바뀔 때만 만들고, 갱신 때는 화소에 칸 색만 채움 — 칸 가운데 화소 = 그 칸의 색
{
  const { drawMap, buildLut } = await import('../src/ui/m3/results-panel.js');
  const valid = new Uint8Array(G.ns * G.nw).fill(1), map = Float64Array.from(valid, (_, k) => 1 + (k % 37));
  let fills = 0, img = null;
  const ctx = new Proxy({ measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    fill() { fills++; }, putImageData(d) { img = d; } }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const cv = { width: 600, height: 400, getContext: () => ctx }, v = { G: { ...G, valid }, map, shape: sh };
  drawMap(cv, v, 1);
  ok(fills < 50 && !!img, `링 그림: 칸마다 칠하지 않음 (fill ${fills}회 · 칸 ${G.ns * G.nw}개)`);
  const LUT = buildLut(), Ly = cv._mapv.ly;
  let good = 0, n = 0;
  for (let i = 0; i < G.ns; i += 5) for (let j = 0; j < G.nw; j++) {
    const k = i * G.nw + j, Q = Ly.quad(i, j), q = [Math.floor(Q.reduce((s, p) => s + p[0], 0) / 4), Math.floor(Q.reduce((s, p) => s + p[1], 0) / 4)];   // 칸 가운데 화소
    const p = (q[1] * img.width + q[0]) * 4, l = Math.max(0, Math.min(255, Math.round((map[k] / 37) * 255))) * 3;
    const near = (a) => Math.abs(img.data[p] - LUT[a]) + Math.abs(img.data[p + 1] - LUT[a + 1]) + Math.abs(img.data[p + 2] - LUT[a + 2]);
    let best = Infinity; for (let dl = -12; dl <= 12; dl++) { const a = Math.max(0, Math.min(255, l / 3 + dl)) * 3; best = Math.min(best, near(a)); }   // 칸 사이 보간(2026-11-22) — 화소 가운데가 칸 가운데에서 반 화소 비켜 있고 이 시험 지도는 이웃 칸 값이 크게 뛰어 ±12단계(이웃 칸 색과는 수십 단계 차이)
    n++; if (best === 0 && img.data[p + 3] === 255) good++;
  }
  ok(n > 50 && good === n, `링 그림: 칸 가운데 화소 = 그 칸 색(±12단계) (${good}/${n})`);
  // 부드럽게(2026-11-22 사용자: 시뮬레이션 결과가 화소처럼 보임) — 칸 경계 화소 = 두 칸 가운데 값의 중간 색(칸 계단 없음). 판정 값은 그대로
  const radial = Float64Array.from(valid, (_, k) => 1 + (k % G.nw)), v2 = { G: { ...G, valid }, map: radial, shape: sh };
  const cv2 = { width: 600, height: 400, getContext: () => ctx }; img = null; drawMap(cv2, v2, 1);
  let mid = 0, m = 0;
  for (let i = 0; i < G.ns; i += 6) for (let j = 1; j < G.nw - 2; j++) {
    const [px, py] = cv2._mapv.ly.toPx((i + 0.5) * G.ds, G.w0 + (j + 1) * G.cell), p = (Math.floor(py) * img.width + Math.floor(px)) * 4;
    const lo = Math.round(((j + 1) / G.nw) * 255), hi = Math.round(((j + 2) / G.nw) * 255);
    let bi = -1, bd = Infinity; for (let a = 0; a < 256; a++) { const d = Math.abs(img.data[p] - LUT[3 * a]) + Math.abs(img.data[p + 1] - LUT[3 * a + 1]) + Math.abs(img.data[p + 2] - LUT[3 * a + 2]); if (d < bd) { bd = d; bi = a; } }
    m++; if (bi > lo + 3 && bi < hi - 3) mid++;
  }
  ok(m > 20 && mid === m, `링 그림: 칸 경계 = 두 칸 사이 중간 색, 계단 없음 (${mid}/${m})`);
  img = null; map[0] = 99; drawMap(cv, v, 1);
  ok(!!img && cv._pix?.built === 1, '링 그림: 값만 바뀌면 화소 표를 다시 만들지 않음');
}
{ // 2026-12-15 사용자: 3D 관측면과 2D '실제 비율' 모양이 다름(사선 끝이 계산 칸 모양으로 깎임) → 2D 도 실제 면 윤곽으로
  const { faceShape, orientShape } = await import('../src/ui/m3/map-shape.js'), { drawMap } = await import('../src/ui/m3/results-panel.js');
  // 끝이 45° 로 잘린 띠(평행사변형) 20 × 4 mm. 칸 1.5 mm 급 → 모서리 칸은 유효하지 않음
  const line = { closed: false, data: {}, to2D: (p) => [p[0], p[1]], fromSW: (s, w) => [s, w] }, G = { ns: 14, nw: 3, ds: 20 / 14, w0: -2, cell: 4 / 3, L: 20, closed: false };
  const valid = new Uint8Array(42).fill(1); valid[2] = valid[1] = 0; valid[13 * 3] = valid[13 * 3 + 1] = 0;   // 양 끝 일부 칸 = 면 밖으로 침
  const pos = [0, -2, 5, 16, -2, 5, 20, 2, 5, 4, 2, 5], ov = { positions: Float32Array.from(pos), triangles: Uint32Array.from([0, 1, 2, 0, 2, 3]), sw: Float32Array.from([0, -2, 16, -2, 20, 2, 4, 2]), cells: Int32Array.from([0, 33, 41, 8]) };
  const face = faceShape(ov, line), sh = { ...mapShape(line, G), face };
  ok(face.xy.length === 8 && face.xy[4] === 20 && faceShape({ ...ov, screen: true }, line) === null && faceShape(ov, { ...line, data: { surface: 'cylinder' } }) === null, '실제 면 = 펼치지 않은 평면 좌표 · 가상 관측면·원통은 칸 그대로');
  let img = null; const ctx = new Proxy({ measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData(d) { img = d; } }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const paint = (shape) => { const cv = { width: 500, height: 200, getContext: () => ctx }; img = null; drawMap(cv, { G: { ...G, valid }, map: new Float64Array(42).fill(5), shape }, 1, null, true); return cv; };
  const cv = paint(sh), Ly = cv._mapv.ly, sc = Ly.info.scale, A = (shape) => { paint(shape); let n = 0; for (let p = 3; p < img.data.length; p += 4) if (img.data[p]) n++; return n; };
  ok(Math.abs(A(sh) / (64 * sc * sc) - 1) < 0.03, `칠한 넓이 = 실제 면 64 mm² (${(A(sh) / (sc * sc)).toFixed(1)})`);
  paint(sh); const on = (x, y) => { const [px, py] = Ly.faceToPx(x, y); return img.data[(Math.floor(py) * 500 + Math.floor(px)) * 4 + 3] === 255; };
  ok(on(0.6, -1.8) && on(19.4, 1.8) && on(3.6, 1.2) && !on(0.6, 1.5) && !on(19.4, -1.5) && !on(2, 1.5), '뾰족한 끝까지 채우고 사선 밖은 비움');
  const c = cv._mapv.at(...Ly.faceToPx(19.4, 1.8)); ok(c && valid[c[0] * 3 + c[1]] === 1 && cv._mapv.at(...Ly.faceToPx(0.5, 1.5)) === null, '마우스 값 = 면 안이면 유효 칸, 밖이면 없음');
  ok(Math.abs(Ly.info.mm[0] - 20) < 1e-5 && Math.abs(Ly.info.mm[1] - 4) < 1e-5, '크기 = 실제 면');
  const rot = orientShape(sh, { rot: 1, fh: false, fv: false }); ok(Math.abs(rot.face.xy[4] - 2) < 1e-5 && Math.abs(rot.face.xy[5] + 20) < 1e-5 && sh.face.xy[4] === 20, '돌리기도 같이 · 원본 그대로');
}
{ // 실제 비율 그림의 x·y 눈금(2026-12-15 사용자) — 왼쪽 아래 = 0, mm
  const { axisTicks } = await import('../src/ui/m3/map-shape.js');
  ok(axisTicks(40, 400, 50).join() === '0,5,10,15,20,25,30,35,40', `40 mm 를 400 px 에: ${axisTicks(40, 400, 50)}`);
  ok(axisTicks(40, 100, 50).join() === '0,20,40', `좁으면 성기게: ${axisTicks(40, 100, 50)}`);
  ok(axisTicks(8, 30, 24).join() === '0,8' && axisTicks(8, 10, 24).join() === '8', `얇은 막대 = 전체 폭 숫자는 남김: ${axisTicks(8, 30, 24)} / ${axisTicks(8, 10, 24)}`);
  const Le = shapeLayout(G, sh, box, [0, 7], 'real'), [x, y, w, h] = Le.info.rect;
  ok(Math.abs(w / h - Le.info.mm[0] / Le.info.mm[1]) < 1e-6 && x >= -1e-6 && y >= -1e-6 && x + w <= 400 + 1e-6 && y + h <= 300 + 1e-6, '눈금 상자 = 그림이 차지하는 자리(비율 그대로)');
}
done();
