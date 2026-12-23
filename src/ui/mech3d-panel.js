// 3D 기구 — 부품 속성(소재·면 처리·선택 면 덮어쓰기) · 접촉면 편집기 (spec 2026-10-14 §3, 2026-10-15 m3-cad-ui: 피처 트리 노드별).
// 상태는 갖지 않는다: m = spec.mech3d, sel = { part, face|null }, dbList = 실측소재 DB 목록, h = 이벤트 처리기.
import { FINISH_KINDS, surfaceKinds, finishKindsFor, CLEAR_BASE, resolveFinish } from '../engine/mech3d/materials.js';
import { bounds, meshVolume } from '../engine/mech3d/mesh.js';
import { DEFAULT_FINISH_CATALOG, finishLimit } from '../engine/mech3d/housing-led.js';
import { MEAS_CONDS, reflStatusText, REFLECT_KINDS } from '../model/reflect-db.js';
import { readMeasTxt, measTxtSummary } from '../engine/meas-txt.js';
import { materialGroups, pickOf, materialSummary, MORE_ID } from '../engine/mech3d/material-pick.js';
// 소재 목록 확장(기타 소재…) — 고르면 다시 기본 목록으로
let MAT_ALL = false;
import { weightHtml, wireWeight, weightSpd } from '../model/led-spectrum.js';
import { BEAD_CHOICES, BEAD_D, BEAD_N, nextUserMilkyName, defaultBeadFor, isUserMilky, beadText, userMilkyFormOf } from '../model/user-milky.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const XF_LOCK = new WeakMap();   // 패널 요소 → 비율 고정 체크(세션 동안)
const REFL_FORM = new WeakMap();   // 패널 요소 → 반사 소재 추가 양식 { open, msg }
const CLEAR_FORM = new WeakMap();   // 패널 요소 → 투명 소재 측정값 양식 { addOpen, msg, part }
const UM_FORM = new WeakMap();   // 패널 요소 → 새 사용자 Milky 양식 { open, msg, f(입력 유지) }
// 접는 구역(<details>) 열림 상태 — 세션 동안 구역 id 별로 기억(패널은 innerHTML 로 자주 다시 그려짐)
const SEC_OPEN = new Map();
let SEC_FACE = null;   // 마지막으로 본 선택 면('부품:면') — 새 면이 선택되면 '면 처리' 구역을 자동으로 연다
export const sectionOpen = (id) => SEC_OPEN.get(id) === true;
export function resetSections() { SEC_OPEN.clear(); SEC_FACE = null; PART_TAB = 'basic'; }
// 접는 구역 열림 기억 연결(다른 패널에서도 같은 모양·기억 — LED 속성 창)
export const wireSections = (el) => el.querySelectorAll('details[data-m3-sec]').forEach((d) => d.addEventListener('toggle', () => SEC_OPEN.set(d.dataset.m3Sec, d.open)));
export const secHtml = (id, title, summary, body) => `<details class="m3-sec" data-m3-sec="${id}"${sectionOpen(id) ? ' open' : ''}><summary><span class="m3-sec-t">${title}</span>${summary ? ` <span class="m3-sec-s">${summary}</span>` : ''}</summary><div class="m3-sec-b">${body}</div></details>`;
// 부품 속성 탭 — 'basic'(기본: 소재 이름 고르기·위치·크기) | 'detail'(상세: 면별 처리·가능 범위·접촉면). 소재 DB 는 관리자 모드 '소재 DB 관리' 창. 세션 동안 기억
let PART_TAB = 'basic';
export const partTab = () => PART_TAB;
export function setPartTab(t) { PART_TAB = t === 'detail' ? 'detail' : 'basic'; }
const n1 = (v) => String(+(+v).toFixed(1));
const pct = (x) => Math.round(x * 1000) / 10;
const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v.label ?? k)}</option>`).join('');

// lim = 반사율 상한 { kind, max, entry } | null — 같은 종류일 때 R 칸 옆에 표시
function finishRow(f, scope, allowInherit, lim = null, material = null, base = null) {   // base = 부품 기본(면이 따를 때 값만 글로 보임 — 입력 칸은 하나)
  const kinds = finishKindsFor(material), k = f ? kinds[f.kind] : null, limTxt = lim && k?.hasR && f.kind === lim.kind ? ` <span class="mut">${lim.entry.special ? '특수 처리' : '소재'} 상한 ${pct(lim.max)}%</span>` : '';
  return `<div class="m3-row"><label>${scope === 'face' ? '이 면' : '부품 전체'}</label><select data-m3-finish="${scope}" aria-label="${scope === 'face' ? '선택한 면' : '부품 기본'} 면 처리 종류">
      ${allowInherit ? `<option value="" ${f ? '' : 'selected'}>부품 기본 따름</option>` : ''}${opts(kinds, f?.kind)}</select></div>
    ${k?.hasR ? `<div class="m3-row"><label>반사율</label><input type="number" min="0" max="${k.max != null ? esc(pct(k.max)) : 100}" step="1" value="${esc(pct(f.R))}" data-m3-finishr="${scope}" aria-label="반사율 %">%${limTxt}</div>` : (f ?? base)?.kind === 'gloss' && material?.kind !== 'opaque' ? '<span class="mut" title="굴절률로 투과·반사 비율이 정해짐">굴절률로 정함</span>' : !f && base && kinds[base.kind]?.hasR ? `<span class="mut">반사율 ${esc(pct(base.R))}%</span>` : ''}`;
}

// 반사 소재를 고른 불투명 부품의 표면 상태(2026-11-24 사용자) — 반사율은 소재 상한까지.
// 표면 종류도 고름(2026-11-30 사용자: 광택·확산은 면 특성이 달라 표현돼야) — 소재 값은 소재와 같은 종류일 때 상한으로 씀
function reflRRow(f, lim, kinds) {
  const k = f ? FINISH_KINDS[f.kind] : null;
  const kind = `<div class="m3-row"><label>표면 종류</label><select data-m3-finish="part" aria-label="부품 기본 면 처리 종류">${opts(kinds, f?.kind)}</select></div>`;
  if (!k?.hasR) return kind;
  const mx = lim && f.kind === lim.kind ? pct(lim.max) : k.max != null ? pct(k.max) : 100;   // 광택면 = 종류 상한 99%
  return `${kind}<div class="m3-row"><label>반사율</label><input type="number" min="0" max="${esc(mx)}" step="0.1" value="${esc(pct(f.R))}" data-m3-finishr="part" aria-label="반사율 %"> % <span class="mut" title="표면 종류는 반사 소재가 정함 · 넘게 넣으면 상한으로 맞춤">최대 ${esc(mx)}%</span></div>`;
}

// 수지(바탕 소재) 고르기 — 굴절률을 함께 보임
const resinSel = (cur) => `<select data-m3-mat="resin" aria-label="수지">${CLEAR_BASE.map((e) => `<option value="${e.id}"${e.id === cur ? ' selected' : ''}>${esc(e.id)} · n ${e.n}</option>`).join('')}</select>`;
// 투명 소재 측정값 등록 양식(순수) — 굴절률·투과율(측정 두께) → 사용자 항목 등록하고 적용
export function clearAddFormHtml(msg = '') {
  return `<div class="m3-edit m3-refladd">
    <div class="m3-row"><label>이름</label><input data-m3-ca="name" placeholder="예: 사내 PC 2405"></div>
    <div class="m3-row"><label>바탕 수지</label><select data-m3-ca="base">${CLEAR_BASE.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div>
    <div class="m3-row"><label>굴절률</label><input type="number" min="1.2" max="2.5" step="0.001" data-m3-ca="n" placeholder="빈칸 = 수지 값" aria-label="측정 굴절률"></div>
    <div class="m3-row"><label>투과율</label><input type="number" min="1" max="100" step="0.1" data-m3-ca="T" aria-label="측정 전광선 투과율 %"> % <label class="m3-file" title="파장별 투과율 txt(파장 nm, 값) → V(λ) 가중 평균">파장별 txt<input type="file" accept=".txt,.csv,.dat" data-m3-spec="ca:T" hidden></label> <label class="mut">두께</label><input type="number" min="0.1" step="0.1" value="2" data-m3-ca="t" aria-label="측정 두께 mm"> mm</div>
    <div class="m3-row"><label>메모</label><input data-m3-ca="note" placeholder="측정 장비·파장 등"></div>
    ${weightHtml()}
    ${msg ? `<div class="m3-warn" role="status">${esc(msg)}</div>` : ''}
    <div class="m3-row"><button data-m3-caok>등록하고 적용</button><button data-m3-cacancel>취소</button></div></div>`;
}
// 새 사용자 Milky 양식(순수, 기본 탭 · Milky 부품) — 비드 사양으로 소재를 만들어 DB 사용자 항목에 저장 + 이 부품에 적용.
// list = 소재 DB 목록(사용자 Milky 만 아래 목록에) · used = { id: 쓰는 부품 수 } · f = 이전 입력(오류 시 유지)
// 비드 양 미리보기 글(순수) — wt = 지금 칸 값으로 계산한 비드 무게 비율, now = 저장된 사양 값. 같으면 지금 값만, 다르면 비교. 값 없음·Milky 0 = 빈칸
const wtPct = (w) => (w * 100).toFixed(w < 0.1 ? 2 : 1);
export function umWtText(milky, wt, now) {
  if (!(+milky > 0) || !(wt > 0)) return '';
  const mk = +(+milky).toFixed(2), same = now > 0 && wtPct(wt) === wtPct(now);
  return same || !(now > 0) ? `Milky ${mk} ≈ 비드 ${wtPct(wt)} wt%` : `저장하면 Milky ${mk} ≈ 비드 ${wtPct(wt)} wt% (지금 ${wtPct(now)})`;
}
export function userMilkyFormHtml({ host = 'PC', list = [], used = {}, msg = '', f = null, wt5 = {}, inline = false, milky = 0, wtNow = null } = {}) {   // inline = user_milky 부품의 늘 보이는 사양 수정 칸(목록 표 없음)   // wt5 = { id: Milky 5 일 때 비드 무게 비율 } — 비드끼리 첨가량 비교
  const um = list.filter(isUserMilky), d = defaultBeadFor(host), v = { name: nextUserMilkyName(um), host, bead: d.bead, nP: '', d_um: d.d_um, ...(f ?? {}) };
  const custom = !BEAD_CHOICES[v.bead];
  const sel = (k, o) => `<select data-m3-um="${k}" aria-label="${k}">${o.map(([x, t]) => `<option value="${x}"${x === v[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const w5 = (id) => (wt5[id] > 0 ? ` · Milky 5 ≈ ${wtPct(wt5[id])} wt%` : '');
  const edName = v.edit ? list.find((e) => e.id === v.edit)?.name ?? '' : '';
  // 2026-12-02 사용자: 아래 목록 표 대신 찾기 칸(이름 dropdown 검색) — 고르면 가운데 입력 칸에 그 소재 사양 전부 + wt
  const find = !inline && um.length ? `<div class="m3-row"><label>찾기</label><input data-m3-umfind list="m3-umlist" value="${esc(edName)}" placeholder="사용자 Milky ${um.length}개 — 이름 입력·고르기" aria-label="사용자 Milky 찾기" title="고르면 아래 칸에 그 소재 사양을 불러와 수정 · 비우면 새 소재"><datalist id="m3-umlist">${um.map((e) => `<option value="${esc(e.name)}" data-id="${esc(e.id)}" label="${esc(beadText(e) + w5(e.id))}"></option>`).join('')}</datalist></div>` : '';
  const del = !inline && v.edit && !used[v.edit] && um.some((e) => e.id === v.edit) ? ` <button type="button" class="m3-link" data-m3-umdel="${esc(v.edit)}" title="소재 DB 에서 지움">지우기</button>` : '';
  return `<div class="m3-edit m3-umadd"${inline ? ` data-m3-umid="${esc(v.edit)}"` : ''}>${v.edit ? `<div class="m3-sub">${inline ? '비드 사양' : '사양 수정'} · ${esc(edName)}</div>` : ''}${find}
    <div class="m3-row"><label>이름</label><input data-m3-um="name" value="${esc(v.name)}" aria-label="새 Milky 소재 이름"></div>
    <div class="m3-row"><label>바탕 수지</label>${sel('host', [['PC', 'PC'], ['PMMA', 'PMMA']])}</div>
    <div class="m3-row"><label>비드</label>${sel('bead', [...Object.entries(BEAD_CHOICES).map(([k, b]) => [k, `${b.label} (n ${b.nP})`]), ['custom', '직접 입력']])}
</div>
    <div class="m3-row" data-m3-umnp${custom ? '' : ' hidden'}><label>굴절률</label><input type="number" min="${BEAD_N.min}" max="${BEAD_N.max}" step="0.01" data-m3-um="nP" value="${esc(custom ? v.nP : '')}" placeholder="1.30~2.00" aria-label="비드 굴절률"${custom ? '' : ' disabled'}></div>
    <div class="m3-row" title="확산 정도(Milky)는 부품마다 위 칸에서 — 같은 Milky 값 = 같은 산란 세기(기본 비드 눈금), 비드가 다르면 퍼지는 각도가 다름"><label>비드 크기</label><input type="number" min="${BEAD_D.min}" max="${BEAD_D.max}" step="0.1" data-m3-um="d_um" value="${esc(v.d_um)}" aria-label="비드 지름 µm"> µm</div>
    ${msg ? `<div class="m3-warn" role="status">${esc(msg)}</div>` : ''}
    ${inline || milky > 0 ? `<div class="m3-row mut" data-m3-umwt data-milky="${esc(milky)}" data-now="${esc(wtNow ?? '')}" aria-live="polite" title="칸을 바꾸면(숫자 칸은 Enter) 저장 전에 비드 양(무게 %)을 미리 계산 — 반영은 [수정 사양 저장]">${esc(umWtText(milky, wtNow, wtNow))}</div>` : ''}
    <div class="m3-row"><button data-m3-umok>${v.edit ? '수정 사양 저장' : '저장하고 적용'}</button><button data-m3-umcancel>취소</button>${v.edit && used[v.edit] ? ` <span class="mut">쓰는 부품 ${used[v.edit]}개에 반영</span>` : ''}${del}</div></div>`;
}
// 실측 Milky 소재 DB(순수, 상세 탭 · Milky 부품) — 목록(이름 · 굴절률 · 기본/사용자) · 쓰는 부품 수 · 내보내기·불러오기. 등록·피팅은 기본 탭 [＋ BSDF 측정값]
export function milkyDbHtml(list, used = {}) {
  const row = (e) => `<tr><th>${esc(e.name)}</th><td>n ${esc(e.n)}</td><td>${e.origin === 'base' ? '기본' : '사용자'}</td><td>${used[e.id] ? `부품 ${used[e.id]}` : ''}</td></tr>`;
  return `<div class="mut m3-note">BSDF·투과율·Haze 측정값을 피팅한 소재 — 등록·피팅·삭제는 위 [＋ BSDF 측정값으로 새 소재]</div>
    ${list.length ? `<div class="m3-cat-wrap"><table class="m3-cmp m3-cat">${list.map(row).join('')}</table></div>` : '<div class="mut">실측 소재 없음</div>'}
    <div class="m3-row m3-dbio"><button type="button" data-m3-io="milky:export">내보내기</button><label class="m3-file"><span>불러오기</span><input type="file" accept=".json,application/json" data-m3-io="milky:import" hidden></label><span class="mut">사용자 항목 · 같은 id 는 덮어씀</span></div>`;
}
// 투명 소재 측정값 DB 관리(순수, 상세 탭) — 칸을 바로 고침(바뀌면 그 소재를 쓰는 부품에 반영) · 삭제(쓰던 부품은 바탕 수지 기본값으로)
// used = { id: 쓰는 부품 수 }
export function clearDbHtml(list, used = {}) {
  const io = '<div class="m3-row m3-dbio"><button type="button" data-m3-io="clear:export">내보내기</button><label class="m3-file"><span>불러오기</span><input type="file" accept=".json,application/json" data-m3-io="clear:import" hidden></label><span class="mut">JSON · 같은 이름은 덮어씀</span></div>';
  if (!list.length) return `<div class="mut">등록한 측정값 없음 — [＋ 측정값으로 새 소재] 로 등록</div>${io}`;
  const row = (e) => `<div class="m3-cdb" data-m3-cdb="${esc(e.id)}">
    <div class="m3-row"><input data-m3-cdbk="name" value="${esc(e.name)}" aria-label="이름"><span class="mut">${used[e.id] ? `부품 ${used[e.id]}개 사용` : '미사용'}</span><button type="button" class="m3-link" data-m3-cdbdel="${esc(e.id)}">삭제</button></div>
    <div class="m3-row"><label>굴절률</label><input type="number" min="1.2" max="2.5" step="0.001" value="${esc(e.n)}" data-m3-cdbk="n" aria-label="굴절률"> <label class="mut">바탕</label><select data-m3-cdbk="base" aria-label="바탕 수지">${CLEAR_BASE.map((b) => `<option value="${b.id}"${b.id === e.base ? ' selected' : ''}>${esc(b.id)}</option>`).join('')}</select></div>
    <div class="m3-row"><label>투과율</label><input type="number" min="1" max="100" step="0.1" value="${esc(pct(e.T))}" data-m3-cdbk="T" aria-label="투과율 %">% <label class="mut">두께</label><input type="number" min="0.1" step="0.1" value="${esc(e.tRef)}" data-m3-cdbk="tRef" aria-label="측정 두께 mm"> mm</div>
    <div class="m3-row"><label>메모</label><input data-m3-cdbk="note" value="${esc(e.note ?? '')}" aria-label="메모"></div></div>`;
  return `<div class="mut m3-note">고치면 그 소재를 쓰는 부품에 바로 반영 · 모든 프로젝트 공용(이 브라우저)</div>${list.map(row).join('')}${io}`;
}
// 소재 고르기(순수) — 소재 DB 전체를 종류별로 묶은 목록 하나. 없는 소재(지워진 DB 항목)면 맨 위에 알림 항목
export function materialPickHtml(p, groups) {
  const cur = pickOf(p), known = groups.some((g) => g.items.some((it) => it.id === cur));
  return `<select data-m3-pick aria-label="소재">${known ? '' : `<option value="" selected>없는 소재 — 다시 고르세요</option>`}${groups.map((g) => `<optgroup label="${esc(g.label)}">${g.items.map((it) => `<option value="${esc(it.id)}"${it.id === cur ? ' selected' : ''}>${esc(it.name)}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
// 기본 탭 소재(순수) — 기구 설계자: 소재 이름 하나 고르기(+ Milky 면 확산 정도) · 들어간 물성 한 줄(읽기 전용).
// 측정값 입력·피팅·DB 편집은 '소재 DB 관리'(관리자 모드) 창에서. 관리자 모드면 아래에 숫자 물성 칸(미세 조정)도 보임
export function basicMaterialHtml(p, dbList, catalog, sel = {}) {
  const mat = p.material, groups = materialGroups({ milky: dbList, clear: sel.clearList ?? [], refl: catalog }, { all: MAT_ALL, keep: pickOf(p) });
  const milky = mat.kind === 'milky' ? `<div class="m3-row"><label>확산 정도</label><input type="number" min="0" max="10" step="0.1" value="${esc(mat.milky)}" data-m3-mat="milky" aria-label="Milky 값"> <span class="mut" title="Milky 0 = 투명 · 높을수록 빛이 고르게 퍼지지만 어두워짐">${+mat.milky > 0 ? '0 = 투명' : '<b>지금 투명</b>'}</span></div>` : '';
  const uf = sel.umForm ?? {};
  const ue = mat.kind === 'milky' && mat.dbId ? dbList.find((e) => e.id === mat.dbId && isUserMilky(e)) : null;   // user_milky 부품 = 소재 이름 바로 아래 사양 수정 칸(2026-12-02 사용자, 저장해야 반영)
  const inl = ue && !uf.open ? userMilkyFormHtml({ host: ue.host, list: dbList, used: sel.milkyUsed ?? {}, f: { ...userMilkyFormOf(ue), edit: ue.id }, inline: true, milky: mat.milky, wtNow: sel.beadWt ?? null }) : '';
  const um = mat.kind === 'milky' ? `<div class="m3-links"><button type="button" class="m3-link" data-m3-umadd aria-expanded="${uf.open ? 'true' : 'false'}" title="비드 사양(수지·비드 굴절률·크기)으로 새 Milky 소재를 만들어 소재 DB 에 저장">＋ 새 Milky 소재</button></div>${uf.open ? userMilkyFormHtml({ host: mat.resin === 'PMMA' ? 'PMMA' : 'PC', list: dbList, used: sel.milkyUsed ?? {}, wt5: sel.wt5 ?? {}, msg: uf.msg, f: uf.f, milky: mat.milky }) : ''}` : '';
  return `<div class="m3-sub" title="소재를 선택하면 부품 기본 표면과 반사율이 자동 설정됩니다. 같은 종류의 소재끼리 바꾸면 개별 면 설정은 유지됩니다.">소재 · 표면 자동 설정 ⓘ</div><div class="m3-row"><label>소재 이름</label>${materialPickHtml(p, groups)}</div>${inl}${milky}${um}
    <div class="m3-row mut m3-matsum">${esc(materialSummary(p, { milky: dbList, refl: catalog, beadWt: sel?.beadWt ?? null, thick: sel?.meshInfo?.size ? Math.min(...sel.meshInfo.size) : null }))}</div>
    ${sel.admin ? `<div class="m3-admin"><div class="m3-sub">관리자 · 물성 직접 조정</div>${adminMaterialHtml(p, catalog)}</div>` : ''}`;
}
// 관리자 숫자 칸(순수) — 수지·투과율·두께·반사율
function adminMaterialHtml(p, catalog) {
  const mat = p.material;
  switch (mat.kind) {
    case 'milky': return mat.dbId ? '<div class="mut">실측 소재는 소재 DB 관리 창에서 고침</div>' : `<div class="m3-row"><label>수지</label>${resinSel(mat.resin)}</div>`;
    case 'clear':
    case 'whiteTrans':
      return `<div class="m3-row"><label>투과율</label><input type="number" min="1" max="100" step="0.1" value="${esc(pct(mat.T))}" data-m3-mat="T" aria-label="투과율 %">%</div><div class="m3-row"><label>측정 두께</label><input type="number" min="0.1" step="0.1" value="${esc(mat.tRef)}" data-m3-mat="tRef" aria-label="투과율을 잰 두께 mm"> mm</div>${mat.kind === 'whiteTrans' ? `<div class="m3-row"><label>수지</label>${resinSel(mat.resin)}</div>` : ''}`;
    case 'opaque': {
      const fk = p.finish ? FINISH_KINDS[p.finish.kind] : null;
      return fk?.hasR ? '<div class="mut">반사율은 아래 표면 상태에서 조정</div>' : `<div class="mut">${esc(fk?.label ?? '')} — 반사율 없음</div>`;
    }
    default: return '';
  }
}
// 소재 DB 관리 창 배선(DOM) — 반사·투명 측정값 등록 양식(열림 유지) · 투명 DB 편집·삭제 · 내보내기/불러오기 · 파장별 txt.
// h = { onReflAdd(null, f), onClearAdd(null, f), onClearDb(op, id, arg), onDbIo(db, op, text?) } — 등록은 DB 에만(부품 적용 없음). redraw() = 창 다시 그리기
export const dbFormState = (el, k) => (k === 'refl' ? REFL_FORM : CLEAR_FORM).get(el) ?? {};
export function wireMaterialDb(el, h, redraw, clearList = []) {
  const form = (map, f) => { map.set(el, f); redraw(); };
  const tog = (map) => () => form(map, { addOpen: !map.get(el)?.addOpen });
  el.querySelector('[data-m3-refladd]')?.addEventListener('click', tog(REFL_FORM));
  el.querySelector('[data-m3-clearadd]')?.addEventListener('click', tog(CLEAR_FORM));
  el.querySelector('[data-m3-racancel]')?.addEventListener('click', () => form(REFL_FORM, {}));
  el.querySelector('[data-m3-cacancel]')?.addEventListener('click', () => form(CLEAR_FORM, {}));
  const submit = (map, attr, fn) => () => {
    const f = {}; el.querySelectorAll(`[data-m3-${attr}]`).forEach((x) => { f[x.dataset[`m3${attr[0].toUpperCase()}${attr.slice(1)}`]] = x.value; });
    map.set(el, {});
    const err = fn(f);   // 오류 문구 → 양식 다시 열고 입력 유지
    if (err) { map.set(el, { addOpen: true, msg: err }); redraw(); el.querySelectorAll(`[data-m3-${attr}]`).forEach((x) => { x.value = f[x.dataset[`m3${attr[0].toUpperCase()}${attr.slice(1)}`]] ?? ''; }); } else redraw();
  };
  el.querySelector('[data-m3-raok]')?.addEventListener('click', submit(REFL_FORM, 'ra', (f) => h.onReflAdd?.(null, f)));
  el.querySelector('[data-m3-caok]')?.addEventListener('click', submit(CLEAR_FORM, 'ca', (f) => h.onClearAdd?.(null, f)));
  el.querySelectorAll('[data-m3-cdbk]').forEach((x) => { x.onchange = () => { const id = x.closest('[data-m3-cdb]').dataset.m3Cdb, err = h.onClearDb?.('edit', id, { key: x.dataset.m3Cdbk, value: x.value }); if (err) { x.setCustomValidity?.(err); x.reportValidity?.(); } else redraw(); }; });
  el.querySelectorAll('[data-m3-cdbdel]').forEach((b) => { b.onclick = () => { const e = clearList.find((x) => x.id === b.dataset.m3Cdbdel); if (globalThis.confirm?.(`"${e?.name ?? ''}" 측정값을 지울까요? 이 소재를 쓰는 부품은 바탕 수지의 기본값으로 돌아갑니다.`)) { h.onClearDb?.('delete', b.dataset.m3Cdbdel); redraw(); } }; });
  el.querySelectorAll('button[data-m3-io]').forEach((b) => { const [db, op] = b.dataset.m3Io.split(':'); b.onclick = () => h.onDbIo?.(db, op); });
  el.querySelectorAll('input[data-m3-io]').forEach((x) => { const [db] = x.dataset.m3Io.split(':'); x.onchange = async () => { const f = x.files?.[0]; if (!f) return; const t = await f.text(); x.value = ''; h.onDbIo?.(db, 'import', t); redraw(); }; });
  wireMeasForms(el);
}
// 새 사용자 Milky 양식 배선(DOM) — h.onUserMilkyAdd(i, f) / h.onUserMilkyDel(id) → 오류 문구 | null
function wireUserMilkyForm(el, i, h, redraw) {
  const set = (st) => { UM_FORM.set(el, st); redraw(); };
  el.querySelector('[data-m3-umadd]')?.addEventListener('click', () => set({ open: !UM_FORM.get(el)?.open }));
  el.querySelector('[data-m3-umcancel]')?.addEventListener('click', () => set({}));
  const read = () => { const f = {}; el.querySelectorAll('[data-m3-um]').forEach((x) => { f[x.dataset.m3Um] = x.value; }); return f; };
  const bead = el.querySelector('select[data-m3-um="bead"]'), nP = el.querySelector('[data-m3-um="nP"]');
  if (bead && nP) bead.onchange = () => { nP.disabled = bead.value !== 'custom'; el.querySelector('[data-m3-umnp]').hidden = nP.disabled; if (nP.disabled) nP.value = ''; else nP.focus(); };
  const host = el.querySelector('select[data-m3-um="host"]');
  if (host) host.onchange = () => { const d = defaultBeadFor(host.value), f = read(); if (BEAD_CHOICES[f.bead]) { bead.value = d.bead; el.querySelector('[data-m3-um="d_um"]').value = d.d_um; } };   // 수지 바꾸면 그 수지 기본 비드(직접 입력 중이면 그대로)
  el.querySelector('[data-m3-umok]')?.addEventListener('click', () => { const f = read(); const ed = UM_FORM.get(el)?.f?.edit ?? el.querySelector('[data-m3-umid]')?.dataset.m3Umid; UM_FORM.set(el, {}); const err = ed ? h.onUserMilkyEdit?.(ed, f) : h.onUserMilkyAdd?.(i, f); if (err) set({ open: true, msg: err, f: { ...f, edit: ed } }); });   // 성공 = 패널이 다시 그려지며 양식 닫힘
  const wtEl = el.querySelector('[data-m3-umwt]'), umId = el.querySelector('[data-m3-umid]')?.dataset.m3Umid, openBox = el.querySelector('.m3-umadd:not([data-m3-umid])');   // 저장 전 비드 양 미리보기(2026-12-02)
  const box = umId ? el.querySelector('[data-m3-umid]') : openBox;
  if (wtEl && box && h.userMilkyWtPreview) {
    const edId = () => umId ?? UM_FORM.get(el)?.f?.edit ?? null;
    const upd = () => { const r = h.userMilkyWtPreview(edId(), read(), +wtEl.dataset.milky); wtEl.textContent = r?.error ? r.error : umWtText(+wtEl.dataset.milky, r?.wt ?? null, umId ? +wtEl.dataset.now || null : null); };
    box.addEventListener('change', (ev) => { if (!ev.target.matches?.('[data-m3-umfind]')) upd(); });   // 숫자 칸 = Enter·Tab 에서 change(commit-input 공통 규칙), 고르기 칸 = 바로
    if (!umId) upd();   // 열린 양식 = 처음부터 wt 계산(새 소재·찾은 소재)
  }
  const fnd = el.querySelector('[data-m3-umfind]');   // 찾기 칸 — 이름이 맞으면 그 소재 사양을 가운데 칸에 불러옴, 비우면 새 소재
  if (fnd) fnd.addEventListener('change', () => {
    const name = fnd.value.trim();
    if (!name) { set({ open: true }); return; }
    const o = [...(fnd.list?.options ?? [])].find((x) => x.value === name), e = o ? h.userMilkyGet?.(o.dataset.id) : null;
    if (e) set({ open: true, f: { ...userMilkyFormOf(e), edit: e.id } });
  });
  el.querySelectorAll('[data-m3-umdel]').forEach((b) => { b.onclick = () => { if (!globalThis.confirm?.('이 사용자 Milky 소재를 소재 DB 에서 지울까요?')) return; UM_FORM.set(el, { open: true }); const err = h.onUserMilkyDel?.(b.dataset.m3Umdel); if (err) set({ open: true, msg: err }); }; });
}
// 측정값 양식(투명·반사)의 파장별 txt · 파장 가중 배선(DOM) — 소재 DB 관리 창에서 씀
export function wireMeasForms(root) {
  root.querySelectorAll('.m3-refladd').forEach((box) => wireWeight(box, (t) => { const m = box.querySelector('[data-m3-ra="note"], [data-m3-ca="note"]'); if (m) m.placeholder = t; }));
  root.querySelectorAll('input[data-m3-spec]').forEach((x) => { x.onchange = async () => {
    const f = x.files?.[0]; x.value = ''; if (!f) return;
    const [form, key] = x.dataset.m3Spec.split(':'), box = x.closest('.m3-refladd'), inp = box?.querySelector(`[data-m3-${form}="${key}"]`), memo = box?.querySelector(`[data-m3-${form}="note"]`);
    try {
      const r = readMeasTxt(await f.text(), { spd: weightSpd() });
      if (r.kind !== 'spectral') throw new Error('파장별 값(파장 nm, 값 두 열) 파일이 아님');
      const v = (Math.round(r.value * 1000) / 10).toFixed(1);
      inp.value = key === 'values' && inp.value.trim() ? `${inp.value.trim()}, ${v}` : v;
      if (memo) memo.value = [memo.value.trim(), `${f.name}: ${measTxtSummary(r)}`].filter(Boolean).join(' / ');
    } catch (e) { if (memo) memo.value = `txt 읽기 실패: ${e.message}`; }
  }; });
}

// 반사 소재(spec P4 §2.3d·§2.3e) — 불투명 부품만. 목록 = 반사 소재 DB(기본 / 사용자 그룹, 상태). 특수 처리는 기구 최적화 ④ 에서만(여기선 표시)
// form = { addOpen, msg } — [＋ 측정값으로 소재 추가] 인라인 양식
export function reflAddFormHtml(msg = '') {
  return `<div class="m3-edit m3-refladd">
    <div class="m3-row"><label>이름</label><input data-m3-ra="name" placeholder="예: 사내 백색 PC"></div>
    <div class="m3-row"><label>종류</label><select data-m3-ra="kind">${Object.entries(REFLECT_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="m3-row"><label>측정 반사율</label><input data-m3-ra="values" placeholder="85.5, 86.1, 85.8" aria-label="측정 반사율 %(쉼표로 여러 값)"> % <label class="m3-file" title="파장별 반사율 txt(파장 nm, 값) → V(λ) 가중 평균. 여러 파일 = 여러 측정값">파장별 txt<input type="file" accept=".txt,.csv,.dat" data-m3-spec="ra:values" hidden></label></div>
    <div class="m3-row"><label>측정 조건</label><select data-m3-ra="cond">${MEAS_CONDS.map((c) => `<option>${c}</option>`).join('')}</select></div>
    <div class="m3-row"><label>메모</label><input data-m3-ra="note"></div>
    ${weightHtml()}
    <div class="m3-row"><label>상한</label><input type="number" min="0" max="100" step="0.1" data-m3-ra="max" placeholder="측정 최대" aria-label="상한 %(빈칸 = 측정 최대)"> %</div>
    ${msg ? `<div class="m3-warn" role="status">${esc(msg)}</div>` : ''}
    <div class="m3-row"><button data-m3-raok>등록하고 적용</button><button data-m3-racancel>취소</button></div></div>`;
}

// 겹침 경고(순수) — 다른 부품·LED 와 겹칠 때만(간격·접촉은 문제가 아니므로 표시 안 함)
export function overlapWarnHtml(c) {
  const bad = c ? [...c.rows, ...(c.leds ?? [])].filter((r) => r.depth > 0) : [];
  return bad.length ? `<div class="m3-clash" role="alert">⚠ ${bad.map((r) => `${esc(r.name)}과 ${r.depth.toFixed(2)} mm 겹침`).join(' · ')} — 위치·크기를 고치세요</div>` : '';
}
// LED 까지 거리 한 줄(순수, 기본 탭) — 이 부품에서 가장 가까운 LED 발광점까지 · 축 방향(LED 가 비추는 방향) 거리. 가까우면 LED 위가 밝게 보이는 핫스팟
export function ledDistHtml(c) {
  if (!c?.ledMin) return '';
  const ax = c.ledAxial ? ` · 축 방향 <b>${n1(c.ledAxial.dist)} mm</b>` : '';
  return `<div class="m3-clr" title="가까울수록 LED 바로 위가 밝게 보이기 쉬움(핫스팟) · 멀수록 고르지만 어두워짐">LED까지 <b class="led">${n1(c.ledMin.dist)} mm</b> <span class="mut">(LED ${c.ledMin.led + 1})</span>${ax}</div>`;
}

// 크기·위치 구역 요약 — 위치(외곽 중심)·크기 mm, 형상 변경 표시
export function xfSummaryText(p, info) {
  const o = p.xform?.offset ?? [0, 0, 0], s = p.xform?.scale ?? [1, 1, 1], z0 = info?.size0 ?? p.size ?? [0, 0, 0];
  const pos = info?.center0 ? `위치 ${info.center0.map((c, k) => n1(c + o[k])).join(', ')} · ` : '';
  return `${pos}크기 ${z0.map((v, k) => n1(v * s[k])).join('×')}${p.shapeMod ? ' · 형상 변경됨' : ''}`;
}

// 광선 추적 제외(untrace) 스위치(2026-11-30 이름: 빛 계산 제외 → 광선 추적 제외) — 부품은 남기고 광선 추적에서만 뺌. 도면에서 광원으로 옮긴 부품은 안내만
export function untraceHtml(p) {
  if (p.role === 'light') return '<div class="m3-card m3-untrace on"><b>광원으로 사용 중</b> <span class="mut">이 부품은 광원 그룹으로 옮겨져 계산함 — 해제는 광원 노드에서</span></div>';
  return `<div class="m3-card m3-untrace${p.untrace ? ' on' : ''}"><label class="m3-sw" title="삭제 아님 — 빛이 이 부품을 그냥 지나감"><input type="checkbox" data-m3-untrace${p.untrace ? ' checked' : ''}> 광선 추적 제외</label></div>`;
}
// PCB 면 반사율 칸(순수, 2026-11-05) — 기본 30%, 숫자 입력
export function pcbRCardHtml(p) {
  if (p.role !== 'pcb') return '';
  return `<div class="m3-card m3-untrace pcb"><div class="m3-sub">PCB 면</div><div class="m3-row"><label>반사율</label><input type="number" min="0" max="100" step="1" value="${+(100 * (p.finish?.R ?? 0.3)).toFixed(1)}" data-m3-pcbr aria-label="PCB 반사율 %"> %</div></div>`;
}
function partEditor(p, sel, dbList) {
  const face = sel.face, cat = sel.catalog ?? DEFAULT_FINISH_CATALOG, lim = finishLimit(p, cat), opaque = p.material.kind === 'opaque', tab = PART_TAB;
  // 면 처리(상세): 불투명 + 반사 소재 지정 → 종류는 소재가 정함 · 미지정 → 종류만 · 투과 부품 → 종류·반사율
  const partFin = !opaque ? finishRow(p.finish, 'part', false, lim, p.material)
    : p.reflMaterial ? reflRRow(p.finish, lim, surfaceKinds(p)) : finishRow(p.finish, 'part', false, lim, p.material);   // 소재 미지정 = 종류 + 반사율(2026-11-24: 반사율은 표면 상태에서)
  // 면을 고르면 그 면 칸만(2026-11-30 사용자: 반사율이 2개 나옴 → 하나로). 부품 전체는 면 선택을 풀면 보임
  const faceRow = face != null ? `<div class="m3-row"><span class="mut" title="면 선택을 풀면 부품 전체 반사율">선택한 면 #${face}${p.faceFinish[face] ? ' · 덮어씀' : ' · 부품 기본 따름'}</span></div>${finishRow(p.faceFinish[face] ?? null, 'face', true, lim, p.material, p.finish)}` : '';
  const nOver = Object.keys(p.faceFinish ?? {}).length;
  const dSum = p.shapeMod ? '형상 변경됨' : '';
  const tabs = `<div class="m3-tabs part-tabs" role="tablist" aria-label="부품 속성">
    <button type="button" role="tab" data-m3-tab="basic" aria-selected="${tab === 'basic'}" title="소재 · 표면 상태 · 광선 추적 제외">기본 · 소재/표면</button>
    <button type="button" role="tab" data-m3-tab="detail" aria-selected="${tab === 'detail'}" title="${esc(['위치 · 크기 · 접촉면', dSum].filter(Boolean).join(' · '))}">상세 · 위치/크기</button></div>`;
  const warn = `${overlapWarnHtml(sel.clearance)}${sel.xfMsg ? `<div class="m3-warn" role="status">${esc(sel.xfMsg)}</div>` : ''}`;
  const body = tab === 'basic'
    ? `${pcbRCardHtml(p)}<div class="m3-card">${basicMaterialHtml(p, dbList, cat, sel)}</div>
      <div class="m3-card"><div class="m3-sub" title="3D 뷰에서 면을 클릭하면 그 면만 다르게 지정할 수 있습니다">표면 상태 <span class="mut">${face != null ? `면 #${face} 선택` : nOver ? `면 ${nOver}개 따로 지정` : ''}</span></div>${face != null ? faceRow : partFin}</div>${untraceHtml(p)}`
    : `<div class="m3-card"><div class="m3-sub" title="mm · ${esc(xfSummaryText(p, sel.xfInfo))}">위치 · 크기 <span class="mut">mm</span></div>${xformEditor(p, sel.xfInfo, sel.lock)}${ledDistHtml(sel.clearance)}</div>
      ${secHtml('contact', '접촉면 (이 부품)', '', contactsForPartHtml(sel.contacts ?? [], sel.part, sel.names ?? []))}`;   // 광선 추적 제외 = 기본 탭 맨 아래(2026-11-30 사용자 — 우클릭 메뉴에도 있음)
  return `${warn}${tabs}<div class="m3-edit m3-part-fields" role="tabpanel">${body}</div>`;
}

// 이 부품의 접촉면(순수) — 체크 = 공기층 없음(이중사출·접착). 번호 = 전체 접촉면 목록 위치
export function contactsForPartHtml(contacts, part, names) {
  const mine = contacts.map((c, i) => [c, i]).filter(([c]) => c.a === part || c.b === part);
  if (!mine.length) return '<div class="mut">닿은 부품 없음</div>';
  return `<div class="mut m3-note" title="체크 = 공기층 없이 붙음(이중사출·접착)">체크 = 붙음(공기층 없음)</div><div class="m3-contacts">${mine.map(([c, i]) => `<label><input type="checkbox" data-m3-contact="${i}" ${c.mode === 'contact' ? 'checked' : ''}> ${esc(names[c.a === part ? c.b : c.a] ?? '?')} · ${(c.area ?? 0).toFixed(1)} mm²</label>`).join('')}</div>`;
}
// 크기·위치 조절(순수). info = { center0, size0, lim } — center0·size0: 원본 외곽 중심·크기(mm),
// lim: app.js 가 여유(tol)를 뺀 가능 범위 { move: [[−,+]×3](현재에서 이동량), size: [최대 mm×3], uniform: 비율 고정 최대 배수 } | null
// key = 'c0..2'(중심 위치 mm) | 'z0..2'(크기 mm). 범위를 넘으면 한계값으로 맞춘다 → { xf(null = 원래대로), clamped }
export const MIN_SIZE = 0.05;
export function xformFromInput(xf, key, v, lock, info) {
  const o = [...(xf?.offset ?? [0, 0, 0])], s = [...(xf?.scale ?? [1, 1, 1])], k = +key[1], { center0: c0, size0: z0, lim } = info;
  if (!Number.isFinite(v)) return { xf: xf ?? null, clamped: false };
  let clamped = false;
  const clamp = (x, lo, hi) => { const y = Math.min(hi, Math.max(lo, x)); if (y !== x) clamped = true; return y; };
  if (key[0] === 'c') {
    const cur = c0[k] + o[k], m = lim?.move?.[k] ?? [-Infinity, Infinity];
    o[k] = +(clamp(v, cur + m[0], cur + m[1]) - c0[k]).toFixed(4);
  } else {
    const cur = z0[k] * s[k];
    if (lock) {
      const f = clamp(Math.max(MIN_SIZE, v) / cur, Math.max(...[0, 1, 2].map((j) => MIN_SIZE / (z0[j] * s[j]))), lim?.uniform ?? Infinity);
      for (let j = 0; j < 3; j++) s[j] = +(s[j] * f).toFixed(6);
    } else s[k] = +(clamp(Math.max(MIN_SIZE, v), MIN_SIZE, lim?.size?.[k] ?? Infinity) / z0[k]).toFixed(6);
    if (v < MIN_SIZE) clamped = true;
  }
  const xf2 = o.every((x) => x === 0) && s.every((x) => x === 1) ? null : { offset: o, scale: s };
  return { xf: xf2, clamped };
}
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
// 가능 범위 글자 — 무한은 '—'
const rangeText = (lo, hi) => `${Number.isFinite(lo) ? f2(lo) : '—'} ~ ${Number.isFinite(hi) ? f2(hi) : '—'}`;
// simple = 기본 탭: 위치·크기 숫자만(간섭 없는 범위는 입력이 자동으로 맞춤) + 원래대로. 가능 범위 표·비율 고정은 상세 탭
let XF_RANGE_OPEN = false;   // 범위 보기 펼침(세션) — 다시 그려도 유지
export const setXfRangeOpen = (v) => { XF_RANGE_OPEN = !!v; };
export function xformEditor(p, info, lock = false, simple = false) {
  const o = p.xform?.offset ?? [0, 0, 0], s = p.xform?.scale ?? [1, 1, 1], c0 = info?.center0 ?? [0, 0, 0], z0 = info?.size0 ?? p.size ?? [0, 0, 0], lim = info?.lim;
  const cen = [0, 1, 2].map((k) => c0[k] + o[k]), siz = [0, 1, 2].map((k) => z0[k] * s[k]);
  const cell = (key, v, lo, hi, label) => `<input type="number" step="0.1" value="${f2(v)}" data-m3-xf="${key}" aria-label="${label}"${Number.isFinite(lo) ? ` min="${f2(lo)}"` : ''}${Number.isFinite(hi) ? ` max="${f2(hi)}"` : ''}>`;
  const posLo = (k) => cen[k] + (lim?.move?.[k]?.[0] ?? -Infinity), posHi = (k) => cen[k] + (lim?.move?.[k]?.[1] ?? Infinity);
  const sizeHi = (k) => (lock ? siz[k] * (lim?.uniform ?? Infinity) : lim?.size?.[k] ?? Infinity);
  if (simple) return `<div class="m3-xf">
      <span></span><b>X</b><b>Y</b><b>Z</b>
      <span>위치</span>${[0, 1, 2].map((k) => cell(`c${k}`, cen[k], posLo(k), posHi(k), `위치 ${'XYZ'[k]} mm`)).join('')}
      <span>크기</span>${[0, 1, 2].map((k) => cell(`z${k}`, siz[k], MIN_SIZE, sizeHi(k), `크기 ${'XYZ'[k]} mm`)).join('')}
    </div>
    <div class="m3-row"><span class="mut">다른 부품과 겹치는 값은 자동으로 막힘</span> <button type="button" data-m3-xfreset ${p.xform ? '' : 'disabled'}>원래대로</button></div>`;
  return `<div class="m3-xf" title="mm · 위치 = 부품 외곽(바운딩 박스) 중심">
      <span></span><b>X</b><b>Y</b><b>Z</b>
      <span>위치</span>${[0, 1, 2].map((k) => cell(`c${k}`, cen[k], posLo(k), posHi(k), `위치 ${'XYZ'[k]} mm`)).join('')}
      <span>크기</span>${[0, 1, 2].map((k) => cell(`z${k}`, siz[k], MIN_SIZE, sizeHi(k), `크기 ${'XYZ'[k]} mm`)).join('')}
    </div>
    <details class="m3-xfrange"${XF_RANGE_OPEN ? ' open' : ''}><summary>범위 보기</summary><div class="m3-xf">
      <span></span><b>X</b><b>Y</b><b>Z</b>
      <span class="mut">위치 가능</span>${[0, 1, 2].map((k) => `<span class="m3-lim">${lim ? rangeText(posLo(k), posHi(k)) : '계산 중'}</span>`).join('')}
      <span class="mut">크기 최대${lock ? '*' : ''}</span>${[0, 1, 2].map((k) => `<span class="m3-lim">${lim ? (Number.isFinite(sizeHi(k)) ? f2(sizeHi(k)) : '—') : '계산 중'}</span>`).join('')}
    </div></details>
    ${lock && lim && Number.isFinite(lim.uniform) && lim.uniform < 1.001 && (lim.size ?? []).some((v, k) => v > siz[k] + 0.01) ? '<div class="m3-xfhint">* 비율 고정 중 — 다른 축이 막혀 키울 수 없습니다. 고정을 끄면 축별로 키울 수 있습니다.</div>' : ''}
    <div class="m3-row part-lock"><label><input type="checkbox" data-m3-xflock ${lock ? 'checked' : ''}> 비율 고정</label>
      <button type="button" data-m3-xfreset ${p.xform ? '' : 'disabled'}>원래대로</button>
      <span class="mut">원본 ${z0.map((v) => v.toFixed(1)).join('×')}</span></div>`;
}

// 실제 장면 메쉬(크기·위치·형상 반영) 외곽 크기·부피
export function meshInfo(mesh) {
  const b = bounds(mesh.positions);
  return { size: [0, 1, 2].map((k) => b[k + 3] - b[k]), volume: Math.abs(meshVolume(mesh.positions, mesh.triangles)) };
}
// 속성 제목 — '부품 2 · 116×16×2 mm'(부피·형상 변경은 partHeaderText → 툴팁)
export function partTitleText(p, info) {
  const sc = p.xform?.scale ?? [1, 1, 1], size = info?.size ?? (p.size ?? []).map((v, k) => v * sc[k]);
  return `${p.name} · ${size.map(n1).join('×')} mm`;
}
// 속성 머리 — info = meshInfo(실제 메쉬) | null(없으면 원본 × 배율). shapeMod 가 있으면 ' · 형상 변경됨'
export function partHeaderText(p, info) {
  const sc = p.xform?.scale ?? [1, 1, 1];
  const size = info?.size ?? (p.size ?? []).map((v, k) => v * sc[k]), vol = info?.volume ?? (p.volume ?? 0) * sc[0] * sc[1] * sc[2];
  return `${size.map((v) => v.toFixed(1)).join('×')}mm · ${vol.toFixed(0)} mm³${p.shapeMod ? ' · 형상 변경됨' : ''}`;
}

// 부품 노드 — sel = { part, face|null, catalog? }, h = { onKind(part, kind), onMat(part, key, value), onFinish(part, face|null, finish|null), onReflMaterial(part, id|null) }
// 반사율 상한 자르기는 onFinish 쪽(partFinishEdit)
export function renderPartProps(el, m, sel0, dbList, h) {
  const sel = { ...sel0, formEl: el, umForm: UM_FORM.get(el) ?? {}, lock: XF_LOCK.get(el.ownerDocument ?? XF_LOCK) ?? false, reflForm: REFL_FORM.get(el)?.part === sel0.part ? REFL_FORM.get(el) : {} };   // 비율 고정: 기본 꺼짐(한 치수만 바꾸는 경우가 대부분), 켜면 다시 그려도 유지
  const p = m.parts[sel.part];
  if (!p) { el.innerHTML = '<div class="mut">부품을 찾을 수 없음</div>'; return; }
  const fk = sel.face != null ? `${sel.part}:${sel.face}` : null;
  if (fk && fk !== SEC_FACE) PART_TAB = 'basic';   // 새 면 선택 → 표면 상태가 있는 기본 탭
  SEC_FACE = fk;
  el.innerHTML = `<div class="m3-h m3-title${p.untrace ? ' m3-untr' : ''}" title="${esc(partHeaderText(p, sel.meshInfo ?? null))}">${esc(partTitleText({ ...p, name: sel.names?.[sel.part] ?? p.name }, sel.meshInfo ?? null))}</div>${partEditor(p, sel, dbList)}`;
  const i = sel.part;
  el.querySelector('.m3-xfrange')?.addEventListener('toggle', (e) => setXfRangeOpen(e.currentTarget.open));
  el.querySelectorAll('[data-m3-tab]').forEach((b) => { b.onclick = () => { if (PART_TAB !== b.dataset.m3Tab) { PART_TAB = b.dataset.m3Tab; renderPartProps(el, m, sel0, dbList, h); } }; });
  el.querySelectorAll('details[data-m3-sec]').forEach((d) => d.addEventListener('toggle', () => SEC_OPEN.set(d.dataset.m3Sec, d.open)));
  el.querySelector('[data-m3-untrace]')?.addEventListener('change', (e) => h.onUntrace?.(i, e.target.checked));
  el.querySelector('[data-m3-pcbr]')?.addEventListener('change', (e) => h.onPartPcbR?.(i, e.target.value));
  wireUserMilkyForm(el, i, h, () => renderPartProps(el, m, sel0, dbList, h));
  const pk = el.querySelector('[data-m3-pick]');
  if (pk) pk.onchange = () => { if (pk.value === MORE_ID) { MAT_ALL = true; renderPartProps(el, m, sel0, dbList, h); el.querySelector('[data-m3-pick]')?.focus(); return; } MAT_ALL = false; if (!pk.value) return;
    const prev = m.parts[i];
    if (Object.keys(prev.faceFinish ?? {}).length && h.chooseMaterial?.(prev, pk.value)?.material.kind !== prev.material.kind &&
        !confirm('소재 종류가 바뀌면 개별 면 설정이 초기화됩니다. 계속할까요?')) { pk.value = pickOf(prev); return; }
    h.onMatPick?.(i, pk.value); };
  el.querySelectorAll('[data-m3-mat]').forEach((x) => {
    x.onchange = () => {
      const k = x.dataset.m3Mat;
      let v = x.value;
      if (k === 'T') v = Math.min(1, Math.max(0.01, +x.value / 100));
      else if (k === 'milky') v = Math.min(10, Math.max(0, +x.value));
      else if (k === 'tRef') v = Math.max(0.1, +x.value);
      if (typeof v === 'number' && Number.isNaN(v)) return;
      h.onMat(i, k, v);
    };
  });
  const lock = el.querySelector('[data-m3-xflock]');
  lock?.addEventListener('change', () => { XF_LOCK.set(el.ownerDocument ?? XF_LOCK, lock.checked); renderPartProps(el, m, sel, dbList, h); });   // 최대 크기 표시가 바뀜
  el.querySelectorAll('[data-m3-xf]').forEach((x) => {
    x.onchange = () => {
      if (!sel.xfInfo) return;
      const r = xformFromInput(p.xform, x.dataset.m3Xf, +x.value, lock?.checked, sel.xfInfo);
      h.onXform?.(i, r.xf, r.clamped ? '간섭이 생기는 값이라 가능한 한계값으로 맞췄습니다' : '');
    };
  });
  const rs = el.querySelector('[data-m3-xfreset]');
  if (rs) rs.onclick = () => h.onXform?.(i, null);
  el.querySelectorAll('[data-m3-contact]').forEach((c) => { c.onchange = () => h.onContact?.(+c.dataset.m3Contact, c.checked ? 'contact' : 'air'); });
  sel0.afterRender?.(el);   // 붙여 그릴 것(반사 소재 DB 등)
  el.querySelectorAll('[data-m3-finish]').forEach((x) => {
    x.onchange = () => {
      const face = x.dataset.m3Finish === 'face' ? sel.face : null;
      const k = x.value;
      h.onFinish(i, face, k ? (FINISH_KINDS[k].hasR ? { kind: k, R: FINISH_KINDS[k].R } : { kind: k }) : null);
    };
  });
  el.querySelectorAll('[data-m3-finishr]').forEach((x) => {
    x.onchange = () => {
      const face = x.dataset.m3Finishr === 'face' ? sel.face : null;
      if (Number.isNaN(+x.value)) return;
      const cur = face == null ? p.finish : resolveFinish(p, face);
      h.onFinish(i, face, { ...cur, R: Math.min(1, Math.max(0, +x.value / 100)) });
    };
  });
}

// 접촉면 노드 — h = { onContact(i, 'contact'|'air') }
export function renderContactsProps(el, m, h) {
  el.innerHTML = `<div class="m3-h">속성 · 접촉면 <span class="mut">(체크 = 공기층 없음, 이중사출·접착)</span></div>
    <div class="m3-contacts">${m.contacts.length ? m.contacts.map((c, i) => `<label><input type="checkbox" data-m3-contact="${i}" ${c.mode === 'contact' ? 'checked' : ''}>
      ${esc(m.parts[c.a]?.name ?? '?')} ↔ ${esc(m.parts[c.b]?.name ?? '?')} · ${(c.area ?? 0).toFixed(1)} mm²</label>`).join('') : '<div class="mut">감지된 접촉면 없음</div>'}</div>`;
  el.querySelectorAll('[data-m3-contact]').forEach((c) => { c.onchange = () => h.onContact(+c.dataset.m3Contact, c.checked ? 'contact' : 'air'); });
}
