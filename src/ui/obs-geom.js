// 관측면 테두리·채움 좌표(순수) — 3D 화면이 클릭마다 다시 그릴 때 전 삼각형을 다시 훑지 않게 마지막 결과를 캐시(2026-12-22 사용자: 부품 클릭 지연)
// parts = 3D 부품 배열(positions·triangles·faceIds), faces = [{ part, face }]
// 반환 { fill: 채움 삼각형 좌표(Float32Array, 9개씩), edges: 바깥 모서리(한 번만 쓰인 모서리) 선분 좌표(6개씩) }
let last = null;
export function obsGeom(parts, faces) {
  const key = faces.map((f) => `${f.part}|${f.face}`).join(',');
  if (last && last.parts === parts && last.key === key) return last.out;
  const want = new Map(); for (const f of faces) { if (!want.has(f.part)) want.set(f.part, new Set()); want.get(f.part).add(f.face); }
  const fill = [], edges = [];
  for (const [pi, set] of want) {
    const p = parts[pi]; if (!p?.triangles) continue;
    const P = p.positions, T = p.triangles, F = p.faceIds;
    // 같은 자리 꼭짓점(번호가 달라도) = 같은 점 — 좌표를 0.001 mm 로 맞춘 키
    const vk = new Map(), id = (i) => { const k = `${P[3 * i].toFixed(3)},${P[3 * i + 1].toFixed(3)},${P[3 * i + 2].toFixed(3)}`; let v = vk.get(k); if (v === undefined) { v = vk.size; vk.set(k, v); } return v; };
    const cnt = new Map();
    for (let t = 0; t < T.length / 3; t++) {
      if (!set.has(F[t])) continue;
      for (let j = 0; j < 3; j++) { const v = T[3 * t + j]; fill.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); }
      for (let e = 0; e < 3; e++) {
        const a = T[3 * t + e], b = T[3 * t + ((e + 1) % 3)], ia = id(a), ib = id(b), k = ia < ib ? ia * 4294967296 + ib : ib * 4294967296 + ia, c = cnt.get(k);
        if (c) c.n++; else cnt.set(k, { n: 1, a, b });
      }
    }
    for (const { n, a, b } of cnt.values()) if (n === 1) edges.push(P[3 * a], P[3 * a + 1], P[3 * a + 2], P[3 * b], P[3 * b + 1], P[3 * b + 2]);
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
