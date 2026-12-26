// 2026-12-25 기구설계자 검토 1~4 수정: node test/m3-review-1225.mjs
import { readFileSync } from 'node:fs';
import { buildSceneMesh } from '../src/engine/mech3d/runtime.js';
import { defaultPart, setPartMaterial, setPartFinish, autoMilkyPart, restoreAutoPart, userMaterialPart, setPartMaterialParam } from '../src/engine/mech3d/materials.js';
import { autoMilkyPlan } from '../src/engine/mech3d/checks.js';
import { physicsKey } from '../src/ui/m3/store.js';
import { stampMatFirst } from '../src/ui/m3/cad-change.js';
import { gridUndo, restoreGrid, resultViewHtml, adToFile, adFromFile } from '../src/ui/m3/autodesign-panel.js';
import { boxMesh, ok, done } from './mech3d-util.mjs';

const J = JSON.stringify;
{ // 1) 자동 Milky 를 원래 소재·면 처리로 되돌림 — 자동으로 넣은 값 그대로일 때만
  const p0 = setPartFinish(setPartFinish(setPartMaterial(defaultPart(0, 'housing', 6), 'opaque'), null, { kind: 'white', R: 0.85 }), 2, { kind: 'gloss', R: 0.9 });
  const a = autoMilkyPart(p0);
  ok(a.matAuto && a.material.kind === 'milky', '자동 Milky');
  ok(J(restoreAutoPart(a)) === J(p0), '원래 소재·면 처리(면별 포함)로');
  const [f] = stampMatFirst([autoMilkyPart(p0)]);
  ok(!restoreAutoPart(f).matFirst, '자동 값이 처음 지정한 소재로 남지 않음(CAD 변경표에 가짜 변경 없음)');
  ok(J(restoreAutoPart(JSON.parse(J(a)))) === J(p0), '파일로 저장했다 열어도 되돌림');
  ok(restoreAutoPart(setPartMaterialParam(a, 'milky', 5)) === null, 'Milky 를 고친 부품은 안 건드림');
  ok(restoreAutoPart(setPartFinish(a, 1, { kind: 'white', R: 0.8 })) === null, '면 처리를 고친 부품은 안 건드림');
  const u = userMaterialPart(a);
  ok(restoreAutoPart(u) === null && !('matOrig' in u), '확정한 소재는 안 건드림');
  const { matOrig, ...old } = a;
  ok(matOrig && restoreAutoPart(old) === null, '원래 값 기록이 없는 옛 파일은 그대로');
  ok(physicsKey({ parts: [a] }) === physicsKey({ parts: [old] }), '기록은 계산과 무관(저장된 결과 유지)');
}
{ // 1) 관측면을 옆벽 → 커버로 고쳤을 때
  const rt = buildSceneMesh('t', [boxMesh(0, 0, 10, 20, 20, 2), boxMesh(0, 0, 4, 20, 20, 2), boxMesh(-3, 0, -1, 2, 20, 14)]);
  const base = [0, 1, 2].map((i) => setPartMaterial(defaultPart(i, `p${i}`, 1), 'opaque')), em = [{ pos: [10, 10, 0], axis: [0, 0, 1] }];
  const plan = (parts, obs, e = em) => autoMilkyPlan({ rt, mspec: { parts }, emitters: e, obsParts: new Set(obs) });
  const wrong = [base[0], base[1], autoMilkyPart(base[2])];
  ok(J(plan(wrong, [0])) === J({ set: [0, 1], back: [2] }), `옆벽은 되돌리고 커버·도광판만 Milky: ${J(plan(wrong, [0]))}`);
  const right = [autoMilkyPart(base[0]), autoMilkyPart(base[1]), base[2]];
  ok(J(plan(right, [0])) === J({ set: [], back: [] }), '길 위의 자동 부품은 그대로');
  ok(J(plan(wrong, [0, 2])) === J({ set: [0, 1], back: [] }), '둘 다 관측면이면 되돌리지 않음');
  ok(J(plan(wrong, [])) === J({ set: [], back: [] }) && J(plan(wrong, [0], [])) === J({ set: [], back: [] }), '관측면·LED 가 없으면 판단 안 함');
  ok(J(plan([base[0], base[1], { ...wrong[2], role: 'pcb' }], [0]).back) === '[]', 'PCB 로 바꾼 부품은 안 건드림');
}
{ // 2) 되돌리기 = 화질도 적용 전으로
  const fine = { quality: 'high', cellS: null, cellW: null };
  const o = { quality: 'low', faces: [1] }, prev = gridUndo(o, fine);
  Object.assign(o, fine); ok(restoreGrid(o, prev, fine) && o.quality === 'low' && o.faces.length === 1, '저화질로 돌아감');
  ok(gridUndo({ quality: 'high' }, fine) === null, '이미 고화질이면 되돌릴 것 없음');
  const o2 = { quality: 'mid', cellS: null, cellW: null };
  ok(!restoreGrid(o2, prev, fine) && o2.quality === 'mid', '적용 뒤 사용자가 화질을 바꿨으면 그대로');
  const c = { quality: 'low', cellS: 2, cellW: null }, pc = gridUndo(c, { quality: 'high', cellS: 0.5, cellW: null });
  Object.assign(c, { quality: 'high', cellS: 0.5 }); restoreGrid(c, pc, { quality: 'high', cellS: 0.5, cellW: null }); ok(c.cellS === 2, '직접 넣은 칸 크기도');
}
{ // 3) 결과의 '이전' = 고화질로 다시 계산한 값. 시작 전 화면 값이 다르면 함께 보임
  const r = { feasible: true, fineGrid: { quality: 'high' }, cur: { Ulen: 0.494, Uwid: 0.427, milky: 3, shown: { Ulen: 0.59, Uwid: 0.589, q: '저화질' } }, best: { Ulen: 0.931, Uwid: 0.806, milky: 3.75 }, targets: { len: 0.8, wid: 0.8 } };
  const h = resultViewHtml(r);
  ok(!/빠른 계산/.test(h.match(/data-side="before"[\s\S]*?<\/section>/)[0]) && /최적화 시작 시점 · 고화질/.test(h), '이전 = 고화질');
  ok(/시작 전 화면 59\.0% \/ 58\.9% · 저화질/.test(h), '시작 전 화면 값과 화질');
  ok(!/시작 전 화면/.test(resultViewHtml({ ...r, cur: { ...r.cur, shown: null } })), '화질이 같으면 덧붙이지 않음');
  const sk = { ...r, layoutDiff: { before: [[0, 0, 0]], after: [[0, 0, 0], [5, 0, 0]] }, countSkip: { count: 54, margin: 0.0109 } };
  ok(/54개에서 통과 여유 1\.0%p — 1\.5%p 보다 작아/.test(resultViewHtml(sk)) && !/더 줄여 보지 않음/.test(resultViewHtml({ ...sk, countSkip: undefined })), 'LED 줄이기를 생략한 까닭 표시(2026-12-26)');
  const f = adFromFile(JSON.parse(J(adToFile({ result: r }, null))));
  ok(f.result.cur.shown?.q === '저화질', '파일에 저장해도 남음');
}
{ // 4) 안내 문구 = 화면에 보이는 이름
  const app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  ok(!/'[^'\n]*명령 막대의/.test(app), "'명령 막대' 라는 말이 안내에 없음");
  ok(/진행 단계 ② 관측면 지정/.test(app) && /진행 단계 ① 광원\(LED\) 지정/.test(app), '진행 단계 번호·이름');
}
done('m3-review-1225');
