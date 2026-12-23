// 2026-12-16 기구설계자 검토 §3·§4 — 바꿀 범위 고르기 · 탐색 예상/정밀 검증 구분 · 항목별 판정 · 후보 수 기준 · 같은 밝기 눈금 · 안내 문구: node test/m3-review-ux.mjs
import { readFileSync } from 'node:fs';
import * as AP from '../src/ui/m3/autodesign-panel.js';
import { seqCounts } from '../src/ui/m3/opt-dash.js';
import { guideOf } from '../src/ui/m3/guide.js';
import { stepState, matMissing } from '../src/ui/m3/command-bar.js';
import { bothUniformitiesMet } from '../src/ui/m3/progressive.js';
import { nextAction, overallVerdict } from '../src/ui/m3/results-panel.js';
import { ok, done } from './mech3d-util.mjs';
const avail = { milky: { ok: true }, leds: { ok: true }, shape: { ok: true, parts: [1] }, housing: { ok: false }, height: { ok: false } };

{ // 바꿀 범위 — 단추 하나로 체크 상자를 맞춤(고르기 전에는 지금 선택 그대로)
  const P = AP.scopePresets(avail, { milky: true });
  ok(P.map((p) => p.label).join('|') === 'LED 위치·개수 → Milky|LED 위치·개수 → Milky → 형상|Milky만|Milky → 형상' && P[2].on && !P[1].on && !P.some((p) => p.rec), '선택 범위와 실제 실행 순서만 표시');
  ok(JSON.stringify(P[1].sel) === '{"milky":true,"shape":true,"position":true}', '범위 → 체크할 항목');
  ok(AP.scopePresets(avail, { shape: true }).every((p) => !p.on), '직접 고른 조합이면 아무 단추도 켜지지 않음');
  const Q = AP.scopePresets({ ...avail, shape: { ok: false } }, { milky: true });
  ok(Q.map((p) => p.k).join() === 'all,milky' && Q[0].label === 'LED 위치·개수 → Milky' && Q[1].on, '형상 변경 불가 도면');
  const h = AP.autoCardHtml({ avail, sel: { milky: true }, running: null });
  ok((h.match(/data-ad="scope"/g) ?? []).length === 4 && /aria-pressed="true"[^>]*>Milky만/.test(h) && !/추천/.test(h), '설정 화면에 범위 단추');
  ok(!AP.autoCardHtml({ avail, sel: { milky: true }, running: {} }).includes('scope'), '실행 중에는 없음');
}
{ // 후보 수 = 한 기준: 탐색에서 실제로 계산한 것. 실패·어림값·정밀 검증은 따로
  const c = seqCounts([{ ok: true, Ulen: 1 }, { ok: true, est: true }, { ok: false }, { ok: true, vf: true }, { ok: true }]);
  ok(c.n === 2 && c.failed === 1 && c.est === 1 && c.verified === 1, `후보 수: ${JSON.stringify(c)}`);
  const od = readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8');
  ok((od.match(/seqCounts\(S\.seq/g) ?? []).length === 2, '진행 창과 결과 창이 같은 함수를 씀');
  ok(AP.runText({ n: 101, sec: 317, exp: { Ulen: 0.876, Uwid: 0.985 } }) === '탐색 후보 101개 · 정밀 검증 ✓ · 5분', AP.runText({ n: 101, sec: 317 }));
}
{
  const { matchingParts } = await import('../src/ui/m3/feature-tree.js');
  const p = { name: 'Cap:1', material: { kind:'opaque' } };
  const find = mode => matchingParts({ parts: [p, {...p,name:'Cap:2',matAuto:true}, {...p,role:'light'}, {...p,role:'pcb'}] }, {node:'part:0'}, mode).join();
  ok(find('unset') === 'part:0' && find('auto') === 'part:1' && find('same') === 'part:0,part:1', '미지정 · 자동 · 같은 이름 선택과 광원 제외');
}
const base = { feasible: true, targets: { len: 0.8, wid: 0.8, judge: { all: 'ok' } }, stages: { shape: true, milky: true }, review: { items: [{ k: 'shape', t: '형상', v: '후보 18개' }], off: [] }, run: { n: 101, sec: 317, exp: { Ulen: 0.876, Uwid: 0.985 } },
  cur: { count: 4, milky: 2, eff: 0.065, Ulen: 0.55, Uwid: 0.96, thumb: { w: 2, h: 1, v: [1, 0.5] } }, best: { count: 4, milky: 2.75, eff: 0.086, Ulen: 0.823, Uwid: 0.962, thumb: { w: 2, h: 1, v: [1, 0.9] }, shape: { part: 1, dt: 0, h: 0, e: -2, c: 0 } } };
{ // 탐색 예상값과 최종 검증값 · 목표 여유
  const h = AP.resultViewHtml(base);
  ok(/예상 ≈87\.6\/98\.5%/.test(h) && /정밀 검증 82\.3\/96\.2%/.test(h), '검토 흐름 끝 = 예상 → 정밀 검증');
  ok(/여유 길이 \+2\.3%p · 폭 \+16\.2%p/.test(h), '통과 = 목표 여유');
  ok(!/여유/.test(AP.resultViewHtml({ ...base, feasible: false, best: { ...base.best, Ulen: 0.72 } })), '미달이면 여유 없음(부족량만)');
}
{
  const next = AP.nextTryText({ ...base, endFed: true, feasible: false, stages: { milky: true } });
  ok(next.includes('형상') && !next.includes('위치'), '끝 입광에서는 위치 재배치 권유 제외');
}
{ // 항목별 판정 — 균일도 · 밝기 · 소재 · 기구
  const ck = (o) => Object.fromEntries(AP.resultChecks({ ...base, ...o }).map((x) => [x.k, `${x.cls}:${x.text}`]));
  let c = ck({}); ok(c.uni === 'ok:균일도 통과' && /^todo:밝기 미확인/.test(c.lum) && !c.mat && c.mech === 'todo:LED 몸체 미검사', JSON.stringify(c));
  const known = { best: { ...base.best, lum: 216 }, cur: { ...base.cur, lum: 174 } };
  c = ck({ ...known, targetLum: 200, matPending: 3, clash: 2 });
  ok(/^ok:밝기 예상 216 cd/.test(c.lum) && c.mat === 'todo:소재 확인 필요 3개 — 가정값으로 계산한 결과' && c.mech === 'bad:LED 간섭 2건', JSON.stringify(c));
  ok(/^bad:밝기 예상/.test(ck({ ...known, targetLum: 220 }).lum) && /^:밝기 예상/.test(ck(known).lum), '목표 휘도 미달 · 목표 없음');
  ok(AP.brightText(known.cur, known.best) === '평균 휘도 ×1.24' && /^todo:밝기 미확인/.test(ck({lum0:174}).lum), '관측 광량으로 휘도를 대체하지 않음');
  ok(ck({inspection:{ state:'checked', existing:[] }}).mech === 'ok:LED 신규 간섭 없음' && ck({inspection:{ state:'failed' }, clash:1}).mech === 'bad:간섭 검사 실패', '검사 성공과 실패 구분');
  ok(ck({ targets: { ...base.targets, judge: { all: 'near' } } }).uni === 'near:균일도 목표 근처', '위 판정이 목표 근처면 여기도 근처');
  ok(/class="rs-ck"/.test(AP.resultViewHtml(base)), '결과 화면에 항목별 판정 줄');
}
{ // 결과 확인과 적용 후 모두 설계별로 분포와 단면을 묶는다.
  for (const html of [AP.resultViewHtml(base), AP.resultViewHtml(null, { applied: base })]) {
    const sides = [...html.matchAll(/<section class="rs-side" data-side="(before|after)"([^]*?)<\/section>/g)];
    ok(sides.map(m => m[1]).join() === 'before,after' && sides.every(m => /class="rs-map"[^]*class="rs-bav"[^]*class="rs-sec"/.test(m[2]))
      && sides[0][2].includes('Milky 2.00') && sides[1][2].includes('Milky 2.75'), '이전·이후 각 열에 해당 설계의 2D 분포, 균일도, 단면 표시');
  }
}
{ // 빛 분포 이전/이후 = 같은 밝기 눈금(밝기 비로 맞춤)
  const [a, b] = AP.sameScaleThumbs(base.cur, base.best), m = (t) => t.v.reduce((x, y) => x + y, 0);
  ok(Math.abs(m(b) / m(a) - 0.086 / 0.065) < 0.01 && Math.max(...a.v, ...b.v) === 1, `평균 밝기 비 = 효율 비 (${(m(b) / m(a)).toFixed(3)})`);
  const [p, q] = AP.sameScaleThumbs({ thumb: base.cur.thumb }, base.best); ok(p === base.cur.thumb && q === base.best.thumb, '밝기를 모르면 각자 눈금 그대로');
  ok(/같은 밝기 눈금/.test(AP.resultViewHtml(base)) && !/같은 밝기 눈금/.test(AP.resultViewHtml({ ...base, cur: { ...base.cur, eff: NaN } })), '눈금 기준을 적음');
}
{ // 적용 직전 부품 영향에 형상 치수도
  const t = AP.partImpactText(base.cur, base.best); ok(/형상 .*2\.00/.test(t) && /Milky 2\.00 → 2\.75/.test(t), `부품 영향: ${t}`);
  ok(!/형상/.test(AP.partImpactText({ ...base.cur, shape: { dt: 0, h: 0, e: -2, c: 0 } }, base.best)), '이미 적용된 같은 형상이면 안 적음');
}
{ // 하단 안내 — 통과는 균일도 기준임을 밝히고 휘도 목표 미달이면 저장을 권하지 않음
  const M = { parts: [{}], light: { kind: 'step', step: { emitters: [{}] }, spec: { fluxLm: 5 } }, observe: { faces: [{}], targetLen: 0.8, targetWid: 0.8, targetLum: 1000 } };
  const g = (lum, o = {}) => guideOf({ M: { ...M, ...o }, S: { line: {} }, calc: { state: 'done', stats: { Ulen: 0.9, Uwid: 0.9, relNoise: 0.01 }, photometry: { lum } }, ad: {}, flux: true });
  ok(/균일도 목표 통과/.test(g(1200).now) && /저장/.test(g(1200).next), `휘도도 통과: ${g(1200).now}`);
  ok(g(800).cls === 'near' && /밝기 목표 미달/.test(g(800).now) && !/저장/.test(g(800).next), `휘도 미달: ${g(800).now} › ${g(800).next}`);
  ok(/저장/.test(g(800, { observe: { ...M.observe, targetLum: null } }).next), '휘도 목표가 없으면 그대로');
}
{ // 기본 목표와 바꾼 목표 구분 · 계산 중에는 '최적화로 개선' 을 누르게 하지 않음
  const T = (a, b) => stepState({ light: { kind: 'none' }, observe: { targetLen: a, targetWid: b } });
  ok(T(0.8, 0.8).tgt === '80% / 80% (기본값)' && T(0.85, 0.8).tgt === '85% / 80%', T(0.8, 0.8).tgt);
  ok(nextAction('bad', null, true) === null && nextAction('bad', 0.5, true)?.k === 'opt' && nextAction('bad')?.k === 'opt', '계산 중 = 단추 없음(최적화 진행률은 그대로)');
}
{ // 시작 화면
  const ix = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), st = ix.slice(ix.indexOf('id="m3-start"'), ix.indexOf('id="mech3d-wrap"'));
  ok(['기구 도면으로 시작', '저장한 설계 이어하기', '예제로 연습하기', '빈 화면에서 시작'].every((t) => st.includes(t)) && /id="file-mech3d-start" accept="\.stp,\.step"/.test(st) && /id="file-project-start" accept="\.uds,\.json"/.test(st) && st.includes('id="btn-blank-project"'), '시작 화면 = 목적별 선택(빈 화면도 남김)');
}
{
  const {sectionPair}=await import('../src/engine/mech3d/shape-opt.js');
  const slab = t => ({
    positions:new Float32Array([-2,-2,0,2,-2,0,2,2,0,-2,2,0,-2,-2,-1,2,-2,-1,2,2,-t,-2,2,-t]),
    triangles:new Uint32Array([0,1,2,0,2,3,4,6,5,4,7,6])
  });
  const section=sectionPair(slab(1),slab(3),{length:3,width:4,frame:{d:[0,0,1]},fromSW:(s,w)=>[0,w],to3D:(x,y)=>[x,y,0]},true);
  const html=AP.resultViewHtml({...base,section});
  ok(html.includes('두께 1.00 mm') && html.includes('최대 3.00 mm') && html.includes('점선은 이전') &&
    !html.includes('기구 단면 개념도'),'실제 삼각형 교차로 이전·이후 단면 및 두께 표시');
}
{
  const obs = { targetLen:.8, targetWid:.85 };
  const s = { Ulen:.801, Uwid:.91, seLen:.01, seWid:.01, win:[0,10], relNoise:.01 };
  const met = (change, state='done') => bothUniformitiesMet({...s,...change},obs,state);
  ok(met({}) && met({Ulen:.8,Uwid:.85}) && overallVerdict(s,obs).cls==='near', '두 수치 목표 이상이면 상단 파랑 통일 · 근처 판정 보존');
  ok(!met({Ulen:.799}) && !met({Uwid:.849}) && !met({win:null}) && !met({preview:true}) && !met({relNoise:.06}) && !met({},'running'), '미달·미리보기·판정 보류는 색 통일 제외');
}
{ // 소재 용어(2026-12-18 사용자: 자동·임시 소재는 무엇을 해야 하는지 안 보임) — 할 일 = 소재 확인 필요 · 넣어 둔 값 = 가정값
  const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\/\/.*$/gm, ''), all = ['../src/main.js', '../index.html', '../src/ui/m3/app.js', '../src/ui/m3/autodesign-panel.js', '../src/ui/m3/bulk-properties.js', '../src/ui/m3/cad-change.js'].map(rd).join('\n');
  ok(!/자동 ?소재|임시 ?소재/.test(all) && /소재 확인 필요/.test(all) && /이 소재가 맞음/.test(all) && /소재 바꾸기/.test(all), '자동·임시 소재라는 말 없음 · 할 일과 단추가 보임');
}
{ // 소재 빠진 부품 = ④ 칸 주황 표시(2026-12-21 사용자) — 미지정(불투명으로 계산) + 확인 필요(가정값), LED·PCB 제외
  const P = (o) => ({ name: 'p', role: 'part', material: { kind: 'opaque' }, ...o });
  const M = { parts: [P({}), P({ matAuto: true, material: { kind: 'milky' } }), P({ reflMaterial: 'w' }), P({ role: 'pcb' }), P({ role: 'light' }), P({ material: { kind: 'clear' } })] };
  const r = matMissing(M);
  ok(r.n === 2 && r.unset === 1 && r.auto === 1 && r.tab === 'unset', '미지정 1 + 확인 필요 1 = 2, 열 탭 = 미지정 먼저');
  ok(matMissing({ parts: [P({ reflMaterial: 'w' })] }).n === 0 && matMissing(null).n === 0, '모두 지정 = 0(표시 없음)');
  ok(matMissing({ parts: [P({ matAuto: true, material: { kind: 'milky' } })] }).tab === 'auto', '확인 필요만 있으면 그 탭');
  const cb = readFileSync(new URL('../src/ui/m3/command-bar.js', import.meta.url), 'utf8');
  ok(/data-c="sim"[^`]*data-matw[^`]*<\/button>/.test(cb) && /stopPropagation\(\);\s*h\.onMaterials/.test(cb), '④ 칸 안의 표시를 누르면 소재 목록 열기(④ 창 열기는 안 함)');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  ok(/\.m3-matw\s*\{[^}]*background:\s*#ff8c00/.test(css), '표시 = 주황');
}
{
  const {matchSurface} = await import('../src/engine/mech3d/materials.js');
  const {bulkPlan} = await import('../src/ui/m3/bulk-properties.js');
  const old = {material:{kind:'clear', resin:'PC'}, finish:{kind:'black', R:.06}, coating:'old', faceFinish:{3:{kind:'metal', R:.7}}};
  const reset = matchSurface(old);
  ok(reset.finish.kind==='gloss' && !reset.coating && reset.faceFinish[3].R===.7 && old.finish.kind==='black', '투명 소재 재선택 · 기본 표면 복원과 개별 면 보존');
  const black = {id:'abs-black',kind:'black',R:.06,max:.05};
  const refl = matchSurface({...old,material:{kind:'opaque'}},black);
  ok(refl.finish.R===.05 && refl.reflMaterial===black.id && !refl.coating, '반사 소재 표면과 허용 상한 연동');
  const plan = bulkPlan([old,old], {material:'clear:PC', finish:'whiteDiffuse', percent:72}, p=>matchSurface(p), []);
  ok(plan.next.every(p=>p.finish.kind==='whiteDiffuse' && p.finish.R===.72), '일괄 적용에서 직접 지정한 표면 우선');
  const panel = AP.tileConfigHtml('position',{avail,sel:{leds:true}});
  ok(panel.opt.includes('data-ad="lockRotation" checked') && panel.opt.includes('LED 최소'), '기본 회전 고정 및 최소 LED 추천');
}
done();
