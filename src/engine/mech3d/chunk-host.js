// 점진 계산 Worker 의 장면 캐시·청크 처리 — spec 2026-10-15 m3-cad-ui §4. 순수(Worker 와 Node 시험이 같이 씀).
// 'scene': 장면·BVH·관측 라인을 한 번 만들어 sceneKey 로 기억. 'chunk': 기억한 장면과 sceneKey 가 같을 때만 runChunk.
import { lineFromData } from './line.js';
import { composeScene, runChunk, runChunkGpu, samplePath, partsOnPath, obsVirtual } from './job.js';
import { milkyGridOptics, rwCoeffs } from './reweight.js';

// getTable(): L2 산란 응답표, getDb(): 실측소재 DB(없으면 null)
export function makeChunkHost({ getTable, getDb = () => null }) {
  let mech = null;   // 든 기구 메쉬(부품 배열) — 장면 메시지의 빈 부품(null = 앞과 같음, pool.slimScene)을 채움
  let cache = null, gpu = null, gpuFail = () => {}, rec = null, recovered = 0;
  return {
    // GPU 추적기(gpu-trace.createGpuTracer) — 있으면 청크를 GPU 로(실패하면 끄고 CPU 로). onFail(메시지) 알림
    // recover(선택, 2026-11-12) = { make() → Promise<추적기|null>, onBack(t), delayMs, max, timers } — GPU 가 멈춰 꺼지면 delayMs 뒤 새로 만들어 다시 씀(최대 max 번).
    // 드라이버가 GPU 를 재설정한 뒤에는 새 장치로 다시 쓸 수 있음 — 한 번 멈췄다고 남은 계산을 모두 CPU 로 하면 몇 배 느려짐
    setGpu(t, onFail = () => {}, recover = null) { gpu = t; gpuFail = onFail; if (recover) rec = recover; },
    get gpu() { return gpu; },
    get sceneKey() { return cache?.sceneKey ?? null; },
    // 반환 { reply, transfer } — 처리할 메시지가 아니면 null
    handle(m) {
      if (m.type === 'run') return { reply: { error: 'run 메시지는 제거됨 — 점진 계산을 사용하세요' }, transfer: [] };   // 구 호출(main.js, Task 10 전)이 멈추지 않게
      if (m.type === 'scene') {
        if (cache?.sceneKey === m.sceneKey) return { reply: { sceneKey: m.sceneKey, ready: true }, transfer: [] };   // 같은 장면 — 다시 만들지 않음
        try {
          const mp = m.mechParts.map((p, i) => p ?? mech?.[i] ?? null);   // 받은 즉시 갱신(뒤에서 실패해도 pool 의 held 와 같게)
          if (mp.some((p) => !p)) { mech = null; return { reply: { sceneKey: m.sceneKey, needMech: true }, transfer: [] }; }   // 든 것이 없음(새 Worker 등) — 전부 다시 받음
          mech = mp;
          const table = getTable();
          if (!table) throw new Error('L2 산란 응답표가 없음');
          const prev = cache?.S ?? null;   // 앞 장면 — LED 만 움직였으면 BVH 를 고쳐 씀(다시 만들지 않음)
          cache = null;   // 실패하면 이전 장면도 쓰지 않음
          const db = getDb(), rt = { name: 'mech', parts: mp }, line = lineFromData(m.lineData);   // 합친 메쉬·BVH 는 composeScene 이 한 번만
          const S = composeScene({ rt, mspec: m.mspec, ledParts: m.ledParts, table, db, line, prev });
          cache = { sceneKey: m.sceneKey, db, S, line, G: m.G, obs: m.obs, emitters: m.emitters, ledSpec: m.mspec.light.spec, mspec: m.mspec };
          return { reply: { sceneKey: m.sceneKey, ready: true }, transfer: [] };
        } catch (e) { cache = null; return { reply: { sceneKey: m.sceneKey, error: String(e?.message ?? e) }, transfer: [] }; }
      }
      if (m.type === 'interactive') { gpu?.setInteractive?.(!!m.on); return { reply: null, transfer: [] }; }   // 3D 화면 조작 중 = GPU 를 작게 나눠 화면에 틈(2026-11-12) — 응답 없음
      if (m.type === 'drop') { cache = null; mech = null; return { reply: { dropped: true }, transfer: [] }; }   // 쉬는 Worker — 장면을 내려놓음(메모리)
      if (m.type === 'path') {   // 대표 광경로 — { emitter, want, nMech } → { path: { pts, dir } | null }
        if (!cache || cache.sceneKey !== m.sceneKey) return { reply: { sceneKey: m.sceneKey, stale: true }, transfer: [] };
        const { S, line, obs, G, ledSpec } = cache;
        return { reply: { sceneKey: m.sceneKey, path: samplePath({ S, line, obs, G, emitters: [m.emitter ?? cache.emitters[0]], ledSpec, want: m.want, nMech: m.nMech ?? Infinity }) }, transfer: [] };
      }
      if (m.type === 'partsOnPath') {   // 광경로 위 부품 — { nMech } → { result: { shares, observed, photons } }
        if (!cache || cache.sceneKey !== m.sceneKey) return { reply: { sceneKey: m.sceneKey, stale: true }, transfer: [] };
        const { S, line, obs, G, ledSpec, emitters } = cache;
        return { reply: { sceneKey: m.sceneKey, result: partsOnPath({ S, line, obs, G, emitters, ledSpec, nMech: m.nMech ?? Infinity }) }, transfer: [] };
      }
      if (m.type === 'chunk') {
        if (!cache || cache.sceneKey !== m.sceneKey) return { reply: { sceneKey: m.sceneKey, stale: true }, transfer: [] };
        const { S, line, obs, G, ledSpec } = cache, emitters = m.emitters ?? cache.emitters;   // P4 ②: 후보 위치 LED 만
        let rw = null;
        if (m.rw) {
          const pi = m.rw.part;
          if (!Number.isInteger(pi) || pi < 0 || pi >= cache.mspec.parts.length || cache.mspec.parts[pi].material?.kind !== 'milky') return { reply: { sceneKey: m.sceneKey, error: 'rw.part 는 Milky 부품 번호여야 함' }, transfer: [] };
          // P4 ①: 기준 = 장면의 그 부품 광학값, 격자 = 같은 부품의 Milky 만 바꾼 값
          const grid = milkyGridOptics(cache.mspec.parts[m.rw.part], { table: getTable(), db: cache.db }, m.rw.milkies);
          rw = { part: m.rw.part, C: rwCoeffs(S.optics[m.rw.part], grid) };
        }
        const args = { S, line, obs, G, emitters, ledSpec, N: m.N, seed: m.seed, rw };
        // 청크 사이에 GPU 장치를 잃음(device.lost, 2026-11-22 'Worker 응답 없음 (chunk 90초)') — 이 청크는 GPU 크기라 CPU 로 통째 돌리면 제한 시간을 넘김 → 위와 같은 규칙
        if (gpu?.lost) {
          gpuOff(gpu.lostWhy ?? 'GPU 장치를 잃음');
          if (m.cpuMax > 0 && m.N > m.cpuMax) return { reply: { sceneKey: m.sceneKey, gpuRetry: true }, transfer: [] };
        }
        if (gpu && !obsVirtual(S, obs)) {
          // GPU 가 청크 중에 멈추면 GPU 를 끄고 CPU 로 — 단 cpuMax(점진 계산이 줌)보다 큰 GPU 몫 청크는 CPU 로 통째 돌리면 청크 제한 시간을 넘기므로
          // gpuRetry 로 돌려보내 호출 쪽이 CPU 크기로 다시 보내게 함(2026-11-12, 'Worker 응답 없음' 원인)
          return runChunkGpu(gpu, args).then((r) => pack(m, r), (e) => {
            gpuOff(String(e?.message ?? e));
            if (m.cpuMax > 0 && m.N > m.cpuMax) return { reply: { sceneKey: m.sceneKey, gpuRetry: true }, transfer: [] };
            return pack(m, runChunk(args));
          });
        }
        return pack(m, runChunk(args));
      }
      return null;
    },
  };
  // GPU 끄기 — 장치를 놓아 메모리를 돌려주고, 다음 다시 켜기 번호(0 = 더 안 함, CPU 유지)와 함께 알림
  function gpuOff(msg) { const t = gpu; gpu = null; try { t?.destroy?.(); } catch { /* 이미 없어진 장치 */ } const retry = scheduleRecover(); gpuFail(msg, { retry, max: rec?.max ?? 3 }); }
  function scheduleRecover() {
    if (!rec || recovered >= (rec.max ?? 3)) return 0;
    const n = ++recovered, T = rec.timers ?? globalThis;
    T.setTimeout(async () => {
      let t = null, err = ''; try { t = await rec.make(); } catch (e) { err = String(e?.message ?? e); }
      if (t && !gpu) { gpu = t; rec.onBack?.(t, n); }
      else if (!gpu) { const retry = scheduleRecover(); gpuFail(`GPU 다시 켜기 실패 (${n}번째)${err ? ` — ${err}` : ''}`, { retry, max: rec.max ?? 3 }); }   // 예전에는 한 번 실패하면 남은 횟수가 있어도 조용히 CPU 로 남았음
    }, rec.delayMs ?? 3000);
    return n;
  }
  function pack(m, r) {
    const reply = { sceneKey: m.sceneKey, acc: r.acc, accAll: r.accAll, cnt: r.cnt, ledger: r.ledger, leak: r.leak, escObs: r.escObs, paths: r.paths, ms: r.ms, ...(r.gpu ? { gpu: true } : {}) };
    const transfer = [r.acc.buffer, r.accAll.buffer, r.cnt.buffer];
    if (r.rw) { reply.rw = { ...r.rw, milkies: m.rw.milkies }; transfer.push(r.rw.acc.buffer); }
    return { reply, transfer };
  }
}
