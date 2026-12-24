// 점진 계산 제어기 — spec 2026-10-15 m3-cad-ui §4. 순수 로직: Worker 포트·타이머를 주입받아 Node 에서 시험한다.
// 포트 = { send(msg) → Promise<reply> } — 메시지는 mc3d-worker 의 'scene'·'chunk'(chunk-host.js 계약).
// 청크 c 의 시드 = seedBase·7919 + c (runJob 배치 시드 규약) → 배치 c % bins 에 모은다. 판정 통계는 배치별 (누적 × 기준 광자 수 ÷ 배치 광자 수).
// 적응형에서는 청크 c ≥ bins 를 보낸 광자가 가장 적은 배치에 넣는다(크기가 제각각이어도 배치 무게가 고르게).
// 청크 크기: 기본은 적응형 — 포트마다 minChunk 로 시작해 잰 속도로 다음 청크를 ≈chunkMs 분량으로(minChunk~maxChunk).
//   fixedChunk: true 면 chunkN 고정(runJob 과 비트 일치 시험용).
import { judgeNoise, judgeStats, JUDGE_NOISE, uBand, fineLength, LUM_CONE, JUDGE_MS, smoothAccs, gridTag, sameGrid } from '../../engine/mech3d/tally.js';
import { symStats, symMapAll, symFineWidth } from '../../engine/mech3d/symmetry.js';

export const MAIN_TIGHT = 0.01;   // 메인 계산 목표 경계 조임 하한(2026-11-22 사용자)
// 고화질 판정 보류(2026-12-24 사용자) — 고화질에서 '목표 근처'로 끝나게 되면 판정이 갈릴 때까지 더 계산(노이즈 0.5% · 5분 한도). 판정 기준(오차 2배)은 그대로.
// 끝낼 때는 오차 2.5배까지 벌어져야 함 — 계산하며 계속 들여다보면 우연히 2배를 넘는 순간에 멈추기 쉽고, 끝난 직후 도착한 청크로 다시 보류가 될 수 있음. 저·중화질은 안내대로 고화질에서 가림
const CLEAR_SE = 2.5, fineJudge = (obs) => obs?.quality === 'high';
const held = (s, obs) => !!s && judgeStats(s, obs).all === 'near';
const clearVerdict = (s, obs) => {
  const far = (v, t, se) => !Number.isFinite(v) || !Number.isFinite(t) || Math.abs(v - t) >= (CLEAR_SE / 2) * uBand(v, se, s.relNoise);
  return far(s.Ulen, obs.targetLen, s.seLen) && far(s.Uwid, obs.targetWid, s.seWid);
};
export const PROG_DEFAULTS = { chunkN: 25000, fixedChunk: false, minChunk: 1000, maxChunk: 50000, chunkMs: 500, bins: 10, targetNoise: 0.02, maxPhotons: 1e8, debounceMs: 500, tickMs: 1000, seedBase: 1, maxIgnored: 16, sceneTimeoutMs: 60000, chunkTimeoutMs: 30000, judgeMs: JUDGE_MS };
export const chunkSeed = (seedBase, c) => seedBase * 7919 + c;
const ledger0 = () => ({ lumEsc: 0, obsIn: 0, emitted: 0, escaped: 0, absSurf: 0, absVol: 0, lost: 0, rrLoss: 0, rrGain: 0 });

// 광 효율·휘도 — eff = Σ관측면 원뿔(보는 각도) 안 출사 / 방출. 휘도는 보는 각도와 따로 항상 ±LUM_CONE(2026-11-11):
// effLum = ±10° 안 출사 / 방출, 휘도 = fluxLm·nLeds·effLum / (A[m²]·π·sin²10°) — 그 각도 안 평균 휘도
const LUM_S2 = Math.sin((LUM_CONE * Math.PI) / 180) ** 2;
export function photometry(G, sum, ledger, { fluxLm = 0, nLeds = 0 } = {}) {
  let tot = 0, area = 0;
  for (let k = 0; k < sum.length; k++) { tot += sum[k]; area += G.area[k]; }
  const eff = ledger.emitted > 0 ? tot / ledger.emitted : NaN;
  const effLum = ledger.emitted > 0 ? (ledger.lumEsc ?? 0) / ledger.emitted : NaN;
  return { eff, effLum, lum: lumFor({ effLum, area, nLeds }, fluxLm), area, nLeds };
}
// LED 1개 광속 → 예상 평균 휘도(cd/m², 정면 ±10°) — 계산 결과의 광 효율로 바로(휘도는 광속에 정비례). 표시 전용
export function lumFor(ph, fluxLm) {
  if (!(fluxLm > 0) || !(ph?.nLeds > 0) || !(ph.area > 0) || !Number.isFinite(ph.effLum)) return null;
  return (fluxLm * ph.nLeds * ph.effLum) / (ph.area * 1e-6 * Math.PI * LUM_S2);
}
// 필요 광속(2026-11-11) — 휘도 식의 역산. 휘도는 광속에 정비례하고 광 효율은 광속과 무관하므로 계산 1회 결과로 바로 구함. 표시 전용(판정과 무관)
export function requiredFlux(ph, targetLum) {
  if (!(targetLum > 0) || !(ph?.effLum > 0) || !(ph.area > 0) || !(ph.nLeds > 0)) return null;
  const total = (targetLum * ph.area * 1e-6 * Math.PI * LUM_S2) / ph.effLum;
  return { total, perLed: total / ph.nLeds };
}

// job = { sceneKey, scene:{ mechParts, mspec, ledParts, lineData, G, obs, emitters }, G, obs, nLeds, fluxLm } 또는 그것을 돌려주는 함수(준비 안 됨 = null)
// 필요 광속 글(2026-11-11) — 모자라지 않게 올림. LED 1개당이 먼저(사용자가 고르는 값)
const ceilLm = (v) => (v >= 100 ? String(Math.ceil(v - 1e-9)) : v >= 10 ? (Math.ceil(v * 10 - 1e-9) / 10).toFixed(1) : (Math.ceil(v * 100 - 1e-9) / 100).toFixed(2));
export const needText = (n) => (n ? `필요 광속 LED당 ${ceilLm(n.perLed)} lm · 총 ${ceilLm(n.total)} lm` : '');
export const needShort = (n) => (n ? `LED당 ${ceilLm(n.perLed)} lm 필요` : '');   // 좁은 결과 카드용
// 표시 진행률(2026-11-11) — 되돌아가지 않는 % . 예전엔 (목표/오차)² 를 그대로 보여 줘서, 배치 10개로 잰 오차가 흔들릴 때마다 숫자가 내려갔고
// 목표 근처로 판정 오차가 조여지면(1.5 → 0.5%, 필요 광선 9배) 크게 떨어졌음. 필요 광선을 평활해서 광선 수 ÷ 필요 광선으로 재고,
// 판정 오차가 바뀌면 지금 % 에서 이어 가며, 90% 위는 천천히 올라 끝나기 전(99.9)에 멈추지 않게 함. 판정·계산 중단과 무관(표시 전용)
export function nextProgress(p, photons, noise, goal) {
  if (!(photons > 0) || !(noise > 0) || !(goal > 0)) return p;
  const needNow = photons * (noise / goal) ** 2;
  let q = p ?? { pct: 0, need: needNow, goal, base: 0, start: 0 };
  if (q.goal !== goal) q = { ...q, need: q.need * (q.goal / goal) ** 2, goal, base: q.pct, start: photons };
  const need = q.need + 0.25 * (needNow - q.need);
  const raw = need > q.start ? q.base + ((100 - q.base) * (photons - q.start)) / (need - q.start) : 100;
  const soft = raw > 90 ? 90 + 10 * (1 - Math.exp(-(raw - 90) / 10)) : raw;
  return { ...q, need, pct: Math.min(99.9, Math.max(q.pct, soft)) };
}
// 진행률 글(0~100 → 소수 한 자리, 0.1% 단위 내림 — 끝나기 전에 100.0 으로 보이지 않게)
export const fmtProg = (v) => (Number.isFinite(v) ? (Math.floor(v * 10 + 1e-9) / 10).toFixed(1) : '0.0');
// 광선 한도(2026-11-11) — 보는 각도 ±30° 기준 16억(±90° 때 4억의 4배) × 화질(칸이 많을수록 더)
// 광효율 1% 미만 자동 미리보기(2026-11-18 사용자) — 칸 3 mm · 노이즈 2% · 판정 안 함. [정밀 계산] = mode 'precise'(원래 화질·노이즈 목표)
// 켜기 = 광효율 < 1%, 끄기 = ≥ 1.2%(그 사이는 지금 상태 유지 — 왔다 갔다 안 함). 광효율을 아직 모르면 그대로
export const PREVIEW = { cell: 3, noise: 0.02, effOn: 0.01, effOff: 0.012 };
export function previewWanted(mode, eff, was) {
  if (mode === 'precise') return false;
  if (!Number.isFinite(eff)) return !!was;
  return eff < PREVIEW.effOn ? true : eff >= PREVIEW.effOff ? false : !!was;
}
export const photonCap = (quality) => 1.6e9 * ({ mid: 2, high: 4 }[quality] ?? 1);
// 늦은 포트 기록(2026-11-18 사용자) — iv = 3D 화면 조작 구간 [[시작, 끝|null(진행 중)]] (ms). [t0, t1] 과 겹친 ms
export function interactOverlap(iv, t0, t1) { let s = 0; for (const [a, b] of iv ?? []) s += Math.max(0, Math.min(t1, b ?? t1) - Math.max(t0, a)); return s; }
export function slowPortText({ gpu, N, ms, last }, interactMs, spanMs) {
  const it = interactMs > 0 ? `그동안 3D 화면 조작 ${(interactMs / 1000).toFixed(1)}초(${Math.round((interactMs / Math.max(1, spanMs)) * 100)}%)` : '3D 화면 조작 없음';
  return `계산 Worker 늦어 뺌 — ${gpu ? 'GPU' : 'CPU'} Worker · 청크 ${(N / 1e4).toFixed(1)}만 광선 · ${Math.round(ms / 1000)}초 안에 답 없음 · ${it}${last ? ' · 남은 Worker 없음 → 계산 실패' : ''}`;
}
// 결과 파일 저장(2026-11-22 사용자) — exportSeed() 값을 .uds 에 넣을 글로(배열 = Float32 base64, 크기 절반 · 판정 값 차이 < 1e-5) · 되돌리기
const b64 = (a) => { const u = new Uint8Array(new Float32Array(a).buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (t) => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return Float64Array.from(new Float32Array(u.buffer)); };
// 광경로 목록 상한(2026-12-01 사용자: 오래 돌려도 기록이 쌓여 느려지면 안 됨) — 드문 경로는 광자가 늘수록 끝없이 새로 생김.
// 많아지면 비중 큰 PATH_KEEP 개만 남기고 나머지는 '~'(기타) 하나로 합침(합은 그대로 — 화면의 경로 비중 분모 유지)
export const PATH_KEEP = 200;
export function trimPaths(paths, keep = PATH_KEEP) {
  const e = Object.entries(paths).filter(([k]) => k !== '~');
  if (e.length + ('~' in paths ? 1 : 0) <= keep + 1) return paths;
  e.sort((x, y) => y[1] - x[1]);
  const out = Object.fromEntries(e.slice(0, keep)); let rest = paths['~'] ?? 0;
  for (let i = keep; i < e.length; i++) rest += e[i][1];
  out['~'] = rest; return out;
}
export const seedToJson = (sd) => sd && { ...sd, batches: sd.batches.map((b) => ({ n: b.n, photons: b.photons, acc: b64(b.acc), accAll: b64(b.accAll), cnt: b64(b.cnt) })) };
export const seedFromJson = (j) => (j?.batches?.length ? { ...j, origin: 'file', ...(j.grid ? {} : { noGrid: true }), batches: j.batches.map((b) => ({ n: b.n, photons: b.photons, acc: unb64(b.acc), accAll: unb64(b.accAll), cnt: unb64(b.cnt) })) } : null);
// onSlow({ k, gpu, N, ms, t0, t1, last }) = 청크 제한 시간에 걸려 이번 계산에서 뺀 포트(last = 남은 포트 없음 → 곧 실패)
export function createProgressive({ ports, timers = globalThis, onUpdate = () => {}, onSlow = null, opts = {} }) {
  let prog = null;   // 표시 진행률(nextProgress)
  const o = { ...PROG_DEFAULTS, ...opts };
  const cap = () => job?.maxPhotons ?? o.maxPhotons;   // 계산 한도 — 작업(화질)별, 없으면 기본
  let gen = 0, state = 'idle', reason = null, error = null, job = null, pendingJob = null, debounce = null, ticker = null;
  let paths = {}, bins, binIssued, ledger, leak, nextChunk, issued, retry, doneChunks, photons, ignored, snap, early, nMin, nMax, seeded = false;   // seeded = 최종 판정 값을 넘겨받음 → 대칭 합치기 안 함(판정은 전체 영역)
  let deep = false;   // 고화질 판정 보류 → 더 계산하는 중
  let tightMs = 0, lastTick = null;   // 기본 노이즈에 닿은 뒤 조인 목표(목표 경계)로 더 계산한 시간 — 일시정지 시간은 안 셈
  const base = () => o.targetNoise;
  let pendingSeed = null, wantPaused = false, disposed = false;   // wantPaused: 대기·시작 중 일시정지 요청 → 시작될 때 적용
  const busy = ports.map(() => 0);   // 포트별로 돌고 있는 펌프의 세대(0 = 쉼)
  const dead = ports.map(() => 0);   // 포트별로 늦어서 뺀 세대 — 그 계산 동안만 뺌(다음 계산에서는 다시 씀)
  const ready = ports.map(() => 0);  // 포트별로 장면이 준비된 세대 — 준비된 포트부터 바로 청크를 보낸다
  const size = ports.map(() => o.minChunk);   // 포트별 다음 청크 크기(적응형)
  const now = () => (typeof timers.now === 'function' ? timers.now() : globalThis.performance?.now?.() ?? Date.now());
  resetAcc();

  function resetAcc() { prog = null; bins = Array.from({ length: o.bins }, () => null); binIssued = new Float64Array(o.bins); ledger = ledger0(); leak = {}; paths = {}; nextChunk = 0; issued = 0; retry = []; nMin = Infinity; nMax = 0; doneChunks = 0; photons = 0; ignored = 0; snap = null; early = false; seeded = false; deep = false; tightMs = 0; lastTick = null; }
  function stopTick() { if (ticker != null) { timers.clearInterval(ticker); ticker = null; } }
  function startTick() { stopTick(); ticker = timers.setInterval(onTick, o.tickMs); }
  const emit = () => { if (!disposed) onUpdate(snapshot()); };
  // 포트 응답에 제한 시간 — Worker 가 멈추면 'Worker 응답 없음' 으로 실패
  function send(port, msg, ms, pr = port.send(msg), label = ms) {   // pr = 이미 보낸 요청(더 기다릴 때 같은 답을 다시 기다림), label = 오류 문구의 초
    let id = null;
    const to = new Promise((_, rej) => { id = timers.setTimeout(() => rej(new Error(`Worker 응답 없음 (${msg.type} ${label / 1000}초)`)), ms); });
    return Promise.race([pr, to]).finally(() => timers.clearTimeout(id));
  }
  const LAST_GRACE = 4;   // 마지막 남은 포트는 제한 시간의 4배를 더 기다림(2026-12-01 사용자: 큰 도면 GPU 하나만 계산 중 'chunk 50.9초' 로 실패)

  // 물리 변경 — 진행 중 결과는 세대(gen)로 무효화하고 디바운스 뒤 새로 시작
  // seedFn(선택) = 시작 때 부르는 함수 — 값이 있으면(기구 최적화가 이미 잰 결과) 청크를 돌리지 않고 그 결과를 끝난 계산으로 받음
  let stopped = false;
  function restart(j, seedFn = null) {
    if (disposed) return;
    gen++; stopTick();
    if (debounce != null) timers.clearTimeout(debounce);
    if (state === 'paused' && !stopped) wantPaused = true;   // 사용자 일시정지는 다시 시작 뒤에도 유지(여러 값을 고치는 동안) · 중지 뒤에는 새로 계산
    else if (stopped) wantPaused = false;
    stopped = false;
    resetAcc(); job = null; pendingJob = j; pendingSeed = seedFn; state = 'pending'; reason = null; error = null;
    const g = gen;
    debounce = timers.setTimeout(() => { debounce = null; begin(g); }, o.debounceMs);
    emit();
  }
  async function begin(g) {
    let j;
    try { j = typeof pendingJob === 'function' ? pendingJob() : pendingJob; } catch (e) { fail(g, e); return; }
    const sd = pendingSeed?.() ?? null, seed = j && sameGrid(sd, j.G) ? sd : null;
    pendingJob = null; pendingSeed = null;
    if (!j) { state = 'idle'; reason = 'notReady'; emit(); return; }
    job = j; state = 'starting'; emit();
    // 청크 제한 시간은 도면 크기에 맞춘다(2026-11-11) — 삼각형 20만 개마다 기본 시간만큼 더 줌(상한 5분). 큰 도면은 한 청크가 정상적으로도 30초를 넘김
    const tris = (a) => (a ?? []).reduce((s, p) => s + (p.triangles?.length ?? 0) / 3, 0);
    const scale = Math.max(1, (tris(j.scene?.mechParts) + tris(j.scene?.ledParts)) / 200000);
    chunkLimit = Math.min(300000, o.chunkTimeoutMs * scale);
    // 장면 준비(BVH 만들기)도 도면 크기에 맞춤(2026-11-17) — 30초 고정이라 느린 PC 에서 큰 도면(삼각형 170만 개)이 'Worker 응답 없음 (scene 30초)' 로 계산 실패
    const sceneLimit = Math.min(300000, o.sceneTimeoutMs * scale);
    size.fill(o.minChunk);
    // 포트마다 따로: 장면이 준비되는 대로 그 포트의 청크를 시작(느린 Worker 가 다른 Worker 를 붙잡지 않음)
    await Promise.all(ports.map(async (p, k) => {
      try { await send(p, { type: 'scene', sceneKey: j.sceneKey, ...j.scene }, sceneLimit); } catch (e) { fail(g, e); return; }
      if (g !== gen || state === 'error') return;
      ready[k] = g;
      if (state === 'starting') {
        if (seed) { loadSeed(seed); finish(seed.origin === 'file' ? 'restored' : 'adopted'); return; }   // restored = 파일에 저장된 결과
        if (wantPaused) { wantPaused = false; state = 'paused'; emit(); return; }
        state = 'running'; startTick(); emit();
      }
      if (state === 'running' && busy[k] !== g) pump(k, g);
    }));
  }
  function fail(g, e) { if (g !== gen) return; stopTick(); state = 'error'; error = String(e?.message ?? e); emit(); }
  let chunkLimit = o.chunkTimeoutMs;   // 이번 도면의 청크 제한 시간(begin 에서 정함)
  function pumpAll(g) { ports.forEach((_, k) => { if (ready[k] === g && busy[k] !== g && dead[k] !== g) pump(k, g); }); }
  // 다음 청크 크기 — 잰 계산 시간(Worker 의 r.ms, 없으면 왕복 시간)으로 ≈chunkMs 분량
  // GPU 포트(응답 gpu:true)는 한 번에 많이 보낼수록 빠름(청크마다 광원 표본·되읽기 비용) — 목표 시간 ×3, 상한 ×20
  function adapt(k, N, ms, gpu = false) {
    if (o.fixedChunk || !(ms > 0)) return;
    // 한 번에 두 배를 넘겨 키우지 않는다 — 짧게 잰 속도로 갑자기 크게 잡으면 한 청크가 제한 시간을 넘김(2026-11-11)
    const grow = gpu ? Infinity : Math.max(o.minChunk, size[k] * 2);
    size[k] = Math.max(o.minChunk, Math.min(o.maxChunk * (gpu ? 20 : 1), grow, Math.round((N / ms) * o.chunkMs * (gpu ? 3 : 1))));
  }
  // 포트 하나에 청크를 하나씩 보낸다(응답이 오면 다음 — Worker 에 청크를 쌓지 않아 새 장면은 진행 중 청크 1개만 기다림)
  async function pump(k, g) {
    busy[k] = g;
    try {
      while (g === gen && state === 'running' && (retry.length > 0 || issued < cap()) && !ports[k].off?.()) {   // off: GPU 사용 중 쉬는 CPU 포트
        // 버려진(장면 불일치) 청크 번호를 먼저 다시 쓴다 — 시드가 빈틈없이 이어져야 runJob 과 같은 배치가 됨
        let c, N, b;
        if (retry.length > 0) ({ c, N, b } = retry.shift());
        else { c = nextChunk++; N = Math.min(o.fixedChunk ? o.chunkN : size[k], cap() - issued); issued += N; b = pickBin(c); binIssued[b] += N; }
        let r = null, err = null, waited = chunkLimit;
        const t0 = now();
        const cm = { type: 'chunk', sceneKey: job.sceneKey, seed: chunkSeed(o.seedBase, c), N, cpuMax: o.maxChunk }, pr = ports[k].send(cm);
        try { r = await send(ports[k], cm, chunkLimit, pr); } catch (e0) {
          err = e0;
          // 남은 포트가 이 포트뿐이면 버리지 않고 같은 답을 더 기다림 — 늦게라도 오면 받고 청크를 1/4 로 줄여 계속(GPU 가 3D 조작·창 전환으로 잠시 느려진 경우)
          const alone = g === gen && !ports.some((p, q) => q !== k && dead[q] !== g && !p.off?.());
          if (alone) {
            waited = chunkLimit * (1 + LAST_GRACE);
            try { r = await send(ports[k], cm, chunkLimit * LAST_GRACE, pr, waited); size[k] = Math.max(o.minChunk, Math.round(size[k] / 4)); } catch (e1) { err = e1; }
          }
        }
        if (!r) {
          // 이 포트만 늦음(2026-11-18 — 3D 화면을 돌리는 동안 GPU 청크가 몇 배 느려져 'Worker 응답 없음 (chunk 30초)' 로 계산 전체가 실패) → 이번 계산에서 이 포트만 빼고
          // 그 청크 번호는 다른 포트가 같은 시드로 다시 계산. 늦게 오는 답은 버림(pump 가 끝났으므로). 남은 포트가 없을 때만 실패
          if (g !== gen) return;
          dead[k] = g; retry.push({ c, N, b });
          const last = !ports.some((p, q) => dead[q] !== g && !p.off?.());
          try { onSlow?.({ k, gpu: !!ports[k].gpu, N, ms: waited, t0, t1: now(), last }); } catch { /* 기록 실패가 계산을 막지 않게 */ }
          if (last) { fail(g, err); return; }
          pumpAll(g); return;
        }
        if (g !== gen) return;   // 그사이 다시 시작·취소됨 — 버림
        // GPU 가 이 청크 중에 멈춰 꺼짐 — Worker 가 큰 GPU 몫을 CPU 로 통째 돌리지 않고 돌려보냄. 광자를 세지 않고 CPU 크기로 이어 감(2026-11-12)
        if (r.gpuRetry) {
          size[k] = o.minChunk;
          if (o.fixedChunk) retry.push({ c, N, b }); else { issued -= N; binIssued[b] -= N; }
          continue;
        }
        if (r.stale || r.sceneKey !== job.sceneKey) {
          retry.push({ c, N, b });
          if (++ignored > o.maxIgnored) { fail(g, new Error('Worker 장면이 맞지 않음 — 다시 계산하세요')); return; }
          continue;
        }
        adapt(k, N, Number.isFinite(r.ms) && r.ms > 0 ? r.ms : now() - t0, !!r.gpu);
        accumulate(b, N, r);
        if (state !== 'running') { snap = compute(); emit(); }                              // 일시정지·완료 뒤 도착한 청크
        else if (photons >= cap()) finish('max');
        else if (!early && bins.filter(Boolean).length >= 2) { early = true; onTick(); }   // 첫 지표는 1초를 기다리지 않음
      }
    } finally { if (busy[k] === g) busy[k] = 0; }
  }
  // 배치 고르기 — 고정 크기: c % bins(runJob 규약). 적응형: 보낸 광자가 가장 적은 배치(배치 무게를 고르게 → 노이즈 추정이 덜 부풀음)
  function pickBin(c) {
    if (o.fixedChunk || c < o.bins) return c % o.bins;
    let b = 0; for (let i = 1; i < o.bins; i++) if (binIssued[i] < binIssued[b]) b = i;
    return b;
  }
  // 청크 결과는 광자 수와 무관하게 '광원 광속 1회분'(가중치 w0 = flux/N) — 광자 수 가중(f = N/chunkN)으로 더해야 크기가 다른 청크(적응형·GPU)가 섞여도
  // 배치 평균이 바르다(예전엔 청크 개수 가중 → GPU 큰 청크가 섞이면 배치 간 차가 커져 노이즈가 수렴하지 않음, 2026-10-27). 고정 크기면 f = 1(runJob 과 비트 일치)
  function accumulate(b, N, r) {
    const n = r.acc.length, f = N / o.chunkN;
    const B = bins[b] ?? (bins[b] = { acc: new Float64Array(n), accAll: new Float64Array(n), cnt: new Float64Array(n), n: 0, photons: 0 });
    for (let k = 0; k < n; k++) { B.acc[k] += r.acc[k] * f; B.cnt[k] += r.cnt[k]; }
    if (r.accAll) for (let k = 0; k < n; k++) B.accAll[k] += r.accAll[k] * f;   // 면 전체(2D 표시·TXT)
    B.n++; B.photons += N; nMin = Math.min(nMin, N); nMax = Math.max(nMax, N);
    for (const key in ledger) ledger[key] += (r.ledger[key] ?? 0) * f;
    for (const key in r.leak ?? {}) leak[key] = (leak[key] ?? 0) + r.leak[key] * f;
    for (const key in r.paths ?? {}) paths[key] = (paths[key] ?? 0) + r.paths[key] * f;   // 광경로(관측면으로 나온 빛이 거친 부품 차례)
    if (Object.keys(paths).length > 2 * PATH_KEEP) paths = trimPaths(paths);
    photons += N; doneChunks++;
  }
  // 기구 최적화 최종 판정의 누적 결과를 그대로 받음(2026-11-03) — seed 값은 광자 수를 곱해 더한 합이라 chunkN 으로 나누면 accumulate 와 같은 꼴
  function loadSeed(seed) {
    const c0 = o.chunkN;
    seed.batches.forEach((b, i) => {
      const n = b.acc.length, B = bins[i % o.bins] ?? (bins[i % o.bins] = { acc: new Float64Array(n), accAll: new Float64Array(n), cnt: new Float64Array(n), n: 0, photons: 0 });
      for (let k = 0; k < n; k++) { B.acc[k] += b.acc[k] / c0; B.accAll[k] += b.accAll[k] / c0; B.cnt[k] += b.cnt[k]; }
      B.n += b.n; B.photons += b.photons; doneChunks += b.n;
    });
    for (const key in ledger) ledger[key] = (seed.ledger[key] ?? 0) / c0;
    for (const key in seed.leak ?? {}) leak[key] = seed.leak[key] / c0;
    for (const key in seed.paths ?? {}) paths[key] = seed.paths[key] / c0;
    photons = issued = seed.photons; nMin = 1; nMax = 2; seeded = !seed.fold;   // fold = 저장한 계산이 대칭 합치기였음(파일 저장 결과) → 그대로 합침
  }
  // 끝난 계산 내보내기(파일 저장용) — loadSeed 와 같은 꼴(합 × 기준 광자 수). 미리보기·계산 중·배치 2개 미만 = null
  function exportSeed() {
    const filled = bins.filter(Boolean);
    if (state !== 'done' || !job || job.preview || filled.length < 2) return null;
    const c0 = o.chunkN, x = (a) => Float64Array.from(a, (v) => v * c0), obj = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v * c0]));
    return { nCell: job.G.ns * job.G.nw, grid: gridTag(job.G), batches: filled.map((B) => ({ acc: x(B.acc), accAll: x(B.accAll), cnt: Float64Array.from(B.cnt), n: B.n, photons: B.photons })), ledger: obj(ledger), leak: obj(leak), paths: obj(paths), photons, fold: !seeded, reason };
  }
  function compute() {
    const filled = bins.filter(Boolean);
    if (!job || filled.length < 2) return { stats: null, sum: null, photometry: null };
    // 배치를 광자 수로 정규화 — 기준 = 청크 평균 광자 수. 청크 크기가 모두 같으면 ÷ 청크 수(1개면 그대로 — runJob 과 비트 일치)
    // 배치 = chunkN 광자 1회분으로 정규화(acc 는 광자 수 가중으로 더했음). cnt 는 광자 수에 비례하므로 같은 비율. 고정 크기면 ÷ 청크 수
    const same = nMin === nMax && nMin === o.chunkN, ref = o.chunkN;
    const norm = (B, a) => (same ? (B.n === 1 ? a : a.map((v) => v / B.n)) : a.map((v) => v * (ref / B.photons)));
    const accs = filled.map((B) => norm(B, B.acc)), cnts = filled.map((B) => norm(B, B.cnt));
    const stats = symStats(job.G, accs, job.obs, cnts, seeded ? null : job.sym);
    if (stats && job.preview) stats.preview = true;   // 미리보기 = 판정 안 함(judgeStats)   // 대칭 칸 합치기(job.sym, 2026-11-17) — 없으면 tallyStats 그대로. 넘겨받은 최종 판정 값은 합치지 않음(전체 영역)
    if (stats) stats.widFine = symFineWidth(job.G, accs, job.obs, stats, seeded ? null : job.sym);   // 저·중화질 폭 안내(2026-12-16) — 표시만, 판정·종료 규칙에는 안 씀
    if (stats) stats.lenFine = fineLength(job.G, accs, job.obs, stats);   // 길이 안내(2026-12-17) — 같은 뜻, 표시만
    // 2D 표시·TXT 용 면 전체 지도 — stats.map 과 같은 정규화(제외 구역이 없는 칸은 값이 같음)
    if (job.G.validAll) { const all = smoothAccs({ ...job.G, valid: job.G.validAll, area: job.G.areaAll }, filled.map((B) => norm(B, B.accAll)), job.obs), m = new Float64Array(job.G.ns * job.G.nw); for (let k = 0; k < m.length; k++) if (job.G.validAll[k]) { let v = 0; for (const a of all) v += a[k]; m[k] = v / all.length / job.G.areaAll[k]; } stats.mapAll = m; if (stats.sym?.factor > 1) { const sm = new Float64Array(m.length); for (const x of all) for (let k = 0; k < m.length; k++) sm[k] += x[k]; stats.mapAll = symMapAll(job.G, sm, all.length, job.sym); } }   // 대칭 합치기 중이면 화면 지도도 짝 칸 평균
    const sum = new Float64Array(job.G.ns * job.G.nw);
    for (const B of filled) for (let k = 0; k < sum.length; k++) sum[k] += B.acc[k];
    // 평활(obs.smooth, 2026-12-08)은 화면용 sum(폭 1D)에만 — 광속·효율(photometry)은 원래 합으로
    return { stats, sum: job.obs?.smooth ? smoothAccs(job.G, [sum], job.obs)[0] : sum, photometry: photometry(job.G, sum, ledger, { fluxLm: job.fluxLm ?? 0, nLeds: job.nLeds ?? 0 }) };
  }
  // 메인 계산은 조여도 MAIN_TIGHT(1%)까지(2026-11-22 사용자 — 고화질에서 0.5% 는 몇 시간). 설정한 노이즈가 더 낮으면 그 값. 최적화 판정(JUDGE_NOISE 0.5%)은 그대로
  const goal = () => (deep ? Math.min(base(), JUDGE_NOISE) : normalGoal());
  const normalGoal = () => (job?.preview ? PREVIEW.noise : job?.obs ? Math.min(base(), Math.max(MAIN_TIGHT, judgeNoise(snap?.stats, job.obs, base()))) : base());
  // 표시 기준(진행률·남은 시간) = 실제로 멈추는 규칙: 기본 노이즈에 닿기 전에는 기본 노이즈, 닿은 뒤에는 조인 목표(최대 judgeMs) — 전에는 처음부터 조인 목표로 재서 5시간처럼 보였음
  const tightOn = () => goal() < base() && snap?.stats?.relNoise != null && snap.stats.relNoise <= base();
  const showGoal = () => (goal() < base() && !tightOn() ? base() : goal());   // 미리보기 = 2% 고정(판정용으로 조이지 않음)   // 목표 바로 아래면 더 낮은 노이즈까지
  function onTick() {
    if (!job) return;
    snap = compute();
    const rn = snap.stats?.relNoise;
    if (state === 'running' && !deep && !job.preview && doneChunks >= o.bins && rn != null && rn <= goal() && rn > JUDGE_NOISE && fineJudge(job.obs) && !clearVerdict(snap.stats, job.obs)) deep = true;
    if (state === 'running') { prog = nextProgress(prog, photons, rn, showGoal()); if (prog && tightOn()) prog = { ...prog, pct: Math.min(99.9, Math.max(prog.pct, prog.base + ((100 - prog.base) * tightMs) / o.judgeMs)) }; }   // 한도 시간 쪽으로도 오름
    if (state === 'running' && doneChunks >= o.bins && rn != null && (rn <= goal() || (deep && rn <= normalGoal() && clearVerdict(snap.stats, job.obs)))) { finish('converged'); return; }
    // 목표 경계 한도(2026-11-22 사용자) — 노이즈 목표를 조인 뒤(목표 바로 아래·겨우 통과) 계산 중 시간이 judgeMs(5분, 최적화와 같음)를 넘으면 멈춤.
    // 고화질에서 80% 가 판정 오차 안이면 끝나지 않았음(8시간+). 일시정지 사이는 lastTick 을 지워 안 셈
    if (state === 'running') {
      const t = now();
      // 기본 노이즈에 닿은 뒤부터 셈(2026-11-22) — 조인 순간부터 세면 목표 근처 설계가 기본 노이즈에도 못 닿고 멈출 수 있었음
      if (goal() < base() && rn != null && rn <= base()) { if (lastTick != null) tightMs += t - lastTick; lastTick = t; } else lastTick = null;
      if (tightMs >= o.judgeMs) { finish('judgeLimit'); return; }
    }
    if (state === 'running') pumpAll(gen);   // 쉬던 포트가 깨어났으면(GPU 꺼짐 → CPU 포트) 그 포트도 돌림(2026-11-12)
    emit();
  }
  function finish(r) { state = 'done'; deep = false; reason = r; stopTick(); snap = compute(); emit(); }

  function pause() {
    if (state === 'pending' || state === 'starting') { wantPaused = true; return; }
    if (state !== 'running') return;
    state = 'paused'; stopTick(); lastTick = null; emit();
  }
  // 중지 = 계산을 끝냄: 지금까지의 결과는 남고 이어서 못 함(다음 실행은 restart)
  function stop() { stopped = true; if (state === 'paused') emit(); else pause(); }
  function resume() {
    stopped = false;
    if (state === 'pending' || state === 'starting') { wantPaused = false; return; }
    if (state !== 'paused') return;
    state = 'running'; startTick(); emit(); pumpAll(gen);
  }
  // 목표만 바뀜 — 누적 데이터로 판정만 다시. 노이즈 목표를 현재 노이즈보다 낮추면(수렴 멈춤 상태) 계산 재개
  function setJudge({ obs = null, targetNoise = null, fluxLm = null } = {}) {
    if (targetNoise != null) o.targetNoise = targetNoise;
    if (job) {
      job = { ...job, obs: obs ? { ...job.obs, targetLen: obs.targetLen, targetWid: obs.targetWid } : job.obs, fluxLm: fluxLm ?? job.fluxLm };
      snap = compute();
      const rn = snap.stats?.relNoise;
      if (state === 'done' && reason === 'converged' && rn != null && (rn > goal() || (rn > 1.15 * JUDGE_NOISE && fineJudge(job.obs) && held(snap.stats, job.obs))) && photons < cap()) {
        prog = null; state = 'running'; reason = null; startTick(); emit(); pumpAll(gen); return;   // 사용자가 목표를 바꿔 다시 계산 — 진행률도 새로
      }
    }
    emit();
  }
  function cancel() {
    gen++; stopTick();
    if (debounce != null) { timers.clearTimeout(debounce); debounce = null; }
    job = null; pendingJob = null; pendingSeed = null; wantPaused = false; resetAcc(); state = 'idle'; reason = null; error = null;
    emit();
  }
  // 화면 해제 — 알림 없이 취소하고, 이후 호출은 무시
  function dispose() { if (disposed) return; disposed = true; cancel(); }
  // 주의: bins[].acc 는 내부 누적 배열을 그대로 넘긴다(복사 비용 회피) — 소비자는 읽기만 하고 바꾸면 안 된다.
  function snapshot() {
    return {
      state, stopped, reason, error, photons, progress: state === 'done' ? 100 : prog?.pct ?? 0, chunks: doneChunks, ignored, sceneKey: job?.sceneKey ?? null,
      stats: snap?.stats ?? null, sum: snap?.sum ?? null, photometry: snap?.photometry ?? null,
      ledger: { ...ledger }, leak: { ...leak }, paths: { ...paths }, bins: bins.map((b) => b && { acc: b.acc, n: b.n, photons: b.photons }),
      G: job?.G ?? null, obs: job?.obs ?? null, targetNoise: goal(), etaNoise: showGoal(), tightLeftMs: state === 'running' && tightOn() ? Math.max(0, o.judgeMs - tightMs) : null, preview: !!job?.preview,
    };
  }
  return { restart, pause, stop, resume, cancel, exportSeed, dispose, setJudge, snapshot };
}

// 상단 균일도와 하단 안내 램프에서 공유하는 표시 조건. 광학 판정은 별도로 유지한다.
export function bothUniformitiesMet(st, observe, state) {
  return state === 'done' && !!st?.win && !st.empty && !st.preview && !(st.relNoise > 0.05)
    && Number.isFinite(st.Ulen) && Number.isFinite(st.Uwid)
    && Number.isFinite(observe?.targetLen) && Number.isFinite(observe?.targetWid)
    && st.Ulen >= observe.targetLen && st.Uwid >= observe.targetWid;
}
