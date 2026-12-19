// 프로젝트 파일: 다른 이름 저장 · 실시간 저장 · 열기 · 권한 · 파일 API 없는 브라우저 · 표시 글
import { createProjectFile, projectFileLabel } from '../src/ui/project-file.js';
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const fakeHandle = (name, init = '') => { const h = { name, text: init, writes: 0, perm: 'granted', failWith: null, queryPermission: async () => h.perm, requestPermission: async () => h.perm, getFile: async () => ({ text: async () => h.text }),
  createWritable: async () => { if (h.failWith) { const e = new Error('막힘'); e.name = h.failWith; throw e; } let b = ''; return { write: async (t) => { b = t; }, close: async () => { h.text = b; h.writes++; } }; } }; return h; };
const timers = () => { let q = []; return { setTimeout: (f) => { q.push(f); return q.length; }, clearTimeout: (i) => { q[i - 1] = null; }, run: async () => { const c = q; q = []; for (const f of c) if (f) await f(); await new Promise((r) => setTimeout(r)); } }; };
const memStore = () => { let v = null; return { get: async () => v, put: async (x) => { v = x; }, del: async () => { v = null; } }; };
{ let text = 'v1', cancel = false; const H = fakeHandle('내 도면.uds'), tm = timers(), db = memStore(), states = [];
  const win = { showSaveFilePicker: async (o) => { if (cancel) { const e = new Error('x'); e.name = 'AbortError'; throw e; } ok(o.suggestedName === 'a.uds', '기본 이름'); return H; } };
  const P = createProjectFile({ getText: () => text, win, timers: tm, store: db, suggest: () => 'a.uds', onState: (s) => states.push(s) });
  P.touched(); await tm.run(); ok(H.writes === 0 && P.state().name === null, '파일 고르기 전 = 파일에 안 씀');
  cancel = true; ok(await P.saveAs() === false && P.state().name === null && !P.state().err, '저장 창 취소 = 오류 없음'); cancel = false;
  ok(await P.saveAs() && H.text === 'v1' && P.state().name === '내 도면.uds' && P.state().savedAt, '다른 이름으로 저장 = 파일에 씀 · 이름');
  text = 'v2'; P.touched(); ok(H.text === 'v1', '바로 쓰지 않음(디바운스)'); await tm.run(); ok(H.text === 'v2' && H.writes === 2, '실시간 저장');
  P.touched(); await tm.run(); ok(H.writes === 2, '내용 같으면 쓰기 생략');
  // 번호 저장(2026-11-22 사용자) — 이 파일을 만든 뒤 바뀐 게 있으면 [저장] = 다음 번호 이름 저장 창(같은 폴더에서 열림). 그 뒤 자동 저장은 새 파일로, 이전 파일은 그 시점 내용 그대로
  { let asked = null; const H1 = fakeHandle('내 도면_1.uds'); win.showSaveFilePicker = async (o) => { asked = o; return H1; };
    text = 'v3'; await P.save();
    ok(asked?.suggestedName === '내 도면_1.uds' && asked.startIn === H && H1.text === 'v3' && P.state().name === '내 도면_1.uds', `바뀐 뒤 [저장] = 다음 번호 저장 창(${asked?.suggestedName}) · 같은 폴더 · 새 파일에 씀`);
    ok(H.text === 'v3', '이전 파일은 [저장] 누른 시점 내용');
    asked = null; await P.save(); ok(asked === null && H1.writes === 1, '바뀐 것 없음 = 새 파일 안 만듦');
    text = 'v3b'; P.touched(); await tm.run(); ok(H1.text === 'v3b' && H.text === 'v3', '그 뒤 자동 저장은 새 번호 파일에만');
    win.showSaveFilePicker = async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; };
    text = 'v3c'; ok(await P.save() && H1.text === 'v3c' && P.state().name === '내 도면_1.uds', '번호 저장 창 취소 = 지금 파일에 저장');
    asked = null; win.showSaveFilePicker = async (o) => { asked = o; return fakeHandle('x.uds'); }; text = 'v3d'; await P.save({ version: false }); ok(asked === null && H1.text === 'v3d', '번호 없이 저장(도면 다시 지정 뒤 등) = 지금 파일에');
    win.showSaveFilePicker = async () => H; }
  // 이후 시험은 원래 파일 H 로 — 다시 연결
  await P.saveAs(); text = 'v3'; await P.save(); ok(H.text === 'v3', 'Ctrl+S = 그 파일에(다시 고른 직후 바뀐 것 없음 → 바로 씀)');
  // 새로고침 뒤 이어 쓰기
  const P2 = createProjectFile({ getText: () => text, win, timers: tm, store: db }); await P2.restore();
  ok(P2.state().name === '내 도면.uds' && P2.state().perm === 'granted', '새로고침: 파일·권한 이어 받음');
  text = 'v4'; P2.touched(); await tm.run(); ok(H.text === 'v4', '새로고침 뒤에도 실시간 저장');
  H.perm = 'prompt'; const P3 = createProjectFile({ getText: () => text, win, timers: tm, store: db }); await P3.restore();
  text = 'v5'; P3.touched(); await tm.run(); ok(H.text === 'v4' && P3.state().perm === 'prompt', '권한 없음 = 파일에 안 쓰고 표시');
  ok(projectFileLabel(P3.state()).action === 'regrant', '권한 없음 = [다시 켜기]');
  H.perm = 'granted'; await P3.regrant(); ok(H.text === 'v5', '다시 켜면 밀린 내용 저장');
  H.failWith = 'InvalidStateError'; text = 'v6'; P3.touched(); await tm.run(); ok(P3.state().err && projectFileLabel(P3.state()).kind === 'warn' && H.text === 'v5', '쓰기 실패 = 표시');
  H.failWith = null; P3.clear(); ok(P3.state().name === null && !P3.state().hasFile && await db.get() === null, '새 프로젝트 = 파일 연결 해제'); }
{ let opened = null, text = 'cur'; const H = fakeHandle('b.uds', '{"x":1}'), tm = timers();
  const P = createProjectFile({ getText: () => text, win: { showOpenFilePicker: async () => [H] }, timers: tm, store: memStore(), onOpen: async (t, n) => { opened = [t, n]; text = t; } });
  ok(await P.open() && opened[0] === '{"x":1}' && opened[1] === 'b.uds' && P.state().name === 'b.uds', '열기 = 내용 적용 · 이름');
  P.touched(); await tm.run(); ok(H.writes === 0, '연 직후 내용 그대로면 다시 안 씀');
  text = 'edited'; P.touched(); await tm.run(); ok(H.text === 'edited', '연 파일에 실시간 저장');
  const bad = createProjectFile({ getText: () => text, win: { showOpenFilePicker: async () => [fakeHandle('c.uds', 'nope')] }, timers: tm, store: memStore(), onOpen: async () => { throw new Error('파싱'); } });
  let threw = false; try { await bad.open(); } catch { threw = true; } ok(threw && bad.state().name === null, '잘못된 파일 = 연결 안 함'); }
{ let dl = null; const P = createProjectFile({ getText: () => 't', win: {}, timers: timers(), store: memStore(), download: (t, n) => { dl = [t, n]; }, ask: () => '내 파일' });
  ok(await P.open() === false, '파일 API 없음 = 열기는 호출자가');
  ok(await P.saveAs() && dl[1] === '내 파일.uds' && P.state().name === '내 파일.uds' && !P.state().hasFile, '파일 API 없음 = 다운로드 · 이름');
  P.opened('x.json'); ok(P.state().name === 'x.json', '파일 입력으로 연 이름'); }
{ const { nextVersionName } = await import('../src/ui/project-file.js');
  ok(nextVersionName('ring.uds') === 'ring_1.uds' && nextVersionName('ring_1.uds') === 'ring_2.uds' && nextVersionName('ring_9.uds') === 'ring_10.uds' && nextVersionName('monitor-ring-72led.uds') === 'monitor-ring-72led_1.uds', '번호 이름: ring → ring_1 → ring_2 … ring_10');
  ok(nextVersionName('ring_2026.uds') === 'ring_2026_1.uds' && nextVersionName('a.json') === 'a_1.uds', '4자리 이상 숫자(날짜 등)는 번호로 안 봄 · .json → .uds'); }
{ let dl = [], t = 'a', asked = []; const P = createProjectFile({ getText: () => t, win: {}, timers: timers(), store: memStore(), download: (b, n) => { dl.push(n); }, ask: (d) => { asked.push(d); return d; } });
  await P.saveAs(); await P.save(); t = 'b'; await P.save();
  ok(asked.join() === 'uds-project.uds,uds-project.uds,uds-project_1.uds' && dl.join() === 'uds-project.uds,uds-project.uds,uds-project_1.uds', `다운로드 저장도 바뀐 뒤엔 다음 번호 이름 제안 (${asked.join(' · ')})`); }
{ const clk = () => '12:00:00';
  ok(projectFileLabel({ name: null, hasFile: false, browserAt: 1 }, clk).status === '파일로 저장 안 됨 — 창을 닫으면 사라짐' && projectFileLabel({ name: null, hasFile: false }, clk).name === '이름 없는 프로젝트', '파일 없음 표시');
  ok(projectFileLabel({ name: 'a', hasFile: true, perm: 'granted', savedAt: 1 }, clk).status === '자동 저장됨 12:00:00', '자동 저장 시각'); }
// 통합 파일(.uds, 2026-11-12): 쓸 내용 = pack(text, 이름) · 도면 목록이 바뀌어도 다시 씀(extra) · 열 때 read(파일)
{ let text = 'p1', ex = 'a', packed = [], saves = []; const H = fakeHandle('도면.uds'), tm = timers(), J = fakeHandle('옛.json');
  const win = { showSaveFilePicker: async (o) => { const ex2 = o.types.flatMap((t) => Object.values(t.accept).flat()); saves.push(o.suggestedName); ok(ex2.join() === '.uds', `저장 창 = .uds 만 (${ex2})`); return H; }, showOpenFilePicker: async (o) => { ok(o.types.some((t) => Object.values(t.accept).flat().includes('.uds')) && o.types.some((t) => Object.values(t.accept).flat().includes('.json')), '열기 창 = .uds · .json'); return [J]; } };
  const P = createProjectFile({ getText: () => text, extra: () => ex, pack: async (t, n) => { packed.push(n); return /.uds$/.test(n) ? 'PK:' + t + ':' + ex : t; }, win, timers: tm, store: memStore(), suggest: () => 'x.uds', read: async (f) => 'RAW:' + await f.text(), onOpen: async (t, n) => { text = t; } });
  ok(await P.saveAs() && H.text === 'PK:p1:a' && packed[0] === '도면.uds' && saves[0] === 'x.uds', '.uds = 묶은 내용으로 저장 · 기본 이름');
  ex = 'b'; P.touched(); await tm.run(); ok(H.text === 'PK:p1:b', '도면만 바뀌어도 다시 저장');
  P.touched(); await tm.run(); ok(H.writes === 2, '내용·도면 같으면 생략');
  J.text = '{}'; ok(await P.open() && text === 'RAW:{}', '열기 = read(파일) 결과로');
  // 옛 .json = 열기만(2026-11-12 사용자 결정: 저장은 항상 .uds) — 그 파일에 쓰지 않고, 저장하면 같은 이름의 .uds 로 새로
  text = 'p2'; P.touched(); await tm.run(); ok(J.text === '{}' && J.writes === 0 && !P.state().hasFile && P.state().name === '옛.json', '옛 .json 에는 자동 저장 안 함');
  H.writes = 0; ok(await P.save() && saves[1] === '옛.uds' && H.text === 'PK:p2:b', 'Ctrl+S = 같은 이름 .uds 로 다른 이름 저장');
  const db = memStore(); await db.put(fakeHandle('지난.json')); const Q = createProjectFile({ getText: () => text, win, timers: tm, store: db }); await Q.restore();
  ok(!Q.state().hasFile, '새로고침: 지난 .json 파일에는 이어 쓰지 않음'); }
{ let dl = null; const P = createProjectFile({ getText: () => 't', pack: async (t, n) => (/.uds$/.test(n) ? 'PK' : t), win: {}, timers: timers(), store: memStore(), suggest: () => 'a.uds', download: (t, n) => { dl = [t, n]; }, ask: (d) => d });
  ok(await P.saveAs() && dl[0] === 'PK' && dl[1] === 'a.uds', '파일 API 없음 = .uds 다운로드');
  const P2 = createProjectFile({ getText: () => 't', pack: async (t, n) => (/.uds$/.test(n) ? 'PK' : t), win: {}, timers: timers(), store: memStore(), download: (t, n) => { dl = [t, n]; }, ask: () => '옛.json' });
  ok(await P2.saveAs() && dl[0] === 'PK' && dl[1] === '옛.uds', '이름을 .json 으로 적어도 .uds 로'); }
// STEP 도면이 빠지면 파일에 쓰지 않음(2026-11-13) — pack 이 missingStep 오류를 던지면 [STEP 원본 지정] · pack 에 덮어쓸 파일을 넘김
{ let miss = ['기구.stp'], prevSeen = null; const H = fakeHandle('도면.uds', 'OLD'), tm = timers();
  const pack = async (t, n, prev) => { prevSeen = prev ? await prev.text() : null; if (miss.length) { const e = new Error('STEP 없음'); e.missingStep = miss; throw e; } return 'PK:' + t; };
  const P = createProjectFile({ getText: () => 'p', pack, win: { showSaveFilePicker: async () => H }, timers: tm, store: memStore() });
  ok(!(await P.saveAs()) && H.text === 'OLD' && H.writes === 0 && P.state().missing?.join() === '기구.stp', '도면 없음 = 파일 안 건드림');
  ok(prevSeen === 'OLD', 'pack 에 덮어쓸 파일 내용을 넘김');
  const L = projectFileLabel(P.state()); ok(L.action === 'pickStep' && L.kind === 'warn' && /기구\.stp/.test(L.status), `표시 = [${L.actionText}] ${L.status}`);
  miss = []; P.touched(); await tm.run(); ok(H.text === 'PK:p' && !P.state().missing?.length && !P.state().err, '도면을 지정하면 다시 저장');
  let dl = null; miss = ['x.stp']; const D = createProjectFile({ getText: () => 't', pack, win: {}, timers: timers(), store: memStore(), download: (t) => { dl = t; }, ask: (d) => d, suggest: () => 'a.uds' });
  ok(!(await D.saveAs()) && dl === null && D.state().missing?.join() === 'x.stp', '다운로드 저장도 도면 없으면 안 함'); }
{ // 열기 하나로 STEP 도(2026-12-14 파일 메뉴 정리) — onOther 가 있으면 창에 .stp·.step, 고르면 onOther(파일)·연결 안 함
  let other = null, opened = null, types = null; const S = fakeHandle('도면.stp', 'ISO-10303');
  const P = createProjectFile({ getText: () => 't', win: { showOpenFilePicker: async (o) => { types = o.types; return [S]; } }, timers: timers(), store: memStore(), onOpen: async (t) => { opened = t; }, onOther: async (f, n) => { other = n; } });
  ok(await P.open() && other === '도면.stp' && opened === null && P.state().name === null, 'STEP 열기 = onOther · 프로젝트 연결 없음');
  ok(types.some((t) => Object.values(t.accept).flat().includes('.stp')), '열기 창 = STEP 포함'); }
{ // 예제·읽기 전용으로 연 파일 = 이름만 — 새로고침 뒤에도 이름 유지(2026-12-19 사용자: 예제를 열어도 이름 없는 프로젝트로 나옴)
  let nm = null; const names = { get: () => nm, set: (v) => { nm = v; } }, mk = () => createProjectFile({ getText: () => 't', win: {}, timers: timers(), store: memStore(), names });
  const P = mk(); P.opened('flat-1row.uds');
  ok(P.state().name === 'flat-1row.uds' && !P.state().hasFile && projectFileLabel(P.state()).action === 'saveAs', '예제 = 이름 표시 · 파일로 저장 안 됨 안내는 그대로');
  const Q = mk(); await Q.restore(); ok(Q.state().name === 'flat-1row.uds' && !Q.state().hasFile, '새로고침 뒤에도 이름 유지');
  Q.clear(); const R = mk(); await R.restore(); ok(R.state().name === null, '새 프로젝트 = 이름 지움');
  const { readFileSync } = await import('node:fs'); ok(/openProjectFile\(file\)\.then\(\(\) => projFile\?\.opened\(file\.name\)\)/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')), '예제 열기가 이름을 넘김'); }
process.exitCode = fail ? 1 : 0;
