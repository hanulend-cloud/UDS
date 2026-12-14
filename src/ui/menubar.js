// 상단 메뉴 막대(파일·편집·보기·계산·설정·도움말) — 정의 → 드롭다운.
// menus = [{ label, items: [{ id, label, tip?(설명 = 툴팁), key?, enabled?(), checked?(), hidden?() } | '-'] }], run(id) = 항목 실행.
// 클릭으로 열고, 열린 동안 다른 메뉴 제목에 올리면 그 메뉴로 바뀜 · 바깥 클릭·Esc·항목 실행 = 닫힘. 열 때마다 enabled/checked 를 다시 계산
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 보이는 항목만 — 숨긴 항목 때문에 구분선이 겹치거나 처음·끝에 남지 않게(2026-11-24 관리자 항목 숨김). 하위 메뉴(items) 안도 같게, 빈 묶음은 뺌(2026-12-14)
function visible(items) {
  const vis = items.filter((it) => it === '-' || (!it.hidden?.() && (!it.items || visible(it.items).length))).filter((it, k, a) => it !== '-' || (k > 0 && k < a.length - 1 && a[k - 1] !== '-'));
  while (vis.at(-1) === '-') vis.pop();
  return vis;
}
// 항목 → 단추. 하위 메뉴 { label, items, tip? } = 이름 ▸ 위에 마우스·초점이 있으면 옆으로 펼침(CSS .mb-sub)
function itemsHtml(items) {
  return visible(items).map((it) => (it === '-' ? '<div class="mb-sep" role="separator"></div>'
    : it.items ? `<div class="mb-sub"><button type="button" role="menuitem" class="mb-item mb-subhd" aria-haspopup="menu"${it.tip ? ` title="${esc(it.tip)}"` : ''}><span class="mb-chk"></span><span class="mb-lbl">${esc(it.label)}</span><span class="mb-arr" aria-hidden="true">›</span></button><div class="mb-drop mb-subdrop" role="menu">${itemsHtml(it.items)}</div></div>`
    : `<button type="button" role="menuitem" class="mb-item" data-cmd="${esc(it.id)}"${it.tip ? ` title="${esc(it.tip)}"` : ''}${it.enabled && !it.enabled() ? ' disabled' : ''}><span class="mb-chk">${it.checked?.() ? '✓' : ''}</span><span class="mb-lbl">${esc(it.label)}</span>${it.key ? `<span class="mb-key">${esc(it.key)}</span>` : ''}</button>`)).join('');
}
export function menuHtml(menus, open = -1) {
  return menus.map((m, i) => {
    const drop = i !== open ? '' : `<div class="mb-drop" role="menu">${itemsHtml(m.items)}</div>`;
    return `<div class="mb-menu${i === open ? ' open' : ''}"><button type="button" class="mb-top" data-mb="${i}" aria-haspopup="menu" aria-expanded="${i === open}">${esc(m.label)}</button>${drop}</div>`;
  }).join('');
}

export function mountMenubar(el, menus, run) {
  let open = -1;
  const set = (i) => { open = i; el.innerHTML = menuHtml(menus, open); if (open >= 0) el.querySelector('.mb-item:not([disabled])')?.focus({ preventScroll: true }); };
  el.addEventListener('click', (e) => {
    e.stopPropagation();   // 다시 그리면 클릭한 버튼이 문서에서 빠짐 → 문서 쪽 '바깥 클릭' 으로 오인하지 않게
    const top = e.target.closest('.mb-top'), item = e.target.closest('.mb-item');
    if (top) { const i = +top.dataset.mb; set(open === i ? -1 : i); return; }
    if (item && !item.disabled && item.dataset.cmd) { const id = item.dataset.cmd; set(-1); run(id); }   // 하위 메뉴 이름 = 펼치기만
  });
  el.addEventListener('mouseover', (e) => { const top = e.target.closest('.mb-top'); if (top && open >= 0 && +top.dataset.mb !== open) set(+top.dataset.mb); });
  document.addEventListener('click', (e) => { if (open >= 0 && !el.contains(e.target)) set(-1); });
  document.addEventListener('keydown', (e) => {
    if (open < 0) return;
    if (e.key === 'Escape') { set(-1); e.stopPropagation(); return; }
    const items = [...el.querySelectorAll('.mb-item:not([disabled])')].filter((b) => b.offsetParent !== null), k = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(k + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); }
    const ae = document.activeElement, sub = ae?.closest?.('.mb-subdrop');   // 하위 메뉴: → = 안으로, ← = 이름으로
    if (e.key === 'ArrowRight' && ae?.classList?.contains('mb-subhd')) { e.preventDefault(); ae.nextElementSibling?.querySelector('.mb-item:not([disabled])')?.focus(); return; }
    if (e.key === 'ArrowLeft' && sub) { e.preventDefault(); sub.previousElementSibling?.focus(); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); set((open + (e.key === 'ArrowRight' ? 1 : menus.length - 1)) % menus.length); }
  }, true);
  set(-1);
  return { close: () => set(-1) };
}
