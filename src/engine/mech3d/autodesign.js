// P4 자동설계 단계 실행기 — spec §1·§2. 순서 ② → ⑤ LED 높이 → ④ 케이스 면 → ① → ③(§2.3c), 체크 안 한 항목은 현재 값 고정. 계산은 io 가 맡는다(Worker / 시험 가짜).
// ① 재가중 창은 기준 ±0.25(ESS 한계, spec §2.1). U(Milky) 는 단봉형(§2.1a) — 거친 탐색으로 최고점을 지나면 멈추고, 오르는 구간에서만 할선/이분으로 최소 통과 Milky. ② 는 기준(①·④ 함께면 거친 최고점 Milky ≤ 5·케이스 최고 등급, §2.2c)에서 최소 개수를 구한 뒤 ④·① 이 고른다.
// io.milkyRows(d, ms, { precise }) — precise = 경계가 든 창의 재추적(광자 많이). 결과 { feasible, best(design), steps:[{stage, …}], reason, verified, current(현재안 io.verify), cancelled }
import { NEAR_SE, judgeStats, clearMiss, nearTarget, sharpNoise, PASS_MS, PASS_SE, JUDGE_MS, fmtJudge, fmtMilky, JUDGE_NOISE, JUDGE_BAND, fmtTg, passChance } from './tally.js';
import { hasCurve, hasField } from './shape-opt.js';
import { milkyAxis } from './reweight.js';
import { pickMilky, margin } from './milky-search.js';
import { searchLeds, LED_GAIN } from './basis.js';
import { solveLayoutAsync, layoutText } from './layout-solver.js';
import { searchCavity } from './ring-cavity.js';
import { pacer } from './yield.js';
import { gridCandidates, curveAt } from './shape-opt.js';
import { gradeOf, heightCandidates } from './housing-led.js';

export const MILKY_STEP = 0.025, MILKY_ITERS = 8;
// 평활 길이 균일도 — 길이 프로파일 3행 이동평균(NaN 행 제외)의 min/max. 한 칸 노이즈 골짜기(min 통계 편향)에 덜 민감. profile 없으면 Ulen
export function smoothU(stats) {
  const p = stats?.profile;
  if (!p || !p.length) return stats?.Ulen ?? 0;
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) continue;
    let s = 0, n = 0;
    for (let k = i - 1; k <= i + 1; k++) if (k >= 0 && k < p.length && Number.isFinite(p[k])) { s += p[k]; n++; }
    const v = s / n; mn = Math.min(mn, v); mx = Math.max(mx, v);
  }
  return mx > 0 ? mn / mx : stats.Ulen ?? 0;
}
// 통과 판정은 margin(원래 Ulen) 그대로, 미달안 순위만 평활 길이 균일도
export const shapeScore = (r, obs) => (!r.ok ? -Infinity : margin(r.stats, obs) >= 0 ? 1 + r.eff : Math.min(smoothU(r.stats) / obs.targetLen, r.stats.Uwid == null ? Infinity : r.stats.Uwid / obs.targetWid));
export const SCORE_EPS = 0.01;   // 최종안이 현재안보다 이만큼은 나아야 추천
// stepVirt = LED STEP 가상 배치 여부(② 가 STEP 에서 돌면 true, current 는 현재 배치가 가상인지) — 개수가 같아도 원래 ↔ 가상은 다른 설계
// dz = LED 높이 이동(mm, 없음 = 0), finish = ④ 케이스 면 { part, kind, R } | null
// 열 배치(spec P4 §2.2b): rows 없음 = 1, 열 간격은 2열일 때만 의미 · 총 LED 수 = rows·count
const rowsOf = (x) => (x?.rows >= 2 ? Math.round(x.rows) : 1), gapOf = (x) => (rowsOf(x) >= 2 ? x.rowGap ?? 0 : 0);   // N열(2026-11-25) — 3열 이상도
export const totalLeds = (x) => (x?.count ?? 0) * rowsOf(x);
const sameFinish = (f, g) => (!f && !g) || (!!f && !!g && f.part === g.part && f.kind === g.kind && (f.R ?? null) === (g.R ?? null));
export const sameDesign = (a, b) => ['count', 'pitch', 'milky'].every((k) => (a?.[k] ?? null) === (b?.[k] ?? null)) && !!a?.stepVirt === !!b?.stepVirt && JSON.stringify(a?.shape ?? null) === JSON.stringify(b?.shape ?? null)
  && rowsOf(a) === rowsOf(b) && Math.abs(gapOf(a) - gapOf(b)) < 1e-6 && JSON.stringify(a?.positions ?? null) === JSON.stringify(b?.positions ?? null)
  && Math.abs((a?.dz ?? 0) - (b?.dz ?? 0)) < 1e-6 && sameFinish(a?.finish ?? null, b?.finish ?? null) && JSON.stringify(a?.cavity ?? null) === JSON.stringify(b?.cavity ?? null);

// 단계적 압축: schedule = [[남길 수(첫 단계는 전체), 광자 수, 후보당 시간 제한 ms?]…]. 각 단계 결과 점수로 다음 단계 후보를 줄임
export const SHAPE_SCHEDULE = [[27, 6e4, 2500], [6, 2e5, 4000], [2, 6e5, 6000]];
// ③ 평가 광자 예산 — 광 효율(관측면 도달 / 방출)이 낮으면 관측면에 닿는 광자가 적어 균일도(최저÷최고)가 노이즈로 크게 낮아짐
// (효율 10%·6만 광자 → '변경 없음' 후보 길이 균일도 0.36 vs 정밀 0.60, 2026-10-29). 기준 효율 50% 대비 부족한 만큼(최대 10배) 광자·시간을 늘림
export function shapeBudget(eff) {
  const k = Number.isFinite(eff) && eff > 0 ? Math.min(10, Math.max(1, 0.5 / eff)) : 1;
  return { k, screen: { N: Math.round(6e4 * k), maxMs: Math.round(2500 * Math.min(k, 4)) }, schedule: SHAPE_SCHEDULE.map(([keep, N, ms]) => [keep, Math.round(N * k), Math.round(ms * Math.min(k, 4))]) };
}
// ③ 곡선 방향(순수) — 길이 프로파일·폭(지도 열 평균)의 결손(평균 대비 어두운 정도, 어두우면 +)을 제어점 위치에서 잼.
// 길이 제어점 j: t = j/(nL−1)(닫힌 라인 j/nL), 그 둘레 ±½간격 칸 평균. 폭 제어점 k: |w|/W½ = k/(nW−1). 각 벡터는 최대 |값| = 1 로(결손 < 1% 면 0)
// 반환 { kL, kW } — 지도 열 수 = map.length / profile.length(관측면 폭 칸), 열 중심 |w|/W½ = |(j+½)/nw·2 − 1|
export function curveDirection(stats, nL = 7, nW = 3, closed = false) {
  const p = stats?.profile, ns = p?.length ?? 0, nrm = (v) => { const m = Math.max(0, ...v.map(Math.abs)); return m < 0.01 ? v.map(() => 0) : v.map((x) => Math.round((x / m) * 1e4) / 1e4); };
  const fin = (v) => Number.isFinite(v) && v > 0, mean = (a) => { const f = a.filter(fin); return f.length ? f.reduce((x, y) => x + y, 0) / f.length : NaN; };
  if (!ns) return { kL: new Array(nL).fill(0), kW: new Array(nW).fill(0) };
  const P = Array.from(p), m0 = mean(P), sp = closed ? 1 / nL : 1 / (nL - 1);
  const kL = Array.from({ length: nL }, (_, j) => {
    const tj = closed ? j / nL : j / (nL - 1), w = P.filter((_, i) => { let d = Math.abs((i + 0.5) / ns - tj); if (closed) d = Math.min(d, 1 - d); return d <= sp / 2 + 1e-9; });
    const v = mean(w); return Number.isFinite(v) && m0 > 0 ? (m0 - v) / m0 : 0;
  });
  let kW = new Array(nW).fill(0);
  const map = stats.map, nw = map?.length ? Math.round(map.length / ns) : 0;
  if (nw >= 2 && nW >= 2) {
    const col = Array.from({ length: nw }, (_, j) => mean(Array.from({ length: ns }, (_, i) => map[i * nw + j]))), c0 = mean(col), sw = 1 / (nW - 1);
    kW = Array.from({ length: nW }, (_, k) => { const v = mean(col.filter((_, j) => Math.abs(Math.abs(((j + 0.5) / nw) * 2 - 1) - k * sw) <= sw / 2 + 1e-9)); return Number.isFinite(v) && c0 > 0 ? (c0 - v) / c0 : 0; });
  }
  return { kL: nrm(kL), kW: nrm(kW) };
}
// ③ 곡선 다듬기(2026-10-29 형상 자유도) — 격자 최선(best)에서 길이 곡선 kL·폭 곡선 kW 를 프로파일 결손 방향으로 바꿔 봄.
// 반복마다 후보 = 부호 ±A × {길이만, 폭만, 둘 다}(최대 6개). 최선이 지금보다 SCORE_EPS 넘게 나으면 채택(작은 변화로 충분하면 그 안 — 형상 변경 최소화),
// 아니면 A 절반. 결손이 없으면(이미 고름) 평가 없이 그대로. evalFn(cands, N, ms) → [{ cand, ok, stats, eff }]. 반환 { best, tried }
export async function refineShapeCurve(best, evalFn, obs, { nL = 7, nW = 3, A0 = 1, iters = 3, N, maxMs, closed = false, cancelled = () => false, progress = null } = {}) {
  let cur = best, A = A0;
  const tried = [], rd = (v) => Math.round(v * 1e3) / 1e3;
  for (let it = 0; it < iters; it++) {
    if (cancelled()) break;
    const dir = curveDirection(cur.stats, nL, nW, closed), hasL = dir.kL.some((v) => v), hasW = dir.kW.some((v) => v);
    if (!hasL && !hasW) break;
    const bL = cur.cand.kL ?? new Array(nL).fill(0), bW = cur.cand.kW ?? new Array(nW).fill(0), cands = [];
    for (const sg of [1, -1]) for (const [uL, uW] of [[1, 0], [0, 1], [1, 1]]) {
      if ((uL && !hasL) || (uW && !hasW) || (!uL && !hasL && !uW)) continue;
      if (uL && uW && (!hasL || !hasW)) continue;   // 한쪽만 있으면 '둘 다' = 같은 후보
      cands.push({ ...cur.cand, kL: bL.map((v, j) => rd(v + (uL ? sg * A * dir.kL[j] : 0))), kW: bW.map((v, k) => rd(v + (uW ? sg * A * dir.kW[k] : 0))) });
    }
    progress?.(it / iters, `곡선 다듬기 ${it + 1}/${iters} (후보 ${cands.length}개)`);
    const res = await evalFn(cands, N, maxMs); tried.push(...res);
    const top = res.filter((r) => r.ok).sort((a, b) => shapeScore(b, obs) - shapeScore(a, obs))[0];
    if (top && shapeScore(top, obs) > shapeScore(cur, obs) + SCORE_EPS) cur = top; else A /= 2;
  }
  return { best: cur, tried };
}
// ③ 길이 방향 광량 오차(순수, 2026-11-02) — 절점 ns 의 (광량/평균 − 1), + = 밝음. 행 평균이라 칸 노이즈가 작음. 빛이 안 닿는 절점 = 0
export function fieldError(stats, G, ns) {
  const p = Array.from(stats?.profile ?? []), f = p.filter(Number.isFinite), m = f.length ? f.reduce((x, y) => x + y, 0) / f.length : 0, out = new Array(ns).fill(0);
  if (!(m > 0)) return out;
  const dS = G.L / (ns - (G.closed ? 0 : 1)), sig = 0.75 * dS;
  for (let i = 0; i < ns; i++) {
    const x = i * dS; let wt = 0, val = 0;
    p.forEach((v, r) => { if (!Number.isFinite(v)) return; let d = Math.abs((r + 0.5) * G.ds - x); if (G.closed) d = Math.min(d, G.L - d); if (d > 3 * sig) return; const g = Math.exp(-0.5 * (d / sig) ** 2); wt += g; val += g * (v / m - 1); });
    if (wt > 1e-3) out[i] = val / wt;
  }
  return out;
}
// ③ 감도(순수) — 시험 이동(절점별 평균 dv) 전후 오차 변화의 회귀. slope < 0 = 두꺼우면 어두워짐, r = 상관(작으면 노이즈). 실측 확산판: −2~3 %/mm
export function fieldResponse(e0, e1, dv) {
  const n = dv.length, y = e1.map((v, i) => v - e0[i]), mx = dv.reduce((t, v) => t + v, 0) / n, my = y.reduce((t, v) => t + v, 0) / n; let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < n; i++) { xx += (dv[i] - mx) ** 2; xy += (dv[i] - mx) * (y[i] - my); yy += (y[i] - my) ** 2; }
  return xx > 0 && yy > 0 ? { slope: xy / xx, r: xy / Math.sqrt(xx * yy) } : { slope: 0, r: 0 };
}
export const FIELD_MIN_R = 0.15;
// ③ 입광면 보정(2026-11-02) — 측정한 길이 방향 광량대로 빛이 들어오는 면을 고침: 시험 이동 1회로 감도를 재고, 오차 ÷ 감도 × 배율 0.6·1·1.4 로 옮겨 다시 계산, 최선을 받아 반복.
// 폭 방향은 보정하지 않음 — 폭 감도가 약하고(실측 1.6 %/mm, 구간마다 부호도 불안정) 넣으면 폭 균일도가 더 떨어졌음. 길이 보정도 크면(±3 mm) 폭이 떨어지므로 점수(길이·폭 중 낮은 쪽)로 크기가 정해짐.
// 목표 도달 또는 두 번 연속 개선 없음이면 멈춤. evalFn(cands, N, ms) → [{ cand, ok, stats, eff }]. 반환 { best, tried, passes, sens }
export async function refineShapeField(start, evalFn, obs, { G, ns, nw, iters = 4, A0 = 1.5, N, maxMs, cancelled = () => false } = {}) {
  let cur = start, fails = 0, passes = 0, sens = null, scale = 1;
  const tried = [], zero = new Array(ns * nw).fill(0), rd = (v) => Math.round(v * 1e3) / 1e3, baseOf = (c) => (c.kF?.v?.length === ns * nw ? c.kF.v : zero);
  const make = (c, Er, g) => { const base = baseOf(c); return { ...c, kF: { ns, nw, v: base.map((v, n) => rd(v + g * Er[(n - (n % nw)) / nw])) } }; };
  const take = (res) => { const ok = res.filter((r) => r.ok).sort((x, y) => shapeScore(y, obs) - shapeScore(x, obs))[0]; if (ok && shapeScore(ok, obs) > shapeScore(cur, obs) + 0.002) { cur = ok; fails = 0; return true; } fails++; return false; };
  const done = () => ({ best: cur, tried, passes, sens });
  if (margin(cur.stats, obs) >= 0 || cancelled()) return done();
  const E0 = fieldError(cur.stats, G, ns), peak = Math.max(0, ...E0.map(Math.abs));
  if (peak < 0.01) return done();
  const [r] = await evalFn([make(cur.cand, E0, A0 / peak)], N, maxMs); tried.push(r); passes++;   // 시험 이동
  if (!r?.ok) return done();
  const b0 = baseOf(start.cand), rv = baseOf(r.cand), dv = E0.map((_, i) => { let t = 0; for (let j = 0; j < nw; j++) t += rv[i * nw + j] - b0[i * nw + j]; return t / nw; });
  sens = fieldResponse(E0, fieldError(r.stats, G, ns), dv);
  take([r]);
  if (!(Math.abs(sens.r) >= FIELD_MIN_R) || !sens.slope) return done();
  const gain = -1 / sens.slope;   // 오차 E 를 없애는 이동 = −E/slope
  for (let it = 0; it < iters && !cancelled(); it++) {
    if (margin(cur.stats, obs) >= 0 || fails >= 2) break;
    const Er = fieldError(cur.stats, G, ns);
    if (Math.max(0, ...Er.map(Math.abs)) < 0.01) break;
    const res = await evalFn([0.6, 1, 1.4].map((f) => make(cur.cand, Er, f * scale * gain)), N, maxMs); tried.push(...res); passes++;
    if (!take(res)) scale /= 2;
  }
  return done();
}
// ③ 형상 모드(2026-11-02) — LED 한 칸 위상 기준 입광면 모양들. 균일 구조에서는 형상도 LED 간격으로 반복(균일 피치 원칙), 양 끝만 따로. 폭 w 와 곱한 모드로 길이·폭을 함께 푼다.
// ledPhase = LED 번호 단위 위상(LED 사이 선형, 바깥은 끝 간격으로 연장) — 간격이 불규칙해도 LED 를 따라감
export function ledPhase(s, ledS, L = 0, closed = false) {
  const n = ledS.length, S = closed ? [ledS[n - 1] - L, ...ledS, ledS[0] + L] : ledS, off = closed ? -1 : 0, m = S.length;
  let k = 0; while (k < m - 2 && s >= S[k + 1]) k++;
  return k + off + (s - S[k]) / (S[k + 1] - S[k]);
}
export function shapeModes(ledS, L, W, closed, ns, nw) {
  const dS = L / (ns - (closed ? 0 : 1)), p = (ledS.at(-1) - ledS[0]) / (ledS.length - 1), c = (f) => Math.cos(2 * Math.PI * f), n = (f) => Math.sin(2 * Math.PI * f);
  const defs = [
    ['물결 cos', (f) => c(f)], ['물결 sin', (f) => n(f)], ['물결2 cos', (f) => c(2 * f)], ['물결2 sin', (f) => n(2 * f)],
    ['폭 기울기', (f, x) => x], ['폭 곡률', (f, x) => x * x - 1 / 3],
    ['물결 cos×폭', (f, x) => c(f) * x], ['물결 sin×폭', (f, x) => n(f) * x], ['물결 cos×폭 곡률', (f, x) => c(f) * (x * x - 1 / 3)],
    ...(closed ? [] : [['시작 끝단', (f, x, s) => Math.exp(-s / p)], ['마지막 끝단', (f, x, s) => Math.exp(-(L - s) / p)]]),
  ];
  return defs.map(([name, fn]) => {
    const v = new Array(ns * nw);
    for (let i = 0; i < ns; i++) { const s = i * dS, f = ledPhase(s, ledS, L, closed); for (let j = 0; j < nw; j++) v[i * nw + j] = fn(f, -1 + (2 * j) / (nw - 1), s); }
    const pk = Math.max(...v.map(Math.abs)) || 1;
    return { name, v: v.map((x) => x / pk) };
  });
}
// 판정 지도를 노이즈가 작은 벡터로 — 가운데 구간은 LED 위상으로 접어(nP 칸 × 폭 nB 칸), 양 끝(1.5 피치)은 길이 칸 평균. 값 = ln(광량/전체 평균). 칸 13개를 겹치므로 노이즈 ↓
export function foldMap(stats, G, ledS, W, { nP = 8, nB = 4 } = {}) {
  const p = (ledS.at(-1) - ledS[0]) / (ledS.length - 1), end = G.closed ? 0 : Math.min(1.5 * p, G.L / 4), nE = G.closed ? 0 : 6, n = nP * nB + 2 * nE, t = new Float64Array(n), c = new Float64Array(n);
  let sum = 0, cnt = 0;
  for (let i = 0; i < G.ns; i++) {
    const s = (i + 0.5) * G.ds;
    for (let j = 0; j < G.nw; j++) {
      const k = i * G.nw + j; if (!G.valid[k]) continue;
      const v = stats.map[k]; sum += v; cnt++;
      let b;
      if (nE && s < end) b = nP * nB + Math.min(nE - 1, Math.floor((s / end) * nE));
      else if (nE && s > G.L - end) b = nP * nB + nE + Math.min(nE - 1, Math.floor(((G.L - s) / end) * nE));
      else { const f = ledPhase(s, ledS, G.L, G.closed), q = Math.min(nP - 1, Math.floor((f - Math.floor(f)) * nP)), w = G.w0 + (j + 0.5) * G.cell, r = Math.max(0, Math.min(nB - 1, Math.floor(((w + W) / (2 * W)) * nB))); b = q * nB + r; }
      t[b] += v; c[b]++;
    }
  }
  const m = cnt ? sum / cnt : 0;
  return Array.from(t, (v, b) => (c[b] && m > 0 && v > 0 ? Math.log(v / c[b] / m) : NaN));
}
// 박스 제약 능선 최소제곱(순수) — min ‖y + R·c‖² + λ‖c‖², |c| ≤ cmax. R[m] = 모드 m 의 응답(NaN 칸 무시). 투영 경사(가속 없음, 충분히 반복)
export function solveBox(R, y, { lam = 0.003, cmax = Infinity, iters = 2000 } = {}) {
  const m = R.length, ok = y.map((v, i) => Number.isFinite(v) && R.every((r) => Number.isFinite(r[i]))), dot = (a, b) => { let t = 0; a.forEach((v, i) => { if (ok[i]) t += v * b[i]; }); return t; };
  const G = R.map((a) => R.map((b) => dot(a, b))), g0 = R.map((a) => dot(a, y)), tr = G.reduce((t, r, i) => t + r[i], 0) + lam * m, c = new Array(m).fill(0);
  if (!(tr > 0)) return c;
  for (let it = 0; it < iters; it++) for (let a = 0; a < m; a++) {   // 좌표 하강 — 박스 제약에 단순하고 안정적
    let g = g0[a]; for (let b = 0; b < m; b++) if (b !== a) g += G[a][b] * c[b];
    const d = G[a][a] + lam; c[a] = d > 0 ? Math.max(-cmax, Math.min(cmax, -g / d)) : 0;
  }
  return c;
}
// ③ 응답 행렬로 입광면 풀기 — 모드마다 한 번씩 계산해 관측면 응답을 재고, 길이·폭을 함께 최소제곱으로 풂(살두께·간섭은 evalFn). 풀이 후 0.5·1 배 후보를 실제로 계산, 최선에서 같은 응답으로 다시 풂.
// 반환 { best, tried, modes:[{name,ok,gain,c}], pred:{rms0,rmsP}, passes } — pred = 응답대로라면 형상으로 갈 수 있는 곳(상한 가늠, 실제 계산 전 값)
export async function solveShapeModes(start, evalFn, obs, { G, ns, nw, W, ledS, a = 1.5, cmax = 1.6, lam = 0.003, passes = 2, limit = 0.8, N, maxMs, cancelled = () => false } = {}) {
  let cur = start;
  const tried = [], modes = shapeModes(ledS, G.L, W, !!G.closed, ns, nw), zero = new Array(ns * nw).fill(0), base = () => (cur.cand.kF?.v?.length === ns * nw ? cur.cand.kF.v : zero), rd = (v) => Math.round(v * 1e3) / 1e3;
  const withC = (b, list, c) => ({ ...cur.cand, kF: { ns, nw, v: b.map((v, n) => rd(v + list.reduce((t, md, m) => t + c[m] * md.v[n], 0))) } });
  const rms = (y) => { const f = y.filter(Number.isFinite), m = f.reduce((t, v) => t + v, 0) / (f.length || 1); return Math.sqrt(f.reduce((t, v) => t + (v - m) ** 2, 0) / (f.length || 1)); };
  const info = { best: cur, tried, modes: [], pred: null, passes: 0, limited: false };
  if (margin(cur.stats, obs) >= 0 || cancelled()) return info;
  const y0 = foldMap(cur.stats, G, ledS, W), b0 = base(), res = await evalFn(modes.map((md) => withC(b0, [md], [a])), N, maxMs);
  tried.push(...res); if (cancelled()) return info;
  // 실제로 움직인 양(제약으로 잘린 뒤, 모드 방향 투영) — 응답은 이 값으로 나눔. 잘린 만큼 응답을 작게 재면 풀이가 엉뚱해짐(2026-11-05)
  const ampOf = (r, md) => { const v = r?.cand?.kF?.v; if (!v) return a; let p = 0, q = 0; md.v.forEach((m, n) => { p += (v[n] - b0[n]) * m; q += m * m; }); return q > 0 ? p / q : a; };
  // 한쪽이 막혀 거의 못 움직였으면(다른 부품에 닿은 입광면) 반대쪽으로 다시 잼
  const weak = modes.map((_, i) => i).filter((i) => !res[i]?.ok || Math.abs(ampOf(res[i], modes[i])) < 0.25 * a);
  if (weak.length) {
    const back = await evalFn(weak.map((i) => withC(b0, [modes[i]], [-a])), N, maxMs);
    tried.push(...back); if (cancelled()) return info;
    weak.forEach((i, k) => { const q = back[k]; if (q?.ok && (!res[i]?.ok || Math.abs(ampOf(q, modes[i])) > Math.abs(ampOf(res[i], modes[i])))) res[i] = q; });
  }
  const use = [], R = [];
  res.forEach((r, i) => {
    const ae = r?.ok ? ampOf(r, modes[i]) : 0, free = Math.abs(ae) >= 0.02;
    const row = { name: modes[i].name, ok: !!r?.ok && free, why: r?.ok && !free ? '여유 없음' : r?.why ?? null, Ulen: r?.stats?.Ulen ?? null, Uwid: r?.stats?.Uwid ?? null, gain: 0, c: 0, a: ae };
    info.modes.push(row);
    if (!row.ok) return;
    const d = foldMap(r.stats, G, ledS, W).map((v, k) => (v - y0[k]) / ae);
    row.gain = rms(d); use.push(i); R.push(d);
  });
  if (!use.length) return info;
  const list = use.map((i) => modes[i]);
  const c0 = solveBox(R, y0, { lam, cmax });
  c0.forEach((v, k) => { info.modes[use[k]].c = v; });
  info.pred = { rms0: rms(y0), rmsP: rms(y0.map((v, k) => v + R.reduce((t, r, m) => t + c0[m] * r[k], 0))) };
  // 응답대로 끝까지 풀어도 불균일이 얼마 안 줄면 형상으로는 못 감 — 금형을 복잡하게 만들 이유가 없으니 후보를 만들지 않음(실측: 굴곡 확산판 Milky 1.5 에서 14%)
  if (info.pred.rmsP > limit * info.pred.rms0) { info.limited = true; return info; }
  let c = c0;
  for (let it = 0; it < passes && !cancelled(); it++) {
    const b = base(), out = await evalFn([0.5, 1].map((f) => withC(b, list, c.map((v) => f * v))), N, maxMs); tried.push(...out); info.passes++;
    const top = out.filter((r) => r.ok).sort((x, y) => shapeScore(y, obs) - shapeScore(x, obs))[0];
    if (!top || !(shapeScore(top, obs) > shapeScore(cur, obs) + 0.002)) break;
    cur = top; info.best = cur;
    if (margin(cur.stats, obs) >= 0) break;
    c = solveBox(R, foldMap(cur.stats, G, ledS, W), { lam, cmax });
  }
  return info;
}
// 형상이 안 움직인 이유(순수, 2026-11-05) — 형상을 돌렸는데 그대로면 반드시 이유를 남김
export function shapeWhyNot(r, r0, obs, reason = '') {
  if (r.limited) return reason;
  if (margin(r0.stats, obs) >= 0) return '이미 목표 통과 — 형상을 바꾸지 않음';
  const T = r.tried ?? [], ok = T.filter((x) => x?.ok), n = (w) => T.filter((x) => x?.why === w).length, room = (r.modes ?? []).filter((m) => m.why === '여유 없음').length, mv = (r.modes ?? []).filter((m) => m.ok).length;
  if (r.modes?.length && !mv) {
    const parts = [n('간섭') ? `간섭 ${n('간섭')}개` : '', n('살두께') ? `살두께 ${n('살두께')}개` : '', room ? `움직일 여유 없음 ${room}개` : ''].filter(Boolean).join(' · ');
    return `입광면이 막혀 형상 후보가 모두 탈락(${parts || '측정 실패'}) — 입광면 앞에 틈을 두거나 살두께에 여유를 주세요`;
  }
  return `후보 ${ok.length}개 시험 — 지금보다 나은 형상 없음${T.length > ok.length ? ` (탈락 ${T.length - ok.length}개)` : ''}`;
}
// 단계별 평가 후보 수 합(진행률 분모) — 실제로는 통과 후보가 적으면 더 적음
export const halvingTotal = (n, schedule = SHAPE_SCHEDULE) => schedule.reduce((s, [keep], i) => { const k = i === 0 ? n : Math.min(keep, s.last); return { sum: s.sum + k, last: k }; }, { sum: 0, last: n }).sum;
export async function halving(cands, evalFn, obs, schedule = SHAPE_SCHEDULE, cancelled = () => false) {
  let pool = cands, last = null;
  for (let s = 0; s < schedule.length; s++) {
    if (cancelled()) return null;
    const res = (await evalFn(pool, schedule[s][1], schedule[s][2])).filter((r) => r.ok).sort((a, b) => shapeScore(b, obs) - shapeScore(a, obs));
    if (!res.length) return null;
    // 마지막 단계: 최고 점수와 SCORE_EPS 이내(노이즈 수준)면 형상 변화가 가장 작은 안(형상 변경 최소화, 2026-10-29)
    last = s < schedule.length - 1 ? res[0] : res.filter((r) => shapeScore(r, obs) >= shapeScore(res[0], obs) - SCORE_EPS).reduce((a, r) => (shapeSize(r.cand) < shapeSize(a.cand) ? r : a));
    pool = res.slice(0, schedule[s + 1]?.[0] ?? 1).map((r) => r.cand);
  }
  return last;
}
// 형상 변화 크기(mm) — 두께·포켓·끝단·가장자리 절댓값 + 곡선 최대 |값| (최소 변경 고르기용)
export const shapeSize = (c) => ['dt', 'h', 'e', 'c'].reduce((t, k) => t + Math.abs(c?.[k] ?? 0), 0) + Math.max(0, ...(c?.kL ?? []).map(Math.abs)) + Math.max(0, ...(c?.kW ?? []).map(Math.abs)) + Math.max(0, ...(c?.kF?.v ?? []).map(Math.abs));

// 진행률 분모 — 선별 후보 수 + 압축 평가 수. 선별은 io.shapePlan?.({ screen, grid, total }) 로 먼저 알리고, 그 뒤 evalShapes 호출마다 후보 1개씩 센다
export const shapeTotal = (nScreen, nGrid, schedule = SHAPE_SCHEDULE) => nScreen + halvingTotal(nGrid, schedule);
// ③ 1단계 변수 선별 — 현재 형상 + 변수별 하한/상한 하나씩(R 은 h 와 묶음: h 후보는 R=mid). 이득 = max(점수(lo), 점수(hi)) − 점수(현재) ≥ eps 인 상위 keep 개
// 격자 차원 예산 budget(기본 3 → 3^3 = 27 이하): h 는 R 과 함께라 2, 나머지 1 — 이득 순으로 예산 안에 드는 것만
// eps 0.02: 6만 광자 선별의 노이즈(±0.01 안팎)보다 큰 이득만 형상 변수로 — 노이즈 수준 이득으로 금형 변경을 권하지 않게
export async function screenShapeVars(evalFn, ranges, obs, { N = 6e4, maxMs = 2500, eps = 0.02, keep = 3, budget = 3 } = {}) {
  const rd = (v) => Math.round(v * 1e4) / 1e4, Rm = ranges.R ? rd((ranges.R[0] + ranges.R[1]) / 2) : 1, zero = { dt: 0, h: 0, R: Rm, e: 0, c: 0 };
  const names = Object.keys(ranges).filter((k) => k !== 'R'), cands = [zero], tag = [-1];
  names.forEach((v, i) => [ranges[v][0], ranges[v][0] / 2, ranges[v][1] / 2, ranges[v][1]].forEach((x) => { cands.push({ ...zero, [v]: rd(x) }); tag.push(i); }));   // 끝값 + 중간값(±½) — 끝값이 간섭으로 막혀도 중간값으로 효과를 봄
  const results = await evalFn(cands, N, maxMs), byCand = new Map(results.map((r) => [r.cand, r]));
  const sc = (c) => { const r = byCand.get(c); return r ? shapeScore(r, obs) : -Infinity; }, base = sc(zero), gains = {};
  names.forEach((v, i) => {
    const best = Math.max(...cands.filter((_, k) => tag[k] === i).map(sc));
    gains[v] = Number.isFinite(best) ? (Number.isFinite(base) ? best - base : eps) : 0;
  });
  const vars = [];
  let left = budget;
  for (const v of names.filter((v) => gains[v] >= eps).sort((a, b) => gains[b] - gains[a])) {
    const cost = v === 'h' && ranges.R ? 2 : 1;
    if (vars.length < keep && cost <= left) { vars.push(v); left -= cost; }
  }
  return { vars, gains, results };
}

// ④⑤ 이산 후보 선택 — 1차 전체(N1) → 2차 keep 개 정밀(N2) → 규칙대로 하나. evalFn(cands, N, maxMs) → [{ cand, ok, stats, eff }]
// lowestPassing: 2차 후보 = 1차 통과 중 등급 낮은 keep 개(통과 없으면 점수 상위), 2차 통과 중 등급 최저(같으면 점수 높은 쪽), 없으면 점수 최고. best: 점수 최고
export async function pickVariant(cands, evalFn, obs, { prefer = 'best', keep = 2, N1 = 6e4, N2 = 3e5, maxMs1 = 2500, maxMs2 = 6000, grade = () => 0, cancelled = () => false, progress } = {}) {
  const sc = (r) => shapeScore(r, obs), pass = (r) => r.ok && margin(r.stats, obs) >= 0, byScore = (a, b) => sc(b) - sc(a);
  const byGrade = (a, b) => grade(a.cand) - grade(b.cand) || sc(b) - sc(a);
  const results1 = await evalFn(cands, N1, maxMs1);
  const ok1 = results1.filter((r) => r.ok);
  if (!ok1.length || cancelled()) return { best: null, results1, results2: [] };
  const p1 = prefer === 'lowestPassing' ? ok1.filter(pass).sort(byGrade) : [];
  const pool = (p1.length ? p1 : [...ok1].sort(byScore)).slice(0, keep).map((r) => r.cand);
  progress?.(cands.length / (cands.length + pool.length), `상위 ${pool.length}개 정밀 평가`);
  const results2 = await evalFn(pool, N2, maxMs2), ok2 = results2.filter((r) => r.ok);
  if (!ok2.length) return { best: null, results1, results2 };
  const p2 = prefer === 'lowestPassing' ? ok2.filter(pass).sort(byGrade) : [];
  return { best: p2[0] ?? [...ok2].sort(byScore)[0], results1, results2 };
}

// 다음 기준점: 마지막 두 기준의 (Milky, 여유) 할선 근이 (lo, hi) 안이면 그것, 아니면 이분
export function nextBase(pts, lo, hi) {
  if (pts.length >= 2) {
    const [a, b] = pts.slice(-2);
    if (b[1] !== a[1]) { const r = b[0] - b[1] * (b[0] - a[0]) / (b[1] - a[1]); if (r > lo + 1e-9 && r < hi - 1e-9) return r; }
  }
  return (lo + hi) / 2;
}

export const COARSE_STEP = 1, EDGE_FRAC = 0.15;
const bestRow = (rows) => rows.filter((r) => r.trusted).reduce((a, b) => (!a || b.margin > a.margin ? b : a), null);
// 필요한 만큼만(2026-12-15 사용자: Milky 는 가장 나중에, 목표 달성에 필요한 만큼만) — 통과 행 중 여유가 ENOUGH 이상인 가장 낮은 Milky.
// ENOUGH = 빠른 검토 값이 정밀 판정보다 2~4%p 높게 나오므로 남겨 두는 여유. 그런 행이 없으면 여유가 가장 큰 통과 행, 통과가 없으면 null
export const ENOUGH = 0.03;
export function lowestEnough(rows) {
  const R = rows.filter((r) => r.trusted && r.margin >= ENOUGH - 1e-9);
  return R.length ? R.reduce((a, b) => (b.milky < a.milky ? b : a)) : passRow(rows);
}
// 형상으로 통과한 뒤 Milky 를 낮춤(2026-12-18 사용자: 사양을 만족하면 확산도는 최소) — 빠른 값으로 자리를 찾고 정밀 판정으로 확정.
// 새로 시작하는 정밀 판정은 LOWER_TRIES 번 · LOWER_MS 안에서만
// 목표에 닿는 최소값(2026-12-19 사용자) — 정밀 여유 LOWER_AIM(1.5%p)을 겨누고 1%p(또는 오차) 이상이면 받아들임. 여유가 LOWER_STOP(2%p) 이하면 다 낮춘 것
// 한 번 빗나가면 빠른 값은 더 안 쓰고 정밀 값 두 개(미달·통과) 사이를 좁힘(2026-12-20 라이트바: 빠른 값이 어긋나 여유 5.8%p 를 남기고 멈췄음)
const LOWER_TRIES = 5, LOWER_MS = 600000, LOWER_MIN = 0.5, LOWER_GAP = 0.1, LOWER_AIM = 0.015, LOWER_STOP = 0.02, LOWER_FAR = 0.03, FEWER_MIN = 0.015, WIDTH_SKIP = 0.02;   // FAR = 짧은 추정(큰 칸 = 더 좋게 나옴)이 이만큼 미달이면 정밀 계산 생략
// 낮출 자리(순수) — (lo, hi) 안에서 빠른 여유 + off(정밀 − 빠른) 가 LOWER_AIM 이상으로 이어지는 가장 낮은 Milky. 없으면 null. rowsAt(m) = m 둘레 창의 행
export async function lowerPick(rowsAt, lo, hi, off) {
  const good = (r) => r.margin + off >= LOWER_AIM - 1e-9;
  let a = lo, b = hi, pick = null;
  for (let k = 0; k < 6 && b - a > LOWER_GAP; k++) {
    const m = (a + b) / 2, R = (await rowsAt(m))?.filter((r) => r.trusted && r.milky > a && r.milky < b);
    if (!R) return null;   // 중지
    let i = R.length;
    while (i > 0 && good(R[i - 1])) i--;   // 창 위 끝부터 이어서 통과하는 곳까지(한 줄만 넘는 노이즈는 통과로 안 봄)
    if (i >= R.length) { a = Math.max(m, R.at(-1)?.milky ?? m); continue; }
    pick = b = R[i].milky;
    if (i > 0) break;   // 창 안에서 경계를 찾음
  }
  return pick;
}
const RAISE_MAX = 4, RAISE_SLOPE = 0.08;   // 최종 판정 미달 때 올리기: 최대 횟수 · 첫 걸음은 Milky 1 당 균일도 8%p 로 보고, 다음부터 잰 기울기로 정함(0.5~2)
const passRow = (rows) => { const b = bestRow(rows); return b && b.margin >= 0 ? b : null; };   // 통과 행 중 여유 최대(같으면 앞 = 낮은 Milky)
// 최고점에서 막는 쪽과 원인 — 여유가 작은 쪽(길이/폭), 최저 위치가 바깥 15 % 면 가장자리 감쇠, 아니면 LED 리플(dark 없으면 원인 생략)
export function limitText(row, obs) {
  const wid = row.Uwid != null && obs.targetWid != null && row.Uwid - obs.targetWid < row.Ulen - obs.targetLen;
  const f = row.dark?.[wid ? 'wid' : 'len'];
  const cause = f == null ? '' : f < EDGE_FRAC || f > 1 - EDGE_FRAC ? ` — ${wid ? '폭 가장자리가' : '길이 끝단이'} 가장 어두움(가장자리 감쇠)` : ' — 가운데 쪽이 가장 어두움(LED 리플)';
  return `한계: ${wid ? '폭' : '길이'} 방향${cause}`;
}
// 상한 초과 참고 계산(짧게, 최적화에 안 씀): 최고점이 상한 근처일 때만 6·7·8 을 보고 나빠지면 멈춤. 최고점이 이미 상한 안이면 계산 없이 '오르지 않음'.
// 반환 { cap, rows:[{ milky, Ulen, Uwid, eff, margin }], best(상한보다 나은 행 | null) }. 단계 기록(steps)에 넣지 않음 — Milky 표·적용 대상 아님
async function peekAbove(d, p, cap, io) {
  const rows = [];
  if (!MILKY_PEEK.length) return null;   // 눈금 A: 상한 10 위는 없음
  if (p.milky < cap - 0.3) return { cap, rows, best: null };
  let last = p.margin;
  for (const m of MILKY_PEEK) {
    if (io.cancelled?.()) break;
    io.progress?.('milky', 0.97, `참고 계산 (Milky ${fmtMilky(m)}, 최적화에는 쓰지 않음)`);
    const rs = (await io.milkyRows({ ...d, milky: m }, milkyAxis(m, MILKY_STEP), { peek: true })).filter((r) => r.trusted);
    if (!rs.length) break;
    const r = rs.reduce((a, b) => (Math.abs(b.milky - m) < Math.abs(a.milky - m) ? b : a));
    rows.push({ milky: m, Ulen: r.Ulen, Uwid: r.Uwid, eff: r.eff, margin: r.margin });
    if (r.margin < last) break;
    last = r.margin;
  }
  const top = rows.reduce((a, b) => (!a || b.margin > a.margin ? b : a), null);
  return { cap, rows, best: top && top.margin >= p.margin + 0.01 ? top : null };
}
// ① 균일도 우선(spec §2.1a): 거친 탐색 0.5, 1.5, … ≤ 상한(최고점 뒤 두 번 연속 하락이면 멈춤 · 오르는 쪽에서 통과 창이 나오면 멈춤)
// → 통과 없으면 최고점 주변 정밀 창 → 거기서 통과하면 오르는 구간에서 최소 통과 Milky. 반환 { found(pick), peak(행), cap } | null(중지)
const coarseBases = (cap) => Array.from({ length: Math.max(1, Math.floor((cap - 0.5) / COARSE_STEP + 1e-9) + 1) }, (_, k) => Math.min(cap, 0.5 + k * COARSE_STEP));
async function searchMilkyPeak(d, cfg, io, steps, cap) {
  const obs = cfg.obs, S = [];   // 거친 표본 { m, row(창 최고 믿는 행), ms }
  const bases = coarseBases(cap), nB = bases.length;
  let lo = 0.25;   // 지금까지 미달 창의 위 끝(오르는 구간 아래 경계)
  // 낮은 쪽부터 올라가다 목표를 만족한 창에서 멈추고, 그 창(정밀 재확인 값)에서 목표 + 여유 3%p 를 넘는 가장 낮은 Milky(2026-12-15 사용자: 필요한 만큼만 — 예전에는 여유가 가장 큰 것).
  // 여유 0 인 경계는 정밀 판정에서 미달로 떨어지므로(2026-11-21) 고르지 않음. 창은 1 간격이라 사이가 비므로, 창 맨 아래가 이미 통과면 바로 아래 빈 구간을 한 번 더 봄
  const atBest = async (pick, rows, below) => {
    const b = lowestEnough(rows) ?? pick.best, R = rows.filter((r) => r.trusted), done = (x) => ({ found: { ...pick, best: x, milky: x.milky } });
    if (!(below >= 0.5) || b !== R[0] || !(b.margin >= ENOUGH - 1e-9) || io.cancelled?.()) return done(b);
    io.progress?.('milky', 0.7, `더 낮은 Milky 로 되는지 확인 (기준 ${fmtMilky(below)})`);
    const rows2 = await io.milkyRows(d, milkyAxis(below, MILKY_STEP, cap), { precise: true }), pick2 = pickMilky(rows2, obs);
    steps.push({ stage: 'milky', phase: 'low', base: below, rows: rows2, pick: pick2, precise: true });
    const b2 = pick2.feasible ? lowestEnough(rows2) : null;
    return done(b2 && b2.margin >= ENOUGH - 1e-9 && b2.milky < b.milky ? b2 : b);
  };
  for (let k = 0; k < nB; k++) {
    if (io.cancelled?.()) return null;
    const m = bases[k], ms = milkyAxis(m, MILKY_STEP, cap);
    io.progress?.('milky', 0.6 * k / nB, `목표에 필요한 Milky 찾기 (Milky ${fmtMilky(m)})`);
    let rows = await io.milkyRows(d, ms), pick = pickMilky(rows, obs), precise = false;
    // 한 줄만 통과(2026-11-21 사용자 1번) — 노이즈일 수 있어 통과로 치지 않지만 최고점 근처라는 뜻: 같은 창을 정밀 재확인하고, 그래도 미달이면 위로 더 찾지 않음(시간 단축)
    const single = !pick.feasible && rows.some((r) => r.trusted && r.margin >= 0);
    if (pick.feasible || single) {   // 통과(또는 한 줄 통과) 창 — 같은 창을 광자를 늘려 다시 재서 확인
      if (io.cancelled?.()) return null;
      io.progress?.('milky', 0.6 * k / nB, `${single ? '한 줄 통과 — ' : ''}Milky 경계 정밀 확인 (기준 ${fmtMilky(m)})`);
      rows = await io.milkyRows(d, ms, { precise: true }); pick = pickMilky(rows, obs); precise = true;
    }
    steps.push({ stage: 'milky', phase: 'coarse', base: m, rows, pick, precise });
    S.push({ m, row: bestRow(rows), ms });
    if (pick.feasible) return { ...await atBest(pick, rows, k > 0 ? (bases[k - 1] + m) / 2 : 0), cap };   // 통과 창에서 멈춤
    if (single) return { found: null, peak: bestRow(rows) ?? S.at(-1).row, cap };   // 정밀 재확인도 미달 = 이 창이 최고점 근처
    lo = Math.max(lo, ms.at(-1));
    const g = S.map((x) => x.row?.margin ?? -Infinity), n = g.length, ib = g.indexOf(Math.max(...g));
    if (n - 1 - ib >= 2 && g[n - 1] < g[n - 2] && g[n - 2] < g[n - 3]) break;   // 최고점 뒤 두 번 연속 하락
  }
  const ok = S.filter((x) => x.row);
  if (!ok.length) return { found: null, peak: null, cap };
  // 정밀 최고점 — 최고 거친 기준 + 더 나은 이웃 쪽 중간(마지막 기준이고 상한까지 여지가 있으면 상한 쪽)
  const ib = S.indexOf(ok.reduce((a, b) => (b.row.margin > a.row.margin ? b : a))), b = S[ib].m;
  const up = S[ib + 1] ?? (ib === S.length - 1 && cap - b > 0.25 ? { m: b + COARSE_STEP, row: { margin: Infinity } } : null);
  const nbr = [S[ib - 1], up].filter((x) => x?.row).reduce((a, x) => (!a || x.row.margin > a.row.margin ? x : a), null);
  const centres = [b, ...(nbr ? [Math.min(cap, (b + nbr.m) / 2)] : [])].sort((x, y) => x - y), peakRows = [];
  lo = S.filter((x) => x.m < centres[0] && x.row).reduce((a, x) => Math.max(a, x.ms.at(-1)), 0.25);
  for (const c of centres) {
    if (io.cancelled?.()) return null;
    const ms = milkyAxis(c, MILKY_STEP, cap);
    io.progress?.('milky', 0.65, `목표 미달 — 균일도 최고 Milky 찾기 (Milky ${fmtMilky(c)})`);
    const rows = await io.milkyRows(d, ms, { precise: true }), pick = pickMilky(rows, obs);
    steps.push({ stage: 'milky', phase: 'peak', base: c, rows, pick, precise: true });
    if (pick.feasible) return { ...await atBest(pick, rows, 0), cap };   // 최고점 여유 ≥ 0 — 그 창에서 멈춤
    lo = Math.max(lo, ms.at(-1)); peakRows.push(...rows);
  }
  return { found: null, peak: bestRow(peakRows) ?? S[ib].row, cap };
}

// ② 대안(검증 실패 시): 고른 안을 뺀 tried — 같은 총수(기저 여유 순) → 다음 총수(총수 오름 → 여유 순). 1열 searchLeds 는 total = n
function ledAlternatives(r, two) {
  const tot = (e) => (two ? e.total : e.n), T0 = tot(r), mg = (e) => (Number.isFinite(e.margin) ? e.margin : -Infinity);
  const same = (e) => e.n === r.n && e.pitch === r.pitch && (!two || (e.rows === r.rows && e.rowGap === r.rowGap));
  const seen = new Set(), key = (e) => `${e.n}|${e.pitch}|${two ? `${e.rows}|${e.rowGap}` : ''}`;
  return (r.tried ?? []).filter((e) => !same(e) && tot(e) >= T0 && !seen.has(key(e)) && seen.add(key(e)))
    .sort((a, b) => tot(a) - tot(b) || mg(b) - mg(a));   // tot ≥ T0 이므로 총수 오름 = 같은 총수 먼저
}
// 최적화 Milky 상한 = 10(눈금 A, 2026-11-20 — 이전 눈금의 상한 5 와 같은 50% 가림). 지금 Milky 가 더 높아도 상한으로 낮춰서 — spec §2.1a
export const MILKY_OPT_MAX = 10, MILKY_PEEK = [];   // 눈금 A(2026-11-20): 10 = 50% 가림 = 이전 상한 5 와 같은 차폐 · 그 위는 나타낼 수 없어 참고 계산 없음
// 후보 지도 길이 방향 3칸 평균(제자리, 칸 ≥ 40 일 때만) — 후보당 광자가 적어 칸마다 노이즈가 큼(노이즈를 불균일로 착각하면 개수가 늘어남). 유효 칸만
const two0 = (B) => typeof B.cand?.[0] === 'object';
export function smoothMapsS(maps, G) {
  if (!G || !(G.ns >= 40) || !G.valid) return maps;
  const { ns, nw, valid } = G;
  return maps.map((m) => {
    if (m.length !== ns * nw) return m;
    const c = m.slice();
    for (let i = 1; i < ns - 1; i++) for (let j = 0; j < nw; j++) { const k = i * nw + j, a = k - nw, b = k + nw; if (valid[k] && valid[a] && valid[b]) m[k] = (c[a] + c[k] + c[b]) / 3; }
    return m;
  });
}
// 폭 위치 고르기(2026-11-02, 순수) — 균일도가 부족한 방향으로만, 필요한 만큼만 옮김: 지금 위치가 이미 통과면 그대로 ·
// 목표 + 여유(후보 값은 광자가 적어 재계산에서 내려갈 수 있음)를 넘는 후보 중 가장 덜 옮긴 것 · 그런 후보가 없으면 최고값(노이즈 수준이면 덜 옮긴 쪽).
// 점수 = 폭 균일도(폭 판정 없으면 길이) — 폭 위치는 주로 폭 분포를 바꾸고 길이는 뒤의 개수·간격이 맞춤
export const LATERAL_MARGIN = 0.03;
// 폭 위치 2 단계(2026-11-03): 2 mm 로 훑고 최고 위치의 ±1 mm 만 더 비교 — 1 mm 전부 재는 시간의 절반 정도로 같은 간격
const FAR_MARGIN = 0.1, FAR_MS = 60000;
const SHARPEN_MAX = 3;   // ② 후보를 0.5% 로 재는 개수 상한 — 하나에 몇 분
export const lateralCoarse = (cs) => cs.filter((c) => c % 2 === 0);
export const lateralFine = (cs, pick) => cs.filter((c) => Math.abs(c - pick) === 1);
// 빛이 없는(어두운) 폭 쪽(순수, 2026-11-25 사용자) — 지도 폭 칸 왼쪽(−w) 평균 vs 오른쪽(+w) 평균. +1 = 오른쪽이 어두움 · −1 = 왼쪽 · 0 = 모름/노이즈 수준(≤ 2%)
// 지도 칸 j 의 폭 위치 = w0 + (j + ½)·cell, w0 = −nw·cell/2(관측면 중심 대칭) → j < nw/2 가 −w. 홀수면 가운데 칸은 뺌
export function darkSide(stats, tol = 0.02) {
  const m = stats?.map, ns = stats?.profile?.length ?? 0, nw = ns ? Math.round((m?.length ?? 0) / ns) : 0;
  if (!m || nw < 2 || nw * ns !== m.length) return 0;
  let l = 0, nl = 0, r = 0, nr = 0;
  for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) { const v = m[i * nw + j]; if (!(Number.isFinite(v) && v > 0)) continue; if (2 * j + 1 < nw) { l += v; nl++; } else if (2 * j + 1 > nw) { r += v; nr++; } }
  if (!nl || !nr) return 0;
  l /= nl; r /= nr; const mean = (l + r) / 2;
  return Math.abs(l - r) <= tol * mean ? 0 : r < l ? 1 : -1;
}
export function pickLateral(res, obs) {
  const wid = (x) => x.stats?.Uwid, sc = (x) => (wid(x) ?? x.stats?.Ulen ?? -Infinity), okR = (res ?? []).filter((x) => x.ok);
  if (!okR.length) return null;
  const need = (x) => (wid(x) != null ? obs.targetWid ?? -Infinity : obs.targetLen), least = (L) => L.reduce((a, x) => (Math.abs(x.cand.wCenter) < Math.abs(a.cand.wCenter) ? x : a)).cand.wCenter;
  const pass = okR.filter((x) => sc(x) >= need(x) + LATERAL_MARGIN);
  if (pass.length) return least(pass);
  const top = okR.reduce((a, x) => (sc(x) > sc(a) ? x : a));
  return least(okR.filter((x) => sc(x) >= sc(top) - SCORE_EPS));
}
// 정밀 재계산이 미달일 때 1열 개수를 하나씩 늘리는 한도 — 시간 · 나아짐이 이만큼도 없으면 두 번 만에 멈춤(폭 부족은 개수로 안 올라감)
export const LADDER_MS = 600000, LADDER_GAIN = 0.005;
// 개수 늘리기(2026-11-21, 2열 자동 검토용) — tryN(n) → 여유 | null(쓸 수 없는 개수). 간격을 넓혀(step·2·4…) 통과를 찾고, 통과하면 사이를 반씩 좁혀 가장 적은 통과 개수.
// 나아짐이 LADDER_GAIN 미만 두 번이면 멈춤. 반환 통과 개수 | null
export async function ladderUp(tryN, { from, cap, step = 1, base = -Infinity, inTime = () => true, cancelled = () => false }) {
  const up = (n) => Math.ceil(n / step) * step, down = (n) => Math.floor(n / step) * step;
  let lo = up(from) - step, n = up(from), hi = null, top = base, stall = 0, inc = step;
  while (n <= cap && stall < 2 && inTime() && !cancelled()) {
    const mg = await tryN(n);
    if (mg == null) { n += step; continue; }
    if (mg >= 0) { hi = n; break; }
    stall = mg - top < LADDER_GAIN ? stall + 1 : 0; top = Math.max(top, mg); lo = n;
    if (n >= down(cap)) break;
    inc *= 2; n = Math.min(down(cap), n + inc);
  }
  while (hi != null && hi - lo > step && inTime() && !cancelled()) {
    const mid = up(Math.floor((lo + hi) / 2));
    if (mid <= lo || mid >= hi) break;
    const mg = await tryN(mid);
    if (mg != null && mg >= 0) hi = mid; else lo = mid;
  }
  return hi;
}
// 빠른 검토(2026-11-15 사용자): 후보는 시간 한도(io.verify quick)로 짧게 재고, 오차(묶음 간 편차)로 '목표 달성 가능성' 을 봄.
// 가능성 30% 이상(값 + 0.524·오차 ≥ 목표)이면 후보로 남김. 정밀 값(stats.quick 없음)은 margin 과 같음 — 최종안·현재안은 정밀 재계산으로 판정
const CHANCE_Z = 0.5244;   // Φ(−0.5244) = 0.30
export function quickMargin(s, obs) {
  const up = (se) => (s.quick && se > 0 ? CHANCE_Z * se : 0);
  return Math.min(s.Ulen + up(s.seLen) - obs.targetLen, s.Uwid == null || obs.targetWid == null ? Infinity : s.Uwid + up(s.seWid) - obs.targetWid);
}
// 최종 판정이 목표 근처일 때 다시 잴 Milky(2026-11-21 사용자 1번) — 최종 Milky 탐색 행(같은 배치: ledsRef = 위치 단계 전 기준 Milky 는 다른 배치라 뺌) 중
// 지금(m)보다 높고 빠른 검토로 통과한 믿는 행의 최고(여유 최대 = 상세 검토 ★). 같으면 낮은 Milky(효율). 없으면 null
export function milkyRecheckPick(steps, m) {
  let b = null;
  for (const st of steps ?? []) if (st.stage === 'milky' && st.phase !== 'ledsRef') for (const r of st.rows ?? []) if (r.trusted && r.margin >= 0 && r.milky > m + 1e-9 && (!b || r.margin > b.margin || (r.margin === b.margin && r.milky < b.milky))) b = r;
  return b ? b.milky : null;
}
function clearTarget(v, obs) {
  const s = v.stats;
  if (!s || s.empty || s.preview || s.quick || v.sharpErr || s.lenFine || s.widFine ||
      !(s.relNoise <= (obs.targetNoise ?? 0.01))) return false;
  const clear = (u, target, se) => !(target > 0) || (Number.isFinite(u) &&
    u - target > Math.max(0.02, 2 * (se ?? s.relNoise)));
  return clear(s.Ulen, obs.targetLen, s.seLen) && clear(s.Uwid, obs.targetWid, s.seWid);
}

// 평면 원형 확산판용 후보. 기존 실장 자세와 지지면을 유지한다.
// 두 열에서 반 바퀴 떨어진 LED를 하나씩 켠다. 두 반원의 PSF를 분리해
// 반 피치 엇갈림 위상으로 합성한다. 첫 두 고조파는 개수 선별 전용이다.
// gain(k) = 관측면 한 바퀴에 k번 되풀이되는 무늬를 최종 화질 크기로 되돌리는 배율(없으면 1)
export function ringOverlap(profile,n,gain=null) {
  const L = profile.length;
  let dc = 0, c = 0, s = 0, c2 = 0, s2 = 0;
  for (let i=0; i<L; i++) {
    const q = profile[i];
    if (!(q>0)) continue;
    const a = (i+.5)/L, outer = a<.25 || a>.75;
    const t = 2*Math.PI*n*(outer ? a : a-.5) + (outer ? 0 : Math.PI);
    dc += q;
    c += q*Math.cos(t); s += q*Math.sin(t);
    c2 += q*Math.cos(2*t); s2 += q*Math.sin(2*t);
  }
  if (!dc) return 0;
  if (gain) { const a = gain(n), b = gain(2*n); c *= a; s *= a; c2 *= b; s2 *= b; }
  let lo = Infinity, hi = -Infinity;
  for (let j=0; j<64; j++) {
    const t = Math.PI*j/32;
    const z = dc + 2*(c*Math.cos(t)+s*Math.sin(t)+c2*Math.cos(2*t)+s2*Math.sin(2*t));
    lo = Math.min(lo,z); hi = Math.max(hi,z);
  }
  return Math.max(0,lo/hi);
}

export function ringCounts(plan, profile, target, gain=null) {
  const candidates = [];
  // 격자의 Nyquist 주파수를 넘는 2차항은 사용하지 않는다.
  for (let n=3; n<=Math.min(plan.base, Math.floor(profile.length/4)); n++) {
    const estimate = ringOverlap(profile,n,gain);
    if (estimate >= target) candidates.push({n,estimate});
  }
  return candidates;
}

// 관측면 안쪽과 바깥쪽의 면적 차이를 고려해 두 열의 LED 수를 따로 정한다.
export function ringPlan({ line, mounts, gapOptions, half, thick, minWall, maxCount, distance }) {
  if (line?.kind !== 'circle' || !line.closed || line.data?.surface === 'cylinder' || !(distance > 0)
    || !(Math.abs(line.frame.d[2]) > 0.99999) || !(mounts?.length >= 24) || !(thick > minWall + 0.3)) return null;
  const { width, length } = line, radius = length / (2 * Math.PI);
  const rad = w => { const [x, y] = line.fromSW(0, w); return Math.hypot(x - line.data.c[0], y - line.data.c[1]); };
  if (!line.data?.c || !(radius > width * 2) || !gapOptions?.length) return null;
  const pitch = length / mounts.length, sorted = mounts.map(m => m.s).sort((a,b) => a-b);
  if (mounts.some(({ w, mount }, i) => Math.abs(w) > 0.2 || Math.abs(mount.z - mounts[0].mount.z) > 0.2
    || mount.axis.reduce((t,v,j) => t + v * line.frame.d[j], 0) < 0.999
    || Math.abs((sorted[i+1] ?? sorted[0] + length) - sorted[i] - pitch) > 0.05 * pitch)) return null;
  const g = Math.max(...gapOptions.filter(w => w > half + 0.15 && w <= width * 0.29 && gapOptions.includes(-w)));
  if (!(g >= width * 0.20)) return null;
  const outer = rad(-g) > rad(g) ? -g : g;
  const base = Math.min(maxCount, Math.ceil(length / Math.max(distance * 1.05, 3.5 * half)));
  const layouts = [];
  for (const n of new Set([base, Math.ceil(base * 0.9)])) {
    const diff = Math.round(n * width * 0.4 / radius);
    const counts = [n + diff, n - diff], positions = [];
    for (let j = 0; j < 2; j++) {
      const w = j ? -outer : outer, count = counts[j];
      // 회전이 없는 사각 LED의 대각선까지 확보한다.
      if (count > maxCount || count < 3 || 2 * rad(w) * Math.sin(Math.PI / count) < 2 * Math.SQRT2 * half + 0.2) return null;
      for (let i = 0; i < count; i++) positions.push({ s: length * i / count, w });
    }
    layouts.push({ count:n, pitch:0, rows:2, rowGap:g, positions, stepVirt:true, rowCounts:counts,
      layoutText:`바깥 ${counts[0]}개 · 안쪽 ${counts[1]}개 · 간격 ${2*g} mm` });
  }
  // 두께 제어점은 중심에서 양쪽 가장자리까지. 보간 오버슈트와 최소 살두께 여유를 남긴다.
  const cut = Math.min(thick * 0.58, (thick - minWall) * 0.84);
  const rise = Math.min(thick, (distance - thick) * 0.67);
  if (!(rise > 0.1)) return null;
  const shape = kW => ({ dt:0, h:0, R:4, kW:kW.map(x => Math.round(x * 1000) / 1000) });
  // 바깥 열의 낮은 선밀도를 보완한다. 실제 LED 몸체 검사는 별도로 거친다.
  const offset = Math.round(100*Math.min(g*0.05, .74*g*g/radius))/100;
  const gap = g-offset; // 바깥 열을 지지면 한계 안에 두고 안쪽만 중심 방향으로 보정
  // 총수 2n은 유지하며 두 열의 반경과 수량 배분을 각각 지정한다.
  const split = (n, outShift=0, inShift=0, transfer=0) => {
    const arms = [g+outShift, gap-offset+inShift], counts = [n+transfer,n-transfer];
    if (arms.some((a,j)=>a < width*.20-(j ? 2*offset : 0) || a > width*.33 || a <= half+.15)) return null;
    const positions = [];
    for (let j=0; j<2; j++) {
      const w = Math.sign(outer)*(j ? -arms[j] : arms[j]), m = counts[j];
      if (!Number.isInteger(m) || m<3 || m>maxCount || 2*rad(w)*Math.sin(Math.PI/m) < 2*Math.SQRT2*half+.2) return null;
      for (let i=0; i<m; i++) positions.push({s:length*(i+j/2)/m,w});
    }
    const rowGap = (arms[0]+arms[1])/2;
    return { count:n, pitch:0, rows:2, rowGap, positions, stepVirt:true, rowCounts:counts,
      layoutText:'외측 '+counts[0]+' · 내측 '+counts[1]+' · 열 간격 '+(2*rowGap).toFixed(2)+' mm' };
  };
  const stagger = (n,shift=0) => split(n,shift,shift);
  // 폭의 양쪽에 같은 단면을 회전시킨 연속 리브. 개별 LED 포켓은 만들지 않는다.
  // PSF 중심과 LED 열 사이의 차이를 반영해 둥근 윗부분의 양쪽 폭을 조절한다.
  const rounded = peak => {
    const shift = Math.min(.07,Math.max(-.07,(peak-g)/width));
    return shape([0,0,0,(.4-shift)*rise,1.06*rise,(.32+shift)*rise,-cut,-cut,-cut]);
  };
  // LED 열을 옮기면 입광면의 연속 리브도 같은 거리만큼 이동한다.
  // 각 배치는 지지면·간섭 검사, 각 단면은 기존 살두께 검사를 별도로 통과해야 한다.
  function offsets(n, reference) {
    const pairs = [];
    for (const shift of [-0.5, 0.5, 1]) {
      const layout = stagger(n, shift);
      if (!layout) continue;
      const k = reference.kW, dx = shift * (k.length - 1) * 2 / width;
      const moved = k.map((_, i) => {
        const x = Math.max(0, Math.min(k.length - 1, i - dx)), a = Math.floor(x);
        return k[a] + (x - a) * (k[Math.min(a+1,k.length-1)] - k[a]);
      });
      pairs.push({ layout, shift, shapes: [reference, shape(moved)] });
    }
    return pairs;
  }
  // 고화질 면적당 광량을 중심~테두리의 9개 구간으로 접는다.
  // 단면은 양쪽 대칭으로 유지하고 안팎의 비대칭은 LED 배치로 보완한다.
  function feedback(row) {
    const G=row.grid, map=row.stats?.map, k=row.cand?.kW;
    if (!G || map?.length!==G.valid.length || ![9,17].includes(k?.length)) return null;
    const flux=Array(9).fill(0), area=Array(9).fill(0), side=[0,0], weight=[0,0];
    for (let i=0;i<map.length;i++) {
      if (!G.valid[i] || !(G.area[i]>0) || !Number.isFinite(map[i])) continue;
      const w=G.w0+(i%G.nw+.5)*G.cell, j=Math.min(8,Math.round(Math.abs(w)*16/width));
      const q=w*outer>0 ? 0 : 1, f=map[i]*G.area[i];
      flux[j]+=f; area[j]+=G.area[i]; side[q]+=f; weight[q]+=G.area[i];
    }
    const mean=(side[0]+side[1])/(weight[0]+weight[1]);
    if (!(mean>0) || !weight.every(x=>x>0)) return null;
    const err=flux.map((f,i)=>area[i]>0 ? f/area[i]/mean-1 : 0);
    const delta=err.map((v,i)=>Math.max(-.18,Math.min(.18,((err[i-1]??v)+2*v+(err[i+1]??v))/4))*thick);
    // 산란과 굴절의 영향은 반대일 수 있어 두 방향 모두 실제 추적으로 비교한다.
    const profiles=k.length===17 ? [] : [1,-1].map(sign=>shape(k.map((v,i)=>Math.min(1.06*rise,Math.max(-cut,v+sign*delta[i])))));
    const imbalance=(side[1]/weight[1]-side[0]/weight[0])/mean;
    const transfer=Math.sign(imbalance || 1)*Math.min(2,Math.max(1,Math.round(Math.abs(imbalance)*10)));
    return {profiles, imbalance, transfer, err};
  }
  // 최종 확산도에서 리브 각 부위의 두께를 바꿔 실제 광량 응답을 잰다.
  // 길이 방향으로 일정한 단면만 사용한다. 양의 높이는 LED 쪽으로 돌출한다.
  function probes(k) {
    const step=Math.min(.4,thick*.16);
    const modes=[
      [-1,-1,-.6,0,0,0,0,0,0], [0,.3,1,.3,0,0,0,0,0],
      [0,0,0,1,0,0,0,0,0], [0,0,0,0,-1,0,0,0,0],
      [0,0,0,0,0,1,0,0,0], [0,0,0,0,0,0,1,.3,0],
      [0,0,0,0,0,0,0,.7,1]
    ];
    return modes.map(m=>shape(k.map((v,j)=>Math.max(-cut,Math.min(1.06*rise,v+m[j]*step)))));
  }
  function edgeRamps(k) {
    // 바깥 4분의 1만 절반 간격으로 세분한다. 단순 테이퍼와 원주 방향 리브만 쓴다.
    const h=Math.min(.8,thick*.32);
    const base=Array.from({length:17},(_,i)=>curveAt(k,i/16));
    const floor=-(thick-minWall)*.91;
    return [[0,0,.35,1,1.6],[0,0,0,.4,1.8],[.15,.6,1,.45,-.2],
            [0,0,0,-.12,-.25],[0,.2,.8,1.5,.15],[0,.3,.75,.35,1.4]]
      .map(r=>shape(base.map((v,i)=>i<12?v:Math.min(1.06*rise,Math.max(floor,v+h*r[i-12])))));
  }
  function fit(k, error, samples) {
    // 좌표별 최소제곱으로 목표 단면을 예측한다. 근사 모델은 후보 생성에만 쓴다.
    const modes=samples.map(({cand,err})=>({
      delta:k.map((v,i)=>cand.kW[i]-v), response:error.map((v,i)=>err[i]-v), x:0
    }));
    const residual=error.slice();
    for (let pass=0;pass<12;pass++) for (const m of modes) {
      let dot=0, norm=0;
      for(let j=0;j<9;j++) {
        dot+=residual[j]*m.response[j];
        norm+=m.response[j]**2;
      }
      const x=Math.max(-1.5,Math.min(1.5,(norm*m.x-dot)/(norm+.0025)));
      for(let j=0;j<9;j++) residual[j]+=(x-m.x)*m.response[j];
      m.x=x;
    }
    return [.65,1,1.35].map(scale=>shape(k.map((v,j)=>{
      const move=modes.reduce((s,m)=>s+m.x*m.delta[j],0);
      return Math.max(-cut,Math.min(1.06*rise,v+scale*move));
    })));
  }
  return { layouts, thick, base, stagger, split, feedback, probes, fit, edgeRamps, rounded, offsets, shapes: [
    rounded(g),
    shape([0,0,0,0.4*rise,1.06*rise,0.32*rise,-cut,-cut,-0.84*cut]),
    // 연속 단면만 사용. 중심부 두께, 리브 어깨와 테두리 살두께를 독립적으로 조절한다.
    ...[
      [-.35,-.25,0,.42,1.06,.32,-1],
      [.32,.24,.12,.42,1.06,.32,-1],
      [0,0,.08,.65,1.06,.52,-.85],
      [0,0,0,.25,.90,.15,-.80],
      [0,0,0,.55,1.06,.18,-1],
      [0,0,0,.25,1.06,.48,-1],
      [0,0,0,.40,1.06,.32,-.60],
    ].map(([a,b,c,l,p,r,e]) => shape([a*cut,b*cut,c*rise,l*rise,p*rise,r*rise,e*cut,e*cut,e*cut])),
  ] };
}

export async function runAutoDesign(cfg, io) {
  const { obs } = cfg, stages = cfg.partial ? {} : { ...cfg.stages }, milkyOn = !!stages.milky, steps = [], sCap = Math.min(cfg.milkyMax ?? MILKY_OPT_MAX, MILKY_OPT_MAX);   // partial = 중지 때 받은 안 — 항목은 다시 안 돌리고 최종 판정만(2026-11-12)
  let d = { ...cfg.current }, feasible = true, reason = '', hint = null, peek = null, shapeNote = null, ledAlts = null, ledMore = null, ledLimit = null, milkyFound = false, ledRows = 1, lateralLayout = null, ledTwoRow = null, ledMore2 = null;
  const stop = () => io.cancelled?.();
  const withChance = (v) => (v?.stats?.quick ? { ...v, chance: passChance(v.stats, obs) } : v), qv = async (e) => withChance(await io.verify(e, { quick: true }));
  if (stop()) return { cancelled: true };
  const clock = io.now ?? Date.now;   // 일시정지한 시간은 빼고 잼
  io.progress?.('current', 0, cfg.currentVerified ? '현재안 계산' : '현재 설계 다시 계산 — 후보와 같은 조건(최적화 격자)으로 비교');   // 이유를 보여 줌(2026-11-12 평가: 왜 다시 재는지 모름) · 비교표 '현재' 열 — 최종안과 같은 추정기(io.verify). 수렴한 점진 결과가 있으면 재사용
  // 지금 Milky 가 상한(5)보다 높으면 '현재' 열은 그 값 그대로(비교용 — 계산마다 시간 한도), 최적화는 상한으로 낮춰서 — 결과에 표시(milkyLowered).
  // Milky 를 체크하지 않아도 같음(2026-11-12 사용자: Milky 5 초과는 투과율이 50% 넘게 떨어져 현실적으로 적용 어려움 — 11-09 의 '체크 해제 = 그대로 고정' 을 되돌림)
  const lowered = cfg.current?.milky > sCap ? { from: cfg.current.milky, to: sCap, rough: !cfg.currentVerified } : null;
  const useCavity = cfg.cavity && cfg.screenGrid && stages.leds && stages.shape && stages.milky && !cfg.fixedCount && !obs.targetLum;
  // 링은 비교안도 화면 격자에서 시작해 추정 광선을 최종 검증에 재사용한다.
  let currentVerified = useCavity
    ? (cfg.currentScreen ?? await io.verify(cfg.current, { estimate:true, screen:true }))
    : cfg.currentVerified ?? await (lowered ? io.verify(d, { maxMs: FAR_MS, rough: true }) : qv(d));
  if (stop()) return { cancelled: true };
  if (lowered) d = { ...d, milky: sCap };
  // 판정 노이즈까지 이어서 계산(sharpNoise: 목표 바로 아래 0.5% · 겨우 통과 = 판정 오차 ±1.0%p 까지 3분 한도, 2026-11-17) — 그 뒤 목표 바로 아래로 내려오면 0.5% 까지 한 번 더
  const fmtNoise = (x) => `${(x * 100).toFixed(1)}%`, fmtSe = (x) => `±${(x * 100).toFixed(1)}%p`;
  const seNow = (s) => Math.max(s.seLen ?? 0, s.seWid ?? 0);
  // early(2026-12-26 사용자) = 중간 후보: 오차를 감안해도 미달이 분명하면 재계산을 하지 않거나 도중에 멈춤(cut) — 최종안이 되면 finish 로 끝까지 계산
  const sharpTo = async (r, run, extra, early = false) => {
    let passDone = false;
    for (let k = 0; k < 2 && !stop(); k++) {
      const pass = !nearTarget(r.stats, obs), t = sharpNoise(r.stats, obs);
      if (t == null || !(r.stats.relNoise > t * 1.1) || (pass && passDone)) break;
      if (early && clearMiss(r.stats, obs)) return { ...r, cut: true };
      io.progress?.('verify', 0.5, pass ? `겨우 통과 — 판정 오차 ${fmtSe(PASS_SE)} 까지 다시 계산(최대 3분)` : `목표 근처 — 노이즈 ${fmtNoise(t)} 까지 다시 계산(최대 5분)`);
      // 더 정밀하게 다시 재다 실패하면(Worker 응답 없음 등) 최적화 전체를 버리지 않고 앞 값으로 판정 + 이유(2026-11-17 — 30분 결과가 사라졌음). 중지는 그대로 멈춤
      try { r = await run({ noise: t, from: r, ...extra, ...(early ? { stopMiss: true } : {}), maxMs: pass ? PASS_MS : JUDGE_MS }); } catch (e) { if (stop() || /중지/.test(e?.message ?? '')) throw e; return { ...r, sharpErr: `노이즈 ${fmtNoise(t)} 재계산 실패(${e?.message ?? e}) — 노이즈 ${fmtNoise(r.stats.relNoise)} 값으로 판정` }; }
      if (early && (r.missed || (r.stats.relNoise > t * 1.1 && clearMiss(r.stats, obs)))) return { ...r, cut: true };
      if (pass) {
        passDone = true;
        if (r.stats.relNoise > t * 1.1 && sharpNoise(r.stats, obs) != null && !nearTarget(r.stats, obs)) return { ...r, sharpErr: `3분 안에 판정 오차 ${fmtSe(PASS_SE)} 에 못 닿음 — 오차 ${fmtSe(seNow(r.stats))} 값으로 판정(목표 근처)` };
      } else if (r.stats.relNoise > t * 1.1) return { ...r, sharpErr: `5분 안에 노이즈 ${fmtNoise(t)} 에 못 닿음 — 노이즈 ${fmtNoise(r.stats.relNoise)} 값으로 판정` };
    }
    return r;
  };
  // 최종 판정 = 화면 화질 격자(2026-11-03) — 최적화 격자(저화질)에서 통과해도 화면에서 미달로 나오지 않게, 화면과 같은 규칙(목표 노이즈, 목표 근처면 0.5%)으로 잼
  // skip(첫 고화질 값) → 재계산 없이 그 값으로 둠: 'stall' = LED 를 늘려도 폭이 안 오른 후보 · 'short' = 폭만 많이 모자라 바로 Milky 를 올릴 후보. 최종안이 되면 finish 로 끝까지 계산
  // 폭만 2%p 이상 모자람(2026-12-26 사용자) — 스크린바 실측 77.6 → 77.6 · 77.1 → 79.4 · 76.4 → 79.1 · 78.0 → 79.9%: 0.5% 까지 재도 통과한 적이 없음
  const widthShort = (s) => !ring && stages.milky && obs.targetWid > 0 && s.Ulen >= obs.targetLen && Number.isFinite(s.Uwid) && s.Uwid <= obs.targetWid - WIDTH_SKIP + 1e-9;
  const judge = async (e, v, { early = false, skip = null } = {}) => {
    if (!cfg.screenGrid) return sharpen(e, v, early);
    if (v.sharp || stop()) return v;
    io.progress?.('verify', 0.5, '최종 화질로 판정(몇 분 걸림)');
    // 목표에서 먼 안(LED 많은 현재안은 효율이 낮아 1% 까지 10 분도 모자람)은 판정이 안 바뀌니 시간 한도까지만
    const tn = obs.targetNoise ?? 0.01, far = quickMargin(v.stats, obs) < -FAR_MARGIN;
    let r = await io.verify(e, { noise: tn, from: v, screen: true, ...(far ? { maxMs: FAR_MS } : {}) });
    // 광자 수를 짧은 추정으로 정했으면 목표 노이즈에 못 닿을 수 있음 — 같은 계산에 이어서 목표까지(판정 규칙 그대로, 2026-11-12)
    if (!far && r.stats.relNoise > tn * 1.1 && !stop()) r = await io.verify(e, { noise: tn, from: r, screen: true });
    const first = r.stats;   // 재계산 전 값 — 후보끼리 같은 노이즈로 비교
    const why = stop() ? null : skip?.(first);
    if (why) return { ...r, first, sharp: true, cut: true, stalled: why === 'stall', short: why === 'short' };
    r = await sharpTo(r, (o) => io.verify(e, o), { screen: true }, early);
    return { ...r, first, sharp: true };
  };
  // 도중에 멈춘 후보가 최종안이 되면 남은 계산을 이어서 끝냄 — 최종 판정 기준은 그대로
  const finish = async (e, v) => (!v.cut || stop() ? v : { ...await sharpTo({ ...v, cut: false }, (o) => io.verify(e, o), cfg.screenGrid ? { screen: true } : {}), sharp: true, stalled: false, short: false });
  if(useCavity){
    const cavityJudge=async (e,{reducing,predicted})=>{
      const initial=await io.verify(e,{estimate:true,screen:true});
      // 폭 예측만으로 탈락시키지 않는다. 이미 통과안이 있을 때만 광선 통계로 조기 중단한다.
      if(reducing && predicted<obs.targetWid && !initial.stats.empty && clearMiss(initial.stats,obs))
        return {...initial,cut:true};
      return judge(e,initial,{early:reducing});
    };
    const found=await searchCavity({...cfg,milkyMax:sCap},{...io,cavityJudge},currentVerified,stop);
    if(found?.cancelled || stop())return {cancelled:true};
    if(found){
      found.current=cfg.currentScreen ?? await judge(cfg.current,currentVerified);
      if(stop())return {cancelled:true};
      if(found.feasible || quickMargin(found.verified.stats,obs)>quickMargin(found.current.stats,obs)+SCORE_EPS)return found;
      return {...found,unchanged:true,best:cfg.current,verified:found.current,feasible:false,reason:'기존 설계보다 개선된 링 구조 없음'};
    }
  }
  const hasFin = 'finish' in d, fin0 = d.finish;   // ④ 전에 되돌릴 현재 케이스 면
  if (cfg.partial) d = { ...cfg.partial };
  // 중지 때 돌려줄 안 = 끝난 항목까지 반영(2026-11-12 평가 9). 기준 Milky·기준 케이스 면은 위치 계산용이라 그 항목이 끝나기 전에는 지금 값으로
  const m0 = d.milky, done = []; let kept = null;
  const keep = (k) => { if (!done.includes(k)) done.push(k); kept = { ...d }; if (!done.includes('milky')) kept.milky = m0; if (!done.includes('housing')) { if (hasFin) kept.finish = fin0; else delete kept.finish; } io.kept?.({ d: kept, done: [...done], currentVerified }); };   // 중지는 계산이 예외로 끝나므로 알림으로도
  const halt = () => ({ cancelled: true, ...(kept ? { partial: { d: kept, done: [...done], currentVerified } } : {}) });
  // 원형·등간격·정면 입광인 단일 열에만 적용한다. 조립 불가 시 기존 탐색을 사용한다.
  let ring = null, ringBaseline = null;
  if (stages.leds && stages.milky && stages.shape && cfg.ring && io.clash && io.ringProbe) {
    const trials = [];
    let layouts = cfg.ring.layouts, psfShape = null;
    if (io.ringPsf) {
      const plan = cfg.ring;
      const seed = plan.stagger(plan.base % 2 ? plan.base : plan.base-1);
      io.progress?.('leds', .04, '안팎 LED의 광분포(PSF)로 최소 수량 예측');
      const psf = seed && await io.ringPsf({...d,...seed,milky:Math.min(sCap,Math.max(m0,15.625/plan.thick))});
      if (stop()) return halt();
      if (psf) {
        const ranked = ringCounts(plan,psf.profile,obs.targetLen,psf.gain);
        if (ranked.length) {
          const small = ranked.slice(0,6).map(x=>plan.stagger(x.n)).filter(Boolean);
          if (small.length) {
            layouts = [...small,...layouts];
            psfShape = plan.rounded(psf.peak);
            steps.push({stage:'ringPsf', peak:psf.peak, candidates:ranked});
          }
        }
      }
    }
    for (const layout of layouts) {
      if (stop()) return halt();
      const design = { ...d, ...layout };
      io.progress?.('leds', 0.15 + trials.length * 0.4, '원형 2열 배치 검토 · ' + layout.layoutText);
      if (await io.clash(design)) continue;
      const row = await io.ringProbe(design);
      if (row.ok) { trials.push({ ...row, design }); break; } // 예측 피치가 불가능할 때만 성긴 배치로 재시도
    }
    if (stop()) return halt();
    if (trials.length) {
      ring = psfShape ? {...cfg.ring, shapes:[psfShape,...cfg.ring.shapes.slice(1)]} : cfg.ring;
      const pick = trials[0];
      d = pick.design;
      steps.push({ stage: 'leds', ...d, stats:pick.stats }, { stage: 'ledsTwoRow', tried:trials });
      feasible = false; // 후보 광선으로 통과 처리하지 않음
    }
  }
  if (stages.leds && !ring) {   // ② — 지금 Milky 에서 위치·개수를 정함(2026-12-15 사용자: Milky 는 가장 나중 — 예전에는 균일도 최고점의 높은 Milky 를 전제로 개수를 정했음) · ④ 는 케이스 최고 등급에서
    const ref = stages.housing && cfg.finishCands?.length;
    if (stages.housing && cfg.finishCands?.length) {
      const top = cfg.finishCands.reduce((a, f) => (gradeOf(f) > gradeOf(a) ? f : a));
      d = { ...d, finish: top.current ? (cfg.current?.finish ?? null) : { part: cfg.housingPart ?? top.part, kind: top.kind, ...(top.R != null ? { R: top.R } : {}), ...(top.coating ? { coating: top.coating } : {}) } };
    }
    if (ref) steps.push({ stage: 'ledsRef', milky: null, finish: d.finish ?? null });
    // LED 전체 폭 방향 이동(2026-10-30) — cfg.lateral = 이동량 후보(mm, 기준 LED 대비 · 앱이 PCB 위·간섭 없음만 넘김). 지금 배치를 그대로 옮겨 빠르게 비교 →
    // 최고 점수(SCORE_EPS 안이면 덜 옮긴 쪽) 를 중심으로 아래 배치 탐색. 관측면이 광원에서 비켜 있으면(꺾인 확산판) 이것이 가장 큰 효과
    const side = darkSide(currentVerified?.stats), latC = side ? (cfg.lateral ?? []).filter((c) => c * side >= 0) : cfg.lateral;   // 빛이 없는 쪽으로만 옮김(2026-11-25 사용자) · 모르면 양쪽
    if (latC?.length > 1 && io.evalLateral) {
      io.progress?.('leds', 0, `LED 폭 위치 후보 ${latC.length}개 비교${side ? ` — 어두운 ${side > 0 ? '+' : '−'}폭 쪽` : ''}`);
      const res0 = await io.evalLateral(d, lateralCoarse(latC));
      if (stop()) return halt();
      const pick0 = pickLateral(res0, obs), fine = pick0 == null ? [] : lateralFine(latC, pick0), res = fine.length ? [...res0, ...await io.evalLateral(d, fine)] : res0;
      if (stop()) return halt();
      const pick = pickLateral(res, obs);
      steps.push({ stage: 'ledsLateral', pick, results: (res ?? []).map((x) => ({ wCenter: x.cand.wCenter, ok: x.ok, Ulen: x.stats?.Ulen ?? null, Uwid: x.stats?.Uwid ?? null, eff: x.eff })) });
      if (pick != null) { d = { ...d, wCenter: pick }; lateralLayout = res.find((x) => x.ok && x.cand.wCenter === pick)?.cand.layout ?? null; }
    }
    io.progress?.('leds', 0, 'LED 후보 위치 추적');
    const B = await io.basis(d);
    if (B.maps && two0(B)) smoothMapsS(B.maps, cfg.G);   // 후보 지도의 칸 노이즈를 줄임 — 배치 비교는 칸 하나가 아니라 곡선 모양이 중요
    if (stop()) return halt();
    // 후보가 {s, w} 면 (s, w) 격자 — 열 수·열 간격까지(searchLeds2, nMax = 총수 상한), 숫자면 1열(기존)
    const two = typeof B.cand[0] === 'object', a = { G: cfg.G, obs, line: cfg.line, cand: B.cand, maps: B.maps, pitchRange: cfg.pitchRange ?? null, nMax: two ? cfg.nMax * Math.max(1, ...(cfg.rowsOptions ?? [1, 2])) : cfg.nMax, emitted: B.emitted, ...(B.minGap ? { minGap: B.minGap } : {}) };   // minGap = 이웃 LED 몸체가 겹치지 않는 최소 피치
    // (s, w) 격자 = 배치 Solver(같은 피치+끝 여백 → 끝 압축 → 자유 위치, spec 2026-10-20 led-layout-solver) · 숫자 격자 = 1열 기존 탐색
    // 균일한 구조 = 균일한 피치(2026-11-02, 설계자 원칙) — 끝 압축·자유 배치는 노이즈 낀 후보 지도에 맞춰 간격을 제멋대로 바꿈(실측: 안쪽 불균일 4.3% vs 등간격 2.8%). cfg.uniformPitch = false 일 때만 비균등
    const solved = two ? await solveLayoutAsync({ ...a, fixedCount: cfg.fixedCount, uniformOnly: cfg.uniformPitch !== false, wCenter: d.wCenter ?? 0, rowsOptions: cfg.rowsOptions ?? [1, 2], gaps: cfg.rowsOptions && !cfg.rowsOptions.includes(2) ? [] : B.gaps ?? [],   // rowsOptions [1] = 1열만(재료비)
       sMargin: B.sMargin ?? 0, timeBudget: cfg.layoutBudget ?? 20000, safety: cfg.layoutSafety ?? 0.02 }, { tick: pacer(), cancelled: stop }) : searchLeds({ ...a, spare: 1 });
    if (!solved) return halt();
    const { atCount, limit, twoRow: tw2 = null, ...r } = solved;
    steps.push({ stage: 'leds', ...r });
    if (two) io.trace?.('leds', [r, ...(r.alts ?? [])].filter((e) => e.positions?.length).map((e, i) => ({ label: `${i ? '대안 ' : ''}${layoutText(e)}`, Ulen: e.stats?.Ulen, Uwid: e.stats?.Uwid, ok: true, est: true })));   // est = 배치 추정(실제 계산 아님)   // 대시보드: 배치 Solver 최선안·대안(기저 추정)
    const lay = (e) => two
      ? { count: e.n, pitch: e.pitch, rows: e.rows, rowGap: e.rowGap, positions: e.positions?.length ? e.positions : null, layoutKind: e.kind, layoutText: e.positions?.length ? layoutText(e) : null }
      : { count: e.n, pitch: e.pitch, rows: 1, rowGap: 0, positions: null, layoutKind: null, layoutText: null };
    // 먼 미달이면 LED 를 줄이지 않음(2026-11-11) — 모든 배치 추정이 0 근처면(링 ±30°) '차이가 작으면 적은 개수' 규칙이 1개를 골라, 뒤의 Milky 탐색까지 그 1개 기준으로 돌고 전부 버려졌음
    const keepCount = (cfg.fixedCount && !r.positions?.length) || !r.feasible && !!r.stats && r.stats.Ulen - obs.targetLen < -FAR_MARGIN && totalLeds(lay(r)) < totalLeds(cfg.current);
    d = !keepCount ? { ...d, ...lay(r), stepVirt: !!cfg.stepMode } : lateralLayout ? { ...d, ...lateralLayout, stepVirt: !!cfg.stepMode } : d;
    ledAlts = keepCount ? [] : (two ? r.alts ?? [] : ledAlternatives(r, false)).map(lay);   // cfg.stepMode = LED STEP(② 는 기준 LED 복사 배치를 점수 매김)
    if (lateralLayout && !keepCount) ledAlts = [lateralLayout, ...ledAlts.filter((x) => JSON.stringify(x.positions) !== JSON.stringify(lateralLayout.positions))];   // 폭 이동만으로 통과한 현재 배치를 후속 Solver가 덮지 않게 정밀 재확인 후보로 보존
    ledLimit = limit ?? null;
    // 2열 대안(2026-11-16) — 폭이 어떤 배치로도 미달일 때 계산해 둔 2열 최선안. 최종 판정에서도 폭이 미달이고 최종안이 1열이면 결과에 실어 제안(자동으로 바꾸지 않음)
    if (two && tw2?.positions?.length) ledTwoRow = { layout: { ...lay(tw2), stepVirt: !!cfg.stepMode }, est: { Ulen: tw2.stats.Ulen, Uwid: tw2.stats.Uwid }, base: { Ulen: r.stats?.Ulen ?? null, Uwid: r.stats?.Uwid ?? null }, lenOk: !!tw2.lenOk };
    // 개수 늘리기·줄이기 = 고른 안과 같은 열 수·열 간격(n = 총수, 열 수의 배수만)
    ledRows = two ? r.rows ?? 1 : 1;
    if (!cfg.fixedCount && atCount) { const g0 = r.rowGap ?? 0; const st0 = !!r.stagger; ledMore = (n) => { if (n % ledRows) return null; const e = atCount(n / ledRows, ledRows, g0, st0); return e?.positions?.length ? lay(e) : null; }; }
    if (!cfg.fixedCount && atCount && ledTwoRow) { const g2 = ledTwoRow.layout.rowGap ?? 0; const st2 = !!tw2.stagger; ledMore2 = (n) => { if (n % 2) return null; const e = atCount(n / 2, 2, g2, st2); return e?.positions?.length ? lay(e) : null; }; }   // 2열 자동 검토의 개수 늘리기(2026-11-21 사용자 2번)
    if (!r.feasible) { feasible = false; reason = keepCount ? `배치를 바꿔도 목표에서 멀어 LED ${totalLeds(cfg.current)}개를 유지 — Milky·형상으로 보완하세요` : r.reason; }
    // 폭 미달이면 위치/개수 단계에서 먼저 2열 검토(2026-11-21 사용자) — 1열 최선안을 빠르게 재서 폭이 목표 미달이면 2열 배치를 재고, 길이가 미달이면 2열 그대로 LED 를 늘림.
    // 2열이 더 나으면 2열로 이어서 다음 단계(높이·Milky)를 한 번만(끝에 2열만 따로 Milky 를 다시 찾던 것 = 시간 두 배·Milky 칸에 섞임 → 없앰). 1열 안은 지난 후보 표 대안
    let rowsBest = null, twoDone = false, rowsClash = null;   // rowsClash = 부품과 겹친 열 수(2026-11-25 사용자: 열 검토에 간섭검사) — 그보다 많은 열(더 바깥)은 안 봄
    const clashOf = async (e) => { if (!io.clash) return false; try { return (await io.clash(e)) > 0; } catch { return true; } };   // 열 검토에서 잰 지금 안(빠른 검토) — N열 검토가 이어서 씀 · twoDone = 2열 검토를 이미 함
    if (ledMore2 && obs.targetWid > 0 && !keepCount && !stop()) {
      const lenM = (s) => quickMargin({ ...s, Uwid: null }, obs), lab = (e) => e.layoutText ?? `LED ${totalLeds(e)}개`;
      const ut = (s) => `길이 균일도 ${fmtJudge(s.Ulen, obs.targetLen)}${s.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(s.Uwid, obs.targetWid)}`}`;
      io.progress?.('leds', 0.9, '1열 최선안 빠른 검토(폭 확인)');
      const one = { design: d, verified: await qv(d) };
      if (stop()) return halt();
      if (one.verified.stats.Uwid != null && one.verified.stats.Uwid < obs.targetWid) {
        io.progress?.('leds', 0.92, '폭 미달 — 2열 배치 검토');
        const e0 = { ...d, ...ledTwoRow.layout };
        if (await clashOf(e0)) { rowsClash = 2; twoDone = true; rowsBest = one; steps.push({ stage: 'ledsTwoRow', one, tried: [], pick: null, chosen: false, clash: '2열 = LED 몸체가 부품과 겹침' }); }
        else {
        const tried2 = [{ design: e0, verified: await qv(e0) }];
        if (stop()) return halt();
        if (lenM(tried2[0].verified.stats) < 0) {   // 2열에서 길이 미달 → 2열 그대로 LED 늘림(사용자)
          const t0 = clock();
          await ladderUp(async (n) => {
            const L = ledMore2(n);
            if (!L) return null;
            if (io.clash) { try { if (await io.clash({ ...e0, ...L }) > 0) return null; } catch { return null; } }
            io.progress?.('leds', 0.95, `2열 길이 미달 — LED ${n}개로 늘려 재확인`);
            const t = { design: { ...e0, ...L }, verified: await qv({ ...e0, ...L }) };
            tried2.push(t);
            return lenM(t.verified.stats);
          }, { from: totalLeds(e0) + 2, cap: 2 * (cfg.nMax ?? 0), step: 2, base: lenM(tried2[0].verified.stats), inTime: () => clock() - t0 < (cfg.ladderMs ?? LADDER_MS), cancelled: stop });
          if (stop()) return halt();
        }
        const P = tried2.filter((t) => lenM(t.verified.stats) >= 0);
        const two2 = P.length ? P.reduce((a, b) => (totalLeds(b.design) < totalLeds(a.design) ? b : a)) : tried2.reduce((a, b) => (lenM(b.verified.stats) > lenM(a.verified.stats) ? b : a));
        const chosen = quickMargin(two2.verified.stats, obs) > quickMargin(one.verified.stats, obs) + SCORE_EPS;
        // 위치/개수 카드에 한 묶음으로(기준 줄 = 지금 Milky)
        io.trace?.('leds', [one, ...tried2].map((t) => ({ label: lab(t.design), Ulen: t.verified.stats.Ulen, Uwid: t.verified.stats.Uwid ?? null, ok: !t.verified.stats.empty, eff: t.verified.eff, base: `폭 미달 — 2열 검토 (Milky ${fmtMilky(d.milky ?? 0)})` })));
        steps.push({ stage: 'ledsTwoRow', one, tried: tried2, pick: two2, chosen });
        rowsBest = chosen ? two2 : one; twoDone = true;
        if (chosen) {
          d = two2.design; ledRows = 2; ledMore = ledMore2; ledAlts = []; ledLimit = null; ledTwoRow = null;
          const okQ = quickMargin(two2.verified.stats, obs) >= 0;
          feasible = okQ; reason = okQ ? '' : `2열 ${lab(d)} 에서도 목표 미달 — ${ut(two2.verified.stats)}`;
        }
        }
      }
    }
    // N열(2026-11-25 사용자) — 폭이 아직 미달이면 2열에서 멈추지 않고 3열·4열…(cfg.rowsMax 까지) 계속. 열 수마다 길이가 모자라면 그 열 수 그대로 LED 를 늘림.
    // 열 간격은 앱이 정함(LED 몸체가 겹치지 않고 폭 안 · 없으면 gaps = [] → 더 못 넣음 = 멈춤). 더 나은 안만 받아들이고, 폭이 통과하면 멈춤
    // 먼 미달로 개수를 유지(keepCount)해도 폭이 미달이면 열 검토는 함(72-LED 링: 통째로 건너뛰었음) · 2열 검토가 안 돌았으면 2열부터
    if (!cfg.fixedCount && two && (cfg.rowsMax ?? 2) >= 3 && obs.targetWid > 0 && !rowsClash && !stop()) {
      const lenM = (s) => quickMargin({ ...s, Uwid: null }, obs), lab = (e) => e.layoutText ?? `LED ${totalLeds(e)}개`, wShort = (v) => v.stats.Uwid != null && v.stats.Uwid < obs.targetWid;
      let best = rowsBest ?? { design: d, verified: await qv(d) };
      if (stop()) return halt();
      const tried = [], t0 = clock(); let took = false;
      const perRow = (x) => (x && totalLeds(x) > 0 ? Math.round(totalLeds(x) / rowsOf(x)) : 0), n1 = Math.max(1, perRow(best.design), perRow(cfg.current)), capRow = Math.max(cfg.nMax ?? 0, n1);   // 열당 개수는 지금보다 줄이지 않음 · 총수 상한 = 열 수 × max(nMax, 지금 열당)(72-LED 링: 60개 상한에 묶여 열당 개수가 줄었음)
      for (let k = twoDone ? Math.max(3, ledRows + 1) : Math.max(2, ledRows + 1); k <= cfg.rowsMax && wShort(best.verified) && clock() - t0 < (cfg.ladderMs ?? LADDER_MS); k++) {
        io.progress?.('leds', 0.96, `폭 미달 — ${k}열 배치 검토`);
        const Bk = await io.basis({ ...d, rows: 1, rowGap: 0, positions: null }, { rows: k });
        if (stop()) return halt();
        if (!Bk?.gaps?.length) break;   // 열 간격 없음 = 이 폭에 더 못 넣음
        if (Bk.maps && two0(Bk)) smoothMapsS(Bk.maps, cfg.G);
        const sk = await solveLayoutAsync({ G: cfg.G, obs: { ...obs, targetWid: null }, line: cfg.line, cand: Bk.cand, maps: Bk.maps, pitchRange: cfg.pitchRange ?? null, nMax: k * capRow, emitted: Bk.emitted, ...(Bk.minGap ? { minGap: Bk.minGap } : {}),
          uniformOnly: cfg.uniformPitch !== false, wCenter: d.wCenter ?? 0, rowsOptions: [k], gaps: Bk.gaps, inner: true, sMargin: Bk.sMargin ?? 0, timeBudget: cfg.layoutBudget ?? 20000, safety: cfg.layoutSafety ?? 0.02 }, { tick: pacer(), cancelled: stop });
        if (stop()) return halt();
        if (!sk?.positions?.length) break;
        const gk = sk.rowGap, moreK = (n) => { if (n % k) return null; const e = sk.atCount?.(n / k, k, gk, !!sk.stagger); return e?.positions?.length ? lay(e) : null; };
        const at1 = sk.n >= n1 ? null : sk.atCount?.(n1, k, gk, !!sk.stagger), base = at1?.positions?.length ? at1 : sk;   // 고른 안이 열당 n1 보다 적으면 n1 로
        const e0 = { ...d, ...lay(base), stepVirt: !!cfg.stepMode };
        if (await clashOf(e0)) { rowsClash = k; break; }   // 이 열 수가 부품과 겹침 → 더 많은 열(더 바깥)도 겹침 = 멈춤
        const tk = [{ design: e0, verified: await qv(e0) }];
        if (stop()) return halt();
        if (lenM(tk[0].verified.stats) < 0) {   // 이 열 수에서 길이 미달 → 열 수 그대로 LED 늘림
          const t1 = clock();
          await ladderUp(async (n) => {
            const L = moreK(n);
            if (!L) return null;
            if (io.clash) { try { if (await io.clash({ ...e0, ...L }) > 0) return null; } catch { return null; } }
            io.progress?.('leds', 0.97, `${k}열 길이 미달 — LED ${n}개로 늘려 재확인`);
            const t = { design: { ...e0, ...L }, verified: await qv({ ...e0, ...L }) };
            tk.push(t);
            return lenM(t.verified.stats);
          }, { from: totalLeds(e0) + k, cap: k * capRow, step: k, base: lenM(tk[0].verified.stats), inTime: () => clock() - t1 < (cfg.ladderMs ?? LADDER_MS), cancelled: stop });
          if (stop()) return halt();
        }
        const P = tk.filter((t) => lenM(t.verified.stats) >= 0);
        const pk = P.length ? P.reduce((a, b) => (totalLeds(b.design) < totalLeds(a.design) ? b : a)) : tk.reduce((a, b) => (lenM(b.verified.stats) > lenM(a.verified.stats) ? b : a));
        tried.push(...tk);
        if (quickMargin(pk.verified.stats, obs) > quickMargin(best.verified.stats, obs) + SCORE_EPS) { best = pk; d = pk.design; ledRows = k; ledMore = moreK; ledAlts = []; ledLimit = null; ledTwoRow = null; took = true; }
      }
      if (tried.length || rowsClash) {
        if (tried.length) io.trace?.('leds', tried.map((t) => ({ label: lab(t.design), Ulen: t.verified.stats.Ulen, Uwid: t.verified.stats.Uwid ?? null, ok: !t.verified.stats.empty, eff: t.verified.eff, base: `폭 미달 — 열 추가 검토 (Milky ${fmtMilky(d.milky ?? 0)})` })));
        steps.push({ stage: 'ledsRows', tried, pick: best, ...(rowsClash ? { clash: `${rowsClash}열 = LED 몸체가 부품과 겹침 — 더 많은 열은 검토 안 함` } : {}) });
        if (took) { const okQ = quickMargin(best.verified.stats, obs) >= 0; feasible = okQ; reason = okQ ? '' : `${lab(d)} 에서도 목표 미달 — 길이 균일도 ${fmtJudge(best.verified.stats.Ulen, obs.targetLen)}${best.verified.stats.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(best.verified.stats.Uwid, obs.targetWid)}`}`; }
      }
    }
  }
  // Downstream material and shape trials must use a buildable layout.
  if (!ring && stages.leds && io.clash && cfg.stepMode && !stop()) io.progress?.('leds', 0.96, 'LED와 주변 부품의 간섭 확인 중');
  if (!ring && stages.leds && io.clash && cfg.stepMode && !stop() && await io.clash(d) > 0) {
    const candidates = ledAlts ?? [];
    let valid = null;
    for (const layout of candidates) {
      if (stop()) return halt();
      const trial = { ...d, ...layout };
      if (await io.clash(trial) === 0) { valid = trial; break; }
    }
    if (!valid) steps.push({ stage: 'ledsRejected' });
    d = valid ?? { ...cfg.current, milky: m0 };
    ledAlts = []; ledMore = null; ledTwoRow = null; ledLimit = null;
    feasible = false; reason = '';
  }
  if (stages.leds) keep('leds');
  const evalV = (cands, N, ms) => io.evalVariants(d, cands, N, ms), uText = (s) => `길이 균일도 ${fmtJudge(s.Ulen, obs.targetLen)}${s.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(s.Uwid, obs.targetWid)}`}`;
  if (stages.height && cfg.heightRange) {   // ⑤ LED 높이 — 후보 { dz }(0 = 현재), 점수 최고
    const cands = heightCandidates(await io.heightRange?.(d) ?? cfg.heightRange, 7).map((dz) => ({ dz }));   // 범위는 ② 로 옮긴 자리 기준 — 처음 자리로 재면 벽 때문에 좁게 나옴(실측 +0.96 mm vs +3.9 mm)
    io.progress?.('height', 0, `LED 높이 후보 ${cands.length}개 평가`);
    const r = await pickVariant(cands, evalV, obs, { prefer: 'best', cancelled: stop, progress: (f, t) => io.progress?.('height', f, `LED 높이 ${t}`) });
    if (stop()) return halt();
    steps.push({ stage: 'height', ...r });
    if (r.best) {
      d = { ...d, dz: r.best.cand.dz };
      if (margin(r.best.stats, obs) < 0) { feasible = false; reason = `LED 높이 최적(${r.best.cand.dz >= 0 ? '+' : ''}${r.best.cand.dz} mm)에서도 목표 미달 — ${uText(r.best.stats)}`; }
    }
  }
  if (stages.height && cfg.heightRange) keep('height');
  if (stages.housing && cfg.finishCands?.length) {   // ④ 케이스 면 — 후보 { finish }(current = 현재 면 처리), 통과 중 최저 등급
    const cands = cfg.finishCands.map(({ current, ...f }) => ({ finish: { part: cfg.housingPart ?? f.part, kind: f.kind, ...(f.R != null ? { R: f.R } : {}), ...(f.coating ? { coating: f.coating } : {}) }, current: !!current }));   // coating = 특수 처리 id(spec P4 §2.3d)
    io.progress?.('housing', 0, `케이스 면 후보 ${cands.length}개 평가`);
    if (hasFin) d = { ...d, finish: fin0 }; else delete (d = { ...d }).finish;   // ② 기준용 최고 등급 → 현재 면으로 되돌린 뒤 평가
    const r = await pickVariant(cands, evalV, obs, { prefer: 'lowestPassing', grade: (c) => gradeOf(c.finish), cancelled: stop, progress: (f, t) => io.progress?.('housing', f, `케이스 면 ${t}`) });
    if (stop()) return halt();
    steps.push({ stage: 'housing', ...r });
    if (r.best) {
      d = { ...d, finish: r.best.cand.current ? (cfg.current?.finish ?? null) : r.best.cand.finish };
      if (margin(r.best.stats, obs) < 0) { feasible = false; reason = `케이스 면 최고 등급에서도 목표 미달 — ${uText(r.best.stats)}`; }
    }
  }
  if (stages.housing && cfg.finishCands?.length) keep('housing');
  // LED → Milky → 형상. 탐색값만으로 뒤 단계를 생략하지 않는다.
  let confirmed = null;
  const checkTarget = async (stage, remaining) => {
    if (!cfg.stopOnTarget || !feasible || !remaining.some((k) => stages[k]) || stop() || cfg.fixedShape || obs.targetLum > 0) return;
    if (stage !== 'leds' && io.clash && await io.clash(d) > 0) return;
    if (stop()) return;
    io.progress?.(stage, 1, '다음 단계 전에 균일도 목표 확인');
    const noise = obs.targetNoise ?? 0.01;
    const v = await io.verify(d, { screen: !!cfg.screenGrid, noise, maxMs: FAR_MS });
    if (stop() || (cfg.screenGrid && (!v.screen || judgeStats(v.stats, obs).all !== 'ok')) || !clearTarget(v, obs)) return;
    confirmed = { ...v, sharp: true };
    const skipped = remaining.filter((k) => stages[k]);
    for (const k of skipped) stages[k] = false;
    steps.push({ stage: 'targetMet', after: stage, skipped });
    io.skip?.(skipped);
  };
  if (stages.leds) await checkTarget('leds', ['milky', 'shape']);
  if (stop()) return halt();
  if (ring) {
    // 넓은 확산판의 광학 두께를 기준으로 재가중 구간을 정하고 유효 표본이 충분한 값만 사용한다.
    const centre = Math.min(sCap, Math.max(m0, 15.625 / ring.thick));
    io.progress?.('milky', 0.25, '링 확산판 Milky 후보 비교');
    const rows = await io.milkyRows(d, milkyAxis(centre, MILKY_STEP, sCap), { ring: true });
    if (stop()) return halt();
    const valid = rows.filter(q => q.trusted && Number.isFinite(q.margin));
    if (valid.length) {
      const choice = lowestEnough(valid) ?? bestRow(valid);   // 통과하면 필요한 만큼만 · 아직 미달이면 최고값으로 형상을 찾고, 통과한 뒤 다시 낮춤(lowerMilky)
      d = { ...d, milky: choice.milky };
      steps.push({ stage:'milky', rows });
      io.progress?.('milky', 1, '확산판 Milky ' + fmtMilky(d.milky));
    } else ring = null;
  }
  if (stages.milky && !ring) {
    const m = await searchMilkyPeak(d, cfg, io, steps, sCap);
    if (!m) return halt();
    if (m.found) { d = { ...d, milky: m.found.milky }; feasible = true; reason = ''; ledLimit = null; milkyFound = true; }   // 폭 한계(ledLimit)는 올리기 전 Milky 에서 본 것 — 이제 길이·폭 모두로 판정
    else if (!m.peak) { feasible = false; reason = '믿을 수 있는 격자점이 없음 — 광자를 늘리세요'; }
    else {
      const p = m.peak, atCap = p.milky >= sCap - 0.3;
      feasible = false; d = { ...d, milky: p.milky };
      reason = `균일도 최고 Milky ${fmtMilky(p.milky)}에서도 ${uText(p)} — 목표 ${fmtTg(obs.targetLen)}${p.Uwid == null ? '' : ` / ${fmtTg(obs.targetWid)}`} 미달 · ${limitText(p, obs)}${atCap ? ` · Milky 상한(${sCap}) — 위치·형상을 함께 쓰세요` : ''}`;
      if (!stages.shape) peek = await peekAbove(d, p, sCap, io);
      if (stop()) return halt();
      if (!stages.shape && cfg.housingProbe && io.evalVariants && !stop()) {   // 보완 계산: 최고점 Milky 에서 케이스 면 한 단계 위 한 번
        io.progress?.('milky', 0.95, '케이스 면 추천 계산');
        // 지금 케이스 면(cur)과 추천 면을 같은 계산에서 나란히 — 다른 계산의 값과 비교하면 노이즈로 오름폭이 실행마다 크게 달라짐(2026-11-07)
        const { cur, ...probe } = cfg.housingProbe;
        const res2 = await io.evalVariants(d, cur ? [{ finish: cur }, { finish: probe }] : [{ finish: probe }], 6e5, 9000), h = res2[res2.length - 1], b0 = cur ? res2[0] : null;
        if (stop()) return halt();
        if (h?.ok && (!cur || b0?.ok)) {
          // 케이스 면 추천(2026-11-07) — ④ 최적화는 없앴으므로 사유에 섞지 않고 따로(결과 카드의 💡 추천 줄). base = 같은 Milky 의 지금 값
          const ft = cfg.finishText ?? ((f) => `${f.kind}${f.R != null ? ` ${Math.round(f.R * 100)}%` : ''}`);
          hint = { finish: probe, text: ft(probe), Ulen: h.stats.Ulen, Uwid: h.stats.Uwid, base: b0 ? { Ulen: b0.stats.Ulen, Uwid: b0.stats.Uwid } : { Ulen: p.Ulen, Uwid: p.Uwid ?? null } };
        }
      }
    }
  }
  if (stages.milky) keep('milky');
  if (stages.milky && milkyFound) await checkTarget('milky', ['shape']);
  if (stop()) return halt();
  const sharpen = async (e, v, early = false) => {   // 목표 바로 아래면 노이즈 0.5% 로 다시 재서 판정 — 값이 노이즈로 낮게 나와 통과안을 미달로 판정하는 것을 막음
    if (v.stats?.quick && !v.sharp && !stop()) v = await io.verify(e);   // 빠른 검토 값은 판정에 쓰지 않음 — 최종안·현재안은 정밀 재계산
    if (v.sharp || stop()) return v;
    const r = await sharpTo(v, (o) => io.verify(e, o), {}, early);
    return r === v ? v : { ...r, sharp: true };   // 더 잴 것 없으면 받은 값 그대로
  };

  const pairs = ring?.offsets && d.rowCounts?.length === 2 && d.rowCounts[0] === d.rowCounts[1]
    ? ring.offsets(d.count, ring.shapes[0]) : [];
  if (ring) cfg = { ...cfg, shapeCands: [{dt:0, h:0, R:4}, ...ring.shapes], schedule: [[ring.shapes.length + 1, 48000, 0]], priorityShape:null };
  let shapeCands = cfg.shapeCands, shapeNone = false, shapeZero = null;   // shapeZero = 선별의 '변경 없음' 결과(곡선 다듬기 출발점)
  const nCurve = cfg.curve === false ? 0 : 6 * (cfg.curve?.iters ?? 3);   // 곡선 다듬기 평가 수(진행률 분모)
  if (stages.shape && cfg.shapeField) {   // ③ 입광면 보정
    const f = cfg.shapeField, s0 = cfg.shapeStart ?? {}, st = { dt: s0.dt ?? 0, h: s0.h ?? 0, R: s0.R ?? 1, e: s0.e ?? 0, c: s0.c ?? 0, ...(s0.kL ? { kL: s0.kL } : {}), ...(s0.kW ? { kW: s0.kW } : {}), ...(s0.kF ? { kF: s0.kF } : {}) };
    io.shapePlan?.({ screen: 0, grid: 0, total: 16 });
    io.progress?.('shape', 0, '입광면 보정 — 광량 지도 측정');
    const [r0] = await io.evalShapes(d, [st], f.N, f.maxMs);
    if (stop()) return halt();
    if (!r0?.ok) { feasible = false; reason = '제약(살두께·간섭)을 만족하는 형상 후보가 없음 — 범위를 줄이세요'; shapeNote = `지금 형상부터 ${r0?.why ?? '제약'} 위반 — 형상을 움직이지 못함`; }
    else {
      const ledS = f.ledSOf?.(d) ?? [], ev = (cands, n, t) => io.evalShapes(d, cands, n, t);
      const r = ledS.length >= 4 ? await solveShapeModes(r0, ev, obs, { ...f, ledS, G: cfg.G, cancelled: stop }) : await refineShapeField(r0, ev, obs, { ...f, G: cfg.G, cancelled: stop });   // LED 가 적으면 반복 구조가 아니라 측정 오차로 직접 보정
      if (stop()) return halt();
      const b = r.best, c = b.cand, none = ['dt', 'h', 'e', 'c'].every((k) => !(c[k] ?? 0)) && !hasCurve(c) && !hasField(c);
      steps.push({ stage: 'shapeField', passes: r.passes, sens: r.sens ?? null, modes: r.modes ?? null, pred: r.pred ?? null, limited: !!r.limited, tried: r.tried.map((x) => ({ ok: x.ok, why: x.why ?? null, Ulen: x.stats?.Ulen ?? null, Uwid: x.stats?.Uwid ?? null, peak: Math.max(0, ...(x.cand.kF?.v ?? []).map(Math.abs)) })) });
      steps.push({ stage: 'shape', best: b });
      d = { ...d, shape: none ? null : { part: cfg.shapePart, ...c } };
      if (margin(b.stats, obs) < 0) { feasible = false; reason = `형상 최적안도 목표 미달 — 길이 균일도 ${fmtJudge(b.stats.Ulen)}${b.stats.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(b.stats.Uwid)}`}`; }
      else { feasible = true; reason = ''; }
      if (r.limited) reason = `형상으로 줄일 수 있는 불균일이 약 ${Math.max(0, Math.round((1 - r.pred.rmsP / r.pred.rms0) * 100))}% 뿐 — 형상은 그대로 둠`;
      if (none) shapeNote = shapeWhyNot(r, r0, obs, reason);
    }
  }
  if (stages.shape && cfg.shapeRanges) {   // ③ 1단계 선별 → 2단계 격자 (cfg.shapeCands 만 있으면 아래 기존 경로)
    const rg = cfg.shapeRanges, nScreen = 1 + 4 * Object.keys(rg).filter((k) => k !== 'R').length;
    io.shapePlan?.({ screen: nScreen, grid: null, total: null });
    io.progress?.('shape', 0, `형상 변수 선별 (후보 ${nScreen}개)`);
    const sc = await screenShapeVars((cands, N, ms) => io.evalShapes(d, cands, N, ms), rg, obs, cfg.screen);
    if (stop()) return halt();
    steps.push({ stage: 'shapeScreen', gains: sc.gains, vars: sc.vars, results: (sc.results ?? []).map((r) => ({ cand: r.cand, ok: r.ok, why: r.why ?? null, Ulen: r.stats?.Ulen ?? null, Uwid: r.stats?.Uwid ?? null })) });   // results = 후보별 판정(진단·설명용)
    shapeZero = (sc.results ?? []).find((r) => r.ok && ['dt', 'h', 'e', 'c'].every((k) => !(r.cand[k] ?? 0))) ?? null;
    if (!sc.vars.length) { shapeNone = true; io.shapePlan?.({ screen: nScreen, grid: 0, total: nScreen + nCurve }); feasible = margin(currentVerified.stats, obs) >= 0; reason = '형상 변수의 효과가 노이즈 수준 — 현재 형상 유지'; }
    else {
      const gv = sc.vars.includes('h') && rg.R ? [...sc.vars, 'R'] : sc.vars, nR = gv.includes('R') ? 3 : 1;
      shapeCands = gridCandidates(gv, rg, 5 ** sc.vars.length * nR <= 45 ? 5 : 3);   // 변수가 적으면 중간값(±½)까지 5단계, 많으면 3단계(후보 ≤ 27)
      io.shapePlan?.({ screen: nScreen, grid: shapeCands.length, total: shapeTotal(nScreen, shapeCands.length, cfg.schedule) + nCurve });
    }
  }
  // ③ 곡선 다듬기(길이·폭 두께 곡선) — 출발 = 격자 최선(없으면 선별의 '변경 없음'). 예산 = 압축 1단계(광자·시간). undefined = 중지
  async function curveStage(start) {
    if (!start || nCurve === 0) return start;
    const sch = cfg.schedule ?? SHAPE_SCHEDULE, [, N, ms] = sch[0];   // 압축 1단계 예산 — 후보끼리 같은 난수(crn)로 비교하므로 적어도 됨(시간 ↓)
    io.progress?.('shape', 0.9, '형상 곡선 다듬기');
    const r = await refineShapeCurve(start, (cands, n, t) => io.evalShapes(d, cands, n, t), obs, { nL: cfg.curve?.nL ?? 7, nW: cfg.curve?.nW ?? 3, iters: cfg.curve?.iters ?? 3, A0: cfg.shapeRanges?.e?.[1] ?? 1, N, maxMs: ms, closed: !!cfg.line?.closed, cancelled: stop });
    if (stop()) return undefined;
    steps.push({ stage: 'shapeCurve', tried: r.tried.length, improved: r.best !== start });
    return r.best;
  }
  // 이미 적용한 형상(cfg.shapeStart — 원본 기준 변수)에서 이어서: 압축 후보에 넣어 더 나으면 유지(③ 를 다시 돌려도 원본에서 새로 시작해 잃지 않음)
  if (stages.shape && cfg.shapeRanges && cfg.shapeStart) {
    const s0 = cfg.shapeStart, Rm = cfg.shapeRanges.R ? Math.round(((cfg.shapeRanges.R[0] + cfg.shapeRanges.R[1]) / 2) * 1e4) / 1e4 : 1;
    const st = { dt: s0.dt ?? 0, h: s0.h ?? 0, R: s0.R ?? Rm, e: s0.e ?? 0, c: s0.c ?? 0, ...(s0.kL?.some((v) => v) ? { kL: [...s0.kL] } : {}), ...(s0.kW?.some((v) => v) ? { kW: [...s0.kW] } : {}) };
    const key = (c) => JSON.stringify([c.dt ?? 0, c.h ?? 0, c.e ?? 0, c.c ?? 0, c.kL ?? null, c.kW ?? null, c.h ? c.R : null]);
    if (shapeNone || !shapeCands?.length) { shapeNone = false; shapeCands = [{ dt: 0, h: 0, R: Rm, e: 0, c: 0 }, st]; }
    else if (!shapeCands.some((c) => key(c) === key(st))) shapeCands = [...shapeCands, st];
  }
  if (stages.shape && shapeNone && shapeZero && nCurve) {   // 선별 변수 효과가 노이즈 수준이어도 곡선은 시도
    const best = await curveStage(shapeZero);
    if (best === undefined) return halt();
    if (best !== shapeZero) {
      d = { ...d, shape: { part: cfg.shapePart, ...best.cand } };
      steps.push({ stage: 'shape', best });
      if (margin(best.stats, obs) < 0) { feasible = false; reason = `형상 최적안도 목표 미달 — 길이 균일도 ${fmtJudge(best.stats.Ulen)}${best.stats.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(best.stats.Uwid)}`}`; }
      else { feasible = true; reason = ''; }
    }
  }
  if (stages.shape && cfg.shapeEmptyWhy && !shapeCands?.length) { shapeNote = cfg.shapeEmptyWhy; feasible = margin(currentVerified.stats, obs) >= 0; reason = reason || cfg.shapeEmptyWhy; }
  if (stages.shape && !shapeNone && shapeCands?.length) {   // ③
    if (cfg.shapeCands) {
      const extra = pairs.reduce((n, p) => n + p.shapes.length, 0) + (ring && cfg.screenGrid ? 10 : 0);
      io.shapePlan?.({ screen:0, grid:shapeCands.length + extra, total:halvingTotal(shapeCands.length, cfg.schedule) + extra });
    }
    io.progress?.('shape', 0, `형상 후보 ${shapeCands.length}개 평가`);
    const seen = new Map();   // 후보별 마지막 판정(이유 문구용)
    // 첫 후보도 동일한 살두께·간섭 검사와 화면 정밀 판정을 거친다.
    // 여유가 부족하면 기존 전체 탐색을 그대로 진행하고 첫 평가만 재사용한다.
    const first = cfg.priorityShape;
    let best = null, probe = null;
    if (cfg.stopOnTarget && first && shapeCands.includes(first) && cfg.schedule?.length &&
        cfg.curve === false && !cfg.fixedShape && !obs.targetLum && !ledAlts?.length && !ledMore &&
        !stop() && (!io.clash || await io.clash(d) === 0)) {
      const [, N, ms] = cfg.schedule[0];
      [probe] = await io.evalShapes(d, [first], N, ms);
      if (stop()) return halt();
      if (probe?.ok && quickMargin(probe.stats, obs) >= 0.02) {
        const trial = { ...d, shape: { part: cfg.shapePart, ...first } };
        io.progress?.('verify', 0, '중앙 두께 변경안 정밀 검증');
        const v = await judge(trial, await io.verify(trial, cfg.screenGrid ? { estimate: true } : {}));
        if (stop()) return halt();
        if (clearTarget(v, obs)) {
          best = probe;
          confirmed = v;
          seen.set(first, probe);
          steps.push({ stage: 'shapeConfirmed', skipped: halvingTotal(shapeCands.length, cfg.schedule) - 1 });
        }
      }
    }
    if (!best) best = await halving(shapeCands, async (cands, N, ms) => {
      const cached = probe && N === cfg.schedule[0][1] && cands.includes(first);
      const todo = cached ? cands.filter(c => c !== first) : cands;
      const res = todo.length ? await io.evalShapes(d, todo, N, ms) : [];
      if (cached) { res.splice(cands.indexOf(first), 0, probe); probe = null; }
      res.forEach(r => seen.set(r.cand, r));
      return res;
    }, obs, cfg.schedule, stop);
    if (stop()) return halt();
    // 한 후보의 광량·간격·형상을 묶어서 선택한다. 탐색값을 최종 판정에 재사용하지 않는다.
    // 저화질에서는 가장자리의 좁은 골이 묻힐 수 있어, 기존 리브 두 개와 신규 상위 두 개를
    // 화면 격자에서 같은 난수로 다시 비교한다. 최종 판정은 별도로 수행한다.
    let screenCompared = false;
    if (ring && cfg.screenGrid && best && !confirmed) {
      const valid = [...seen.values()].filter(r=>r.ok && r.cand.kW);
      const legacy = valid.filter(r=>ring.shapes.slice(0,2).includes(r.cand));
      const fresh = valid.filter(r=>!legacy.includes(r)).sort((a,b)=>shapeScore(b,obs)-shapeScore(a,obs)).slice(0,2);
      if (legacy.length && fresh.length) {
        const candidates = [...legacy,...fresh].map(r=>r.cand);
        const fine = await io.evalShapes(d,candidates,192000,0,true);
        if (stop()) return halt();
        const ranked = fine.filter(r=>r.ok && Number.isFinite(r.stats.Uwid));
        const better = (a,b) => !a || shapeScore(b,obs)>shapeScore(a,obs)+Math.max(SCORE_EPS,
          Math.hypot(a.stats.seWid??0,b.stats.seWid??0)*.5) ? b : a;
        const ref = ranked.filter(r=>legacy.some(x=>x.cand===r.cand)).reduce(better,null);
        if (ref) {
          screenCompared = true;
          const correction = ring.feedback?.(ref);
          if (correction) {
            const guided = await io.evalShapes(d,correction.profiles,192000,0,true);
            if (stop()) return halt();
            for (const r of guided) if (r.ok && Number.isFinite(r.stats.Uwid)) ranked.push(r);
            steps.push({stage:'ringFeedback',imbalance:correction.imbalance,profiles:guided.length});
          }
          for (const r of ranked) delete r.grid;
          best = ranked.reduce(better,ref);
          if (correction && ring.split && d.rowCounts?.length===2 && d.rowCounts[0]===d.rowCounts[1]) {
            const move = correction.transfer;
            for (const args of [[-.5,0,0],[0,.5,0],[0,0,move],[0,0,-move]]) {
              const layout = ring.split(d.count,...args);
              if (layout) pairs.push({layout,args,shapes:[best.cand]});
            }
          }
          if (best !== ref) ringBaseline = {plan:ring,design:{...d,shape:{part:cfg.shapePart,...ref.cand}}};
        }
        steps.push({stage:'ringScreen',rows:ranked.map(r=>({cand:r.cand,Ulen:r.stats.Ulen,Uwid:r.stats.Uwid}))});
      }
    }
    const original = best;
    let selectedPair = null;
    // 최종 검증은 그대로 수행하되 노이즈 안의 선별값 차이로 비교 대상을 늘리지 않는다.
    const scoutGain = (x,y) => !screenCompared ? SCORE_EPS : Math.max(SCORE_EPS,
      Math.hypot(x.stats.seWid??0,y.stats.seWid??0)*.5);
    for (const pair of pairs) {
      const next = { ...d, ...pair.layout };
      if (stop()) return halt();
      if (await io.clash(next)) continue;
      if (stop()) return halt();
      const trials = await io.evalShapes(next, pair.shapes, screenCompared ? 192000 : 48000, 0, screenCompared);
      if (stop()) return halt();
      for (const row of trials) {
        delete row.grid;
        seen.set({ gap:pair.shift, cand:row.cand }, row);
        if (!row.ok || !Number.isFinite(row.stats?.Uwid)) continue;
        steps.push({ stage:'ringSpacing', gap:2*pair.layout.rowGap, counts:pair.layout.rowCounts, stats:row.stats });
        // 길이의 추정 이득으로 이미 확보한 폭 여유를 전부 잃지 않도록 한다.
        if (original && row.stats.Uwid + SCORE_EPS < Math.min(obs.targetWid, original.stats.Uwid)) continue;
        if (!best || shapeScore(row, obs) > shapeScore(best, obs) + scoutGain(row,best)) {
          best = row;
          selectedPair = pair;
        }
      }
    }
    if (selectedPair) {
      const plan = ring;
      if (original && !ringBaseline) {
        const c = original.cand;
        const zero = !cfg.fixedShape && !c.dt && !c.h && !c.e && !c.c && !hasCurve(c);
        ringBaseline = { plan, design:{...d, shape:zero ? null : {part:cfg.shapePart,...c}} };
      }
      const resize = selectedPair.args ? n=>plan.split(n,...selectedPair.args) : n=>plan.stagger(n,selectedPair.shift);
      ring = { ...plan, stagger:resize, canResize:true };
      d = { ...d, ...selectedPair.layout };
    }
    if (cfg.shapeCands) {   // 빠른 형상 — 안 바뀌면 이유를 남김
      const all = [...seen.values()], bad = all.filter((r) => !r.ok), lens = all.filter((r) => r.cand.h || r.cand.dt || r.cand.c || r.cand.kL?.some((v) => v) || r.cand.kW?.some((v) => v)).length, n = (w) => bad.filter((r) => r.why === w).length;
      if (!best || !all.some((r) => r.ok)) shapeNote = `형상 후보가 모두 탈락(${[n('간섭') ? `간섭 ${n('간섭')}개` : '', n('살두께') ? `살두께 ${n('살두께')}개` : ''].filter(Boolean).join(' · ') || '계산 실패'}) — 입광면 앞에 틈을 두거나 살두께에 여유를 주세요`;
      else if (!(best.cand.h || best.cand.dt || best.cand.kF || best.cand.kL || best.cand.kW || best.cand.e || best.cand.c)) shapeNote = `형상 후보 ${lens}개 시험 — 지금보다 나은 형상 없음${bad.length ? ` (탈락 ${bad.length}개)` : ''}`;
    }
    best = await curveStage(best);
    if (best === undefined) return halt();
    steps.push({ stage: 'shape', best });
    if (best) {
      const c = best.cand, zero = !cfg.fixedShape && ['dt', 'h', 'e', 'c'].every((k) => !(c[k] ?? 0)) && !hasCurve(c);   // 전부 0 이면 R 무관 — 빈 shapeMod 안 만듦
      d = { ...d, shape: zero ? null : { part: cfg.shapePart, ...c } };
      if (margin(best.stats, obs) < 0) { feasible = false; reason = `형상 최적안도 목표 미달 — 길이 균일도 ${fmtJudge(best.stats.Ulen)}${best.stats.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(best.stats.Uwid)}`}`; }
      else { feasible = true; reason = ''; }
    } else { feasible = false; reason = '제약(살두께·간섭)을 만족하는 형상 후보가 없음 — 범위를 줄이세요'; }
  }
  if (stages.shape) {
    keep('shape');
    if (d.shape) { hint = null; peek = null; }
  }
  if (stop()) return halt();
  if (!confirmed) io.progress?.('verify', 0, '최종안 정밀 재계산');   // 진행 표시만: 긴 최종 계산 시작 = 0.5(예전 0.9 — 남은 몇 분 동안 멈춰 보였음). 판정·계산은 그대로
  const judgeCurrent = async (v) => {
    if (cfg.screenGrid && cfg.currentScreen) return cfg.currentScreen;
    if (!lowered) return judge(cfg.current, v);
    return cfg.screenGrid ? { ...await io.verify(cfg.current, { noise: obs.targetNoise ?? 0.01, from: v, screen: true, maxMs: FAR_MS, rough: true }), sharp: true } : v;   // 상한 초과 현재안은 더 정밀하게 재지 않음
  };
  // 현재안이 미달이고 LED 를 늘려 볼 수 있으면 아래 늘리기까지 감(2026-11-11)
  if (sameDesign(d, cfg.current) && !(ledMore && quickMargin(currentVerified.stats, obs) < 0)) {
    currentVerified = await judgeCurrent(currentVerified);
    if (stop()) return halt();   // 현재안이 최선 — 현재안이 목표 미달이면 이유를 비워 두지 않음
    const okCur = quickMargin(currentVerified.stats, obs) >= 0, cs = currentVerified.stats;
    const why = reason || (okCur ? '' : `현재 설계가 최선 — 목표 미달(길이 균일도 ${fmtJudge(cs.Ulen)}${cs.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(cs.Uwid)}`})`);
    return { feasible: feasible && okCur, best: { ...cfg.current }, steps, reason: why, verified: currentVerified, current: currentVerified, unchanged: true, cancelled: false, hint, peek, milkyLowered: lowered, shapeNote };
  }
  // LED 재확인이 없으면 저화질 재계산은 화면 격자 판정의 광자 수를 정하는 데만 쓰임 — 짧은 추정으로(최대 45 초 → 약 8 초, 2026-11-12 3번 묶음 A)
  let verified = confirmed ?? await io.verify(d, cfg.screenGrid && !(ledAlts?.length || ledMore) ? { estimate: true } : ledAlts?.length || ledMore ? { quick: true } : {}).then(withChance);   // 재확인할 LED 후보가 있을 때만 빠른 검토 — 없으면 바로 정밀 재계산(같은 계산을 두 번 하지 않음)
  // 개수로 고칠 수 있는 방향만 본 여유 — 폭이 어떤 개수로도 못 닿으면(ledLimit) 길이로 판정
  const mgFix = (s) => (ledLimit ? quickMargin({ ...s, Uwid: null }, obs) : quickMargin(s, obs));
  // 늘리기·줄이기 보조(2026-11-07): 열 수의 배수로 맞춤 · 부품과 겹치는 안(io.clash > 0)은 건너뜀 — 겹치는 안을 골라 '적용 불가' 가 되지 않게
  const twoRowFor = (dd, v) => (ledTwoRow && (dd.rows ?? 1) !== 2 && obs.targetWid > 0 && v?.stats?.Uwid != null && v.stats.Uwid < obs.targetWid ? ledTwoRow : null);
  const upTo = (n) => Math.ceil(n / ledRows) * ledRows, downTo = (n) => Math.floor(n / ledRows) * ledRows;
  const clashes = async (e) => { if (!io.clash) return false; try { return (await io.clash(e)) > 0; } catch { return true; } };
  if (!confirmed && (ledAlts?.length || ledMore)) {   // ② 재확인: 정밀 검증 미달이면 기저 순위의 다음 후보(같은 총수 → 다음 총수) 최대 2개 — 다른 필드(①③⑤④ 결과)는 그대로
    const tried = [{ design: d, verified }], scV = (v) => shapeScore({ ok: !v.stats.empty, stats: v.stats, eff: v.eff }, obs);
    for (const [i, L] of (quickMargin(verified.stats, obs) < 0 ? ledAlts ?? [] : []).slice(0, 2).entries()) {
      if (stop()) return halt();
      io.progress?.('verify', (i + 1) / 3, `② 후보 재확인 (${i + 2}/3)`);
      const e = { ...d, ...L }, v = await qv(e);
      tried.push({ design: e, verified: v });
      if (quickMargin(v.stats, obs) >= 0) break;
    }
    // 그래도 미달 = 1열로 LED 를 하나씩 늘려(피치를 조금씩 줄여) 목표에 닿는 가장 적은 개수까지(2026-11-02). 지금 설계가 이미 통과면 지금보다 적은 개수까지만
    const mgOf = (t) => mgFix(t.verified.stats);
    let more = false;
    if (ledMore && !tried.some((t) => mgOf(t) >= 0)) {
      const cap = mgFix(currentVerified.stats) >= 0 ? Math.min(cfg.nMax, totalLeds(cfg.current) - 1) : cfg.nMax, t0 = clock();
      // 간격을 넓혀 목표를 찾고(1·2·4·8…), 통과하면 그 사이를 반씩 좁혀 가장 적은 개수로(2026-11-11) — 하나씩은 시간 한도에 먼저 걸려 목표까지 못 갔음
      const limitMs = cfg.ladderMs ?? LADDER_MS, inTime = () => clock() - t0 < limitMs;
      const tryN = async (n) => {
        const L = ledMore(n);
        if (!L || await clashes({ ...d, ...L })) return null;
        io.progress?.('verify', Math.min(0.85, 0.3 + (0.55 * (clock() - t0)) / limitMs), `목표 미달 — LED ${n}개로 늘려 재확인`);
        const e = { ...d, ...L }, v = await qv(e);
        tried.push({ design: e, verified: v }); more = true;
        return mgFix(v.stats);   // 폭이 어떤 개수로도 못 닿으면(ledLimit) 길이로 판정
      };
      let lo = Math.max(...tried.map((t) => totalLeds(t.design))), n = upTo(lo + 1), top = Math.max(...tried.map(mgOf)), stall = 0, step = ledRows, hi = null;
      while (n <= cap && stall < 2 && inTime()) {
        if (stop()) return halt();
        const mg = await tryN(n);
        if (mg == null) { n += ledRows; continue; }
        if (mg >= 0) { hi = n; break; }
        stall = mg - top < LADDER_GAIN ? stall + 1 : 0; top = Math.max(top, mg); lo = n;
        if (n === cap) break;
        step *= 2; n = Math.min(downTo(cap), n + step);
        if (n <= lo) break;
      }
      while (hi != null && hi - lo > ledRows && inTime()) {
        if (stop()) return halt();
        const mid = upTo(Math.floor((lo + hi) / 2));
        if (mid <= lo || mid >= hi) break;
        const mg = await tryN(mid);
        if (mg != null && mg >= 0) hi = mid; else lo = mid;
      }
    }
    // 후보 추정은 노이즈로 개수를 많이 잡기 쉬움 — 적은 쪽도 정밀 재계산으로 확인(최종 목표 = LED 를 많이 쓰지 않음). 통과면 통과하는 동안, 못 닿으면 나빠지지 않는 동안 줄임
    if (ledMore && !tried.slice(1).some((t) => mgOf(t) >= 0)) {
      const t0 = clock(), best0 = Math.max(...tried.map(mgOf)), passed = best0 >= 0;
      let n = downTo(Math.min(...tried.map((t) => totalLeds(t.design))) - 1);
      for (; (passed || best0 >= -FAR_MARGIN) && n >= ledRows && clock() - t0 < (cfg.ladderMs ?? LADDER_MS); n -= ledRows) {   // 목표에서 멀면 줄여도 나빠지는 줄 모름(모두 0 근처)
        if (stop()) return halt();
        const L = ledMore(n);
        if (!L) break;
        if (await clashes({ ...d, ...L })) continue;
        io.progress?.('verify', 0.7, `LED ${n}개로 줄여 재확인`);
        const e = { ...d, ...L }, v = await qv(e), mg = mgFix(v.stats);
        tried.push({ design: e, verified: v }); more = true;
        if (passed ? mg < 0 : mg < best0 - LED_GAIN) break;   // LED 우선(2026-12-22): 미달이면 0.5%p 넘게 나빠지기 전까지만 줄임
      }
    }
    // 부품과 겹치는 안은 고르지 않음(2026-11-07) — 처음 고른 배치·대안도 검사. 모두 겹치면 그대로(결과 카드가 '적용 불가' 로 알림)
    if (io.clash) {
      for (const t of tried) { if (stop()) return halt(); t.clash = await clashes(t.design); }
      const free = tried.filter((t) => !t.clash);
      if (free.length && free.length < tried.length) tried.splice(0, tried.length, ...free);
    }
    steps.push({ stage: 'ledsVerify', tried });
    const quickMg = new Map(tried.map((t) => [t, quickMargin(t.verified.stats, obs)]));   // 화면 격자로 다시 재기 전 빠른 검토 여유
    const fewestPass = () => { const P = tried.filter((t) => quickMargin(t.verified.stats, obs) >= 0); return P.length ? P.reduce((a, b) => (totalLeds(b.design) < totalLeds(a.design) ? b : a)) : null; };   // 통과안 선택은 ledLimit과 무관하게 길이·폭 목표를 모두 만족해야 함
    const near = () => { const top = Math.max(...tried.map(mgOf)); return tried.filter((t) => mgOf(t) >= top - (top < -FAR_MARGIN ? 1e-9 : LED_GAIN)).reduce((a, b) => (totalLeds(b.design) < totalLeds(a.design) ? b : a)); };   // 못 닿으면 가장 가까운 안 — 차이가 노이즈 수준이면 적은 개수
    // 1% 로는 미달이어도 근처 후보는 노이즈로 낮게 나온 것일 수 있음 — 적은 개수부터 최대 3개를 0.5% 로 재서 처음 통과한 안
    if (!fewestPass()) {
      const pool = tried.filter((t) => nearTarget(t.verified.stats, obs)).sort((a, b) => totalLeds(a.design) - totalLeds(b.design)).slice(0, SHARPEN_MAX);
      for (const t of pool) {
        t.verified = await judge(t.design, t.verified, { early: !ring });
        if (stop()) return halt();
        if (quickMargin(t.verified.stats, obs) >= 0) break;
      }
    }
    const sharp = tried.filter((t) => t.verified.sharp), fewestFix = () => { const P = ledLimit ? tried.filter((t) => mgOf(t) >= 0) : []; return P.length ? P.reduce((a, b) => (totalLeds(b.design) < totalLeds(a.design) ? b : a)) : null; };   // 폭이 개수로 안 오르면 길이를 통과하는 가장 적은 개수(2026-11-11)
    const pick0 = fewestPass() ?? fewestFix() ?? (sharp.length ? sharp.reduce((a, b) => (mgOf(b) > mgOf(a) + SCORE_EPS ? b : a)) : more ? near() : tried.reduce((a, b) => (scV(b.verified) > scV(a.verified) ? b : a)));
    let pick = pick0;
    if (ledMore) {   // 빠른 검토 통과안이 정밀 판정(화면 격자 · 저화질은 노이즈 0.5%)에서 조금 미달이면 LED 를 늘려 정밀 확인(최대 SHARPEN_MAX 개) — 저화질도(2026-11-22 사용자: 2열 × 29 가 79.2% 로 끝남)
      pick.verified = await judge(pick.design, pick.verified, { early: !ring });
      // 폭만 모자라는데 늘린 후보의 첫 고화질 폭이 안 오르면 재계산 없이 Milky 로(2026-12-26 사용자, 스크린바 46 → 48개 폭 78.0 → 76.3%) — 바로 뒤에서 Milky 를 올릴 수 있을 때만
      const canRaise = stages.milky && (milkyFound || d.shape) && (d.milky ?? 0) < sCap - 1e-9, ref = pick.verified;
      const flatWidth = (s) => canRaise && obs.targetWid > 0 && ref.stats.Ulen >= obs.targetLen && ref.stats.Uwid < obs.targetWid && Number.isFinite(ref.first?.Uwid) && s.Uwid <= ref.first.Uwid;
      let left = SHARPEN_MAX - 1;
      // 한 개수를 정밀 판정(이미 잰 안이면 그 값에서) — 못 놓는 개수·겹침이면 null
      const judgeN = async (n) => {
        const known = tried.find((t) => totalLeds(t.design) === n && (t.design.rows ?? 1) === ledRows), L = known ? null : ledMore(n);
        if (!known && (!L || await clashes({ ...d, ...L }))) return null;
        io.progress?.('verify', 0.5, `최종 화질 미달 — LED ${n}개로 늘려 재확인(몇 분 걸림)`);
        const t = known ?? { design: { ...d, ...L }, verified: await qv({ ...d, ...L }) };
        if (!known) { tried.push(t); more = true; }
        t.verified = await judge(t.design, t.verified, { early: !ring, skip: (s) => (flatWidth(s) ? 'stall' : left === 1 && canRaise && widthShort(s) ? 'short' : null) });   // left 1 = 마지막으로 늘려 보는 개수 → 다음은 Milky
        left--;
        return t;
      };
      const mgQ = (t) => quickMargin(t.verified.stats, obs), better = (t, p) => (t.verified.short && p.verified.first ? quickMargin(t.verified.first, obs) > quickMargin(p.verified.first, obs) + SCORE_EPS : mgQ(t) > mgQ(p) + SCORE_EPS), capN = cfg.nMax * ledRows;
      // 빠른 검토(저화질 격자)는 통과(근처)인데 최종 화질에서 JUDGE_BAND 넘게 미달(2026-12-20 사용자, 스크린바 44개 71%) — 모자란 비율만큼 한 번에 늘려 재고,
      // 통과하면 그 사이 개수도 재서 적은 쪽으로. 모두 미달이면 잰 것 중 가장 나은 안. 폭이 개수로 안 오르고 길이는 통과(ledLimit)면 늘리지 않음
      if (mgQ(pick) < -JUDGE_BAND && (quickMg.get(pick) ?? -1) >= -JUDGE_BAND && !(ledLimit && mgOf(pick) >= 0)) {
        const tgMin = Math.min(...[obs.targetLen, obs.targetWid].filter((x) => x > 0));
        let lo = totalLeds(pick.design), from = pick;
        while (left > 0 && mgQ(from) < 0) {
          let t = null;
          for (let n = Math.min(downTo(capN), upTo(Math.max(lo + 1, Math.ceil(lo * (1 - mgQ(from) / tgMin))))); n > lo && !t; n -= ledRows) {   // 못 놓는 개수면 한 열씩 줄여 봄
            if (stop()) return halt();
            t = await judgeN(n);
          }
          if (!t) break;
          if (stop()) return halt();
          if (mgQ(t) >= 0 || better(t, pick)) pick = t;   // 재계산을 건너뛴 값은 낮게 나온 채라 첫 값끼리 비교
          if (t.verified.stalled) break;
          if (mgQ(t) >= 0) {
            for (let hi = totalLeds(t.design); left > 0 && hi - lo > ledRows;) {
              const mid = upTo(Math.floor((lo + hi) / 2));
              if (mid <= lo || mid >= hi) break;
              const m = await judgeN(mid);
              if (stop()) return halt();
              if (m && mgQ(m) >= 0) { pick = m; hi = mid; } else lo = mid;
            }
            break;
          }
          lo = totalLeds(t.design); from = t;
        }
        left = 0;
      }
      for (let n = upTo(totalLeds(pick.design) + 1); left > 0 && quickMargin(pick.verified.stats, obs) < 0 && quickMargin(pick.verified.stats, obs) >= -JUDGE_BAND && n <= cfg.nMax * ledRows; n += ledRows) {   // 상한 = 열당 nMax(몸체 한계, 2026-11-25)
        if (stop()) return halt();
        const t = await judgeN(n);
        if (!t) continue;
        if (mgQ(t) >= 0 || better(t, pick)) pick = t;
        if (t.verified.stalled) break;
      }
      if (stop()) return halt();
    }
    d = pick.design; verified = pick.verified;
    if (more && mgOf(pick) < 0) {
      const s = verified.stats, wid = s.Uwid != null && s.Uwid - obs.targetWid < s.Ulen - obs.targetLen;
      reason = `LED ${ledRows >= 2 ? `${ledRows}열 총 ` : '1열 '}${Math.max(...tried.filter((t) => t.verified.sharp || mgOf(t) < 0).map((t) => totalLeds(t.design)))}개까지 늘려도 목표 미달 — ${uText(s)} · 한계: ${wid ? '폭 방향 확산 부족(LED 개수로는 안 오름) — Milky·형상으로 보완' : '길이 방향 끝 어두움 — Milky·형상으로 보완'}`;
    }
  }
  // 개수별 후보(2026-11-21 사용자 3번) — 고른 배치와 같은 열 수로 총수 ±1·±2 열 단위를 빠른 검토로 재서 지난 후보 표에(최종안 선택은 그대로). 이미 잰 개수는 건너뜀
  if (!confirmed && stages.leds && ledMore && quickMargin(verified.stats, obs) >= -FAR_MARGIN && !stop()) {   // 목표에서 먼 미달이면 안 잼(먼 미달은 개수를 줄이지 않음 · 시간)
    const key = (e) => `${totalLeds(e)}|${e.rows ?? 1}`, known = new Set([d, ...(steps.find((x) => x.stage === 'ledsVerify')?.tried ?? []).map((t) => t.design)].map(key)), T = totalLeds(d), tried3 = [];
    for (const k of [-2, -1, 1, 2]) {
      const n = T + k * ledRows;
      if (n < ledRows || n > cfg.nMax * ledRows) continue;
      const L = ledMore(n);
      if (!L || known.has(key({ ...d, ...L })) || await clashes({ ...d, ...L })) continue;
      if (stop()) return halt();
      io.progress?.('verify', 0.4, `개수별 후보 — LED ${n}개 빠른 검토`);
      const e = { ...d, ...L };
      tried3.push({ design: e, verified: await qv(e) });
    }
    if (stop()) return halt();
    if (tried3.length) steps.push({ stage: 'ledsCount', tried: tried3 });
  }
  if (ledLimit && quickMargin(verified.stats, obs) < 0 && mgFix(verified.stats) >= 0) reason =`길이 목표는 LED ${totalLeds(d)}개로 통과, 폭은 미달 — ${uText(verified.stats)} · 한계: 폭 방향 확산 부족(LED 개수로는 안 오름) — Milky·형상으로 보완`;
  verified = await judge(d, verified, { early: !ring && !!stages.milky, skip: (s) => ((milkyFound || d.shape) && (d.milky ?? 0) < sCap - 1e-9 && widthShort(s) ? 'short' : null) });
  if (stop()) return halt();
  if (ringBaseline && (quickMargin(verified.stats,obs) < 0 || verified.sharpErr ||
      (cfg.screenGrid && (!verified.screen || verified.stats.quick || judgeStats(verified.stats,obs).all !== 'ok')))) {
    io.progress?.('verify',0.5,'기존 단면·열 간격과 정밀 비교');
    const base = ringBaseline.design;
    const estimate = await io.verify(base,cfg.screenGrid ? {estimate:true} : {});
    if (stop()) return halt();
    const ref = await judge(base,estimate);
    if (stop()) return halt();
    const gain = quickMargin(ref.stats,obs) - quickMargin(verified.stats,obs);
    const restore = Number.isFinite(ref.stats.Uwid) && (gain >= 0 ||
      (gain >= -SCORE_EPS && ref.stats.Uwid > verified.stats.Uwid && quickMargin(verified.stats,obs)<0));
    steps.push({stage:'ringCompare',gap:2*base.rowGap,stats:ref.stats,restore});
    if (restore) { d = base; verified = ref; ring = ringBaseline.plan; }
  }
  if (ring && (ring.canResize || d.rowCounts?.[0] === d.rowCounts?.[1]) && d.shape?.kW) {
    // PSF는 몸체와 다중 반사를 완전히 재현하지 않는다. 최종 미달 시 밀도를 높여 재판정한다.
    const startCount = d.count;
    for (const more of [1, Math.max(2,Math.ceil(startCount*.12))]) {
      // 폭만 부족한 경우 같은 간격에서 길이 방향 밀도를 높이는 재검증은 생략한다.
      if (verified.stats.Ulen >= obs.targetLen) break;
      const layout = ring.stagger(startCount+more);
      if (!layout) continue;
      const alternative = {...d,...layout};
      if (await clashes(alternative)) continue;
      if (stop()) return halt();
      io.progress?.('verify',0,'목표 미달 · LED '+layout.positions.length+'개 정밀 재검증');
      const test = await judge(alternative,await io.verify(alternative,cfg.screenGrid?{estimate:true}:{}));
      if (stop()) return halt();
      steps.push({stage:'ringRetry',count:layout.positions.length,stats:test.stats});
      if (quickMargin(test.stats,obs)>quickMargin(verified.stats,obs)) {d=alternative; verified=test;}
    }
  }
  // 최종 판정이 모자라면(10%p 안) 모자란 만큼 Milky 를 더 올려 정밀 판정 — 통과하면 멈춤(2026-12-15 사용자: 목표 달성에 필요한 만큼만).
  // 낮은 Milky 를 먼저 고르고 후보 값은 정밀 값보다 높게 나오므로(로고 예제 폭 87% → 76%) 필요. 올려도 나빠지면(최고점을 지남) 바로 멈춤. 안 쓴 안은 지난 후보
  // 형상을 바꾼 안도 같음(2026-12-20 사용자, 스크린바 고화질 폭 76%) — 빠른 Milky 탐색 행은 형상을 바꾸기 전 값이라 쓰지 않고, 잰 값의 기울기로만 올림
  let raised = null;
  const shaped = !!d.shape;
  if (stages.milky && quickMargin(verified.stats, obs) < 0 &&
      (quickMargin(verified.stats, obs) >= -FAR_MARGIN ||
       (ring && shaped && verified.stats.Ulen >= obs.targetLen && Number.isFinite(verified.stats.Uwid) && verified.stats.Uwid < obs.targetWid))) {
    const T = [{ design: d, verified }], mg = (t) => quickMargin(t.verified.stats, obs), m0r = d.milky ?? 0;
    // 단면을 바꾸면 형상 탐색 전의 Milky 기울기가 유지되지 않는다.
    // 폭 병목에서 첫 증량이 실패해도 상한 부근을 한 번만 별도로 확인한다.
    const wideRing = ring && cfg.screenGrid && d.shape?.kW && verified.stats.Ulen >= obs.targetLen &&
      Number.isFinite(verified.stats.Uwid) && verified.stats.Uwid < obs.targetWid;
    let upperProbe = false;
    for (let k = 0; k < RAISE_MAX; k++) {
      const last = T[T.length - 1], prev = T[T.length - 2], g = prev ? Math.max(0.02, (mg(last) - mg(prev)) / (last.design.milky - prev.design.milky)) : RAISE_SLOPE, up = Math.min(2, Math.max(0.5, -mg(last) / g));
      const m2 = upperProbe ? Math.min(sCap, Math.round(Math.max(sCap*.95, last.design.milky + .5)*40)/40)
        : (!shaped && k === 0 && mg(last) >= -ENOUGH ? milkyRecheckPick(steps, m0r) : null) ?? (milkyFound || shaped ? Math.round(Math.min(sCap, last.design.milky + up) * 40) / 40 : null);
      if (m2 == null || m2 <= last.design.milky + 1e-9) break;
      io.progress?.('verify', 0.8, `목표 미달 — Milky ${fmtMilky(m2)} 로 올려 정밀 재확인(몇 분 걸림)`);
      const e = { ...d, milky: m2 }, v0 = await io.verify(e, cfg.screenGrid ? { estimate: true } : {});
      if (stop()) return halt();
      const t = { design: e, verified: await judge(e, v0, { early: !ring }) };
      if (stop()) return halt();
      T.push(t);
      if (mg(t) >= 0 || upperProbe) break;
      if (mg(t) < mg(last) || (ring && mg(last) < -FAR_MARGIN && mg(t) <= mg(last) + SCORE_EPS)) {
        if (!wideRing || k > 0 || sCap - m2 < .5) break;
        upperProbe = true;
      }
    }
    const end = T[T.length - 1], best = mg(end) >= 0 ? end : T.reduce((a, b) => (mg(b) > mg(a) + SCORE_EPS ? b : a));   // 못 닿으면 가장 나은 안(차이가 노이즈 수준이면 낮은 Milky)
    if (T.length > 1) raised = { top: Math.max(...T.map((t) => t.design.milky)) };
    for (const t of T) if (t !== best) steps.push({ stage: 'milkyRecheck', design: t.design, verified: t.verified, from: m0r });
    d = best.design; verified = best.verified;
  }
  verified = await finish(d, verified);
  if (stop()) return halt();
  // 같은 열 수·형상에서 적은 수량부터 재검증. 이분 탐색은 전체 조합의 최소값을 보장하지 않는다.
  const passes = v => !!v?.screen && !v.sharpErr && !v.stats.quick && judgeStats(v.stats,obs).all === 'ok'
    && (!(obs.targetWid > 0) || Number.isFinite(v.stats.Uwid)) && quickMargin(v.stats,obs) >= 0;
  // 폭 미달이면 최종 Milky에서 단면 응답을 다시 측정한다. 선별값은 통과 판정에 사용하지 않는다.
  if (ring?.fit && cfg.screenGrid && stages.shape && !cfg.fixedShape && !obs.targetLum &&
      d.shape?.kW?.length===9 && verified.screen && !passes(verified) && verified.stats.Uwid <= obs.targetWid + .03 &&
      Number.isFinite(verified.stats.Uwid) && !stop()) {
    const base = {cand:d.shape,stats:verified.stats,grid:io.screenGrid};
    const measured = ring.feedback(base);
    if (measured) {
      const ref = d, k = d.shape.kW, samples = [], keys = new Set([k.join()]);
      const evaluate = async (cands,label) => {
        const fresh=cands.filter(c=>{
          const id=c.kW.join();
          if (keys.has(id)) return false;
          keys.add(id); return true;
        });
        if (!fresh.length || stop()) return;
        const rows=await io.evalShapes(ref,fresh,192000,0,true,label);
        for(const r of rows) {
          if(!r.ok || !Number.isFinite(r.stats.Uwid) || !Number.isFinite(r.stats.Ulen)) continue;
          const f=ring.feedback(r);
          if(!f) continue;
          const spread=Math.max(...f.err)-Math.min(...f.err);
          const predicted=(1+Math.min(...f.err))/(1+Math.max(...f.err));
          const width=.55*r.stats.Uwid+.45*predicted;
          const score=Math.min(width-obs.targetWid,smoothU(r.stats)-obs.targetLen)-.15*spread;
          samples.push({cand:r.cand,err:f.err,score});
        }
      };
      await evaluate(ring.probes(k),'폭 미달 · 단면별 광량 변화 측정');
      if (stop()) return halt();
      if(samples.length) await evaluate(ring.fit(k,measured.err,samples),'폭 미달 · 보정 단면 비교');
      if (stop()) return halt();
      const edgeLow=measured.err[8]<-.06 && measured.err[8]===Math.min(...measured.err);
      if(edgeLow) await evaluate(ring.edgeRamps(k),'가장자리 부족 · 경사 단면 비교');
      if(stop()) return halt();
      samples.sort((a,b)=>b.score-a.score);
      const shortlist=samples.slice(0,2);
      const edge=samples.find(s=>s.cand.kW.length===17);
      if(edge && !shortlist.includes(edge)) shortlist[1]=edge;
      steps.push({stage:'ringFit',count:samples.length,error:measured.err,edgeLow});
      for(const row of shortlist) {
        if(passes(verified)) break;
        const candidate={...ref,shape:{...ref.shape,...row.cand}};
        io.progress?.('verify',.82,'목표 재탐색 · 보정 단면 고화질 검증');
        const first=await io.verify(candidate,{estimate:true});
        if(stop()) return halt();
        const v=await judge(candidate,first);
        if(stop()) return halt();
        const ok=passes(v);
        steps.push({stage:'ringFitCheck',kW:row.cand.kW,ok,len:v.stats.Ulen,wid:v.stats.Uwid});
        if(ok || (!v.stats.empty && Number.isFinite(v.stats.Uwid) &&
           quickMargin(v.stats,obs)>quickMargin(verified.stats,obs)+SCORE_EPS)) {
          d=candidate; verified=v;
        }
      }
    }
  }
  const reduceRing = ring && (ring.canResize || d.rowCounts?.[0] === d.rowCounts?.[1]) && d.rowCounts?.length === 2;
  if (cfg.minimizeLeds && !cfg.fixedCount && !obs.targetLum && passes(verified) && (reduceRing || ledMore)) {
    const stride = reduceRing ? 2 : ledRows;
    let hi = totalLeds(d) / stride, lo = Math.max(reduceRing ? 2 : 0, Math.floor(hi * 0.8));
    for (let i = 0; hi - lo > 1 && i < 7; i++) {
      if (stop()) return halt();
      // 통과 여유가 1.5%p 보다 작으면 더 줄여 보지 않음(2026-12-26 사용자: 스크린바에서 폭 +1.0%p 통과 뒤 48·50·52개 확인에 9분, 모두 통과 못 함)
      const spare = quickMargin(verified.stats, obs);
      if (spare < FEWER_MIN - 1e-9) { steps.push({ stage: 'countSkip', count: totalLeds(d), margin: spare }); break; }
      const n = Math.floor((hi + lo) / 2);
      const layout = reduceRing ? ring.stagger(n) : ledMore(n * stride);
      if (!layout) { lo = n; continue; }
      const e = { ...d, ...layout };
      if (await clashes(e)) { lo = n; continue; }
      if (stop()) return halt();
      io.progress?.('verify', 0.83, 'LED ' + totalLeds(e) + '개로 줄여 고화질 검증');
      // 앞에서 정밀 판정이 끝난 같은 설계는 그 값을 씀(2026-12-26 — 같은 개수를 처음부터 다시 재는 데 몇 분) · 분명한 미달이면 재계산을 멈춤
      const known = steps.flatMap((x) => (x.stage === 'ledsVerify' ? x.tried : [])).find((x) => x.verified.sharp && !x.verified.stalled && !x.verified.short && sameDesign(x.design, e));
      const test = known?.verified ?? await judge(e, await io.verify(e, { estimate: true }), { early: !ring });
      if (stop()) return halt();
      steps.push({ stage:'countCheck', count:totalLeds(e), milky:e.milky, stats:test.stats, ok:passes(test) });
      // 줄인 개수가 미달이면 Milky 를 올려 메우지 않음(2026-12-26 사용자: LED 먼저, Milky 는 마지막) — 이 Milky 로 통과하는 개수까지만
      if (!passes(test)) { lo = n; continue; }
      hi = n; d = e; verified = test;
      if (hi - lo === 1 && i > 0 && !steps.some(x => x.stage === 'countCheck' && !x.ok)) lo = Math.max(reduceRing ? 2 : 0, Math.floor(hi * .8));
    }
  }
  // 통과했으면 Milky 를 목표에 닿는 최소값으로 낮춤(링·일반·형상 없음·LED 단계에서 끝난 경우 공통) — 탐색 단계는 여유 3%p 나 최고 여유 값을 골라 두기 때문
  if (!cfg.preferMargin && milkyOn && quickMargin(verified.stats, obs) > Math.max(LOWER_STOP, 2 * seNow(verified.stats)) && d.milky > LOWER_MIN) {
    const mg = (v) => quickMargin(v.stats, obs), from = d.milky, t0 = clock(), cache = new Map(), base = d;
    const rowsAt = async (m) => {
      const c = Math.round(m / MILKY_STEP) * MILKY_STEP, key = c.toFixed(3);
      if (!cache.has(key)) {
        if (stop()) return null;
        io.progress?.('verify', 0.85, `목표 통과 — 더 낮은 Milky 찾기 (기준 ${fmtMilky(c)})`);
        cache.set(key, await io.milkyRows(base, milkyAxis(c, MILKY_STEP, sCap), ring ? { ring: true } : {}));
        if (stop()) return null;
      }
      return cache.get(key);
    };
    const offAt = async (v, m) => { const R = (await rowsAt(m))?.filter((r) => r.trusted && Number.isFinite(r.margin)); return R?.length ? mg(v) - R.reduce((a, b) => (Math.abs(b.milky - m) < Math.abs(a.milky - m) ? b : a)).margin : null; };
    let lo = LOWER_MIN, mLo = null, missed = false, off = await offAt(verified, d.milky);
    for (let k = 0; k < LOWER_TRIES && (missed || off != null) && clock() - t0 < LOWER_MS; k++) {
      const gap = d.milky - lo, snap = (x) => +(Math.round(x / MILKY_STEP) * MILKY_STEP).toFixed(3);
      let m = null;
      if (missed) { const hi = mg(verified), t = Number.isFinite(mLo) && hi > mLo ? (LOWER_AIM - mLo) / (hi - mLo) : 0.5; m = snap(lo + Math.min(0.5, Math.max(0.25, t)) * gap); }   // 두 정밀 값을 이은 선에서 목표 + 1.5%p 자리(가운데까지만 — 위로 갈수록 덜 느는 곡선이라 이은 선은 높게 잡힘)
      else { m = await lowerPick(rowsAt, lo, d.milky, off); if (m == null || d.milky - m < LOWER_GAP) m = snap(d.milky - 0.25 * gap); }   // 빠른 값으로는 낮출 자리가 없어도 여유가 남았으면 조금 낮춰 정밀로 확인
      if (stop()) return halt();
      if (d.milky - m < LOWER_GAP || (missed && gap < 2 * LOWER_GAP)) break;
      io.progress?.('verify', 0.9, `목표 통과 — Milky ${fmtMilky(m)} 로 낮춰 정밀 확인`);
      const e = { ...d, milky: m }, v0 = await io.verify(e, cfg.screenGrid ? { estimate: true } : {});
      if (stop()) return halt();
      // 판정 격자·노이즈는 judge 와 같음. 다만 여유 1%p 가 안 되면 어차피 쓰지 않으므로 목표 근처 추가 계산(최대 5분)은 하지 않음
      const tn = obs.targetNoise ?? 0.01, enough = (x) => mg(x) >= Math.max(0.01, seNow(x.stats));
      let v = v0;
      if (cfg.screenGrid && mg(v0) > -LOWER_FAR) for (let j = 0; j < 2 && !stop() && (j === 0 || v.stats.relNoise > tn * 1.1); j++) v = await io.verify(e, { noise: tn, from: v, screen: true });
      if (!stop() && mg(v) >= 0.01) v = await sharpTo(v, (o) => io.verify(e, o), cfg.screenGrid ? { screen: true } : {});
      v = { ...v, sharp: true };
      const keepIt = !v.stats.empty && enough(v) && (!cfg.screenGrid || passes(v));
      if (stop()) return halt();
      const old = keepIt ? { design: d, verified } : { design: e, verified: v };
      steps.push({ stage: 'milkyRecheck', ...old, from, lower: true });   // 안 쓴 안 = 지난 후보
      if (keepIt) { d = e; verified = v; const t = steps.find((x) => x.stage === 'targetMet'); if (t) t.skipped = t.skipped.filter((x) => x !== 'milky'); } else { lo = m; mLo = mg(v); missed = true; }
      if (keepIt && mg(v) <= Math.max(LOWER_STOP, 2 * seNow(v.stats))) break;   // 오차 2배 안이면 더 낮춰도 통과를 가릴 수 없음
      if (!missed) off = await offAt(v, m);
    }
    if (stop()) return halt();
  }
  currentVerified = await judgeCurrent(currentVerified);   // 같은 격자·노이즈로 비교
  if (stop()) return halt();
  // 노이즈 방어(①②③ 공통): 검증값이 현재안보다 SCORE_EPS 이상 낫지 않으면 현재안 유지. 둘 다 통과면 총 LED 수(rows·count) 감소도 이득
  const sc = (v) => shapeScore({ ok: !v.stats.empty, stats: v.stats, eff: v.eff }, obs);
  const fewer = quickMargin(verified.stats, obs) >= 0 && quickMargin(currentVerified.stats, obs) >= 0 && totalLeds(d) < totalLeds(cfg.current);
  // 폭이 못 닿을 때: 길이가 새로 통과했거나 같은 통과에 개수가 줄면 이득(폭이 나빠지지 않을 때만) — 점수는 낮은 쪽(폭)에 묶여 안 변함
  const fixGain = !!ledLimit && mgFix(verified.stats) >= 0 && (mgFix(currentVerified.stats) < 0 || totalLeds(d) < totalLeds(cfg.current)) && verified.stats.Uwid >= currentVerified.stats.Uwid - SCORE_EPS;
  // 지금 배치가 불규칙이면 등간격 안을 '현재안 유지' 로 묻지 않음(균일한 피치 원칙) — 값 비교는 결과 표로
  const regular = !!cfg.currentIrregular && !sameDesign(d, cfg.current) && !!stages.leds;
  if (!cfg.fixedShape && !fewer && !fixGain && !regular && !(sc(verified) - sc(currentVerified) >= SCORE_EPS)) {
    steps.push({ stage: 'guard', tried: d, triedVerified: verified, triedReason: reason });
    if (stages.shape && d.shape && !shapeNote) shapeNote = '찾은 형상이 최종 판정에서 지금보다 낫지 않음 — 현재 형상 유지';
    return { feasible: quickMargin(currentVerified.stats, obs) >= 0, best: { ...cfg.current }, steps, reason: `현재안보다 나은 설계를 찾지 못함 — 현재안 유지${reason ? ` (${reason})` : ''}`, verified: currentVerified, current: currentVerified, unchanged: true, cancelled: false, hint, peek, milkyLowered: lowered, shapeNote, twoRow: twoRowFor(cfg.current, currentVerified) };
  }
  // 판정·문구는 정밀 재계산 값 기준(후보 평가값은 광자가 적어 노이즈가 큼)
  const vs = verified.stats, ok = cfg.screenGrid ? passes(verified) : quickMargin(vs, obs) >= 0;
  if (ok) { feasible = true; reason = ''; }
  else {   // 단계가 통과로 끝났어도 정밀 재계산 미달이면 불가
    feasible = false;
    const vt = uText(vs);
    if (reason.startsWith('형상 최적안도')) reason = `형상 최적안도 목표 미달 — ${vt}`;
    else if (!reason) reason = `최종 정밀 재계산에서 목표 미달 — ${vt} (후보 평가와 차이: 노이즈·LED 몸체 영향)`;
    else {   // 문구 속 균일도는 정밀 재계산 값 하나만(후보 선별값·④ 함께 쓰기 선별값은 뺌 — 두 숫자가 섞이면 헷갈림)
      // 값 뒤 '%' 까지 함께 바꿈 — 빼면 '길이 균일도 79.5' 만 바뀌고 남은 '% · 폭 균일도 …' 가 붙어 폭 값이 두 번 나옴
      const uRe = /길이 균일도 [\d.]+%?( · 폭 균일도 [\d.]+%?)?/;
      reason = reason.replace(/( · 케이스 .*?) 와 함께 쓰면 길이 균일도 [\d.]+%?( · 폭 균일도 [\d.]+%?)?/, '$1 를 함께 쓰면 나아짐');
      reason = uRe.test(reason) ? reason.replace(uRe, vt) : `${reason} — ${vt}`;
    }
  }
  if (raised && !ok) reason = `${reason ? `${reason} · ` : ''}Milky ${fmtMilky(raised.top)} 까지 올려도 목표 미달`;
  // 화면 배지와 같은 판정 — 목표와의 차이가 계산 오차 안이면 '미달' 이라고 쓰지 않음(2026-12-26, 85.9 · 81.4% 인데 '목표 미달')
  if (!ok && judgeStats(vs, obs).all === 'near') reason = `목표 근처 — ${uText(vs)} — 목표와의 차이가 계산 오차(±${(NEAR_SE * 100 * seNow(vs) || NEAR_SE * 100 * (vs.relNoise ?? 0)).toFixed(1)}%p) 안이라 통과·미달을 확정할 수 없음`;
  return { feasible, best: d, steps, reason, verified, current: currentVerified, cancelled: false, hint, peek, milkyLowered: lowered, shapeNote, twoRow: twoRowFor(d, verified) };
}
