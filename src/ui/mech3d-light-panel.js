import { pcbNames, pcbAllOff, partNames } from '../engine/mech3d/materials.js';
import { requiredFlux, needText, lumFor } from './m3/progressive.js';
// 3D 기구 — 광원 · LED · 관측면 · 목표 속성 편집기 (spec 2026-10-14 §4·§5, 2026-10-15 m3-cad-ui §2). 상태 없음.
// P3 의 renderLightPanel 을 피처 트리 노드별로 나눴다. 계산 버튼·결과 표시는 자동 점진 계산(결과 패널·상태 띠)으로 옮김.
import { ledDeltaText, pitchText } from './m3/led-change.js';
import { stepRefEmitter } from '../engine/mech3d/virtual-leds.js';
import { clampRowGap, rowGapOptions } from '../engine/mech3d/placement.js';
import { catalogOf } from '../engine/mech3d/housing-led.js';
import { fmtJudge, uVerdict } from '../engine/mech3d/tally.js';
import { MEAS_CONDS, reflStatusText } from '../model/reflect-db.js';
import { secHtml, wireSections } from './mech3d-panel.js';
import { BEAM_PRESETS, beamPreset, ledBrightValue, isIntensity } from './m3/led-select.js';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const numIn = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '');   // number input 값(빈칸 허용)
const sel = (v, cur) => (v === cur ? 'selected' : '');
const autoPh = (v) => (Number.isFinite(v) ? `자동 ${v.toFixed(1)}` : '자동');
// 숫자 입력 읽기: 빈칸 → null, min/max 속성으로 자르기
function readNum(x) {
  if (x.value.trim() === '') return null;
  let v = +x.value;
  if (!Number.isFinite(v)) return null;
  if (x.min !== '') v = Math.max(+x.min, v);
  if (x.max !== '') v = Math.min(+x.max, v);
  return v;
}
const pickBtn = (ui, mode, label, tip = '') => `<button data-lp-pick="${mode}" class="${ui.pick === mode ? 'on' : ''}"${tip ? ` title="${tip}"` : ''}>${label}</button>`;   // tip = 안내(툴팁, 2026-11-24 단순화)
let FIX_OPEN = false;   // 인식 고치기 펼침(세션)
export const setFixOpen = (v) => { FIX_OPEN = !!v; };
const on = (el, q, ev, fn) => el.querySelectorAll(q).forEach((x) => x.addEventListener(ev, () => fn(x)));
// 기본 | 상세 탭(LED·관측면 노드) — 노드별로 세션 동안 기억. 부품 속성 탭과 같은 모양
const LP_TAB = { leds: 'basic', obs: 'basic', pcb: 'basic' };
export const lpTab = (k) => LP_TAB[k];
// 가장자리 제외 안내(2026-11-18 사용자: 2~3 mm 좁은 면은 폭의 10% 정도) — 실제 쓰는 값이 설정보다 작으면 그 값을 보여 줌
export const edgeNote = (O, auto) => (Number.isFinite(auto?.edge) && auto.edge < (O.edgeExcl ?? 0.5) - 1e-9 ? `좁은 면 → 폭 10% = ${+auto.edge.toFixed(2)} mm` : '판정에서 뺌');
export function setLpTab(k, t) { LP_TAB[k] = t === 'detail' ? 'detail' : 'basic'; }
const TAB_SUB = { leds: ['밝기 · 지향각 · 발광면', '배치 · 높이 · 배광'], obs: ['면 · 목표', '보는 범위 · 해상도 · 점검'], pcb: ['지정 · 반사율', '위치 · 크기'] };   // 탭에 무엇이 있는지
const tabsHtml = (k, dSum = '') => `<div class="m3-tabs" role="tablist"><button type="button" role="tab" data-lp-tab="basic" aria-selected="${LP_TAB[k] === 'basic'}" title="${TAB_SUB[k][0]}">기본</button><button type="button" role="tab" data-lp-tab="detail" aria-selected="${LP_TAB[k] === 'detail'}" title="${esc(dSum || TAB_SUB[k][1])}">상세</button></div>`;
const wireTabs = (el, k, redraw) => on(el, '[data-lp-tab]', 'click', (x) => { if (LP_TAB[k] !== x.dataset.lpTab) { LP_TAB[k] = x.dataset.lpTab; redraw(); } });
const wirePick = (el, ui, h) => { el.querySelectorAll('details.m3-fix').forEach((d) => d.addEventListener('toggle', () => setFixOpen(d.open))); on(el, '[data-lp-pick]', 'click', (x) => h.onPick(ui.pick === x.dataset.lpPick ? null : x.dataset.lpPick)); };

// 폭 방향 열(spec P4 §2.2b) 입력(순수 HTML): 열 수 1|2 + (2열) 열 간격 ±δ. attr = 'man'(직접 배치) | 'virt'(가상 배치)
// line.width 가 있으면 상한 = 반폭 − 0.5 mm(배치 때 이 값으로 자름)
const gapMax = (line) => (line?.width ? Math.floor(clampRowGap(line, Infinity) * 10 + 1e-9) / 10 : null);
export function ledRowsHtml(o, line, attr) {
  const rows = o?.rows === 2 ? 2 : 1, max = gapMax(line), a = `data-lp-${attr}`;
  const gap = rows !== 2 ? '' : ` 열 간격 ±<input type="number" min="0" ${max != null ? `max="${max}" ` : ''}step="0.5" value="${o.rowGap ?? 0}" ${a}="rowGap" aria-label="열 간격 mm(중심선에서 ±)">mm <span class="mut">${max != null ? `중심선에서 ±δ · 최대 ±${max.toFixed(1)} mm(관측 폭 ${line.width.toFixed(1)} mm)` : '중심선에서 ±δ · 관측 폭 안으로 자름'}</span>`;
  return `<div class="m3-row">열 수 <select ${a}="rows" aria-label="LED 열 수"><option value="1" ${sel(rows, 1)}>1열</option><option value="2" ${sel(rows, 2)}>2열</option></select>${gap}</div>`;
}
// 2열로 처음 바꿀 때 열 간격 = 0.27·W(기구 최적화 ② 가운데 후보) · 라인 없으면 0
export const defaultRowGap = (line) => (line?.width ? rowGapOptions(line, [0.27])[0] ?? 0 : 0);
const rowsTxt = (o) => (o?.rows === 2 ? `2열 × ${o.count}개` : `${o.count}개`);

// 광원 노드: 방식 + LED STEP(불러오기·발광면/제외 클릭·위치 보정) 또는 직접 배치(PCB·개수·피치·발광 방향)
// ui = { pick, ledInfo, line? }, h = { onLightKind(k), onLedFile(file), onPick(mode|null), onStep(key,val), onManual(key,val) }
// LED 수동 선택을 펼쳤는지(세션 동안 기억)
let MANUAL_OPEN = false;
export const setManualOpen = (v) => { MANUAL_OPEN = !!v; };
// 인식 고치기(순수) — 지정의 일부라 ① 칸 안
const recogHtml = (m, ui) => { const L = m.light, st = L.step, v = L.kind === 'step' ? st?.virtual : null; return L.kind === 'step' && st ? (v ? '<div class="m3-row mut">배치를 편집한 상태 — 인식 고치기(빛 나오는 면·빼기)는 [STEP 원래대로] 뒤에</div>' : `<details class="m3-fix m3-card"${FIX_OPEN || ui.pick === 'led' || ui.pick === 'ledx' ? ' open' : ''}><summary class="m3-sub" title="자동 인식이 틀렸을 때만">인식 고치기</summary>
      <div class="m3-row">${pickBtn(ui, 'led', ui.pick === 'led' ? '클릭 대기 중 — 취소' : '빛 나오는 면 다시 지정', '3D 에서 LED 1개의 빛 나오는 면 클릭 → 모든 LED 에 같이 적용')}</div>
      <div class="m3-row">${pickBtn(ui, 'ledx', ui.pick === 'ledx' ? '클릭 대기 중 — 끝내기' : 'LED 빼기 / 다시 넣기', 'LED 가 아닌 부품이 잡혔거나 끌 LED 를 3D 에서 클릭 · 다시 클릭 = 다시 넣기')}</div></details>`) : ''; };
// ① LED 지정 카드(순수) — 광원을 정하는 곳은 여기 하나(2026-11-04: 광원 노드와 LED 노드에 나뉘어 겹치던 것을 합침). 자동 → 수동 → 다른 방식
function ledPickCardHtml(m, ui, ready = true) {
  const L = m.light, st = L.step, man = L.manual, fromMech = L.kind === 'step' && !!st?.fromMech;
  // 3D 도면에서 지정한 광원: 파일·위치 보정 대신 다시 지정 · 해제
  const mechHtml = fromMech ? `
    <div class="m3-row">${ui.ledInfo ? esc(ui.ledInfo) : `도면 부품 ${st.fromMech.length}개 → LED ${st.leds.length}개`}</div>
    <div class="m3-row">${pickBtn(ui, 'mled', ui.pick === 'mled' ? '클릭 대기 중 — 취소' : '3D 에서 다시 지정')} <button type="button" data-lp-mclear>도면 광원 해제</button></div>
`
    : ui.pick === 'mled' ? `<div class="m3-row">${esc(ui.ledInfo ?? '')}</div><div class="m3-row">${pickBtn(ui, 'mled', '클릭 대기 중 — 취소')}</div>` : '';
  const stepHtml = L.kind !== 'step' || fromMech || ui.pick === 'mled' ? '' : `
    <div class="m3-row"><label class="shape-btn">LED STEP 불러오기<input type="file" accept=".stp,.step" hidden data-lp-file></label>
      ${st ? `<span class="mut">${esc(st.name)}</span>` : ''}</div>
    ${st ? `<div class="m3-row">${ui.ledInfo ? esc(ui.ledInfo) : st.emitters?.length ? `LED ${st.leds.length}개 인식됨` : '<span class="mut">LED 하나의 발광면(빛이 나오는 면)을 클릭하세요</span>'}${st.excluded?.length ? ` <span class="mut">· 제외 ${st.excluded.length}개</span>` : ''}</div>
    <div class="m3-row">위치 보정 x<input type="number" step="0.1" value="${st.offset[0]}" data-lp-step="ox"> y<input type="number" step="0.1" value="${st.offset[1]}" data-lp-step="oy"> z<input type="number" step="0.1" value="${st.offset[2]}" data-lp-step="oz">mm</div>
    <div class="m3-row">회전 X<input type="number" step="90" value="${st.rot[0]}" data-lp-step="rx"> Y<input type="number" step="90" value="${st.rot[1]}" data-lp-step="ry"> Z<input type="number" step="90" value="${st.rot[2]}" data-lp-step="rz">°</div>`
      : ui.ledInfo ? `<div class="m3-row">${esc(ui.ledInfo)}</div>` : ''}`;
  const manHtml = L.kind !== 'manual' ? '' : `
    <div class="m3-row">PCB <select data-lp-man="pcbKind"><option value="depth" ${sel(man.pcb.kind, 'depth')}>관측면 아래 깊이</option><option value="face" ${sel(man.pcb.kind, 'face')}>기구 면 클릭</option></select>
      ${man.pcb.kind === 'depth' ? `<input type="number" min="0.5" step="0.5" value="${man.pcb.depth}" data-lp-man="depth">mm` : `${pickBtn(ui, 'pcb', 'PCB 면 클릭')} ${man.pcb.part != null ? `<span class="mut">부품 ${man.pcb.part + 1} 면 #${man.pcb.face}</span>` : ''}`}</div>
    <div class="m3-row">발광 <select data-lp-man="side"><option value="direct" ${sel(man.side, 'direct')}>직하(관측 방향)</option><option value="left" ${sel(man.side, 'left')}>측면 왼쪽</option><option value="right" ${sel(man.side, 'right')}>측면 오른쪽</option></select></div>`;
  const open = MANUAL_OPEN || ui.pick === 'mled' || ui.pick === 'led' || ui.pick === 'ledx' || L.kind === 'manual' || (L.kind === 'step' && !fromMech);   // 직접 지정 중이면 늘 펼침
  return `<div class="m3-card m3-ledpick"><div class="m3-sub"><i class="m3-fl">1</i> LED 지정</div>
    <div class="m3-row"><button type="button" class="${L.kind === 'none' || !ready ? 'm3-primary' : ''}" data-lp-mauto title="같은 모양 부품 2개 이상 · PCB 위에 올라간 것 = LED, 발광면 = PCB 반대쪽. 도면 부품에 없으면 LED STEP 파일에서 찾음">LED 자동 선택</button> <span class="mut" title="도면·LED STEP 에서 LED 를 찾음">도면에서 찾음</span></div>
    ${stepHtml ? '' : `<div class="m3-row"><label class="shape-btn">LED STEP 불러오기<input type="file" accept=".stp,.step" hidden data-lp-file></label> <span class="mut" title="LED 가 따로 STEP 파일이면">LED 가 별도 파일</span></div>`}
    <div class="m3-row"><button type="button" data-lp-manual aria-expanded="${open}">LED 수동 선택 ${open ? '▴' : '▾'}</button> <span class="mut" title="방식을 골라 직접 지정">직접 지정</span></div>
    ${open ? `<div class="m3-ledman"><div class="m3-row"><label>방식</label><select data-lp-kind aria-label="광원 지정 방식"><option value="click" ${fromMech || ui.pick === 'mled' ? 'selected' : ''}>3D 도면에서 지정</option><option value="step" ${L.kind === 'step' && !fromMech && ui.pick !== 'mled' ? 'selected' : ''}>LED STEP 불러오기</option><option value="manual" ${sel(L.kind, 'manual')}>관측 라인 따라 직접 배치</option><option value="none" ${L.kind === 'none' && ui.pick !== 'mled' ? 'selected' : ''}>지정 안 함</option></select></div>
    ${mechHtml}${stepHtml}${manHtml}${recogHtml(m, ui)}</div>` : ''}</div>`;
}

// 가상 배치 개수 상한 = 기구 최적화 ② 와 같은 차수: max(1, min(200, ⌊L/2⌋)). 라인 없으면 200
export const virtCountMax = (line) => Math.max(1, Math.min(200, Math.floor((line?.length ?? 400) / 2)));
// 가상 배치 값 보정(순수): 개수 1~상한 정수 · 피치 ≥ 0, (개수−1)·피치 ≤ 라인 길이 · 닫힌 라인 = 피치 0(균등)
// 열: rows 1|2 · 2열 열 간격 0 이하 = 기본(0.27·W) · 상한 반폭 − 0.5 mm(0.1 내림) · 1열 = 0
export function clampVirtual(v, line = null) {
  const rows = v.rows === 2 ? 2 : 1, gm = gapMax(line);
  let rowGap = rows !== 2 ? 0 : Number.isFinite(v.rowGap) && v.rowGap > 0 ? v.rowGap : defaultRowGap(line);
  if (gm != null) rowGap = Math.min(rowGap, gm);
  const count = Math.min(virtCountMax(line), Math.max(1, Math.round(v.count)));
  let pitch = Math.max(0, Number.isFinite(v.pitch) ? v.pitch : 0);
  if (line?.closed) pitch = 0;
  else if (line && count > 1) pitch = Math.min(pitch, Math.floor((line.length / (count - 1)) * 10) / 10);
  return { count, pitch, rows, rowGap };
}
// LED STEP "배치" 행(순수 HTML, spec m3-cad-ui §4b): 불러온 STEP 배치에서 시작 — [+ LED 추가] [같은 간격으로] (+ 편집했으면 [STEP 원래대로]).
// line = 관측 라인 | null, n = 지금 빛을 내는 LED 수 | null. 삭제·이동은 LED 를 골라서(LED 속성 창)
export function stepLayoutRowHtml(st, line = null, n = null) {
  const v = st.virtual, ref = stepRefEmitter(st);
  const why = !ref ? 'LED 발광면을 먼저 지정하세요' : !line ? '관측면을 먼저 지정하세요(라인 인식 후 편집)' : '';
  const dis = why ? ` disabled title="${why}"` : '';
  const state = !v ? 'STEP 원래 배치' : Array.isArray(v.positions) ? 'STEP 에서 편집한 배치' : `기구 최적화 배치 ${rowsTxt(v)} ${v.pitch > 0 ? `피치 ${v.pitch}mm` : '균등'}`;
  return `<div class="m3-row">${n != null ? `LED ${n}개 · ` : ''}${state}</div>
    <div class="m3-row"><button type="button" data-lp-edit="add"${dis}>+ LED 추가</button> <button type="button" data-lp-edit="align"${dis}>같은 간격으로</button>${v ? ' <button type="button" data-lp-edit="orig">STEP 원래대로</button>' : ''}</div>
    <div class="m3-row mut">${why || '추가 = 가장 넓은 빈자리에 · 삭제 = 목록의 ✕ · 옮기기 = 목록에서 LED 선택'}</div>`;
}
// LED 노드 본문(순수 HTML): 인식 상태 · (LED STEP) 배치 · 배광 · 지향각 · 발광면 크기 · 광속(lm/개, 0 = 1 lm 가정) · PCB 색
// adv = LED 속성 창의 '배치·인식 (고급)' 구역 — 배치·배광·광속은 창 위쪽에 있으므로 뺀다
// 2026-11-18 사용자: 도면에서 자동으로 잡힌 발광면 크기(기준 LED) 표시 + [이 크기로] — 입력칸은 사용자가 정한 값 그대로(바로 바꾸지 않음)
const ledAutoSize = (L) => { const st = L.kind === 'step' ? L.step : null, em = st?.emitters ?? [], e = em.find((x) => x.part === st?.ref?.part && x.size) ?? em.find((x) => x.size); return e ? e.size.map((v) => +v.toFixed(2)) : null; };
const ledSizeRow = (L) => {
  const z = ledAutoSize(L), same = z && Math.abs(z[0] - L.spec.sizeX) < 0.005 && Math.abs(z[1] - L.spec.sizeY) < 0.005;
  return `<div class="m3-row"><label>발광면</label><input type="number" min="0" step="0.1" value="${L.spec.sizeX}" data-lp-spec="sizeX">×<input type="number" min="0" step="0.1" value="${L.spec.sizeY}" data-lp-spec="sizeY">mm</div>${z ? `<div class="m3-row"><label></label><span class="mut" title="LED 도면에서 자동으로 잡힌 발광면(빛 나오는 면)의 크기 · 긴 쪽 × 짧은 쪽">인식 ${z[0].toFixed(1)} × ${z[1].toFixed(1)} mm</span> <button type="button" data-lp-sizeauto="${z[0]},${z[1]}"${same ? ' disabled' : ''} title="발광면 크기를 인식된 크기로 바꿈">이 크기로</button></div>` : ''}`;
};
function ledNodeBodyHtml(m, ui, adv = false, showBeam = false, noSize = false) {   // showBeam = 노드 상세 탭(배광 모델·지향각 직접 입력)
  const L = m.light, st = L.step, v = L.kind === 'step' ? st?.virtual : null, lay = ui.lay ?? null;
  const nLed = (st?.leds ?? []).filter((i) => !(st.excluded ?? []).includes(i)).length;
  const failed = !!v && !lay?.virtual && (!!lay?.err || !!ui.line);   // 라인이 있는데 원래 배치로 돌아감(오류·메쉬 없음)
  const virtTxt = !v ? '' : lay?.virtual ? ` · 편집한 배치 ${lay.leds.length}개` : failed ? ` · <span class="warn">편집한 배치를 못 그림 — 원래 ${nLed}개로 계산</span>` : ' · 편집한 배치 <span class="mut">(관측 라인 대기)</span>';
  const status = L.kind === 'step'
    ? (st?.emitters?.length ? `LED ${st.leds.length}개 인식${st.excluded?.length ? ` · 제외 ${st.excluded.length}개` : ''}${virtTxt}` : `<span class="mut">LED 발광면을 아직 지정하지 않음</span>${virtTxt}`)
    : `직접 배치 ${rowsTxt(L.manual)}`;
  return `<div class="m3-row">${status}</div>
    ${failed ? `<div class="m3-row"><span class="warn">${esc(lay?.err ?? 'LED STEP 메쉬가 없음 — 다시 불러오세요')}</span></div>` : ''}
    ${!adv && L.kind === 'step' && st ? stepLayoutRowHtml(st, ui.line ?? null, lay?.emitters?.length ?? null) : ''}
    ${ui.ledInfo ? `<div class="m3-row mut">${esc(ui.ledInfo)}</div>` : ''}
    ${adv && !showBeam ? '' : `<div class="m3-row"><label>배광</label><select data-lp-spec="model"><option value="lambertian" ${sel(L.spec.model, 'lambertian')}>램버시안</option><option value="gaussian" ${sel(L.spec.model, 'gaussian')}>가우시안</option></select>
      지향각<input type="number" min="10" max="180" step="5" value="${L.spec.beam}" data-lp-spec="beam">°</div>`}
    ${noSize ? '' : ledSizeRow(L)}
    ${adv ? '' : ledBrightRow(L.spec, ui, m, '광속')}
    ${L.kind === 'step' ? '' : pcbRRow(L, 'PCB 반사율')}`;   // 도면 광원의 PCB = 기구 부품(부품 속성에서)
}
// 원설계 대비 변경(순수, 2026-11-02) — 위치·개수가 바뀌면 눈에 띄게. c = ledChange 결과 | null(비교 기준 없음)
export function ledChangeHtml(c) {
  if (!c) return '';
  if (!c.changed) return `<div class="m3-row mut">원설계 그대로 — ${esc(pitchText(c.pitchOrig))}</div>`;
  const parts = [c.moved ? `옮김 ${c.moved}` : '', c.added ? `추가 ${c.added}` : '', c.removed ? `없어짐 ${c.removed}` : ''].filter(Boolean).join(' · ');
  return `<div class="m3-ledchg" role="status"><b>원설계에서 변경됨</b><div>원설계 ${esc(pitchText(c.pitchOrig))}</div><div>지금 <b>${esc(pitchText(c.pitchCur))}</b></div><div class="mut">${parts} · 3D 회색 고리·그래프 △ = 원설계 위치</div></div>`;
}
// LED 목록 표(순수, 2026-11-02) — 줄 클릭 = 선택(다시 클릭 = 해제, 3D 에 표시) · ✕ = 삭제(원래 STEP 은 빛만 끔 → [되살리기])
function ledListHtml(ui, canDel) {
  const list = ui.ledList ?? [], sel = ui.led?.n ?? null, chg = !!ui.ledChange?.changed;
  if (!list.length) return '<div class="m3-row mut">LED 없음</div>';
  const row = (it) => `<tr class="${it.n === sel ? 'on' : ''}${it.excluded ? ' off' : ''}" data-lp-ledsel="${it.n}" tabindex="0" aria-selected="${it.n === sel}"><td>${it.rank ?? it.n + 1}</td><td>${num(it.s, 1)} mm</td>${chg ? `<td class="m3-ledd ${it.chg?.state ?? ''}">${esc(ledDeltaText(it.chg))}</td>` : ''}<td>${canDel ? `<button type="button" data-lp-ledx="${it.n}" title="${it.excluded ? '이 LED 다시 켜기' : '이 LED 삭제'}">${it.excluded ? '되살리기' : '✕'}</button>` : ''}</td></tr>`;
  return `<div class="m3-ledlist"><table><thead><tr><th>LED</th><th>라인 위치</th>${chg ? '<th>원설계 대비</th>' : ''}<th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
}
const n2s = (v) => String(+(+v).toFixed(2));
// 고른 LED 옮기기(순수) — 라인 방향 · 높이 · 간섭 안내
function ledMoveHtml(d) {
  const adjOn = !!(d.adj?.ds || d.adj?.dz);
  return `<div class="m3-sub">LED ${d.rank ?? d.n + 1} 옮기기 <button type="button" class="m3-link" data-lp-ledsel="" title="선택 해제(Esc)">선택 해제</button></div>
    <div class="m3-row">라인 방향 <input type="number" step="0.5" value="${n2s(d.adj?.ds ?? 0)}" data-lp-adj="ds" aria-label="이 LED 라인 방향 이동 mm"> mm 높이 <input type="number" step="0.1" value="${n2s(d.adj?.dz ?? 0)}" data-lp-adj="dz" aria-label="이 LED 높이 이동 mm"> mm ${adjOn ? '<button type="button" data-lp-adjreset>원래대로</button>' : ''}</div>
    <div class="m3-row mut">라인 방향 + = 라인 진행 쪽, 높이 + = 커버 쪽</div>
    ${(d.clash ?? []).map((t) => `<div class="m3-clash" role="alert">${esc(t)}</div>`).join('')}`;
}
// LED 노드 기본 탭(순수, 2026-11-02 정리 · 2026-11-26 밝기를 기본 탭으로) — 밝기·지향각 · 발광면 크기. 상세 = 배치 · 커버까지 거리. 발광면·배광 모델·인식 고치기는 상세 탭
function ledTabHtml(m, ui, tab) {
  const L = m.light, st = L.kind === 'step' ? L.step : null, man = L.manual, lay = ui.lay ?? null, pre = beamPreset(L.spec);
  const n = st ? (lay?.emitters?.length ?? (st.leds ?? []).filter((i) => !(st.excluded ?? []).includes(i)).length) : (man?.count ?? 0) * (man?.rows === 2 ? 2 : 1);
  const seg = BEAM_PRESETS.map(([a, t]) => `<button type="button" data-lp-beam="${a}" aria-pressed="${pre === a ? 'true' : 'false'}">${t} ${a}°</button>`).join('');
  const ready = st ? !!st.emitters?.length : true, gap = ui.ledGap, faceP = L.kind === 'manual' && man?.pcb?.kind === 'face', noGap = !Number.isFinite(gap);
  const dis = faceP ? 'PCB 를 기구 면으로 지정해서 높이는 그 면이 정함 — 광원의 ① LED 지정에서 "관측면 아래 깊이" 로 바꾸면 조절 가능' : noGap ? 'LED 앞쪽에서 커버(관측면 부품)를 찾지 못함' : '';
  const canDel = !!st && (!st.virtual || (!!stepRefEmitter(st) && !!ui.line));   // 원래 배치 = 빛 끄기, 편집한 배치 = 목록에서 삭제
  const arrange = st ? stepLayoutRowHtml(st, ui.line ?? null, n)
    : `<div class="m3-row"><b>LED ${n}개</b></div>${man.positions?.length ? `<div class="m3-row mut">기구 최적화 배치 — 위치 ${man.positions.length}개 · 개수·피치·열을 고치면 균등 배치로</div>` : ''}<div class="m3-row">개수<input type="number" min="1" step="1" value="${man.count}" data-lp-man="count" aria-label="LED 개수"> 피치<input type="number" min="0" step="0.5" value="${man.pitch}" data-lp-man="pitch" aria-label="LED 피치 mm">mm <span class="mut">(0 = 균등)</span></div>${ledRowsHtml(man, ui.line ?? null, 'man')}`;
  if (tab === 'detail') return `<div class="m3-card"><div class="m3-sub">배치</div>${ledChangeHtml(ui.ledChange)}${arrange}
      ${ledListHtml(ui, canDel)}
      ${ui.led ? ledMoveHtml(ui.led) : '<div class="m3-row mut">줄을 누르면 3D 에 표시되고 옮길 수 있음 · 3D 에서 LED 를 눌러도 됨</div>'}</div>
    <div class="m3-card"><div class="m3-sub">높이 <span class="mut">(모든 LED)</span></div>
      <div class="m3-row"><label>커버까지</label><input type="number" min="0" step="0.1" value="${numIn(gap, 1)}" data-lp-dist${dis ? ' disabled' : ''} aria-label="LED 에서 커버까지 거리 mm"> mm <span class="mut">${dis || '가장 가까운 LED 기준'}</span></div></div>
    ${ledNodeBodyHtml(m, ui, true, true, true)}`;
  // LED 위치·개수가 바뀌었으면 기본 탭에도 늘 보임(바뀐 것을 놓치지 않게)
  return `${!ready ? '<div class="m3-card"><div class="m3-row warn">LED 빛 나오는 면을 아직 모름 — 부품 리스트의 광원에서 지정하세요</div></div>' : ''}${ui.ledChange?.changed ? `<div class="m3-card">${ledChangeHtml(ui.ledChange)}</div>` : ''}
    <div class="m3-card"><div class="m3-sub">밝기·지향각 <span class="mut">(모든 LED)</span></div>${ledBrightRow(L.spec, ui, m, '밝기')}<div class="m3-seg m3-seg3" role="group" aria-label="지향각">${seg}</div>
      <div class="m3-row">직접 입력 <input type="number" min="10" max="180" step="5" data-lp-beamc value="${pre === 'custom' ? L.spec.beam : ''}" aria-label="지향각 °">°</div></div>
    <div class="m3-card"><div class="m3-sub">발광면 크기 <span class="mut">(모든 LED)</span></div>${ledSizeRow(L)}</div>`;
}
// 광원 노드(ui.pickOnly) = ① LED 지정만. LED 노드·LED 한 개 = 사양만(2026-11-04): 기본(지향각·발광면 크기) | 상세(배치·밝기·높이·배광 모델·PCB 색). 광원이 아직 없으면 ① 카드. ui = { led?(고른 LED), ledList:[{n,s,excluded}], ledGap, line, lay, pick, ledInfo }
// PCB 반사율 줄(순수) — LED STEP 의 PCB 는 부품 목록의 PCB 속성에서, 직접 배치는 LED 상세 탭에서
const pcbRRow = (L, label) => `<div class="m3-row"><label>${label}</label><input type="number" min="0" max="100" step="1" value="${+(100 * (L.pcbR ?? 0.3)).toFixed(1)}" data-lp-pcbr aria-label="PCB 반사율 %"> %</div>`;
// PCB 메뉴(순수, 2026-11-05) — 수동 선택 + 반사율. LED 는 PCB 위에 있으니 없으면 경고
// PCB 메뉴 상세 탭(2026-11-18 사용자: 일반 부품처럼) — 도면 PCB = 크기·중심 + [위치·크기 편집](그 부품의 상세 탭) · LED STEP PCB = 크기·중심(LED STEP 과 함께 움직임 → 광원의 위치 보정)
const mm = (v) => String(+(+v).toFixed(1));
const sizeTxt = (z) => `${z.map(mm).join(' × ')} mm`;
const ctrTxt = (c) => (c ? `<span class="mut" title="외곽(바운딩 박스) 중심 x, y, z mm">중심 ${c.map((v) => mm(v)).join(', ')}</span>` : '');
function pcbDetailHtml(m, ui) {
  const L = m.light, st = L.kind === 'step' ? L.step : null, info = new Map((ui.pcbInfo ?? []).map((x) => [x.i, x]));
  const rows = (m.parts ?? []).map((p, i) => {
    if (p.role !== 'pcb') return '';
    const x = info.get(i);
    return `<div class="m3-card"><div class="m3-sub">${esc(p.name)} <span class="mut">도면 부품</span></div><div class="m3-row"><label>크기</label>${x ? sizeTxt(x.size) : '<span class="mut">—</span>'}</div><div class="m3-row"><label>위치</label>${ctrTxt(x?.center)}</div><div class="m3-row"><button type="button" data-lp-pcbopen="${i}" title="이 PCB 부품의 상세 탭(위치·크기·접촉면)을 엶">위치·크기 편집</button></div></div>`;
  }).join('');
  const sp = st && !st.fromMech && st.pcb >= 0 ? ui.stepPcbInfo ?? null : null;
  const stepCard = st && !st.fromMech && st.pcb >= 0 ? `<div class="m3-card"><div class="m3-sub">LED STEP PCB <span class="mut">LED 파일 안</span></div><div class="m3-row"><label>크기</label>${sp ? sizeTxt(sp.size) : '<span class="mut">—</span>'}</div><div class="m3-row"><label>위치</label>${ctrTxt(sp?.center)}</div><div class="m3-row"><button type="button" data-lp-ledpos title="LED STEP 파일 안의 PCB 는 LED 와 한 몸 — 광원의 [위치 보정]으로 함께 옮김">LED 와 함께 옮기기</button></div></div>` : '';
  return rows || stepCard ? `${rows}${stepCard}` : '<div class="m3-card"><div class="mut">PCB 가 없음 — 기본 탭에서 지정</div></div>';
}
export function pcbPanelHtml(m, ui) {
  if (LP_TAB.pcb === 'detail') return `<div class="m3-h">PCB</div>${tabsHtml('pcb')}<div class="m3-edit" role="tabpanel">${pcbDetailHtml(m, ui)}</div>`;
  const L = m.light, names = pcbNames(m), wait = ui.pick === 'mpcb', st = L.kind === 'step' ? L.step : null;
  const PN = partNames(m.parts ?? []), rows = (m.parts ?? []).map((p, i) => (p.role !== 'pcb' ? '' : `<div class="m3-row"><label>${esc(PN[i])}</label><input type="number" min="0" max="100" step="1" value="${+(100 * (p.finish?.R ?? 0.3)).toFixed(1)}" data-m3-pcbr data-i="${i}" aria-label="${esc(p.name)} 반사율 %"> %</div>`)).join('');
  const stepRow = st && !st.fromMech && st.pcb >= 0 ? pcbRRow(L, 'LED STEP PCB') : '';
  return `<div class="m3-h">PCB</div>${tabsHtml('pcb')}<div class="m3-edit" role="tabpanel"><div class="m3-card m3-untrace pcb"><div class="m3-sub">PCB 지정</div>
    <div class="m3-row">${pickBtn(ui, 'mpcb', wait ? '클릭 대기 중 — 끝내기' : 'PCB 수동 선택')}</div>
    <div class="m3-row">${names.length ? `<span class="mut">PCB: ${esc(names.join(', '))}</span>` : '<span class="m3-pcbwarn">⚠ PCB 없음 — LED 받침 판을 고르세요</span>'}</div>
    ${wait ? '<div class="mut m3-note">3D 에서 PCB 부품 클릭 · 다시 클릭 = 해제 · 여러 장 가능</div>' : ''}
    ${names.length ? `<label class="m3-sw"><input type="checkbox" data-lp-pcboff${pcbAllOff(m) ? ' checked' : ''}> 광선 추적 제외 <span class="mut">PCB 가 없는 것처럼 빛이 지나감</span></label>` : ''}</div>
  ${rows || stepRow ? `<div class="m3-card"><div class="m3-sub">PCB 면 반사율</div>${rows}${stepRow}<div class="mut">확산 반사면으로 계산 · 기구 최적화에서 면을 바꾸지 않음</div></div>` : ''}</div>`;
}
export function renderPcbProps(el, m, ui, h) {
  el.innerHTML = pcbPanelHtml(m, ui);
  wireTabs(el, 'pcb', () => renderPcbProps(el, m, ui, h));
  on(el, '[data-lp-pcbopen]', 'click', (x) => h.onGoNode?.(`part:${x.dataset.lpPcbopen}`, 'detail'));
  on(el, '[data-lp-ledpos]', 'click', () => h.onGoNode?.('light'));
  wirePick(el, ui, h);
  on(el, '[data-lp-pcbr]', 'change', (x) => h.onPcbR(x.value));
  on(el, '[data-m3-pcbr]', 'change', (x) => h.onPartPcbR(+x.dataset.i, x.value));
  on(el, '[data-lp-pcboff]', 'change', (x) => h.onPcbOff(x.checked));
}
export function ledPanelHtml(m, ui) {
  if (m.light.kind === 'none' || ui.pickOnly) return `<div class="m3-h">속성 · 광원</div>${ledPickCardHtml(m, ui, m.light.kind === 'step' ? !!m.light.step?.emitters?.length : m.light.kind !== 'none')}`;
  return `<div class="m3-h">속성 · LED</div>${tabsHtml('leds')}<div class="m3-edit" role="tabpanel">${ledTabHtml(m, ui, LP_TAB.leds)}</div>`;
}
// 직접 배치 입력 연결(광원 노드·LED 속성 창 공용)
const wireManual = (el, h) => on(el, '[data-lp-man]', 'change', (x) => { const k = x.dataset.lpMan; if (k === 'pcbKind' || k === 'side') h.onManual(k, x.value); else if (k === 'rows') h.onManual(k, +x.value); else { const v = readNum(x); if (v != null) h.onManual(k, v); } });
// LED 노드: ui.led 가 있으면 LED 속성 창(선택한 LED), 없으면 노드 내용 + LED 고르기 ◀ ▶
// ui = { pick, ledInfo, line?, lay?(stepLayout 결과 — 실제 배치·err), led?, ledTotal? }
// h = { onLedSpec(key,val), onPcbR(%), onPick(mode|null), onLedEdit(add|align|orig), onManual(key,val), onLedSel(n|null), onLedBeam(°), onLedDist(mm), onLedAdjust(n, {ds,dz}|null), onLedExclude(n) }
let LAST_LED = null;
export function renderLedProps(el, m, ui, h) {
  const d = ui.led ?? null;
  if (d && d.n !== LAST_LED) LP_TAB.leds = 'detail';   // LED 를 고르면 옮기는 칸이 있는 상세 탭으로
  LAST_LED = d?.n ?? null;
  el.innerHTML = ledPanelHtml(m, ui);
  el.querySelector('.m3-ledlist tr.on')?.scrollIntoView?.({ block: 'nearest' });   // 3D 에서 고른 LED·방금 추가한 LED 가 목록에 보이게
  wireTabs(el, 'leds', () => renderLedProps(el, m, ui, h));
  wireSections(el);
  wirePick(el, ui, h);
  on(el, '[data-lp-spec]', 'change', (x) => {
    const k = x.dataset.lpSpec;
    if (k === 'model') { h.onLedSpec(k, x.value); return; }
    const val = readNum(x);
    if (k === 'fluxLm') { h.onLedBright?.(val ?? 0); return; }   // 밝기(지금 단위 lm | cd) · 빈칸 = 0(상대값)
    if (val != null) h.onLedSpec(k, val);
  });
  on(el, '[data-lp-unit]', 'change', (x) => h.onLedUnit?.(x.value));
  on(el, '[data-lp-pcbr]', 'change', (x) => h.onPcbR(x.value));
  on(el, '[data-lp-sizeauto]', 'click', (x) => { const [a, b] = x.dataset.lpSizeauto.split(',').map(Number); h.onLedSize?.(a, b); });
  on(el, '[data-lp-mauto]', 'click', () => h.onMechAuto?.());
  on(el, '[data-lp-kind]', 'change', (x) => h.onLightKind(x.value));
  on(el, '[data-lp-manual]', 'click', () => { MANUAL_OPEN = !MANUAL_OPEN; renderLedProps(el, m, ui, h); });
  on(el, '[data-lp-mclear]', 'click', () => h.onMechLightClear?.());
  on(el, '[data-lp-file]', 'change', (x) => { const f = x.files?.[0]; if (f) h.onLedFile(f); x.value = ''; });
  on(el, '[data-lp-step]', 'change', (x) => { const v = readNum(x); if (v != null) h.onStep(x.dataset.lpStep, v); });
  on(el, '[data-lp-edit]', 'click', (x) => h.onLedEdit?.(x.dataset.lpEdit));   // add | align | orig
  wireManual(el, h);
  on(el, '[data-lp-ledsel]', 'click', (x) => { const v = x.dataset.lpLedsel; h.onLedSel?.(v === '' || +v === d?.n ? null : +v); });   // 고른 줄 다시 클릭 = 해제
  el.querySelectorAll('[data-lp-ledx]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); h.onLedExclude?.(+b.dataset.lpLedx); }));   // 삭제 — 줄 선택으로 번지지 않게
  on(el, '[data-lp-beam]', 'click', (x) => h.onLedBeam?.(+x.dataset.lpBeam));
  on(el, '[data-lp-beamc]', 'change', (x) => { const a = readNum(x); if (a != null) h.onLedBeam?.(a); });
  on(el, '[data-lp-dist]', 'change', (x) => { const g = readNum(x); if (g != null) h.onLedDist?.(g); });
  if (d) {
    on(el, '[data-lp-adj]', 'change', () => { const g = (k) => readNum(el.querySelector(`[data-lp-adj="${k}"]`)) ?? 0; h.onLedAdjust?.(d.n, { ds: g('ds'), dz: g('dz') }); });
    on(el, '[data-lp-adjreset]', 'click', () => h.onLedAdjust?.(d.n, null));
  }
}

// LED 밝기 줄(2026-11-26): 단위 mcd(새 프로젝트 기본) | cd | lm/개. 광도면 지향각에 맞춘 광속을 옆에(지향각을 바꾸면 광도 그대로 · 광속 다시 계산). 빈칸 = 1 lm 가정
const fmtLm = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
function ledBrightRow(spec, ui, m, label) {
  const u = spec.lumUnit ?? 'lm', cd = isIntensity(u), v = ledBrightValue(spec);
  const opt = (k, t) => `<option value="${k}"${u === k ? ' selected' : ''}>${t}</option>`;
  const unit = `<select data-lp-unit aria-label="밝기 단위" title="LED 사양서 단위로 — 광도(mcd·cd)면 지향각에 맞춰 광속(lm)으로 바꿔 계산">${opt('mcd', 'mcd')}${opt('cd', 'cd')}${opt('lm', 'lm/개')}</select>`;
  const conv = cd && spec.fluxLm > 0 ? ` <span class="mut" title="광속 = 광도 × 배광 입체각(지향각 ${spec.beam}°) — 지향각을 바꾸면 다시 계산">≈ ${fmtLm(spec.fluxLm)} lm</span>` : '';
  return `<div class="m3-row"><label>${label}</label><input type="number" min="0" step="${u === 'cd' ? 0.1 : 1}" value="${v}" data-lp-spec="fluxLm" aria-label="LED 1개 ${cd ? `광도 ${u}` : '광속 lm'}"> ${unit}${conv} <span data-lp-lum>${ledLumHtml(spec, ui.photometry ?? null, m.observe?.targetLum)}</span></div>`;
}
// LED 광속 옆 예상 휘도(2026-11-11) — 입력한 lm 과 지금 설계의 광 효율로(계산 다시 안 함). 목표가 있으면 비교
export function ledLumHtml(spec, ph, targetLum) {
  const f = spec?.fluxLm ?? 0;
  if (!(f > 0)) return '<span class="mut" title="휘도는 광속에 비례 — 1 lm 가정 휘도 × 실제 광속 = 실제 휘도. 데이터시트 광속(lm)을 넣으면 정확한 휘도와 밝기 목표 판정">0 = 1 lm 가정(휘도는 광속에 비례 · 판정 안 함)</span>';
  const v = lumFor(ph, f);
  if (v == null) return '<span class="mut">예상 휘도 — 시뮬레이션 계산 뒤 표시</span>';
  const li = Math.floor(v + 1e-9), ti = targetLum > 0 ? Math.floor(targetLum + 1e-9) : null;
  return `→ 예상 휘도 <b>${li} cd/m²</b>${ti == null ? '' : ` <span class="${li >= ti ? 'ok' : 'bad'}">(목표 ${ti} ${li >= ti ? '✓' : '✕'})</span>`} <span class="mut">정면 ±10°</span>`;
}
// 계산이 진행되는 동안 예상 휘도만 새 값으로(속성 창 전체를 다시 그리지 않음)
export function refreshLedLum(el, m, ph) {
  for (const c of el?.querySelectorAll?.('[data-lp-lum]') ?? []) { const h = ledLumHtml(m.light.spec, ph, m.observe?.targetLum); if (c.innerHTML !== h) c.innerHTML = h; }
}
// 밝기 목표 아래 필요 광속 줄(2026-11-11) — 결과 카드는 좁은 화면 배치에서 잘 안 보여 목표를 넣는 자리에도 보여 줌
export function obsNeedHtml(O, ph) {
  if (!(O?.targetLum > 0)) return '';
  const t = needText(requiredFlux(ph, O.targetLum));
  return t ? `<b>${t}</b> <span class="mut">(정면 ±10° · 지금 설계 기준)</span>` : '<span class="mut">필요 광속 — 시뮬레이션 계산 뒤 표시</span>';
}
// 관측면 노드: 면 클릭(추가/제거) · 라인 인식 결과 · 관측 방향 · 원뿔 · 집계 격자 · 가장자리 제외
// ui = { pick, lineInfo, lineErr, auto:{cellS,cellW,winS}|null, dir }, h = { onPick, onClearObs(), onRetryLine(), onObsDir(v|null), onObs(key, v|null) }
// ③ 목표 표의 '지금' 칸만 새 계산값으로(2026-11-07) — 속성 창 전체를 다시 그리지 않음(입력 중인 목표 칸·스크롤 유지).
// 전에는 창을 연 순간의 값에 멈춰 결과 창과 달랐음. 반환 = 바꾼 칸 수
export function refreshObsNow(el, m, stats, photometry = null) {
  const cells = el?.querySelectorAll?.('[data-lp-now]') ?? [];
  if (!cells.length) return 0;
  const tmp = el.ownerDocument.createElement('div');
  renderObserveProps(tmp, m, { result: stats ?? null, photometry }, {});
  let n = 0;
  for (const c of cells) { const f = tmp.querySelector(`[data-lp-now="${c.dataset.lpNow}"]`); if (f && c.innerHTML !== f.innerHTML) { c.innerHTML = f.innerHTML; n++; } }
  return n;
}
// 관측면 상세 탭(순수, 2026-11-26 사용자: simple-ui 규칙으로 다시 짧게) — 보는 범위 · 해상도(칸, 균일도와 2D 광량 분포 같은 격자) · 오차 목표. 보는 방향·설계 점검 기준은 접기. 설명은 툴팁
export function obsDetailHtml(O, C, ui) {
  const nF = O.faces?.length ?? 0, ed = edgeNote(O, ui.auto), narrow = ed !== '판정에서 뺌';
  const dir = nF ? secHtml('obsdir', '보는 방향', O.dir ? '직접' : '자동', `<div class="m3-row">x<input type="number" step="0.1" value="${numIn(ui.dir?.[0], 3)}" data-lp-dir="0"> y<input type="number" step="0.1" value="${numIn(ui.dir?.[1], 3)}" data-lp-dir="1"> z<input type="number" step="0.1" value="${numIn(ui.dir?.[2], 3)}" data-lp-dir="2"> ${O.dir ? '<button data-lp-dirauto>자동으로</button>' : ''}</div>`) : '';
  const chk = secHtml('obschk', '설계 점검 기준', `살 ${C.minWall} mm · 새는 빛 ${num(C.maxLeak * 100, 0)}%`, `<div class="m3-row"><label>최소 살두께</label><input type="number" min="0.1" step="0.1" value="${C.minWall}" data-lp-chk="minWall"> mm</div>
      <div class="m3-row"><label>최소 도달률</label><input type="number" min="0" max="100" step="5" value="${num(C.minReach * 100, 0)}" data-lp-chk="minReach" data-lp-pct>%</div>
      <div class="m3-row"><label>새는 빛 한도</label><input type="number" min="0" max="100" step="5" value="${num(C.maxLeak * 100, 0)}" data-lp-chk="maxLeak" data-lp-pct>%</div>`);
  return `<div class="m3-card"><div class="m3-sub">보는 범위</div>
      <div class="m3-row"><label title="균일도·2D 분포에 적용 · 기본 30 · 광택·투명·금속·흑색 면은 이 각도로 거름 · Milky·반투과는 산란 세기만큼 넓힘(진하고 두꺼울수록 모든 각도) · 백색 확산은 모든 각도 · 좁히면 정면 외관에 가깝지만 계산 노이즈 큼 · 휘도·필요 광속은 항상 ±10°">보는 각도 ±</label><input type="number" min="2" max="90" step="1" value="${O.cone}" data-lp-obs="cone">°</div>
      <div class="m3-row"><label title="테두리 근처는 균일도 판정에서 뺌 · 폭 5 mm 미만인 좁은 면은 폭의 10% 까지만 뺌">가장자리 제외</label><input type="number" min="0" step="0.1" value="${O.edgeExcl}" data-lp-obs="edgeExcl">mm${narrow ? ` <span class="mut">${ed}</span>` : ''}</div>
      <div class="m3-row"><label title="관측면에서 보는 방향으로 띄운 평면(스크린)에서 균일도·2D 분포를 잼 · 빈칸 = 면 위 · 스크린 조도라 보는 각도는 안 거름 · 2D 는 면보다 넓게 그려 퍼짐(Milky 확산 등)을 보여 줌 · 판정은 면 범위 안 · 원통 옆면은 안 됨">관측 거리</label><input type="number" min="0" step="10" value="${O.dist ?? ''}" placeholder="면 위" data-lp-obs="dist" data-lp-auto>mm</div>
      ${O.dist > 0 ? `<div class="m3-row"><label title="가상 관측면(3D 점선)을 관측면 양옆으로 넓히는 폭 · 빈칸 = 자동(거리와 면 폭×5 중 작은 값) · 링은 중심까지만 · 판정은 면 범위(3D 실선) 안">스크린 넓힘 ±</label><input type="number" min="0" step="5" value="${O.screenW ?? ''}" placeholder="자동" data-lp-obs="screenW" data-lp-auto>mm</div>` : ''}</div>
    <div class="m3-card"><div class="m3-sub" title="빈칸 = 화질에 맞춰 자동">해상도 · 오차</div>
      <div class="m3-row"><label title="해상도 = 칸 크기 길이×폭(빈칸 = 자동) — 균일도 판정과 2D 광량 분포가 같은 해상도로 계산 · 작을수록 자세하지만 오래 걸림 · 2D 광량 제목줄에 지금 값">해상도</label>길이<input type="number" min="0.2" step="0.5" value="${O.cellS ?? ''}" placeholder="${autoPh(ui.auto?.cellS)}" data-lp-obs="cellS" data-lp-auto> × 폭<input type="number" min="0.1" step="0.1" value="${O.cellW ?? ''}" placeholder="${autoPh(ui.auto?.cellW)}" data-lp-obs="cellW" data-lp-auto>mm</div>
      <div class="m3-row"><label title="결과 격자를 이웃 칸과 섞어 매끄럽게 · 균일도 판정·2D·1D 에 모두 적용 · LightTools 수신기 기본(smoothing 3 bin)과 비교할 때 켬 · 광속·효율은 그대로 · 기본 3칸 1:2:1(LT 와 가장 비슷)">Data smoothing</label><select data-lp-smooth>${[['', '끔'], ['box3', '3칸 평균'], ['tri3', '3칸 1:2:1']].map(([v, t]) => `<option value="${v}"${(O.smooth ?? 'tri3') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="m3-row"><label title="폭 균일도를 볼 때 길이 방향으로 묶는 길이(빈칸 = 자동)">폭 판정 창</label><input type="number" min="1" step="1" value="${O.winS ?? ''}" placeholder="${autoPh(ui.auto?.winS)}" data-lp-obs="winS" data-lp-auto>mm</div>
      <div class="m3-row"><label title="이 오차 이하가 되면 계산을 멈춤(작을수록 오래 걸림)">오차 목표</label><input type="number" min="0.2" max="20" step="0.5" value="${num((O.targetNoise ?? 0.01) * 100, 1)}" data-lp-tgt="targetNoise" data-lp-pct>%</div></div>
    ${dir}${chk}`;
}
export function renderObserveProps(el, m, ui, h) {
  const O = m.observe, C = m.checks ?? {}, R = ui.result ?? null, tab = LP_TAB.obs;
  const vd = (v, tg, se) => uVerdict(v, tg, se, R?.relNoise);
  const pass = (v, tg, se) => (Number.isFinite(v) ? `<b class="${vd(v, tg, se)}">${fmtJudge(v)}</b>` : '<span class="mut">–</span>');
  const verdict = (v, tg, se) => (!Number.isFinite(v) ? '' : vd(v, tg, se) === 'near' ? ' <span class="near" title="목표와의 차이가 노이즈보다 작음">≈ 근처</span>' : v + 1e-9 >= tg ? ' <span class="ok">✓</span>' : ` <span class="bad" title="목표까지 ${(tg - v).toFixed(2)}">✕</span>`);
  const ln = ui.line ?? null, nF = O.faces.length;
  const state = !nF ? '<span class="warn">아직 지정 안 함</span>' : ui.lineErr ? `<span class="warn">면 ${nF}개 · 라인 인식 실패</span>` : ln ? `<b>면 ${nF}개</b> · ${esc(ui.lineInfo ?? '')}` : `면 ${nF}개 · <span class="mut">라인 인식 중</span>`;
  // 기본 탭(2026-10-30 정리, 2026-11-03 목표 통합): ① 어디를 보나(면 지정·상태) ② 목표와 지금 결과(한 표) · 밝기 목표
  const basic = `<div class="m3-card"><div class="m3-sub"><i class="m3-fl">2</i> 관측면 지정 <span class="mut" title="빛이 고르게 보여야 하는 면">ⓘ</span></div>
      <div class="m3-row">${state}</div>
      <div class="m3-row">${pickBtn(ui, 'obs', ui.pick === 'obs' ? '클릭 대기 중 — 끝내기(Esc)' : nF ? '면 다시 지정 (더하기·빼기)' : '👁 3D 에서 면 클릭', nF ? '3D 의 하늘색 테두리 = 관측면 · 화살표 = 보는 방향 · 같은 면을 다시 클릭 = 빼기' : '')} ${nF ? '<button data-lp-clear>모두 지우기</button>' : ''} ${ui.lineErr ? '<button data-lp-reline>라인 다시 인식</button>' : ''}</div>
      ${nF ? '' : '<div class="m3-row mut" title="예: 확산판·도광판의 윗면(사람이 보는 면)을 3D 에서 클릭">3D 에서 보는 면을 클릭</div>'}
      ${ui.lineErr ? `<div class="m3-row warn">${esc(ui.lineErr)}</div>` : ''}</div>
    <div class="m3-card m3-goal"><div class="m3-sub"><i class="m3-fl">3</i> 목표 설정 <span class="mut">기본 80% · 변경 가능</span></div>
      <table class="m3-cmp m3-obs-t" title="균일도 = 가장 어두운 곳 ÷ 가장 밝은 곳 (1 = 완전히 고름)"><tr><th></th><th>목표</th><th>지금${O.faces.length ? '' : ' <span class="mut">(관측면 먼저)</span>'}</th></tr>
        <tr><th>길이 균일도</th><td><input type="number" min="0" max="100" step="1" value="${+(O.targetLen * 100).toFixed(1)}" data-lp-tgt="targetLen" data-lp-pct aria-label="길이 균일도 목표 %">%</td><td data-lp-now="len">${pass(R?.Ulen, O.targetLen, R?.seLen)}${verdict(R?.Ulen, O.targetLen, R?.seLen)}</td></tr>
        <tr><th>폭 균일도</th><td><input type="number" min="0" max="100" step="1" value="${+(O.targetWid * 100).toFixed(1)}" data-lp-tgt="targetWid" data-lp-pct aria-label="폭 균일도 목표 %">%</td><td data-lp-now="wid">${pass(R?.Uwid, O.targetWid, R?.seWid)}${verdict(R?.Uwid, O.targetWid, R?.seWid)}</td></tr></table>
      
      <div class="m3-row"><label>밝기 목표</label><input type="number" min="0" step="10" value="${O.targetLum ?? ''}" placeholder="없음" data-lp-tgt="targetLum" data-lp-auto aria-label="평균 휘도 목표 cd/m²"> cd/m² <span class="mut" title="선택 · 합격 판정은 LED 밝기(lm) 입력 시">선택</span></div>
      <div class="m3-row" data-lp-now="need">${obsNeedHtml(O, ui.photometry ?? null)}</div></div>`;
  const detail = obsDetailHtml(O, C, ui);
  const dSum = [O.dir ? '방향 지정' : '', O.cone !== 30 ? `원뿔 ±${O.cone}°` : '', O.dist > 0 ? `거리 ${O.dist} mm` : ''].filter(Boolean).join(' · ');
  el.innerHTML = `<div class="m3-h">속성 · 관측면</div>${tabsHtml('obs', dSum)}<div class="m3-edit" role="tabpanel">${tab === 'basic' ? basic : detail}</div>`;
  wireTabs(el, 'obs', () => renderObserveProps(el, m, ui, h));
  wireSections(el);   // 보는 방향·점검 기준 접기
  wirePick(el, ui, h);
  on(el, '[data-lp-smooth]', 'change', (x) => h.onObs('smooth', x.value));   // 결과 평활 '' | box3 | tri3 (2026-12-08)
  on(el, '[data-lp-obs]', 'change', (x) => { const v = readNum(x); if (v != null || 'lpAuto' in x.dataset) h.onObs(x.dataset.lpObs, v); });   // 자동 칸은 빈칸 = null
  const val = (x) => { const v = readNum(x); return v == null ? null : 'lpPct' in x.dataset ? v / 100 : v; };
  on(el, '[data-lp-tgt]', 'change', (x) => { const v = val(x); if (v != null || 'lpAuto' in x.dataset) h.onTarget?.(x.dataset.lpTgt, v); });   // 밝기 목표는 빈칸 = 없음
  on(el, '[data-lp-chk]', 'change', (x) => { const v = val(x); if (v != null) h.onCheckParam?.(x.dataset.lpChk, v); });
  on(el, '[data-lp-clear]', 'click', () => h.onClearObs());
  on(el, '[data-lp-dir]', 'change', () => {
    const xs = [0, 1, 2].map((k) => el.querySelector(`[data-lp-dir="${k}"]`));
    if (xs.some((x) => x.value.trim() === '')) return;   // 세 칸 모두 있어야 함
    const v = xs.map((x) => +x.value);
    if (v.every(Number.isFinite) && Math.hypot(...v) > 1e-6) h.onObsDir(v);
  });
  on(el, '[data-lp-reline]', 'click', () => h.onRetryLine());
  on(el, '[data-lp-dirauto]', 'click', () => h.onObsDir(null));
}

// 반사 소재 DB 관리(spec P4 §2.3e, 목표 노드) — 이름·종류·R·상한·상태·측정 수. 사용자 항목 = 이름·R·상한 편집·측정값 추가·삭제,
// 공용 항목 = 읽기 전용 + [복사]. 특수 처리 = 상한만. ui = { addFor: 측정값 추가 중인 id }
const KIND_SHORT = { whiteDiffuse: '확산', metal: '경면' };
const pc0 = (v) => (v == null ? '—' : num(v * 100, 1).replace(/\.0$/, ''));
export function reflDbHtml(cat, ui = {}) {
  const cell = (e, k) => (e[k] == null ? '—' : e.origin !== 'user' ? pc0(e[k]) : `<input type="number" min="0" max="100" step="0.1" value="${pc0(e[k])}" data-lp-cat="${esc(e.id)}" data-lp-catk="${k}" aria-label="${esc(e.name)} ${k === 'R' ? '기본' : '상한'} 반사율">`);
  const row = (e) => {
    const u = e.origin === 'user', id = esc(e.id);
    const name = u ? `<input value="${esc(e.name)}" data-lp-catname="${id}" aria-label="소재 이름" size="12">` : esc(e.name);
    const act = u ? `<button data-lp-dbadd="${id}" title="측정값 추가">＋측정</button><button data-lp-dbdel="${id}" title="삭제">삭제</button>` : `<button data-lp-dbcopy="${id}" title="사용자 사본 만들기">복사</button>`;
    const add = u && ui.addFor === e.id ? `<tr><td colspan="7"><div class="m3-row">값 <input data-lp-addv placeholder="85.5, 86.1" size="10" aria-label="측정 반사율 %(쉼표로 여러 값)">% <select data-lp-addc aria-label="측정 조건">${MEAS_CONDS.map((c) => `<option>${c}</option>`).join('')}</select>
      메모 <input data-lp-addn size="8" aria-label="메모"> <button data-lp-addok="${id}">추가</button><button data-lp-addno>취소</button></div></td></tr>` : '';
    return `<tr><th>${e.special ? '특수 · ' : ''}${name}</th><td>${KIND_SHORT[e.kind] ?? e.kind}</td><td>${cell(e, 'R')}</td><td>${cell(e, 'max')}</td><td>${u ? '사용자 · ' : ''}${reflStatusText(e)}</td><td>${e.nSamples ?? 0}</td><td>${act}</td></tr>${add}`;
  };
  return `<div class="m3-sub">반사 소재 DB <span class="mut">반사율 % · 불투명 부품 상한 · 기구 최적화 ④ 후보 · 공용은 [복사] 후 수정</span></div>
    <div class="m3-cat-wrap"><table class="m3-cmp m3-cat"><tr><th>소재</th><th>종류</th><th>R</th><th>상한</th><th>상태</th><th>측정</th><th></th></tr>${cat.map(row).join('')}</table></div>
    <div class="m3-row"><button data-lp-dbexp>내보내기</button><label class="m3-file"><span>불러오기</span><input type="file" accept=".json,application/json" data-lp-dbimp hidden></label></div>`;
}
const DB_ADD = new WeakMap();   // 패널 요소 → 측정값 추가 중인 id

// 반사 소재 DB(편집·측정값 추가·복사·삭제·내보내기·불러오기) — 부품 상세 탭(불투명 부품)에 붙임. redraw = 다시 그리기(측정값 추가 양식 열고 닫기)
export function renderReflDb(el, cat, h, redraw) {
  el.innerHTML = reflDbHtml(cat, { addFor: DB_ADD.get(el) ?? null });
  on(el, '[data-lp-cat]', 'change', (x) => { const v = readNum(x); if (v != null) h.onCatalog?.(x.dataset.lpCat, x.dataset.lpCatk, v / 100); });
  const again = (id) => { DB_ADD.set(el, id); redraw ? redraw() : renderReflDb(el, cat, h); };
  on(el, '[data-lp-catname]', 'change', (x) => { if (x.value.trim()) h.onReflDb?.('rename', x.dataset.lpCatname, x.value.trim()); });
  on(el, '[data-lp-dbadd]', 'click', (x) => again(DB_ADD.get(el) === x.dataset.lpDbadd ? null : x.dataset.lpDbadd));
  on(el, '[data-lp-addno]', 'click', () => again(null));
  on(el, '[data-lp-addok]', 'click', (x) => {
    const g = (k) => el.querySelector(`[data-lp-${k}]`)?.value ?? '', f = { values: g('addv'), cond: g('addc'), note: g('addn') };
    DB_ADD.set(el, null);
    const err = h.onReflDb?.('samples', x.dataset.lpAddok, f);
    if (err) { again(x.dataset.lpAddok); el.querySelector('[data-lp-addv]').value = f.values; el.querySelector('[data-lp-addn]').value = f.note; }
  });
  on(el, '[data-lp-dbdel]', 'click', (x) => { const e = cat.find((c) => c.id === x.dataset.lpDbdel); if (globalThis.confirm?.(`"${e?.name ?? x.dataset.lpDbdel}" 을 반사 소재 DB 에서 삭제할까요? 이 소재를 쓰는 부품은 "없는 소재" 로 표시됩니다.`)) h.onReflDb?.('remove', x.dataset.lpDbdel); });
  on(el, '[data-lp-dbcopy]', 'click', (x) => h.onReflDb?.('copy', x.dataset.lpDbcopy));
  on(el, '[data-lp-dbexp]', 'click', () => h.onReflDb?.('export'));
  on(el, '[data-lp-dbimp]', 'change', async (x) => { const f = x.files?.[0]; if (!f) return; const t = await f.text(); x.value = ''; h.onReflDb?.('import', null, t); });
}
