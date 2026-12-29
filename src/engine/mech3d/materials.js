// 3D 기구 모드 소재 카탈로그 — spec 2026-10-14 §3.2(부품 소재)·§3.3(면 처리). 화면 라벨·기본값·검증(순수 JS, 불변 갱신).
// 물리 해석(μs·g·μa 등)은 P2 추적기에서 이 값을 읽어 수행한다.
// 투명 소재 기본 DB(일반값, d선 589 nm 굴절률 · 2 mm 전광선 투과율(표면 반사 포함)) — 수지 id = RESIN_N 키
// 실제 부품은 등급·첨가제에 따라 다르므로 측정값이 있으면 사용자 항목(clearEntryFromForm)으로 등록해 씀
export const CLEAR_BASE = [
  { id: 'PC', name: 'PC (폴리카보네이트)', n: 1.586, T: 0.89, tRef: 2 },
  { id: 'PMMA', name: 'PMMA (아크릴)', n: 1.49, T: 0.92, tRef: 2 },
  { id: 'PS', name: 'PS (폴리스티렌)', n: 1.59, T: 0.88, tRef: 2 },
  { id: 'MS', name: 'MS (MMA-스티렌)', n: 1.564, T: 0.9, tRef: 2 },
  { id: 'COP', name: 'COP/COC (사이클로올레핀)', n: 1.53, T: 0.91, tRef: 2 },
  { id: 'PET', name: 'PET', n: 1.575, T: 0.88, tRef: 2 },
  { id: 'Glass', name: '유리 (BK7)', n: 1.517, T: 0.915, tRef: 2 },
  { id: 'Silicone', name: '실리콘 (광학용)', n: 1.41, T: 0.93, tRef: 2 },
];
export const RESIN_N = Object.fromEntries(CLEAR_BASE.map((e) => [e.id, e.n]));
// 부품 소재의 굴절률 — 측정값(material.n)이 있으면 그것, 없으면 수지 기본값
export const materialN = (m) => (Number.isFinite(m?.n) && m.n > 1 ? m.n : RESIN_N[m?.resin] ?? RESIN_N.PC);
// 투명 소재 흡수(순수) — 비간섭 다중 반사 슬랩 T = B·x/(1−R0²x²), x = e^{−μa t}, B = (1−R0)². T·tRef 는 표면 반사 포함 전광선 투과율
export function clearMua(m) {
  const n0 = materialN(m), R0 = ((n0 - 1) / (n0 + 1)) ** 2, B = (1 - R0) ** 2;
  const x = m.T >= (1 - R0) / (1 + R0) ? 1 : 2 * m.T / (B + Math.sqrt(B * B + 4 * R0 * R0 * m.T * m.T));   // 근의 공식 유리화(T 극소 정밀도)
  return Math.max(0, -Math.log(Math.min(1, Math.max(x, 1e-300))) / m.tRef);
}
// 두께 t(mm) 에서의 전광선 투과율(수직 입사)
export function clearT(m, t) {
  const n0 = materialN(m), R0 = ((n0 - 1) / (n0 + 1)) ** 2, B = (1 - R0) ** 2, x = Math.exp(-clearMua(m) * t);
  return B * x / (1 - R0 * R0 * x * x);
}
// 투명 소재 고르기(불변) — 기본 항목: 수지 = id, 측정 굴절률 해제 · 사용자 항목: 수지 = 바탕 수지, n = 측정값. 둘 다 그 항목의 투과율·두께를 따름
export function applyClearEntry(part, e) {
  if (!e) return part;
  const { n, matId, ...m } = part.material, user = e.origin === 'user';
  const material = { ...m, resin: user ? (RESIN_N[e.base] ? e.base : 'PC') : e.id, ...(user ? { n: e.n, matId: e.id } : {}) };
  if (part.material.kind === 'clear') { material.T = e.T; material.tRef = e.tRef; }
  return { ...part, material };
}
// 측정 항목 한 칸 고치기(순수) — key = name|n|T(%)|tRef|base|note, 문자열 값 → { entry } | { error }. 이름을 바꿔도 id 는 그대로(부품 연결 유지)
export function editClearEntry(e, key, raw) {
  const v = String(raw ?? '').trim();
  switch (key) {
    case 'name': return v ? { entry: { ...e, name: v } } : { error: '이름을 넣으세요' };
    case 'n': { const n = +v; return v !== '' && n >= 1.2 && n <= 2.5 ? { entry: { ...e, n: Math.round(n * 10000) / 10000 } } : { error: '굴절률은 1.2 ~ 2.5' }; }
    case 'T': { const T = +v / 100; return v !== '' && T > 0 && T <= 1 ? { entry: { ...e, T: Math.round(T * 10000) / 10000 } } : { error: '투과율은 0 초과 100% 이하' }; }
    case 'tRef': { const t = +v; return t > 0 ? { entry: { ...e, tRef: t } } : { error: '측정 두께는 0 초과' }; }
    case 'base': return RESIN_N[v] ? { entry: { ...e, base: v } } : { error: `수지 오류: ${v}` };
    case 'note': return { entry: { ...e, note: v } };
    default: return { error: `알 수 없는 칸: ${key}` };
  }
}
// 측정 항목이 바뀌거나(e) 지워지면(e = null) 그 항목을 쓰던 부품 소재를 맞춤(불변) — 지우면 바탕 수지의 기본값으로
export function syncClearParts(parts, id, e) {
  return parts.map((p) => {
    if (p.material?.matId !== id) return p;
    if (e) return applyClearEntry(p, e);
    const { n, matId, ...m } = p.material;
    return applyClearEntry({ ...p, material: m }, CLEAR_BASE.find((b) => b.id === m.resin) ?? CLEAR_BASE[0]);   // 바탕 수지 기본 항목(굴절률·투과율·두께)
  });
}
// 측정값 양식 → 사용자 투명 소재 항목(순수). f = { name, base, n, T(%), t(mm), note } — 굴절률 빈칸 = 바탕 수지 값
export function clearEntryFromForm(f) {
  const name = String(f.name ?? '').trim(), base = RESIN_N[f.base] ? f.base : 'PC';
  if (!name) return { error: '이름을 넣으세요' };
  const n = String(f.n ?? '').trim() === '' ? RESIN_N[base] : +f.n, T = +f.T / 100, t = +f.t;
  if (!(n >= 1.2 && n <= 2.5)) return { error: '굴절률은 1.2 ~ 2.5' };
  if (!(T > 0 && T <= 1)) return { error: '투과율은 0 초과 100% 이하' };
  if (!(t > 0)) return { error: '측정 두께(mm)를 넣으세요' };
  return { entry: { id: `u:${name}`, name, base, n: Math.round(n * 10000) / 10000, T: Math.round(T * 10000) / 10000, tRef: t, note: String(f.note ?? '').trim(), origin: 'user' } };
}

export const PART_KINDS = {
  milky: { label: 'Milky' },
  clear: { label: '투명' },
  whiteTrans: { label: '반투과 백색' },
  opaque: { label: '불투명' },
};

export const FINISH_KINDS = {
  gloss: { label: '광택', hasR: false },
  specular: { label: '광택면 (정반사)', hasR: true, R: 0.85, max: 0.99 },   // max = 종류 상한(2026-11-30 사용자: 완전 거울 100% 막음 — partFinishEdit)   // 2026-11-30 사용자: 광택 100% = 반사된 빛이 모두 정반사(거울처럼 LED 상이 비침)
  whiteDiffuse: { label: '백색 확산 반사', hasR: true, R: 0.85 },
  metal: { label: '금속 증착·크롬', hasR: true, R: 0.88 },
  black: { label: '흑색', hasR: true, R: 0.05 },
};

// 빛이 들어가는 부품(Milky·투명·반투과)의 'gloss' = Fresnel 표면: 코팅 없이 양쪽 굴절률로 반사·투과 비율이 정해짐(mc3d·gpu-trace 의 fresnel 분기). 불투명 부품은 투과가 없어 '광택' 그대로
// 부품명은 소재나 표면 변경과 무관하게 도면의 이름과 번호를 유지한다.
const OPAQUE_FIN = { whiteDiffuse: '불투명 백색', metal: '불투명 금속', black: '불투명 흑색' };
export const isDefaultPartName = (nm) => nm == null || /^부품 \d+$/.test(String(nm).trim());
export function matLabel(p) {
  if (p?.role === 'pcb') return 'PCB';
  const m = p?.material, k = m?.kind;
  if (k === 'milky') return 'Milky';
  if (k === 'clear') return `투명${m.resin ? ` ${m.resin}` : ''}`;
  if (k === 'whiteTrans') return '반투과 백색';
  if (k === 'opaque') return OPAQUE_FIN[p.finish?.kind] ?? '불투명';
  return null;
}
export function partNames(parts = []) {
  return parts.map((p, i) => p?.name?.trim() || `부품 ${i + 1}`);
}
export const partName = (parts, i) => (i >= 0 && i < (parts?.length ?? 0) ? partNames(parts)[i] : `부품 ${i + 1}`);
export const finishKindsFor = (material) => (material?.kind === 'opaque' ? FINISH_KINDS : { ...FINISH_KINDS, gloss: { ...FINISH_KINDS.gloss, label: 'Fresnel (굴절률)' } });

// T: 기준 두께 tRef(mm)에서의 투과율(0~1). milky: 0~10, dbId: 실측소재 DB id('' = 추상 Milky)
export function defaultMaterial(kind) {
  switch (kind) {
    case 'milky': return { kind, dbId: '', milky: 5, resin: 'PC' };
    case 'clear': return { kind, resin: CLEAR_BASE[0].id, T: CLEAR_BASE[0].T, tRef: CLEAR_BASE[0].tRef };   // 기본 = PC 값(100% 는 흡수 없는 가상 소재라 쓰지 않음, 2026-11-05)
    case 'whiteTrans': return { kind, resin: 'PC', T: 0.1, tRef: 1.5 };
    case 'opaque': return { kind };
    default: throw new Error(`알 수 없는 소재 종류: ${kind}`);
  }
}

export function defaultFinish(kind, R) {
  const f = FINISH_KINDS[kind];
  if (!f) throw new Error(`알 수 없는 면 처리: ${kind}`);
  return f.hasR ? { kind, R: R ?? f.R } : { kind };
}

// 소재를 고르면 따라오는 면 처리 기본값: 불투명 = 백색 확산 반사, 그 외(빛이 들어가는 소재) = Fresnel 표면(gloss)
export function finishForMaterial(material) {
  return material.kind === 'opaque' ? defaultFinish('whiteDiffuse') : defaultFinish('gloss');
}

// 소재를 명시적으로 고를 때만 기본 표면을 맞춘다. 수치 편집·저장 파일 복원은 그대로 둔다.
export function surfaceKinds(part) {
  const kinds = finishKindsFor(part.material);
  const color = { 'abs-black': '흑색', 'abs-gray': '회색' }[part.reflMaterial];
  return color && !part.coating ? { ...kinds, whiteDiffuse: { ...kinds.whiteDiffuse, label: color + ' 확산 반사' } } : kinds;
}

export function matchSurface(part, entry = null) {
  const { coating, reflMaterial, finishKeep, ...base } = part;
  if (base.material.kind === 'opaque' && entry && !entry.special) {
    return { ...base, reflMaterial: entry.id, finish: { kind: entry.kind, R: Math.min(entry.R, entry.max ?? 1) } };
  }
  return { ...base, finish: finishForMaterial(base.material) };
}

export function defaultPart(id, name, volume) {
  const material = defaultMaterial('opaque');
  return { id, name, volume, material, finish: finishForMaterial(material), faceFinish: {} };
}

// PCB 부품(2026-11-04): 부품은 그대로 두고 role 'pcb' + 확산 반사 30% 면 하나로. 원래 이름·소재·면 처리는 pcbOrig 에 — 해제하면 되돌림
export const PCB_FINISH = { kind: 'whiteDiffuse', R: 0.3 };
const PCB_KEYS = ['material', 'finish', 'faceFinish', 'reflMaterial', 'coating'];
function markPcb(p) {
  if (p.role === 'pcb') return p;
  const q = { ...p }, pcbOrig = { name: p.name };
  for (const k of PCB_KEYS) { if (p[k] !== undefined) pcbOrig[k] = p[k]; delete q[k]; }
  return { ...q, role: 'pcb', pcbOrig, material: defaultMaterial('opaque'), finish: { ...PCB_FINISH }, faceFinish: {} };
}
function unmarkPcb(p) {
  if (p.role !== 'pcb') return p;
  const { role, pcbOrig, ...q } = p;
  for (const k of PCB_KEYS) delete q[k];
  return { ...q, ...pcbOrig };
}
// 반사율 입력(%) → 0~1. 빈칸·숫자 아님 = null(무시)
export const clampPcbPct = (v) => { const n = typeof v === 'string' && !v.trim() ? NaN : Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n / 100)) : null; };
export const setPcbR = (p, R) => ({ ...p, finish: { ...PCB_FINISH, R } });
// PCB 수동 선택(3D 클릭, 2026-11-05) — 클릭 부품 번호(도면 부품 < nMech ≤ LED STEP 부품) → { ids: 도면 PCB 번호 } | { stepPcb: LED STEP PCB 번호(-1 = 해제) } | { err }. 다시 클릭 = 해제, 여러 장 가능
export function pcbPickPlan(M, part, nMech) {
  const st = M.light.step;
  if (part >= nMech) {
    if (M.light.kind !== 'step' || !st || st.fromMech || st.virtual) return { err: '기구 도면 부품을 클릭하세요' };
    const i = part - nMech;
    if (st.leds?.includes(i)) return { err: 'LED 는 PCB 가 될 수 없음 — PCB 를 클릭하세요' };
    return { stepPcb: i === st.pcb ? -1 : i };
  }
  if (M.parts[part]?.role === 'light') return { err: 'LED 는 PCB 가 될 수 없음 — PCB 를 클릭하세요' };
  if (M.observe?.faces?.some((f) => f.part === part)) return { err: '관측면 부품은 PCB 가 될 수 없음' };
  const ids = M.parts.map((p, i) => (p.role === 'pcb' ? i : -1)).filter((i) => i >= 0), k = ids.indexOf(part);
  if (k >= 0) ids.splice(k, 1); else ids.push(part);
  return { ids: ids.sort((a, b) => a - b) };
}
// 지금 PCB 이름들(도면 부품 + LED STEP 파일의 PCB)
export function pcbNames(M) {
  const st = M.light?.kind === 'step' ? M.light.step : null;
  const N = partNames(M.parts ?? []);
  return [...(M.parts ?? []).map((p, i) => (p.role === 'pcb' ? N[i] : null)).filter((x) => x != null), ...(st && !st.fromMech && st.pcb >= 0 ? ['LED STEP PCB'] : [])];
}
// PCB 빛 계산 제외(2026-11-05) — 도면 PCB = 부품의 untrace, LED STEP PCB = light.pcbOff(job.composeScene)
export function setPcbOff(M, on) {
  for (const p of M.parts ?? []) if (p.role === 'pcb') { if (on) p.untrace = true; else delete p.untrace; }
  if (on && M.light?.kind === 'step' && M.light.step && !M.light.step.fromMech && M.light.step.pcb >= 0) M.light.pcbOff = true; else if (M.light) delete M.light.pcbOff;
}
export function pcbAllOff(M) {
  const parts = (M.parts ?? []).filter((p) => p.role === 'pcb'), st = M.light?.kind === 'step' ? M.light.step : null, sp = !!st && !st.fromMech && st.pcb >= 0;
  return (parts.length > 0 || sp) && parts.every((p) => p.untrace) && (!sp || !!M.light.pcbOff);
}
const numberPcb = (parts) => {   // 한 장 = PCB · 여러 장 = PCB 1, PCB 2 … (사용자가 바꾼 이름은 그대로)
  const n = parts.filter((p) => p.role === 'pcb').length; let k = 0;
  return parts.map((p) => { if (p.role !== 'pcb') return p; k++; return p.pcbOrig?.name !== p.name && !/^PCB( \d+)?$/.test(p.name) ? p : { ...p, name: n > 1 ? `PCB ${k}` : 'PCB' }; });
};
// ids = PCB 인 부품 번호 — 그 밖의 PCB 는 원래대로. 이미 PCB 인 부품은 고친 반사율을 유지
export function syncPcb(parts, ids) { const S = new Set(ids); return numberPcb(parts.map((p, i) => (S.has(i) ? markPcb(p) : unmarkPcb(p)))); }

// 반사 소재·특수 처리 표시(spec P4 §2.3d)는 면 처리가 기본값으로 돌아가므로 해제
export function setPartMaterial(part, kind) {
  const material = defaultMaterial(kind), { reflMaterial, coating, finishKeep, ...rest } = part;
  return { ...rest, material, finish: finishForMaterial(material), faceFinish: {} };
}

// 자동 지정 전후의 광학 속성만 보관한다. 사용자가 변경한 값과 최적화 결과는 복원하지 않는다.
// matOrig = 바꾸기 전 소재·면 처리(2026-12-25) — 관측면을 잘못 눌렀다가 고치면 restoreAutoPart 로 되돌림
const MAT_KEYS = ['material', 'finish', 'faceFinish', 'reflMaterial', 'coating', 'finishKeep'];
const matOf = (part) => Object.fromEntries(MAT_KEYS.filter((k) => part[k] !== undefined).map((k) => [k, part[k]]));
// 기존 파일은 matAssigned 없이 PC Milky 3.0만 자동 지정했다.
export function recordAutoMaterial(part, assigned) {
  return { ...assigned, matAuto: true, matOrig: structuredClone(matOf(part)), matAssigned: structuredClone(matOf(assigned)) };
}
export function autoMilkyPart(part) {
  const { matKeep, ...p } = setPartMaterial(part, 'milky');
  return { ...p, material: { ...p.material, milky: 3, resin: 'PC' }, matAuto: true, matOrig: structuredClone(matOf(part)) };
}
// 자동으로 바꾼 부품을 원래 소재로. 자동으로 넣은 값 그대로가 아니면(사용자·최적화가 고침, 옛 파일이라 원래 값을 모름) null = 건드리지 않음
export function restoreAutoPart(part) {
  if (!part?.matAuto || !part.matOrig) return null;
  const { matAuto, matOrig, matAssigned, matFirst, ...p } = part;
  for (const k of MAT_KEYS) delete p[k];
  const orig = { ...p, ...structuredClone(matOrig) }, auto = matAssigned ?? matOf(autoMilkyPart(orig)), now = matOf(part);
  if (MAT_KEYS.some((k) => JSON.stringify(auto[k]) !== JSON.stringify(now[k]))) return null;
  return matFirst && JSON.stringify(matFirst) !== JSON.stringify(auto.material) ? { ...orig, matFirst } : orig;   // 처음 지정한 소재가 자동 값이었으면 그 기록도 지움
}
// 사용자가 소재를 고른 뒤의 부품(소재 바꾸기는 그대로) — 자동 표시를 지우고, 불투명이면 matKeep(광경로 위라도 다시 자동으로 바꾸지 않음)
export function userMaterialPart(part) {
  const { matAuto, matKeep, matOrig, matAssigned, ...p } = part;
  return p.material?.kind === 'opaque' ? { ...p, matKeep: true } : p;
}

export function setPartMaterialParam(part, key, value) {
  return { ...part, material: { ...part.material, [key]: value } };
}

// face = null 이면 부품 기본 면 처리, 숫자면 그 면만 덮어쓰기(finish = null 이면 덮어쓰기 해제)
export function setPartFinish(part, face, finish) {
  if (face == null) return { ...part, finish: finish && { ...finish } };
  const faceFinish = { ...part.faceFinish };
  if (finish == null) delete faceFinish[face]; else faceFinish[face] = { ...finish };
  return { ...part, faceFinish };
}

export function resolveFinish(part, face) { return part.faceFinish?.[face] ?? part.finish; }

// 빛이 내부로 들어가는 소재의 굴절률(불투명이면 null)
export function partIndex(material) {
  return material.kind === 'opaque' ? null : materialN(material);
}

export function validatePart(part) {
  const e = [], m = part.material ?? {};
  if (!PART_KINDS[m.kind]) e.push(`소재 종류 오류: ${m.kind}`);
  if (m.kind === 'milky' && !(m.milky >= 0 && m.milky <= 10)) e.push('Milky 는 0~10');
  if (m.kind === 'clear' || m.kind === 'whiteTrans') {
    if (!(m.T > 0 && m.T <= 1)) e.push('투과율은 0 초과 100% 이하');
    if (!(m.tRef > 0)) e.push('기준 두께는 0 초과');
  }
  if (m.resin != null && !RESIN_N[m.resin]) e.push(`수지 오류: ${m.resin}`);
  if (m.n != null && !(m.n >= 1.2 && m.n <= 2.5)) e.push('굴절률은 1.2 ~ 2.5');
  for (const f of [part.finish, ...Object.values(part.faceFinish ?? {})]) {
    const k = FINISH_KINDS[f?.kind];
    if (!k) e.push(`면 처리 오류: ${f?.kind}`);
    else if (k.hasR && !(f.R >= 0 && f.R <= 1)) e.push(`${k.label} 반사율은 0~100%`);
  }
  return e;
}
