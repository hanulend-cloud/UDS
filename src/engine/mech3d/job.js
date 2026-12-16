// 3D 계산 작업 — spec 2026-10-14 §6. 메인·Worker 공용(순수). 장면 = 기구 부품 + 광원 부품(LED STEP 의 PCB·LED 몸체, 또는 가상 PCB).
import { buildTraceMesh } from './runtime.js';
import { buildTraceScene } from './scene3d.js';
import { transformMesh } from './xform.js';
import { pcbPlaneMesh } from './placement.js';
import { defaultPart, setPartFinish } from './materials.js';
import { LED_BODY_FINISH } from './defs.js';
import { runMC3D, coinFlags } from './mc3d.js';
import { ledSource, combineSources } from './sources.js';
import { makeAccumulator } from './tally.js';
import { rng } from '../l2/mc-slab.js';
import { REC, XR, GPU_PART_MIN } from './gpu-trace.js';

// ledParts 는 변환 전 원본이고 composeScene 이 st.offset/rot 로 변환한다. emitters 는 이미 변환된 좌표여야 한다(xform.transformEmitters).
// rt: 기구 장면(getMech3d()), mspec: spec.mech3d, ledParts: LED STEP 원본 메쉬(없으면 null), line: 인식된 관측 라인(가상 PCB 용)
export function composeScene({ rt, mspec, ledParts, table, db, line, prev = null }) {   // prev = 앞 장면(S) — 기구가 같고 LED 만 움직였으면 BVH 를 고쳐 씀
  const L = mspec.light, extraMeshes = [], extraSpecs = [], solderFin = { kind: 'whiteDiffuse', R: L.pcbR ?? 0.3 };
  const base = rt.parts.length;
  if (L.kind === 'step' && !ledParts) throw new Error('LED STEP 메쉬가 없음 — LED STEP 을 다시 불러오세요');
  if (L.kind === 'step') {
    const st = L.step, ledSet = new Set(st.leds);
    ledParts.forEach((m, i) => {
      extraMeshes.push(transformMesh(m, st.offset, st.rot));
      const spec = setPartFinish(defaultPart(base + i, i === st.pcb ? 'PCB' : `LED ${i}`, 0), null, i === st.pcb ? solderFin : ledSet.has(i) ? LED_BODY_FINISH : { kind: 'whiteDiffuse', R: 0.5 });
      extraSpecs.push(i === st.pcb && L.pcbOff ? { ...spec, untrace: true } : spec);   // PCB 빛 계산 제외
    });
  } else if (L.kind === 'manual' && L.manual.pcb.kind === 'depth') {
    extraMeshes.push(pcbPlaneMesh(line, L.manual.pcb.depth));
    extraSpecs.push(setPartFinish(defaultPart(base, 'PCB', 0), null, solderFin));
  }
  // 합친 BVH 는 LED 까지 합쳐 한 번만(rt 에 합친 메쉬가 없으면 여기서 처음 만듦)
  const rt2 = extraMeshes.length ? buildTraceMesh('job', [...rt.parts, ...extraMeshes], prev?.mesh) : rt.combined ? rt : buildTraceMesh('job', rt.parts, prev?.mesh);
  const S = buildTraceScene(rt2, { ...mspec, parts: [...mspec.parts, ...extraSpecs] }, { table, db });
  S.mesh = rt2;
  if (prev) coinFlags(S, prev);   // 맞붙은 면 표시 — 앞 장면 것을 이어받아 바뀐 근처만 다시(첫 청크 때 처음부터 계산하지 않게)
  return S;
}

// 발광점 목록 → 합친 광원(runJob·runChunk 공용)
export function ledSources(emitters, ledSpec) {
  if (!emitters.length) throw new Error('광원이 없음 — LED 를 지정하세요');
  return combineSources(emitters.map((e) => ledSource({ x: e.pos[0], y: e.pos[1], z: e.pos[2], axis: e.axis, xAxis: e.xAxis, model: ledSpec.model, beam: ledSpec.beam, sizeX: ledSpec.sizeX, sizeY: ledSpec.sizeY })));
}

// 점진 계산 청크 — spec 2026-10-15 m3-cad-ui §4. runMC3D 1회(배치 하나)를 seed 그대로 돌린다.
// runJob 배치 b 와 같은 시드(seed·7919+b)·광자 수를 주면 acc·cnt·ledger 가 비트 단위로 같다(같은 콜백 순서).
// leak: 관측면이 아닌 면으로 탈출한 빛 — 탈출 광자의 마지막 출사 (부품, 면) 별 가중치 합. 출사 기록이 없으면(투과 부품을 거치지 않고 틈으로 바로) '-1|-1'.
// escObs: 마지막 출사가 관측면인 탈출 가중치(방향 무관). Σleak + escObs = ledger.escaped.
// rw = { part, C } | null — 있으면 Milky 부품 경로를 추적(track)해 격자별 지도(rw.acc: 격자 수 × 셀)·Σf·Σf²·n 을 함께 돌려준다(spec P4 §2.1)
// 관측 부품이 빛 계산에서 빠졌는가 → 가상 관측면으로 잼(tally.makeAccumulator). GPU 는 탈출 위치를 돌려주지 않아 이때는 CPU 로
const sumOf = (v) => { let t = 0; for (let k = 0; k < v.length; k++) t += v[k]; return t; };   // obsIn = 관측면(전체)에 집계된 빛 — 도착한 빛 진단용
export const obsVirtual = (S, obs) => !!S.off && (obs.faces ?? []).some((f) => S.off[f.part]);
// 확산 관측면(2026-11-30 사용자: 확산면과 광택면에서 퍼짐이 다르게) — 부품 안에서 산란(Milky·반투과)하거나 백색 확산 반사 표면이면
// 어느 방향에서 온 빛이든 그 자리에서 퍼지므로 전체 각도로 셈. 투명·광택·금속·흑색 = 보는 방향 빛만(±보는 각도)
// 2026-12-01 사용자(1번): 산란 세기만큼 넓힘 — 반환 Map('부품|면' → 0~1). 보는 각도 밖 빛을 이 비율만큼 셈(안은 1).
// 비율 = 1 − exp(−μs′·두께) — μs′ = μs(1−g)(델타 절단 뒤에도 같음), 두께 = 보는 방향으로 잰 부품 두께. 백색 확산 반사 표면 = 1.
// (예전: Milky 가 0 만 아니면 전체 각도 → Milky 0.5 처럼 거의 투명한 판에서도 LED 밝은 점이 갑자기 사라졌음)
const thickAlong = (mesh, d) => {
  const P = mesh?.positions; if (!P?.length) return 0;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < P.length; k += 3) { const v = P[k] * d[0] + P[k + 1] * d[1] + P[k + 2] * d[2]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return hi - lo;
};
// 재가중(Milky 후보) 계수에 후보별 넓힘 비율을 붙임 — C.wide = Map('부품|면' → Float64Array(후보 수)). μs_j = μs₀·e^lr_j, g 같음
export function rwWithWide(S, obs, line, rw) {
  if (!rw) return null;
  const o = S.optics?.[rw.part], d = obs.dir ?? line?.frame?.d ?? [0, 0, 1], wide = new Map();
  for (const { part, face } of obs.faces ?? []) {
    if (part !== rw.part || !(o?.mus > 0) || S.finishOfFace?.(part, face)?.kind === 'whiteDiffuse') continue;
    const t = thickAlong(S.mesh?.parts?.[part], d), a = new Float64Array(rw.C.n);
    for (let j = 0; j < rw.C.n; j++) a[j] = 1 - Math.exp(-o.mus * Math.exp(rw.C.lr[j]) * (1 - (o.g ?? 0)) * t);
    wide.set(`${part}|${face}`, a);
  }
  return { C: { ...rw.C, wide } };
}
export function wideFaces(S, obs, line = null) {
  const W = new Map(), d = obs.dir ?? line?.frame?.d ?? [0, 0, 1];
  for (const { part, face } of obs.faces ?? []) {
    const k = `${part}|${face}`, o = S.optics?.[part];
    if (S.finishOfFace?.(part, face)?.kind === 'whiteDiffuse') { W.set(k, 1); continue; }
    if (!(o?.mus > 0)) continue;
    const f = 1 - Math.exp(-o.mus * (1 - (o.g ?? 0)) * thickAlong(S.mesh?.parts?.[part], d));
    if (f > 0) W.set(k, f);
  }
  return W;
}
export function runChunk({ S, line, obs, G, emitters, ledSpec, N, seed, rw = null }) {
  const src = ledSources(emitters, ledSpec), a = makeAccumulator(G, line, obs, rwWithWide(S, obs, line, rw), { virtual: obsVirtual(S, obs), wide: wideFaces(S, obs, line) });
  const virtual = obsVirtual(S, obs), faces = new Set(obs.faces.map((f) => `${f.part}|${f.face}`)), leak = {}, paths = {};
  let lastPart = -1, lastFace = -1, lastP = -1, escObs = 0, curP = -1, seq = [], refl = false;
  const r = runMC3D(S, {
    source: src, N, seed, track: rw ? rw.part : -1,
    onExit(part, face, x, y, z, dx, dy, dz, w, p) { a.onExit(part, face, x, y, z, dx, dy, dz, w, p); lastPart = part; lastFace = face; lastP = p; },
    // 광경로: 광자가 들어간 부품 차례(투과 부품) · 불투명 면에서 반사됐는지
    onHit(part, face, x, y, z, dx, dy, dz, w, p, entering) {
      if (p !== curP) { curP = p; seq = []; refl = false; }
      if (!entering || part < 0) return;
      if (S.optics[part]?.transmissive) { if (seq[seq.length - 1] !== part && seq.length < 5) seq.push(part); } else refl = true;
    },
    // 관측면을 통과하는 빛(2026-11-30 통합 규칙) — 가상 관측면(관측 부품이 빛 계산에서 빠짐)만 탈출 광선으로
    onCross(part, face, x, y, z, dx, dy, dz, w, p, entering, tL, tK) {
      if (virtual || !a.onCross(part, face, x, y, z, dx, dy, dz, w, p, entering, tL, tK)) return;
      if (curP === p) { const key = `${refl ? 'R' : ''}:${seq.join('>')}`; paths[key] = (paths[key] ?? 0) + w; }
    },
    onEscape(x, y, z, dx, dy, dz, w, p, tL, tK) {
      const scored = virtual && a.onEscape(x, y, z, dx, dy, dz, w, p, tL, tK);
      if (scored && curP === p) { const key = `${refl ? 'R' : ''}:${seq.join('>')}`; paths[key] = (paths[key] ?? 0) + w; }
      const k = lastP === p ? `${lastPart}|${lastFace}` : '-1|-1';
      if (faces.has(k) || (scored && virtual)) escObs += w; else leak[k] = (leak[k] ?? 0) + w;
    },
  });
  return { acc: a.acc, accAll: a.accAll, cnt: a.cnt, ledger: { ...r.ledger, lumEsc: a.lumEsc, obsIn: sumOf(a.accAll) }, leak, escObs, paths, ms: r.ms, rw: a.rw };
}

// 대표 광경로(3D 광경로 화살표) — 실제 MC 광자 중 경로 want('R:2>1' 형식, 기구 부품 nMech 미만만)로 관측면에 집계된 것을 모아
// 면 적중 횟수가 가운데(중앙값)인 광자 하나의 꺾인 길을 돌려준다: { pts:[발광점, 면 적중점…(마지막 = 관측면 출사점)], dir(나가는 방향), enter:[want 부품마다 처음 들어간 pts 번호] } | null.
// 체적 산란 점은 넣지 않는다(면과 면 사이 = 곧은 선) — 면에서 꺾이는 굴절·반사·내부 전반사가 보이게. batches × N 광자까지(모이면 멈춤)
export function samplePath({ S, line, obs, G, emitters, ledSpec, want, nMech = Infinity, N = 400, seed = 1, batches = 6, maxEvents = 4000, enough = 15 }) {
  const src0 = ledSources(emitters, ledSpec), found = [];
  for (let b = 0; b < batches && found.length < enough; b++) {
    const virtual = obsVirtual(S, obs), a = makeAccumulator(G, line, obs, null, { virtual, wide: wideFaces(S, obs, line) });
    let curP = -1, pts = [], seq = [], at = [], refl = false, rf = [], start = null;   // rf = [[반사한 불투명 부품, 점 번호]] — 부품마다 처음 반사(2026-11-30 사용자: 광경로에 각 부품 이름)
    const source = { ...src0, sample: (rnd) => { const s0 = src0.sample(rnd); start = [s0[0], s0[1], s0[2]]; return s0; } };
    runMC3D(S, {
      source, N, seed: seed * 7919 + b, maxEvents,
      onExit: a.onExit,
      onHit(part, face, x, y, z, dx, dy, dz, w, p, entering) {
        if (p !== curP) { curP = p; pts = [start]; seq = []; at = []; refl = false; rf = []; }
        const l = pts[pts.length - 1]; if (!l || Math.abs(l[0] - x) + Math.abs(l[1] - y) + Math.abs(l[2] - z) > 1e-9) pts.push([x, y, z]);   // 짝 면 두 번 = 한 점
        if (!entering || part < 0) return;
        if (S.optics[part]?.transmissive) { if (seq[seq.length - 1] !== part && seq.length < 5) { seq.push(part); at.push(pts.length - 1); } } else { refl = true; if (part < nMech && !rf.some(([q]) => q === part)) rf.push([part, pts.length - 1]); }
      },
      onCross(part, face, x, y, z, dx, dy, dz, w, p, entering) {   // 관측면 통과 = 그 점까지의 길
        if (virtual || !a.onCross(part, face, x, y, z, dx, dy, dz, w, p, entering) || curP !== p) return;
        const key = `${refl ? 'R' : ''}:${seq.filter((q) => q < nMech).join('>')}`;
        if (key === want && found.length < enough) found.push({ pts: pts.slice(), dir: [dx, dy, dz], enter: at.filter((_, k) => seq[k] < nMech), refl: rf.filter(([, i]) => i < pts.length - 1) });   // 관측면 자체에 닿은 반사(마지막 점)는 뺌
      },
      onEscape(x, y, z, dx, dy, dz, w, p) {
        if (!virtual || !a.onEscape(x, y, z, dx, dy, dz, w, p) || curP !== p) return;
        const key = `${refl ? 'R' : ''}:${seq.filter((q) => q < nMech).join('>')}`;
        if (key === want && found.length < enough) found.push({ pts, dir: [dx, dy, dz], enter: at.filter((_, k) => seq[k] < nMech), refl: rf.slice() });
      },
    });
  }
  if (!found.length) return null;
  found.sort((u, v) => u.pts.length - v.pts.length);
  return found[Math.floor((found.length - 1) / 2)];
}

// 광경로 위 부품 검출(기구 최적화 대상 목록) — 실제 MC 광자로 부품별 비중을 잼. shares[부품] =
//   투과 부품: 관측면에 닿은 빛 중 그 부품을 지난 비중 · 불투명 부품: 방출한 빛 중 그 면에 닿은 비중(지금 반사율이 낮아 관측면까지 못 와도 '닿으면' 대상 — 그래서 방출 기준)
// batches × N 광자까지, maxMs 넘으면 멈춤. 반환 { shares, observed(관측면 빛 비중), photons }. nMech 이상 번호(LED·PCB)는 뺌
export function partsOnPath({ S, line, obs, G, emitters, ledSpec, nMech = Infinity, N = 1500, seed = 11, batches = 12, maxEvents = 4000, maxMs = 1500, now = () => Date.now() }) {
  const src = ledSources(emitters, ledSpec), tr = {}, op = {}, t0 = now();
  let emitted = 0, observed = 0, photons = 0;
  for (let b = 0; b < batches && (b === 0 || now() - t0 < maxMs); b++) {
    const virtual = obsVirtual(S, obs), a = makeAccumulator(G, line, obs, null, { virtual, wide: wideFaces(S, obs, line) });
    let curP = -1, seen = new Set();
    const r = runMC3D(S, {
      source: src, N, seed: seed * 7919 + b, maxEvents,
      onExit: a.onExit,
      onHit(part, face, x, y, z, dx, dy, dz, w, p, entering) {
        if (p !== curP) { curP = p; seen = new Set(); }
        if (!entering || part < 0 || part >= nMech || seen.has(part)) return;
        seen.add(part);
        if (!S.optics[part]?.transmissive) op[part] = (op[part] ?? 0) + w;
      },
      onCross(part, face, x, y, z, dx, dy, dz, w, p, entering) {
        if (virtual || !a.onCross(part, face, x, y, z, dx, dy, dz, w, p, entering)) return;
        observed += w;
        if (curP === p) for (const q of seen) if (S.optics[q]?.transmissive) tr[q] = (tr[q] ?? 0) + w;
      },
      onEscape(x, y, z, dx, dy, dz, w, p) {
        if (!virtual || !a.onEscape(x, y, z, dx, dy, dz, w, p)) return;
        observed += w;
        if (curP === p) for (const q of seen) if (S.optics[q]?.transmissive) tr[q] = (tr[q] ?? 0) + w;
      },
    });
    emitted += r.ledger.emitted; photons += N;
  }
  const shares = {};
  for (const q in tr) shares[q] = tr[q] / observed;
  for (const q in op) shares[q] = op[q] / emitted;
  return { shares, observed: emitted > 0 ? observed / emitted : 0, photons };
}

// GPU 청크 — runChunk 와 같은 결과 형식. 광원 표본은 CPU 가 뽑고(seed), GPU 가 추적한 광자별 기록(gpu-trace.js REC)을
// 같은 집계기에 차례로 넣는다(마지막 출사 → 탈출). gpu = createGpuTracer() 결과
export async function runChunkGpu(gpu, { S, line, obs, G, emitters, ledSpec, N, seed, rw = null }) {
  const src = ledSources(emitters, ledSpec), a = makeAccumulator(G, line, obs, rwWithWide(S, obs, line, rw), { virtual: obsVirtual(S, obs), wide: wideFaces(S, obs, line) }), rnd = rng(seed);
  const w0 = src.flux / N;
  const faces = new Set(obs.faces.map((f) => `${f.part}|${f.face}`)), leak = {}, paths = {};
  const ledger = { emitted: w0 * N, escaped: 0, absSurf: 0, absVol: 0, lost: 0, rrLoss: 0, rrGain: 0 };
  let escObs = 0, ms = 0;
  // 버퍼 한도 안의 크기(gpu.maxN)로 나눠 추적 — 광자 번호·난수가 이어져 한 번에 한 것과 비트 일치. 버퍼를 못 만들면 반으로 줄여 같은 광자부터 다시(2026-12-16)
  for (let first = 0; first < N;) {
    const n = Math.min(Math.max(1, gpu.maxN ?? N), N - first);
    const starts = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) starts.set(src.sample(rnd), i * 6);
    for (let at = 0; at < n;) {
      const k = Math.min(Math.max(1, gpu.maxN ?? n), n - at);
      let t = null;
      try { t = await gpu.trace(S, { starts: k === n ? starts : starts.subarray(at * 6, (at + k) * 6), N: k, first: first + at, seed: (seed * 2654435761) >>> 0, track: rw ? rw.part : -1, w0, wMin: w0 * 1e-3, obsFaces: obs.faces }); }
      catch (e) {
        if (!e?.gpuAlloc || k <= GPU_PART_MIN) throw e;
        gpu.maxN = Math.max(GPU_PART_MIN, k >> 1); gpu.note?.(`${e.message} → 묶음을 ${gpu.maxN.toLocaleString('en-US')}개로 줄여 GPU 로 계속`);
        continue;
      }
      ms += t.ms; tally(t.rec, k, first + at); at += k;
    }
    first += n;
  }
  function tally(rec, n, p0) { for (let i = 0; i < n; i++) {
    const o = i * REC, p = p0 + i, ep = rec[o + 1];
    ledger.absSurf += rec[o + 18]; ledger.absVol += rec[o + 19]; ledger.lost += rec[o + 20]; ledger.rrLoss += rec[o + 21]; ledger.rrGain += rec[o + 22];
    // 관측면 통과 기록(2026-11-30 통합 규칙) — CPU 의 onCross 와 같은 집계(면 번호는 관측면 아무거나: 기록은 관측면 통과만)
    for (let j = 0; j < rec[o + 23]; j++) {
      const x = o + 24 + j * XR, f0 = obs.faces[0];
      if (a.onCross(f0.part, f0.face, rec[x], rec[x + 1], rec[x + 2], rec[x + 3], rec[x + 4], rec[x + 5], rec[x + 6], p, false, rec[x + 7], rec[x + 8])) {
        const seq = []; for (let k = 0; k < 5; k++) if (rec[o + 13 + k] >= 0) seq.push(rec[o + 13 + k]);
        const key = `${rec[o + 12] > 0.5 ? 'R' : ''}:${seq.join('>')}`; paths[key] = (paths[key] ?? 0) + rec[x + 6];
      }
    }
    if (rec[o] < 0.5) continue;
    const w = rec[o + 9];
    ledger.escaped += w;
    const k = ep >= 0 ? `${ep}|${rec[o + 2]}` : '-1|-1';
    if (faces.has(k)) escObs += w; else leak[k] = (leak[k] ?? 0) + w;
  } }
  return { acc: a.acc, accAll: a.accAll, cnt: a.cnt, ledger: { ...ledger, lumEsc: a.lumEsc, obsIn: sumOf(a.accAll) }, leak, escObs, paths, ms, rw: a.rw, gpu: true };
}

// 시드 규약: 배치 b 는 seed*7919+b 를 쓴다. 여러 Worker 로 나눌 때는 Worker 마다 서로 다른 seed 를 주고(배치 시드가 겹치지 않게), 각자 batches 개 배치를 돌려 합친다.
// emitters: [{ pos, axis, xAxis }] (LED STEP 은 변환 적용 후 좌표), ledSpec: light.spec
export function runJob({ S, line, obs, G, emitters, ledSpec, N, seed, batches = 10 }) {
  const src = ledSources(emitters, ledSpec);
  const accs = [], cnts = [], ledger = { emitted: 0, escaped: 0, absSurf: 0, absVol: 0, lost: 0, rrLoss: 0, rrGain: 0 };
  let ms = 0;
  const per = Math.ceil(N / batches);
  for (let b = 0; b < batches; b++) {
    const virtual = obsVirtual(S, obs), a = makeAccumulator(G, line, obs, null, { virtual, wide: wideFaces(S, obs, line) });
    const r = runMC3D(S, virtual ? { source: src, N: per, seed: seed * 7919 + b, onExit: a.onExit, onEscape: a.onEscape } : { source: src, N: per, seed: seed * 7919 + b, onCross: a.onCross });
    accs.push(a.acc); cnts.push(a.cnt); ms += r.ms;
    for (const k in ledger) ledger[k] += r.ledger[k];
  }
  return { accs, cnts, ledger, ms };
}
