// 부품 외곽 모서리선(선 보기·선택 외곽선·전후 비교, 2026-12-24) — three.js EdgesGeometry(r160)와 같은 규칙·같은 순서의 선을 숫자 표로 빠르게.
// 예전엔 삼각형마다 문자열 열쇠를 만들어 큰 도면(부품 87개)의 [선] 첫 클릭이 약 8초 멈췄음
// 규칙: 0.0001 mm 로 반올림해 같은 점은 하나로, 이웃 두 면의 각이 deg 이상이거나 짝이 없는 변 = 모서리
const pow2 = (n) => { let k = 16; while (k < n) k *= 2; return k; };
const mix = (h) => { h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return h ^ (h >>> 15); };
export function hardEdges(P, T, deg = 25) {
  const nv = P.length / 3, nt = Math.floor(T.length / 3), dot0 = Math.cos((Math.PI / 180) * deg);
  // 같은 자리 꼭짓점 → 대표 번호
  const Q = new Float64Array(nv * 3); for (let i = 0; i < Q.length; i++) Q[i] = Math.round(P[i] * 1e4);
  const vm = pow2(nv * 2) - 1, vt = new Int32Array(vm + 1).fill(-1), rep = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const x = Q[3 * v], y = Q[3 * v + 1], z = Q[3 * v + 2];
    let h = mix(Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) & vm;
    for (;;) { const r = vt[h]; if (r < 0) { vt[h] = v; rep[v] = v; break; } if (Q[3 * r] === x && Q[3 * r + 1] === y && Q[3 * r + 2] === z) { rep[v] = r; break; } h = (h + 1) & vm; }
  }
  // 방향 있는 변의 표: 처음 본 변만 담고, 반대 방향 변을 만나면 짝지어 끝냄
  const em = pow2(nt * 6) - 1, et = new Int32Array(em + 1).fill(-1), ne3 = nt * 3;
  const E0 = new Int32Array(ne3), E1 = new Int32Array(ne3), ET = new Int32Array(ne3), live = new Uint8Array(ne3), N = new Float64Array(ne3), out = [];
  const find = (a, b) => { let h = mix(Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) & em; for (;;) { const e = et[h]; if (e < 0) return -1 - h; if (rep[E0[e]] === a && rep[E1[e]] === b) return e; h = (h + 1) & em; } };
  let ne = 0; const v = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const a = v[0] = T[3 * t], b = v[1] = T[3 * t + 1], c = v[2] = T[3 * t + 2];
    if (rep[a] === rep[b] || rep[b] === rep[c] || rep[c] === rep[a]) continue;   // 찌그러진 삼각형
    const ux = P[3 * c] - P[3 * b], uy = P[3 * c + 1] - P[3 * b + 1], uz = P[3 * c + 2] - P[3 * b + 2], wx = P[3 * a] - P[3 * b], wy = P[3 * a + 1] - P[3 * b + 1], wz = P[3 * a + 2] - P[3 * b + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.sqrt(x * x + y * y + z * z), k = l > 0 ? 1 / l : 0;
    const nx = N[3 * t] = x * k, ny = N[3 * t + 1] = y * k, nz = N[3 * t + 2] = z * k;
    for (let j = 0; j < 3; j++) {
      const p = v[j], q = v[(j + 1) % 3], r = find(rep[q], rep[p]);
      if (r >= 0 && live[r]) { const s = 3 * ET[r]; if (nx * N[s] + ny * N[s + 1] + nz * N[s + 2] <= dot0) out.push(p, q); live[r] = 0; continue; }
      const f = find(rep[p], rep[q]);
      if (f < 0) { et[-1 - f] = ne; E0[ne] = p; E1[ne] = q; ET[ne] = t; live[ne++] = 1; }
    }
  }
  for (let e = 0; e < ne; e++) if (live[e]) out.push(E0[e], E1[e]);
  const L = new Float32Array(out.length * 3);
  for (let i = 0; i < out.length; i++) { const s = 3 * out[i]; L[3 * i] = P[s]; L[3 * i + 1] = P[s + 1]; L[3 * i + 2] = P[s + 2]; }
  return L;
}
