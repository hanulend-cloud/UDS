// 광경로 위 불투명 부품 찾기(2026-12-14 기구설계자 검토 2단계): node test/mech3d-path-opaque.mjs
// LED → 관측 부품 직선이 지나는 '불투명' 부품 + 불투명 관측 부품 = 자동 Milky 3.0 대상. 투명으로 정해진 부품·PCB·사용자가 되돌린 부품은 그대로
import { buildSceneMesh } from '../src/engine/mech3d/runtime.js';
import { autoMaterialPlan, newStepMaterialPlan } from '../src/engine/mech3d/auto-material.js';
import { materialSetup } from '../src/ui/m3/material-setup.js';
import { catalogOf, partFinishEdit } from '../src/engine/mech3d/housing-led.js';
import { defaultPart, setPartMaterial, autoMilkyPart, userMaterialPart, restoreAutoPart } from '../src/engine/mech3d/materials.js';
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

// 자동 지정은 예제 이름이나 저장값에 의존하지 않는다.
{
  const a = mk([cover, plate, wall, pcb], ['opaque','opaque','opaque','opaque'], {
    1: { name: '도광판' }, 2: { name: '차광판' }, 3: { name: '반사판' },
  });
  a.mspec.light = { kind: 'step', step: { name: 'L', leds: [0] } };
  a.mspec.observe = { faces: [{ part: 0, face: 1 }] };
  const opts = { ...a, emitters: em };
  const plan = () => autoMaterialPlan(opts);
  const byId = new Map(plan().map(c => [c.i, c.after]));
  ok(byId.get(0)?.material.kind === 'milky' && byId.get(1)?.material.resin === 'PMMA', '덮개와 도광체는 별도 소재');
  ok(byId.get(2)?.reflMaterial === 'abs-black' && byId.get(2)?.finish.R === .05, '차광판은 흑색 ABS');
  ok(byId.get(3)?.reflMaterial === 'pc-hr' && byId.get(3)?.finish.R === .95, '반사판은 고반사 백색 PC');
  for (const [i, p] of byId) {
    const original = restoreAutoPart(JSON.parse(JSON.stringify(p)));
    ok(original?.material.kind === 'opaque' && !original.reflMaterial && original.finish.R === .85, '자동 지정 전 상태 복원 ' + i);
    ok(!restoreAutoPart(userMaterialPart(p)), '직접 확정은 되돌리지 않음 ' + i);
  }
  const saved = materialSetup(a.mspec);
  a.mspec.observe.quality = 'high';
  saved.changed();
  ok(!saved.ready(a.rt, em, null, catalogOf).length, '저장 파일 열기와 화질 변경은 자동 지정 안 함');
  a.mspec.parts[0] = partFinishEdit(a.mspec.parts[0], null, { kind:'whiteDiffuse', R:.85 }).part;
  const explicit = plan().find(c => c.i === 0).after;
  ok(explicit.finish.R === .85 && explicit.finishKeep, '기본값과 같은 수동 반사율 유지');
  a.mspec.parts[0] = { ...a.mspec.parts[0], reflMaterial: 'pc-white' };
  a.mspec.parts[1] = { ...a.mspec.parts[1], matKeep:true };
  a.mspec.parts[2] = { ...a.mspec.parts[2], untrace:true };
  a.mspec.parts[3] = { ...a.mspec.parts[3], role:'pcb' };
  ok(!plan().length, '반사 소재·직접 지정·계산 제외·PCB 보호');
}

// 미지정 두 판만으로는 출광 방향을 정할 수 없다. 모두 보류하고 사용자가 지정하면 다시 판단한다.
{
  const a = mk([cover, plate], ['opaque','opaque']);
  a.mspec.observe = { faces: [] };
  ok(!newStepMaterialPlan(a).length, '열린 두 판을 하우징과 확산판으로 오인하지 않음');
  const both = [{ pos:[10,10,8], axis:[0,0,1] }, { pos:[10,10,8], axis:[0,0,-1] }];
  ok(!newStepMaterialPlan({ ...a, emitters:both }).length, '양방향 출광 구조는 관측면을 기다림');
  const c = mk([cover], ['opaque']);
  c.mspec.observe = { faces: [] };
  const input = { ...c, emitters:em };
  const assumed = newStepMaterialPlan(input);
  ok(assumed.length === 1 && !c.mspec.observe.faces.length && !c.mspec.parts[0].matAuto, '처음 읽을 때 관측면·도면 원본 유지');
  c.mspec.parts[0] = userMaterialPart(setPartMaterial(c.mspec.parts[0],'clear'));
  ok(!newStepMaterialPlan(input).length, '메시가 완성되기 전에 직접 지정한 소재는 그대로');
  c.mspec.parts[0] = defaultPart(0,'부품 1',1);
  c.mspec.parts[0].faceFinish[2] = { kind:'black', R:.04 };
  const q = newStepMaterialPlan(input)[0]?.after;
  ok(q?.finish.kind === 'gloss' && q.faceFinish[2].R === .04, '도면 초기 판정에서도 직접 지정한 면의 반사율 유지');
}
done('mech3d-path-opaque');
