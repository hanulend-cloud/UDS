// 최적화 전후 3D 상하 비교(2026-12-15 사용자) — 바뀐 곳·값·확대할 자리 고르기: node test/m3-compare-pair.mjs
import { buildBvh } from '../src/engine/mech3d/bvh.js';
import { comparePair, thickAt } from '../src/ui/m3/compare-pair.js';
import { ok, done } from './mech3d-util.mjs';
import { readFileSync } from 'node:fs';

// 막대(x −L/2~L/2, y −W/2~W/2, 윗면 z = 3) — 아랫면 높이 bot(x). n 토막
function bar(L, W, bot, n = 60) {
  const P = [], T = [];
  for (let i = 0; i <= n; i++) { const x = -L / 2 + (L * i) / n, b = bot(x); P.push(x, -W / 2, b, x, W / 2, b, x, W / 2, 3, x, -W / 2, 3); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = 4 * i + k, b = 4 * i + (k + 1) % 4; T.push(a, b, b + 4, a, b + 4, a + 4); }
  T.push(0, 2, 1, 0, 3, 2); const e = 4 * n; T.push(e, e + 1, e + 2, e, e + 2, e + 3);
  const positions = Float32Array.from(P), triangles = Uint32Array.from(T); return { positions, triangles, faceIds: new Uint32Array(T.length / 3), bvh: buildBvh(positions, triangles) };
}
const F = { u: [1, 0, 0], v: [0, 1, 0], d: [0, 0, 1] }, line = { frame: F, to2D: (p) => [p[0], p[1]], toSW: (x, y) => [x, y], tangentAt: () => [1, 0] };
const flat = bar(200, 6, () => 0), wedge = bar(200, 6, (x) => Math.max(0, 2 * (1 - Math.abs(x) / 100))), box = bar(220, 20, () => -5);
const leds = (n, p, w = 0) => Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * p, w, -2]);
const M = (o = {}) => ({ parts: [{ name: '하우징', material: { kind: 'opaque' }, finish: { kind: 'whiteDiffuse', R: 0.85 } }, { name: '도광 바', material: { kind: 'milky', milky: 0.5 }, ...(o.mod ? { shapeMod: { frame: F } } : {}) }, { name: '덮개', material: { kind: 'milky', milky: o.milky ?? 2 } }] });

{ const t = thickAt(flat, F.d, [10, 1, 0]); ok(t && Math.abs(t.sum - 3) < 1e-4 && Math.abs(t.p[2]) < 1e-4 && Math.abs(t.q[2] - 3) < 1e-4, `한 자리 두께 ${t?.sum}`); ok(thickAt(flat, F.d, [300, 0, 0]) === null, '부품 밖 = 없음'); }
{ // 형상(쐐기) + Milky
  const C = comparePair({ M: M(), parts: [box, flat, box], leds: leds(4, 50) }, { M: M({ mod: true, milky: 3.325 }), parts: [box, wedge, box], leds: leds(4, 50) }, { line, shapePart: 1 });
  ok(C.focus.kind === 'shape' && C.focus.part === 1, '형상이 바뀌면 그 부품에 맞춤');
  ok(Math.abs(C.dim.before.sum - 3) < 0.01 && Math.abs(C.dim.after.sum - 1) < 0.1 && Math.abs(C.focus.center[0]) < 6, `가장 많이 바뀐 곳 = 가운데 ${C.dim.before.sum.toFixed(2)} → ${C.dim.after.sum.toFixed(2)} @${C.focus.center[0].toFixed(1)}`);
  ok(C.rows.map((r) => `${r.name} ${r.a}→${r.b}`).join(' | ') === `도광 바 두께 3.0 mm→${C.dim.after.sum.toFixed(1)} mm | 덮개 Milky 2.00→3.33`, C.rows.map((r) => `${r.name} ${r.a}→${r.b}`).join(' | '));
  ok(C.moved.after.length === wedge.triangles.length / 3 && Math.max(...C.moved.after) > 0.8, '바뀐 면 = 이동량');
  let top = 0, nTop = 0; for (let t = 0; t < C.moved.after.length; t++) { const z = [0, 1, 2].map((k) => wedge.positions[wedge.triangles[3 * t + k] * 3 + 2]); if (z.every((v) => v === 3)) { nTop++; top = Math.max(top, C.moved.after[t]); } }
  ok(nTop > 50 && top < 0.01, '그대로인 윗면은 칠하지 않음');
  ok(Math.abs(C.focus.dir[1]) > 0.9 && C.focus.dir[2] < -0.1 && C.focus.up[2] === 1 && C.focus.half >= 3 && C.focus.half < 8, `깎인 아랫면이 보이게 살짝 아래·옆에서 보고 두께가 크게 보이게 확대(반높이 ${C.focus.half.toFixed(1)} mm)`);
}
{ // 치수선 = 보는 쪽 앞면(부품 가운데에 두면 화면에서 앞 모서리와 어긋나 보임)
  const C = comparePair({ M: M(), parts: [box, flat, box], leds: [] }, { M: M({ mod: true }), parts: [box, wedge, box], leds: [] }, { line, shapePart: 1 }), s = Math.sign(C.focus.dir[1]);
  ok(C.dim.before.p[1] * s > 2.9 && C.dim.after.p[1] * s > 2.9, `치수선 = 앞면 (y ${C.dim.before.p[1].toFixed(2)})`); }
{ const C = comparePair({ M: M(), parts: [box, { ...flat, bvh: undefined }, box], leds: [] }, { M: M({ mod: true }), parts: [box, { ...wedge, bvh: undefined }, box], leds: [] }, { line, shapePart: 1 }); ok(Math.abs(C.dim.before.sum - 3) < 0.01, '검사용 표(bvh)가 없는 미리보기 메쉬도 됨'); }
{ // LED 개수·위치만
  const C = comparePair({ M: M(), parts: [box, flat, box], leds: leds(10, 14) }, { M: M(), parts: [box, flat, box], leds: leds(9, 13.2, 4) }, { line });
  ok(C.focus.kind === 'leds' && !C.dim && C.rows.map((r) => `${r.name} ${r.a}→${r.b}`).join(' | ') === 'LED 10개→9개 | LED 간격 14.0 mm→13.2 mm | LED 위치 그대로→4.0 mm 이동', C.rows.map((r) => `${r.name} ${r.a}→${r.b}`).join(' | '));
}
{ // 꺾인 라인(Λ, 2026-12-15 로고 예제) — 폭 이동 1 mm 가 평균 위치로는 작게 보였음 · 시점은 관측면 가로 방향
  const r = Math.SQRT1_2, bent = { frame: F, to2D: (p) => [p[0], p[1]], toSW: (x, y) => (x < 0 ? [x * r + y * r, (y - x) * r] : [x * r - y * r, (x + y) * r]), tangentAt: (s) => (s < 0 ? [r, r] : [r, -r]) };
  const V = (w) => [-30, -20, -10, 10, 20, 30].map((x) => [x + Math.sign(x) * w * r, -Math.abs(x) + w * r, -2]);
  const C = comparePair({ M: M(), parts: [box], leds: V(0) }, { M: M(), parts: [box], leds: V(-1) }, { line: bent });
  ok(C.rows.some((q) => q.name === 'LED 위치' && q.b === '1.0 mm 이동'), `꺾인 라인의 폭 이동 ${C.rows.map((q) => q.b)}`);
  ok(Math.abs(C.focus.along[0]) > 0.99, `꺾인 배치는 관측면 가로로 봄 ${C.focus.along.map((v) => v.toFixed(2))}`);
}
{ // Milky 만 — 모양 차이 없음
  const C = comparePair({ M: M(), parts: [box, flat, box], leds: leds(4, 50) }, { M: M({ milky: 6 }), parts: [box, flat, box], leds: leds(4, 50) }, { line });
  ok(C.focus.kind === 'value' && C.focus.part === 2 && C.note.includes('모양은 그대로') && C.rows.length === 1, 'Milky 만 바뀌면 값만 · 그 부품에 맞춤');
  ok(comparePair({ M: M(), parts: [box], leds: leds(4, 50) }, { M: M(), parts: [box], leds: leds(4, 50) }, { line }) === null, '바뀐 것 없음 = null');
}
{ // 결과 화면 단추 · 연결
  const { resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  const r = { feasible: true, cur: { Ulen: 0.5, Uwid: 0.9, milky: 2 }, best: { Ulen: 0.82, Uwid: 0.9, milky: 3 }, targets: { len: 0.8, wid: 0.8 } };
  ok(/data-ad="cmp3d"[^>]*>3D로 전후 비교</.test(resultViewHtml(r)) && /data-ad="cmp3d"/.test(resultViewHtml(r, { viewOnly: true })) && !/data-ad="cmp3d"/.test(resultViewHtml({ ...r, unchanged: true })), '결과 화면에 [3D로 전후 비교] — 현재안 유지면 없음');
  ok(/data-ad="cmp3d"/.test(resultViewHtml(null, { applied: { ...r, ctx: {}, design: {} } })) && !/data-ad="cmp3d"/.test(resultViewHtml(null, { applied: r })), '적용한 뒤에도 비교 가능(비교할 자료가 있을 때)');
  const ap = resultViewHtml(null, { applied: { ...r, ctx: {}, design: {} } });   // 2026-12-20 사용자: 적용 뒤에도 위쪽 2D 전후 결과 옆에서(예전엔 맨 아래 [되돌리기] 옆)
  ok((ap.match(/data-ad="cmp3d"/g) ?? []).length === 1 && /2D 광량 분포(?:(?!rs-grid).)*data-ad="cmp3d"/s.test(ap) && /2D 광량 분포(?:(?!rs-grid).)*data-ad="cmp3d"/s.test(resultViewHtml(r)), '[3D로 전후 비교] 는 적용 전·후 모두 2D 전후 결과 제목 줄에 한 개');
  const card = (h, side) => h.match(new RegExp(`<section class="rs-side" data-side="${side}".*?</section>`, 's'))?.[0] ?? '', n = (h, k) => h.split(`data-ad="${k}"`).length - 1;   // 2026-12-20 사용자: 이전 카드 = 이전 설계로 · 이후 카드 = 이후 설계로
  const h1 = resultViewHtml(r), h2 = resultViewHtml(null, { applied: r }), h3 = resultViewHtml({ ...r, unchanged: true }), h4 = resultViewHtml(r, { viewOnly: true });
  ok(n(card(h1, 'before'), 'cancel') === 1 && n(card(h1, 'after'), 'apply') === 1 && n(h1, 'cancel') === 1 && n(h1, 'apply') === 1, '이전 카드 [적용 안 함] · 이후 카드 [적용], 한 개씩');
  ok(n(card(h2, 'before'), 'revert') === 1 && n(h2, 'revert') === 1 && !n(h2, 'apply') && !n(h2, 'cancel'), '적용한 뒤 이전 카드 [되돌리기]');
  ok(n(h3, 'cancel') === 1 && !n(h3, 'apply') && !n(h4, 'cancel') && !n(h4, 'apply'), '현재안 유지 = 적용 없음 · 보기만 = 결정 단추 없음');
  ok(n(card(resultViewHtml({ ...r, clash: 2 }), 'after'), 'applyBlocked') === 1, '간섭이면 이후 카드에 막힌 [적용]');
  ok(/data-ad="cancel"/.test(resultViewHtml({ ...r, cur: null })), '비교 그림이 없어도 결정 단추는 있음');
  ok(/cmp3d: /.test(app) && /closeCompare\(\)/.test(app), '앱 연결');
}
{ // 비교 화면의 모습(2026-12-20 사용자: 반투명·투명 보기) — 강조(예전과 같음) · 실물 · 투시 · 선
  const { compareOpacity: op } = await import('../src/ui/m3/part-look.js'), house = { kind: 'opaque', op0: 1 }, milk = { kind: 'milky', op0: 0.6 };
  ok(op({ look: 'mark', ...house }) === 0.1 && op({ look: 'mark', ...milk, on: true }) === 1 && op({ look: 'mark', ...milk, on: true, value: true }) === 0.6 && op({ look: 'mark', kind: 'led' }) === 1, '강조 = 바뀐 부품만 또렷하게');
  ok(op({ look: 'solid', ...house }) === 1 && op({ look: 'solid', ...milk }) === 0.6, '실물 = 주 3D 일반 보기와 같음');
  ok(op({ look: 'xray', ...house }) === 0.16 && op({ look: 'xray', ...milk, on: true }) === 0.45 && op({ look: 'xray', kind: 'led' }) === 0.55, '투시 = 모두 반투명, 바뀐 부품은 조금 진하게');
  ok(op({ look: 'lines', ...house }) === 0 && op({ look: 'lines', ...milk, on: true }) === 0, '선 = 면 없음');
}
done();
