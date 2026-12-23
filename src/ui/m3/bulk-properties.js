import { surfaceKinds, FINISH_KINDS, partNames } from '../../engine/mech3d/materials.js';
import { materialGroups, pickOf } from '../../engine/mech3d/material-pick.js';
import { partFinishEdit } from '../../engine/mech3d/housing-led.js';
import { fmtMilky } from '../../engine/mech3d/tally.js';
import { groupMembers, matchingParts } from './feature-tree.js';

function surfaceText(p) {
  const f = p?.finish;
  return f ? surfaceKinds(p)[f.kind].label + (f.R == null ? '' : ' ' + +(f.R * 100).toFixed(1) + '%') : '';
}
function purposeOptions(groups) {
  const ids = new Set(groups.flatMap(g => g.items.map(e => e.id)));
  return '<optgroup label="용도별 추천 · 실제 사양 확인">' + [['milky','확산판 · Milky'], ['clear:PMMA','도광판 · PMMA'],
    ['opaque:pc-hr','반사판 · 고반사 백색 PC'], ['opaque:abs-white','하우징 · 백색 ABS'], ['opaque:abs-black','차광판 · 흑색 ABS']].filter(([id]) => ids.has(id))
    .map(([id,label]) => option(id,label)).join('') + '</optgroup>';
}

export function bulkIds(M, S) {
  const node = S.node ?? '';
  const group = node.startsWith('group:') && node !== 'group:_light';
  const ids = group ? groupMembers(M, node.slice(6)) : node.startsWith('part:')
    ? (S.multi ?? []).filter(k => /^part:\d+$/.test(k)).map(k => +k.slice(5)) : [];
  const valid = [...new Set(ids)].filter(i => M.parts[i] && M.parts[i].role !== 'light');
  return group || valid.length > 1 ? valid : [];
}

// 전체 적용 전에 모든 대상의 변경 가능 여부를 검사한다.
export function bulkPlan(parts, { material, finish, percent }, choose, catalog) {
  const hasR = percent != null;
  if (hasR && (!Number.isFinite(percent) || percent < 0 || percent > 100)) return { error: '반사율은 0~100%로 입력하세요.' };
  let reset = 0, clamped = 0;
  const next = [];
  for (const part of parts) {
    let p = material ? choose(part, material) : part;
    if (p.material.kind !== part.material.kind) reset++;
    if (finish || hasR) {
      const kind = finish || p.finish?.kind, spec = FINISH_KINDS[kind];
      if (!spec || (hasR && !spec.hasR)) return { error: '반사율을 직접 지정할 수 없는 부품이 있습니다. 표면 종류를 먼저 선택하세요.' };
      const R = hasR ? percent / 100 : kind === p.finish?.kind ? p.finish.R ?? spec.R : spec.R;
      const r = partFinishEdit(p, null, spec.hasR ? { kind, R } : { kind }, catalog);
      p = r.part;
      if (r.clamped) clamped++;
    }
    next.push(p);
  }
  return { next, reset, clamped };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const option = (id, text) => `<option value="${esc(id)}">${esc(text)}</option>`;

const filters = {
  auto: ['확인 필요', '빛이 지나는 부품인데 소재가 정해지지 않아 PC Milky 3.00으로 가정해 계산합니다. 실제 쓸 소재인지 확인하세요.'],
  unset: ['미지정 소재', '소재를 지정하지 않아 불투명으로 계산하는 부품입니다. LED와 PCB는 제외됩니다.'],
};

export function renderPartMaterials(el, M, S, ui, h) {
  const lists = Object.fromEntries(Object.keys(filters).map(k => [k, matchingParts(M, S, k).map(x => +x.slice(5))]));
  const mode = S.partsTab ?? (lists.auto.length ? 'auto' : 'unset');
  const ids = lists[mode], auto = mode === 'auto', names = partNames(M.parts);
  const groups = materialGroups({ milky: ui.dbList, clear: ui.clearList, refl: ui.catalog }, { all: true });
  const key = JSON.stringify([mode, lists, ids.map(i => [names[i], M.parts[i].material, M.parts[i].finish]), groups]);
  if (el.querySelector('[data-part-materials]')?.panelKey === key) return;
  const tabs = Object.entries(filters).map(([k, [name, tip]]) =>
    `<button type="button" role="tab" aria-selected="${mode === k}" data-material-tab="${k}" title="${tip}">${name} ${lists[k].length}</button>`).join('');
  const rows = ids.map(i => {
    const m = M.parts[i].material;
    const value = auto ? `가정값 ${esc(m.resin)} Milky ${fmtMilky(m.milky)}` : '불투명';
    return `<label><input type="checkbox" value="${i}" ${ids.length === 1 ? 'checked' : ''}><span title="${esc(names[i])}">${esc(names[i])}</span><small>${value}</small></label>`;
  }).join('');
  const choices = groups.map(g => `<optgroup label="${esc(g.label.split(' — ')[0])}">${g.items.filter(x => x.id !== 'opaque').map(x => option(x.id, x.name)).join('')}</optgroup>`).join('');
  el.innerHTML = `<div class="m3-h">속성 · 부품</div><div class="m3-tabs parts-tabs" role="tablist" aria-label="소재 지정 상태">${tabs}</div>
    <div class="m3-edit" data-part-materials role="tabpanel">
      ${!ids.length ? `<div class="mut">${auto ? '소재 확인이 필요한 부품이 없습니다.' : '소재 미지정 부품이 없습니다.'}</div>` : `
      <div class="mut">${auto ? '실제 쓸 소재를 고르세요. 가정값이 맞으면 [이 소재가 맞음]' : '실제 사용할 소재를 지정하세요.'}</div>
      <label class="parts-all"><input type="checkbox" data-check-all>전체 선택 <small></small></label>
      <div class="parts-list">${rows}</div>
      <label class="parts-choice">소재<select aria-label="적용할 소재">${option('', '소재 선택')}${auto ? option('confirm', '이 소재가 맞음') : ''}${purposeOptions(groups)}${choices}</select></label>
      <div role="status" class="warn"></div>
      <button type="button" class="primary" disabled>적용</button>`}
    </div>`;
  el.scrollTop = 0;
  const box = el.querySelector('[data-part-materials]');
  box.panelKey = key;
  el.querySelectorAll('[data-material-tab]').forEach(b => {
    b.onclick = () => { if (mode !== b.dataset.materialTab) h.onPartsTab(b.dataset.materialTab); };
  });
  if (!ids.length) return;
  const checks = [...box.querySelectorAll('.parts-list input')], all = box.querySelector('[data-check-all]');
  const select = box.querySelector('select'), btn = box.querySelector('button');
  function preview() {
    const picked = checks.filter(c => c.checked).map(c => +c.value);
    const n = picked.length, confirmAuto = select.value === 'confirm';
    all.checked = n === ids.length;
    all.indeterminate = n > 0 && n < ids.length;
    box.querySelector('.parts-all small').textContent = `${n} / ${ids.length}개`;
    const patch = confirmAuto ? { confirmAuto } : { material: select.value };
    const plan = bulkPlan(picked.map(i => M.parts[i]), patch, h.chooseMaterial, ui.catalog);
    box.querySelector('.warn').textContent = (patch.material && n ? '기본 표면 · ' + surfaceText(plan.next?.[0]) + ' ' : '') + (plan.reset ? `소재 종류가 바뀌는 ${plan.reset}개의 개별 면 설정이 초기화됩니다.` : '');
    btn.textContent = n ? `${n}개 부품 ${confirmAuto ? '소재 확정' : '적용'}` : '부품을 선택하세요';
    btn.disabled = !n || !select.value;
    return { picked, patch };
  }
  box.onchange = e => {
    if (e.target === all) checks.forEach(c => { c.checked = all.checked; });
    preview();
  };
  btn.onclick = () => {
    const { picked, patch } = preview();
    if (!btn.disabled) h.onBulk(picked, patch);
  };
  preview();
}

export function renderBulk(el, M, S, ids, ui, h) {
  const parts = ids.map(i => M.parts[i]), g = M.groups?.find(x => 'group:' + x.id === S.node);
  const groups = materialGroups({ milky: ui.dbList, clear: ui.clearList, refl: ui.catalog }, { all: true });
  const labels = new Map(groups.flatMap(g => g.items.map(x => [x.id, x.name])));
  const common = fn => {
    const v = parts.map(fn);
    return v.every(x => x === v[0]) ? v[0] : '혼합';
  };
  const key = JSON.stringify([S.node, ids, g?.name, parts.map(p => [p.name, p.material, p.finish, p.reflMaterial, p.coating]), groups]);
  if (el.querySelector('[data-bulk]')?.bulkKey === key) return;
  const mat = common(p => labels.get(pickOf(p)) ?? '미지정');
  const fin = common(p => surfaceKinds(p)[p.finish?.kind]?.label ?? '기본');
  const rate = common(p => Number.isFinite(p.finish?.R) ? Math.round(p.finish.R * 1000) / 10 + '%' : '자동');
  el.innerHTML = `<div data-bulk>
    <div class="m3-h">${g ? '그룹 · ' + esc(g.name) : '선택한 부품'} · ${ids.length}개</div>
    <div class="mut">현재 소재 ${esc(mat)} · 표면 ${esc(fin)} · 반사율 ${rate}</div>
    <label class="m3-row">소재<select data-bulk-mat>${option('', '변경 안 함')}${purposeOptions(groups)}${groups.map(g => `<optgroup label="${esc(g.label)}">${g.items.map(x => option(x.id,x.name)).join('')}</optgroup>`).join('')}</select></label>
    <label class="m3-row">표면<select data-bulk-fin>${option('', '변경 안 함')}${Object.entries(FINISH_KINDS).map(([k,s]) => option(k,s.label)).join('')}</select></label>
    <label class="m3-row">반사율<input data-bulk-r type="number" min="0" max="100" step="any" placeholder="유지"> %</label>
    <div class="mut">소재 선택 시 표면과 반사율이 자동 설정됩니다. 직접 지정한 값이 우선합니다.</div>
    <div class="warn" role="status"></div>
    <button type="button" class="primary" disabled>${ids.length}개 부품에 적용</button>
    <details><summary>대상 부품 ${ids.length}개</summary><div class="m3-grp-list">${ids.map(i => `<div>${i+1}. ${esc(M.parts[i].name)}</div>`).join('')}</div></details>
  </div>`;
  const box = el.querySelector('[data-bulk]');
  box.bulkKey = key;
  const matSelect = box.querySelector('[data-bulk-mat]'), finSelect = box.querySelector('[data-bulk-fin]');
  const r = box.querySelector('input'), btn = box.querySelector('button'), note = box.querySelector('.warn');
  const preview = () => {
    finSelect.options[0].textContent = matSelect.value ? '소재에 맞춤' : '변경 안 함';
    const patch = { material: matSelect.value, finish: finSelect.value, percent: r.value === '' ? null : r.valueAsNumber };
    const plan = bulkPlan(parts, patch, h.chooseMaterial, ui.catalog);
    btn.disabled = !r.validity.valid || !!plan.error || (!patch.material && !patch.finish && patch.percent == null);
    note.textContent = !r.validity.valid ? '반사율은 0~100%로 입력하세요.' : plan.error || [
      patch.material ? '적용 표면 · ' + [...new Set(plan.next.map(surfaceText))].join(', ') : '',
      plan.reset ? `소재 종류가 바뀌는 ${plan.reset}개는 개별 면 설정이 초기화됩니다.` : '',
      plan.clamped ? `${plan.clamped}개는 허용 반사율 상한으로 조정됩니다.` : '',
    ].join(' ');
    return patch;
  };
  box.oninput = box.onchange = preview;
  btn.onclick = () => {
    const patch = preview();
    if (btn.disabled) return;
    box.bulkKey = null;
    h.onBulk(ids, patch);
  };
}
