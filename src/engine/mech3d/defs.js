import { isAdjustWellFormed } from './led-adjust.js';
// 3D 기구 광원·관측 지정 기본값 — spec 2026-10-14 §4·§5 (P3 계획 "데이터 모델"), 2026-10-15 m3-cad-ui(광속·목표·점검 기준).
import { CLEAR_BASE } from './materials.js';
import { normLedBright } from './led-flux.js';
const SOLDER_R = { '백색': 0.8, '녹색': 0.3, '흑색': 0.05 };
export const LED_BODY_FINISH = { kind: 'whiteDiffuse', R: 0.8 };   // 백색 실리콘 패키지

export function defaultLight() {
  return {
    kind: 'none', pcbR: 0.3,   // PCB 면 반사율(0~1) — LED STEP·직접 배치 PCB. 기본 30%(도면 PCB 와 같게), 숫자로 입력(2026-11-05)
    spec: { model: 'lambertian', beam: 120, sizeX: 2, sizeY: 2, fluxLm: 0, lumUnit: 'mcd', intensityCd: 0 },   // 밝기 단위 새 프로젝트 = mcd(2026-11-26 사용자) · 예전 저장 = lm   // fluxLm: LED 1개 광속(lm), 0 = 미입력(화면은 1 lm 가정 휘도, 판정 안 함)
    step: null,
    manual: { pcb: { kind: 'depth', depth: 10 }, count: 10, pitch: 0, side: 'direct', rows: 1, rowGap: 0 },   // rows 1|2, rowGap = 열 간격 ±δ mm
  };
}
export function defaultObserve() {
  return { faces: [], dir: null, cone: 30, cell: null, cellS: null, cellW: null, quality: 'low', winS: null, edgeExcl: 0.5, targetLen: 0.8, targetWid: 0.8, targetLum: null, smooth: 'tri3', targetNoise: 0.02, noiseRev: 2 };   // 오차 목표 2%(2026-11-22 사용자: 2% 로 판정 — 고화질·Milky 7.65 에서 1.5% 가 약 2시간이라 너무 오래 걸림). 이전 1.5%(2026-11-11). 저장된 프로젝트도 2% 로(noiseRev 2, migrateMech3d)
}
// 설계 점검 기준(spec 2026-10-15 §5): 최소 살두께 mm, 최소 도달률(0~1), 새는 빛 한도(0~1)
export function defaultChecks() {
  return { minWall: 0.8, minReach: 0.5, maxLeak: 0.2 };
}
// [밝기도 확인] 켜기·끄기 — 끄면 휘도 목표는 보관만(최적화·판정에 안 씀), 다시 켜면 돌아옴. LED 광속 입력은 그대로 둠
export function setLumOn(m, on) {
  const O = m.observe; O.targetLumOn = !!on;
  if (on) { O.targetLum ??= O.targetLumKeep ?? null; delete O.targetLumKeep; }
  else if (O.targetLum != null) { O.targetLumKeep = O.targetLum; O.targetLum = null; }
}
export function migrateMech3d(m) {
  if (!m) return m;
  m.light ??= defaultLight();
  m.observe ??= defaultObserve();
  m.light.spec ??= defaultLight().spec;
  // PCB 색(백색 80 · 녹색 30 · 흑색 5) → 반사율 숫자(2026-11-05). 30% 통일(사용자 확정): 예전 기본값 백색·없음 → 30%, 직접 고른 흑색과 통일 뒤(pcbRev 1) 고른 값은 그대로
  if (!Number.isFinite(m.light.pcbR)) m.light.pcbR = m.light.pcbRev !== 1 && (m.light.solder == null || m.light.solder === '백색') ? 0.3 : SOLDER_R[m.light.solder] ?? 0.3;
  delete m.light.solder; delete m.light.pcbRev;
  const f = Number(m.light.spec.fluxLm);
  m.light.spec.fluxLm = Number.isFinite(f) && f > 0 ? f : 0;
  normLedBright(m.light.spec);   // 밝기 단위 lm | cd(2026-11-26) — cd 면 지향각으로 광속 맞춤
  m.observe.targetLum ??= null;
  // 밝기(휘도·효율)는 선택 항목(2026-12-20 사용자) — 기본 꺼짐, 광속이나 휘도 목표가 저장된 예전 파일은 켜진 채로
  m.observe.targetLumOn ??= m.light.spec.fluxLm > 0 || m.observe.targetLum > 0;
  if (!['', 'box3', 'tri3'].includes(m.observe.smooth)) m.observe.smooth = 'tri3';   // 결과 평활(2026-12-08, LightTools 비교용) — 기본 3칸 1:2:1(사용자: LT 와 가장 비슷) · 예전 파일·잘못된 값 = 1:2:1 · 직접 끈 값('')은 그대로
  // 투명 소재 예전 기본값(2 mm 100%) → 그 소재 값(2026-11-05, 사용자 요청). 입력한 값·측정 항목은 그대로
  if (m.clearRev !== 1) { for (const p of m.parts ?? []) { const q = p.material; if (q?.kind === 'clear' && q.T === 1 && q.tRef === 2 && q.matId == null && !Number.isFinite(q.n)) q.T = (CLEAR_BASE.find((e) => e.id === q.resin) ?? CLEAR_BASE[0]).T; } m.clearRev = 1; }
  m.groups ??= [];   // 부품 그룹 [{ id, name, parts }] (피처 트리, 2026-10-30)
  // 계산 오차 목표 기본 2% → 1%(2026-10-29: 1D 튐·2D 얼룩) — 예전 기본값(2%·없음)만 1% 로, 사용자가 고른 값은 그대로
  if (m.observe.noiseRev == null) { if (m.observe.targetNoise == null || m.observe.targetNoise === 0.02) m.observe.targetNoise = 0.01; m.observe.noiseRev = 1; }
  // 저장된 프로젝트도 2% 로(2026-11-22 사용자: 모두 2%) — 2% 보다 낮은 값(예전 기본 1%·1.5% 등)만 한 번 올림. 높게 고른 값은 그대로, 올린 뒤 다시 고른 값은 그대로
  if (m.observe.noiseRev === 1) { if (!(m.observe.targetNoise >= 0.02)) m.observe.targetNoise = 0.02; m.observe.noiseRev = 2; }
  m.checks = { ...defaultChecks(), ...(m.checks ?? {}) };
  // 열 배치(spec P4 §2.2b): rows 1|2(그 밖 = 1), rowGap 유한 ≥ 0(그 밖 = 0). 라인 반폭 제한은 배치 때
  const rowsOf = (o) => { const g = Number(o?.rowGap); return { rows: o?.rows === 2 ? 2 : 1, rowGap: Number.isFinite(g) && g > 0 ? g : 0 }; };
  if (m.light.manual && typeof m.light.manual === 'object') Object.assign(m.light.manual, rowsOf(m.light.manual));
  const st = m.light.step;   // LED STEP 가상 배치(spec P4 §2.2a): { count 정수 ≥ 1, pitch ≥ 0, rows, rowGap } | { positions } | null
  if (st) {
    const v = st.virtual, c = Math.round(Number(v?.count)), p = Number(v?.pitch);
    const num = (x, d = 0) => (Number.isFinite(+x) ? +x : d);
    // 위치 목록 배치(STEP 편집·기구 최적화 자유 배치 = { positions:[{ s, w, dz }] }) 는 그대로 — s 가 수인 항목만(w·dz 없으면 0).
    // 전에는 균등 배치로 정리돼 { count: 1 } 이 되어 다시 불러오면 LED 1개만 남았음(2026-10-30)
    if (Array.isArray(v?.positions)) st.virtual = { positions: v.positions.filter((q) => q && Number.isFinite(+q.s)).map((q) => ({ s: +q.s, w: num(q.w), dz: num(q.dz), ...(q.mount ? { mount: q.mount } : {}) })) };
    else st.virtual = v && typeof v === 'object' ? { count: Number.isFinite(c) && c >= 1 ? c : 1, pitch: Number.isFinite(p) && p > 0 ? p : 0, ...rowsOf(v) } : null;
  }
  // LED 개별 조정(spec m3-cad-ui §4a): { layoutKey 문자열, items: { 정수 ≥ 0: { ds, dz 유한 } } } 만 유지(배치가 맞는지는 validAdjust 가 봄)
  if (m.light.ledAdjust != null && !isAdjustWellFormed(m.light.ledAdjust)) delete m.light.ledAdjust;
  // ④ 반사 소재(spec P4 §2.3d·§2.3e): finishCatalog = 배열만(mount 에서 DB 사용자 항목으로 이관) · 부품 reflMaterial = 불투명 + id 문자열 · coating = id 문자열 — 그 밖은 지움
  // (id 가 DB 에 있는지는 여기서 보지 않음 — 사용자 항목은 브라우저 DB 에만 있음. 없는 id 는 상한 없음으로 취급)
  if (m.finishCatalog != null && !Array.isArray(m.finishCatalog)) delete m.finishCatalog;
  const isId = (v) => typeof v === 'string' && v.length > 0;
  for (const p of Array.isArray(m.parts) ? m.parts : []) {
    if (!p) continue;
    if (p.reflMaterial != null && !(p.material?.kind === 'opaque' && isId(p.reflMaterial))) delete p.reflMaterial;
    if (p.coating != null && !isId(p.coating)) delete p.coating;
  }
  return m;
}
