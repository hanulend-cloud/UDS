// 3D 기구 런타임 — spec 2026-10-14 §3. 메쉬·BVH 는 여기(메모리 + IndexedDB), 사용자 지정(소재·면 처리·접촉면)은 spec.mech3d(JSON 저장).
import { ringMesh } from './ring-cavity.js';
import { combineParts, bounds } from './mesh.js';
import { buildBvh, refitBvh } from './bvh.js';
import { findContacts } from './contacts.js';
import { defaultPart } from './materials.js';
import { defaultLight, defaultObserve, defaultChecks } from './defs.js';
import { scaleMoveMesh, isIdentityXform } from './xform.js';
import { heightsFor, deformPart, refinedFor, lineVarH, bumpCenters } from './shape-opt.js';

let raw = null, xkey = '', pmemo = [];   // raw = 불러온 원본 장면(변환 전) — IndexedDB 에는 원본만 보관. pmemo[i] = { raw, key, mesh } 부품별 메모(다른 부품만 바뀌면 다시 안 만듦)
let scene = null;   // { name, parts: [{ positions, triangles, faceIds, faceCount, volume, bvh }], combined, bvh }

// 전역을 바꾸지 않는 장면 메쉬 생성(계산 작업용) — 부품별 BVH + 결합 메쉬 + 결합 BVH
// pre = Worker 가 미리 만든 { parts(BVH 포함), combined, bvh }(scene-prep) — 있으면 그대로 씀(화면 스레드에서 다시 만들지 않음)
export function buildSceneMesh(name, rawParts, pre = null, previousBvh = null) {
  if (pre?.combined && pre?.bvh) return { name, parts: pre.parts, combined: pre.combined, bvh: pre.bvh };
  const parts = rawParts.map((p) => (p.bvh ? p : { ...p, bvh: buildBvh(p.positions, p.triangles) }));
  const combined = combineParts(parts);
  return { name, parts, combined, bvh: previousBvh ? refitBvh(combined.positions, combined.triangles, previousBvh) : buildBvh(combined.positions, combined.triangles) };
}
// 빛 추적용(계산 Worker) — 합친 메쉬와 합친 BVH 하나만. 부품별 BVH 는 추적에 안 씀(부품마다 또 만들면 Worker 15개 몫만큼 메모리·시간 낭비)
// prev = 앞 장면의 결과 — 삼각형 연결이 같으면(LED·형상 후보처럼 점만 움직임) BVH 를 다시 만들지 않고 상자만 고침(refit).
//   173만 삼각형 재구축 = 이 PC 9초, 느린 PC Worker 여럿 동시면 60초 넘어 'scene 60초' 로 멈췄음(2026-11-14). 구조는 처음 만든 것을 계속 씀(고친 것을 또 고치지 않음)
const sameTopo = (a, b) => { if (!a || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
export function buildTraceMesh(name, parts, prev = null) {
  const combined = combineParts(parts);
  const reuse = prev?.bvh?.meta && sameTopo(prev.combined?.triangles, combined.triangles);
  return { name, parts, combined, bvh: reuse ? refitBvh(combined.positions, combined.triangles, prev.bvh) : buildBvh(combined.positions, combined.triangles) };
}
export function setMech3dMesh(name, rawParts, pre = null) {
  raw = buildSceneMesh(name, rawParts, pre); raw.raw = raw; xkey = ''; pmemo = [];
  scene = raw;
  return scene;
}
// 도면 추가(Import) — 원본 부품 뒤에 붙임(기존 부품 번호 유지). 반환: 추가된 첫 부품 번호. 뒤이어 applyPartMods 로 기존 수정을 다시 반영
export function appendMech3dMesh(addParts) {
  const base = raw.parts.length, name = raw.name;
  raw = buildSceneMesh(name, [...raw.parts, ...addParts]); raw.raw = raw; xkey = '';
  scene = raw;
  return base;
}
// 현재 장면(부품 크기·위치 조절 반영). scene.raw = 원본 장면(같은 기구인지 비교용)
export function getMech3d() { return scene; }
export function clearMech3d() { scene = raw = null; xkey = ''; pmemo = []; }
// 부품 변경 = 크기·위치(xform) → 형상(shapeMod, P4 ③) 순서. mods[i] = spec.mech3d.parts[i](xform·shapeMod 필드만 봄). 반환: 바뀌었는지
export function applyPartMods(mods) {
  if (!raw) return false;
  const xs = raw.parts.map((_, i) => {
    if (mods?.[i]?.removed) return { del: true };   // 삭제한 부품(2026-12-22) = 빈 메시(번호 유지 — 빛·간섭·선택에서 빠짐)
    const x = isIdentityXform(mods?.[i]?.xform) ? null : mods[i].xform, s = mods?.[i]?.shapeMod ?? null;
    const ring=mods?.[i]?.ringMod ?? null;
    return x || s || ring ? { x, s, ring } : null;
  });
  const key = JSON.stringify(xs);
  if (key === xkey) return false;
  xkey = key;
  if (xs.every((x) => !x)) { scene = raw; return true; }
  const parts = raw.parts.map((p, i) => {
    if (!xs[i]) return p;
    if (xs[i].del) return { ...p, positions: new Float32Array(0), triangles: new Uint32Array(0), faceIds: new Int32Array(0), volume: 0, bvh: null, removed: true };
    const k = JSON.stringify(xs[i]), c = pmemo[i];
    if (c && c.raw === p && c.key === k) return c.mesh;
    let m = xs[i].ring ? ringMesh(p,xs[i].ring) : p;
    if (xs[i].x) { const b = bounds(m.positions); m = scaleMoveMesh(m, xs[i].x, [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]); }
    const s = xs[i].s;
    if (s) {
      const H = heightsFor(m, s.frame, s.cell ?? 0.5);
      if (H.non25 > 0.02) console.warn(`부품 ${i}: 관측 방향 비 2.5D ${(H.non25 * 100).toFixed(1)}% — 형상 변경(shapeMod) 건너뜀`);
      else m = deformPart(refinedFor(m, s.frame, bumpCenters(s), s.R, Math.max(0.1, s.R / 8), lineVarH(s)), s.frame, H, s);
    }
    if (!m.bvh) m = { ...m, bvh: buildBvh(m.positions, m.triangles) };
    pmemo[i] = { raw: p, key: k, mesh: m };
    return m;
  });
  scene = buildSceneMesh(raw.name, parts, null, scene?.bvh); scene.raw = raw;
  return true;
}
// 구 호출(크기·위치만) — xforms[i] → { xform }
export const applyPartXforms = (xforms) => applyPartMods((xforms ?? []).map((x) => ({ xform: x })));
// 현재 장면으로 접촉면을 다시 찾는다 — 같은 면 쌍은 사용자가 고른 모드(접촉/공기층)를 유지
export function redetectContacts(old = [], changedPart = null) {
  const mode = new Map(old.map((c) => [`${c.a}|${c.faceA}|${c.b}|${c.faceB}`, c.mode]));
  const withMode = (c) => ({ ...c, mode: mode.get(`${c.a}|${c.faceA}|${c.b}|${c.faceB}`) ?? 'contact' });
  if (!Number.isInteger(changedPart) || changedPart < 0 || changedPart >= scene.parts.length) return findContacts(scene.parts).map(withMode);
  const keep = old.filter((c) => c.a !== changedPart && c.b !== changedPart).map((c) => ({ ...c })), found = [];
  for (let j = 0; j < scene.parts.length; j++) {
    if (j === changedPart) continue;
    for (const c of findContacts([scene.parts[changedPart], scene.parts[j]])) {
      const q = changedPart < j
        ? { ...c, a: changedPart, b: j }
        : { ...c, a: j, faceA: c.faceB, b: changedPart, faceB: c.faceA };
      found.push(withMode(q));
    }
  }
  return [...keep, ...found].sort((a, b) => a.a - b.a || a.b - b.b || a.faceA - b.faceA || a.faceB - b.faceB);
}

// 도면 추가 뒤 접촉면 — 기존 목록은 그대로, 기존↔새 부품 쌍만 찾음. pre = 새 파일 안의 접촉면(새 파일 번호, Worker 결과). 없으면 새 부품끼리도 찾음
export function contactsWithAdded(old = [], base, pre = null, opts = {}) {
  const inner = (pre ?? []).map((c) => ({ ...c, a: c.a + base, b: c.b + base, mode: 'contact' }));
  const found = findContacts(scene.parts, { ...opts, pair: (a, b) => b >= base && (!pre || a < base) }).map((c) => ({ ...c, mode: 'contact' }));
  return [...old, ...inner, ...found].sort((a, b) => a.a - b.a || a.b - b.b || a.faceA - b.faceA || a.faceB - b.faceB);
}

// 새로 불러온 기구의 사용자 지정 초기값(spec.mech3d)
// contacts = Worker 가 미리 찾은 접촉면(없으면 여기서 찾음)
export function initialMech3dSpec(contacts = null) {
  if (!scene) return null;
  return {
    name: scene.name,
    parts: scene.parts.map((p, i) => {
      const b = bounds(p.positions);
      return { ...defaultPart(i, `부품 ${i + 1}`, p.volume), size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]] };
    }),
    contacts: (contacts ?? findContacts(scene.parts)).map((c) => ({ ...c, mode: 'contact' })),
    light: defaultLight(), observe: defaultObserve(), checks: defaultChecks(),
  };
}

// 빈 새 프로젝트 — 부품 0개 장면과 기본 설정. 저장소에는 넣지 않음(새로고침·프로젝트 열기 때 여기서 다시 만듦)
export function setBlankMech3d() {
  const s = setMech3dMesh('새 프로젝트', []);
  return { name: s.name, parts: s.parts, spec: initialMech3dSpec([]) };
}

// ---- IndexedDB 보관(브라우저 전용) — L3 몸체와 같은 DB, 다른 키 ----
const DB = 'uds-shape', STORE = 'body', KEY = 'mech3d';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function saveMech3dIDB() {
  if (typeof indexedDB === 'undefined' || !raw) return;
  const d = await idb();
  const parts = raw.parts.map(({ positions, triangles, faceIds, faceCount, volume }) => ({ positions, triangles, faceIds, faceCount, volume }));
  await new Promise((res, rej) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ name: raw.name, parts }, KEY);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
// 복원 때 장면 준비를 Worker 에서(브라우저) — Worker 가 없거나 실패하면 null(화면 스레드에서 만듦)
export function prepInWorker(parts, opts = {}) {
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  return new Promise((res) => {
    let w; try { w = new Worker(new URL('./mech3d-worker.js', import.meta.url), { type: 'module' }); } catch { res(null); return; }
    w.onmessage = (m) => { if (m.data.stage) return; w.terminate(); res(m.data.prep ?? null); };
    w.onerror = () => { w.terminate(); res(null); };
    w.postMessage({ prep: parts.map(({ positions, triangles, faceIds, faceCount, volume }) => ({ positions, triangles, faceIds, faceCount, volume })), opts });
  });
}
export async function loadMech3dIDB() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const d = await idb();
    const v = await new Promise((res, rej) => { const r = d.transaction(STORE).objectStore(STORE).get(KEY); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return v ? setMech3dMesh(v.name, v.parts, await prepInWorker(v.parts)) : null;
  } catch { return null; }
}

// ---- LED STEP(PCB + LED) 메쉬 — 원본(변환 전) 보관, 위치 맞춤은 spec.mech3d.light.step.offset/rot ----
let ledScene = null;   // { name, parts: [{ positions, triangles, faceIds, faceCount, volume }] }
export function setLedMesh(name, parts) { ledScene = { name, parts }; return ledScene; }
export function getLedMesh() { return ledScene; }
export function clearLedMesh() { ledScene = null; }
export async function saveLedIDB() {
  if (typeof indexedDB === 'undefined' || !ledScene) return;
  const d = await idb();
  await new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(ledScene, 'mech3d-led'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
export async function loadLedIDB() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const d = await idb();
    const v = await new Promise((res, rej) => { const r = d.transaction(STORE).objectStore(STORE).get('mech3d-led'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return v ? setLedMesh(v.name, v.parts) : null;
  } catch { return null; }
}
