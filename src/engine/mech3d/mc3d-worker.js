// 3D 계산 Worker — 입력:
//   { type:'init', l2Base, l2?, db } → L2 표·소재 DB 로드 (l2 = 메인이 읽은 원자료 { meta, data, refAD } — 있으면 fetch 안 함)
//   { type:'db', db } → 소재 DB 교체(풀은 3D 모드를 나가도 유지되므로 다시 들어올 때 최신 DB 로)
//   { type:'line', id, parts, faces, dir } → { id, lineData }  (전체 L.data — 래스터 포함. 메인이 tallyGeometry(G) 계산에 씀)
//   { type:'scene', id, sceneKey, mechParts, mspec, ledParts, lineData, G, obs, emitters } → { id, sceneKey, ready:true }
//   { type:'chunk', id, sceneKey, seed, N, rw?:{part, milkies}, emitters? } → { id, sceneKey, acc, cnt, ledger, leak, escObs, ms, rw?:{acc, sf, sf2, n, milkies} } | { id, sceneKey, stale:true }
//     (spec 2026-10-15 m3-cad-ui §4 — 장면은 한 번 만들고 청크만 반복. chunk-host.js 계약)
//   init 에 gpu:true 면 GPU 를 찾아 청크를 GPU 로 추적 — 결과를 { gpu: { ok, name, error? } } 로 알림(id 없음). 실패·장치 소실 → CPU 로 계속
//   오류: { id, error }
import { initL2, l2State, browserLoader, bufferLoader, setMaterialDb } from '../l2/runtime.js';
import { createDb } from '../../model/materials-db.js';
import { recognizeLine } from './line.js';
import { makeChunkHost } from './chunk-host.js';
import { createGpuTracer } from './gpu-trace.js';

let ready = null, db = null;
const host = makeChunkHost({ getTable: () => l2State().table, getDb: () => db });
self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      ready = initL2(m.l2 ? bufferLoader(m.l2) : browserLoader(m.l2Base));
      db = createDb(m.db?.base ?? [], m.db?.user ?? []);
      setMaterialDb(db);
      await ready;
      if (m.gpu) {
        let t = null, err = null;
        try { t = await createGpuTracer(); } catch (e) { err = String(e?.message ?? e); }
        // GPU 가 멈추면 끄고(CPU 포트가 이어 받음) 3초 뒤 새 장치로 다시 — 되면 ok:true 로 알려 다시 GPU 로(최대 3번, 2026-11-12)
        const tell = (g) => { g.note = (text) => self.postMessage({ gpuNote: text }); return g; };   // 묶음을 줄여 계속함 — 기록만
        if (t) host.setGpu(tell(t), (msg, s) => self.postMessage({ gpu: { ok: false, name: t.name, error: msg, retry: s?.retry ?? 0, max: s?.max ?? 0 } }),
          { make: createGpuTracer, onBack: (g, n) => { tell(g); self.postMessage({ gpu: { ok: true, name: g.name, error: null, recovered: n } }); }, delayMs: 3000, max: 3 });
        self.postMessage({ gpu: { ok: !!t, name: t?.name ?? null, error: err } });
      }
      return;
    }
    if (m.type === 'interactive') { host.handle(m); return; }   // 3D 화면 조작 중/끝 — 답하지 않음(계산 중에도 바로 반영)
    if (m.type === 'db') { db = createDb(m.db?.base ?? [], m.db?.user ?? []); setMaterialDb(db); return; }
    if (m.type === 'line') {
      const L = recognizeLine(m.parts, m.faces, m.dir, { axis: m.axis ?? null });   // axis = LED 배열 방향(넓은 판 관측면의 길이 방향)
      self.postMessage({ id: m.id, lineData: L.data });
      return;
    }
    await ready;
    const out = await host.handle(m);
    if (out) self.postMessage({ id: m.id, ...out.reply }, out.transfer);
  } catch (e) { self.postMessage({ id: m.id, error: String(e?.message ?? e) }); }
};
