// 광경로 위 불투명 부품 찾기(2026-12-14 기구설계자 검토 2단계): node test/mech3d-path-opaque.mjs
// LED → 관측 부품 직선이 지나는 '불투명' 부품 + 불투명 관측 부품 = 자동 Milky 3.0 대상. 투명으로 정해진 부품·PCB·사용자가 되돌린 부품은 그대로
import { buildSceneMesh } from '../src/engine/mech3d/runtime.js';
import { defaultPart, setPartMaterial, autoMilkyPart, userMaterialPart } from '../src/engine/mech3d/materials.js';
import { opaqueOnPath } from '../src/engine/mech3d/checks.js';
import { boxMesh, ok, done } from './mech3d-util.mjs';

const mk = (meshes, kinds, extra = {}) => ({ rt: buildSceneMesh('t', meshes), mspec: { parts: kinds.map((k, i) => ({ ...setPartMaterial(defaultPart(i, `p${i}`, 1), k), ...(extra[i] ?? {}) })) } });
const em = [{ pos: [10, 10, 0], axis: [0, 0, 1] }];
// 부품 0 = 커버(관측 부품, z 10~12) · 1 = 도광판(z 4~6, 커버 아래 전체) · 2 = 옆벽(x −3~−1, LED→커버 직선 밖) · 3 = 바닥 PCB(z −1~0)
const cover = boxMesh(0, 0, 10, 20, 20, 2), plate = boxMesh(0, 0, 4, 20, 20, 2), wall = boxMesh(-3, 0, -1, 2, 20, 14), pcb = boxMesh(0, 0, -1, 20, 20, 1);

{ // 모두 불투명(STEP 처음 불러온 상태) = 커버 · 도광판, 옆벽 · PCB 는 아님
  const a = mk([cover, plate, wall, pcb], ['opaque', 'opaque', 'opaque', 'opaque'], { 3: { role: 'pcb' } });
  const r = opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: em, obsParts: new Set([0]) });
  ok(JSON.stringify(r) === '[0,1]', `커버(관측 부품)·도광판만: ${JSON.stringify(r)}`);
}
{ // 투명으로 정해진 도광판은 그대로 · 불투명 커버만
  const a = mk([cover, plate, wall], ['opaque', 'clear', 'opaque']);
  ok(JSON.stringify(opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: em, obsParts: new Set([0]) })) === '[0]', '투명 부품은 대상 아님');
}
{ // 이미 Milky 인 커버 + 불투명 도광판 = 도광판만
  const a = mk([cover, plate], ['milky', 'opaque']);
  ok(JSON.stringify(opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: em, obsParts: new Set([0]) })) === '[1]', 'Milky 커버는 그대로, 불투명 도광판만');
}
{ // 사용자가 불투명으로 되돌린 부품(matKeep) = 다시 바꾸지 않음
  const a = mk([cover, plate], ['opaque', 'opaque'], { 1: { matKeep: true } });
  ok(JSON.stringify(opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: em, obsParts: new Set([0]) })) === '[0]', '되돌린 부품 제외');
}
{ // LED·관측면 없음 = 빈 목록
  const a = mk([cover, plate], ['opaque', 'opaque']);
  ok(opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: [], obsParts: new Set([0]) }).length === 0, 'LED 없음');
  ok(opaqueOnPath({ rt: a.rt, mspec: a.mspec, emitters: em, obsParts: new Set() }).length === 0, '관측면 없음');
}
{ // 자동 Milky 3.0(PC) · 표시 matAuto / 사용자가 고른 소재 = 자동 표시 지움 · 불투명을 고르면 matKeep(다시 자동으로 안 바꿈)
  const a = autoMilkyPart(defaultPart(0, 'p0', 1));
  ok(a.material.kind === 'milky' && a.material.milky === 3 && a.material.resin === 'PC' && a.matAuto === true && !a.matKeep, `자동 Milky 3.0: ${JSON.stringify(a.material)}`);
  const o = userMaterialPart(setPartMaterial(a, 'opaque'));
  ok(o.material.kind === 'opaque' && o.matKeep === true && !('matAuto' in o), '사용자가 불투명으로 되돌림 = matKeep');
  const c = userMaterialPart(setPartMaterial(o, 'clear'));
  ok(c.material.kind === 'clear' && !('matKeep' in c) && !('matAuto' in c), '사용자가 다른 소재 = 표시 없음');
}
done('mech3d-path-opaque');
