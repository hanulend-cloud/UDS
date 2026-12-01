// 청크 실행·새는 빛·Worker 장면 캐시(Node 모의): node test/mech3d-chunk.mjs
import { runJob, runChunk, samplePath, partsOnPath, wideFaces } from '../src/engine/mech3d/job.js';
import { makeChunkHost } from '../src/engine/mech3d/chunk-host.js';
import { lightData } from '../src/engine/mech3d/line.js';
import { loadTable } from './l2-util.mjs';
import { plateFixture } from './m3-fixture.mjs';
import { ok, done } from './mech3d-util.mjs';

const table = loadTable(), fx = plateFixture(table);
const base = { S: fx.S, line: fx.line, obs: fx.obs, G: fx.G, emitters: fx.emitters, ledSpec: fx.ledSpec };
const J = runJob({ ...base, N: 20000, seed: 3, batches: 10 });
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);
{   // 누적 동등성: 청크 c(시드 3·7919+c, 2000개) = runJob 배치 c — 비트 일치
  const ch = Array.from({ length: 10 }, (_, c) => runChunk({ ...base, N: 2000, seed: 3 * 7919 + c }));
  ok(ch.every((r, c) => same(r.acc, J.accs[c]) && same(r.cnt, J.cnts[c])), '청크 10개 acc·cnt = runJob 배치 10개(비트 일치)');
  const led = ch.reduce((a, r) => { for (const k in r.ledger) a[k] = (a[k] ?? 0) + r.ledger[k]; return a; }, {});
  ok(Object.keys(J.ledger).every((k) => led[k] === J.ledger[k]), '원장 합 = runJob 원장(비트 일치)');
  // 새는 빛: 관측면(0|1) 은 없고, 판 아랫면(0|0)·틈으로 바로 나감(-1|-1) 은 있음. Σleak + escObs = escaped
  const r = ch[0], tot = Object.values(r.leak).reduce((a, b) => a + b, 0);
  ok(!('0|1' in r.leak) && r.leak['0|0'] > 0 && r.leak['-1|-1'] > 0, `새는 빛 면: ${Object.keys(r.leak).join(', ')}`);
  ok(Math.abs(tot + r.escObs - r.ledger.escaped) <= 1e-9 * r.ledger.escaped, `Σleak ${tot.toFixed(4)} + 관측면 ${r.escObs.toFixed(4)} = 탈출 ${r.ledger.escaped.toFixed(4)}`);
}
{   // 관측면을 통과하는 빛(2026-11-30 통합 규칙) — LED 쪽을 보는 판 아랫면도 들어오는 빛으로 균일도가 나옴(전에는 되돌아 나온 반사광만)
  const { recognizeLine } = await import('../src/engine/mech3d/line.js'), { tallyGeometry } = await import('../src/engine/mech3d/tally.js');
  const fb = [{ part: 0, face: 0 }], lb = recognizeLine([fx.plate], fb, [0, 0, -1]), ob = { ...fx.obs, faces: fb, dir: [0, 0, -1] }, Gb = tallyGeometry(lb, ob);
  const rb = runChunk({ ...base, line: lb, obs: ob, G: Gb, N: 4000, seed: 9 }), rt = runChunk({ ...base, N: 4000, seed: 9 });
  const sb = rb.acc.reduce((a, b) => a + b, 0) / rb.ledger.emitted, st = rt.acc.reduce((a, b) => a + b, 0) / rt.ledger.emitted;
  ok(sb > 0.2 && st > 0.02, `아랫면(들어오는 빛) ${(sb * 100).toFixed(1)}% · 윗면(나가는 빛) ${(st * 100).toFixed(1)}% — 둘 다 같은 규칙으로 잼`);
  // 불투명 판(2026-11-30 사용자: 어떤 소재라도) — 아랫면에 닿는 빛으로 잼
  const { composeScene } = await import('../src/engine/mech3d/job.js'), { defaultPart } = await import('../src/engine/mech3d/materials.js');
  const So = composeScene({ rt: fx.rt, mspec: { ...fx.mspec, parts: [defaultPart(0, '판', 1)] }, ledParts: null, table, db: null, line: lb });
  const ro = runChunk({ ...base, S: So, line: lb, obs: ob, G: Gb, N: 4000, seed: 9 }), so = ro.acc.reduce((a, b) => a + b, 0) / ro.ledger.emitted;
  ok(so > 0.2, `불투명 판 아랫면(닿는 빛) ${(so * 100).toFixed(1)}%`);
  ok(Math.abs(ro.ledger.obsIn - ro.accAll.reduce((x, y) => x + y, 0)) < 1e-9 && ro.ledger.obsIn > 0, `원장 obsIn = 관측면 전체 집계 ${ro.ledger.obsIn.toFixed(3)}`);
}
{   // GPU 기록의 관측면 통과(24~) → CPU onCross 와 같은 집계(가짜 GPU) · 관측면 목록을 GPU 에 넘김
  const { runChunkGpu } = await import('../src/engine/mech3d/job.js'), { REC, XR, XK } = await import('../src/engine/mech3d/gpu-trace.js');
  let gotObs = null;
  const fake = { trace: async (S, o) => { gotObs = o.obsFaces; const rec = new Float32Array(o.N * REC); for (let p = 0; p < o.N; p++) { const b = p * REC; rec[b + 1] = -1; for (let k = 13; k < 18; k++) rec[b + k] = -1; }
    rec[23] = 2; rec.set([50, 3, 2, 0, 0, 1, 0.5, 0, 0], 24); rec.set([20, 3, 2, 0, 0, -1, 0.25, 0, 0], 24 + XR); return { rec, ms: 1 }; } };
  const g = await runChunkGpu(fake, { ...base, N: 3, seed: 1 }), sum = g.acc.reduce((a, b) => a + b, 0);
  ok(REC === 24 + XK * XR && JSON.stringify(gotObs) === JSON.stringify(fx.obs.faces) && Math.abs(sum - 0.75) < 1e-6, `GPU 통과 기록 2개(나감·들어옴) = 합 ${sum} (0.75), 관측면 목록 전달`);
}
{   // Worker 장면 캐시(chunk-host): 장면 전 청크 = stale, 장면 후 청크 = runJob 배치 0, 다른 sceneKey = stale
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  const scene = { type: 'scene', sceneKey: 'k1', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters };
  ok(host.handle({ type: 'chunk', sceneKey: 'k1', seed: 1, N: 10 }).reply.stale === true, '장면 전 청크 → stale');
  const s = host.handle(scene);
  ok(s.reply.ready === true && s.reply.sceneKey === 'k1' && host.sceneKey === 'k1', '장면 메시지 → ready, sceneKey 기억');
  const c = host.handle({ type: 'chunk', sceneKey: 'k1', seed: 3 * 7919, N: 2000 });
  ok(same(c.reply.acc, J.accs[0]) && c.transfer.length === 3 && c.reply.accAll?.length === c.reply.acc.length && c.reply.leak && Number.isFinite(c.reply.escObs), 'host 청크 = runJob 배치 0, 전송 버퍼 3개(acc·accAll·cnt)');
  ok(host.handle({ type: 'chunk', sceneKey: 'k0', seed: 1, N: 10 }).reply.stale === true, '다른 sceneKey 청크 → stale');
  const rr = host.handle({ type: 'run' }).reply;
  ok(typeof rr.error === 'string' && rr.error.includes('run 메시지는 제거됨'), '구 run 메시지 → error 응답');
  ok(host.handle({ ...scene, mechParts: null }).reply.ready === true, '같은 sceneKey 장면 → 다시 만들지 않고 ready');
  const be = host.handle({ ...scene, sceneKey: 'k2', mechParts: null }).reply;
  ok(typeof be.error === 'string' && be.sceneKey === 'k2' && host.sceneKey === null, '장면 생성 오류 → {sceneKey, error}, 캐시 비움');
  ok(host.handle({ type: 'chunk', sceneKey: 'k1', seed: 1, N: 10 }).reply.stale === true, '오류 후 이전 장면 청크 → stale');
  ok(host.handle({ type: 'line' }) === null, '모르는 메시지 → null(Worker 가 다른 처리기로)');
}
{ // P4: chunk.rw = { part, milkies } → 격자 지도 동봉, chunk.emitters = 발광점 덮어쓰기(후보 위치 LED 1개)
  const F = plateFixture(table), host = makeChunkHost({ getTable: () => table });
  host.handle({ type: 'scene', sceneKey: 'p4', mechParts: [F.plate], mspec: F.mspec, ledParts: null, lineData: lightData(F.line), G: F.G, obs: F.obs, emitters: F.emitters });
  const r = host.handle({ type: 'chunk', sceneKey: 'p4', seed: 7, N: 3000, rw: { part: 0, milkies: [2.5, 3, 3.5] } }).reply;
  const nCell = F.G.ns * F.G.nw;
  ok(r.rw && r.rw.acc.length === 3 * nCell && r.rw.sf.length === 3 && r.rw.n > 0 && r.rw.milkies.join() === '2.5,3,3.5', '청크 rw: 격자 3점 지도·Σf·n');
  for (const part of [5, -1, 0.5]) { const e = host.handle({ type: 'chunk', sceneKey: 'p4', seed: 7, N: 10, rw: { part, milkies: [3] } }).reply; ok(e.sceneKey === 'p4' && /Milky 부품/.test(e.error), `rw.part ${part} → 오류`); }
  const one = host.handle({ type: 'chunk', sceneKey: 'p4', seed: 7, N: 3000, emitters: [F.emitters[2]] }).reply;
  const all = host.handle({ type: 'chunk', sceneKey: 'p4', seed: 7, N: 3000 }).reply;
  const mid = (a) => { let s = 0; for (let i = Math.floor(F.G.ns * 0.45); i < Math.ceil(F.G.ns * 0.55); i++) for (let j = 0; j < F.G.nw; j++) s += a[i * F.G.nw + j]; return s; };
  ok(one.acc.some((v) => v > 0) && Math.abs(all.ledger.emitted / one.ledger.emitted - 5) < 1e-9 && mid(one.acc) / one.ledger.emitted > mid(all.acc) / all.ledger.emitted, 'chunk.emitters: 가운데 LED 1개만 — 방출 = LED 1개 몫(combineSources 는 광속 합), 가운데에 몰림');
}

{ // 광경로 위 부품: 투과 판은 관측 빛 전부가 지남 · 불투명이면 관측 빛이 없어도 닿은 비중이 나옴 · nMech 이상 뺌 · 시간 제한 · 장면 캐시
  const r = partsOnPath({ ...base, nMech: 1 });
  ok(r.observed > 0 && r.shares[0] > 0.99 && r.shares[0] <= 1 + 1e-9 && r.photons === 18000, `투과 판 비중 ${r.shares[0]?.toFixed(3)} · 관측 ${r.observed.toFixed(3)}`);
  ok(Object.keys(partsOnPath({ ...base, nMech: 0, batches: 1 }).shares).length === 0, 'nMech 이상 번호는 뺌');
  const blk = partsOnPath({ ...base, S: { ...fx.S, optics: fx.S.optics.map((o) => ({ ...o, transmissive: false })) }, nMech: 1, batches: 2 });
  ok(blk.shares[0] > 0.2 && blk.shares[0] <= 1 + 1e-9, `불투명 판: 방출 대비 닿은 비중 ${blk.shares[0]?.toFixed(3)}`);
  let t = 0; ok(partsOnPath({ ...base, nMech: 1, N: 100, maxMs: 5, now: () => (t += 10) }).photons === 100, '시간이 지나면 첫 묶음에서 멈춤');
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  host.handle({ type: 'scene', sceneKey: 'pp', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  const h = host.handle({ type: 'partsOnPath', sceneKey: 'pp', nMech: 1 }).reply;
  ok(h.result.shares[0] > 0.99 && host.handle({ type: 'partsOnPath', sceneKey: 'old', nMech: 1 }).reply.stale === true, 'Worker: 장면에서 검출 · 다른 장면 = stale');
}

{ // 쉬는 Worker 는 장면을 내려놓음
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  host.handle({ type: 'scene', sceneKey: 'dr', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  ok(host.sceneKey === 'dr' && host.handle({ type: 'drop' }).reply.dropped && host.sceneKey === null && host.handle({ type: 'chunk', sceneKey: 'dr', seed: 1, N: 10 }).reply.stale === true, 'drop: 장면을 비움 · 이후 청크 = stale');
}

{ // 대표 광경로(광경로 화살표): 원하는 경로(':0' = 판 하나 통과)로 관측면에 닿은 광자 하나의 면 적중점 — LED → 판 아랫면 → 윗면, 나가는 방향
  const r = samplePath({ ...base, emitters: [fx.emitters[2]], want: ':0', nMech: 1, seed: 5 });
  const z = r?.pts.map((q) => q[2]) ?? [];
  ok(r && Math.abs(z[0] + 3) < 0.6 && z.some((v) => Math.abs(v) < 1e-6) && Math.abs(z[z.length - 1] - 2) < 1e-6 && r.dir[2] > 0 && r.enter.length === 1 && Math.abs(r.pts[r.enter[0]][2]) < 1e-6, `대표 광경로 z: ${z.map((v) => v.toFixed(2)).join(' → ')}`);
  ok(samplePath({ ...base, emitters: [fx.emitters[2]], want: 'R:5', nMech: 1, seed: 5, batches: 1 }) === null, '없는 경로 → null');
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  host.handle({ type: 'scene', sceneKey: 'p1', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  const h = host.handle({ type: 'path', sceneKey: 'p1', emitter: fx.emitters[2], want: ':0', nMech: 1 }).reply;
  ok(h.path?.pts?.length >= 3 && host.handle({ type: 'path', sceneKey: 'zz', want: ':0' }).reply.stale === true, 'Worker path 메시지 → 경로, 다른 장면 → stale');
}
{   // GPU 가 청크 중에 멈추면(2026-11-12) — cpuMax 보다 큰 청크는 CPU 로 통째 이어 돌리지 않고 gpuRetry 로 돌려보냄(이어 돌리면 청크 제한 시간을 넘김)
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  let failed = 0; host.setGpu({ lost: false, trace: () => Promise.reject(new Error('GPU 응답 없음 (20초)')) }, () => failed++);
  host.handle({ type: 'scene', sceneKey: 'g1', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  const big = (await host.handle({ type: 'chunk', sceneKey: 'g1', seed: 1, N: 200000, cpuMax: 50000 })).reply;
  ok(big.gpuRetry === true && !big.acc && failed === 1 && host.gpu === null, 'GPU 실패 + cpuMax 초과 청크 → gpuRetry(CPU 로 통째 계산 안 함), GPU 끔');
  host.setGpu({ lost: false, trace: () => Promise.reject(new Error('x')) });
  const small = (await host.handle({ type: 'chunk', sceneKey: 'g1', seed: 1, N: 2000, cpuMax: 50000 })).reply;
  ok(small.acc?.length > 0 && !small.gpuRetry, 'GPU 실패 + 작은 청크 → 그대로 CPU 로 계산');
}
{   // 청크 사이에 GPU 장치를 잃음(lost = true, 2026-11-22 'Worker 응답 없음 (chunk 90초)') — GPU 크기 청크를 CPU 로 통째 돌리지 않고 gpuRetry, GPU 끔
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  let failed = 0; host.setGpu({ lost: true, trace: () => Promise.reject(new Error('안 불려야 함')) }, () => failed++);
  host.handle({ type: 'scene', sceneKey: 'g2', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  const big = (await host.handle({ type: 'chunk', sceneKey: 'g2', seed: 1, N: 200000, cpuMax: 1000 })).reply;
  ok(big.gpuRetry === true && !big.acc && failed === 1 && host.gpu === null, `GPU 잃음 + cpuMax 초과 청크 → gpuRetry, GPU 끔 (retry=${big.gpuRetry}, failed=${failed})`);
  const small = (await host.handle({ type: 'chunk', sceneKey: 'g2', seed: 1, N: 800, cpuMax: 1000 })).reply;
  ok(small.acc?.length > 0 && !small.gpuRetry, 'GPU 꺼진 뒤 작은 청크 → CPU 로 계산');
  const host2 = makeChunkHost({ getTable: () => table, getDb: () => null });
  host2.handle({ type: 'scene', sceneKey: 'g3', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  const cpu = (await host2.handle({ type: 'chunk', sceneKey: 'g3', seed: 1, N: 3000, cpuMax: 1000 })).reply;
  ok(cpu.acc?.length > 0 && !cpu.gpuRetry, 'GPU 없는 Worker 는 cpuMax 와 상관없이 CPU 로 계산(gpuRetry 반복 없음)');
}
{   // GPU 자동 복구(2026-11-12) — GPU 가 멈춰 꺼지면 잠시 뒤 새로 만들어 다시 씀(최대 max 번). 복구되면 onBack 알림
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  const timers = []; const T = { setTimeout: (f, ms) => timers.push({ f, ms }) };
  const bad = () => ({ lost: false, trace: () => Promise.reject(new Error('GPU 응답 없음 (20초)')) });
  let made = 0, back = 0;
  host.setGpu(bad(), () => {}, { make: async () => { made++; return bad(); }, onBack: () => back++, delayMs: 3000, max: 2, timers: T });
  host.handle({ type: 'scene', sceneKey: 'r1', mechParts: [fx.plate], mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters });
  await host.handle({ type: 'chunk', sceneKey: 'r1', seed: 1, N: 500 });
  ok(host.gpu === null && timers.length === 1 && timers[0].ms === 3000, 'GPU 실패 → 끄고 3초 뒤 다시 만들기 예약');
  await timers.shift().f(); await Promise.resolve();
  ok(made === 1 && back === 1 && host.gpu !== null, 'GPU 다시 만듦 → 다시 씀, onBack 알림');
  await host.handle({ type: 'chunk', sceneKey: 'r1', seed: 2, N: 500 }); await timers.shift()?.f(); await Promise.resolve();
  await host.handle({ type: 'chunk', sceneKey: 'r1', seed: 3, N: 500 });
  ok(made === 2 && timers.length === 0 && host.gpu === null, `복구 최대 2번 — 그 뒤로는 CPU 로 계속 (만든 횟수 ${made}, 예약 ${timers.length})`);
}
{   // 3D 화면 조작 중(2026-11-12) — 'interactive' 메시지 → GPU 추적기에 전달(작게 나눠 화면에 틈), 응답 없음
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  const calls = []; host.setGpu({ lost: false, setInteractive: (on) => calls.push(on), trace: () => Promise.reject(new Error('x')) });
  const r1 = host.handle({ type: 'interactive', on: true }), r2 = host.handle({ type: 'interactive', on: false });
  ok(calls.join() === 'true,false' && r1?.reply == null && r2?.reply == null, `interactive → gpu.setInteractive(${calls.join()}), 응답 없음`);
  const h2 = makeChunkHost({ getTable: () => table, getDb: () => null });
  ok(h2.handle({ type: 'interactive', on: true })?.reply == null, 'GPU 없어도 interactive 무시(오류 없음)');
}
{   // 기구 메쉬는 한 번만 보냄(2026-11-15, 후보마다 173만 삼각형을 Worker 마다 복사 → 화면 멈춤): 같은 부품 = null, Worker 가 든 것으로 채움
  const { slimScene } = await import('../src/ui/m3/pool.js');
  const P = fx.plate, Q = { ...P, positions: Float32Array.from(P.positions) };
  const m1 = { type: 'scene', sceneKey: 'a', mechParts: [P, Q] }, m2 = { type: 'scene', sceneKey: 'b', mechParts: [{ ...P }, { ...Q, positions: Float32Array.from(Q.positions) }] };
  ok(slimScene(null, m1) === m1, '처음 = 전부 보냄');
  const s2 = slimScene(m1.mechParts, m2);
  ok(s2.mechParts[0] === null && s2.mechParts[1] === m2.mechParts[1] && m2.mechParts[0] !== null, '같은 배열의 부품만 뺌(원본 메시지는 그대로)');
  const host = makeChunkHost({ getTable: () => table, getDb: () => null });
  const sc = (k, mp) => host.handle({ type: 'scene', sceneKey: k, mechParts: mp, mspec: fx.mspec, ledParts: null, lineData: lightData(fx.line), G: fx.G, obs: fx.obs, emitters: fx.emitters }).reply;
  ok(sc('n0', [null]).needMech === true, '든 것이 없는데 빈 부품 → needMech(전부 다시 보내라)');
  ok(sc('n1', [fx.plate]).ready && sc('n2', [null]).ready, '보낸 뒤에는 빈 부품을 든 것으로 채움');
  const a = host.handle({ type: 'chunk', sceneKey: 'n2', N: 2000, seed: 3 * 7919 }).reply;
  ok(same(a.acc, J.accs[0]), '채운 장면의 결과 = 전부 보낸 장면과 같음');
  host.handle({ type: 'drop' });
  ok(sc('n3', [null]).needMech === true, 'drop 뒤에는 든 것이 없음');
}
{ // 확산면 = 전체 각도, 광택면 = ±보는 각도(2026-11-30 사용자) — 확산 = 부품 안 산란(Milky·반투과) 또는 백색 확산 반사 표면
  const fin = { '0|1': 'gloss', '1|1': 'gloss', '2|1': 'whiteDiffuse', '3|1': 'gloss', '4|1': 'metal' };
  const S = { optics: [{ transmissive: true, mus: 2 }, { transmissive: true, mus: 0 }, { transmissive: false }, { transmissive: false }, { transmissive: false }],
    finishOfFace: (p, f) => ({ kind: fin[`${p}|${f}`] }) };
  // 2026-12-01 사용자(1번): 산란 세기만큼 넓힘 — 비율 = 1 − exp(−μs′·두께), μs′ = μs(1−g), 두께 = 보는 방향으로 잰 부품 두께. 백색 확산 반사 = 1
  const box = (h) => ({ positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, h, 10, 10, h]) });
  S.mesh = { parts: [box(4), box(4), box(4), box(4), box(4)] }; S.optics[0].g = 0.75;   // μs′ = 2·0.25 = 0.5/mm, 두께 4 mm → 1 − e^−2
  const W = wideFaces(S, { faces: [0, 1, 2, 3, 4].map((part) => ({ part, face: 1 })), dir: [0, 0, 1] });
  ok(W instanceof Map && [...W.keys()].sort().join(',') === '0|1,2|1', `확산 관측면 = Milky(산란) · 백색 확산 반사 → ${[...W.keys()].join(',')} (투명·광택·금속 빠짐)`);
  ok(Math.abs(W.get('0|1') - (1 - Math.exp(-2))) < 1e-9 && W.get('2|1') === 1, `넓히는 비율: Milky ${W.get('0|1')?.toFixed(3)} · 백색 확산 1`);
  S.optics[0] = { transmissive: true, mus: 0.01, g: 0.5 };   // 거의 투명(μs′·t = 0.02) → 거의 ±보는 각도
  ok(wideFaces(S, { faces: [{ part: 0, face: 1 }], dir: [0, 0, 1] }).get('0|1') < 0.03, '약한 산란 = 거의 넓히지 않음(0→Milky 갑자기 바뀌지 않음)');
}
{ // 광경로 반사 부품(2026-11-30 사용자: 광경로에 각 부품 이름) — 대표 광자가 불투명 부품에서 반사한 자리 refl = [[부품, 점 번호]]
  const { buildSceneMesh } = await import('../src/engine/mech3d/runtime.js');
  const { composeScene } = await import('../src/engine/mech3d/job.js');
  const { recognizeLine } = await import('../src/engine/mech3d/line.js');
  const { tallyGeometry } = await import('../src/engine/mech3d/tally.js');
  const { defaultPart, setPartMaterial, setPartMaterialParam, setPartFinish } = await import('../src/engine/mech3d/materials.js');
  const { boxMesh } = await import('./mech3d-util.mjs');
  const plate = boxMesh(0, 0, 0, 100, 6, 2), floor = boxMesh(-20, -20, -6, 140, 46, 1), faces = [{ part: 0, face: 1 }];
  const mspec = { ...fx.mspec, parts: [setPartMaterialParam(setPartMaterial(defaultPart(0, '판', 1), 'milky'), 'milky', 3), setPartFinish(setPartMaterial(defaultPart(1, '바닥', 1), 'opaque'), null, { kind: 'whiteDiffuse', R: 0.95 })] };
  const rt = buildSceneMesh('r', [plate, floor]), line = recognizeLine([plate], faces, [0, 0, 1]), G = tallyGeometry(line, fx.obs);
  const S = composeScene({ rt, mspec, ledParts: null, table, db: null, line });
  const r = samplePath({ S, line, obs: fx.obs, G, emitters: [fx.emitters[2]], ledSpec: fx.ledSpec, want: 'R:0', nMech: 2, seed: 3, N: 2000 });
  const fl = r?.refl?.find(([q]) => q === 1);
  ok(r && fl && Math.abs(r.pts[fl[1]][2] + 5) < 1e-6, `반사 부품 = 바닥(부품 1) · 반사점 z ${fl ? r.pts[fl[1]][2].toFixed(2) : '-'}`);
  ok(r.refl.every(([q]) => q < 2), '반사 부품도 기구 부품만(nMech 미만)');
}
done();
