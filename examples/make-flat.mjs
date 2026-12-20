// 평판 1열·2열 예제 STEP 만들기(2026-11-07) — 하우징 120×20×12(벽 2 mm) + 덮개 확산판 116×16×2. LED STEP = PCB 116×12×0.5 + LED 10개씩(x = 7.8 + 11.6·i)
// 1열 = y 10, 2열 = y 7·13. 도광 바는 없음(2026-12-20 사용자: 직하형 평판이라 필요 없음). 바가 있던 1열 원본은 LightTools 비교용으로 flat-1row/lighttools/flat-1row-lt.uds 에 보존.
// 직접 실행: node examples/make-flat.mjs → 이어서 node examples/make-uds.mjs flat-1row · flat-2row
import { box, translate, shapesToStepText, fuseAll } from '../src/export/oc-build.js';
const { default: init } = await import('opencascade.js/dist/node.js');
const { writeFileSync } = await import('node:fs');
const oc = await init();
const X = Array.from({ length: 10 }, (_, i) => 7.8 + i * 11.6);
const led = (x, yc) => fuseAll(oc, [translate(oc, box(oc, 3, 2, 0.7), x - 1.5, yc - 1, 2.5), translate(oc, box(oc, 1, 1, 0.3), x - 0.5, yc - 0.5, 3.2)]);
for (const [dir, sfx, rows] of [['flat-1row', '', [10]], ['flat-2row', '-2row', [7, 13]]]) {
  const cut = new oc.BRepAlgoAPI_Cut_3(box(oc, 120, 20, 12), translate(oc, box(oc, 116, 16, 12), 2, 2, 2), new oc.Message_ProgressRange_1());
  const cover = translate(oc, box(oc, 116, 16, 2), 2, 2, 10), pcb = translate(oc, box(oc, 116, 12, 0.5), 2, 4, 2);
  writeFileSync(new URL(`./${dir}/mech3d-sample${sfx}.stp`, import.meta.url), shapesToStepText(oc, [cut.Shape(), cover]));
  writeFileSync(new URL(`./${dir}/mech3d-led-sample${sfx}.stp`, import.meta.url), shapesToStepText(oc, [pcb, ...rows.flatMap((y) => X.map((x) => led(x, y)))]));
}
console.log('wrote examples/flat-1row · flat-2row *.stp');
