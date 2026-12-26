// 관측 집계·판정 — spec 2026-10-14 §5 (P3 설계 결정 5·6).
// 광자가 관측면을 나간 지점을 기억했다가(onExit), 그 광자가 관측 방향 ±cone 으로 탈출(onEscape)하면 그 지점의 (s,w) 셀에 더한다.
// runMC3D 는 광자를 하나씩 끝까지 추적하므로, onEscape 직전의 마지막 onExit 가 그 광자의 마지막 출사다.

// 격자: s 칸 = obs.cellS ?? max(1, L/100), w 칸 = obs.cellW ?? max(0.5, 최대폭/8). obs.cell 이 있으면 둘 다 그 값(구버전 호환).
// 셀 면적은 래스터 마스크를 걸으며 구한다(곡선·테이퍼·꺾인 영역에서 (s,w) 셀의 실제 면적은 ds·cw 가 아님).
// w 격자 폭은 영역의 최대 국소 폭(래스터 거리장 최댓값) + 2칸. 유효 = 면적 ≥ 0.5·ds·cw.
// 2D 분포·1D 프로파일 화질 = 정사각 칸 크기(2026-10-30): 저 1.5 · 중 1.0 · 고 0.5 mm — 칸이 작을수록 칸당 광자가 줄어 같은 정확도까지 광자가 더 필요.
// 짧은 면은 길이 10칸 이상, 좁은 면은 폭 4칸 이상이 되게 그 방향만 더 잘게(판정에 칸 수가 모자라지 않게)
// 판정 노이즈(2026-11-03) — 균일도(칸 최저÷최고)는 노이즈만큼 낮게 나옴(실측 같은 설계: 노이즈 1% 0.78~0.79, 0.5% 0.81). 그래서 목표 바로 아래(JUDGE_BAND 안) 미달은 0.5% 까지 계산해 판정. 통과는 더 계산해도 오르기만 하고, 먼 미달은 안 바뀌니 그대로
export const JUDGE_NOISE = 0.005, JUDGE_BAND = 0.03, JUDGE_MS = 300000;   // JUDGE_MS = 최적화에서 0.5% 재계산 한도 5분(2026-11-17 사용자)
export function nearTarget(s, obs) {
  if (!s || s.empty || !Number.isFinite(s.Ulen)) return false;
  const m = Math.min(s.Ulen - obs.targetLen, s.Uwid == null ? Infinity : s.Uwid - obs.targetWid);
  return m < 0 && m >= -JUDGE_BAND;
}
// 겨우 통과(목표와의 차이 < 표준오차 2배)는 판정 오차(표준오차) ±1.0%p 까지(2026-11-17 사용자 — 노이즈 2% 판정이 같은 설계에서 78.6% / 80.3% 로 갈림, 1%p 낮은 안이 통과로 나올 확률 약 16%)
// 오차는 노이즈에 비례 → 필요한 노이즈 = 지금 노이즈 × PASS_SE ÷ 지금 오차(근처인 방향 중 큰 쪽) · 0.5% 아래로는 안 감 · 최적화에서는 PASS_MS(3분) 한도
export const PASS_SE = 0.01, PASS_MS = 180000;
export function sharpNoise(s, obs) {
  if (nearTarget(s, obs)) return JUDGE_NOISE;
  if (!s || s.empty || !Number.isFinite(s.Ulen) || !(s.relNoise > 0)) return null;
  const j = judgeStats(s, obs);
  if (j.all !== 'near') return null;
  const seOf = (v, se) => (Number.isFinite(se) && se > 0 ? se : s.relNoise * v);
  const se = Math.max(j.len === 'near' ? seOf(s.Ulen, s.seLen) : 0, j.wid === 'near' ? seOf(s.Uwid, s.seWid) : 0);
  return se > PASS_SE ? Math.max(JUDGE_NOISE, (s.relNoise * PASS_SE) / se) : null;
}
export const judgeNoise = (s, obs, noise) => { const t = sharpNoise(s, obs); return t == null ? noise : Math.min(noise, t); };
// 화면 판정(2026-11-04) — 목표와의 차이가 노이즈보다 작으면 통과·미달을 가를 수 없어 '근처'. 같은 설계 고화질 3회 실측 0.7925 · 0.802 · 0.8027(표준오차 ≈ 0.004) → 표준오차의 2배.
// 표시만 바꿈 — 최적화의 후보 선택(margin)은 그대로
export const NEAR_SE = 2;
export const uBand = (v, se, relNoise) => NEAR_SE * (Number.isFinite(se) && se > 0 ? se : Number.isFinite(relNoise) && relNoise > 0 ? relNoise * v : 0);
export const uVerdict = (v, t, se, relNoise) => (!Number.isFinite(v) || !Number.isFinite(t) ? '' : Math.abs(v - t) < uBand(v, se, relNoise) ? 'near' : v + 1e-9 >= t ? 'ok' : 'bad');
// 길이·폭 판정 + 전체(하나라도 미달 = bad, 아니면 하나라도 근처 = near)
export function judgeStats(s, obs) {
  if (!s || s.empty) return { len: '', wid: '', all: '' };
  if (s.preview) return { len: 'preview', wid: 'preview', all: 'preview' };   // 미리보기(칸 3 mm · 노이즈 2%) = 판정 안 함
  const len = uVerdict(s.Ulen, obs.targetLen, s.seLen, s.relNoise), wid = s.Uwid == null ? '' : uVerdict(s.Uwid, obs.targetWid, s.seWid, s.relNoise);
  return { len, wid, all: len === 'bad' || wid === 'bad' ? 'bad' : len === 'near' || wid === 'near' ? 'near' : 'ok' };
}
// 분명한 미달(2026-12-26 사용자: 미달이 분명한 후보에 몇 분씩 쓰지 않음) — 한 방향이라도 오차 2배에 노이즈로 낮게 나오는 몫(노이즈 1배)까지 더해도 목표 아래.
// 묶음 10개로 잰 오차는 우연히 작을 수 있어 노이즈 × 값보다 작게는 안 봄. 판정이 아니라 중간 후보의 재계산을 멈추는 데만 씀(최종안은 끝까지 계산)
export function clearMiss(s, obs) {
  if (!s || s.empty || !(s.relNoise > 0)) return false;
  const one = (v, t, se) => Number.isFinite(v) && t > 0 && v + NEAR_SE * Math.max(Number.isFinite(se) ? se : 0, s.relNoise * v) + s.relNoise < t;
  return one(s.Ulen, obs.targetLen, s.seLen) || one(s.Uwid, obs.targetWid, s.seWid);
}
export const missWatch = (obs) => { let n = 0; return (s) => (n = clearMiss(s, obs) ? n + 1 : 0) >= 2; };   // 계산 도중 확인: 연속 두 번 분명할 때만
// 균일도 표시 — 미달인데 반올림하면 목표와 같아 보일 때만 세 자리(0.795 ✕)
// 균일도 표시 = 내림(판정과 엇갈리지 않게, results-panel.fmtU 와 같음) — 카드는 반올림, 화면은 내림이라 같은 0.7886 이 0.79 와 0.78 로 달랐음(2026-11-05)
// 균일도 표시(2026-11-08) = % 소수 한 자리, 0.1% 단위 내림(판정과 같은 쪽으로) — 어디서나 이 셋만 씀
export const flU = (v) => Math.floor(v * 1000 + 1e-9) / 1000;
// 화면 표시 전용. 후보 키와 적용 값에는 원래 수치를 유지한다.
const milkyFormat = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtMilky = v => Number.isFinite(v) ? milkyFormat.format(v) : '–';
export const fmtJudge = (v) => (!Number.isFinite(v) ? '–' : `${(flU(v) * 100).toFixed(1)}%`);
export const fmtTg = (t) => (!Number.isFinite(t) ? '–' : `${+(t * 100).toFixed(1)}%`);   // 목표(입력값 그대로, 80%)
export const fmtDp = (d) => (!Number.isFinite(d) ? '–' : `${d >= 0 ? '+' : '−'}${(Math.round(Math.abs(d) * 1000) / 10).toFixed(1)}%p`);   // 차이
export const GRID_QUALITY = { low: { cell: 1.5 }, mid: { cell: 1 }, high: { cell: 0.5 }, preview: { cell: 3 } };   // preview = 광효율 1% 미만 자동 미리보기(2026-11-18, 판정 안 함)
export function autoCells(L, width, quality) {
  const c = (GRID_QUALITY[quality] ?? GRID_QUALITY.low).cell;
  return { cellS: Math.min(c, L / 10), cellW: Math.min(c, width / 4) };
}
// 면의 최대 반폭(중심선에서 가장 먼 점) mm
const maxHalfOf = (line) => { const R = line.data.raster; let dtMax = 0; for (let k = 0; k < R.mask.length; k++) if (R.mask[k] && R.dt[k] > dtMax) dtMax = R.dt[k]; return Math.max(line.width / 2, dtMax * R.cell); };
// 자동 폭 칸(좁은 면 = 가장자리 제외 뒤 남은 띠 ÷ 4, 최소 0.2 mm) — 화면의 '자동' 안내도 같은 값
// 가장자리 제외(2026-11-18 사용자: 2~3 mm 좁은 면은 폭의 10% 정도) = min(설정값, 폭 × 10%) — 폭 5 mm 이상(기본 0.5 mm)은 그대로
export const EDGE_FRAC = 0.1, NARROW_W = 5;
// 10% 상한은 폭 5 mm 미만 좁은 면만(2026-12-22 사용자: 폭 16 mm 면에 3 mm 를 넣어도 1.6 mm 에서 막혀 가장자리 제외가 안 되는 것처럼 보였음)
export const edgeOf = (line, obs) => { const e = obs.edgeExcl ?? 0.5, w = line?.width; return Number.isFinite(w) && w > 0 && w < NARROW_W ? Math.min(e, EDGE_FRAC * w) : e; };
// 판정하는 관측면 크기(순수, 2026-12-22 사용자: 가장자리를 빼면 판정 크기를 보여야 함) — 길이 − 2·제외(닫힌 링은 끝이 없어 그대로) × 폭 − 2·제외
export const judgeSize = (ln, edge) => (ln && Number.isFinite(ln.length) && Number.isFinite(ln.width) ? { len: Math.max(0, ln.closed ? ln.length : ln.length - 2 * (edge || 0)), wid: Math.max(0, ln.width - 2 * (edge || 0)) } : null);
export const narrowBand = (maxHalf, edge, cell) => { const band = 2 * (maxHalf - edge); return band > 0 && band / cell < 4 - 1e-9 ? band : 0; };
// 넓은 면(2026-12-16 사용자: 화질에 따라 균일도가 급격하게 변하면 안 됨) = 판정 띠를 화질 칸에 가장 가까운 개수로 나눔 → 칸 경계가 늘 띠 가장자리에 맞음.
// 전에는 면 폭에 따라 가장자리 칸이 들어가기도 빠지기도 해 이웃 화질 사이가 13%p 까지 뛰었음. 좁은 면은 예전 그대로(÷ 4, 최소 0.2 mm)
const fitCell = (maxHalf, edge, cell) => { const band = 2 * (maxHalf - edge); return !(band > 0) ? cell : narrowBand(maxHalf, edge, cell) ? Math.max(band / 4, 0.2) : band / Math.round(band / cell); };
export function autoWidthCell(line, obs) {
  const mh = maxHalfOf(line);
  return fitCell(mh, edgeOf(line, obs), autoCells(line.length, 2 * mh, obs.quality).cellW);
}
// 저장된 계산 결과(seed)를 이 격자에 그대로 쓸 수 있는지 — 칸 수가 같아도 칸 위치가 다르면 안 됨. 격자 기록이 없는 파일은 넓은 면 칸 맞춤 전 것
export const gridTag = (G) => ({ nw: G.nw, cell: G.cell, w0: G.w0 });
export const sameGrid = (seed, G) => !!seed && seed.nCell === G.ns * G.nw && (seed.grid ? seed.grid.nw === G.nw && Math.abs(seed.grid.cell - G.cell) < 1e-6 && Math.abs(seed.grid.w0 - G.w0) < 1e-6 : !(seed.noGrid && G.wideFit));
export function tallyGeometry(line, obs) {
  const edge = edgeOf(line, obs), L = line.length, R = line.data.raster;
  const maxHalf = maxHalfOf(line);
  const ac = autoCells(L, 2 * maxHalf, obs.quality), cellS = obs.cell ?? obs.cellS ?? ac.cellS;
  let cell = obs.cell ?? obs.cellW ?? ac.cellW;   // cell = w 칸
  const ns = Math.max(1, Math.round(L / cellS)), ds = L / ns;
  let nw = Math.ceil((2 * (maxHalf + 2 * cell)) / cell), w0 = -nw * cell / 2;
  // 좁은 면(2026-11-18 사용자: 2 mm 링의 폭 방향을 제대로 인식 못 함) — 가장자리 제외 뒤 남은 띠에 자동 칸이 4개 미만이면 띠를 4칸으로 나누고(최소 0.2 mm)
  // 칸 경계를 띠 가장자리에 맞춤. 전에는 칸이 띠에 걸쳐 절반 넘게 들어간 열이 1~2개뿐이라 폭 판정이 안 되거나 틀렸음. 칸을 직접 지정한 면은 그대로
  // 넓은 면도 같은 맞춤(2026-12-16, fitCell)
  const band = 2 * (maxHalf - edge), fit = obs.cell == null && obs.cellW == null && band > 0, wideFit = fit && !narrowBand(maxHalf, edge, cell);
  if (fit) {
    cell = fitCell(maxHalf, edge, cell);
    const nb = Math.max(1, Math.round(band / cell)), k = Math.ceil((maxHalf + 2 * cell - band / 2) / cell);
    nw = nb + 2 * k; w0 = -band / 2 - k * cell;
  }
  // 관측 거리(2026-11-30) — 퍼짐을 보도록 2D 격자를 폭 양쪽으로 min(거리, 5×폭) 넓힘(판정 칸은 면 안 그대로)
  //   닫힌 라인은 안쪽으로 중심(반경 ≈ L/2π)을 넘으면 반대편 칸과 겹쳐 그려지므로 넘지 않게
  const dist = distOf(line, obs), wNow = Math.max(Math.abs(w0), Math.abs(w0 + nw * cell));
  const room = line.closed ? Math.max(0, L / (2 * Math.PI) - wNow) : Infinity;
  //   obs.screenW(2026-11-30 사용자: 크기 조절) = 면 양옆으로 넓힐 폭 mm — 빈칸 = 자동
  const want = Number.isFinite(obs.screenW) && obs.screenW >= 0 ? obs.screenW : Math.min(dist, 5 * Math.max(1, line.width || 2 * maxHalf));
  const ext = dist ? Math.floor(Math.min(want, room) / cell) : 0;
  nw += 2 * ext; w0 -= ext * cell;
  const area = new Float64Array(ns * nw), areaAll = new Float64Array(ns * nw), pa = R.cell * R.cell, pixOk = new Uint8Array(R.nx * R.ny);
  let sMin = Infinity, sMax = -Infinity;   // 판정하는 픽셀의 길이 범위 mm — 폭 판정 구간의 바탕(래스터 기준이라 화질과 무관)
  // areaAll·validAll = 면 전체(가장자리 제외 없음, 2026-11-02) — 2D 표시·TXT 용. 판정(area·valid·acc)은 그대로
  for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) {
    const k = j * R.nx + i;
    if (!R.mask[k]) continue;
    {
      const [s, w] = line.toSW(R.x0 + (i + 0.5) * R.cell, R.y0 + (j + 0.5) * R.cell), wj = Math.floor((w - w0) / cell);
      let si = Math.floor(s / ds);
      if (line.closed) si = ((si % ns) + ns) % ns;
      if (si >= 0 && si < ns && wj >= 0 && wj < nw) areaAll[si * nw + wj] += pa;
    }
    if ((R.dt[k] - 0.5) * R.cell < edge - 1e-9) continue;
    const [s, w] = line.toSW(R.x0 + (i + 0.5) * R.cell, R.y0 + (j + 0.5) * R.cell);
    if (!line.closed && (s < edge || s > L - edge)) continue;
    pixOk[k] = 1; sMin = Math.min(sMin, s); sMax = Math.max(sMax, s);
    let si = Math.floor(s / ds);
    if (line.closed) si = ((si % ns) + ns) % ns; else if (si < 0 || si >= ns) continue;
    const wj = Math.floor((w - w0) / cell);
    if (wj < 0 || wj >= nw) continue;
    area[si * nw + wj] += pa;
  }
  const valid = new Uint8Array(ns * nw);
  // 유효 = 가장자리 제외 뒤 남은 길이(sLen) 기준 면적 절반 이상(2026-11-02) — 칸 전체 기준이면 끝 칸이 화질에 따라 빠져 균일도가 갈렸음(예: 1 mm 칸만 어두운 끝 구간을 건너뜀).
  // 남은 길이가 칸의 25% 미만인 끝 조각은 뺌(면적이 작아 노이즈만 큼)
  for (let i = 0; i < ns; i++) {
    const sLen = line.closed ? ds : Math.min((i + 1) * ds, L - edge) - Math.max(i * ds, edge);
    if (sLen < 0.25 * ds - 1e-9) continue;
    // 기준 = 그 행의 꽉 찬 칸 면적(2026-11-02) — 면적은 픽셀 수로 세어 행마다 몇 % 흔들림. 고정값과 비교하면 폭 가장자리 칸이 딱 절반 걸칠 때 일부 행만 빠져
    // 그 행이 튀었음(어두운 가장자리 제외 → LED 봉우리가 불규칙해 보이고 균일도가 낮게 나옴). 꽉 찬 칸이 없는 행(좁은 면)은 고정값 그대로
    const nominal = sLen * cell; let full = 0;
    for (let j = 0; j < nw; j++) full = Math.max(full, area[i * nw + j]);
    const need = full >= 0.8 * nominal ? 0.495 * full : 0.5 * nominal;
    for (let j = 0; j < nw; j++) { const k = i * nw + j; if (area[k] > 0 && area[k] >= need) valid[k] = 1; }
  }
  const validAll = new Uint8Array(ns * nw);
  for (let k = 0; k < validAll.length; k++) if (areaAll[k] >= 0.1 * ds * cell) validAll[k] = 1;   // 면이 칸의 10% 이상 걸치면 값을 냄(더 작은 조각은 노이즈만 큼)
  if (dist) { areaAll.fill(ds * cell); validAll.fill(1); }   // 띄운 평면 = 빈 곳 없는 스크린(2D 표시 전용)
  // pixOk: 집계 가능한 래스터 픽셀(마스크 안, 경계에서 edgeExcl 이상, 열린 라인이면 끝 제외) — 집계기가 래스터 없이(Worker) 쓰도록 G 에 담음
  // wideFit = 넓은 면 칸 맞춤(2026-12-16) 격자 — 그 전에 저장된 결과와 칸 위치가 다름(sameGrid)
  return { ns, nw, ds, cell, w0, wideFit, valid, area, validAll, areaAll, L, closed: line.closed, span: !line.closed && sMax > sMin ? [Math.max(0, sMin - R.cell / 2), Math.min(L, sMax + R.cell / 2)] : null, winS: obs.winS ?? Math.max(5, L / 10), pix: { x0: R.x0, y0: R.y0, cell: R.cell, nx: R.nx, ny: R.ny }, pixOk, pixAll: R.mask };
}

// 휘도(cd/m²)·필요 광속을 재는 각도(2026-11-11, 사용자 확정) — 판정·2D 외관의 보는 각도(obs.cone)와 따로 항상 ±10°
export const LUM_CONE = 10;

// rw = { C: rwCoeffs 결과 } | null — 있으면 관측 셀에 집계되는 탈출마다 Milky 격자 j 별 가중 w·f_j 도 더한다(acc 와 같은 셀 배열을 격자 수만큼 이어 붙임)
// virtual = 관측 부품이 빛 계산에서 빠짐(2026-11-05) — 면을 지나는 출사가 없으니 탈출 광선이 관측 평면을 지나는 점에서 잼(관측면 위치는 라인 인식 값 그대로)
// obs.dist > 0 = 관측 거리(2026-11-30 사용자: 멀리 떨어진 곳의 광분포) — 관측면 출사 광선을 관측면에서 dist mm 띄운 평면(보는 방향에 수직)까지 곧게 연장해
//   같은 (s,w) 격자(관측면을 보는 방향으로 옮긴 모양)에 셈. 스크린 조도라서 보는 각도(cone)는 안 거름(휘도 ±10° 는 그대로). 범위 밖에 떨어진 빛은 안 셈
//   원통 옆면(곡면 관측)은 평면으로 띄울 수 없어 거리를 쓰지 않음
export const obsDist = (obs) => (Number(obs?.dist) > 0 ? Number(obs.dist) : 0);
const distOf = (line, obs) => (line?.data?.surface === 'cylinder' ? 0 : obsDist(obs));
export function makeAccumulator(G, line, obs, rw = null, { virtual = false, wide = null } = {}) {   // wide = 확산 관측면 Map('부품|면' → 0~1) — 보는 각도 밖 빛을 그 비율만큼 셈(2026-12-01, 광택면은 목록에 없음 = ±보는 각도)
  const dist = distOf(line, obs), nP = line.frame.d, hP = virtual || dist ? (([a, b, c]) => a * nP[0] + b * nP[1] + c * nP[2])(line.to3D(0, 0, 0)) + dist : 0;
  const faces = new Set(obs.faces.map((f) => `${f.part}|${f.face}`)), d = obs.dir ?? line.frame.d, cosC = Math.cos(((obs.cone ?? 10) * Math.PI) / 180), cosL = Math.cos((LUM_CONE * Math.PI) / 180);
  const R = G.pix, nCell = G.ns * G.nw, acc = new Float64Array(nCell), accAll = new Float64Array(nCell), cnt = new Uint32Array(nCell);
  const C = rw?.C ?? null, nJ = C ? C.n : 0, racc = C ? new Float64Array(nJ * nCell) : null, sf = C ? new Float64Array(nJ) : null, sf2 = C ? new Float64Array(nJ) : null;
  let lx = 0, ly = 0, lz = 0, has = false, lp = -1, nRw = 0, lumEsc = 0;
  const cosTo = (x, y, z, dx, dy, dz) => { const q = obs.localDir && line.normalAt ? line.normalAt([x, y, z]) : d; return dx * q[0] + dy * q[1] + dz * q[2]; };
  const acc_ = {
    acc, accAll, cnt,
    get rw() { return C ? { acc: racc, sf, sf2, n: nRw } : null; },
    get lumEsc() { return lumEsc; },   // 관측면(제외 구역 뺌)에서 ±LUM_CONE 안으로 나간 광량
    // p = 광자 번호(runMC3D 가 마지막 인자로 전달). 탈출 광자가 마지막 출사 광자와 같을 때만 집계 — 흡수·소실된 광자의 낡은 출사점을 쓰지 않는다.
    onExit(part, face, x, y, z, dx, dy, dz, w, p) { has = faces.has(`${part}|${face}`); lx = x; ly = y; lz = z; lp = p; },
    // 관측면 = 검출면(2026-11-30 사용자: 어떤 면이든, 면 상태와 상관없이 그 면에 보이는 광분포) — runMC3D onCross: 바깥에서 닿는 빛(투명·불투명·코팅 같음) + 안에서 나오는 빛.
    // 보는 각도 = |공기 쪽 방향 · 보는 방향| (양쪽 같은 기준). 관측 거리 = 그 광선을 곧게 이어 띄운 평면을 지나는 점(나가는 빛은 앞, 닿는 빛은 지나온 쪽)
    onCross(part, face, x, y, z, dx, dy, dz, w, p, entering, tL = 0, tK = 0) {
      if (!faces.has(`${part}|${face}`)) return false;
      const c = Math.abs(cosTo(x, y, z, dx, dy, dz)), inO = dist || c >= cosC ? 1 : (wide?.get(`${part}|${face}`) ?? 0), inL = c >= cosL;
      if (!inO && !inL) return false;
      if (dist) {
        const dn = dx * nP[0] + dy * nP[1] + dz * nP[2]; if (Math.abs(dn) < 1e-9) return false;
        const t = (hP - (x * nP[0] + y * nP[1] + z * nP[2])) / dn;
        return !!add(x + t * dx, y + t * dy, z + t * dz, w, tL, tK, inO, inL);
      }
      return !!add(x, y, z, w, tL, tK, inO, inL, inO === 1 ? null : C?.wide?.get(`${part}|${face}`));   // 재가중 후보별 넓힘 비율
    },
    onEscape(x, y, z, dx, dy, dz, w, p, tL = 0, tK = 0) {   // tL/tK 는 runMC3D 의 track 옵션이 줌 — rw 인데 track 없으면 모든 f = 1
      if (!has || lp !== p) {
        if (!virtual) return;
        const dn = dx * nP[0] + dy * nP[1] + dz * nP[2];
        const c = cosTo(x, y, z, dx, dy, dz), inO = dist ? true : c >= cosC, inL = c >= cosL;
        if (!(dn > 1e-9) || !(inO || inL)) return;
        const t = (hP - (x * nP[0] + y * nP[1] + z * nP[2])) / dn;
        return t >= -1e-6 ? add(x + t * dx, y + t * dy, z + t * dz, w, tL, tK, inO, inL) : undefined;
      }
      has = false;
      const c = cosTo(lx, ly, lz, dx, dy, dz), inO = dist ? true : c >= cosC, inL = c >= cosL;
      if (!inO && !inL) return;
      if (dist) {   // 출사점에서 탈출 방향으로 띄운 평면까지(GPU 도 출사점·탈출 방향을 줌 → CPU 와 같은 규칙)
        const dn = dx * nP[0] + dy * nP[1] + dz * nP[2]; if (!(dn > 1e-9)) return;
        const t = (hP - (lx * nP[0] + ly * nP[1] + lz * nP[2])) / dn;
        return t >= -1e-6 ? add(lx + t * dx, ly + t * dy, lz + t * dz, w, tL, tK, inO, inL) : undefined;
      }
      return add(lx, ly, lz, w, tL, tK, inO, inL);   // 판정에 집계했으면 true(광경로 집계용)
    },
  };
  // 점 → (s,w) 칸에 더함. 점을 래스터 픽셀 중심으로 맞춘 뒤 분류 — 면적(area)을 픽셀 단위로 센 것과 같은 이산화라서 편향이 없다.
  function add(lx, ly, lz, w, tL, tK, inO, inL, wJ = null) {   // inO = 판정 각도 안(1·true) · 확산면 각도 밖은 0~1 비율, inL = 휘도 각도 안
    const wO = inO === true ? 1 : +inO || 0;
    let counted = false;
    {
      const [qx, qy] = line.to2D([lx, ly, lz]), pi = Math.floor((qx - R.x0) / R.cell), pj = Math.floor((qy - R.y0) / R.cell);
      const inR = pi >= 0 && pj >= 0 && pi < R.nx && pj < R.ny, pk = pj * R.nx + pi, inFace = inR && (G.pixAll ? G.pixAll[pk] : G.pixOk[pk]);
      if (!inFace) {   // 관측 거리: 면 밖에 떨어진 빛 = 넓힌 2D 칸에만(판정 안 함)
        if (!dist || !inO) return;
        const [s, ww] = line.toSW(qx, qy); let i = Math.floor(s / G.ds);
        if (G.closed) i = ((i % G.ns) + G.ns) % G.ns; else if (i < 0 || i >= G.ns) return;
        const j = Math.floor((ww - G.w0) / G.cell);
        if (j >= 0 && j < G.nw) accAll[i * G.nw + j] += w * wO;
        return false;
      }
      const [s, ww] = line.toSW(R.x0 + (pi + 0.5) * R.cell, R.y0 + (pj + 0.5) * R.cell);
      let i = Math.floor(s / G.ds);
      if (G.closed) i = ((i % G.ns) + G.ns) % G.ns; else if (i < 0 || i >= G.ns) return;
      const j = Math.floor((ww - G.w0) / G.cell);
      if (j < 0 || j >= G.nw) return;
      const k = i * G.nw + j;
      if (inO) accAll[k] += w * wO;
      if (!G.pixOk[pk]) return;   // 면적(area)과 같은 규칙 — 제외 구역 광자는 판정에 세지 않음(면 전체 accAll 에만)
      if (inL) lumEsc += w;
      if (!inO) return;
      acc[k] += w * wO; cnt[k]++;
      counted = true;
      if (C) {
        nRw++;
        for (let g = 0; g < nJ; g++) { const f = Math.exp(tK * C.lr[g] - C.dm[g] * tL); racc[g * nCell + k] += w * (wJ ? wJ[g] : wO) * f; sf[g] += f; sf2[g] += f * f; }
      }
    }
    return counted;
  }
  return acc_;
}

// accs: 배치별 누적(같은 광자 수). 값 = 셀 출사/면적(상대 휘도).
// 길이 균일도: s 칸별(폭 방향 유효 셀 면적가중 평균)의 min/max. 폭 균일도: s 창(길이 winS, 유효 s 범위를 균등 분할, 닫힌 경로는 순환)마다
//   창 평균 폭 프로파일(w 칸별 Σ출사/Σ면적, 창 안 면적이 가득 찬 값의 ≥ 50% 인 w 칸만)의 min/max 를 구하고 그 최저를 취한다.
// relNoise = U 를 만드는 값들의 노이즈: 길이 프로파일 s 칸(폭 방향 합) · 폭 판정 창의 w 칸(창 안 s 합) 각각 (배치 간 표준편차/평균)/√B 의 중앙값 중 큰 쪽
//   — min/max 의 낮은 쪽 편향을 만드는 노이즈의 크기. 예전엔 2D 칸 하나하나의 노이즈가라, 관측면이 좁고 효율이 낮으면(ㄱ자 Milky 출구 등)
//   필요한 광자가 수억 개가 되어 수렴하지 않았다(2026-10-28). relNoiseCell = 2D 칸 노이즈(색지도 얼룩 참고용).
// 영역 균일도(2026-11-12, 표시 전용) — rect = { s0, s1, w0, w1 } mm. 격자를 칸 경계로 잘라(바깥쪽으로 맞춤) tallyStats 를 그대로 부름 → 판정과 같은 식.
// 반환 = tallyStats 결과 + { cells:[i0,i1,j0,j1], mm:[s0,s1,w0,w1], meanRatio(영역 평균 / 전체 평균) }
export function regionStats(G, accs, obs, rect) {
  const cl = (v, n) => Math.max(0, Math.min(n, v));
  let i0 = cl(Math.floor(rect.s0 / G.ds + 1e-9), G.ns), i1 = cl(Math.ceil(rect.s1 / G.ds - 1e-9), G.ns);
  let j0 = cl(Math.floor((rect.w0 - G.w0) / G.cell + 1e-9), G.nw), j1 = cl(Math.ceil((rect.w1 - G.w0) / G.cell - 1e-9), G.nw);
  if (i1 <= i0) { i1 = Math.min(G.ns, i0 + 1); i0 = i1 - 1; }
  if (j1 <= j0) { j1 = Math.min(G.nw, j0 + 1); j0 = j1 - 1; }
  const ns = i1 - i0, nw = j1 - j0;
  const crop = (a) => { const o = new a.constructor(ns * nw); for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) o[i * nw + j] = a[(i0 + i) * G.nw + j0 + j]; return o; };
  const g = { ...G, ns, nw, valid: crop(G.valid), area: crop(G.area), w0: G.w0 + j0 * G.cell, L: ns * G.ds, closed: false, validAll: undefined, areaAll: undefined, span: null };
  if (obs?.smooth) { accs = smoothAccs(G, accs, obs); obs = { ...obs, smooth: '' }; }   // 평활은 자르기 전 전체 격자에서(판정 지도와 같은 값)
  const sub = accs.map(crop), st = tallyStats(g, sub, obs);
  const avg = (gg, as) => { let s = 0, ar = 0; for (const a of as) for (let k = 0; k < a.length; k++) if (gg.valid[k]) { s += a[k]; ar += gg.area[k]; } return ar > 0 ? s / ar : NaN; };
  // 면적 균일도(2026-11-13 사용자) = 영역 안 칸 밝기(칸 합 ÷ 칸 면적) 최소/최대 — 길이·폭 단면 평균이 아니라 칸 하나하나
  let mn = Infinity, mx = -Infinity;
  for (let k = 0; k < ns * nw; k++) if (g.valid[k] && g.area[k] > 0) { let v = 0; for (const a of sub) v += a[k]; v /= g.area[k]; mn = Math.min(mn, v); mx = Math.max(mx, v); }
  const Uarea = mx > 0 && Number.isFinite(mn) ? mn / mx : null;
  return { ...st, Uarea, cells: [i0, i1, j0, j1], mm: [i0 * G.ds, i1 * G.ds, G.w0 + j0 * G.cell, G.w0 + j1 * G.cell], meanRatio: avg(g, sub) / avg(G, accs) };
}
// ---- 노이즈 보정 추정(2026-11-15) — 빠른 검토 값에만 씀(판정 값 Ulen·Uwid 는 그대로) ----
// 최저÷최고는 칸 노이즈만큼 낮게 나옴(실측, 링 조명 예제: 같은 설계 15만 광자 36% · 150만 62% — 광자를 늘릴수록 계속 오름).
// 칸 값을 주기 성분(DCT)으로 나눠 노이즈 수준(2·ln n × 노이즈 분산)을 넘는 성분만 남기고(LED 간격 리플·완만한 기울기),
// 남은 차이에서 이어진 칸이 함께 벗어난 곳(끝 어두움 같은 국소 모양, 4.5σ)을 되살린 뒤 최저÷최고를 냄.
// 실측(같은 예제): 15만 72.8% · 30만 73.3% · 75만 74.0% · 150만 72.4% — 광자 수와 무관하게 같은 값.
// 오차 = 묶음 하나씩 빼고 다시 낸 값의 퍼짐(잭나이프) ⊕ 노이즈에 묻혀 못 보는 리플 크기. vecs = 묶음마다 칸 값(NaN = 안 쓰는 칸)
const COS = new Map();
const cosTab = (n) => { let c = COS.get(n); if (!c) { c = new Float64Array(4 * n); for (let j = 0; j < 4 * n; j++) c[j] = Math.cos((Math.PI * j) / (2 * n)); if (COS.size > 8) COS.clear(); COS.set(n, c); } return c; };
export function denoiseProfile(mean, nv) {
  const n = mean.length, C = cosTab(n), M = 4 * n, Vn = nv.reduce((x, y) => x + y, 0) / n, thr = 2 * Math.log(n) * Vn, out = new Float64Array(n), w0 = Math.sqrt(1 / n), w1 = Math.sqrt(2 / n);
  let s0 = 0; for (let i = 0; i < n; i++) s0 += mean[i];
  out.fill(s0 / n);
  for (let k = 1; k < n; k++) {
    let s = 0; for (let i = 0, j = k; i < n; i++, j = (j + 2 * k) % M) s += mean[i] * C[j];
    const X = s * w1, p = X * X; if (!(p > thr)) continue;
    const Y = Math.sign(X) * Math.sqrt(p - Vn) * w1; for (let i = 0, j = k; i < n; i++, j = (j + 2 * k) % M) out[i] += Y * C[j];
  }
  for (const w of [16, 8, 4]) for (const off of [0, w >> 1]) for (let i = off; i + w <= n; i += w) {   // 국소 모양 되살리기
    let r = 0, v = 0; for (let q = i; q < i + w; q++) { r += mean[q] - out[q]; v += nv[q]; }
    v = Math.max(v, w * Vn);   // 광자가 적으면 칸별 분산 추정이 흔들림 — 전체 평균보다 작게 보지 않음
    if (v > 0 && Math.abs(r) > 4.5 * Math.sqrt(v)) for (let q = i; q < i + w; q++) out[q] += r / w;
  }
  // 계단(급한 밝기 변화) 양옆의 넘침을 자름(2026-11-18) — 노이즈는 최저·최고를 넓히기만 하므로 참 모양은 칸 평균의 최저~최고 안
  let lo = Infinity, hi = -Infinity; for (const v of mean) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < n; i++) out[i] = Math.min(hi, Math.max(lo, out[i]));
  return { out, hid: Math.sqrt((2 * thr) / n), w0 };
}
const estU = (vecs) => {
  const B = vecs.length, n = vecs[0].length, mean = [], nv = [];
  for (let i = 0; i < n; i++) { let s = 0, ok = true; for (const v of vecs) { if (!Number.isFinite(v[i])) { ok = false; break; } s += v[i]; } if (!ok) continue; const m = s / B; let q = 0; for (const v of vecs) q += (v[i] - m) ** 2; mean.push(m); nv.push(q / (B - 1) / B); }
  if (mean.length < 2) return null;
  const m = mean.reduce((x, y) => x + y, 0) / mean.length;
  if (!(m > 0)) return null;
  if (mean.length < 4) { const mx = Math.max(...mean); return { U: mx > 0 ? Math.min(...mean) / mx : 0, hid: Math.sqrt(nv.reduce((x, y) => x + y, 0) / nv.length) / m }; }
  const { out, hid } = denoiseProfile(mean, nv); let mn = Infinity, mx = -Infinity; for (const v of out) { if (v < mn) mn = v; if (v > mx) mx = v; }
  return { U: mx > 0 ? Math.max(0, mn) / mx : 0, hid: hid / m };
};
// groups = 창마다 vecs — 값 = 창 중 가장 낮은 추정값
export function debiasU(vecs, groups = null) {
  const G = groups ?? [vecs], B = G[0]?.length ?? 0;
  if (B < 3) return null;
  const one = (skip) => { let best = null; for (const g of G) { const r = estU(skip < 0 ? g : g.filter((_, b) => b !== skip)); if (r && (!best || r.U < best.U)) best = r; } return best; };
  const all = one(-1); if (!all) return null;
  const jk = []; for (let b = 0; b < B; b++) { const r = one(b); if (r) jk.push(r.U); }
  const jm = jk.reduce((x, y) => x + y, 0) / (jk.length || 1), seJ = jk.length > 1 ? Math.sqrt(((jk.length - 1) / jk.length) * jk.reduce((x, y) => x + (y - jm) ** 2, 0)) : 0;
  // 노이즈에 묻혀 못 본 리플(진폭 hid)이 있으면 균일도는 최대 2·hid 만큼 낮음 — 값은 그 절반만큼 낮추고 오차에 2·hid 를 넣음
  // (실측: Milky 5 · 10초에서 리플이 묻혀 100% 로 나왔음 — 그대로 두면 '유력' 으로 잘못 나옴)
  return { U: Math.max(0, all.U - all.hid), se: Math.hypot(seJ, 2 * all.hid) };
}
// 폭 = 가장 나쁜 창(판정 뜻 그대로). 창 하나는 광자가 적어 따로 보정이 안 되므로(실측: 0% 로 나옴) 폭 칸마다 창 값을 길이 방향으로 보정한 뒤
// 창별 최저÷최고를 냄(창 값은 길이 방향으로 완만 — 이웃 창의 광자를 함께 씀). cols[b][wi][j] · NaN = 안 쓰는 칸
const WID_TRUST = 0.25;
const widthEst = (colsB) => {
  const B = colsB.length, nWin = colsB[0].length, nw = colsB[0][0]?.length ?? 0, D = Array.from({ length: nWin }, () => new Float64Array(nw).fill(NaN));
  let hs = 0, hc = 0;
  for (let j = 0; j < nw; j++) {
    const idx = [], mean = [], nv = [];
    for (let wi = 0; wi < nWin; wi++) { let s = 0, ok = true; for (const c of colsB) { const v = c[wi][j]; if (!Number.isFinite(v)) { ok = false; break; } s += v; } if (!ok) continue; const m = s / B; let q = 0; for (const c of colsB) q += (c[wi][j] - m) ** 2; idx.push(wi); mean.push(m); nv.push(B > 1 ? q / (B - 1) / B : 0); }
    if (!idx.length) continue;
    const m = mean.reduce((x, y) => x + y, 0) / mean.length;
    // 이 칸의 창별 값을 믿을 수 있을 때만 길이 방향 변화를 씀 — 못 믿으면(못 보는 리플이 평균의 25% 이상) 모든 창의 평균으로(실측: Milky 5 · 10초에 폭 0%)
    const Vn = nv.reduce((x, y) => x + y, 0) / nv.length;
    let out = mean, hid = Math.sqrt(Vn);
    if (idx.length >= 4) { const r = denoiseProfile(mean, nv); if (m > 0 && r.hid / m < WID_TRUST) ({ out, hid } = r); else { out = mean.map(() => m); hid = Math.sqrt(Vn / idx.length); } }
    idx.forEach((wi, q) => { D[wi][j] = out[q]; });
    if (m > 0) { hs += hid / m; hc++; }
  }
  let U = Infinity, iWin = -1;
  D.forEach((row, wi) => { let mn = Infinity, mx = -Infinity, c = 0; for (const v of row) if (Number.isFinite(v)) { c++; if (v < mn) mn = v; if (v > mx) mx = v; } if (c < 2) return; const u = mx > 0 ? Math.max(0, mn) / mx : 0; if (u < U) { U = u; iWin = wi; } });
  return iWin < 0 ? null : { U, iWin, hid: hc ? hs / hc : 0 };
};
// 창마다 그 창의 폭 칸 평균으로 나눔(2026-11-18) — 길이 방향 밝기 차이(공통 경사)를 빼고 폭 모양만 보정하게.
// 그대로 보정하면 칸마다 경사가 다르게 잘려 끝 창이 틀어지고 폭 판정값이 실제보다 낮았음(실제 100% → 93.4%). 최저÷최고는 나눠도 같음
const perWindowRel = (colsB) => colsB.map((wins) => wins.map((row) => { let s = 0, c = 0; for (const v of row) if (Number.isFinite(v)) { s += v; c++; } const m = c ? s / c : NaN; return row.map((v) => (Number.isFinite(v) && m > 0 ? v / m : NaN)); }));
const debiasW = (colsB0) => {
  const B = colsB0.length; if (B < 3) return null;
  const colsB = perWindowRel(colsB0);
  const all = widthEst(colsB); if (!all) return null;
  const jk = []; for (let b = 0; b < B; b++) { const r = widthEst(colsB.filter((_, q) => q !== b)); if (r) jk.push(r.U); }
  const jm = jk.reduce((x, y) => x + y, 0) / (jk.length || 1), seJ = jk.length > 1 ? Math.sqrt(((jk.length - 1) / jk.length) * jk.reduce((x, y) => x + (y - jm) ** 2, 0)) : 0;
  return { U: all.U, se: Math.hypot(seJ, 2 * all.hid), iWin: all.iWin };   // 폭은 가장 나쁜 창을 고르는 것만으로 낮은 쪽이라 더 낮추지 않음
};
const estOf = (per, narrow) => {
  const L = debiasU(per.map((x) => x.p)), W = narrow ? null : debiasW(per.map((x) => x.cols));
  return L ? { Ulen: L.U, seLen: L.se, Uwid: W?.U ?? null, seWid: W?.se ?? null, iWin: W?.iWin ?? -1 } : null;
};
// 결과 격자 평활(2026-12-08 사용자) — LightTools 수신기 기본 smoothing 3 bin 과 맞춰 비교하려고. obs.smooth: ''(끔) | 'box3'(3칸 평균) | 'tri3'(3칸 1:2:1, 프로젝트 기본 — defs.js)
// 길이·폭 방향 각각 3칸(3×3). 밝기(값/면적)를 평활하고 면적을 다시 곱함 · 안 쓰는 칸은 이웃에서 빼고 있는 이웃끼리 다시 나눔 · 닫힌 경로는 길이 방향 순환
// 끔이면 받은 배열 그대로 반환. 실측 2026-12-08 flat-1row ±30°: UDS 폭 ±1/±2/±3 mm 99/54/5% → 1:2:1 평활 89/54/17% (LT 87/51/16%)
const SMOOTH_K = { box3: [1, 1, 1], tri3: [1, 2, 1] };
export function smoothAccs(G, accs, obs) {
  const K = SMOOTH_K[obs?.smooth]; if (!K) return accs;
  const { ns, nw, valid, area, closed } = G, n = ns * nw;
  const pass = (src, along) => {   // along: true = 길이(s) 방향
    const out = new Float64Array(n);
    for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) {
      const k = i * nw + j; if (!valid[k]) continue;
      let s = 0, w = 0;
      for (let d = -1; d <= 1; d++) {
        let ii = i, jj = j;
        if (along) { ii = i + d; if (closed) ii = (ii + ns) % ns; else if (ii < 0 || ii >= ns) continue; } else { jj = j + d; if (jj < 0 || jj >= nw) continue; }
        const q = ii * nw + jj; if (!valid[q]) continue;
        s += K[d + 1] * src[q]; w += K[d + 1];
      }
      out[k] = w > 0 ? s / w : 0;
    }
    return out;
  };
  return accs.map((a) => {
    const d = new Float64Array(n); for (let k = 0; k < n; k++) d[k] = valid[k] && area[k] > 0 ? a[k] / area[k] : 0;
    const b = pass(pass(d, true), false), o = new Float64Array(n);
    for (let k = 0; k < n; k++) o[k] = valid[k] ? b[k] * area[k] : 0;
    return o;
  });
}
// 판정 값 Ulen·Uwid = 노이즈 보정값(2026-11-15 사용자: 정밀 판정에도 보정값) · seLen·seWid = 그 오차. 그대로 값(최저÷최고)은 rawUlen·rawUwid.
// 묶음이 3개 미만이면 보정하지 않음(그대로 값)
// 폭 판정 구간(2026-12-16 사용자: 모든 화질에서 같은 mm 구간) — 판정하는 길이 범위를 winS 가까운 길이로 똑같이 나눔. 반환 [{ a, b }] mm(원래 면 기준)
// 전에는 길이 칸 수로 반올림해 저·중화질 8개 · 고화질 9개로 갈렸고, 어두운 곳이 한 구간에 들어가는지 둘로 나뉘는지에 따라 폭이 6%p 달랐음(로고 예제)
export function widthWindows(G) {
  const { ns, nw, ds, valid } = G, win = Math.max(G.winS ?? 5, ds);
  let a = 0, b = ns * ds;
  if (!G.closed) {
    if (G.span) [a, b] = G.span;
    else { const has = (i) => { for (let j = 0; j < nw; j++) if (valid[i * nw + j]) return true; return false; }; let i0 = 0, i1 = ns - 1; while (i0 < ns && !has(i0)) i0++; while (i1 > i0 && !has(i1)) i1--; a = i0 * ds; b = (i1 + 1) * ds; }
  }
  const len = b - a, n = Math.max(1, G.closed ? Math.round(len / win) : Math.floor(len / win + 1e-6));
  return Array.from({ length: n }, (_, k) => ({ a: a + (k * len) / n, b: a + ((k + 1) * len) / n }));
}
// 구간 [s0, s1)(칸 단위, 소수 가능)에 든 길이 줄과 그 비율 — 경계에 걸친 줄은 걸친 만큼. 닫힌 경로는 순환
export function rowShare(s0, s1, ns) {
  const o = [];
  for (let i = Math.floor(s0 + 1e-9); i < s1 - 1e-9; i++) { const f = Math.min(s1, i + 1) - Math.max(s0, i); if (f > 1e-9) o.push([((i % ns) + ns) % ns, f > 1 - 1e-9 ? 1 : f]); }
  return o;
}
export function tallyStats(G, accs, obs, cnts = null) {
  accs = smoothAccs(G, accs, obs);
  const B = accs.length, nCell = G.ns * G.nw, { ns, nw, ds, area, valid, full } = G;   // full = 칸이 가득 찼을 때 면적(대칭으로 접은 격자만, foldPlan) — 없으면 ds × cell
  let nValid = 0; for (let k = 0; k < nCell; k++) if (valid[k]) nValid++;
  const empty = { empty: true, profile: new Float64Array(ns).fill(NaN), map: new Float64Array(nCell), Ulen: 0, seLen: null, Uwid: null, seWid: null, sWorst: null, passLen: false, passWid: false, counted: 0, nbar: 0, relNoise: null, noiseWarn: true, win: null };
  if (nValid === 0) return empty;
  // s 창 분할 — 대칭으로 접은 격자(foldPlan)는 원래 면의 구간을 접어 넘김(G.wins). win = 원래 면의 줄 단위 [시작, 끝]
  const wins = G.wins ?? widthWindows(G).map(({ a, b }) => ({ win: [a / ds, b / ds], mid: (a + b) / 2, rows: rowShare(a / ds, b / ds, ns) }));
  const analyze = (a) => {   // a: 합산 또는 배치 누적(Float64Array)
    const p = new Float64Array(ns).fill(NaN);
    for (let i = 0; i < ns; i++) { let s = 0, ar = 0; for (let j = 0; j < nw; j++) if (valid[i * nw + j]) { s += a[i * nw + j]; ar += area[i * nw + j]; } if (ar > 0) p[i] = s / ar; }
    let mn = Infinity, mx = -Infinity; for (const v of p) if (Number.isFinite(v)) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    const Ulen = mx > 0 ? mn / mx : 0;
    let Uwid = Infinity, iWin = -1;
    const cols = [];   // 창별 w 칸 값(쓰지 않는 칸 = NaN — 배치끼리 같은 자리)
    wins.forEach(({ rows }, wi) => {
      const col = [], all = [];
      for (let j = 0; j < nw; j++) {
        let s = 0, ar = 0, fu = 0; for (const [i, f] of rows) { const k = i * nw + j; fu += f * (full ? full[k] : ds * G.cell); if (valid[k]) { s += f * a[k]; ar += f * area[k]; } }   // 쓰는 칸만(2026-12-16) — 안 쓰는 칸은 평활에서 빛이 0 이라 면적만 세면 폭이 낮게 나옴
        if (ar >= 0.5 * fu) { col.push(s / ar); all.push(s / ar); } else all.push(NaN);
      }
      cols.push(all);
      if (col.length < 2) return;
      const cm = Math.min(...col), cx = Math.max(...col), u = cx > 0 ? cm / cx : 0;
      if (u < Uwid) { Uwid = u; iWin = wi; }
    });
    return { p, Ulen, Uwid: iWin < 0 ? null : Uwid, iWin, cols };
  };
  const sum = new Float64Array(nCell); for (const a of accs) for (let k = 0; k < nCell; k++) sum[k] += a[k];
  const main = analyze(sum), narrow = main.Uwid === null;
  const mean = new Float64Array(nCell); for (let k = 0; k < nCell; k++) if (valid[k]) mean[k] = sum[k] / B / area[k];
  const per = accs.map(analyze);
  const sd = (k) => { const v = per.map((x) => x[k]).filter((x) => x !== null); if (v.length < 3) return null; const m = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1) / v.length); };
  const seLen = B < 3 ? null : sd('Ulen'), seWid = B < 3 || narrow ? null : sd('Uwid');
  let counted = 0; for (let k = 0; k < nCell; k++) if (valid[k] && sum[k] > 0) counted++;
  const rel = [];
  if (B >= 2) for (let k = 0; k < nCell; k++) if (valid[k] && sum[k] > 0) { let m = sum[k] / B, v = 0; for (const a of accs) v += (a[k] - m) ** 2; rel.push(Math.sqrt(v / (B - 1)) / m / Math.sqrt(B)); }
  const med = (a) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
  const relNoiseCell = med(rel);
  // 길이 프로파일 s 칸 · 폭 창 w 칸의 배치 간 노이즈
  const relOf = (vals) => { const v = vals.filter(Number.isFinite); if (v.length < 2 || v.length < B) return null; const m = v.reduce((s, x) => s + x, 0) / v.length; if (!(m > 0)) return null; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) / m / Math.sqrt(v.length); };
  const relRows = [], relCols = [];
  if (B >= 2) {
    for (let i = 0; i < ns; i++) { const r = relOf(per.map((x) => x.p[i])); if (r !== null) relRows.push(r); }
    if (!narrow) main.cols.forEach((c, wi) => c.forEach((v, j) => { if (!Number.isFinite(v)) return; const r = relOf(per.map((x) => x.cols[wi][j])); if (r !== null) relCols.push(r); }));
  }
  const nr = med(relRows), nc = med(relCols), relNoise = nr === null && nc === null ? relNoiseCell : Math.max(nr ?? 0, nc ?? 0);
  let nbar = 0; if (cnts) { let tot = 0; for (const c of cnts) for (let k = 0; k < nCell; k++) if (valid[k]) tot += c[k]; nbar = tot / nValid / B; }
  const tol = Math.min(Math.max(0.01, 1 - obs.targetLen), Math.max(0.01, 1 - obs.targetWid));
  const E = B >= 3 ? estOf(per, narrow) : null, eW = !narrow && E?.Uwid != null;
  const Ulen = E ? E.Ulen : main.Ulen, Uwid = eW ? E.Uwid : main.Uwid, iWin = eW ? E.iWin : main.iWin;
  return {
    profile: main.p, map: mean, Ulen, seLen: E ? E.seLen : seLen, Uwid, seWid: eW ? E.seWid : seWid, rawUlen: main.Ulen, rawUwid: main.Uwid, sWorst: narrow ? null : wins[iWin].mid, win: narrow ? null : wins[iWin].win, narrow, nbar, relNoise, relNoiseCell,
    passLen: Ulen >= obs.targetLen, passWid: narrow ? null : Uwid >= obs.targetWid, counted,
    noiseWarn: counted === 0 || B < 2 || relNoise === null || 3 * relNoise > tol,
  };
}

// 폭 방향 프로파일(창 평균) — tallyStats 의 폭 판정과 같은 규칙: s 칸 [s0, s1)(소수 = 줄의 일부 · 닫힌 경로는 순환) 의 w 칸별 Σ출사/Σ면적(쓰는 칸만),
// 창 안 면적이 가득 찬 값의 ≥ 50% 인 칸만(아니면 NaN). a: 합산 누적(Float64Array, ns·nw).
export function windowProfile(G, a, s0, s1) {
  const { ns, nw, ds, area, valid } = G, out = new Float64Array(nw).fill(NaN);
  const rows = rowShare(s0, s1, ns);
  for (let j = 0; j < nw; j++) {
    let s = 0, ar = 0, fu = 0;
    for (const [i, f] of rows) { const k = i * nw + j; fu += f * ds * G.cell; if (valid[k]) { s += f * a[k]; ar += f * area[k]; } }
    if (ar >= 0.5 * fu) out[j] = s / ar;
  }
  return out;
}
// 고화질(0.5 mm)에서 폭이 더 낮을지 어림(2026-12-16 사용자, 안내 전용 — 판정 값은 그대로) — 칸보다 좁은 밝은 띠·어두운 띠는 칸 평균과 평활에 묻혀
// 저·중화질 폭이 높게 나옴(라이트바 실측: 가장자리 1 mm 띠 +40% → 저 87 / 중 82 / 고 76%).
// 평활 전 폭 칸 값을 빛의 양을 지키는 2차식으로 0.5 mm 칸으로 나눈 뒤 같은 평활을 걸어 비교. 한 칸만 튄 노이즈와 가르려고 묶음 하나씩 빼고 잰 오차의 2배를 더 넘을 때만
export const FINE_DROP = 0.03, FINE_SE = 2;
// 칸 평균 → r 등분 칸 평균. 이웃 세 칸의 평균을 모두 맞추는 2차식(끝 칸은 안쪽 세 칸). cov = 칸이 면에 걸친 비율 — 끝 칸은 안쪽부터 걸친 만큼만(나머지 NaN)
// 세 칸이 한 방향으로 밝아지거나 어두워질 때만 — 오목·볼록한 칸은 얼마나 깊은지 알 수 없어 칸 값 그대로(로고 4 mm 폭: 실제 88.9 를 77.8% 로 어림했음)
export function widthFineOf(v, r, cov = null) {
  const n = v.length, out = new Float64Array(n * r).fill(NaN);
  for (let a = 0; a < n;) {
    if (!Number.isFinite(v[a])) { a++; continue; }
    let b = a; while (b < n && Number.isFinite(v[b])) b++;
    const cv = (j) => Math.max(1, Math.round(Math.min(1, cov?.[j] ?? 1) * r)) / r, lo = (j) => (j === a && b - a > 1 ? j + 1 - cv(j) : j), hi = (j) => (j === b - 1 && j > a ? j + cv(j) : j + 1);
    for (let j = a; j < b; j++) {
      const m = Math.min(b - 2, Math.max(a + 1, j)), quad = b - a >= 3 && (v[m] - v[m - 1]) * (v[m + 1] - v[m]) > 0;
      // 쌓은 빛 F(x)를 네 경계에서 맞춘 3차식 → 작은 칸 평균 = F 차이 ÷ 폭
      const X = quad ? [lo(m - 1), m, m + 1, hi(m + 1)] : null, Y = quad ? [0, 0, 0, 0] : null; if (quad) for (let i = 0; i < 3; i++) Y[i + 1] = Y[i] + v[m - 1 + i] * (X[i + 1] - X[i]);
      const F = (x) => { let s = 0; for (let i = 0; i < 4; i++) { let t = Y[i]; for (let q = 0; q < 4; q++) if (q !== i) t *= (x - X[q]) / (X[i] - X[q]); s += t; } return s; };
      for (let q = 0; q < r; q++) { const x0 = j + q / r, x1 = j + (q + 1) / r; if (x0 < lo(j) - 1e-9 || x1 > hi(j) + 1e-9) continue; out[j * r + q] = quad ? (F(x1) - F(x0)) * r : v[j]; }
    }
    a = b;
  }
  return out;
}
const smoothCol = (v, K) => (!K ? v : Array.from(v, (x, j) => { if (!Number.isFinite(x)) return NaN; let s = 0, w = 0; for (let d = -1; d <= 1; d++) if (Number.isFinite(v[j + d])) { s += K[d + 1] * v[j + d]; w += K[d + 1]; } return s / w; }));
// accs = 평활·대칭 합치기 전 묶음, st = 그 판정 결과. 반환 null(안내 없음) | { U 고화질 어림, drop 낮아지는 폭, se }
export function fineWidth(G, accs, obs, st) {
  const r = Math.round(G.cell / GRID_QUALITY.high.cell), B = accs.length;
  if (r < 2 || B < 3 || !st || st.empty || st.preview || st.narrow || !Number.isFinite(st.Uwid) || !(st.relNoise <= 0.05) || uVerdict(st.Uwid, obs?.targetWid, st.seWid, st.relNoise) === 'bad') return null;   // 이미 뚜렷한 미달 = 화질과 무관하게 고칠 설계
  const K = SMOOTH_K[obs?.smooth], wins = widthWindows(G), span = [{ a: wins[0].a, b: wins.at(-1).b }];
  const covOf = (w) => { const rows = rowShare(w.a / G.ds, w.b / G.ds, G.ns), o = new Float64Array(G.nw); let fu = 0; for (const [, f] of rows) fu += f * G.ds * G.cell; for (let j = 0; j < G.nw; j++) { for (const [i, f] of rows) { const k = i * G.nw + j; if (G.valid[k]) o[j] += f * G.area[k]; } o[j] /= fu; } return o; };   // 폭 칸마다 면에 걸친 비율
  const test = (ws) => {
    const cov = ws.map(covOf), raw = accs.map((a) => ws.map((w) => windowProfile(G, a, w.a / G.ds, w.b / G.ds))), now = perWindowRel(raw.map((c) => c.map((v) => Array.from(smoothCol(v, K))))), fine = perWindowRel(raw.map((c) => c.map((v, wi) => Array.from(smoothCol(widthFineOf(v, r, cov[wi]), K)))));
    const est = (skip) => { const f = (x) => widthEst(skip < 0 ? x : x.filter((_, b) => b !== skip))?.U; return f(now) - f(fine); };
    const drop = est(-1); if (!(drop >= FINE_DROP)) return null;
    const jk = accs.map((_, b) => est(b)), jm = jk.reduce((x, y) => x + y, 0) / B, se = Math.sqrt(((B - 1) / B) * jk.reduce((x, y) => x + (y - jm) ** 2, 0));
    return drop >= FINE_DROP + FINE_SE * se ? { U: Math.max(0, st.Uwid - drop), drop, se } : null;
  };
  return test(span) ?? (wins.length > 1 ? test(wins) : null);   // 길이 전체 평균(노이즈 작음 — 띠가 길게 이어진 면)이 먼저, 없으면 구간별(한 곳만 튀는 면)
}

// 고화질에서 길이가 더 낮을지 어림(2026-12-17 사용자, 안내 전용 — 판정 값은 그대로). 원인 = LED 간격 무늬가 칸 평균과 평활에 묻힘
// (링 실측: 주기 7.8 mm · 진폭 8.7% → 저 85.7 / 중 82.5 / 고 80.8%. 저화질 1:2:1 평활은 이 무늬를 64%, 고화질은 96% 남김).
// 평활 전 길이 줄 값을 주기 성분(DCT)으로 나눠 노이즈보다 큰 성분만, 칸·평활이 줄인 만큼 되돌려 고화질 칸·평활로 다시 냄. 어림이 묶음 간 오차의 3배를 넘을 때만
// 대칭 합치기를 해도 원래 줄을 씀 — 성분은 면 전체에서 재므로 되풀이되는 무늬의 노이즈가 이미 줄어 있음(실측 오차 1.0 < 합친 값 1.8%p)
export const FINE_SE_LEN = 3;
const sincPi = (x) => (x < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
const smoothGain = (smooth, x) => { const K = SMOOTH_K[smooth]; return K ? (K[1] + 2 * K[0] * Math.cos(2 * Math.PI * x)) / (K[0] + K[1] + K[2]) : 1; };   // x = 칸 ÷ 주기
const lengthDrop = (vecs, ds, df, smooth) => {
  const B = vecs.length, n = vecs[0].length, nf = Math.round((n * ds) / df), mean = new Float64Array(n); let V = 0, m0 = 0;
  for (let i = 0; i < n; i++) { let s = 0, q = 0; for (const v of vecs) s += v[i]; mean[i] = s / B; for (const v of vecs) q += (v[i] - mean[i]) ** 2; V += q / (B - 1) / B / n; m0 += mean[i] / n; }
  const C = cosTab(n), Cf = cosTab(nf), w = Math.sqrt(2 / n), thr = 2 * Math.log(n) * V, now = new Float64Array(n).fill(m0), fine = new Float64Array(nf).fill(m0);
  const add = (o, c, k, A) => { const N = o.length, M = 4 * N; for (let i = 0, j = k; i < N; i++, j = (j + 2 * k) % M) o[i] += A * c[j]; };
  for (let k = 1; k < n; k++) {
    let s = 0; for (let i = 0, j = k; i < n; i++, j = (j + 2 * k) % (4 * n)) s += mean[i] * C[j];
    const X = s * w; if (!(X * X > thr) || Math.abs(X * w) < 1e-9 * m0) continue;
    const f = k / (2 * n * ds), Y = Math.sign(X) * Math.sqrt(X * X - V) * w;
    add(now, C, k, Y * smoothGain(smooth, f * ds)); add(fine, Cf, k, (Y / sincPi(f * ds)) * sincPi(f * df) * smoothGain(smooth, f * df));
  }
  const U = (p) => { let mn = Infinity, mx = -Infinity; for (const v of p) { if (v < mn) mn = v; if (v > mx) mx = v; } return mx > 0 ? Math.max(0, mn) / mx : 0; };
  return { drop: U(now) - U(fine), fine: U(fine) };
};
// 묶음별 길이 줄 밝기(평활 전) — 줄이 너무 적거나 중간이 끊긴 면은 null(주기를 잴 수 없음)
function lengthVecs(G, accs) {
  const has = (i) => { for (let j = 0; j < G.nw; j++) if (G.valid[i * G.nw + j]) return true; return false; };
  let a = 0, b = G.ns; while (a < b && !has(a)) a++; while (b > a && !has(b - 1)) b--;
  if (b - a < 8) return null; for (let i = a; i < b; i++) if (!has(i)) return null;
  return accs.map((x) => Array.from({ length: b - a }, (_, q) => { let s = 0, ar = 0; for (let j = 0; j < G.nw; j++) { const k = (a + q) * G.nw + j; if (G.valid[k]) { s += x[k]; ar += G.area[k]; } } return s / ar; }));
}
// 최적화 후보 비교용(2026-12-19 사용자) — 1.5 mm 격자로 잰 길이를 최종 판정 격자(obs.fineCell, mm)에서 나올 값으로 바꿈. 판정 목표·최종 판정 방법은 그대로
// (12 LED 링 실측: 후보 비교에서 통과로 보인 LED 76개 안이 고화질 60.3% — 약 6 mm LED 무늬가 3칸 평활에 절반 넘게 묻힘). 낮아질 때만 바꾸고 원래 값은 lowUlen
export function atFineCell(G, accs, obs, st) {
  const df = obs?.fineCell;
  if (!(df > 0) || !(G.ds > 1.2 * df) || accs.length < 3 || !st || st.empty || !Number.isFinite(st.Ulen)) return st;
  const vecs = lengthVecs(G, accs); if (!vecs) return st;
  const e = lengthDrop(vecs, G.ds, df, obs.smooth), drop = Math.min(e.drop, st.Ulen - e.fine);
  if (!(drop > 0)) return st;
  const Ulen = Math.max(0, st.Ulen - drop);
  return { ...st, Ulen, lowUlen: st.Ulen, ...(obs.targetLen > 0 ? { passLen: st.passLen && Ulen + 1e-9 >= obs.targetLen } : {}) };
}
// 주기 1/f mm 무늬가 ds 격자·평활에서 줄어든 만큼을 df 격자 기준으로 되돌리는 배율(1 이상, 노이즈가 커지지 않게 한도 4)
export const fineGain = (ds, df, smooth, f) => { const g = (d) => Math.abs(sincPi(f * d) * smoothGain(smooth, f * d)); return Math.min(4, Math.max(1, g(df) / Math.max(1e-6, g(ds)))); };
// accs = 평활 전 원래 묶음, st = 그 판정 결과. 반환 null(안내 없음) | { U 고화질 어림, drop, se }
export function fineLength(G, accs, obs, st) {
  const B = accs.length, df = Math.min(GRID_QUALITY.high.cell, G.L / 10);
  if (!(G.ds > 1.5 * df) || B < 3 || !st || st.empty || st.preview || !Number.isFinite(st.Ulen) || !(st.relNoise <= 0.05) || uVerdict(st.Ulen, obs?.targetLen, st.seLen, st.relNoise) === 'bad') return null;
  const vecs = lengthVecs(G, accs); if (!vecs) return null;
  const e = lengthDrop(vecs, G.ds, df, obs?.smooth);
  // 무늬 말고 한 곳이 어두워 최저인 면(로고)은 성분으로 다시 낸 지금 값이 판정보다 높게 나옴 → 낮아지는 폭은 판정 값에서 잼. 노이즈와 가르는 것은 무늬 차이(e.drop)로
  const drop = Math.min(e.drop, st.Ulen - e.fine); if (!(drop >= FINE_DROP)) return null;
  const jk = vecs.map((_, q) => lengthDrop(vecs.filter((_, p) => p !== q), G.ds, df, obs?.smooth).drop), jm = jk.reduce((x, y) => x + y, 0) / B, se = Math.sqrt(((B - 1) / B) * jk.reduce((x, y) => x + (y - jm) ** 2, 0));
  return e.drop >= FINE_SE_LEN * se ? { U: Math.max(0, st.Ulen - drop), drop, se } : null;
}

// ---- 빠른 검토의 목표 달성 가능성(2026-11-15 사용자: 유력 75% · 가능성 있음 30%) ----
// 가능성 = 방향별 Φ((값 − 목표) ÷ 오차) 중 낮은 쪽. 오차(seLen·seWid = 묶음 간 편차)를 모르면 통과 1 · 미달 0
export const CHANCE_LIKELY = 0.75, CHANCE_MAYBE = 0.3;
const phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 1 - 0.3989422804 * Math.exp(-z * z / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z >= 0 ? p : 1 - p; };
export function passChance(s, obs) {
  if (!s || s.empty || !Number.isFinite(s.Ulen)) return 0;
  const one = (v, t, se) => (v == null || t == null ? 1 : se > 0 ? phi((v - t) / se) : v + 1e-9 >= t ? 1 : 0);
  return Math.min(one(s.Ulen, obs.targetLen, s.seLen), one(s.Uwid, obs.targetWid, s.seWid));
}
// 오차 기준(2026-11-15 사용자): 빠른 검토 값이 정밀 값과 5%p 안에서 맞아야 의미가 있음 → 오차 ±2.5%p 에 닿을 때까지 계산(최대 60초). 한도에 걸려 오차가 더 큰 후보는 '참고용'(유력에 안 넣음)
export const QUICK_SE = 0.025;
export function quickErr(s, obs) {   // 판정하는 방향(목표·값이 있는 쪽)의 오차 중 큰 쪽. 못 잰 값은 Infinity
  if (!s || s.empty || !Number.isFinite(s.Ulen)) return Infinity;
  const one = (v, t, se) => (v == null || t == null ? 0 : se > 0 ? se : Infinity);
  return Math.max(one(s.Ulen, obs.targetLen, s.seLen), one(s.Uwid, obs.targetWid, s.seWid));
}
export const chanceGrade = (p, se = 0) => (p < CHANCE_MAYBE ? 'out' : se > QUICK_SE + 1e-9 ? 'ref' : p >= CHANCE_LIKELY ? 'likely' : 'maybe');
export const fmtChance = (p) => `${Math.floor(p * 100 + 1e-9)}%`;
