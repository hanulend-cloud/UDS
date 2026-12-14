// 원본 곡면 STEP 내보내기(2026-12-14 3-2): node test/brep-step.mjs
// 원본 = 상자 + 원기둥(곡면). 불러오기(readStepParts) 메시로 부품 정보를 만들고 → 내보내기 → 다시 읽어 면 수·위치·부피 확인
import initOpenCascade from 'opencascade.js/dist/node.js';
import { readStepParts } from '../src/engine/shape/step-import.js';
import { shapesToStepText, box, translate } from '../src/export/oc-build.js';
import { brepAssemblyStepText } from '../src/export/brep-step.js';
import { bounds, meshVolume } from '../src/engine/mech3d/mesh.js';
import { scaleMoveMesh } from '../src/engine/mech3d/xform.js';
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const oc = await initOpenCascade();
const ax = new oc.gp_Ax2_3(new oc.gp_Pnt_3(50, 10, 12), new oc.gp_Dir_4(0, 0, 1));
const cyl = new oc.BRepPrimAPI_MakeCylinder_3(ax, 5, 3).Shape();
const src = shapesToStepText(oc, [translate(oc, box(oc, 100, 20, 10), 0, 0, 0), cyl]);
const raw = readStepParts(oc, src);   // 부피 내림차순: 상자, 원기둥
const info = (m, extra = {}) => { const b = bounds(m.positions); return { src: { volume: m.volume, lo: [b[0], b[1], b[2]], hi: [b[3], b[4], b[5]] }, center: [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2), mesh: m, ...extra }; };
const back = (t) => readStepParts(oc, t);

{ // 바꾼 것 없음 = 원본 그대로(원기둥 면 3개 — 삼각형이 아님)
  const r = brepAssemblyStepText(oc, { sources: [src], parts: raw.map((m) => info(m)) });
  const b = back(r.stepText);
  ok(r.how.join() === 'exact,exact', `그대로: ${r.how}`);
  ok(b.length === 2 && b.some((p) => p.faceCount === 3 && Math.abs(p.volume - Math.PI * 75) < 0.01), `원기둥 = 면 3개·부피 그대로: ${b.map((p) => `${p.faceCount}/${p.volume.toFixed(2)}`)}`);
}
{ // 위치만 바꿈 = 정확히 이동(면 수 그대로)
  const xf = { offset: [0, 0, 1.5], scale: [1, 1, 1] };
  const r = brepAssemblyStepText(oc, { sources: [src], parts: [info(raw[0]), info(raw[1], { xform: xf, mesh: scaleMoveMesh(raw[1], xf, info(raw[1]).center) })] });
  const c = back(r.stepText).find((p) => p.faceCount === 3), bb = bounds(c.positions);
  ok(r.how.join() === 'exact,xform' && Math.abs(bb[2] - 13.5) < 0.01 && Math.abs(bb[5] - 16.5) < 0.01, `원기둥 z +1.5: ${r.how} · z ${bb[2].toFixed(3)}~${bb[5].toFixed(3)}`);
}
{ // 배율 = 정확한 크기(곡면 유지 — 면 수 3)
  const xf = { scale: [1, 1, 2] };
  const r = brepAssemblyStepText(oc, { sources: [src], parts: [info(raw[0]), info(raw[1], { xform: xf, mesh: scaleMoveMesh(raw[1], xf, info(raw[1]).center) })] });
  const c = readStepParts(oc, r.stepText, { linDefl: 0.001, angDefl: 0.02 }).find((p) => p.faceCount === 3), mv = c && meshVolume(c.positions, c.triangles);   // 배율 = 곡면이 B-스플라인으로 바뀌어 OCC 부피 적분이 ~1% 틀림 — 모양 확인은 촘촘한 메시로
  ok(r.how[1] === 'xform' && c && Math.abs(mv - Math.PI * 150) < 0.05, `원기둥 높이 ×2 = 부피 2배·면 3개: ${r.how} · ${c?.faceCount}/${mv?.toFixed(3)}`);
}
{ // 원본에 없는 부품 = 삼각형(근사) · 원본 글이 없어도 내보냄
  const extra = info(raw[1]); extra.src = { ...extra.src, volume: 1 };
  const r = brepAssemblyStepText(oc, { sources: [src], parts: [info(raw[0]), extra] });
  ok(r.how.join() === 'exact,mesh' && back(r.stepText).length === 2, `짝 없음 = 삼각형: ${r.how}`);
  const r2 = brepAssemblyStepText(oc, { sources: [], parts: raw.map((m) => info(m)) });
  ok(r2.how.join() === 'mesh,mesh', `원본 없음 = 모두 삼각형: ${r2.how}`);
}
{ // 같은 원본 솔리드를 여러 부품이(LED 복사본) — 원본 원기둥 + 이동 세 개 모두 곡면
  const ref = info(raw[1]), copies = [0, 10, 20].map((dx) => ({ src: ref.src, xform: { offset: [dx, 0, 0] }, center: [0, 0, 0], mesh: raw[1] }));
  const r = brepAssemblyStepText(oc, { sources: [src], parts: copies });
  const b = back(r.stepText);
  ok(r.how.join() === 'exact,xform,xform' && b.length === 3 && b.every((p) => p.faceCount === 3), `복사본 3개 = 원본 + 이동: ${r.how}`); }
{ // 불러오기 부피 = B-스플라인 면에서도 정확(2026-12-14) — 빠른 적분은 ~1% 틀리고 형상 최적화 곡면에서는 78% 틀렸음
  const xf = { scale: [1, 1, 2] };
  const r = brepAssemblyStepText(oc, { sources: [src], parts: [info(raw[1], { xform: xf })] });
  const v = readStepParts(oc, r.stepText)[0].volume;
  ok(Math.abs(v - Math.PI * 150) / (Math.PI * 150) < 1e-4, `B-스플라인 원기둥 부피 = π·25·6: ${v.toFixed(4)} vs ${(Math.PI * 150).toFixed(4)}`); }
{ // 부품 순서 = 예전과 같음(빠른 적분 기준) — 같은 LED 여럿은 부피가 끝자리만 달라, 정밀 부피로 정렬하면 순서가 바뀌어 저장된 LED 설정 번호가 어긋남
  const fs = await import('fs'), t = fs.readFileSync(new URL('../examples/flat-1row/mech3d-led-sample.stp', import.meta.url), 'utf8');
  oc.FS.writeFile('/o.stp', t); const rd = new oc.STEPControl_Reader_1(); rd.ReadFile('/o.stp'); rd.TransferRoots(new oc.Message_ProgressRange_1());
  const old = [];
  for (const ex = new oc.TopExp_Explorer_2(rd.OneShape(), oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE); ex.More(); ex.Next()) { const g = new oc.GProp_GProps_1(); oc.BRepGProp.VolumeProperties_1(oc.TopoDS.Solid_1(ex.Current()), g, false, false, false); old.push({ v: Math.abs(g.Mass()), k: old.length }); }
  old.sort((a, b) => b.v - a.v);
  const P = readStepParts(oc, t, { profile: { preview: false, big: false } });
  ok(P.length === old.length && P.every((p, i) => Math.abs(p.volume - old[i].v) / old[i].v < 1e-9), `LED STEP 부품 순서·부피 = 예전 그대로(${P.length}개)`);
  const C = (m) => { const b = bounds(m.positions); return [0, 1, 2].map((k) => ((b[k] + b[k + 3]) / 2).toFixed(3)).join(); };
  oc.FS.writeFile('/o2.stp', t); const rd2 = new oc.STEPControl_Reader_1(); rd2.ReadFile('/o2.stp'); rd2.TransferRoots(new oc.Message_ProgressRange_1());
  const want = [];
  for (const ex = new oc.TopExp_Explorer_2(rd2.OneShape(), oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE); ex.More(); ex.Next()) { const s = oc.TopoDS.Solid_1(ex.Current()), g = new oc.GProp_GProps_1(); oc.BRepGProp.VolumeProperties_1(s, g, false, false, false); const c = g.CentreOfMass(); want.push({ v: Math.abs(g.Mass()), c: [c.X(), c.Y(), c.Z()] }); }
  want.sort((a, b) => b.v - a.v);
  const near = (a, b) => a.split(',').every((x, k) => Math.abs(+x - +b.split(',')[k]) < 0.5);
  ok(P.every((p, i) => near(C(p), want[i].c.map((v) => v.toFixed(3)).join())), '같은 LED 들의 자리 순서도 그대로'); }
process.exitCode = fail ? 1 : 0;
