// 파일 메뉴 정리(2026-12-14) — 하위 메뉴(▸) 그리기 · 파일 메뉴 = 시작/저장/가져오기/내보내기 묶음 · 예전 기능이 하나도 빠지지 않음
import { menuHtml } from '../src/ui/menubar.js';
import { fileMenuItems } from '../src/ui/file-menu.js';
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
{ const h = menuHtml([{ label: '파일', items: [{ id: 'a', label: 'A' }, { label: '가져오기', items: [{ id: 'b', label: 'B' }, { id: 'c', label: 'C', hidden: () => true }] }] }], 0);
  ok(/class="mb-sub"/.test(h) && /data-cmd="b"/.test(h) && !/data-cmd="c"/.test(h) && /가져오기/.test(h), '하위 메뉴 = 묶음 안에 항목 · 숨긴 항목 빠짐');
  const e = menuHtml([{ label: '파일', items: [{ label: '빈 묶음', items: [{ id: 'z', label: 'Z', hidden: () => true }] }] }], 0);
  ok(!/빈 묶음/.test(e), '보이는 항목이 없는 묶음 = 안 보임'); }
const flat = (L) => L.flatMap((it) => (it === '-' ? [] : it.items ? flat(it.items) : [it]));
for (const admin of [false, true]) {
  const L = fileMenuItems({ admin: () => admin, m3: () => true, canExportLed: () => true, examples: [{ title: '평판 1열' }, { title: '링' }] });
  const ids = flat(L).filter((it) => !it.hidden?.()).map((it) => it.id);
  const need = ['new', 'open', 'save-json', 'save-as', 'import-mech', 'import-led', 'export-mech', 'export-led', 'cad-change', 'reset', 'ex:0', 'ex:1', ...(admin ? ['import-mech-whole', 'mat-export', 'mat-import'] : [])];
  ok(need.every((id) => ids.includes(id)), `기능 빠짐 없음(관리자 ${admin}): ${need.filter((id) => !ids.includes(id))}`);
  ok(!admin ? !ids.includes('mat-export') && !ids.includes('import-mech-whole') : true, '관리자 항목은 관리자 모드에서만');
  const top = L.filter((it) => it !== '-' && !it.hidden?.()).map((it) => it.label);
  ok(top.join('|') === '새 프로젝트|열기…|예제 열기|저장|다른 이름으로 저장…|가져오기|내보내기|기본값으로 초기화…', `맨 위 항목 순서: ${top.join('|')}`);
}
{ const L = fileMenuItems({ admin: () => false, m3: () => true, canExportLed: () => true, examples: null });
  const ex = L.find((it) => it.label === '예제 열기');
  ok(ex.items.length === 1 && ex.items[0].id === 'open-sample', '예제 목록을 못 받음 = 예제 고르기 창 한 줄'); }
process.exitCode = fail ? 1 : 0;
