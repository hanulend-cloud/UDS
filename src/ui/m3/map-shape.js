// 2D 광량 분포를 모양대로 그리기(2026-11-06) — 순수. 계산 칸(s × w)은 그대로, 그리는 자리만 바꿈(판정 값과 무관).
//  · 링(닫힌 라인): 원으로 그리고 두께를 키움(얇은 링을 펼친 띠·실제 크기로 보면 알아보기 어려움) — 시작점·돌아가는 방향은 실제와 같게
//  · 실제 모양(실제 비율 체크): 관측면의 실제 자리·크기 그대로(링·ㄱ자·곡선 모두)
// shape = mapShape(line, G): 칸 모서리 (ns+1)×(nw+1) 의 관측면 좌표(mm) + 닫힘·바깥 방향·돌아가는 방향

// 라인 → 칸 모서리 좌표. y 는 관측면 좌표(위 = +). 바깥 방향 wOut = +1 이면 +w 가 링 바깥
export function mapShape(line, G) {
  const ns = G.ns, nw = G.nw, xy = new Float32Array((ns + 1) * (nw + 1) * 2);
  const point = line.mapSW ?? line.fromSW;
  for (let i = 0; i <= ns; i++) for (let j = 0; j <= nw; j++) {
    const [x, y] = point(Math.min(i * G.ds, line.closed ? i * G.ds : G.L), G.w0 + j * G.cell), k = (i * (nw + 1) + j) * 2;
    xy[k] = x; xy[k + 1] = y;
  }
  // 중심선 → 무게중심 · 넓이 부호(+ = 반시계) · 시작점
  let cx = 0, cy = 0, area = 0;
  const N = Math.max(8, Math.min(720, ns)), pts = [];
  for (let k = 0; k < N; k++) pts.push(point((k / N) * G.L, 0));
  for (const [x, y] of pts) { cx += x / N; cy += y / N; }
  for (let k = 0; k < N; k++) { const [x1, y1] = pts[k], [x2, y2] = pts[(k + 1) % N]; area += x1 * y2 - x2 * y1; }
  const a = point(0, 1), b = point(0, -1), wOut = Math.hypot(a[0] - cx, a[1] - cy) >= Math.hypot(b[0] - cx, b[1] - cy) ? 1 : -1;
  const s0 = pts[0], start = Math.atan2(-(s0[1] - cy), s0[0] - cx);   // 화면 각도(아래 = +y)
  return { ns, nw, xy, closed: !!line.closed, wOut, ccw: area > 0, start };
}

// 실제 면 윤곽(순수, 2026-12-15 사용자: 3D 관측면과 2D 모양이 다름) — 3D 덧그림(buildObsOverlay)의 삼각형을 관측면 평면 좌표로.
// 계산 칸은 1.5 mm 급이라 칸으로 그리면 사선·뾰족한 끝이 깎임. 가상 관측면(screen)·원통면 = null(칸 그대로)
export function faceShape(ov, line) {
  if (!ov?.triangles?.length || ov.screen || line?.data?.surface === 'cylinder' || typeof line?.to2D !== 'function') return null;
  const n = ov.positions.length / 3, xy = new Float32Array(2 * n);
  for (let v = 0; v < n; v++) { const [x, y] = line.to2D([ov.positions[3 * v], ov.positions[3 * v + 1], ov.positions[3 * v + 2]]); xy[2 * v] = x; xy[2 * v + 1] = y; }
  return { xy, tri: ov.triangles, sw: ov.sw, cells: ov.cells };
}
// 화소 → { idx 칸(보간 기준), fu·fv 칸 안 위치, cell 유효 칸(마우스) } — 면 삼각형을 칠해 만듦. toPx(x, y) = 평면 좌표 → 화소
export function facePixels(face, G, rows, toPx, W, H) {
  const idx = new Int32Array(W * H).fill(-1), cell = new Int32Array(W * H).fill(-1), fu = new Float32Array(W * H).fill(0.5), fv = new Float32Array(W * H).fill(0.5), { xy, tri, sw, cells } = face;
  const any = (i, j, u, v) => {   // 보간에 쓸 유효한 이웃 칸이 있나(pixValue 와 같은 네 칸)
    const i0 = Math.floor(i + u - 0.5), j0 = Math.floor(j + v - 0.5);
    for (let a = i0; a < i0 + 2; a++) for (let b = j0; b < j0 + 2; b++) { const ii = G.closed ? ((a % G.ns) + G.ns) % G.ns : Math.max(0, Math.min(G.ns - 1, a)), jj = Math.max(rows[0], Math.min(rows[1], b)); if (G.valid[ii * G.nw + jj]) return true; }
    return false;
  };
  for (let t = 0; t < tri.length; t += 3) {
    const V = [tri[t], tri[t + 1], tri[t + 2]], P = V.map((v) => toPx(xy[2 * v], xy[2 * v + 1])), S = V.map((v) => sw[2 * v]), Q = V.map((v) => sw[2 * v + 1]);
    const [a, b, c] = P, det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!det) continue;
    if (G.closed) { const m = Math.max(...S); for (let q = 0; q < 3; q++) if (m - S[q] > G.L / 2) S[q] += G.L; }   // 링 이음매를 건너는 삼각형
    const jump = Math.max(...S) - Math.min(...S) > 4 * G.ds;   // 꺾인 안쪽에서 s 가 뛰는 삼각형 = 가까운 꼭짓점 값
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - a[0], dy = py + 0.5 - a[1], l1 = (dx * (c[1] - a[1]) - (c[0] - a[0]) * dy) / det, l2 = ((b[0] - a[0]) * dy - dx * (b[1] - a[1])) / det, l0 = 1 - l1 - l2;
      if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const q = l0 >= l1 && l0 >= l2 ? 0 : l1 >= l2 ? 1 : 2, s = jump ? S[q] : l0 * S[0] + l1 * S[1] + l2 * S[2], w = jump ? Q[q] : l0 * Q[0] + l1 * Q[1] + l2 * Q[2], p = py * W + px;
      const fi = s / G.ds, fj = (w - G.w0) / G.cell, i = G.closed ? ((Math.floor(fi) % G.ns) + G.ns) % G.ns : Math.max(0, Math.min(G.ns - 1, Math.floor(fi))), j = Math.max(rows[0], Math.min(rows[1], Math.floor(fj)));
      const u = G.closed ? fi - Math.floor(fi) : Math.max(0, Math.min(1, fi - i)), v = Math.max(0, Math.min(1, fj - j)), k = i * G.nw + j, kn = cells[V[q]];
      cell[p] = G.valid[k] ? k : kn;
      if (any(i, j, u, v)) { idx[p] = k; fu[p] = u; fv[p] = v; } else { idx[p] = kn; fu[p] = fv[p] = 0.5; }
    }
  }
  return { idx, fu, fv, cell };
}

const inQuad = (p, q) => {   // 볼록·오목 모두: 두 삼각형
  const tri = (a, b, c) => { const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]), d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]), d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  return tri(q[0], q[1], q[2]) || tri(q[0], q[2], q[3]);
};

// 배치 — box = { x, y, w, h }(그림 영역, px) · rows = [jA, jB](빈 w 줄 뺀 범위) · mode 'ring' | 'real'
// 반환 { P(i, j) → [px, py] 모서리, quad(i, j) → 칸 네 모서리, toPx(s, w), at(px, py) → [i, j] | null, info }
// 실제 비율 그림의 눈금 값(mm, 순수) — mm = 전체 길이, px = 화면 길이, minPx = 글자가 안 겹치는 간격. 1·2·5 단위, 너무 짧으면 전체 길이만
export function axisTicks(mm, px, minPx) {
  if (!(mm > 0) || !(px > 0)) return [];
  const raw = (minPx / px) * mm, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw * (1 - 1e-9));
  if (st > mm) return px >= minPx * 0.6 ? [0, +mm.toFixed(1)] : [+mm.toFixed(1)];
  return Array.from({ length: Math.floor(mm / st + 1e-9) + 1 }, (_, i) => +(i * st).toFixed(6));
}
export function shapeLayout(G, shape, box, rows, mode) {
  const [jA, jB] = rows, nwV = jB - jA + 1, { ns, nw } = G;
  let P, faceToPx = null;
  const info = {};
  if (mode === 'ring') {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, Rout = Math.min(box.w, box.h) / 2 * 0.96, T = Rout * 0.42, Rin = Rout - T;
    const dir = shape?.ccw === false ? 1 : -1, th0 = shape?.start ?? -Math.PI / 2, out = shape?.wOut ?? 1;   // 화면에서: 반시계(관측면) = 시계(화면, y 뒤집힘)
    const ang = (i) => th0 + (dir * 2 * Math.PI * i) / ns;   // 화면 각도는 y 가 아래라 + = 시계 방향 — 관측면 반시계 = 화면 각도 감소(dir −1)
    const rad = (j) => { const t = (Math.max(jA, Math.min(jB + 1, j)) - jA) / nwV; return Rin + (out > 0 ? t : 1 - t) * T; };
    P = (i, j) => { const a = ang(i), r = rad(j); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    info.center = [cx, cy]; info.Rin = Rin; info.Rout = Rout;
  } else {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i <= ns; i++) for (let j = jA; j <= jB + 1; j++) { const k = (i * (nw + 1) + j) * 2, x = shape.xy[k], y = shape.xy[k + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (shape.face) { x0 = y0 = Infinity; x1 = y1 = -Infinity; const F = shape.face.xy; for (let k = 0; k < F.length; k += 2) { if (F[k] < x0) x0 = F[k]; if (F[k] > x1) x1 = F[k]; if (F[k + 1] < y0) y0 = F[k + 1]; if (F[k + 1] > y1) y1 = F[k + 1]; } }   // 크기 = 실제 면
    const sc = Math.min(box.w / (x1 - x0 || 1), box.h / (y1 - y0 || 1)), ox = box.x + (box.w - (x1 - x0) * sc) / 2, oy = box.y + (box.h - (y1 - y0) * sc) / 2;
    P = (i, j) => { const k = (i * (nw + 1) + j) * 2; return [ox + (shape.xy[k] - x0) * sc, oy + (y1 - shape.xy[k + 1]) * sc]; };
    info.mm = [x1 - x0, y1 - y0]; info.rect = [ox, oy, (x1 - x0) * sc, (y1 - y0) * sc]; info.scale = sc; faceToPx = (x, y) => [ox + (x - x0) * sc, oy + (y1 - y) * sc];
  }
  const quad = (i, j) => [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
  const toPx = (s, w) => {   // 칸 안 이중 선형
    const fi = Math.max(0, Math.min(ns - 1e-9, s / G.ds)), fj = Math.max(jA, Math.min(jB + 1 - 1e-9, (w - G.w0) / G.cell)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const [a, b, c, d] = quad(i, j);
    return [a[0] * (1 - u) * (1 - v) + b[0] * u * (1 - v) + c[0] * u * v + d[0] * (1 - u) * v, a[1] * (1 - u) * (1 - v) + b[1] * u * (1 - v) + c[1] * u * v + d[1] * (1 - u) * v];
  };
  const at = (px, py) => {
    for (let i = 0; i < ns; i++) for (let j = jA; j <= jB; j++) if (inQuad([px, py], quad(i, j))) return [i, j];
    return null;
  };
  return { P, quad, toPx, at, info, faceToPx };
}

// 2D 돌리기·뒤집기(2026-11-19 사용자: 3D 에서 보는 방향과 맞추려고) — o = { rot: 0~3(시계 90°씩), fh, fv } · 관측면 좌표(y 위)에 쓰는 2×2 행렬.
// 순서: 돌린 뒤 좌우·상하 뒤집기. fh·fv 가 둘 다면 180° 돌림으로 바꿔 둠. 판정·원자료는 그대로 — 그림·1D·CSV 순서만
export const ORIENT0 = Object.freeze({ rot: 0, fh: false, fv: false });
export function orientMatrix(o = ORIENT0) {
  let m = [1, 0, 0, 1];
  for (let k = 0; k < ((o.rot % 4) + 4) % 4; k++) m = [m[2], m[3], -m[0], -m[1]];   // 시계 90°: (x, y) → (y, −x)
  if (o.fh) m = [-m[0], -m[1], m[2], m[3]];
  if (o.fv) m = [m[0], m[1], -m[2], -m[3]];
  return m;
}
const normO = (rot, fh, fv) => (fh && fv ? { rot: (rot + 2) % 4, fh: false, fv: false } : { rot: ((rot % 4) + 4) % 4, fh: !!fh, fv: !!fv });
// op 'rot'(화면에서 시계 90°) | 'h'(화면 좌우) | 'v'(화면 상하) | 'reset' — 뒤집힌 상태에서 돌리면 화면에선 시계 방향이 되도록 rot 를 반대로
export function orientStep(o = ORIENT0, op) {
  if (op === 'reset') return ORIENT0;
  if (op === 'rot') return normO(o.rot + (o.fh !== o.fv ? 3 : 1), o.fh, o.fv);
  if (op === 'h') return normO(o.rot, !o.fh, o.fv);
  if (op === 'v') return normO(o.rot, o.fh, !o.fv);
  return o;
}
export const orientIsId = (o) => !o || (!(o.rot % 4) && !o.fh && !o.fv);
// 모양(mapShape 결과)을 돌림 — 칸 모서리 좌표·시작점 각도·도는 방향(뒤집으면 반대). +w 안팎은 그대로
// 열린 관측면은 도면의 좌표축과 분포의 길이·폭 축이 다를 수 있다.
// 양 끝의 중심을 잇는 방향을 +s, 폭이 커지는 쪽을 +w로 맞춘 뒤 화면 회전을 적용한다.
// 직교 변환만 사용해 굽은 윤곽과 치수를 보존한다. 링은 시작점과 진행 방향이 이미 일치한다.
function mapBasis(shape) {
  const { ns, nw, xy } = shape;
  if (shape.closed || !ns || !nw || !xy) return null;
  const stride = (nw + 1) * 2;
  const mid = (i, a) => (xy[i * stride + a] + xy[i * stride + 2 * nw + a]) * 0.5;
  const x = mid(ns, 0) - mid(0, 0), y = mid(ns, 1) - mid(0, 1);
  const length = Math.hypot(x, y);
  if (!(length > 1e-6)) return null;
  let cross = 0;
  for (let i = 0; i <= ns; i++) {
    const k = i * stride, j = k + 2 * nw;
    cross += x * (xy[j + 1] - xy[k + 1]) - y * (xy[j] - xy[k]);
  }
  const sign = cross < 0 ? -1 : 1;
  return [x / length, y / length, -sign * y / length, sign * x / length];
}

export function orientShape(shape, o, alignOpen = false) {
  if (!shape) return shape;
  const basis = alignOpen ? mapBasis(shape) : null;
  let [a, b, c, d] = orientMatrix(o ?? ORIENT0);
  if (basis) {
    const [u, v, p, q] = basis;
    [a, b, c, d] = [a * u + b * p, a * v + b * q, c * u + d * p, c * v + d * q];
  }
  if (a === 1 && b === 0 && c === 0 && d === 1) return shape;
  const turn = src => {
    const out = new Float32Array(src.length);
    for (let k = 0; k < out.length; k += 2) {
      const x = src[k], y = src[k + 1];
      out[k] = a * x + b * y;
      out[k + 1] = c * x + d * y;
    }
    return out;
  };
  const xy = turn(shape.xy), face = shape.face ? { ...shape.face, xy: turn(shape.face.xy) } : shape.face;
  const ux = Math.cos(shape.start), uy = -Math.sin(shape.start), det = a * d - b * c;   // start = 화면 각도(아래 = +)
  return { ...shape, xy, face, ccw: det > 0 ? shape.ccw : !shape.ccw, start: Math.atan2(-(c * ux + d * uy), a * ux + b * uy) };
}
// 펼친 지도는 화면 오른쪽이 s 증가, 아래가 w 감소인 직사각형이다.
// 각 축의 화면 방향과 가로·세로 교환을 분리해 뒤집은 뒤에도 시계 방향으로 회전한다.
export function flatOrientation(o) {
  const [a, b, c, d] = orientMatrix(o);
  return { swap: b !== 0, s: a < 0 || c > 0, w: b > 0 || d < 0 };
}
// 1D·CSV 가 따라갈 방향 { s, w }(true = 반대로) — 화면에서 길이·폭 방향이 처음과 반대가 됐는지.
// 링 = 뒤집으면(도는 방향 반대) 길이 반대, 돌리기만은 그대로 · 열린 선 = 처음 길이·폭 방향과 돌린 방향의 내적 < 0(90° = 그대로)
export function orientRev(shape, o) {
  if (orientIsId(o)) return { s: false, w: false };
  const [a, b, c, d] = orientMatrix(o);
  if (shape?.closed) return { s: a * d - b * c < 0, w: false };
  let u = [1, 0], n = [0, 1];
  if (shape?.xy) {
    const W = shape.nw + 1, p = (i, j) => [shape.xy[(i * W + j) * 2], shape.xy[(i * W + j) * 2 + 1]], jm = Math.floor(shape.nw / 2), im = Math.floor(shape.ns / 2);
    const p0 = p(0, jm), p1 = p(shape.ns, jm), q0 = p(im, 0), q1 = p(im, shape.nw);
    u = [p1[0] - p0[0], p1[1] - p0[1]]; n = [q1[0] - q0[0], q1[1] - q0[1]];
  }
  const back = (v) => { const tx = a * v[0] + b * v[1], ty = c * v[0] + d * v[1], dd = tx * v[0] + ty * v[1]; return dd < -1e-6 * (v[0] * v[0] + v[1] * v[1]); };
  return { s: back(u), w: back(n) };
}
