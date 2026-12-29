// 실제 STP 신규 불러오기. node test/m3-material-step.mjs [flat|bar|ring]
// 링은 저장된 .uds의 STEP 바이트만 꺼내며 프로젝트·기존 소재·광원 설정은 사용하지 않는다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initOpenCascade from 'opencascade.js/dist/node.js';
import { unpackBundle } from '../src/ui/project-bundle.js';
import { readStepParts } from '../src/engine/shape/step-import.js';
import { compactTranslations } from '../src/engine/shape/step-repeat.js';
import { cutStepUnits } from '../src/engine/shape/step-cut.js';
import { readStepPartsFast, mergeFastPieces } from '../src/engine/shape/fast-step-import.js';
import { setMech3dMesh, setLedMesh, initialMech3dSpec } from '../src/engine/mech3d/runtime.js';
import { autoLedGroup, autoStepLeds, faceInfo, findPcbParts } from '../src/engine/mech3d/led-detect.js';
import { syncPcb, userMaterialPart, setPartMaterial, setPartFinish } from '../src/engine/mech3d/materials.js';
import { applyStepRecognition, currentEmitters, resetLedCaches } from '../src/ui/m3/leds.js';
import { autoMaterialPlan, newStepMaterialPlan } from '../src/engine/mech3d/auto-material.js';
import { materialSetup } from '../src/ui/m3/material-setup.js';
import { catalogOf } from '../src/engine/mech3d/housing-led.js';

const read = name => readFileSync(new URL('../examples/' + name, import.meta.url));
async function ringStep() {
  const bundle = await unpackBundle(new Blob([read('monitor-ring-72led/monitor-ring-72led.uds')]));
  const step = bundle.files.find(f => f.role === 'mech').file;
  console.log('monitor-ring-72led.stp', step.size, 'bytes');
  // 앱의 반복 타공판 복제 및 원래 부품 순서 복원. Node에서는 각 조각을 순차로 읽는다.
  const text = await step.text(), repeat = compactTranslations(text);
  if (!repeat) return readStepPartsFast(text);
  const { texts, units } = cutStepUnits(repeat.reduced, 4);
  const t = units.findIndex(u => u.length === 1 && u[0] === repeat.unit);
  assert.ok(t >= 0);
  units[t].push(...repeat.copies.keys());
  const groups = [];
  for (const [i, piece] of texts.entries()) {
    groups.push(await readStepPartsFast(piece, { sorted: false, translations: i === t ? [...repeat.copies.values()] : null }));
  }
  return mergeFastPieces(groups, units);
}

const oc = await initOpenCascade();
const step = name => readStepParts(oc, read(name).toString('utf8'));
// 관측면 선택 입력 = 도면에서 위를 향한 출광면 클릭(0부터 세는 부품·면 번호).
for (const [id, file, count, part, face] of [
  ['flat', 'flat-1row/mech3d-sample.stp', 10, 1, 5],
  ['bar', 'monitor-sidelit-bar/monitor-sidelit-bar.stp', 4, 2, 5],
  ['ring', 'monitor-ring-72led.stp', 72, 2, 1],
]) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  const start = performance.now();
  const meshes = id === 'ring' ? await ringStep() : step(file);
  const rt = setMech3dMesh(file, meshes), M = initialMech3dSpec([]);
  assert.ok(M.parts.every(p => p.material.kind === 'opaque' && !p.reflMaterial));
  const setup = materialSetup(M);
  // 평판은 별도 광원 파일을 불러오기 전이다. 실제 STP만으로 외함과 확산판을 판별한다.
  const tBare = performance.now();
  const bare = id === 'flat' ? newStepMaterialPlan({ rt, mspec: M }) : null;
  const bareMs = performance.now() - tBare;
  const external = id === 'flat' ? step('flat-1row/mech3d-led-sample.stp') : null;
  const g = external ? autoStepLeds(external, meshes) : autoLedGroup(meshes);
  assert.equal(g?.leds.length, count);
  const pcbs = external ? [] : findPcbParts(meshes, g.leds).pcbs;
  if (!external) {
    for (const i of g.leds) M.parts[i].role = 'light';
    M.parts = syncPcb(M.parts, pcbs);
  }
  resetLedCaches();
  setLedMesh('LED', external ?? g.leds.map(i => meshes[i]));
  M.light.kind = 'step';
  M.light.step = { name: 'LED', offset: [0,0,0], rot: [0,0,0], excluded: [], ...(!external && { fromMech: g.leds }) };
  applyStepRecognition(M, {}, M.light.step, { part: external ? g.ref : g.leds.indexOf(g.ref), face: g.face });
  const emitters = currentEmitters(M, null);
  assert.equal(emitters.length, count);
  const startAuto = performance.now();
  const initial = bare ?? newStepMaterialPlan({ rt, mspec: M, emitters });
  const importMs = (bare ? bareMs : performance.now() - startAuto);
  assert.equal(M.observe.faces.length, 0);
  const roles = list => list.map(c => [c.i,c.role]);
  console.log(id, 'on import (before observation)', roles(initial), importMs.toFixed(2), 'ms');
  const plan = (m = M) => autoMaterialPlan({ rt, mspec: m, emitters });
  setup.changed();
  assert.deepEqual(setup.ready(rt, emitters, null, catalogOf), []);
  assert.deepEqual(plan(), []);
  M.observe.faces = [{ part, face }];
  assert.ok(faceInfo(meshes[part], face).n[2] > .99);
  assert.deepEqual(autoMaterialPlan({ rt, mspec: M, emitters: [] }), []);
  setup.changed();
  const load = performance.now(), changes = setup.ready(rt, emitters, null, catalogOf), ms = performance.now() - load;
  console.log(id, meshes.length, 'parts', count, 'LED', pcbs, 'PCB', ((load-start)/1000).toFixed(2), 's setup,', ms.toFixed(2),'ms plan');
  console.log(changes.map(c => [c.i, c.role, c.after.material.resin, c.after.finish.kind, c.after.finish.R].join('/')).join(' '));
  const expected = {
    flat: [[0,'abs-white'],[1,'diffuser']],
    bar: [[0,'abs-white'],[1,'guide'],[2,'diffuser']],
    ring: [[2,'diffuser'],[3,'abs-white'],[13,'abs-white'],[14,'abs-white']],
  };
  assert.deepEqual(roles(changes), expected[id]);
  assert.deepEqual(initial, changes, '도면만으로 추정한 결과가 관측면 지정 후와 같음');
  for (const { role, after } of changes) {
    assert.equal(after.matAuto, true);
    if (role === 'abs-white') {
      assert.equal(after.reflMaterial,'abs-white');
      assert.deepEqual(after.finish, { kind:'whiteDiffuse', R:.82 });
    } else {
      assert.deepEqual(after.finish, { kind:'gloss' });
      if (role === 'guide') assert.deepEqual(after.material, { kind:'clear', resin:'PMMA', T:.92, tRef:2 });
      else assert.deepEqual(after.material, { kind:'milky', resin:'PC', milky:3, dbId:'' });
    }
  }
  const reversed = structuredClone(M), light = reversed.light;
  reversed.light = { kind:'none' };
  const lateLight = materialSetup(reversed);
  reversed.light = light;
  lateLight.changed();
  assert.deepEqual(lateLight.ready(rt, emitters, null, catalogOf), changes);
  const copy = structuredClone(M);
  copy.parts[part] = userMaterialPart(setPartMaterial(copy.parts[part], 'clear'));
  const body = changes.find(c => c.role === 'abs-white').i;
  copy.parts[body] = userMaterialPart(setPartMaterial(copy.parts[body], 'opaque'));
  const before = structuredClone(copy);
  assert.ok(plan(copy).every(c => c.i !== body && c.i !== part));
  assert.deepEqual(copy,before);
  const custom = structuredClone(M);
  custom.parts[part] = setPartFinish(setPartFinish(custom.parts[part], null, { kind:'specular', R:.61 }), 2, { kind:'metal', R:.72 });
  const kept = plan(custom).find(c => c.i === part).after;
  assert.deepEqual(kept.finish,custom.parts[part].finish);
  assert.deepEqual(kept.faceFinish,custom.parts[part].faceFinish);
  for (const c of changes) {
    assert.ok(!c.before.role);
    M.parts[c.i] = c.after;
  }
  assert.equal(M.parts[part].material.kind,'milky');
  assert.equal(M.parts[part].finish.kind,'gloss');
  if (id === 'bar') assert.equal(M.parts[1].material.resin, 'PMMA');
  assert.deepEqual(plan(), []);
  assert.deepEqual(materialSetup(M).ready(rt, emitters, null, catalogOf), []);
  assert.deepEqual(setup.ready(rt, emitters, null, catalogOf), []);
  console.log('PASS', id, 'both orders, materials, surfaces, manual overrides, no repeat');
}
