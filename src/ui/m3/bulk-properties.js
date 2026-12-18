import { FINISH_KINDS } from '../../engine/mech3d/materials.js';
import { materialGroups, pickOf } from '../../engine/mech3d/material-pick.js';
import { partFinishEdit } from '../../engine/mech3d/housing-led.js';
import { groupMembers } from './feature-tree.js';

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
  const fin = common(p => FINISH_KINDS[p.finish?.kind]?.label ?? '기본');
  const rate = common(p => Number.isFinite(p.finish?.R) ? Math.round(p.finish.R * 1000) / 10 + '%' : '자동');
  el.innerHTML = `<div data-bulk>
    <div class="m3-h">${g ? '그룹 · ' + esc(g.name) : '선택한 부품'} · ${ids.length}개</div>
    <div class="mut">현재 소재 ${esc(mat)} · 표면 ${esc(fin)} · 반사율 ${rate}</div>
    <label class="m3-row">소재<select data-bulk-mat>${option('', '변경 안 함')}${groups.map(g => `<optgroup label="${esc(g.label)}">${g.items.map(x => option(x.id,x.name)).join('')}</optgroup>`).join('')}</select></label>
    <label class="m3-row">표면<select data-bulk-fin>${option('', '변경 안 함')}${Object.entries(FINISH_KINDS).map(([k,s]) => option(k,s.label)).join('')}</select></label>
    <label class="m3-row">반사율<input data-bulk-r type="number" min="0" max="100" step="any" placeholder="유지"> %</label>
    <div class="mut">소재를 바꾸면 해당 소재의 기본 표면이 적용될 수 있습니다. 표면 종류를 바꾸면 해당 종류의 기본 반사율을 사용합니다.</div>
    <div class="warn" role="status"></div>
    <button type="button" class="primary" disabled>${ids.length}개 부품에 적용</button>
    <details><summary>대상 부품 ${ids.length}개</summary><div class="m3-grp-list">${ids.map(i => `<div>${i+1}. ${esc(M.parts[i].name)}</div>`).join('')}</div></details>
  </div>`;
  const box = el.querySelector('[data-bulk]');
  box.bulkKey = key;
  const matSelect = box.querySelector('[data-bulk-mat]'), finSelect = box.querySelector('[data-bulk-fin]');
  const r = box.querySelector('input'), btn = box.querySelector('button'), note = box.querySelector('.warn');
  const preview = () => {
    const patch = { material: matSelect.value, finish: finSelect.value, percent: r.value === '' ? null : r.valueAsNumber };
    const plan = bulkPlan(parts, patch, h.chooseMaterial, ui.catalog);
    btn.disabled = !r.validity.valid || !!plan.error || (!patch.material && !patch.finish && patch.percent == null);
    note.textContent = !r.validity.valid ? '반사율은 0~100%로 입력하세요.' : plan.error || [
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
