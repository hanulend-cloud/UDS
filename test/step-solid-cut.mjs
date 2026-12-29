// node test/step-solid-cut.mjs — 한 제품으로 내보낸 독립 솔리드의 분할 및 원본 대조
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initOpenCascade from 'opencascade.js/dist/node.js';
import { cutSolidStep, stepEntities } from '../src/engine/shape/step-cut.js';
import { readStepParts } from '../src/engine/shape/step-import.js';

// 기존 평판 예제의 세 제품을 한 제품의 표현으로 합친다. 순서는 의도적으로 개체 번호와 다르게 둔다.
const original = readFileSync(new URL('./fixtures/mech3d-sample.stp', import.meta.url), 'utf8');
const { head, ents, tail } = stepEntities(original);
for (const [id, s] of ents) {
  if (id > 10 && / = (SHAPE_DEFINITION_REPRESENTATION|ADVANCED_BREP_SHAPE_REPRESENTATION)\(/.test(s)) ents.delete(id);
}
ents.set(10, "#10 = ADVANCED_BREP_SHAPE_REPRESENTATION('text;#99999',(#1017,#15,#673),#659);");
const direct = [head, ...ents.values(), tail].join('\n');
const linked = direct.replace('(#4,#10);', `(#4,#2001);
#2001=SHAPE_REPRESENTATION('model',(#11),#659);
#2002=SHAPE_REPRESENTATION_RELATIONSHIP('','',#2001,#10);`);

assert.equal(cutSolidStep(original, 3), null);
assert.equal(cutSolidStep(linked, 1), null);
assert.equal(cutSolidStep(linked.replace('#2001,#10', '#2001,#11'), 2), null);
assert.equal(cutSolidStep(linked.replace('#1017,#15,#673', '#1017,#15,#11'), 2), null);
assert.equal(cutSolidStep(direct.replace('#674);', '#16);'), 2), null, '공유 셸');
assert.equal(cutSolidStep(direct.replace('#674);', '#99999);'), 2), null, '없는 참조');
assert.equal(cutSolidStep(direct.replace('DATA;', "DATA;\n#4000=MAPPED_ITEM('',#11,#10);"), 3), null);
console.log('분할 제외 조건 통과');
const oc = await initOpenCascade();
for (const text of [direct, linked]) {
  const ref = readStepParts(oc, text);
  assert.equal(ref.length, 3);
  for (const n of [2, 3]) {
    const pieces = cutSolidStep(text, n);
    assert.equal(pieces.length, n);
    const combined = pieces.flatMap(piece => {
      const keys = [];
      const parts = readStepParts(oc, piece.text, {
        profile: { big: false, preview: n === 3 },
        onOrder(order) {
          for (const { sv, k } of order) keys.push({ sv, index: piece.indices[k], faces: piece.faces[k] });
        },
        onCoarse(rough) {
          assert.deepEqual(rough.map(p => p.faceCount), keys.map(k => k.faces));
          structuredClone(rough, { transfer: rough.flatMap(p => [p.positions.buffer, p.triangles.buffer, p.faceIds.buffer]) });
        },
      });
      return parts.map((part, i) => {
        assert.equal(part.faceCount, keys[i].faces);
        return { part, ...keys[i] };
      });
    }).sort((a, b) => b.sv - a.sv || a.index - b.index);
    assert.deepEqual(combined.map(x => x.part), ref);
  }
}
console.log('직접 연결·간접 연결 모두 원본과 부피·좌표·삼각형·면 번호 일치');
