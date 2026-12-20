// 게이밍 모니터 조명 예제 STEP 만들기(2026-12-15) — 도면 안 LED(기구 STEP 하나), 소재·관측면은 project.json.
//  monitor-sidelit-bar : 하단 베젤 앞면 라이트바 — 양 끝 측면 입광(사이드뷰 LED 2개씩, 세운 PCB) · 도광 바 192×9×3(사방 공기 틈 0.5) · 덮개 확산판 172×10×2(입광부 10 mm 는 베젤이 가림)
//  monitor-stand-logo  : 스탠드 로고 조명 — 하우징 60×40×12 · 흑색 앞판(로고 따냄) · 로고 확산 인서트(Λ, 두께 3) · LED 12개 뒤에서 비춤(2026-12-16 최적화 결과를 기본 설계로)
//  monitor-screen-bar  : 화면 위 스크린바(직하형) — 하우징 404×16×14 · 덮개 확산판 400×12×2 · LED 40개 같은 피치 10 mm (2026-12-20)
//  monitor-back-arc    : 뒷면 호형 조명 — 반지름 80 · 120° · 덮개 확산판 폭 12 · LED 16개 같은 간격 7.5°(약 10.5 mm) (2026-12-20)
// 직접 실행: node examples/make-gaming-monitor.mjs [폴더]  → 이어서 node examples/make-uds.mjs <폴더>
import { box, translate, fuseAll, shapesToStepText } from '../src/export/oc-build.js';
const { default: init } = await import('opencascade.js/dist/node.js');
const { writeFileSync, mkdirSync } = await import('node:fs');
const oc = await init();

const cut = (a, b) => { const c = new oc.BRepAlgoAPI_Cut_3(a, b, new oc.Message_ProgressRange_1()); const s = c.Shape(); c.delete(); return s; };
const B = (x0, y0, z0, x1, y1, z1) => translate(oc, box(oc, x1 - x0, y1 - y0, z1 - z0), x0, y0, z0);
// 다각형(x,y) 을 z0 에서 h 만큼 세운 기둥
function prism(pts, z0, h) {
  const poly = new oc.BRepBuilderAPI_MakePolygon_1();
  for (const [x, y] of pts) poly.Add_1(new oc.gp_Pnt_3(x, y, z0));
  poly.Close();
  const face = new oc.BRepBuilderAPI_MakeFace_15(poly.Wire(), false).Face();
  return new oc.BRepPrimAPI_MakePrism_1(face, new oc.gp_Vec_4(0, 0, h), false, true).Shape();
}
const only = process.argv[2];   // 폴더 하나만
const out = (id, shapes) => { if (only && id !== only) return; const d = new URL(`./${id}/`, import.meta.url); mkdirSync(d, { recursive: true }); writeFileSync(new URL(`${id}.stp`, d), shapesToStepText(oc, shapes)); console.log(`wrote examples/${id}/${id}.stp`); };

// ── 1) 측면 입광 라이트바 (x = 길이, y = 보이는 폭, +z = 보는 쪽)
{
  // LIP = 도광 바 양 끝(입광부)을 베젤이 가리는 길이. 4 → 10 mm(2026-12-15): LED 앞 밝은 부분이 가려져 길이 균일도 31 → 56 %(저화질)
  const LIP = 10, X0 = 4 + LIP, X1 = 200 - X0;   // 앞 창 = x X0~X1
  // 하우징(백색): 바깥 204×14×8, 안쪽 공간 x 0~200 · z 2~6(LED 칸 포함), 앞 창 x 14~186 · z 6~8(덮개 자리) — 양 끝 LED 칸 + 도광 바 입광부 10 mm 는 윗벽(베젤)이 가림
  // 입광부 막이: 위 칸막이(x 13.5~14 · z 5.6~6) + 옆 리브(x 4~14 · 도광 바 양옆 0.4 mm) — LED 칸 빛이 틈으로 덮개 끝에 바로 닿는 것(끝 밝은 줄) 방지.
  // 도광 바와 0.1 mm 띄움: 백색 면에 닿으면 그 자리에서 빛이 흩어져 끝이 밝아짐
  const shell = cut(cut(B(-2, -2, 0, 202, 12, 8), B(0, 0, 2, 200, 10, 6)), B(X0, 0, 6, X1, 10, 9));
  const housing = fuseAll(oc, [shell, B(X0 - 0.5, 0, 5.6, X0, 10, 6), B(X1, 0, 5.6, X1 + 0.5, 10, 6),
    B(4, 0, 2, X0, 0.4, 6), B(4, 9.6, 2, X0, 10, 6), B(X1, 0, 2, 196, 0.4, 6), B(X1, 9.6, 2, 196, 10, 6)]);
  const guide = B(4, 0.5, 2.5, 196, 9.5, 5.5);   // 도광 바(빛 확산 PMMA) — 사방 공기 틈 0.5 mm(백색 벽·덮개에 붙으면 전반사가 깨져 끝에서 다 빠짐)
  const cover = B(X0, 0, 6, X1, 10, 8);      // 덮개 확산판 — 윗면이 관측면. 입광부는 하우징 윗벽(베젤)이 가림
  const pcbL = B(0, 1, 2, 0.8, 9, 6), pcbR = B(199.2, 1, 2, 200, 9, 6);   // 세운 PCB(양 끝)
  // 사이드뷰 LED: 몸체 1.4(x)×3(y)×2(z) + 렌즈 0.3×1×1, 도광 바 끝면(x 4 / 196)을 향해 발광 — 공기 틈 1.5 mm
  const ledL = (yc) => fuseAll(oc, [B(0.8, yc - 1.5, 3, 2.2, yc + 1.5, 5), B(2.2, yc - 0.5, 3.5, 2.5, yc + 0.5, 4.5)]);
  const ledR = (yc) => fuseAll(oc, [B(197.8, yc - 1.5, 3, 199.2, yc + 1.5, 5), B(197.5, yc - 0.5, 3.5, 197.8, yc + 0.5, 4.5)]);
  out('monitor-sidelit-bar', [housing, guide, cover, pcbL, pcbR, ledL(2.75), ledL(7.25), ledR(2.75), ledR(7.25)]);
}

// ── 2) 스탠드 로고 조명 (+z = 보는 쪽)
{
  const LOGO = [[10, 10], [15, 10], [30, 26.5], [45, 10], [50, 10], [30, 32]];   // Λ — 획 폭 약 3.7 mm(관측면 = 한 면이어야 라인 인식)
  const housing = cut(B(0, 0, 0, 60, 40, 12), B(2, 2, 2, 58, 38, 12.5));          // 백색 하우징(앞이 열림)
  const hole = prism(LOGO, 12, 1.5);
  const logo = prism(LOGO, 10.5, 3);                                              // 로고 확산 인서트 — 앞면(z 13.5)이 관측면. 두께 1.5 → 3: 늘어난 1.5 mm 는 하우징 안쪽(LED 쪽)
  const plate = cut(B(0, 0, 12, 60, 40, 13.5), hole);                             // 흑색 앞판(로고 따냄)
  const pcb = B(4, 4, 2, 56, 36, 2.8);
  // LED 12개 = Λ 중심선을 따라 같은 피치 4.7 mm · 폭 위치 −1 mm(최적화 결과). 오른쪽 획 6개 + 좌우 대칭 6개
  const led = (x, y) => fuseAll(oc, [B(x - 1.5, y - 1.5, 2.8, x + 1.5, y + 1.5, 4.2), B(x - 0.5, y - 0.5, 4.2, x + 0.5, y + 0.5, 4.5)]);
  const half = [[48.73, 11.66], [45.27, 13.95], [42.11, 17.42], [38.97, 20.88], [35.82, 24.35], [32.64, 27.85]];
  const pts = half.flatMap(([x, y]) => [[x, y], [60 - x, y]]);
  out('monitor-stand-logo', [housing, plate, logo, pcb, ...pts.map(([x, y]) => led(+x.toFixed(2), +y.toFixed(2)))]);
}

// ── 2026-12-20 추가 2종: 백색 하우징(앞이 열린 홈) + PCB + LED + 덮개 확산판 — 같은 단면(벽·바닥 2 mm, 덮개 두께 2 mm)
const rotZ = (shape, rad, dx, dy, dz) => {
  const r = new oc.gp_Trsf_1(); r.SetRotation_1(new oc.gp_Ax1_2(new oc.gp_Pnt_3(0, 0, 0), new oc.gp_Dir_4(0, 0, 1)), rad);
  return translate(oc, new oc.BRepBuilderAPI_Transform_2(shape, r, true).Shape(), dx, dy, dz);
};
// 탑뷰 LED: 몸체 3×3×1.4 + 렌즈 1×1×0.3(+z 발광). rad = 배치 경로를 따라 돌린 각
const topLed = (x, y, z, rad = 0) => rotZ(fuseAll(oc, [B(-1.5, -1.5, 0, 1.5, 1.5, 1.4), B(-0.5, -0.5, 1.4, 0.5, 0.5, 1.7)]), rad, x, y, z);

// ── 3) 화면 위 스크린바 (x = 길이, +z = 비추는 쪽)
{
  const housing = cut(B(0, 0, 0, 404, 16, 14), B(2, 2, 2, 402, 14, 15));
  const leds = Array.from({ length: 40 }, (_, k) => topLed(7 + 10 * k, 8, 2.8));
  out('monitor-screen-bar', [housing, B(2, 2, 12, 402, 14, 14), B(2, 4, 2, 402, 12, 2.8), ...leds]);
}

// ── 4) 뒷면 호형 조명 (+z = 벽 쪽). 호는 +y 를 가운데로 ±60°
{
  // 반지름 r0~r1 · z0~z1 · ±half(도) 부채꼴 띠
  const sector = (r0, r1, z0, z1, half) => {
    const a0 = Math.PI / 2 - half * Math.PI / 180, c = Math.cos(a0), q = Math.sin(a0), poly = new oc.BRepBuilderAPI_MakePolygon_1();
    for (const [r, z] of [[r0, z0], [r1, z0], [r1, z1], [r0, z1]]) poly.Add_1(new oc.gp_Pnt_3(r * c, r * q, z));
    poly.Close();
    const face = new oc.BRepBuilderAPI_MakeFace_15(poly.Wire(), false).Face();
    return new oc.BRepPrimAPI_MakeRevol_1(face, new oc.gp_Ax1_2(new oc.gp_Pnt_3(0, 0, 0), new oc.gp_Dir_4(0, 0, 1)), 2 * half * Math.PI / 180, true).Shape();
  };
  const housing = cut(sector(72, 88, 0, 14, 61.5), sector(74, 86, 2, 15, 60));
  const leds = Array.from({ length: 16 }, (_, k) => { const a = (30 + 3.75 + 7.5 * k) * Math.PI / 180; return topLed(80 * Math.cos(a), 80 * Math.sin(a), 2.8, a); });
  out('monitor-back-arc', [housing, sector(74, 86, 12, 14, 60), sector(76, 84, 2, 2.8, 60), ...leds]);
}
