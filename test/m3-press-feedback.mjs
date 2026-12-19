// 버튼 반응 표시 — 올림·누름(CSS)·클릭 확인 테두리(JS)
import { readFileSync } from 'node:fs';
import { pressTarget, installPressFeedback, PRESSABLE } from '../src/ui/press-feedback.js';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
const el = (o = {}) => ({ disabled: false, getAttribute: (k) => o[k] ?? null, closest: () => o.host ?? null,
  getBoundingClientRect: () => o.rect ?? { left: 10, top: 20, width: 80, height: 24 }, ...o });
const within = (b) => ({ closest: (s) => (s === PRESSABLE ? b : null) });
const b = el();
ok(pressTarget(within(b)) === b, '버튼 안 글자를 눌러도 버튼을 찾음');
ok(pressTarget(within(null)) === null, '버튼이 아닌 곳은 표시 없음');
ok(pressTarget(within(el({ disabled: true }))) === null, '잠긴 버튼은 표시 없음');
ok(pressTarget(within(el({ 'aria-disabled': 'true' }))) === null, 'aria-disabled 버튼은 표시 없음');
ok(pressTarget(null) === null && pressTarget({}) === null, '대상이 없어도 오류 없음');

const made = []; let h;
const body = { appendChild: (x) => made.push(x) };
const doc = { body, addEventListener: (t, f, c) => { if (t === 'click') h = { f, c }; },
  createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {}, remove() { this.gone = true; } }) };
installPressFeedback(doc, { radius: () => '6px', later: () => {} });
ok(h?.c === true, '클릭을 먼저 받음(화면이 다시 그려지기 전 위치)');
h.f({ isTrusted: false, target: within(b) });
ok(made.length === 0, '프로그램이 낸 클릭은 표시 없음');
h.f({ isTrusted: true, target: within(b) });
ok(made.length === 1 && made[0].className === 'press-flash' && made[0].style.left === '10px' && made[0].style.width === '80px', '누른 버튼 자리에 테두리 표시');
h.f({ isTrusted: true, target: within(b) });
ok(made[0].gone && made.length === 2, '빠르게 누르면 이전 표시를 지우고 새로 표시');
h.f({ isTrusted: true, target: within(el({ rect: { left: 0, top: 0, width: 0, height: 0 } })) });
ok(made.length === 2, '보이지 않는 버튼은 표시 없음');
const dlg = { n: 0, appendChild() { this.n++; } };
h.f({ isTrusted: true, target: within(el({ host: dlg })) });
ok(dlg.n === 1, '대화 상자 안 버튼은 대화 상자 위에 표시');

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
ok(/\.press-flash\s*\{[^}]*pointer-events:\s*none/.test(css), '표시가 다음 클릭을 막지 않음');
ok(/:hover[^{]*\{[^}]*--press-tint/.test(css) && /:active[^{]*\{[^}]*--press-tint/.test(css), '올림·누름 색 규칙 있음');
ok(!/\.m3-views button:hover:not\(:disabled\)\s*\{/.test(css), '선택된 보기 버튼은 올려도 파란 바탕 유지(흰 글자가 묻히지 않게)');
ok(/installPressFeedback\(/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')), 'main 에서 켬');
// 단계 버튼 — ②·③ 은 같은 속성 창을 쓰므로 누른 쪽을 강조
const { stepOn } = await import('../src/ui/m3/command-bar.js');
ok(stepOn({ node: 'obs', pick: null }, 'obs') === 'obs', '② 를 누르면 ② 강조(예전엔 ③ 이 강조됨)');
ok(stepOn({ node: 'obs', pick: null }, 'tgt') === 'tgt', '③ 을 누르면 ③ 강조');
ok(stepOn({ node: 'obs', pick: null }, null) === 'obs', '트리에서 관측면을 고르면 ② 강조');
ok(stepOn({ node: 'obs', pick: 'obs' }, 'tgt') === 'obs', '관측면 고르는 중 = ②');
ok(['led', 'ledx', 'mled', null].every((k) => stepOn({ node: 'light', pick: k }, null) === 'led'), '광원 = ①');
ok(stepOn({ node: 'part:0', pick: null }, 'tgt') === null, '다른 부품을 고르면 강조 없음');
process.exit(bad ? 1 : 0);
