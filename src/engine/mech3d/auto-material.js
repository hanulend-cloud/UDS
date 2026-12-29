// 새 STEP에서 광원과 관측면을 지정한 뒤, 미지정 부품에만 계산용 초기값을 넣는다.
// 축 방향은 도광체를, 출광면 법선과 직교하는 방향은 바닥·벽을 구별하는 데 쓴다.
// 이 광선은 부품 분류 전용이다. 광학 계산은 기존 추적기가 담당한다.
import { meshVolume } from './mesh.js';
import { intersectRay } from './bvh.js';
import { opaqueOnPath } from './checks.js';
import { faceInfo } from './led-detect.js';
import { isUntraced } from './scene3d.js';
import { applyClearEntry, CLEAR_BASE, defaultMaterial, finishForMaterial, matchSurface, recordAutoMaterial, restoreAutoPart } from './materials.js';
import { DEFAULT_FINISH_CATALOG } from './housing-led.js';

const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const sub = (a, b) => a.map((x, k) => x - b[k]);
const move = (p, d, t) => p.map((x, k) => x + d[k]*t);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = v => v.map(x => x / Math.hypot(...v));
const eligible = p => p && !isUntraced(p) && p.role !== 'pcb' && p.material?.kind === 'opaque'
  && !p.reflMaterial && !p.coating && !p.matKeep && !p.matAuto && !p.matFirst;

function assign(p, role, catalog) {
  let q;
  if (role === 'diffuser') q = matchSurface({ ...p, material: { ...defaultMaterial('milky'), milky: 3 } });
  else if (role === 'guide') {
    const clear = { ...p, material: defaultMaterial('clear') };
    q = matchSurface(applyClearEntry(clear, CLEAR_BASE.find(e => e.id === 'PMMA')));
  } else {
    const entry = catalog.find(e => e.id === role && !e.special && Number.isFinite(e.R));
    if (!entry) return null;
    q = matchSurface(p, entry);
  }
  // 초기값과 다른 표면은 이전 버전에서 직접 지정한 것으로 간주. 면별 덮어쓰기는 항상 보존.
  const f = finishForMaterial(p.material);
  if (p.finishKeep || (p.finish && (p.finish.kind !== f.kind || p.finish.R !== f.R))) {
    q.finish = p.finish;
    if (p.finishKeep) q.finishKeep = true;
  }
  return recordAutoMaterial(p, q);
}

// LED·추적 제외 부품을 건너뛰고 가장 가까운 구조물까지 검사한다.
function firstPart(rt, parts, pos, dir, limit, skip) {
  let t = 1e-5, prev = -1;
  for (let n = 0; n < 48; n++) {
    const h = intersectRay(rt.bvh, ...pos, ...dir, t, limit, prev);
    if (!h) break;
    const i = rt.combined.partOf[h.tri], p = parts[i];
    if (p && !isUntraced(p) && !skip.has(i)) return i;
    t = h.t + 1e-6;
    prev = h.tri;
  }
  return -1;
}

function inferRoles(rt, parts, emitters, faces, dir) {
  const observed = new Set(faces.map(f => f.part));
  const path = new Set(opaqueOnPath({ rt, mspec: { parts }, emitters, obsParts: observed }));
  const roles = new Map(), walls = new Map(), backs = new Map(), guides = new Set();
  const face = faces[0], mesh = rt.parts[face.part];
  if (!mesh) return null;
  const info = faceInfo(mesh, face.face);
  if (!info) return null;
  const normal = dir ?? info.n;
  if (Math.hypot(...normal) < 0.5) return null;
  const up = unit(normal), side = unit(cross(up, Math.abs(up[0]) < 0.9 ? [1,0,0] : [0,1,0]));
  const center = [0,1,2].map(k => emitters.reduce((s,e) => s + e.pos[k], 0) / emitters.length);
  const through = new Set([...observed, ...path]);
  parts.forEach((p,i) => { if (p.material.kind !== 'opaque') through.add(i); });
  for (const e of emitters) {
    const gap = dot(sub(info.c, e.pos), up);
    if (!(gap > 0)) continue;
    // 측면 입광이면 LED 정면의 첫 부품 중 관측면까지 이어지는 부품만 도광체로.
    if (Math.abs(dot(e.axis, up)) < 0.5) {
      const i = firstPart(rt, parts, e.pos, e.axis, Infinity, observed);
      if (path.has(i) && !observed.has(i)) guides.add(i);
    }
    // LED와 출광면 사이에서 벽을 찾는다. 링이면 안쪽·바깥쪽을 함께 검사.
    const v = sub(e.pos, center), radial = move(v, up, -dot(v, up));
    const u = Math.hypot(...radial) > 1e-5 ? unit(radial) : side;
    const origin = move(e.pos, up, gap * 0.35), hits = new Set();
    for (const d of [u, cross(up, u)]) for (const sign of [-1,1]) {
      const i = firstPart(rt, parts, origin, d.map(x => sign*x), 3*gap, through);
      if (eligible(parts[i])) hits.add(i);
    }
    // 입광구 턱도 직선 일부와 만난다. LED 아래까지 감싼 같은 부품이면 하우징이다.
    const back = firstPart(rt, parts, e.pos, up.map(x => -x), gap, observed);
    if (eligible(parts[back])) backs.set(back, (backs.get(back) ?? 0) + 1);
    for (const i of hits) walls.set(i, (walls.get(i) ?? 0) + 1);
  }
  // 여러 LED가 공유하는 벽/바닥만 대상으로 한다. 작은 보스나 나사 한 개는 제외한다.
  const threshold = Math.ceil(emitters.length * 0.4);
  for (const i of path) roles.set(i, 'diffuser');
  for (const hits of [walls, backs]) {
    for (const [i, n] of hits) if (n >= threshold) roles.set(i, 'abs-white');
  }
  for (const i of guides) roles.set(i, 'guide');
  // 이름은 빛이 닿는 부품에서만 보조 단서로 쓴다. 이름 없는 새 STEP도 같은 방식으로 처리.
  for (const [i, role] of roles) {
    const name = parts[i].name ?? '';
    if (/차광|light[ _-]?shield|baffle/i.test(name)) roles.set(i, 'abs-black');
    else if (/반사판|반사시트|reflector/i.test(name)) roles.set(i, 'pc-hr');
    else if (role === 'diffuser' && /도광|light[ _-]?guide|\bLGP\b/i.test(name)) roles.set(i, 'guide');
  }
  return roles;
}

// 자동 지정 직후 상태 그대로인 부품만 다시 분류한다. 관측면을 고친 경우에는 경로 밖으로 빠진 부품도 복원.
export function autoMaterialPlan({ rt, mspec, emitters = [], dir, catalog = DEFAULT_FINISH_CATALOG, restore = false }) {
  const faces = mspec.observe?.faces, changes = [];
  if (!rt || !faces?.length || !emitters.length) return changes;
  const originals = mspec.parts.map(p => isUntraced(p) || p.role === 'pcb' ? null : restoreAutoPart(p));
  const parts = mspec.parts.map((p,i) => originals[i] ?? p);
  if (!parts.some(eligible)) return changes;
  const roles = inferRoles(rt, parts, emitters, faces, dir ?? mspec.observe.dir);
  if (!roles) return changes;
  return materialChanges(mspec.parts, parts, roles, catalog, restore);
}

function materialChanges(current, parts, roles, catalog, restore) {
  const changes = [];
  parts.forEach((p,i) => {
    if (!eligible(p)) return;
    const role = roles.get(i), before = current[i];
    if (!role) {
      if (restore && before !== p) changes.push({ i, before, after: p, role: 'restore' });
      return;
    }
    const after = assign(p, role, catalog);
    if (!after || (before !== p && JSON.stringify(after.matAssigned) === JSON.stringify(before.matAssigned))) return;
    changes.push({ i, before, after, role });
  });
  return changes;
}

// 새 STEP 최초 1회. 소재 분류에만 쓸 출광면을 찾고 실제 관측면·광원 설정은 바꾸지 않는다.
// LED가 없는 단순 평판은 옆 4면과 뒤를 같은 하우징이 감싸는지 확인한다.
const negate = v => v.map(x => -x);
const none = new Set();
function plate(mesh, face) {
  const f = faceInfo(mesh, face);
  if (!f || f.degenerate) return null;
  const P = mesh.positions;
  let depth = 0;
  for (let j = 0; j < P.length; j += 3) {
    const z = (f.c[0]-P[j])*f.n[0] + (f.c[1]-P[j+1])*f.n[1] + (f.c[2]-P[j+2])*f.n[2];
    if (z < -0.01) return null;
    depth = Math.max(depth, z);
  }
  // 면이 넓고 얇으며 단면적이 대체로 일정한 판. 속이 빈 케이스의 밑면은 제외한다.
  const ratio = Math.abs(mesh.volume ?? meshVolume(P, mesh.triangles)) / (depth * f.area);
  if (!(depth > 0 && depth < 0.45 * Math.min(...f.size) && ratio > 0.75 && ratio < 1.25)) return null;
  return { ...f, mid: move(f.c, f.n, -depth/2), depth };
}
function broadPlate(mesh) {
  // 복잡한 그릴 등을 도광판으로 추정하지 않는다.
  if (mesh.faceCount > 64) return null;
  let best = null;
  for (let i = 0; i < mesh.faceCount; i++) {
    const f = plate(mesh, i);
    if (f && (!best || f.area > best.area)) best = f;
  }
  return best;
}

function enclosedPlate(rt, parts) {
  if (parts.length !== 2 || parts.some(p => p.role === 'pcb' || isUntraced(p))) return null;
  for (const i of [0, 1]) {
    const f = broadPlate(rt.parts[i]);
    if (!f) continue;
    const other = 1-i, skip = new Set([i]);
    const u = f.xAxis ?? unit(cross(f.n, Math.abs(f.n[0]) < .9 ? [1,0,0] : [0,1,0]));
    const v = cross(f.n, u);
    for (const dir of [f.n, negate(f.n)]) {
      if (firstPart(rt, parts, f.mid, dir, Infinity, skip) !== -1) continue;
      const back = intersectRay(rt.bvh, ...f.mid, ...negate(dir), f.depth/2 + 0.01);
      if (!back || rt.combined.partOf[back.tri] !== other) continue;
      const inside = move(f.mid, dir, -(f.depth/2 + back.t)/2);
      if ([u, negate(u), v, negate(v)].every(d => firstPart(rt, parts, inside, d, Math.max(...f.size), none) === other)) {
        return new Map([[i, 'diffuser'], [other, 'abs-white']]);
      }
    }
  }
  return null;
}

// LED 축 연장선이 마지막으로 나가는 바깥 면. 뒤쪽도 열린 경우에는 추정을 보류한다.
function exitFace(rt, parts, pos, dir) {
  let t = 1e-5, last = null;
  for (let n = 0; n < 48; n++) {
    const h = intersectRay(rt.bvh, ...pos, ...dir, t);
    if (!h) return last;
    const part = rt.combined.partOf[h.tri];
    if (!isUntraced(parts[part])) last = { part, face: rt.combined.faceOf[h.tri] };
    t = h.t + 1e-6;
  }
  return null;
}
function consensus(items) {
  const votes = new Map();
  for (const f of items) {
    if (!f) continue;
    const k = f.part + '/' + f.face;
    const n = (votes.get(k) ?? 0) + 1;
    if (n >= items.length * 0.75) return f;
    votes.set(k,n);
  }
  return null;
}
function inferOutlet(rt, parts, emitters) {
  const visible = (f, dir) => {
    if (!f || parts[f.part].role === 'pcb') return false;
    const p = plate(rt.parts[f.part], f.face);
    return p && dot(p.n, dir) > 0.8;
  };
  // 직하형 및 링은 발광 방향과 평행한 출광 방향이 일치한다.
  const out = consensus(emitters.map(e => exitFace(rt, parts, e.pos, e.axis)));
  if (out) {
    const f = plate(rt.parts[out.part], out.face);
    if (f && parts[out.part].role !== 'pcb' && emitters.every(e => dot(e.axis, f.n) > 0.8)) return out;
  }
  // 양끝/한쪽에서 쏘면 LED 정면에 같은 도광체가 있고, 판의 양쪽 중 한쪽에만 얇은 덮개가 있어야 한다.
  const guide = consensus(emitters.map(e => {
    const part = firstPart(rt, parts, e.pos, e.axis, Infinity, none);
    return part >= 0 ? { part } : null;
  }));
  if (!guide || parts[guide.part].role === 'pcb') return null;
  const g = broadPlate(rt.parts[guide.part]);
  if (!g || !emitters.every(e => Math.abs(dot(g.n, e.axis)) < 0.5)) return null;
  const covers = [];
  for (const dir of [g.n, negate(g.n)]) {
    const f = exitFace(rt, parts, g.mid, dir);
    if (f && f.part !== guide.part && visible(f, dir)) covers.push(f);
  }
  return covers.length === 1 ? covers[0] : null;
}

export function newStepMaterialPlan({ rt, mspec, emitters = [], catalog = DEFAULT_FINISH_CATALOG }) {
  if (!rt || mspec.observe.faces.length || !mspec.parts.some(eligible)) return [];
  if (!emitters.length) {
    const roles = enclosedPlate(rt, mspec.parts);
    return roles ? materialChanges(mspec.parts, mspec.parts, roles, catalog, false) : [];
  }
  const face = inferOutlet(rt, mspec.parts, emitters);
  if (!face) return [];
  const probe = { ...mspec, observe: { faces: [face] } };
  return autoMaterialPlan({ rt, mspec: probe, emitters, catalog });
}
