// GPU 버퍼 오류(2026-12-16 기구설계자 검토 §2): node test/gpu-chunk.mjs
// 큰 묶음은 버퍼 한도 안으로 나눠 추적(결과는 한 번에 한 것과 같음) · 버퍼를 못 만들면 원인을 바로 알리고 반으로 줄여 다시 · 앞 장면 버퍼 해제 · 복구 상태 알림
import { createGpuTracer, gpuPartMax, GPU_PART_MAX, REC } from '../src/engine/mech3d/gpu-trace.js';
import { runChunkGpu } from '../src/engine/mech3d/job.js';
import { makeChunkHost } from '../src/engine/mech3d/chunk-host.js';
import { lightData } from '../src/engine/mech3d/line.js';
import { loadTable } from './l2-util.mjs';
import { plateFixture } from './m3-fixture.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const table = loadTable(), fx = plateFixture(table);
const args = { S: fx.S, line: fx.line, obs: fx.obs, G: fx.G, emitters: fx.emitters, ledSpec: fx.ledSpec };

{ // 한 묶음 최대 광선 — 장치 한도와 상한 중 작은 쪽
  ok(gpuPartMax({ maxBufferSize: 2 ** 31, maxStorageBufferBindingSize: 2 ** 31 - 4 }) === GPU_PART_MAX, '한도가 넉넉하면 상한');
  const n = gpuPartMax({ maxBufferSize: 2 ** 23, maxStorageBufferBindingSize: 2 ** 27 });
  ok(n > 0 && n * REC * 4 <= 2 ** 23 && n < GPU_PART_MAX, `작은 장치 한도 안 (${n})`);
  ok(GPU_PART_MAX * REC * 4 < 2 ** 27, '상한 = 기본 한도 128 MB 안');
}
// 가짜 GPU — 광선 번호(first + i)와 출발점만으로 정해지는 기록
const fakeGpu = (o = {}) => {
  const calls = [];
  const g = { lost: false, maxN: o.maxN ?? 1e9, calls, notes: [], note: (t) => g.notes.push(t), async trace(S, { starts, N, first = 0, w0 }) {
    calls.push({ N, first });
    if (o.failAt?.(calls.length, N)) throw Object.assign(new Error(o.msg ?? 'GPU 버퍼를 만들지 못함'), { gpuAlloc: o.alloc !== false });
    const rec = new Float32Array(N * REC);
    for (let i = 0; i < N; i++) {
      const q = i * REC, p = first + i;
      rec[q] = 1; rec[q + 1] = 0; rec[q + 2] = 1; rec[q + 3] = starts[i * 6]; rec[q + 4] = starts[i * 6 + 1]; rec[q + 5] = 2; rec[q + 8] = 1; rec[q + 9] = w0 * (0.5 + (p % 7) / 14);
      for (let k = 0; k < 5; k++) rec[q + 13 + k] = -1;
      rec[q + 13] = 0; rec[q + 23] = 1;
      rec.set([starts[i * 6], starts[i * 6 + 1], 2, 0, 0, 1, rec[q + 9], 1, 1], q + 24);
    }
    return { rec, ms: 1 };
  } };
  return g;
};
const same = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const N = 10000;
const one = await runChunkGpu(fakeGpu(), { ...args, N, seed: 5 });
{
  const g = fakeGpu({ maxN: 3000 }), r = await runChunkGpu(g, { ...args, N, seed: 5 });
  ok(one.acc.some((v) => v > 0), '가짜 기록이 집계됨');
  ok(g.calls.map((c) => `${c.first}+${c.N}`).join() === '0+3000,3000+3000,6000+3000,9000+1000', `한도로 나눔: ${JSON.stringify(g.calls)}`);
  ok(same(r.acc, one.acc) && same(r.accAll, one.accAll) && same(r.cnt, one.cnt) && r.ledger.escaped === one.ledger.escaped && r.ledger.emitted === one.ledger.emitted && JSON.stringify(r.paths) === JSON.stringify(one.paths), '나눠 계산 = 한 번에 계산(비트 일치, 누락·중복 없음)');
}
{ // 버퍼 실패 → 반으로 줄여 같은 광선부터 다시
  const g = fakeGpu({ maxN: 8000, failAt: (k, n) => n > 3000 }), r = await runChunkGpu(g, { ...args, N, seed: 5 });
  ok(g.maxN === 2000 && g.notes.length >= 1, `줄인 크기를 기억 (${g.maxN}, 알림 ${g.notes.length})`);
  ok(same(r.acc, one.acc) && same(r.cnt, one.cnt) && r.ledger.emitted === one.ledger.emitted, '실패한 묶음을 다시 — 누락·중복 없음');
}
{ // 줄여도 안 되면 · 버퍼 문제가 아니면 그대로 실패
  const g = fakeGpu({ failAt: () => true }); let e1 = null; try { await runChunkGpu(g, { ...args, N, seed: 5 }); } catch (e) { e1 = e; }
  ok(e1?.gpuAlloc && g.calls.length < 10, `끝없이 다시 하지 않음 (${g.calls.length}번)`);
  const h = fakeGpu({ failAt: () => true, alloc: false, msg: 'GPU 장치를 잃음' }); let e2 = null; try { await runChunkGpu(h, { ...args, N, seed: 5 }); } catch (e) { e2 = e; }
  ok(/잃음/.test(e2?.message) && h.calls.length === 1, '장치 소실은 줄이지 않고 바로 실패');
}

// 가짜 WebGPU 장치 — 버퍼 생성 실패는 실제처럼 '오류 범위'로만 알 수 있고, 무효 버퍼는 mapAsync 에서 실패
globalThis.GPUBufferUsage ??= { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128 };
globalThis.GPUMapMode ??= { READ: 1 };
function fakeNavigator(o = {}) {
  const bufs = [], D = { bufs, scopes: [], destroyed: 0, lose: null };
  const raise = (kind, message) => { for (let k = D.scopes.length - 1; k >= 0; k--) if (D.scopes[k].kind === kind) { D.scopes[k].err ??= { message }; return; } D.onErr?.({ error: { message } }); };
  const device = {
    lost: new Promise((r) => { D.lose = r; }), destroy: () => { D.destroyed++; },
    addEventListener: (t, f) => { if (t === 'uncapturederror') D.onErr = f; },
    pushErrorScope: (kind) => D.scopes.push({ kind, err: null }), popErrorScope: async () => D.scopes.pop().err,
    createShaderModule: () => ({}), createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }), createBindGroup: (d) => ({ bufs: d.entries.map((e) => e.resource.buffer) }),
    createBuffer: ({ size, usage }) => { const b = { size, usage, dead: false, bad: !!o.bad?.(size, usage) }; if (b.bad) raise(o.kind ?? 'validation', `Buffer size (${size}) exceeds the max buffer size limit`);
      b.destroy = () => { b.dead = true; }; b.mapAsync = async () => { if (b.bad) throw new Error("Failed to execute 'mapAsync' on 'GPUBuffer': [Invalid Buffer (unlabeled)] is invalid due to a previous error."); }; b.getMappedRange = () => new ArrayBuffer(size); b.unmap = () => {}; bufs.push(b); return b; },
    createCommandEncoder: () => { const used = []; return { beginComputePass: () => ({ setPipeline() {}, setBindGroup(_, g) { used.push(...g.bufs); }, dispatchWorkgroups() {}, end() {} }), copyBufferToBuffer() {}, finish: () => ({ used }) }; },
    queue: { writeBuffer() {}, submit(c) { D.submits = (D.submits ?? 0) + 1; if (c.some((x) => x.used.some((b) => b.dead))) D.onErr?.({ error: { message: '[Buffer "uds 도면 번호"] used in submit while destroyed.' } }); if (o.late) D.onErr?.({ error: { message: 'late validation' } }); }, onSubmittedWorkDone: async () => { await o.hold?.(D); } },
  };
  const gpu = { requestAdapter: async () => ({ limits: { maxBufferSize: 2 ** 31, maxStorageBufferBindingSize: 2 ** 31 - 4 }, info: { vendor: 'fake' }, requestDevice: async () => device }) };
  Object.defineProperty(globalThis, 'navigator', { value: { gpu }, configurable: true, writable: true });
  return D;
}
const tr = (n) => ({ starts: new Float32Array(n * 6), N: n, seed: 1, w0: 1, wMin: 1e-3, obsFaces: fx.obs.faces });
{
  fakeNavigator({ bad: (s) => s > 1e6 }); const g = await createGpuTracer(); let e = null; try { await g.trace(fx.S, tr(8000)); } catch (x) { e = x; }
  ok(e?.gpuAlloc === true && /버퍼/.test(e.message) && /MB/.test(e.message) && /광선 8,?000/.test(e.message) && /한도/.test(e.message) && /exceeds the max/.test(e.message) && !/mapAsync/.test(e.message), `최초 원인·용도·크기·한도·광선 수: ${e?.message}`);
  ok(Number.isInteger(g.maxN) && g.maxN > 0, '추적기가 한 묶음 최대 광선을 알려 줌');
}
{ const D = fakeNavigator({ bad: (s) => s > 1e6, kind: 'out-of-memory' }); const g = await createGpuTracer(); let e = null; try { await g.trace(fx.S, tr(8000)); } catch (x) { e = x; }
  ok(e?.gpuAlloc && /메모리/.test(e.message), `메모리 부족으로 구분: ${e?.message}`);
  ok(D.scopes.length === 0 && D.bufs.filter((b) => !b.dead).length <= 2, '실패해도 묶음 버퍼 해제(장면 버퍼 2개만 남음)'); }
{ const D = fakeNavigator(); const g = await createGpuTracer(); await g.trace(fx.S, tr(100)); const S2 = plateFixture(table).S; await g.trace(S2, tr(100));
  ok(D.bufs.filter((b) => !b.dead).length === 2, `장면이 바뀌면 앞 장면 버퍼 해제 (남은 ${D.bufs.filter((b) => !b.dead).length}개)`);
  await g.trace(fx.S, tr(100)); ok(D.bufs.filter((b) => !b.dead).length === 2, '되돌아온 장면은 다시 올림');
  const big = D.bufs.length; await g.trace(fx.S, tr(200000)); ok(D.bufs.slice(big).filter((b) => b.usage & 4 && b.size > 16).every((b) => b.size <= 65536 * REC * 4), '결과 버퍼 = 슬라이스 크기만');
  g.destroy(); ok(D.destroyed === 1 && g.lost, '끈 장치는 해제'); }
{ // 계산 중에 새 도면이 와도(설계 변경) 먼저 하던 계산의 버퍼는 끝날 때까지 남김(2026-12-16) — 바로 해제하면 'used in submit while destroyed' 로 GPU 가 꺼졌음
  const S2 = plateFixture(table).S, hold = () => new Promise((r) => setTimeout(r, 2)), D = fakeNavigator({ hold }), g = await createGpuTracer();
  const res = await Promise.allSettled([g.trace(fx.S, tr(5000)), new Promise((r) => setTimeout(r, 3)).then(() => g.trace(S2, tr(5000)))]), live = () => D.bufs.filter((b) => !b.dead).length;
  ok(res.every((r) => r.status === 'fulfilled'), `겹친 두 도면 계산이 모두 끝남: ${res.map((r) => r.reason?.message ?? '정상').join(' / ')}`);
  ok(live() === 2, `둘 다 끝나면 지금 도면 버퍼만 남음 (${live()}개)`);
  const S3 = plateFixture(table).S, n0 = D.bufs.length; await Promise.all([g.trace(S3, tr(100)), g.trace(S3, tr(100))]);
  ok(live() === 2 && D.bufs.length - n0 === 2 + 2 * 7, `같은 도면을 동시에 불러도 한 번만 올림 (남은 ${live()}개)`);
  const r3 = await Promise.allSettled([g.trace(fx.S, tr(5000)), g.trace(S2, tr(5000)), g.trace(fx.S, tr(5000))]); ok(r3.every((r) => r.status === 'fulfilled') && live() === 2, `도면을 오가며 겹쳐도 정상 (남은 ${live()}개)`);
}
{ fakeNavigator({ late: true }); const g = await createGpuTracer(); let e = null; try { await g.trace(fx.S, tr(100)); } catch (x) { e = x; }
  ok(/late validation/.test(e?.message), `실행 중 오류를 0 값 결과로 넘기지 않음: ${e?.message}`); }
{ const D = fakeNavigator(); const g = await createGpuTracer(); D.lose({ reason: 'unknown', message: 'DXGI hung' }); await new Promise((r) => setTimeout(r, 0));
  ok(g.lost && /unknown/.test(g.lostWhy) && /DXGI hung/.test(g.lostWhy), `장치 소실 사유: ${g.lostWhy}`); }

{ // 복구 상태 — 몇 번째 시도인지 · 다시 켜기 실패도 남은 횟수만큼 · 다 쓰면 CPU 유지
  const host = makeChunkHost({ getTable: () => table, getDb: () => null }), timers = [], log = []; let n = 0, gone = 0;
  const bad = () => ({ lost: false, maxN: 1e9, destroy: () => gone++, trace: () => Promise.reject(new Error('GPU 오류 X')) });
  host.setGpu(bad(), (m, s) => log.push([m, s?.retry ?? 0, s?.max]), { make: async () => { if (++n < 3) return null; return bad(); }, onBack: (t, k) => log.push(['back', k]), delayMs: 3000, max: 3, timers: { setTimeout: (f) => timers.push(f) } });
  host.handle({ type: 'scene', sceneKey: 'a', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  await host.handle({ type: 'chunk', sceneKey: 'a', seed: 1, N: 200 });
  ok(gone === 1 && log[0][0] === 'GPU 오류 X' && log[0][1] === 1 && log[0][2] === 3, `첫 실패 → 장치 해제 · 1/3 예약: ${JSON.stringify(log)}`);
  await timers.shift()(); await timers.shift()(); await timers.shift()();
  ok(log[1][1] === 2 && log[2][1] === 3 && log[3][0] === 'back' && log[3][1] === 3 && host.gpu, `다시 켜기 실패도 이어 시도: ${JSON.stringify(log)}`);
  await host.handle({ type: 'chunk', sceneKey: 'a', seed: 1, N: 200 });
  ok(log[4][1] === 0 && timers.length === 0 && !host.gpu, '횟수를 다 쓰면 CPU 유지로 알림');
}
console.log(`gpu-chunk: PASS=${pass} FAIL=${fail}`);
if (fail) process.exit(1);
