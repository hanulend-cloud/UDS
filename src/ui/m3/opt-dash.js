import { fmtJudge, fmtMilky, fmtTg, fmtDp, flU, fmtChance, chanceGrade } from '../../engine/mech3d/tally.js';
import { fmtProg } from './progressive.js';
import { judgeStats, uVerdict } from '../../engine/mech3d/tally.js';
// 아래 칸 대시보드 — ① 기구 최적화 진행(6 항목 타일) ② 시뮬레이션 진행현황(수렴 그래프).
// 최적화: app.js 의 기구 최적화 io 가 progress(stage, frac, text) · evals(stage, [{label, Ulen, Uwid, ok, why}]) 를 부른다.
// 타일마다 상태(대기·진행 %·완료·건너뜀) · 시험 중 값 → 지금까지 최고 · 후보별 길이/폭 균일도 점 그래프(목표선) · 진행 막대.
// 시뮬레이션: 점진 계산 스냅숏마다 sample(snap, targetNoise) — 광선 수에 따른 노이즈 %·길이/폭 균일도 추정과 진행률 %(노이즈가 목표에 닿으면 100%).
import { simCtl, setCtl, setStepMark } from './run-ctl.js';
import { claimEl } from './claim.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 계산 순서대로(엔진: 위치 → 케이스 면 → Milky → 형상, 2026-10-30) — 번호도 이 순서
// 맨 아래 상태줄 광경로(2026-11-24 사용자: 한 줄 단순하게) — 비중 1위만 보이고, 전체 경로는 툴팁. pt(p) = '90% LED → … → 관측면'
export function footPaths(P, pt) {
  if (!P?.length) return { html: '', title: '' };
  return { html: `<b>광경로</b> ${esc(pt(P[0]))}`, title: `빛이 관측면까지 가는 주 경로(비중 큰 순)\n${P.map(pt).join('\n')}` };
}
export const STAGES = [['position', '① 위치/개수'], ['milky', '② 확산도(Milky)'], ['shape', '③ 형상']];   // 케이스 면은 부품 속성에서 직접(2026-11-05)
// 기구 최적화 진행 단계 이름 → 타일(LED 배치·높이 = ② 기구 위치). 현재안·기준·검증 = 타일 없음(머리 줄 문구로만)
// 진행 상태 갱신(순수, 2026-11-11) — 전체·단계 % 는 내려가지 않음. 끝난 항목을 다시 돌릴 때만 새로 시작
// 단계별 걸린 시간(2026-11-15 사용자) — 단계(현재안·기준 Milky·항목·검증)가 바뀔 때 앞 단계 시간을 S.tm 에 쌓음. LED 배치·높이는 같은 항목(위치/개수)
const phaseOf = (stage) => (stage === 'current' ? 'current' : stage === 'ledsRef' ? 'ref' : stage === 'verify' ? 'verify' : tileOf(stage));
export function closePhase(S, now) { if (S.ph) { S.tm ??= {}; S.tm[S.ph] = (S.tm[S.ph] ?? 0) + Math.max(0, now - S.phT); } S.ph = null; }
const fmtMs = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function applyProgress(S, stage, frac, text, overall, now = typeof performance !== 'undefined' ? performance.now() : 0) {
  { const p = phaseOf(stage); if (p && p !== S.ph) { closePhase(S, now); S.tm ??= {}; S.ph = p; S.phT = now; } }
  if (Number.isFinite(overall)) S.overall = Math.max(S.overall ?? 0, overall);
  if (stage === 'current') S.curFrac = Math.max(S.curFrac ?? 0, frac ?? 0); else if (stage === 'verify') S.verFrac = Math.max(S.verFrac ?? 0, frac ?? 0);
  else if (stage === 'ledsRef') S.refFrac = Math.max(S.refFrac ?? 0, frac ?? 0);   // 위치 계산용 기준 Milky 찾기 = 진행 줄 따로 칸(2026-11-12 평가 1)
  const k = tileOf(stage);
  if (!k) {   // 현재안·검증 = 머리 줄 문구. 최종 판정으로 넘어가면 앞 항목은 끝난 것(97% 로 남아 미완료처럼 보이던 것, 2026-11-12)
    if (stage === 'verify' && S.cur && S.tiles[S.cur]?.status === 'run') { S.tiles[S.cur].status = 'done'; S.tiles[S.cur].frac = 1; }
    S.note = text ?? ''; return;
  }
  const t = S.tiles[k], f = Math.max(0, Math.min(1, frac ?? 0)); S.note = '';
  if (S.cur && S.cur !== k && S.tiles[S.cur].status === 'run') S.tiles[S.cur].status = 'done';
  t.frac = t.status === 'run' ? Math.max(t.frac ?? 0, f) : f;
  S.cur = k; t.status = 'run'; t.text = text ?? '';
}
// 긴 계산 한 번이 올리는 진행 비율 — 현재안은 거의 끝까지, 검증은 재확인이 여러 번일 수 있어 남은 구간의 60%(되돌지 않으니 자리는 남김).
// 예전 10% 는 몇 분 걸리는 최종 판정 동안 '검증 91%' 에서 멈춰 보였음(2026-11-12 평가)
export const traceFrac = (stage, frac, f) => frac + (1 - frac) * f * (stage === 'verify' ? 0.6 : 0.95);
// 최종 검증 진행률(2026-12-24 기구 검토 2) — 재계산(N차)이 몇 번일지 미리 모름. 엔진이 알려준 단계 값은 70% 로 눌러 담고(뒤 재계산 자리),
// 새 재계산마다 남은 몫의 30% 안에서 오르게 해 멈춰 보이지 않게(100% 전에서 멈춤). 표시만 — 판정·계산은 그대로
export const VERIFY_SCALE = 0.7;
export function verifyCreep() {
  let base = 0, last = 0, lastRun = null;
  return (frac, f, run) => {
    if (run !== lastRun) { base = Math.max(base, last); lastRun = run; }
    const g = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0));
    last = Math.min(0.995, Math.max(last, traceFrac('verify', VERIFY_SCALE * frac, g), base + (1 - base) * 0.3 * g));
    return last;
  };
}
// 검증 중 진행 문구(순수, 2026-12-24 기구 검토 3) — 판정 전인데 '목표 미달'·'겨우 통과'가 번갈아 보여 결과가 흔들리는 것처럼 보였음. 하는 일만 남김(계산·판정 그대로)
export const verifyText = (t) => String(t ?? '')
  .replace(/^(목표 근처|겨우 통과|목표 미달|목표 통과|최종 화질 미달)\s*[—·]\s*/, '판정 전 재확인 · ')
  .replace(/^개수별 후보\s*—\s*/, '보완 탐색 · ');
export const tileOf = (stage) => (stage === 'milky' || stage === 'shape' || stage === 'housing' ? stage : stage === 'leds' || stage === 'height' ? 'position' : null);
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');

// 후보 점 그래프(인라인 SVG, 순수) — 길이 균일도(파랑)·폭 균일도(초록) · 목표선(빨강 점선) · 최고 후보(동그라미)
export function evalSparkSvg(evals, tgLen, tgWid, bestIdx = -1, w = 220, h = 70) {
  const pts = evals.filter((e) => e.ok !== false && Number.isFinite(e.Ulen));
  if (!pts.length) return `<svg class="od-spark" viewBox="0 0 ${w} ${h}"><text x="${w / 2}" y="${h / 2 + 4}" text-anchor="middle" class="od-none">후보 결과 없음</text></svg>`;
  const vals = pts.flatMap((e) => [e.Ulen, e.Uwid]).filter(Number.isFinite).concat([tgLen, tgWid].filter(Number.isFinite));
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 0.03) * 20) / 20), hi = Math.min(1, Math.ceil((Math.max(...vals) + 0.02) * 20) / 20) || 1;
  const n = evals.length, X = (i) => 6 + (n > 1 ? (i / (n - 1)) * (w - 12) : (w - 12) / 2), Y = (v) => 4 + (1 - (v - lo) / (hi - lo || 1)) * (h - 14);
  const line = (k, cls) => { const d = evals.map((e, i) => (e.ok !== false && Number.isFinite(e[k]) ? `${X(i).toFixed(1)},${Y(e[k]).toFixed(1)}` : null)).filter(Boolean); return d.length > 1 ? `<polyline class="${cls}" points="${d.join(' ')}"/>` : ''; };
  const dots = (k, cls) => evals.map((e, i) => (e.ok !== false && Number.isFinite(e[k]) ? `<circle class="${cls}" cx="${X(i).toFixed(1)}" cy="${Y(e[k]).toFixed(1)}" r="2"/>` : e.ok === false ? `<text class="od-x" x="${X(i).toFixed(1)}" y="${h - 6}" text-anchor="middle">×</text>` : '')).join('');
  const tg = (v, cls) => (Number.isFinite(v) ? `<line class="${cls}" x1="4" x2="${w - 4}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>` : '');
  const best = bestIdx >= 0 && evals[bestIdx] && Number.isFinite(evals[bestIdx].Ulen) ? `<circle class="od-best" cx="${X(bestIdx).toFixed(1)}" cy="${Y(evals[bestIdx].Ulen).toFixed(1)}" r="5"/>` : '';
  return `<svg class="od-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${tg(tgLen, 'od-tg')}${tg(tgWid, 'od-tg od-tg2')}${line('Ulen', 'od-l1')}${line('Uwid', 'od-l2')}${dots('Ulen', 'od-d1')}${dots('Uwid', 'od-d2')}${best}
    <text class="od-ax" x="2" y="10">${fmtTg(hi)}</text><text class="od-ax" x="2" y="${h - 2}">${fmtTg(lo)}</text></svg>`;
}
// 설계 인자 현황판(순수, 왼쪽 창 맨 아래) — S = 최적화 상태(null = 실행 전), nw = 지금 설계 { milky, milkyCap, leds, shape, on:{milky,position,shape}, Ulen, Uwid, tgLen, tgWid }
// 그래프 1개에 인자 3개: 시험 순서대로 후보의 길이 균일도(실선)·폭 균일도(점선)를 인자 색으로 · 목표선(빨강) · 지금 설계(회색) · 최고 후보(노란 원)
// 아래 인자별 한 줄(상태 · 지금 → 최고). 그래프는 .fb-plot 자리의 실제 크기로 factorChartSvg 가 그림(스크롤 없이 칸에 맞춤)
export const FB_COL = { milky: '#a26b7c', position: '#438180', shape: '#7c72a3', housing: '#54856b' };
// cfg(k) → { on, box(체크 상자), opt(설정 html), why } — 줄 앞에서 바로 켜고 끔(2026-10-29, 최적화 타일에서 옮김). 없으면 표시만
// 중지 — 돌던 항목은 '중지됨'(진행 % 가 남아 아직 도는 것처럼 보이지 않게, 2026-11-12)
// 계산 실패(예외) — 멈춤으로 두고 이유를 남김(전에는 '진행 중' 으로 남아 시간이 계속 올라갔음, 2026-11-16)
export function failRun(S, text, now) { closePhase(S, now); S.stopped = true; S.failed = text || '알 수 없는 오류'; S.pauseAt = null; stopTiles(S); }
// 되돌리기·다시 실행으로 설계가 바뀌면 지난 후보 표의 '적용됨' 을 풂 — 그대로면 다시 적용할 수 없었음(2026-11-16 점검)
export function histAfterRestore(hist, designChanged) { if (designChanged) for (const x of hist ?? []) x.applied = false; }
// 후보 수 기준(순수, 2026-12-16 검토 — 진행 창과 결과 창이 1개씩 달랐음): n = 탐색에서 실제로 계산한 후보. 실패 · 어림값(계산 안 함) · 정밀 검증은 따로 셈
export function seqCounts(seq) {
  const c = { n: 0, failed: 0, est: 0, verified: 0 };
  for (const e of seq ?? []) { if (e.vf) c.verified++; else if (e.ok === false) c.failed++; else if (e.est) c.est++; else c.n++; }
  return c;
}
export function stopTiles(S) { for (const t of Object.values(S?.tiles ?? {})) if (t.status === 'run' || t.status === 'wait') t.status = 'stop'; }
// 항목 카드 한 줄 설명 — 무엇을 어디까지 바꾸는지(2026-11-12 평가)
export const FB_DESC = { position: 'LED 개수·간격과 X·Y 위치를 조정합니다. Z 높이는 고정하고, 링·곡선에서는 LED 방향이 경로를 따라 돕니다.', shape: '광경로 위 부품의 입광면 모양을 바꿈 — 최소 살두께는 지킴', milky: '확산도(Milky)를 0~10 안에서 찾음 — 10 = 빛 50% 가림(최대) · 5 = 25% 가림' };   // 눈금 A(2026-11-20)
const bdg = (k) => `<i class="fb-bdg" style="background:${FB_COL[k]}">${noOf(k)}</i>`;   // 그래프 배지와 같은 색·번호
export function factorBoardHtml(S, nw = {}, cfg = null, res = null) {
  const tl = S?.tgLen ?? nw.tgLen, tw = S?.tgWid ?? nw.tgWid;
  const P = S?.seq?.length ? bestPath(S, S.before ?? {}) : null;
  const row = (k, name, nowTxt) => {
    // 고정 = 적용까지 마친 항목 — 다음 실행에서 건드리지 않음. [다시 최적화] = 고정 풀고 다시 체크
    const head = (lead, chipC, chipT) => `<div class="fb-head">${lead}<b class="fb-name">${name}</b>${FB_DESC[k] ? `<span class="fb-i" title="${FB_DESC[k]}">ⓘ</span>` : ''}${chipT ? `<span class="od-chip ${chipC}">${chipT}</span>` : ''}</div>`;   // 한 줄 설명 = ⓘ 에 마우스(2026-11-12 사용자: 회색 글이 많아 정신없음)
    const tb = keyTableHtml(S?.tiles?.[k], tl, tw, k, P && bigChg(P, k) ? k : ''), nEv = (S?.tiles?.[k]?.evals ?? []).length;   // 항목 상세 검토 = 상자 바로 아래 펼치는 표(2026-11-17 사용자)
    const det = tb ? `<details class="fb-det" data-keep="det-${k}"><summary>상세 검토 <span class="mut">후보 ${nEv}개</span>${S?.selected?.[k] ? ` · 최종안 ${esc(S.selected[k])}` : ''}${P && bigChg(P, k) ? `<span class="fb-gx" data-ev="${k}" title="${esc(stageBest(S.tiles[k], tl, tw)?.label ?? '')} — 그래프의 ${noOf(k)} = 이 안(아래 표의 ★ 줄)">탐색 최고 ${bdg(k)}${P.gain[k] ? `길이 ${dp(P.gain[k][0])} · 폭 ${dp(P.gain[k][1])}%p ` : ''}<span class="mut">${esc(stageBest(S.tiles[k], tl, tw)?.label ?? '')}</span></span>` : ''}</summary>${tb}</details>` : '';
    const R = res?.(k);   // 결과 화면(2026-11-08) — 같은 자리 상자에 이전 → 이후 · 효과(설정·진행·결과에서 인자 위치가 그대로)
    const c0 = R?.off ? cfg?.(k) : null, sw = c0?.box ? `<label class="fb-sw" title="${esc(c0.why || '체크하고 [이 안에서 이어서] — 이 항목을 이어서 최적화')}">${c0.box}</label>` : '<span class="fb-sw"></span>';   // 안 돌린 항목 = 체크 상자(이어서 할 항목 고르기, 2026-11-16 사용자)
    if (R) return `<div class="fb-card ${R.chg ? 'fb-on' : 'fb-off'}" style="--fb:${FB_COL[k]}">${head(sw, R.chg ? 'st-run' : 'st-off', R.chip)}<div class="fb-in"><div class="fb-val">${R.body}</div>${R.eff ? `<div class="fb-eff">${R.eff}</div>` : ''}</div>${det}</div>`;
    if (nw.locked?.[k]) return `<div class="fb-card fb-lock" style="--fb:${FB_COL[k]}" title="최적화 결과를 적용함 — 다음 실행에서 이 값 그대로 씀">${head('<span class="fb-lk">🔒</span>', 'st-lock', '✓ 고정')}<div class="fb-in"><div class="fb-val">${esc(nowTxt)} <button type="button" class="fb-redo" data-adunlock="${k}">다시 최적화</button></div></div></div>`;
    const c = cfg?.(k), t = S?.tiles?.[k], on = c ? !!c.on : t ? t.status !== 'off' : !!nw.on?.[k];
    const ev = (t?.evals ?? []).filter((e) => e.ok !== false && Number.isFinite(e.Ulen)); let b = null;
    for (const e of ev) if (!b || scoreOf(e, tl, tw) > scoreOf(b, tl, tw)) b = e;
    const [chipC, chipT] = t && t.status !== 'off' ? { wait: ['st-wait', '대기'], run: ['st-run', `진행 ${fmtProg(t.frac * 100)}%`], done: ['st-done', '✓ 완료'], stop: ['st-off', '중지됨'] }[t.status] : ['', ''];   // 실행 전 켜짐·꺼짐 = 체크 상자로 보임(2026-11-24 사용자: 같은 뜻 두 번 X)
    const txt = `지금 ${nowTxt}${b ? ` → ${b.label} (${fmtJudge(b.Ulen)}/${fmtJudge(b.Uwid)})` : ''}`;
    const box = c?.box ? `<label class="fb-sw" title="${esc(c.why || '최적화에 사용')}">${c.box}</label>` : '<span class="fb-sw"></span>';
    return `<div class="fb-card${on ? ' fb-on' : ' fb-off'}${t?.status === 'run' ? ' fb-run' : ''}" style="--fb:${FB_COL[k]}" title="${esc(txt)}">${head(box, chipC, chipT)}<div class="fb-in"><div class="fb-val"><span class="mut">지금</span> ${esc(nowTxt)}</div>${c?.opt ? `<div class="fb-opt">${c.opt}</div>` : ''}</div>${det}</div>`;
  };
  // 그래프는 오른쪽 모니터로(2026-10-30) — 여기는 입력(체크·옵션)과 상태만
  const nowOf = { position: nw.leds ?? '–', housing: nw.housing ?? '–', shape: nw.shape ?? '원래 형상', milky: Number.isFinite(nw.milky) ? `Milky ${fmtMilky(nw.milky)}` : '확산 부품 없음' };
  return `<div class="od-h" title="체크 = 이번에 최적화 · 🔒 = 적용해서 고정">설계 인자</div>
    <div class="fb-cards">${STAGES.map(([k, name]) => row(k, name, nowOf[k])).join('')}</div>
`;
}
// 그래프 칸 높이 제한(2026-11-05) — 넓으면 길이·폭 나란히, 좁으면 위아래
const CHART_TWO_MIN = 360;   // 기본 폭(약 400 px)에서도 나란히 — 위아래로 쌓으면 높이가 커짐
export const chartHeight = (W) => (W >= CHART_TWO_MIN ? 150 : 160);   // 그래프 하나(길이×폭) — 글을 그림 밖으로 빼고 낮게(2026-12-15 사용자, 전에는 220)
// 최적화 그래프 2개(순수, 2026-11-04) — 길이·폭 균일도를 따로. 연한 점 = 시험한 후보 · 굵은 선 = 지금까지 고른 최고안 · 빨간 점선 = 목표 · 색 띠 = 그때 시험한 항목. W×H = 칸의 실제 px
// 그래프에 보일 후보 고르기(순수, 2026-11-13 사용자: Milky 점만 잔뜩 보임) — 인자별 표시 수를 비슷하게. 한 인자가 많으면 고르게 솎되 그 인자 최고 후보는 남김. 검증 점은 모두
// 반환 { list: [{ e, i }] (i = 원래 순서), cut: { k: [보인 수, 전체 수] } }
export function thinSeq(seq, tl, tw, minShow = 12) {
  const by = {}; seq.forEach((e, i) => { if (e.k !== 'verify') (by[e.k] ??= []).push(i); });
  const ns = Object.values(by).map((a) => a.length).sort((a, b) => b - a), cap = Math.max(minShow, ns[1] ?? 0), keep = new Set(), cut = {};
  for (const [k, idx] of Object.entries(by)) {
    if (idx.length <= cap) { idx.forEach((i) => keep.add(i)); continue; }
    const pick = new Set(Array.from({ length: cap }, (_, q) => idx[Math.round((q * (idx.length - 1)) / (cap - 1))]));
    let best = idx[0]; for (const i of idx) if (scoreOf(seq[i], tl, tw) > scoreOf(seq[best], tl, tw)) best = i;
    if (!pick.has(best)) { let near = null; for (const i of pick) if (i !== idx[0] && i !== idx[idx.length - 1] && (near == null || Math.abs(i - best) < Math.abs(near - best))) near = i; pick.delete(near); pick.add(best); }
    pick.forEach((i) => keep.add(i)); cut[k] = [pick.size, idx.length];
  }
  return { list: seq.map((e, i) => ({ e, i })).filter(({ e, i }) => e.k === 'verify' || keep.has(i)), cut };
}
// 최적화 길(순수) — 시작 st0 · 최고 갱신 자리 ups · 항목마다 마지막 갱신 lastUp · 올린 폭 gain · 지금까지 최고 bb. 그래프와 아래 항목 상자가 같은 값을 씀(2026-12-15)
export function bestPath(S, nw = {}) {
  const tl = S?.tgLen ?? nw.tgLen, tw = S?.tgWid ?? nw.tgWid, all = S?.seq ?? [], okE = (e) => e.ok !== false && Number.isFinite(e.Ulen) && Number.isFinite(e.Uwid);
  const real = new Set(all.filter((e) => okE(e) && !e.est).map((e) => e.k));   // 추정값(≈)은 그 항목에 실제 계산이 있으면 최고로 안 침 — 표의 ★ 와 같은 규칙
  let bb = null; const runAll = all.map((e) => { if (okE(e) && !e.vf && !(e.est && real.has(e.k)) && (!bb || scoreOf(e, tl, tw) > scoreOf(bb, tl, tw))) bb = e; return bb; });   // 지금까지 최고 = 솎아 낸 후보까지 포함
  // 시작(현재 설계)을 넘긴 갱신만 '올림' — 시작값을 모르면 맨 앞 검증 점(현재 설계 다시 계산)이 시작
  const st0 = Number.isFinite(nw.Ulen) && Number.isFinite(nw.Uwid) ? nw : (all[0]?.vf && okE(all[0]) ? all[0] : null), s0 = st0 ? scoreOf({ Ulen: st0.Ulen, Uwid: st0.Uwid }, tl, tw) : -Infinity;
  const ups = []; runAll.forEach((e, i) => { if (e && e !== runAll[i - 1] && scoreOf(e, tl, tw) > s0) ups.push(e); });
  const lastUp = {}, gain = {}; ups.forEach((e, n) => { lastUp[e.k] = n; });
  { let b = st0; for (const k of Object.keys(lastUp).sort((a, c) => lastUp[a] - lastUp[c])) { const e = ups[lastUp[k]]; gain[k] = b ? [e.Ulen - b.Ulen, e.Uwid - b.Uwid] : null; b = e; } }
  return { bb, st0, ups, lastUp, gain };
}
const dp = (d) => `${d < 0 ? '−' : '+'}${Math.abs(d * 100).toFixed(1)}`;
// 변화가 큰 항목(길이나 폭이 1%p 이상) — 이것만 그래프 배지 ↔ 상세 검토 ★ 줄로 이음(2026-12-15 사용자). 시작값을 몰라 올린 폭이 없으면 보임
const bigChg = (P, k) => k in P.lastUp && (!P.gain[k] || Math.max(...P.gain[k].map(Math.abs)) >= 0.01);
const noOf = (k) => STAGES.find(([q]) => q === k)?.[1]?.[0] ?? '';   // ① ② ③
// 최적화 그래프 1개(2026-11-25 사용자: 두 균일도 그래프를 합쳐 가로 = 길이, 세로 = 폭) — 점을 찍어 가며 최고안이 바뀐 자리를 이어 '최적화 길' 을 그림.
// 오른쪽 위 연한 초록 = 목표 영역 · 연한 점 = 시험한 후보(색 = 항목) · 네모 = 정밀 검증 · 굵은 길 = 시작 → 최고안 갱신(색 = 올린 항목) · ▲ = 갱신 · ◆ = 최종 판정
export function factorChartSvg(S, nw = {}, W = 240, H = 100) {
  const tl = S?.tgLen ?? nw.tgLen, tw = S?.tgWid ?? nw.tgWid, all = S?.seq ?? [], okE = (e) => e.ok !== false && Number.isFinite(e.Ulen) && Number.isFinite(e.Uwid), fin = S?.final ?? null;
  if (!all.some(okE)) return `<div class="od-sim2 one"><div class="od-none-box">후보를 시험하면 여기에 그려집니다</div></div>`;
  const T = thinSeq(all, tl, tw), seq = T.list.map((x) => x.e), oi = T.list.map((x) => x.i), N = all.length;
  const P = bestPath(S, nw), { bb, st0, ups, lastUp, gain } = P;
  const fOk = Number.isFinite(fin?.Ulen) && Number.isFinite(fin?.Uwid);
  const range = (key, t) => { const v = [...seq.filter(okE).map((e) => e[key]), t, st0?.[key], fOk ? fin[key] : NaN].filter(Number.isFinite); return [Math.max(0, Math.floor((Math.min(...v) - 0.02) * 20) / 20), Math.min(1, Math.ceil((Math.max(...v) + 0.01) * 20) / 20)]; };
  const [xl, xh] = range('Ulen', tl), [yl, yh] = range('Uwid', tw), x0 = 36, x1 = W - 8, y0 = 20, y1 = H - 17;   // 위 20 = 범례 한 줄
  const X = (v) => x0 + ((Math.min(xh, Math.max(xl, v)) - xl) / (xh - xl || 1)) * (x1 - x0), Y = (v) => y0 + (1 - (Math.min(yh, Math.max(yl, v)) - yl) / (yh - yl || 1)) * (y1 - y0);
  const pv = (v) => (Number.isFinite(v) ? fmtJudge(v) : '–'), nameOf = (k) => (k === 'verify' ? '검증' : STAGES.find(([q]) => q === k)?.[1] ?? ''), col = (k) => FB_COL[k] ?? '#888';
  // 격자 · 눈금(1D 광분포와 같은 양식). 목표값 눈금 = 빨강 굵게(그림 안 '목표 80%' 글 대신) — 가까운 보통 눈금 글은 뺌
  const ticks = (lo, hi, px, gap) => { const st = niceStep(hi - lo || 0.1, Math.max(2, Math.round(px / gap))), o = []; for (let v = Math.ceil((lo - 1e-9) / st) * st; v <= hi + 1e-9; v += st) o.push(+v.toFixed(4)); return o; };
  const pct = (v) => `${+(v * 100).toFixed(1)}%`, tgX = Number.isFinite(tl) ? X(tl) : NaN, tgY = Number.isFinite(tw) ? Y(tw) : NaN;
  const yT = (v, c = '') => `<text class="od-ax${c}" x="${x0 - 4}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${pct(v)}</text>`, xT = (v, c = '') => `<text class="od-ax${c}" x="${Math.min(X(v), W - 14).toFixed(1)}" y="${y1 + 13}" text-anchor="middle">${pct(v)}</text>`;
  const grid = ticks(yl, yh, y1 - y0, 32).map((v) => `<line class="od-gl h" x1="${x0}" x2="${x1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>${Math.abs(Y(v) - tgY) < 12 ? '' : yT(v)}`).join('')
    + ticks(xl, xh, x1 - x0, 60).map((v) => `<line class="od-gl v" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${y0}" y2="${y1}"/>${Math.abs(X(v) - tgX) < 32 ? '' : xT(v)}`).join('')
    + (Number.isFinite(tw) ? yT(tw, ' od-ax-tg') : '') + (Number.isFinite(tl) ? xT(tl, ' od-ax-tg') : '')
    + `<rect class="od-frame" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`
    + `<text class="od-axt" x="${x0 + 4}" y="${y0 + 12}">↑ 폭<title>세로 = 폭 균일도</title></text><text class="od-axt" x="${x1 - 4}" y="${y1 - 4}" text-anchor="end">길이 →<title>가로 = 길이 균일도</title></text>`;
  // 목표 영역(오른쪽 위)
  const goal = Number.isFinite(tl) && Number.isFinite(tw) ? `<rect class="od-goal" x="${tgX.toFixed(1)}" y="${y0}" width="${Math.max(0, x1 - tgX).toFixed(1)}" height="${Math.max(0, tgY - y0).toFixed(1)}"><title>목표 영역 · 길이 ${fmtTg(tl)} · 폭 ${fmtTg(tw)} 이상</title></rect><line class="od-tg" x1="${tgX.toFixed(1)}" x2="${tgX.toFixed(1)}" y1="${y0}" y2="${tgY.toFixed(1)}"/><line class="od-tg" x1="${tgX.toFixed(1)}" x2="${x1}" y1="${tgY.toFixed(1)}" y2="${tgY.toFixed(1)}"/>` : '';
  // 후보 점 — 동그라미 = 빠른 후보 계산 · 네모 = 정밀 검증(지난 후보 표의 값)
  const dots = seq.map((e, n) => { if (!okE(e)) return ''; const t = `<title>${e.vf ? '검증' : '후보'} ${oi[n] + 1}${Number.isFinite(e.bi) ? ` · 상세 #${e.bi}` : ''} · ${esc(e.label ?? '')} · 길이 ${pv(e.Ulen)} · 폭 ${pv(e.Uwid)}</title>`;
    return e.vf ? `<rect class="od-vf${e.est ? ' est' : ''}" x="${(X(e.Ulen) - 3).toFixed(1)}" y="${(Y(e.Uwid) - 3).toFixed(1)}" width="6" height="6">${t}</rect>` : `<circle class="od-cand" fill="${col(e.k)}" cx="${X(e.Ulen).toFixed(1)}" cy="${Y(e.Uwid).toFixed(1)}" r="2.8">${t}</circle>`; }).join('');
  // 최적화 길 — 시작 → 최고안 갱신 자리(구간 색 = 그 갱신을 만든 항목)
  const nodes = [...(st0 ? [st0] : []), ...ups];
  // 점선 = 빠른 계산으로 찾은 유력 후보를 따라간 길 · 실선 = 정밀 판정(최종)까지(2026-11-25 사용자)
  const seg = (a, e, c, k) => `<line class="od-path ${k}" stroke="${c}" x1="${X(a.Ulen).toFixed(1)}" y1="${Y(a.Uwid).toFixed(1)}" x2="${X(e.Ulen).toFixed(1)}" y2="${Y(e.Uwid).toFixed(1)}"/>`;
  const path = nodes.slice(1).map((e, n) => seg(nodes[n], e, col(e.k), 'q')).join('') + (fOk && nodes.length ? seg(nodes[nodes.length - 1], fin, '#20262f', 'v') : '');
  let upH = '', prev = st0;
  ups.forEach((e, n) => {
    const x = X(e.Ulen), y = Y(e.Uwid);
    upH += `<path class="od-up" fill="${col(e.k)}" d="M${x.toFixed(1)},${(y - 6).toFixed(1)}l4.5,7h-9z"><title>${esc(nameOf(e.k))} · ${esc(e.label ?? '')} · 길이 ${pv(prev?.Ulen)} → ${pv(e.Ulen)} · 폭 ${pv(prev?.Uwid)} → ${pv(e.Uwid)}</title></path>`;
    prev = e;
  });
  // 글 자리 — 점·표시·다른 글과 가장 덜 겹치는 곳(오른쪽·왼쪽 × 가운데·위·아래, 2026-12-15 사용자: 글이 점과 겹쳐 안 보임)
  const pts = [...seq.filter(okE), ...nodes, ...(fOk ? [fin] : [])].map((e) => [X(e.Ulen), Y(e.Uwid)]);
  [...nodes, ...(fOk && nodes.length ? [fin] : [])].slice(1).forEach((e, n) => { for (let q = 1; q < 12; q++) pts.push([X(nodes[n].Ulen) + (X(e.Ulen) - X(nodes[n].Ulen)) * q / 12, Y(nodes[n].Uwid) + (Y(e.Uwid) - Y(nodes[n].Uwid)) * q / 12]); });   // 길 선도 피함
  const boxes = [[x0, y0, x0 + 34, y0 + 16], [x1 - 44, y1 - 15, x1, y1]];
  const label = (e, txt, cls) => {
    const px = X(e.Ulen), py = Y(e.Uwid), w = [...txt].reduce((a, c) => a + (c > '\u00ff' ? 10.5 : c === ' ' || c === '.' ? 3.2 : 6.3), 0); let best = null;
    for (const dy of [4, -10, 18, -22, 32, 46]) for (const right of [true, false]) {
      const lx = right ? px + 9 : px - 9, b = [right ? lx : lx - w, py + dy - 10, right ? lx + w : lx, py + dy + 3], out = b[0] < x0 + 1 || b[2] > x1 - 1 || b[1] < y0 || b[3] > y1;
      const c = (out ? 1000 : 0) + boxes.filter((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]).length * 100 + pts.filter(([x, y]) => x > b[0] - 3 && x < b[2] + 3 && y > b[1] - 3 && y < b[3] + 3).length * 4 + Math.abs(dy - 4) / 10;
      if (!best || c < best.c) best = { c, b, lx, y: py + dy, right };
    }
    boxes.push(best.b); return `<text class="${cls}" x="${best.lx.toFixed(1)}" y="${best.y.toFixed(1)}" text-anchor="${best.right ? 'start' : 'end'}">${txt}</text>`;
  };
  // 항목 배지 — 그 항목 최고안 자리에 번호(아래 상세 검토 표의 ★ 줄과 같은 번호·색). ◆·다른 배지와 겹치면 옆으로 빼고 가는 선
  const taken = fOk ? [[X(fin.Ulen), Y(fin.Uwid)]] : [];
  const badge = STAGES.map(([k]) => {
    const t = S?.tiles?.[k], b = t ? stageBest(t, tl, tw) : null; if (!b || !okE(b) || !bigChg(P, k)) return '';
    const px = X(b.Ulen), py = Y(b.Uwid), free = ([x, y]) => x > x0 + 7 && x < x1 - 6 && y > y0 + 7 && y < y1 - 6 && taken.every(([a, c]) => Math.hypot(a - x, c - y) > 15);
    const at = [[0, 0], [0, 17], [-17, 0], [-13, 13], [0, -17], [17, 0], [-13, -13], [-26, 14], [0, 30], [-30, 0]].map(([a, c]) => [px + a, py + c]).find(free) ?? [px, py];
    taken.push(at); const [bx, by] = at; boxes.push([bx - 8, by - 8, bx + 8, by + 8]);
    return `<g class="od-bdg" data-ev="${k}"><title>${esc(nameOf(k))} 최고안 · ${esc(b.label ?? '')} · 길이 ${pv(b.Ulen)} · 폭 ${pv(b.Uwid)} — 아래 상세 검토의 ★ 줄</title>${bx !== px || by !== py ? `<line stroke="${col(k)}" x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}"/>` : ''}<circle fill="${col(k)}" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="7"/><text x="${bx.toFixed(1)}" y="${(by + 3.8).toFixed(1)}" text-anchor="middle">${STAGES.findIndex(([q]) => q === k) + 1}</text></g>`;
  }).join('');
  const final = fOk ? (() => { const fx = X(fin.Ulen), fy = Y(fin.Uwid), p = (dx, dy) => `${(fx + dx).toFixed(1)},${(fy + dy).toFixed(1)}`; return `<polygon class="od-final" points="${p(0, -7)} ${p(7, 0)} ${p(0, 7)} ${p(-7, 0)}"/>${label(fin, `최종 ${pv(fin.Ulen)} · ${pv(fin.Uwid)}`, 'od-lb od-lb-fin')}`; })() : '';
  const mark = bb && !fOk ? `<circle class="od-cur" stroke="${col(bb.k)}" cx="${X(bb.Ulen).toFixed(1)}" cy="${Y(bb.Uwid).toFixed(1)}" r="10"><title>지금까지 최고 · ${esc(bb.label ?? '')} · 길이 ${pv(bb.Ulen)} · 폭 ${pv(bb.Uwid)}</title></circle>${bb === st0 ? '' : label(bb, '최고', 'od-lb od-lb-fin')}` : '';
  const start = st0 ? `<circle class="od-start" cx="${X(st0.Ulen).toFixed(1)}" cy="${Y(st0.Uwid).toFixed(1)}" r="4.5"/>${label(st0, `시작 ${pv(st0.Ulen)} · ${pv(st0.Uwid)}`, 'od-lb')}` : '';
  // 범례 + 항목별 올린 폭(길이 / 폭) — 그림 위 한 줄. 항목 이름은 마우스(항목 상자·진행 줄과 같은 번호·색)
  const ks = [...new Set(seq.filter(okE).map((e) => e.k))].sort((a, b) => (a === 'verify') - (b === 'verify') || (lastUp[a] ?? 1e9) - (lastUp[b] ?? 1e9));
  const lgOf = (short) => { let lx = x0; const h = ks.filter((k) => !short || k !== 'verify').map((k) => {   // short = 좁은 칸: %p·검증을 빼고 한 줄에
    const d = gain[k], nm = nameOf(k), n = STAGES.findIndex(([q]) => q === k) + 1, t = k === 'verify' ? nm : d ? (short ? `${dp(d[0])}/${dp(d[1])}` : `${dp(d[0])} / ${dp(d[1])}%p`) : '–', c0 = k === 'verify' ? 11 : 17, w = c0 + [...t].reduce((a, c) => a + (c > '\u2100' ? 11 : c === ' ' || c === '.' || c === '/' ? 3.4 : c === '%' ? 9.5 : 6.6), 0) + (short ? 7 : 12);
    const g = `<g><title>${esc(nm)}${d ? ` — 길이 ${dp(d[0])} · 폭 ${dp(d[1])}%p` : k === 'verify' ? ' — 정밀 검증' : ' — 최고를 올리지 못함'}</title>${k === 'verify' ? `<rect class="od-kvf" x="${lx.toFixed(1)}" y="5" width="7" height="7"/>` : `<circle fill="${col(k)}" cx="${(lx + 7).toFixed(1)}" cy="9" r="7"/><text class="od-bn" x="${(lx + 7).toFixed(1)}" y="12.8" text-anchor="middle">${n || ''}</text>`}<text class="${d ? 'od-upl' : 'od-upl od-lg0'}" x="${(lx + c0).toFixed(1)}" y="13">${t}</text></g>`; lx += w; return g; }).join(''); return { h, w: lx }; };
  const lgF = lgOf(false), legend = lgF.w > W ? lgOf(true).h : lgF.h;
  const cutT = Object.entries(T.cut).map(([k, [a, b]]) => ` · ${esc({ position: '위치/개수', shape: '형상', milky: 'Milky' }[k] ?? k)} ${b}개 중 ${a}개 표시`).join('');   // 줄여 보인 인자(점 수를 인자끼리 비슷하게)
  return `<div class="od-sim2 one"><svg class="od-sim od-xy" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><title>시험한 후보 ${N}개 (가로 = 길이 균일도 · 세로 = 폭 균일도 · 오른쪽 위로 갈수록 좋음)${cutT}</title>${goal}${grid}${dots}${path}${upH}${badge}${mark}${final}${start}${legend}</svg></div>`;
}
// 최적화 타일 전후 사양표(순수) — b0 = 실행 전 사양(factorNow), best = 그 항목 최고 후보 { label, Ulen, Uwid }. 바뀐 칸 강조 · 목표 통과 ✓/✕
const SPEC_NOW = { milky: (b) => (Number.isFinite(b.milky) ? `Milky ${fmtMilky(b.milky)}` : '–'), position: (b) => b.leds ?? '–', shape: (b) => b.shape ?? '원래 형상', housing: (b) => b.housing ?? '–' };
export function beforeAfterHtml(k, b0, best, tl, tw, n = 0) {
  if (!best) return '<div class="mut od-tx">쓸 수 있는 후보 없음</div>';
  const pass = (v, t) => (Number.isFinite(v) && Number.isFinite(t) ? (v + 1e-9 >= t ? ' <b class="od-ok">✓</b>' : ' <b class="od-bad">✕</b>') : '');
  const row = (name, a, b, extra = '') => `<tr><th>${name}</th><td>${a}</td><td class="${a !== b ? 'chg' : ''}">${b}${extra}</td></tr>`;
  return `<table class="od-ba"><tr><th></th><th>전</th><th>후</th></tr>
    ${row('사양', esc(SPEC_NOW[k]?.(b0) ?? '–'), esc(best.label))}
    ${row('길이 균일도', fmtJudge(b0.Ulen), fmtJudge(best.Ulen), pass(best.Ulen, tl))}
    ${row('폭 균일도', fmtJudge(b0.Uwid), fmtJudge(best.Uwid), pass(best.Uwid, tw))}</table><div class="mut od-tx" title="적용은 위 [적용]">후보 ${n}개 중 최고</div>`;
}
// 후보 결과 받기(순수) — 항목 단계 = 그 항목 칸 + 그래프 순서. 정밀 검증(최종안·대안, 지난 후보 표의 값) = 그래프 순서에만(vf, 2026-11-13 — 전에는 마지막 값만 남겨 그래프에 안 보였음)
export function pushEvals(S, stage, list) {
  const k = tileOf(stage), now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (!k) { S.verify = list[list.length - 1] ?? S.verify; for (const e of list) S.seq.push({ ...e, k: 'verify', vf: true }); return; }
  const t = S.tiles[k], bi = (t.nb = (t.nb ?? 0) + 1); list = list.map((e) => ({ ...e, bi })); t.evals.push(...list);   // bi = 같이 받은 묶음(항목 상세 표 한 줄)
  for (const e of list) { const q = { ...e, k }; S.seq.push(q); if (q.ok !== false && !q.est && Number.isFinite(q.Ulen) && (!S.bestE || scoreOf(q, S.tgLen, S.tgWid) > scoreOf(S.bestE, S.tgLen, S.tgWid))) { S.bestE = q; S.log?.push({ sec: (now - (S.t0 ?? now)) / 1000, k, label: q.label, Ulen: q.Ulen, Uwid: q.Uwid }); } }
  if (t.status === 'off' || t.status === 'wait') t.status = 'run';
}
// 오른쪽 모니터(순수, 2026-10-30) — 진행 줄(계산 순서 · 고정/완료/진행/대기) · 지표 3개(지금까지 최고, 시작 대비) · 그래프 자리(.od-plot) · 기록(최고 갱신만)
// S = createOptDash 상태, sec = 걸린 초. 그래프는 자리 크기로 factorChartSvg 가 나중에 그림
// 범례 줄 → 그래프 툴팁(2026-11-24 사용자: 단순하게)
export const chartHtml = () => '<div class="od-plot" title="가로 = 길이 균일도 · 세로 = 폭 균일도 — 오른쪽 위로 갈수록 좋음 · 연한 초록 = 목표 영역 · 점 = 시험한 후보(대략값, 색 = 항목) · 네모 = 정밀 검증 · 굵은 선 = 최적화 길(시작 → 최고안이 바뀐 자리) · ▲ = 최고 갱신 · 큰 동그라미 = 지금까지 최고 · 번호 배지 = 1%p 이상 바꾼 항목의 최고안(아래 상세 검토의 같은 번호) · 위 숫자 = 그 항목이 올린 폭(길이 / 폭) · 배지를 누르면 아래 표를 펼침 · ◆ = 최종 판정(확정값) · 회색 점 = 시작"></div>';
// chart = false → 그래프는 따로(창 왼쪽 아래 칸, createOptDash h.chart)
// 중지 후 — 끝난 항목까지 반영한 안을 최종 판정만 해 볼 수 있게(2026-11-12 평가 9). 판정은 정밀 계산 그대로, 적용은 결과 카드 [적용]
const DONE_NAME = { leds: 'LED 배치', height: 'LED 높이', housing: '케이스 면', shape: '형상', milky: 'Milky' };   // ① 위치 = LED 배치 + 높이 — 끝난 것만 정확히
const partialHtml = (P) => {
  const names = (P?.done ?? []).map((k) => DONE_NAME[k]).filter(Boolean);
  return names.length ? `<p><button type="button" class="od-partial" data-adpartial title="끝난 항목의 결과만 넣은 안을 최종 화질로 판정합니다 — 끝나지 않은 항목은 지금 값 그대로 · [적용]을 눌러야 설계에 반영">끝난 항목(${names.join(' · ')})까지 반영한 안 정밀 판정</button> <span class="mut">몇 분 걸림</span></p>` : '';
};
export const monitorHtml = (S, sec = 0, o = {}) => monitorParts(S, sec, o).main;
// 본문(main)과 균일도 카드(kpi) — 그래프를 따로 그리면(chart = false) 균일도는 그 그래프 칸 아래로(2026-11-13 사용자)
export function monitorParts(S, sec = 0, { chart = true } = {}) {
  const tl = S.tgLen, tw = S.tgWid, ok = (e) => !e.vf && e.ok !== false && Number.isFinite(e.Ulen);   // 정밀 검증 점(vf)은 그래프에만 — 지표는 후보에서
  let best = null; for (const e of S.seq ?? []) if (ok(e) && (!best || scoreOf(e, tl, tw) > scoreOf(best, tl, tw))) best = e;
  const busy = S.ended == null && !S.stopped, fin0 = S.final;
  // 첫 줄은 단계와 시간, 둘째 줄은 길이 / 폭 또는 계산 상태.
  const step = (cls, name, phase, status, value, note = null) => {   // note = stageTip(시작보다 낮은 ① 값 설명, 2026-12-24)
    const uv = Number.isFinite(value?.Ulen)
      ? `${value.est ? '≈' : ''}${fmtJudge(value.Ulen)} / ${Number.isFinite(value.Uwid) ? fmtJudge(value.Uwid) : '–'}${note?.low ? ' <small class="om-pre" title="' + esc(note.tip) + '">Milky 전</small>' : ''}` : '';
    const label = cls === 'done' ? '✓' : uv ? status : '';
    return `<div class="om-st om-${cls}"><div class="om-caption"><b>${name}</b><span>${label}${phase ? tm(phase) : ''}</span></div><span class="om-sv" title="${uv ? '길이 / 폭 균일도' : status}">${uv || status || '–'}</span></div>`;
  };
  const curDone = !busy || S.seq?.length || S.refFrac != null || S.cur || S.verFrac != null;   // 다음 단계로 넘어갔으면 완료(기준 Milky 찾기는 후보 수에 안 들어감)
  const tm = (p) => { const ms = (S.tm?.[p] ?? 0) + (S.ph === p && busy ? Math.max(0, S.t0 + sec * 1000 - S.phT) : 0); return ms >= 500 ? ` <i class="om-tm" title="이 단계에 걸린 시간">${fmtMs(ms)}</i>` : ''; };   // 단계별 걸린 시간(분:초)
  const steps = [step(curDone ? 'done' : 'run', '현재안', 'current', curDone ? '완료' : fmtProg((S.curFrac ?? 0) * 100)+'%', S.before)];
  if (S.refFrac != null) steps.push(S.cur || !busy ? step('done', '기준 Milky', 'ref', '완료') : step('run', '기준 Milky', 'ref', fmtProg(S.refFrac*100)+'%'));
  for (const [k, name] of STAGES) {
    const t = S.tiles[k];
    if (S.locked?.[k] && t.status === 'off') steps.push(step('lock', name, null, '고정 ✓'));
    else if (t.status === 'run') steps.push(step('run', name, k, fmtProg(t.frac * 100)+'%', stageBest(t, tl, tw), stageTip(k, stageBest(t, tl, tw), S.before, tl, tw)));
    else if (t.status === 'done') steps.push(step('done', name, k, '완료', stageBest(t, tl, tw), stageTip(k, stageBest(t, tl, tw), S.before, tl, tw)));
    else if (t.status === 'wait') steps.push(step('wait', name, null, '대기'));
    else if (t.status === 'stop') steps.push(step('wait', name, k, S.failed ? '실패' : '중지됨'));
  }
  steps.push(S.ended != null ? step('done', '검증', 'verify', '완료', fin0) : busy && S.verFrac != null ? step('run', '검증', 'verify', S.verifyTrace ? S.verifyTrace.run + '차 ' + Math.min(99, Math.floor(S.verifyTrace.f * 100)) + '%' : fmtProg(S.verFrac*100)+'%') : step('wait', '검증', null, '대기'));
  const b0 = S.before ?? {};
  // 방금 시험한 후보(작은 글씨) — 큰 숫자는 시작값 포함 '지금까지 최고'라 흔들리지 않음(2026-11-12 평가)
  const lastE = busy ? [...(S.seq ?? [])].reverse().find(ok) : null;
  // 균일도 = 그래프 제목 오른쪽 한 줄(2026-11-17 사용자: 카드 3개 대신) — 시작·방금 후보는 마우스(title)
  const kpi = (label, tg, v, v0, vLast, est = false, cls = '') => {   // cls = 그래프 색(om-u1 길이 파랑 · om-u2 폭 주황) · est = 후보에서 고른 대략값(≈)
    const pass = Number.isFinite(v) && Number.isFinite(tg) ? (v + 1e-9 >= tg ? 'ok' : 'bad') : '';
    const d = Number.isFinite(v) && Number.isFinite(v0) ? v - v0 : NaN;
    const tip = `${label}${Number.isFinite(tg) ? ` · 목표 ${fmtTg(tg)}` : ''} · 시작 ${fmtJudge(v0)}${Number.isFinite(d) && Math.abs(d) >= 0.0005 ? ` → ${d > 0 ? '▲' : '▼'}${fmtDp(Math.abs(d)).slice(1)}` : ''}${Number.isFinite(vLast) ? ` · 방금 후보 ${fmtJudge(vLast)}` : ''}`;
    return `<span class="om-uv" title="${esc(tip)}">${label.replace(' 균일도', '')} <b class="om-v ${cls} ${pass}">${est ? '≈' : ''}${fmtJudge(v)}</b>${Number.isFinite(tg) ? `<i class="om-tg">/${fmtTg(tg)}</i>` : ''}</span>`;
  };
  const better = best && (!Number.isFinite(b0.Ulen) || scoreOf(best, tl, tw) > scoreOf(b0, tl, tw)) ? best : null;   // 시작보다 나은 후보만 '최고'
  // 광 효율 — 끝나면 확정값, 도는 동안 = 지금까지 최고안의 대략값(≈, 2026-11-12 평가 4: 끝나야 7%p 떨어진 걸 알았음)
  const effE = S.effBest, effR = !Number.isFinite(effE) && busy ? better?.eff : NaN, effB = Number.isFinite(effE) ? effE : effR, eff0 = b0.eff, pc = (v) => `${(v * 100).toFixed(1)}%`;
  const effD = Number.isFinite(effB) && Number.isFinite(eff0) && Math.abs(effB - eff0) >= 0.0005 ? ` → ${effB > eff0 ? '▲' : '▼'}${fmtDp(Math.abs(effB - eff0)).slice(1)}` : '';
  const effK = `<span class="om-ue" title="광 효율${Number.isFinite(effB) && Number.isFinite(eff0) ? ` · 시작 ${pc(eff0)}${effD}` : Number.isFinite(eff0) ? ' · 시작값(후보가 나오면 대략값)' : ''}">효율 ${Number.isFinite(effB) ? `${Number.isFinite(effR) ? '≈' : ''}${pc(effB)}` : Number.isFinite(eff0) ? pc(eff0) : '–'}</span>`;
  const mmss = (t) => `${String((t / 60) | 0).padStart(2, '0')}:${String(t % 60 | 0).padStart(2, '0')}`;
  const nC = seqCounts(S.seq), nTip = `탐색 후보 ${nC.n}개${nC.failed ? ` · 계산 실패 ${nC.failed}` : ''}${nC.est ? ` · 어림값 ${nC.est}` : ''}${nC.verified ? ` · 정밀 검증 ${nC.verified}회` : ''}`;
  const fin = S.final, cur = fin ?? better, J = fin ? judgeStats(fin, { targetLen: tl, targetWid: tw }) : {}, uTxt = (l, v, t, j) => `${l} <b>${fmtJudge(v)}</b>${Number.isFinite(v) && Number.isFinite(t) ? ` (목표 ${fmtTg(t)} ${j === 'near' ? '<span class="od-near">근처</span>' : v + 1e-9 >= t ? '<span class="od-ok">통과</span>' : '<span class="od-bad">미달</span>'})` : ''}`;
  const uLine = cur ? `${uTxt('길이 균일도', cur.Ulen, tl, J.len)}, ${uTxt('폭 균일도', cur.Uwid, tw, J.wid)}` : '';
  const doing = S.note || (S.cur ? S.tiles[S.cur].text : '') || '준비하는 중';
  // 판정은 한 줄만 — 값은 아래 지표 카드에(같은 값을 여러 곳에 쓰지 않음, 2026-11-08)
  const say = busy ? `<p><b>지금</b> ${esc(doing)}</p>`
    : S.failed ? `<p><b>계산이 끝나지 못했습니다.</b> ${esc(S.failed)} — 찾던 안은 설계에 반영되지 않았습니다. 다시 시작해 보세요. <button type="button" class="od-toset" data-adset title="항목을 다시 고르고 새로 최적화">⚙ 설정 바꾸기</button></p>`
    : S.stopped ? `<p><b>중지했습니다.</b> 찾던 안은 설계에 반영되지 않았습니다. <button type="button" class="od-toset" data-adset title="항목을 다시 고르고 새로 최적화">⚙ 설정 바꾸기</button></p>${partialHtml(S.partial)}`
    : '';
  const pct = fmtProg(S.ended != null ? 100 : Math.max(0, Math.min(1, S.overall ?? 0)) * 100);
  const est = busy && !fin0 && !!cur, kt = busy && !fin0 ? ' title="큰 숫자 = 지금까지 최고(빠른 계산 대략값 · 길이·폭 중 목표에 더 모자란 쪽 기준) — 끝나면 정밀 재계산 값으로 조금 바뀔 수 있음"' : '';
  // 균일도 = 그래프 아래(그래프를 읽고 바로 값 확인, 2026-11-13 사용자)
  const kpiH = `<div class="om-ct"><b>진행</b><span class="mut om-candidate">${fin0 ? '검증 결과' : better ? '탐색 최고 ≈ ' + esc(better.label ?? '') : '시작값'}</span><span class="om-uh"${kt}>${kpi('길이 균일도', tl, cur?.Ulen ?? b0.Ulen, b0.Ulen, lastE?.Ulen, est, 'om-u1')}<i class="om-sl">/</i>${kpi('폭 균일도', tw, cur?.Uwid ?? b0.Uwid, b0.Uwid, lastE?.Uwid, est, 'om-u2')}${effK}</span></div>`;
  return { main: `<div class="od-pct om-pct"><b>${pct}%</b><div class="od-bar od-bar-big" role="progressbar" aria-label="기구 최적화 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><span class="mut od-simst"${S.symNote ? ` title="${esc(S.symNote)}"` : ''}>${busy ? `${S.pauseAt ? '일시정지' : '진행'} ${mmss(sec)}` : S.failed ? '실패' : S.stopped ? '중지됨' : `끝남 ${mmss((S.endSec ?? sec))}`} · <span title="${nC.n ? nTip : '위치별 계산은 후보 설계 수에서 제외'}">${nC.n ? `탐색 후보 ${nC.n}개` : '설계안 검토 중'}</span>${busy && S.dev ? ` · ${esc(S.dev)}` : ''}</span></div>
    <div class="om-steps">${steps.join('<i class="om-ar">→</i>')}</div>
    <div class="om-say">${say}</div>
    ${chart ? kpiH + chartHtml() : ''}`, kpi: chart ? '' : kpiH };
}
// 최적화 현황 표(순수, 2026-11-03) — 항목 × (상태 · 시험 후보 · 그 항목 최고 길이·폭 · 최고안). 마지막 줄 = 최종 판정(최종 화질)
export function optMatrixHtml(S) {
  // est = 배치 Solver 추정(단일 LED 지도 합성, 실제 계산 아님 — 실제보다 크게 나올 수 있음): 흐리게 ≈ 로(2026-11-07)
  const tl = S.tgLen, tw = S.tgWid, cell = (v, t, est) => (!Number.isFinite(v) ? '<span class="mut">–</span>' : est ? `<span class="mut" title="배치 추정값 — 실제 계산 아님">≈${fmtJudge(v)}</span>` : `<b class="${Number.isFinite(t) ? (v + 1e-9 >= t ? 'od-ok' : 'od-bad') : ''}">${fmtJudge(v)}</b>`);
  const row = (name, st, n, e, cls = '') => `<tr class="${cls}"><th>${name}</th><td>${st}</td><td>${n}</td><td>${cell(e?.Ulen, tl, e?.est)}</td><td>${cell(e?.Uwid, tw, e?.est)}</td><td class="om-mx-l">${esc(e?.label ?? '')}${e?.est ? ' <span class="mut">(추정)</span>' : ''}</td></tr>`;
  const rows = STAGES.flatMap(([k, name]) => {
    const t = S.tiles[k], locked = S.locked?.[k] && t.status === 'off';
    if (t.status === 'off' && !locked) return [];
    const st = locked ? '고정' : t.status === 'run' ? `진행 ${fmtProg(t.frac * 100)}%` : t.status === 'done' ? '완료' : '대기';
    const e = stageBest(t, tl, tw);
    return [row(name, st, t.evals.length || '–', e)];
  });
  const stF = S.final ? '완료' : S.stopped ? '중지' : '대기';
  return `<div class="om-mx" title="항목 줄 = 가장 좋았던 후보 하나의 값(적은 광선으로 빠르게 비교해 낮게 나옴) · 최종 판정 = 고른 안을 많은 광선으로 다시 잰 확정값"><table class="om-mx-t"><tr><th>항목</th><th>상태</th><th>시험 후보</th><th>길이</th><th>폭</th><th>최고안</th></tr>${rows.join('')}${row('최종 판정', stF, '–', S.final, 'om-mx-f')}</table></div>`;
}
// 후보 이름 → [항목, 치수](순수, 2026-11-21) — 끝의 숫자(+단위)가 치수. 여러 치수가 섞인 이름(형상 '두께 … · 포켓 …')·숫자 없는 이름은 null
export function splitLabel(label) {
  const m = /^(.*\S)\s+([+\-−±]?\d+(?:\.\d+)?(?:\s*(?:mm|°|%))?)$/.exec(String(label ?? ''));
  return m && !/·/.test(label) ? [m[1], m[2]] : null;
}
// 항목 상세 표(순수, 2026-11-21 사용자: 표로 — 검토한 항목·치수 확인) — 후보 한 줄씩: 묶음 # · 항목 · 치수 · 길이 · 폭 (· 효율).
// 묶음(같이 시험한 후보 bi) 안은 좋은 순, 묶음 최고 = 굵게, 단계 최고 = ★. 묶음이 크면 좋은 순 maxShow 줄 + 외 N개
export function itemTableHtml(t, tl, tw, maxShow = 5, k = '', only = null) {   // only = 이 후보만(기준 줄 없이, 묶음 번호는 그대로) · k = 그래프에 배지가 있는 항목 — ★ 줄에 같은 배지
  const ev = (t?.evals ?? []).filter((e) => e.ok !== false && Number.isFinite(e.Ulen));
  if (!ev.length) return '';
  const groups = new Map(); for (const e of ev) { const g = e.bi ?? 0; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
  const best = stageBest(t, tl, tw), cls = (v, tg) => (Number.isFinite(v) && Number.isFinite(tg) ? (v + 1e-9 >= tg ? 'od-ok' : 'od-bad') : '');
  const hasEff = ev.some((e) => Number.isFinite(e.eff)), nCol = hasEff ? 6 : 5;
  const val = (e, v, tg) => (Number.isFinite(v) ? (e.est ? `<span class="mut" title="배치 추정값 — 실제 계산 아님">≈${fmtJudge(v)}</span>` : `<b class="${cls(v, tg)}">${fmtJudge(v)}</b>`) : '<span class="mut">–</span>');
  let prevBase = null;   // 기준 줄 = 묶음 첫 줄 위, 앞 묶음과 다를 때만(2026-11-21 사용자)
  const rows = [...groups.values()].flatMap((g0, n) => {
    const g = only ? g0.filter((e) => only.has(e)) : g0; if (!g.length) return [];
    const sorted = [...g].sort((a, b) => scoreOf(b, tl, tw) - scoreOf(a, tl, tw)), shown = sorted.slice(0, maxShow), more = sorted.length - shown.length;
    const out = shown.map((e, j) => {
      const star = e === best, sp = splitLabel(e.label), nm = sp ? `<td>${esc(sp[0])}</td><td>${esc(sp[1])}</td>` : `<td colspan="2">${esc(e.label)}</td>`;
      return `<tr class="fb-tr${j === 0 ? ' fb-tr-top fb-tr-g' : ''}${star ? ' fb-tr-best' : ''}"${k && star ? ` data-ev="${k}"` : ''}>${j === 0 ? `<td class="fb-n" rowspan="${shown.length + (more > 0 ? 1 : 0)}">${n + 1}</td>` : ''}${nm.replace('<td', `<td title="${esc(e.label)}"`)}<td class="fb-v">${star ? `${k ? bdg(k) : ''}★ ` : ''}${val(e, e.Ulen, tl)}</td><td class="fb-v">${val(e, e.Uwid, tw)}</td>${hasEff ? `<td class="fb-v lum-only">${Number.isFinite(e.eff) ? `${(e.eff * 100).toFixed(1)}%` : '–'}</td>` : ''}</tr>`;
    });
    const base = g.find((e) => e.base)?.base ?? null;
    if (!only && base && base !== prevBase) out.unshift(`<tr class="fb-base"><td colspan="${nCol}" class="mut">기준: ${esc(base)}</td></tr>`);
    if (base) prevBase = base;
    if (more > 0) out.push(`<tr class="fb-more-r"><td colspan="${nCol - 1}" class="mut">외 ${more}개(더 낮음)</td></tr>`);
    return out;
  });
  return `<table class="fb-tbl"><tr><th>#</th><th>항목</th><th>치수</th><th>길이</th><th>폭</th>${hasEff ? '<th class="lum-only">효율</th>' : ''}</tr>${rows.join('')}</table>`;
}
// 의미 있는 후보만(순수, 2026-12-15 사용자) — 묶음 최고 중 그때까지의 최고보다 1%p 이상 좋아진 것과 단계 최고(★). ★ 과 1%p 안쪽 차이인 바로 앞 줄은 뺌
export function keyEvals(t, tl, tw, min = 0.01) {
  const best = stageBest(t, tl, tw), ok = (t?.evals ?? []).filter((e) => e.ok !== false && Number.isFinite(e.Ulen)), real = ok.some((e) => !e.est), g = new Map(), out = [];
  if (!best) return [];
  for (const e of ok) if (!real || !e.est) { const b = g.get(e.bi ?? 0); if (!b || scoreOf(e, tl, tw) > scoreOf(b, tl, tw)) g.set(e.bi ?? 0, e); }
  for (const e of g.values()) { if (e === best) break; if (!out.length || scoreOf(e, tl, tw) >= scoreOf(out.at(-1), tl, tw) + min - 1e-9) out.push(e); }
  while (out.length > 1 && scoreOf(best, tl, tw) < scoreOf(out.at(-1), tl, tw) + min - 1e-9) out.pop();
  return [...out, best];
}
// 상세 검토 = 의미 있는 후보 표 + 나머지(접어 둠, 전체 표)
export function keyTableHtml(t, tl, tw, name, k = '') {
  const K = keyEvals(t, tl, tw), n = (t?.evals ?? []).filter((e) => e.ok !== false && Number.isFinite(e.Ulen)).length - K.length;
  if (!K.length) return itemTableHtml(t, tl, tw, 5, k);
  return itemTableHtml(t, tl, tw, 5, k, new Set(K)) + (n > 0 ? `<details class="fb-all" data-keep="all-${name}"><summary title="시험한 후보 전체 — 위 표는 1%p 이상 좋아진 후보와 ★ 만">외 ${n}개 후보</summary>${itemTableHtml(t, tl, tw)}</details>` : '');
}
// 단계 최고 후보 — 실제 계산값이 있으면 그것 중 최고(배치 추정은 빼고)
function stageBest(t, tl, tw) {
  const ev = t?.evals ?? [], real = ev.some((q) => q.ok !== false && !q.est);
  let e = null; for (const q of ev) if (q.ok !== false && (!real || !q.est) && (!e || scoreOf(q, tl, tw) > scoreOf(e, tl, tw))) e = q;
  return e;
}
// 지난 최적화 후보 표(순수, 2026-11-07) — 균일도 순(목표 대비 여유가 큰 순, 같으면 효율). 값 = 최종 판정과 같은 정밀 재계산. [적용] = data-hpick(원래 번호)
export function histTableHtml(list, tl, tw, busy, { pick = 'h', max = 0 } = {}) {
  if (!list?.length) return '';
  // 순위 = 표시값(내림) 기준 — 노이즈 수준 차이(0.418 vs 0.412)로 화면상 같은 값의 순서가 뒤집히지 않게. 같으면 두 균일도 합 → 효율
  const fl = (v) => (Number.isFinite(v) ? Math.floor(v * 100 + 1e-9) / 100 : NaN);
  const mg = (e) => Math.min(Number.isFinite(tl) ? fl(e.Ulen) - tl : Infinity, Number.isFinite(tw) && e.Uwid != null ? fl(e.Uwid) - tw : Infinity), sum = (e) => (fl(e.Ulen) || 0) + (fl(e.Uwid) || 0);
  const cell = (v, t, q) => (Number.isFinite(v) ? q ? `<span class="mut" title="빠른 검토 값 — 정밀 재계산 전(실제보다 낮게 나오기 쉬움)">≈${fmtJudge(v)}</span>` : `<b class="${Number.isFinite(t) ? (v + 1e-9 >= t ? 'od-ok' : 'od-bad') : ''}">${fmtJudge(v)}</b>` : '–');
  // 빠른 검토 후보(2026-11-15): 목표 달성 가능성(유력 75% 이상 · 가능성 있음 30% 이상) · 오차. 오차가 ±2.5%p 보다 크면(60초 한도에 걸림) '참고용'
  const QN = { likely: '유력', maybe: '가능성 있음', ref: '참고용' }, qg = (e) => chanceGrade(e.chance, e.se ?? 0);
  const qTag = (e) => (e.quick ? ` <span class="om-q om-q-${qg(e)}" title="빠른 검토 값${e.se > 0 ? ` · 오차 ±${(e.se * 100).toFixed(1)}%p` : ''}${qg(e) === 'ref' ? ' — 오차가 커서(±2.5%p 초과) 참고용' : ''} — 적용한 뒤 계산하면 정밀 값이 나옴">${QN[qg(e)] ?? ''} ${fmtChance(e.chance)}${e.se > 0 ? ` · ±${(e.se * 100).toFixed(1)}%p` : ''}</span>` : '');
  const rows = list.map((e, i) => ({ e, i })).sort((a, b) => mg(b.e) - mg(a.e) || sum(b.e) - sum(a.e) || (b.e.eff || 0) - (a.e.eff || 0)).slice(0, max > 0 ? max : undefined).map(({ e, i }, n) =>
    `<tr${e.applied ? ' class="om-h-on"' : ''}><td>${n + 1}</td><td class="om-mx-l" title="${esc(e.label)}">${esc(e.label)}${e.kind === 'final' ? '' : ' <span class="mut">(대안)</span>'}${qTag(e)}</td><td>${cell(e.Ulen, tl, e.quick)}</td><td>${cell(e.Uwid, tw, e.quick)}</td><td class="lum-only">${Number.isFinite(e.eff) ? `${(e.eff * 100).toFixed(1)}%` : '–'}</td><td class="mut">${esc(e.at ?? '')}</td>`
    + `<td><button type="button" ${pick === 'ad' ? `data-ad="hpick" data-v="${i}"` : `data-hpick="${i}"`}${busy ? ' disabled title="최적화가 끝난 뒤 고르세요"' : e.applied ? ' disabled title="지금 설계에 적용된 안"' : ''}>${e.applied ? '적용됨' : '적용'}</button></td></tr>`);
  if (pick === 'ad') return `<div class="om-hist-sc rs-histt"><table class="om-mx-t"><colgroup><col style="width:26px"><col><col style="width:58px"><col style="width:58px"><col class="lum-only" style="width:52px"><col style="width:48px"><col style="width:58px"></colgroup><tr><th>#</th><th>사양</th><th>길이</th><th>폭</th><th class="lum-only">효율</th><th>시각</th><th></th></tr>${rows.join('')}</table></div>`;   // 결과 화면 안(머리는 결과 화면이 씀)
  return `<div class="om-mx om-hist"><div class="om-lh" title="값 = 정밀 재계산(≈ = 빠른 검토 값) · 원하는 사양을 골라 [적용]"><b>지난 후보</b> <span class="mut">균일도 순 · ${list.length}개</span></div><div class="om-hist-sc"><table class="om-mx-t"><tr><th>#</th><th>사양</th><th>길이</th><th>폭</th><th class="lum-only">효율</th><th>시각</th><th></th></tr>${rows.join('')}</table></div></div>`;
}
// 후보의 점수(목표 대비 여유 — 둘 다 있으면 작은 쪽)
// 단계 칸 설명(순수, 2026-12-24 기구 검토 4) — ① 위치/개수 값은 Milky 를 바꾸기 전이라 시작보다 낮게 나올 수 있음(LED 가 늘면 다음 단계에서 Milky 를 다시 맞춤). 값은 그대로, 표시·툴팁만
export function stageTip(k, best, before, tl, tw) {
  if (k !== 'position' || !best || !before || !Number.isFinite(best.Ulen) || !Number.isFinite(before.Ulen)) return { low: false, tip: '' };
  const sum = (e) => e.Ulen + (Number.isFinite(e.Uwid) ? e.Uwid : 0), sb = scoreOf(best, tl, tw), s0 = scoreOf({ Ulen: before.Ulen, Uwid: before.Uwid }, tl, tw);
  const low = sb < s0 - 1e-9 || (sb <= s0 + 1e-9 && sum(best) < sum(before) - 1e-9);   // 목표 대비 여유가 같으면 두 균일도 합으로
  return { low, tip: low ? `이 단계 안${best.label ? ` ${best.label}` : ''} — Milky 를 바꾸기 전 값이라 시작보다 낮을 수 있음 · LED 배치는 다음 단계(Milky)와 함께 효과가 남 · 최종 결과는 검증 값` : '' };
}
const scoreOf = (e, tl, tw) =>(e.ok === false || !Number.isFinite(e.Ulen) ? -Infinity : Math.min(e.Ulen - tl, Number.isFinite(e.Uwid) && Number.isFinite(tw) ? e.Uwid - tw : Infinity));

// 다시 그려도 펼친 상세(details[data-keep])는 펼친 채로
export function keepOpen(node) {
  const open = new Set([...node.querySelectorAll('details[data-keep]')].filter((d) => d.open).map((d) => d.dataset.keep));
  return () => node.querySelectorAll('details[data-keep]').forEach((d) => { if (open.has(d.dataset.keep)) d.open = true; });
}
// h = { config(k) → { on, html }(타일 머리의 켜기 스위치·설정), onSel(key, value) } — 실행 전·후에는 타일에서 항목을 고르고, 실행 중에는 진행을 봄
export function createOptDash(el, h = {}) {
  let S = null, raf = 0;
  const sig = claimEl(el), ros = [];   // 다시 열면(mount 재호출) 옛 것은 멈춤 — 새 것과 번갈아 그래프를 비우고 채워 깜빡였음(2026-11-25)
  sig.addEventListener('abort', () => { for (const r of ros) r.disconnect(); clearTimeout(raf); });
  const onChange = (e) => { const x = e.target.closest('[data-ad]'); if (!x || !h.onSel) return; const k = x.dataset.ad; h.onSel(k, x.type === 'checkbox' ? x.checked : x.tagName === 'SELECT' ? +x.value : x.value === '' ? NaN : +x.value); };
  el.addEventListener('change', onChange, { signal: sig }); h.board?.addEventListener('change', onChange, { signal: sig });
  h.board?.addEventListener('click', (e) => { const b = e.target.closest('[data-adunlock]'); if (b) h.onUnlock?.(b.dataset.adunlock); }, { signal: sig });   // 🔒 고정 → [다시 최적화]   // 켜기·설정 = 설계 인자 현황 줄
  const blank = () => Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', frac: 0, text: '', evals: [] }]));
  function reset({ stages = {}, tgLen, tgWid, locked = {}, done = [] } = {}) {   // done = 중지 때 끝난 항목(그 안만 정밀 판정할 때 '완료'로)
    S = { tiles: blank(), tgLen, tgWid, t0: performance.now(), cur: null, note: '', seq: [], log: [], locked, before: h.now?.() ?? {} };   // before = 실행 전 사양(타일 전후 비교) · locked = 고정 항목(진행 줄 표시)
    for (const [k] of STAGES) S.tiles[k].status = done.includes(k) ? 'done' : stages[k] ? 'wait' : 'off';
    for (const k of done) if (S.tiles[k]) S.tiles[k].frac = 1;
    draw();
  }
  // 보완 실행 — 새로 켠 항목을 '대기' 로(기존 결과는 남김)
  function addStages(stages, note = '') { if (!S) return; for (const [k] of STAGES) if (stages[k] && S.tiles[k].status === 'off') S.tiles[k].status = 'wait'; S.note = note; draw(); }
  function progress(stage, frac, text, overall, trace = null) {
    if (!S) return;
    S.verifyTrace = stage === 'verify' ? trace : null;
    applyProgress(S, stage, frac, text, overall);
    draw();
  }
  function evals(stage, list) { if (!S) return; pushEvals(S, stage, list); draw(); }
  function finish(ok, text = '', effBest = NaN, final = null, selected = null) { if (!S) return; S.selected = selected; S.effBest = effBest; S.final = final; closePhase(S, performance.now()); S.endSec = (performance.now() - S.t0) / 1000; for (const [k] of STAGES) if (S.tiles[k].status === 'run') { S.tiles[k].status = 'done'; S.tiles[k].frac = 1; } S.note = text; S.ended = ok; draw(); }
  function draw() { if (raf || sig.aborted) return; raf = setTimeout(() => { raf = 0; if (!sig.aborted) { render(); renderBoard(); } }, 40); }   // setTimeout: 화면이 숨겨져도(다른 탭) 갱신 — rAF 는 멈춤
  // 높이 조절 손잡이(.m3-fac-split)는 남기고 내용만 바꿈
  function renderBoard() { if (!h.board) return; let c = h.board.querySelector('.fb-body'); if (!c) { c = document.createElement('div'); c.className = 'fb-body'; h.board.appendChild(c); } const nw = h.now?.() ?? {}; { const html = factorBoardHtml(S, nw, h.config, h.result); if (c._html !== html) { const op = keepOpen(c); c.innerHTML = html; c._html = html; op(); } } }   // 같으면 그대로(깜빡임·체크 클릭 사라짐 방지)
  if (h.board && typeof ResizeObserver !== 'undefined') { let w0 = 0, h0 = 0; const ro = new ResizeObserver(() => { const b = h.board; if (b.clientWidth === w0 && b.clientHeight === h0) return; w0 = b.clientWidth; h0 = b.clientHeight; renderBoard(); }); ro.observe(h.board); ros.push(ro); }   // 칸 크기가 바뀌면 그래프를 그 크기로 다시
  // 오른쪽 모니터 — 진행 줄 · 지표 · 그래프(자리 크기로) · 기록. 끝나도 그대로 남김(결과 카드는 위 #m3-auto)
  // 지난 후보 표(2026-11-07) — 실행 결과 아래에 늘 붙임(실행 전에도 지난 후보가 있으면)
  const histHtml = () => { const H = h.history?.(); return H?.list?.length ? histTableHtml(H.list, H.tgLen, H.tgWid, H.busy) : ''; };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-hpick]'); if (b && !b.disabled) h.onPick?.(+b.dataset.hpick); if (e.target.closest('[data-adpartial]')) h.onPartial?.(); if (e.target.closest('[data-adset]')) h.onSet?.(); }, { signal: sig });
  // 그래프 배지 ↔ 상세 검토(2026-12-15 사용자) — 한쪽에 마우스를 올리면 다른 쪽도 강조, 배지를 누르면 그 표를 펼침
  const hot = (k) => { for (const n of [h.chart, h.board]) n?.querySelectorAll('[data-ev]').forEach((x) => x.classList.toggle('fb-hot', !!k && x.dataset.ev === k)); };
  const evAt = (e) => e.target.closest?.('[data-ev]')?.dataset.ev ?? '';
  for (const n of [h.chart, h.board]) if (n) { n.addEventListener('mouseover', (e) => hot(evAt(e)), { signal: sig }); n.addEventListener('mouseleave', () => hot(''), { signal: sig }); }
  h.chart?.addEventListener('click', (e) => { const k = evAt(e), n = k && h.board?.querySelector(`tr[data-ev="${k}"]`); if (!n) return; const d = n.closest('details'); if (d) d.open = true; n.scrollIntoView({ block: 'nearest' }); hot(k); }, { signal: sig });
  function render() {
    // 바뀐 것만 갱신(2026-11-07) — 전에는 초당 3~4번 통째로 다시 만들고 그래프 칸을 비웠다가 그려 화면이 깜빡였음
    const put = (node, html) => { if (node && node._html !== html) { const op = keepOpen(node); node.innerHTML = html; node._html = html; op(); } };
    if (!S) { put(el, histHtml()); if (h.chart) put(h.chart, ''); return; }   // 실행 전 = 비움(항목 켜기는 왼쪽 설계 인자 체크) — 지난 후보만
    const P = monitorParts(S, ((S.pauseAt ?? performance.now()) - S.t0) / 1000, { chart: !h.chart });
    put(el, P.main + histHtml());
    if (h.chart) { put(h.chart, '<div class="om-kpi-host"></div>' + chartHtml()); put(h.chart.querySelector('.om-kpi-host'), P.kpi); }   // 틀은 한 번 — 같은 글이면 그대로 · 균일도 = 그래프 아래
    const p = (h.chart ?? el).querySelector('.od-plot');
    if (p && h.chart) { const hh = `${chartHeight(p.clientWidth)}px`; if (p.style.height !== hh) p.style.height = hh; }
    if (p && p.clientWidth > 40 && p.clientHeight > 30) put(p, factorChartSvg(S, { ...(S.before ?? {}), tgLen: S.tgLen, tgWid: S.tgWid }, p.clientWidth, p.clientHeight));
  }
  if (typeof ResizeObserver !== 'undefined') { let w0 = 0; const ro = new ResizeObserver(() => { if (el.clientWidth !== w0) { w0 = el.clientWidth; draw(); } }); ro.observe(el); ros.push(ro); if (h.chart) { let cw = 0, ch = 0; const rc = new ResizeObserver(() => { const b = h.chart; if (b.clientWidth !== cw || b.clientHeight !== ch) { cw = b.clientWidth; ch = b.clientHeight; draw(); } }); rc.observe(h.chart); ros.push(rc); } }
  if (typeof setInterval !== 'undefined') { const iv = setInterval(() => { if (S && S.ended == null && !S.stopped && el.isConnected && el.offsetParent) draw(); }, 1000); sig.addEventListener('abort', () => clearInterval(iv)); }   // 걸린 시간 갱신
  render(); renderBoard();
  function stop() { if (S) { closePhase(S, S.pauseAt ?? performance.now()); S.stopped = true; S.pauseAt = null; stopTiles(S); draw(); } }
  function fail(text) { if (S && S.ended == null && !S.stopped) { failRun(S, text, S.pauseAt ?? performance.now()); draw(); } }
  function setDev(t) { if (S && S.dev !== t) { S.dev = t; draw(); } }   // 지금 계산 장치(GPU · CPU)
  function setSym(t) { if (S) { S.symNote = t; draw(); } }   // 대칭 합치기 안내(빠른 검토)
  function setPartial(P) { if (S) { S.partial = P; draw(); } }   // 중지 뒤 끝난 항목까지 반영한 안(정밀 판정 단추)
  // 일시정지한 시간은 걸린 시간에서 뺌
  function setPaused(on) { if (!S) return; if (on) S.pauseAt ??= performance.now(); else if (S.pauseAt) { if (S.phT != null) S.phT += performance.now() - S.pauseAt; S.t0 += performance.now() - S.pauseAt; S.pauseAt = null; } draw(); }
  // 고르기만 바뀜(실행 전) — 다시 그림. 실행 결과가 남아 있으면 그대로 두고 스위치만 갱신
  function refresh() { draw(); }
  function skip(keys) {
    if (!S) return;
    for (const k of keys) if (S.tiles[k]) S.tiles[k].status = 'off';
    draw();
  }
  function clear() { S = null; draw(); }
  // 단계별 최고(실제 계산값) — 결과 화면의 항목별 효과
  function stageBests() { if (!S) return null; const o = {}; for (const [k] of STAGES) { const t = S.tiles[k]; if (t.status !== 'off') { const e = stageBest(t, S.tgLen, S.tgWid); if (e && !e.est) o[k] = { Ulen: e.Ulen, Uwid: e.Uwid }; } } return o; }
  const hasRun = () => !!S;
  function summary() { if (!S) return null; let b = null; for (const e of S.seq) if (!e.vf && !e.est && e.ok !== false && Number.isFinite(e.Ulen) && (!b || scoreOf(e, S.tgLen, S.tgWid) > scoreOf(b, S.tgLen, S.tgWid))) b = e; return { n: seqCounts(S.seq).n, exp: b && { Ulen: b.Ulen, Uwid: b.Uwid }, sec: Math.round(S.endSec ?? (performance.now() - S.t0) / 1000) }; }   // 결과 화면 근거 줄(후보 수 · 걸린 시간)
  return { skip, summary, setDev, setSym, stageBests, hasRun, reset, addStages, progress, evals, finish, stop, fail, setPartial, setPaused, refresh, clear };
}

// 광경로 순위(순수) — paths = { 'R:2>1': 가중 합 } → [{ parts:[번호], refl, share }] 비중 큰 순(기구 부품만, 같은 경로 합침)
// skip = 빛 계산에서 뺀 부품 번호(그 부품은 빛이 그냥 지나가므로 경로에 넣지 않음)
export function topPaths(paths, nMech, k = 3, skip = []) {
  const m = new Map(); let tot = 0;
  for (const [key, w] of Object.entries(paths ?? {})) {
    if (key === '~') { tot += w; continue; }   // 기타(상한으로 합친 드문 경로) — 비중 분모에만
    const [r, sq] = key.split(':'), parts = (sq ? sq.split('>').map(Number) : []).filter((q) => q < nMech && !skip.includes(q)), refl = r === 'R', kk = `${refl ? 'R' : ''}:${parts.join('>')}`;
    tot += w; const o = m.get(kk) ?? { parts, refl, w: 0 }; o.w += w; m.set(kk, o);
  }
  return tot > 0 ? [...m.values()].sort((a, b) => b.w - a.w).slice(0, k).map((o) => ({ parts: o.parts, refl: o.refl, share: o.w / tot })) : [];
}
export const pathText = (p, names) => `LED → ${p.parts.map((q) => names[q] ?? `부품 ${q + 1}`).join(' → ')}${p.parts.length ? ' → ' : ''}관측면${p.refl ? ' (케이스 반사 포함)' : ''}`;
// 시뮬레이션 진행현황 — 광선 수에 따른 노이즈(%)·U 추정 · 진행률(노이즈가 목표에 닿으면 100%)
export function simPct(relNoise, target) { return Number.isFinite(relNoise) && relNoise > 0 ? Math.max(0, Math.min(100, (target / relNoise) ** 2 * 100)) : 0; }
// 남은 계산 예상(순수) — 오차는 광선 수의 제곱근에 반비례 → 필요 광선 = 지금 × (오차/목표)². 속도 = 최근 10초 광선 증가
const human = (n) => (n >= 1e8 ? `${(n / 1e8).toFixed(1)}억` : n >= 1e4 ? `${Math.round(n / 1e4).toLocaleString()}만` : String(Math.round(n)));
// 남은 계산(순수) — { need: 멈출 때까지 갈 총광선, sec } | null. capMs(목표 경계 남은 한도)가 더 짧으면 그 시간 × 속도까지만(총광선도 같이, 2026-11-22)
function etaCore(H, tgt, capMs = null) {
  const last = H[H.length - 1];
  if (!last || !(last.noise > tgt) || H.length < 3) return null;
  const ref = H.find((p) => last.t - p.t <= 10000) ?? H[0], rate = (last.ph - ref.ph) / Math.max(1e-3, (last.t - ref.t) / 1000);
  if (!(rate > 0)) return null;
  const sec = Math.min((last.ph * (last.noise / tgt) ** 2 - last.ph) / rate, capMs > 0 ? capMs / 1000 : Infinity);
  return { need: last.ph + rate * sec, sec };
}
export function etaText(H, tgt, capMs = null) {   // capMs = 남은 한도 시간(목표 경계 — 그 안에 멈춤)
  const e = etaCore(H, tgt, capMs);
  if (!e) return '';
  const { need, sec } = e, tm = sec < 90 ? `${Math.max(1, Math.round(sec))}초` : sec < 5400 ? `${Math.round(sec / 60)}분` : `${(sec / 3600).toFixed(1)}시간`;
  return ` · 필요 광선 ≈ ${human(need)} · 남은 ≈ ${tm}`;
}
// 빛 도달 진단(순수) — 관측면으로 나온 빛이 아주 적으면(< 1%) 빛이 실제로 어디로 갔는지 알려 줌: 많이 나간 곳(부품·면) · 흡수.
// ledger = 원장(emitted·escaped·absSurf·absVol), leak = { 'part|face': 관측면이 아닌 곳으로 나간 양 }('-1|-1' = 투과 부품을 거치지 않고 공기로)
export function reachDiag(ledger, leak, names = []) {
  const E = ledger?.emitted ?? 0;
  if (!(E > 0)) return null;
  // 도착한 빛 = 관측면에 집계된 빛(ledger.obsIn, 2026-11-30 관측면 = 검출면) — 없으면(예전 원장) 관측면으로 나간 빛
  const leakSum = Object.values(leak ?? {}).reduce((a, b) => a + b, 0), reach = Math.max(0, (Number.isFinite(ledger.obsIn) ? ledger.obsIn : ledger.escaped - leakSum) / E);
  if (reach >= 0.01) return null;
  const nm = (k) => { const [p, f] = k.split('|').map(Number); return p < 0 ? 'LED에서 바로 공기로(투과 부품을 거치지 않음)' : `${names[p] ?? `부품 ${p + 1}`} 면 #${f}`; };
  const top = Object.entries(leak ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${nm(k)} ${((v / E) * 100).toFixed(0)}%`);
  const abs = ((ledger.absSurf ?? 0) + (ledger.absVol ?? 0)) / E;
  const few = reach < 0.001;   // 0.1% 미만 = 설정 문제일 가능성 큼, 1% 미만 = 구조상 적음(계산이 오래 걸림)
  // head = 한 줄 요약(접힌 줄), body = 펼친 내용(2026-11-19 — 여러 줄 상자가 나왔다 숨었다 하며 진행 카드 높이를 바꿨음)
  const head = `<b>관측면에 도착한 빛 ${(reach * 100).toFixed(few ? 3 : 2)}%</b> — ${few ? '거의 없음(설정 확인 필요)' : '매우 적음(계산이 오래 걸림)'}`;
  const body = `빛이 간 곳: ${top.join(' · ') || '–'}${abs > 0.05 ? ` · 흡수 ${(abs * 100).toFixed(0)}%` : ''}
    ${few ? '' : '<div class="mut" title="관측면 쪽을 뺀 바깥면을 반사 처리(불투명 백색)하면 도착 빛이 늘어 빨라집니다">팁: 바깥면 반사 처리 → 빨라짐</div>'}<div class="mut" title="확인: ① 관측면 화살표가 빛이 나오는 바깥쪽을 향하는지 ② LED 노란 점선(발광 방향)이 부품 쪽을 향하는지 ③ 관측면이 다른 부품에 덮여 있지 않은지 — 3D 의 주황 면 = 가장 많이 새는 곳">확인: 관측면 방향 · LED 방향 · 덮임 ⓘ</div>`;
  return { reach, head, body, html: head + body };
}
// 진행 현황 그래프(순수, 2026-11-03) — 가로 = 광선 수(0 ~ 예상 총광선), 세로 = 균일도 %(점선 = 목표). H = [{ ph, noise, Ulen, Uwid }]
export const simTotal = (last, tgt) => (last ? Math.max(last.ph, Number.isFinite(last.noise) ? last.ph * (last.noise / tgt) ** 2 : 0) : 0);
// 진행 그래프 2개(2026-11-04): ① 계산 오차가 목표까지 내려가는 모습(남은 양 = 점선 예상) ② 길이·폭 균일도와 목표선(세로 막대 = 값의 불확실 범위 ±2 표준오차)
const niceStep = (span, want) => { const raw = span / want, p = 10 ** Math.floor(Math.log10(raw)); for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p; return 10 * p; };   // results-panel 1D 와 같은 눈금 간격
const lineOf = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
// 광분포 시뮬레이션 창 상단 진행 줄(순수) — 진행률 막대 + 광선 수. 추이 그래프는 넣지 않음(2026-11-16 사용자: 2D 를 넓게)
export const simMiniHtml = (pct, row) => `<div class="od-pct"><b>${pct}%</b><div class="od-bar od-bar-big"><i style="width:${pct}%"></i></div><span class="od-simcap od-capr">${row}</span></div>`;
export function simPlotSvg(H, tgt, obs, w, h) {
  if (!(H?.length > 1)) return '';
  const last = H[H.length - 1], total = Math.max(simTotal(last, tgt), last.ph), one = w < 280, cw = one ? w : Math.floor((w - 8) / 2), ch = Math.max(44, (one ? Math.floor(h / 2) : h) - 17);
  const x0 = 28, x1 = cw - 5, y0 = 4, y1 = ch - 12, X = (ph) => x0 + (ph / total) * (x1 - x0), f1 = (v) => (Number.isFinite(v) ? (v * 100).toFixed(1) : '–'), f2 = (v) => (v * 100).toFixed(2);
  const xAxis = `<line class="od-ax-l" x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}"/><text class="od-ax" x="${x0}" y="${ch - 2}">0</text><text class="od-ax" x="${x1}" y="${ch - 2}" text-anchor="end">총 ${human(total)} 광선</text>`;
  // 안내선(2026-11-08): 세로 = 광선 수 ¼·½·¾(눈금 글), 가로 = 그래프마다 눈금(목표 글과 겹치면 글 생략)
  // 1D 광분포와 같은 양식(2026-11-08): 실선 격자(가로 진하게·세로 옅게) · 테두리 · 회색 눈금 글 · 세로 눈금 = 보기 좋은 간격(≈70px)
  const xst = niceStep(total, Math.max(2, Math.round((x1 - x0) / 70))), vTicks = []; for (let ph = xst; ph < total * 0.97; ph += xst) vTicks.push(ph);
  const vGrid = vTicks.map((ph) => { const x = X(ph).toFixed(1); return `<line class="od-gl v" x1="${x}" x2="${x}" y1="${y0}" y2="${y1}"/>${X(ph) < x1 - 40 ? `<text class="od-ax" x="${x}" y="${ch - 2}" text-anchor="middle">${human(ph)}</text>` : ''}`; }).join('') + `<rect class="od-frame" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`;
  const hGrid = (ys, Y, lab, avoid) => { const gap = ys.length > 1 ? Math.abs(Y(ys[1]) - Y(ys[0])) : 99, every = gap >= 11 ? 1 : gap >= 6 ? 2 : 0; return ys.map((v, i) => { const y = Y(v); return `<line class="od-gl h" x1="${x0}" x2="${x1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>${every && i % every === 0 && avoid.every((a) => Math.abs(a - y) > 9) ? `<text class="od-ax" x="${x0 - 3}" y="${(y + 3).toFixed(1)}" text-anchor="end">${lab(v)}</text>` : ''}`; }).join(''); };   // 칸이 낮아 눈금이 촘촘하면 글은 건너뛰거나 생략(겹침 방지)
  const hits = (fn) => { const n = Math.min(24, H.length), wd = (x1 - x0) / n; let out = ''; for (let i = 0; i < n; i++) { const p = H[Math.round((i * (H.length - 1)) / Math.max(1, n - 1))]; out += `<rect class="od-hit" x="${(x0 + i * wd).toFixed(1)}" y="${y0}" width="${wd.toFixed(1)}" height="${y1 - y0}"><title>${fn(p)}</title></rect>`; } return out; };
  // ① 계산 오차
  const nMax = tgt * 4, YA = (v) => y0 + (1 - Math.min(v, nMax) / nMax) * (y1 - y0), mes = H.filter((p) => Number.isFinite(p.noise)).map((p) => [X(p.ph), YA(p.noise)]);
  const pred = Number.isFinite(last.noise) && last.noise > tgt ? Array.from({ length: 13 }, (_, i) => { const ph = last.ph + ((total - last.ph) * i) / 12; return [X(ph), YA(last.noise * Math.sqrt(last.ph / ph))]; }) : [];
  const gridA = vGrid + hGrid([0.25, 0.5, 0.75].map((k) => nMax * k), YA, (v) => `${f1(v)}%`, [YA(tgt), y0 + 4]);
  const svgA = `<svg class="od-sim" width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}">${gridA}
    <line class="od-tg" x1="${x0}" x2="${x1}" y1="${YA(tgt).toFixed(1)}" y2="${YA(tgt).toFixed(1)}"/><text class="od-ax" x="${x0 - 3}" y="${(YA(tgt) + 3).toFixed(1)}" text-anchor="end">${f1(tgt)}%</text><text class="od-ax" x="${x0 - 3}" y="${y0 + 7}" text-anchor="end">${f1(nMax)}%</text>${xAxis}
    ${pred.length ? `<polyline class="od-pred" points="${lineOf(pred)}"/>` : ''}<polyline class="od-s1" points="${lineOf(mes)}"/>${mes.length ? `<circle class="od-dot od-d1" cx="${mes[mes.length - 1][0].toFixed(1)}" cy="${mes[mes.length - 1][1].toFixed(1)}" r="3"/>` : ''}${hits((p) => `광선 ${human(p.ph)} · 오차 ±${f2(p.noise)}%`)}</svg>`;
  // ② 균일도
  const tl = obs?.targetLen, tw = obs?.targetWid, vals = [tl, tw, last.Ulen, last.Uwid].filter(Number.isFinite), lo = Math.max(0, Math.floor((Math.min(...vals) - 0.05) * 20) / 20), hi = Math.min(1, Math.ceil((Math.max(...vals) + 0.05) * 20) / 20);
  const YB = (v) => y0 + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (y1 - y0);
  const uLine = (k, cls) => { const pts = H.filter((p) => Number.isFinite(p[k])).map((p) => [X(p.ph), YB(p[k])]); return pts.length ? `<polyline class="${cls}" points="${lineOf(pts)}"/>` : ''; };
  const mark = (v, se, cls) => { if (!Number.isFinite(v)) return ''; const x = X(last.ph).toFixed(1), d = 2 * (Number.isFinite(se) ? se : 0); return `${d > 0 ? `<line class="od-bar-e ${cls}" x1="${x}" x2="${x}" y1="${YB(v + d).toFixed(1)}" y2="${YB(v - d).toFixed(1)}"/>` : ''}<circle class="od-dot ${cls}" cx="${x}" cy="${YB(v).toFixed(1)}" r="3"/>`; };
  const tgLines = [...new Set([tl, tw].filter(Number.isFinite))].map((t) => `<line class="od-tg" x1="${x0}" x2="${x1}" y1="${YB(t).toFixed(1)}" y2="${YB(t).toFixed(1)}"/><text class="od-ax" x="${x0 - 3}" y="${(YB(t) + 3).toFixed(1)}" text-anchor="end">${fmtTg(t)}</text>`).join('');
  const stB = hi - lo > 0.3 ? 0.1 : 0.05, ysB = []; for (let v = Math.ceil((lo + 1e-9) / stB) * stB; v < hi - 1e-9; v += stB) ysB.push(+v.toFixed(2));
  const gridB = vGrid + hGrid(ysB, YB, (v) => `${Math.round(v * 100)}%`, [...[tl, tw].filter(Number.isFinite).map(YB), y0 + 4, y1]);
  const svgB = `<svg class="od-sim" width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}">${gridB}${tgLines}<text class="od-ax" x="${x0 - 3}" y="${y0 + 7}" text-anchor="end">${Math.round(hi * 100)}%</text><text class="od-ax" x="${x0 - 3}" y="${y1}" text-anchor="end">${Math.round(lo * 100)}%</text>${xAxis}
    ${uLine('Ulen', 'od-s1')}${uLine('Uwid', 'od-s2')}${mark(last.Ulen, last.seLen, 'od-d1')}${mark(last.Uwid, last.seWid, 'od-d2')}${hits((p) => `광선 ${human(p.ph)} · 길이 ${fmtJudge(p.Ulen)} · 폭 ${fmtJudge(p.Uwid)}`)}</svg>`;
  const mk = (v, t, se, rn) => ({ ok: '<span class="od-ok">✓</span>', near: '<span class="od-near">≈</span>', bad: '<span class="od-bad">✕</span>' })[uVerdict(v, t, se, rn)] ?? '';
  return `<div class="od-sim2${one ? ' one' : ''}"><div><div class="od-simt" title="계산 오차 — 점선(목표)까지 내려가면 계산 끝, 옅은 점선 = 예상"><b>${cw >= 190 ? '계산 오차' : '오차'}</b> ±${f2(last.noise)}% → ±${f2(tgt)}%</div>${svgA}</div>
    <div><div class="od-simt" title="균일도 — 목표 점선 위면 통과, 세로 막대 = 불확실 범위">${cw >= 190 ? '<b>균일도</b> ' : ''}<i class="od-k od-d1"></i>길이 ${fmtJudge(last.Ulen)}${mk(last.Ulen, tl, last.seLen, last.noise)} <i class="od-k od-d2"></i>폭 ${fmtJudge(last.Uwid)}${mk(last.Uwid, tw, last.seWid, last.noise)}</div>${svgB}</div></div>`;
}
// 그래프 위 설명 한 줄(순수) — 광선 수 / 총광선 · 남은 시간
// 진행 한 줄(순수, 2026-11-23 사용자) — 진행률 · 오차 → 목표 · 경과(끝나면 걸린 시간) · 남은 시간(모르면 생략). 계산 전 = ''
export const fmtClock = (sec) => { const s = Math.max(0, Math.round(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
export function simProgLine({ state, pct, noise, tgt, elapsedSec, etaSec = null }) {
  if (!Number.isFinite(noise) || !['running', 'paused', 'done'].includes(state)) return '';
  const done = state === 'done', p = done ? '100%' : `${fmtProg(pct)}%`, e = `오차 ±${(noise * 100).toFixed(2)}% → ±${(tgt * 100).toFixed(2)}%`;
  const t = Number.isFinite(elapsedSec) ? (done ? `걸린 시간 ${fmtClock(elapsedSec)}` : `경과 ${fmtClock(elapsedSec)}`) : '';
  const r = !done && state === 'running' && Number.isFinite(etaSec) && etaSec > 0 ? `남은 약 ${fmtClock(etaSec)}` : '';
  return [p, e, t, r].filter(Boolean).join(' · ');
}
export function simCaption(H, tgt, obs, state, capMs = null) {
  const last = H[H.length - 1]; if (!last) return '광선 수 0';
  const e = state === 'running' ? etaCore(H, tgt, capMs) : null, tot = state === 'done' ? last.ph : e ? Math.max(last.ph, e.need) : simTotal(last, tgt);   // 총광선 = 남은 시간과 같은 기준(한도면 한도까지)
  return `광선 ${human(last.ph)} / 총 ${human(tot)}${state === 'running' ? etaText(H, tgt, capMs).replace(/ · 필요 광선 ≈ [^·]*· /, ' · ') : ''}`;
}
// 시뮬레이션 상태 글(순수) — 카드·아래 상태줄 공용
// 대칭 영역 검토 문구(2026-11-17) — sym = symStats 결과의 sym
export const symNote = (sym) => (!sym ? '' : sym.off ? '대칭 아님 — 전체 계산' : sym.factor > 1 ? `대칭 ${sym.label} 합침${(sym.speed ?? sym.factor) > 1 ? ` · 약 ×${sym.speed ?? sym.factor} 빠름` : ' · 폭 노이즈만 줄어듦'}` : '');
export function simStateText(state, reason = '', stopped = false, busy = false, error = '') {
  if (busy) return '기구 최적화 중 — 일시정지(끝나면 이어서)';
  if (state === 'error') return `계산 실패 — ${error ? `${error} · ` : ''}▶ 로 다시 계산`;   // 전에는 'error' 영어 그대로(2026-11-17)
  return { running: '계산 중', paused: stopped ? '중지됨' : '일시정지', done: reason === 'adopted' ? '계산 완료 — 기구 최적화 최종 판정 값' : reason === 'restored' ? '계산 완료 — 파일에 저장된 결과' : reason === 'converged' ? '계산 완료 — 노이즈 충분히 작음' : reason === 'judgeLimit' ? '계산 멈춤 — 판정 경계에서 5분 더 계산함(노이즈 0.5% 못 닿음)' : '계산 한도 도달 — 노이즈가 아직 큼', pending: '대기', starting: '장면 준비', idle: '계산 전' }[state] ?? state ?? '';
}
// 결과판 머리 짧은 상태 글(순수, 2026-11-23 사용자 — 글 간략하게) · 전체 글은 툴팁(simStateText)
export function simShortState(state, reason = '', stopped = false, busy = false) {
  if (busy) return '최적화 중 · 일시정지';
  if (state === 'error') return '계산 실패';
  if (state === 'done') return { converged: '완료', adopted: '완료 · 최적화 값', restored: '완료 · 저장된 결과', judgeLimit: '멈춤 · 5분 한도' }[reason] ?? '한도 도달';
  return { running: '계산 중', paused: stopped ? '중지됨' : '일시정지', pending: '대기', starting: '장면 준비', idle: '계산 전' }[state] ?? '';
}
// 메인 화면 ④ 카드 상태 글(순수, 2026-11-17 사용자: 진행 % 가 안 보임 — 아래 진행 줄은 2026-11-13 숨김) — 계산 중·일시정지면 진행 % 를 붙임
export function simCardText(state, pct, reason = '', stopped = false, busy = false, error = '') {
  const t = simStateText(state, reason, stopped, busy, error);
  return !busy && (state === 'running' || state === 'paused') && Number.isFinite(pct) ? `${t} ${fmtProg(pct)}%` : t;
}
// 오른쪽 맨 위 카드(항상 보임) — onCtl(k) = 실행·일시정지·중지. 광경로 목록은 접는 칸
// bar = 아래 상태줄 칸(2026-11-12 화면 다시 그리기 6단계): 있으면 실행·일시정지·중지 · 진행률 · 광선 수 · 상태 글을 그 줄에 그리고,
//       카드에는 제목과 접는 칸(계산 오차·균일도 추이 / 광경로)만 남김. 접는 칸 열림은 보는 사람별로 기억(uds.m3.simPlots)
// plots = 계산 추이 | 광경로를 늘 보이게 그릴 칸(2026-11-22 사용자 — 오른쪽 보드). 있으면 카드에서 그 두 접는 칸을 뺌
export function createSimDash(el, { onCtl = null, bar = null, plots = null, pathsEl = null } = {}) {   // pathsEl = 광경로 한 줄을 그릴 칸(화면 맨 아래 줄, 2026-11-22 사용자) — 있으면 보드에는 계산 추이만
  let H = [], tgt = 0.02, raf = 0, state = '', obs = null, P = [], names = [], reason = '', stopped = false, err = '';
  const sig = claimEl(el);   // 다시 열면 옛 것은 멈춤(2026-11-25)
  // names = 부품 이름, nMech = 기구 부품 수(LED STEP 부품 번호는 그 뒤 — 경로에서 뺌)
  let busy = false;   // 기구 최적화 중(점진 계산 일시정지)
  let diag = null, lastPh = 0;   // 빛 도달 진단(관측면 도달 < 1%) · 앞 갱신의 광선 수(줄면 새 계산)
  let mini = null;   // 광분포 시뮬레이션 창 안의 진행 현황 칸
  let sym = null;   // 대칭 합치기 상태(symStats)
  let prog, capMs = null;   // 점진 계산의 표시 진행률(되돌아가지 않음) · 목표 경계 남은 한도 시간
  function sample(snap, targetNoise, observe, nm = names, nMech = nm.length, adBusy = false, skip = []) {
    prog = snap?.progress; capMs = snap?.tightLeftMs ?? null; busy = adBusy; tgt = targetNoise ?? tgt; obs = observe ?? obs; state = snap?.state ?? ''; reason = snap?.reason ?? ''; err = snap?.error ?? ''; stopped = !!snap?.stopped; names = nm; P = topPaths(snap?.paths, nMech, 3, skip);
    const ph = snap?.photons ?? 0, st = snap?.stats; sym = st?.sym ?? null;
    { const d = ph >= 50000 ? reachDiag(snap?.ledger, snap?.leak, nm) : null;   // 한 계산 안에서는 한 번 나오면 유지(1% 근처에서 나왔다 숨었다 하며 카드 높이가 바뀌던 것, 2026-11-19)
      if (d) diag = d;
      else if (!ph || ph < lastPh) diag = null;
      lastPh = ph; }
    if (!st || st.empty || !ph) { if (!ph) H = []; draw(); return; }
    if (H.length && ph < H[H.length - 1].ph) H = [];   // 장면이 바뀌어 다시 시작
    if (!H.length || ph > H[H.length - 1].ph) H.push({ ph, t: performance.now(), noise: st.relNoise, Ulen: st.Ulen, Uwid: st.Uwid, seLen: st.seLen, seWid: st.seWid });
    if (H.length > 400) H = H.filter((_, i) => i % 2 === 0 || i === H.length - 1);
    draw();
  }
  function draw() { if (raf || sig.aborted) return; raf = setTimeout(() => { raf = 0; if (!sig.aborted) render(); }, 40); }   // setTimeout: 화면이 숨겨져도(다른 탭) 갱신 — rAF 는 멈춤
  function render() {
    const last = H[H.length - 1], pct = state === 'done' ? 100 : Number.isFinite(prog) ? prog : last ? simPct(last.noise, tgt) : 0, pctT = fmtProg(pct);
    const Q = (s) => el.querySelector(s) ?? plots?.querySelector(s) ?? pathsEl?.querySelector(s);   // 카드 또는 보드 아래 칸
    const plot = Q('.od-simplot'), svg = simPlotSvg(H, tgt, obs, plot?.clientWidth || 300, plot?.clientHeight || 70);
    const row = simCaption(H, tgt, obs, state, capMs);
    const sTxt = [simStateText(state, reason, stopped, busy, err), symNote(sym)].filter(Boolean).join(' · '), cTxt = [simCardText(state, pct, reason, stopped, busy, err), symNote(sym)].filter(Boolean).join(' · ');
    // 틀은 한 번만 만들고 칸마다 바뀐 것만 고침 — 계산 중 갱신이 잦아도 단추 클릭·접는 칸이 끊기지 않게
    if (bar && !el.querySelector('.od-simh')) {   // 상태줄 모드: 카드 = 제목 + 접는 칸
      let open = false; try { open = localStorage.getItem('uds.m3.simPlots') === '1'; } catch {}
      el.innerHTML = `<div class="od-h od-simh"><i class="m3-fl" data-s="step">4</i>${plots ? '광분포 시뮬레이션 결과' : '광분포 시뮬레이션'}<span class="m3-ad-sp"></span><span class="mut od-simst" data-s="st"></span>${plots ? '<button type="button" data-s="detail" aria-expanded="false" aria-controls="m3-progress-info m3-insight">계산 상세</button>' : ''}</div>
        <div class="od-bar od-cardbar off" data-s="cbar" title="계산 오차가 목표에 닿으면 100%"><i></i></div>${plots ? `<div class="od-pline" id="m3-progress-info" data-s="pline"></div>
        <details class="od-diag" data-s="diag" hidden><summary data-s="diagh"></summary><div data-s="diagb"></div></details>` : `
        <details class="od-more od-plots"${open ? ' open' : ''}><summary title="계산 오차(목표 점선까지 내려가면 계산 끝) · 길이·폭 균일도가 광선 수에 따라 어떻게 변했는지">계산 추이</summary><div class="od-simbox"><div class="od-simplot" data-s="svg"></div></div></details>
        <details class="od-diag" data-s="diag" hidden><summary data-s="diagh"></summary><div data-s="diagb"></div></details>
        <details class="od-more"><summary><span data-s="sum">광경로</span></summary><div data-s="paths"></div></details>`}`;
      // 보드: 계산 추이 | 광경로 — 늘 보임(접는 칸 아님)
      const detail = el.querySelector('[data-s="detail"]');
      if (detail) detail.onclick = () => {
        const expanded = detail.getAttribute('aria-expanded') !== 'true';
        detail.setAttribute('aria-expanded', String(expanded));
        detail.textContent = expanded ? '상세 접기' : '계산 상세';
      };
      if (plots) plots.innerHTML = `<div class="od-trend" title="계산 오차(목표 점선까지 내려가면 계산 끝) · 길이·폭 균일도가 광선 수에 따라 어떻게 변했는지"><div class="od-dt">계산 추이</div><div class="od-simplot" data-s="svg"></div></div>${pathsEl ? '' : '<div class="od-pathbox"><div class="od-dt">광경로</div><div data-s="paths"><span class="mut">계산 전</span></div></div>'}`;
      if (pathsEl) pathsEl.innerHTML = '<span class="m3-fpaths" data-s="fpaths"></span>';
      else el.querySelector('.od-plots').addEventListener('toggle', (e) => { try { localStorage.setItem('uds.m3.simPlots', e.target.open ? '1' : '0'); } catch {} draw(); window.dispatchEvent(new Event('resize')); });
    }
    if (bar && !bar.querySelector('[data-b="pct"]')) {
      bar.innerHTML = `<span class="m3-ctl" data-sim-ctl></span><b data-b="pct"></b><span class="od-bar m3-run-bar" title="계산 오차가 목표에 닿으면 100%"><i data-b="bar"></i></span><span class="m3-run-row" data-b="row"></span><span class="m3-run-st" data-b="st"></span>`;
    }
    if (!el.querySelector('.od-simh')) {
      el.innerHTML = `<div class="od-h od-simh"><i class="m3-fl" data-s="step">4</i>광분포 시뮬레이션<span class="m3-ad-sp"></span>${onCtl ? '<span class="m3-ctl" data-sim-ctl></span>' : ''}</div>
        <div class="od-pct"><b data-s="pct"></b><div class="od-bar od-bar-big" title="계산 오차가 목표에 닿으면 100%"><i data-s="bar"></i></div><span class="od-simcap od-capr" data-s="row"></span><span class="mut od-simst" data-s="st"></span></div>
        <div class="od-simbox"><div class="od-simplot" data-s="svg"></div></div><details class="od-diag" data-s="diag" hidden><summary data-s="diagh"></summary><div data-s="diagb"></div></details>
        <details class="od-more"><summary><span data-s="sum">광경로</span></summary><div data-s="paths"></div></details>`;
    }
    const set = (k, html) => { const n = Q(`[data-s="${k}"]`); if (n && n.innerHTML !== html) n.innerHTML = html; };
    const complete = !busy && state === 'done' && ['converged', 'adopted', 'restored'].includes(reason);
    const status = bar ? (plots ? simShortState(state, reason, stopped, busy) : cTxt) : sTxt;
    set('st', (plots && complete ? '<b class="od-check" aria-hidden="true">✓</b> ' : '') + esc(status));   // 보드 카드 = 상태만(진행 %·대칭은 아래 진행 한 줄·툴팁, 2026-11-23) · 그 밖 = 진행 % 포함
    { const n = el.querySelector('[data-s="st"]'); if (n) n.title = [simStateText(state, reason, stopped, busy, err), symNote(sym)].filter(Boolean).join(' · '); }
    { const n = el.querySelector('[data-s="pline"]'); if (n) {   // 진행 한 줄 — 진행률 · 오차 → 목표 · 경과 · 남은 시간(2026-11-23 사용자)
      const t0 = H[0]?.t, now = state === 'running' ? performance.now() : last?.t, el2 = reason === 'restored' || !Number.isFinite(t0) ? NaN : (now - t0) / 1000;
      const t = simProgLine({ state, pct, noise: last?.noise, tgt, elapsedSec: el2, etaSec: state === 'running' ? etaCore(H, tgt, capMs)?.sec : null });
      if (n.textContent !== t) n.textContent = t; n.title = [t, symNote(sym), row].filter(Boolean).join(' · '); } }
    { const cb = el.querySelector('[data-s="cbar"]'); if (cb) { cb.classList.toggle('off', !(state === 'running' || state === 'paused') || busy); cb.firstElementChild.style.width = `${pctT}%`; } }   // 좁은 칸에서 … 로 잘려도 전체 문구를 볼 수 있게
    el.classList.toggle('sim-done', state === 'done');
    if (!plots) setStepMark(el.querySelector('[data-s="step"]'), 4, state === 'done');
    setCtl((bar ?? el).querySelector('[data-sim-ctl]'), simCtl({ state, stopped }, busy), (k) => onCtl?.(k));
    if (bar) {
      const B = (k) => bar.querySelector(`[data-b="${k}"]`), bt = (k, t) => { const n = B(k); if (n && n.textContent !== t) n.textContent = t; };
      bt('pct', `${pctT}%`); B('bar').style.width = `${pctT}%`; bt('row', row); bt('st', sTxt);
      const sn = B('st'); sn.title = sTxt; sn.className = `m3-run-st ${state === 'done' ? (reason === 'converged' || reason === 'adopted' || reason === 'restored' ? 'ok' : 'warn') : state === 'error' ? 'bad' : ''}`;
    } else { set('pct', `${pctT}%`); el.querySelector('[data-s="bar"]').style.width = `${pctT}%`; set('row', row); }
    const dg = el.querySelector('[data-s="diag"]'); if (dg) { dg.hidden = !diag; set('diagh', diag?.head ?? ''); set('diagb', diag?.body ?? ''); }   // 머리·내용 따로 — 펼침 상태 유지
    set('svg', svg);
    if (mini) {
      mini.classList.add('od-noplot');   // 진행 현황 그래프는 빼고 2D 분포를 넓게(2026-11-16 사용자) — 진행률 막대·광선 수만
      { const html = simMiniHtml(pctT, row); if (mini._html !== html) { mini.innerHTML = html; mini._html = html; } }
    }
    // 접힌 줄에는 주 광경로 한 줄 요약, 펼치면 광경로 목록
    set('sum', P.length ? `광경로 <span class="mut">${(P[0].share * 100).toFixed(0)}% ${esc(pathText(P[0], names))}</span>` : '광경로');
    { const n = Q('[data-s="fpaths"]'); if (n) { const { html, title } = footPaths(P, (p) => `${(p.share * 100).toFixed(0)}% ${pathText(p, names)}`); if (n.innerHTML !== html) n.innerHTML = html; n.title = title; n.hidden = !P.length; } }   // 맨 아래 줄: 1위만(나머지는 툴팁)
    set('paths', P.length ? `<div class="od-paths">${P.map((p) => `<div class="od-path" title="${esc(pathText(p, names))}"><span class="od-pbar"><i style="width:${(p.share * 100).toFixed(0)}%"></i></span><b>${(p.share * 100).toFixed(0)}%</b> ${esc(pathText(p, names))}</div>`).join('')}</div>` : '');
  }
  render();
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => draw()); ro.observe(el); if (plots) ro.observe(plots); sig.addEventListener('abort', () => ro.disconnect()); }   // 칸 크기가 바뀌면 그래프를 그 크기로
  // 창 크기가 바뀌면 끝난 계산도 그 크기로 다시 그림
  const miniRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null; sig.addEventListener('abort', () => miniRO?.disconnect());
  return { sample, paths: () => P, attach: (node) => { miniRO?.disconnect(); mini = node; if (node) miniRO?.observe(node); draw(); } };
}
