// 원본 곡면 STEP 내보내기(2026-12-14 기구설계자 검토 3-2) — 부품마다 가장 정확한 모양으로 한 파일에:
//  ① 바꾸지 않은 부품 = 원본 STEP 솔리드 그대로(곡면·치수 그대로)
//  ② 크기·위치만 바꾼 부품 = 원본 솔리드 + 이동(정확) / 배율(OCC 일반 변환 — 곡면은 B-스플라인으로 바뀌지만 모양은 정확)
//  ③ 형상(입광면)을 바꾼 부품 = B-스플라인 곡면 맞춤(spline-step.js, 허용 1 µm) — 실패하면 ④
//  ④ 짝 없음·실패 = 지금 화면 메시를 삼각형 솔리드로(근사)
// 입력: sources = 원본 기구 STEP 글(합친 순서), parts = [{ src?: { volume, lo, hi }(불러온 원본 메시), xform?, center?(원본 메시 외곽 중심), spline?, mesh(지금 모양) }]
// 결과: { stepText, how: ['exact'|'xform'|'spline'|'mesh', …] }
import { meshToShape } from './mesh-step.js';
import { shapesToStepText } from './oc-build.js';
import { splineToShape } from './spline-step.js';
import { matchSolids, xformAffine } from './brep-match.js';

function volumeOf(oc, s) { const p = new oc.GProp_GProps_1(); oc.BRepGProp.VolumeProperties_1(s, p, false, false, false); const v = Math.abs(p.Mass()); p.delete(); return v; }
function boxOf(oc, s) {
  new oc.BRepMesh_IncrementalMesh_2(s, 0.01, false, 0.1, false).delete?.();   // 삼각화 기준 외곽 = 불러올 때 메시 외곽과 같은 기준
  const b = new oc.Bnd_Box_1(); oc.BRepBndLib.Add(s, b, true);
  const lo = b.CornerMin(), hi = b.CornerMax(), r = { lo: [lo.X(), lo.Y(), lo.Z()], hi: [hi.X(), hi.Y(), hi.Z()] };
  lo.delete(); hi.delete(); b.delete();
  return r;
}
// STEP 글 → 솔리드 목록 [{ s, volume, lo, hi }] (읽기 객체는 호출자가 rd.delete)
export function stepSolids(oc, text, k = 0) {
  const path = `/uds-brep-${k}.stp`;
  oc.FS.writeFile(path, text);
  const rd = new oc.STEPControl_Reader_1(), st = rd.ReadFile(path);
  try { oc.FS.unlink(path); } catch { /* 없음 */ }
  if (st !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) { rd.delete(); throw new Error('원본 STEP 읽기 실패'); }
  rd.TransferRoots(new oc.Message_ProgressRange_1());
  const root = rd.OneShape(), out = [];
  for (const ex = new oc.TopExp_Explorer_2(root, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE); ex.More(); ex.Next()) {
    const s = oc.TopoDS.Solid_1(ex.Current());
    out.push({ s, volume: volumeOf(oc, s), ...boxOf(oc, s) });
  }
  return { rd, solids: out };
}
function moved(oc, s, { scale, move }) {
  if (!scale) {
    const t = new oc.gp_Trsf_1(), v = new oc.gp_Vec_4(move[0], move[1], move[2]); t.SetTranslation_1(v);
    const x = new oc.BRepBuilderAPI_Transform_2(s, t, true), r = x.Shape(); x.delete(); v.delete(); t.delete();
    return r;
  }
  const g = new oc.gp_GTrsf_1();
  for (let k = 0; k < 3; k++) g.SetValue(k + 1, k + 1, scale[k]);
  const xyz = new oc.gp_XYZ_2(move[0], move[1], move[2]); g.SetTranslationPart(xyz);
  const x = new oc.BRepBuilderAPI_GTransform_2(s, g, true), r = x.Shape(); x.delete(); xyz.delete(); g.delete();
  return r;
}
export function brepAssemblyStepText(oc, { sources = [], parts = [] }) {
  const readers = [], all = [];
  try {
    sources.forEach((t, k) => { try { const r = stepSolids(oc, t, k); readers.push(r.rd); all.push(...r.solids); } catch { /* 이 도면은 삼각형으로 */ } });
    // 원본 짝 = src(불러온 원본 메시의 부피·외곽) — 같은 src 를 여러 부품이 쓰면(LED 복사본) 한 솔리드를 각자 옮겨 씀
    const keyOf = (p) => (p.spline || !p.src?.lo || p.src.volume == null ? null : JSON.stringify([p.src.volume, p.src.lo, p.src.hi]));
    const keys = [...new Set(parts.map(keyOf).filter(Boolean))], srcs = keys.map((k) => { const [volume, lo, hi] = JSON.parse(k); return { volume, lo, hi }; });
    const got = matchSolids(srcs, all, { volTol: 0.05 }), pick = parts.map((p) => { const k = keyOf(p); return k ? got[keys.indexOf(k)] : -1; });   // 부피 5% — 작은 부품은 거친 메시(LED 등)라 메시 부피 오차가 큼. 가르는 건 외곽 상자
    const shapes = [], how = [];
    parts.forEach((p, i) => {
      if (p.spline) { try { shapes.push(splineToShape(oc, p.spline)); how.push('spline'); return; } catch { /* 삼각형으로 */ } }
      const j = pick[i];
      if (j >= 0) {
        const A = p.xform ? xformAffine(p.xform, p.center) : null, change = A && (A.scale || A.move.some((v) => Math.abs(v) > 1e-9));
        try { shapes.push(change ? moved(oc, all[j].s, A) : all[j].s); how.push(change ? 'xform' : 'exact'); return; } catch { /* 삼각형으로 */ }
      }
      shapes.push(meshToShape(oc, p.mesh)); how.push('mesh');
    });
    return { stepText: shapesToStepText(oc, shapes), how };
  } finally { for (const r of readers) try { r.delete(); } catch { /* 이미 지움 */ } }
}
