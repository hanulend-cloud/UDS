// 가상 관측면(관측 거리, 2026-11-30 사용자: 가상의 관측면도 그려줘야) — 순수. 3D 덧그림용 좌표만 만든다.
// 평면 = 관측면에서 보는 방향으로 obs.dist 띄운 자리(tally.makeAccumulator 와 같음: 높이 hMin + dist).
// 반환 { edges: [닫힌 테두리 Float32Array(x,y,z…)], judge: [판정 범위(관측면 모양) 테두리], fill: 삼각형 Float32Array } | null
import { obsDist } from '../../engine/mech3d/tally.js';

export function screenPlane(line, G, obs, n = 0) {
  const dist = obsDist(obs);
  if (!dist || !line || !G || line.data?.surface === 'cylinder' || typeof line.fromSW !== 'function') return null;
  const L = G.L ?? line.length, closed = !!line.closed, N = n || (closed ? 160 : 80);
  const ss = Array.from({ length: closed ? N : N + 1 }, (_, k) => (k / N) * L);
  const P = (s, w) => { const [x, y] = line.fromSW(s, w); return line.to3D(x, y, dist); };
  const wA = G.w0, wB = G.w0 + G.nw * G.cell, half = (line.width ?? 0) / 2;
  const loop = (pts) => Float32Array.from(pts.flat());
  const ring = (w) => loop([...ss.map((s) => P(s, w)), P(ss[0], w)]);
  const rect = (a, b) => loop([...ss.map((s) => P(s, a)), ...ss.slice().reverse().map((s) => P(s, b)), P(ss[0], a)]);
  const edges = closed ? [ring(wA), ring(wB)] : [rect(wA, wB)];
  const judge = half > 0 ? (closed ? [ring(-half), ring(half)] : [rect(-half, half)]) : [];
  const tri = [], m = closed ? ss.length : ss.length - 1;
  for (let k = 0; k < m; k++) {
    const s0 = ss[k], s1 = closed ? ss[(k + 1) % ss.length] + (k + 1 === ss.length ? L : 0) : ss[k + 1];
    const a = P(s0, wA), b = P(s1, wA), c = P(s1, wB), d = P(s0, wB);
    tri.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return { edges, judge, fill: Float32Array.from(tri) };
}

// 가상 관측면 색지도(2026-11-30 사용자: 관측면에 depth 를 주면 관측면이 옮겨 간 느낌) — colormap.buildObsOverlay 와 같은 형식
// { positions, triangles, cells, sw }. 정점 = 칸 중심(정점 번호 = 칸 번호), 이웃 칸 중심을 삼각형으로 이음(링은 이음매까지). 거리 없음 = null
export function buildScreenOverlay(line, G, obs) {
  const dist = obsDist(obs);
  if (!dist || !line || !G || line.data?.surface === 'cylinder' || typeof line.fromSW !== 'function') return null;
  const { ns, nw } = G, n = ns * nw, positions = new Float32Array(n * 3), sw = new Float32Array(n * 2), cells = new Int32Array(n), tri = [];
  for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) {
    const k = i * nw + j, s = (i + 0.5) * G.ds, w = G.w0 + (j + 0.5) * G.cell, [x, y] = line.fromSW(s, w), p = line.to3D(x, y, dist);
    positions[3 * k] = p[0]; positions[3 * k + 1] = p[1]; positions[3 * k + 2] = p[2]; sw[2 * k] = s; sw[2 * k + 1] = w; cells[k] = k;
  }
  const iMax = G.closed ? ns : ns - 1;
  for (let i = 0; i < iMax; i++) {
    const i1 = (i + 1) % ns;
    for (let j = 0; j < nw - 1; j++) { const a = i * nw + j, b = i1 * nw + j; tri.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  return { positions, triangles: Uint32Array.from(tri), cells, sw, screen: true };
}
