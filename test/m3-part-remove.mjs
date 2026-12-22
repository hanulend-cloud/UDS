// 부품 삭제(2026-12-22 사용자: 불러온 도면에서 부품 삭제): node test/m3-part-remove.mjs
// 번호는 그대로 두고 removed 표시 — 장면에서는 형상이 빠지고(빈 메시), 목록·소재 목록에서 숨김. 되살리기 = 표시만 지움
import { treeNodes, treeCtxItems, matchingParts } from '../src/ui/m3/feature-tree.js';
import { removeParts, restoreParts, removedParts } from '../src/engine/mech3d/part-remove.js';
import { setMech3dMesh, applyPartMods, getMech3d } from '../src/engine/mech3d/runtime.js';
import { defaultLight, defaultObserve, defaultChecks } from '../src/engine/mech3d/defs.js';
import { defaultPart, setPartMaterial } from '../src/engine/mech3d/materials.js';
import { boxMesh, ok, done } from './mech3d-util.mjs';

const M = {
  name: 't', contacts: [{ a: 0, b: 1, mode: 'contact' }, { a: 1, b: 2, mode: 'contact' }], checks: defaultChecks(),
  parts: [setPartMaterial(defaultPart(0, '커버', 1), 'milky'), defaultPart(1, '나사', 1), defaultPart(2, '하우징', 1)],
  groups: [{ id: 'g1', name: '묶음', parts: [1, 2] }],
  light: { ...defaultLight(), kind: 'manual' }, observe: { ...defaultObserve(), faces: [{ part: 0, face: 1 }, { part: 1, face: 3 }] },
};
{ const r = removeParts(M, [1]), R = r.M;
  ok(R.parts.length === 3 && R.parts[1].removed === true && !M.parts[1].removed, '번호 그대로 · 삭제 표시 · 원본은 안 바뀜');
  ok(R.observe.faces.length === 1 && R.observe.faces[0].part === 0 && r.obsFaces === 1, `그 부품의 관측면은 뺌 (${r.obsFaces}개)`);
  ok(R.groups[0].parts.join() === '2' && R.contacts.every((c) => c.a !== 1 && c.b !== 1), '그룹·접촉면에서도 뺌');
  ok(removedParts(R).join() === '1', '삭제한 부품 목록');
  const N = treeNodes(R, { node: null, line: null, fold: { light: false } });
  ok(!N.some((n) => n.id === 'part:1') && N.find((n) => n.id === 'parts').badge === '2', `목록에서 숨김 · 부품 수 2 (${N.find((n) => n.id === 'parts').badge})`);
  ok(!matchingParts(R, {}, 'unset').includes('part:1'), '소재 미지정 목록에서도 뺌');
  const c = treeCtxItems(R, { node: 'parts' }, 'parts');
  ok(c.some((x) => x.k === 'restore' && /삭제한 부품 되살리기 \(1개\)/.test(x.label)), '부품 묶음 우클릭 = 되살리기');
  const B = restoreParts(R).M;
  ok(!B.parts[1].removed && removedParts(B).length === 0, '되살리기 = 표시만 지움'); }
{ const c = treeCtxItems(M, { node: 'part:2' }, 'part:2');
  ok(c.some((x) => x.k === 'remove' && x.label === '부품 삭제'), '부품 우클릭 = 부품 삭제');
  const cm = treeCtxItems(M, { node: 'part:1', multi: ['part:1', 'part:2'] }, 'part:1');
  ok(cm.some((x) => x.k === 'remove' && x.label === '선택한 부품 2개 삭제'), '여러 개 = 선택한 부품 N개 삭제');
  ok(!treeCtxItems(M, { node: 'parts' }, 'parts').some((x) => x.k === 'restore'), '삭제한 부품 없으면 되살리기 없음'); }
{ // 장면: 삭제한 부품 = 빈 메시(빛·간섭·선택에서 빠짐), 되살리면 원래 형상
  setMech3dMesh('t', [boxMesh(0, 0, 0, 10, 10, 2), boxMesh(0, 0, 2, 10, 10, 4)]);
  applyPartMods([{}, { removed: true }]);
  ok(getMech3d().parts[1].triangles.length === 0 && getMech3d().parts[0].triangles.length > 0 && getMech3d().parts.length === 2, '삭제 = 빈 메시(번호 유지)');
  applyPartMods([{}, {}]);
  ok(getMech3d().parts[1].triangles.length > 0, '되살리면 원래 형상'); }
done();
