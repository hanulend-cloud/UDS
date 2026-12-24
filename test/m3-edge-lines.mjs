// 부품 외곽 모서리(선 보기·선택 외곽선, 2026-12-24) — three.js EdgesGeometry 와 같은 선을 빠르게. 큰 도면에서 [선] 첫 클릭이 8초 멈췄음
import { readFileSync } from 'node:fs';
import { hardEdges, faceEdges } from '../src/ui/m3/edge-lines.js';
let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
// 대조용 = three r160 EdgesGeometry 의 규칙을 그대로 옮긴 느린 판(문자열 열쇠)
function slow(P, T, deg) {
  const dot0 = Math.cos((Math.PI / 180) * deg), map = new Map(), out = [], key = (v) => [0, 1, 2].map((k) => Math.round(P[3 * v + k] * 1e4) + 0).join();
  for (let t = 0; t < T.length; t += 3) {
    const v = [T[t], T[t + 1], T[t + 2]], h = v.map(key), p = v.map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    const u = p[2].map((x, k) => x - p[1][k]), w = p[0].map((x, k) => x - p[1][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), N = l > 0 ? n.map((x) => x / l) : [0, 0, 0];
    if (h[0] === h[1] || h[1] === h[2] || h[2] === h[0]) continue;
    for (let j = 0; j < 3; j++) { const k = (j + 1) % 3, r = `${h[k]}_${h[j]}`, f = `${h[j]}_${h[k]}`, e = map.get(r);
      if (e) { if (N[0] * e.N[0] + N[1] * e.N[1] + N[2] * e.N[2] <= dot0) out.push(...p[j], ...p[k]); map.set(r, null); } else if (!map.has(f)) map.set(f, { a: p[j], b: p[k], N }); }
  }
  for (const e of map.values()) if (e) out.push(...e.a, ...e.b);
  return Float32Array.from(out);
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const box = (x, y, z) => { const P = [], T = []; for (const [n, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of [-1, 1]) { const b = P.length / 3, d = [x, y, z]; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[n] = s * d[n] / 2; p[u] = a * d[u] / 2; p[v] = c * d[v] / 2; P.push(...p); } T.push(...(s > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2])); } return { P: Float32Array.from(P), T: Uint32Array.from(T) }; };
{ const { P, T } = box(100, 40, 3), e = hardEdges(P, T, 25); ok(e.length === 12 * 6, `상자 = 모서리 12개(${e.length / 6})`); ok(same(e, slow(P, T, 25)), '상자: 기존 규칙과 같음'); }
{ // 원통 옆면(면 사이 각이 작아 옆선 없음) + 열린 끝
  const mk = (n) => { const P = [], T = []; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; P.push(10 * Math.cos(a), 10 * Math.sin(a), 0, 10 * Math.cos(a), 10 * Math.sin(a), 5); } for (let i = 0; i < n; i++) { const a = 2 * i, b = 2 * ((i + 1) % n); T.push(a, b, b + 1, a, b + 1, a + 1); } return [Float32Array.from(P), Uint32Array.from(T)]; };
  const [P, T] = mk(64), e = hardEdges(P, T, 25); ok(e.length === 2 * 64 * 6 && same(e, slow(P, T, 25)), '원통: 위·아래 테두리만'); const [Q, U] = mk(8); ok(hardEdges(Q, U, 25).length === 3 * 8 * 6 && same(hardEdges(Q, U, 25), slow(Q, U, 25)), '팔각 기둥: 옆 모서리도'); }
{ // 무작위 삼각형 더미: 겹친 점·찌그러진 삼각형·세 면이 만나는 모서리·음수·−0 포함
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; let good = true;
  for (let k = 0; k < 40; k++) { const nv = 30 + k, P = Float32Array.from({ length: nv * 3 }, () => Math.round((rnd() - 0.5) * 6) * (rnd() < 0.1 ? 0.00004 : 0.7)), T = Uint32Array.from({ length: 3 * 90 }, () => Math.floor(rnd() * nv)); if (!same(hardEdges(P, T, 25), slow(P, T, 25))) good = false; }
  ok(good, '무작위 40개: 기존 규칙과 완전히 같음'); }
ok(hardEdges(new Float32Array(0), new Uint32Array(0), 25).length === 0, '빈 부품');
{ // 큰 판(삼각형 40만) — 문자열 방식은 수 초
  const n = 447, P = new Float32Array(n * n * 3), T = new Uint32Array((n - 1) ** 2 * 6); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P.set([i * 0.3, j * 0.3, Math.sin(i / 9)], 3 * (i * n + j)); let o = 0; for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; T.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o); o += 6; }
  const t = performance.now(); hardEdges(P, T, 25); const ms = performance.now() - t; ok(ms < 1500, `삼각형 ${(T.length / 3 / 1e4).toFixed(0)}만 개 ${ms.toFixed(0)} ms`); }
// 면 경계 안내선(관측면 고르기, 2026-12-24) — 예전 문자열 열쇠 판과 같은 선·같은 순서. 큰 도면에서 [선택한 면 변경] 첫 클릭이 1.3~2.4초 멈췄음
function slowFace(P, T, F) {
  const nv = P.length / 3, canon = [], rep = [], by = new Map();
  for (let v = 0; v < nv; v++) { const k = [0, 1, 2].map((j) => Math.round(P[3 * v + j] * 1e3) + 0).join(); let c = by.get(k); if (c === undefined) { c = rep.length; by.set(k, c); rep.push(v); } canon[v] = c; }
  const edge = new Map(), out = [];
  for (let t = 0; t < T.length / 3; t++) for (let e = 0; e < 3; e++) {
    const a = canon[T[3 * t + e]], b = canon[T[3 * t + ((e + 1) % 3)]]; if (a === b) continue;
    const k = `${Math.min(a, b)}_${Math.max(a, b)}`, g = edge.get(k);
    if (g === undefined) edge.set(k, F[t]); else { if (g !== -1 && g !== F[t]) for (const v of [rep[a], rep[b]]) out.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); edge.set(k, -1); }
  }
  return Float32Array.from(out);
}
{ const { P, T } = box(100, 40, 3), F = Int32Array.from({ length: 12 }, (_, t) => t >> 1), e = faceEdges(P, T, F); ok(e.length === 12 * 6 && same(e, slowFace(P, T, F)), `상자 면 6개 = 경계 12개(${e.length / 6})`); }
{ let bad = 0, s = 7; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < 40; k++) { const nv = 30 + k, P = Float32Array.from({ length: nv * 3 }, () => Math.round((rnd() - 0.5) * 4)), T = Uint32Array.from({ length: 180 }, () => Math.floor(rnd() * nv)), F = Int32Array.from({ length: 60 }, () => Math.floor(rnd() * 4)); if (!same(faceEdges(P, T, F), slowFace(P, T, F))) bad++; }
  ok(bad === 0, `무작위 40개 면 경계 = 예전 결과와 같음(${bad})`); }
ok(faceEdges(new Float32Array(0), new Uint32Array(0), new Int32Array(0)).length === 0, '빈 부품 면 경계');
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
ok(!/EdgesGeometry\(/.test(src('../src/ui/mech3d-view.js')) && !/EdgesGeometry\(/.test(src('../src/ui/compare3d.js')), '주 3D·전후 비교 모두 빠른 계산 사용');
console.log(fail ? `${fail} FAIL` : 'all PASS'); process.exit(fail ? 1 : 0);
