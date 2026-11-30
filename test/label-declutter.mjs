// 3D 글자 겹침 풀기(2026-11-30 사용자: 가운데 글자가 겹쳐 관측면을 가림): node test/label-declutter.mjs
import { declutter } from '../src/ui/m3/label-declutter.js';
import { ok, done } from './mech3d-util.mjs';

const R = (x, y, w, h, fixed = false) => ({ x, y, w, h, fixed });   // x,y = 화면 중심 px
const hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
{ const rs = [R(100, 100, 60, 20, true), R(105, 108, 50, 18)], d = declutter(rs);
  ok(d[0] === 0 && d[1] > 0, `고정 글자(관측면)는 그대로, 겹친 글자는 아래로 ${d[1]} px`);
  ok(!hit(rs[0], { ...rs[1], y: rs[1].y + d[1] }), '민 뒤 안 겹침'); }
{ const rs = [R(100, 100, 60, 20, true), R(100, 104, 60, 20), R(100, 110, 60, 20)], d = declutter(rs);
  const ys = rs.map((r, k) => ({ ...r, y: r.y + d[k] }));
  ok(!hit(ys[0], ys[1]) && !hit(ys[0], ys[2]) && !hit(ys[1], ys[2]), `셋이 겹쳐도 차례로 풀림: ${d.join(', ')}`); }
{ const d = declutter([R(0, 0, 40, 20), R(200, 0, 40, 20)]);
  ok(d.every((v) => v === 0), '안 겹치면 그대로'); }
ok(declutter([]).length === 0, '빈 목록');
done();
