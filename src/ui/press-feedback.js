// 버튼 클릭 확인 표시 — 누른 버튼 자리에 파란 테두리를 잠깐 띄움(올림·누름 색은 styles.css '버튼 반응').
// 누르면 패널이 다시 그려져 버튼이 바로 바뀌는 곳이 많아, 버튼이 아니라 그 위에 따로 그림
export const PRESSABLE = 'button, summary, [role="button"], [role="tab"], [role="menuitem"], label:has(> input[type="file"])';
export function pressTarget(t) {
  const b = t?.closest?.(PRESSABLE);
  return !b || b.disabled || b.getAttribute('aria-disabled') === 'true' ? null : b;
}
export function installPressFeedback(doc = document, { radius = (b) => getComputedStyle(b).borderRadius, later = (f) => setTimeout(f, 450) } = {}) {
  let last = null;
  doc.addEventListener('click', (e) => {
    if (!e.isTrusted) return;   // 프로그램이 낸 클릭은 제외
    const b = pressTarget(e.target); if (!b) return;
    const r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
    last?.remove();
    const f = last = doc.createElement('div');
    f.className = 'press-flash'; f.setAttribute('aria-hidden', 'true');
    Object.assign(f.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: radius(b) });
    (b.closest('dialog') || doc.body).appendChild(f);   // 대화 상자는 맨 위 층이라 그 안에 넣어야 보임
    later(() => f.remove());
  }, true);
}
