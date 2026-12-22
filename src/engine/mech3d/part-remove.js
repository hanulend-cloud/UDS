// 부품 삭제(순수, 2026-12-22 사용자: 불러온 도면에서 부품 삭제) — 번호는 그대로 두고 removed 표시.
// 저장 파일(.uds)은 STEP 을 다시 읽어 부품 번호로 설정을 붙이므로 번호를 당기면 다른 부품에 설정이 붙음 → 표시만 함.
// 장면에서는 형상이 빠지고(runtime.applyPartMods = 빈 메시) 목록·소재 목록에서 숨김. 그 부품의 관측면·그룹·접촉면 기록도 뺌
export const isRemoved = (p) => !!p?.removed;
export const removedParts = (M) => (M?.parts ?? []).flatMap((p, i) => (isRemoved(p) ? [i] : []));
// 반환 { M: 새 설정, obsFaces: 뺀 관측면 수 }
export function removeParts(M, ids) {
  const del = new Set(ids.filter((i) => Number.isInteger(i) && i >= 0 && i < (M.parts?.length ?? 0)));
  const parts = M.parts.map((p, i) => (del.has(i) ? { ...p, removed: true } : p));
  const faces = (M.observe?.faces ?? []).filter((f) => !del.has(f.part));
  const groups = (M.groups ?? []).map((g) => ({ ...g, parts: g.parts.filter((k) => !del.has(k)) })).filter((g) => g.auto || g.parts.length);
  const contacts = (M.contacts ?? []).filter((c) => !del.has(c.a) && !del.has(c.b));
  const obsFaces = (M.observe?.faces?.length ?? 0) - faces.length;
  return { M: { ...M, parts, groups, contacts, observe: { ...M.observe, faces } }, obsFaces };
}
// 되살리기 — ids 없으면 모두. 관측면·그룹은 다시 넣지 않음(사용자가 다시 지정)
export function restoreParts(M, ids = null) {
  const on = ids ? new Set(ids) : null;
  return { M: { ...M, parts: M.parts.map((p, i) => (isRemoved(p) && (!on || on.has(i)) ? (({ removed: _r, ...q }) => q)(p) : p)) } };
}
