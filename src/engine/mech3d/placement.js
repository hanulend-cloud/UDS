// LED 직접 배치 — spec 2026-10-14 §4.2. 관측 라인(line.js) 위 s 위치를 PCB(깊이 평면 또는 기구 부품 면)로 내린다.
// pcb: { kind:'depth', depth }(관측면 최저점에서 관측 방향 반대로 depth mm) | { kind:'face', part, face }(rt.parts[part] BVH 로 투영)
// 'face' 모드 + side 'direct': 발광 축 = 맞은 삼각형의 바깥 법선(관측 쪽으로 향하게 뒤집음) — 기울어진 PCB 면은 기울어진 채 발광.
// side: 'direct'(관측 방향) | 'left' | 'right'(라인 진행 방향 기준 측면 발광) — xAxis 는 라인 접선(패키지 가로축).
import { intersectRay } from './bvh.js';

export function ledSPositions(line, count, pitch) {
  if (!Number.isInteger(count) || count < 1) throw new Error('LED 개수는 1 이상의 정수');
  const L = line.length;
  if (line.closed) return Array.from({ length: count }, (_, i) => (i * L) / count);
  if (pitch > 0) {
    if ((count - 1) * pitch > L + 1e-9) throw new Error(`배치 길이 ${((count - 1) * pitch).toFixed(1)}mm 가 라인 길이 ${L.toFixed(1)}mm 보다 김`);
    return Array.from({ length: count }, (_, i) => L / 2 + (i - (count - 1) / 2) * pitch);
  }
  return Array.from({ length: count }, (_, i) => ((i + 0.5) * L) / count);
}

// 폭 방향 열(spec P4 §2.2b): 열 간격 δ 는 0 ~ 라인 반폭 − 0.5 mm
export const clampRowGap = (line, g) => Math.max(0, Math.min(Number(g) || 0, (line.width ?? 0) / 2 - 0.5));
// 열 오프셋 w 목록: 1열 [0], 2열 [−δ, +δ]
export const rowOffsets = (rows, gap) => (rows === 2 ? [-gap, gap] : [0]);
// N열 열 간격(2026-11-25 사용자, 3열 이상) — k열을 폭 W 안에 고르게: 간격 = min(W/k, 바깥 열이 벽에서 LED 반폭 + 0.3 mm 안쪽이 되는 최대), 0.1 mm 내림.
// 폭 위치를 옮겼으면(wc) 그만큼 좁힘. LED 몸체가 겹치면(간격 < max(2, 2·반폭 + 0.2)) 또는 폭을 모르면 null = 못 넣음
export function rowsSpacing(W, k, ledHalf, wc = 0) {
  if (!(W > 0) || !(k >= 2)) return null;
  const room = W / 2 - (ledHalf + 0.3) - Math.abs(wc), g = Math.floor(Math.min(W / k, (2 * room) / (k - 1)) * 10 + 1e-9) / 10;
  return g > 0 && g >= Math.max(2, 2 * ledHalf + 0.2) - 1e-9 ? g : null;
}
// 한 열에 놓을 수 있는 LED 최대 개수 = LED 몸체 한계(2026-11-25 사용자 — 전에는 min(60, L/2)). 이웃 몸체 최소 간격 = max(2, 2·반폭 + 0.2)(배치 Solver minGap 과 같음)
// 닫힌 라인 = L / 간격 · 열린 라인 = 양 끝 반폭 + 0.3 mm 안쪽에서 (L − 2·여유) / 간격 + 1. 최소 1
export function maxLedsOnLine(L, closed, ledHalf) {
  const g = Math.max(2, 2 * ledHalf + 0.2), m = ledHalf + 0.3;
  const n = closed ? Math.floor(L / g + 1e-9) : Math.floor((L - 2 * m) / g + 1e-9) + 1;
  return Math.max(1, Number.isFinite(n) ? n : 1);
}
// 자동설계 ② 열 간격 후보 δ = ks·W(W = 관측 폭) — 상한으로 자르고 0.1 mm 내림 · 중복·0 제거(후보 격자 w 값과 정확히 같게)
export const ROW_GAP_KS = [0.2, 0.27, 0.33];
export const rowGapOptions = (line, ks = ROW_GAP_KS) => [...new Set(ks.map((k) => Math.floor(clampRowGap(line, k * (line.width ?? 0)) * 10 + 1e-9) / 10))].filter((g) => g > 0);
// 2열 간격을 실제로 들어가는 자리로 거름(2026-11-25 사용자: 폭 방향 간섭을 따져도 2열이 들어갈 것 같음) — cs = 폭 위치 후보(겹치지 않고 PCB 위, 기준 LED 대비 정수 mm),
// wc = 폭 중심. 양쪽 열(wc ± g)이 모두 cs 안 · LED 몸체끼리 안 겹침(2g ≥ minGap). 주어진 비율 간격 중 들어가는 것 + 들어가는 가장 좁은·넓은 정수 간격. cs 모름(직접 배치) = 그대로
// okFrac(2026-11-26 사용자) = 소수 자리(예 ±1.5)를 직접 검사해 들어간 자리 Set — 없으면 예전처럼 정수 자리 둘(내림·올림)로 어림.
// 비율 간격·정수 간격이 하나도 안 들어가면 몸체가 안 겹치는 가장 좁은 간격(minGap/2, 0.1 mm 올림)이 들어가는지 봄
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const gapMin = (minGap) => Math.ceil((minGap / 2) * 10 - 1e-9) / 10;
const inInts = (set, w) => set.has(Math.floor(w + 1e-9)) && set.has(Math.ceil(w - 1e-9));
export function rowGapsFit(cs, wc, gaps, minGap = 0, okFrac = null) {
  if (!Array.isArray(cs)) return gaps;
  const set = new Set(cs), inC = (w) => inInts(set, w) || (!!okFrac && okFrac.has(r4(w)));
  const fits = (g) => g > 0 && 2 * g + 1e-9 >= minGap && inC(wc - g) && inC(wc + g);
  const ints = [...new Set(cs.filter((c) => c > wc).map((c) => r4(c - wc)))].filter(fits).sort((a, b) => a - b);
  const out = [...new Set([...gaps.filter(fits), ...(ints.length ? [ints[0], ints[ints.length - 1]] : [])])].sort((a, b) => a - b);
  const g0 = gapMin(minGap);
  return !out.length && okFrac && fits(g0) ? [g0] : out;
}
// 직접 검사할 소수 자리(2026-11-26) — 간격 후보(비율 간격 + 가장 좁은 간격)의 양쪽 열 자리 중 정수 어림으로는 안 되지만
// 들어간 정수 자리 범위 바로 밖 1 mm 안(min−1 < w < max+1)이라 실제로는 들어갈 수 있는 자리. 후보를 모르면 없음
export function rowGapNeeds(cs, wc, gaps, minGap = 0) {
  if (!Array.isArray(cs) || !cs.length) return [];
  const set = new Set(cs), lo = Math.min(...cs) - 1, hi = Math.max(...cs) + 1, out = new Set();
  for (const g of [...gaps, gapMin(minGap)]) {
    if (!(g > 0) || 2 * g + 1e-9 < minGap) continue;
    for (const w of [r4(wc - g), r4(wc + g)]) if (!Number.isInteger(w) && !inInts(set, w) && w > lo + 1e-9 && w < hi - 1e-9) out.add(w);
  }
  return [...out].sort((a, b) => a - b);
}

// 라인 위 (s, w) 한 곳의 LED — manualLeds 와 P4 ② 후보 위치가 같이 씀. w = 중심선 오프셋. 반환 { s, pos, axis, xAxis }
export function ledAtS(line, s, { side = 'direct', pcb }, rt = null, w = 0, mount = null) {
  const F = line.frame;
  const [x, y] = line.fromSW(s, w), [tx, ty] = line.tangentAt(s);
  let pos, hitN = null;
  if (pcb.kind === 'depth') pos = line.to3D(x, y, -pcb.depth);
  else {
    const top = line.to3D(x, y, 1e4), m = rt?.parts?.[pcb.part];
    if (!m) throw new Error('PCB 면 부품을 찾을 수 없음');
    const h = intersectRay(m.bvh, top[0], top[1], top[2], -F.d[0], -F.d[1], -F.d[2], 0, Infinity);
    if (!h || m.faceIds[h.tri] !== pcb.face) throw new Error(`s=${s.toFixed(1)}mm 아래에 선택한 PCB 면이 없음`);
    const a = m.triangles[3 * h.tri] * 3, b = m.triangles[3 * h.tri + 1] * 3, c = m.triangles[3 * h.tri + 2] * 3, P = m.positions;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    hitN = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(...hitN) || 1, sg = hitN[0] * F.d[0] + hitN[1] * F.d[1] + hitN[2] * F.d[2] < 0 ? -1 : 1;
    hitN = hitN.map((v) => (sg * v) / nl);
    pos = [top[0] - h.t * F.d[0], top[1] - h.t * F.d[1], top[2] - h.t * F.d[2]];
  }
  if (mount) return { s, pos: [pos[0], pos[1], mount.z], axis: mount.axis, xAxis: mount.xAxis };
  const T3 = [tx * F.u[0] + ty * F.v[0], tx * F.u[1] + ty * F.v[1], tx * F.u[2] + ty * F.v[2]];
  const left = [F.d[1] * T3[2] - F.d[2] * T3[1], F.d[2] * T3[0] - F.d[0] * T3[2], F.d[0] * T3[1] - F.d[1] * T3[0]];
  const axis = side === 'left' ? left : side === 'right' ? left.map((v) => -v) : hitN ?? F.d.slice();
  return { s, pos, axis, xAxis: T3 };
}

// 개별 조정 s 정리: 닫힌 라인은 감고, 열린 라인은 [0, L] 로 자름
export const wrapS = (line, s) => (line.closed ? ((s % line.length) + line.length) % line.length : Math.max(0, Math.min(line.length, s)));

// 위치 목록 정리 — 닫힌 라인의 s=0 과 s=L 은 같은 자리다.
// STEP 편집·최적화 결과에 둘 다 남으면 첫 LED 묶음이 마지막 번호로 한 번 더 생성된다.
export function normalizeLedPositions(line, positions, tol = 1e-4) {
  const P = (positions ?? []).map((q) => {
    const p = typeof q === 'number' ? { s: q, w: 0, dz: 0 } : { ...q, w: q.w ?? 0, dz: q.dz ?? 0 };
    const s = wrapS(line, Number(p.s));
    return { ...p, s: line.closed && (s < tol || line.length - s < tol) ? 0 : s };
  }).filter((q) => Number.isFinite(q.s) && Number.isFinite(q.w) && Number.isFinite(q.dz))
    .sort((a, b) => a.s - b.s || a.w - b.w || a.dz - b.dz);
  if (!line.closed || P.length < 2) return P;
  const G = [];
  for (const q of P) {
    let g = G.at(-1);
    if (!g || Math.abs(q.s - g.s) > tol) G.push((g = { s: q.s, items: [], extra: [] }));
    const same = g.items.some((p) => Math.abs(q.w - p.w) <= tol && Math.abs(q.dz - p.dz) <= tol);
    (same ? g.extra : g.items).push(q);
  }
  const dup = G.filter((g) => g.extra.length);
  if (!dup.length) return P;
  const gaps = G.map((g, i) => ((G[(i + 1) % G.length].s - g.s + line.length) % line.length) || line.length);
  const avg = line.length / G.length, uniform = Math.max(...gaps) - Math.min(...gaps) <= Math.max(10 * tol, 0.01 * avg);
  if (uniform && dup.length === 1) {
    const n = G.length + 1, s0 = G[0].s;
    G.forEach((g, i) => { const s = wrapS(line, s0 + (i * line.length) / n); g.items.forEach((q) => { q.s = s; }); });
    const s = wrapS(line, s0 + (G.length * line.length) / n);
    dup[0].extra.forEach((q) => { q.s = s; });
  } else {
    for (const d of dup) {
      const S = G.flatMap((g) => g.items.length ? [g.items[0].s] : []).sort((a, b) => a - b);
      let best = { gap: -1, s: 0 };
      for (let i = 0; i < S.length; i++) {
        const gap = ((S[(i + 1) % S.length] - S[i] + line.length) % line.length) || line.length;
        if (gap > best.gap) best = { gap, s: wrapS(line, S[i] + gap / 2) };
      }
      const moved = d.extra; d.extra = [];
      moved.forEach((q) => { q.s = best.s; });
      G.push({ s: best.s, items: moved, extra: [] });
    }
  }
  return G.flatMap((g) => [...g.items, ...g.extra]).sort((a, b) => a.s - b.s || a.w - b.w || a.dz - b.dz);
}
// rows 2 → 같은 s 에 w = −δ, +δ 두 개(순서: s 오름차순, 각 s 에서 −δ → +δ). 번호 = 이 순서.
// adjust = ledAdjust.items(validAdjust) | null — 그 번호의 LED 를 s+ds 에 다시 놓고 관측 방향 d 로 +dz(spec m3-cad-ui §4a)
// positions = [{s, w}] 이 있으면(자동설계 ② 배치 Solver 결과) 개수·피치·열 대신 그 위치 그대로
export function manualLeds(line, { count, pitch = 0, side = 'direct', pcb, rows = 1, rowGap = 0, positions = null }, rt = null, adjust = null) {
  if (pcb.kind === 'depth' && !(pcb.depth > 0)) throw new Error('PCB 깊이는 0 보다 커야 함');
  const ws = rowOffsets(rows, rows === 2 ? clampRowGap(line, rowGap) : 0), d = line.frame.d;
  const SW = Array.isArray(positions) && positions.length ? normalizeLedPositions(line, positions).map((q) => [q.s, q.w, q.mount]) : ledSPositions(line, count, pitch).flatMap((s) => ws.map((w) => [s, w]));
  return SW.map(([s, w, mount], i) => {
    const it = adjust?.[i];
    if (!it || (!it.ds && !it.dz)) return ledAtS(line, s, { side, pcb }, rt, w, mount);
    const e = ledAtS(line, wrapS(line, s + it.ds), { side, pcb }, rt, w, mount);
    return { ...e, pos: e.pos.map((c, k) => c + it.dz * d[k]) };
  });
}

// 가상 PCB(깊이 지정): 관측 라인 외곽 + margin, 두께 1mm, 윗면 = LED 높이(관측면 최저점 − depth)
export function pcbPlaneMesh(line, depth, margin = 10) {
  const [bx0, by0, bx1, by1] = line.data.raster.bounds;   // 관측면 투영의 정확한 외곽
  const x0 = bx0 - margin, y0 = by0 - margin, x1 = bx1 + margin, y1 = by1 + margin;
  const c = (x, y, h) => line.to3D(x, y, h), top = -depth, bot = -depth - 1;
  const V = [c(x0, y0, bot), c(x1, y0, bot), c(x1, y1, bot), c(x0, y1, bot), c(x0, y0, top), c(x1, y0, top), c(x1, y1, top), c(x0, y1, top)];
  const Q = [[0, 3, 2, 1, 0], [4, 5, 6, 7, 1], [0, 1, 5, 4, 2], [3, 7, 6, 2, 3], [0, 4, 7, 3, 4], [1, 2, 6, 5, 5]];   // 바깥 반시계(관측 프레임 오른손계)
  const P = [], T = [], Fd = [];
  for (const [a, b, cc, d, f] of Q) { const i = P.length / 3; for (const k of [a, b, cc, d]) P.push(...V[k]); T.push(i, i + 1, i + 2, i, i + 2, i + 3); Fd.push(f, f); }
  return { positions: Float32Array.from(P), triangles: Uint32Array.from(T), faceIds: Uint32Array.from(Fd), faceCount: 6 };
}
