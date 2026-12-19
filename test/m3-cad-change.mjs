// CAD 변경표(2026-12-14 기구설계자 검토 3-1): node test/m3-cad-change.mjs
// 원래 도면 대비 — LED 개수·피치 · 부품 위치·크기(xform) · 형상(shapeMod) · 소재(처음 지정한 값 matFirst 대비)
import { cadChangeRows, cadChangeTxt, stampMatFirst } from '../src/ui/m3/cad-change.js';
import { ledChange } from '../src/ui/m3/led-change.js';
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const R = (rows, part, item) => rows.find((r) => r.part === part && r.item === item);
const milky = (v) => ({ kind: 'milky', dbId: '', milky: v, resin: 'PC' });

{ // 처음 지정한 소재 기억 — 불투명 아닌 소재가 처음 정해질 때 한 번, 그 뒤엔 그대로
  const parts = [{ material: { kind: 'opaque' } }, { material: milky(3) }, { material: milky(5), matFirst: milky(3) }];
  stampMatFirst(parts);
  ok(!parts[0].matFirst, '불투명 = 기억 안 함');
  ok(parts[1].matFirst?.milky === 3 && parts[1].matFirst !== parts[1].material, 'Milky 3.0 처음 = 복사해 기억');
  ok(parts[2].matFirst.milky === 3, '이미 기억한 값은 그대로');
}
{ // 부품 변경 — 위치 · 크기 · 형상 · Milky
  const parts = [
    { name: '커버', material: milky(5.2), matFirst: milky(3), xform: { offset: [0, 0, 1.5], scale: [1, 1, 1] } },
    { name: '도광판', material: { kind: 'clear', resin: 'PC' }, matFirst: { kind: 'clear', resin: 'PC' }, xform: { offset: [0, 0, 0], scale: [1.1, 1, 1] }, shapeMod: { any: 1 } },
    { name: '케이스', material: { kind: 'opaque' } },
  ];
  const rows = cadChangeRows({ parts, size0: [null, [100, 16, 4], null] });
  ok(R(rows, '커버', '위치')?.delta === 'Δz +1.5 mm', `커버 위치: ${JSON.stringify(R(rows, '커버', '위치'))}`);
  ok(R(rows, '커버', 'Milky')?.orig === '3.0' && R(rows, '커버', 'Milky').cur === '5.2' && R(rows, '커버', 'Milky').delta === '+2.2', `커버 Milky: ${JSON.stringify(R(rows, '커버', 'Milky'))}`);
  const sz = R(rows, '도광판', '크기');
  ok(sz?.orig === '100.0 × 16.0 × 4.0' && sz.cur === '110.0 × 16.0 × 4.0' && sz.delta === 'x +10.0 mm', `도광판 크기: ${JSON.stringify(sz)}`);
  ok(R(rows, '도광판', '형상')?.cur === '입광면 변경', '도광판 형상 변경');
  ok(!R(rows, '도광판', '위치') && !R(rows, '도광판', '소재') && !rows.some((r) => r.part === '케이스'), '바뀌지 않은 항목·부품은 없음');
}
{ // 소재 종류가 바뀜
  const rows = cadChangeRows({ parts: [{ name: 'A', material: { kind: 'clear', resin: 'PC' }, matFirst: milky(3) }] });
  const r = R(rows, 'A', '소재');
  ok(r && /Milky 3\.0/.test(r.orig) && /투명/.test(r.cur), `소재 종류 변경: ${JSON.stringify(r)}`);
}
{ // LED — 개수 · 피치
  const led = { changed: true, nOrig: 10, nCur: 12, moved: 3, added: 2, removed: 0, pitchOrig: { n: 10, uniform: true, p: 11.6 }, pitchCur: { n: 12, uniform: true, p: 9.7 } };
  const r = R(cadChangeRows({ parts: [], led }), 'LED', '개수 · 피치');
  ok(r?.orig === '10개 · 피치 11.6 mm' && r.cur === '12개 · 피치 9.7 mm' && r.delta === '+2개 · 피치 −1.9 mm', `LED: ${JSON.stringify(r)}`);
  ok(cadChangeRows({ parts: [], led: { ...led, changed: false } }).length === 0, 'LED 그대로 = 줄 없음');
}
{ // TXT — 탭 구분, 머리줄 + 줄
  const t = cadChangeTxt([{ part: '커버', item: '위치', orig: '0', cur: 'Δz +1.5 mm', delta: 'Δz +1.5 mm' }]);
  const L = t.trim().split('\n');
  ok(L.some((l) => l === '부품\t항목\t원래\t지금\t변경량') && L[L.length - 1] === '커버\t위치\t0\tΔz +1.5 mm\tΔz +1.5 mm', `TXT: ${JSON.stringify(L)}`);
  ok(/변경 없음/.test(cadChangeTxt([])), '변경 없음 안내');
}
{
  const led = ledChange([{ s: 0, w: 0, pos: [1, 2, 3] }], [{ s: 0, w: 0, pos: [1, 2, 4] }]);
  const parts = [{ name: '커버', material: { ...milky(3), resin: 'PMMA' }, matFirst: milky(3) },
    { name: '판', material: milky(3), matAuto: true, shapeMod: { dt: -0.25 } }];
  const rows = cadChangeRows({ parts, led });
  const point = R(rows, 'LED 1', '발광점 XYZ (mm)');
  ok(point?.orig.endsWith('3.000') && point.cur.endsWith('4.000') && point.delta.endsWith('1.000'), '높이만 이동한 발광점');
  ok(R(rows, '커버', '소재')?.cur.includes('PMMA'), '동일 Milky 수지 변경');
  ok(R(rows, '판', '가정한 소재') && R(rows, '판', '형상').delta.includes('-0.250'), '가정한 소재와 두께 변화');
}
console.log(`m3-cad-change: PASS=${pass} FAIL=${fail}`);
if (fail) process.exit(1);
