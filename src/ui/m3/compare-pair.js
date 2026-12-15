// 최적화 전후 3D 비교 자료(순수, 2026-12-15 사용자) — 무엇이 얼마나 바뀌었나 · 어디를 확대할까 · 어느 면을 칠할까. 그리기 = ../compare3d.js
// 한쪽 = { M: mspec, parts: 메쉬(positions·triangles·bvh), leds: [[x,y,z] 발광점] }
import { buildBvh, intersectRay } from '../../engine/mech3d/bvh.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const MOVED = 0.03;   // mm — 이보다 작은 차이는 메쉬를 다시 나눈 오차로 봄
const spanOn = (mesh, ax) => { let lo = Infinity, hi = -Infinity; const P = mesh.positions; for (let k = 0; k < P.length; k += 3) { const v = P[k] * ax[0] + P[k + 1] * ax[1] + P[k + 2] * ax[2]; if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };

const withBvh = (m) => (m.bvh ? m : { ...m, bvh: buildBvh(m.positions, m.triangles) });   // 미리보기 메쉬에는 없을 수 있음
// 점 x 를 지나는 d 방향 직선이 부품 안을 지나는 길이 — { sum, p(들어간 점), q(나온 점) } | null
export function thickAt(mesh, d, x, span = spanOn(mesh, d)) {
  const o = add(x, d, span[0] - 1 - dot(x, d)), ts = [];
  for (let t0 = 0, n = 0; n < 32; n++) { const h = intersectRay(mesh.bvh, ...o, ...d, t0); if (!h) break; if (!ts.length || h.t - ts[ts.length - 1] > 1e-3) ts.push(h.t); t0 = h.t + 1e-3; }
  if (ts.length < 2) return null;
  let sum = 0; for (let k = 0; k + 1 < ts.length; k += 2) sum += ts[k + 1] - ts[k];
  return { sum, p: add(o, d, ts[0]), q: add(o, d, ts[ts.length - 1]) };
}
// 두께가 가장 많이 바뀐 자리 — 부품을 눈금으로 훑음. 같은 값이 넓으면(평평한 끝) 그 가운데
function worstSpot(a, b, F) {
  const [u0, u1] = spanOn(b, F.u), [v0, v1] = spanOn(b, F.v), sa = spanOn(a, F.d), sb = spanOn(b, F.d), nu = Math.min(241, Math.max(9, Math.round((u1 - u0) / 0.5))), nv = Math.min(121, Math.max(5, Math.round((v1 - v0) / 0.5)));
  const step = Math.max(1, Math.ceil(Math.sqrt((nu * nv) / 6000))), hits = []; let mx = 0;
  for (let i = 0; i < nu; i += step) for (let j = 0; j < nv; j += step) {
    const u = u0 + ((i + 0.503) / nu) * (u1 - u0), v = v0 + ((j + 0.497) / nv) * (v1 - v0), x = [0, 1, 2].map((k) => F.u[k] * u + F.v[k] * v);
    const A = thickAt(a, F.d, x, sa), B = thickAt(b, F.d, x, sb); if (!A || !B) continue;
    const df = Math.abs(A.sum - B.sum); if (df > mx) mx = df; hits.push({ u, v, df, before: A, after: B });
  }
  if (mx < MOVED) return null;
  const top = hits.filter((h) => h.df > 0.97 * mx), cu = top.reduce((s, h) => s + h.u, 0) / top.length, cv = top.reduce((s, h) => s + h.v, 0) / top.length;
  return top.reduce((m, h) => (Math.hypot(h.u - cu, h.v - cv) < Math.hypot(m.u - cu, m.v - cv) ? h : m));
}
// 삼각형마다 상대 메쉬 면까지의 거리(d 방향, mm) — d 와 거의 나란한 옆면은 0
export function movedTris(mesh, other, d) {
  const P = mesh.positions, T = mesh.triangles, out = new Float32Array(T.length / 3), e = 0.02, back = d.map((x) => -x);
  for (let t = 0; t < out.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = T[3 * t + k] * 3; return [P[i], P[i + 1], P[i + 2]]; }), n = unit(cross(add(b, a, -1), add(c, a, -1)));
    if (Math.abs(dot(n, d)) < 0.2) continue;
    const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), up = intersectRay(other.bvh, ...add(m, d, -e), ...d, 0), dn = intersectRay(other.bvh, ...add(m, d, e), ...back, 0);
    const v = Math.min(up ? Math.abs(up.t - e) : Infinity, dn ? Math.abs(dn.t - e) : Infinity);
    out[t] = Number.isFinite(v) && v >= MOVED ? v : 0;
  }
  return out;
}
// 바뀐 면이 주로 아래(관측 반대)를 보면 −1 — 그쪽에서 봐야 칠한 면이 보임
function underSide(mesh, mv, d) {
  const P = mesh.positions, T = mesh.triangles; let up = 0, dn = 0;
  for (let t = 0; t < mv.length; t++) { if (!(mv[t] > 0)) continue; const [a, b, c] = [0, 1, 2].map((k) => { const i = T[3 * t + k] * 3; return [P[i], P[i + 1], P[i + 2]]; }), v = dot(cross(add(b, a, -1), add(c, a, -1)), d) * mv[t]; if (v > 0) up += v; else dn -= v; }
  return dn > up ? -1 : 1;
}
const mean = (L) => L.reduce((s, p) => add(s, p), [0, 0, 0]).map((x) => x / (L.length || 1));
const gapOf = (L) => { if (L.length < 2) return NaN; const g = L.map((p, i) => Math.min(...L.map((q, j) => (i === j ? Infinity : Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))))).sort((a, b) => a - b); return g[g.length >> 1]; };
const mm = (v, fine) => `${v.toFixed(fine ? 2 : 1)} mm`;
const FIN = { whiteDiffuse: '백색', black: '흑색', metal: '금속', specular: '거울면', gloss: '광택' };

// 반환 null(바뀐 것 없음) | { rows: [{ name, a, b }], focus: { kind: 'shape'|'leds'|'value', part?, center, half(화면 반높이 mm), dir(카메라 쪽), up, along }, dim, moved, note }
export function comparePair(A, B, { line, shapePart = null, aspect = 3 } = {}) {
  const rows = [], F0 = line.frame, name = (i) => B.M.parts[i]?.name || `부품 ${i + 1}`;
  let dim = null, moved = null, fine = false;
  if (shapePart != null && A.parts[shapePart] !== B.parts[shapePart]) {
    const F = B.M.parts[shapePart]?.shapeMod?.frame ?? A.M.parts[shapePart]?.shapeMod?.frame ?? F0, a = withBvh(A.parts[shapePart]), b = withBvh(B.parts[shapePart]), w = worstSpot(a, b, F);
    if (w) {
      dim = { before: w.before, after: w.after, d: F.d }; moved = { before: movedTris(a, b, F.d), after: movedTris(b, a, F.d) }; fine = w.df < 0.1;
      rows.push({ name: `${name(shapePart)} 두께`, a: mm(w.before.sum, fine), b: mm(w.after.sum, fine), tip: '가장 많이 바뀐 자리의 두께' });
    }
  }
  const la = A.leds ?? [], lb = B.leds ?? [], wOf = (L) => L.reduce((t, p) => t + line.toSW(...line.to2D(p))[1], 0) / L.length, hOf = (L) => dot(mean(L), F0.d),
    sh = la.length && lb.length ? [wOf(lb) - wOf(la), hOf(lb) - hOf(la)] : [0, 0], ga = gapOf(la), gb = gapOf(lb), nLed = rows.length;
  if (la.length !== lb.length) rows.push({ name: 'LED', a: `${la.length}개`, b: `${lb.length}개` });
  if (Math.abs(ga - gb) >= 0.05) rows.push({ name: 'LED 간격', a: mm(ga), b: mm(gb) });
  if (Math.hypot(...sh) >= 0.05) rows.push({ name: 'LED 위치', a: '그대로', b: `${mm(Math.hypot(...sh))} 이동` });
  const ledCh = rows.length > nLed; let valPart = null;
  B.M.parts.forEach((p, i) => {
    const q = A.M.parts[i]; if (!q) return;
    if (p.material?.kind === 'milky' && q.material?.kind === 'milky' && Math.abs(p.material.milky - q.material.milky) >= 0.005) { rows.push({ name: `${name(i)} Milky`, a: (+q.material.milky).toFixed(2), b: (+p.material.milky).toFixed(2) }); valPart ??= i; }
    if (p.finish?.kind !== q.finish?.kind) { rows.push({ name: `${name(i)} 면`, a: FIN[q.finish?.kind] ?? '없음', b: FIN[p.finish?.kind] ?? '없음' }); valPart ??= i; }
  });
  if (!rows.length) return null;
  // 보는 방향 — 그 자리의 길이 방향 along 이 화면 가로, 관측 방향 d 가 위
  const viewAt = (p, d, tilt, flat = false) => {   // flat = 라인 방향 대신 관측면 가로(꺾이거나 휜 배치 전체를 볼 때)
    let tg = null; if (!flat) try { const [x, y] = line.to2D(p), [s] = line.toSW(x, y), [tx, ty] = line.tangentAt(s); tg = add(F0.u.map((v) => v * tx), F0.v, ty); } catch { tg = null; }
    if (!tg || Math.abs(dot(unit(tg), d)) > 0.9) tg = F0.u;
    const along = unit(add(tg, d, -dot(tg, d))), side = unit(cross(along, d)), r = (tilt * Math.PI) / 180;
    return { dir: add(side.map((v) => v * Math.cos(r)), d, Math.sin(r)), up: [...d], along };
  };
  let focus;
  if (dim) {
    const c = add(dim.before.p, add(dim.before.q, dim.before.p, -1), 0.5), tall = Math.max(dim.before.sum, dim.after.sum, 0.5);
    focus = { kind: 'shape', part: shapePart, center: c, half: Math.max(1, 1.9 * tall), ...viewAt(c, dim.d, 14 * underSide(B.parts[shapePart], moved.after, dim.d)) };
    // 치수선을 보는 쪽 앞면으로 — 두께가 같은 동안 앞으로
    const a = withBvh(A.parts[shapePart]), b = withBvh(B.parts[shapePart]), out = unit(add(focus.dir, dim.d, -dot(focus.dir, dim.d))), same = (x, y) => Math.abs(x.sum - y.sum) <= Math.max(0.02, 0.02 * y.sum);
    const s0 = dim; for (let k = 1, st = 0.1; k <= 400; k++) { const x = add(c, out, k * st), ta = thickAt(a, dim.d, x), tb = thickAt(b, dim.d, x); if (!ta || !tb || !same(ta, s0.before) || !same(tb, s0.after)) break; dim = { ...dim, before: ta, after: tb }; }
    focus.center = add(dim.before.p, add(dim.before.q, dim.before.p, -1), 0.5);
  } else if (ledCh) {
    const all = [...la, ...lb], c = mean(all), bent = (() => { try { const T = all.map((p) => line.tangentAt(line.toSW(...line.to2D(p))[0])); return T.some((t) => Math.abs(t[0] * T[0][0] + t[1] * T[0][1]) < 0.97); } catch { return false; } })(), V = viewAt(c, F0.d, bent ? 65 : 50, bent), side = cross(V.along, F0.d), ext = (ax) => Math.max(...all.map((p) => Math.abs(dot(add(p, c, -1), ax))));
    focus = { kind: 'leds', center: c, half: Math.max(4, (ext(V.along) * 1.12) / aspect, ext(side) * 1.3), ...V };
  } else {
    const m = B.parts[valPart] ?? B.parts[0], P = m.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < P.length; k++) { const j = k % 3; if (P[k] < lo[j]) lo[j] = P[k]; if (P[k] > hi[j]) hi[j] = P[k]; }
    const c = lo.map((v, k) => (v + hi[k]) / 2), r = Math.hypot(...hi.map((v, k) => v - lo[k])) / 2;
    focus = { kind: 'value', part: valPart, center: c, half: Math.max(1, (r * 1.15) / Math.min(aspect, 2)), ...viewAt(c, F0.d, 50) };
  }
  return { rows, focus, dim, moved, fine, note: !dim && !ledCh ? '모양은 그대로 — 값만 바뀜' : '' };
}
