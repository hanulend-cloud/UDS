// 가상 관측면(관측 거리) 3D 그림(2026-11-30 사용자: 가상의 관측면도 그려줘야): node test/screen-plane.mjs
import { screenPlane, buildScreenOverlay } from '../src/ui/m3/screen-plane.js';
import { obsPoint } from '../src/ui/m3/colormap.js';
import { recognizeLine } from '../src/engine/mech3d/line.js';
import { tallyGeometry } from '../src/engine/mech3d/tally.js';
import { topFaceMesh, rectTris, annulusTris, ok, done } from './mech3d-util.mjs';

const obs = { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1], cone: 30, edgeExcl: 0.5, quality: 'low' };
const line = recognizeLine([topFaceMesh(rectTris(0, 0, 100, 6), 2)], [{ part: 0, face: 1 }], [0, 0, 1]);
ok(screenPlane(line, tallyGeometry(line, obs), obs) === null, '거리 없음 = 안 그림');
const far = { ...obs, dist: 10, screenW: 20 }, G = tallyGeometry(line, far), sp = screenPlane(line, G, far);
const pts = (a) => { const o = []; for (let k = 0; k < a.length; k += 3) o.push([a[k], a[k + 1], a[k + 2]]); return o; };
const all = sp.edges.flatMap(pts);
ok(sp.edges.length === 1 && all.every((p) => Math.abs(p[2] - 12) < 1e-6), `열린 라인: 테두리 1개(사각형), 모두 높이 2 + 10 = 12`);
const ys = all.map((p) => p[1]), xs = all.map((p) => p[0]);
ok(Math.min(...ys) < 3 - 20 && Math.max(...ys) > 3 + 20 && Math.min(...xs) <= 0.5 && Math.max(...xs) >= 99.5, `넓힌 크기 그대로: y ${Math.min(...ys).toFixed(1)}~${Math.max(...ys).toFixed(1)}, x ${Math.min(...xs).toFixed(1)}~${Math.max(...xs).toFixed(1)}`);
const f = pts(sp.fill);
ok(f.length > 0 && f.length % 3 === 0 && f.every((p) => Math.abs(p[2] - 12) < 1e-6), '채움 = 삼각형들(같은 높이)');
const J = sp.judge.flatMap(pts).map((p) => p[1]);
ok(sp.judge.length === 1 && Math.min(...J) > -0.5 && Math.max(...J) < 6.5, `판정 범위 테두리 = 관측면 모양(y ${Math.min(...J).toFixed(1)}~${Math.max(...J).toFixed(1)})`);

const ring = recognizeLine([topFaceMesh(annulusTris(0, 0, 33, 39), 2)], [{ part: 0, face: 1 }], [0, 0, 1]), fr = { ...obs, dist: 50 };
const sr = screenPlane(ring, tallyGeometry(ring, fr), fr), rr = sr.edges.map((e) => pts(e).map((p) => Math.hypot(p[0], p[1])));
ok(sr.edges.length === 2 && rr.every((r) => Math.max(...r) - Math.min(...r) < 0.5) && sr.edges.flatMap(pts).every((p) => Math.abs(p[2] - 52) < 1e-6), `링: 테두리 원 2개(안·밖), 높이 52 — 반지름 ${rr.map((r) => r[0].toFixed(1)).join(', ')}`);
ok(screenPlane({ ...ring, data: { ...ring.data, surface: 'cylinder' } }, tallyGeometry(ring, fr), fr) === null, '원통 옆면 = 안 그림');
// 관측면이 옮겨 간 느낌(2026-11-30 사용자) — 거리를 넣으면 색지도도 가상 관측면 위에: 칸 중심 정점 격자, 정점마다 칸 번호
{ const Gf = tallyGeometry(line, far), ov = buildScreenOverlay(line, Gf, far);
  ok(ov.positions.length / 3 === Gf.ns * Gf.nw && ov.cells.length === Gf.ns * Gf.nw && ov.cells[5] === 5, `색지도 정점 = 칸 수 ${Gf.ns}×${Gf.nw}, 정점 = 칸 번호`);
  const P = pts(ov.positions); ok(P.every((p) => Math.abs(p[2] - 12) < 1e-6), '색지도 높이 = 가상 관측면(12)');
  ok(ov.triangles.length === (Gf.ns - 1) * (Gf.nw - 1) * 6 && Math.max(...ov.triangles) < P.length, '열린 라인: 이웃 칸 중심을 잇는 삼각형');
  const q = obsPoint(ov, Gf, 50.2, 0.1); ok(q && Math.abs(q[2] - 12) < 1e-6, '최저·최고점 표시도 가상 관측면 위');
  const Gr = tallyGeometry(ring, fr), orr = buildScreenOverlay(ring, Gr, fr);
  ok(orr.triangles.length === Gr.ns * (Gr.nw - 1) * 6, '링: 이음매까지 이음');
  ok(buildScreenOverlay(line, tallyGeometry(line, obs), obs) === null, '거리 없음 = null'); }
done();
