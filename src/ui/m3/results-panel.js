import { shapeLayout, axisTicks, facePixels, orientStep, orientShape, orientRev, orientIsId, ORIENT0 } from './map-shape.js';
import { bothUniformitiesMet, requiredFlux, fmtProg, needText, needShort, PREVIEW, lumFor } from './progressive.js';
import { mountSplit, mountHeightHandle } from './pane-split.js';
import { clampRect, fitRect, winTop, dragBy, raiseWin, mountResizers, COLLAPSED_W, maxRect, DEF_RECT, flyWin, collapsedRect } from './monitor.js';
import { simPct } from './opt-dash.js';
import { simCtl, setCtl, setStepMark, iconLabel } from './run-ctl.js';
import { claimEl } from './claim.js';
import { showCtxMenu } from './feature-tree.js';
// 결과 패널 — spec 2026-10-15 m3-cad-ui §2(시안 m3-ui-mockup 오른쪽):
// ① 2D 광량 분포(관측면 펼침 s×w) + 평균 광량(목표 대비)·광 효율 ② 길이 1D 프로파일(목표선) + 길이 균일도 ③ 폭 1D 프로파일(최저 창) + 폭 균일도.
// update({ snap(progressive snapshot), observe(spec.mech3d.observe), message(안내 | ''), leds?: [{s, w}](LED 위치 — 프로파일 아래 표시) })
import { windowProfile, uVerdict, uBand, fmtJudge, fmtTg } from '../../engine/mech3d/tally.js';
import { ramp, NO_DATA, setPalette, paletteName, PALETTE_LABELS } from './colormap.js';
import { fullView, zoomAt, panBy, snapRect } from './map-zoom.js';
import { regionStats } from '../../engine/mech3d/tally.js';

export const DEFAULT_GUIDE = '관측면을 지정하면 결과가 여기에 표시됩니다.';
// 표시 반올림은 판정과 엇갈리지 않게 한다: U·광량(클수록 좋음)은 내림, 미달 폭은 최소 한 자리(0.01 · 1 cd/m²)
const fl1000 = (v) => Math.floor(v * 1000 + 1e-9);   // 0.1% 단위 내림 — 판정은 목표(1% 단위)와 견주므로 전과 같음
export const fmtU = fmtJudge;   // 균일도 = % 소수 한 자리(2026-11-08)
const finiteMax = (a) => { let m = -Infinity; for (const v of a) if (Number.isFinite(v) && v > m) m = v; return m; };
// 판정도 표시된(내림) 값끼리 비교한다 — 화면에 0.80 / 목표 0.80 인데 "미달"이 뜨는 일이 없게
export function judgeText(v, tg, se = null, relNoise = null, preview = false, running = false) {   // running = 계산 중 → '예상'(2026-11-24, 규칙은 그대로)
  if (!Number.isFinite(v)) return { cls: '', text: `목표 ${fmtTg(Math.floor(tg * 100 + 1e-9) / 100)}` };
  if (preview) return { cls: 'preview', text: `목표 ${fmtTg(Math.floor(tg * 100 + 1e-9) / 100)} · Quick — 판정 아님` };   // 광효율 1% 미만 자동 미리보기(2026-11-18)
  if (relNoise > 0.05) return { cls: 'busy', text: `목표 ${fmtTg(Math.floor(tg * 100 + 1e-9) / 100)} · 노이즈 큼 — 판정 보류(계산 중)` };   // 계산 초반(광선 수천 개) 값은 크게 흔들림 — 빨간 미달로 보이지 않게(2026-11-07)
  if (uVerdict(v, tg, se, relNoise) === 'near') return { cls: 'near', text: `목표 ${fmtTg(Math.floor(tg * 100 + 1e-9) / 100)} · 근처 (오차 ±${(uBand(v, se, relNoise) * 100).toFixed(1)}%p)` };
  const ok = Math.floor(v * 100 + 1e-9) >= Math.floor(tg * 100 + 1e-9), gap = Math.max(1, Math.floor(tg * 100 + 1e-9) * 10 - fl1000(v));   // 판정 규칙은 그대로(1% 단위 내림 비교) · 미달 폭은 0.1%p
  return { cls: ok ? 'ok' : 'bad', text: `목표 ${fmtTg(Math.floor(tg * 100 + 1e-9) / 100)} · ${ok ? `합격${running ? ' 예상' : ''}` : `미달${running ? ' 예상' : ''} −${(gap / 10).toFixed(1)}%p`}` };
}
export { needText } from './progressive.js';
// 판정 배지 옆 '다음 할 일' 단추(순수, 2026-11-12) — 판정을 본 그 자리에서 다음 단계로: 미달·근처 = ⑤ 기구 최적화 창, 통과 = 큰 창
export function nextAction(cls, optFrac = null, calcRun = false) {
  if (calcRun && !Number.isFinite(optFrac)) return null;   // 계산 중에는 하단 안내(기다림)와 같은 말만 — 누를 수 없는 다음 단계를 보이지 않음(2026-12-16 검토)
  if ((cls === 'bad' || cls === 'near') && Number.isFinite(optFrac)) return { k: 'opt', label: `최적화 진행 중 ${fmtProg(Math.max(0, Math.min(1, optFrac)) * 100)}%`, title: '⑤ 기구 최적화 창 보기 — 진행 중' };   // 돌고 있으면 진행률(2026-11-12 평가)
  if (cls === 'bad' || cls === 'near') return { k: 'opt', label: '최적화로 개선 →', title: '⑤ 기구 최적화 창 열기 — Milky·LED 위치·형상 후보를 찾아 최종 판정' };
  if (cls === 'ok') return { k: 'big', label: '⤢ 크게 보기', title: '④ 광분포 시뮬레이션 창 열기 — 2D·1D 를 크게, 영역 선택' };
  return null;
}
// 결과 요약 카드 종합 판정 배지(순수, 2026-11-12) — 길이·폭 judgeText 를 그대로 묶음(판정 규칙·숫자 안 바뀜). 폭 판정 불가면 길이로만
export function overallVerdict(st, O, running = false) {   // running = 계산 중 → '예상'
  if (!st || st.empty || !O) return { cls: '', text: '' };
  if (st.preview) return { cls: 'preview', text: 'Quick — 판정 아님' };
  const J = [judgeText(st.Ulen, O.targetLen, st.seLen, st.relNoise), ...(Number.isFinite(st.Uwid) ? [judgeText(st.Uwid, O.targetWid, st.seWid, st.relNoise)] : [])].map((j) => j.cls);
  if (J.includes('busy')) return { cls: 'busy', text: '… 판정 보류(계산 중)' };
  if (J.includes('bad')) return { cls: 'bad', text: `✕ 목표 미달${running ? ' 예상' : ''}` };
  if (J.includes('near')) return { cls: 'near', text: '≈ 목표 근처' };
  if (J.length && J.every((c) => c === 'ok')) return { cls: 'ok', text: `✓ 목표 통과${running ? ' 예상' : ''}` };
  return { cls: '', text: '' };
}
// 평균 광량 카드: 광속이 있으면 cd/m²(목표 대비), 없으면 상대값(길이 프로파일 평균/최대)
// 광효율 → 계산 부담(순수, 표시 전용, 2026-11-12) — 관측면 원뿔에 닿는 광선이 적을수록 같은 노이즈에 광선이 더 필요(대략 광효율에 반비례).
// 5% 이상 = 표시 없음 · 1~5% = 노랑 '계산 느림' · 1% 미만 = 빨강 '계산 매우 느림'(글은 짧게, 2026-11-12 사용자 요청). 계산 중이면 남은 시간(경과 × 남은 %/진행 %). 자세한 숫자는 툴팁
export const EFF_HEAVY = 0.05, EFF_VERY = 0.01;
// 미리보기 단추(순수, 2026-11-18) — 미리보기 중 = [정밀 계산] · [정밀 계산] 뒤에도 광효율 1% 미만 = [미리보기로] · 그 밖 = null
export function previewBtn(snap, mode) {
  const eff = snap?.photometry?.eff, e = Number.isFinite(eff) ? `광효율 ${(eff * 100).toFixed(1)}%` : '광효율 낮음';
  if (snap?.preview) return { k: 'precise', label: 'Final 계산', title: `Quick 계산 중(${e}) — 칸 ${PREVIEW.cell} mm · 노이즈 ${PREVIEW.noise * 100}% · 합격/불합격 판정 안 함. 누르면 원래 화질·노이즈 목표로 다시 계산해 판정(오래 걸림)` };
  if (mode === 'precise' && Number.isFinite(eff) && eff < PREVIEW.effOn) return { k: 'auto', label: 'Quick으로', title: `${e} — Final 계산이 오래 걸림. 누르면 칸 ${PREVIEW.cell} mm · 노이즈 ${PREVIEW.noise * 100}% Quick 계산으로` };
  return null;
}
// 결과 위 모드 띠(순수, 2026-11-19 사용자: 미리보기·정밀 구분이 헷갈림) — { cls: 'pv'|'precise'|'idle', label, text, title, btn(previewBtn), load(effLoad) }
// 띠는 늘 한 줄(높이 고정) — 바뀌는 글·단추가 광 효율 카드 줄 수를 바꿔 아래 그래프가 위아래로 움직이던 것을 여기로 모음
// 2D 광량 제목줄의 해상도 글(순수, 2026-11-26) — 실제 쓰는 칸(길이 ds × 폭 cell), 같으면 하나만
const fmtRes = (v) => String(+v.toFixed(2));
export const resText = (G) => (!(G?.ds > 0 && G?.cell > 0) ? '' : fmtRes(G.ds) === fmtRes(G.cell) ? `해상도 ${fmtRes(G.ds)} mm` : `해상도 ${fmtRes(G.ds)}×${fmtRes(G.cell)} mm`);
// 해상도 드롭다운(순수, 2026-11-26 사용자: 화질 드롭다운 하나로) — 직접 값(cellS·cellW)이 있으면 '직접 a×b mm'
export function qualityPick(O) {
  const custom = O?.cellS != null || O?.cellW != null, f = (v) => (v == null ? '자동' : fmtRes(+v));
  return { value: custom ? 'custom' : O?.quality ?? 'low', custom, label: custom ? `직접 ${f(O.cellS)}×${f(O.cellW)} mm` : '직접 입력…' };
}
export const qualityOptsHtml = () => `${QUALITY_OPTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}<option value="custom">직접 입력…</option>`;
// 2D 광량 제목줄 해상도 입력 칸 채우기(순수 · 입력 중인 칸은 그대로) — 값 = 지정값, 빈칸이면 지금 쓰는 값을 흐리게(placeholder)
export function resInputs(a, b, O, G, preview = false) {
  const doc = globalThis.document, set = (x, v, ph) => { if (!x) return; if (doc?.activeElement !== x) x.value = v == null ? '' : String(v); x.placeholder = ph; };
  set(a, O?.cellS, G?.ds > 0 ? fmtRes(G.ds) : '자동'); set(b, O?.cellW, G?.cell > 0 ? fmtRes(G.cell) : '자동');
  const t = resText(G), q = preview ? ' · Quick(대략 계산)은 3 mm 고정 — 입력값은 Final 계산에 적용' : ''; for (const x of [a, b]) if (x) x.title = (t ? `지금 ${t} · 빈칸 = 자동` : '빈칸 = 자동') + q;
}
export function modeBand(snap, mode, observe, elapsedSec = 0) {
  const eff = snap?.photometry?.eff, btn = previewBtn(snap, mode), load = effLoad(eff, snap, elapsedSec);
  if (!snap?.stats) return { cls: 'idle', label: '계산 전', text: '', title: '', btn: null, load: null };
  const pc = (v) => `${+(v * 100).toFixed(2)}%`;
  if (snap.preview) {
    const why = Number.isFinite(eff) ? `광효율 ${(eff * 100).toFixed(1)}% < ${pc(PREVIEW.effOn)} 라 자동` : '광효율이 낮아 자동';
    return { cls: 'pv', label: 'Quick', text: `판정 안 함 · 해상도 ${PREVIEW.cell} mm · 노이즈 ${pc(PREVIEW.noise)}`, title: `${why} — Quick = 빠른 대략 계산(해상도 ${PREVIEW.cell} mm · 노이즈 ${pc(PREVIEW.noise)}). 합격/불합격 판정은 [Final 계산]으로`, btn, load: load.text ? load : null };
  }
  const q = observe?.cellS ? `해상도 ${observe.cellS}×${observe.cellW ?? observe.cellS} mm` : (QUALITY_OPTS.find(([v]) => v === (observe?.quality ?? 'low'))?.[1] ?? '');
  const nz = Number.isFinite(snap.targetNoise) ? ` · 노이즈 ${pc(snap.targetNoise)}` : '';   // 글은 짧게(2026-11-23 사용자) — 판정 설명은 툴팁
  return { cls: 'precise', label: 'Final', text: `${q}${nz}`, title: `Final = 설정한 화질·노이즈 목표로 합격/불합격 판정 — ${q}${nz.replace('노이즈', '노이즈 목표')}`, btn, load: load.text ? load : null };
}
export function effLoad(eff, snap, elapsedSec) {
  if (!Number.isFinite(eff) || eff >= EFF_HEAVY) return { text: '', cls: '', title: '' };
  const cls = eff < EFF_VERY ? 'bad' : 'near', pct = snap?.progress ?? 0;
  const left = snap?.state === 'running' && pct >= 1 && pct < 100 && elapsedSec > 0 ? elapsedSec * (100 - pct) / pct : null;
  const tm = left == null ? '' : ` · 남은 ${Math.max(1, Math.round(left / 60))}분`;
  const rn = snap?.stats?.relNoise, goal = snap?.targetNoise, need = snap?.photons > 0 && rn > 0 && goal > 0 ? snap.photons * (rn / goal) ** 2 : null;
  const big = (n) => (n >= 1e8 ? `${(n / 1e8).toFixed(1)}억` : `${Math.round(n / 1e4).toLocaleString()}만`);
  const title = `광선 1만 개 중 ${Math.round(eff * 1e4)}개만 쓰임${need ? ` · 목표까지 약 ${big(need)} 광선` : ''}`;
  return { text: `${cls === 'bad' ? '계산 매우 느림' : '계산 느림'}${tm}`, cls, title };
}
// 선택 영역 결과 한 줄(순수, 2026-11-13 사용자: 전체 값·평균 빼고 가로로) — 크기 · 길이 · 폭 · 면적 균일도. 값 = fmtJudge(0.1% 내림), 길이·폭은 목표 대비 색. 영역 없음 = ''
const regCls = (v, t) => (Number.isFinite(v) && Number.isFinite(t) ? (v + 1e-9 >= t ? 'ok' : 'bad') : '');
export function regionTableHtml(st, rs, O) {
  if (!rs || !st) return '';
  const [s0, s1, w0, w1] = rs.mm, n = (x) => +x.toFixed(1), it = (k, v, t, tip) => `<span class="m3-reg-k" title="${tip}">${k}</span> <b class="${regCls(v, t)}">${fmtJudge(v)}</b>`;
  return `<span class="m3-reg-t">선택 영역 ${n(s1 - s0)}×${n(w1 - w0)} mm</span>`
    + it('길이', rs.Ulen, O.targetLen, '영역 안 길이 방향 균일도(목표 대비 색)') + it('폭', rs.Uwid, O.targetWid, '영역 안 폭 방향 균일도(목표 대비 색)')
    + it('면적', rs.Uarea, null, '영역 안 모든 칸의 가장 어두운 칸 ÷ 가장 밝은 칸 — 칸 하나하나라 노이즈 영향이 큼');
}
// 광속 가정(2026-11-23 사용자 3안 1단계 · 기본 1 lm) — LED 광속을 안 넣으면 1 lm/개로(휘도는 광속에 비례 → 실제 광속 배로 읽으면 됨) 휘도를 '≈' 회색 표시 · 판정 안 함. 2단계 = LED 부품 DB 의 데이터시트 광속
export const ASSUMED_FLUX = 1;
// 균일도 뜻(2026-11-24 사용성 3번) — 상단 칸 툴팁. 식은 tally.js tallyStats 와 같음(길이 = s 칸별 폭 평균의 min/max, 폭 = 길이 winS 창마다 폭 프로파일 min/max 중 최저)
export function uTip(kind, winS = null) {   // 짧은 한 줄(사용자: 설명은 간단하게)
  if (kind === 'len') return '길이 방향 밝기 최저 ÷ 최고';
  if (kind === 'eff') return 'LED 빛 중 정면으로 나온 몫 — 낮으면 흡수·새는 빛 많음';
  return `${winS > 0 ? `약 ${Math.round(winS)} mm ` : ''}구간마다 폭 방향 밝기 최저 ÷ 최고 — 가장 낮은 구간 값`;
}
export const ASSUMED_TIP = 'LED 광속 미입력 — 사양서의 광속을 넣으면 휘도(cd/m²)가 나옴 · 클릭 = 입력';
export const fmtLum = (v) => (v >= 1e4 ? `${(Math.floor(v / 1e3) / 10).toFixed(1)}만` : String(Math.floor(v + 1e-9)));   // 휘도 짧은 표기(1만 이상 = 3.2만)
// 광량 단위(2026-11-24 사용자) — 'lum' = 휘도 cd/m²(기본) · 'pct' = 100% 기준(최대 = 100%). 2D 눈금·마우스 값·상단 칸이 함께 바뀜
export const BAR_STEPS = [0, 20, 40, 60, 80, 100];
// 2D 최대 칸의 휘도 — 평균 휘도 × 최대 / (판정 칸 면적 가중 평균). 지도 값과 휘도는 같은 ±10° 집계라 판정 각도가 10° 면 그대로
// 판정 칸 면적 가중 평균 ÷ 최대(2D 와 같은 기준, 0~1) — 없으면 null
export function mapMeanFrac(G, map, mx) {
  if (!(mx > 0)) return null;
  let a = 0, s = 0; for (let k = 0; k < map.length; k++) if (G.valid[k] && Number.isFinite(map[k])) { a += G.area[k]; s += map[k] * G.area[k]; }
  return a > 0 && s > 0 ? s / a / mx : null;
}
export function mapLumMax(G, map, mx, avgLum) { const f = avgLum > 0 ? mapMeanFrac(G, map, mx) : null; return f > 0 ? avgLum / f : null; }
export const barLabels = (unit, lumMax) => BAR_STEPS.map((p) => (unit === 'lum' && lumMax > 0 ? fmtLum((lumMax * p) / 100) : `${p}%`));
export const levelText = (frac, unit, lumMax) => (unit === 'lum' && lumMax > 0 ? `${fmtLum(frac * lumMax)} cd/m²` : `${(frac * 100).toFixed(1)}%`);
export function renderLumValue(value, sub, lc) {
  value.innerHTML = lc.value.replace(/ cd\/m²$/, '<small class="u"> cd/m²</small>');
  sub.textContent = lc.sub;
  const verdict = lc.pass == null ? '' : lc.pass ? ' ok' : ' bad';
  value.className = lc.assumed ? 'v assumed' : 'v' + verdict;
}

export function lumCard(st, ph, targetLum, unit = 'lum', meanFrac = null) {
  if (unit === 'pct' && meanFrac > 0) return { value: `${(meanFrac * 100).toFixed(0)}%`, sub: '평균 / 가장 밝은 칸', ratio: null, pass: null };   // 2D 눈금과 같은 기준
  if (unit === 'pct') { const p = Array.from(st?.profile ?? []).filter(Number.isFinite), mx = finiteMax(p); return !p.length || !(mx > 0) ? { value: '–', sub: '평균 / 최대', ratio: null, pass: null } : { value: `${((p.reduce((a, b) => a + b, 0) / p.length / mx) * 100).toFixed(0)}%`, sub: '평균 / 최대', ratio: null, pass: null }; }
  if (ph?.lum != null && Number.isFinite(ph.lum)) {
    const ratio = targetLum > 0 ? ph.lum / targetLum : null, li = Math.floor(ph.lum + 1e-9), ti = Math.floor(targetLum + 1e-9), pass = ratio == null ? null : li >= ti;
    return { value: `${fmtLum(ph.lum)} cd/m²`, sub: ratio == null ? '목표 없음' : `목표 ${ti} cd/m² · ${pass ? '합격' : `미달 −${Math.max(1, ti - li)}`}`, ratio, pass };
  }
  { const v = lumFor(ph, ASSUMED_FLUX); if (v != null && Number.isFinite(v)) return { value: '광속 입력', sub: '', ratio: null, pass: null, assumed: true, tip: ASSUMED_TIP }; }   // 광속 미입력 = 숫자 대신 입력 안내(2026-12-20 사용자: 정확하지 않은 휘도는 안 보임)
  const p = Array.from(st?.profile ?? []).filter(Number.isFinite), mx = finiteMax(p), mean = p.reduce((a, b) => a + b, 0) / p.length;
  if (!p.length || !(mx > 0)) return { value: '–', sub: '최대 대비', ratio: null, pass: null };
  return { value: `${((mean / mx) * 100).toFixed(0)}%`, sub: '최대 대비', ratio: null, pass: null };
}

// 1D 곡선 표시 다듬기(순수, 2026-11-02) — 칸이 많은 방향의 들쭉날쭉한 노이즈만 줄임. 판정·최저점·마우스 값·CSV 는 원자료 그대로.
// 예전 가우스 평활은 LED 리플 높이를 깎아 그림이 CSV 와 달랐음(76~100% → 81~96%, 그래서 뺐음) → 봉우리 높이를 지키는 Savitzky-Golay(2차)로, 리플을 5% 넘게 깎지 않는 창만
export const SMOOTH_MIN_CELLS = 40, RIPPLE_KEEP = 0.95, SMOOTH_MAX_HALF = 16;
const sgCoef = (m, j) => (3 * (3 * m * m + 3 * m - 1 - 5 * j * j)) / ((2 * m + 3) * (2 * m + 1) * (2 * m - 1));   // 창 ±m 칸, 가운데에서 j 칸
// 주기 period(칸)인 물결이 창 ±m 를 지난 뒤 남는 높이 비율
export function sgGain(m, period) { let g = 0; for (let j = -m; j <= m; j++) g += sgCoef(m, j) * Math.cos((2 * Math.PI * j) / period); return g; }
// 창 반폭(칸) — 칸 수 < 40 = 0(다듬지 않음), LED 간격(칸)을 아는 만큼 리플을 지키는 가장 넓은 창, 모르면 5칸. 5칸으로도 리플이 깎이면 0
export function smoothHalf(n, ledCells = null) {
  if (!(n >= SMOOTH_MIN_CELLS)) return 0;
  if (!(ledCells > 0)) return 2;
  let best = 0;
  for (let m = 2; m <= SMOOTH_MAX_HALF; m++) if (sgGain(m, ledCells) >= RIPPLE_KEEP) best = m;
  return best;
}
// 다듬은 곡선 — NaN 은 그대로(끊김). 끝·끊김 가까이는 창을 줄이고, 양옆 2칸도 안 되면 원자료 그대로
export function smoothCurve(ys, m) {
  const n = ys.length, out = Array.from(ys);
  if (!(m >= 2)) return out;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(ys[i])) continue;
    let h = 0;
    while (h < m && i - h - 1 >= 0 && i + h + 1 < n && Number.isFinite(ys[i - h - 1]) && Number.isFinite(ys[i + h + 1])) h++;
    if (h < 2) continue;
    let v = 0; for (let j = -h; j <= h; j++) v += sgCoef(h, j) * ys[i + j];
    out[i] = v;
  }
  return out;
}
// 2D 분포 표시 다듬기(2026-11-22 사용자: 고화질인데 얼룩져 보임 — 표시만, 판정·최저점·마우스 값·CSV 는 원자료) — 1D 와 같은 SG 를
// 길이(s, LED 물결 5% 넘게 안 깎는 창) → 폭(w) 방향으로. 관측면 밖 칸은 끊김(NaN)으로 보고 그대로 둠. 원자료는 바꾸지 않고 새 배열
export function smoothMap(G, map, leds = []) {
  const { ns, nw, valid } = G, out = Float64Array.from(map);
  const ms = smoothHalf(ns, ledGapCells(leds, G.ds)), mw = smoothHalf(nw);
  if (ms >= 2) for (let j = 0; j < nw; j++) {
    const ys = new Array(ns); for (let i = 0; i < ns; i++) { const k = i * nw + j; ys[i] = valid[k] ? out[k] : NaN; }
    const sm = smoothCurve(ys, ms); for (let i = 0; i < ns; i++) { const k = i * nw + j; if (valid[k]) out[k] = sm[i]; }
  }
  if (mw >= 2) for (let i = 0; i < ns; i++) {
    const ys = new Array(nw); for (let j = 0; j < nw; j++) { const k = i * nw + j; ys[j] = valid[k] ? out[k] : NaN; }
    const sm = smoothCurve(ys, mw); for (let j = 0; j < nw; j++) { const k = i * nw + j; if (valid[k]) out[k] = sm[j]; }
  }
  return out;
}
// LED 간격(칸) — 가장 좁은 간격 기준(끝 압축 배치의 리플도 지키게). 같은 s(2열)는 한 번만
export function ledGapCells(leds, dx) {
  const s = [...new Set((leds ?? []).filter(Number.isFinite))].sort((a, b) => a - b); let g = Infinity;
  for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > dx / 2) g = Math.min(g, s[i] - s[i - 1]);
  return Number.isFinite(g) && dx > 0 ? g / dx : null;
}

// 256단계 색 표(RGB, 0~255) — colormap.js 의 ramp 에서 한 번만 만든다
let LUT = null;
let LUM_ON = false;   // 밝기 확인 켜짐(관측 설정 targetLumOn) — 꺼지면 2D 눈금·마우스 값은 늘 %
const lumU = () => (LUM_ON ? LUM_UNIT : 'pct');
let LUM_UNIT = 'lum';   // 광량 단위(2026-11-24) — 'lum' 휘도 · 'pct' 100% 기준. 이 브라우저에 기억(uds.m3.lumUnit)
try { if (localStorage.getItem('uds.m3.lumUnit') === 'pct') LUM_UNIT = 'pct'; } catch {}
// 색 표 선택 상자(메인 2D·큰 창 같은 모양) — Classic(기본) · Turbo · Viridis · 회색조
const PAL_SELECT = (attr) => `<select ${attr} title="색 표 — Classic(기본) · Turbo · Viridis · 회색조. 색만 바뀌고 값·판정은 그대로" aria-label="색 표">${Object.entries(PALETTE_LABELS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`;
export function buildLut() {
  const t = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) { const c = ramp(i / 255); t[3 * i] = Math.round(c[0] * 255); t[3 * i + 1] = Math.round(c[1] * 255); t[3 * i + 2] = Math.round(c[2] * 255); }
  return t;
}
export const NO_DATA_RGB = NO_DATA.map((v) => Math.round(v * 255));
const lutIndex = (t) => Math.max(0, Math.min(255, Math.round(t * 255)));

// 1D 프로파일(v2 평판 화면 수준) — 세로 = 최대 대비 %(최저·목표 아래까지 자동 확대, 10% 격자), 가로 = mm 눈금 격자,
// 목표 하한(빨간 점선 + 값), LED 위치(아래 노란 삼각형), 최저점 표시(값·위치), 마우스 위치 읽기(hover = 칸 번호).
// curves = [{ ys(0~1 원자료, NaN = 끊김), draw?(화면에 그리는 다듬은 곡선), color, dash?, name, band?(노이즈 띠) }] — 첫 곡선이 판정 대상(최저점 표시). 모든 치수는 dpr 배
const niceStep = (span, want) => { const raw = span / want, p = 10 ** Math.floor(Math.log10(raw)); for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p; return 10 * p; };
// 세로 범위(%): 최저·목표보다 5% 아래를 10% 단위로 내림, 위 = 102 — 순수
export function plotRange(curves, tg) {
  let mn = 100;
  for (const c of curves) for (const v of c.ys) if (Number.isFinite(v)) mn = Math.min(mn, v * 100);
  if (Number.isFinite(tg)) mn = Math.min(mn, tg * 100);
  return { y0: Math.max(0, Math.floor((mn - 5) / 10) * 10), y1: 102 };
}
const PL = 38, PR = 8;
function drawPlot(cv, curves, tg, { x0, x1, xl, leds = [], ledsOrig = [], rev = false }, dpr = 1, hover = null) {
  cv._plot = { curves, tg, opt: { x0, x1, xl, leds, ledsOrig, rev }, dpr };
  const x = cv.getContext('2d'), W = cv.width, H = cv.height, pl = PL * dpr, pb = 30 * dpr, pt = 16 * dpr, pr = PR * dpr;
  const { y0, y1 } = plotRange(curves, tg), PW = W - pl - pr, PH = H - pb - pt;
  const Y = (v) => pt + (1 - (v * 100 - y0) / (y1 - y0)) * PH, XS = (sv) => pl + ((rev ? x1 - sv : sv - x0) / (x1 - x0 || 1)) * PW;   // rev = 가로축 반대(2D 돌리기·뒤집기를 따름, 2026-11-19)
  x.clearRect(0, 0, W, H);
  x.font = `${10.5 * dpr}px sans-serif`; x.lineWidth = dpr;
  // % 격자·눈금(10% — 범위가 넓으면 20%)
  const ystep = y1 - y0 > 60 ? 20 : 10;
  x.textAlign = 'right'; x.textBaseline = 'middle';
  for (let v = y0; v <= 100; v += ystep) {
    x.strokeStyle = v === 100 ? 'rgba(128,140,160,.55)' : 'rgba(128,140,160,.22)';
    x.beginPath(); x.moveTo(pl, Y(v / 100)); x.lineTo(W - pr, Y(v / 100)); x.stroke();
    x.fillStyle = '#8a93a6'; x.fillText(`${v}%`, pl - 4 * dpr, Y(v / 100));
  }
  // mm 눈금 격자(아래)
  const st = niceStep(x1 - x0 || 1, Math.max(3, Math.round(PW / (70 * dpr))));
  x.textAlign = 'center'; x.textBaseline = 'top';
  for (let v = Math.ceil(x0 / st - 1e-9) * st; v <= x1 + 1e-9; v += st) {
    x.strokeStyle = 'rgba(128,140,160,.18)'; x.beginPath(); x.moveTo(XS(v), pt); x.lineTo(XS(v), pt + PH); x.stroke();
    x.fillStyle = '#8a93a6'; x.fillText(`${+v.toFixed(1)}`, XS(v), pt + PH + 7 * dpr);
  }
  x.textAlign = 'right'; x.fillText(xl, W - pr, pt + PH + 18 * dpr);
  x.strokeStyle = 'rgba(128,140,160,.6)'; x.strokeRect(pl, pt, PW, PH);
  // 원설계 LED 위치(바뀌었을 때만, 아래 빈 회색 삼각형) — 지금 위치와 견주어 변경이 보이게(2026-11-02)
  if (ledsOrig.length) {
    x.strokeStyle = '#7d8798'; x.lineWidth = dpr;
    for (const q of ledsOrig) {
      if (q < x0 - 1e-9 || q > x1 + 1e-9) continue;
      const px = XS(q);
      x.beginPath(); x.moveTo(px, pt + PH); x.lineTo(px - 3.5 * dpr, pt + PH + 6 * dpr); x.lineTo(px + 3.5 * dpr, pt + PH + 6 * dpr); x.closePath(); x.stroke();
    }
    x.fillStyle = '#8a93a6'; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText('▲ 지금  △ 원설계', pl, pt + PH + 18 * dpr);
  }
  // LED 위치(아래 노란 삼각형)
  x.fillStyle = 'rgba(240,190,40,.95)';
  for (const q of leds) {
    if (q < x0 - 1e-9 || q > x1 + 1e-9) continue;
    const px = XS(q);
    x.beginPath(); x.moveTo(px, pt + PH); x.lineTo(px - 3.5 * dpr, pt + PH + 6 * dpr); x.lineTo(px + 3.5 * dpr, pt + PH + 6 * dpr); x.closePath(); x.fill();
  }
  // 목표 하한
  if (Number.isFinite(tg)) {
    x.strokeStyle = '#d9473a'; x.setLineDash([5 * dpr, 4 * dpr]); x.lineWidth = 1.3 * dpr;
    x.beginPath(); x.moveTo(pl, Y(tg)); x.lineTo(W - pr, Y(tg)); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#d9473a'; x.textAlign = 'left'; x.textBaseline = 'bottom'; x.fillText(`목표 ${(tg * 100).toFixed(0)}%`, pl + 4 * dpr, Y(tg) - 2 * dpr);
  }
  // 곡선(칸 가운데)
  for (const c of curves) {
    const n = c.ys.length, X = (i) => pl + ((rev ? n - i - 0.5 : i + 0.5) / n) * PW;
    if (c.band > 0) {   // 계산 노이즈 범위(±2σ, 옅은 띠) — 원자료가 이 안에서 흔들리면 노이즈, 띠 밖이면 실제 밝기 차(2026-10-30)
      const k = 2 * c.band, seg = [], ly = c.draw ?? c.ys;
      ly.forEach((v, i) => { if (Number.isFinite(v)) seg.push(i); });
      if (seg.length > 1) {
        x.fillStyle = c.color; x.globalAlpha = 0.13; x.beginPath();
        seg.forEach((i, m) => { const px = X(i), py = Y(Math.min(ly[i] * (1 + k), 1.2)); if (m) x.lineTo(px, py); else x.moveTo(px, py); });
        for (let m = seg.length - 1; m >= 0; m--) { const i = seg[m]; x.lineTo(X(i), Y(ly[i] * (1 - k))); }
        x.closePath(); x.fill(); x.globalAlpha = 1;
      }
    }
    x.strokeStyle = c.color; x.lineWidth = (c.dash ? 1.2 : 1.8) * dpr; x.setLineDash(c.dash ? c.dash.map((d) => d * dpr) : []);
    x.beginPath(); let pen = false;
    const ly = c.draw ?? c.ys, ok = (i) => i >= 0 && i < n && Number.isFinite(ly[i]);
    ly.forEach((v, i) => {
      if (!Number.isFinite(v)) { pen = false; return; }
      if (!pen) { x.moveTo(X(i), Y(v)); pen = true; return; }
      if (!c.draw) { x.lineTo(X(i), Y(v)); return; }
      // 다듬은 곡선 = 점을 지나는 부드러운 선(Catmull-Rom) — 칸이 적어도 꺾임이 안 보이게. 점의 값은 그대로
      const a = i - 1, p0 = ok(a - 1) ? a - 1 : a, p3 = ok(i + 1) ? i + 1 : i;
      x.bezierCurveTo(X(a) + (X(i) - X(p0)) / 6, Y(ly[a]) + (Y(v) - Y(ly[p0])) / 6, X(i) - (X(p3) - X(a)) / 6, Y(v) - (Y(ly[p3]) - Y(ly[a])) / 6, X(i), Y(v));
    });
    x.stroke(); x.setLineDash([]);
  }
  // 최저점(첫 곡선)
  const main = curves[0], mys = main.ys, n = mys.length, Xm = (i) => pl + ((rev ? n - i - 0.5 : i + 0.5) / n) * PW, at = (i) => x0 + ((i + 0.5) / n) * (x1 - x0);
  let im = -1; mys.forEach((v, i) => { if (Number.isFinite(v) && (im < 0 || v < mys[im])) im = i; });
  if (im >= 0) {   // 최저점 = 원자료(판정과 같은 값)
    x.fillStyle = '#d9473a'; x.beginPath(); x.arc(Xm(im), Y(mys[im]), 3.5 * dpr, 0, 2 * Math.PI); x.fill();
    const t = `최저 ${(mys[im] * 100).toFixed(1)}% @ ${at(im).toFixed(1)} mm`, right = Xm(im) > pl + PW * 0.6;
    const width = Math.min(PW, x.measureText(t).width);
    const left = Xm(im) + (right ? -6 * dpr - width : 6 * dpr);
    x.textAlign = 'left'; x.textBaseline = 'top';
    const bottom = pt + PH - 13 * dpr;
    let top = Math.min(Y(mys[im]) + 4 * dpr, bottom);
    if (Number.isFinite(tg)) {
      const line = Y(tg);
      if (top < line + 3 * dpr && top + 13 * dpr > line - 16 * dpr) {
        top = line + 3 * dpr <= bottom ? line + 3 * dpr : Math.max(pt, line - 29 * dpr);
      }
    }
    x.fillText(t, Math.max(pl, Math.min(left, pl + PW - width)), top, PW);
  }
  // 범례(곡선 2개 이상)
  if (curves.length > 1) {
    x.textAlign = 'right'; x.textBaseline = 'top'; let lx = W - pr - 4 * dpr;
    for (const c of [...curves].reverse()) {
      const w = x.measureText(c.name).width;
      x.fillStyle = '#8a93a6'; x.fillText(c.name, lx, 2 * dpr); lx -= w + 6 * dpr;
      x.strokeStyle = c.color; x.lineWidth = 1.5 * dpr; x.setLineDash(c.dash ? c.dash.map((d) => d * dpr) : []);
      x.beginPath(); x.moveTo(lx - 14 * dpr, 8 * dpr); x.lineTo(lx, 8 * dpr); x.stroke(); x.setLineDash([]); lx -= 22 * dpr;
    }
  }
  // 마우스 위치 읽기
  if (hover != null && hover >= 0 && hover < n) {
    const hx = Xm(hover);
    x.strokeStyle = 'rgba(128,140,160,.8)'; x.lineWidth = dpr; x.setLineDash([2 * dpr, 2 * dpr]); x.beginPath(); x.moveTo(hx, pt); x.lineTo(hx, pt + PH); x.stroke(); x.setLineDash([]);
    const lines = [`${xl.split(' ')[0]} = ${at(hover).toFixed(1)} mm`, ...curves.map((c) => `${c.name}: ${Number.isFinite(c.ys[hover]) ? `${(c.ys[hover] * 100).toFixed(1)}%` : '–'}`)];
    const bw = Math.max(...lines.map((l) => x.measureText(l).width)) + 10 * dpr, bh = lines.length * 13 * dpr + 6 * dpr;
    const bx = hx + bw + 8 * dpr > W - pr ? hx - bw - 6 * dpr : hx + 6 * dpr;
    x.fillStyle = 'rgba(20,26,38,.88)'; x.fillRect(bx, pt + 2 * dpr, bw, bh);
    x.fillStyle = '#e6ebf2'; x.textAlign = 'left'; x.textBaseline = 'top'; lines.forEach((l, k) => x.fillText(l, bx + 5 * dpr, pt + 5 * dpr + k * 13 * dpr));
  }
}
// 마우스를 올리면 그 칸의 값을 보여 줌(캔버스마다 한 번)
function wireHover(cv) {
  if (cv._hover) return;
  cv._hover = true;
  const idx = (e) => {
    const P = cv._plot; if (!P) return null;
    const r = cv.getBoundingClientRect(), pl = PL * P.dpr, pr = PR * P.dpr, px = (e.clientX - r.left) * (cv.width / r.width), n = P.curves[0].ys.length;
    const i0 = Math.floor(((px - pl) / (cv.width - pl - pr)) * n), i = P.opt.rev ? n - 1 - i0 : i0;
    return i >= 0 && i < n ? i : null;
  };
  cv.addEventListener('mousemove', (e) => { const P = cv._plot; if (P) drawPlot(cv, P.curves, P.tg, P.opt, P.dpr, idx(e)); });
  cv.addEventListener('mouseleave', () => { const P = cv._plot; if (P) drawPlot(cv, P.curves, P.tg, P.opt, P.dpr, null); });
  cv.addEventListener('contextmenu', (e) => { if (!cv._plot || !cv._onMenu) return; e.preventDefault(); cv._onMenu(e, cv); });   // 우클릭 = 데이터·이미지 메뉴
}
// 2D 광량 분포(v2 평판 화면 수준) — 색 = 최대 대비 %(오른쪽 색 막대 눈금), s·w mm 눈금, LED 위치(노란 점),
// 최저점 표시(값·위치), 마우스 위치 읽기. equal = 가로세로 같은 축척(실제 비율, 확대 창에서 선택). 모든 치수는 dpr 배
// v = { G, map, leds:[{s,w}] } · cv._mapv 에 저장 → 마우스 읽기·확대 창이 다시 그림
const MAP_PAD = { l: 40, r: 64, t: 8, b: 30 }, EXAG_MAX = 8, PIN_COLOR = '#ff8a1f';
// 2D 광량 분포에서 최저점은 파란 점, 최고점은 빨간 고리로 구분한다.
// 1D 프로파일 제목 옆 균일도(순수, 2026-11-17 사용자) — kind '길이'|'폭', 색 = 판정(통과 ok · 근처 near · 미달 bad). 계산 초반(노이즈 5% 넘음)·값 없음 = 빈 글
// 저·중화질 폭 안내(순수, 2026-12-16 사용자) — 칸보다 좁은 밝은 띠·어두운 띠가 보이면(stats.widFine). 판정·색은 그대로, 어림값은 툴팁에만
export function fineWidthHint(st, tg) {
  const h = st?.widFine; if (!h || st.preview || !Number.isFinite(st.Uwid)) return null;
  const turn = Number.isFinite(tg) && st.Uwid >= tg && h.U < tg;
  return { text: '⚠ 고화질 확인', tip: `고화질(0.5 mm)에서는 폭 균일도가 약 ${Math.round(h.U * 100)}%로 더 낮을 수 있음(어림)${turn ? ' — 목표 미달이 될 수 있음' : ''}. 폭 방향 밝기가 지금 칸보다 좁은 범위에서 바뀌어 평균에 묻힘 · 확정 전에 화질을 고화질로 바꿔 확인` };
}
// 길이 안내(순수, 2026-12-17 사용자) — LED 간격 무늬가 칸·평활에 묻힐 때(stats.lenFine). 폭과 같은 표시
export function fineLengthHint(st, tg) {
  const h = st?.lenFine; if (!h || st.preview || !Number.isFinite(st.Ulen)) return null;
  const turn = Number.isFinite(tg) && st.Ulen >= tg && h.U < tg;
  return { text: '⚠ 고화질 확인', tip: `고화질(0.5 mm)에서는 길이 균일도가 약 ${Math.round(h.U * 100)}%로 더 낮을 수 있음(어림)${turn ? ' — 목표 미달이 될 수 있음' : ''}. LED 간격의 밝고 어두운 무늬가 지금 칸에서 평균에 묻힘 · 확정 전에 화질을 고화질로 바꿔 확인` };
}
// 계산 화질 표시(순수, 2026-12-24 기구 검토 1) — 저·중화질 값은 고화질에서 LED 무늬·가장자리가 덜 묻혀 낮게 나올 수 있음. 판정·숫자는 그대로, 표시만
export function coarseHint(st, G) {
  if (!st || st.preview || !Number.isFinite(st.Ulen)) return null;
  const c = Math.max(G?.ds ?? 0, G?.cell ?? 0); if (!(c > 0.75)) return null;
  const name = c >= 1.25 ? '저화질' : '중화질';
  return { text: name, tip: `${name}(칸 ${c.toFixed(1)} mm)로 계산한 값 — 고화질(0.5 mm)에서는 LED 무늬·가장자리 어두움이 덜 묻혀 더 낮게 나올 수 있음 · 최적화의 정밀 검증도 고화질 기준 · 확정 전에 고화질로 재확인` };
}
const fineTag = (h) =>(h ? ` <span class="m3-wfine" title="${h.tip}">${h.text}</span>` : '');
export function uniTagHtml(kind, st, tg, showFine = true) {
  const L = kind === '길이', v = L ? st?.Ulen : st?.Uwid, se = L ? st?.seLen : st?.seWid;
  if (!st || st.empty || !Number.isFinite(v) || !(st.relNoise <= 0.05)) return '';
  const c = st.preview ? 'preview' : uVerdict(v, tg, se, st.relNoise);   // 미리보기 = 판정 색 없음
  return `<span class="m3-uni ${c}" title="${kind} 균일도 · 목표 ${fmtTg(tg)}"><b>${fmtJudge(v)}</b> <small>목표 ${fmtTg(tg)}</small></span>${showFine ? fineTag(L ? fineLengthHint(st, tg) : fineWidthHint(st, tg)) : ''}`;   // '길이/폭 균일도' 글씨는 뺌(2026-11-22 사용자 — 제목이 이미 길이 1D·폭 1D) · 숫자·목표는 그대로
}
export const MIN_COLOR = '#1769ff';
// 계산 초반에는 최고점의 위치가 불안정해 노이즈가 5% 이하일 때만 표시한다.
export const MAX_COLOR = '#e5484d';
export const showMax = (st) => !!st && !st.empty && st.relNoise <= 0.05;
const mapMaxIdx = (G, map, mx) => { for (let k = 0; k < map.length; k++) if (G.valid[k] && map[k] === mx) return k; return -1; };
function maxRing(x, px, py, r, dpr) {
  // 빨간 배경에서도 고리가 보이도록 바깥쪽에 흰 테두리를 더한다.
  x.beginPath(); x.arc(px, py, r + 1.4 * dpr, 0, 2 * Math.PI);
  x.strokeStyle = '#ffffff'; x.lineWidth = 0.8 * dpr; x.stroke();
  x.beginPath(); x.arc(px, py, r, 0, 2 * Math.PI);
  x.strokeStyle = MAX_COLOR; x.lineWidth = 2 * dpr; x.stroke();
}
export const minDotR = (w, h, dpr = 1) => Math.max(1.5 * dpr, Math.min(3.5 * dpr, Math.min(w, h) * 0.02));
// 지도 배치(순수) — 한 줄(가로 = 길이 s, 1D 프로파일과 같은 가로축). 길고 좁은 관측면(예: 440 × 5.5 mm)은 상자 높이를 다 쓰면
// 폭이 수십 배 과장되므로 폭 확대를 EXAG_MAX 배까지만(띠 높이 최소 28 px) — 띠는 상자 가운데. (예전엔 여러 줄로 접었지만 1D 프로파일과 맞춰 보기 어려움)
// equal = 가로세로 같은 축척(확대 창에서 선택) — 줄 안에서 정확히 1:1.
// 반환 { ox, oy, PW, rowH, pitch, K, segL, w0, w1, L, xy(s, w) → [x, y], at(x, y) → [s, w] | null, exag(폭 과장 배수) }
// view(선택, 2026-11-12) = 보이는 범위 { s0, s1, w0, w1 } mm(큰 창 확대) — 상자(ox·oy·PW·rowH)는 전체 보기 그대로, 안의 mm 범위만 바꿈
export function mapLayout(G, W, H, dpr = 1, equal = false, view = null, rev = null) {
  const B = mapLayout0(G, W, H, dpr, equal, view);
  if (!rev?.s && !rev?.w) return B;
  // 뒤집기(2026-11-19) — 상자 안에서 거울. xy 는 그림 좌표만 거울, at 은 원래 s·w 를 돌려줌(클릭·영역·확대가 그대로 맞음)
  const mx = (px) => (rev.s ? 2 * B.ox + B.PW - px : px), my = (py) => (rev.w ? 2 * B.oy + B.rowH - py : py), xy0 = B.xy, at0 = B.at;
  return { ...B, rev: { s: !!rev.s, w: !!rev.w }, xy: (sv, w) => { const [px, py] = xy0(sv, w); return [mx(px), my(py)]; }, at: (px, py) => at0(mx(px), my(py)) };
}
function mapLayout0(G, W, H, dpr, equal, view) {
  const w0 = G.w0, w1 = G.w0 + G.nw * G.cell, wd = w1 - w0 || 1, L = G.L;
  let ox = MAP_PAD.l * dpr, oy = MAP_PAD.t * dpr, PW = W - (MAP_PAD.l + MAP_PAD.r) * dpr;
  const PH = H - (MAP_PAD.t + MAP_PAD.b) * dpr, gap = 16 * dpr;
  const K = 1;
  const segL = L / K;
  let rowH = Math.min(PH, Math.max(28 * dpr, wd * (PW / L) * EXAG_MAX));
  if (!equal) oy += (PH - rowH) / 2;
  if (equal) { const sc = Math.min(PW / segL, rowH / wd), pw = segL * sc, rh = wd * sc; ox += (PW - pw) / 2; oy += K > 1 ? 0 : (PH - rh) / 2; PW = pw; rowH = rh; }
  const pitch = rowH + (K > 1 ? gap : 0);
  const rowOf = (s) => Math.max(0, Math.min(K - 1, Math.floor(s / segL - 1e-9)));
  const xy = (s, w) => { const r = rowOf(s); return [ox + ((s - r * segL) / segL) * PW, oy + r * pitch + ((w1 - w) / wd) * rowH]; };
  const at = (px, py) => {
    const r = Math.floor((py - oy) / pitch), y = py - oy - r * pitch;
    if (r < 0 || r >= K || y < 0 || y > rowH || px < ox || px > ox + PW) return null;
    return [r * segL + ((px - ox) / PW) * segL, w1 - (y / rowH) * wd];
  };
  if (view) {
    const vs = view.s1 - view.s0 || 1, vw = view.w1 - view.w0 || 1;
    const vxy = (s, w) => [ox + ((s - view.s0) / vs) * PW, oy + ((view.w1 - w) / vw) * rowH];
    const vat = (px, py) => (px < ox || px > ox + PW || py < oy || py > oy + rowH ? null : [view.s0 + ((px - ox) / PW) * vs, view.w1 - ((py - oy) / rowH) * vw]);
    return { ox, oy, PW, rowH, pitch, K, segL: vs, sA: view.s0, w0: view.w0, w1: view.w1, L, xy: vxy, at: vat, exag: rowH / vw / (PW / vs), view };
  }
  return { ox, oy, PW, rowH, pitch, K, segL, sA: 0, w0, w1, L, xy, at, exag: rowH / wd / (PW / segL) };
}
// 1D 가로축을 값이 있는 칸 범위로 자름(모든 곡선 중 처음·마지막 유한 칸) — 관측면 밖(NaN) 칸 때문에 폭 프로파일 양끝이 비던 것(2026-10-29). 값이 없으면 그대로 — 순수
export function cropFinite(curves, x0, x1) {
  const n = curves[0]?.ys.length ?? 0; let a = n, b = -1;
  for (const c of curves) c.ys.forEach((v, k) => { if (Number.isFinite(v)) { a = Math.min(a, k); b = Math.max(b, k); } });
  if (b < 0 || (a === 0 && b === n - 1)) return { curves, x0, x1 };
  const dx = (x1 - x0) / n;
  return { curves: curves.map((c) => ({ ...c, ys: Array.from(c.ys).slice(a, b + 1) })), x0: x0 + a * dx, x1: x0 + (b + 1) * dx };
}
// 표 문자열(탭 구분) → Excel 용 CSV(쉼표 구분, 줄바꿈 CRLF, 쉼표·큰따옴표가 든 칸은 따옴표로 묶음) — 순수. BOM 은 저장할 때 붙임(더블클릭으로 한글·열이 바로 열림, 2026-11-02)
export function toCsv(text) {
  const q = (c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return text.split('\n').map((l) => l.split('\t').map(q).join(',')).join('\r\n');
}
// 2D 분포 표(탭 구분, 저장 때 toCsv) — 머리말(#) + 첫 줄 s 칸 중심(mm), 다음 줄부터 w 칸 중심(위 = +w 부터)과 값(최대 대비 %, 관측면 밖 = 빈칸) — 순수
const seq = (a, b, flip = false) => { const [x, y] = flip ? [b, a] : [a, b], d = y >= x ? 1 : -1, o = []; for (let k = x; d > 0 ? k <= y : k >= y; k += d) o.push(k); return o; };
const revNote = (rev) => (rev?.s || rev?.w ? [`# 화면 방향대로 — ${[rev.s ? '길이 s 반대' : '', rev.w ? '폭 w 반대' : ''].filter(Boolean).join(' · ')} (좌표 값은 원래 값)`] : []);
export function mapTxt(G, map, { name = '', quality = '', photons = null, noise = null, rev = null } = {}) {
  let mx = 0; for (let k = 0; k < map.length; k++) if (G.valid[k] && map[k] > mx) mx = map[k];
  const V = mapViewG(G);   // 그림과 같은 w 범위(관측면 밖 빈 줄 뺌)
  const SI = seq(0, G.ns - 1, rev?.s), WJ = seq(V.jB, V.jA, rev?.w);   // 화면 순서(왼쪽·위부터, 2026-11-19 돌리기·뒤집기)
  const f = (v) => String(+v.toFixed(3)), head = [
    '# UDS 2D 광량 분포 (관측면 전체 · 가장자리 포함 원자료) — 값 = 최대 대비 % · 빈칸 = 관측면 밖',
    `# ${name ? `이름 ${name} · ` : ''}길이 s 0–${f(G.L)} mm · 폭 w ${f(V.w0)}–${f(V.w0 + V.nw * G.cell)} mm · 칸 ${G.ns} × ${V.nw} (${f(G.ds)} × ${f(G.cell)} mm)${quality ? ` · 화질 ${quality}` : ''}${photons ? ` · 광선 ${photons}` : ''}${Number.isFinite(noise) ? ` · 오차 ±${(noise * 100).toFixed(2)}%` : ''}`,
    ...revNote(rev),
    ['w\\s(mm)', ...SI.map((i) => f((i + 0.5) * G.ds))].join('\t'),
  ];
  for (const j of WJ) {
    const row = [f(G.w0 + (j + 0.5) * G.cell)];
    for (const i of SI) { const k = i * G.nw + j; row.push(G.valid[k] && mx > 0 ? ((map[k] / mx) * 100).toFixed(2) : ''); }
    head.push(row.join('\t'));
  }
  return head.join('\n') + '\n';
}
// 선택 선 TXT(순수, 2026-10-30) — 2D 에서 고른 점을 지나는 길이 방향(그 w 줄)·폭 방향(그 s 칸) 원자료. 평활 없음,
// 값 = 2D 최대 대비 %(2D TXT 와 같은 기준이라 서로 맞음), 관측면 밖 = 빈칸 · 폭 방향은 2D 그림 범위(빈 줄 뺌)
export function lineTxt(G, map, pin, { name = '', quality = '', photons = null, rev = null } = {}) {
  const i = Math.max(0, Math.min(G.ns - 1, Math.floor(pin.s / G.ds))), j = Math.max(0, Math.min(G.nw - 1, Math.floor((pin.w - G.w0) / G.cell)));
  let mx = 0; for (let k = 0; k < map.length; k++) if (G.valid[k] && map[k] > mx) mx = map[k];
  const f = (v) => String(+v.toFixed(3)), val = (k) => (G.valid[k] && mx > 0 ? ((map[k] / mx) * 100).toFixed(2) : ''), V = mapViewG(G);
  const sC = (i + 0.5) * G.ds, wC = G.w0 + (j + 0.5) * G.cell;
  const out = ['# UDS 선택 선 원자료 — 평활 없음 · 값 = 2D 최대 대비 %(2D CSV 와 같은 기준) · 빈칸 = 관측면 밖',
    `# ${name ? `이름 ${name} · ` : ''}선택 점 s ${f(sC)} mm · w ${f(wC)} mm (칸 ${f(G.ds)} × ${f(G.cell)} mm)${quality ? ` · 화질 ${quality}` : ''}${photons ? ` · 광선 ${photons}` : ''}`,
    '', `# 길이 방향 — w = ${f(wC)} mm 줄`, 's (mm)\t값 (%)'];
  for (const a of seq(0, G.ns - 1, rev?.s)) out.push(`${f((a + 0.5) * G.ds)}\t${val(a * G.nw + j)}`);
  out.push('', `# 폭 방향 — s = ${f(sC)} mm 칸 (위 = +w)`, 'w (mm)\t값 (%)');
  for (const b of seq(V.jB, V.jA, rev?.w)) out.push(`${f(G.w0 + (b + 0.5) * G.cell)}\t${val(i * G.nw + b)}`);
  return out.join('\n') + '\n';
}
// 1D 프로파일 TXT(탭 구분) — 그림마다 '# 제목' + 머리줄(x 이름, 곡선 이름) + x 칸 중심과 곡선별 값(최대 대비 %, 원자료 raw 우선, 값 없음 = 빈칸).
// list = [{ title, v: { curves, opt:{ x0, x1, xl } } | null }] — v 없는 그림은 건너뜀 — 순수
export function profileTxt(list) {
  const f = (v) => String(+v.toFixed(3)), out = ['# UDS 1D 프로파일 — 값 = 최대 대비 %(원자료 · 화면 곡선은 노이즈만 다듬어 그림) · 빈칸 = 값 없음'];
  for (const { title, v } of list) {
    if (!v?.curves?.length) continue;
    const { x0, x1, xl } = v.opt, n = v.curves[0].ys.length, dx = (x1 - x0) / n;
    out.push('', `# ${title}`, [xl, ...v.curves.map((c) => c.name)].join('\t'));
    for (const i of seq(0, n - 1, !!v.opt.rev)) out.push([f(x0 + (i + 0.5) * dx), ...v.curves.map((c) => { const y = c.ys[i]; return Number.isFinite(y) ? (y * 100).toFixed(2) : ''; })].join('\t'));
  }
  return out.join('\n') + '\n';
}
// 2D 에서 지정한 칸 (i, j) 을 지나는 1D 곡선 — along = 길이 방향(w 칸 j 고정), across = 폭 방향(s 칸 i 고정, 원형 라인이면 반경 방향).
// 각 곡선은 자기 최대 = 1, 관측면 밖 칸 = NaN(끊김) — 순수
export function pointProfiles(G, map, i, j) {
  const along = new Float64Array(G.ns), across = new Float64Array(G.nw);
  for (let a = 0; a < G.ns; a++) { const k = a * G.nw + j; along[a] = G.valid[k] ? map[k] : NaN; }
  for (let b = 0; b < G.nw; b++) { const k = i * G.nw + b; across[b] = G.valid[k] ? map[k] : NaN; }
  for (const c of [along, across]) { const m = finiteMax(c); for (let k = 0; k < c.length; k++) c[k] = m > 0 ? c[k] / m : NaN; }
  return { along, across };
}
// 2D 표시 폭 범위 = 관측면 안 칸이 하나라도 있는 w 줄(jA~jB)만 — 위아래 빈(회색) 띠를 잘라 1D 폭 프로파일과 같은 범위(2026-10-29)
// 격자 칸 (i, j) 중심의 (s, w) mm — j 는 전체 격자 번호라 G.w0 기준(표시 범위 시작점이 아님) — 순수
export const mapCellSW = (G, i, j) => [(i + 0.5) * G.ds, G.w0 + (j + 0.5) * G.cell];
// 2D 표시·TXT 격자 = 면 전체(가장자리 제외 없음, 2026-11-02). 판정·1D 폭 평균은 G 그대로
const FULLG = new WeakMap();
export function fullG(G) { if (!G.validAll) return G; if (!FULLG.has(G)) FULLG.set(G, { ...G, valid: G.validAll, area: G.areaAll }); return FULLG.get(G); }
// 큰 창 2D 기본 = 실제 비율 — 단, 띠가 납작해지는 긴 면(폭/길이 < 6%, 예: 400×4.4 mm 는 높이 11 px)은 폭을 늘려 보여 줌 — 순수
export const defaultEqual = (G) => { if (!G) return true; const V = mapViewG(G); return (V.nw * V.cell) / G.L >= 0.06; };
const VIEWG = new WeakMap();
export function mapViewG(G) {
  if (VIEWG.has(G)) return VIEWG.get(G);
  let jA = G.nw, jB = -1;
  for (let i = 0; i < G.ns; i++) for (let j = 0; j < G.nw; j++) if (G.valid[i * G.nw + j]) { if (j < jA) jA = j; if (j > jB) jB = j; }
  const v = jB < 0 ? { ...G, jA: 0, jB: G.nw - 1 } : { ...G, w0: G.w0 + jA * G.cell, nw: jB - jA + 1, jA, jB };
  VIEWG.set(G, v); return v;
}
function mapBox(cv, G, dpr, equal) { return mapLayout(mapViewG(G), cv.width, cv.height, dpr, equal, cv._view ?? null, cv._mapv?.v?.rev ?? null); }   // rev = 돌리기·뒤집기에 따른 길이·폭 방향(2026-11-19)   // cv._view = 큰 창 확대 범위(mm)
// 색 막대(0~100%) — 펼친 띠·모양 그림 공용
function colorBar(x, W, H, dpr, v = null) {   // v.lumMax 가 있고 단위가 휘도면 cd/m² 눈금
  const cTop = MAP_PAD.t * dpr, PH = H - (MAP_PAD.t + MAP_PAD.b) * dpr, bx = W - (MAP_PAD.r - 12) * dpr, bw = 11 * dpr;
  for (let i = 0; i < PH; i++) { const l = lutIndex(1 - i / PH) * 3; x.fillStyle = `rgb(${LUT[l]},${LUT[l + 1]},${LUT[l + 2]})`; x.fillRect(bx, cTop + i, bw, 1.5); }
  x.strokeStyle = 'rgba(128,140,160,.7)'; x.strokeRect(bx, cTop, bw, PH);
  x.fillStyle = '#8a93a6'; x.textAlign = 'left'; x.textBaseline = 'middle';
  const lab = barLabels(lumU(), v?.lumMax); BAR_STEPS.forEach((p, n) => x.fillText(lab[n], bx + bw + 4 * dpr, cTop + (1 - p / 100) * PH));
  if (lumU() === 'lum' && v?.lumMax > 0) { x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText('cd/m²', bx - 2 * dpr, cTop + PH + 5 * dpr); }
}
// 모양대로 그리기(2026-11-06): mode 'ring' = 링(두께 확대) · 'real' = 관측면 실제 모양(실제 비율). 칸 값은 그대로 — map-shape.js
// 선택 영역 테두리 점(순수, 2026-11-13) — 링·실제 모양 그림은 s·w 가 곧은 선이 아니므로 위(큰 w)·아래 변을 n 칸으로 나눠 따라감. toPx(s, w) → [px, py]
export function regionOutline(R, toPx, n = 32) {
  const sa = Math.min(R.s0, R.s1), sb = Math.max(R.s0, R.s1), wa = Math.min(R.w0, R.w1), wb = Math.max(R.w0, R.w1), at = (q) => sa + ((sb - sa) * q) / n;
  return [...Array.from({ length: n + 1 }, (_, q) => toPx(at(q), wb)), ...Array.from({ length: n + 1 }, (_, q) => toPx(at(n - q), wa))];
}
// 링 시작점 s = 0 단면(2026-11-18 사용자) — 흰 점선(폭 방향) + s 가 늘어나는 쪽 화살표 + '0'. 3D 관측면의 흰 점선과 같은 자리
function startMark(x, Ly, G, rows, dpr) {
  const wA = G.w0 + rows[0] * G.cell, wB = G.w0 + (rows[1] + 1) * G.cell, wc = (wA + wB) / 2, p = Ly.toPx(0, wA), q = Ly.toPx(0, wB);
  x.save(); x.strokeStyle = '#ffffff'; x.lineWidth = 1.6 * dpr; x.setLineDash([4 * dpr, 3 * dpr]);
  x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke(); x.setLineDash([]);
  const a0 = Ly.toPx(0, wc), a1 = Ly.toPx(Math.min(10 * G.ds, G.L / 12), wc), dx = a1[0] - a0[0], dy = a1[1] - a0[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, h = 5 * dpr;
  const tip = [a0[0] + ux * Math.max(d, 14 * dpr), a0[1] + uy * Math.max(d, 14 * dpr)];
  x.beginPath(); x.moveTo(a0[0], a0[1]); x.lineTo(tip[0], tip[1]); x.moveTo(tip[0] - ux * h - uy * h * 0.6, tip[1] - uy * h + ux * h * 0.6); x.lineTo(tip[0], tip[1]); x.lineTo(tip[0] - ux * h + uy * h * 0.6, tip[1] - uy * h - ux * h * 0.6); x.stroke();
  x.font = `bold ${11 * dpr}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 3 * dpr; x.strokeStyle = 'rgba(10,14,22,.85)';
  const lx = a0[0] - ux * 9 * dpr, ly = a0[1] - uy * 9 * dpr; x.strokeText('0', lx, ly); x.fillStyle = '#ffffff'; x.fillText('0', lx, ly);
  x.restore();
}
// 화소(가운데) → 칸 번호(없으면 −1). 칸마다 자기 상자 안 화소만 검사(볼록 사각형 안 = 네 변 같은 쪽)
function pixCells(Ly, G, rows, W, H) {
  const idx = new Int32Array(W * H).fill(-1), fu = new Float32Array(W * H), fv = new Float32Array(W * H);
  for (let i = 0; i < G.ns; i++) for (let j = rows[0]; j <= rows[1]; j++) {
    const q = Ly.quad(i, j), k = i * G.nw + j;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [px, py] of q) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
    const ax = Math.max(0, Math.ceil(x0 - 0.5)), bx = Math.min(W - 1, Math.floor(x1 - 0.5)), ay = Math.max(0, Math.ceil(y0 - 0.5)), by = Math.min(H - 1, Math.floor(y1 - 0.5));
    for (let py = ay; py <= by; py++) for (let px = ax; px <= bx; px++) {
      const cx = px + 0.5, cy = py + 0.5; let pos = 0, neg = 0;
      for (let a = 0; a < 4; a++) { const [ux, uy] = q[a], [vx, vy] = q[(a + 1) & 3], c = (vx - ux) * (cy - uy) - (vy - uy) * (cx - ux); if (c > 0) pos++; else if (c < 0) neg++; }
      if (pos && neg) continue;
      const p = py * W + px; idx[p] = k;
      // 칸 안 위치(u, v) — 이중 선형 역변환(뉴턴 4회). 칸 사이 보간용(2026-11-22)
      let u = 0.5, vv = 0.5;
      for (let it = 0; it < 4; it++) {
        const a = q[0], b = q[1], c = q[2], d = q[3];
        const fx = a[0] * (1 - u) * (1 - vv) + b[0] * u * (1 - vv) + c[0] * u * vv + d[0] * (1 - u) * vv - cx, fy = a[1] * (1 - u) * (1 - vv) + b[1] * u * (1 - vv) + c[1] * u * vv + d[1] * (1 - u) * vv - cy;
        const xu = (b[0] - a[0]) * (1 - vv) + (c[0] - d[0]) * vv, yu = (b[1] - a[1]) * (1 - vv) + (c[1] - d[1]) * vv, xv = (d[0] - a[0]) * (1 - u) + (c[0] - b[0]) * u, yv = (d[1] - a[1]) * (1 - u) + (c[1] - b[1]) * u, det = xu * yv - xv * yu;
        if (!det) break;
        u -= (fx * yv - fy * xv) / det; vv -= (fy * xu - fx * yu) / det;
      }
      fu[p] = Math.max(0, Math.min(1, u)); fv[p] = Math.max(0, Math.min(1, vv));
    }
  }
  return { idx, fu, fv };
}
// 화소 값 = 이웃 네 칸 가운데 값의 이중 선형 보간(2026-11-22 사용자: 시뮬레이션 결과가 화소처럼 보임) — 칸 가운데 = 그 칸 값 그대로.
// 링은 s 이음매 너머로 이어 붙이고, 관측면 밖 칸은 빼고 남은 칸끼리 다시 나눔. 판정·최저점·마우스 값은 원자료(map) 그대로 — 표시 전용
function pixValue(G, dm, rows, k, u, v) {
  const fs = Math.floor(k / G.nw) + u - 0.5, fw = (k % G.nw) + v - 0.5, i0 = Math.floor(fs), j0 = Math.floor(fw), a = fs - i0, b = fw - j0;
  let sum = 0, wt = 0;
  for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) {
    let i = i0 + di; const j = Math.max(rows[0], Math.min(rows[1], j0 + dj));
    if (G.closed) i = ((i % G.ns) + G.ns) % G.ns; else i = Math.max(0, Math.min(G.ns - 1, i));
    const kk = i * G.nw + j, w = (di ? a : 1 - a) * (dj ? b : 1 - b);
    if (w > 0 && G.valid[kk]) { sum += w * dm[kk]; wt += w; }
  }
  return wt > 0 ? sum / wt : dm[k];
}
// 실제 비율 그림의 x·y 눈금(mm) — 왼쪽 아래 = 0(도면 치수처럼 끝에서부터), 화면에서 돌리면 돌린 방향 그대로
function shapeAxes(x, Ly, dpr) {
  const [rx, ry, rw, rh] = Ly.info.rect, [mx, my] = Ly.info.mm, g = 4 * dpr, x0 = rx - g, y0 = ry + rh + g;
  x.font = `${10.5 * dpr}px sans-serif`; x.strokeStyle = 'rgba(128,140,160,.7)'; x.fillStyle = '#8a93a6'; x.lineWidth = dpr;
  x.beginPath(); x.moveTo(rx, y0); x.lineTo(rx + rw, y0); x.moveTo(x0, ry); x.lineTo(x0, ry + rh);
  const tx = axisTicks(mx, rw, 46 * dpr), ty = axisTicks(my, rh, 24 * dpr);
  for (const t of tx) { const p = rx + (t / mx) * rw; x.moveTo(p, y0); x.lineTo(p, y0 + 3 * dpr); }
  for (const t of ty) { const p = ry + rh - (t / my) * rh; x.moveTo(x0, p); x.lineTo(x0 - 3 * dpr, p); }
  x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'top'; for (const t of tx) x.fillText(`${+t.toFixed(1)}`, rx + (t / mx) * rw, y0 + 4 * dpr);
  x.textAlign = 'right'; x.textBaseline = 'middle'; for (const t of ty) x.fillText(`${+t.toFixed(1)}`, x0 - 5 * dpr, ry + rh - (t / my) * rh);
}
function drawShapeMap(cv, v, dpr, hover, mode) {
  const { G, map } = v, x = cv.getContext('2d'), W = cv.width, H = cv.height, VG = mapViewG(G), rows = [VG.jA ?? 0, VG.jB ?? G.nw - 1];
  const real = mode === 'real', pl = real ? 44 : 14, pb = real ? 32 : 22;   // 실제 비율 = 왼쪽·아래에 mm 눈금 자리(2026-12-15 사용자)
  const box = { x: pl * dpr, y: MAP_PAD.t * dpr, w: W - (pl + MAP_PAD.r) * dpr, h: H - (MAP_PAD.t + pb) * dpr };
  const Ly = shapeLayout(G, v.shape, box, rows, mode);
  const face = mode === 'real' ? v.shape?.face ?? null : null;   // 실제 비율 = 3D 관측면과 같은 윤곽(2026-12-15 사용자)
  cv._mapv.at = (px, py) => { if (!face) return Ly.at(px, py); const k = cv._pix?.cell?.[Math.floor(py) * W + Math.floor(px)] ?? -1; return k >= 0 ? [Math.floor(k / G.nw), k % G.nw] : null; }; cv._mapv.ly = Ly;
  x.clearRect(0, 0, W, H);
  let mx = 0, kMin = -1; for (let k = 0; k < map.length; k++) if (G.valid[k] && map[k] > mx) mx = map[k];
  x.lineWidth = 0.8 * dpr; x.lineJoin = 'round';
  // 화소 → 칸 표(2026-11-19) — 배치(격자·모양·크기·줄)가 같으면 다시 안 만듦. 갱신마다 칸마다 fill·stroke 하던 것이
  // 고화질 링(6.8만 칸)에서 1초 넘게 화면을 잡아 '화면이 9초 동안 멈춤'. 이제 갱신 = 화소에 칸 색만 채움
  let T = cv._pix;
  if (!T || T.G !== G || T.shape !== v.shape || T.W !== W || T.H !== H || T.mode !== mode || T.r0 !== rows[0] || T.r1 !== rows[1] || T.box !== JSON.stringify(box)) {
    T = cv._pix = { G, shape: v.shape, W, H, mode, r0: rows[0], r1: rows[1], box: JSON.stringify(box), ...(face ? facePixels(face, G, rows, Ly.faceToPx, W, H) : pixCells(Ly, G, rows, W, H)), built: (T?.built ?? 0) + 1 };
  }
  if (mx > 0) {
    const img = x.createImageData(W, H), d = img.data, idx = T.idx, col = new Int16Array(map.length).fill(-1);
    const dm = v.draw ?? map;   // 색 = 다듬은 지도 · 최저점·최대 = 원자료
    for (let k = 0; k < map.length; k++) if (G.valid[k]) { col[k] = lutIndex(dm[k] / mx) * 3; if (kMin < 0 || map[k] < map[kMin]) kMin = k; }
    for (let p = 0, q = 0; p < idx.length; p++, q += 4) { const k = idx[p]; if (k < 0 || (!face && col[k] < 0)) continue; const fraction = pixValue(G, dm, rows, k, T.fu[p], T.fv[p]) / mx;
      if (v.lit) {
        const level = Math.max(0, fraction * v.litMax / 1000);
        d[q] = d[q + 1] = d[q + 2] = Math.round(255 * Math.sqrt(level / (1 + level)));
        d[q + 3] = 255;
        continue;
      }
      const l = lutIndex(fraction) * 3; d[q] = LUT[l]; d[q + 1] = LUT[l + 1]; d[q + 2] = LUT[l + 2]; d[q + 3] = 255; }   // 칸 사이 보간(2026-11-22)
    x.putImageData(img, 0, 0);
  }
  if (v.lit) return;   // 그림 위 안내 글씨 없음(2026-12-21 사용자)
  if (G.closed) startMark(x, Ly, G, rows, dpr);   // 링 시작점 s = 0 — 3D 의 흰 점선과 같은 자리(2026-11-18)
  colorBar(x, W, H, dpr, v);
  if (real) shapeAxes(x, Ly, dpr);
  x.font = `${10.5 * dpr}px sans-serif`; x.fillStyle = '#8a93a6'; x.textAlign = 'right'; x.textBaseline = 'bottom';
  x.fillText(mode === 'ring' ? '링 · 두께 확대 — [실제 비율] = 실제 모양' : `x·y (mm) · 가로 ${Ly.info.mm[0].toFixed(1)} × 세로 ${Ly.info.mm[1].toFixed(1)} mm`, box.x + box.w, H - 3 * dpr);
  // 링 시작점(흰 점 · s 0) 표시 뺌(2026-11-17 사용자) — 최저·최고점이 2D·3D 에 같이 찍혀 위치를 맞출 수 있음
  if (v.showMax && mx > 0) { const kM = mapMaxIdx(G, map, mx); if (kM >= 0) { const [cs, cw] = mapCellSW(G, Math.floor(kM / G.nw), kM % G.nw), [px, py] = Ly.toPx(cs, cw); maxRing(x, px, py, minDotR(box.w, box.h, dpr), dpr); } }   // 최고점 = 빨간 고리(2026-11-17)
  if (kMin >= 0) { const i = Math.floor(kMin / G.nw), j = kMin % G.nw, [cs, cw] = mapCellSW(G, i, j), [px, py] = Ly.toPx(cs, cw); x.beginPath(); x.arc(px, py, minDotR(box.w, box.h, dpr), 0, 2 * Math.PI); x.fillStyle = MIN_COLOR; x.fill(); x.strokeStyle = '#ffffff'; x.lineWidth = 0.8 * dpr; x.stroke(); }
  if (v.pin) { const [px, py] = Ly.toPx(v.pin.s, v.pin.w); x.beginPath(); x.arc(px, py, 4 * dpr, 0, 2 * Math.PI); x.fillStyle = PIN_COLOR; x.fill(); x.strokeStyle = 'rgba(10,14,22,.9)'; x.lineWidth = 1.5 * dpr; x.stroke(); }
  for (const R of [cv._region, cv._drag]) {   // 선택 영역 — 펼친 그림과 같은 주황 테두리(2026-11-13 사용자: 실제 비율·링으로 돌아가면 어딜 골랐는지 안 보임)
    if (!R) continue;
    const pts = regionOutline(R, Ly.toPx); x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (const [px, py] of pts.slice(1)) x.lineTo(px, py); x.closePath();
    x.setLineDash(R === cv._drag ? [5 * dpr, 4 * dpr] : []); x.strokeStyle = 'rgba(10,14,22,.85)'; x.lineWidth = 3.5 * dpr; x.stroke(); x.strokeStyle = PIN_COLOR; x.lineWidth = 1.6 * dpr; x.stroke(); x.setLineDash([]);
  }
  if (hover && mx > 0) {
    const [i, j] = hover, k = i * G.nw + j, [cs, cw] = mapCellSW(G, i, j), val = G.valid[k] ? levelText(map[k] / mx, lumU(), v.lumMax) : '관측면 밖', q = Ly.quad(i, j);
    x.beginPath(); x.moveTo(q[0][0], q[0][1]); for (let a = 1; a < 4; a++) x.lineTo(q[a][0], q[a][1]); x.closePath(); x.strokeStyle = '#ffffff'; x.lineWidth = 1.5 * dpr; x.stroke();
    const lbl = `s ${cs.toFixed(1)} · w ${cw.toFixed(1)} mm · ${val}`, tw = x.measureText(lbl).width;
    x.fillStyle = 'rgba(20,26,38,.88)'; x.fillRect(box.x, box.y, tw + 8 * dpr, 16 * dpr);
    x.fillStyle = '#e6ebf2'; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(lbl, box.x + 4 * dpr, box.y + 2 * dpr);
  }
}
export function drawMap(cv, v, dpr = 1, hover = null, equal = false) {
  cv._mapv = { v, dpr, equal };
  LUT ??= buildLut();
  const mode = equal && v.shape ? 'real' : v.G.closed && !cv._flat ? 'ring' : null;   // _flat = 큰 창에서 확대·영역 선택하려고 링을 펼침(전체 보기·더블클릭이면 다시 링)   // 링 = 링 모양(두께 확대) · 실제 비율 = 실제 모양(모양 정보가 있을 때)
  if (mode) return drawShapeMap(cv, v, dpr, hover, mode);
  const { G, map } = v, x = cv.getContext('2d'), W = cv.width, H = cv.height, B = mapBox(cv, G, dpr, equal), { ox, oy, PW, rowH, pitch, K, segL, sA, w0, w1, L, xy } = B;
  x.clearRect(0, 0, W, H);
  let mx = 0; for (let k = 0; k < map.length; k++) if (G.valid[k] && map[k] > mx) mx = map[k];
  // 칸 그림(가로 = s, 세로 위 = +w) → 줄마다 잘라 붙임(전체 띠를 K 배 길이로 그리고 그 줄 영역만 보이게)
  const tmp = document.createElement('canvas'); tmp.width = G.ns; tmp.height = G.nw;
  const tx = tmp.getContext('2d'), img = tx.createImageData(G.ns, G.nw), d = img.data, [nr, ng, nb] = NO_DATA_RGB, dm = v.draw ?? map;   // 색 = 다듬은 지도 · 최저점·최대·마우스 값 = 원자료
  let kMin = -1;
  for (let i = 0; i < G.ns; i++) for (let j = 0; j < G.nw; j++) {
    const k = i * G.nw + j, q = ((G.nw - 1 - j) * G.ns + i) * 4;
    if (G.valid[k] && mx > 0) { const l = lutIndex(dm[k] / mx) * 3; d[q] = LUT[l]; d[q + 1] = LUT[l + 1]; d[q + 2] = LUT[l + 2]; if (kMin < 0 || map[k] < map[kMin]) kMin = k; }
    else { d[q] = nr; d[q + 1] = ng; d[q + 2] = nb; }
    d[q + 3] = 255;
  }
  tx.putImageData(img, 0, 0);
  x.imageSmoothingEnabled = !!v.smooth || (PW * K) / G.ns > 6;   // 부드럽게 = 칸 중심 사이 선형 보간(칸 중심 값 = 원자료 그대로), 끄면 칸 그대로(칸이 크게 보일 때만 보간)
  x.font = `${10.5 * dpr}px sans-serif`;
  const ss = niceStep(segL, Math.max(2, Math.round(PW / (70 * dpr))));
  for (let r = 0; r < K; r++) {
    const ry = oy + r * pitch, s0 = sA + r * segL, s1 = s0 + segL;
    const VG = mapViewG(G);   // 빈 줄을 뺀 w 줄만(그림 위 = +w = 큰 j)
    x.save(); x.beginPath(); x.rect(ox, ry, PW, rowH); x.clip();
    if (B.rev) { x.translate(ox + PW / 2, ry + rowH / 2); x.scale(B.rev.s ? -1 : 1, B.rev.w ? -1 : 1); x.translate(-(ox + PW / 2), -(ry + rowH / 2)); }   // 뒤집기 = 상자 안 거울(눈금 글씨는 아래에서 바로 씀)
    if (B.view) { const V = B.view; x.drawImage(tmp, V.s0 / G.ds, G.nw - (V.w1 - G.w0) / G.cell, (V.s1 - V.s0) / G.ds, (V.w1 - V.w0) / G.cell, ox, ry, PW, rowH); }   // 확대 = 보이는 칸 범위만
    else x.drawImage(tmp, 0, G.nw - 1 - VG.jB, G.ns, VG.nw, ox - r * PW, ry, PW * K, rowH);
    x.restore();
    x.strokeStyle = 'rgba(128,140,160,.7)'; x.lineWidth = dpr; x.strokeRect(ox, ry, PW, rowH);
    x.fillStyle = '#8a93a6'; x.textAlign = 'center'; x.textBaseline = 'top';   // s 눈금(줄 아래)
    for (let sv = Math.ceil(s0 / ss - 1e-9) * ss; sv <= s1 + 1e-9; sv += ss) {
      const px0 = ox + ((sv - s0) / segL) * PW, px = B.rev?.s ? 2 * ox + PW - px0 : px0;
      x.strokeStyle = 'rgba(128,140,160,.6)'; x.beginPath(); x.moveTo(px, ry + rowH); x.lineTo(px, ry + rowH + 3 * dpr); x.stroke();
      x.fillText(`${+sv.toFixed(1)}`, px, ry + rowH + 4 * dpr);
    }
  }
  const yEnd = oy + (K - 1) * pitch + rowH;
  x.fillStyle = '#8a93a6'; x.textAlign = 'right'; x.textBaseline = 'top';
  x.fillText(`s (mm)${B.exag > 1.6 ? ` · 폭 ×${B.exag.toFixed(1)} 확대` : ''}`, ox + PW, yEnd + 17 * dpr);
  // w 눈금(첫 줄 왼쪽)
  const ws = niceStep(w1 - w0, Math.max(2, Math.round(rowH / (28 * dpr)))), WY = (w) => { const y = oy + ((w1 - w) / (w1 - w0)) * rowH; return B.rev?.w ? 2 * oy + rowH - y : y; };
  x.textBaseline = 'middle'; x.strokeStyle = 'rgba(128,140,160,.6)';
  for (let w = Math.ceil(w0 / ws - 1e-9) * ws; w <= w1 + 1e-9; w += ws) { x.beginPath(); x.moveTo(ox - 3 * dpr, WY(w)); x.lineTo(ox, WY(w)); x.stroke(); x.fillText(`${+w.toFixed(1)}`, ox - 5 * dpr, WY(w)); }
  x.save(); x.translate(10 * dpr, oy + rowH / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillText('w (mm)', 0, 0); x.restore();
  // 색 막대(0~100%) + 최저 위치
  colorBar(x, W, H, dpr, v);
  x.save(); x.beginPath(); x.rect(ox, oy, PW, rowH); x.clip();   // 확대 때 상자 밖으로 나간 표시는 자름
  if (v.showMax && mx > 0) { const kM = mapMaxIdx(G, map, mx); if (kM >= 0) { const [cs, cw] = mapCellSW(G, Math.floor(kM / G.nw), kM % G.nw), [px, py] = xy(cs, cw); maxRing(x, px, py, minDotR(PW, rowH, dpr), dpr); } }   // 최고점 = 빨간 고리(2026-11-17)
  if (kMin >= 0) {   // 최저 위치 = 파란 점만(글씨는 작은 그림을 가림, 2026-11-04) · 크기는 그림에 맞춤
    const i = Math.floor(kMin / G.nw), j = kMin % G.nw, [cs, cw] = mapCellSW(G, i, j), [px, py] = xy(cs, cw);
    x.beginPath(); x.arc(px, py, minDotR(PW, rowH, dpr), 0, 2 * Math.PI); x.fillStyle = MIN_COLOR; x.fill(); x.strokeStyle = '#ffffff'; x.lineWidth = 0.8 * dpr; x.stroke();
  }
  // 지정 점(클릭) — 주황 십자선 + 점: 이 점을 지나는 길이·폭 1D 프로파일이 아래에 함께 나옴
  if (v.pin) {
    const [px, py] = xy(v.pin.s, v.pin.w);
    x.beginPath(); x.moveTo(px, oy); x.lineTo(px, oy + rowH); x.moveTo(ox, py); x.lineTo(ox + PW, py);
    x.strokeStyle = 'rgba(10,14,22,.85)'; x.lineWidth = 3.2 * dpr; x.stroke();   // 어두운 테두리 — 주황·빨강 분포 위에서도 보이게
    x.strokeStyle = PIN_COLOR; x.lineWidth = 1.3 * dpr; x.stroke();
    x.beginPath(); x.arc(px, py, 4 * dpr, 0, 2 * Math.PI); x.fillStyle = PIN_COLOR; x.fill(); x.strokeStyle = 'rgba(10,14,22,.9)'; x.lineWidth = 1.5 * dpr; x.stroke();
  }
  // 선택 영역(2026-11-12) — 주황 사각형(어두운 테두리 위). cv._region = { s0, s1, w0, w1 } mm · cv._drag = 끄는 중 미리보기
  for (const R of [cv._region, cv._drag]) {
    if (!R) continue;
    const [ax, ay] = xy(Math.min(R.s0, R.s1), Math.max(R.w0, R.w1)), [bx, by] = xy(Math.max(R.s0, R.s1), Math.min(R.w0, R.w1));
    x.setLineDash(R === cv._drag ? [5 * dpr, 4 * dpr] : []);
    x.strokeStyle = 'rgba(10,14,22,.85)'; x.lineWidth = 3.5 * dpr; x.strokeRect(ax, ay, bx - ax, by - ay);
    x.strokeStyle = PIN_COLOR; x.lineWidth = 1.6 * dpr; x.strokeRect(ax, ay, bx - ax, by - ay); x.setLineDash([]);
  }
  x.restore();
  // 마우스 위치 읽기(칸 [i, j]) — 그 줄 안에서 십자선
  if (hover && mx > 0) {
    const [i, j] = hover, k = i * G.nw + j, [cs, cw] = mapCellSW(G, i, j), val = G.valid[k] ? levelText(map[k] / mx, lumU(), v.lumMax) : '관측면 밖';
    const [px, py] = xy(cs, cw), ry = oy + Math.max(0, Math.min(K - 1, Math.floor(cs / segL - 1e-9))) * pitch;
    x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = dpr; x.setLineDash([3 * dpr, 3 * dpr]);
    x.beginPath(); x.moveTo(px, ry); x.lineTo(px, ry + rowH); x.moveTo(ox, py); x.lineTo(ox + PW, py); x.stroke(); x.setLineDash([]);
    const lbl = `s ${cs.toFixed(1)} · w ${cw.toFixed(1)} mm · ${val}`, tw = x.measureText(lbl).width;
    const lx = Math.max(ox + 3 * dpr, px + tw + 14 * dpr > ox + PW ? px - tw - 10 * dpr : px + 6 * dpr);
    x.fillStyle = 'rgba(20,26,38,.88)'; x.fillRect(lx - 3 * dpr, ry + 3 * dpr, tw + 6 * dpr, 15 * dpr);
    x.fillStyle = '#e6ebf2'; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(lbl, lx, ry + 5 * dpr);
  }
}
function wireMapHover(cv) {
  if (cv._mhover) return;
  cv._mhover = true;
  const cell = (e) => {
    const M = cv._mapv; if (!M) return null;
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * (cv.width / r.width), py = (e.clientY - r.top) * (cv.height / r.height);
    if (M.at) return M.at(px, py);   // 링·실제 모양 그림
    const b = mapBox(cv, M.v.G, M.dpr, M.equal);
    const sw = b.at(px, py); if (!sw) return null;
    const G = M.v.G, i = Math.floor(sw[0] / G.ds), j = Math.floor((sw[1] - G.w0) / G.cell);
    return i >= 0 && i < G.ns && j >= 0 && j < G.nw ? [i, j] : null;
  };
  cv.addEventListener('mousemove', (e) => { const M = cv._mapv; if (M) drawMap(cv, M.v, M.dpr, cell(e), M.equal); });
  cv.addEventListener('mouseleave', () => { const M = cv._mapv; if (M) drawMap(cv, M.v, M.dpr, null, M.equal); });
  cv.addEventListener('contextmenu', (e) => { if (!cv._mapv || !cv._onMenu) return; e.preventDefault(); cv._onMenu(e, cell(e), cv); });   // 우클릭 = CSV·이미지 메뉴
  cv.addEventListener('click', (e) => { if (cv._noClick) { cv._noClick = false; return; } const M = cv._mapv, c = cell(e); if (M && c) cv._onPin?.(c, M.v.G); else cv._onPinOff?.(); });   // 클릭 = 그 점 프로파일 지정 · 그림 밖 여백 = 해제
}
const clearCanvas = (c) => c.getContext('2d').clearRect(0, 0, c.width, c.height);
const dprNow = () => Math.max(1, globalThis.devicePixelRatio || 1);
// 큰 창 그림의 실제 픽셀 크기(2026-11-18) — 칸의 레이아웃 크기 × DPR. getBoundingClientRect 는 창이 ④ 칩에서 펼쳐지는 동안(가로·세로 다른 scale) 줄어든 크기라
// 그때 잰 크기로 그리면 펼친 뒤 그림이 세로로 늘어나 보였음(계산이 멈춰 있으면 다시 그릴 일이 없어 그대로 남음)
export const canvasPx = (cv, d) => [Math.round(cv.clientWidth * d), Math.round(cv.clientHeight * d)];
// 캔버스를 화면 크기 × DPR 로 맞춘다(가로세로 비는 만들 때의 비 유지). 크기가 바뀌면 true
// 넓은 화면(> 1024px) = 칸 높이에 맞춤(CSS 가 높이를 정함 — 결과 창이 스크롤 없이 한 화면), 좁은 화면 = 가로세로 비
function sizeCanvas(cv, ratio) {
  const cw = cv.clientWidth, ch = cv.clientHeight, fit = (globalThis.innerWidth ?? 0) > 1024 && ch > 40;
  if (!cw) return false;
  const W = Math.round(cw * dprNow()), H = fit ? Math.round(ch * dprNow()) : Math.round(W / ratio);
  if (cv.width === W && cv.height === H) return false;
  cv.width = W; cv.height = H;
  return true;
}

const QUALITY_OPTS = [['low', '저화질 1.5 mm'], ['mid', '중화질 1 mm'], ['high', '고화질 0.5 mm']];   // 정사각 칸 크기(2026-10-30) — 작을수록 계산 오래(중 ≈2배 · 고 ≈4배 광선)
// 큰 창 위치·크기(보는 사람별) — 처음 = 메뉴 아래 넓게
const BIG_KEY = 'uds.m3.bigWin', BIG_MIN_W = COLLAPSED_W;
function bigRectLoad() {
  let r = null; try { r = JSON.parse(localStorage.getItem(BIG_KEY)); } catch { r = null; }
  if (Number.isFinite(r?.x) && Number.isFinite(r?.y) && r.w >= 480 && r.h >= 360) return r;
  return fitRect(DEF_RECT, innerWidth, innerHeight, winTop());   // 기본 크기 = 기구 최적화 창과 같음(2026-11-13)
}
function bigRectSave(r) { try { localStorage.setItem(BIG_KEY, JSON.stringify({ x: r.x, y: r.y, w: r.w, h: r.h })); } catch {} }
let PIN_OUTSIDE = null, pinOutsideOn = false;   // 패널을 다시 만들어도 문서 처리는 하나
// 2D 우클릭 메뉴 항목(순수) — hasPin = 선택 선 있음, onCell = 분포 위에서 누름
export const mapMenuItems = (hasPin, onCell) => [
  { k: 'mapCsv', label: '2D 분포 전체 데이터 CSV 저장' },
  ...(hasPin ? [{ k: 'pinCsv', label: '선택 선 길이·폭 프로파일 CSV 저장' }] : onCell ? [{ k: 'pinCsv', label: '이 위치 길이·폭 프로파일 CSV 저장' }] : []),
  { k: 'png', label: '2D 이미지 저장 (PNG)' }, { k: 'copy', label: '2D 이미지 복사' },
];
// 1D 우클릭 메뉴 항목(순수)
export const plotMenuItems = (title) => [{ k: 'csv', label: `${title} 데이터 CSV 저장` }, { k: 'png', label: '그래프 이미지 저장 (PNG)' }, { k: 'copy', label: '그래프 이미지 복사' }];
// head = 판정·모드 띠·균일도 카드를 그릴 칸(2026-11-22 사용자 — 오른쪽 위 보드). 없으면 예전처럼 el 한 칸에 모두
// 두 창의 공통 2D 도구는 한 곳에서 순서를 정한다.
export function mapToolsHtml(large = false) {
  const toolsId = large ? 'm3-big-map-tools' : 'm3-map-tools';
  return `<button type="button" ${large ? 'data-big-lit' : 'data-r="lit"'} title="실제 비율 · 단색 시뮬레이션 · 노출 고정(1000 cd/m² 기준). 광속 미입력 시 가정값 사용" aria-pressed="false" aria-label="점등 보기">점등<span> 보기</span></button>
    <label class="m3-map-eq" title="가로세로를 같은 축척으로 — 끄면 좁은 폭을 늘려 보여 줌"><input type="checkbox" ${large ? 'data-big-eq' : 'data-r="mapEq"'} aria-label="실제 비율"> 실제<span>비율</span></label>
    <span class="m3-orient" data-orient-box><button type="button" data-orient="rot" title="2D 를 시계 방향으로 90° 돌림 — 링·실제 비율 그림이 돌아감(펼친 그림·1D 는 길이·폭 방향만 따라감)" aria-label="2D 돌리기">⟳<span> 회전</span></button>
    <button type="button" data-orient="h" title="2D 좌우 뒤집기 — 1D·CSV 도 화면 방향대로" aria-label="2D 좌우 뒤집기">⇋</button>
    <button type="button" data-orient="v" title="2D 상하 뒤집기 — 1D·CSV 도 화면 방향대로" aria-label="2D 상하 뒤집기">⇅</button>
    <button type="button" data-orient="reset" title="돌리기·뒤집기 원래대로" aria-label="2D 방향 원래대로" disabled>↺</button></span>
    <button type="button" class="m3-zoom" ${large ? 'data-big-pan' : 'data-r="pan"'} aria-pressed="false" aria-label="2D 화면 이동" title="이동 모드 · 드래그로 이동 · 휠로 확대/축소 · 더블클릭으로 화면 복원">✥<span> 이동</span></button>
    <button type="button" class="m3-zoom" ${large ? 'data-big-more' : 'data-r="more"'} popovertarget="${toolsId}" title="색상과 해상도">화질<span> ▾</span></button>
    <span class="m3-quality-menu" id="${toolsId}" popover="auto"><label>색상 ${PAL_SELECT(large ? 'data-big-pal' : 'data-r="pal"')}</label>
    <label>해상도 <select ${large ? 'data-big-q' : 'data-r="quality"'} title="해상도(칸 크기) — 저 1.5 mm(빠름) · 중 1.0 mm(광선 ≈2배) · 고 0.5 mm(광선 ≈4배) · 직접 입력 = 길이×폭 · 2D·1D·균일도가 같은 해상도 · 관측면 상세 탭과 같은 값" aria-label="해상도">${qualityOptsHtml()}</select></label>
    <span class="m3-resv" ${large ? 'data-big-resbox' : 'data-r="resbox"'} hidden> <input type="number" min="0.2" step="0.5" ${large ? 'data-big-resS' : 'data-r="resS"'} aria-label="해상도 길이 mm">×<input type="number" min="0.1" step="0.1" ${large ? 'data-big-resW' : 'data-r="resW"'} aria-label="해상도 폭 mm"> mm</span>
    ${large ? `<label class="lum-only">광량 단위 <select data-big-unit title="2D 눈금·마우스 값·상단 칸 단위 — 휘도 cd/m²(정면 ±10° · LED 광속을 넣었을 때) · 100% 기준(가장 밝은 칸 = 100%). 색·판정은 그대로" aria-label="광량 단위"><option value="lum">cd/m²</option><option value="pct">100%</option></select></label>` : ''}</span>`;
}

function wireQualityMenu(more, tools) {
  const place = () => {
    const r = more.getBoundingClientRect();
    tools.style.right = Math.max(6, window.innerWidth - r.right) + 'px';
    tools.style.top = Math.max(6, Math.min(r.bottom + 4, window.innerHeight - 190)) + 'px';
  };
  tools.addEventListener('beforetoggle', e => { if (e.newState === 'open') place(); });
  return () => { if (tools.matches(':popover-open')) place(); };
}

export function createResultsPanel(el, { onPalette = null, head = null, foot = null, anchor = () => null, onPreview = null, onOpt = null, onQuality = null, fileName = () => 'uds', onLeak = null, onBig = null, onCalc = null, calcBusy = () => false, onNote = null, kpi = null, onFlux = null, onRes = null } = {}) {   // kpi = 상단 띠의 균일도·광량·광효율 칸(2026-11-23 사용자 — 늘 보이게)
  const sig = claimEl(el);   // 다시 열면 옛 패널은 멈춤 — 옛 결과를 새 캔버스에 그리지 않게(2026-11-25)
  let effT = { key: null, t0: null };
  let optFrac = null, vCls = '';   // 기구 최적화 진행률(null = 안 돎) · 지금 종합 판정
  function syncNext() {   // 판정 옆 '다음 할 일' 단추
    const recheck = onQuality && last?.snap?.state === 'done' && !Number.isFinite(optFrac) && vCls === 'near' && last.snap.stats?.Ulen >= last.observe?.targetLen && (last.snap.stats.Uwid == null || last.snap.stats.Uwid >= last.observe?.targetWid) &&
      last?.observe?.quality !== 'high' && !last?.observe?.cellS && !last?.observe?.cellW;
    const N = recheck ? { k:'fine', label:'고화질 재확인', title:'0.5 mm에서 다시 계산' } : nextAction(vCls, optFrac, last?.snap?.state === 'running'), b = q('next'); if (!b) return;
    b.hidden = !N || (N.k === 'opt' && !onOpt); if (!N) return;
    if (b.textContent !== N.label) b.textContent = N.label; b.title = N.title; b.dataset.k = N.k; b.className = `m3-next ${N.k}`;
  }
  let region = null, regKey = null;   // 선택 영역 { s0, s1, w0, w1 } mm(세션 동안만, 관측면이 바뀌면 지움, 2026-11-12)   // 계산 부담 배지의 경과 시간 기준
  const gaugeHtml = (k) => `<div class="m3-gauge" data-r="${k}"><div class="f"></div><div class="tg"></div></div>`;
  const leakBtn = `<button type="button" class="m3-leak" data-r="leak" hidden title="누르면 3D 에서 가장 많이 새는 면을 강조"></button>`, leakHtml = foot ? '' : leakBtn;   // if (foot) 새는 빛은 맨 아래 줄로
  const topHtml = `
    <div class="m3-res-h">${head ? '' : '시뮬레이션 결과 '}<span class="m3-verdict" data-r="verdict" aria-live="polite"></span><button type="button" class="m3-next" data-r="next" hidden></button></div>
    <div class="m3-msg" data-r="msg" hidden></div>
    <div class="m3-mode idle" data-r="mode"><b data-r="model">계산 전</b><span class="m3-mode-t" data-r="modet"></span><span class="m3-effload" data-r="effl" hidden></span><button type="button" class="m3-pvbtn" data-r="pv" hidden></button></div>
    <section class="m3-avg-info" data-r="avgInfo" popover="auto" role="dialog" aria-label="평균 광량">
      <button type="button" data-r="avgClose" aria-label="닫기">×</button>
      <div class="m3-avg-card"><div class="l" data-r="avgl" data-short="휘도">평균 휘도</div><div class="v" data-r="avg" title="정면 ±10° 평균 휘도">–</div><div class="s" data-r="avgs" title="최대 대비 % — 광속 넣으면 cd/m²"></div><div class="s m3-need" data-r="need"></div>${gaugeHtml('avgg')}</div>
      <div data-r="relative"></div>
      <button type="button" data-r="avgFlux" hidden>LED 광속 입력</button>
    </section>
    <div class="m3-sum">
      <div class="m3-sum-u" data-u="len"><div class="l" data-short="길이">길이 균일도</div><div class="v" data-r="ul">–</div><span class="m3-wfine" data-r="ulf" hidden></span>${gaugeHtml('ulg')}<div class="s" data-r="ulj"></div></div>
      <div class="m3-sum-u" data-u="wid"><div class="l" data-short="폭">폭 균일도</div><div class="v" data-r="uw">–</div><span class="m3-wfine" data-r="uwf" hidden></span>${gaugeHtml('uwg')}<div class="s" data-r="uwj"></div></div>
      <button type="button" class="m3-avg-open" data-r="avgMore" title="평균 광량과 휘도 확인" aria-label="평균 광량 더 보기" aria-haspopup="dialog">광량</button>
      <div class="m3-sum-c" data-u="eff" title="광 효율 = 관측면에 닿은 빛 ÷ LED 방출 · 광택·투명 관측면은 ±보는 각도 안만, Milky·반투과 관측면은 산란 세기만큼 넓힘(Milky·두께가 클수록 모든 각도에 가까움) · 백색 확산은 모든 각도"><div class="l" data-short="효율">광 효율</div><div class="v sm" data-r="eff">–</div></div>
      <div class="m3-sum-x"><div class="m3-regl" data-r="reg" hidden title="큰 창(⤢)에서 고른 영역 — 길이 / 폭 균일도"></div>${leakHtml}</div>
    </div>`;
  // 그림: 2D(위) · 길이 1D | 폭 1D(아래 좌우 나란히, 2026-11-22 사용자)
  const blkHtml = `
    <div class="m3-blk"><div class="m3-t"><b class="m3-tt">2D 광량 <i class="m3-info" data-r="mapsub" tabindex="0">ⓘ</i></b><span class="m3-map-actions">${mapToolsHtml()} <button type="button" class="m3-zoom" data-zoom="map" title="큰 창으로 보기" aria-label="2D 광량 분포 확대">⤢</button></span></div>
      <div class="m3-gw m3-map-window"><canvas class="m3-g" data-r="map" width="600" height="200"></canvas></div></div>
    <div class="m3-blkrow"><div class="m3-blk"><div class="m3-t"><b class="m3-tt">길이 1D <i class="m3-info" data-r="psub" tabindex="0">ⓘ</i> <span data-r="uprof"></span></b><span><button type="button" class="m3-zoom" data-zoom="prof" title="큰 창으로 보기" aria-label="길이 프로파일 확대">⤢</button></span></div>
      <div class="m3-gw"><canvas class="m3-g" data-r="prof" width="600" height="150"></canvas></div></div>
    <div class="m3-blk"><div class="m3-t"><b class="m3-tt">폭 1D <i class="m3-info" data-r="wsub" tabindex="0">ⓘ</i> <span data-r="uwprof"></span></b><span><button type="button" class="m3-zoom" data-zoom="wprof" title="큰 창으로 보기" aria-label="폭 프로파일 확대">⤢</button></span></div>
      <div class="m3-gw"><canvas class="m3-g" data-r="wprof" width="600" height="120"></canvas></div></div></div>`;
  el.innerHTML = head ? blkHtml : topHtml + blkHtml;
  if (head) head.innerHTML = topHtml;
  if (kpi) { const s = (head ?? el).querySelector('.m3-sum'); if (s) { s.classList.add('m3-kpi-sum'); kpi.replaceChildren(s); } }   // 결과 카드를 상단 띠로 옮김 — 갱신 로직은 그대로 · 이전 칸은 지움(프로젝트 다시 열면 중복, 2026-11-25)
  if (foot) foot.innerHTML = leakBtn;   // 새는 빛 = 화면 맨 아래 줄(2026-11-22 사용자)
  const q = (k) => el.querySelector(`[data-r="${k}"]`) ?? head?.querySelector(`[data-r="${k}"]`) ?? foot?.querySelector(`[data-r="${k}"]`) ?? kpi?.querySelector(`[data-r="${k}"]`);
  const avgInfo = q('avgInfo');
  q('avgMore').popoverTargetElement = avgInfo;
  q('avgClose').popoverTargetElement = avgInfo;
  q('avgClose').popoverTargetAction = 'hide';
  q('avgFlux').addEventListener('click', () => { avgInfo.hidePopover(); onFlux?.(); });
  let tipWinS = null;   // 폭 균일도 구간 길이(mm) — 툴팁용
  const kpiTip = () => { if (kpi) for (const c of kpi.querySelectorAll('.m3-sum-u, .m3-sum-c')) { const t = [...c.querySelectorAll('.l, .v, .s')].map((n) => n.textContent.trim()).filter(Boolean).join(' · ') + (c.querySelector('.v.assumed') ? `
${ASSUMED_TIP}` : '') + (c.dataset.u ? `
${uTip(c.dataset.u, tipWinS)}` : ''); if (c.title !== t) c.title = t; } };   // 상단 띠 칸은 한 줄 — 목표·미달 %p·보조 줄은 툴팁으로
  try { setPalette(localStorage.getItem('uds.m3.palette') ?? 'classic'); } catch {}   // 색 표(2026-11-22) — 이 브라우저에 기억
  let lit = false;
  let mapEq = false; try { mapEq = localStorage.getItem('uds.m3.mapEq') === '1'; } catch {}   // 메인 2D 실제 비율 — 이 브라우저에 기억
  const RATIO = { map: 2.6, prof: 2.6, wprof: 3.2 };   // 눈금·색 막대·읽기가 들어가도록 높게
  wireHover(q('prof')); wireHover(q('wprof')); wireMapHover(q('map'));
  q('prof')._onMenu = (e, cv) => plotMenu('prof')(e, cv); q('wprof')._onMenu = (e, cv) => plotMenu('wprof')(e, cv);
  // 지정 점(mm — 화질을 바꿔도 같은 위치). 같은 칸을 다시 누르면 해제
  let pin = null;
  // 2D 돌리기·뒤집기(2026-11-19) — 관측면이 바뀌면 처음으로. 판정·원자료는 그대로, 그림·1D 가로축·CSV 순서만
  let orient = ORIENT0, oKey = null, oMemo = { src: null, o: null, out: null };
  const orientedShape = (sh) => { if (oMemo.src !== sh || oMemo.o !== orient) oMemo = { src: sh, o: orient, out: orientShape(sh, orient) }; return oMemo.out; };
  const orientLabel = () => { if (orientIsId(orient)) return '처음 방향'; return [orient.rot ? `시계 ${orient.rot * 90}°` : '', orient.fh ? '좌우 뒤집음' : '', orient.fv ? '상하 뒤집음' : ''].filter(Boolean).join(' · '); };
  // 두 창은 방향을 공유하고 화면 이동과 확대는 각각 유지한다.
  const syncOrient = () => { for (const b of [el, big?.el]) b?.querySelectorAll('[data-orient-box]').forEach((x) => { const r = x.querySelector('[data-orient="reset"]'); r.disabled = orientIsId(orient) && !(b === el ? mainPan : big?.pan)?.moved(); r.title = `방향·화면 원래대로 — 지금: ${orientLabel()}`; x.classList.toggle('on', !orientIsId(orient)); }); };
  function wirePan(mapCanvas, panButton, onStart) {
    let dragMap = null, scale = 1, dx = 0, dy = 0;
    const moved = () => !!(dx || dy || scale !== 1);
    function moveMap(x, y, zoom) {
      scale = zoom;
      const limit = (v, size) => Math.max(-size * scale / 2, Math.min(size * scale / 2, v));
      dx = limit(x, mapCanvas.clientWidth);
      dy = limit(y, mapCanvas.clientHeight);
      mapCanvas.style.transform = moved() ? `translate(${dx}px,${dy}px) scale(${scale})` : '';
      syncOrient();
      if (mapCanvas === big?.cvs.map) big.el.querySelector('[data-big-fit]').disabled = !moved() && !mapCanvas._view && !mapCanvas._flat;
    }
    const activate = active => {
      if (active) onStart?.();
      panButton.setAttribute('aria-pressed', String(active));
      mapCanvas.classList.toggle('moving', active);
    };
    panButton.onclick = () => activate(!mapCanvas.classList.contains('moving'));
    mapCanvas.addEventListener('pointerdown', e => {
      if (!mapCanvas.classList.contains('moving') || e.button !== 0 || !e.isPrimary) return;
      dragMap = { x: e.clientX - dx, y: e.clientY - dy };
      mapCanvas.setPointerCapture(e.pointerId);
    });
    mapCanvas.addEventListener('pointermove', e => {
      if (dragMap && e.isPrimary) moveMap(e.clientX - dragMap.x, e.clientY - dragMap.y, scale);
    });
    mapCanvas.addEventListener('lostpointercapture', () => { dragMap = null; });
    mapCanvas.addEventListener('click', e => {
      if (mapCanvas.classList.contains('moving')) e.stopImmediatePropagation();
    }, true);
    mapCanvas.addEventListener('wheel', e => {
      if (!mapCanvas.classList.contains('moving') || e.ctrlKey) return;
      e.preventDefault();
      const z = Math.max(1, Math.min(6, scale * (e.deltaY < 0 ? 1.2 : 1/1.2)));
      const r = mapCanvas.getBoundingClientRect(), k = 1 - z / scale;
      if (z === 1) moveMap(0, 0, 1);
      else moveMap(dx + (e.clientX - r.left - r.width / 2) * k, dy + (e.clientY - r.top - r.height / 2) * k, z);
    }, { passive: false });
    mapCanvas.addEventListener('dblclick', () => moveMap(0, 0, 1));
    return { moved, activate, reset: () => moveMap(0, 0, 1) };
  }
  const mainPan = wirePan(q('map'), q('pan'));
  function resetPan() { mainPan.reset(); big?.pan?.reset(); }
  const setOrient = (op) => { if (op === 'reset') resetPan(); orient = orientStep(orient, op); syncOrient(); if (last) update(last); };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-orient]'); if (b) setOrient(b.dataset.orient); });
  const onPin = ([i, j], G) => { const s = (i + 0.5) * G.ds, w = G.w0 + (j + 0.5) * G.cell; pin = pin && Math.abs(pin.s - s) < G.ds / 2 && Math.abs(pin.w - w) < G.cell / 2 ? null : { s, w }; if (last) update(last); };
  const pinOff = () => { if (!pin) return; pin = null; if (last) update(last); };
  q('map')._onPin = onPin; q('map')._onPinOff = pinOff; q('map')._onMenu = (e, c, cv) => mapMenu(e, c, cv);
  // 지도 밖을 클릭하면 선택 선 해제 — 지도·우클릭 메뉴·창 제목 줄(옮기기·접기)·경계선 끌기는 빼고
  PIN_OUTSIDE = (e) => { const t = e.target; if (t === q('map') || t === big?.cvs.map || t.closest?.('.m3-ctx, .m3-big-hd, .m3-psplit')) return; pinOff(); };
  if (!pinOutsideOn && typeof document !== 'undefined') { pinOutsideOn = true; document.addEventListener('click', (e) => PIN_OUTSIDE?.(e)); }
  // 해상도 드롭다운(저·중·고·직접 입력) — 직접 입력을 고르면 길이×폭 칸을 보임(값을 넣어야 바뀜) · 프리셋 = 직접 값 지움(app onQuality)
  let customOpen = false;
  const onQSel = (v, box, focus) => { if (v === 'custom') { customOpen = true; for (const x of [q('resbox'), big?.el.querySelector('[data-big-resbox]')]) if (x) x.hidden = false; focus?.focus(); return; } customOpen = false; onQuality?.(v); };
  q('quality').onchange = (e) => onQSel(e.target.value, q('resbox'), q('resS'));
  const wireRes = (a, b) => { const rv = (e) => { const t = e.target.value.trim(), v = +t; return t === '' ? null : Number.isFinite(v) && v > 0 ? v : undefined; };   // 빈칸 = 자동
    a.onchange = (e) => { const v = rv(e); if (v !== undefined) onRes?.('cellS', v); };
    b.onchange = (e) => { const v = rv(e); if (v !== undefined) onRes?.('cellW', v); }; };
  wireRes(q('resS'), q('resW'));
  // 드롭다운·직접 칸 맞추기(작은 화면·큰 창 같은 규칙)
  const syncQ = (sel, box, O) => { if (!sel) return; const P = qualityPick(O), co = sel.querySelector('option[value="custom"]'); if (co && co.textContent !== P.label) co.textContent = P.label; if (document.activeElement !== sel) sel.value = P.custom || customOpen ? 'custom' : P.value; if (box) box.hidden = !(P.custom || customOpen); };
  q('leak').onclick = () => onLeak?.();
  // 2D = 칸 중심 값 그대로, 칸 사이만 선형 보간 · 1D = smoothCurve 로 노이즈만 다듬어 그림(값은 원자료)
  const saveTxt = (txt, tag) => {   // 저장 형식 = Excel 용 CSV
    const nm = String(fileName() ?? 'uds'), a = document.createElement('a'), url = URL.createObjectURL(new Blob(['\ufeff' + toCsv(txt)], { type: 'text/csv;charset=utf-8' }));
    a.href = url; a.download = `${nm.replace(/[\\/:*?"<>|]/g, '_')}-${tag}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const txt2D = () => {
    const sn = last?.snap, st = sn?.stats; if (!st || st.empty || !sn.G) return;
    saveTxt(mapTxt(fullG(sn.G), st.mapAll ?? st.map, { name: String(fileName() ?? 'uds'), quality: { low: '저', mid: '중', high: '고' }[last.observe?.quality ?? 'low'], photons: sn.photons, noise: st.relNoiseCell, rev: VIEW.map?.rev }), '2D분포');
  };
  const txtPin = () => {   // 선택 선(지정 점) 원자료
    const sn = last?.snap, st = sn?.stats; if (!pin || !st || st.empty || !sn.G) return;
    saveTxt(lineTxt(fullG(sn.G), st.mapAll ?? st.map, pin, { name: String(fileName() ?? 'uds'), quality: { low: '저', mid: '중', high: '고' }[last.observe?.quality ?? 'low'], photons: sn.photons, rev: VIEW.map?.rev }), '선택선');
  };
  const txt1D = (k = null) => { const ks = k ? [k] : ['prof', 'wprof'], L = ks.filter((x) => VIEW[x]); if (L.length) saveTxt(profileTxt(L.map((x) => ({ title: TITLE[x], v: VIEW[x] }))), k === 'wprof' ? '폭1D' : k === 'prof' ? '길이1D' : '1D프로파일'); };   // k = 그 그림만
  // 1D 표시: 값 = 원자료(CSV 와 같음), 그리는 선만 칸이 많을 때 다듬음(draw) · 가로축은 값이 있는 범위로
  const plotView = (curves, tg, opt) => {
    const c = cropFinite(curves.map((x) => ({ ...x, ys: Array.from(x.ys) })), opt.x0, opt.x1), n = c.curves[0]?.ys.length ?? 0, m = smoothHalf(n, ledGapCells(opt.leds, n ? (c.x1 - c.x0) / n : 0));
    return { curves: m ? c.curves.map((x) => ({ ...x, draw: smoothCurve(x.ys, m) })) : c.curves, tg, opt: { ...opt, x0: c.x0, x1: c.x1 } };
  };
  // 큰 창(⤢, 어느 그림에서 눌러도) — 2D(위) + 길이 1D·폭 1D(아래)를 한 화면에. 그림마다 [⤢ 이 그림만] ↔ [모두 보기], 2D·1D TXT 저장.
  // 계산이 이어지면 같이 갱신 · 2D 는 [실제 비율] 전환 · 2D 클릭 = 지정 점 · Esc(한 그림만 → 모두 → 닫기)·바깥 클릭·닫기
  const KINDS = ['map', 'prof', 'wprof'];
  const VIEW = { map: null, prof: null, wprof: null }, TITLE = { map: '2D 광량', prof: '길이 1D', wprof: '폭 1D' }   // 그래프 제목은 짧게(2026-11-18 사용자) — 설명은 ⓘ·툴팁;
  let big = null;
  // 우클릭 메뉴(2026-11-04): 2D = 전체 데이터·선택 선 CSV · 1D = 그 그래프 CSV · 공통 이미지 저장·복사. 2D 에 선택 선이 없으면 누른 자리를 선택
  const IMG_TAG = { map: '2D분포', prof: '길이1D', wprof: '폭1D' };
  const imgBlob = (kind, cv) => new Promise((res, rej) => {
    paint(kind, cv);   // 마우스 십자선은 빼고
    const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height;
    const x = o.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(cv, 0, 0);
    o.toBlob((b) => (b ? res(b) : rej(new Error('이미지를 만들 수 없음'))), 'image/png');
  });
  const imgName = (kind) => `${String(fileName() ?? 'uds').replace(/[\\/:*?"<>|]/g, '_')}-${IMG_TAG[kind]}.png`;
  const savePng = async (kind, cv) => { const b = await imgBlob(kind, cv), u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = imgName(kind); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); onNote?.(`이미지 저장 — ${imgName(kind)}`); };
  const copyPng = async (kind, cv) => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': imgBlob(kind, cv) })]); onNote?.('이미지를 복사함 — 붙여넣기(Ctrl+V) 가능'); }
    catch { onNote?.('이미지를 복사하지 못함 — 창을 한 번 클릭한 뒤 다시 하거나 이미지 저장을 쓰세요'); }
  };
  const canCopy = () => !!(navigator.clipboard?.write && globalThis.ClipboardItem);
  const imgAct = (k, kind, cv) => { if (k === 'png') savePng(kind, cv).catch((er) => onNote?.(`이미지를 저장하지 못함: ${er.message}`)); else if (k === 'copy') copyPng(kind, cv); };
  const showMenu = (e, cv, items, fn) => showCtxMenu(cv.ownerDocument, e.clientX, e.clientY, items.filter((it) => it.k !== 'copy' || canCopy()), fn, cv.closest('#mech3d-wrap') ?? cv.ownerDocument.body);
  function mapMenu(e, c, cv) {
    const G = cv._mapv.v.G;
    showMenu(e, cv, mapMenuItems(!!pin, !!c), (k) => {
      if (k === 'mapCsv') txt2D();
      else if (k === 'pinCsv') { if (!pin) onPin(c, G); txtPin(); }
      else imgAct(k, 'map', cv);
    });
  }
  const plotMenu = (kind) => (e, cv) => showMenu(e, cv, plotMenuItems(TITLE[kind].replace(' 프로파일', '')), (k) => { if (k === 'csv') txt1D(kind); else imgAct(k, kind, cv); });
  const paint = (kind, cv, hover = null) => {
    const v = VIEW[kind], dpr = dprNow();
    if (!v) { clearCanvas(cv); return; }
    if (kind === 'map') {
      const preview = (cv === big?.cvs.map ? big.lit : lit) && v.shape && v.litMax > 0;
      drawMap(cv, preview ? { ...v, lit: true } : v, dpr, hover, preview || (cv === big?.cvs.map ? big.equal : mapEq));
    }
    else drawPlot(cv, v.curves, v.tg, v.opt, dpr, hover);
    if (kind === 'map' && cv === big?.cvs.map) { const f = big.el.querySelector('[data-big-fit]'), on = !!(cv._view || cv._flat || big.pan?.moved()); if (f && f.disabled === on) { f.disabled = !on; f.title = on ? '확대를 풀고 전체 보기(더블클릭과 같음)' : '확대하면 켜짐 — 휠 = 확대 · 오른쪽 끌기 = 이동'; } }   // 1:1 → 전체 보기(2026-11-13 사용자: 확대 안 한 채 누르면 아무 일이 없어 고장처럼 보임)
  };
  q('lit').onclick = () => {
    lit = !lit;
    q('lit').setAttribute('aria-pressed', String(lit));
    q('lit').firstChild.textContent = lit ? '색지도' : '점등';
    q('lit').setAttribute('aria-label', lit ? '색지도 보기' : '점등 보기');
    q('mapEq').checked = lit || mapEq;
    q('mapEq').disabled = q('pal').disabled = lit;
    paint('map', q('map'));
  };
  q('mapEq').checked = mapEq;
  q('pal').value = paletteName();
  // 색 표 바꾸기 — 메인·큰 창 선택 상자를 같이 맞추고 2D·3D 를 다시 칠함(값·판정은 그대로)
  const applyPal = (name) => { setPalette(name); try { localStorage.setItem('uds.m3.palette', paletteName()); } catch {} LUT = null; q('pal').value = paletteName(); const b = big?.el.querySelector('[data-big-pal]'); if (b) b.value = paletteName(); paint('map', q('map')); paintBig(); onPalette?.(); };
  q('pal').onchange = (e) => applyPal(e.target.value);
  // 2D 단위(휘도 · 100%) — 큰 창에서만 고름(2026-11-26 사용자), 메인 그림·평균 칸도 같은 단위
  const setUnit = (v) => { LUM_UNIT = v === 'pct' ? 'pct' : 'lum'; try { localStorage.setItem('uds.m3.lumUnit', LUM_UNIT); } catch {} if (last) update(last); else { paint('map', q('map')); paintBig(); } };
  q('mapEq').onchange = (e) => { mapEq = e.target.checked; try { localStorage.setItem('uds.m3.mapEq', mapEq ? '1' : '0'); } catch {} paint('map', q('map')); };
  const paintBig = () => {
    if (!big || big.el.hidden) return;
    for (const k of KINDS) {
      const cv = big.cvs[k]; if (!cv.offsetParent) continue;   // 숨긴 그림(한 그림만 보기)은 건너뜀
      const [W, H] = canvasPx(cv, dprNow());
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      paint(k, cv);
    }
  };
  // anim = 단추로 닫음 → ④ 칩으로 접혀 들어감(2026-11-16)
  const closeBig = (anim = false) => { if (!big) return; onBig?.(null); big.ro?.disconnect(); { const w = big.el; if (anim === true) flyWin(w, anchor(), true, () => w.remove()); else w.remove(); } document.removeEventListener('keydown', big.key); document.removeEventListener('pointerdown', big.down, true); window.removeEventListener('resize', big.rs); big = null; };
  const setFocus = (k) => {
    big.focus = k; if (k) big.grid.dataset.focus = k; else delete big.grid.dataset.focus;   // 속성이 있으면(빈 값도) 한 그림 배치
    big.grid.querySelectorAll('[data-big-one]').forEach((b) => { const on = b.dataset.bigOne === k; b.textContent = on ? '↙' : '⤢'; b.title = on ? '모두 보기 — 2D·1D 를 한 화면에' : '이 그림만 화면 가득'; b.setAttribute('aria-label', b.title); });   // 아이콘만(2026-11-22 사용자 — 글씨가 잘림)
    paintBig();
  };
  // 선택 영역 결과 — 큰 창 표 · 작은 카드 한 줄 · 두 그림의 사각형
  function showRegion(snap = last?.snap, O = last?.observe) {
    const st = snap?.stats, bins = (snap?.bins ?? []).filter((b) => b && b.photons > 0);
    const R = big?.regMode ? region : null;   // 영역 선택을 켠 동안만 결과·테두리(끄면 숨김 — 영역은 기억, 다시 켜면 보임, 2026-11-13 사용자)
    let rs = null;
    if (R && st && !st.empty && snap.G && bins.length >= 2) { try { rs = regionStats(snap.G, bins.map((b) => b.acc.map((v) => v / b.photons)), snap.obs ?? O, R); } catch { rs = null; } }
    q('map')._region = R; if (big) big.cvs.map._region = R;
    const e = q('reg'), txt = rs ? `선택 영역 ${fmtJudge(rs.Ulen)} / ${fmtJudge(rs.Uwid)}` : '';
    if (e.textContent !== txt) e.textContent = txt; e.hidden = !txt;
    const t = big?.el.querySelector('[data-big-reg]'); if (t) { const h = O ? regionTableHtml(st, rs, O) : ''; if (t.innerHTML !== h) t.innerHTML = h; t.hidden = !h; }
    big?.el.querySelector('[data-big-reg-on]')?.setAttribute('aria-pressed', big.regMode ? 'true' : 'false');
  }
  // 큰 창 2D: 휠 = 확대(마우스 지점 고정) · 끌기 = 이동 · 영역 선택 켜면 끌기 = 사각형 · 더블클릭 = 전체 보기. 링·실제 모양 그림(M.at)에서는 쓰지 않음
  // 실제 모양 그림(링·실제 비율)이면 펼친 그림으로 바꿈 — 확대·영역 선택은 펼친 그림에서만. 체크 상자를 눈에 보이게 끄고 알림
  function unroll() {
    const cv = big?.cvs.map; if (!cv?._mapv?.at) return false;
    if (big.equal) { big.equal = false; const b = big.el.querySelector('[data-big-eq]'); if (b) b.checked = false; paint('map', cv); }
    if (cv._mapv?.at) { cv._flat = true; paint('map', cv); onNote?.('확대·이동·영역 선택은 펼친 그림에서 — 링을 펼쳐 보여 줍니다(전체 보기·더블클릭 = 다시 링 모양)'); }   // 링은 실제 비율을 꺼도 링 모양(2026-11-13: 링에선 확대·영역 선택이 아무 반응 없었음)
    else onNote?.('확대·이동·영역 선택은 펼친 그림에서 — [실제 비율]을 껐습니다');
    return true;
  }
  function wireBigZoom(cv) {
    const M = () => (cv._mapv && !cv._mapv.at ? cv._mapv : null);
    const P = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    const full = (G) => fullView(mapViewG(G)), redraw = () => paint('map', cv);
    cv.addEventListener('wheel', (e) => {
      if (cv.classList.contains('moving') || big.lit) return;
      unroll();   // 실제 비율이면 끄고 바로 이어서 확대(2026-11-12 — 예전엔 첫 휠은 끄기만 해서 '확대가 안 됨' 으로 보였음)
      const m = M(); if (!m) return; const B = mapBox(cv, m.v.G, m.dpr, m.equal), sw = B.at(...P(e)); if (!sw) return;
      e.preventDefault(); const F = full(m.v.G), v = zoomAt(cv._view ?? F, F, e.deltaY < 0 ? 1.25 : 0.8, sw[0], sw[1]);
      cv._view = v.s0 === F.s0 && v.s1 === F.s1 && v.w0 === F.w0 && v.w1 === F.w1 ? null : v; redraw();
    }, { passive: false });
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      // 오른쪽 끌기 = 이동(2026-11-12) · 왼쪽 끌기 = 영역(영역 선택 켰을 때만). 오른쪽을 끌지 않고 떼면 기존 저장 메뉴
      if (cv.classList.contains('moving') || big.lit) return;
      const pan = e.button === 2; if (!(pan || (e.button === 0 && big.regMode))) return;
      // 오른쪽 누름은 실제로 끌 때만 링을 펼침(2026-11-19 사용자: 우클릭만 해도 링이 사각으로 바뀌어 보이는 그림 그대로 저장·복사를 못 함)
      if (pan && cv._mapv?.at) { drag = { lazy: true, p: P(e), pan: true, moved: false }; cv.setPointerCapture?.(e.pointerId); return; }
      unroll();   // 실제 비율로 다시 켜 둔 채 끌어도 바로 이동·영역 선택
      const m = M(); if (!m) return;
      const B = mapBox(cv, m.v.G, m.dpr, m.equal), p = P(e), sw = B.at(...p);
      drag = { p, sw, B, pan, v: cv._view ?? full(m.v.G), moved: false }; cv.setPointerCapture?.(e.pointerId);
    });
    cv.addEventListener('contextmenu', (e) => { if (cv._noMenu) { cv._noMenu = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    cv.addEventListener('pointermove', (e) => {
      if (drag?.lazy) {   // 링 위 오른쪽 누름 — 끌기 시작하면 그때 펼치고 이동
        const p = P(e); if (Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) <= 4 * (cv._mapv?.dpr ?? 1)) return;
        unroll(); const m = M(); if (!m) { drag = null; return; }
        const B = mapBox(cv, m.v.G, m.dpr, m.equal); drag = { p: drag.p, sw: B.at(...drag.p), B, pan: true, v: cv._view ?? full(m.v.G), moved: false };
      }
      if (!drag) return; const m = M(); if (!m) return; const p = P(e), dx = p[0] - drag.p[0], dy = p[1] - drag.p[1];
      if (Math.hypot(dx, dy) > 4 * m.dpr) drag.moved = true; if (!drag.moved) return;
      if (!drag.pan && drag.sw) { const B = mapBox(cv, m.v.G, m.dpr, m.equal), q2 = B.at(Math.max(B.ox, Math.min(B.ox + B.PW, p[0])), Math.max(B.oy, Math.min(B.oy + B.rowH, p[1]))); if (q2) cv._drag = { s0: drag.sw[0], w0: drag.sw[1], s1: q2[0], w1: q2[1] }; }
      else { const v = drag.v; const fs = drag.B.rev?.s ? -1 : 1, fw = drag.B.rev?.w ? -1 : 1; cv._view = panBy(v, full(m.v.G), (-fs * dx / drag.B.PW) * (v.s1 - v.s0), (fw * dy / drag.B.rowH) * (v.w1 - v.w0)); }   // 뒤집은 그림 = 끄는 방향 그대로 따라가게
      redraw();
    });
    const end = () => {
      if (!drag) return; const m = M(), d = drag; drag = null;
      if (d.lazy) return;   // 끌지 않은 오른쪽 누름 = 링 그대로 · 저장 메뉴
      // 영역 선택 켠 채 끌지 않고 클릭 = 영역 지움(핀은 찍지 않음, 2026-11-12)
      if (!d.moved) { if (!d.pan && big.regMode && region) { region = null; cv._noClick = true; showRegion(); redraw(); paint('map', q('map')); } return; }
      if (d.pan) cv._noMenu = true; else cv._noClick = true;
      if (!d.pan && big.regMode && cv._drag && m) { region = snapRect(m.v.G, cv._drag); }   // 영역 선택은 켜 둔 채 — 다시 끌면 새 영역
      cv._drag = null; showRegion(); redraw(); paint('map', q('map'));
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('dblclick', () => { cv._view = null; if (!big.regMode) cv._flat = false; redraw(); });
  }
  // 영역 선택 끄기(버튼·Esc) = 영역 결과·테두리 숨김(2026-11-13 사용자). 영역은 기억 — 다시 켜면 그대로 보임. 지움 = 관측면 바뀔 때
  function regOff() {
    if (big) { big.regMode = false; big.cvs.map._drag = null; }
    showRegion();
    if (big) paint('map', big.cvs.map);
    paint('map', q('map'));
  }
  function hideBig() {
    if (!big || big.el.hidden) return;
    big.active = false;
    big.el.querySelector('.m3-quality-menu:popover-open')?.hidePopover();
    big.el.hidden = true;
    onBig?.(null);
  }
  function openBig() {
    if (big?.el.hidden) {
      big.el.hidden = false;
      big.active = true;
      raiseWin(big.el);
      big.rs();
      syncBig();
      onBig?.(big.el.querySelector('[data-big-prog]'));
      return;
    }
    closeBig();
    const eq0 = defaultEqual(VIEW.map?.G);
    const ov = document.createElement('div');
    // 떠 있는 창(2026-11-02) — 기구 최적화 창처럼 머리 끌어 옮기기 · 모서리로 크기 · 접기. 뒤 화면을 막지 않음(열어 둔 채 설계·최적화). 위치·크기 = 보는 사람별, 접힘은 열 때마다 펼침
    const rect = fitRect(bigRectLoad(), innerWidth, innerHeight, winTop());
    ov.className = 'm3-big-in'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', '광분포 시뮬레이션');
    const cell = (k) => `<div class="m3-big-c" data-k="${k}"><div class="m3-big-ct"><b>${TITLE[k]}</b>${k === 'map' ? '' : `<span data-big-uni="${k}"></span>`}<span class="m3-big-sp"></span>${k === 'map' ? `<span class="m3-map-actions">${mapToolsHtml(true)}</span><button type="button" data-big-reg-on aria-pressed="false" title="켜 둔 동안 끌 때마다 새 영역 · 그 영역의 균일도를 아래 표로 비교 · 켠 채 클릭 = 영역 지움 · 끄면 영역 결과를 숨김(다시 켜면 보임) · 휠 = 확대 · 오른쪽 끌기 = 이동 · 더블클릭 = 전체 보기" aria-label="영역 선택">▭ 영역<span> 선택</span></button><button type="button" data-big-fit disabled title="확대하면 켜짐 — 휠 = 확대 · 오른쪽 끌기 = 이동">전체 보기</button>` : ''}<button type="button" data-big-one="${k}" title="이 그림만 화면 가득" aria-label="이 그림만 화면 가득">⤢</button></div>${k === 'map' ? '<div class="m3-map-window">' : ''}<canvas class="m3-big-cv" data-big-cv="${k}"></canvas>${k === 'map' ? '</div><div class="m3-big-reg" data-big-reg hidden></div>' : ''}</div>`;
    ov.innerHTML = `<div class="m3-big-hd" title="끌어서 옮기기"><b title="진행 현황 · 2D · 1D — 2D 클릭 = 그 점 기준 1D 곡선(주황) · 그림 우클릭 = 데이터·이미지 저장"><i class="m3-fl" data-big-step>4</i><span class="m3-tx">광분포 시뮬레이션</span><span class="m3-tx-s">광분포</span></b><span class="m3-mon-sum" data-big-sum></span><span class="m3-big-sp"></span><span class="m3-ctl" data-big-ctl></span><span class="m3-mode-chip" data-big-mode hidden></span><button type="button" class="m3-pvbtn" data-big-pv hidden></button><button type="button" data-big-max></button><button type="button" data-big-close title="Esc" aria-label="닫기">✕<span class="m3-tx"> 닫기</span></button></div>
      <div class="m3-big-grid"><div class="m3-big-prog" data-big-prog></div>${cell('map')}<div class="m3-big-row">${cell('prof')}${cell('wprof')}</div></div>`;
    (el.closest('#mech3d-wrap') ?? document.body).appendChild(ov);   // 설계 화면에 붙임(화면을 바꾸면 함께 숨음)
    const cvs = Object.fromEntries(KINDS.map((k) => [k, ov.querySelector(`[data-big-cv="${k}"]`)]));
    const place = () => {
      const m = big.min, X = big.max && !m; if (m) ov.style.width = 'max-content';
      const r = X ? maxRect(innerWidth, innerHeight, winTop()) : m ? collapsedRect(rect, ov.offsetWidth, innerWidth, innerHeight, winTop()) : clampRect(rect, innerWidth, innerHeight, winTop());   // 접은 창 = 실제 폭으로 끝까지(2026-11-16)   // X = 크게(상단 바 아래 화면 전체) — 원래 크기(rect)는 그대로 둠
      if (!X) { rect.x = r.x; rect.y = r.y; if (!m) { rect.w = r.w; rect.h = r.h; } }
      Object.assign(ov.style, { left: `${r.x}px`, top: `${r.y}px`, width: m ? 'max-content' : `${r.w}px`, height: m ? 'auto' : `${r.h}px` });
    };
    const setMin = (v) => {
      if (!v) Object.assign(rect, fitRect(rect, innerWidth, innerHeight, winTop()));   // 펼칠 때 창 전체가 보이게(2026-11-16)
      big.min = v; ov.classList.toggle('min', v); updMax();
      place(); if (!v) paintBig();
    };
    // Esc = 이 창을 마지막으로 눌렀을 때만(뒤 화면에서 작업 중인 Esc 를 가로채지 않게)
    big = { el: ov, cvs, grid: ov.querySelector('.m3-big-grid'), focus: null, equal: eq0, min: false, active: true,
      key: (e) => { if (e.key !== 'Escape' || !big.active || tools.matches(':popover-open')) return; if (big.regMode) regOff(); else if (big.focus) setFocus(null); else closeBig(true); },
      down: (e) => { big.active = ov.contains(e.target); },
      rs: () => { place(); paintBig(); } };
    const tools = ov.querySelector('.m3-quality-menu');
    const placeQuality = wireQualityMenu(ov.querySelector('[data-big-more]'), tools);
    big.pan = wirePan(cvs.map, ov.querySelector('[data-big-pan]'), () => { if (big.regMode) regOff(); });
    syncOrient();
    document.addEventListener('keydown', big.key); document.addEventListener('pointerdown', big.down, true); window.addEventListener('resize', big.rs);
    ov.addEventListener('pointerdown', () => raiseWin(ov), true);
    // 크게(2026-11-13 사용자: 기구 최적화 창처럼) — 크게 한 채로 끌거나 크기를 바꾸면 그 크기에서 보통 창으로
    const updMax = () => { const b = ov.querySelector('[data-big-max]'), on = big.max && !big.min; iconLabel(b, on ? '⤡' : '⤢', on ? '원래 크기' : '전체화면', on ? '크게 하기 전 크기로' : '상단 바 아래 화면 전체로 넓히기'); };
    const unmax = () => { if (big.max && !big.min) { Object.assign(rect, maxRect(innerWidth, innerHeight, winTop())); big.max = false; updMax(); } };
    const setMax = (v) => { big.max = !!v; if (v && big.min) setMin(false); updMax(); place(); paintBig(); raiseWin(ov); };
    const snap = () => (unmax(), { ...rect }), keep = () => bigRectSave(rect);
    dragBy(ov.querySelector('.m3-big-hd'), snap, (dx, dy, s0) => { rect.x = s0.x + dx; rect.y = s0.y + dy; place(); }, (e) => !e.target.closest('button, select, label, input'), keep);
    mountResizers(ov, { rect: () => (unmax(), rect), apply: (r) => { Object.assign(rect, r); place(); }, ok: () => !big.min, end: keep, minW: 480, minH: 360 });
    ov.querySelector('[data-big-max]').onclick = () => setMax(!big.max || big.min); updMax();
    ov.addEventListener('click', (e) => {
      const one = e.target.closest('[data-big-one]'); if (one) { setFocus(big.focus === one.dataset.bigOne ? null : one.dataset.bigOne); return; }
      if (e.target.closest('[data-big-reg-on]')) { if (big.regMode) regOff(); else { big.pan.activate(false); big.pan.reset(); if (big.lit) toggleLit(); big.regMode = true; unroll(); showRegion(); paint('map', big.cvs.map); paint('map', q('map')); } return; }
      { const b = e.target.closest('[data-orient]'); if (b) { setOrient(b.dataset.orient); return; } }
      if (e.target.closest('[data-big-fit]')) { big.pan.reset(); cvs.map._view = null; if (!big.regMode) cvs.map._flat = false; paint('map', cvs.map); return; }
    });
    ov.querySelector('[data-big-close]').onclick = () => closeBig(true);
    ov.querySelector('[data-big-q]').onchange = (e) => onQSel(e.target.value, null, ov.querySelector('[data-big-resS]'));
    wireRes(ov.querySelector('[data-big-resS]'), ov.querySelector('[data-big-resW]'));
    { const u = ov.querySelector('[data-big-unit]'); u.value = LUM_UNIT; ov.querySelector('[data-big-unit]').onchange = (e) => setUnit(e.target.value); }
    const bp = ov.querySelector('[data-big-pal]'); bp.value = paletteName(); bp.onchange = () => applyPal(bp.value);
    const eq = ov.querySelector('[data-big-eq]'); eq.checked = eq0; eq.onchange = () => { big.equal = eq.checked; cvs.map._flat = false; paint('map', cvs.map); };
    const litBtn = ov.querySelector('[data-big-lit]');
    function toggleLit() {
      if (big.regMode) regOff();
      big.lit = !big.lit;
      litBtn.setAttribute('aria-pressed', String(big.lit));
      litBtn.firstChild.textContent = big.lit ? '색지도' : '점등';
      litBtn.setAttribute('aria-label', big.lit ? '색지도 보기' : '점등 보기');
      eq.checked = big.lit || big.equal;
      eq.disabled = bp.disabled = big.lit;
      paint('map', cvs.map);
    }
    litBtn.onclick = toggleLit;
    wireMapHover(cvs.map); wireBigZoom(cvs.map); cvs.map._region = region; cvs.map._onPin = onPin; cvs.map._onPinOff = pinOff; cvs.map._onMenu = (e, c, cv) => mapMenu(e, c, cv); wireHover(cvs.prof); wireHover(cvs.wprof); cvs.prof._onMenu = plotMenu('prof'); cvs.wprof._onMenu = plotMenu('wprof');
    // 창 안 크기 조절: 2D ↕ 1D(높이) · 길이 1D ↔ 폭 1D(폭) — 끌기 막대(비율 기억). 창 자체 = 오른쪽 아래 모서리(CSS resize)
    const C = (k) => ov.querySelector(`.m3-big-c[data-k="${k}"]`);
    // 진행 현황(그래프) ↕ 2D ↕ 1D — 경계선을 끌어 높이 조절(2026-11-08: 진행 그래프도 크기 조절)
    mountSplit([C('map'), ov.querySelector('.m3-big-row')], { key: 'uds.m3.bigV2', dir: 'col', min: 120, init: [2, 1], onChange: () => paintBig() });   // 2D 를 넓게(2:1, 2026-11-16 사용자) — 두 번 클릭 = 이 비율로
    // 진행 그래프 칸 높이 = 따로 손잡이(2026-11-08) — 2D·1D 를 '이 그림만'으로 볼 때도 조절. 아래 그림이 최소 120px 은 남게
    { const pg = ov.querySelector('[data-big-prog]'); mountHeightHandle(pg, { key: 'uds.m3.bigProgH', min: 120, max: () => Math.max(120, big.grid.clientHeight - 140), onChange: () => paintBig() }); }
    mountSplit([C('prof'), C('wprof')], { key: 'uds.m3.bigH', dir: 'row', min: 160, onChange: () => paintBig() });
    if (typeof ResizeObserver !== 'undefined') { big.ro = new ResizeObserver(() => { placeQuality(); paintBig(); }); big.ro.observe(ov); for (const k of KINDS) big.ro.observe(cvs[k]); }   // 그림 칸 자체 크기도(창 크기는 그대로인데 안쪽 칸이 커지면 다시 그리지 않아 늘어나 보였음, 2026-11-18)
    setMin(false); raiseWin(ov); setFocus(null); syncBig(); showRegion(); onBig?.(ov.querySelector('[data-big-prog]'));
    flyWin(ov, anchor(), false);   // ④ 칩에서 펼쳐짐
  }
  // 큰 창 머리: 화질 = 지금 값
  // 미리보기 단추(메인 광 효율 칸 · 큰 창 머리) — 같은 상태
  // 모드 띠(메인 결과 위 · 큰 창 머리 표지) — 같은 상태
  const modeSync = (M) => {
    const band = q('mode'); band.className = `m3-mode ${M.cls}`; band.title = M.title;
    if (q('model').textContent !== M.label) q('model').textContent = M.label;
    if (q('modet').textContent !== M.text) q('modet').textContent = M.text;
    const e = q('effl'), L = M.load; e.hidden = !L; if (L) { if (e.textContent !== L.text) e.textContent = L.text; e.className = `m3-effload ${L.cls}`; e.title = L.title; }
    const c = big?.el.querySelector('[data-big-mode]'); if (c) { c.className = `m3-mode-chip ${M.cls}`; c.textContent = M.cls === 'pv' ? 'Quick · 판정 아님' : M.cls === 'precise' ? 'Final' : ''; c.title = `${M.label}${M.text ? ` — ${M.text}` : ''}`; c.hidden = M.cls === 'idle'; }
  };
  const pvSync = (b) => {
    if (!b) return;
    const v = previewBtn(last?.snap, last?.calcMode ?? 'auto');
    b.hidden = !v; if (!v) return;
    if (b.textContent !== v.label) b.textContent = v.label; b.title = v.title; b.dataset.k = v.k;
    b.onclick = () => onPreview?.(b.dataset.k);
  };
  const syncBig = () => {
    if (!big || big.el.hidden) return;
    big.el.querySelector('[data-big-lit]').disabled = !big.lit && !(VIEW.map?.shape && VIEW.map.litMax > 0);
    syncQ(big.el.querySelector('[data-big-q]'), big.el.querySelector('[data-big-resbox]'), last?.observe ?? {});
    resInputs(big.el.querySelector('[data-big-resS]'), big.el.querySelector('[data-big-resW]'), last?.observe, last?.snap?.G ?? null, !!last?.snap?.stats?.preview);
    const su = big.el.querySelector('[data-big-sum]'), st0 = last?.snap?.stats, O = last?.observe, u = (t, v, g) => `<b class="${!st0?.preview && Number.isFinite(v) && Number.isFinite(g) ? (v + 1e-9 >= g ? 'ok' : 'bad') : ''}">${t} ${fmtJudge(v)}</b>`;
    const pr = last?.snap?.state === 'done' ? 100 : last?.snap?.progress ?? simPct(st0?.relNoise, last?.snap?.targetNoise ?? 0.01);
    setStepMark(big.el.querySelector('[data-big-step]'), 4, last?.snap?.state === 'done');
    setCtl(big.el.querySelector('[data-big-ctl]'), simCtl(last?.snap, calcBusy()), (k) => onCalc?.(k));
    for (const [k, kind, tg] of [['prof', '길이', O?.targetLen], ['wprof', '폭', O?.targetWid]]) { const n = big.el.querySelector(`[data-big-uni="${k}"]`), h = uniTagHtml(kind, st0, tg); if (n && n.innerHTML !== h) n.innerHTML = h; }   // 큰 창 1D 제목 옆 균일도
    pvSync(big.el.querySelector('[data-big-pv]'));
    if (su) su.innerHTML = `<b>진행 ${fmtProg(pr)}%</b> ${!st0 || st0.empty || st0.relNoise > 0.05 ? '' : `${u('길이', st0.Ulen, O?.targetLen)} ${u('폭', st0.Uwid, O?.targetWid)}`}`;   // 접었을 때 보이는 현재 결과(계산 초반 값은 노이즈가라 숨김)
  };
  // onclick 대입(addEventListener 아님) — 패널을 다시 만들면(새 도면·프로젝트) 앞 패널의 처리를 대체. 쌓이면 큰 창이 2개 열리고 아래 창은 이전 계산 데이터였음
  el.onclick = (e) => { const b = e.target.closest('[data-zoom]'); if (b) { openBig(); return; } const n = e.target.closest('[data-r="next"]'); if (n) { if (n.dataset.k === 'big') openBig(); else if (n.dataset.k === 'fine') onQuality?.('high'); else onOpt?.(); } };
  if (head) head.onclick = el.onclick;   // 보드 칸의 [다음 할 일] 단추
  // 메인 결과 칸 크기 조절(보는 사람별) — 2D ↕ 1D 줄(처음 2 : 1 = 오른쪽 창의 2/4 : 1/4, 2026-11-22 사용자) · 길이 1D ↔ 폭 1D
  mountSplit([q('map').closest('.m3-blk'), el.querySelector('.m3-blkrow')], { key: 'uds.m3.resSplit2', dir: 'col', min: 110, init: [2, 1], onChange: () => { if (last) update(last); } });
  mountSplit([...el.querySelectorAll('.m3-blkrow > .m3-blk')], { key: 'uds.m3.resSplitH', dir: 'row', min: 120, onChange: () => { if (last) update(last); } });
  let last = null;
  const fill = (g, pct, ok, tgPct) => {
    const f = g.querySelector('.f'), w = `${Math.max(0, Math.min(100, pct)).toFixed(0)}%`;
    if (f.style.width !== w) f.style.width = w;
    f.classList.toggle('ok', ok === true); f.classList.toggle('bad', ok === false);   // null = 판정 없음(미리보기)
    const l = `${tgPct.toFixed(0)}%`, t = g.querySelector('.tg');
    if (t.style.left !== l) t.style.left = l;
  };
  const resetGauge = (g) => { g.querySelector('.f').style.width = '0%'; };
  const gauge = (key, v, tg, se, relNoise, pv = false) => {
    const j = judgeText(v, tg, se, relNoise, pv, last?.snap?.state === 'running');
    q(key).textContent = fmtU(v); q(key).className = `v ${j.cls}`; q(`${key}j`).textContent = j.text;
    fill(q(`${key}g`), Number.isFinite(v) ? v * 100 : 0, pv ? null : j.cls === 'ok', tg * 100);
    q(`${key}g`).querySelector('.f').classList.toggle('near', j.cls === 'near');
    q(`${key}g`).querySelector('.f').classList.toggle('busy', j.cls === 'busy');
    q(`${key}g`).querySelector('.f').classList.toggle('preview', j.cls === 'preview');   // 미리보기 = 회색(판정 색 없음)
  };
  function clear(message) {
    VIEW.map = VIEW.prof = VIEW.wprof = null; if (big) for (const k of KINDS) clearCanvas(big.cvs[k]);
    for (const k of ['map', 'prof', 'wprof']) clearCanvas(q(k));
    for (const k of ['avg', 'eff', 'ul', 'uw']) { q(k).textContent = '–'; q(k).className = 'v'; }
    for (const k of ['avgs', 'need', 'ulj', 'uwj']) q(k).textContent = '';
    q('uwf').hidden = q('ulf').hidden = true;
    for (const k of ['mapsub', 'wsub']) q(k).title = '';
    for (const k of ['avgg', 'ulg', 'uwg']) resetGauge(q(k));
    q('avgg').hidden = true;
    q('relative').textContent = '';
    q('avgFlux').hidden = true;
    q('avgMore').disabled = true;
    if (avgInfo.matches(':popover-open')) avgInfo.hidePopover();
    q('lit').disabled = true;
    q('msg').hidden = false; q('msg').textContent = message || DEFAULT_GUIDE;
    q('verdict').textContent = ''; q('verdict').className = 'm3-verdict'; vCls = ''; q('next').hidden = true;
    modeSync(modeBand(null)); q('pv').hidden = true; kpiTip();
  }
  function update(args) {
    last = args; LUM_ON = !!args?.observe?.targetLumOn;
    const { snap, observe, message } = args, st = snap?.stats, G = snap?.G;
    if (observe) syncQ(q('quality'), q('resbox'), observe);
    el.querySelectorAll('.m3-blk').forEach((b) => b.classList.toggle('dim', !st || !!st.empty));
    { const ul = uniTagHtml('길이', st, observe?.targetLen, false), uw = uniTagHtml('폭', st, observe?.targetWid, false);   // 1D 제목 옆 균일도(2026-11-17)
      if (q('uprof').innerHTML !== ul) q('uprof').innerHTML = ul; if (q('uwprof').innerHTML !== uw) q('uwprof').innerHTML = uw; }
    if (!st || st.empty || !G) { resInputs(q('resS'), q('resW'), observe, null); clear(message); syncBig(); return; }
    q('msg').hidden = !message; q('msg').textContent = message || '';
    for (const k of Object.keys(RATIO)) sizeCanvas(q(k), RATIO[k]);
    const dpr = dprNow();
    resInputs(q('resS'), q('resW'), observe, G, !!st.preview);   // 해상도 직접 입력(2026-11-26 사용자) — 관측면 상세 탭과 같은 값
    const VG = mapViewG(fullG(G)); q('mapsub').title = `빨간 고리 = 최고점 · 파란 점 = 최저점\n관측면 펼침 · s 0–${G.L.toFixed(0)} mm × w ${VG.w0.toFixed(1)}–${(VG.w0 + VG.nw * VG.cell).toFixed(1)} mm · 칸 사이는 이어 칠함 · 클릭 = 그 점 기준 1D 곡선`;
    const pm = finiteMax(st.profile), leds = args.leds ?? [];
    // 지정 점 → 칸 (화질·관측면이 바뀌어 밖이면 해제)
    const pi = pin ? Math.floor(pin.s / G.ds) : -1, pj = pin ? Math.floor((pin.w - G.w0) / G.cell) : -1;
    if (pin && !(pi >= 0 && pi < G.ns && pj >= 0 && pj < G.nw)) pin = null;
    const FG = fullG(G), mapF = st.mapAll ?? st.map, pp = pin ? pointProfiles(FG, mapF, pi, pj) : null, ring = G.closed ? '원주' : '길이', rad = G.closed ? '반경(폭)' : '폭';
    { const k = JSON.stringify([observe?.faces ?? null, observe?.dir ?? null]); if (k !== oKey) { if (oKey != null) { orient = ORIENT0; resetPan(); } oKey = k; } }
    const rev = orientRev(args.shape ?? null, orient);   // 펼친 2D·1D·CSV 가 따라갈 길이·폭 방향
    tipWinS = G?.winS ?? null; VIEW.map = { G: FG, map: mapF, draw: smoothMap(FG, mapF, leds.map((p) => p.s)), leds, pin, smooth: true, shape: orientedShape(args.shape ?? null), rev, showMax: showMax(st) };
    { const ph = snap.photometry, real = ph?.lum != null && Number.isFinite(ph.lum), avg = real ? ph.lum : lumFor(ph, ASSUMED_FLUX); let mx = 0; for (let k = 0; k < mapF.length; k++) if (FG.valid[k] && mapF[k] > mx) mx = mapF[k];
      VIEW.map.meanFrac = mapMeanFrac(G, st.map, mx); VIEW.map.litMax = avg > 0 && VIEW.map.meanFrac > 0 ? avg / VIEW.map.meanFrac : null; VIEW.map.lumMax = real ? VIEW.map.litMax : null; VIEW.map.lumAssumed = !real; }   // 2D 휘도 눈금(2026-11-24) — 최대 칸 휘도
    { const k = JSON.stringify([observe?.faces ?? null, observe?.dir ?? null]); if (k !== regKey) { if (regKey != null) { region = null; if (big) big.cvs.map._view = null; } regKey = k; } }
    q('lit').disabled = !lit && !(VIEW.map.shape && VIEW.map.litMax > 0);
    showRegion(snap, observe);
    VIEW.prof = plotView([{ ys: Array.from(st.profile, (v) => v / pm), color: '#1f6fd1', name: '폭 평균', band: st.relNoise ?? 0 }, ...(pp ? [{ ys: Array.from(pp.along), color: PIN_COLOR, name: `지정 점 w=${pin.w.toFixed(1)}` }] : [])], observe.targetLen, { x0: 0, x1: G.L, xl: 's (mm)', leds: leds.map((p) => p.s), ledsOrig: (args.ledsOrig ?? []).map((p) => p.s), rev: rev.s });
    q('psub').title = `${pin ? `폭 평균 + 지정 점(주황, ${ring} 방향) · 같은 점 다시 클릭 또는 바깥 클릭 = 해제` : '폭 평균 · 2D 클릭 = 그 점 기준 곡선 추가'} · 옅은 띠 = 계산 노이즈 범위 · 빨간 점선 = 목표 하한 · 곡선은 노이즈만 살짝 다듬어 그림(LED 리플 높이 유지) · 최저점·마우스 값·CSV·판정 = 원자료`;
    paint('map', q('map')); paint('prof', q('prof'));
    { const cq = coarseHint(st, G); for (const [k, h] of [['ulf', fineLengthHint(st, observe.targetLen) ?? cq], ['uwf', fineWidthHint(st, observe.targetWid) ?? (Number.isFinite(st.Uwid) ? cq : null)]]) { q(k).hidden = !h; q(k).textContent = h?.text ?? ''; q(k).title = h?.tip ?? ''; q(k).classList.toggle('q', h === cq); } }
    gauge('ul', st.Ulen, observe.targetLen, st.seLen, st.relNoise, !!st.preview);
    if (pp && (st.Uwid == null || !st.win)) {   // 폭 판정이 없어도 지정 점의 폭(원형 = 반경) 방향 곡선은 보여 줌
      VIEW.wprof = plotView([{ ys: Array.from(pp.across), color: PIN_COLOR, name: `지정 점 s=${pin.s.toFixed(1)}` }], null, { x0: G.w0, x1: G.w0 + G.nw * G.cell, xl: 'w (mm)', leds: [], rev: rev.w });
      paint('wprof', q('wprof')); resetGauge(q('uwg'));
      q('uw').textContent = '–'; q('uw').className = 'v'; q('uwj').textContent = '폭 판정 불가(폭이 격자 2칸 미만)'; q('wsub').title = `지정 점 s = ${pin.s.toFixed(1)} mm · ${rad} 방향`;
    } else if (st.Uwid == null || !st.win) {
      VIEW.wprof = null; clearCanvas(q('wprof')); resetGauge(q('uwg'));
      q('uw').textContent = '–'; q('uw').className = 'v'; q('uwj').textContent = '폭 판정 불가(폭이 격자 2칸 미만)'; q('wsub').title = '';
    } else {
      // 판정 = 최저 창(실선), 비교 = 길이 전체 평균(점선) — 각자 최대 = 100%
      const wp = windowProfile(G, snap.sum, st.win[0], st.win[1]), wm = finiteMax(wp), wa = windowProfile(G, snap.sum, 0, G.ns), wam = finiteMax(wa);
      VIEW.wprof = plotView([{ ys: Array.from(wp, (v) => v / wm), color: '#1f6fd1', name: `최저 창 s=${st.sWorst.toFixed(0)}`, band: st.relNoise ?? 0 }, { ys: Array.from(wa, (v) => v / wam), color: '#3fae7a', dash: [4, 3], name: '길이 전체 평균' }, ...(pp ? [{ ys: Array.from(pp.across), color: PIN_COLOR, name: `지정 점 s=${pin.s.toFixed(1)}` }] : [])],
        observe.targetWid, { x0: G.w0, x1: G.w0 + G.nw * G.cell, xl: 'w (mm)', leds: [...new Set(leds.map((p) => +p.w.toFixed(2)))], rev: rev.w });
      paint('wprof', q('wprof'));
      gauge('uw', st.Uwid, observe.targetWid, st.seWid, st.relNoise, !!st.preview);
      q('wsub').title = `최저 창 s = ${st.sWorst.toFixed(1)} mm${pp ? ` · 지정 점 s = ${pin.s.toFixed(1)} mm(주황, ${rad} 방향)` : ''}`;
    }
    // 상단 두 수치의 목표 도달 색만 통일한다. 오차 범위와 전체 판정은 유지한다.
    if (['running', 'starting', 'pending'].includes(snap.state)) {
      if (Number.isFinite(st.Ulen)) q('ul').classList.add('calculating');
      if (st.win && Number.isFinite(st.Uwid)) q('uw').classList.add('calculating');
    } else if (bothUniformitiesMet(st, observe, snap.state)) {
      for (const key of ['ul', 'uw']) if (q(key).classList.contains('near')) q(key).classList.add('met');
    }
    { const V = overallVerdict(st, observe, last?.snap?.state === 'running'); q('verdict').textContent = V.text; q('verdict').className = `m3-verdict ${V.cls}`; vCls = V.cls; syncNext(); }   // 요약 카드 종합 판정(길이·폭 judgeText 그대로)
    const lc = lumCard(st, snap.photometry, observe.targetLum, LUM_UNIT, VIEW.map?.meanFrac); { const t = LUM_UNIT === 'pct' ? '광량' : '휘도'; q('avgl').dataset.short = t; q('avgl').textContent = `평균 ${t}`; }
    q('avgMore').disabled = false;
    q('avgFlux').hidden = !(lc.assumed && onFlux);
    const relative = lumCard(st, snap.photometry, null, 'pct', VIEW.map?.meanFrac);
    q('relative').textContent = LUM_UNIT !== 'pct' && !lc.assumed && lc.value.includes('cd/m²')
      ? '평균 광량 ' + relative.value + ' · ' + relative.sub : '';
    if (lc.assumed || (LUM_UNIT !== 'pct' && lc.value.endsWith('%'))) {
      q('avgl').textContent = '평균 광량';
      renderLumValue(q('avg'), q('avgs'), relative);
    } else renderLumValue(q('avg'), q('avgs'), lc);
    q('avgs').classList.toggle('m3-unit', lc.ratio == null); q('avg').title = q('avg').textContent.endsWith('%') ? relative.sub : lc.tip ?? `정면 ±10° 평균 휘도${lc.ratio == null ? ` · ${lc.sub}` : ''}`;   // 보드에서는 목표 없는 보조 줄(최대 대비)을 숨기고 툴팁으로(2026-11-22)
    { const n = requiredFlux(snap.photometry, observe.targetLum); q('need').textContent = needShort(n); q('need').title = n ? `${needText(n)} — 정면 ±10° 기준: 목표 휘도 × 관측면적 × π × sin²10° ÷ ±10° 안 광 효율` : ''; }
    q('avgg').hidden = lc.ratio == null;
    if (lc.ratio != null) fill(q('avgg'), lc.ratio * 50, lc.pass, 50);   // 목표 = 가운데, 목표의 2배 = 가득
    const eff = snap.photometry?.eff;
    q('eff').textContent = Number.isFinite(eff) ? `${(eff * 100).toFixed(1)}%` : '–';
    { // 광효율에 따른 계산 부담(짧은 배지 · 자세히는 툴팁). 경과 시간 = 이 계산(sceneKey)이 처음 돌기 시작한 때부터
      const now = performance.now(); if (snap.sceneKey !== effT.key || snap.state === 'pending' || snap.state === 'starting') effT = { key: snap.sceneKey, t0: null }; if (snap.state === 'running' && effT.t0 == null) effT.t0 = now;
      modeSync(modeBand(snap, args.calcMode ?? 'auto', observe, effT.t0 == null ? 0 : (now - effT.t0) / 1000)); }
    pvSync(q('pv'));
    const lk = args.leak ?? ''; if (q('leak').textContent !== lk) q('leak').textContent = lk; q('leak').hidden = !lk;   // 새는 빛(광 효율 아래)
    kpiTip(); paintBig(); syncBig();   // 큰 창도 계산을 따라감
  }
  if (typeof ResizeObserver !== 'undefined') {
    let w0 = 0;
    // 화질 메뉴가 열린 상태에서 패널 폭이 바뀌면 버튼 위치를 따라간다.
    const placeTools = wireQualityMenu(q('more'), el.querySelector('#m3-map-tools'));
    const ro = new ResizeObserver(() => { placeTools(); const c = q('map'), w = c.clientWidth ? `${c.clientWidth}x${c.clientHeight}` : 0; if (w && w !== w0) { w0 = w; if (last) update(last); } }); ro.observe(el);
    ro.observe(q('resbox'));
    sig.addEventListener('abort', () => ro.disconnect());   // 폭·높이(아래 칸 높이 조절) 바뀌면 다시 그림
  }
  clear();
  // 기구 최적화 진행률(null = 안 돎) — 판정 옆 단추 글만 고침(그래프는 다시 안 그림)
  const setOptRun = (f) => { const v = Number.isFinite(f) ? Math.round(f * 1000) / 1000 : null; if (v === optFrac) return; optFrac = v; syncNext(); };
  return { update, closeBig, hideBig, setOptRun, toggleBig: () => (big && !big.el.hidden ? closeBig(true) : openBig()) };
}
