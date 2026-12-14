// 부품 ↔ 원본 솔리드 짝짓기 · xform → 아핀(2026-12-14 3-2): node test/brep-match.mjs
import { matchSolids, xformAffine, translationOf, stepHowNote } from '../src/export/brep-match.js';
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const box = (x, y, z, a, b, c, v = a * b * c) => ({ volume: v, lo: [x, y, z], hi: [x + a, y + b, z + c] });
{ // 순서가 달라도 짝 · 같은 모양 두 개는 자리로 가림
  const solids = [box(0, 0, 0, 100, 20, 10), box(10, 0, 12, 5, 5, 1), box(30, 0, 12, 5, 5, 1)];
  const parts = [box(30.02, 0, 12, 5, 5, 1, 24.9), box(0, 0, 0, 100, 20, 10, 19990), box(10, 0, 12.01, 5, 5, 1)];
  ok(matchSolids(parts, solids).join() === '2,0,1', `순서 달라도 짝: ${matchSolids(parts, solids)}`);
}
{ // 짝 없음: 상자가 크게 다름 · 부피가 크게 다름 · 솔리드 하나를 두 부품이 나눠 갖지 않음
  const solids = [box(0, 0, 0, 10, 10, 10)];
  ok(matchSolids([box(0, 0, 0, 12, 10, 10)], solids)[0] === -1, '상자 다름 = 짝 없음');
  ok(matchSolids([box(0, 0, 0, 10, 10, 10, 700)], solids)[0] === -1, '부피 다름(속 빈 부품 등) = 짝 없음');
  ok(matchSolids([box(0, 0, 0, 10, 10, 10), box(0, 0, 0, 10, 10, 10)], solids).join() === '0,-1', '한 솔리드 = 한 부품');
  ok(matchSolids([null, box(0, 0, 0, 10, 10, 10)], solids).join() === '-1,0', '부품 정보 없음 = 건너뜀');
}
{ // xform → 아핀: scaleMoveMesh 와 같은 점
  const c = [5, 5, 0], xf = { scale: [2, 1, 1], offset: [0, 0, 1.5] }, A = xformAffine(xf, c);
  const p = [7, 3, 4], want = [0, 1, 2].map((k) => c[k] + xf.scale[k] * (p[k] - c[k]) + xf.offset[k]), got = [0, 1, 2].map((k) => (A.scale?.[k] ?? 1) * p[k] + A.move[k]);
  ok(got.every((v, k) => Math.abs(v - want[k]) < 1e-12), `아핀 = scaleMoveMesh: ${got} vs ${want}`);
  const T = xformAffine({ offset: [1, 2, 3] }, c);
  ok(T.scale === null && T.move.join() === '1,2,3', '배율 없음 = 평행 이동만');
}
{ // LED 복사본 = 원본 + 평행 이동
  const a = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 2]) }, mv = (m, t) => ({ positions: m.positions.map((v, i) => v + t[i % 3]) });
  const t = translationOf(a, mv(a, [10, 0, 0.5]));
  ok(t && Math.abs(t[0] - 10) < 1e-6 && Math.abs(t[2] - 0.5) < 1e-6, `이동 찾음: ${t}`);
  ok(translationOf(a, { positions: Float32Array.from([0, 0, 0, 2, 0, 0, 0, 1, 2]) }) === null, '모양이 다름(늘림) = null');
  ok(translationOf(a, { positions: Float32Array.from([0, 0, 0]) }) === null, '정점 수 다름 = null');
}
ok(stepHowNote(['exact', 'xform', 'mesh', 'exact'], ['케이스', '커버', 'PCB', 'LED']) === '원본 곡면 2 · 원본 + 이동·크기 1 · 삼각형 근사 1(PCB)', `요약: ${stepHowNote(['exact', 'xform', 'mesh', 'exact'], ['케이스', '커버', 'PCB', 'LED'])}`);
ok(stepHowNote(['spline']) === '곡면 맞춤 1', '곡면 맞춤만');
process.exitCode = fail ? 1 : 0;
