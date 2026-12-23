// 밝기(휘도·효율)는 선택 항목(2026-12-20 사용자) — 기본 화면은 균일도만, [밝기도 확인] 을 켰을 때만 휘도·효율: node test/m3-lum-option.mjs
import { readFileSync } from 'node:fs';
import { migrateMech3d, setLumOn } from '../src/engine/mech3d/defs.js';
import { physicsKey } from '../src/ui/m3/store.js';
import { caseFp } from '../src/ui/m3/shape-cases.js';
import { lumCard } from '../src/ui/m3/results-panel.js';
import * as AP from '../src/ui/m3/autodesign-panel.js';
import { guideOf } from '../src/ui/m3/guide.js';
import { renderObserveProps } from '../src/ui/mech3d-light-panel.js';
import { ok, done } from './mech3d-util.mjs';

const mk = (f = {}, o = {}) => migrateMech3d({ parts: [], light: { kind: 'none', spec: { fluxLm: 0, lumUnit: 'lm', beam: 120, ...f } }, observe: { faces: [], targetLen: 0.8, targetWid: 0.8, targetNoise: 0.02, noiseRev: 2, cone: 30, ...o } });
// 켜짐 여부 — 새 프로젝트·밝기 값이 없는 파일 = 꺼짐, 광속이나 휘도 목표가 저장된 파일 = 켜짐, 저장한 선택은 그대로
ok(mk().observe.targetLumOn === false && mk({ fluxLm: 5 }).observe.targetLumOn === true && mk({}, { targetLum: 300 }).observe.targetLumOn === true, '기본 꺼짐 · 광속이나 휘도 목표가 있던 파일은 켜짐');
ok(mk({ fluxLm: 5 }, { targetLumOn: false }).observe.targetLumOn === false, '직접 끈 선택은 다시 열어도 그대로');
{ const M = mk({ fluxLm: 5 }, { targetLum: 300 }), k = physicsKey(M), f = caseFp(M, 0);
  const { targetLumOn, targetLumKeep, ...o } = M.observe; ok(physicsKey({ ...M, observe: o }) === k, '저장된 결과의 설계 지문은 그대로(예전 파일 결과가 지워지지 않음)');
  setLumOn(M, false); ok(M.observe.targetLum === null && M.light.spec.fluxLm === 5, '끄면 휘도 목표를 최적화·판정에 쓰지 않음(광속 입력은 보관)');
  ok(caseFp(M, 0) === f, '켜고 꺼도 형상 후보 표는 유효');
  setLumOn(M, true); ok(M.observe.targetLum === 300 && M.observe.targetLumOn === true, '다시 켜면 목표가 돌아옴'); }
{ // 가정 휘도 없음
  const a = lumCard({ profile: Float64Array.from([1, 0.5]) }, { eff: 0.2, lum: null, effLum: 0.1, area: 1000, nLeds: 10 }, 500);
  ok(a.value === '광속 입력' && a.pass === null && a.assumed && !/≈|cd/.test(a.value + a.sub), `광속이 없으면 숫자 대신 입력 안내 (${a.value})`); }
{ // ③ 목표 설정 칸
  const el = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null }), html = (M) => { const e = el(); renderObserveProps(e, M, {}, {}); return e.innerHTML; };
  const off = html(mk()), on = html(mk({ fluxLm: 5 }, { targetLum: 300 }));
  ok(/data-lp-lumon(?! checked)/.test(off) && !/data-lp-tgt="targetLum"|data-lp-spec="fluxLm"/.test(off), '꺼짐 = 체크 한 줄만');
  ok(/data-lp-lumon checked/.test(on) && /data-lp-tgt="targetLum"/.test(on) && /data-lp-spec="fluxLm"/.test(on), '켜짐 = LED 밝기 · 휘도 목표'); }
{ // 최적화 화면 — 효율·휘도는 모두 lum-only(꺼지면 안 보임), 어두워짐 알림은 꺼져 있어도 한 줄
  const strip = (h) => { let s = h, p; do { p = s; s = s.replace(/<(span|td|th|div|details)([^>]*class="[^"]*(?:lum-only|om-ue)[^"]*"[^>]*)>(?:(?!<\1[ >])[\s\S])*?<\/\1>/g, ''); } while (s !== p); return s.replace(/<[^>]*>/g, ' '); };
  const r = { feasible: true, cur: { Ulen: 0.5, Uwid: 0.9, milky: 2, eff: 0.4, lum: 100, count: 10 }, best: { Ulen: 0.82, Uwid: 0.9, milky: 3, eff: 0.3, lum: 70, count: 10 }, targets: { len: 0.8, wid: 0.8 } };
  const h = AP.resultViewHtml(r), t = strip(h);
  ok(/<details class="rs-bright lum-only"[^>]*><summary>밝기 비교<\/summary>평균 휘도/.test(h) &&
    !/<details class="rs-bright lum-only"[^>]* open/.test(h), '평균 휘도 비교는 처음에 접혀 있음');
  ok(/효율/.test(h) && !/효율|휘도|cd\/m²|관측 광량/.test(t) && !/밝기 (예상|미확인)/.test(t), '결과 화면: 꺼지면 효율·휘도 글 없음');
  ok(/class="rs-note warn lum-off"[^>]*>⚠ 이전보다 빛 약 25% 줄어듦</.test(h), '어두워짐 한 줄(쉬운 말)');
  ok(!/lum-off/.test(AP.resultViewHtml({ ...r, best: { ...r.best, eff: 0.39 } })), '효율 2%p 미만 감소 = 알림 없음(예전 기준)');
  ok(!/lum-off/.test(AP.resultViewHtml({ ...r, best: { ...r.best, count: 20 } })), 'LED 가 늘어 전체 빛이 줄지 않으면 알림 없음');
  const D = await import('../src/ui/m3/opt-dash.js'), hh = D.histTableHtml([{ label: 'A', Ulen: 0.8, Uwid: 0.8, eff: 0.3 }], 0.8, 0.8, false, { pick: 'ad' });
  ok(/30\.0%/.test(hh) && !/효율|30\.0%/.test(strip(hh)) && /<col class="lum-only"/.test(hh), '지난 후보 표: 효율 칸');
  ok(!/효율/.test(AP.peekText({ cap: 5, best: { milky: 7, Ulen: 0.8, Uwid: 0.7, eff: 0.3 } }, false)), '참고 문구도'); }
{ const M = { parts: [{}], light: { kind: 'step', step: { emitters: [{}] }, spec: { fluxLm: 0 } }, observe: { faces: [{}], targetLen: 0.8, targetWid: 0.8, targetLum: null, targetLumOn: false } };
  const g = (on) => guideOf({ M: { ...M, observe: { ...M.observe, targetLumOn: on } }, S: { line: {} }, calc: { state: 'done', stats: { Ulen: 0.9, Uwid: 0.9, seLen: 0.001, seWid: 0.001, relNoise: 0.01 } }, ad: {}, flux: false, checksBad: false });
  ok(/저장/.test(g(false).next) && /광속/.test(g(true).next), `꺼져 있으면 광속 입력을 권하지 않음 (${g(false).next})`); }
{ const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  ok(/html:not\(\[data-lum="on"\]\) :is\(\.lum-only, \.om-ue, \.m3-sum-c\) \{ display: none !important; \}/.test(css) && /html\[data-lum="on"\] \.lum-off \{ display: none !important; \}/.test(css), '표시 규칙'); }
done();
