// 3D 계산 Worker 풀 — main.js(P3) 에서 옮김. 0번 Worker 는 라인 인식에도 쓴다. 필요한 만큼 늘리고 유지(L2 표 재적재 방지).
// ports() = 점진 계산 제어기용 포트 [{ send(msg) → Promise<reply> }] (K = 논리 코어 수 − 1, 1~15 — 측정: 16스레드에서 8→15개면 ±5% 12초→9초)
// 풀은 app.js 가 한 번 만들어 3D↔평판 전환·다시 마운트에도 유지한다(Worker·L2 표 재적재 = 수 초 방지). warm() = K 개 미리 띄우기.
// l2Raw(): 메인이 이미 읽은 L2 원자료 { meta, data, refAD } — init 에 복사해 넘겨 Worker 마다 fetch·gzip 풀기를 건너뜀(없으면 Worker 가 받음)
// GPU: 마지막 Worker 가 GPU 를 찾아(WebGPU) 있으면 GPU 로 추적, 없으면 그 Worker 도 CPU 로 계산 — 포트 수는 같다. gpu() = { ok, name, error } | null(확인 중)
const TIMEOUT = 10 * 60 * 1000;
// localStorage uds.gpu = '0' 이면 GPU 를 쓰지 않음(비교·문제 해결용)
const gpuAllowed = () => { try { return !!globalThis.navigator?.gpu && localStorage.getItem('uds.gpu') !== '0'; } catch { return !!globalThis.navigator?.gpu; } };

// 큰 도면 메모리 상한(2026-11-02) — 도면은 Worker 마다 따로 들고 있어 '삼각형 수 × Worker 수' 만큼 메모리를 씀. 탭이 약 7.5 GB 에서 메모리 부족으로 죽었음(크래시 덤프).
// 동시에 장면을 드는 Worker 수를 줄여 넘지 않게(느려질 뿐 결과는 같음). 실측 Worker 하나 ≈ 145 B/삼각형 — 쓰레기 수거 지연을 더해 2배로 노이즈
export const SCENE_BUDGET = 4e9, SCENE_BYTES_PER_TRI = 300;
export const sceneWorkerLimit = (tris, size) => Math.max(1, Math.min(size, Math.floor(SCENE_BUDGET / (SCENE_BYTES_PER_TRI * Math.max(1, tris)))));
const sceneTris = (m) => [...(m.mechParts ?? []), ...(m.ledParts ?? [])].reduce((n, p) => n + (p.triangles?.length ?? 0) / 3, 0);

// 기구 메쉬는 Worker 에 한 번만 보냄(2026-11-15) — 최적화 후보마다 173만 삼각형(수십 MB)을 Worker 마다 복사해 화면이 멈추고 메모리가 치솟았음.
// held = 그 Worker 가 든 부품 배열(마지막으로 보낸 mechParts). 같은 배열(positions·triangles·faceIds)인 부품은 null 로 보내고 Worker(chunk-host)가 든 것으로 채움
export function slimScene(held, msg) {
  if (!held || !msg.mechParts) return msg;
  return { ...msg, mechParts: msg.mechParts.map((p, i) => { const h = held[i]; return h && h.positions === p.positions && h.triangles === p.triangles && h.faceIds === p.faceIds ? null : p; }) };
}
export function createPool({ dbLists, l2Raw = () => null, onStatus = () => {}, onGpu = () => {}, onGpuNote = () => {} }) {
  const pending = new Map(), pool = [];
  let gpu = null;
  let reqId = 0, loadFails = 0;   // 모듈 로드 실패로 다시 띄운 횟수(무한 반복 방지)
  const lastScene = [], loaded = [], held = [];   // held[k] = Worker k 가 든 기구 부품(slimScene)   // 포트별 마지막 장면 메시지(새로 띄운 Worker 에 다시 보냄) · Worker 에 실제로 올라간 장면 번호
  let limit = Infinity;   // 큰 도면이면 장면을 드는 Worker 수 제한(sceneWorkerLimit)
  function onMessage(e) {
    const d = e.data;
    if (d.id == null) { if (d.gpu) { gpu = d.gpu; onGpu(gpu); } else if (d.gpuNote) onGpuNote(d.gpuNote); else if (d.error) onStatus(`계산 Worker 초기화 실패: ${d.error}`); return; }
    const p = pending.get(d.id);
    if (p) { pending.delete(d.id); clearTimeout(p.timer); d.error ? p.rej(new Error(d.error)) : p.res(d); }
  }
  // Worker 를 풀에서 빼고 종료, 그 Worker 에 걸린 호출은 모두 실패 처리(다음 호출 때 새로 만든다)
  function drop(w, msg) {
    w.terminate();
    const k = pool.indexOf(w); if (k >= 0) pool.splice(k, 1);
    loaded.length = 0; held.length = 0;   // 번호가 밀림 — 다음 청크 때 장면부터 다시
    for (const [id, p] of pending) if (p.w === w) { pending.delete(id); clearTimeout(p.timer); p.rej(new Error(msg)); }
  }
  function killAll(msg) { for (const w of pool.slice()) drop(w, msg); }
  function spawn(k) {
    const w = new Worker(new URL('../../engine/mech3d/mc3d-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = onMessage;
    // 오류: 메시지 없는 Event = 모듈 파일을 못 받음(서버 혼잡 등) → 같은 자리에 새 Worker(걸린 호출은 '다시 시도 가능'으로 실패 → ports.send 가 장면부터 다시 보냄). 그 밖·반복 실패 = 알리고 뺌
    w.onerror = (e) => {
      const k2 = pool.indexOf(w);
      if (!e.message && k2 >= 0 && ++loadFails <= 6) {
        w.terminate(); pool[k2] = spawn(k2); loaded[k2] = null; held[k2] = null;
        for (const [id, p] of pending) if (p.w === w) { pending.delete(id); clearTimeout(p.timer); p.rej(Object.assign(new Error('계산 Worker 다시 띄움(파일 받기 실패)'), { retry: true })); }
        return;
      }
      const msg = `계산 Worker 오류: ${e.message || '모듈을 불러오지 못함 — 새로고침(Ctrl+F5)'}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`; onStatus(msg); drop(w, msg);
    };
    w.postMessage({ type: 'init', l2Base: new URL('../../engine/l2/data/', import.meta.url).href, l2: l2Raw() ?? undefined, db: dbLists(), gpu: k === size() - 1 && gpuAllowed() });
    return w;
  }
  const worker = (k = 0) => { while (pool.length <= k) pool.push(spawn(pool.length)); return pool[k]; };
  const call = (w, msg) => new Promise((res, rej) => {
    const id = ++reqId;
    const timer = setTimeout(() => { if (pending.has(id)) drop(w, '계산 시간 초과(10분) — 다시 시도하세요'); }, TIMEOUT);
    pending.set(id, { res, rej, w, timer });
    w.postMessage({ ...msg, id });
  });
  // 장면 보내기 — 든 부품은 빼고 보냄. Worker 가 든 것이 없다고 하면(needMech, 그때 Worker 는 든 것을 비움) 전부 다시. 실패하면 든 것을 모르는 것으로
  const sceneCall = async (k, msg) => {
    try {
      const slim = slimScene(held[k], msg);
      held[k] = msg.mechParts ?? null;   // 보내는 순간 갱신 — 메시지는 순서대로 가므로 겹쳐 보낸 다음 장면도 이 기준으로 뺌
      let r = await call(worker(k), slim);
      if (r.needMech) { held[k] = msg.mechParts ?? null; r = await call(worker(k), msg); }
      return r;
    } catch (e) { held[k] = null; throw e; }
  };
  const size = () => Math.max(1, Math.min(15, (navigator.hardwareConcurrency ?? 4) - 1));   // 메인 스레드(화면) 몫으로 코어 1개 남김 — 12개로 줄이면 ±5% 가 10초 목표를 넘음(실측 14.8초)
  // GPU 를 쓰면 CPU Worker 는 (논리 코어/2 − 2)개만 — 실측(16스레드·Intel Gen-9): CPU 14개 7.6만/s, GPU+CPU 6개 14만/s, GPU+CPU 14개 8.2만/s
  // (CPU 가 많으면 GPU 를 먹이는 Worker·전력 몫이 모자람). off() = 이 포트는 쉼(계산 루프가 다음 청크를 보내지 않음)
  const cpuWithGpu = () => Math.max(1, Math.floor((navigator.hardwareConcurrency ?? 4) / 2) - 2);
  // 포트 보내기 — Worker 를 다시 띄웠으면(retry) 잠깐 쉬고 장면부터 다시 보낸 뒤 같은 요청(최대 3번)
  // 쉬는 포트(off)에는 장면을 보내지 않음 — 계산 안 하는 Worker 까지 도면을 들고 있었음. 나중에 그 포트가 일하게 되면(GPU 소실 등) 첫 청크 때 장면부터 보냄
  const isOff = (k) => { const last = k === size() - 1, ok = !!gpu?.ok; return ok ? !last && k >= Math.min(cpuWithGpu(), limit - 1) : k >= limit; };
  const sendK = async (k, msg) => {
    if (msg.type === 'scene') {
      lastScene[k] = msg;
      limit = sceneWorkerLimit(sceneTris(msg), size());
      if (isOff(k)) {
        if (loaded[k]) { loaded[k] = null; held[k] = null; call(worker(k), { type: 'drop' }).catch(() => {}); }   // 옛 장면도 내려놓음
        return { sceneKey: msg.sceneKey, ready: true, skipped: true };
      }
    } else if (msg.type !== 'drop' && lastScene[k]?.sceneKey === msg.sceneKey && loaded[k] !== msg.sceneKey) await sceneCall(k, lastScene[k]).then(() => { loaded[k] = msg.sceneKey; });
    for (let n = 0; ; n++) {
      try { const r = await (msg.type === 'scene' ? sceneCall(k, msg) : call(worker(k), msg)); if (msg.type === 'scene' && !r.error) loaded[k] = msg.sceneKey; return r; } catch (e) {
        if (!e.retry || n >= 3) throw e;
        await new Promise((r) => setTimeout(r, 300 * (n + 1)));
        loaded[k] = null;
        if (msg.type !== 'scene' && lastScene[k]) { await sceneCall(k, lastScene[k]); loaded[k] = lastScene[k].sceneKey; }
      }
    }
  };
  const ports = () => Array.from({ length: size() }, (_, k) => ({ send: (msg) => sendK(k, msg), gpu: k === size() - 1, off: () => isOff(k) }));
  const warm = () => { for (let k = 0; k < size(); k++) worker(k); };
  const setInteractive = (on) => { for (const w of pool) w.postMessage({ type: 'interactive', on: !!on }); };   // 3D 화면 조작 중 — GPU 계산을 잘게(화면 끊김 방지, 2026-11-12)
  const setDb = (db) => { for (const w of pool) w.postMessage({ type: 'db', db }); };   // 이미 뜬 Worker 의 소재 DB 갱신(새 Worker 는 init 에서)
  return { worker, call, killAll, ports, warm, setDb, setInteractive, gpu: () => (gpuAllowed() ? gpu : { ok: false, name: null, error: globalThis.navigator?.gpu ? '설정에서 끔' : null }), cpuWorkers: () => (gpu?.ok ? cpuWithGpu() : size()), sceneLimit: () => limit };
}
