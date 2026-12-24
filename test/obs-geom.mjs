// 관측면 테두리·채움 좌표(2026-12-22: 3D 부품 클릭 지연 — 클릭마다 전 삼각형을 다시 훑던 것을 캐시)
import { obsGeom, overlayKey, obsCentroid } from '../src/ui/obs-geom.js';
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
{ // 관측면 화살표 위치(면적 가중 중심 · 대각선) — 관측면이 있는 부품만 훑고, 같으면 캐시(큰 도면 클릭 150 ms+)
  const c1 = obsCentroid(parts, [{ part: 0, face: 1 }]);
  ok(Math.hypot(c1.pos[0] - 0.5, c1.pos[1] - 0.5, c1.pos[2]) < 1e-9 && Math.abs(c1.diag - Math.SQRT2) < 1e-9 && Math.abs(c1.area - 1) < 1e-9, `면 1 중심 (0.5,0.5,0) · 대각선 √2 · 면적 1 — ${c1.pos} · ${c1.diag}`);
  ok(obsCentroid(parts, [{ part: 0, face: 1 }]) === c1, '같은 부품·면 = 캐시');
  const big = [{}, parts[0]];   // 0번 = 관측면 없는 부품(삼각형 없음) — 훑지 않음
  ok(obsCentroid(big, [{ part: 1, face: 2 }]).pos[0] === 2.5, '관측면 부품만 훑음(다른 부품은 건드리지 않음)');
  ok(obsCentroid(parts, []) === null, '면 없음 = null'); }
{ // 화면을 먼저 그린 뒤 무거운 일(2026-12-24 사용자: 면 선택 지연) — 같은 이름은 마지막 것 한 번만, 먼저 처리하면 취소
  const { afterPaint } = await import('../src/ui/after-paint.js');
  const q = [], win = { requestAnimationFrame: (f) => q.push(f), setTimeout: (f, ms) => (q.push(f), ms) }, P = afterPaint(win), log = [], run = () => { while (q.length) q.shift()(); };
  P.later('g', () => log.push('a')); P.later('g', () => log.push('b')); ok(log.length === 0, '바로 실행하지 않음'); run(); ok(log.join() === 'b', `마지막 것 한 번만: ${log}`);
  P.later('g', () => log.push('c')); P.cancel('g'); run(); ok(log.join() === 'b', '취소하면 실행 안 함');
  P.later('x', () => log.push('x')); P.later('y', () => log.push('y')); run(); ok(log.join() === 'b,x,y', '이름이 다르면 각각'); }
{ // 관측 부품만 보냄 · 번호는 그대로
  const { onlyParts } = await import('../src/ui/after-paint.js'), out = onlyParts([parts[0], { ...parts[0] }, parts[0]], [{ part: 1, face: 2 }]);
  ok(out.length === 3 && out[0].triangles.length === 0 && out[1].triangles === T && out[2].positions.length === 0, '라인 인식 = 관측면 부품 메쉬만 복사(번호 유지)'); }
{ // 관측 방향 — 관측면이 없는 부품은 건드리지 않음
  const { obsDirection } = await import('../src/engine/mech3d/line.js'), trap = { get positions() { throw Error('훑음'); }, get triangles() { throw Error('훑음'); } };
  let d = null; try { d = obsDirection([trap, parts[0]], [{ part: 1, face: 1 }]); } catch {} ok(d && d[2] === 1, `다른 부품은 훑지 않음: ${d}`); }
{ // 큰 면(타공판)도 빠르게 — 예전 문자열 열쇠
  const n = 330, P = new Float32Array(n * n * 3), T = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P.set([i * 0.3, j * 0.3, 0], 3 * (i * n + j));
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; T.push(a, a + n, a + n + 1, a, a + n + 1, a + 1); }
  const p = [{ positions: P, triangles: Uint32Array.from(T), faceIds: new Int32Array(T.length / 3) }], t = performance.now(), g = obsGeom(p, [{ part: 0, face: 0 }]), ms = performance.now() - t;
  ok(g.edges.length === 4 * (n - 1) * 6 && ms < 150, `삼각형 ${(T.length / 3e4).toFixed(0)}만 면 테두리 ${ms.toFixed(0)} ms · 모서리 ${g.edges.length / 6}`); }
if (fail) process.exitCode = 1; else console.log('all PASS');
