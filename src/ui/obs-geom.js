// 관측면 테두리·채움 좌표(순수) — 3D 화면이 클릭마다 다시 그릴 때 전 삼각형을 다시 훑지 않게 마지막 결과를 캐시(2026-12-22 사용자: 부품 클릭 지연)
// parts = 3D 부품 배열(positions·triangles·faceIds), faces = [{ part, face }]
// 반환 { fill: 채움 삼각형 좌표(Float32Array, 9개씩), edges: 바깥 모서리(한 번만 쓰인 모서리) 선분 좌표(6개씩) }
import { weld, edgeIds } from './m3/edge-lines.js';
let last = null;
export function obsGeom(parts, faces) {
  const key = faces.map((f) => `${f.part}|${f.face}`).join(',');
  if (last && last.parts === parts && last.key === key) return last.out;
  const want = new Map(); for (const f of faces) { if (!want.has(f.part)) want.set(f.part, new Set()); want.get(f.part).add(f.face); }
  const fill = [], edges = [];
  for (const [pi, set] of want) {
    const p = parts[pi]; if (!p?.triangles) continue;
    const P = p.positions, T = p.triangles, F = p.faceIds;
    const at = fill.length;
    for (let t = 0; t < T.length / 3; t++) {
      if (!set.has(F[t])) continue;
      for (let j = 0; j < 3; j++) { const v = T[3 * t + j]; fill.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); }
    }
    // 같은 자리 꼭짓점(번호가 달라도) = 같은 점(0.001 mm). 한 번만 쓰인 변 = 바깥 모서리 — 숫자 표로(2026-12-24: 삼각형 21만 개 면에서 문자열 열쇠가 234 ms)
    const C = Float64Array.from(fill.slice(at)), n = C.length / 3, rep = weld(C, 1e3), E = edgeIds(n), cnt = new Uint8Array(n), A = new Int32Array(n), next = (i) => (i % 3 === 2 ? i - 2 : i + 1);
    for (let i = 0; i < n; i++) { const e = E.id(rep[i], rep[next(i)]); if (!cnt[e]) A[e] = i; if (cnt[e] < 2) cnt[e]++; }
    for (let e = 0; e < E.size(); e++) if (cnt[e] === 1) for (const i of [A[e], next(A[e])]) edges.push(C[3 * i], C[3 * i + 1], C[3 * i + 2]);
  }
  const out = { fill: Float32Array.from(fill), edges: Float32Array.from(edges) };
  last = { parts, key, out };
  return out;
}
// 3D 겹침 그림(관측면 테두리·채움 · LED 원뿔 · 관측면 화살표 · 가상 관측면) 키 — 같으면 다시 그리지 않음(부품 클릭마다 15 ms+ 들던 것)
// 배열·객체는 내용으로, 가상 관측면·라인 좌표(큰 배열)는 객체 번호로 비교
const ids = new WeakMap(); let nId = 0;
const idOf = (o) => (o && typeof o === 'object' ? (ids.get(o) ?? (ids.set(o, ++nId), nId)) : '');
export const overlayKey = (o) => JSON.stringify([o.obsFaces ?? [], o.cones ?? [], o.coneSel ?? null, o.obsArrow ?? null, idOf(o.screen), idOf(o.line3d)]);
// 관측면 면적 가중 중심·대각선(화살표 위치·길이용) — 관측면이 있는 부품만 훑고 마지막 결과를 캐시(2026-12-22: 큰 도면에서 클릭마다 150 ms+)
// 반환 { pos:[x,y,z], diag, area } | null(면 없음·면적 0)
let lastC = null;
export function obsCentroid(parts, faces) {
  const key = faces.map((f) => `${f.part}|${f.face}`).join(',');
  if (lastC && lastC.parts === parts && lastC.key === key) return lastC.out;
  const want = new Map(); for (const f of faces) { if (!want.has(f.part)) want.set(f.part, new Set()); want.get(f.part).add(f.face); }
  const c = [0, 0, 0], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let A = 0;
  for (const [pi, set] of want) {
    const p = parts[pi]; if (!p?.triangles) continue;
    const P = p.positions, T = p.triangles, F = p.faceIds;
    for (let t = 0; t < T.length / 3; t++) {
      if (!set.has(F[t])) continue;
      const a = T[3 * t] * 3, b = T[3 * t + 1] * 3, cc = T[3 * t + 2] * 3;
      const u0 = P[b] - P[a], u1 = P[b + 1] - P[a + 1], u2 = P[b + 2] - P[a + 2], v0 = P[cc] - P[a], v1 = P[cc + 1] - P[a + 1], v2 = P[cc + 2] - P[a + 2];
      const ar = Math.hypot(u1 * v2 - u2 * v1, u2 * v0 - u0 * v2, u0 * v1 - u1 * v0) / 2;
      for (let k = 0; k < 3; k++) {
        c[k] += (ar * (P[a + k] + P[b + k] + P[cc + k])) / 3;
        lo[k] = Math.min(lo[k], P[a + k], P[b + k], P[cc + k]); hi[k] = Math.max(hi[k], P[a + k], P[b + k], P[cc + k]);
      }
      A += ar;
    }
  }
  const out = A > 0 ? { pos: c.map((x) => x / A), diag: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), area: A } : null;
  lastC = { parts, key, out };
  return out;
}
