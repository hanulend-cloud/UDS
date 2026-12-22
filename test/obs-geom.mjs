// 관측면 테두리·채움 좌표(2026-12-22: 3D 부품 클릭 지연 — 클릭마다 전 삼각형을 다시 훑던 것을 캐시)
import { obsGeom, overlayKey } from '../src/ui/obs-geom.js';
let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
// 부품 0: 사각형 두 개(면 1 = 삼각형 0·1, 면 2 = 삼각형 2·3)
const P = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 3, 1, 0, 2, 1, 0]);
const T = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
const parts = [{ positions: P, triangles: T, faceIds: new Int32Array([1, 1, 2, 2]) }];
const a = obsGeom(parts, [{ part: 0, face: 1 }]);
ok(a.fill.length === 18 && a.edges.length === 4 * 6, `면 1: 채움 삼각형 2개 · 바깥 모서리 4개(대각선 제외) — ${a.fill.length / 9} · ${a.edges.length / 6}`);
const b = obsGeom(parts, [{ part: 0, face: 1 }]);
ok(a === b, '같은 부품·같은 면 = 다시 계산 안 함(같은 결과 객체)');
const c = obsGeom(parts, [{ part: 0, face: 1 }, { part: 0, face: 2 }]);
ok(c !== a && c.fill.length === 36 && c.edges.length === 8 * 6, '면이 바뀌면 다시 계산');
const parts2 = [{ ...parts[0] }];
ok(obsGeom(parts2, [{ part: 0, face: 1 }]) !== a, '도면(부품 배열)이 바뀌면 다시 계산');
ok(obsGeom(parts, []).fill.length === 0, '면 없음 = 빈 좌표');
{ // 3D 겹침 그림(관측면·원뿔·화살표) 키 — 내용이 같으면 같은 키(부품 클릭만으로는 다시 그리지 않음)
  const scr = { fill: new Float32Array(3) };
  const o = () => ({ obsFaces: [{ part: 0, face: 1 }], line3d: null, cones: [{ pos: [0, 0, 1], axis: [0, 0, 1], half: 60, len: 4, n: 0 }], coneSel: null, obsArrow: { pos: [0, 0, 2], axis: [0, 0, 1], incoming: false }, screen: scr });
  ok(overlayKey(o()) === overlayKey(o()), '같은 내용(새 객체) = 같은 키');
  const m = o(); m.cones[0].pos = [1, 0, 1]; ok(overlayKey(m) !== overlayKey(o()), 'LED 원뿔이 움직이면 다른 키');
  const n = o(); n.coneSel = 0; ok(overlayKey(n) !== overlayKey(o()), '고른 LED 가 바뀌면 다른 키');
  const q = o(); q.screen = { fill: new Float32Array(3) }; ok(overlayKey(q) !== overlayKey(o()), '가상 관측면이 새로 계산되면 다른 키');
  const f = o(); f.obsFaces = []; ok(overlayKey(f) !== overlayKey(o()), '관측면이 바뀌면 다른 키'); }
if (fail) process.exitCode = 1; else console.log('all PASS');
