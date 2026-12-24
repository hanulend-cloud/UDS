// 피처 트리 — spec 2026-10-15 m3-cad-ui §2: 관측면(라인 종류·길이·폭 · 목표, 맨 위) · 부품(소재 배지) · 광원(LED 개수·피치) · 접촉면.
// 노드 id: 'parts' | 'part:i' | 'light' | 'leds' | 'obs' | 'contacts'. 클릭 → h.onNode(id)
import { pcbAllOff, partNames, matLabel, isDefaultPartName } from '../../engine/mech3d/materials.js';
import { PART_KINDS } from '../../engine/mech3d/materials.js';
import { fmtMilky, edgeOf, judgeSize } from '../../engine/mech3d/tally.js';
import { badgeStyle } from './part-look.js';
import { isRemoved, removedParts } from '../../engine/mech3d/part-remove.js';
// 상태 줄 부품 수(순수, 2026-12-24 기구 검토 8) — 왼쪽 목록과 같은 기준: LED 몸체·삭제한 부품 빼고, LED 는 따로
export function partCountText(parts = []) { const n = parts.filter((p) => p?.role !== 'light' && !isRemoved(p)).length, l = parts.filter((p) => p?.role === 'light' && !isRemoved(p)).length; return `부품 ${n}개${l ? ` · LED ${l}개` : ''}`; }

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const LINE_KIND = { line: '직선', circle: '원', path: '곡선' };
export function partBadge(p) {
  const m = p.material, lab = PART_KINDS[m?.kind]?.label ?? '?';
  if (p.role === 'pcb' && p.finish?.R != null) return `PCB 면 ${Math.round(p.finish.R * 100)}%`;
  if (m.kind === 'milky') return +m.milky > 0 ? `${lab} ${fmtMilky(+m.milky)}` : `${lab} 0 · 투명`;   // Milky 0 = 확산 없음(투명)
  if (m.kind === 'clear' || m.kind === 'whiteTrans') return `${lab} ${Math.round(m.T * 100)}%`;
  return p.finish?.R != null ? `${lab} ${Math.round(p.finish.R * 100)}%` : lab;
}
// 기본 부품의 소재 배지에 붙이는 값
export function partValue(p) {
  const m = p.material;
  if (p.role === 'pcb' && p.finish?.R != null) return `${Math.round(p.finish.R * 100)}%`;
  if (m.kind === 'milky') return +m.milky > 0 ? fmtMilky(+m.milky) : '0 · 투명';
  if (m.kind === 'clear' || m.kind === 'whiteTrans') return `${Math.round(m.T * 100)}%`;
  return p.finish?.R != null ? `${Math.round(p.finish.R * 100)}%` : '';
}
// M = spec.mech3d, S = store.session, lay = LED STEP 실제 배치(stepLayout 결과, 생략 = 모름) → [{ id, label, badge, child, kind, sel, eye? }]
// 편집한 배치(STEP 에서 추가·삭제 = positions, 기구 최적화 균등 = count·pitch)를 그리지 못했으면(오류·메쉬 없음) 배지 '배치 편집 실패' · 개수 = 원래
// eye: 보기 켜기/끄기 단추 — 'on' | 'off' (부품·LED 노드), 'all' (부품 머리: 숨긴 부품이 있을 때 "모두 보기")
// leds = LED 목록(위치 순) [{ n, rank, s, excluded }] — 있으면 LED 노드 아래에 한 개씩(눈 단추 = 보기만)
export const ledFoldDefault = (n) => n > 30;   // 많으면 처음엔 접어 둠
// LED STEP 파일 안의 PCB — 메쉬는 LED STEP 에 그대로, 목록에서는 부품으로(반사율 = light.pcbR)
const stepPcb = (L) => L.kind === 'step' && !L.step?.fromMech && L.step?.pcb >= 0;
export function treeNodes(M, S, lay, leds = []) {
  const PN = partNames(M.parts);
  const L = M.light, O = M.observe, out = [], hid = new Set(S.hidden ?? []), hl = new Set(S.hiddenLeds ?? []);
  const node = (id, label, badge, child = false, kind = '', eye, extra = {}) => out.push({ id, label, badge, child, kind, sel: S.node === id || (S.multi ?? []).includes(id), eye, depth: child ? 1 : 0, ...extra });
  const fold = (k, def = false) => (S.fold?.[k] ?? def);   // 접힘 상태(세션) — 광원으로 옮긴 부품 묶음은 기본 접힘
  // 관측면 = 맨 위(무엇을 어떻게 맞출지 먼저, 부품·광원과 성격이 달라 밑줄로 구분) · 목표는 관측면 속성에 포함(2026-11-03)
  const jz = (l) => { const e = edgeOf(l, O), j = e > 0 ? judgeSize(l, e) : null, f = (v) => +v.toFixed(1); return j ? ` · 판정 ${f(j.len)}×${f(j.wid)} mm(가장자리 ${f(e)} mm 제외)` : ''; };   // 2026-12-22 사용자: 판정 크기 표시
  const ln = S.line, goal = `목표 ${Math.round(O.targetLen * 100)}/${Math.round(O.targetWid * 100)}%`;
  // 관측면 · 부품 · 광원 = 같은 단계 묶음(grp0, 아이콘)(2026-11-12 화면 다시 그리기 3단계)
  node('obs', '관측면', ln ? `${ln.length.toFixed(0)}×${ln.width.toFixed(0)} mm` : S.lineErr && O.faces.length ? '라인 인식 실패' : O.faces.length ? `면 ${O.faces.length}개 · 인식 중` : '미지정 — 클릭', false, '', undefined, { grp0: true, icon: 'obs', ...(ln ? { tip: `${LINE_KIND[ln.kind] ?? ln.kind} ${ln.length.toFixed(0)}×${ln.width.toFixed(0)} mm${jz(ln)} · ${goal}` } : {}) });   // 줄은 크기만, 라인 종류·목표는 툴팁(2026-11-24)
  node('parts', '부품', String(M.parts.filter((p) => p.role !== 'light' && !isRemoved(p)).length + (stepPcb(L) ? 1 : 0)), false, '', hid.size || S.hideLeds || hl.size || S.hidePcb ? 'all' : undefined, { fold: fold('parts') ? 'closed' : 'open', grp0: true, icon: 'parts' });
  // 그룹(2026-10-30): 사용자 그룹(M.groups) = 첫 부품 자리에 머리 + 펼치면 부품(들여쓰기 2단) · 그룹 밖 광원으로 옮긴 부품 = 자동 묶음 '_light'(기본 접힘)
  const gOf = new Map(), G = [...(M.groups ?? [])];
  for (const g of G) for (const i of g.parts) if (i < M.parts.length && !gOf.has(i)) gOf.set(i, g);
  // 광원으로 옮긴 부품(role 'light') = 부품 리스트에 안 보임(2026-11-12) — 같은 LED 가 아래 광원 노드에 있음. 해제도 광원 노드에서
  const shown = new Set();
  // 도면에서 광원으로 옮긴 부품 = '→ 광원'(보기는 광원 그룹이 함) · 추적 제외 = '제외 ·' 접두
  const partNode = (p, i, depth) => node(`part:${i}`, PN[i] ?? p.name, p.role === 'light' ? '→ 광원' : `${p.shapeMod ? '형상 변경 · ' : ''}${isDefaultPartName(p.name) ? [matLabel(p), partValue(p)].filter(Boolean).join(' ') : partBadge(p)}`, true, p.role === 'light' ? 'led' : p.untrace ? 'off' : p.material.kind, p.role === 'light' ? undefined : hid.has(i) ? 'off' : 'on', { depth, strike: !!p.untrace, bstyle: badgeStyle(p) });   // 광선 추적 제외 = 취소선만(배지 글자 없음, 2026-12-01 사용자)
  if (!fold('parts')) M.parts.forEach((p, i) => {
    if (p.role === 'pcb' || p.role === 'light' || isRemoved(p)) return;   // 삭제한 부품은 안 보임(2026-12-22) · PCB 는 아래 PCB 메뉴에 · 광원으로 옮긴 부품은 광원 노드에
    const g = gOf.get(i);
    if (!g) { partNode(p, i, 1); return; }
    if (shown.has(g.id)) return; shown.add(g.id);
    const mem = g.parts.filter((k) => k < M.parts.length && M.parts[k].role !== 'light' && !isRemoved(M.parts[k])), allHid = mem.length && mem.every((k) => hid.has(k)), closed = fold(g.id, !!g.auto);
    node(`group:${g.id}`, g.name, String(mem.length), true, 'group', g.auto ? undefined : allHid ? 'off' : 'on', { fold: closed ? 'closed' : 'open', depth: 1, auto: !!g.auto, gicon: true, strike: !g.auto && mem.length > 0 && mem.every((k) => M.parts[k].untrace) });
    if (!closed) for (const k of mem) if (M.parts[k].role !== 'pcb') partNode(M.parts[k], k, 2);
  });
  // PCB 메뉴(2026-11-05) — 광원이 있으면 PCB 를 못 찾았어도 늘 보임. 수동 선택·반사율은 여기서. 도면 PCB = 부품 그대로 이 아래에
  const pcbIds = M.parts.map((p, i) => (p.role === 'pcb' ? i : -1)).filter((i) => i >= 0), sp = stepPcb(L), nPcb = pcbIds.length + (sp ? 1 : 0);
  if (!fold('parts') && (L.kind === 'step' || pcbIds.length)) {
    const R1 = pcbIds.length ? M.parts[pcbIds[0]].finish?.R : L.pcbR ?? 0.3;
    const off = pcbAllOff(M), allHid = pcbIds.every((i) => hid.has(i)) && (!sp || !!S.hidePcb);
    node('pcbs', 'PCB', !nPcb ? '⚠ PCB 없음' : `${off ? '제외 · ' : ''}${nPcb > 1 ? `${nPcb}장` : R1 != null ? `${Math.round(R1 * 100)}%` : ''}`, true, off ? 'off' : 'opaque', nPcb ? (allHid ? 'off' : 'on') : undefined);
    for (const i of pcbIds) partNode(M.parts[i], i, 2);
  }
  // 광원 머리 눈 단추 = 광원 그룹(LED 몸체·PCB·지향각) 한 번에 켜기/끄기
  // 광원 = 처음엔 접힘(2026-11-12) — 접혀 있어도 배지에 LED 개수
  const ex = L.step?.excluded ?? [], vt = L.kind === 'step' ? L.step?.virtual : null;
  const failed = !!vt && lay !== undefined && !lay?.virtual && (!!lay?.err || !!S.line);   // 라인 대기 중은 실패 아님
  const nr = (o) => (Array.isArray(o.positions) ? o.positions.length : o.count * (o.rows === 2 ? 2 : 1)), rw = (o) => (o.rows === 2 ? `2열 × ${o.count}개` : `${o.count}개`);   // 총 LED = 열 수 × 열당 개수(spec P4 §2.2b)
  const n = L.kind === 'none' ? 0 : vt && !failed ? (lay?.virtual ? lay.leds.length : nr(vt)) : L.kind === 'step' ? (L.step?.leds ?? []).filter((i) => !ex.includes(i)).length : nr(L.manual);
  const ledPicked = S.node === 'leds' || !!S.node?.startsWith?.('led:'), lightShut = L.kind !== 'none' && fold('light', !ledPicked),   // 기본 접힘, LED 를 고르면 펼쳐 보임(직접 접고 편 것이 우선)
    lightKind = L.kind === 'step' && L.step?.fromMech ? '3D 도면' : { none: '지정 안 함', step: 'LED STEP', manual: '직접 배치' }[L.kind];
  // LED STEP 을 다시 읽는 중이면 'LED 0개' 대신(2026-11-30 점검: 예제 불러올 때 잠깐 0개로 보였음)
  node('light', '광원', L.kind === 'step' && S.ledLoading ? 'LED 불러오는 중…' : lightShut ? `LED ${n}개` : lightKind, false, '', L.kind === 'step' ? (S.hideLeds ? 'off' : 'on') : undefined, { grp0: true, icon: 'light', ...(L.kind !== 'none' ? { fold: lightShut ? 'closed' : 'open' } : {}) });
  if (L.kind !== 'none' && !lightShut) {
    const pit = (p) => (p > 0 ? `피치 ${+(+p).toFixed(1)}` : '균등');
    const chg = S.ledChange?.changed ? S.ledChange : null;
    node('leds', `LED ×${n}`, chg ? `원설계 ${chg.nOrig} → ${chg.nCur}개${chg.pitchCur.uniform ? '' : ' · 불규칙'}` : L.kind === 'manual' ? (L.manual.rows === 2 ? `${rw(L.manual)} ${pit(L.manual.pitch)}` : pit(L.manual.pitch)) : failed ? '배치 편집 실패' : vt ? (Array.isArray(vt.positions) ? '배치 편집' : `자동 ${rw(vt)} ${pit(vt.pitch)}`) : `${L.spec.beam}°`, true, 'led', S.hideLeds ? 'off' : 'on', leds.length ? { fold: fold('leds', ledFoldDefault(leds.length)) ? 'closed' : 'open', sel: S.node === 'leds' && S.ledSel == null, ...(chg ? { chg: true } : {}) } : (chg ? { chg: true } : {}));
    if (leds.length && !fold('leds', ledFoldDefault(leds.length))) for (const r of leds) node(`led:${r.n}`, `LED ${r.rank}`, r.excluded ? '빛 끔' : r.dxyz ?? '', true, r.excluded ? 'off' : 'led', S.hideLeds || hl.has(r.n) ? 'off' : 'on', { depth: 2, sel: S.node === 'leds' && S.ledSel === r.n, strike: !!r.excluded });
  }
  return out;
}
// 그룹 연산(순수, 2026-10-30) — groups = [{ id, name, parts:[번호] }]. 새 그룹의 부품은 다른 그룹에서 빠지고, 빈 그룹은 지움
export function makeGroup(groups = [], parts, name) {
  const set = new Set(parts), n = groups.reduce((m, g) => Math.max(m, +String(g.id).replace(/\D/g, '') || 0), 0) + 1, id = `g${n}`;
  const rest = groups.map((g) => ({ ...g, parts: g.parts.filter((i) => !set.has(i)) })).filter((g) => g.parts.length);
  return { id, groups: [...rest, { id, name: name || `그룹 ${n}`, parts: [...set].sort((a, b) => a - b) }] };
}
export const ungroup = (groups = [], id) => groups.filter((g) => g.id !== id);
// 고른 부품을 모든 그룹에서 뺌(빈 그룹은 지움)
export const removeFromGroups = (groups = [], parts) => { const set = new Set(parts); return groups.map((g) => ({ ...g, parts: g.parts.filter((i) => !set.has(i)) })).filter((g) => g.parts.length); };
// Shift+클릭 범위 선택(순수) — order = 화면에 보이는 부품 노드 순서, from(기준) ~ to 사이 전부
// 관측면 클릭 → 새 면 목록(순수): 클릭 = 그 면만(2026-12-24, 여러 개 중 하나여도) · 하나만 고른 면을 다시 클릭 = 해제 · add(Shift·Ctrl) = 더하기/빼기
export function obsFacesAfterClick(faces, f, add) {
  const k = faces.findIndex((x) => x.part === f.part && x.face === f.face);
  if (k >= 0 && (add || faces.length === 1)) return faces.filter((_, i) => i !== k);
  return add ? [...faces, { part: f.part, face: f.face }] : [{ part: f.part, face: f.face }];
}
// 방금 고른 바로 그 면을 다시 눌렀나(순수, 2026-12-24) — 이때만 해제. 같은 부품의 다른 면은 바로 그 면 선택. x = 화면 상태, s = 클릭 { part, face, obs? }
export function sameFacePick(x, s) {
  if (s.obs) return x.node === 'obs' && x.obsHit === `${s.part}.${s.face}`;
  return !(x.multi?.length > 1) && x.node === `part:${s.part}` && x.sel?.part === s.part && x.sel.face === s.face;
}
export function rangeSelect(order, from, to) {
  const i = order.indexOf(from), j = order.indexOf(to);
  if (i < 0 || j < 0) return [to];
  return order.slice(Math.min(i, j), Math.max(i, j) + 1);
}
// 광선 추적 제외 메뉴 항목(순수) — ids = 대상 부품 번호. 광원으로 옮긴 부품은 뺌. 모두 제외돼 있으면 [다시 포함], 아니면 [제외](여러 개 = 한꺼번에)
export function untraceItem(M, ids) {
  const list = ids.filter((i) => M.parts[i] && M.parts[i].role !== 'light');
  if (!list.length) return null;
  const off = list.every((i) => M.parts[i].untrace), who = list.length > 1 ? `선택한 부품 ${list.length}개 ` : '';
  return { k: 'untrace', label: off ? `${who}광선 추적 다시 포함` : `${who}광선 추적 제외`, ids: list, on: !off };
}
// PCB 눈 단추(순수, 2026-11-05) — 하나라도 보이면 모두 숨김, 다 숨었으면 모두 보임. 도면 PCB = hidden, LED STEP PCB = hidePcb
export function togglePcb(M, S) {
  const ids = M.parts.map((p, i) => (p.role === 'pcb' ? i : -1)).filter((i) => i >= 0), sp = stepPcb(M.light), h = new Set(S.hidden ?? []), show = ids.every((i) => h.has(i)) && (!sp || !!S.hidePcb);
  for (const i of ids) { if (show) h.delete(i); else h.add(i); }
  return { hidden: [...h].sort((a, b) => a - b), hidePcb: sp ? !show : false };
}
// 3D 보기 상태(순수, 2026-11-05) — prev·raw = 지금까지·이번 도면 원본. 같은 도면이면 숨긴 부품·카메라 유지, 다른 도면만 초기화
export const viewKeep = (prev, raw) => ({ keepCamera: !!prev && prev === raw, reset: !!prev && prev !== raw });
// 트리 우클릭 메뉴 항목(순수) — S.multi·S.node(우클릭한 노드가 선택에 포함된 뒤) 기준. k: group | out | ungroup | rename | eye
// 광원·LED 우클릭 메뉴(순수, 2026-11-04) — 광원 = 지정 · LED ×n = 보기 · LED 한 개 = 보기·빛 끄기. excluded = 그 LED 빛 끔, closed = 접힌 상태
export function lightCtxItems(M, S, id, { excluded = false, closed = false } = {}) {
  const L = M.light, st = L.kind === 'step' ? L.step : null, out = [];
  const foldItem = { k: 'fold', label: closed ? '펼치기' : '접기' };
  if (id === 'light') {
    out.push({ k: 'ledAuto', label: 'LED 자동 선택' }, { k: 'ledClick', label: 'LED 수동 선택 — 3D 에서 클릭' });
    if (st?.emitters?.length && !st.virtual) out.push({ k: 'ledFace', label: '빛 나오는 면 다시 지정' }, { k: 'ledOut', label: 'LED 빼기 / 다시 넣기' });
    if (st?.fromMech) out.push({ k: 'ledClear', label: '도면 광원 해제' });
    if (L.kind === 'step') out.push({ k: 'eye', label: S.hideLeds ? '광원 보이기' : '광원 숨기기' });
    if (L.kind !== 'none') out.push(foldItem);
  } else if (id === 'leds') {
    out.push({ k: 'eye', label: S.hideLeds ? 'LED 보이기' : 'LED 숨기기' });
    if (S.hiddenLeds?.length) out.push({ k: 'ledShowAll', label: `숨긴 LED 모두 보기 (${S.hiddenLeds.length}개)` });
    out.push(foldItem);
  } else if (id.startsWith('led:')) {
    const n = +id.slice(4);
    out.push({ k: 'eyeOnly', label: '이 LED 만 보기' }, { k: 'eye', label: (S.hiddenLeds ?? []).includes(n) ? '이 LED 보이기' : '이 LED 숨기기' });
    if (st) out.push({ k: 'ledOff', label: st.virtual ? '이 LED 삭제' : excluded ? '이 LED 빛 다시 켜기' : '이 LED 빛 끄기' });
  }
  return out;
}
// 부품 모두 숨기기(순수, 2026-11-30 부품 묶음 우클릭) — 광원으로 옮긴 부품은 그대로, LED STEP PCB 도 숨김
export const hideAllParts = (M) => ({ hidden: M.parts.map((p, i) => (p.role !== 'light' ? i : -1)).filter((i) => i >= 0), hidePcb: !!stepPcb(M.light) });
export const treeHasCtx = (id) => id.startsWith('part:') || id.startsWith('group:') || id.startsWith('led:') || id === 'light' || id === 'leds' || id === 'pcbs' || id === 'obs' || id === 'parts';   // 우클릭 메뉴가 열리는 행
export function treeCtxItems(M, S, id, opt = {}) {
  if (id === 'obs') return [{ k: 'obsShow', label: opt.obsOn === false ? '관측면 보이기' : '관측면 감추기' }];   // 관측면 표시 켜기/끄기(2026-11-08)
  if (id === 'pcbs') {
    const ids = M.parts.map((p, i) => (p.role === 'pcb' ? i : -1)).filter((i) => i >= 0), sp = stepPcb(M.light), out = [{ k: 'pcbClick', label: 'PCB 수동 선택 — 3D 에서 클릭' }];
    if (!ids.length && !sp) return out;
    const hid = new Set(S.hidden ?? []), allHid = ids.every((i) => hid.has(i)) && (!sp || !!S.hidePcb);
    out.push({ k: 'eye', label: allHid ? 'PCB 보이기' : 'PCB 숨기기' }, { k: 'pcbOff', label: pcbAllOff(M) ? 'PCB 광선 추적 다시 포함' : 'PCB 광선 추적 제외' });
    return out;
  }
  if (id === 'light' || id === 'leds' || id.startsWith('led:')) return lightCtxItems(M, S, id, opt);
  if (id === 'parts') {   // 부품 묶음 우클릭(2026-11-30 사용자) — 모두 보기/숨기기 · 추적 제외 모두 해제 · 접기
    const anyHid = (S.hidden ?? []).length || S.hidePcb, off = M.parts.map((p, i) => (p.role !== 'light' && p.untrace ? i : -1)).filter((i) => i >= 0), out = [];
    out.push(anyHid ? { k: 'eye', label: '숨긴 부품 모두 보기' } : { k: 'partsHide', label: '부품 모두 숨기기' });
    if (off.length) out.push({ k: 'untrace', label: `광선 추적 제외 모두 해제 (${off.length}개)`, ids: off, on: false });
    const rm = removedParts(M); if (rm.length) out.push({ k: 'restore', label: `삭제한 부품 되살리기 (${rm.length}개)`, ids: rm });   // 2026-12-22
    out.push({ k: 'fold', label: opt.closed ? '펼치기' : '접기' });
    return out;
  }
  const parts = [...new Set([...(S.multi ?? []), ...(S.node?.startsWith('part:') ? [S.node] : [])])].filter((x) => x.startsWith('part:')).map((x) => +x.slice(5));
  const inG = new Set((M.groups ?? []).flatMap((g) => g.parts)), out = [];
  if (id.startsWith('part:') && parts.length) {
    out.push({ k: 'group', label: parts.length > 1 ? `선택한 부품 ${parts.length}개 → 새 그룹` : '이 부품으로 새 그룹' });
    if (parts.some((i) => inG.has(i))) out.push({ k: 'out', label: '그룹에서 빼기' });
  }
  if (id.startsWith('group:') && id !== 'group:_light') out.push({ k: 'ungroup', label: '그룹 해제(부품은 그대로)' });
  if (id.startsWith('part:') || (id.startsWith('group:') && id !== 'group:_light')) out.push({ k: 'rename', label: '이름 바꾸기' });
  if (id.startsWith('part:') || id.startsWith('group:')) out.push({ k: 'eye', label: '보이기 / 숨기기' });
  const ut = id.startsWith('part:') ? untraceItem(M, parts) : id.startsWith('group:') ? untraceItem(M, groupMembers(M, id.slice(6))) : null;
  if (ut) out.push(ut);
  if (id.startsWith('part:') && parts.length) out.push({ k: 'remove', label: parts.length > 1 ? `선택한 부품 ${parts.length}개 삭제` : '부품 삭제', ids: parts });   // 2026-12-22 사용자
  return out;
}
// 3D 우클릭 메뉴 항목(순수, 2026-11-02) — part = 누른 기구 부품 | null, isLed = LED 를 누름, selPart = 트리에서 고른 부품(숨겨져 있으면 [다시 보기])
export function viewCtxItems({ part = null, isLed = false, ledRank = null, selPart = null, multi = [], hidden = [], hideLeds = false, hiddenLeds = [], hidePcb = false, names = [], untrace = null, obsHit = false, obsOn = true }) {
  const out = [], nm = (i) => names[i] ?? `부품 ${i + 1}`;
  if (obsHit && obsOn) out.push({ k: 'obsShow', label: '관측면 감추기' });   // 관측면 위 우클릭(2026-11-08)
  if (part != null) {
    if (multi.length > 1 && multi.includes(part)) out.push({ k: 'hideSel', label: `선택한 부품 ${multi.length}개 숨기기` });
    else out.push({ k: 'hide', label: `${nm(part)} 숨기기` });
    out.push({ k: 'only', label: `${nm(part)}만 보기` });
    if (untrace) out.push(untrace);
    const del = multi.length > 1 && multi.includes(part) ? multi : [part];   // 부품 삭제(2026-12-22 사용자: 3D 우클릭에서도)
    out.push({ k: 'remove', label: del.length > 1 ? `선택한 부품 ${del.length}개 삭제` : `${nm(part)} 삭제`, ids: del });
  }
  if (isLed && ledRank != null) out.push({ k: 'led1', label: `LED ${ledRank} 숨기기` });
  if (isLed) out.push({ k: 'led', label: ledRank != null ? 'LED 모두 숨기기' : 'LED 숨기기' });
  if (selPart != null && hidden.includes(selPart) && selPart !== part) out.push({ k: 'show', label: `${nm(selPart)} 다시 보기` });
  if (hideLeds && !isLed) out.push({ k: 'led', label: 'LED 다시 보기' });
  const cnt = [hidden.length ? `부품 ${hidden.length}개` : '', hiddenLeds.length ? `LED ${hiddenLeds.length}개` : ''].filter(Boolean).join(' · ');
  if (!obsOn) out.push({ k: 'obsShow', label: '관측면 보이기' });
  if (hidden.length || hideLeds || hiddenLeds.length || hidePcb) out.push({ k: 'all', label: `숨긴 것 모두 보기${cnt ? ` (${cnt})` : ''}` });
  return out;
}
// 그룹 부품 번호 — '_light' = 그룹 밖 광원으로 옮긴 부품(자동 묶음)
export function groupMembers(M, id) {
  if (id === '_light') { const inG = new Set((M.groups ?? []).flatMap((g) => g.parts)); return M.parts.map((p, i) => i).filter((i) => M.parts[i].role === 'light' && !inG.has(i)); }
  return ((M.groups ?? []).find((g) => g.id === id)?.parts ?? []).filter((i) => i < M.parts.length);
}
// 눈 단추 처리(순수): id = 'parts' | 'part:i' | 'group:g' | 'leds', only = Shift(이 부품만) → { hidden, hideLeds }. members = 그룹 부품(group: 일 때)
export function toggleVisibility(id, only, nParts, hidden = [], hideLeds = false, members = []) {
  const h = new Set(hidden);
  if (id === 'parts') return { hidden: [], hideLeds: false, hiddenLeds: [], hidePcb: false };
  if (id.startsWith('group:')) {   // 하나라도 보이면 모두 숨김, 다 숨었으면 모두 보임 · Shift = 이 그룹만 보기
    if (only) return { hidden: [...Array(nParts).keys()].filter((k) => !members.includes(k)), hideLeds: true };
    const anyShown = members.some((k) => !h.has(k));
    for (const k of members) { if (anyShown) h.add(k); else h.delete(k); }
    return { hidden: [...h].sort((a, b) => a - b), hideLeds };
  }
  if (id === 'leds' || id === 'light') return only ? { hidden: [...Array(nParts).keys()], hideLeds: false } : { hidden: [...h], hideLeds: !hideLeds };
  const i = +id.slice(5);
  if (only) return { hidden: [...Array(nParts).keys()].filter((k) => k !== i), hideLeds: true };
  if (h.has(i)) h.delete(i); else h.add(i);
  return { hidden: [...h].sort((a, b) => a - b), hideLeds };
}
// LED 한 개 눈 단추(순수) — all = LED 번호 전부, only = Shift(이 LED 만). LED 전체를 끈 상태에서 누르면 그 LED 만 켬
export function toggleLed(n, all, hiddenLeds = [], hideLeds = false, only = false) {
  if (only) return { hiddenLeds: all.filter((k) => k !== n), hideLeds: false };
  const h = new Set(hideLeds ? all : hiddenLeds);
  if (h.has(n)) h.delete(n); else h.add(n);
  return { hiddenLeds: [...h].sort((a, b) => a - b), hideLeds: false };
}
const BOUND = new WeakMap();   // el → { h, html }  (이벤트는 컨테이너에 한 번만 위임, 핸들러는 최신 것)
const EYE = { on: ['👁', '보기 끄기 (Shift+클릭: 이 부품만 보기)', 'true'], off: ['◌', '보기 켜기 (Shift+클릭: 이 부품만 보기)', 'false'], all: ['👁', '모두 보기', 'false'] };
const eyeHtml = (n) => n.eye ? `<span class="m3-eye ${n.eye}" role="button" tabindex="0" data-eye="${esc(n.id)}" title="${EYE[n.eye][1]}" aria-label="${esc(n.label)} ${EYE[n.eye][1]}" aria-pressed="${EYE[n.eye][2]}">${EYE[n.eye][0]}</span>` : '';
// 노드: 접기 ▸/▾(data-fold) · 이름(data-lbl — 더블클릭 = 이름 바꾸기, 부품·사용자 그룹만) · 깊이(d1·d2 들여쓰기). 머리 = 그룹 단추
const caret = (n) => (n.fold ? `<span class="m3-fold" role="button" tabindex="-1" data-fold="${esc(n.id)}" aria-label="${n.fold === 'open' ? '접기' : '펼치기'}" aria-expanded="${n.fold === 'open'}">${n.fold === 'open' ? '▾' : '▸'}</span>` : '');
// 묶음 아이콘(선 그림, 글자색 따라감)
const svg = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const GI = { obs: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>'), parts: svg('<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>'), light: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>'),
  group: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>') };   // 그룹 = 폴더(2026-11-13)
const renamable = (n) => n.id.startsWith('part:') || (n.id.startsWith('group:') && !n.auto);
export function matchingParts(M, S, mode) {
  const key = p => (p?.name ?? '').trim().replace(/(?:[:#]\d+|\.\d{3})$/, '').toLowerCase();
  const selected = S?.node?.startsWith('part:') ? M.parts[+S.node.slice(5)] : null;
  return (M?.parts ?? []).flatMap((p, i) => {
    if (['light', 'pcb'].includes(p.role) || isRemoved(p)) return [];
    const ok = mode === 'auto' ? p.matAuto : mode === 'unset' ? p.material?.kind === 'opaque' && !p.reflMaterial && !p.matAuto
      : mode === 'same' && key(selected) && key(selected) === key(p);
    return ok ? ['part:' + i] : [];
  });
}
export function treeHead(M) {
  return '<div class="m3-h" title="클릭 = 속성 편집 · Ctrl+클릭 = 여러 개 · Shift+클릭 = 범위 · 우클릭 = 그룹 만들기·해제·이름 바꾸기">구성</div>' + (M?.importChord > 0 ? `<details><summary>메시 간격 ${Number(M.importChord)} mm</summary>대용량 도면이라 간격을 넓혔습니다. 곡면 해석값이 달라질 수 있습니다.</details>` : '');
}

function partSelectionHtml(M, S) {
  const n = matchingParts(M, S, 'same').length;
  return n > 1 ? `<div class="m3-part-select"><button type="button" data-tact="select-same" title="같은 이름의 부품을 모두 선택합니다.">같은 이름 ${n}</button></div>` : '';
}
// 숨김 / 광선 추적 제외 / 둘 다 — 줄 모양으로 확실히 구분(2026-12-02 사용자): 숨김 = 흐림·기울임, 추적 제외 = ⊘ + 주황 취소선, 둘 다 = 모두. 마우스 올리면 상태 글
const untrMark = (n) => n.strike && !n.id.startsWith('led:');
const nodeState = (n) => [n.eye === 'off' ? '숨김' : '', untrMark(n) ? '광선 추적 제외' : ''].filter(Boolean).join(' · ');
export const treeHtml = (M, S, lay, leds) => `${treeHead(M)}${treeNodes(M, S, lay, leds).map((n) => `<div class="m3-node ${n.chg ? 'chg ' : ''}${n.child ? 'child' : ''} d${n.depth ?? 0}${n.id.startsWith('group:') ? ' grp' : ''} ${n.sel ? 'sel' : ''} ${n.eye === 'off' ? 'hid' : ''}${n.strike ? ' untr' : ''}${n.grp0 ? ' g0' : ''}" role="button" tabindex="0"${n.sel ? ' aria-current="true"' : ''}${nodeState(n) ? ` title="${nodeState(n)}"` : ''} data-node="${esc(n.id)}">${n.grp0 && !n.fold ? '<span class="m3-fold" aria-hidden="true"></span>' : caret(n)}${n.icon ? `<span class="m3-gi gi-${n.icon}" aria-hidden="true">${GI[n.icon]}</span>` : ''}${eyeHtml(n)}${n.gicon ? `<span class="m3-gi gi-group" aria-hidden="true" title="그룹">${GI.group}</span>` : ''}${untrMark(n) ? '<span class="m3-untr-ic" aria-hidden="true">⊘</span>' : ''}<span class="m3-lbl"${renamable(n) ? ' data-lbl title="더블클릭: 이름 바꾸기"' : ''}>${esc(n.label)}</span> <span class="${n.child && !n.id.startsWith('group:') ? `m3-badge k-${esc(n.kind)}` : 'b'}"${n.grp0 ? ` title="${esc(n.tip ?? n.badge)}"` : ''}${n.bstyle ? ` style="background:${n.bstyle.bg};color:${n.bstyle.fg}"` : ''}>${esc(n.badge)}</span></div>${n.id === 'parts' && n.fold === 'open' ? partSelectionHtml(M, S) : ''}`).join('')}`;
// 작은 우클릭 메뉴(화면 고정 위치) — 바깥 클릭·Esc·창 벗어남 = 닫기
// 3D 우클릭 보기 항목(순수, 2026-11-30 사용자: 이 부품에 맞춤 · 시점 바꾸기) — 구분선 아래 붙임. 지금 시점(반대 시점 포함)은 뺌
const NAV_VIEWS = [['top', '평면 (XY)', ['top', 'bottom']], ['front', '정면 (XZ)', ['front', 'back']], ['side', '측면 (YZ)', ['side', 'side2']], ['iso', '등각', ['iso']]];
export function viewNavItems({ part = null, names = [], view = 'iso', xray = false, lines = false, pick = false } = {}) {   // xray·lines = 투시·선 보기 지금 상태(2026-11-30 사용자: 투시, 선 뷰도)
  const out = [];
  if (pick) out.push({ k: 'pickEnd', label: '고르기 취소 (Esc)' });   // 고르기 중 = 부품 메뉴 대신(2026-12-01 사용자: 우클릭이 안 될 때가 있음)
  // 'OO에 맞춤'(선택 부품에 맞춤)은 뺌 — 메뉴 항목이 너무 많음(2026-12-02 사용자)
  out.push({ k: 'fitAll', label: '전체 맞춤 (F)' });
  for (const [k, lb, same] of NAV_VIEWS) if (!same.includes(view)) out.push({ k: `view:${k}`, label: `시점: ${lb}` });
  out.push({ k: 'xray', label: xray ? '투시 끄기' : '투시 켜기' }, { k: 'lines', label: lines ? '선 보기 끄기' : '선 보기 켜기' });
  out[0].sep = true;
  return out;
}
// 우클릭 메뉴 한 줄(순수) — 광선 추적 제외 항목(부품·PCB)은 트리와 같은 ⊘ 표시(2026-12-02)
export const ctxItemHtml = (it) => `<button type="button" role="menuitem" data-k="${it.k}" title="${({hide:'화면에서만 숨김 · 계산 유지',eye:'화면 표시만 변경',hideSel:'화면에서만 숨김 · 계산 유지',untrace:'광학 계산 포함 여부 변경',remove:'구성과 계산에서 제거 · Ctrl+Z로 복원'})[it.k] ?? ''}"${it.sep ? ' class="sep"' : ''}>${it.k === 'untrace' || it.k === 'pcbOff' ? '<span class="m3-untr-ic" aria-hidden="true">⊘</span>' : ''}${esc(it.label)}</button>`;
export function showCtxMenu(doc, x, y, items, onPick, host = doc.body) {   // host = 테마 변수를 물려받을 곳
  doc.querySelector('.m3-ctx')?.remove();
  const m = doc.createElement('div'); m.className = 'm3-ctx'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(ctxItemHtml).join('');
  host.appendChild(m);
  const W = doc.defaultView, r = m.getBoundingClientRect();
  m.style.left = `${Math.max(4, Math.min(x, W.innerWidth - r.width - 4))}px`; m.style.top = `${Math.max(4, Math.min(y, W.innerHeight - r.height - 4))}px`;
  const close = () => { m.remove(); doc.removeEventListener('pointerdown', away, true); doc.removeEventListener('keydown', key, true); W.removeEventListener('blur', close); };
  const away = (e) => { if (!m.contains(e.target)) close(); }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { doc.addEventListener('pointerdown', away, true); doc.addEventListener('keydown', key, true); W.addEventListener('blur', close); });
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; close(); onPick(b.dataset.k); });
  m.querySelector('button')?.focus();
}
export function renderFeatureTree(el, M, S, h, lay, leds) {
  let B = BOUND.get(el);
  if (!B) {
    B = { h, html: null }; BOUND.set(el, B);
    const fire = (e) => {
      if (e.target.classList?.contains?.('m3-ren')) return;   // 이름 고치는 중
      const t = e.target.closest?.('[data-tact]'); if (t?.dataset?.tact != null && el.contains(t)) { if (!t.disabled) B.h?.onTreeAct?.(t.dataset.tact); return; }   // ＋ 그룹 · 그룹 해제
      const f = e.target.closest?.('[data-fold]'); if (f?.dataset?.fold != null && el.contains(f)) { e.stopPropagation?.(); B.h?.onFold?.(f.dataset.fold); return; }   // 접기·펼치기
      const y = e.target.closest?.('[data-eye]');   // 눈 단추: 선택하지 않고 보기만 전환
      if (y && el.contains(y)) { e.stopPropagation?.(); B.h?.onEye?.(y.dataset.eye, !!e.shiftKey); return; }
      const n = e.target.closest?.('[data-node]'); if (n && el.contains(n)) B.h?.onNode?.(n.dataset.node, { multi: !!(e.ctrlKey || e.metaKey), range: !!e.shiftKey, order: partOrder() });   // Ctrl = 하나씩 더하기·빼기 · Shift = 범위
    };
    const partOrder = () => [...el.querySelectorAll('[data-node^="part:"]')].map((x) => x.dataset.node);
    el.addEventListener('click', fire);
    // 우클릭 메뉴 — 고르지 않은 노드면 그것만 고른 뒤, 고른 부품 수에 맞는 항목(새 그룹 · 그룹에서 빼기 · 그룹 해제 · 이름 · 보기)
    el.addEventListener('contextmenu', (e) => {
      const n = e.target.closest?.('[data-node]'); if (!n || !el.contains(n)) return;
      const id = n.dataset.node; if (!treeHasCtx(id)) return;
      e.preventDefault();
      B.h?.onCtxSelect?.(id);
      const items = treeCtxItems(B.M, B.S, id, { obsOn: B.h?.obsOn?.() !== false, excluded: n.classList.contains('untr'), closed: n.querySelector('[data-fold]')?.getAttribute('aria-expanded') === 'false' }); if (!items.length) return;
      showCtxMenu(el.ownerDocument, e.clientX, e.clientY, items, (k) => {
        if (k === 'rename') { const lb = [...el.querySelectorAll('[data-node]')].find((x) => x.dataset.node === id)?.querySelector('[data-lbl]'); if (lb) startRename(lb); }
        else if (k === 'eye') B.h?.onEye?.(id, false);
        else if (k === 'eyeOnly') B.h?.onEye?.(id, true);
        else if (k === 'fold') B.h?.onFold?.(id);
        else if (k === 'untrace') B.h?.onUntrace?.(treeCtxItems(B.M, B.S, id).find((x) => x.k === 'untrace'));
        else B.h?.onTreeAct?.(k);
      }, el.closest('#mech3d-wrap') ?? el.ownerDocument.body);
    });
    // 이름 더블클릭 → 그 자리 입력칸(Enter·바깥 클릭 = 저장, Esc = 취소) → h.onRename(id, 새 이름)
    el.addEventListener('dblclick', (e) => {
      const lb = e.target.closest?.('[data-lbl]'), n = lb?.closest('[data-node]'); if (!lb || !n || !el.contains(n)) return;
      e.preventDefault(); startRename(lb);
    });
    function startRename(lb) {
      const n = lb.closest('[data-node]'); B.editing = true;
      const old = lb.textContent, inp = el.ownerDocument.createElement('input');
      inp.className = 'm3-ren'; inp.value = old; inp.setAttribute('aria-label', '이름'); lb.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const end = (save) => { if (done) return; done = true; B.editing = false; const v = inp.value.trim(); B.html = null; if (save && v && v !== old) B.h?.onRename?.(n.dataset.node, v); else B.h?.onRedraw?.(); };
      inp.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') end(true); else if (k.key === 'Escape') end(false); });
      inp.addEventListener('blur', () => end(true));
    }
    el.addEventListener('keydown', (e) => { if ((e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') || !e.target.closest?.('[data-node]')) return; e.preventDefault(); fire(e); });
  }
  B.h = h; B.M = M; B.S = S;
  if (B.editing) return;   // 이름 고치는 중엔 다시 그리지 않음(입력칸 유지)
  const html = treeHtml(M, S, lay, leds);
  if (html === B.html) return;
  B.html = html;
  const ae = el.ownerDocument?.activeElement, keep = ae && el.contains(ae) ? (ae.dataset?.eye != null ? `eye:${ae.dataset.eye}` : ae.dataset?.node) : null;   // 다시 그려도 키보드 초점 유지
  el.innerHTML = html;
  if (keep != null) (keep.startsWith('eye:') ? [...el.querySelectorAll('[data-eye]')].find((n) => `eye:${n.dataset.eye}` === keep) : [...el.querySelectorAll('[data-node]')].find((n) => n.dataset.node === keep))?.focus({ preventScroll: true });
}
