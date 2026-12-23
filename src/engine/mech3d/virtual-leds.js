// LED STEP 가상 배치 — spec P4 §2.2a. 기준 LED(제외 안 된 첫 LED)의 몸체·발광점을 관측 라인 위 개수·피치 위치로 복사한다.
// 라인 좌표 (s, w, h) 중 w·h 는 기준 값 유지, 접선 각 차이만큼 관측 방향 d 축으로 회전. 원래 LED 몸체(제외 포함)는 빼고 PCB·기타는 유지.
// parts: LED STEP 부품(월드 좌표 = offset·rot 적용 뒤), step: light.step, 반환 { parts, leds, pcb, emitters, ref }
import { ledSPositions, clampRowGap, rowOffsets, wrapS, normalizeLedPositions } from './placement.js';
import { adjustEmitters, adjustBodies } from './led-adjust.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 점 p 를 점 c 를 지나는 단위축 k 둘레로 각 a 만큼(Rodrigues)
export function rotateAbout(p, c, k, a) {
  const v = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], cs = Math.cos(a), sn = Math.sin(a), kd = dot(k, v);
  const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return [0, 1, 2].map((i) => c[i] + v[i] * cs + x[i] * sn + k[i] * kd * (1 - cs));
}
const rotDir = (d, k, a) => rotateAbout(d, [0, 0, 0], k, a);
// 점 P 에서 방향 d 로 기준 발광점 em 의 PCB 면(법선 = em.axis)까지 옮긴 점 — d 가 면과 거의 나란하면(|d·n| < 0.2) 그대로
function onPcb(P, d, em) {
  const al = Math.hypot(...em.axis) || 1, n = em.axis.map((v) => v / al), dn = dot(d, n);
  if (Math.abs(dn) < 0.2) return P;
  const t = dot([em.pos[0] - P[0], em.pos[1] - P[1], em.pos[2] - P[2]], n) / dn;
  return [P[0] + t * d[0], P[1] + t * d[1], P[2] + t * d[2]];
}
const angle = (line, s) => { const [tx, ty] = line.tangentAt(s); return Math.atan2(ty, tx); };

// 가상 배치 기준 발광점 — 확인 필요·제외가 아닌 첫 발광점(엔진·UI 공통 규칙). 없으면 null
export function stepRefEmitter(step) {
  const ex = new Set(step?.excluded ?? []);
  return (step?.emitters ?? []).find((e) => !e.needsCheck && !ex.has(e.part)) ?? null;
}
// 자동 배치만 사용한다. 현재 실장 상태를 기준으로 삼고, 원본 STEP이나
// 기존 수동 배치를 읽을 때는 저장된 회전과 개별 높이 보정을 그대로 둔다.
export function ledMounts(line, emitters, step = null) {
  const ref = step && stepRefEmitter(step);
  const sw = pos => line.toSW(...line.to2D(pos));
  const [s0, w0] = ref ? sw(ref.pos) : [0, 0];
  return emitters.map(e => {
    const [s, w] = sw(e.pos);
    const source = step?.virtual ? e.mount?.source ?? ref.part : e.part;
    // 과거 파일에서 이미 돌아가 있던 몸체는 기존 자세만 재현한다.
    const turn = step?.virtual ? e.mount?.turn ?? angle(line, e.s) - angle(line, s0) : 0;
    const mount = { z: e.pos[2], axis: [...e.axis], ...(e.xAxis ? { xAxis: [...e.xAxis] } : {}),
      ...(step ? { source, turn } : {}) };
    return { s, w: w - w0, mount };
  });
}

// 휜 경로(링·곡선)인지 — 접선 방향이 자리마다 다름
const curvedLine = (line) => { const a0 = angle(line, 0); for (let i = 1; i < 16; i++) { const d = angle(line, (line.length * i) / 16) - a0; if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 1e-3) return true; } return false; };
// 경로를 따라 da 만큼 돌린 자세(높이는 그대로)
function turnMount(line, mount, da) {
  if (Math.abs(da) < 1e-9) return mount;
  const d = line.frame.d;
  return { ...mount, axis: rotDir(mount.axis, d, da), ...(mount.xAxis ? { xAxis: rotDir(mount.xAxis, d, da) } : {}), ...(mount.source != null ? { turn: (mount.turn ?? 0) + da } : {}) };
}
// 후보와 최종 배치가 함께 쓰는 실장 자세. 직선 = 가장 가까운 기존 LED 의 자세 그대로(방향·높이 유지).
// 휜 경로 = LED 가 경로를 따라 돎(2026-12-18 사용자: 링에서는 회전 기능을 살려 둠). 모두 같은 높이·같은 발광 기울기면 첫 LED 하나를 기준으로 돌려 각도가 고르고,
// 섞여 있으면 가장 가까운 LED 를 기준으로 그 자리와의 접선 차이만큼 돌림. 높이(Z)는 늘 유지
export function xyPositions(line, positions, mounts, { lockRotation = false } = {}) {
  if (!mounts?.length) throw new Error('XY 이동 기준 LED가 없습니다.');
  const curved = !lockRotation && curvedLine(line), m0 = mounts[0], tilt = (m) => dot(m.mount.axis, line.frame.d);
  const one = curved && mounts.every((m) => Math.abs(m.mount.z - m0.mount.z) < 0.2 && Math.abs(tilt(m) - tilt(m0)) < 1e-3);
  return positions.map(point => {
    const q = typeof point === 'number' ? { s: point } : point;
    let best = one ? m0 : null, min = Infinity;
    if (!one) for (const m of mounts) {
      const ds = Math.abs(q.s - m.s), dw = (q.w ?? 0) - m.w;
      const dist = (line.closed ? Math.min(ds, line.length - ds) : ds) ** 2 + dw ** 2;
      if (dist < min) { min = dist; best = m; }
    }
    return { s: q.s, w: q.w ?? 0, dz: 0, mount: curved ? turnMount(line, best.mount, angle(line, q.s) - angle(line, best.s)) : best.mount };
  });
}

// count 0 = LED 몸체 없는 부품만(자동설계 ② 후보 지도). positions = s 또는 {s, w}(w = 기준 w0 에서의 오프셋) 목록을 직접(개수·피치·열 대신),
// bodies false = 발광점만(part null). rows 2 → 같은 s 에 w0 − δ, w0 + δ(spec P4 §2.2b).
// adjust = ledAdjust.items | null — 번호(배치 순서) k 의 LED 를 s+ds, 높이 h0+dz 로(spec m3-cad-ui §4a). 발광점 led = 번호
export function virtualLayout({ parts, step, line, count, pitch = 0, positions = null, bodies = true, rows = 1, rowGap = 0, adjust = null }) {
  const em = stepRefEmitter(step);
  if (!em) throw new Error('가상 배치: 기준이 될 LED 가 없음 — LED 발광면을 먼저 지정하세요');
  const ref = em.part, F = line.frame;
  const [x0, y0] = line.to2D(em.pos), [s0, w0] = line.toSW(x0, y0), base0 = line.to3D(x0, y0, 0);
  const h0 = dot([em.pos[0] - base0[0], em.pos[1] - base0[1], em.pos[2] - base0[2]], F.d), a0 = angle(line, s0);
  const ledSet = new Set(step.leds ?? []), keep = [], idx = new Map();
  parts.forEach((m, i) => { if (!ledSet.has(i)) { idx.set(i, keep.length); keep.push(m); } });
  const out = { parts: keep.slice(), leds: [], pcb: step.pcb >= 0 && idx.has(step.pcb) ? idx.get(step.pcb) : -1, emitters: [], ref };
  const ws = rowOffsets(rows, rows === 2 ? clampRowGap(line, rowGap) : 0);
  const P0 = positions ? normalizeLedPositions(line, positions) : count === 0 ? [] : ledSPositions(line, count, pitch).flatMap((s) => ws.map((w) => ({ s, w })));
  for (const [k0, q] of P0.entries()) {
    const it = adjust?.[k0], s = it ? wrapS(line, q.s + it.ds) : q.s, dw = q.w;
    // 관측 라인 점에서 관측 방향 d 로 기준 LED 의 PCB 면(LED 축 ⟂, 기준 발광점을 지남)까지 → 높이 조정(dz)은 d 방향. 관측면과 PCB 가 평행이면 전과 같음.
    // 기울어 있으면(꺾인 확산판) 전에는 관측 좌표 높이 h0 를 그대로 써서 LED 가 PCB 면에서 위아래로 벗어났음(2열 한쪽이 PCB 속 — 간섭, 2026-10-30)
    const mount = q.mount, src = mount ? step.emitters.find(e => e.part === mount.source) : em;
    if (!src) throw new Error('실장 기준 LED를 찾지 못했습니다.');
    const [x, y] = line.fromSW(s, w0 + dw), pp = onPcb(line.to3D(x, y, h0), F.d, src);
    if (mount) pp[2] = mount.z;
    const dz = (q.dz ?? 0) + (it ? it.dz : 0), p = pp.map((v, i) => v + dz * F.d[i]);
    const da = mount ? mount.turn : angle(line, s) - a0;
    const e = mount ? { s, pos: p, axis: mount.axis, xAxis: mount.xAxis, mount }
      : { s, pos: p, axis: rotDir(em.axis, F.d, da), xAxis: em.xAxis ? rotDir(em.xAxis, F.d, da) : em.xAxis };
    if (!bodies) { out.emitters.push({ part: null, ...e }); continue; }
    const body = parts[src.part], P = body.positions, Q = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      const v = [P[i], P[i + 1], P[i + 2]];
      const r = da ? rotateAbout(v, src.pos, F.d, da) : v;
      for (let j = 0; j < 3; j++) Q[i + j] = r[j] + (p[j] - src.pos[j]);
    }
    const { bvh, ...rest } = body, k = out.parts.length;
    out.parts.push({ ...rest, positions: Q });
    out.leds.push(k);
    out.emitters.push({ part: k, led: k0, ...e });
  }
  return out;
}

// 기준 LED 발광점을 라인 위치 s 들로 옮긴 것(몸체 없음) — 자동설계 ② 후보마다 광원 하나. 넘긴 순서 그대로 · 위치마다 하나(2026-11-16):
// 한꺼번에 넘기면 배치 정리(normalizeLedPositions)가 s 순으로 정렬·닫힌 라인은 겹침을 합쳐, 후보 격자(w 줄마다 s 순)와 순서가 어긋났음 — 후보 지도가 뒤섞여 위치 예상값이 모두 0 근처
export const virtualEmittersAt = ({ parts, step, line, positions }) => positions.map((q) => virtualLayout({ parts, step, line, positions: [q], bodies: false }).emitters[0]);

// 원래/가상 배치를 하나로(순수) — step.virtual = { count, pitch, rows?, rowGap? } | null. line 이 없으면 원래 배치로 대신.
// 가상인데 기준 LED 가 없으면 원래 배치 + err. adjust = ledAdjust.items(validAdjust) | null — 원래 배치는 line 이 있어야 적용.
// 반환 { parts, leds, pcb, excluded, emitters(led = 번호), virtual, adjusted, ref?, err? } — adjusted 면 parts 는 조정 반영(월드 좌표)
export function stepLayoutOf({ parts, step, line, adjust = null }) {
  const ex = new Set(step.excluded ?? []), v = step.virtual ?? null, leds = step.leds ?? [];
  const orig = (adj = adjust) => {
    const em = (step.emitters ?? []).filter((e) => !e.needsCheck && !ex.has(e.part)).map((e) => ({ ...e, led: leds.indexOf(e.part) }));
    const r = { parts, leds, pcb: step.pcb ?? -1, excluded: step.excluded ?? [], emitters: em, virtual: null, adjusted: false };
    if (!adj || !line || !Object.keys(adj).length) return r;
    return { ...r, parts: adjustBodies(parts, leds, adj, line, line.frame.d, em), emitters: adjustEmitters(em, adj, line, line.frame.d), adjusted: true };
  };
  if (!v || !line) return orig();
  try {
    // v = { count, pitch, rows?, rowGap? }(자동설계 ② 의 균등 배치) | { positions:[{s,w,dz}] }(STEP 에서 편집한 배치, led-edit.js)
    const r = Array.isArray(v.positions) ? virtualLayout({ parts, step, line, positions: v.positions, adjust })
      : virtualLayout({ parts, step, line, count: v.count, pitch: v.pitch, rows: v.rows ?? 1, rowGap: v.rowGap ?? 0, adjust });
    return { parts: r.parts, leds: r.leds, pcb: r.pcb, excluded: [], emitters: r.emitters, virtual: v, adjusted: !!adjust && Object.keys(adjust).length > 0, ref: r.ref };
  } catch (e) { return { ...orig(null), err: e.message }; }   // 조정은 가상 배치 번호 기준 → 원래 배치에는 적용 안 함
}
