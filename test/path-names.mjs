// 광경로 이름표 자리(2026-11-30 사용자: 광경로 표시에 각 부품 이름): node test/path-names.mjs
import { nameIndices, mergeNames } from '../src/ui/m3/path-names.js';
import { ok, done } from './mech3d-util.mjs';

const box = (z0, z1) => ({ min: [-10, -10, z0], max: [10, 10, z1] });
const pts = [[0, 0, 0], [0, 0, 2], [0, 0, 3], [1, 0, 2.5], [0, 0, 6], [0, 0, 8], [0, 0, 12]];   // LED → 투명(2~3) 안에서 반사 → Milky(6~8) → 관측면
ok(nameIndices(pts, [box(2, 3), box(6, 8)]).join() === '1,4', '부품마다 처음 들어간 점(같은 부품을 여러 번 지나도 한 번)');
ok(nameIndices(pts, [box(6, 8), box(2, 3)]).join() === '4,4', '순서가 거꾸로면 앞 점보다 뒤에서만 찾고, 없으면 가장 가까운 점');
ok(nameIndices(pts, [box(20, 22)]).join() === '6', '경로가 안 지나는 부품 = 상자 중심에 가장 가까운 점');
ok(nameIndices([], [box(0, 1)]).length === 0, '빈 경로');
{ const m = mergeNames([['LED', 0], ['투명 PC', 2], ['Milky', 5]], [['불투명 백색', 3]]);
  ok(m.names.join() === 'LED,투명 PC,불투명 백색 반사,Milky' && m.at.join() === '0,2,3,5', `반사 부품도 경로 순서대로(이름 뒤 '반사'): ${m.names.join(' → ')}`);
  ok(mergeNames([['LED', 0]], []).names.join() === 'LED', '반사 없음 = 그대로'); }
done();
