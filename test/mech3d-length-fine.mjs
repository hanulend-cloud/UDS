// 저·중화질 길이 안내(2026-12-17 사용자) — LED 간격 무늬가 칸·평활에 묻혀 저·중화질 길이가 높게 나옴: node test/mech3d-length-fine.mjs
// 판정 값은 바꾸지 않음. 링 예제 실측(주기 7.8 mm · 진폭 8.7%): 저 85.7 / 중 82.5 / 고 80.8%
import { tallyStats, fineLength, fineGain, FINE_DROP } from '../src/engine/mech3d/tally.js';
import { symStats } from '../src/engine/mech3d/symmetry.js';
import { fineLengthHint, uniTagHtml } from '../src/ui/m3/results-panel.js';
import { ok, done, rng } from './mech3d-util.mjs';

const W = 9, pc = (v) => (100 * v).toFixed(1);
const grid = (cell, L = 226.2, closed = true) => { const nw = Math.round(W / cell), ns = Math.round(L / cell), ds = L / ns; return { ns, nw, ds, cell, w0: -W / 2, L, closed, winS: L / 10, valid: new Uint8Array(ns * nw).fill(1), area: new Float64Array(ns * nw).fill(ds * cell) }; };
// noise = 칸 하나의 묶음당 노이즈(1 mm² 기준) — 칸이 작으면 광선이 적어 커짐
const accsOf = (G, f, noise, r, B = 10) => {
  const row = Array.from({ length: G.ns }, (_, i) => { let s = 0; for (let q = 0; q < 60; q++) s += f((i + (q + 0.5) / 60) * G.ds); return s / 60; }), sg = noise / Math.sqrt(G.ds * G.cell);
  return Array.from({ length: B }, () => { const a = new Float64Array(G.ns * G.nw); for (let k = 0; k < a.length; k++) a[k] = G.area[k] * row[Math.floor(k / G.nw)] * (1 + sg * Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r())); return a; });
};
const run = (f, cell, { noise = 0, seed = 1, smooth = 'tri3', target = 0.8, L, closed } = {}) => { const O = { targetLen: target, targetWid: 0.8, smooth }, G = grid(cell, L, closed), a = accsOf(G, f, noise, rng(seed)), st = tallyStats(G, a, O); return { G, a, O, st, h: fineLength(G, a, O, st) }; };
const ring = (s) => 1 + 0.092 * Math.cos((2 * Math.PI * s) / 7.8) + 0.01 * Math.cos((4 * Math.PI * s) / 7.8);

for (const smooth of ['', 'tri3', 'box3']) for (const cell of [1.5, 1]) {
  const t = run(ring, 0.5, { smooth }).st.Ulen, { st, h } = run(ring, cell, { smooth }), d = st.Ulen - t;
  ok(d >= FINE_DROP + 0.005 ? h && Math.abs(h.U - t) < 0.015 : d < FINE_DROP - 0.005 ? !h : true, `링 무늬 ${cell} mm(평활 ${smooth || '끔'}): 판정 ${pc(st.Ulen)} → ${h ? `어림 ${pc(h.U)}` : '안내 없음'} · 실제 고화질 ${pc(t)}%`);
}
{ // 간격·경로 모양을 바꿔도 안내 = 실제로 3%p 넘게 낮아질 때만, 어림값은 실제와 가까움
  for (const p of [4.1, 5, 6, 10, 20, 60]) for (const closed of [true, false]) for (const cell of [1.5, 1]) {
    const f = (s) => 1 + 0.08 * Math.cos((2 * Math.PI * s) / p), o = { L: 181, closed, target: 0.8 }, t = run(f, 0.5, o).st.Ulen, { st, h } = run(f, cell, o), d = st.Ulen - t;
    ok(Math.abs(d - FINE_DROP) < 0.01 ? !h || Math.abs(h.U - t) < 0.03 : !!h === d > FINE_DROP && (!h || Math.abs(h.U - t) < 0.03), `간격 ${p} mm ${closed ? '링' : '직선'} ${cell} mm: 실제 차이 ${pc(d)}%p → ${h ? `어림 ${pc(h.U)} (실제 ${pc(t)})` : '안내 없음'}`);
  }
  for (const [n, f] of [['평평', () => 1], ['완만한 경사', (s) => 1 - 0.0008 * s], ['양 끝 어두움', (s) => 1 - 0.15 * Math.exp(-Math.min(s, 181 - s) / 12)], ['완만한 가운데 어두움', (s) => 0.9 + 0.1 * ((s - 90.5) / 90.5) ** 2]]) for (const cell of [1.5, 1]) ok(run(f, cell, { L: 181, closed: false }).h === null, `${n} ${cell} mm = 안내 없음`);
  ok(run(ring, 0.5).h === null, '고화질(0.5 mm)에서는 안내 없음');
}
{ // 노이즈가 있어도 무늬는 찾고, 평평한 면에서는 거의 안 뜸
  const N = 60; let hit = 0, off = 0, bad = 0, badR = 0, rn = 0;
  for (let s = 1; s <= N; s++) {
    const r = run(ring, 1.5, { noise: 0.2, seed: s }); rn += r.st.relNoise / N; if (r.h) { hit++; if (Math.abs(r.h.U - 0.822) > 0.05) off++; }
    for (const c of [1.5, 1]) { if (run(() => 1, c, { noise: 0.2, seed: 500 + s }).h) bad++; if (run((x) => 1 - 0.0008 * x, c, { noise: 0.2, seed: 900 + s, closed: false }).h) badR++; }
  }
  ok(hit >= 0.8 * N && off <= 0.1 * N, `노이즈 ${pc(rn)}%: 링 무늬 안내 ${hit}/${N} · 어림이 5%p 넘게 벗어남 ${off}`);
  ok(bad <= 0.03 * 2 * N && badR <= 0.03 * 2 * N, `잘못된 안내: 평평 ${bad}/${2 * N} · 경사 ${badR}/${2 * N}`);
}
{ // 로고 예제 실측 칸(저화질 · 평활 전 — 줄마다 '폭 칸:밝기‰:면적 0.001 mm²') — 가운데 꼭지점의 어두움이 최저라 화질로 거의 안 바뀜(저 83.2 / 중 82.2 / 고 83.5%). 처음 식은 78.3% 로 잘못 안내했음
  const T = ';4:808:893,5:875:895;4:860:1205,5:846:1558;3:914:730,4:865:1348,5:770:1423,6:877:850;3:894:793,4:831:1388,5:714:1383,6:843:783;3:910:788,4:863:1388,5:805:1380,6:969:790;3:904:790,4:867:1383,5:789:1385,6:948:790;3:816:788,4:787:1388,5:696:1383,6:846:788;3:897:793,4:855:1385,5:783:1380,6:950:788;3:917:795,4:874:1385,5:808:1383,6:965:785;3:834:790,4:784:1383,5:697:1393,6:853:780;3:897:793,4:843:1383,5:773:1380,6:926:790;3:912:788,4:880:1385,5:830:1383,6:999:795;3:837:780,4:798:1388,5:705:1385,6:849:793;3:885:788,4:827:1388,5:756:1383,6:914:788;3:921:788,4:867:1378,5:819:1390,6:995:790;3:830:790,4:807:1390,5:783:1393,6:960:798;3:700:1353,4:755:1603,5:806:1183;2:644:1525,3:743:2215,4:818:1648;3:709:1350,4:755:1600,5:814:1180;3:814:790,4:801:1390,5:780:1395,6:973:798;3:922:788,4:872:1378,5:833:1393,6:1000:788;3:882:788,4:823:1388,5:757:1388,6:929:785;3:845:783,4:791:1385,5:711:1380,6:863:795;3:907:785,4:864:1385,5:810:1385,6:988:795;3:894:790,4:841:1383,5:768:1385,6:947:790;3:832:790,4:789:1383,5:698:1385,6:854:785;3:909:795,4:862:1385,5:801:1385,6:989:785;3:911:788,4:855:1385,5:802:1380,6:962:788;3:817:793,4:790:1385,5:695:1385,6:834:788;3:885:788,4:855:1385,5:790:1385,6:943:790;3:935:790,4:866:1385,5:811:1383,6:996:788;3:895:793,4:835:1385,5:713:1385,6:834:783;3:917:730,4:865:1348,5:760:1420,6:896:850;4:874:1205,5:840:1558;4:815:893,5:884:895;'.split(';');
  const G = { ns: 37, nw: 10, ds: 1.4887593205996965, cell: 0.929849739074707, w0: -4.649248695373535, L: 55.08409486218877, closed: false, winS: 5.508409486218877, valid: new Uint8Array(370), area: new Float64Array(370) }, v = new Float64Array(G.ns * G.nw);
  T.forEach((t, i) => t && t.split(',').forEach((c) => { const [j, b, A] = c.split(':').map(Number), k = i * G.nw + j; G.valid[k] = 1; G.area[k] = A / 1000; v[k] = b / 1000; }));
  const r = rng(7), a = Array.from({ length: 10 }, () => v.map((x, k) => x * G.area[k] * (1 + 0.01 * (r() - 0.5)))), O = { targetLen: 0.8, targetWid: 0.8, smooth: 'tri3' }, st = tallyStats(G, a, O), h = fineLength(G, a, O, st);
  ok(Math.abs(st.Ulen - 0.832) < 0.01 && !h, `로고 모양: 판정 ${pc(st.Ulen)} → ${h ? `어림 ${pc(h.U)}` : '안내 없음'}`);
}
{ // 최적화 후보 = 최종 화질(fineCell)에서 나올 길이로 비교(2026-12-19 사용자) — 링 실측: 1.5 mm 에서 통과로 보인 안이 고화질 60.3%
  const L = 226.2; let worst = 0, old = 0;
  for (const n of [29, 33, 36, 38]) for (const B of [4, 10]) {
    const f = (s) => 1 + 0.14 * Math.cos((2 * Math.PI * n * s) / L + 0.7), O = { targetLen: 0.8, targetWid: 0.8, smooth: 'tri3' }, t = run(f, 0.5, { L }).st.Ulen, G = grid(1.5, L), a = accsOf(G, f, 0.05, rng(n), B);
    const lo = symStats(G, a, O), hi = symStats(G, a, { ...O, fineCell: 0.5 }); worst = Math.max(worst, Math.abs(hi.Ulen - t)); old = Math.max(old, lo.Ulen - t);
    if (n === 38 && B === 4) ok(lo.Ulen > 0.8 && hi.Ulen < 0.8 && hi.Uwid === lo.Uwid && hi.lowUlen === lo.Ulen, `LED 38개 무늬 ±14%: 1.5 mm ${pc(lo.Ulen)}(통과로 보임) → 환산 ${pc(hi.Ulen)} · 실제 고화질 ${pc(t)}%`);
  }
  ok(old > 0.05 && worst < 0.025, `환산 값은 실제 고화질과 가까움: 가장 큰 차이 ${pc(worst)}%p(전 ${pc(old)}%p)`);
  const G = grid(1.5, L); let m = 0; for (let s = 1; s <= 30; s++) { const a = accsOf(G, () => 1, 0.2, rng(s), 4), O = { targetLen: 0.8, smooth: 'tri3' }; m += (symStats(G, a, O).Ulen - symStats(G, a, { ...O, fineCell: 0.5 }).Ulen) / 30; }
  ok(Math.abs(m) < 0.01, `평평한 면은 노이즈가 있어도 거의 그대로: 평균 ${pc(m)}%p`);
  const H = grid(0.5, L), b = accsOf(H, () => 1, 0.1, rng(3)); ok(symStats(H, b, { targetLen: 0.8, smooth: 'tri3', fineCell: 0.5 }).lowUlen === undefined, '같은 칸(저화질 설정)이면 바꾸지 않음');
  ok(fineGain(1.5, 0.5, 'tri3', 1 / 6) > 1.5 && Math.abs(fineGain(1.5, 0.5, 'tri3', 1 / 200) - 1) < 0.01 && fineGain(1.5, 0.5, 'tri3', 1 / 3) <= 4, '되돌리는 크기 = 촘촘한 무늬만 크고 한도 4배');
  const { readFileSync } = await import('node:fs'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8'), io = app.slice(app.indexOf('async ringPsf(d)'), app.indexOf('async verify(d,'));
  ok(/fineCell/.test(app) && (io.match(/tallyStats\(/g) ?? []).length === 1, '앱의 후보 평가가 모두 환산 판정을 씀(PSF 모양 재기만 예외)'); }
{ // 안내하지 않는 경우
  const { G, a, O, st } = run(ring, 1.5);
  ok(fineLength(G, a, O, { ...st, preview: true }) === null && fineLength(G, a, O, { ...st, relNoise: 0.06 }) === null && fineLength(G, a.slice(0, 2), O, st) === null && fineLength(G, a, O, null) === null, 'Quick · 노이즈 큼 · 묶음 부족 · 결과 없음 = 안내 없음');
  ok(run(ring, 1.5, { target: 0.95 }).h === null, '이미 뚜렷한 미달이면 안내 없음');
  const g2 = { ...G, valid: Uint8Array.from(G.valid, (v, k) => (Math.floor(k / G.nw) === 40 ? 0 : v)) }; ok(fineLength(g2, a, O, st) === null, '판정하는 줄이 중간에 끊긴 면 = 안내 없음(간격을 잴 수 없음)');
}
{ // 화면 글
  const st = { Ulen: 0.857, seLen: 0.01, Uwid: 0.9, seWid: 0.01, relNoise: 0.01, lenFine: { U: 0.79, drop: 0.067, se: 0.01 } }, h = fineLengthHint(st, 0.8);
  ok(h.text === '⚠ 고화질 확인' && /길이 균일도가 약 79%/.test(h.tip) && /미달이 될 수 있음/.test(h.tip) && !/미달/.test(fineLengthHint(st, 0.7).tip), h.tip);
  ok(fineLengthHint({ ...st, lenFine: null }, 0.8) === null && fineLengthHint({ ...st, preview: true }, 0.8) === null, '해당 없음 · Quick = 표시 없음');
  ok(!/m3-wfine/.test(uniTagHtml('길이', st, 0.8, false)), '작은 그래프에서 상단 길이 경고 중복 방지');
  const l = uniTagHtml('길이', st, 0.8); ok(/m3-uni ok/.test(l) && /85\.7%/.test(l) && /m3-wfine/.test(l) && !/m3-wfine/.test(uniTagHtml('폭', st, 0.8)), '길이 1D 제목 옆에만 · 판정 값·색 그대로');
}
done();
