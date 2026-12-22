// ② LED 배치 Solver — spec docs/superpowers/specs/2026-10-20-led-layout-solver-design.md
// 후보 지도(방출 1 기준, (s, w) 격자) 를 더해 배치를 즉시 평가. 총 LED 수 오름차순 → 같은 총수면 1열 → 2열,
// 열당 개수 n 마다 단계식: 1 같은 피치 + 끝 여백 → 2 끝 압축 → 3 자유 위치(대칭 쌍 좌표 하강). 앞 단계 통과면 멈춤.
import { layoutMap2, nearestRow, ledFirstUp } from './basis.js';
import { tallyStats, fmtJudge } from './tally.js';
import { margin } from './milky-search.js';

const STAGGER_GAIN = 0.01, STAGGER_WID = 0.02;   // 엇갈림은 나란한 2열보다 이만큼은 나아야 고름(차이가 노이즈 수준이면 단순한 나란히) · 폭은 나란한 2열보다 이 이상 나빠지면 안 씀(2열의 목적 = 폭)
export const SNAP = 0.25;   // 라인 가운데 기준 격자(대칭 쌍 간격 = 0.5 mm 단위)
const KIND_ORDER = { uniform: 0, endCompress: 1, free: 2 };
const RATIOS = [0.15, 0.3, 0.45, 0.6], HOPELESS = -0.12, FREE_STEPS = [2, 1, 0.5], FREE_ROUNDS = 6;

// 폭 위치 반올림(0.1 µm) — 후보 격자 w 와 정확히 같은 값으로(격자 쪽도 같은 함수로 만듦)
export const rw4 = (x) => Math.round(x * 1e4) / 1e4;
const snapS = (s, L) => L / 2 + Math.round((s - L / 2) / SNAP) * SNAP;
const better = (a, b) => !b || a.margin > b.margin + 1e-9 || (Math.abs(a.margin - b.margin) <= 1e-9 && a.eff > b.eff);
// m = 라인 양 끝 여유(LED 몸체 반폭 + 틈 — 끝벽 간섭 방지)
const okGaps = (ss, minGap, L, m = 0) => ss.every((s, i) => s >= m - 1e-9 && s <= L - m + 1e-9 && (i === 0 || s - ss[i - 1] >= minGap - 1e-9));

// 열린 라인 같은 피치: 끝 여백 e(첫 LED s), 가운데 대칭
export function uniformPositions(L, n, e) {
  if (n === 1) return [L / 2];
  const p = (L - 2 * e) / (n - 1);
  return Array.from({ length: n }, (_, i) => e + i * p);
}
// 끝 압축: 간격 g_k ∝ 1 − a·t_k², t_k = 가운데에서 떨어진 정도(0~1), 합 = L − 2e
export function compressedPositions(L, n, e, a) {
  if (n < 3) return uniformPositions(L, n, e);
  const h = (n - 2) / 2, w = Array.from({ length: n - 1 }, (_, k) => 1 - a * (h > 0 ? Math.abs(k - h) / h : 0) ** 2), tot = w.reduce((x, y) => x + y, 0), sc = (L - 2 * e) / tot;
  const out = [e]; for (const g of w) out.push(out[out.length - 1] + g * sc);
  return out;
}
// 열 위치 w(2026-11-25 N열): 1열 [wc] · 2열 [wc − g, wc + g](g = 중심선에서 반 간격, 기존) · 3열 이상 = wc + (i − (k−1)/2)·g(g = 열 사이 간격)
export const rowWs = (rows, g, wc = 0) => (rows === 2 ? [rw4(wc - g), rw4(wc + g)] : rows >= 3 ? Array.from({ length: rows }, (_, i) => rw4(wc + (i - (rows - 1) / 2) * g)) : [rw4(wc)]);
const gapText = (r) => (r.rows === 2 ? ` (열 간격 ±${r.rowGap.toFixed(1)} mm)` : r.rows >= 3 ? ` (열 간격 ${r.rowGap.toFixed(1)} mm)` : '');
const gapsText = (ss) => { if (ss.length < 2) return ''; const g = ss.slice(1).map((s, i) => s - ss[i]); return [g[Math.floor((g.length - 1) / 2)], g[0]].map((x) => x.toFixed(1)); };
// 결과 한 줄 문구(비교표·이유)
export function layoutText(r) {
  const lat = r.wCenter ? ` · 폭 위치 ${r.wCenter > 0 ? '+' : '−'}${Math.abs(r.wCenter).toFixed(1)} mm` : '';   // LED 전체 폭 방향 이동
  return layoutText0(r) + lat;
}
function layoutText0(r) {
  const head = r.rows >= 2 ? `${r.rows}열 × ${r.n}개` : `${r.n}개`, ss = [...new Set((r.stagger ? r.positions.filter((q) => q.w === r.positions[0].w) : r.positions).map((q) => q.s))].sort((a, b) => a - b);   // 엇갈림 = 한 열의 간격
  if (r.kind === 'uniform') return `${head}${r.stagger ? ' 엇갈림' : ''} 같은 피치 ${ss.length > 1 ? (ss[1] - ss[0]).toFixed(1) : '–'} mm${gapText(r)}`;
  const [c, e] = gapsText(ss);
  return `${head} ${r.kind === 'endCompress' ? '끝 압축' : '자유 배치'} ${c ?? '–'}→${e ?? '–'} mm${gapText(r)}`;
}

// 반환 { feasible, n, rows, rowGap, total, positions:[{s,w}], kind, pitch, endMargin, ratio, stats, eff, margin, reason, alts:[…], evals, atCount(n) = 1열 n 개 최선 배치 | null(정밀 재계산 미달 때 개수 늘리기), limit = 'wid'(폭은 어떤 개수로도 못 닿음) | null }
// safety = 통과 판정 여유(기저 추정은 광자 노이즈가 있어 검증에서 0 근처 통과가 뒤집힘 — 이만큼 넘는 배치만 통과로 봄)
// wCenter = 열 배치 기준 폭 위치(기준 LED 대비 mm, 2026-10-30) — 1열 = wCenter, 2열 = wCenter ± g. 후보 격자에 그 w 줄들이 있어야 함
// 동기 풀이(시험·개수 지정) · 비동기 풀이(앱 — 평가 수만 번이 화면을 6~13 초 멈췄음, 2026-11-03). 평가 사이마다 yield 하는 생성기 하나를 둘이 함께 씀
const drain = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
export const solveLayout = (args) => drain(solveLayoutSteps(args));
export async function solveLayoutAsync(args, { tick = async () => {}, cancelled = () => false } = {}) {
  const g = solveLayoutSteps(args);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (cancelled()) return null;
    await tick();
  }
}
function* solveLayoutSteps(args) {
  const { G, obs, line, cand, maps, rowsOptions = [1, 2], gaps = [], nMax, emitted = 1, minGap = 2, pitchRange = null, timeBudget = 20000, now = () => Date.now(), safety = 0, sMargin = 0, wCenter = 0, inner = false, uniformOnly = false, noStagger = false } = args;   // uniformOnly = 같은 피치만(끝 압축·자유 배치 안 함)
  const sm = line.closed ? 0 : Math.max(0, sMargin);   // 끝 여유: 첫·끝 LED 중심 ≥ sm(몸체가 끝벽에 닿지 않게)
  const L = line.length, closed = !!line.closed, nCell = G.ns * G.nw, t0 = now(), RO = [...new Set(rowsOptions)].sort((a, b) => a - b);
  const gMin = Math.max(minGap, pitchRange?.min ?? 0);
  let evals = 0;
  const ev = (ss, rows, g, kind, extra = {}) => {
    const ws = rowWs(rows, g, wCenter), sh = extra.stagger ? extra.shift : 0, pos = ss.flatMap((s) => ws.map((w, j) => ({ s: j && sh ? (closed ? (s + sh) % L : s + sh) : s, w })));
    const sum = layoutMap2(cand, maps, pos, { closed, L, len: nCell }), st = tallyStats(G, [sum], obs);
    evals++;
    if (st.empty) return null;
    let tot = 0; for (let k = 0; k < nCell; k++) tot += sum[k];
    const ss2 = [...ss], { shift: _sh, ...ex } = extra;
    return { n: ss.length, rows, rowGap: rows >= 2 ? g : 0, wCenter: rw4(wCenter), total: pos.length, positions: pos, ss: ss2, kind, stats: st, eff: tot / (emitted * pos.length), margin: margin(st, obs), pitch: 0, endMargin: null, ratio: null, ...ex };
  };
  // 단계 1: 같은 피치(끝 여백 격자 1 mm → 최고점 ±1 mm 를 0.25 mm) · 닫힌 라인 = L/n 균등(시작 위치 4개)
  //   링은 시작 위치만 격자에 맞추고 나머지는 정확히 L/n 씩(2026-11-17 — LED 마다 격자에 맞추면 간격이 5.75/6.00 처럼 섞임)
  //   st = 2열 엇갈림(2026-12-19 사용자): 둘째 열을 반 피치 밀어 길이 방향 무늬를 반으로. 열마다 같은 피치는 그대로
  function* stage1(n, rows, g, st = false) {
    let best = null;
    const sx = (p) => (st ? { stagger: true, shift: p / 2 } : {});
    if (closed) {
      for (let k = 0; k < 4; k++) { const s0 = ((snapS((k * L) / (4 * n), L) % L) + L) % L, r = ev(Array.from({ length: n }, (_, i) => (s0 + (i * L) / n) % L).sort((a, b) => a - b), rows, g, 'uniform', { pitch: 0, ...sx(L / n) }); if (r && better(r, best)) best = r; yield; }
      return best;
    }
    if (st && n < 2) return null;
    if (n === 1) return ev([snapS(L / 2, L)], rows, g, 'uniform', { pitch: 0, endMargin: L / 2 });
    const k = st ? n - 0.5 : n - 1;   // 첫 LED ~ 마지막 LED = 피치의 k 배(엇갈림은 반 피치 더)
    let eLo = sm, eHi = (L - k * gMin) / 2;
    if (pitchRange) { eLo = Math.max(eLo, (L - k * pitchRange.max) / 2); eHi = Math.min(eHi, (L - k * pitchRange.min) / 2); }
    if (eHi < eLo - 1e-9) return null;
    const tryE = function* (e) { const p = (L - 2 * e) / k, ss = st ? Array.from({ length: n }, (_, i) => e + i * p) : uniformPositions(L, n, e); if (!okGaps(ss, gMin, L, sm)) return; const r = ev(ss, rows, g, 'uniform', { pitch: +(ss[1] - ss[0]).toFixed(2), endMargin: ss[0], ...sx(p) }); if (r && better(r, best)) best = r; yield; };
    for (let e = eLo; e <= eHi + 1e-9; e += 1) yield* tryE(e);
    yield* tryE(eHi);
    if (best) { const c = best.endMargin; for (let e = Math.max(eLo, c - 1); e <= Math.min(eHi, c + 1) + 1e-9; e += SNAP) yield* tryE(e); }
    return best;
  }
  // 단계 2: 끝 압축(열린 라인, n ≥ 4) — 비율 a × 끝 여백 격자(1 mm)
  function* stage2(n, rows, g) {
    if (closed || n < 4) return null;
    let best = null;
    for (const a of RATIOS) for (let e = sm; e <= L / 2; e += 1) {
      const ss = compressedPositions(L, n, e, a).map((s) => snapS(s, L));
      if (!okGaps(ss, gMin, L, sm)) continue;
      const r = ev(ss, rows, g, 'endCompress', { endMargin: ss[0], ratio: a });
      if (r && better(r, best)) best = r;
      yield;
    }
    return best;
  }
  // 단계 3: 자유 위치 — 대칭 쌍(i, n−1−i)을 ±δ 로 옮겨 여유가 좋아지면 받아들임(열린 라인)
  function* stage3(start, rows, g) {
    if (closed || !start || start.n < 2) return null;
    let cur = { ...start, kind: 'free' }, ss = [...start.ss];
    const n = ss.length;
    for (let round = 0; round < FREE_ROUNDS; round++) {
      let moved = false;
      for (const dl of FREE_STEPS) for (let i = 0; i < Math.floor(n / 2); i++) for (const sg of [-1, 1]) {
        const tr = ss.slice(); tr[i] = snapS(tr[i] + sg * dl, L); tr[n - 1 - i] = snapS(L - tr[i], L);
        if (!okGaps(tr, gMin, L, sm)) continue;
        const r = ev(tr, rows, g, 'free', { endMargin: tr[0] });
        if (r && better(r, cur)) { cur = r; ss = tr; moved = true; }
        yield;
      }
      if (!moved || now() - t0 > timeBudget) break;
    }
    return cur.ss === start.ss ? null : cur;
  }
  // only = true 면 엇갈림만(고른 안이 엇갈림일 때 개수 늘리기·줄이기). 폭이 모자라서 미달이면 엇갈려도 안 오르므로 계산하지 않음. 폭 목표 없이 1열과 겨룰 때도 안 봄(길이만이면 1열이 단순)
  function* solveN(n, rows, g, only = false) {
    if (only) return yield* stage1(n, rows, g, true);
    const a = yield* alignedN(n, rows, g);
    if (rows !== 2 || noStagger || (RO.includes(1) && !(obs.targetWid > 0)) || !a || a.margin >= safety || now() - t0 > timeBudget) return a;
    if (obs.targetWid > 0 && a.stats.Uwid != null && a.stats.Uwid - obs.targetWid <= a.stats.Ulen - obs.targetLen) return a;
    const z = yield* stage1(n, rows, g, true);
    const wOk = z?.stats.Uwid == null || a.stats.Uwid == null || z.stats.Uwid >= a.stats.Uwid - STAGGER_WID;   // 간격이 성기면 자리마다 한 열만 비쳐 폭이 무너짐
    return z && wOk && z.margin > a.margin + STAGGER_GAIN ? z : a;
  }
  function* alignedN(n, rows, g) {
    const s1 = yield* stage1(n, rows, g);
    if (uniformOnly) return s1;
    if (!s1 || s1.margin >= safety || s1.margin < HOPELESS + safety || now() - t0 > timeBudget) return s1;
    const s2 = yield* stage2(n, rows, g);
    if (s2 && s2.margin >= safety) return s2;
    const s3 = yield* stage3(better(s2 ?? s1, s1) && s2 ? s2 : s1, rows, g);
    return [s1, s2, s3].filter(Boolean).reduce((a, b) => (better(b, a) ? b : a));
  }
  const rank = (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.margin - a.margin || b.eff - a.eff;
  let found = null, foundT = 0, timedOut = false;
  const pass = [], miss = [], spare = [], twos = [];
  for (let T = args.fixedCount || 1; T <= (args.fixedCount || nMax); T++) {
    if (found && T > foundT + 1) break;
    if (now() - t0 > timeBudget) { timedOut = true; break; }
    const atT = [];
    for (const rows of RO) {
      if (T % rows) continue;
      if (!found && atT.some((r) => r.rows < rows)) break;   // 같은 총수: 1열 통과면 2열은 안 봄
      for (const g of rows === 1 ? [0] : gaps) { const r = yield* solveN(T / rows, rows, g); if (r) { (r.margin >= safety ? atT : miss).push(r); if (rows === 2) twos.push(r); } }
    }
    atT.sort(rank);
    if (!found && atT.length) { found = atT[0]; foundT = T; pass.push(...atT.slice(1)); }
    else if (found) spare.push(...atT);
  }
  const strip = ({ ss, ...r }) => r;
  // 2열 대안(2026-11-16): 고른 안이 1열이고 폭이 목표 미달일 때 — 계산해 둔 2열 중 폭이 가장 높은 열 간격으로, 폭을 빼고(1열 안을 고를 때와 같게) 길이가 통과하는 가장 적은 개수를 다시 풂
  function* twoRowOf(b) {
    const tw = obs.targetWid, bs = b?.stats, pool = twos.filter((r) => r.stats?.Uwid != null);
    if (inner || !pool.length || !bs || b.rows === 2 || !(tw > 0) || !(bs.Uwid < tw)) return null;
    const g = pool.reduce((x, r) => (r.stats.Uwid > x.stats.Uwid ? r : x)).rowGap;
    const q = yield* solveLayoutSteps({ ...args, inner: true, rowsOptions: [2], gaps: [g], obs: { ...obs, targetWid: null } });
    if (!q.positions?.length || !(q.stats?.Uwid >= bs.Uwid + 0.01)) return null;
    const { feasible, reason: _r, alts, evals: _e, atCount: _a, limit: _l, twoRow: _t, ...t } = q;
    return { ...t, lenOk: !!feasible };
  }
  // 정한 개수(열당 n)의 최선 배치 — 최종 판정에서 개수를 늘리거나 줄일 때. 고른 안과 같은 열 수·열 간격으로(2026-11-07: 전에는 1열만 — 2열 안을 버리고 1열로 바뀜)
  const atCount = (n, rows = 1, g = 0, stagger = false) => { const r = RO.includes(rows) ? drain(solveN(n, rows, rows === 1 ? 0 : g, rows === 2 && !!stagger)) : null; return r ? strip(r) : null; };
  if (found) return { feasible: true, ...strip(found), reason: '', alts: [...pass, ...spare].slice(0, 2).map(strip), evals, atCount };
  // 폭이 어떤 개수로도 못 닿으면(limit 'wid') 폭을 빼고 다시 풂 — 여유(낮은 쪽)가 폭에 묶이면 길이를 못 맞추고, 안 오르는 폭 때문에 개수만 잔뜩 늘어남(2026-11-02)
  const best = (k) => Math.max(...miss.map((r) => r.stats[k] ?? Infinity)), limit = inner || !miss.length ? null : best('Uwid') < (obs.targetWid ?? -Infinity) + safety ? 'wid' : null;
  if (limit) {
    const q = yield* solveLayoutSteps({ ...args, inner: true, obs: { ...obs, targetWid: null } });
    if (q.positions?.length) {
      const { feasible, reason: _r, alts, evals: e2, atCount: at2, limit: _l, ...b0 } = q;
      const full = (r) => margin(r.stats, obs), up = ledFirstUp({ ...b0, total: b0.total ?? b0.n }, miss, full), b = up.ss !== undefined ? strip(up) : b0, s = b.stats;   // LED 우선(2026-12-22)
      return { feasible: false, ...b, twoRow: yield* twoRowOf(b), margin: margin(s, obs), reason: `LED 개수를 늘려도 폭 목표에 못 닿음 — 길이가 가장 적게 통과하는 ${layoutText(b)}: 길이 균일도 ${fmtJudge(s.Ulen)}${s.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(s.Uwid)}`} — 폭 방향 확산 부족: ③ 형상 또는 Milky 상향 권장`, alts: [], evals: evals + e2, atCount: at2, limit };
    }
  }
  // 안쪽 풀이가 못 닿으면 가장 가까운 안(차이가 작으면 적은 개수)
  const top = inner && miss.length ? Math.max(...miss.map((r) => r.margin)) : -Infinity, near = miss.filter((r) => r.margin >= top - 0.01);
  const fewest = () => { const T = Math.min(...near.map((r) => r.total)); return near.filter((r) => r.total === T).reduce((a, r) => (better(r, a) ? r : a)); };
  const b0 = inner && near.length ? { ...fewest(), nRow: fewest().n } : nearestRow(miss.map((r) => ({ ...r, nRow: r.n, n: r.total, j: r.rows - 1 })), obs, nMax);
  if (b0.nRow == null) return { feasible: false, n: nMax, rows: 1, rowGap: 0, total: nMax, positions: [], kind: 'uniform', pitch: 0, stats: null, eff: NaN, margin: -Infinity, reason: '평가할 수 있는 배치가 없음 — 관측면·LED 를 확인하세요', alts: [], evals, atCount };
  const b1 = strip({ ...b0, n: b0.nRow }); delete b1.nRow; delete b1.j;
  const up = ledFirstUp(b1, miss), b = up === b1 ? b1 : strip(up);   // LED 우선(2026-12-22 사용자): 한 단계 늘려 0.5%p 이상 오르는 동안 개수를 늘림 — 모자란 만큼만 Milky
  const st = b.stats, wid = st?.Uwid != null && st.Uwid - obs.targetWid < st.Ulen - obs.targetLen;
  const reason = `${timedOut ? '시간 제한 안에서' : `LED 총 ${nMax}개까지`} 배치를 바꿔도 목표 미달 — 가장 가까운 ${layoutText(b)}: 길이 균일도 ${fmtJudge(st.Ulen)}${st.Uwid == null ? '' : ` · 폭 균일도 ${fmtJudge(st.Uwid)}`} — ${wid ? '폭 방향 확산 부족: ③ 형상 또는 Milky 상향 권장' : '길이 방향 리플·끝 어두움: Milky 상향 또는 LED–커버 거리 확대 권장'}`;
  return { feasible: false, ...b, twoRow: yield* twoRowOf(b), reason, alts: [], evals, atCount, limit: null };
}
