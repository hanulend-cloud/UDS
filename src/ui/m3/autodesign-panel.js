// 기구 최적화 카드 — spec P4 §3. 체크 5개(①~⑤) · ③·④ 대상 부품 · [실행]/[중지] · 진행 · 현재|최적 비교 · [적용][취소][되돌리기][STEP]
import { fmtJudge, fmtMilky, fmtTg, fmtDp, flU, passChance, CHANCE_MAYBE } from '../../engine/mech3d/tally.js';
import { FB_COL, histTableHtml } from './opt-dash.js';
import { shapeCasesHtml } from './shape-cases.js';
import { stepRefEmitter } from '../../engine/mech3d/virtual-leds.js';   // 가상 배치 기준 LED(엔진과 같은 규칙)
import { setPartFinish } from '../../engine/mech3d/materials.js';
import { FINISH_GRADES, gradeOf, DEFAULT_FINISH_CATALOG } from '../../engine/mech3d/housing-led.js';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');

// Milky 상한 입력 — 0.5~10 으로 자름(눈금 A: 10 = 50% 가림). 빈칸·0·음수·NaN = null(기본값)
export const clampCap = (v) => (Number.isFinite(v) && v > 0 ? Math.min(10, Math.max(0.5, v)) : null);
// 상한 기본값 = 10(눈금 A 2026-11-20 — 이전 5 와 같은 50% 가림) — spec §2.1a
export const capDefault = () => 10;
// ④ 보완 계산 후보 — 현재보다 높은 등급 중 가장 낮은 것(없으면 null)
// ④ 보완 안내용 면 처리: 같은 종류(없으면 백색)에서 반사율 +0.10 이상 중 가장 낮은 것, 없으면 그 종류 최고(현재보다 높을 때만).
//   실측: 백색 85 → 95 % 가 길이·폭 모두 개선, 경면 88 % 는 폭 균일도 를 낮춤 — 종류를 바꾸지 않는다
//   pool = 고를 수 있는 등급(소재 상한 안 · 특수 허용 시 특수 포함 — finishCandidatesFor), 기본 = 전체 등급
export const nextFinish = (cur, pool = FINISH_GRADES) => {
  const kind = cur?.kind === 'metal' || cur?.kind === 'specular' ? cur.kind : 'whiteDiffuse', R = cur?.R ?? 0;   // 광택면(2026-11-30)도 종류 그대로(등급 없음 → 안내 없음)
  const same = pool.filter((x) => x.kind === kind && x.R > R + 1e-9).sort((a, b) => a.R - b.R);
  return same.find((x) => x.R >= R + 0.1 - 1e-9) ?? same.at(-1) ?? null;
};
// 전체 진행률 — 단계 무게(현재안 15 · ② 35 · ⑤ 20 · ④ 20 · ③ 50 · ① 35 · 최종 35)를 켠 단계로 정규화. 순서 = 실행 순서
const STAGE_W = [['current', 15], ['leds', 35], ['height', 20], ['housing', 20], ['milky', 35], ['shape', 50], ['verify', 35]];   // 엔진 실행 순서와 같게 · 최종 판정(화면 화질, 몇 분) = 35(예전 10 — 98% 에서 몇 분 멈춰 보였음, 2026-11-12)
export function overallFrac(stages, stage, frac) {
  const ws = STAGE_W.filter(([k]) => k === 'current' || k === 'verify' || !!stages?.[k]), total = ws.reduce((s, [, w]) => s + w, 0), i = ws.findIndex(([k]) => k === stage);
  if (i < 0) return 0;
  const before = ws.slice(0, i).reduce((s, [, w]) => s + w, 0), f = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0));
  return Math.min(1, (before + ws[i][1] * f) / total);
}
// 초기 위치 지도 계산 속도는 뒤 단계의 시간 예측에 부적합하다.
export const etaText = (elapsedMs, frac) => {   // 90 초 넘으면 분 단위(2026-11-12)
  if (!(elapsedMs >= 60000 && frac >= 0.5 && frac < 0.98)) return '';
  const sec = Math.max(1, Math.round((elapsedMs * (1 - frac)) / frac / 1000));
  return sec > 90 ? `남은 약 ${Math.round(sec / 60)}분` : `남은 약 ${sec}초`;
};
// ① 현재안 재사용 — 점진 계산이 같은 장면(집계 격자 G 동일)에서 노이즈 목표에 도달('done')했으면 { stats, eff }, 아니면 null
export function reusableCurrent(snap, G) {
  const s = snap?.stats, eff = snap?.photometry?.eff;
  if (snap?.state !== 'done' || !snap.sceneKey || snap.G !== G || !s || s.empty || !(s.relNoise <= snap.targetNoise) || !Number.isFinite(eff)) return null;
  return { stats: s, eff, ...(snap.photometry.lum != null ? { lum: snap.photometry.lum } : {}) };
}
// 길이 프로파일 비교(현재 회색 · 최적 강조) — 각자 최댓값으로 정규화. NaN 칸은 건너뜀. 하나라도 없으면 ''
export function profileSvg(cur, best, W = 200, H = 48) {
  if (!cur?.length || !best?.length) return '';
  const line = (p, cls, color) => {
    let mx = 0; for (const v of p) if (Number.isFinite(v) && v > mx) mx = v;
    if (!(mx > 0)) return '';
    const n = Math.max(1, p.length - 1), pts = [];
    for (let i = 0; i < p.length; i++) if (Number.isFinite(p[i])) pts.push(`${((i / n) * W).toFixed(1)},${(H - 2 - (p[i] / mx) * (H - 4)).toFixed(1)}`);
    return `<polyline class="${cls}" points="${pts.join(' ')}" fill="none" style="stroke:${color};stroke-width:1.5"/>`;
  };
  const a = line(cur, 'cur', 'var(--m3-mut, #888)'), b = line(best, 'best', 'var(--m3-acc, #2a6)');
  if (!a || !b) return '';
  return `<div class="m3-row"><span class="mut" title="길이 프로파일(각 최대 = 1) · 회색 = 현재 · 색 = 최적">회색 현재 · 색 최적</span></div><svg class="m3-ad-prof" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="길이 프로파일 현재 대 최적">${a}${b}</svg>`;
}

// 광경로 위로 치는 최소 비중(1%) — 이보다 적게 닿는 부품은 대상 목록에서 뺌
export const PATH_MIN = 0.01;
// M = spec.mech3d, info.non25[i] = 부품 i 의 비 2.5D 비율(관측 방향, app 이 frameHeights 로 계산)
// info.path = 광경로 검출 결과 { shares } | null — 있으면 ③ 형상·② 케이스 대상 = 광경로 위 부품만, 비중 큰 순. 없으면(계산 전) 쓸 수 있는 부품 전체
export function stageAvailability(M, info) {
  const path = info.path ?? null, shr = (i) => path?.shares?.[i] ?? 0, onP = (i) => !path || shr(i) >= PATH_MIN, order = (a) => (path ? a.sort((x, y) => shr(y) - shr(x) || x - y) : a);
  const milkyParts = M.parts.map((p, i) => (p.material.kind === 'milky' ? i : -1)).filter((i) => i >= 0);
  const allLit = M.parts.map((p, i) => (p.material.kind !== 'opaque' && p.role !== 'light' && !p.untrace ? i : -1)).filter((i) => i >= 0);
  const lit = allLit.filter(onP);   // 표본 광경로에서 1% 이상 지난 투과 부품
  // ③ 대상 = 투명 부품 먼저(입광면에서 굴절로 빛을 옮길 수 있음, 빛이 처음 맞는 부품 우선) · 확산 부품은 들어가자마자 산란해 효과가 작아 뒤로(2026-11-05)
  const clearFirst = (a) => { const isC = (i) => M.parts[i].material.kind === 'clear'; return [...a.filter((i) => isC(i) && i === info.firstHit), ...a.filter((i) => isC(i) && i !== info.firstHit), ...a.filter((i) => !isC(i))]; };
  const eligibleAll = allLit.filter((i) => (info.non25?.[i] ?? 1) <= 0.02), eligiblePath = lit.filter((i) => eligibleAll.includes(i));
  // 짧은 광경로 표본이 후보를 놓쳐도 형상 기능 전체를 잠그지 않는다. 그때는 변경 가능한 부품 전체를 보여 주고 사용자가 고를 수 있게 한다.
  const shapeFallback = !!path && !eligiblePath.length && !!eligibleAll.length, shapeParts = clearFirst(order(shapeFallback ? eligibleAll : eligiblePath));
  const shapeRec = shapeParts.find((i) => M.parts[i].material.kind === 'clear') ?? null, shapeDiffuse = shapeParts.filter((i) => M.parts[i].material.kind === 'milky'), shapeSkip = path ? order(lit.filter((i) => !eligiblePath.includes(i))) : [];   // shapeSkip = 광경로 위지만 2.5D 가 아니라 형상을 못 바꿈
  const opaque = order(M.parts.map((p, i) => (p.material.kind === 'opaque' && p.role !== 'light' && p.role !== 'pcb' && !p.untrace && onP(i) ? i : -1)).filter((i) => i >= 0));   // ④ 대상 = 계산에 드는 불투명 부품(광원으로 옮긴 LED·추적 제외·PCB 빼고 — PCB 면은 케이스처럼 바꾸지 않음)
  return {
    milky: milkyParts.length ? { ok: true, parts: milkyParts } : { ok: false, why: 'Milky 부품이 없음 — 부품 소재를 Milky 로 지정하세요' },
    leds: M.light.kind === 'manual' ? { ok: true } : M.light.kind === 'step' ? (stepRefEmitter(M.light.step) ? { ok: true, note: 'LED STEP — 기준 LED 를 복사해 개수·간격 조정' } : { ok: false, why: 'LED STEP — 기준이 될 LED 가 없음 · LED 발광면을 먼저 지정하세요' }) : { ok: false, why: '광원을 직접 배치로 지정하세요' },
    shape: shapeParts.length ? { ok: true, parts: shapeParts, skip: shapeSkip, rec: shapeRec, diffuse: shapeDiffuse, fallback: shapeFallback } : { ok: false, why: !path ? '관측 방향으로 2.5D 인 투과 부품이 없음' : shapeSkip.length ? '광경로의 투과 부품이 관측 방향으로 2.5D 가 아님' : '형상 변경 가능한 투과 부품이 없음' },
    height: heightAvail(M.light),
    housing: opaque.length ? { ok: true, parts: opaque } : { ok: false, why: path ? '빛이 닿는 불투명 부품이 없음' : '불투명 부품이 없음 — 케이스 부품 소재를 불투명으로 지정하세요' },
  };
}
// ⑤ 가능 여부 — 직접 배치(깊이) · LED STEP(발광점 있음). 기구 면 PCB 는 높이가 면으로 정해짐
function heightAvail(Lt) {
  if (Lt.kind === 'manual') return Lt.manual?.pcb?.kind === 'face' ? { ok: false, why: 'PCB 가 기구 면에 붙어 있음 — 높이는 기구 면으로 정해짐' } : { ok: true };
  if (Lt.kind === 'step') return stepRefEmitter(Lt.step) ? { ok: true } : { ok: false, why: 'LED STEP — LED 발광면을 먼저 지정하세요' };
  return { ok: false, why: '광원을 지정하세요' };
}
// ④ 기본 대상 — 관측 부품(첫 관측면) 외곽 상자를 포함하는 불투명 부품 중 외곽 부피 최대, 없으면 불투명 부품 중 최대, 없으면 −1. boxes[i] = [x0,y0,z0,x1,y1,z1]
export function defaultHousingPart(M, boxes) {
  const op = M.parts.map((p, i) => (p.material.kind === 'opaque' && boxes[i] ? i : -1)).filter((i) => i >= 0);
  if (!op.length) return -1;
  const vol = (b) => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]), big = (is) => is.reduce((a, i) => (vol(boxes[i]) > vol(boxes[a]) ? i : a));
  const ob = boxes[M.observe?.faces?.[0]?.part], e = 1e-6;
  const inside = ob ? op.filter((i) => [0, 1, 2].every((k) => boxes[i][k] <= ob[k] + e && boxes[i][k + 3] >= ob[k + 3] - e)) : [];
  return big(inside.length ? inside : op);
}
// 면 처리 문구 — 백색 85% · 경면 88% · 광택 · 흑색 5%
const FIN_NAME = { whiteDiffuse: '백색', metal: '경면', black: '흑색', gloss: '광택' };
// coating = 특수 처리 id → ' (특수: 고반사 도장)' — catalog = 반사 소재표 행(DB, 사용자 특수 항목 포함)
const coatName = (id, catalog) => { const e = catalog.find((x) => x.id === id && x.special); return e ? e.short ?? e.name : null; };
export const finishText = (f, catalog = DEFAULT_FINISH_CATALOG) => (!f ? '–' : `${FIN_NAME[f.kind] ?? f.kind}${f.R != null ? ` ${Math.round(f.R * 100)}%` : ''}${coatName(f.coating, catalog) ? ` (특수: ${coatName(f.coating, catalog)})` : ''}`);
// ⑤ dz 적용(M = spec.mech3d, 바꿔서 돌려줌) — LED STEP: offset += dz·d, 저장된 발광점(월드 좌표)도 같이 이동 · 직접 배치(깊이): depth −= dz · 기구 면 PCB: 그대로
export function applyDz(M, dz, d) {
  if (!dz) return M;
  const Lt = M.light;
  if (Lt.kind === 'step' && Lt.step) {
    const mv = (p) => p.map((v, k) => v + dz * d[k]);
    Lt.step.offset = mv(Lt.step.offset ?? [0, 0, 0]);
    Lt.step.emitters = (Lt.step.emitters ?? []).map((e) => ({ ...e, pos: mv(e.pos) }));
  } else if (Lt.kind === 'manual' && Lt.manual?.pcb?.kind === 'depth') Lt.manual.pcb.depth -= dz;
  return M;
}
// ④ 면 처리 적용 — 그 부품의 기본 면 처리만 교체(면별 덮어쓰기 유지) · 특수 처리면 부품 coating = id, 아니면 해제
export function applyFinish(M, f) {
  if (!f) return M;
  const q = setPartFinish(M.parts[f.part], null, { kind: f.kind, ...(f.R != null ? { R: f.R } : {}) });
  if (f.coating) q.coating = f.coating; else delete q.coating;
  M.parts[f.part] = q;
  return M;
}
const ITEMS = [['milky', '① Milky 레벨'], ['leds', '② LED 개수·피치'], ['shape', '③ LGP 형상'], ['housing', '④ 케이스 면 처리'], ['height', '⑤ LED 높이(LED–커버 거리)']];
// 최적화 타일(가운데 칸)의 켜기 스위치·항목 설정(순수) — 고르는 곳 = 진행을 보는 곳(아래 칸 대시보드와 한 자리)
// state = { avail, sel, running, names, milkyPart, housingMat } → { on, html }(html = 스위치 + 설정, 쓸 수 없으면 이유)
// 화면의 기구 최적화 = 3 항목: ① Milky · ② 기구 위치(= 엔진 ② LED 배치 + ⑤ LED 높이) · ③ 기구 형상. 케이스 반사율(④)은 부품 속성에서 직접
export const AD_ITEMS = [['position', '① 위치/개수', ['leds', 'height']], ['milky', '② 확산도(Milky)', ['milky']], ['shape', '③ 형상', ['shape']]];   // 계산 순서(2026-10-30)
export const TILE_NOTE = { position: 'LED는 X·Y 방향으로 이동하고 Z 높이는 고정합니다. 링·곡선에서는 경로를 따라 방향이 돌고, 직선에서는 방향을 유지합니다. 필요하면 개수를 바꿉니다.', milky: 'Milky 10(빛 50% 가림)까지에서 균일도 최고점을 찾음(밝기는 줄어듦)', leds: 'LED 개수·피치·열을 바꿈', shape: '빛이 지나는 부품(확산판·도광판)의 입광면 형상 — 두께·끝단·가장자리', housing: '케이스 반사율(소재 상한 안)', height: 'LED–커버 거리' };
export function tileConfigHtml(k, { avail, sel, running, names = [], milkyPart = null, housingMat = null, path = null }) {
  const pname = (i) => esc(names[i] ?? `부품 ${i + 1}`), dis = running ? ' disabled' : '';
  const pct = (i) => (path && (path.shares?.[i] ?? 0) > 0 ? ` · 빛 ${Math.round(path.shares[i] * 100)}%` : '');
  const pathNote = (t) => `<span class="fb-i" title="${path ? '광경로에서 자동 검출 · 빛 많은 순' : '광경로 검출 전 — 쓸 수 있는 부품 전체'} · ${t}">ⓘ</span>`;   // 긴 안내 = 마우스(2026-11-12)
  if (k === 'position') {   // ① 위치/개수 = LED 폭 위치·개수만 — 높이는 검토 안 함(2026-11-25 사용자: 효과 없음)
    const okL = !!avail.leds?.ok;
    if (!okL) { const why = avail.leds?.why ?? ''; return { on: false, box: '<input type="checkbox" data-ad="position" disabled aria-label="① 위치/개수 사용">', opt: '', why, html: `<label class="od-sw off"><input type="checkbox" data-ad="position" disabled> 사용 안 함</label><div class="od-why mut">${esc(why)}</div>` }; }
    const on = !!sel.leds, why = '빛이 없는 쪽으로 LED 이동 → 모자라면 개수 추가(피치 줄임) · 폭이 모자라면 열 추가';
    const opt = `<label class="od-opt" title="LED를 한 줄로만 배치합니다. 폭 균일도가 낮으면 이 제한을 해제하세요"><input type="checkbox" data-ad="oneRow"${sel.oneRow !== false ? ' checked' : ''}${dis}> 1열만(재료비 ↓)</label><label class="od-opt"><input type="checkbox" data-ad="keepCount"${sel.keepCount ? ' checked' : ''}${dis}> LED 개수 유지</label><label class="od-opt" title="해제하면 링·곡선에서 LED가 경로를 따라 회전합니다"><input type="checkbox" data-ad="lockRotation"${sel.lockRotation !== false ? ' checked' : ''}${dis}> 회전 고정</label><label class="od-opt" title="변경 최소는 LED 수량을 유지하고 균일도 우선은 통과 후 수량을 줄이지 않습니다">추천 기준 <select data-ad="priority" aria-label="추천 기준"${dis}><option value="0"${!sel.keepCount && !sel.uniformity ? ' selected' : ''}>LED 최소</option><option value="1"${sel.keepCount ? ' selected' : ''}>변경 최소</option><option value="2"${sel.uniformity ? ' selected' : ''}>균일도 우선</option></select></label>${sel.ringAvailable ? `<label class="od-opt" title="LED 위치·개수, Milky, 형상을 모두 선택하면 링 바닥·PCB·반사벽을 함께 변경합니다. 반사율 95%는 설계 가정입니다."><input type="checkbox" data-ad="ringStructure"${sel.ringStructure ? ' checked' : ''}${dis}> 링 구조 변경 (거리·반사벽·PCB 폭·3열)</label>` : ''}`;
    return { on, box: `<input type="checkbox" data-ad="position"${on ? ' checked' : ''}${dis} aria-label="① 위치/개수 사용">`, opt, why, html: `<label class="od-sw"><input type="checkbox" data-ad="position"${on ? ' checked' : ''}${dis}> ${on ? '사용' : '사용 안 함'}</label><div class="od-why mut">${esc(why)}</div>` };
  }
  const a = avail[k];
  if (!a) return { on: false, box: '', opt: '', why: '', html: '' };
  if (!a.ok) return { on: false, box: `<input type="checkbox" data-ad="${k}" disabled aria-label="${k} 사용">`, opt: '', why: a.why ?? '', html: `<label class="od-sw off"><input type="checkbox" data-ad="${k}" disabled> 사용 안 함</label><div class="od-why mut">${esc(a.why)}</div>` };
  const on = !!sel[k], sw = `<label class="od-sw"><input type="checkbox" data-ad="${k}"${on ? ' checked' : ''}${dis}> ${on ? '사용' : '사용 안 함'}</label>`;
  let opt = '';
  if (on && k === 'milky') opt = milkyPart != null ? `<div class="od-opt mut">대상: ${pname(milkyPart)}</div>` : '';   // 상한 입력칸은 뺌(2026-10-29) — 상한 = capDefault 자동
  if (k === 'shape') opt = `<div class="od-opt">형상 바꿀 부품 <select data-ad="shapePart" aria-label="③ 대상 부품"${dis}>${avail.shape.parts.map((i) => `<option value="${i}"${i === sel.shapePart ? ' selected' : ''}>${pname(i)}${pct(i)}</option>`).join('')}${(avail.shape.skip ?? []).map((i) => `<option value="${i}" disabled>${pname(i)}${pct(i)} · 2.5D 아님</option>`).join('')}</select></div>${avail.shape.fallback
    ? '<span class="fb-i" title="광경로 표본에서 후보를 찾지 못해 형상 변경 가능한 부품 전체를 표시 · 추천 순">ⓘ</span>' : pathNote('빛 % = 관측면에 닿은 빛 중 그 부품을 지난 비중(1% 미만 부품은 목록에서 뺌)')}`;
  if (k === 'shape' && avail.shape.rec != null && avail.shape.diffuse?.includes(sel.shapePart)) opt += `<div class="od-opt m3-pcbwarn">확산 부품은 형상 효과가 작음 — ${pname(avail.shape.rec)} 추천</div>`;
  if (k === 'housing') opt = `<div class="od-opt">대상 <select data-ad="housingPart" aria-label="④ 대상 부품"${dis}>${avail.housing.parts.map((i) => `<option value="${i}"${i === sel.housingPart ? ' selected' : ''}>${pname(i)}${pct(i)}</option>`).join('')}</select> <span class="mut">${housingMat ? `${esc(housingMat.name)} · 최대 ${Math.round(housingMat.max * 100)}%` : '소재 미지정'}</span></div>${pathNote('빛 % = LED 에서 나온 빛 중 그 면에 닿은 비중(1% 미만 부품은 목록에서 뺌)')}
    <label class="od-opt"><input type="checkbox" data-ad="housingSpecial"${sel.housingSpecial ? ' checked' : ''}${dis}> 특수 표면처리 허용</label>`;
  const why = `${TILE_NOTE[k] ?? ''}${a.note ? ` · ${a.note}` : ''}`;
  return { on, box: `<input type="checkbox" data-ad="${k}"${on ? ' checked' : ''}${dis} aria-label="${k} 사용">`, opt, why, html: `${sw}<div class="od-why mut">${esc(why)}</div>${opt}` };
}
// 기구 최적화 한 줄(대시보드 맨 위) — 켠 항목 · [▶ 실행] · [되돌리기] · [접기]. 실행 중 = 진행 막대 · [중지]. 항목 고르기는 아래 타일에서
// noLine = 관측 라인 없음 · noLed = 실행할 수 없는 이유(LED 없음·읽는 중) — 실행 불가
export function nowCardsHtml(nw) {   // 설정 화면 = 지금 값(결과·진행 화면과 같은 자리)
  if (!nw || !Number.isFinite(nw.Ulen)) return '';
  // 카드 3개 대신 한 줄(2026-11-17 사용자: 균일도는 제목 옆에 약간 크게) — 진행·결과 화면의 그래프 제목 줄과 같은 모양
  const u = (label, v, t, cls) => `<span class="om-uv">${label} <b class="${cls} ${Number.isFinite(t) ? (v + 1e-9 >= t ? 'ok' : 'bad') : ''}">${fmtJudge(v)}</b>${Number.isFinite(t) ? `<i class="om-tg">/${fmtTg(t)}</i>` : ''}</span>`;
  return `<div class="om-ct"><b>지금 균일도</b><span class="om-uh">${u('길이', nw.Ulen, nw.tgLen, 'om-u1')}<i class="om-sl">/</i>${u('폭', nw.Uwid, nw.tgWid, 'om-u2')}<span class="om-ue">효율 ${Number.isFinite(nw.eff) ? `${(nw.eff * 100).toFixed(1)}%` : '–'}</span></span></div>`;
}
// 바꿀 범위(순수, 2026-12-16 검토) — 첫 사용자가 항목 체크 대신 '무엇까지 바꿔도 되는지' 로 고름. 세부는 위 체크 상자 그대로(직접 고른 조합이면 켜진 단추 없음)
export function scopePresets(avail = {}, sel = {}) {
  const m = !!avail.milky?.ok, s = !!avail.shape?.ok, p = !!avail.leds?.ok, pos = p && !!(sel.leds || sel.height || sel.position), out = [];
  const add = (k, v) => out.push({ k, sel: v, label: [v.position && 'LED 위치·개수', v.milky && 'Milky', v.shape && '형상'].filter(Boolean).join(' → ') + (v.milky && !v.shape && !v.position ? '만' : ''), on: (m && !!sel.milky) === v.milky && !!sel.shape === v.shape && pos === v.position, rec: false });
  if (p && s && m) add('ledMilky', { milky: true, shape: false, position: true });
  if (p) add('all', { milky: m, shape: s, position: true });
  if (m) add('milky', { milky: true, shape: false, position: false });
  if (s) add('shape', { milky: m, shape: true, position: false });
  return out;
}
const scopeHtml = (avail, sel) => { const P = scopePresets(avail, sel); return P.length < 2 ? '' : `<div class="m3-ad-scope"><span class="mut" title="누르면 설계 인자의 체크가 맞춰짐 · 세부는 직접 체크">변경 범위</span>${P.map((p) => `<button type="button" data-ad="scope" data-v="${p.k}" aria-pressed="${p.on}" title="${esc(p.label)} 안에서 후보를 찾음">${p.label}</button>`).join('')}<span class="mut">${sel.endFed ? '끝 입광은 LED 기본 유지 · 목표 미달 시 형상 포함 범위 선택' : '고화질 검증 후 목표에 여유가 있으면 다음 단계 생략'}</span></div>`; };
function cavityOptions(s) {
  if(!s.ringAvailable || !s.ringStructure)return '';
  const field=(k,label,def,min,max,step=.1)=>`<label class="od-opt">${label} <input type="number" data-ad="${k}" value="${Number.isFinite(s[k])?s[k]:def}" min="${min}" max="${max}" step="${step}" style="width:5em"></label>`;
  return `<div class="rs-note">
    <label class="od-opt"><input type="checkbox" data-ad="ringFast"${s.ringFast?' checked':''}> 빠른 목표 확인</label>
    <span class="mut">첫 통과안에서 멈춤 · 결과에서 수량 탐색 이어가기</span>
    <details data-keep="ring-constraints"><summary>반사율 · 금형과 조립 조건</summary>
      <div>반사율 (%) · 직접 입력하면 반사 사양을 고정합니다. 실측 대조 전에는 가정값입니다.</div>
      ${field('wallR','벽 정반사',95,1,99)} ${field('edgeR','측면 정반사',95,1,99)} ${field('boardR','PCB 확산',90,1,99)}
      <label class="od-opt"><input type="checkbox" data-ad="ringMeasured"${s.ringMeasured?' checked':''}> 세 값 모두 실측 자료와 대조함</label>
      <div><label class="od-opt"><input type="checkbox" data-ad="ringTooling"${s.ringTooling!==false?' checked':''}> 금형·조립 조건 적용</label> <span class="mut">예비 기준 · 금형업체와 협의 후 조정</span></div>
      ${field('ringWall','최소 살두께 mm',1,.8,3,.05)} ${field('ringDraft','최소 구배 °',1,.1,5)}
      ${field('ringSeat','최소 안착 폭 mm',.3,.15,2,.05)} ${field('ringClearance','PCB 한쪽 여유 mm',.25,.05,2,.05)}
    </details>
  </div>`;
}
export function autoCardHtml({ avail, sel, running, canRevert = false, noLine = false, noLed = '', applied = null }) {
  const on = AD_ITEMS.filter(([, , ks]) => ks.some((k) => sel[k] && avail[k]?.ok)).map(([, l]) => l);
  if (running) return '';   // 실행 단추·진행은 창 오른쪽 위
  const why = noLine ? '관측 라인이 없음' : noLed;
  // '켠 항목 … → 위 ▶ 실행' 줄은 뺌(2026-11-24 사용자: 단순하게 — 켠 항목은 카드 체크로 보임). 아무것도 안 켰을 때 안내 · 이유 · 되돌리기만
  const msg = `${why ? `<span class="warn">${esc(why)}</span> ` : ''}${on.length ? '' : '<span class="mut">설계 인자에서 최적화할 항목을 체크하세요</span>'}`;
  return `${scopeHtml(avail, sel)}${cavityOptions(sel)}${msg || canRevert ? `<div class="m3-ad-bar"><span class="m3-ad-on">${msg}</span>${canRevert ? '<span class="m3-ad-sp"></span><button type="button" data-ad="revert" title="마지막 적용 전 값으로">↶ 되돌리기</button>' : ''}</div>` : ''}${appliedHtml(applied)}`;
}
// 형상 문구 — 0 인 항 생략. e = 끝단 두께, c = 폭 가장자리 두께(+ 가장자리 두껍게 · − 얇게), h < 0 = 돌출
const sg = (v) => `${v >= 0 ? '+' : '−'}${f2(Math.abs(v))}`, nz = (v) => Number.isFinite(v) && Math.abs(v) >= 5e-5;
export function shapeText(s) {
  const t = [];
  if (nz(s.dt)) t.push(`두께 ${sg(s.dt)}`);
  if (nz(s.h)) t.push(`${s.h > 0 ? '포켓' : '돌출'} ${f2(Math.abs(s.h))} R ${Number.isFinite(s.R) ? s.R.toFixed(1) : '–'}`);
  if (nz(s.e)) t.push(`끝단 두께 ${sg(s.e)}`);
  if (nz(s.c)) t.push(`폭 가장자리 두께 ${sg(s.c)}`);
  const cv = (k) => { const v = (k ?? []).filter(nz); return v.length ? `${sg(Math.min(...k))}~${sg(Math.max(...k))}` : ''; };   // 곡선 = 제어점 최소~최대
  if (s.kF?.v?.some(nz)) t.push(`입광면 보정 ${cv(s.kF.v)} mm`);
  if (cv(s.kL)) t.push(`길이 두께 곡선 ${cv(s.kL)}`);
  if (cv(s.kW)) t.push(`폭 두께 곡선 ${cv(s.kW)}`);
  const gm = Number.isFinite(s.gm) ? `그 부품 Milky ${fmtMilky(s.gm)}` : '';   // 쐐기와 함께 낮춘 도광부 Milky(2026-12-15)
  return t.length ? `${t.join(' · ')} mm${gm ? ` · ${gm}` : ''}` : gm || '변경 없음';
}
// ③ 선별 요약 — 이득 ≥ 0.005 만 큰 순, 나머지는 '효과 없음' 으로 이름만
const VAR_NAME = { dt: '두께', h: '국부 형상', e: '끝단 두께', c: '폭 가장자리 두께' };
export function screenSummary(gains) {
  if (!gains) return '';
  const ks = Object.keys(VAR_NAME).filter((k) => k in gains), on = ks.filter((k) => gains[k] >= 0.005).sort((a, b) => gains[b] - gains[a]), off = ks.filter((k) => !on.includes(k));
  const head = on.length ? on.map((k) => `${VAR_NAME[k]} +${f2(gains[k])}`).join(' · ') : '모든 형상 변수';
  return `효과(선별): ${head}${off.length ? `${on.length ? ' — ' : ' '}${on.length ? off.map((k) => VAR_NAME[k]).join('·') + ' ' : ''}효과 없음` : ''}`;
}
// 비교표 — cur/best = { count, pitch, milky, Ulen, Uwid, eff, profile? }, shape = { dt, h, R, e?, c? } | null, cur.shape = 이미 적용된 형상(없으면 원본), screen = ③ 선별 이득 { dt, e, c, h? } | null
// stepLeds = LED STEP 발광점 수(직접 배치면 null) · STEP 이면 열마다 stepOrig(true = 원래 위치, false = 기준 LED 복사 배치) · unchanged = 최종안이 현재안 그대로(나은 설계 없음) → 사유 표시 · [적용] 비활성
// finish = ④ { cur, best }(면 처리) | null · height = ⑤ { dz, gap(현재 LED–커버 축 거리, NaN = 모름) } | null
// 바뀐 양(소수 2자리, 0.005 미만 = 없음) — Milky·U 는 값 차, 광 효율은 %p
// 화면에 보이는 값(소수 2자리)끼리의 차 — 표의 두 값과 어긋나지 않게
const dU = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && Math.abs(flU(b) - flU(a)) >= 0.0005 ? ` <span class="m3-dl">(${fmtDp(flU(b) - flU(a))})</span>` : '');   // 균일도 차이(%p)
const dl = (a, b, k = 1, u = '') => { if (!Number.isFinite(a) || !Number.isFinite(b)) return ''; const d = +(b * k).toFixed(2) - +(a * k).toFixed(2); return Math.abs(d) >= 0.005 ? ` <span class="m3-dl">(${d > 0 ? '+' : ''}${d.toFixed(2)}${u})</span>` : ''; };
// 총 LED 수(2열 = 열 수 × 열당, 위치 목록 = 그 수)
export const ledTotal = (x) => (x?.positions?.length ? x.positions.length : Number.isFinite(x?.count) ? x.count * (x.rows >= 2 ? x.rows : 1) : NaN);   // N열(2026-11-25)
// 비교표 줄(현재 → 최적/적용 후) — compareHtml 과 적용 뒤 요약(appliedHtml)이 같이 씀
const passMark = (v, t, j) => (Number.isFinite(v) && Number.isFinite(t) ? (j === 'near' ? ' <b class="near" title="목표와의 차이가 노이즈보다 작음">≈</b>' : v + 1e-9 >= t ? ' <b class="ok">✓</b>' : ' <b class="bad">✕</b>') : '');
// targets = { len, wid } — 균일도 줄에 목표·통과(✓/✕)
function cmpParts({ cur, best, shape, stepLeds = null, finish = null, height = null, catalog = DEFAULT_FINISH_CATALOG, targets: tg = null }) {
  const items = [];   // 설계 항목(결과 화면의 '무엇을 바꿨나' 표) — k = 단계(position·shape·milky·housing)
  const tr = (label, a, b, d = '', k = null) => { if (k) items.push({ k, label, a, b, d }); return `<tr${label === '광 효율' ? ' class="lum-only"' : ''}><th>${label}</th><td>${a}</td><td class="${a !== b ? 'chg' : ''}">${b}${d}</td></tr>`; };
  const lay = (x) => x.rowCounts && x.layoutText ? x.layoutText : `${x.rows >= 2 ? `${x.rows}열 × ` : ''}${x.count}개 ${x.pitch > 0 ? `피치 ${x.pitch}` : '균등'}${x.rows === 2 ? ` (열 간격 ±${(x.rowGap ?? 0).toFixed(1)} mm)` : x.rows >= 3 ? ` (열 간격 ${(x.rowGap ?? 0).toFixed(1)} mm)` : ''}`;   // 2열 = 열당 개수(spec P4 §2.2b)
  const led = (x) => (x.layoutText ? x.layoutText : stepLeds == null ? lay(x) : x.stepOrig === false ? `${lay(x)}` : `LED STEP 현재 ${x.count ?? stepLeds}개`);   // layoutText = ② 배치 Solver 문구(같은 피치/끝 압축/자유 배치) · STEP: stepOrig = 원래 STEP 위치
  const curShape = cur.shape ? `적용된 형상 · ${shapeText(cur.shape)}` : '원본';
  const tc = stepLeds != null && cur.stepOrig !== false ? stepLeds : ledTotal(cur), tb = best.stepOrig === true ? tc : ledTotal(best);
  const tot = Number.isFinite(tc) && Number.isFinite(tb) && tb !== tc ? ` <b class="m3-tot">· 총 ${tb}개 (${tb > tc ? '+' : ''}${tb - tc})</b>` : '';
  const metric = [
    tr(`길이 균일도${tg?.len != null ? ` <span class="mut">목표 ${fmtTg(tg.len)}</span>` : ''}`, fmtJudge(cur.Ulen, tg?.len), fmtJudge(best.Ulen, tg?.len), `${dU(cur.Ulen, best.Ulen)}${passMark(best.Ulen, tg?.len, tg?.judge?.len)}`),
    tr(`폭 균일도${tg?.wid != null ? ` <span class="mut">목표 ${fmtTg(tg.wid)}</span>` : ''}`, fmtJudge(cur.Uwid, tg?.wid), fmtJudge(best.Uwid, tg?.wid), `${dU(cur.Uwid, best.Uwid)}${passMark(best.Uwid, tg?.wid, tg?.judge?.wid)}`),
    tr('광 효율', `${f2(cur.eff * 100)}%`, `${f2(best.eff * 100)}%`, dl(cur.eff, best.eff, 100, '%p')),
  ];
  const design = [
    tr('LED', led(cur), led(best), tot, 'position'),
    tr('Milky', fmtMilky(cur.milky), fmtMilky(best.milky), dl(cur.milky, best.milky), 'milky'),
    tr('형상', curShape, shape ? shapeText(shape) : curShape, '', 'shape'),
    finish ? tr('케이스 면', finishText(finish.cur, catalog), finishText(finish.best ?? finish.cur, catalog), '', 'housing') : '',
    height ? (() => { const now = Number.isFinite(height.gap) ? `현재 (커버까지 ${height.gap.toFixed(1)} mm)` : '현재'; return tr('LED 높이', now, nz(height.dz) ? `${sg(height.dz)} mm${Number.isFinite(height.gap) ? ` (커버까지 ${(height.gap - height.dz).toFixed(1)} mm)` : ''}` : now, '', 'position'); })() : '',
  ].filter((x, i) => x && !(i === 2 && !shape && !cur.shape));   // 형상 줄 = 형상을 바꿨거나 이미 적용된 형상이 있을 때만(비교표)
  return { metric, design, items };
}
// 비교표 구역 머리(목표 지표 | 설계 최적화 항목) — 표 안에서 두 묶음을 나눔(2026-10-30)
export const secRow = (t, n = 3) => `<tr class="m3-sec"><td colspan="${n}">${t}</td></tr>`;
function cmpRows(r) { const { metric, design } = cmpParts(r); return `${secRow('목표 지표')}${metric.join('')}${secRow('설계 최적화 항목')}${design.join('')}`; }
export function compareHtml(r) {
  const { cur, best, feasible, reason, shape, canRevert = false, unchanged = false, screen = null } = r;
  const bs = r.base, boost = r.added?.length ? `<div class="m3-boost">체크한 항목만으로는 ${/^목표 근처/.test(bs?.reason ?? '') ? '목표 근처(확정 못 함)' : '목표 미달'}${bs ? ` (길이 균일도 ${fmtJudge(bs.Ulen)} · 폭 균일도 ${fmtJudge(bs.Uwid)}${bs.reason ? ` — ${esc(bs.reason)}` : ''})` : ''} → 보완 자동 추가: <b>${r.added.map(esc).join(' · ')}</b></div>` : '';
  const twoRow = best.rows >= 2 && (cur.rows ?? 1) < best.rows ? `<div class="m3-warn">${best.rows}열 배치 = LED PCB 를 새로 설계해야 함</div>` : '';
  const effDrop = Number.isFinite(cur.eff) && Number.isFinite(best.eff) && best.eff - cur.eff <= -0.02 ? `${darkerHtml(cur, best)}<div class="m3-warn lum-only">광 효율 ${((cur.eff - best.eff) * 100).toFixed(1)}%p 감소 — 같은 LED 광속이면 그만큼 어두워짐</div>` : '';
  const clash = r.clash > 0 ? `<div class="m3-clash" role="alert">이 안은 LED ${r.clash}개가 부품과 겹치거나 PCB 밖 — 조립 불가라 적용하지 않음</div>` : '';
  const note = r.note ? `<div class="m3-warn">${esc(r.note)}</div>` : '';
  return `<div class="m3-h">${unchanged ? '현재안 유지' : feasible ? '최적안' : '가장 가까운 안'} <span class="mut">${esc(reason)}</span></div>${note}${boost}${clash}
    <table class="m3-cmp"><tr><th></th><th>현재</th><th>최적화 후</th></tr>
      ${cmpRows(r)}
    </table>${twoRow}${effDrop}${profileSvg(cur.profile, best.profile)}${screen ? `<div class="m3-row mut">${esc(screenSummary(screen))}</div>` : ''}
    ${altNote(r)}<div class="m3-row">${applyBtn(r, 'LED 가 부품과 겹치거나 PCB 밖')}${altBtn(r)}<button type="button" data-ad="cancel">취소</button>${shape ? '<button type="button" data-ad="step">STEP 내보내기</button>' : ''}${canRevert ? '<button type="button" data-ad="revert">되돌리기</button>' : ''}</div>`;
}
// 적용 뒤에도 남는 요약(이전 → 적용 후) — applied = 적용한 결과(compareHtml 인자와 같은 꼴) + at(시각 문구)
// 요약(2026-11-08): 균일도·효율 한 줄 + 바뀐 설계 항목만. 전체 비교표는 [자세히]로 펼침
export function appliedHtml(applied) {
  if (!applied) return '';
  const { cur = {}, best = {} } = applied, tg = applied.targets ?? {};
  const u = (l, a, b, t) => `${l} ${fmtJudge(a)} → <b class="${Number.isFinite(t) && Number.isFinite(b) ? (b + 1e-9 >= t ? 'ok' : 'bad') : ''}">${fmtJudge(b)}</b>`;
  const e = Number.isFinite(cur.eff) && Number.isFinite(best.eff) ? `<span class="lum-only"> · 효율 ${(cur.eff * 100).toFixed(1)} → <b>${(best.eff * 100).toFixed(1)}%</b></span>` : '';
  const chg = cmpParts(applied).design.filter((x) => x.includes('class="chg"'));
  return `<div class="m3-applied"><div class="m3-h">✓ 적용됨 <span class="mut">${esc(applied.at ?? '')}</span></div>
    <div class="m3-asum">${u('길이', cur.Ulen, best.Ulen, tg.len)} · ${u('폭', cur.Uwid, best.Uwid, tg.wid)}${e}</div>
    ${chg.length ? `<table class="m3-cmp m3-cmp-s"><tr><th></th><th>이전</th><th>지금</th></tr>${chg.join('')}</table>` : ''}
    <details class="m3-more" data-keep="applied"><summary>자세히</summary><table class="m3-cmp"><tr><th></th><th>이전</th><th>지금</th></tr>${cmpRows(applied)}</table></details></div>`;
}

// el 에 카드를 그리고 이벤트를 h 로 넘긴다. state = { avail, sel, running, result, names, canRevert, noLine, milkyPart }
// 실행 중 카드 구조가 같으면 진행 막대·문구만 바꿈(갱신마다 innerHTML 을 다시 만들지 않게)
// '현재안 유지'인데 시험한 후보가 있으면(차이가 노이즈 수준·더 나쁨) [후보로 바꾸기] — 후보 값을 함께 보임. [적용] = 추천안이 있을 때만, 이때는 숨김(같은 뜻의 단추 둘로 헷갈림, 2026-11-02)
const altBtn = (r) => (r.unchanged && r.alt ? `<button type="button" data-ad="applyAlt" title="추천은 지금 설계 유지 — 그래도 찾은 후보로 바꾸려면 누름">후보로 바꾸기${r.alt.milky != null ? ` (Milky ${fmtMilky(+r.alt.milky)})` : ''}</button>` : '');
const altNote = (r) => (r.unchanged && r.alt ? `<div class="m3-rlim">찾은 후보 길이 ${fmtJudge(r.alt.Ulen)} · 폭 ${fmtJudge(r.alt.Uwid)} (지금 ${fmtJudge(r.cur?.Ulen)} · ${fmtJudge(r.cur?.Uwid)}) — 지금보다 뚜렷이 낫지 않아 지금 설계 유지를 추천</div>` : '');
const applyBtn = (r, clashTitle) => (r.unchanged ? '' : r.clash > 0 ? `<button type="button" class="m3-off" data-ad="applyBlocked" title="${clashTitle}">적용</button>` : `<button type="button" data-ad="apply">적용</button>`);
// Milky 조정 표(2026-10-29) — 마지막 ① Milky 단계 기록(뒤에서부터 연속 'milky' 단계, ② 기준 'ledsRef' 제외)의 Milky 별 길이 균일도·폭 균일도·광 효율.
// 같은 Milky 는 나중(정밀) 값 · 믿는(trusted) 행만 · Milky 오름차순. Milky 가 마지막 단계라 최종안의 다른 인자 그대로의 추정 — 순수
export function milkyTable(steps = []) {
  const m = new Map();
  let e = steps.length; while (e > 0 && steps[e - 1]?.stage !== 'milky') e--;   // 검증 뒤 기록(현재안 유지·② 재확인)은 건너뜀
  let i = e - 1; while (i >= 0 && steps[i]?.stage === 'milky' && steps[i].phase !== 'ledsRef') i--;
  for (const st of steps.slice(i + 1, e)) for (const r of st.rows ?? []) if (r.trusted && Number.isFinite(r.Ulen)) m.set((+r.milky).toFixed(3), { milky: +r.milky, Ulen: r.Ulen, Uwid: r.Uwid, eff: r.eff });
  return [...m.values()].sort((a, b) => a.milky - b.milky);
}
// 표 HTML — chosen = 최적화가 고른 Milky(강조). 줄마다 [적용](data-ad="applyMilky" data-v=Milky). 목표 통과 ✓/✕ · 효율 %
export function milkyTableHtml(rows, chosen, tg = {}) {
  if (!rows?.length) return '';
  // 줄 줄이기 — 간격 = max(0.25, 범위/10) 을 0.25 단위로, 격자마다 가장 가까운 행 + 최적 행(최대 ≈ 12줄)
  const lo = rows[0].milky, hi = rows.at(-1).milky, stp = Math.max(0.25, Math.ceil((hi - lo) / 10 / 0.25) * 0.25), pick = new Set();
  for (let g = Math.ceil(lo / stp) * stp; g <= hi + 1e-9; g += stp) pick.add(rows.reduce((a, r) => (Math.abs(r.milky - g) < Math.abs(a.milky - g) ? r : a)));
  const ch = rows.reduce((a, r) => (Math.abs(r.milky - chosen) < Math.abs(a.milky - chosen) ? r : a)); if (Math.abs(ch.milky - chosen) < 0.0005) pick.add(ch);
  rows = rows.filter((r) => pick.has(r));
  const pm = (v, t) => (Number.isFinite(v) && Number.isFinite(t) ? (v + 1e-9 >= t ? ' <b class="ok">✓</b>' : ' <b class="bad">✕</b>') : '');
  const tr = (r) => { const sel = Math.abs(r.milky - chosen) < 0.0005;
    return `<tr${sel ? ' class="sel"' : ''}><td>${fmtMilky(r.milky)}${sel ? ' <span class="mut">최적</span>' : ''}</td><td>${fmtJudge(r.Ulen)}${pm(r.Ulen, tg.len)}</td><td>${fmtJudge(r.Uwid)}${pm(r.Uwid, tg.wid)}</td><td class="lum-only">${Number.isFinite(r.eff) ? `${(r.eff * 100).toFixed(1)}%` : '–'}</td><td>${sel ? '' : `<button type="button" data-ad="applyMilky" data-v="${r.milky}">적용</button>`}</td></tr>`; };
  return `<details class="m3-mtab"><summary>Milky 조정 <span class="mut" title="다른 인자는 최적안 그대로의 추정">— 낮추면 <span class="lum-only">효율↑ · </span>균일도↓</span></summary>
    <table class="m3-cmp m3-cmp-s"><tr><th>Milky</th><th>길이 균일도</th><th>폭 균일도</th><th class="lum-only">광 효율</th><th></th></tr>${rows.map(tr).join('')}</table></details>`;
}
// 결과 카드(2026-10-29: 같은 내용이 여러 번 반복되던 것을 하나로) — 판정 한 단어 · 작은 비교표(바뀐 사양 + 길이 균일도·폭 균일도·광 효율) ·
// 한계 한 줄 · [적용] [그래도 적용] [취소] [자세히](프로파일·사유 전문 = 결과 창)
// Milky 5 초과 안내(2026-11-05) — 참고 계산은 소수 1자리 대략값만, 적용 버튼 없음
export function peekText(pk, lum = true) {   // lum = 밝기 확인 켜짐 — 꺼지면 효율을 뺌
  if (!pk) return '';
  const b = pk.best;
  if (!b) return `참고: Milky ${pk.cap} 초과로 대략 계산해 봐도 균일도가 더 오르지 않음 — 확산도로는 여기까지`;
  return `참고: Milky ${fmtMilky(b.milky)}이면 길이 약 ${Math.round(b.Ulen * 100)}%${b.Uwid == null ? '' : ` · 폭 약 ${Math.round(b.Uwid * 100)}%`}${lum ? `, 광 효율 약 ${Math.round(b.eff * 100)}%` : ''} (대략값 · 최적화에는 쓰지 않음)`;
}
export function loweredText(l, unchanged = false) {
  if (!l) return '';
  const f = (+l.from).toFixed(2);
  return unchanged ? `Milky ${f} 은 최적화에 쓰지 않아 ${l.to} 로 낮춰 찾았지만 지금 설계보다 낫지 않음${l.rough ? ' (현재 값은 대략값)' : ''}` : `Milky ${f} → ${l.to} 로 낮춰 최적화함 (Milky ${l.to} 초과는 최적화에 쓰지 않음${l.rough ? ' · 현재 값은 대략값' : ''})`;
}
// 최종 판정의 누적 결과를 화면 계산에 넘겨도 되는가(순수) — 칸 수가 같을 때만
export const seedFits = (seed, G) => !!seed?.batches?.length && !!G && seed.batches[0].acc?.length === G.ns * G.nw;
// 형상만 돌려 미달일 때 다음 항목 안내(2026-11-05) — 체크하지 않은 항목은 자동으로 돌리지 않음
export function shapeMissText(r) {
  const s = r.stages;
  if (!s?.shape || r.feasible) return '';
  const rest = [!s.leds && '① 위치/개수', !s.milky && '② 확산도(Milky)'].filter(Boolean);
  return rest.length === 2 ? `형상만으로는 ${r.targets?.judge?.all === 'near' ? '목표 근처(확정 못 함)' : '목표 미달'} — ${rest.join(' · ')} 를 설정에서 선택해 다시 실행하세요` : '';
}
// 스윙 결과 → 정밀 탐색(2026-11-05) — 형상만 돌렸을 때. 효과가 보이면 권함, 없어도 원하면 돌릴 수 있음
export function shapeDeepBtn(r) {
  const s = r.stages ?? {};
  if (!r.shapeSwing || !s.shape || s.milky || s.leds || s.height || s.housing) return '';
  return r.design?.shape && !r.unchanged
    ? '<button type="button" data-ad="shapeDeep" title="후보를 넓게 다시 탐색 — 약 3분">형상 정밀 탐색 ▸ (가능성 있음 · 약 3분)</button>'
    : '<button type="button" data-ad="shapeDeep" title="후보를 넓게 다시 탐색 — 약 3분">그래도 정밀 탐색 ▸ (약 3분)</button>';
}
// 한계 문구 = '한계:' 뒤 '·' 전까지. 괄호는 짝이 맞게 — 안쪽 '(가장자리 감쇠)' 는 살리고, 사유 전체를 감싼 바깥 ')' 는 뺌(전에는 ')' 에서 끊겨 닫는 괄호가 빠졌음)
export const limitText = (reason) => {
  const m = /한계:\s*([^·]+)/.exec(String(reason ?? '')); if (!m) return '';
  let t = m[1].trim(); const n = (c) => t.split(c).length - 1;
  while (t.endsWith(')') && n(')') > n('(')) t = t.slice(0, -1).trimEnd();
  return t;
};
// 결과에는 사용자가 실제로 돌린 묶음도 별도 기록한다. 위치는 내부적으로 LED 배치·높이 두 단계라
// 어느 한쪽만 실행돼도 결과 카드에서 '안 돌림'으로 보이지 않게 한다. 복사본을 만들어 실행 중 객체 변경의 영향도 막는다.
export function resultStageFlags(stages = {}) { const out = { ...stages }; out.position = !!(out.position || out.leds || out.height); return out; }
// 폭 미달 + '1열만' = 2열 배치를 시도하라는 안내(2026-11-07) — 위치를 돌렸을 때만
// 2열 대안(2026-11-16) — 위치·Milky·형상 를 다 돌려도 폭이 미달이고 최종안이 1열일 때, 위치 단계에서 계산해 둔 2열 최선안을 제안(자동으로 바꾸지 않음 — LED 수·PCB 가 바뀜)
export function twoRowAltText(r) {
  const t = r?.twoRow, y = t?.layout; if (!y) return '';
  const n = y.positions?.length ?? 2 * (y.count ?? 0), warn = t.clash > 0 ? ` · ⚠ LED 몸체가 부품과 겹쳐(${t.clash}개) 쓸 수 없음` : t.offPcb ? ' · ⚠ 지금 PCB 폭 밖 — PCB 를 넓혀야 함' : '';
  return `💡 2열 대안 — ${y.layoutText ?? `2열 × ${y.count}개`} (LED 총 ${n}개): 위치 단계 예상 폭 균일도 ${fmtJudge(t.est?.Uwid)} (1열 ${fmtJudge(t.base?.Uwid)}) · 길이 ${fmtJudge(t.est?.Ulen)} — LED PCB 새 설계 필요${warn}`;
}
export const twoRowBtn = (r) => (r?.twoRow?.layout && !(r.twoRow.clash > 0) ? '<button type="button" data-ad="twoRow" title="2열 배치를 적용한 뒤, 체크한 형상·Milky 를 그 위에서 다시 최적화(예상값은 빠른 계산 — 끝난 뒤 최종 판정으로 확인). [되돌리기] 로 취소 가능">2열로 이어서 ▸</button>' : '');
export function oneRowHint(r) { const w = r.best?.Uwid, t = r.targets?.wid; return r.oneRow && r.stages?.leds && Number.isFinite(w) && t != null && w < t ? `💡 폭 균일도 미달 — 설계 인자에서 '1열만(재료비↓)'을 끄면 2열 이상 배치도 찾아 봅니다(LED 개수·재료비 늘 수 있음)` : ''; }
// 케이스 면 추천(2026-11-07) — 글만(2026-11-25 사용자: 누르면 창이 탭으로 접히던 동작 없앰) — ④ 최적화는 없앴지만 하우징 면 처리를 한 단계 올리면 나아지는지는 알려 줌(설계 값은 안 바꿈, 바꾸는 건 사용자가 부품 속성에서).
// 뚜렷이 나아질 때만(길이·폭 중 하나 +0.02 이상, 어느 쪽도 0.01 넘게 나빠지지 않음). 표시값은 내림
export function caseHintText(r) {
  const h = r.hint, b = h?.base; if (!h || !b || !h.text) return '';
  const d = (k) => (Number.isFinite(h[k]) && Number.isFinite(b[k]) ? h[k] - b[k] : 0), dl = d('Ulen'), dw = d('Uwid');
  if (Math.max(dl, dw) < 0.02 || Math.min(dl, dw) < -0.01) return '';
  // 차이로 표시 — 추천 계산은 빠른 계산이라 절대값이 카드의 최종 판정값과 달라 보임(같은 조건끼리 비교한 오름폭만 의미 있음)
  const f = fmtDp;
  return `💡 추천: 부품 속성에서 케이스 면을 '${h.text}'(으)로 바꾸면 길이 ${f(dl)} · 폭 ${f(dw)} 정도 오름 (빠른 계산 비교)`;
}
// 지난 최적화 후보(2026-11-07) — 한 번 실행에서 정밀 재계산 값이 있는 후보: 최종안(겹치지 않을 때) + 최종 판정에서 재확인한 대안(겹침 제외).
// 엔트리 = { key, label, Ulen, Uwid, eff, leds, design, r(그 실행의 결과 — 적용할 때 바탕), at, kind }. 현재안 유지 실행은 새 후보 없음
// 최적화 최종 결과를 .uds 에(2026-11-22 사용자) — 적용 전 = 결과 카드(최종 판정 seed 포함), 적용 뒤 = 적용 요약 + 되돌리기 + 고정. 실행 중·되돌린 뒤 = 없음
// 실행 환경(ctx: 도면 메쉬·라인 함수)·미리보기 메쉬는 빼고 저장 — 열 때 지금 설계로 다시 만들어 붙임(app.js). enc/dec = seed 글 바꾸기(progressive seedToJson/seedFromJson)
const plain = ({ ctx, preview, ...x }) => x;
// 적용이 바꾼 화질·칸 크기(2026-12-25) — 되돌리면 적용 전 화질로(안 그러면 같은 설계의 숫자가 달라 보임). 적용 뒤 사용자가 화질을 바꿨으면 그대로
const GRID = ['quality', 'cellS', 'cellW'], gridOf = (o) => Object.fromEntries(GRID.map((k) => [k, o?.[k] ?? (k === 'quality' ? 'low' : null)]));
const sameGrid = (a, b) => GRID.every((k) => gridOf(a)[k] === gridOf(b)[k]);
export const gridUndo = (observe, fine) => (!fine || sameGrid(observe, fine) ? null : gridOf(observe));
export function restoreGrid(observe, prev, fine) {
  if (!prev || !fine || !sameGrid(observe, fine)) return false;
  Object.assign(observe, prev); return true;
}
export function adToFile(st, enc) {
  if (!st || st.running) return null;
  if (st.result) return { kind: 'result', data: { ...plain(st.result), seed: st.result.seed ? enc(st.result.seed) : null } };
  if (st.undo && st.applied) return { kind: 'applied', data: { applied: plain(st.applied), undo: st.undo, locked: st.locked ?? {} } };
  return null;
}
export function adFromFile(f, dec) {
  if (!f?.data) return null;
  if (f.kind === 'result') { const sd = f.data.seed ? dec(f.data.seed) : null; if (sd) delete sd.origin; return { result: { ...f.data, seed: sd } }; }   // 적용하면 최적화 최종 판정 값으로(파일 결과 표시 아님)
  if (f.kind === 'applied') return { applied: f.data.applied, undo: f.data.undo, locked: f.data.locked ?? {} };
  return null;
}
export function histFromRun(res, r, at, labelOf) {
  if (!res || res.cancelled || !r || res.unchanged) return [];
  const out = [], seen = new Set();
  const add = (design, v, kind) => {
    const s = v?.stats; if (!design || !s || s.empty || !Number.isFinite(s.Ulen)) return;
    const k = JSON.stringify(design); if (seen.has(k)) return; seen.add(k);
    const quick = !!s.quick, chance = quick ? v.chance ?? passChance(s, res.targets ?? r.targets ?? {}) : null;   // 빠른 검토 값(2026-11-15): 가능성 30% 미만은 추천에서 뺌 · 오차 = 길이·폭 중 큰 쪽
    if (quick && chance < CHANCE_MAYBE) return;
    out.push({ key: `${at}|${k}`, label: labelOf(design), Ulen: s.Ulen, Uwid: s.Uwid ?? null, eff: v.eff ?? NaN, leds: design.count != null ? design.count * (design.rows >= 2 ? design.rows : 1) : null, design, r, at, kind, ...(quick ? { quick, chance, se: Math.max(s.seLen ?? 0, s.seWid ?? 0) || null } : {}) });
  };
  if (!(r.clash > 0)) add(res.best, res.verified, 'final');
  for (const t of res.steps?.find((x) => x.stage === 'ledsVerify')?.tried ?? []) if (!t.clash) add(t.design, t.verified, 'alt');
  for (const t of res.steps?.filter((x) => x.stage === 'milkyRecheck') ?? []) add(t.design, t.verified, 'alt');   // 최종 판정 목표 근처 → ★ Milky 정밀 재확인(2026-11-21)
  for (const t of res.steps?.filter((x) => x.stage === 'ledsTwoRow') ?? []) for (const q of [t.one, t.pick]) if (q) add(q.design, q.verified, 'alt');   // 위치 단계 2열 검토(빠른 검토, 2026-11-21) — 고르지 않은 쪽(1열 또는 2열)도 대안으로
  for (const t of res.steps?.find((x) => x.stage === 'ledsCount')?.tried ?? []) add(t.design, t.verified, 'alt');   // 개수별 후보 ±2(빠른 검토, 2026-11-21)
  return out;
}
// 실행마다 이어 붙임(같은 사양·같은 값은 한 번) — 오래된 것부터 버려 최대 max 개
export function mergeHist(list, add, max = 60) {
  const out = [...(list ?? [])];
  for (const e of add) if (!out.some((x) => x.label === e.label && x.Ulen === e.Ulen && x.Uwid === e.Uwid)) out.push(e);
  return out.slice(-max);
}
// ---- 결과 화면(2026-11-08): 설정 · 진행 · 결과 중 '결과' ----
// 항목별 효과 — 단계 최고값(빠른 계산)의 차이를 전체 변화(정밀값 cur → best)에 맞춰 배분. 하나만 바뀌었으면 = 전체 변화
export function stageEffects(bests, cur, best, order = ['position', 'milky', 'shape']) {
  if (!bests || !cur || !best) return null;
  const ks = order.filter((k) => bests[k] && Number.isFinite(bests[k].Ulen));
  if (!ks.length) return null;
  const out = {};
  for (const ax of ['Ulen', 'Uwid']) {
    const tot = flU(best[ax]) - flU(cur[ax]);   // 카드의 ▲ 값(내림 표시끼리의 차)과 같게
    if (!Number.isFinite(tot)) continue;
    let prev = cur[ax]; const raw = ks.map((k) => { const v = bests[k][ax], d = Number.isFinite(v) && Number.isFinite(prev) ? v - prev : 0; if (Number.isFinite(v)) prev = v; return d; });
    const pos = raw.map((d) => Math.max(0, d)), S = pos.reduce((a, b) => a + b, 0);
    ks.forEach((k, i) => { (out[k] ??= {})[ax === 'Ulen' ? 'dl' : 'dw'] = S > 1e-9 ? (tot * pos[i]) / S : tot / ks.length; });
  }
  return out;
}
const verdictOf = (r) => (r.unchanged ? ['keep', '현재안 유지', r.caseCheck ? '고른 후보를 쓸 수 없음' : '더 나은 안 없음'] : r.targets?.judge?.all === 'near' ? ['near', '≈ 목표 근처', '통과·미달을 가를 수 없는 차이'] : r.feasible ? ['ok', '✓ 목표 통과', r.caseCheck ? '고른 후보' : '최적안을 찾음'] : ['bad', '✕ 목표 미달', r.caseCheck ? '고른 후보' : '가장 가까운 안']);
const ITEM_NAME = { LED: '① LED 배치', 'LED 높이': '① LED 높이', 형상: '③ 형상', Milky: '② Milky', '케이스 면': '케이스 면' };
const STAGE_KEY = { position: ['leds', 'height', 'position'], shape: ['shape'], milky: ['milky'], housing: ['housing'] };
// 무엇을 바꿔서 얼마나 좋아졌나 — 바뀐 항목 + 이번에 돌렸지만 그대로인 항목(그대로). 효과 = 그 단계 몫(≈)
function changeTableHtml(r, effects) {
  const ran = (k) => STAGE_KEY[k].some((x) => r.stages?.[x]);
  const seen = new Set(), rows = cmpParts(r).items.filter((it) => it.a !== it.b || ran(it.k)).map((it) => {
    const chg = it.a !== it.b, e = !seen.has(it.k) && chg ? effects?.[it.k] : null; seen.add(it.k);
    const sgn = fmtDp;
    const ef = e && (Number.isFinite(e.dl) || Number.isFinite(e.dw)) ? `<span class="rs-ef" title="단계별 빠른 계산값을 전체 변화에 맞춰 나눈 대략값">≈ ${sgn(e.dl ?? 0)} / ${sgn(e.dw ?? 0)}</span>` : '<span class="mut">–</span>';
    return `<tr><th>${ITEM_NAME[it.label] ?? it.label}</th><td class="mut">${it.a}</td><td>${chg ? `<b class="rs-new">${it.b}</b>${it.d}` : '<span class="mut">그대로</span>'}</td><td>${ef}</td></tr>`;
  });
  return rows.length ? `<div class="rs-h">무엇을 바꿔서 얼마나 좋아졌나</div><table class="rs-t"><tr><th>항목</th><th>이전</th><th>이후</th><th>효과 (길이 / 폭)</th></tr>${rows.join('')}</table>` : '<div class="rs-h mut">바뀐 항목 없음</div>';
}
// r = 이번 결과(없으면 applied = 적용한 결과) · hist = 지난 후보 · effects = 항목별 효과
// 짧은 글(2026-11-08) — 상자 안 글자 수 제한. 넘치면 … + 마우스 올리면 전체
export const clip = (t, n = 22) => { const s = String(t ?? ''); return s.length > n ? `<span title="${esc(s)}">${esc(s.slice(0, n - 1))}…</span>` : esc(s); };
const ledShort = (x, stepN) => x.rowCounts ? x.layoutText : (x?.stepOrig !== false && stepN != null && !x?.layoutText ? `LED ${x?.count ?? stepN}개` : `${x?.rows >= 2 ? `${x.rows}열×` : ''}${x?.count ?? '?'}개${x?.pitch > 0 ? ` · ${(+x.pitch).toFixed(1)}mm` : ''}`);
const FB = { position: ['① 위치/개수', FB_COL.position], shape: ['③ 형상', FB_COL.shape], milky: ['② Milky', FB_COL.milky] };
// 인자별 결과(설계 인자 상자에 넣음) — { chg, chip(바뀜/그대로/고정/안 돌림), body(이전 → 이후, 짧게), eff(효과 ≈) } | null
export function factorResult(x, effects, locked = {}, k) {
  if (!x || !FB[k]) return null;
  const html = factorBoxesHtml(x, effects, locked, k);
  return html;
}
// 최적화 인자 상자 3개 — 이전 → 이후(짧게) · 효과(≈ 길이/폭) · 상태(바뀜/그대로/고정/안 돌림)
function factorBoxesHtml(x, effects, locked = {}, only = null) {
  const c = x.cur ?? {}, b = x.best ?? {}, ran = (k) => STAGE_KEY[k].some((q) => x.stages?.[q]);
  const val = {
    position: [ledShort(c, x.stepLeds), x.best?.stepOrig === true ? ledShort(c, x.stepLeds) : ledShort(b, x.stepLeds), [x.height && nz(x.height.dz) ? `높이 ${sg(x.height.dz)}mm` : '', nz(b.wCenter) ? `폭 위치 ${sg(b.wCenter)}mm` : ''].filter(Boolean).join(' · ')],
    shape: [c.shape ? shapeText(c.shape) : '원본', x.shape ? shapeText(x.shape) : c.shape ? shapeText(c.shape) : '원본', ''],
    milky: [Number.isFinite(c.milky) ? fmtMilky(c.milky) : '–', Number.isFinite(b.milky) ? fmtMilky(b.milky) : '–', ''],
  };
  const box = (k) => {
    const [name, col] = FB[k], [a0, b0, extra] = val[k], chg = a0 !== b0 || !!extra, e = chg ? effects?.[k] : null;
    const st = chg ? ['chg', '바뀜'] : locked[k] ? ['lock', '🔒 고정'] : ran(k) ? ['same', '그대로'] : ['off', '안 돌림'];
    const sgn = fmtDp;
    const ef = e && (Number.isFinite(e.dl) || Number.isFinite(e.dw)) ? `<div class="rs-fef" title="단계별 빠른 계산값을 전체 변화에 맞춰 나눈 대략값">효과 ≈ 길이 ${sgn(e.dl ?? 0)} · 폭 ${sgn(e.dw ?? 0)}</div>` : '';
    const body = chg ? `<div class="rs-fv"><span class="mut">${clip(a0, 14)}</span> → <b>${clip(b0, 20)}</b>${extra ? ` <b>${esc(extra)}</b>` : ''}</div>` : `<div class="rs-fv mut">${clip(a0, 26)}</div>`;
    if (only) return { chg, off: st[0] === 'off', chip: st[1], body: body.replace(/^<div class="rs-fv( mut)?">|<\/div>$/g, ''), eff: ef.replace(/^<div class="rs-fef"[^>]*>|<\/div>$/g, '') };
    return `<div class="rs-fb rs-${st[0]}" style="--fb:${col}"><div class="rs-fh"><b>${name}</b><span class="rs-fs">${st[1]}</span></div>${body}${ef}</div>`;
  };
  if (only) return box(only);
  return `<div class="rs-fbs">${['position', 'milky', 'shape'].map(box).join('')}</div>`;
}
// 최적화 뒤에도 미달일 때 다음 할 일(순수, 2026-11-12 평가) — 이번에 안 돌린 항목(위치·Milky·형상)을 켜고 다시 해 보라고만. 몰래 켜지 않음.
// 남은 차이 = 판정과 같은 규칙(0.1% 내림 표시끼리, judgeText 와 같음)
export function nextTryText(r) {
  if (!r || r.feasible || !r.best) return '';
  const S = r.stages ?? {}, ran = { position: !!(S.position || S.leds || S.height || r.endFed || r.keptLayout), shape: !!S.shape, milky: !!S.milky };
  const off = [['position', '위치'], ['milky', 'Milky'], ['shape', '형상']].filter(([k]) => !ran[k]).map(([, n]) => n);
  if (!off.length) return '';
  const tg = r.targets ?? {}, gap = (v, t) => (Number.isFinite(v) && Number.isFinite(t) && Math.floor(v * 1000 + 1e-9) < Math.floor(t * 100 + 1e-9) * 10 ? `−${((Math.floor(t * 100 + 1e-9) * 10 - Math.floor(v * 1000 + 1e-9)) / 10).toFixed(1)}%p` : '');
  const g = [gap(r.best.Ulen, tg.len) && `길이 ${gap(r.best.Ulen, tg.len)}`, gap(r.best.Uwid, tg.wid) && `폭 ${gap(r.best.Uwid, tg.wid)}`].filter(Boolean).join(' · ');
  return `남은 차이 ${g || '–'} → ${off.join('·')}도 체크하고 다시 실행해 보세요`;
}
// 긴 문구 → 화면용 짧은 글(2026-11-12 사용자: 회색 글이 많아 정신없음 — 전체는 마우스를 올리면). '참고:' 떼고 ' — ' 앞만
export const shortNote = (t) => {
  const s = String(t ?? '').replace(/^💡\s*/, '').replace(/^참고:\s*/, '');
  const nx = s.match(/^남은 차이 .*→ (.+)도 체크하고 다시 실행해 보세요$/);
  if (nx) return `다음: ${nx[1]}도 체크해 다시 실행`;
  const cs = s.match(/^추천: 부품 속성에서 케이스 면을 '(.+?)'\(으\)로 바꾸면 (.+?) 정도 오름/);
  if (cs) return `케이스 면 ${cs[1]} → ${cs[2]}`;
  return clip(s.split(' — ')[0], 38);
};
const tipNote = (t, cls = '') => `<div class="rs-note${cls ? ` ${cls}` : ''}" title="${esc(String(t).replace(/^💡\s*/, ''))}">${cls === 'warn' ? '⚠' : '💡'} ${esc(shortNote(t))}</div>`;
// 밝기 확인이 꺼져 있을 때의 어두워짐 한 줄(2026-12-20) — 효율이 2%p 이상 떨어지고(예전 알림 기준) 전체 빛(효율 × LED 수)도 줄었을 때만
const darkerHtml = (cur, best) => { const k = observationRatio(cur, best), d = Math.round((1 - k) * 100); return d >= 1 ? `<div class="rs-note warn lum-off" title="관측면에 닿는 전체 빛(같은 LED 기준) — 밝기가 중요하면 ③ 목표 설정에서 [밝기도 확인]을 켜세요">⚠ 이전보다 빛 약 ${d}% 줄어듦</div>` : ''; };
const effDropHtml = (cur, best) => (Number.isFinite(cur?.eff) && Number.isFinite(best?.eff) && best.eff - cur.eff <= -0.02 ? `${darkerHtml(cur, best)}<div class="rs-note warn lum-only" title="광 효율 ${((cur.eff - best.eff) * 100).toFixed(1)}%p 감소 — 같은 광속이면 그만큼 어두워짐">⚠ 광 효율 −${((cur.eff - best.eff) * 100).toFixed(1)}%p</div>` : '');
const reduceBtn=r=>r.canReduceRing ? '<button type="button" data-ad="reduceRing" title="통과한 설계를 유지하면서 더 적은 수량을 고화질로 검증합니다">LED 수량 더 줄이기</button>' : '';
const toSetBtn = '<button type="button" data-ad="toSet" title="항목을 다시 고르고 새로 최적화">⚙ 설정 바꾸기</button>';
// 참고 한 줄씩(최대 3) — 화면엔 짧게, 전체는 마우스. 다음 할 일(nextTryText)이 맨 앞
function notesLines(r) {
  const n = [
    nextTryText(r), oneRowHint(r), r.sharpErr ?? '', r.shapeNote ? `형상 그대로: ${r.shapeNote}` : '', shapeMissText(r),
    r.lowered ? loweredText(r.lowered, r.unchanged) : '', !r.feasible && r.peek ? peekText(r.peek, r.lumOn) : '',
  ].filter(Boolean).slice(0, 3).map((t) => tipNote(t, t === r.sharpErr ? 'warn' : ''));   // 정밀 재계산 실패 = 경고(2026-11-17)
  const ch = caseHintText(r) ? `<div class="rs-note m3-rhint" title="${esc(caseHintText(r))} — 케이스 부품 속성에서 직접 바꿈">💡 ${esc(shortNote(caseHintText(r)))}</div>` : '';
  return n.join('') + ch;
}
// ---- 결과 화면 시안 4(2026-11-25 사용자): 빛 분포 이전/이후 · 기구 변경 단면 · 부품 영향 · 검토 흐름 · 시뮬레이션 근거 ----
// 관측면 맵(i*nw+j, i = 길이) → 작은 그림 {w,h,v(0~1, 칸 평균/최대)} — 파일에 저장해도 작게(길이 ≤W · 폭 ≤H 칸)
export function thumbMap(map, ns, W = 60, H = 8) {
  const n = map?.length ?? 0, nw = ns > 0 ? Math.round(n / ns) : 0;
  if (!n || nw < 1 || nw * ns !== n) return null;
  const w = Math.min(W, ns), h = Math.min(H, nw), v = new Array(w * h).fill(0), c = new Array(w * h).fill(0);
  for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) { const x = map[i * nw + j]; if (!Number.isFinite(x)) continue; const k = Math.min(h - 1, Math.floor((j * h) / nw)) * w + Math.min(w - 1, Math.floor((i * w) / ns)); v[k] += x; c[k]++; }
  const a = v.map((s, k) => (c[k] ? s / c[k] : 0)), mx = Math.max(...a);
  return { w, h, v: a.map((x) => (mx > 0 ? Math.round((x / mx) * 1000) / 1000 : 0)) };
}
const RAMP = [[12, 20, 60], [40, 90, 170], [90, 180, 200], [240, 220, 120], [255, 250, 220]];
const rampOf = (t) => { t = Math.max(0, Math.min(1, t)); const s = t * 4, i = Math.min(3, Math.floor(s)), f = s - i; return `rgb(${RAMP[i].map((v, k) => Math.round(v + (RAMP[i + 1][k] - v) * f)).join(',')})`; };
export function mapThumbSvg(t) {
  if (!t?.v?.length) return '';
  let r = ''; for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) r += `<rect x="${x}" y="${y}" width="1.05" height="1.05" fill="${rampOf(t.v[y * t.w + x])}"/>`;
  return `<svg class="rs-map" viewBox="0 0 ${t.w} ${t.h}" preserveAspectRatio="none" role="img" aria-label="관측면 2D 광량 분포">${r}</svg>`;
}
// 검토 흐름 — 무엇을 어떻게 검토했나(결과값은 지난 후보 표에) · off = 이번에 안 돌린 항목
export function reviewFlow(steps = [], { cur = {}, nMax = null, stages = {} } = {}) {
  const has = (s) => steps.some((x) => x?.stage === s), items = [];
  const lat = steps.find((x) => x?.stage === 'ledsLateral');
  if (lat) { const ws = (lat.results ?? []).map((q) => q.wCenter).filter((w) => Number.isFinite(w) && w !== 0); items.push({ k: 'position', t: '위치', v: ws.some((w) => w > 0) && ws.some((w) => w < 0) ? '폭 양쪽 이동' : '어두운 쪽 이동' }); }
  if (has('leds') || has('ledsCount') || has('ledsVerify')) { const n0 = ledTotal(cur), ok0 = Number.isFinite(n0), rings = steps.find(x => x.stage === 'leds')?.rowCounts; items.push({ k: 'position', t: '개수', v: rings ? `${n0} → ${rings[0]+rings[1]}개` : ok0 && nMax ? `${n0} → 최대 ${nMax}` : ok0 ? `${n0}개부터` : '늘려 봄' }); }
  if (has('ledsTwoRow') || has('ledsRows')) { const mx = Math.max(2, ...steps.filter((x) => x?.stage === 'ledsRows').flatMap((x) => (x.tried ?? []).map((t) => (t?.design?.rows >= 2 ? Math.round(t.design.rows) : 1)))); const ck = steps.map((x) => (x?.stage === 'ledsTwoRow' || x?.stage === 'ledsRows') && x.clash ? +String(x.clash).match(/^(\d+)열/)?.[1] : NaN).find(Number.isFinite);   // 부품과 겹쳐 멈춘 열 수
    items.push({ k: 'position', t: '열', v: ck === 2 ? '2열 겹침' : `${mx > 2 ? `2→${mx}열` : '2열'}${ck ? ` · ${ck}열 겹침` : ''}` }); }
  const mk = steps.filter((x) => x?.stage === 'milky').flatMap((x) => (x.rows ?? []).map((q) => +q.milky)).filter(Number.isFinite);
  if (mk.length) items.push({ k: 'milky', t: 'Milky', v: `${Math.min(...mk).toFixed(1)}~${Math.max(...mk).toFixed(1)}` });
  const sh = steps.filter((x) => x?.stage === 'shapeScreen' || x?.stage === 'shapeField'), shN = sh.reduce((a, x) => a + (x.results?.length ?? x.tried?.length ?? 0), 0);
  if (sh.length || has('shape')) items.push({ k: 'shape', t: '형상', v: shN ? `후보 ${shN}개` : '입광면 다듬기' });
  const ran = new Set(items.map((x) => x.k)); if (stages.position || stages.leds) ran.add('position'); if (stages.shape) ran.add('shape'); if (stages.milky) ran.add('milky');
  return { items, off: [['position', '위치'], ['milky', 'Milky'], ['shape', '형상']].filter(([k]) => !ran.has(k)).map(([, n]) => n) };
}
const rowsN = (x) => (x?.rows >= 2 ? Math.round(x.rows) : 1);
export function partImpactText(cur = {}, best = {}) {
  const a = ledTotal(cur), b = ledTotal(best), out = [];
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) out.push(`LED ${a} → ${b}개 (${b<a ? (a-b)+'개 절감' : '×'+(b/a).toFixed(1)})`);
  if (rowsN(best) > rowsN(cur)) out.push('LED PCB 새로 설계');
  if (Number.isFinite(cur.milky) && Number.isFinite(best.milky) && Math.abs(cur.milky - best.milky) >= 0.0005) out.push(`Milky ${fmtMilky(cur.milky)} → ${fmtMilky(best.milky)}`);
  const sh = best.shape ? shapeText(best.shape) : ''; if (sh && sh !== (cur.shape ? shapeText(cur.shape) : '')) out.push(`형상 ${sh}`);   // 두께 변화도 적용 전에 한 줄로(2026-12-16 검토)
  return out.join(' · ');
}
// 정면 휘도와 전체 관측 광량을 구분한다.
export function brightText(cur = {}, best = {}) {
  if (cur.lum > 0 && best.lum >= 0 && best.lum != null) return `평균 휘도 ×${(best.lum / cur.lum).toFixed(2)}`;
  const k = observationRatio(cur, best);
  return Math.abs(k - 1) >= 0.05 ? `관측 광량 ×${k.toFixed(2)}` : '';
}
// 기구 변경 단면(이전 | 이후) — 확산판 진하기 = Milky, 그 아래 LED 열
function sectionBody(x, x0, hi) {
    const op = Number.isFinite(x.milky) ? Math.min(0.95, 0.15 + 0.08 * x.milky) : 0.15, k = rowsN(x), nd = Math.min(k, 6), cw = 10, gp = 4, w0 = x0 + 55 - (nd * cw + (nd - 1) * gp) / 2;
    const leds = Array.from({ length: nd }, (_, i) => `<rect class="rs-led" x="${(w0 + i * (cw + gp)).toFixed(1)}" y="56" width="${cw}" height="8" rx="1"/>`).join('');
    const n = x.count ?? ledTotal(x), lb = x.cavity ? x.layoutText : x.rowCounts ? `외측 ${x.rowCounts[0]}개 · 내측 ${x.rowCounts[1]}개` : `${k}열 × ${Number.isFinite(n) ? n : '?'}${x.pitch > 0 && hi ? ` · 피치 ${(+x.pitch).toFixed(1)}` : ''}`;
    return `<rect class="rs-mk" x="${x0}" y="22" width="110" height="10" rx="2" opacity="${op.toFixed(2)}"/><rect class="rs-pcb" x="${x0}" y="64" width="110" height="5"/>${leds}
      <text class="rs-st${hi ? ' hi' : ''}" x="${x0 + 55}" y="48">${Number.isFinite(x.milky) ? `Milky ${fmtMilky(x.milky)}` : '확산판'}</text><text class="rs-st${hi ? ' hi' : ''}" x="${x0 + 55}" y="84">${esc(lb)}</text>`;
}

export function mechSectionSvg(cur = {}, best = {}) {
  return `<svg class="rs-sec" viewBox="0 0 300 90" role="img" aria-label="기구 변경 단면 — 이전과 이후"><text class="rs-st" x="70" y="12">이전</text><text class="rs-st" x="225" y="12">이후</text>${sectionBody(cur, 15, false)}<path class="rs-arr" d="M135 46 H160 M155 42 L160 46 L155 50"/>${sectionBody(best, 170, true)}</svg>`;
}
export const runText = (run) => [run?.n > 0 ? `탐색 후보 ${run.n}개` : '', '정밀 검증 ✓', run?.sec > 0 ? (run.sec >= 60 ? `${Math.round(run.sec / 60)}분` : `${Math.round(run.sec)}초`) : ''].filter(Boolean).join(' · ');
const passOf = (v, t) => Number.isFinite(v) && Number.isFinite(t) && Math.floor(v * 1000 + 1e-9) >= Math.floor(t * 100 + 1e-9) * 10;
const gapOf = (v, t) => (Number.isFinite(v) && Number.isFinite(t) && !passOf(v, t) ? ((Math.floor(t * 100 + 1e-9) * 10 - Math.floor(v * 1000 + 1e-9)) / 10).toFixed(1) : null);
function gapLine(r) { const tg = r.targets ?? {}, a = gapOf(r.best?.Ulen, tg.len), b = gapOf(r.best?.Uwid, tg.wid); return [a && `길이 −${a}%p`, b && `폭 −${b}%p`].filter(Boolean).join(' · '); }
const marginLine = (r) => { const tg = r.targets ?? {}, m = (v, t) => (Number.isFinite(v) && Number.isFinite(t) && passOf(v, t) ? `+${((Math.floor(v * 1000 + 1e-9) - Math.floor(t * 100 + 1e-9) * 10) / 10).toFixed(1)}%p` : ''), a = m(r.best?.Ulen, tg.len), b = m(r.best?.Uwid, tg.wid); return [a && `길이 ${a}`, b && `폭 ${b}`].filter(Boolean).join(' · '); };
// 밝기 비(효율 × LED 수) — 모르면 NaN
const observationRatio = (cur = {}, best = {}) => { const a = ledTotal(cur), b = ledTotal(best); return a > 0 && b > 0 && cur.eff > 0 && best.eff > 0 ? (best.eff * b) / (cur.eff * a) : NaN; };
// 이전·이후 그림을 같은 밝기 눈금으로(2026-12-16 검토) — 각자 최대로 맞추면 어두워진 안도 밝게 보였음. 평균 밝기 비 = 효율 × LED 수 비
export function sameScaleThumbs(cur = {}, best = {}) {
  const a = cur.thumb, b = best.thumb, k = observationRatio(cur, best), mean = (t) => (t?.v?.length ? t.v.reduce((x, y) => x + y, 0) / t.v.length : 0);
  if (!(k > 0) || !(mean(a) > 0) || !(mean(b) > 0)) return [a, b];
  const sb = (k * mean(a)) / mean(b), mx = Math.max(Math.max(...a.v), sb * Math.max(...b.v));
  return [{ ...a, v: a.v.map((x) => x / mx) }, { ...b, v: b.v.map((x) => (x * sb) / mx) }];
}
// 항목별 판정(순수, 2026-12-16 검토) — 균일도 통과가 밝기·소재·기구까지 통과로 읽히지 않게. 판정 숫자·규칙은 그대로(균일도 = verdictOf)
export function resultChecks(r) {
  const v = verdictOf(r)[0], lum = r.best?.lum, t = r.targetLum > 0 ? r.targetLum : null;
  return [
    { k: 'uni', cls: v === 'near' ? 'near' : r.feasible ? 'ok' : 'bad', text: `균일도 ${v === 'near' ? '목표 근처' : r.feasible ? '통과' : '미달'}`, tip: '길이·폭 균일도를 정밀 검증한 값으로 판정' },
    Number.isFinite(lum) ? { k: 'lum', cls: t ? (lum >= t ? 'ok' : 'bad') : '', text: `밝기 예상 ${Math.round(lum).toLocaleString('en-US')} cd/m²${t ? ` (목표 ${Math.round(t).toLocaleString('en-US')})` : ''}`, tip: '정밀 계산의 정면 ±10° 광량과 LED 광속 기준' } : { k: 'lum', cls: 'todo', text: '밝기 미확인', tip: 'LED 광속을 입력하면 휘도를 확인할 수 있음' },
    r.fineGrid && r.shape ? { k:'mold', cls:'todo', text:'금형 검토 필요', tip:'단면과 잔여 두께를 확인하고 구배·언더컷은 CAD에서 검토하세요.' } : null,
    r.matPending > 0 ? { k: 'mat', cls: 'todo', text: `소재 확인 필요 ${r.matPending}개 — 가정값으로 계산한 결과`, tip: '소재가 정해지지 않아 가정값으로 계산한 부품 — 오른쪽 위 [소재 확인] 에서 맞는지 확인하거나 바꾸기' } : null,
    { k: 'mech', cls: r.clash > 0 ? 'bad' : r.inspection?.state !== 'checked' || r.inspection.existing.length ? 'todo' : 'ok',
      text: r.inspection?.state === 'failed' ? '간섭 검사 실패' : r.clash > 0 ? `LED 간섭 ${r.clash}건` : r.inspection?.state !== 'checked' ? 'LED 몸체 미검사' : r.inspection.existing.length ? `기존 간섭 ${r.inspection.existing.length}건 확인 필요` : 'LED 신규 간섭 없음',
      tip: r.inspection?.existing?.join(', ') || 'LED 몸체와 기구 부품 기준. 조립성은 원본 CAD에서 확인하세요.' },
  ].filter(Boolean);
}
const CK = { ok: '✓', bad: '✕', near: '≈', todo: '!' };
const checksHtml = (r) => `<div class="rs-ck">${resultChecks(r).filter((x) => (x.k !== 'uni' || r.unchanged) && (x.k !== 'mech' || !(r.clash > 0))).map((x) => `<span class="${x.cls}${x.k === 'lum' ? ' lum-only' : ''}" title="${esc(x.tip)}">${CK[x.cls] ? `${CK[x.cls]} ` : ''}${esc(x.text)}</span>`).join('')}</div>`;
export function sectionDrawing(pair, after, design) {
  const { sides, span, across, top, bottom } = pair;
  const side = sides[+after], scale = 58/(bottom-top);
  const X = i => 22+336*i/(side.length-1), Y = v => 12+(v-top)*scale;
  const path = rows => {
    let d = '', lower = [];
    rows.concat([null]).forEach((row,i) => {
      if (!row) {
        if (lower.length) d += lower.reverse().join('')+'Z';
        lower = [];
        return;
      }
      const x = X(i).toFixed(1);
      d += (lower.length?'L':'M')+x+' '+Y(row[0]).toFixed(1);
      lower.push('L'+x+' '+Y(row[1]).toFixed(1));
    });
    return d;
  };
  const t = side.map(row=>row ? row[1]-row[0] : NaN), valid = t.filter(Number.isFinite);
  const lo = Math.min(...valid), hi = Math.max(...valid);
  const mark = (v,label,y) => {
    const i = t.indexOf(v), x = X(i), [a,b] = side[i], tx = Math.max(65,Math.min(315,x));
    return `<path d="M${x-4} ${Y(a)}h8m-4 0V${Y(b)}m-4 0h8M${x} ${Y(b)}L${tx} ${y-11}" stroke="currentColor" fill="none"/>
      <text class="rs-st hi" x="${tx}" y="${y}">${label} ${v.toFixed(2)} mm</text>`;
  };
  const leds = design.rowCounts ? '외측 '+design.rowCounts[0]+' · 내측 '+design.rowCounts[1] : 'LED '+ledTotal(design)+'개';
  return `<div class="rs-section">
    <span>${across?'길이 중앙의 폭':'폭 중앙의 길이'} 단면 · ${span.toFixed(2)} mm · 두께축 확대${after?' · 점선은 이전':''}</span>
    <svg class="rs-sec" viewBox="0 0 380 109" role="img" aria-label="해석 메시 단면 두께">
      <path fill="${after?'#16b8ad':'#649cf4'}" fill-opacity=".42" stroke="currentColor" d="${path(side)}"/>
      ${after?'<path stroke="currentColor" stroke-dasharray="4 3" fill="none" d="'+path(sides[0])+'"/>':''}
      ${hi-lo<.005?mark(lo,'두께',94):mark(lo,'단면 최소',86)+mark(hi,'단면 최대',105)}
    </svg>
    <div class="rs-spec">${leds}${design.rowCounts?' · 열 간격 '+(2*design.rowGap).toFixed(2)+' mm':''}${Number.isFinite(design.milky)?' · Milky '+fmtMilky(design.milky):''}</div>
  </div>`;
}

function baHtml(r, applied = false, act = {}) {   // act = { before, after } 카드별 결정 단추 — 누르면 그 그림의 설계가 됨(2026-12-20 사용자) · rest = 나머지 단추 줄
  const tg = r.targets ?? {}, c = r.cur ?? {}, b = r.best ?? {}, pc = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '–');
  const val = (v, t, judge) => judge === 'near'
    ? `<b class="near" title="목표 근처 · 고화질로 재확인">${fmtJudge(v)} ≈</b>`
    : (Number.isFinite(t) ? `<b class="${passOf(v, t) ? 'ok' : 'bad'}">${fmtJudge(v)} ${passOf(v, t) ? '✓' : '✕'}</b>` : `<b>${fmtJudge(v)}</b>`);
  const bt = brightText(c, b), [ta, tb] = sameScaleThumbs(c, b), same = ta !== c.thumb;
  const column = (x, thumb, after) => {
    const title = after ? '이후' : '이전';
    // 계산 기준 표시(2026-12-24 기구 검토 1) — 이전·이후 모두 고화질로 다시 계산한 값(엔진 judgeCurrent · 2026-12-25 고침: 전에는 이전을 '빠른 계산'이라고 잘못 적음)
    const status = after ? (applied ? '적용됨' : r.unchanged ? '현재안 유지' : r.fineGrid ? '정밀 검증 · 고화질' : '정밀 검증') : r.fineGrid ? '최적화 시작 시점 · 고화질' : '최적화 시작 시점';
    const stTip = !after && r.fineGrid ? ' title="이후와 같은 기준(고화질)으로 시작 설계를 다시 계산한 값 — 저·중화질 화면 값보다 낮게 나올 수 있음"' : '';
    const u = (v, k) => after ? val(v, tg[k], tg.judge?.[k]) : fmtJudge(v);
    const shape = x.cavity ? 'PCB 폭 '+x.cavity.pcbWidth.toFixed(2)+' mm · 거리 '+x.cavity.gap.toFixed(2)+' mm' : x.shape ? shapeText(x.shape) : '';
    return `<section class="rs-side" data-side="${after ? 'after' : 'before'}" aria-label="${title} 설계">
      <div class="rs-side-title"><b>${title}</b> <span class="mut"${stTip}>${status}</span></div>
      ${mapThumbSvg(thumb) || '<div class="rs-map mut">저장된 분포 없음</div>'}
      <div class="rs-bav"><span>길이 ${u(x.Ulen, 'len')}</span><span>폭 ${u(x.Uwid, 'wid')}</span><span class="lum-only">효율 ${pc(x.eff)}</span></div>
      ${!after && Number.isFinite(x.shown?.Ulen) ? `<div class="mut" title="같은 설계 — 계산 화질이 달라 숫자가 다름. 이전·이후 비교는 고화질끼리">시작 전 화면 ${fmtJudge(x.shown.Ulen)}${Number.isFinite(x.shown.Uwid) ? ` / ${fmtJudge(x.shown.Uwid)}` : ''} · ${esc(x.shown.q)}</div>` : ''}
      ${r.section ? sectionDrawing(r.section, after, x) : `<div class="rs-section"><span class="mut">기구 단면 개념도</span>
        <svg class="rs-sec" viewBox="0 16 200 74" role="img" aria-label="${title} 기구 단면">${sectionBody(x, 45, after)}</svg>
      </div>`}
      <div class="rs-spec">${shape ? esc(shape) : '기본 형상'}${after && bt ? `<details class="rs-bright lum-only" data-keep="rs-bright"><summary>밝기 비교</summary>${esc(bt)}</details>` : ''}</div>
      ${(after ? act.after : act.before) ? `<div class="rs-act">${after ? act.after : act.before}</div>` : ''}
    </section>`;
  };
  const impact = partImpactText(c, b);
  return `<div class="rs-ba">
    <div class="rs-h">2D 광량 분포 <span class="mut">${same ? '같은 밝기 눈금' : '각 설계별 눈금'}</span><span class="m3-ad-sp"></span>${(applied ? r.ctx && r.design : !r.unchanged) ? cmpBtn : ''}</div>
    <div class="rs-grid">${column(c, ta, false)}${column(b, tb, true)}</div>${layoutTable(r)}${act.rest ?? ''}
    ${impact ? `<div class="rs-impact"><b>변경 사항</b> · ${esc(impact)}</div>` : ''}
  </div>`;
}
// 3D 화면을 위(이전)·아래(이후)로 나눠 바뀐 부위를 크게(2026-12-15 사용자)
const cmpBtn = '<button type="button" data-ad="cmp3d" title="3D 화면을 위(이전)·아래(이후)로 나눠 바뀐 부위를 크게 비교">3D로 전후 비교</button>';
// 적용한 뒤 도면 반영(순수, 2026-12-24 기구 검토 7) — 파일 › 내보내기와 같은 동작. LED 배치가 바뀌면 LED STEP, 형상이 바뀌면 기구 STEP, CAD 변경표는 늘
export function exportRowHtml(r) {
  if (!r) return '';
  const c = r.cur ?? {}, b = r.best ?? {}, led = !!r.layoutDiff || ledTotal(c) !== ledTotal(b) || (c.rows ?? 1) !== (b.rows ?? 1), shape = !!b.shape && JSON.stringify(b.shape) !== JSON.stringify(c.shape ?? null);
  return `<div class="rs-btn rs-export"><span class="mut" title="바뀐 설계를 CAD 도면에 옮기는 파일 — 파일 › 내보내기와 같음">도면 반영</span>${led ? '<button type="button" data-ad="exLed" title="바뀐 LED·PCB 배치를 도면 좌표 그대로 STEP 으로">LED STEP</button>' : ''}${shape ? '<button type="button" data-ad="exMech" title="바뀐 형상을 반영한 기구 STEP">기구 STEP</button>' : ''}<button type="button" data-ad="exCad" title="원래 도면 대비 바뀐 값(LED 좌표·Milky·소재 등) 표 · TXT">CAD 변경표</button></div>`;
}
function layoutTable(r) {
  const byXY = (L) => [...L].sort((p, q) => p[0] - q[0] || p[1] - q[1]);   // 이전·이후 같은 정렬(X→Y 오름차순, 2026-12-24 기구 검토 7 — 이후만 거꾸로라 비교 어려웠음)
  const a = r.layoutDiff?.before && byXY(r.layoutDiff.before), b = r.layoutDiff?.after && byXY(r.layoutDiff.after);
  if (!a || !b) return '';
  const xy = p => p ? p.map(v => v.toFixed(2)).join(' / ') : '–';
  const rows = Array.from({length:Math.max(a.length,b.length)}, (_,i) =>
    '<tr><td>'+(i+1)+'</td><td>'+xy(a[i])+'</td><td>'+xy(b[i])+'</td></tr>').join('');
  const checks = r.countChecks?.length || r.countSkip ? '<details data-keep="counts"><summary>LED 수량별 고화질 검증</summary>' +
    (r.countChecks ?? []).map(t => '<div>' + t.count + '개' + (t.layout ? ' · '+esc(t.layout) : '') + (Number.isFinite(t.milky) ? ' · Milky ' + fmtMilky(t.milky) : '') + ' · 길이 ' + fmtJudge(t.len) + ' · 폭 ' + fmtJudge(t.wid) + (t.ok ? ' · 통과' : ' · '+esc(t.why || '통과 미확인')) + (t.reuse?' · 이전 검증 재사용':Number.isFinite(t.elapsed)?' · 누적 '+t.elapsed+'초':'') + '</div>').join('') +
    (r.countSkip ? '<div class="mut">' + r.countSkip.count + '개에서 통과 여유 ' + (Math.floor(r.countSkip.margin * 1000 + 1e-9) / 10).toFixed(1) + '%p — 1.5%p 보다 작아 LED 를 더 줄여 보지 않음</div>' : '') + '</details>' : '';
  return checks + '<details data-keep="coordinates"><summary>LED 중심 좌표 · '+a.length+' → '+b.length+'개 (mm)</summary>'+
    '<div class="mut">도면 기준 발광점입니다. 두 목록은 각 배치 순서이며 같은 부품 번호를 뜻하지 않습니다.</div>'+
    '<div style="max-height:180px;overflow:auto"><table style="width:100%;text-align:center;font-variant-numeric:tabular-nums"><thead><tr><th>순번</th><th>이전 X / Y</th><th>이후 X / Y</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}
function summaryLine(r) {
  const wall = r.wall, b = r.best;
  if (!b) return '';
  const lines = [r.edited ? '적용 후 설계 변경 · 균일도는 현재 계산, 치수와 간섭은 적용 당시 기준' : '', r.checkedQuality ? '현재 계산 · ' + ({high:'고화질',mid:'중화질',low:'저화질'}[r.checkedQuality] ?? r.checkedQuality) :
    r.fineGrid ? '고화질 검증 · 0.5 mm 이하' : '', wall ? `${wall.name} · 부품 전체 최소 잔여 두께 ${Number.isFinite(wall.mm) ? wall.mm.toFixed(2) + ' mm (추정)' : '미확인'}` : '',
    Number.isFinite(b.milky) ? 'Milky ' + fmtMilky(b.milky) : '',
    b.cavity ? 'LED–확산판 '+b.cavity.gap.toFixed(2)+' mm · PCB 폭 '+b.cavity.pcbWidth.toFixed(2)+' mm · 벽 '+(b.cavity.kind==='specular'?'정반사':'백색 확산')+' '+ +(100*b.cavity.R).toFixed(1)+'%'+(b.cavity.edge?' · 측면 '+ +(100*(b.cavity.edgeR??b.cavity.R)).toFixed(1)+'%':'')+(b.cavity.white?' · PCB '+ +(100*(b.cavity.pcbR??.9)).toFixed(1)+'%':'')+' ('+(b.cavity.measured?'사용자 실측 대조':'가정값')+')' : '',
    b.cavity?.fast?'빠른 목표 확인 · 최소 수량 미검증':'',
    b.cavity?.tooling?'벽 최소 단면 '+b.cavity.minSection.toFixed(2)+' mm · 최소 구배 '+b.cavity.draft.toFixed(2)+'° · 안착 폭 '+b.cavity.seat.toFixed(2)+' mm · PCB 한쪽 여유 '+b.cavity.assembly.toFixed(2)+' mm · 벽 하단 확장 '+b.cavity.skirt.toFixed(2)+' mm'+(Number.isFinite(b.cavity.outerDiameter)?' · 외경 '+b.cavity.outerDiameter.toFixed(2)+' / 내경 '+b.cavity.innerDiameter.toFixed(2)+' mm':'')+' · 공차·이형 검토 필요':b.cavity?'금형·조립 추가 조건 해제':'',
    r.stages?.leds ? `LED 자동 배치 ΔZ ${b.cavity ? b.cavity.dz.toFixed(2) : '0'} mm · ${r.lockRotation ? '회전 고정' : '링·곡선은 경로 따라 회전'}` : ''];
  return lines.length ? '<div class="rs-note">' + esc(lines.filter(Boolean).join(' · ')) + '</div>' : '';
}
function flowHtml(f, run = null, best = null) {
  if (!f?.items?.length) return '';
  const col = { position: 'p', shape: 's', milky: 'm' }, uv = (x) => `${(Math.floor(x.Ulen * 1000 + 1e-9) / 10).toFixed(1)}${Number.isFinite(x.Uwid) ? `/${(Math.floor(x.Uwid * 1000 + 1e-9) / 10).toFixed(1)}` : ''}%`;
  const exp = Number.isFinite(run?.exp?.Ulen) ? `<span class="mut" title="탐색 중 가장 좋았던 후보의 빠른 계산 어림값(길이/폭) — 판정에는 쓰지 않음">예상 ≈${uv(run.exp)}</span><span class="rs-fa">›</span>` : '';
  return `<div class="rs-flow"><span class="mut">검토</span>${f.items.map((x) => `<span class="rs-fi"><b class="rs-c${col[x.k]}">${esc(x.t)}</b> ${esc(x.v)}</span>`).join('<span class="rs-fa">›</span>')}<span class="rs-fa">›</span>${exp}<b title="빛을 더 많이 쏴 다시 계산한 값 — 판정은 이 값으로">★ 정밀 검증${Number.isFinite(best?.Ulen) ? ` ${uv(best)}` : ''}</b>${f.off.length ? `<span class="m3-ad-sp"></span><span class="mut">${esc(f.off.join('·'))} 안 돌림</span>` : ''}</div>`;
}
// 결과 화면 — 판정 · 균일도 카드 · 최적화 인자 상자 · 참고 · 단추 · 지난 후보(위 3개, 나머지는 [전체 보기])
export function resultViewHtml(r, { applied = null, effects = null, hist = null, busy = false, catalog = null, locked = {}, viewOnly = false } = {}) {   // viewOnly = [적용 안 함] 뒤 다시 보기(2026-11-25) — 결정 단추 없음
  const x = r ?? applied, tg = x?.targets ?? {};
  const histBox = hist?.length ? `<details class="rs-hist" data-keep="history"><summary title="균일도 순 · 골라서 [적용]">지난 후보 <span class="rs-hn mut">${hist.length}개</span></summary>${histTableHtml(hist, tg.len, tg.wid, busy, { pick: 'ad' })}</details>` : '';
  if (!x) return `<div class="rs"><div class="rs-h mut">이번 결과 없음</div>${histBox}</div>`;
  if (!r) {   // 적용 뒤에도 판정·경고·다음 할 일 메모는 남김(2026-11-12 평가: 적용하면 메모가 사라짐)
    const va = verdictOf(applied), effDrop = effDropHtml(applied.cur, applied.best);
    const rv = '<button type="button" data-ad="revert" title="적용 전 값으로">↶ 되돌리기</button>', row = (x) => `<div class="rs-btn">${x}${toSetBtn}</div>`, ba = !!(applied.cur && applied.best);
    return `<div class="rs"><div class="rs-vd ${applied.pending ? 'near' : va[0]}"><b>✓ 적용됨</b> <span class="mut">${esc(applied.at ?? '')} · 되돌리기 전까지 유지</span>${applied.pending ? '<b>재계산 대기 · 아래는 이전 값</b>' : va?.[0] ? ` <span class="rs-lim">· ${esc(va[1])}</span>` : ''}</div>${summaryLine(applied)}${ba ? baHtml(applied, true, { before: rv, rest: row('<span class="m3-ad-sp"></span>') }) + checksHtml(applied) : ''}${effDrop}${notesLines(applied)}${exportRowHtml(applied)}
    ${ba ? '' : row(rv)}${histBox}</div>`;
  }
  const v = verdictOf(r), lim = limitText(r.reason), gp = v[0] === 'bad' ? gapLine(r) : '', mg = v[0] === 'ok' ? marginLine(r) : '', vis4 = !!(r.cur && r.best && Number.isFinite(r.best.Ulen));   // 시안 4 = 이전/이후 값이 있을 때
  const warn = [r.clash > 0 ? `<div class="m3-clash" role="alert">${r.inspection?.state === 'failed' ? 'LED 간섭 검사 실패' : 'LED 간섭 또는 지지면 이탈 ' + r.clash + '건 ' + esc(r.inspection?.added?.slice(0, 3).join(', ') ?? '')} — 적용 불가</div>` : '',
    !vis4 && r.best?.rows >= 2 && (r.cur?.rows ?? 1) < r.best.rows ? `<div class="rs-note warn">⚠ ${r.best.rows}열 배치 = LED PCB 새로 설계</div>` : '',
    effDropHtml(r.cur, r.best)].join('');
  const alt = r.unchanged && r.alt ? `<div class="rs-note">찾은 후보 ${fmtJudge(r.alt.Ulen)}/${fmtJudge(r.alt.Uwid)} — 지금보다 뚜렷이 낫지 않음</div>` : '';
  const yes = viewOnly ? '' : applyBtn(r, 'LED 가 부품과 겹치거나 PCB 밖')+' '+reduceBtn(r), no = viewOnly ? '' : '<button type="button" data-ad="cancel" title="이 결과를 설계에 적용하지 않고 닫기 — 지난 후보 표에는 남음">적용 안 함</button>';
  const row = (x) => viewOnly ? `<div class="rs-btn"><span class="rs-note mut" title="[적용 안 함] 을 고른 결과 — 쓰려면 아래 지난 후보에서 골라 [적용]">적용 안 함 — 보기만</span><span class="m3-ad-sp"></span>${toSetBtn}</div>` : `<div class="rs-btn">${x}<span class="m3-ad-sp"></span><details class="rs-more" data-keep="rs-more"><summary title="3D 미리보기 전환 · 추가 최적화 · 설정 및 내보내기">더 보기</summary><div class="rs-more-in">${r.unchanged ? '' : `<button type="button" data-ad="pvSwap" title="설계를 적용하지 않고 한 화면에서 번갈아 봅니다">${r.pvBefore ? '3D에서 후보 보기' : '3D에서 원래 설계 보기'}</button>`}${altBtn(r)}${shapeDeepBtn(r)}${twoRowBtn(r)}${r.clash > 0 ? '' : `<button type="button" data-ad="continue" title="${r.unchanged ? '지금 설계 그대로' : '이 안을 적용한 뒤'}, 체크했지만 이번에 돌리지 않은 항목을 이어서 최적화">적용 후 남은 항목 최적화</button>`}${toSetBtn}${r.shape ? '<button type="button" data-ad="step">STEP 내보내기</button>' : ''}<button type="button" data-ad="view" title="프로파일 비교 · Milky 표 · 전체 비교표">프로파일·표</button></div></details></div>`;
  return `<div class="rs"><div class="rs-vd ${v[0]}"><b>${r.unchanged ? '현재안' : v[0] === 'ok' ? '추천안' : '검토안'} · ${v[1]}${gp ? ` · ${gp}` : ''}${mg ? ` · 여유 ${mg}` : ''}</b>${gp || mg ? '' : ` <span class="mut">${v[2]}</span>`}${lim ? ` <span class="rs-lim" title="한계: ${esc(lim)}">· 한계: ${esc(lim.split(' — ')[0])}</span>` : ''}${vis4 ? `<span class="m3-ad-sp"></span><span class="rs-run" title="찾은 안을 노이즈 2%로 다시 계산해 판정 · 후보 = 이번에 시뮬레이션한 설계 수">${esc(runText(r.run))}</span>` : ''}</div>
    ${r.retryCount && v[0]!=='ok' ? '<div class="rs-note warn">보정 단면 '+r.retryCount+'개를 더 비교했으나 목표 달성을 확인하지 못했습니다. '+(r.edgeLow?'폭 가장자리가 어둡습니다. LED 열을 더 바깥쪽에 놓을 수 있도록 지지면 확장을 검토하세요.':'LED와 확산판 사이 거리 또는 허용 두께를 검토하세요.')+'</div>' : ''}
    ${summaryLine(r)}${vis4 ? `${baHtml(r, false, { before: no, after: yes, rest: row('') })}${checksHtml(r)}` : ''}
    ${r.keptLayout ? '<div class="rs-note warn">LED 배치 후보가 간섭 검사를 통과하지 못해 기존 배치를 유지했습니다.</div>' : ''}${r.skipped?.length && v[0] === 'ok' ? `<div class="rs-note">목표 달성으로 ${r.skipped.map((k) => k === 'milky' ? 'Milky' : '형상').join('·')} 탐색 생략</div>` : ''}${warn}${alt}${twoRowAltText(r) ? `<div class="rs-note">${esc(twoRowAltText(r))}</div>` : ''}${notesLines(r)}
    ${vis4 ? '' : row(yes + no)}
    ${vis4 && r.review?.items?.length ? `<details data-keep="flow"><summary>후보 탐색과 정밀 계산 과정</summary>${flowHtml(r.review, r.run, r.best)}</details>` : ''}
    ${histBox}</div>`;
}
// 참고 문구·Milky 표는 접어 둠(2026-11-08) — 메인 카드는 판정·값·단추만
function notesHtml(r) {
  const n = [
    caseHintText(r) ? `<div class="m3-rlim m3-rhint" title="케이스 부품 속성에서 면 처리를 직접 바꿈">${esc(caseHintText(r))}</div>` : '',
    oneRowHint(r) ? `<div class="m3-rlim">${esc(oneRowHint(r))}</div>` : '',
    twoRowAltText(r) ? `<div class="m3-rlim">${esc(twoRowAltText(r))}</div>` : '',
    r.sharpErr ? `<div class="m3-rlim">⚠ ${esc(r.sharpErr)}</div>` : '',
    r.shapeNote ? `<div class="m3-rlim">💡 형상 그대로: ${esc(r.shapeNote)}</div>` : '',
    shapeMissText(r) ? `<div class="m3-rlim">${esc(shapeMissText(r))}</div>` : '',
    r.lowered ? `<div class="m3-rlim">${esc(loweredText(r.lowered, r.unchanged))}</div>` : '',
    !r.feasible && r.peek ? `<div class="m3-rlim">${esc(peekText(r.peek, r.lumOn))}</div>` : '',
  ].filter(Boolean), mt = milkyTableHtml(r.milkyRows, r.best?.milky, r.targets ?? {});
  if (!n.length && !mt) return '';
  return `<details class="m3-more" data-keep="notes"><summary>참고${n.length ? ` ${n.length}개` : ''}${mt ? ' · Milky 표' : ''}</summary>${n.join('')}${mt}</details>`;
}
export function resultLineHtml(r) {
  const verdict = r.unchanged ? ['keep', '현재안 유지', r.caseCheck ? '고른 후보를 쓸 수 없음' : '더 나은 안 없음'] : r.targets?.judge?.all === 'near' ? ['near', '≈ 목표 근처', '통과·미달을 가를 수 없는 차이'] : r.feasible ? ['ok', '✓ 목표 통과', r.caseCheck ? '고른 후보' : '최적안을 찾음'] : ['bad', '✕ 목표 미달', r.caseCheck ? '고른 후보' : '가장 가까운 안'];
  const P = cmpParts(r), chg = P.design.filter((x) => x.includes('class="chg"'));   // 설계 항목 = 바뀐 것만, 목표 지표 = 늘
  const rows = chg.join('');   // 균일도·효율은 오른쪽 지표 카드에(같은 값 두 번 안 씀, 2026-11-08)
  const lim = limitText(r.reason), clash = r.clash > 0 ? `<div class="m3-clash" role="alert">${r.inspection?.state === 'failed' ? 'LED 간섭 검사 실패' : 'LED 간섭 또는 지지면 이탈 ' + r.clash + '건 ' + esc(r.inspection?.added?.slice(0, 3).join(', ') ?? '')} — 적용 불가</div>` : '';
  return `<div class="m3-rcard ${verdict[0]}"><div class="m3-rcard-hd"><b class="m3-rv">${verdict[1]}</b><span class="mut">${verdict[2]}</span></div>
    ${rows ? `<table class="m3-cmp m3-cmp-s"><tr><th></th><th>현재</th><th>최적화 후</th></tr>${rows}</table>` : ''}${clash}
    ${lim ? `<div class="m3-rlim">💡 한계: ${esc(lim)}</div>` : ''}
    ${notesHtml(r)}
    ${altNote(r)}<div class="m3-rbtn">${reduceBtn(r)}${applyBtn(r, 'LED 가 부품과 겹치거나 PCB 밖')}${altBtn(r)}${shapeDeepBtn(r)}${twoRowBtn(r)}<button type="button" data-ad="cancel">취소</button>${r.clash > 0 ? '' : `<button type="button" data-ad="continue" title="${r.unchanged ? '지금 설계 그대로' : '이 안을 적용한 뒤'}, 체크했지만 이번에 돌리지 않은 항목(예: 위치·Milky)을 그 위에서 이어서 최적화">이 안에서 이어서 ▸</button>`}<span class="m3-ad-sp"></span><button type="button" data-ad="view" title="프로파일 비교·사유 전문">자세히 ▸</button></div></div>`;
}
// el 에 그리고 이벤트를 h 로 넘김. state = { avail, sel, running, result, resultOpen, … } — 결과가 있으면 한 줄 + (열림) 결과 창
export function renderAutoPanel(el, state, h) {
  const mode = state.mode ?? 'result';
  const r = state.result, full = r ? compareHtml({ ...r, canRevert: state.canRevert, ...(state.catalog ? { catalog: state.catalog } : {}) }) : '';
  const flashH = state.flash ? `<div class="m3-rflash" role="alert">${esc(state.flash)}</div>` : '';
  const modal = r && state.resultOpen ? `<div class="m3-rmodal" role="dialog" aria-modal="true" aria-label="기구 최적화 결과"><div class="m3-rmodal-in"><div class="m3-rmodal-hd"><b>기구 최적화 결과 — 프로파일·표</b><span class="m3-ad-sp"></span><button type="button" data-ad="hide" title="결과는 남음">✕ 닫기</button></div>${full}${milkyTableHtml(r.milkyRows, r.best?.milky, r.targets ?? {})}</div></div>` : '';
  const html = state.mode === 'result' ? `${flashH}${resultViewHtml(r, { applied: state.applied, effects: state.effects, hist: state.hist, busy: !!state.running, catalog: state.catalog, locked: state.locked ?? {}, viewOnly: !!state.viewOnly })}${modal}`
    : state.mode === 'set' ? `${nowCardsHtml(state.now)}${flashH}${autoCardHtml({ ...state, applied: null })}${state.hasResult ? '<div class="rs-btn"><button type="button" data-ad="toResult" title="지난 실행 결과·지난 후보 보기">↩ 결과 다시 보기</button></div>' : ''}`
    : state.mode === 'run' ? flashH
    : r ? `${state.flash ? `<div class="m3-rflash" role="alert">${esc(state.flash)}</div>` : ''}${resultLineHtml(r)}${state.resultOpen ? `<div class="m3-rmodal" role="dialog" aria-modal="true" aria-label="기구 최적화 결과"><div class="m3-rmodal-in"><div class="m3-rmodal-hd"><b>기구 최적화 결과</b><span class="m3-ad-sp"></span><button type="button" data-ad="hide" title="결과는 남음">✕ 닫기</button></div>
      <div class="m3-rverdict ${r.unchanged ? '' : r.targets?.judge?.all === 'near' ? 'near' : r.feasible ? 'ok' : 'bad'}">${r.unchanged ? `현재 설계보다 나은 안을 찾지 못함 — 현재안 유지${r.alt ? ' (찾은 후보가 뚜렷이 낫지 않음 — 원하면 [후보로 바꾸기])' : ''}` : r.targets?.judge?.all === 'near' ? '≈ 목표 근처 — 목표와의 차이가 노이즈보다 작음' : r.feasible ? '✓ 목표 통과' : '✕ 목표 미달 — 가장 가까운 안'}</div>${full}</div></div>` : ''}` : `${state.flash ? `<div class="m3-rflash" role="alert">${esc(state.flash)}</div>` : ''}${autoCardHtml(state)}`;
  const tb = state.caseView ? shapeCasesHtml(state.caseView) : '';   // 형상 후보 표 — 결과가 있든 없든 아래에 붙임
  const key = html + tb;
  // 단추를 누르는 동안(누름 ~ 뗌)은 다시 만들지 않음 — 그 사이 단추가 바뀌면 클릭이 사라져 '적용·이어서가 안 먹는' 것처럼 보였음(2026-11-07). 떼면 마지막 상태로 다시
  el._adLast = [state, h];
  if (!el._adGuard) {
    el._adGuard = true;
    el.addEventListener('pointerdown', () => { el._adDown = true; });
    const up = () => { if (!el._adDown) return; el._adDown = false; if (el._adPend) { el._adPend = false; setTimeout(() => renderAutoPanel(el, ...el._adLast), 0); } };
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  if (el._adDown) { el._adPend = true; return; }
  if (el._adKey === key) return;   // 내용이 그대로면(결과·설정 모두) 다시 만들지 않음 — 누르는 사이 단추가 바뀌면 클릭이 사라지고, 펼친 Milky 표도 닫힘
  const box0 = el.querySelector('.sc-box'), open0 = box0?.open, top0 = el.querySelector('.sc-wrap')?.scrollTop;   // 다시 그려도 표의 펼침·스크롤 유지
  const keep = [...el.querySelectorAll('details[data-keep]')].filter((d) => d.open).map((d) => d.dataset.keep);
  el._adKey = key; el.innerHTML = html + tb;
  el.querySelectorAll('details[data-keep]').forEach((d) => { if (keep.includes(d.dataset.keep)) d.open = true; });
  if (box0 && el.querySelector('.sc-box')) { el.querySelector('.sc-box').open = open0; el.querySelector('.sc-wrap').scrollTop = top0; }
  el.querySelectorAll('tr[data-ad]').forEach((x) => { x.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); x.click(); } }; });
  el.querySelectorAll('[data-ad]').forEach((x) => {
    const k = x.dataset.ad;
    if (x.type === 'checkbox') x.onchange = () => h.onSel(k, x.checked);
    else if (x.tagName === 'SELECT' || x.type === 'number') x.onchange = () => h.onSel(k, x.value === '' ? NaN : +x.value);
    else x.onclick = () => h.onAction(k, x.dataset.v);   // data-v = 값(Milky 조정 표의 Milky)
  });
  const m = el.querySelector('.m3-rmodal');
  if (m) m.addEventListener('click', (e) => { if (e.target === m) h.onAction('hide'); });
}
