// 프로젝트 통합 파일(.uds, 2026-11-12) — 프로젝트 JSON + STEP 원본(gzip)을 한 파일로. 옛 .json 도 그대로 열림
import { gzipBlob, packBundle, isBundle, unpackBundle } from '../src/ui/project-bundle.js';
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const step = 'ISO-10303-21;\n' + 'DATA;\n#1=CARTESIAN_POINT(\'\',(0.,0.,0.));\n'.repeat(2000) + 'END-ISO-10303-21;\n';
const mech = { role: 'mech', name: '기구.stp', size: step.length, lastModified: 123, gz: await gzipBlob(new Blob([step])) };
const led = { role: 'led', name: 'led.stp', size: 5, lastModified: 7, gz: await gzipBlob(new Blob(['LED;\n'])) };
ok(mech.gz.size < step.length / 5, `STEP 압축 (${step.length} → ${mech.gz.size} B)`);
const text = JSON.stringify({ mode: 'mech3d', 이름: '한글' });
const B = await packBundle(text, [mech, led]);
ok(B instanceof Blob && await isBundle(B), '통합 파일 = 표식으로 알아봄');
ok(!(await isBundle(new Blob([text]))), '옛 JSON = 통합 파일 아님');
const U = await unpackBundle(B);
ok(U.text === text, '프로젝트 JSON 그대로');
ok(U.files.length === 2 && U.files[0].role === 'mech' && U.files[1].role === 'led', '도면 순서·역할');
// 결과 칸(2026-11-22 사용자) — 시뮬레이션·최적화 결과를 머리에. 없으면 null · 옛 파일도 null
{ const R = { v: 1, sim: { key: 'k', seed: { photons: 5 } } }, B2 = await packBundle(text, [mech], R), U2 = await unpackBundle(B2);
  ok(U2.results?.sim?.key === 'k' && U2.results.sim.seed.photons === 5 && U2.text === text && U2.files.length === 1, '결과 칸 저장 · 읽기');
  ok(U.results === null, '결과 없는 파일 = null'); }
ok(await U.files[0].file.text() === step && U.files[0].file.name === '기구.stp' && U.files[0].file.lastModified === 123, '기구 STEP 원본 복원(이름·시각)');
ok(await U.files[1].file.text() === 'LED;\n', 'LED STEP 원본 복원');
ok(U.files[0].gz.size === mech.gz.size, '압축본도 넘겨줌(다시 저장할 때 재압축 없음)');
const E = await unpackBundle(await packBundle(text, []));
ok(E.text === text && E.files.length === 0, '도면 없는 통합 파일');
let threw = false; try { await unpackBundle(new Blob([B.slice(0, 20)])); } catch { threw = true; }
ok(threw, '잘린 파일 = 오류');
// STEP 도면은 반드시 함께(2026-11-13 사용자 결정): 빠지면 저장 안 함 · 덮어쓸 파일 안의 도면은 되살림 · 쓰는 도면은 보관 한도에서 안 밀림
{ const { pickSources, bundleProject, dropKeys } = await import('../src/ui/step-sources.js');
  const gz = await gzipBlob(new Blob(['MECH;\n'])), M = { name: 'c.stp', parts: [1], light: { kind: 'none' } };
  ok(JSON.stringify(pickSources({ mech3d: M }, new Map()).lack) === JSON.stringify([{ role: 'mech', name: 'c.stp' }]), '빠진 도면 = 역할·이름');
  let err = null; try { await bundleProject({ mech3d: M }, '{}', null, new Map()); } catch (e) { err = e; }
  ok(err?.missingStep?.join() === 'c.stp', `원본 없음 = 저장 거부(${err?.message})`);
  const prev = await packBundle('{"old":1}', [{ role: 'mech', name: 'c.stp', size: 6, lastModified: 5, gz }]), have = new Map(), kept = [];
  const keep = async (role, file, g) => { kept.push(role + ':' + file.name); have.set(`${role}:${file.name}`, { role, name: file.name, size: file.size, lastModified: file.lastModified, gz: g }); };
  const B = await bundleProject({ mech3d: M }, '{"new":1}', prev, have, keep), U = await unpackBundle(B);
  ok(kept.join() === 'mech:c.stp' && U.text === '{"new":1}' && U.files.length === 1 && await U.files[0].file.text() === 'MECH;\n', '덮어쓸 .uds 안의 도면을 되살려 함께 저장');
  err = null; try { await bundleProject({ mech3d: { ...M, name: 'd.stp' } }, '{}', prev, new Map(), keep); } catch (e) { err = e; }
  ok(err?.missingStep?.join() === 'd.stp', '덮어쓸 파일에도 없으면 거부');
  ok(await bundleProject({ mode: 'flat' }, 'T', null, new Map()) instanceof Blob, '도면 없는 프로젝트 = 그대로 저장');
  ok(dropKeys(['a', 'b', 'c', 'd'], new Set(['a', 'b']), 2).join() === 'c,d', '보관 한도: 오래된 것부터 버리되');
  ok(dropKeys(['a', 'b', 'c'], new Set(['a', 'b', 'c']), 2).length === 0, '지금 쓰는 도면은 한도를 넘어도 안 버림'); }
// 원본도 덮어쓸 파일도 없으면 묻지 않고 화면 형상으로 만든 STEP 을 넣음(fallback) — 그것도 없을 때만 거부
{ const { bundleProject } = await import('../src/ui/step-sources.js');
  const M = { name: 'e.stp', parts: [1], light: { kind: 'none' } }, have = new Map(), asked = [];
  const fb = async (lack) => { for (const l of lack) { asked.push(l.name); have.set(`${l.role}:${l.name}`, { role: l.role, name: l.name, size: 4, lastModified: 1, gz: await gzipBlob(new Blob(['SCR;'])) }); } };
  const U = await unpackBundle(await bundleProject({ mech3d: M }, 'T', null, have, undefined, fb));
  ok(asked.join() === 'e.stp' && U.files.length === 1 && await U.files[0].file.text() === 'SCR;', '원본 없음 = 화면 형상 STEP 으로 함께 저장(묻지 않음)'); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
// 저장할 도면 고르기(순수) — 기구 STEP(합친 순서) + 따로 불러온 LED STEP. 도면 안 LED(fromMech)·원본 없는 도면은 뺌
{ const { pickSources } = await import('../src/ui/step-sources.js');
  const S = (role, name) => ({ role, name, size: 1, lastModified: 0, gz: new Blob(['x']) }), have = new Map([['mech:a.stp', S('mech', 'a.stp')], ['mech:b.stp', S('mech', 'b.stp')], ['led:led.stp', S('led', 'led.stp')]]);
  const M = { name: 'a.stp', parts: [1, 2], sources: [{ name: 'a.stp', parts: 1 }, { name: 'b.stp', parts: 1 }], light: { kind: 'step', step: { name: 'led.stp' } } };
  const r = pickSources({ mech3d: M }, have);
  ok(r.files.map((f) => `${f.role}:${f.name}`).join() === 'mech:a.stp,mech:b.stp,led:led.stp' && !r.missing.length, `기구 2개(순서) + LED (${r.files.map((f) => f.name)})`);
  ok(pickSources({ mech3d: null, mech3dPending: M }, have).files.length === 3, '보관 중인 설정도 같은 도면');
  ok(pickSources({ mech3d: { ...M, light: { kind: 'step', step: { name: 'a.stp', fromMech: [0] } } } }, have).files.length === 2, '도면 안 LED = LED 파일 없음');
  const m = pickSources({ mech3d: { name: 'c.stp', parts: [1], light: { kind: 'none' } } }, have);
  ok(!m.files.length && m.missing.join() === 'c.stp', '원본이 없는 도면 = 빠진 목록');
  ok(!pickSources({ mode: 'flat' }, have).files.length, '3D 도면 없음 = 빈 목록'); }
// 예제 = .uds(2026-11-12) — 목록이 .uds 를 가리키고, 각 파일에 기구(+LED) STEP 원본과 설정(보관분)
{ const { readFileSync } = await import('node:fs'), list = JSON.parse(readFileSync('examples/index.json', 'utf8'));
  for (const ex of list) {
    const P = JSON.parse(readFileSync(ex.project.replace(/[^/]+$/, 'project.json'), 'utf8')), U = await unpackBundle(new Blob([readFileSync(ex.project)])), S = JSON.parse(U.text);
    const roles = U.files.map((f) => f.role).join(), want = P.led ? 'mech,led' : 'mech';
    let same = true; for (const f of U.files) same &&= readFileSync(f.role === 'mech' ? P.mech : P.led).equals(Buffer.from(await f.file.arrayBuffer()));
    ok(/\.uds$/.test(ex.project) && roles === want && same && S.mode === 'mech3d' && !S.mech3d && JSON.stringify(S.mech3dPending ?? null) === JSON.stringify(P.mech3d ?? null), `예제 ${ex.id}: .uds · 도면 ${roles} · 설정 보관분`);
    // 형식 통일(2026-12-20 사용자): 소재·LED·관측면·목표까지 지정, 부품 이름은 알아볼 수 있게
    const M = P.mech3d, O = M?.observe, L = M?.light?.step, names = (M?.parts ?? []).map((p) => p.name), bad = [];
    if (!M) bad.push('설정 없음'); else {
      if (!O.faces?.length || !M.parts[O.faces[0].part]) bad.push('관측면');
      if (!((L?.leds?.length ?? 0) >= 2)) bad.push('LED');
      if (O.targetLen !== 0.8 || O.targetWid !== 0.8) bad.push('목표');
      if (O.quality !== 'low' || O.smooth !== 'tri3' || O.targetNoise !== 0.02 || O.noiseRev !== 2 || O.cone !== 30) bad.push('계산 조건');
      if (!M.parts.some((p) => p.material.kind === 'milky')) bad.push('확산 소재');
      if (M.parts.some((p) => !['light', 'pcb'].includes(p.role) && p.material.kind === 'opaque' && !p.reflMaterial)) bad.push('미지정 소재');
      if (names.some((n) => /^부품 \d+$/.test(n))) bad.push('부품 이름');
      if (M.name !== P.mech.split('/').pop()) bad.push('도면 이름');
      if (/^flat-/.test(ex.id) && (M.parts.length !== 2 || /도광/.test(JSON.stringify(P) + ex.about))) bad.push('평판 예제에 도광 바(2026-12-20 사용자: 직하형이라 필요 없음)');
    }
    ok(!bad.length && P.about.length > 20 && ex.title && ex.about && ex.theme === P.theme, `예제 ${ex.id}: 형식 통일${bad.length ? ' — ' + bad.join(' · ') : ''}`);
  } }
// STEP 도면은 반드시 함께(2026-11-13 사용자 결정): 빠지면 저장 안 함 · 덮어쓸 파일 안의 도면은 되살림 · 쓰는 도면은 보관 한도에서 안 밀림
{ const { pickSources, bundleProject, dropKeys } = await import('../src/ui/step-sources.js');
  const gz = await gzipBlob(new Blob(['MECH;\n'])), M = { name: 'c.stp', parts: [1], light: { kind: 'none' } };
  ok(JSON.stringify(pickSources({ mech3d: M }, new Map()).lack) === JSON.stringify([{ role: 'mech', name: 'c.stp' }]), '빠진 도면 = 역할·이름');
  let err = null; try { await bundleProject({ mech3d: M }, '{}', null, new Map()); } catch (e) { err = e; }
  ok(err?.missingStep?.join() === 'c.stp', `원본 없음 = 저장 거부(${err?.message})`);
  const prev = await packBundle('{"old":1}', [{ role: 'mech', name: 'c.stp', size: 6, lastModified: 5, gz }]), have = new Map(), kept = [];
  const keep = async (role, file, g) => { kept.push(role + ':' + file.name); have.set(`${role}:${file.name}`, { role, name: file.name, size: file.size, lastModified: file.lastModified, gz: g }); };
  const B = await bundleProject({ mech3d: M }, '{"new":1}', prev, have, keep), U = await unpackBundle(B);
  ok(kept.join() === 'mech:c.stp' && U.text === '{"new":1}' && U.files.length === 1 && await U.files[0].file.text() === 'MECH;\n', '덮어쓸 .uds 안의 도면을 되살려 함께 저장');
  err = null; try { await bundleProject({ mech3d: { ...M, name: 'd.stp' } }, '{}', prev, new Map(), keep); } catch (e) { err = e; }
  ok(err?.missingStep?.join() === 'd.stp', '덮어쓸 파일에도 없으면 거부');
  ok(await bundleProject({ mode: 'flat' }, 'T', null, new Map()) instanceof Blob, '도면 없는 프로젝트 = 그대로 저장');
  ok(dropKeys(['a', 'b', 'c', 'd'], new Set(['a', 'b']), 2).join() === 'c,d', '보관 한도: 오래된 것부터 버리되');
  ok(dropKeys(['a', 'b', 'c'], new Set(['a', 'b', 'c']), 2).length === 0, '지금 쓰는 도면은 한도를 넘어도 안 버림'); }
// 원본도 덮어쓸 파일도 없으면 묻지 않고 화면 형상으로 만든 STEP 을 넣음(fallback) — 그것도 없을 때만 거부
{ const { bundleProject } = await import('../src/ui/step-sources.js');
  const M = { name: 'e.stp', parts: [1], light: { kind: 'none' } }, have = new Map(), asked = [];
  const fb = async (lack) => { for (const l of lack) { asked.push(l.name); have.set(`${l.role}:${l.name}`, { role: l.role, name: l.name, size: 4, lastModified: 1, gz: await gzipBlob(new Blob(['SCR;'])) }); } };
  const U = await unpackBundle(await bundleProject({ mech3d: M }, 'T', null, have, undefined, fb));
  ok(asked.join() === 'e.stp' && U.files.length === 1 && await U.files[0].file.text() === 'SCR;', '원본 없음 = 화면 형상 STEP 으로 함께 저장(묻지 않음)'); }
// 여는 중 안내 띠(2026-11-13) — .uds 안의 STEP 을 읽는 동안 '찾을 수 없음' 대신 '읽는 중'
{ const { pendingBanner } = await import('../src/ui/pending-banner.js');
  const P = { name: 'a.stp', parts: [1, 2] };
  ok(pendingBanner(null, null).hidden, '보관 설정 없음 = 띠 숨김');
  const miss = pendingBanner(P, null);
  ok(!miss.hidden && !miss.reading && /찾을 수 없음/.test(miss.text), '읽는 중 아님 = 찾을 수 없음 + 단추');
  const rd = pendingBanner(P, { name: 'a.stp', size: 6.2e6 });
  ok(!rd.hidden && rd.reading && /읽는 중/.test(rd.text) && /a\.stp/.test(rd.text) && /6\.2 MB/.test(rd.text) && !/찾을 수 없음/.test(rd.text), '.uds 안 STEP 읽는 중 = 읽는 중 안내(이름·크기), 단추 숨김'); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
// 변환 결과 저장 기준(2026-11-13) — 2 MB 이상(불러오기 화면이 뜨는 크기)이면 저장해 두고, 같은 .uds 를 다시 열 때 바로
{ const { cacheWorthy } = await import('../src/engine/mech3d/step-cache.js');
  ok(cacheWorthy({ size: 3e6 }) && cacheWorthy({ size: 2e6 }) && !cacheWorthy({ size: 1.9e6 }), '2 MB 이상 STEP = 변환 결과 저장'); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
// 예제·목록을 못 받을 때 안내(2026-11-13) — 서버는 켜져 있는데 파일만 없으면(404) 'serve.py 꺼짐' 이 아니라 '파일 없음'
{ const { fetchFailText } = await import('../src/ui/fetch-fail.js');
  const nf = fetchFailText({ status: 404 }, 'examples/a/a.uds');
  ok(/파일이 없습니다/.test(nf) && /examples\/a\/a\.uds/.test(nf) && !/serve\.py/.test(nf), '404 = 파일 없음(경로) — 서버 꺼짐이라 하지 않음');
  ok(/serve\.py/.test(fetchFailText(new TypeError('Failed to fetch'), 'x')), '연결 실패 = 서버 꺼짐 안내');
  ok(/500/.test(fetchFailText({ status: 500 }, 'x')), '그 밖의 응답 = 상태 번호'); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
// 변환 결과 저장 — 큰 배열은 조각으로 나눠 저장(2026-11-13: IndexedDB 한 값 ≈133 MB 한계, 432만 삼각형 도면이 말없이 저장 안 됨)
{ const { splitBig, joinBig } = await import('../src/engine/mech3d/step-cache.js');
  const pos = new Float32Array(1000).map((_, i) => i * 0.5), tri = new Uint32Array(700).map((_, i) => i), small = new Float32Array([1, 2, 3]);
  const data = { prep: { parts: [{ positions: pos, triangles: tri, name: 'a' }], small, n: 3 }, info: { fast: true } };
  const S = splitBig(data, { min: 256, chunk: 1024 });   // 256 바이트 넘는 배열 = 조각(1 KB 씩)
  ok(S.chunks.length === Math.ceil(4000 / 1024) + Math.ceil(2800 / 1024) && S.chunks.every((c) => c.byteLength <= 1024), '큰 배열 = 조각(크기 한도 안)');
  ok(S.head.prep.small instanceof Float32Array && S.head.prep.n === 3 && S.head.info.fast, '작은 배열·값은 머리에 그대로');
  const J = joinBig(S.head, S.chunks);
  ok(J.prep.parts[0].positions instanceof Float32Array && J.prep.parts[0].positions.length === 1000 && J.prep.parts[0].positions[999] === 499.5, '되살림: Float32Array 값 같음');
  ok(J.prep.parts[0].triangles instanceof Uint32Array && J.prep.parts[0].triangles[699] === 699 && J.prep.parts[0].name === 'a', '되살림: Uint32Array·이름');
  const view = new Float32Array(new Float32Array(400).fill(7).buffer, 400, 50);   // 다른 배열의 일부(view)
  const V = joinBig(...Object.values(splitBig({ v: view }, { min: 16, chunk: 64 })));
  ok(V.v.length === 50 && V.v.every((x) => x === 7), 'view(일부) 도 그 부분만'); }
// 예제 .uds 는 수정 시각 0 으로 담김 — 열 때마다 지금 시각으로 바뀌면 변환 결과 저장 키가 매번 달라 다시 읽음
{ const S = { role: 'mech', name: 'z.stp', size: 4, lastModified: 0, gz: await gzipBlob(new Blob(['ABCD'])) };
  const U = await unpackBundle(await packBundle('{}', [S]));
  ok(U.files[0].file.lastModified === 0, '.uds 안 STEP 수정 시각 0 = 그대로 0(열 때마다 같은 키)'); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
// .uds 다시 열 때(2026-11-17 사용자: 창 위에 'STEP 못 찾음' 띠가 떴다가 기다리면 열림) — 설정을 넣기 전에 '읽는 중' 으로 켜 둠
{ const { bundleReading } = await import('../src/ui/pending-banner.js');
  ok(JSON.stringify(bundleReading([{ role: 'led', file: { name: 'l.stp', size: 1 } }, { role: 'mech', file: { name: 'a.stp', size: 6e6 } }])) === '{"name":"a.stp","size":6000000}' && bundleReading([{ role: 'led', file: { name: 'l.stp', size: 1 } }]) === null && bundleReading([]) === null, '.uds 안 첫 기구 STEP = 읽는 중 표시 대상 · 없으면 null');
  const { readFileSync } = await import('node:fs'), m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const fn = m.slice(m.indexOf('async function openProjectFile'), m.indexOf('async function openProject()'));
  ok(fn.indexOf('stepReading = bundleReading(') >= 0 && fn.indexOf('stepReading = bundleReading(') < fn.indexOf('applyProjectText(U.text)'), '설정(보관 띠)을 넣기 전에 읽는 중으로 — 저장소에 STEP 넣는 동안 찾을 수 없음 띠가 안 뜸'); }
{ // STEP 변환이 끝나도 설정 복원(LED STEP 읽기 등 기다림)이 끝날 때까지 '읽는 중' — 그 사이 '찾을 수 없음' 띠가 뜨던 문제(2026-11-17)
  const { readFileSync } = await import('node:fs'), m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const a = m.indexOf('const handle = async (m0)'), h = m.slice(a, m.indexOf('w.onerror', a)) /* 처리 본체 — 2026-11-19 함께 쓰는 Worker 감싸기로 이름 바뀜 */, cut = h.slice(h.indexOf('w.terminate();'), h.indexOf('if (m.data.error)'));
  ok(!/if \(stepReading\) \{ stepReading = null/.test(cut) && (h.match(/doneReading\(\)/g) ?? []).length >= 5 && h.indexOf('doneReading()', h.indexOf('spec.mech3d = ms;')) > 0, '변환 끝 ≠ 복원 끝: 실패·취소·다음 파일·추가·복원 끝에서만 읽는 중을 풂'); }
// 연 .uds 에 다시 저장(2026-11-23 다른 PC: "could not be read … after a reference to a file was acquired" 3번) —
// 통합 파일에서 꺼낸 STEP gz 는 그 파일의 조각(디스크 참조)이라, 같은 파일을 덮어쓴 뒤 다음 저장에서 읽기 실패. 보관할 때 메모리로 복사해야 함
{ const { keepStepSource, pickSources } = await import('../src/ui/step-sources.js');
  const real = await gzipBlob(new Blob(['MECH;'])), buf = await real.arrayBuffer(); let stale = false;
  const onDisk = { size: real.size, type: '', arrayBuffer: async () => { if (stale) throw new Error('NotReadableError'); return buf; }, slice: (...a) => real.slice(...a), stream: () => real.stream() };
  await keepStepSource('mech', new File(['MECH;'], 'stale.stp', { lastModified: 7 }), onDisk);
  stale = true;   // 같은 .uds 를 덮어씀 → 옛 조각은 더 못 읽음
  const f = pickSources({ mech3d: { name: 'stale.stp', parts: [1], light: { kind: 'none' } } }).files[0];
  let got = null; try { got = new Uint8Array(await f.gz.arrayBuffer()); } catch (e) { got = e; }
  ok(got instanceof Uint8Array && got.length === buf.byteLength, `보관한 STEP 은 연 파일을 덮어써도 읽힘(메모리 복사): ${got instanceof Uint8Array ? got.length + ' B' : got?.message}`); }
{ // 원본 곡면 STEP 내보내기(2026-12-14 3-2) — 보관한 기구 STEP 원본 글(합친 순서) · 원본이 없으면 null
  const { keepStepSource, stepSourceTexts } = await import('../src/ui/step-sources.js');
  await keepStepSource('mech', new File(['ISO A'], 'a.stp')); await keepStepSource('mech', new File(['ISO B'], 'b.stp'));
  const sp = { mech3d: { name: 'a.stp', sources: [{ name: 'b.stp', parts: 1 }, { name: 'a.stp', parts: 1 }], parts: [1, 2], light: { kind: 'none' } } };
  const t = await stepSourceTexts(sp, 'mech');
  ok(t.join() === 'ISO B,ISO A', `기구 원본 글 = 합친 순서: ${t}`);
  const u = await stepSourceTexts({ mech3d: { ...sp.mech3d, sources: [{ name: 'b.stp', parts: 1 }, { name: 'none.stp', parts: 1 }] } }, 'mech');
  ok(u[0] === 'ISO B' && u[1] === null, '원본 없는 도면 = null'); }
process.exitCode = fail ? 1 : 0;
