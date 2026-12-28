// CAD UI 순수 도우미(DOM 없이): node test/m3-ui-pure.mjs
import { treeNodes as treeNodes0, partBadge, renderFeatureTree as renderFeatureTree0, treeHtml as treeHtml0, toggleVisibility, esc as escT } from '../src/ui/m3/feature-tree.js';
// 예전 시험은 광원이 펼쳐진 상태를 봄 — 2026-11-12 부터 광원은 처음 접힘이라 시험에서는 펼친 상태로 둠(접힘 시험은 맨 아래 '구성 트리')
const lightOpen = (S = {}) => ({ ...S, fold: { light: false, ...(S.fold ?? {}) } });
const treeNodes = (M, S, ...r) => treeNodes0(M, lightOpen(S), ...r), treeHtml = (M, S, ...r) => treeHtml0(M, lightOpen(S), ...r);
const renderFeatureTree = (el, M, S, ...r) => renderFeatureTree0(el, M, lightOpen(S), ...r);
import { judgeText, renderLumValue, lumCard, needText, fmtU, buildLut, NO_DATA_RGB, DEFAULT_GUIDE, smoothMap } from '../src/ui/m3/results-panel.js';
import { checkLabels, statusWord, statusIcon, checkAria, isActivateKey, esc as escS } from '../src/ui/m3/status-bar.js';
import { ramp, NO_DATA } from '../src/ui/m3/colormap.js';
import { defaultLight, defaultObserve, defaultChecks } from '../src/engine/mech3d/defs.js';
import { defaultPart, setPartMaterial, setPartMaterialParam } from '../src/engine/mech3d/materials.js';
import { setPartTab, meshInfo, partHeaderText, reflAddFormHtml, renderPartProps, materialPickHtml, ledDistHtml, partTitleText, xfSummaryText, sectionOpen, resetSections } from '../src/ui/mech3d-panel.js';
import { DEFAULT_FINISH_CATALOG, finishCandidatesFor, catalogOf } from '../src/engine/mech3d/housing-led.js';
import { reflDbHtml } from '../src/ui/mech3d-light-panel.js';
import { stepLayoutRowHtml, clampVirtual, virtCountMax, ledRowsHtml, defaultRowGap } from '../src/ui/mech3d-light-panel.js';
import { rowGapOptions, rowGapsFit, rowGapNeeds } from '../src/engine/mech3d/placement.js';
import { ok, done } from './mech3d-util.mjs';
import { stageAvailability, autoCardHtml, tileConfigHtml, compareHtml, clampCap, overallFrac, etaText, profileSvg, shapeText, screenSummary, reusableCurrent, defaultHousingPart, finishText, applyDz, applyFinish, capDefault, nextFinish } from '../src/ui/m3/autodesign-panel.js';

const M = {
  name: 't', contacts: [{ a: 0, b: 1, mode: 'contact' }], checks: defaultChecks(),
  parts: [setPartMaterialParam(setPartMaterial(defaultPart(0, '커버', 1), 'milky'), 'milky', 3), setPartMaterial(defaultPart(1, '하우징', 1), 'opaque')],
  light: { ...defaultLight(), kind: 'manual' }, observe: { ...defaultObserve(), faces: [{ part: 0, face: 1 }] },
};
// 기구 최적화 왼쪽 칸 + 가운데 타일(항목 스위치·설정)을 합친 HTML — 카드 시험용
const card = (o) => autoCardHtml(o) + ['milky', 'leds', 'shape', 'housing', 'height'].map((k) => tileConfigHtml(k, o).html).join('');
{ const N = treeNodes(M, { node: 'part:0', line: { kind: 'line', closed: false, length: 116, width: 16 } });
  ok(N.map((n) => n.id).join() === 'obs,parts,part:0,part:1,light,leds', `트리 노드(관측면 맨 위): ${N.map((n) => n.id).join()}`);
  const obsN = N.shift();
  ok(N[1].badge === 'Milky 3.00' && N[1].sel && N[1].child && N[2].badge.startsWith('불투명') && N[3].badge === '직접 배치' && N[4].label === 'LED ×10' && N[4].badge === '균등'
    && obsN.badge === '116×16 mm', `배지: ${N.map((n) => n.badge).join(' | ')}`); }
{ // 2026-12-22 사용자: 가장자리 제외 뒤 판정 크기 — 관측면 줄 툴팁에도
  const t = treeNodes({ ...M, observe: { ...M.observe, edgeExcl: 3 } }, { node: null, line: { kind: 'line', closed: false, length: 116, width: 16 } })[0].tip ?? '';
  ok(/판정 110×10 mm/.test(t) && /116×16 mm/.test(t), `관측면 툴팁에 판정 크기: ${t}`); }
{ const N = treeNodes({ ...M, light: defaultLight() }, { node: null, line: null });
  ok(!N.some((n) => n.id === 'leds') && /인식 중$/.test(N.find((n) => n.id === 'obs').badge) && N.find((n) => n.id === 'light').badge === '지정 안 함', '광원 없음 → LED 노드 없음, 라인 인식 중');
  const N2 = treeNodes({ ...M, observe: defaultObserve() }, { node: null, line: null });
  ok(N2.find((n) => n.id === 'obs').badge === '미지정 — 클릭', '관측면 없음 → 미지정'); }
{ // 저장된 LED STEP 을 다시 읽는 중(2026-11-30 점검: 예제 불러올 때 'LED 0개'·'광원을 지정하세요'가 잠깐 뜸) — 불러오는 중으로
  const ML = { ...M, light: { ...defaultLight(), kind: 'step', step: { name: 'led.stp', ref: { part: 0 }, leds: [], excluded: [], pcb: -1, emitters: [] } } };
  const b = (S) => treeNodes(ML, { node: null, line: null, ...S }).find((n) => n.id === 'light').badge;
  ok(b({ ledLoading: true }) === 'LED 불러오는 중…' && b({}) !== 'LED 불러오는 중…', `LED STEP 읽는 중 배지: ${b({ ledLoading: true })}`); }
ok(partBadge(setPartMaterial(defaultPart(0, 'p', 1), 'clear')).startsWith('투명 '), '투명 부품 배지 = 투명 + 투과율');
{ const N = treeNodes({ ...M, light: { ...defaultLight(), kind: 'manual', manual: { ...defaultLight().manual, pitch: 11.6000001 } } }, { node: null, line: { kind: 'zigzag', closed: false, length: 99.6, width: 7.4 } });
  ok(N.find((n) => n.id === 'leds').badge === '피치 11.6' && N.find((n) => n.id === 'obs').badge === '100×7 mm', `피치 반올림 · 모르는 라인 종류: ${N.find((n) => n.id === 'leds').badge} / ${N.find((n) => n.id === 'obs').badge}`); }
{ const el = { innerHTML: '', addEventListener() {}, contains: () => false, ownerDocument: null, querySelectorAll: () => [] };
  const P = { ...M, parts: [{ ...M.parts[0], name: `<img src=x onerror="a()">&'` }] };
  renderFeatureTree(el, P, { node: null, line: null }, { onNode() {} });
  ok(!el.innerHTML.includes('<img') && el.innerHTML.includes('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;'), '부품 이름 escape');
  ok(escT(`<>"'&`) === '&lt;&gt;&quot;&#39;&amp;' && escS(`<>"'&`) === '&lt;&gt;&quot;&#39;&amp;', 'esc: 특수문자 5종 모두'); }
{ const h = treeHtml(M, { node: 'part:0', line: null });
  ok(/role="button" tabindex="0" aria-current="true" data-node="part:0"/.test(h) && (h.match(/aria-current/g) ?? []).length === 1 && (h.match(/role="button" tabindex="0"(?: aria-current="true")? data-node=/g) ?? []).length === treeNodes(M, { node: 'part:0', line: null }).length,
    '트리 노드: role=button · tabindex=0 · 선택 노드만 aria-current'); }
{ const N = treeNodes(M, { node: null, line: null, hidden: [1], hideLeds: false }).filter((n) => n.id !== 'obs');
  ok(N[0].eye === 'all' && N[1].eye === 'on' && N[2].eye === 'off' && N.find((n) => n.id === 'leds').eye === 'on', '눈 단추: 숨긴 부품 off · 머리 = 모두 보기 · 직접 배치 LED 도 있음');
  ok(treeNodes(M, { node: null, line: null, hidden: [] }).find((n) => n.id === 'parts').eye === undefined, '숨긴 것 없으면 머리 눈 단추 없음');
  const h = treeHtml(M, { node: null, line: null, hidden: [1] });
  ok(/data-eye="part:1"[^>]*aria-pressed="false"/.test(h) && /class="m3-node child d1  hid"/.test(h), '눈 단추 HTML · 숨긴 행 흐리게');
  const stp = { ...M, light: { ...defaultLight(), kind: 'step', step: { leds: [0, 1], excluded: [] } } };
  ok(treeNodes(stp, { node: null, line: null, hideLeds: true }).find((n) => n.id === 'leds').eye === 'off', 'LED STEP 노드 눈 단추');
  const T = toggleVisibility;
  ok(JSON.stringify(T('part:1', false, 3, [], false)) === '{"hidden":[1],"hideLeds":false}' && JSON.stringify(T('part:1', false, 3, [1], false)) === '{"hidden":[],"hideLeds":false}'
    && JSON.stringify(T('part:1', true, 3, [], false)) === '{"hidden":[0,2],"hideLeds":true}' && JSON.stringify(T('parts', false, 3, [0, 2], true)) === '{"hidden":[],"hideLeds":false,"hiddenLeds":[],"hidePcb":false}'
    && JSON.stringify(T('leds', false, 3, [2], false)) === '{"hidden":[2],"hideLeds":true}' && JSON.stringify(T('leds', true, 3, [], true)) === '{"hidden":[0,1,2],"hideLeds":false}', 'toggleVisibility: 끄기·켜기·이것만·모두 보기·LED'); }
{ const cls = []; const el = { listeners: {}, addEventListener(k, f) { this.listeners[k] = f; }, contains: () => true, ownerDocument: null, querySelectorAll: () => [], set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h; } };
  let eye = null, node = null;
  renderFeatureTree(el, M, { node: null, line: null }, { onNode: (id) => { node = id; }, onEye: (id, only) => { eye = [id, only]; } });
  const tgt = (ds) => ({ closest: (q) => (q === '[data-eye]' ? (ds.eye ? { dataset: ds } : null) : { dataset: ds }) });
  el.listeners.click({ target: tgt({ eye: 'part:0', node: 'part:0' }), shiftKey: true, stopPropagation() {} });
  ok(eye?.[0] === 'part:0' && eye[1] === true && node === null, '눈 단추 클릭 → onEye(Shift), 노드 선택 안 함'); }
ok(statusWord('ok') === '양호' && statusWord('warn') === '경고' && statusWord('bad') === '불량' && statusWord('na') === '미계산' && statusWord('?') === '미계산'
  && statusIcon('ok') === '✓' && statusIcon('warn') === '!' && statusIcon('bad') === '✕' && statusIcon('na') === '–' && checkAria({ text: '살두께 0.50 mm', st: 'warn' }) === '살두께 0.50 mm — 경고', '배지 상태 단어 · 기호');
ok(isActivateKey({ key: 'Enter' }) && isActivateKey({ key: ' ' }) && !isActivateKey({ key: 'a' }) && !isActivateKey({ key: 'Tab' }), '활성화 키 = Enter/Space');
{ const L = buildLut(), n = NO_DATA_RGB;
  ok(L instanceof Uint8Array && L.length === 768 && [0, 1, 2].every((k) => L[k] === Math.round(ramp(0)[k] * 255) && L[765 + k] === Math.round(ramp(1)[k] * 255) && L[384 + k] === Math.round(ramp(128 / 255)[k] * 255)), '256단계 색 표 = ramp');
  ok(n.every((v, k) => v === Math.round(NO_DATA[k] * 255)), '자료 없음 색 = colormap NO_DATA'); }
ok(typeof DEFAULT_GUIDE === 'string' && DEFAULT_GUIDE.length > 0, '기본 안내 문구');
ok(JSON.stringify(judgeText(0.85, 0.8)) === '{"cls":"ok","text":"목표 80% · 합격"}' && judgeText(0.7, 0.8).cls === 'bad' && judgeText(0.7, 0.8).text === '목표 80% · 미달 −10.0%p' && judgeText(NaN, 0.8).cls === '', '판정 문구(합격·미달·값 없음)');
{ const st = { profile: Float64Array.from([1, 0.5, NaN]) };
  const value = {}, sub = {};
  for (const [assumed, pass, cls] of [[true, null, 'assumed'], [false, true, 'ok'], [false, false, 'bad'], [true, null, 'assumed']]) {
    renderLumValue(value, sub, { value: '10 cd/m²', sub: cls, assumed, pass });
    ok(value.className.trim() === 'v ' + cls && sub.textContent === cls && !value.innerHTML.includes('미확인'), '휘도 표시 전환 ' + cls);
  }
  const rel = lumCard(st, { eff: 0.2, lum: null }, null), abs = lumCard(st, { eff: 0.2, lum: 1234.4 }, 1000), none = lumCard(st, { eff: 0.2, lum: 800 }, null);
  ok(rel.value === '75%' && rel.ratio === null && abs.value === '1234 cd/m²' && abs.pass === true && Math.abs(abs.ratio - 1.2344) < 1e-12 && none.pass === null && none.sub === '목표 없음',
    `평균 광량 카드: 상대 ${rel.value}, 절대 ${abs.value}(${abs.sub})`); }
{ const T = checkLabels({ interference: { status: 'bad', count: 2 }, reach: { status: 'ok', minReach: 0.92, minDist: 6.5 }, wall: { status: 'warn', min: 0.5 }, leak: { status: 'ok', ratio: 0.04 } });
  ok(T.map((t) => t.text).join(' | ') === 'LED–부품 간섭 2건 | 살두께 0.50 mm | 부품 간섭 –' && T.map((t) => t.st).join() === 'bad,warn,na', `점검 배지(조립·성형만): ${T.map((t) => t.text).join(' | ')}`);
  ok(checkLabels({}).every((t) => t.st === 'na' && t.text.endsWith('–')) && checkLabels({ interference: { status: 'ok', count: 0 } })[0].text === 'LED–부품 간섭 없음', '점검 전 → 회색 –'); }
// 반올림: 판정과 표시가 엇갈리지 않게(좋을수록 큰 값은 내림, 작을수록 좋은 값은 올림, 미달 폭은 최소 0.01)
ok(fmtU(0.7999) === '79.9%' && fmtU(0.92) === '92.0%' && fmtU(0.29) === '29.0%' && fmtU(1) === '100.0%' && fmtU(0.80009) === '80.0%' && fmtU(NaN) === '–'
  && judgeText(0.7999, 0.8).text === '목표 80% · 미달 −0.1%p', `U 표시 내림 · 미달 폭: ${fmtU(0.7999)} / ${judgeText(0.7999, 0.8).text}`);
{ const st = { profile: Float64Array.from([1, 0.5]) }, a = lumCard(st, { lum: 999.7 }, 1000), e = lumCard({ profile: Float64Array.from([NaN, NaN]) }, null, null);
  ok(a.value === '999 cd/m²' && a.pass === false && a.sub.endsWith('미달 −1') && e.value === '–', `광량 내림·빈 프로파일: ${a.value} ${a.sub} / ${e.value}`); }
// 필요 광속 표시(2026-11-11): 모자라지 않게 올림
ok(needText({ total: 19.41, perLed: 1.941 }) === '필요 광속 LED당 1.95 lm · 총 19.5 lm', `필요 광속 올림(LED당 먼저): ${needText({ total: 19.41, perLed: 1.941 })}`);
ok(needText({ total: 123.2, perLed: 0.5 }) === '필요 광속 LED당 0.50 lm · 총 124 lm' && needText(null) === '', '필요 광속 자릿수 · 없으면 빈칸');
{ const { needShort } = await import('../src/ui/m3/progressive.js'), { obsNeedHtml } = await import('../src/ui/mech3d-light-panel.js');
  const ph = { eff: 0.2, effLum: 0.02, area: 1000, nLeds: 10 };
  ok(needShort({ total: 14.9, perLed: 0.351 }) === 'LED당 0.36 lm 필요' && needShort(null) === '', `결과 카드용 짧은 글: ${needShort({ total: 14.9, perLed: 0.351 })}`);
  const h = obsNeedHtml({ targetLum: 1000 }, ph);
  ok(/필요 광속 LED당 [0-9.]+ lm · 총 [0-9.]+ lm/.test(h) && obsNeedHtml({ targetLum: null }, ph) === '' && /계산 뒤/.test(obsNeedHtml({ targetLum: 1000 }, null)), `목표 칸 아래 필요 광속: ${h}`); }
// LED 광속 옆 예상 휘도(2026-11-11) — 입력한 lm 으로 바로(계산 다시 안 함). 필요 광속과 같은 식의 정방향
{ const { ledLumHtml } = await import('../src/ui/mech3d-light-panel.js'), { lumFor, requiredFlux } = await import('../src/ui/m3/progressive.js');
  const ph = { eff: 0.2, effLum: 0.02, area: 1000, nLeds: 10 }, n = requiredFlux(ph, 1000);
  ok(Math.abs(lumFor(ph, n.perLed) - 1000) < 1e-6 && lumFor(ph, 0) === null && lumFor(null, 5) === null, `예상 휘도 = 필요 광속의 역 (${lumFor(ph, n.perLed)})`);
  const a = ledLumHtml({ fluxLm: 2 * n.perLed }, ph, 1000), b = ledLumHtml({ fluxLm: 0.5 * n.perLed }, ph, 1000);
  ok(/예상 휘도 <b>2000 cd\/m²<\/b>/.test(a) && /목표 1000/.test(a) && /class="ok"/.test(a) && /class="bad"/.test(b), `예상 휘도 · 목표 비교: ${a} / ${b}`);
  ok(/넣으면 휘도/.test(ledLumHtml({ fluxLm: 0 }, ph, 1000)) && !/가정/.test(ledLumHtml({ fluxLm: 0 }, ph, 1000)) && /비례/.test(ledLumHtml({ fluxLm: 0 }, ph, 1000)) && /계산 뒤/.test(ledLumHtml({ fluxLm: 3 }, null, null)) && !/목표/.test(ledLumHtml({ fluxLm: 3 }, ph, null)), '광속 0 = 입력 안내 · 계산 전 = 안내 · 목표 없으면 비교 없음'); }
{ const css = (await import('fs')).readFileSync('styles.css', 'utf8');
  ok(/\.m3-res \.m3-m \.s\.m3-need\s*\{[^}]*display:\s*block/.test(css), '넓은 화면에서도 결과 카드의 필요 광속 줄은 보임'); }
{ const { leakText } = await import('../src/ui/m3/status-bar.js');
  ok(checkLabels({ wall: { status: 'warn', min: 0.7996 } })[1].text === '살두께 0.79 mm' && leakText({ status: 'warn', ratio: 0.2004, worst: { part: 1, face: 5, ratio: 0.12 } }, ['케이스', '확산판']) === '새는 빛 21% · 주로 확산판 면 #5 12%'
    && leakText({ status: 'ok', ratio: 0.07, worst: { part: -1, face: -1, ratio: 0.07 } }) === '새는 빛 7% · 주로 틈으로 바로 7%' && leakText({ status: 'na' }) === '', '살두께 내림 · 새는 빛 문구(올림, 가장 많이 새는 면)'); }
ok(judgeText(0.8004, 0.8009).cls === 'ok' && judgeText(0.7999, 0.8).cls === 'bad' && judgeText(0.8, 0.8).cls === 'ok' && judgeText(0.855, 0.8567).text === '목표 85% · 합격', '판정 = 표시(내림)값 비교, 목표도 내림 표시');
{ const base = { parts: [{ material: { kind: 'milky' } }, { material: { kind: 'opaque' } }], light: { kind: 'manual' }, observe: { faces: [{ part: 0, face: 1 }] } };
  const a = stageAvailability(base, { non25: [0, 0.5] });
  ok(a.milky.ok && a.leds.ok && a.shape.ok && a.shape.parts.join() === '0', '가능: Milky 부품 있음 · 직접 배치 · 2.5D 부품만 ③ 대상');
  const b = stageAvailability({ ...base, light: { kind: 'step' }, parts: [{ material: { kind: 'clear' } }] }, { non25: [0.5] });
  ok(!b.milky.ok && /Milky 부품/.test(b.milky.why) && !b.leds.ok && /LED STEP/.test(b.leds.why) && /기준/.test(b.leds.why) && !b.shape.ok, '불가 이유: Milky 없음 · LED STEP 기준 LED 없음 · 2.5D 아님');
  const stepL = (emitters, excluded = []) => stageAvailability({ ...base, light: { kind: 'step', step: { leds: [1, 2], excluded, emitters } } }, { non25: [0, 0.5] }).leds;
  const s1 = stepL([{ part: 1 }, { part: 2 }]), s2 = stepL([{ part: 1, needsCheck: true }, { part: 2 }], [2]), s3 = stepL([{ part: 2 }], [1]);
  ok(s1.ok && s1.note === 'LED STEP — 기준 LED 를 복사해 개수·간격 조정' && !s2.ok && /기준/.test(s2.why) && s3.ok, 'LED STEP ②: 기준 발광점(확인 필요·제외 아님) 있으면 가능, 없으면 이유');
  ok(card({ avail: { ...a, leds: s1 }, sel: { leds: true }, running: null }).includes('기준 LED 를 복사해 개수·간격 조정'), '카드: LED STEP ② 안내 문구');
  const h = card({ avail: a, sel: { milky: true, leds: false, shape: false, shapePart: 0 }, running: null });
  ok(h.includes('data-ad="milky" checked') && !h.includes('data-ad="run"') && !h.includes('disabled data-ad="milky"'), '카드: 체크 상태(실행 단추는 창 오른쪽 위)');
  ok(autoCardHtml({ avail: a, sel: { milky: true }, running: null, canRevert: true }).includes('data-ad="revert"') && !h.includes('data-ad="revert"'), '카드: 적용 뒤에만 되돌리기');
  const c = compareHtml({ cur: { count: 5, pitch: 0, milky: 3, Ulen: 0.62, Uwid: 0.7, eff: 0.6 }, best: { count: 4, pitch: 0, milky: 3.5, Ulen: 0.81, Uwid: 0.72, eff: 0.55 }, feasible: true, reason: '', shape: null });
  ok(c.includes('LED') && c.includes('4') && c.includes('81.0%') && c.includes('data-ad="apply"') && c.includes('data-ad="cancel"'), '비교표: 현재 | 최적 · 적용·취소');
  const cs = compareHtml({ cur: { count: 10, pitch: 0, stepOrig: true, milky: 2, Ulen: 0.6, Uwid: 0.7, eff: 0.5 }, best: { count: 10, pitch: 0, stepOrig: true, milky: 3, Ulen: 0.8, Uwid: 0.7, eff: 0.4 }, feasible: true, reason: '', shape: null, stepLeds: 10 });
  ok((cs.match(/LED STEP 현재 10개/g) ?? []).length === 2 && !cs.includes('균등'), '비교표: LED STEP 원래 위치 유지 = 두 열 모두 LED STEP 현재 10개');
  const cv = compareHtml({ cur: { count: 10, pitch: 0, stepOrig: true, milky: 2, Ulen: 0.6, Uwid: 0.7, eff: 0.5 }, best: { count: 8, pitch: 14, stepOrig: false, milky: 2, Ulen: 0.8, Uwid: 0.7, eff: 0.5 }, feasible: true, reason: '', shape: null, stepLeds: 10 });
  const cg = compareHtml({ cur: { count: 6, pitch: 0, stepOrig: false, milky: 2, Ulen: 0.6, Uwid: 0.7, eff: 0.5 }, best: { count: 5, pitch: 0, stepOrig: false, milky: 2, Ulen: 0.8, Uwid: 0.7, eff: 0.5 }, feasible: true, reason: '', shape: null, stepLeds: 6 });
  ok(cv.includes('<td>LED STEP 현재 10개</td>') && cv.includes('8개 피치 14') && cg.includes('6개 균등') && cg.includes('5개 균등'), '비교표: LED STEP 원래 → 가상 개수·피치(0 = 균등)');
  const cu = compareHtml({ cur: { count: 5, pitch: 0, milky: 3, Ulen: 0.75, Uwid: 0.9, eff: 0.6 }, best: { count: 5, pitch: 0, milky: 3, Ulen: 0.75, Uwid: 0.9, eff: 0.6 }, feasible: false, reason: '현재안보다 나은 설계를 찾지 못함 — 현재안 유지', shape: null, unchanged: true });
  ok(cu.includes('현재안 유지') && !cu.includes('data-ad="apply"') && !/data-ad="apply"[^>]*disabled/.test(c), '비교표: 현재안 유지 → 사유 표시 · 적용 단추 없음'); }
{ // Milky 상한 기본: ① 만 = 9.9 · ② 함께 = max(현재, 5) · 카드 값도 같음
  const a = { milky: { ok: true }, leds: { ok: true }, shape: { ok: false } };
  ok(capDefault({ milky: true }, a, 3) === 10 && capDefault({ milky: true, leds: true }, a, 3) === 10 && capDefault({ milky: true, leds: true }, a, 6) === 10, 'Milky 상한 기본: 언제나 10(눈금 A — 50% 가림)');
  { // ③ 대상 추천(2026-11-05): 투명 부품 먼저(빛이 처음 맞는 부품 우선), 확산 부품을 고르면 안내
    const pm = (kind) => ({ material: { kind }, faceFinish: {} }), M3 = { parts: [pm('opaque'), pm('milky'), pm('clear'), pm('clear')], light: { kind: 'manual' }, observe: {} };
    const sh = (info) => stageAvailability(M3, { non25: [0, 0, 0, 0], ...info }).shape;
    ok(sh({ path: { shares: { 1: 0.9, 2: 0.5, 3: 0.7 } } }).parts.join() === '3,2,1', '투명 부품 먼저(비중 순), 확산은 뒤');
    ok(sh({ path: { shares: { 1: 0.9, 2: 0.5, 3: 0.7 } }, firstHit: 2 }).parts.join() === '2,3,1', '빛이 처음 맞는 투명 부품이 맨 앞');
    ok(sh({ path: { shares: { 1: 0.9, 2: 0.5, 3: 0.7 } }, firstHit: 1 }).parts.join() === '3,2,1', '처음 맞는 부품이 확산이어도 투명 먼저');
    const av = { milky: { ok: true }, shape: sh({ path: { shares: { 1: 0.9, 2: 0.5 } }, firstHit: 2 }) }, cfg = (part) => tileConfigHtml('shape', { avail: av, sel: { shape: true, shapePart: part }, names: ['a', '확산판', '도광판', 'd'], path: null }).opt ?? tileConfigHtml('shape', { avail: av, sel: { shape: true, shapePart: part }, names: ['a', '확산판', '도광판', 'd'] }).html;
    ok(/형상 효과가 작음/.test(cfg(1)) && /도광판/.test(cfg(1)) && !/형상 효과가 작음/.test(cfg(2)), '확산 부품을 고르면 투명 부품 추천');
    const noClear = stageAvailability({ ...M3, parts: [pm('opaque'), pm('milky')] }, { non25: [0, 0] }).shape;
    ok(noClear.ok && noClear.parts.join() === '1' && noClear.rec == null, '투명 부품이 없으면 확산 부품 그대로'); }
  { const { resultLineHtml, peekText, loweredText } = await import('../src/ui/m3/autodesign-panel.js');
    { const { caseHintText } = await import('../src/ui/m3/autodesign-panel.js');
      const h = (Ulen, Uwid) => ({ finish: { part: 0 }, text: '백색 90%', Ulen, Uwid, base: { Ulen: 0.8, Uwid: 0.45 } });
      ok(/추천: 부품 속성에서 케이스 면을 '백색 90%'.*길이 \+1\.0%p · 폭 \+7\.0%p 정도 오름/.test(caseHintText({ hint: h(0.81, 0.52) })), `케이스 면 추천: ${caseHintText({ hint: h(0.81, 0.52) })}`);
      ok(caseHintText({ hint: h(0.805, 0.455) }) === '' && caseHintText({ hint: h(0.75, 0.6) }) === '' && caseHintText({}) === '', '뚜렷이 나아질 때만(하나라도 크게 나빠지면 안 띄움)');
      // 2026-11-25 사용자: 누르면 메인으로 가며 창이 탭으로 접힘(접기 기능은 없앰) → 누르기 없앰, 글만
      { const rl = resultLineHtml({ best: { Ulen: 0.8, Uwid: 0.45 }, cur: {}, targets: {}, stages: { milky: true }, hint: h(0.81, 0.52) }), src = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/', import.meta.url).pathname.slice(process.platform === 'win32' ? 1 : 0) + 'app.js', 'utf8');
        ok(/케이스 면을 '백색 90%'/.test(rl) && !/casePart/.test(rl) && !/<button[^>]*m3-rhint/.test(rl) && !/casePart/.test(src), '추천 줄 = 글만(누르면 창이 접히던 동작 없앰)'); } }
    { const { resultStageFlags, factorResult } = await import('../src/ui/m3/autodesign-panel.js');
      const stages = resultStageFlags({ leds: true, height: false, milky: false });
      { const { applyProgress, traceFrac } = await import('../src/ui/m3/opt-dash.js'), T = () => ({ status: 'wait', frac: 0, evals: [] }), S = { tiles: { position: T(), shape: T(), milky: T() } };
        applyProgress(S, 'verify', 0.9, '', 0.95); applyProgress(S, 'verify', 0.33, '', 0.86);
        ok(S.verFrac === 0.9 && S.overall === 0.95, `최적화 진행률: 검증 단계가 내려가지 않음 (${S.verFrac} / ${S.overall})`);
        applyProgress(S, 'leds', 0.8, ''); applyProgress(S, 'height', 0.1, '');
        ok(S.tiles.position.frac === 0.8, `같은 항목 안에서 내려가지 않음 (${S.tiles.position.frac})`);
        S.tiles.position.status = 'done'; applyProgress(S, 'leds', 0.1, '');
        ok(S.tiles.position.frac === 0.1, '끝난 항목을 다시 돌리면 새로 시작');
        ok(traceFrac('current', 0, 1) > 0.9 && traceFrac('verify', 0.5, 1) >= 0.75 && traceFrac('verify', 0.5, 1) < 0.9, '검증 긴 계산 한 번 = 남은 구간의 60%(멈춰 보이지 않게 · 재확인 자리는 남김)');
        { const S2 = { tiles: { position: T(), shape: T(), milky: T() } }; applyProgress(S2, 'milky', 0.97, ''); applyProgress(S2, 'verify', 0, '최종안 정밀 재계산');
          ok(S2.tiles.milky.status === 'done' && S2.tiles.milky.frac === 1, `최종 판정으로 넘어가면 앞 항목 = 완료(97% 로 남지 않음): ${S2.tiles.milky.status} ${S2.tiles.milky.frac}`); } }
      { const q = factorResult({ cur: { count: 10 }, best: { count: 10, wCenter: 3 }, stages }, null, {}, 'position'); ok(q.chip === '바뀜' && /폭 위치 \+3/.test(q.body), `LED 폭 이동도 결과에 표시: ${q.chip} ${q.body}`); }
      ok(stages.position && stages.leds && !stages.milky && factorResult({ cur: { count: 5 }, best: { count: 5 }, stages }, null, {}, 'position').chip === '그대로', '위치 실행은 결과에 별도 기록 · 체크 해제한 Milky 는 실행 안 함');
      const b1 = { best: { Ulen: 0.85, Uwid: 0.4 }, cur: { Ulen: 0.6, Uwid: 0.3 }, targets: { len: 0.8, wid: 0.7 }, feasible: false, stages: { leds: true } };
      ok(/2열/.test(resultLineHtml({ ...b1, oneRow: true })) && !/2열 배치를 시도/.test(resultLineHtml({ ...b1, oneRow: false })) && !/2열 배치를 시도/.test(resultLineHtml({ ...b1, oneRow: true, best: { ...b1.best, Uwid: 0.75 } })) && !/2열 배치를 시도/.test(resultLineHtml({ ...b1, oneRow: true, stages: { milky: true } })), '폭 미달 + 1열만 = 2열 안내'); }
    { const b = { best: { Ulen: 0.7, Uwid: 0.7 }, cur: { Ulen: 0.6, Uwid: 0.6 }, reason: 'x', targets: {} };
      const miss = resultLineHtml({ ...b, feasible: false, stages: { shape: true } }), all = resultLineHtml({ ...b, feasible: false, stages: { shape: true, milky: true, leds: true } }), pass = resultLineHtml({ ...b, feasible: true, stages: { shape: true } }), other = resultLineHtml({ ...b, feasible: false, stages: { milky: true } });
      ok(resultLineHtml({ ...b, feasible: false, unchanged: true, stages: { shape: true }, shapeNote: '후보 11개가 모두 탈락' }).includes('후보 11개가 모두 탈락'), '형상이 안 바뀐 이유가 결과 카드에 보임');
      ok(/형상만으로는 목표 미달/.test(miss) && /위치/.test(miss) && /Milky/.test(miss) && !/형상만으로는/.test(all) && !/형상만으로는/.test(pass) && !/형상만으로는/.test(other), '형상 미달 안내: 형상만 돌렸을 때 다음 항목을 알려 줌'); }
    const pk = { cap: 5, rows: [], best: { milky: 7, Ulen: 0.84, Uwid: 0.66, eff: 0.31 } };
    ok(/Milky 7.*길이 약 84%.*폭 약 66%.*광 효율 약 31%.*대략값/.test(peekText(pk)) && /최적화에는 쓰지 않음/.test(peekText(pk)), `참고 문구: ${peekText(pk)}`);
    ok(/Milky 5 초과.*더 오르지 않음/.test(peekText({ cap: 5, rows: [], best: null })) && peekText(null) === '', '참고 문구: 이득 없음 · 없음(5 초과로 대략 계산해 봤다는 뜻이 보이게, 2026-11-12)');
    ok(/Milky 7\.00? → 5/.test(loweredText({ from: 7, to: 5 }, false)) && /낫지 않음/.test(loweredText({ from: 7, to: 5 }, true)) && loweredText(null) === '' && /현재 값은 대략값/.test(loweredText({ from: 7, to: 5, rough: true }, false)) && !/대략값/.test(loweredText({ from: 7, to: 5 }, false)), `낮춤 문구: ${loweredText({ from: 7, to: 5 }, false)}`);
    const base = { best: { Ulen: 0.7, Uwid: 0.7 }, cur: { Ulen: 0.6, Uwid: 0.6 }, reason: 'x', targets: {} };
    const hBad = resultLineHtml({ ...base, feasible: false, peek: pk }), hOk = resultLineHtml({ ...base, feasible: true, peek: pk }), hLow = resultLineHtml({ ...base, feasible: true, lowered: { from: 7, to: 5 } });
    ok(hBad.includes('참고: Milky 7') && !/data-ad="[a-zA-Z]*"[^>]*>[^<]*Milky 7/.test(hBad) && !hOk.includes('참고: Milky 7') && hLow.includes('Milky 7'), '결과 카드: 미달일 때만 참고 문구 · 적용 버튼 없음 · 낮춤 표시'); }
  const h1 = card({ avail: a, sel: { milky: true }, running: null }), h2 = card({ avail: a, sel: { milky: true, leds: true }, running: null });
  ok(!h1.includes('data-ad="milkyMax"') && !h2.includes('data-ad="milkyMax"'), '카드: Milky 상한 입력칸 없음(상한 = 자동)'); }
// ④ 보완 계산 후보: 현재보다 높은 등급(gradeOf) 중 가장 낮은 것 · 최고 등급이면 null
ok(nextFinish({ kind: 'whiteDiffuse', R: 0.85 })?.R === 0.95 && nextFinish({ kind: 'whiteDiffuse', R: 0.85 }).kind === 'whiteDiffuse' && nextFinish({ kind: 'whiteDiffuse', R: 0.9 })?.R === 0.97
  && nextFinish({ kind: 'metal', R: 0.88 })?.R === 0.95 && nextFinish({ kind: 'whiteDiffuse', R: 0.97 }) === null && nextFinish(null)?.R === 0.85 && nextFinish({ kind: 'gloss' })?.R === 0.85, '④ 보완 안내: 같은 종류 +0.10 이상 최저(백색 85→95, 90→97) · 최고면 없음');
ok(nextFinish({ kind: 'specular', R: 0.85 }) === null, '광택면(정반사)은 종류를 바꾸지 않음 → 백색 확산으로 안내하지 않음');
ok(clampCap(12) === 10 && clampCap(0.1) === 0.5 && clampCap(3) === 3 && clampCap(0) === null && clampCap(-2) === null && clampCap(NaN) === null, 'Milky 상한: 0.5~10 으로 자름 · 0/음수/NaN = 기본');
{ const all = { milky: true, leds: true, shape: true }, m = { milky: true };
  ok(overallFrac(m, 'current', 0) === 0 && Math.abs(overallFrac(m, 'milky', 0) - 15 / 85) < 1e-12 && Math.abs(overallFrac(m, 'milky', 0.5) - 32.5 / 85) < 1e-12 && overallFrac(m, 'verify', 1) === 1, '전체 진행률: 켠 단계만 정규화(① 만 = 15+35+35 — 최종 판정은 몇 분 걸려 무게 35, 2026-11-12)');
  ok(Math.abs(overallFrac(all, 'shape', 0) - 85 / 170) < 1e-12 && overallFrac(all, 'shape', 2) <= 1 && overallFrac(m, 'shape', 0.5) === 0, '전체 진행률: 단계 순서(② → ③ → ①)·무게 · 꺼진 단계 = 0');
  const hh = { leds: true, height: true, housing: true, milky: true };
  ok(Math.abs(overallFrac(hh, 'height', 0) - 50 / 160) < 1e-12 && Math.abs(overallFrac(hh, 'housing', 0.5) - 80 / 160) < 1e-12 && Math.abs(overallFrac(hh, 'milky', 0) - 90 / 160) < 1e-12, '전체 진행률: ⑤ 높이·④ 케이스 면(각 20)은 ② 와 ① 사이');
  { const lm = { leds: true, milky: true };   // Milky 는 마지막 — 위치 앞에 기준 Milky 단계 없음(2026-12-15)
    ok(overallFrac(lm, 'ledsRef', 0.5) === 0 && Math.abs(overallFrac(lm, 'leds', 0) - 15 / 120) < 1e-12 && Math.abs(overallFrac(lm, 'milky', 0) - 50 / 120) < 1e-12, '전체 진행률: 위치 → Milky(위치 앞 기준 Milky 단계 없음)'); }
  ok(etaText(5000, 0.05) === '' && etaText(10000, 0.5) === '' && etaText(1000, 1) === '', `남은 시간: 초기에는 보류 (${etaText(10000, 0.5)})`); }
{ const s = profileSvg([1, 2, NaN, 4], [3, 3, 3, 3]);
  ok((s.match(/<polyline/g) ?? []).length === 2 && s.includes('<svg') && profileSvg(null, [1]) === '' && profileSvg([], [1]) === '', '길이 프로파일 SVG: 선 2개 · 없으면 생략');
  const base = { parts: [{ material: { kind: 'milky' } }], light: { kind: 'manual' }, observe: { faces: [] } }, a = stageAvailability(base, { non25: [0] });
  const run = card({ avail: a, sel: { milky: true, shape: true, shapePart: 0 }, running: { frac: 0.4, text: 'x' }, names: ['LGP'], milkyPart: 0 });
  ok(/data-ad="milky" checked disabled/.test(run) && /data-ad="shapePart"[^>]*disabled/.test(run) && run.includes('대상: LGP'), '실행 중: 입력 비활성 · ① 대상 부품');
  const nl = card({ avail: a, sel: { milky: true }, running: null, noLine: true });
  ok(nl.includes('관측 라인이 없음'), '라인 없음 → 이유 표시');
  const c = compareHtml({ cur: { count: 5, pitch: 0, milky: 3, Ulen: 0.6, Uwid: 0.7, eff: 0.5, shape: { dt: 0, h: 0.2, R: 3 }, profile: [1, 2] }, best: { count: 5, pitch: 0, milky: 3, Ulen: 0.8, Uwid: 0.7, eff: 0.5, profile: [2, 2] }, feasible: true, reason: '', shape: null });
  ok(c.includes('적용된 형상') && (c.match(/<polyline/g) ?? []).length === 2, '비교표: 적용된 형상 · 프로파일 SVG');
  const t1 = shapeText({ dt: 0.5, h: 0.4, R: 6, e: -0.3, c: 0.2 }), t2 = shapeText({ dt: 0, h: -0.25, R: 4.5, e: 0, c: -0.1 });
  ok(t1 === '두께 +0.50 · 포켓 0.40 R 6.0 · 끝단 두께 −0.30 · 폭 가장자리 두께 +0.20 mm' && t2 === '돌출 0.25 R 4.5 · 폭 가장자리 두께 −0.10 mm' && shapeText({ dt: 0, h: 0, R: 3, e: 0, c: 0 }) === '변경 없음' && shapeText({ dt: 0.1, h: 0, R: 1 }) === '두께 +0.10 mm', `형상 문구: ${t1} / ${t2}`);
  const s1 = screenSummary({ dt: 0.001, e: 0.02, c: 0.06, h: -0.01 }), s2 = screenSummary({ dt: 0, e: 0.002, c: 0 });
  ok(s1 === '효과(선별): 폭 가장자리 두께 +0.06 · 끝단 두께 +0.02 — 두께·국부 형상 효과 없음' && s2 === '효과(선별): 모든 형상 변수 효과 없음' && screenSummary(null) === '', `선별 요약: ${s1} / ${s2}`);
  const cx = compareHtml({ cur: { count: 5, pitch: 0, milky: 3, Ulen: 0.6, Uwid: 0.7, eff: 0.5 }, best: { count: 5, pitch: 0, milky: 3, Ulen: 0.8, Uwid: 0.7, eff: 0.5 }, feasible: true, reason: '', shape: { dt: 0, h: 0, R: 3, e: 0, c: 0.2 }, screen: { dt: 0, e: 0, c: 0.06 } });
  ok(cx.includes('폭 가장자리 두께 +0.20 mm') && cx.includes('효과(선별): 폭 가장자리 두께 +0.06') && !cx.includes('곡률'), '비교표: 형상 칸 · 선별 요약 줄'); }
{ // LED STEP 배치 편집(spec m3-cad-ui §4b): 배지 · 배치 행
  const st = { name: 'a.stp', offset: [0, 0, 0], rot: [0, 0, 0], leds: [1, 2, 3], excluded: [3], pcb: 0, emitters: [{ part: 1 }], virtual: null };
  const node = (s) => treeNodes({ ...M, light: { ...defaultLight(), kind: 'step', step: s } }, { node: null, line: null }).find((n) => n.id === 'leds');
  ok(node(st).label === 'LED ×2' && node(st).badge === '120°', `원래 위치 배지: ${node(st).label} ${node(st).badge}`);
  const a = node({ ...st, virtual: { count: 6, pitch: 15 } }), b = node({ ...st, virtual: { count: 4, pitch: 0 } }), c = node({ ...st, virtual: { positions: [{ s: 1, w: 0, dz: 0 }, { s: 9, w: 0, dz: 0 }, { s: 20, w: 0, dz: 0 }] } });
  ok(a.label === 'LED ×6' && a.badge === '자동 6개 피치 15' && b.badge === '자동 4개 균등' && c.label === 'LED ×3' && c.badge === '배치 편집', `배지: ${a.label} ${a.badge} / ${b.badge} / ${c.label} ${c.badge}`);
  const ln = { length: 100, closed: false, width: 6 };
  const h0 = stepLayoutRowHtml(st, ln, 2), h1 = stepLayoutRowHtml({ ...st, virtual: { positions: [] } }, ln), h2 = stepLayoutRowHtml({ ...st, emitters: [] }, ln), h3 = stepLayoutRowHtml(st, null);
  ok(h0.includes('LED 2개 · STEP 원래 배치') && /data-lp-edit="add" title="가장 넓은 빈자리에 추가합니다">\+ LED 추가/.test(h0) && /data-lp-edit="align"/.test(h0) && !/data-lp-edit="orig"/.test(h0), '배치 행: 원래 = 추가·같은 간격 · 원래대로 없음');
  ok(h1.includes('STEP 에서 편집한 배치') && /data-lp-edit="orig">도면 배치 복원/.test(h1), '편집한 LED 배치를 도면 배치로 복원');
  ok(/data-lp-edit="add" disabled title="LED 발광면을 먼저 지정하세요"/.test(h2) && /data-lp-edit="add" disabled title="관측면을 먼저/.test(h3), '발광면·라인 없으면 편집 비활성 + 이유');
  ok(/data-lp-edit="add" disabled/.test(stepLayoutRowHtml({ ...st, emitters: [{ part: 3 }] }, ln)) && /data-lp-edit="add" disabled/.test(stepLayoutRowHtml({ ...st, emitters: [{ part: 1, needsCheck: true }] }, ln)), '편집 활성 = 엔진 기준 규칙(제외·확인 필요 발광점만 → 비활성)');
  ok(stepLayoutRowHtml({ ...st, virtual: { count: 6, pitch: 15 } }, ln).includes('기구 최적화 배치 6개 피치 15mm'), '배치 행: 기구 최적화 균등 배치 표시');
  ok(virtCountMax({ length: 1000 }) === 200 && virtCountMax({ length: 1 }) === 1 && virtCountMax(null) === 200, '개수 상한: max(1, min(200, ⌊L/2⌋))');
  const c1 = clampVirtual({ count: 5, pitch: 40 }, { length: 100, closed: false }), c2 = clampVirtual({ count: 999, pitch: 3 }, { length: 100, closed: true }), c3 = clampVirtual({ count: 2.4, pitch: -1 }, null);
  ok(c1.count === 5 && c1.pitch === 25 && c2.count === 50 && c2.pitch === 0 && c3.count === 2 && c3.pitch === 0, `clampVirtual: (n−1)·p ≤ L · 닫힌 = 균등 · 상한 (${JSON.stringify([c1, c2, c3])})`);
  // 실제 배치로 배지·개수: 성공 = 복사 수, 실패(오류) = 원래 개수 + '배치 편집 실패', 라인 대기 = 요청값
  const vs = { ...st, virtual: { count: 6, pitch: 15 } }, nodeL = (S, lay) => treeNodes({ ...M, light: { ...defaultLight(), kind: 'step', step: vs } }, S, lay).find((n) => n.id === 'leds');
  const okL = nodeL({ node: null, line: { kind: 'line', length: 100, width: 5 } }, { virtual: vs.virtual, leds: [3, 4, 5, 6, 7, 8] }), bad = nodeL({ node: null, line: { kind: 'line', length: 100, width: 5 } }, { virtual: null, leds: [1, 2, 3], err: '배치 길이 초과' }), wait = nodeL({ node: null, line: null }, { virtual: null, leds: [1, 2, 3] });
  ok(okL.label === 'LED ×6' && okL.badge === '자동 6개 피치 15' && bad.label === 'LED ×2' && bad.badge === '배치 편집 실패' && wait.badge === '자동 6개 피치 15', `배지: ${okL.badge} / ${bad.label} ${bad.badge} / ${wait.badge}`); }
{ // ① 현재안 재사용: 같은 장면(G)에서 수렴('done', relNoise ≤ 목표)한 점진 결과만
  const G = { ns: 1 }, stats = { Ulen: 0.8, Uwid: 0.7, relNoise: 0.015 }, snap = { state: 'done', sceneKey: 's3', G, stats, photometry: { eff: 0.6 }, targetNoise: 0.02 };
  const r = reusableCurrent(snap, G);
  ok(r && r.stats === stats && r.eff === 0.6, '수렴한 결과 → { stats, eff }');
  ok(reusableCurrent({ ...snap, state: 'paused' }, G) === null && reusableCurrent({ ...snap, stats: { ...stats, relNoise: 0.03 } }, G) === null && reusableCurrent(snap, { ns: 1 }) === null && reusableCurrent({ ...snap, sceneKey: null }, G) === null && reusableCurrent({ ...snap, photometry: null }, G) === null, '미수렴·다른 장면·결과 없음 → null'); }
{ // 속성 머리: 실제 메쉬 외곽·부피(크기·위치·형상 반영) + 형상 변경 표시
  const box = (a, b, c) => ({ positions: Float32Array.from([0,0,0, a,0,0, a,b,0, 0,b,0, 0,0,c, a,0,c, a,b,c, 0,b,c]), triangles: Uint32Array.from([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]) });
  const mi = meshInfo(box(40, 10, 2));
  ok(mi.size.join() === '40,10,2' && Math.abs(mi.volume - 800) < 1e-6, `meshInfo: ${mi.size} · ${mi.volume}`);
  const p = { name: 'a', size: [20, 5, 1], volume: 100, xform: { scale: [2, 2, 2] } };
  ok(partHeaderText(p, mi) === '40.0×10.0×2.0mm · 800 mm³', `머리: ${partHeaderText(p, mi)}`);
  ok(partHeaderText({ ...p, shapeMod: { dt: 0.2 } }, mi) === '40.0×10.0×2.0mm · 800 mm³ · 형상 변경됨', '형상 변경됨');
  ok(partHeaderText(p, null) === '40.0×10.0×2.0mm · 800 mm³', '메쉬 없음 → 원본 × 배율'); }
{ // ④ 케이스 면 · ⑤ LED 높이 — 가능 여부 · 기본 대상 · 비교표 문구 · dz/면 처리 적용
  const parts = [{ material: { kind: 'milky' } }, { material: { kind: 'opaque' } }, { material: { kind: 'opaque' } }];
  const man = (pcb) => stageAvailability({ parts, light: { kind: 'manual', manual: { pcb } }, observe: { faces: [{ part: 0, face: 1 }] } }, { non25: [0, 1, 1] });
  const a = man({ kind: 'depth', depth: 5 }), b = man({ kind: 'face', part: 1, face: 2 });
  ok(a.height.ok && a.housing.ok && a.housing.parts.join() === '1,2' && !b.height.ok && b.height.why === 'PCB 가 기구 면에 붙어 있음 — 높이는 기구 면으로 정해짐', '⑤ 직접 배치: 깊이 = 가능 · 기구 면 PCB = 불가 이유 · ④ 불투명 부품 목록');
  const stepA = (emitters) => stageAvailability({ parts: [{ material: { kind: 'milky' } }], light: { kind: 'step', step: { leds: [1], emitters } }, observe: { faces: [] } }, { non25: [0] });
  const c = stepA([]), d = stepA([{ part: 1 }]);
  ok(!c.housing.ok && /불투명/.test(c.housing.why) && !c.height.ok && /발광면/.test(c.height.why) && d.height.ok, '④ 불투명 없음 → 불가 · ⑤ LED STEP 발광점 없음 → 불가, 있으면 가능');
  const h = card({ avail: a, sel: { height: true, housing: true, housingPart: 2 }, running: null, names: ['LGP', '케이스', '덮개'] });
  ok(h.includes('data-ad="height" checked') && h.includes('data-ad="housing" checked') && /<option value="2" selected>덮개/.test(h) && tileConfigHtml('position', { avail: a, sel: { leds: true } }).html.includes('data-ad="position" checked') && !tileConfigHtml('position', { avail: a, sel: { height: true } }).html.includes('data-ad="position" checked'), '카드: ⑤ 표시는 그대로 · ① 위치/개수는 LED 배치일 때만 켜짐(높이 제외, 2026-11-25)');
  const M = { parts, observe: { faces: [{ part: 0, face: 1 }] } };
  const box0 = [0, 0, 0, 10, 10, 2], small = [-1, -1, -1, 11, 11, 3], big = [-5, -5, -5, 15, 15, 5], far = [100, 0, 0, 200, 100, 50];
  ok(defaultHousingPart(M, [box0, small, big]) === 2 && defaultHousingPart(M, [box0, small, far]) === 1 && defaultHousingPart(M, [box0, far, [0, 0, 0, 1, 1, 1]]) === 1
    && defaultHousingPart({ ...M, parts: [parts[0]] }, [box0]) === -1 && defaultHousingPart({ ...M, observe: { faces: [] } }, [box0, small, big]) === 2, '④ 기본 대상: 관측 부품을 감싸는 불투명 중 최대 → 없으면 불투명 최대 → 없으면 −1');
  ok(finishText({ kind: 'whiteDiffuse', R: 0.85 }) === '백색 85%' && finishText({ kind: 'metal', R: 0.88 }) === '경면 88%' && finishText({ kind: 'gloss' }) === '광택' && finishText(null) === '–', '면 처리 문구');
  const cur = { count: 5, pitch: 0, milky: 3, Ulen: 0.6, Uwid: 0.7, eff: 0.5 }, best = { ...cur, Ulen: 0.8 };
  const ch = compareHtml({ cur, best, feasible: true, reason: '', shape: null, finish: { cur: { kind: 'whiteDiffuse', R: 0.85 }, best: { kind: 'whiteDiffuse', R: 0.95 } }, height: { dz: 1.2, gap: 6.5 } });
  const c0 = compareHtml({ cur, best, feasible: true, reason: '', shape: null, height: { dz: -0.5, gap: NaN } }), c1 = compareHtml({ cur, best, feasible: true, reason: '', shape: null, height: { dz: 0, gap: 6.5 } });
  ok(ch.includes('<tr><th>케이스 면</th><td>백색 85%</td><td class="chg">백색 95%</td></tr>') && ch.includes('<tr><th>LED 높이</th><td>현재 (커버까지 6.5 mm)</td><td class="chg">+1.20 mm (커버까지 5.3 mm)</td></tr>')
    && c0.includes('<td class="chg">−0.50 mm</td>') && c1.includes('<th>LED 높이</th><td>현재 (커버까지 6.5 mm)</td><td class="">현재 (커버까지 6.5 mm)</td>') && !c1.includes('케이스 면') && !compareHtml({ cur, best, feasible: true, reason: '', shape: null }).includes('LED 높이'), `비교표: 케이스 면 · LED 높이 행`);
  const S = { light: { kind: 'step', step: { offset: [1, 0, 0], rot: [0, 0, 0], emitters: [{ part: 1, pos: [0, 0, 1], axis: [0, 0, 1] }] } } };
  applyDz(S, 1.5, [0, 0, 1]);
  const D = { light: { kind: 'manual', manual: { pcb: { kind: 'depth', depth: 5 } } } }, Fc = { light: { kind: 'manual', manual: { pcb: { kind: 'face', part: 1, face: 2 } } } };
  applyDz(D, 1.5, [0, 0, 1]); applyDz(Fc, 1.5, [0, 0, 1]);
  ok(S.light.step.offset.join() === '1,0,1.5' && S.light.step.emitters[0].pos.join() === '0,0,2.5' && S.light.step.emitters[0].axis.join() === '0,0,1' && D.light.manual.pcb.depth === 3.5 && !('depth' in Fc.light.manual.pcb), 'dz 적용: STEP offset·발광점 함께 이동 · 깊이 −= dz · 기구 면 PCB 그대로');
  const P = { parts: [{ finish: { kind: 'gloss' }, faceFinish: {} }, { finish: { kind: 'whiteDiffuse', R: 0.85 }, faceFinish: { 3: { kind: 'black', R: 0.05 } } }] };
  applyFinish(P, { part: 1, kind: 'metal', R: 0.95 });
  ok(P.parts[1].finish.kind === 'metal' && P.parts[1].finish.R === 0.95 && P.parts[1].faceFinish[3].kind === 'black' && P.parts[0].finish.kind === 'gloss', '면 처리 적용: 기본 면만 교체 · 면별 덮어쓰기 유지'); }
{ // LED 열 배치(spec P4 §2.2b): 열 수·열 간격 입력 · 배지 · 비교표 · 열 간격 후보
  const ln = { length: 116, closed: false, width: 16 };
  const r1 = ledRowsHtml({ rows: 1, rowGap: 0 }, ln, 'man'), r2 = ledRowsHtml({ rows: 2, rowGap: 5 }, ln, 'man'), rv = ledRowsHtml({ rows: 2, rowGap: 4.3 }, null, 'virt');
  ok(/data-lp-man="rows"/.test(r1) && /<option value="1" selected>1열/.test(r1) && !/data-lp-man="rowGap"/.test(r1), '열 입력: 1열 = 열 간격 칸 없음');
  ok(/<option value="2" selected>2열/.test(r2) && /max="7.5"[^>]*value="5" data-lp-man="rowGap"/.test(r2) && r2.includes('최대 ±7.5 mm'), `열 입력: 2열 = 열 간격 ±δ · 최대 = 반폭 − 0.5 (${r2.match(/<span class="mut">[^<]*/)?.[0]})`);
  ok(/value="4.3" data-lp-virt="rowGap"/.test(rv) && !/max=/.test(rv), '열 입력: 가상 배치(data-lp-virt) · 라인 없으면 상한 없음');
  const st = { name: 'a.stp', offset: [0, 0, 0], rot: [0, 0, 0], leds: [1, 2, 3], excluded: [], pcb: 0, emitters: [{ part: 1 }], virtual: { count: 10, pitch: 0, rows: 2, rowGap: 5 } };
  const cv = clampVirtual({ count: 10, pitch: 0, rows: 2, rowGap: 20 }, ln), cd = clampVirtual({ count: 10, pitch: 0, rows: 2, rowGap: 0 }, ln), c1 = clampVirtual({ count: 10, pitch: 0, rows: 1, rowGap: 5 }, ln);
  ok(cv.rows === 2 && cv.rowGap === 7.5 && cd.rowGap === 4.3 && c1.rows === 1 && c1.rowGap === 0, `clampVirtual 열: 상한 ${cv.rowGap} · 0 → 기본 ${cd.rowGap}(0.27·W) · 1열 = 0`);
  ok(defaultRowGap(ln) === 4.3 && JSON.stringify(rowGapOptions(ln)) === '[3.2,4.3,5.2]' && JSON.stringify(rowGapOptions({ width: 2 })) === '[0.4,0.5]' && rowGapOptions({ width: 0.5 }).length === 0, `열 간격 후보 0.2/0.27/0.33·W (${rowGapOptions(ln)}) · 상한으로 자르고 중복 제거`);
  // 2026-11-25 사용자: 폭 방향 간섭을 따져도 2열이 들어갈 것 같음 — 고정 비율 간격이 모두 부품에 걸리면 2열을 아예 안 봤음.
  // 폭 위치 후보(겹치지 않고 PCB 위인 자리 cs, 1 mm 간격)에 양쪽 열이 모두 드는 간격만 · LED 몸체끼리 안 겹치는 최소 간격(2g ≥ minGap) · 넓은 것·좁은 것 함께
  { const cs = [-3, -2, -1, 0, 1, 2, 3];
    ok(JSON.stringify(rowGapsFit(cs, 0, [3.2, 4.3, 5.2], 3)) === '[2,3]', `비율 간격이 다 걸리면 들어가는 간격(좁은 2 · 넓은 3) (${JSON.stringify(rowGapsFit(cs, 0, [3.2, 4.3, 5.2], 3))})`);
    ok(JSON.stringify(rowGapsFit([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5], 0, [3.2, 4.3, 5.2], 3)) === '[2,3.2,4.3,5]', '비율 간격 중 들어가는 것은 남기고 가장 넓은·좁은 정수 간격 더함');
    ok(JSON.stringify(rowGapsFit([-1, 0, 1, 2, 3], 1, [], 3)) === '[2]' && rowGapsFit([0, 1], 0, [], 3).length === 0, '폭 위치(wc) 기준 대칭 · 들어갈 곳 없으면 빈 목록');
    ok(rowGapsFit(null, 0, [3.2], 3)[0] === 3.2, '폭 위치 후보를 모르면(직접 배치) 그대로'); }
  // 2026-11-26 사용자: 링 PCB(폭 6 mm · LED 2.8 mm)에서 ±1.5 mm 2열이 실제로 들어가는데 1 mm 단위 어림(±2 가 안 들어감)으로 빠짐 — 소수 자리는 직접 검사한 결과로 판정
  { const cs = [-1, 0, 1];
    ok(rowGapsFit(cs, 0, [1.5, 2.1, 2.6], 3).length === 0, '소수 자리 검사 결과가 없으면 예전처럼 정수 자리로 어림(±1.5 → ±2 필요 → 없음)');
    ok(JSON.stringify(rowGapsFit(cs, 0, [1.5, 2.1, 2.6], 3, new Set([-1.5, 1.5]))) === '[1.5]', `직접 검사해 들어간 소수 자리(±1.5)는 통과 (${JSON.stringify(rowGapsFit(cs, 0, [1.5, 2.1, 2.6], 3, new Set([-1.5, 1.5])))})`);
    ok(rowGapsFit(cs, 0, [1.5], 3, new Set([-1.5])).length === 0, '한쪽 열만 들어가면 탈락');
    ok(JSON.stringify(rowGapsFit(cs, 0, [2.1], 3, new Set([-1.5, 1.5]))) === '[1.5]', '비율 간격이 다 안 들어가도 몸체가 안 겹치는 가장 좁은 간격(minGap/2 = 1.5)이 들어가면 그것');
    ok(JSON.stringify(rowGapNeeds(cs, 0, [1.5, 2.1, 2.6], 3)) === '[-1.5,1.5]', `검사할 소수 자리 = 정수 어림으로 안 되고 들어간 마지막 정수 자리와 안 들어간 정수 자리 사이(±2 밖인 ±2.1·±2.6 은 뺌) (${JSON.stringify(rowGapNeeds(cs, 0, [1.5, 2.1, 2.6], 3))})`);
    ok(rowGapNeeds([-3, -2, -1, 0, 1, 2, 3], 0, [1.5, 2.5], 3).length === 0 && rowGapNeeds(null, 0, [1.5], 3).length === 0, '정수 어림으로 이미 들어가거나 후보를 모르면 검사 없음');
    ok(JSON.stringify(rowGapsFit([-3, -2, -1, 0, 1, 2, 3], 0, [3.2, 4.3, 5.2], 3, new Set())) === '[2,3]', '정수 자리 결과는 예전과 같음'); }
  const man = treeNodes({ ...M, light: { ...defaultLight(), kind: 'manual', manual: { ...defaultLight().manual, count: 10, rows: 2, rowGap: 5 } } }, { node: null, line: null }).find((n) => n.id === 'leds');
  const vt = treeNodes({ ...M, light: { ...defaultLight(), kind: 'step', step: st } }, { node: null, line: null }).find((n) => n.id === 'leds');
  ok(man.label === 'LED ×20' && man.badge === '2열 × 10개 균등' && vt.label === 'LED ×20' && vt.badge === '자동 2열 × 10개 균등', `배지: ${man.label} ${man.badge} / ${vt.label} ${vt.badge}`);
  const e = { milky: 2, Ulen: 0.8, Uwid: 0.7, eff: 0.5 };
  const cm = compareHtml({ cur: { ...e, count: 10, pitch: 0, rows: 1 }, best: { ...e, count: 10, pitch: 0, rows: 2, rowGap: 5 }, feasible: true, reason: '', shape: null });
  const cs = compareHtml({ cur: { ...e, count: 10, pitch: 0, stepOrig: true }, best: { ...e, count: 10, pitch: 0, stepOrig: false, rows: 2, rowGap: 5 }, feasible: true, reason: '', shape: null, stepLeds: 10 });
  ok(cm.includes('<td>10개 균등</td>') && cm.includes('2열 × 10개 균등 (열 간격 ±5.0 mm)') && cs.includes('LED STEP 현재 10개') && cs.includes('<td class="chg">2열 × 10개 균등 (열 간격 ±5.0 mm)'), '비교표: 2열 × n개 (열 간격 ±δ) · STEP 현재 → 2열'); }
{ // ④ 소재별 반사율 상한(spec P4 §2.3d) — 문구·안내 후보·적용·카드·부품 편집기·소재표
  const C = DEFAULT_FINISH_CATALOG, W = (R) => ({ kind: 'whiteDiffuse', R });
  ok(finishText({ ...W(0.97), coating: 'coat-white' }) === '백색 97% (특수: 고반사 도장)' && finishText({ kind: 'metal', R: 0.95, coating: 'coat-metal' }) === '경면 95% (특수: 금속 증착)' && finishText({ ...W(0.9), coating: 'zz' }) === '백색 90%', '면 처리 문구: 특수 처리 표시');
  const e = { count: 5, pitch: 0, milky: 3, Ulen: 0.6, Uwid: 0.7, eff: 0.5 };
  const cc = compareHtml({ cur: e, best: e, feasible: true, reason: '', shape: null, finish: { cur: W(0.85), best: { ...W(0.97), coating: 'coat-white' } } });
  ok(cc.includes('<tr><th>케이스 면</th><td>백색 85%</td><td class="chg">백색 97% (특수: 고반사 도장)</td></tr>'), '비교표: 백색 85% → 백색 97% (특수: 고반사 도장)');
  const pool = (allowSpecial) => finishCandidatesFor({ catalog: C, materialId: 'pc-white', current: W(0.85), allowSpecial }).filter((f) => !f.current);
  const n1 = nextFinish(W(0.85), pool(false)), n2 = nextFinish(W(0.9), pool(false)), n3 = nextFinish(W(0.85), pool(true));
  ok(n1?.R === 0.9 && n2 === null && n3?.R === 0.97 && n3.coating === 'coat-white', `① 보완 안내: 소재 상한 안(85→90, 90→없음) · 특수 허용 → 97 특수: ${JSON.stringify([n1, n2, n3])}`);
  const P = { parts: [{ finish: W(0.85), faceFinish: {}, reflMaterial: 'pc-white' }] };
  applyFinish(P, { part: 0, ...W(0.97), coating: 'coat-white' });
  const c1 = P.parts[0].coating; applyFinish(P, { part: 0, ...W(0.9) });
  ok(c1 === 'coat-white' && !('coating' in P.parts[0]) && P.parts[0].finish.R === 0.9 && !('coating' in P.parts[0].finish) && P.parts[0].reflMaterial === 'pc-white', '적용: 특수 처리 → coating 저장 · 일반 등급 → 해제');
  const a = { milky: { ok: false, why: 'x' }, leds: { ok: false, why: 'x' }, shape: { ok: false, why: 'x' }, height: { ok: false, why: 'x' }, housing: { ok: true, parts: [1] } };
  const h1 = card({ avail: a, sel: { housing: true, housingPart: 1, housingSpecial: true }, running: null, names: ['LGP', '케이스'], housingMat: { name: '백색 PC(일반 착색)', max: 0.9 } });
  const h0 = card({ avail: a, sel: { housing: true, housingPart: 1 }, running: null, names: ['LGP', '케이스'], housingMat: null });
  ok(h1.includes('백색 PC(일반 착색) · 최대 90%') && /data-ad="housingSpecial" checked/.test(h1) && h1.includes('특수 표면처리 허용'), '카드 ④: 소재·상한 · 특수 허용 체크');
  ok(h0.includes('소재 미지정') && /data-ad="housingSpecial"(?! checked)/.test(h0) && card({ avail: a, sel: { housing: false, housingPart: 1 }, running: null, names: ['LGP', '케이스'] }).includes('housingSpecial'), '카드 ④: 소재 미지정 안내 · 체크 전에도 대상·특수 설정(③ 형상과 같게)');
  { const { materialGroups } = await import('../src/engine/mech3d/material-pick.js');
    const G = materialGroups({ milky: [{ id: 'm1', name: 'DQ5122', n: 1.586 }], clear: [{ id: 'u:A', name: 'A', n: 1.58, T: 0.9, tRef: 2 }], refl: C }, { all: true });   // 확장 목록(기타 소재…)
    const r = materialPickHtml({ material: { kind: 'opaque' }, reflMaterial: 'pc-white' }, G), r0 = materialPickHtml({ material: { kind: 'milky', dbId: 'm1' } }, G);
    ok(/<option value="opaque:pc-white" selected>/.test(r) && !r.includes('coat-') && r.includes('<optgroup label="투명">') && r.includes('value="clear:u:A"') && r.includes('value="wt"') && /value="milky:m1" selected/.test(r0), '소재 고르기: DB 전체 · 종류별 묶음 · 지금 소재 선택');
    ok(materialPickHtml({ material: { kind: 'opaque' }, reflMaterial: 'gone' }, G).includes('<option value="" selected>없는 소재'), '소재 고르기: 지워진 DB 항목 → 없는 소재'); }
  const q = setPartMaterial({ ...defaultPart(0, 'c', 1), reflMaterial: 'pc-white', coating: 'coat-white' }, 'opaque');
  ok(!('reflMaterial' in q) && !('coating' in q), '소재 종류 바꾸면 반사 소재·특수 표시 해제');
  const t = reflDbHtml(catalogOf(null)), U = { ...catalogOf(null)[1], id: 'u1', name: '사내 PC', origin: 'user', status: 'measured', nSamples: 3 }, t1 = reflDbHtml([U]);
  ok(t.includes('반사 소재 DB') && !t.includes('data-lp-cat=') && t.includes('data-lp-dbcopy="pc-white"') && !t.includes('data-lp-dbdel') && t.includes('예시') && t.includes('85') && t.includes('data-lp-dbexp') && /type="file"[^>]*data-lp-dbimp|data-lp-dbimp[^>]*type="file"/.test(t), '소재 DB: 공용 = 읽기 전용 + [복사] · 내보내기·불러오기');
  ok(/data-lp-catname="u1"[^>]*value="사내 PC"|value="사내 PC"[^>]*data-lp-catname="u1"/.test(t1) && /data-lp-cat="u1" data-lp-catk="R"[^>]*value="85"|value="85"[^>]*data-lp-cat="u1" data-lp-catk="R"/.test(t1) && t1.includes('data-lp-catk="max"') && t1.includes('data-lp-dbadd="u1"') && t1.includes('data-lp-dbdel="u1"') && t1.includes('실측 3회') && !t1.includes('data-lp-addv'), '소재 DB: 사용자 = 이름·R·상한 편집 · 측정값 추가 · 삭제');
  const t2 = reflDbHtml([U], { addFor: 'u1' });
  ok(t2.includes('data-lp-addv') && t2.includes('data-lp-addok="u1"') && t2.includes('<option>SCI 8°/d</option>') && t2.includes('data-lp-addn'), '소재 DB: 측정값 추가 인라인(값 %·조건·메모)');
  const sp = reflDbHtml([{ ...catalogOf(null).find((e) => e.special), id: 'u2', origin: 'user' }]);
  ok(!/data-lp-cat="u2" data-lp-catk="R"/.test(sp) && /data-lp-cat="u2" data-lp-catk="max"/.test(sp) && sp.includes('특수'), '소재 DB: 특수 처리 = 상한만');
  const f0 = reflAddFormHtml(), fm = reflAddFormHtml('이름을 입력하세요');
  ok(fm.includes('data-m3-raok') && fm.includes('이름을 입력하세요') && ['name', 'kind', 'values', 'cond', 'note', 'max'].every((k) => f0.includes(`data-m3-ra="${k}"`)) && f0.includes('<option value="metal">경면</option>') && f0.includes('<option>0°/45°</option>'), '추가 양식: 이름·종류·값 %·조건·메모·상한');
  ok(finishText({ ...W(0.96), coating: 'u-coat' }, [...C, { id: 'u-coat', name: '사내 반사시트', kind: 'whiteDiffuse', R: null, max: 0.96, special: true }]) === '백색 96% (특수: 사내 반사시트)' && finishText({ ...W(0.97), coating: 'coat-white' }, C) === '백색 97% (특수: 고반사 도장)', '면 처리 문구: 사용자 특수 항목'); }

{ // 부품 속성 정리: 제목 · 소재 종류 분할 단추 · 간격 한 줄 · 접는 구역(다시 그려도 열림 유지)
  ok(partTitleText({ name: '부품 2', size: [116, 16, 2] }, null) === '부품 2 · 116×16×2 mm' && partTitleText({ name: 'a', size: [20, 5, 1], xform: { scale: [2, 2, 2] } }, { size: [40.04, 10, 2.25] }) === 'a · 40×10×2.3 mm', '제목: 이름 · 크기 mm(부피 없음)');
  const ld = ledDistHtml({ rows: [], leds: [], ledMin: { led: 2, dist: 3.46 }, ledAxial: { led: 2, dist: 3.1 } });
  ok(ld.includes('LED까지 <b class="led">3.5 mm</b>') && ld.includes('(LED 3)') && ld.includes('축 방향 <b>3.1 mm</b>') && ledDistHtml(null) === '' && ledDistHtml({ rows: [], leds: [], ledMin: null }) === '', 'LED 까지 거리 한 줄 · 없으면 표시 안 함');
  ok(xfSummaryText({ size: [20, 10, 2], xform: { offset: [2, 0, 0], scale: [1, 1, 3] }, shapeMod: {} }, { center0: [10, 5, 1], size0: [20, 10, 2] }) === '위치 12, 5, 1 · 크기 20×10×6 · 형상 변경됨' && xfSummaryText({ size: [20, 10, 2] }, null) === '크기 20×10×2', '크기·위치 요약');
  resetSections();
  const secs = {}; let html = '';
  const el = { ownerDocument: null, querySelector: () => null, set innerHTML(v) { html = v; }, get innerHTML() { return html; },
    querySelectorAll: (q) => (q === 'details[data-m3-sec]' ? [...html.matchAll(/data-m3-sec="(\w+)"/g)].map(([, id]) => (secs[id] = { dataset: { m3Sec: id }, open: false, addEventListener(k, fn) { this[k] = fn; } })) : []) };
  const P = { ...M, parts: [M.parts[0], { ...M.parts[1], reflMaterial: 'pc-white', finish: { kind: 'whiteDiffuse', R: 0.85 } }] };
  const clr = { rows: [{ name: '커버', gap: 0, depth: 0 }], leds: [], ledMin: { led: 0, dist: 1.5 }, ledAxial: null };
  const sel = { part: 1, face: null, clearance: clr, xfInfo: { center0: [0, 0, 0], size0: [10, 10, 2], lim: null }, catalog: catalogOf(null), meshInfo: null };
  renderPartProps(el, P, sel, [], {});
  // 기본 탭(처음): 소재 종류 · 반사 소재 · 반사율(최대) · 위치·크기 숫자만 · 경고 한 줄 — 접는 구역·가능 범위·비율 고정 없음
  ok(/data-m3-tab="basic" aria-selected="true"/.test(html) && /value="opaque:pc-white" selected/.test(html) && html.includes('확산 반사 85% (최대 90%)') && (html.match(/data-m3-finishr="part"/g) ?? []).length === 1 && !html.includes('data-m3-xf="c0"') && html.includes('표면 상태') && html.includes('표면 종류는 반사 소재가 정함')
    && !html.includes('data-m3-sec=') && !html.includes('data-m3-xflock') && !html.includes('data-m3-refladd') && !html.includes('data-m3-kind') && !html.includes('가장 가까운') && !html.includes('LED까지'), '기본 탭(소재·표면 상태만): 소재 이름 고르기 · 물성 한 줄(읽기 전용) · 위치·크기 · LED 까지 거리 + 경고');
  renderPartProps(el, P, { ...sel, admin: true }, [], {});
  ok((html.match(/data-m3-finishr="part"/g) ?? []).length === 1 && html.includes('최대 90%') && html.includes('반사율은 아래 표면 상태에서 조정') && html.includes('관리자'), '관리자 모드: 반사율은 표면 상태 칸 하나(상한 표시)');
  { // Milky·투명 표면 = Fresnel, 불투명은 목록에 없음. 면 하나를 고른 경우도 같음
    setPartTab('detail');
    for (const material of [{ kind: 'milky', milky: 5, resin: 'PC', dbId: '' }, { kind: 'clear', resin: 'PC', T: 0.89, tRef: 2 }]) {
      const Q = { ...M, parts: [M.parts[0], { ...M.parts[1], material, reflMaterial: undefined, finish: { kind: 'gloss' }, faceFinish: {} }] };
      renderPartProps(el, Q, { ...sel, face: 0 }, [], {});
      ok((html.match(/>Fresnel \(굴절률\)</g) ?? []).length === 1 && !html.includes('>광택<') && html.includes('굴절률로 투과·반사 비율이 정해짐'), `${material.kind}: 면 목록 Fresnel(면 고르면 그 면 칸만, 2026-11-30) + 정의 안내`);
    }
    renderPartProps(el, { ...M, parts: [M.parts[0], { ...M.parts[1], material: { kind: 'opaque' }, reflMaterial: undefined, finish: { kind: 'gloss' }, faceFinish: {} }] }, { ...sel, face: 0 }, [], {});
    ok(!html.includes('Fresnel') && html.includes('>광택<'), '불투명 부품 = Fresnel 없음');
    setPartTab('basic');
  }
  { // 반사율 조정 확산 반사면 — 관리자가 아니어도 기본 탭에 반사율 칸 1개, 관리자 모드에서도 중복 없음
    const Q = { ...M, parts: [M.parts[0], { ...M.parts[1], reflMaterial: 'diffuse-adj', finish: { kind: 'whiteDiffuse', R: 0.725 } }] }, n = () => (html.match(/data-m3-finishr="part"/g) ?? []).length;
    renderPartProps(el, Q, sel, [], {});
    ok(n() === 1 && /value="opaque:diffuse-adj" selected/.test(html) && html.includes('value="72.5"') && html.includes('max="99"') && html.includes('step="0.1"'), '조정 항목: 기본 탭에 반사율 칸(0~99%, 0.1 단위)');
    renderPartProps(el, Q, { ...sel, admin: true }, [], {});
    ok(n() === 1, '조정 항목: 관리자 모드에서도 반사율 칸 1개'); }
  setPartTab('detail'); renderPartProps(el, P, sel, [], {});
  ok(html.includes('data-m3-xf="c0"') && html.includes('data-m3-xf="z2"') && html.includes('data-m3-xflock') && html.includes('LED까지 <b class="led">1.5 mm</b>') && !html.includes('data-m3-sec="xf"') && !html.includes('data-m3-sec="finish"') && html.includes('data-m3-sec="contact"') && !html.includes('data-m3-finish'), '상세 탭: 위치·크기 · 접촉면(표면 상태는 기본 탭)');
  ok(html.includes('>부품 2 · ') || html.includes(`>${P.parts[1].name} · `), '제목 = 이름 · 크기');
  ok(!html.includes('data-m3-pick') && !html.includes('data-m3-refladd') && !html.includes('data-m3-sec="refldb"') && !html.includes('data-m3-finish="part"'), '상세 탭: 소재 고르기·DB 구역 없음 · 종류 선택 숨김');
  secs.contact.open = true; secs.contact.toggle();
  renderPartProps(el, P, sel, [], {});
  ok(/data-m3-sec="contact" open/.test(html) && sectionOpen('contact'), '열린 구역: 다시 그려도 열림 유지');
  secs.contact.open = false; secs.contact.toggle(); renderPartProps(el, P, sel, [], {});
  ok(!/data-m3-sec="contact" open/.test(html), '닫으면 닫힘 유지');
  renderPartProps(el, P, { ...sel, face: 3 }, [], {});
  ok(/data-m3-tab="basic" aria-selected="true"/.test(html) && html.includes('선택한 면 #3') && html.includes('data-m3-finish="face"'), '면 선택 → 기본 탭의 표면 상태');
  ok((html.match(/data-m3-finishr=/g) ?? []).length <= 1 && !html.includes('data-m3-finishr="part"'), '면 선택 → 반사율 칸 1개(그 면만, 2026-11-30 사용자: 반사율 2개를 하나로)');
  const P0 = { ...P, parts: [P.parts[0], { ...P.parts[1], reflMaterial: undefined }] }; renderPartProps(el, P0, sel, [], {});
  ok(html.includes('data-m3-finish="part"'), '반사 소재 미지정 → 표면 상태에 종류 선택');
  setPartTab('detail');
  renderPartProps(el, P, { ...sel, part: 0 }, [], {});
  ok(!html.includes('data-m3-mat="dbId"') && !html.includes('data-m3-fitdlg') && !html.includes('data-m3-mat="milky"'), 'Milky 상세: 소재 고르기 없음(기본 탭으로)');
  setPartTab('basic'); renderPartProps(el, P, { ...sel, part: 0 }, [], {});
  ok(html.includes('data-m3-mat="milky"') && html.includes('확산 정도') && /value="milky" selected/.test(html) && !html.includes('data-m3-mat="dbId"') && !html.includes('data-m3-fitdlg') && !html.includes('data-m3-mat="resin"'), 'Milky 기본: 소재 이름 + 확산 정도(Milky 값)만');
  renderPartProps(el, P, { ...sel, part: 0, admin: true }, [], {});
  ok(html.includes('data-m3-mat="resin"'), 'Milky 관리자: 수지 칸');
  { const Q = { ...P, parts: [{ ...P.parts[0], material: { kind: 'clear', resin: 'PMMA', T: 0.92, tRef: 2 } }, P.parts[1]] };
    renderPartProps(el, Q, { ...sel, part: 0, clearList: [{ id: 'u:사내 PC', name: '사내 PC', base: 'PC', n: 1.585, T: 0.88, tRef: 3, origin: 'user' }] }, [], {});
    ok(/value="clear:PMMA" selected/.test(html) && !html.includes('사내 PC (측정)') && html.includes('기타 소재…') && html.includes('굴절률 1.49 · 투과율 92%') && !html.includes('data-m3-clearadd') && !html.includes('data-m3-mat="T"'), '투명 기본: 굴절률별 기본·측정 소재 이름 · 물성 한 줄');
    const Q2 = { ...Q, parts: [{ ...Q.parts[0], material: { kind: 'clear', resin: 'PC', n: 1.585, matId: 'u:사내 PC', T: 0.88, tRef: 3 } }, P.parts[1]] };
    renderPartProps(el, Q2, { ...sel, part: 0, clearList: [{ id: 'u:사내 PC', name: '사내 PC', base: 'PC', n: 1.585, T: 0.88, tRef: 3, origin: 'user' }] }, [], {});
    ok(/value="clear:u:사내 PC" selected/.test(html) && html.includes('굴절률 1.585 · 투과율 88% (3 mm) · 측정값'), '투명: 측정 소재 선택 · 측정 굴절률 표시'); }
  resetSections(); }
{ // 좌·우 창 폭 조절(splitter): 기본 260/430 · 비율 → px · 최소 폭 · 3D 최소 280px
  const { splitPx } = await import('../src/ui/m3/splitter.js');
  const d = splitPx(1400, null), a = splitPx(1000, { l: 0.3, r: 0.4 }), b = splitPx(1000, { l: 0.05, r: 0.05 }), c = splitPx(900, { l: 0.5, r: 0.5 });
  ok(d.l === 260 && d.r === 430 && a.l === 300 && a.r === 400 && b.l === 180 && b.r === 260 && 900 - c.l - c.r >= 280 - 1, `splitPx: ${JSON.stringify([d, a, b, c])}`);
}
{ // 결과 요약(길이·폭 균일도) 칸 = ④ 결과창과 같은 폭·같은 오른쪽 끝(2026-12-21 사용자) — 좁은 화면(쌓인 배치)은 원래대로
  const { kpiAlign } = await import('../src/ui/m3/splitter.js');
  const a = kpiAlign({ left: 0, right: 1920 }, { left: 1486, right: 1916, width: 430 }, 1920);
  ok(a && a.w === 430 && a.mr === 4, `kpiAlign 기본: ${JSON.stringify(a)}`);
  const b = kpiAlign({ left: 0, right: 1600 }, { left: 1100.4, right: 1596.2, width: 495.8 }, 1600);
  ok(b && b.w === 496 && b.mr === 4, `kpiAlign 끌어서 넓힘: ${JSON.stringify(b)}`);
  ok(kpiAlign({ left: 0, right: 1000 }, { left: 0, right: 1000, width: 1000 }, 1000) === null, 'kpiAlign 좁은 화면 = null');
  ok(kpiAlign({ left: 0, right: 1920 }, { left: 0, right: 0, width: 0 }, 1920) === null, 'kpiAlign 결과창 숨김 = null');
}
{ // 1D 프로파일 세로 범위: 최저·목표보다 5% 아래를 10% 단위로 내림
  const { plotRange } = await import('../src/ui/m3/results-panel.js');
  const a = plotRange([{ ys: [1, 0.79, NaN, 0.9] }], 0.8), b = plotRange([{ ys: [1, 0.3] }], 0.8), c = plotRange([{ ys: [1, 0.95] }], null);
  ok(a.y0 === 70 && a.y1 === 102 && b.y0 === 20 && c.y0 === 90, `plotRange: ${[a.y0, b.y0, c.y0]}`); }
{ // 최적화·시뮬레이션 대시보드(순수)
  const { tileOf, evalSparkSvg, simPct, STAGES } = await import('../src/ui/m3/opt-dash.js');
  ok(STAGES.length === 3 && STAGES.map(([k]) => k).join() === 'position,milky,shape' && !/케이스/.test(JSON.stringify(STAGES)) && tileOf('milky') === 'milky' && tileOf('leds') === 'position' && tileOf('height') === 'position' && tileOf('shape') === 'shape' && tileOf('verify') === null && tileOf('housing') === 'housing', `4 타일(Milky · 기구 위치 · 기구 형상 · 케이스 면) · 단계 → 타일`);
  const sv = evalSparkSvg([{ label: 'a', Ulen: 0.7, Uwid: 0.6 }, { label: 'b', ok: false, why: '간섭' }, { label: 'c', Ulen: 0.82, Uwid: 0.81 }], 0.8, 0.8, 2);
  ok(sv.includes('od-l1') && sv.includes('od-d1') && sv.includes('od-best') && sv.includes('od-tg') && sv.includes('×'), '후보 그래프: 점·최고·목표·탈락(×)');
  ok(evalSparkSvg([], 0.8, 0.8).includes('후보 결과 없음'), '후보 없음');
  ok(simPct(0.04, 0.02) === 25 && simPct(0.02, 0.02) === 100 && simPct(0.01, 0.02) === 100 && simPct(NaN, 0.02) === 0, `진행률 = (목표/오차)² (${simPct(0.04, 0.02)})`); }
{ // 아래 칸 높이: 최소 120 · 3D·결과 칸 최소 240(+명령·상태줄 90) 남김
  const { clampDock } = await import('../src/ui/m3/splitter.js');
  ok(clampDock(250, 900) === 250 && clampDock(50, 900) === 120 && clampDock(800, 900) === 570 && clampDock(300, 400) === 120, `clampDock: ${[clampDock(250, 900), clampDock(50, 900), clampDock(800, 900), clampDock(300, 400)]}`); }
{ // 광경로 순위(순수): 기구 부품만 · 같은 경로 합침 · 비중 순
  const { topPaths, pathText } = await import('../src/ui/m3/opt-dash.js');
  const t = topPaths({ ':2>1': 50, 'R:2>1': 25, ':2>1>5': 10, 'R:2>1>2>1': 15 }, 3);
  ok(t.length === 3 && t[0].share === 0.6 && t[0].parts.join() === '2,1' && !t[0].refl && t[1].refl && pathText(t[0], ['a', 'b', 'c']) === 'LED → c → b → 관측면', `topPaths: ${JSON.stringify(t.map((x) => [x.parts.join('>'), x.refl, x.share]))}`); }
{ // 광경로 위 부품 — 기구 최적화 ③ 형상·② 케이스 대상 목록
  const { stageAvailability, tileConfigHtml, PATH_MIN } = await import('../src/ui/m3/autodesign-panel.js');
  const K = (kind, x = {}) => ({ material: { kind }, ...x }), M = { parts: [K('milky'), K('clear'), K('clear'), K('opaque'), K('opaque'), K('opaque', { untrace: true })], light: { kind: 'manual' }, observe: { faces: [] } };
  const non25 = [0, 0, 0.5, 1, 1, 1], all = stageAvailability(M, { non25 });
  ok(all.shape.parts.join() === '1,0' && all.housing.parts.join() === '3,4', '검출 전: 쓸 수 있는 부품 전체(추적 제외는 뺌)');
  const path = { shares: { 0: 0.4, 1: 1, 2: 0.9, 3: PATH_MIN / 2, 4: 0.3 } }, a = stageAvailability(M, { non25, path });
  ok(a.shape.parts.join() === '1,0' && a.shape.skip.join() === '2' && a.housing.parts.join() === '4', '검출 뒤: 광경로 위만 · 빛 많은 순 · 2.5D 아닌 부품은 skip · 1% 미만 뺌');
  const nonePath = { shares: {} }, none = stageAvailability(M, { non25, path: nonePath });
  ok(none.shape.ok && none.shape.fallback && none.shape.parts.join() === '1,0' && !none.housing.ok && /닿는/.test(none.housing.why), '광경로 표본이 후보를 놓치면 형상 가능한 전체 부품으로 대체');
  const st = { avail: a, sel: { shape: true, shapePart: 1, housing: true, housingPart: 4 }, running: null, names: ['커버', 'LGP', '렌즈', '벽', '케이스', '제외'], path };
  const hs = tileConfigHtml('shape', st).html, hh = tileConfigHtml('housing', st).html;
  ok(/LGP · 빛 100%/.test(hs) && hs.indexOf('LGP') < hs.indexOf('커버') && /value="2" disabled>렌즈 · 빛 90% · 2\.5D 아님/.test(hs) && !hs.includes('제외') && hs.includes('자동 검출'), '③ 목록: 빛 % · 많은 순 · 못 바꾸는 부품은 비활성');
  ok(/케이스 · 빛 30%/.test(hh) && !hh.includes('>벽') && hh.includes('자동 검출'), '② 목록: 빛이 닿는 불투명 부품만');
  const hf = tileConfigHtml('shape', { ...st, avail: none, path: nonePath }).html;
  ok(hf.includes('형상 변경 가능한 부품 전체') && hf.includes('LGP') && !hf.includes('빛 0%'), '대체 목록 안내 · 0% 표시는 생략');
  ok(tileConfigHtml('shape', { ...st, avail: all, path: null }).html.includes('검출 전'), '검출 전 안내');
}
{ // 큰 도면 Worker 수 제한: 어떤 크기에서도 예산을 넘지 않음 · 보통 도면은 제한 없음 · 최소 1개
  const { sceneWorkerLimit: f, SCENE_BUDGET: B, SCENE_BYTES_PER_TRI: b } = await import('../src/ui/m3/pool.js');
  ok(f(50, 15) === 15 && f(5e5, 15) === 15 && f(1.1e6, 15) === 12 && f(3e6, 15) === 4 && f(5e7, 15) === 1 && f(0, 15) === 15 && f(50, 3) === 3, `Worker 수: 50만 ${f(5e5, 15)} · 110만 ${f(1.1e6, 15)} · 300만 ${f(3e6, 15)} · 5000만 ${f(5e7, 15)}`);
  ok([1e5, 1e6, 2e6, 5e6, 1e7].every((t) => f(t, 15) * t * b <= B), '예산(4 GB) 안');
}

{ // 1D 곡선 다듬기: 칸이 많을 때만 · LED 리플 높이 유지 · 노이즈 감소 · 원자료 불변
  const { smoothCurve, smoothHalf, sgGain, ledGapCells, profileTxt } = await import('../src/ui/m3/results-panel.js');
  ok(smoothHalf(39, 8) === 0 && smoothHalf(11, null) === 0 && smoothHalf(77, null) === 2 && smoothHalf(77, 3) === 0, '칸 < 40 = 안 함(폭 방향) · LED 모르면 5칸 · 5칸으로도 리플이 깎이면 안 함');
  const a = smoothHalf(77, 7.7), b = smoothHalf(232, 23);
  ok(a >= 2 && b > a && sgGain(a, 7.7) >= 0.95 && sgGain(b, 23) >= 0.95, `저화질 간격 7.7칸 → 반폭 ${a} (높이 ${(sgGain(a, 7.7) * 100).toFixed(1)}%) · 고화질 23칸 → 반폭 ${b}`);
  let sd = 5; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296, gs = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
  const N = 400, P = 8, clean = Array.from({ length: N }, (_, i) => 0.88 + 0.12 * Math.cos((2 * Math.PI * i) / P)), noisy = clean.map((v) => v + 0.02 * gs()), m = smoothHalf(N, P), sm = smoothCurve(noisy, m);
  const rng = (y) => Math.max(...y) - Math.min(...y), rms = (y) => Math.sqrt(y.slice(20, N - 20).reduce((t, v, i) => t + (v - clean[i + 20]) ** 2, 0) / (N - 40));
  const pure = smoothCurve(clean, m);
  ok(rng(pure.slice(20, N - 20)) / rng(clean) >= 0.95, `깨끗한 리플 높이 ${(rng(pure.slice(20, N - 20)) / rng(clean) * 100).toFixed(1)}% 유지`);
  ok(rms(sm) < 0.8 * rms(noisy), `노이즈 감소 ${rms(noisy).toFixed(4)} → ${rms(sm).toFixed(4)}`);
  const line = Array.from({ length: 50 }, (_, i) => 0.2 + 0.01 * i), sl = smoothCurve(line, 3);
  ok(sl.every((v, i) => Math.abs(v - line[i]) < 1e-12), '직선·기울기는 그대로(끝단 어두움을 왜곡 안 함)');
  const gap = [0.5, 0.6, 0.7, NaN, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.9, 0.8], sg = smoothCurve(gap, 2);
  ok(Number.isNaN(sg[3]) && sg[0] === 0.5 && sg[2] === 0.7 && sg[4] === 0.5 && sg[5] === 0.6 && Number.isFinite(sg[6]), 'NaN 그대로 · 끝·끊김 옆은 원자료');
  ok(ledGapCells([10, 10, 30, 50, 55], 1) === 5 && ledGapCells([10], 1) === null && ledGapCells([], 1) === null, 'LED 간격: 2열 중복 빼고 가장 좁은 간격');
  const t = profileTxt([{ title: 'x', v: { curves: [{ name: 'A', ys: [0.8, 1], draw: [0.5, 0.5] }], opt: { x0: 0, x1: 2, xl: 's (mm)' } } }]);
  ok(t.includes('80.00') && t.includes('100.00') && !t.includes('50.00'), 'CSV = 원자료(다듬은 값이 아님)');
}

{ // 원설계 대비 LED 변경
  const { ledChange, pitchOf, pitchText, ledDeltaText } = await import('../src/ui/m3/led-change.js');
  const { ledChangeHtml } = await import('../src/ui/mech3d-light-panel.js');
  const grid = (n, p, e = 0, w = 0) => Array.from({ length: n }, (_, i) => ({ s: e + i * p, w, n: i }));
  const same = ledChange(grid(5, 10), grid(5, 10));
  ok(!same.changed && same.rows.every((r) => r.state === 'same') && ledChangeHtml(same).includes('원설계 그대로') && ledDeltaText(same.rows[0]) === '', '그대로 = 변경 없음');
  const mv = ledChange(grid(3, 10), [{ s: 0, w: 0 }, { s: 12, w: 0 }, { s: 20, w: -2 }]);
  ok(mv.moved === 2 && mv.added === 0 && mv.removed === 0 && ledDeltaText(mv.rows[1]) === '+2' && ledDeltaText(mv.rows[2]) === '폭 −2', '옮김: 거리·폭 표시');
  const real = [7.25, 25.25, 46.75, 71.5, 91.5, 117.25, 141.5, 162.75, 187.75, 212.25, 237.25, 258.5, 282.75, 308.5, 328.5, 353.25, 374.75, 392.75].map((s, n) => ({ s, w: -12, n }));
  const big = ledChange(grid(40, 10, 5), real), h = ledChangeHtml(big);
  ok(big.changed && big.nOrig === 40 && big.nCur === 18 && !big.pitchCur.uniform && h.includes('원설계에서 변경됨') && h.includes('40개 · 피치 10 mm') && h.includes('18개 · 피치 18~25.8 mm (간격 불규칙)'), `실제 도면: ${pitchText(big.pitchOrig)} → ${pitchText(big.pitchCur)}`);
  ok(big.moved + big.added === 18 && big.removed + big.moved === 40, `개수 맞음: 옮김 ${big.moved} · 추가 ${big.added} · 없어짐 ${big.removed}`);
  ok(pitchOf(grid(2, 7)).uniform && pitchOf(grid(1, 7)).p === null && ledChangeHtml(null) === '', '간격 요약 · 기준 없음');
  // treeNodes = 위 lightOpen 감싸개
  const M = { parts: [], groups: [], contacts: [], observe: { faces: [], targetLen: 0.8, targetWid: 0.8 }, light: { kind: 'manual', spec: { beam: 120 }, manual: { count: 18, pitch: 22.7, rows: 1 } } };
  const nd = treeNodes(M, { hidden: [], fold: {}, multi: [], ledChange: big }, undefined, []).find((x) => x.id === 'leds');
  ok(nd.chg && JSON.stringify(nd).includes('원설계 40 → 18개'), '트리: 변경 표시');
}

{ // 창을 열 때 화면 안으로: 아래가 나가면 올림 · 화면보다 크면 줄임
  const { fitRect: g } = await import('../src/ui/m3/monitor.js');
  const a = g({ x: 53, y: 158, w: 963, h: 696 }, 1024, 768), b = g({ x: 0, y: 0, w: 5000, h: 5000 }, 1000, 700), c = g({ x: null, y: 80, w: 500, h: 300 }, 1000, 700);
  ok(a.y + a.h <= 760 && a.h === 696 && a.x + a.w <= 1016, `아래가 나가면 올림: y ${a.y}`);
  ok(b.w === 984 && b.h === 684 && b.x === 8 && b.y === 8 && c.x === 492 && c.y === 80, '너무 크면 줄임 · 위치 없으면 오른쪽');
}
{ // 창 크기 조절: 8방향 · 반대쪽은 제자리 · 최소 크기
  const { resizeRect: f } = await import('../src/ui/m3/monitor.js');
  const s0 = { x: 100, y: 100, w: 500, h: 400 }, q = (r) => [r.x, r.y, r.w, r.h].join();
  ok(q(f(s0, 'e', 50, 0)) === '100,100,550,400' && q(f(s0, 's', 0, 30)) === '100,100,500,430', '오른쪽·아래 = 크기만');
  ok(q(f(s0, 'w', 50, 0)) === '150,100,450,400' && q(f(s0, 'n', 0, -40)) === '100,60,500,440', '왼쪽·위 = 반대쪽 제자리');
  ok(q(f(s0, 'nw', 10, 10)) === '110,110,490,390' && q(f(s0, 'se', -5, 5)) === '100,100,495,405' && q(f(s0, 'ne', 5, 5)) === '100,105,505,395' && q(f(s0, 'sw', 5, 5)) === '105,100,495,405', '모서리 4곳');
  ok(q(f(s0, 'w', 900, 0, 320, 160)) === '280,100,320,400' && q(f(s0, 'n', 0, 900, 320, 160)) === '100,340,500,160' && q(f(s0, 'e', -900, 0, 320, 160)) === '100,100,320,400', '최소 크기에서 멈추고 반대쪽은 그대로');
}
{ // Milky 표 적용 단추 값 = 표 값 그대로(1.525 가 1.52 로 반올림되면 줄을 못 찾았음)
  const { milkyTableHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const h = milkyTableHtml([{ milky: 1.025, Ulen: 0.7, Uwid: 0.8, eff: 0.2 }, { milky: 1.525, Ulen: 0.7, Uwid: 0.8, eff: 0.2 }, { milky: 2.5, Ulen: 0.7, Uwid: 0.8, eff: 0.2 }], 2.5, {});
  ok(h.includes('<td>1.53</td>') && h.includes('<td>1.03</td>') && h.includes('data-v="1.525"') && h.includes('data-v="1.025"'), '버튼 값이 표 값과 정확히 같음');
}

{ // 상세 검토 = 의미 있는 후보만(2026-12-15 사용자) — 1%p 이상 좋아진 후보와 ★, 나머지는 접어 둠
  const { keyEvals, keyTableHtml } = await import('../src/ui/m3/opt-dash.js');
  const e = (bi, label, u, o = {}) => ({ bi, label, Ulen: u, Uwid: 0.9, ok: true, ...o });
  const t = { evals: [e(1, 'a', 0.5), e(1, 'b', 0.4), e(2, 'c', 0.505), e(3, 'd', 0.6), e(3, 'd2', 0.59), e(4, 'f', 0.55), e(5, 'g', 0.605), e(6, 'est', 0.9, { est: true }), e(7, 'x', 0.95, { ok: false })] };
  ok(keyEvals(t, 0.8, 0.8).map((q) => q.label).join() === 'a,g', `1%p 안쪽 차이면 ★ 하나로 (${keyEvals(t, 0.8, 0.8).map((q) => q.label).join()})`);
  const t2 = { evals: [...t.evals, e(8, 'h', 0.72), e(9, 'i', 0.6)] }, K = keyEvals(t2, 0.8, 0.8).map((q) => q.label).join();
  ok(K === 'a,d,h', `좋아진 순서만: ${K}`);
  const h = keyTableHtml(t2, 0.8, 0.8, 'milky'), top = h.split('<details')[0];
  ok((top.match(/class="fb-tr[ "]/g) ?? []).length === 3 && /★/.test(top) && />7</.test(top), '처음 보이는 표 = 3줄 · 묶음 번호는 전체 표와 같음');
  ok(/<details[^>]*data-keep="all-milky"[^>]*><summary[^>]*>외 7개 후보/.test(h) && h.includes('>f<') && !/<details/.test(keyTableHtml({ evals: [e(1, 'a', 0.5), e(2, 'b', 0.7)] }, 0.8, 0.8, 'milky')), '나머지는 접어 둠(지우지 않음) · 더 없으면 접는 칸도 없음');
}
{ // 용어: 노이즈로 통일(2026-11-03)
  const { readFileSync, readdirSync, statSync } = await import('node:fs');
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.(js|html)$/.test(f) ? [p] : []; });
  const bad = walk('src').filter((p) => /(?<!붙)\uC7A1\uC74C/.test(readFileSync(p, 'utf8')));
  if (bad.length) throw new Error(`src 에 옛 용어 남음 ${bad.slice(0, 3).join()}`);
}
{ // 부품 리스트 정리(2026-11-03): 관측면 맨 위 · 목표 노드 없음 · LED 줄 = 원설계 대비 Δx Δy Δz 만
  const { ledDeltaXYZ, ledChange } = await import('../src/ui/m3/led-change.js');
  const N0 = treeNodes(M, { node: null, line: { kind: 'line', length: 100, width: 7 }, hidden: [], hideLeds: false });
  ok(N0[0].id === 'obs' && N0[0].grp0 && N0[0].badge === '100×7 mm' && N0[0].tip.includes('목표 80/80%') && !N0.some((n) => n.id === 'target') && N0.filter((n) => n.id === 'obs').length === 1, `관측면 맨 위 · 목표 포함: ${N0[0].badge}`);
  const c = ledChange([{ s: 0, w: 0, pos: [0, 0, 0] }, { s: 10, w: 0, pos: [10, 0, 0] }], [{ s: 0, w: 0, pos: [0, 0, 0], n: 0 }, { s: 12, w: -1, pos: [12, 0, -1], n: 1 }, { s: 40, w: 0, pos: [40, 0, 0], n: 2 }]);
  ok(ledDeltaXYZ(c.rows[0]) === '' && ledDeltaXYZ(c.rows[1]) === 'Δx +2 Δz −1' && ledDeltaXYZ(c.rows[2]) === '추가' && ledDeltaXYZ(null) === '', `Δ 표시: ${ledDeltaXYZ(c.rows[1])}`);
  ok(ledDeltaXYZ({ state: 'same', d: [0, 0, 3] }) === 'Δz +3', '높이만 바뀌어도 표시');
}
{ // 목표 근처(2026-11-04): 차이가 표준오차의 2배보다 작으면 통과·미달을 가르지 않음
  const { uVerdict, judgeStats } = await import('../src/engine/mech3d/tally.js');
  const { flowState } = await import('../src/ui/m3/command-bar.js');
  ok(uVerdict(0.7925, 0.8, 0.004) === 'near' && uVerdict(0.8027, 0.8, 0.004) === 'near' && uVerdict(0.75, 0.8, 0.004) === 'bad' && uVerdict(0.85, 0.8, 0.004) === 'ok', '실측 3회 값은 모두 근처, 먼 값은 그대로');
  ok(uVerdict(0.795, 0.8, null, 0.005) === 'near' && uVerdict(0.79, 0.8, null, 0.005) === 'bad', '표준오차 없으면 노이즈로');
  ok(uVerdict(0.799, 0.8) === 'bad' && uVerdict(0.8, 0.8) === 'ok' && uVerdict(NaN, 0.8) === '', '노이즈를 모르면 지금처럼');
  const O = { targetLen: 0.8, targetWid: 0.8 };
  ok(judgeStats({ Ulen: 0.75, seLen: 0.004, Uwid: 0.801, seWid: 0.004 }, O).all === 'bad' && judgeStats({ Ulen: 0.802, seLen: 0.004, Uwid: 0.84, seWid: 0.004 }, O).all === 'near' && judgeStats({ Ulen: 0.85, seLen: 0.004, Uwid: 0.84, seWid: 0.004 }, O).all === 'ok', '하나라도 미달 = 미달, 아니면 하나라도 근처 = 근처');
  const f = flowState({ state: 'done' }, { Ulen: 0.802, seLen: 0.004, Uwid: 0.84, seWid: 0.004 }, { observe: O });
  ok(f.sim.cls === 'near' && f.sim.text.includes('목표 근처') && f.opt.text.includes('목표 근처'), `상단 표시: ${f.sim.text} / ${f.opt.text}`);
  const j = judgeText(0.802, 0.8, 0.004); ok(j.cls === 'near' && j.text.includes('근처') && j.text.includes('±0.8%p'), `결과 판: ${j.text}`);
ok(judgeText(0.3, 0.8, null, 0.2).cls === 'busy' && /판정 보류/.test(judgeText(0.3, 0.8, null, 0.2).text) && judgeText(0.85, 0.8, null, 0.01).cls === 'ok', '계산 초반(노이즈 큼) = 빨간 미달 대신 판정 보류');
}
{ // 진행 줄·지표 숫자 맞추기(2026-11-12 평가 1·4·9)
  const { STAGES, monitorHtml, applyProgress } = await import('../src/ui/m3/opt-dash.js');
  const T = () => ({ status: 'wait', frac: 0, evals: [], text: '' }), mk = () => ({ tiles: Object.fromEntries(STAGES.map(([k]) => [k, T()])), seq: [], tgLen: 0.8, tgWid: 0.8, cur: null, note: '', before: { Ulen: 0.7, Uwid: 0.7, eff: 0.66 } });
  const S = mk(); applyProgress(S, 'ledsRef', 0.4, '위치 계산용 기준 Milky 찾기 (Milky 1.5)');
  const chip = (h) => h.match(/<b>기준 Milky<\/b>.*?class="om-sv"[^>]*>([^<]*)<\/span>/)?.[1];
  ok(S.refFrac === 0.4 && S.tiles.position.status === 'wait' && chip(monitorHtml(S, 5)) === '40.0%' && /위치 계산용 기준 Milky/.test(monitorHtml(S, 5)), `기준 Milky 찾기 = 진행 줄 따로 칸(① 위치는 대기): ${chip(monitorHtml(S, 5))}`);
  ok(/<b>현재안<\/b><span>✓<\/span>/.test(monitorHtml(S, 5)), '다음 단계로 넘어가면 현재안 = 완료(후보가 아직 없어도)');
  applyProgress(S, 'leds', 0, 'LED 후보 위치 추적');
  ok(chip(monitorHtml(S, 5)) === '완료' && !chip(monitorHtml(mk(), 5)), '위치 계산이 시작되면 기준 Milky = 완료 · 그 단계가 없으면 칸 없음');
  const E = mk(); E.seq = [{ k: 'milky', label: 'Milky 2', Ulen: 0.85, Uwid: 0.84, eff: 0.6 }];
  const eh = monitorHtml(E, 5), effTxt = eh.match(/<span class="om-ue" title="([^"]*)">효율 ([^<]*)</)?.slice(1).reverse();   // 2026-11-17: 그래프 제목 줄 · 시작→변화 = 마우스
  ok(effTxt?.[0] === '≈60.0%' && /시작 66\.0%/.test(effTxt[1]) && /▼6\.0%p/.test(effTxt[1]), `진행 중 광 효율 = 지금까지 최고안의 대략값: ${effTxt?.[0]} ${effTxt?.[1]}`);
  const P = { ...mk(), stopped: true, partial: { done: ['leds'] } }, ph = monitorHtml(P, 5);
  ok(/data-adpartial/.test(ph) && /끝난 항목\(LED 배치\)/.test(ph) && /정밀 판정/.test(ph) && !/data-adpartial/.test(monitorHtml({ ...mk(), stopped: true }, 5)), '중지 후 = 끝난 항목까지 반영한 안 정밀 판정 단추(끝난 항목이 있을 때만)'); }
{ // 전체 판정이 근처면 설명 문장도 근처로(엔진 사유의 '미달'이 남지 않게) · 하나라도 미달이면 그대로
  const { STAGES, monitorHtml } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', text: '' }]));
  const S = { tiles, seq: [], tgLen: 0.8, tgWid: 0.8, ended: false, endSec: 10, note: '균일도 최고 Milky 1.5에서도 길이 균일도 0.80 · 폭 균일도 0.84 — 목표 0.80 / 0.80 미달 · 한계: 길이 방향', b0: {} };
  const near = monitorHtml({ ...S, final: { Ulen: 0.799, seLen: 0.004, Uwid: 0.84, seWid: 0.004 } }, 10), say = near.match(/om-say">([\s\S]*?)<\/div>/)[1];
  ok(!say.includes('목표') && !say.includes('0.80'), `끝나면 판정 문장 없음(결과 카드에): ${say.replace(/<[^>]+>/g, '').slice(0, 90)}`);
  const bad = monitorHtml({ ...S, final: { Ulen: 0.7, seLen: 0.004, Uwid: 0.84, seWid: 0.004 } }, 10), bsay = bad.match(/om-say">([\s\S]*?)<\/div>/)[1]; ok(!bsay.includes('0.70'), '미달도 값 반복 없음'); }
{ // 광원 접기 · 관측면 창 ②·③ 번호 · 목표 꼭 입력
  const base = { parts: [], observe: { faces: [], targetLen: 0.8, targetWid: 0.8 }, light: { kind: 'manual', spec: { beam: 120 }, manual: { count: 3, pitch: 0, rows: 1 } }, checks: {} };
  const open = treeNodes(base, { node: null, line: null }), shut = treeNodes(base, { node: null, line: null, fold: { light: true } });
  ok(open.find((n) => n.id === 'light').fold === 'open' && open.some((n) => n.id === 'leds') && shut.find((n) => n.id === 'light').fold === 'closed' && !shut.some((n) => n.id === 'leds'), '광원 접으면 LED 줄 숨김');
  ok(treeNodes({ ...base, light: { ...base.light, kind: 'none' } }, { node: null, line: null }).find((n) => n.id === 'light').fold === undefined, '광원 없음 = 접기 없음');
}
{ // 실행 · 일시정지 · 중지 단추(2026-11-04)
  const { simCtl, optCtl } = await import('../src/ui/m3/run-ctl.js');
  const on = (c) => ['run', 'pause', 'stop'].filter((k) => c[k]).join();
  ok(on(simCtl({ state: 'running' })) === 'pause,stop' && on(simCtl({ state: 'paused' })) === 'run,stop' && on(simCtl({ state: 'paused', stopped: true })) === 'run' && on(simCtl({ state: 'done' })) === 'run' && on(simCtl(null)) === 'run' && on(simCtl({ state: 'running' }, true)) === '', '시뮬레이션 단추 상태');
  ok(simCtl({ state: 'paused' }).runTitle === '이어서 계산' && simCtl({ state: 'done' }).runTitle === '처음부터 계산', '실행 = 일시정지면 이어서, 아니면 처음부터');
  ok(on(optCtl({ running: true })) === 'pause,stop' && on(optCtl({ running: true, paused: true })) === 'run,stop' && on(optCtl({})) === 'run' && on(optCtl({ canRun: false })) === '' && optCtl({ hasResult: true }).runTitle.includes('버리고'), '최적화 단추 상태');
}
{ // 적용 전 결과가 있으면 다시 실행 전에 물음
  const { rerunAsk, optCtl } = await import('../src/ui/m3/run-ctl.js');
  const q = rerunAsk({ Ulen: 0.8302, Uwid: 0.7421 });
  ok(q.includes('83') && q.includes('74') && q.includes('버리고') && rerunAsk(null).includes('버리고') && optCtl({ hasResult: true }).runTitle.includes('확인'), `확인 문구: ${q.replace('\n', ' ')}`);
}
{ // 상단 단계 1~5: 끝나도 순서 번호는 늘 보임(✓ 는 작은 표시로) · 단계 칸이 줄 폭을 채움(2026-12-21 사용자: 빈 공간이 있어 완결돼 보이지 않음)
  const { readFileSync } = await import('node:fs'), cb = readFileSync(new URL('../src/ui/m3/command-bar.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  ok(!/textContent = [^;]*'✓'/.test(cb), '단계 번호를 ✓ 로 바꾸지 않음');
  ok(!/\.m3-step\.done i::after/.test(css) && /\.m3-cmd \.m3-step\.done::after\s*\{[^}]*content:\s*"✓"/.test(css), '끝난 단계 = 번호는 깨끗이, ✓는 글자 칸 오른쪽 끝(2026-12-21 사용자)');
  { const tail = css.slice(css.lastIndexOf('/* 단계 칸 = 글자 길이만큼'));
    ok(/\.m3-cmdrow > \.m3-cmd > \.m3-step\s*\{[^}]*flex-grow:\s*0/.test(tail) && /\.m3-cmdrow \.m3-arrow[^{]*\{[^}]*display:\s*inline/.test(tail), '단계 칸 = 글자 길이만큼, 화살표는 늘 보이고 칸은 붙임(2026-12-21 사용자)');
    ok(/--uniform-run:\s*#6b7280/.test(tail) && /--uniform-run-bg:\s*#6b7280/.test(tail), '계산 중 = 회색(초록은 완료 표시와 헷갈림, 2026-12-21 사용자)'); }
  { const m = css.match(/\.m3-sec-res\s*\{[^}]*padding:\s*0 \d+px 0 (\d+)px/); ok(m && +m[1] >= 20, '단계 칸과 "현재 결과" 사이 여유 ≥ 20px(2026-12-21 사용자)'); }
  ok(/data-c="led"[^>]*title="[^"]*자동[^"]*"[^>]*><i>1<\/i> 광원\(LED\) 지정<\/button>/.test(cb) && !/<i>1<\/i> LED 지정/.test(cb), '① 단계 이름 = 광원(LED) 지정, 자동 선택 설명은 도움말(2026-12-21 사용자)');
  { const tips = ['led', 'obs', 'sim', 'opt'].map(k => (cb.match(new RegExp(`data-c="${k}"[^>]*title="([^"]*)"`)) || [])[1] || '');
    ok(tips.every(t => t && t.length <= 45), '단계 도움말 = 핵심만, 45자 이내(2026-12-21 사용자): ' + tips.map(t => t.length).join('/'));
    ok(/관측면|보는 면/.test(tips[1]) && /균일도/.test(tips[1]) && !/Receiver|Reciever/i.test(cb), '② 도움말 = 보는 면·균일도, Receiver 없음');
    ok(/tt = `목표 균일도/.test(cb), '③ 도움말 = 목표 균일도 + 지금 값(잘린 글 전체)'); }
  ok(/#mech3d-wrap \.m3-cmd \.m3-step\.done\s*\{[^}]*box-shadow:\s*inset 0 0 0 1\.5px var\(--m3-ok\)/.test(css) && /#mech3d-wrap \.m3-cmd \.m3-flow\.done i\s*\{[^}]*background:\s*var\(--m3-ok\)/.test(css), '끝난 단계 = 초록 테두리 + 초록 번호 원(④⑤ 포함, 2026-12-21 사용자)');
  { const tail = css.slice(css.lastIndexOf('/* ④⑤도 ①②③과 같은 색'));
    ok(/--step-sim:\s*var\(--m3-mut\);\s*--step-opt:\s*var\(--m3-mut\)/.test(tail) && /\.m3-flow\[data-c\]\s*\{\s*--step:\s*#cfd6e0/.test(tail) && /\.m3-next\.opt[^{]*\{[^}]*background:\s*var\(--m3-acc\)/.test(tail), '④⑤ 단계 색(파랑·주황) 없음 — ①②③과 같은 색(2026-12-21 사용자)'); }
  { const tail = css.slice(css.lastIndexOf('/* 남는 폭 = 반은 화살표 사이'));
    ok(/\.m3-cmdrow > \.m3-cmd\s*\{[^}]*flex:\s*1 1 auto/.test(tail) && /\.m3-cmdrow > \.m3-cmd > \.m3-arrow\s*\{[^}]*flex:\s*1 1 0/.test(tail) && /\.m3-cmdrow > \.m3-cmd::after\s*\{[^}]*flex:\s*4 1 0/.test(tail), '남는 폭 = 반은 화살표 사이, 반은 끝 여백(2026-12-21 사용자)'); }
  ok(!/fillText\('예상 점등/.test(readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8')), '2D 점등 보기 그림 위 왼쪽 위 안내 글씨 없음(2026-12-21 사용자)');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(/class="m3-sec"[^>]*>진행 단계</.test(cb), '단계 줄 왼쪽 제목 = 진행 단계(2026-12-21 사용자)');
  ok(/class="m3-sec m3-sec-res"[^>]*>현재 결과<\/span><div id="m3-kpi"/.test(html), '결과 칸 왼쪽 제목 = 현재 결과(2026-12-21 사용자)');
  ok(/\.m3-kpi\.m3-kpi-al\s*\{[^}]*flex:\s*0 1 auto[^}]*min-width:\s*min-content/.test(css) && /\.m3-cmdrow > \.m3-cmd\s*\{[^}]*min-width:\s*min-content/.test(css), '결과 칸을 넓혀도 단계 칸(⑤ 최적화)을 덮지 않음 — 모자라면 결과 칸이 줄어듦(2026-12-21 사용자)');
}
{ // 창 제목 단계 표시: 번호 + 초록
  const { setStepMark } = await import('../src/ui/m3/run-ctl.js');
  const cls = new Set(), mk = { textContent: '4', classList: { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)) } };
  setStepMark(mk, 4, true); ok(mk.textContent === '4' && cls.has('done'), '끝나도 번호는 그대로 + 초록(2026-12-21 사용자: 순서 숫자는 늘 보이게)');
  setStepMark(mk, 4, false); ok(mk.textContent === '4' && !cls.has('done'), '다시 계산하면 번호');
  setStepMark(null, 4, true);
}
{ // LED 가 없거나 읽는 중이면 실행 단추를 막음
  const { autoCardHtml, stageAvailability } = await import('../src/ui/m3/autodesign-panel.js');
  const base = { avail: { milky: { ok: true } }, sel: { milky: true }, running: null };
  const go = autoCardHtml(base), wait = autoCardHtml({ ...base, noLed: 'LED 도면을 읽는 중' });
  ok(!go.includes('읽는 중') && wait.includes('LED 도면을 읽는 중'), '준비 전에는 이유 표시');
}
{ // 2D 최저 위치 점: 그림 크기에 맞춤, 2~5 px
  const { minDotR, MIN_COLOR, MAX_COLOR, showMax } = await import('../src/ui/m3/results-panel.js');
  ok(MAX_COLOR === '#e5484d' && showMax({ relNoise: 0.02 }) && !showMax({ relNoise: 0.08 }) && !showMax(null) && !showMax({ empty: true, relNoise: 0.01 }), '최고점 = 빨간 고리 · 노이즈 5% 넘으면 숨김');
  ok(minDotR(40, 30) === 1.5 && minDotR(100, 100) === 2 && minDotR(800, 400) === 3.5 && minDotR(800, 400, 2) === 7 && MIN_COLOR === '#1769ff', `최저점 = 파란 점: ${minDotR(40, 30)} ${minDotR(100, 100)} ${minDotR(800, 400)} ${MIN_COLOR}`);
}
{ // 광원·LED 우클릭 메뉴
  const { treeCtxItems } = await import('../src/ui/m3/feature-tree.js');
  const keys = (M, S, id, o) => treeCtxItems(M, S, id, o).map((x) => x.k).join();
  const step = { light: { kind: 'step', step: { emitters: [{}], leds: [0], excluded: [] } } }, none = { light: { kind: 'none' } }, mech = { light: { kind: 'step', step: { emitters: [{}], leds: [0], fromMech: [1] } } }, virt = { light: { kind: 'step', step: { emitters: [{}], leds: [0], virtual: { positions: [] } } } }, man = { light: { kind: 'manual' } };
  ok(keys(none, {}, 'light') === 'ledAuto,ledClick', '광원 없음 = 자동·수동');
  ok(keys(step, {}, 'light') === 'ledAuto,ledClick,ledFace,ledOut,eye,fold' && keys(mech, {}, 'light').includes('ledClear') && !keys(virt, {}, 'light').includes('ledFace') && !keys(man, {}, 'light').includes('eye'), '광원 메뉴는 상태에 맞게');
  ok(keys(step, { hiddenLeds: [1] }, 'leds') === 'eye,ledShowAll,fold' && keys(step, {}, 'leds') === 'eye,fold', 'LED ×n 메뉴');
  const lab = (M, o) => treeCtxItems(M, {}, 'led:0', o).find((x) => x.k === 'ledOff')?.label;
  ok(lab(step) === '이 LED 빛 끄기' && lab(step, { excluded: true }) === '이 LED 빛 다시 켜기' && lab(virt) === '이 LED 삭제' && lab(man) === undefined, 'LED 한 개 메뉴');
}
{ // 2D 우클릭 메뉴
  const { mapMenuItems } = await import('../src/ui/m3/results-panel.js');
  const K = (a, b) => mapMenuItems(a, b).map((x) => x.k).join();
  ok(K(true, false) === 'mapCsv,pinCsv,png,copy' && mapMenuItems(true, true)[1].label.startsWith('선택 선') && mapMenuItems(false, true)[1].label.startsWith('이 위치') && K(false, false) === 'mapCsv,png,copy', '2D 전체 데이터 · 선택 선 있으면 CSV · 없으면 누른 자리 · 여백이면 전체·이미지');
  const { plotMenuItems } = await import('../src/ui/m3/results-panel.js');
  ok(plotMenuItems('길이 방향 1D').map((x) => x.k).join() === 'csv,png,copy' && plotMenuItems('길이 방향 1D')[0].label === '길이 방향 1D 데이터 CSV 저장', '1D 메뉴');
}
{ // 기구 최적화 그래프 2개 · 진행 막대
  const { factorChartSvg, monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const seq = [{ k: 'milky', label: 'Milky 1', Ulen: 0.7, Uwid: 0.9 }, { k: 'milky', label: 'Milky 2', Ulen: 0.82, Uwid: 0.84 }, { k: 'milky', label: 'Milky 3', Ulen: 0.75, Uwid: 0.86 }];
  const S = { tgLen: 0.8, tgWid: 0.8, seq, before: { Ulen: 0.6, Uwid: 0.7 }, overall: 0.44, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])) };
  const g = factorChartSvg(S, S.before, 600, 220);
  // 2026-11-25 사용자: 그래프 2개 → 하나(가로 = 길이 균일도, 세로 = 폭 균일도) — 점을 찍어 가며 최적화 길이 그려짐
  ok((g.match(/<svg/g) ?? []).length === 1 && /길이 균일도/.test(g) && /폭 균일도/.test(g) && g.includes('od-xy') && g.includes('② 확산도(Milky)') && (g.match(/class="od-cand/g) ?? []).length === 3 && g.includes('<title>후보 2'), '그래프 1개(길이×폭): 후보 점 3개 · 항목 이름 · 마우스 값');
  ok(factorChartSvg({ ...S, seq: [] }, {}, 600, 220).includes('후보를 시험하면'), '후보 전 안내');
  ok(g.includes('<title>목표 영역 · 길이 80% · 폭 80% 이상') && (g.match(/class="od-ax od-ax-tg"[^>]*>80%</g) ?? []).length === 2 && g.includes('od-goal') && g.includes('시작 60.0% · 70.0%') && /시험한 후보 3개/.test(g), '목표 영역(오른쪽 위) · 시작점 · 후보 수');
  ok((g.match(/class="od-path q"/g) ?? []).length === 2 && !/od-path v/.test(g) && (g.match(/class="od-up"/g) ?? []).length === 2, '최고안이 바뀐 자리를 잇는 최적화 길(빠른 계산 = 점선) · 갱신 표시');
  // 2026-11-25 사용자: 검토 내용은 점, 유력한 길은 점선(빠른 계산) → 실선(정밀 판정)
  ok((factorChartSvg({ ...S, final: { Ulen: 0.85, Uwid: 0.86 } }, S.before, 600, 220).match(/class="od-path v"/g) ?? []).length === 1, '정밀 판정(최종)까지는 실선');
  { const gf = factorChartSvg({ ...S, final: { Ulen: 0.7886, Uwid: 0.8 } }, S.before, 600, 220);
    ok(!g.includes('최종') && gf.includes('최종 78.8% · 80.0%') && (gf.match(/class="od-final"/g) ?? []).length === 1, '최종 판정 값 = ◆ 하나(길이·폭)'); }
  { const { chartHtml, chartHeight } = await import('../src/ui/m3/opt-dash.js'), L = chartHtml();
    ok(/오른쪽 위로 갈수록 좋음/.test(L) && /시험한 후보/.test(L) && /최적화 길/.test(L) && /최종 판정/.test(L) && /대략값/.test(L), '그래프 툴팁이 뜻을 말함');
    ok(chartHeight(600) === 150 && chartHeight(300) === 160, `높이(2026-12-15 사용자: 더 작게): ${chartHeight(600)} · 좁을 때 ${chartHeight(300)}`); }
  { // 2026-12-15 사용자: 작아도 잘 보이게 — 범례·올린 폭은 그림 위 한 줄(그림 안 글과 안 겹침), 시작·최종 글은 서로·최종 표시와 안 겹침
    const gf = factorChartSvg({ ...S, seq: [...seq, { k: 'shape', label: 'a', Ulen: 0.83, Uwid: 0.85 }], final: { Ulen: 0.62, Uwid: 0.71 } }, S.before, 400, 150);
    const top = +gf.match(/class="od-frame"[^>]* y="([\d.]+)"/)[1], ls = [...gf.matchAll(/class="od-lb[^"]*" x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)">([^<]*)</g)].map((m) => ({ x: +m[1], y: +m[2], a: m[3], t: m[4] }));
    ok([...gf.matchAll(/class="od-upl[^>]* y="([\d.]+)"/g)].every((m) => +m[1] < top) && (gf.match(/class="od-upl/g) ?? []).length === 2, '범례·올린 폭 = 그림 위 한 줄');
    ok(ls.length === 2 && Math.abs(ls[0].y - ls[1].y) >= 11 && ls.every((l) => l.y > top && l.y < 150), `시작·최종이 붙어 있어도 글이 안 겹침 (${ls.map((l) => `${l.t}@${l.x},${l.y}`).join(' | ')})`); }
  { // 2026-12-15 사용자: 그래프 ↔ 아래 상세 검토 표가 서로 맞게 — 같은 번호 배지 · 같은 data-ev
    // 모두 잇지 않고 변화가 큰(1%p 이상) 항목의 최고안만(같은 날 사용자)
    const { pushEvals, factorBoardHtml } = await import('../src/ui/m3/opt-dash.js');
    const Q = { tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.4, Uwid: 0.4 }, seq: [], log: [], tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])) };
    pushEvals(Q, 'leds', [{ label: 'LED 9개', Ulen: 0.404, Uwid: 0.404 }]);   // +0.4%p = 작은 변화
    pushEvals(Q, 'shape', Array.from({ length: 8 }, (_, i) => ({ label: `두께 ${i}`, Ulen: 0.5 + 0.02 * ((i * 3) % 8), Uwid: 0.7 })));   // 최고 = 두께 5(0.64)
    pushEvals(Q, 'milky', [{ label: 'Milky 2', Ulen: 0.9, Uwid: 0.9, est: true }, { label: 'Milky 3', Ulen: 0.7, Uwid: 0.75 }]);   // 추정값은 실제 계산이 있으면 최고로 안 침(표의 ★ 와 같게)
    const c = factorChartSvg(Q, Q.before, 400, 150), b = factorBoardHtml(Q, { on: {} }), evs = (h, re) => [...h.matchAll(re)].map((m) => m[1]).sort().join();
    ok(evs(c, /class="od-bdg" data-ev="(\w+)"/g) === 'milky,shape' && evs(b, /<tr class="fb-tr[^>]* data-ev="(\w+)"/g) === 'milky,shape', '배지 = 크게 바뀐 항목만 · 표의 ★ 줄과 짝');
    ok(/fb-bdg[^>]*>③<\/i>길이 \+23\.6 · 폭 \+29\.6%p <span[^>]*>두께 5</.test(b) && /fb-bdg[^>]*>②<\/i>길이 \+6\.0 · 폭 \+5\.0%p <span[^>]*>Milky 3</.test(b) && !/fb-bdg[^>]*>①/.test(b), '접힌 채로도 무엇이 얼마나 올렸는지 보임'); }
  { const { clampLeft } = await import('../src/ui/m3/pane-split.js');
    ok(clampLeft(500, 1000) === 500 && clampLeft(100, 1000) === 300 && clampLeft(950, 1000) === 680 && clampLeft(500, 500) === 300 && !(clampLeft(NaN, 1000) >= 0), `좌우 경계 제한: 왼쪽 ≥ 300 · 오른쪽 ≥ 320`); }
  const m = monitorHtml(S, 65); ok(m.includes('<b>44.0%</b>') && m.includes('width:44.0%') && m.includes('진행 01:05') && /role="progressbar"[^>]*aria-valuenow="44.0"/.test(m) && m.indexOf('44.0%') < m.indexOf('om-steps'), '맨 위 진행 막대 % · aria');
  ok(monitorHtml({ ...S, ended: true, endSec: 5 }, 5).includes('<b>100.0%</b>'), '끝나면 100.0%');
}
{ // 설계 인자 상자 · 현재안 %
  const { factorBoardHtml, monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])); tiles.milky = { status: 'run', frac: 0.4, evals: [] }; tiles.shape = { status: 'done', frac: 1, evals: [] };
  const h = factorBoardHtml({ tgLen: 0.8, tgWid: 0.8, tiles }, { locked: { position: {} }, on: {} }, (k) => ({ on: k === 'shape', box: `<input type="checkbox" data-ad="${k}">`, opt: '', why: '' }));
  ok((h.match(/class="fb-card[ "]/g) ?? []).length === 3 && (h.match(/class="fb-head"/g) ?? []).length === 3 && h.includes('st-lock') && h.includes('st-run') && h.includes('st-done') && h.indexOf('fb-head') < h.indexOf('fb-in') && (h.match(/class="fb-sw"/g) ?? []).length === 2, '세 항목 같은 상자 · 상태 표시');
  const m = monitorHtml({ tgLen: 0.8, tgWid: 0.8, seq: [], before: {}, tiles, curFrac: 0.37 }, 3); ok(m.includes('<b>현재안</b><span></span></div><span class="om-sv" title="37.0%">37.0%</span>'), '현재안 계산 %');
  const checking = { tgLen: 0.8, tgWid: 0.8, seq: [{ k: 'milky', Ulen: 0.7, Uwid: 0.7 }], before: {}, tiles, verFrac: 0.5 };
  ok(monitorHtml({...checking, verifyTrace:{run:3,f:.21}},3).includes('3차 21%') && monitorHtml({...checking, verifyTrace:{run:4,f:1}},3).includes('4차 99%'), '검증 회차별 진행률 표시와 완료 전 100% 방지');
  const v = monitorHtml(checking, 3); ok(v.includes('<b>검증</b><span></span></div><span class="om-sv" title="50.0%">50.0%</span>'), '검증 %');
}
{ // 추적 중 진행 알림
  const R = (await import('../src/ui/m3/autodesign-run.js')).createAdRunner({ ports: [{ send: async (m) => (m.type === 'scene' ? { ready: true } : { acc: new Float64Array(4).fill(1), cnt: new Uint32Array(4), ledger: { emitted: 1, escaped: 0, absSurf: 0, absVol: 0, lost: 0, rrLoss: 0, rrGain: 0 }, ms: 1 }) }] }); const seen = []; await R.trace({ sceneKey: 'pg', scene: { G: { ns: 2, nw: 2 } } }, { N: 40000, chunkN: 10000, batches: 2, onProgress: (f) => seen.push(f) });
  ok(seen.length === 4 && seen.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= seen[i - 1] - 1e-9)) && seen[seen.length - 1] === 1, `진행 알림 0~1 (${seen.join()})`);
}
done();

{ const { clearDbHtml } = await import('../src/ui/mech3d-panel.js');
  const h = clearDbHtml([{ id: 'u:A', name: 'A<', base: 'PMMA', n: 1.49, T: 0.9, tRef: 2, note: '' }], { 'u:A': 2 });
  console.log(h.includes('data-m3-cdb="u:A"') && h.includes('부품 2개 사용') && h.includes('value="1.49"') && h.includes('A&lt;') && h.includes('data-m3-cdbdel') && clearDbHtml([]).includes('등록한 측정값 없음') ? 'PASS 투명 측정값 DB 관리 표' : (process.exitCode = 1, 'FAIL 투명 측정값 DB 관리 표')); }
{ const { materialGroups, pickOf, materialSummary } = await import('../src/engine/mech3d/material-pick.js');
  const ok4 = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) process.exitCode = 1; };
  ok4(pickOf({ material: { kind: 'milky', dbId: '' } }) === 'milky' && pickOf({ material: { kind: 'clear', resin: 'PMMA' } }) === 'clear:PMMA' && pickOf({ material: { kind: 'clear', resin: 'PC', matId: 'u:A' } }) === 'clear:u:A' && pickOf({ material: { kind: 'whiteTrans' } }) === 'wt' && pickOf({ material: { kind: 'opaque' }, reflMaterial: 'x' }) === 'opaque:x', '소재 고르기 id');
  ok4(materialSummary({ material: { kind: 'clear', resin: 'PMMA', T: 0.92, tRef: 2 } }) === '굴절률 1.49 · 투과율 92% (2 mm)' && materialSummary({ material: { kind: 'opaque' }, reflMaterial: 'gone', finish: { kind: 'whiteDiffuse', R: 0.8 } }, { refl: [] }).includes('없는 소재'), '물성 한 줄');
  ok4(materialGroups({}, { all: true }).length === 4 && materialGroups({}, { all: true }).every((g) => g.items.length > 0), '확장 목록 묶음 4개'); }
{ const { resultLineHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const ok5 = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) process.exitCode = 1; };
  const base = { unchanged: true, feasible: true, cur: { Ulen: 0.83, Uwid: 0.8 }, best: { Ulen: 0.83, Uwid: 0.8 }, targets: { len: 0.8, wid: 0.8 } };
  const a = resultLineHtml({ ...base, alt: { design: { milky: 2.47 }, milky: 2.47, Ulen: 0.84, Uwid: 0.8 } }), b = resultLineHtml(base);
  ok5(!a.includes('data-ad="apply"') && a.includes('data-ad="applyAlt"') && a.includes('후보로 바꾸기 (Milky 2.47)<') && a.includes('84.0%') && a.includes('유지를 추천') && !b.includes('applyAlt'), '현재안 유지 + 찾은 후보 → 단추는 [후보로 바꾸기] 하나 · 이유 한 줄'); }
{ const { etaText } = await import('../src/ui/m3/opt-dash.js');
  const H = [{ ph: 1e6, t: 0, noise: 0.1 }, { ph: 2e6, t: 5000, noise: 0.07 }, { ph: 3e6, t: 10000, noise: 0.0577 }];
  const e = etaText(H, 0.02);
  console.log(e.includes('필요 광선 ≈ 2,497만') && e.includes('남은 ≈ 2분') && etaText([{ ph: 1, t: 0, noise: 0.01 }], 0.02) === '' ? 'PASS 남은 계산 예상(필요 광선·시간)' : (process.exitCode = 1, `FAIL 남은 계산 예상: ${e}`));
  // 목표 경계 한도가 남은 시간보다 짧으면 한도까지만(2026-11-22 — 5시간으로 보였던 것)
  const c = etaText(H, 0.02, 30000);
  console.log(c.includes('남은 ≈ 30초') ? 'PASS 남은 시간 = 한도 시간까지만' : (process.exitCode = 1, `FAIL 남은 시간 한도: ${c}`));
  // 총 광선도 한도 기준(2026-11-22 사용자: 99.4% 인데 3,104만 / 총 5,839만) — 속도 20만/초 × 30초 = 지금 300만 + 600만
  const { simCaption } = await import('../src/ui/m3/opt-dash.js'), cap = simCaption(H, 0.02, null, 'running', 30000);
  console.log(cap.startsWith('광선 300만 / 총 900만') ? 'PASS 총 광선 = 한도 시간까지 갈 광선' : (process.exitCode = 1, `FAIL 총 광선 한도: ${cap}`)); }
{ const { mapLayout } = await import('../src/ui/m3/results-panel.js');
  const G = { w0: -2.75, nw: 8, cell: 0.6875, L: 440, ns: 110 }, a = mapLayout(G, 600, 180, 1), b = mapLayout({ w0: -12, nw: 8, cell: 3, L: 116, ns: 100 }, 600, 180, 1);
  const [x, y] = a.xy(250, 1), back = a.at(x, y);
  console.log(a.K === 1 && a.exag <= 8.01 && a.rowH >= 28 && a.rowH < 142 && Math.abs(back[0] - 250) < 1e-6 && Math.abs(back[1] - 1) < 1e-6 && b.K === 1 && b.rowH === 142 ? `PASS 2D 지도: 한 줄 · 길고 좁은 면은 폭 ×${a.exag.toFixed(1)} 까지(띠 ${a.rowH.toFixed(0)} px) · 넓은 면은 상자 가득 · 좌표 왕복` : (process.exitCode = 1, `FAIL 2D 지도 ${a.K} ${a.exag} ${a.rowH} ${b.rowH}`)); }
{ const { reachDiag } = await import('../src/ui/m3/opt-dash.js');
  // 관측면 = 검출면(2026-11-30): 도착한 빛 = 관측면에 집계된 빛(ledger.obsIn) — 불투명 관측면도 0% 로 잘못 나오지 않음
  ok(reachDiag({ emitted: 1, escaped: 0.9, absSurf: 0.1, absVol: 0, obsIn: 0.3 }, { '0|0': 0.9 }) === null, 'obsIn 30% → 경고 없음(새는 빛만으로 0% 로 보지 않음)');
  ok(reachDiag({ emitted: 1, escaped: 0.9, absSurf: 0.1, absVol: 0, obsIn: 0.0004 }, { '0|0': 0.9 })?.html.includes('0.040%'), 'obsIn 0.04% → 그 값으로 경고');
  const L = { emitted: 1, escaped: 0.7, absSurf: 0.2, absVol: 0.1 }, d = reachDiag(L, { '1|5': 0.5, '-1|-1': 0.15, '2|0': 0.0495 }, ['케이스', '확산판', '커버']);
  console.log(d && d.html.includes('관측면에 도착한 빛 0.050%') && d.html.includes('거의 없음') && d.html.includes('확산판 면 #5 50%') && d.html.includes('LED에서 바로 공기로') && d.html.includes('흡수 30%') && reachDiag(L, { '1|5': 0.3 }, []) === null ? 'PASS 빛 도달 진단(관측면 < 1% → 빛이 간 곳)' : (process.exitCode = 1, `FAIL 빛 도달 진단 ${d?.html}`)); }
{ const { pointProfiles } = await import('../src/ui/m3/results-panel.js');
  // 3×2 격자(k = i·nw + j), 칸 (1,0) 은 관측면 밖 → NaN. 각 곡선은 자기 최대 = 1
  const G = { ns: 3, nw: 2, valid: [1, 1, 0, 1, 1, 1] }, map = [2, 4, 9, 8, 1, 6];
  const p = pointProfiles(G, map, 2, 1), q0 = pointProfiles(G, map, 1, 0);
  const near = (a, b) => a.length === b.length && a.every((v, k) => (Number.isNaN(b[k]) ? Number.isNaN(v) : Math.abs(v - b[k]) < 1e-9));
  console.log(near(p.along, [4 / 8, 8 / 8, 6 / 8]) && near(p.across, [1 / 6, 1]) && near(q0.along, [2 / 2, NaN, 1 / 2]) && near(q0.across, [NaN, 1]) ? 'PASS 지정 점 프로파일: 길이(w 고정)·폭(s 고정) 곡선 · 관측면 밖 = 끊김' : (process.exitCode = 1, `FAIL 지정 점 프로파일 ${JSON.stringify([...p.along])} ${JSON.stringify([...q0.across])}`)); }
{ const { cropFinite, mapTxt } = await import('../src/ui/m3/results-panel.js');
  // 폭 프로파일 가로축 = 값이 있는 칸 범위로(양끝 NaN 칸 잘라냄 — 모든 곡선 기준)
  const c = cropFinite([{ ys: [NaN, 0.5, 1, NaN] }, { ys: [NaN, NaN, 0.8, NaN] }], -2, 2);
  const okC = c.x0 === -1 && c.x1 === 1 && c.curves[0].ys.length === 2 && c.curves[1].ys[0] !== c.curves[1].ys[0] && c.curves[1].ys[1] === 0.8 && cropFinite([{ ys: [NaN, NaN] }], 0, 1).x1 === 1;
  // 2D TXT: 머리말 + w(위→아래) × s 표, 최대 = 100(%), 관측면 밖 = 빈칸
  const G = { ns: 2, nw: 2, ds: 5, cell: 1, w0: -1, L: 10, valid: [1, 1, 0, 1] }, t = mapTxt(G, [1, 2, 9, 4], { name: 'x' }), rows = t.split('\n');
  const okT = t.startsWith('#') && rows.some((r) => r === 'w\\s(mm)\t2.5\t7.5') && rows.some((r) => r === '0.5\t50.00\t100.00') && rows.some((r) => r === '-0.5\t25.00\t');
  // 2D TXT = 그림과 같은 범위(관측면 밖 빈 줄 뺌, 2026-10-30): 4줄 중 가운데 2줄만 유효 → 2줄만
  const G4 = { ns: 2, nw: 4, ds: 5, cell: 1, w0: -2, L: 10, valid: [0, 1, 1, 0, 0, 1, 1, 0] }, t4 = mapTxt(G4, [0, 1, 2, 0, 0, 3, 4, 0]).split(String.fromCharCode(10)).filter((r) => r && !r.startsWith('#')).slice(1);
  const okCrop = t4.length === 2 && t4[0].startsWith('0.5' + String.fromCharCode(9)) && t4[1].startsWith('-0.5' + String.fromCharCode(9));
  console.log(okC && okT && okCrop ? 'PASS 폭 범위 맞춤 · 2D 분포 TXT(그림과 같은 범위)' : (process.exitCode = 1, `FAIL 폭/TXT ${okC} ${okT} crop ${okCrop} ${JSON.stringify(t4)} ${JSON.stringify(rows)}`)); }
{ const { mapViewG } = await import('../src/ui/m3/results-panel.js');
  const G = { ns: 2, nw: 4, cell: 1, w0: -2, valid: [0, 1, 1, 0, 0, 0, 1, 0] }, v = mapViewG(G), e = mapViewG({ ns: 1, nw: 2, cell: 1, w0: 0, valid: [0, 0] });
  console.log(v.w0 === -1 && v.nw === 2 && v.jA === 1 && v.jB === 2 && mapViewG(G) === v && e.nw === 2 && e.jA === 0 ? 'PASS 2D 표시 폭 = 값 있는 w 줄만' : (process.exitCode = 1, `FAIL 2D 폭 ${JSON.stringify(v)}`)); }
{ const { profileTxt } = await import('../src/ui/m3/results-panel.js');
  // 1D TXT: 그림마다 머리말 + x 칸 중심 · 곡선별 %(그림 = 원자료 그대로, 없음 = 빈칸)
  const t = profileTxt([{ title: '길이 방향 1D', v: { curves: [{ name: '폭 평균', ys: [0.8, 1] }, { name: 'B', ys: [NaN, 0.5] }], opt: { x0: 0, x1: 10, xl: 's (mm)' } } }, { title: '폭', v: null }]);
  const L = t.split('\n');
  console.log(L.includes('# 길이 방향 1D') && L.includes('s (mm)\t폭 평균\tB') && L.includes('2.5\t80.00\t') && L.includes('7.5\t100.00\t50.00') && !t.includes('# 폭') ? 'PASS 1D 프로파일 TXT(원자료 %, 없는 그림 생략)' : (process.exitCode = 1, `FAIL 1D TXT ${JSON.stringify(L)}`)); }
{ const { clampRect } = await import('../src/ui/m3/monitor.js');
  // 처음 = 오른쪽에 붙임, 화면 밖으로 끈 창 = 안으로, 너무 큰 창 = 화면 크기로, 너무 작은 창 = 최소 크기
  const a = clampRect({ x: null, y: 90, w: 460, h: 560 }, 1600, 900), b = clampRect({ x: 5000, y: -50, w: 460, h: 560 }, 1600, 900), c = clampRect({ x: 0, y: 0, w: 5000, h: 5000 }, 1000, 700), d = clampRect({ x: 10, y: 10, w: 10, h: 10 }, 1000, 700);
  console.log(a.x === 1124 && a.y === 90 && b.x === 1132 && b.y === 8 && c.w === 984 && c.h === 684 && d.w === 320 && d.h === 160 ? 'PASS 시뮬레이션 모니터 창 위치·크기 맞춤' : (process.exitCode = 1, `FAIL 모니터 ${JSON.stringify([a, b, c, d])}`)); }
{ const { factorBoardHtml, beforeAfterHtml } = await import('../src/ui/m3/opt-dash.js');
  // 설계 인자 현황: 줄 앞 체크 상자(켜기·끄기), 켠 항목만 설정 줄, 못 쓰는 항목 = 비활성
  const cfg = (k) => ({ milky: { on: true, box: '<input type="checkbox" data-ad="milky" checked>', opt: '<div class="od-opt">상한</div>', why: 'Milky' }, position: { on: false, box: '<input type="checkbox" data-ad="position">', opt: '', why: '' }, shape: { on: false, box: '<input type="checkbox" data-ad="shape" disabled>', opt: '', why: '확산 부품 없음' } })[k];
  const h = factorBoardHtml(null, { milky: 2 }, cfg);
  const okB = h.includes('data-ad="milky" checked') && h.includes('data-ad="position"') && h.includes('data-ad="shape" disabled') && (h.match(/class="fb-opt"/g) ?? []).length === 1 && h.includes('title="확산 부품 없음"');
  // 최적화 타일 전후: 사양·길이 균일도·폭 균일도, 바뀐 칸 강조, 목표 통과 ✓/✕
  const t = beforeAfterHtml('milky', { milky: 2, Ulen: 0.58, Uwid: 0.64 }, { label: 'Milky 3.50', Ulen: 0.82, Uwid: 0.71 }, 0.8, 0.8, 7);
  const okT = t.includes('Milky 2.00') && t.includes('<td class="chg">Milky 3.50') && /82\.0% <b class="od-ok">✓/.test(t) && /71\.0% <b class="od-bad">✕/.test(t) && t.includes('후보 7개') && beforeAfterHtml('shape', {}, null).includes('후보 없음');
  console.log(okB && okT ? 'PASS 설계 인자 현황 체크(켜기·설정) · 최적화 타일 전후 사양표' : (process.exitCode = 1, `FAIL 인자 체크/전후 ${okB} ${okT} ${t}`)); }
{ const { simPlotSvg, simCaption, optMatrixHtml, topPaths } = await import('../src/ui/m3/opt-dash.js');
  const obs = { targetLen: 0.8, targetWid: 0.8 }, H = [{ ph: 1e6, noise: 0.04, Ulen: 0.5, Uwid: 0.6 }, { ph: 4e6, noise: 0.02, Ulen: 0.7, Uwid: 0.75 }];
  const svg = simPlotSvg(H, 0.01, obs, 300, 90), cap = simCaption(H, 0.01, obs, 'done');
  if (!svg.includes('총 1,600만 광선') || !svg.includes('80%') || !svg.includes('od-s2') || !svg.includes('계산 오차') || !svg.includes('od-pred') || (svg.match(/<svg/g) ?? []).length !== 2 || !svg.includes('<title>')) throw new Error(`진행 그래프: 오차·균일도 2개 ${svg}`);
  if (!simCaption(H, 0.01, obs, 'paused').includes('광선 400만 / 총 1,600만') || !svg.includes('길이 70.0%') || !svg.includes('폭 75.0%')) throw new Error(`진행 설명: ${cap}`);
  const stages = { milky: { status: 'done', frac: 1, text: '', evals: [{ label: 'Milky 1.5', Ulen: 0.76, Uwid: 0.84 }, { label: 'Milky 1.0', Ulen: 0.7, Uwid: 0.8 }] } };
  const tiles = new Proxy(stages, { get: (o, k) => o[k] ?? { status: 'off', frac: 0, text: '', evals: [] } });
  const mx = optMatrixHtml({ tiles, tgLen: 0.8, tgWid: 0.8, final: { Ulen: 0.81, Uwid: 0.85 } });
  if (!mx.includes('최종 판정') || !mx.includes('Milky 1.5') || !mx.includes('81.0%') || !mx.includes('<th>폭</th>') || mx.includes('Milky 1.0')) throw new Error(`최적화 현황 표: ${mx}`);
  { // ① 위치 줄: 배치 추정값(est)은 실제 계산값처럼 보이지 않게(2026-11-07 — 추정 0.82/0.87 이 실제로는 0.64/0.82)
    const est = { label: '2열 × 28개', Ulen: 0.82, Uwid: 0.87, est: true }, real = { label: 'LED 높이 +0.00', Ulen: 0.64, Uwid: 0.82 };
    const tl = (ev) => new Proxy({ position: { status: 'done', frac: 1, text: '', evals: ev } }, { get: (o, k) => o[k] ?? { status: 'off', frac: 0, text: '', evals: [] } });
    const both = optMatrixHtml({ tiles: tl([est, real]), tgLen: 0.8, tgWid: 0.8 }), only = optMatrixHtml({ tiles: tl([est]), tgLen: 0.8, tgWid: 0.8 });
    if (!both.includes('64.0%') || both.includes('87.0%') || !only.includes('≈82.0%') || !only.includes('추정')) throw new Error(`추정값 표시: ${both} / ${only}`);
    console.log('PASS ① 배치 추정값 = 실제값이 있으면 실제값, 없으면 ≈ 추정 표시'); }
  const tp = topPaths({ ':0>1': 3, ':1': 1 }, 2, 3, [0]);
  if (tp.length !== 1 || tp[0].parts.join() !== '1' || tp[0].share !== 1) throw new Error(`빛 계산 제외 부품은 광경로에서 뺌: ${JSON.stringify(tp)}`); }
{ const { flowState } = await import('../src/ui/m3/command-bar.js'); const st2 = { Ulen: 0.58, Uwid: 0.64 }, M2 = { observe: { targetLen: 0.8, targetWid: 0.8 } };
  console.log(flowState({ state: 'done' }, st2, M2, { running: true, frac: 0.324 }).opt.text === '진행 중 32.4%' && flowState({ state: 'done' }, st2, M2, { running: true, frac: 0.999 }).opt.text === '진행 중 99.9%' ? 'PASS' : 'FAIL', '⑤ 칩 = 최적화 진행률 %(2026-11-22 사용자)'); }
{ const { flowState } = await import('../src/ui/m3/command-bar.js'); const t = flowState({ state: 'done' }, { Ulen: 0.795, Uwid: 0.83 }, { observe: { targetLen: 0.8, targetWid: 0.8 } }).sim.text;
  if (t !== '79.5% / 83.0% 목표 미달') throw new Error(`미달 표시 = 내림(결과 창과 같게): ${t}`);
  const t2 = flowState({ state: 'done' }, { Ulen: 0.596, Uwid: 0.107 }, { observe: { targetLen: 0.8, targetWid: 0.8 } }).sim.text;
  if (!/^59\.6% \/ 10\.7%/.test(t2)) throw new Error(`단계 막대도 내림(0.596 → 59%, 결과 창 0.59): ${t2}`); }
{ const { flowState } = await import('../src/ui/m3/command-bar.js');
  // 흐름 4 광분포 시뮬레이션 → 5 기구 최적화: 계산 중 % · 완료 통과/미달 · 미달이면 5 '필요' · 최적화 진행 중
  const M = { observe: { targetLen: 0.8, targetWid: 0.8, targetNoise: 0.01 } }, st = (a, b) => ({ Ulen: a, Uwid: b });
  const r1 = flowState({ state: 'running', stats: { relNoise: 0.02 } }, st(0.58, 0.64), M), r2 = flowState({ state: 'done' }, st(0.58, 0.64), M), r3 = flowState({ state: 'done' }, st(0.85, 0.9), M), r4 = flowState({ state: 'done' }, st(0.58, 0.64), M, { running: true });
  console.log(r1.sim.text === '계산 중 25.0% · 58.0% / 64.0%' && r1.opt.text === '시뮬레이션 뒤' && r2.sim.cls === 'bad' && r2.sim.done && r2.opt.cls === 'need' && r3.sim.cls === 'ok' && r3.opt.done && r4.opt.text === '진행 중' && flowState(null, null, M).sim.text === '–'
    ? 'PASS 흐름 4 광분포 시뮬레이션 · 5 기구 최적화 상태' : (process.exitCode = 1, `FAIL 흐름 ${JSON.stringify([r1, r2, r3, r4])}`)); }
{ // 3D 보기 상태(2026-11-05): 같은 도면이면 유지 — 최적화 시작·취소·적용·되돌리기에도 숨긴 부품이 풀리지 않게. 다른 도면만 초기화
  const { viewKeep } = await import('../src/ui/m3/feature-tree.js'), a = {}, b = {};
  ok(viewKeep(a, a).keepCamera && !viewKeep(a, a).reset, '같은 도면 = 유지');
  ok(!viewKeep(a, b).keepCamera && viewKeep(a, b).reset, '다른 도면 = 초기화');
  ok(!viewKeep(null, a).keepCamera && !viewKeep(null, a).reset, '처음 = 카메라 맞춤, 초기화할 것 없음'); }
{ // 스윙 결과 → 정밀 탐색 버튼
  const { resultLineHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const b = { best: { Ulen: 0.7, Uwid: 0.7, shape: { h: 1 } }, cur: { Ulen: 0.6, Uwid: 0.6 }, reason: '', targets: {}, stages: { shape: true }, feasible: false };
  const yes = resultLineHtml({ ...b, shapeSwing: true, design: { shape: { h: 1 } } }), no = resultLineHtml({ ...b, shapeSwing: true, design: {}, unchanged: true }), deep = resultLineHtml({ ...b, shapeSwing: false, design: { shape: { h: 1 } } }), mix = resultLineHtml({ ...b, shapeSwing: true, stages: { shape: true, milky: true }, design: { shape: { h: 1 } } });
  ok(/data-ad="shapeDeep"/.test(yes) && /가능성 있음/.test(yes), '효과 있으면 정밀 탐색 추천');
  ok(/data-ad="shapeDeep"/.test(no) && /그래도/.test(no), '효과 없어도 원하면 정밀 탐색');
  ok(!/data-ad="shapeDeep"/.test(deep) && !/data-ad="shapeDeep"/.test(mix), '정밀 뒤 · 다른 항목과 함께 돌린 뒤에는 없음'); }
{ // 최적화 현황 표: 후보 값은 대략값이라고 알림
  const { optMatrixHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const h = optMatrixHtml({ tgLen: 0.8, tgWid: 0.8, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), final: {} });
  ok(/적은 광선/.test(h) && /최종 판정/.test(h) && !/서로 다른 후보/.test(h) && !/길이 최고/.test(h), '현황 표: 한 후보의 값 · 후보 값 설명');
  const { monitorHtml } = await import('../src/ui/m3/opt-dash.js');
  const tl = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), SS = { tgLen: 0.8, tgWid: 0.8, seq: [], before: {}, tiles: tl };
  ok(monitorHtml(SS, 1).includes('od-plot') && !monitorHtml(SS, 1, { chart: false }).includes('od-plot') && !monitorHtml(SS, 1, { chart: false }).includes('om-mx'), '그래프를 따로 그리면 오른쪽 칸에서 빠짐 · 항목 현황 표는 항목 아래로(2026-11-17)');
  const SF = { ...SS, final: { Ulen: 0.7886, Uwid: 0.7052, label: 'x' } }, mh = monitorHtml(SF, 1);
  ok(mh.includes('78.8%') && !mh.includes('78.9%') && mh.includes('70.5%') && !mh.includes('70.6%'), '최종 값 = 결과 카드와 같은 내림 표시(표·문장·지표)');
  const { chartHtml } = await import('../src/ui/m3/opt-dash.js');
  ok(chartHtml().includes('od-plot') && /title="[^"]*목표/.test(chartHtml()), '왼쪽 그래프 칸(범례 = 툴팁, 2026-11-24)'); }
{ // 우클릭 메뉴가 열리는 행 — 항목을 만들어 두고 화면에서 안 열리는 일이 없게(2026-11-05)
  const { treeHasCtx } = await import('../src/ui/m3/feature-tree.js');
  ok(['pcbs', 'part:0', 'group:a', 'light', 'leds', 'led:0'].every(treeHasCtx) && !treeHasCtx('plane') && treeHasCtx('parts'), 'PCB 행·부품 묶음도 우클릭 메뉴가 열림'); }
{ // 평판(초기 검토) 화면은 어디서도 열 수 없음(2026-11-05)
  const { readFileSync } = await import('node:fs'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(!/초기 검토|btn-flat-mode/.test(html) && !/mode-flat|export-flat|spec\.mode = 'flat'/.test(main), '시작 화면·메뉴에 평판 화면 없음'); }
{ // 새로 열면 새로 시작, 새로고침은 이어서(2026-11-05)
  const { isFreshStart } = await import('../src/ui/fresh-start.js'), mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; }, S = mem();
  ok(isFreshStart(S, 'navigate') === true, '새 탭 = 새로 시작');
  ok(isFreshStart(S, 'reload') === false && isFreshStart(S, 'navigate') === false, '같은 탭에서 새로고침·다시 이동 = 이어서');
  ok(isFreshStart(mem(), 'navigate') === true, '탭을 닫고 다시 열면 새로 시작');
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  ok(isFreshStart(bad, 'reload') === false && isFreshStart(bad, 'navigate') === true, '저장소를 못 써도 새로고침은 이어서'); }
{ // 닫을 때 경고: 프로젝트가 있고 파일에 실시간 저장되지 않을 때만(2026-11-05)
  const { shouldWarnClose } = await import('../src/ui/fresh-start.js'), live = { hasFile: true, perm: 'granted', saving: false, err: '' };
  ok(!shouldWarnClose(false, { hasFile: false }), '빈 화면 = 경고 없음');
  ok(shouldWarnClose(true, { hasFile: false }), '파일 없음 = 경고');
  ok(!shouldWarnClose(true, live), '실시간 저장 중인 파일 = 경고 없음');
  ok(shouldWarnClose(true, { ...live, perm: 'prompt' }) && shouldWarnClose(true, { ...live, err: 'x' }) && shouldWarnClose(true, { ...live, saving: true }), '권한 없음·저장 실패·저장 중 = 경고');
  ok(shouldWarnClose(true, null), '파일 상태를 모르면 경고'); }
{ // 기구·LED 불러오기 모두 작업자의 진행 알림(key)을 결과로 착각하지 않음(2026-11-05 — LED STEP 이 안 불러와졌음)
  const { readFileSync } = await import('node:fs'), src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), wk = src('../src/engine/mech3d/mech3d-worker.js');
  ok(/postMessage\(\{ key:/.test(wk) && !/postMessage\(\{ stage:/.test(wk), '작업자 진행 알림 = key');
  for (const f of ['../src/main.js', '../src/ui/m3/app.js']) { const t = src(f); ok(/new URL\('[^']*mech3d-worker\.js'/.test(t) && /if \(m\.data\.key\)/.test(t), `${f} 가 진행 알림을 먼저 거름`); } }
{ // 관측면을 고르면 3D 에서 바로 보임(2026-12-24 사용자): 테두리 = 부품 선택과 같은 주황·굵게, 이름표 = '관측면 선택됨'
  const { obsSelected: s, obsLook: L } = await import('../src/ui/m3/obs-pick.js'), a = L(false), b = L(true);
  ok(s({ node: 'obs' }) && s({ node: 'part:1', pick: 'obs' }) && !s({ node: 'part:1' }) && !s({ node: 'leds', pick: 'led' }), '관측면 노드 선택·면 고르는 중 = 선택 표시');
  ok(a.color !== b.color && b.inner >= 2 * a.inner && b.outer > b.inner && a.label === '관측면' && b.label === '관측면 선택됨', '선택 = 다른 색·두 배 굵기·이름표'); }
{ // LED 선택 표시(2026-12-24 사용자: 관측면처럼) — 한 개 = 'LED 3 선택됨'(목록과 같은 번호), 광원·LED 묶음 = 전부
  const { ledMark: m } = await import('../src/ui/m3/led-select.js'), e = (x) => ({ pos: [x, 0, 0], axis: [0, 0, 1] });
  const R = [{ n: 2, rank: 1, part: 5, e: e(0) }, { n: 0, rank: 2, part: 6, e: e(1) }, { n: 1, rank: 3, part: 7, e: null, excluded: true }], ids = (q) => q?.items.map((x) => x.n).join();
  const one = m({ node: 'leds', ledSel: 0 }, R), all = m({ node: 'leds' }, R);
  ok(one.text === 'LED 2 선택됨' && ids(one) === '0' && one.at.pos[0] === 1 && one.one, '한 개 = 목록 번호·그 LED 만');
  ok(all.text === 'LED 3개 선택됨' && ids(all) === '2,0,1' && !all.one && all.at && ids(m({ node: 'light' }, R)) === '2,0,1', '광원·LED 묶음 = 모두');
  ok(!m({ node: 'obs' }, R) && !m({ node: 'part:0' }, R) && !m({ node: 'leds', hideLeds: true }, R) && !m({ node: 'light', pick: 'obs' }, R) && !m({ node: 'leds' }, []), '다른 것을 고름·숨김·LED 없음 = 표시 없음');
  ok(ids(m({ node: 'leds', hiddenLeds: [2] }, R)) === '0,1' && !m({ node: 'leds', ledSel: 2, hiddenLeds: [2] }, R), '숨긴 LED 는 뺌'); }
{ // 관측면 클릭(2026-11-06): 고른 면 다시 클릭 = 해제 · 새 면 = 그 면만 · Shift = 더하기/빼기
  const { obsFacesAfterClick: c } = await import('../src/ui/m3/feature-tree.js'), A = { part: 1, face: 5 }, B = { part: 0, face: 1 }, k = (F) => F.map((f) => `${f.part}.${f.face}`).join();
  ok(k(c([], A, false)) === '1.5' && k(c([A], B, false)) === '0.1', '새 면 = 그 면만');
  ok(k(c([A], A, false)) === '' && k(c([A, B], A, false)) === '1.5', '하나만 고른 면 다시 클릭 = 해제 · 여러 개 중 하나를 그냥 클릭 = 그 면만 남김');
  ok(k(c([A], B, true)) === '1.5,0.1' && k(c([A, B], B, true)) === '1.5', 'Shift = 더하기/빼기');
  { const { sameFacePick: s } = await import('../src/ui/m3/feature-tree.js'), S = (part, face, o = {}) => ({ node: `part:${part}`, sel: { part, face }, multi: [], ...o });   // 2026-12-24 사용자: 같은 부품의 다른 면을 누르면 취소되지 않고 바로 그 면
    ok(!s(S(1, 5), { part: 1, face: 6 }) && !s(S(1, 5), { part: 2, face: 5 }), '같은 부품의 다른 면·다른 부품 = 한 번에 선택');
    ok(s(S(1, 5), { part: 1, face: 5 }) && !s(S(1, null), { part: 1, face: 5 }) && !s(S(1, 5, { multi: ['part:1', 'part:2'] }), { part: 1, face: 5 }) && !s({ node: 'obs', sel: null }, { part: 1, face: 5 }), '똑같은 면을 다시 눌렀을 때만 해제(목록에서 고른 부품·여러 개 선택 = 그 면 선택)');
    const O = (f) => ({ node: 'obs', sel: null, obsHit: f });
    ok(s(O('1.5'), { obs: true, part: 1, face: 5 }) && !s(O('1.5'), { obs: true, part: 1, face: 6 }) && !s({ ...O('1.5'), node: 'parts' }, { obs: true, part: 1, face: 5 }), '관측면도 같은 면을 다시 눌렀을 때만 해제'); }
  const F0 = [A]; c(F0, B, true); ok(F0.length === 1, '원래 목록은 그대로(새 목록)'); }
{ const { seedFits } = await import('../src/ui/m3/autodesign-panel.js');
  const G0 = { ns: 4, nw: 2 }, sd = (n) => ({ batches: [{ acc: new Float64Array(n) }] });
  ok(seedFits(sd(8), G0) && !seedFits(sd(6), G0) && !seedFits(null, G0) && !seedFits(sd(8), null) && !seedFits({ batches: [] }, G0), '판정 값을 화면으로: 칸 수가 같을 때만'); }
{ const { resultLineHtml, limitText } = await import('../src/ui/m3/autodesign-panel.js');
  { const a = limitText('균일도 최고 … 미달 · 한계: 폭 방향 — 폭 가장자리가 가장 어두움(가장자리 감쇠)'), b = limitText('현재안 유지 (… · 한계: 폭 방향 확산 부족(LED 개수로는 안 오름))'), c = limitText('현재안 유지 (한계: 길이 방향 — 끝단이 가장 어두움)'); if (a !== '폭 방향 — 폭 가장자리가 가장 어두움(가장자리 감쇠)' || b !== '폭 방향 확산 부족(LED 개수로는 안 오름)' || c !== '길이 방향 — 끝단이 가장 어두움') { process.exitCode = 1; console.log('FAIL 한계 문구 괄호', a, '/', b, '/', c); } else console.log('PASS 한계 문구 괄호 짝'); }
  // 결과 카드: 판정 한 단어 · 비교표 = 바뀐 사양 + 길이 균일도·폭 균일도·광 효율(안 바뀐 LED 줄 없음) · 한계 한 줄 · [자세히]
  const r = { unchanged: false, feasible: false, reason: '목표 미달 (균일도 최고 … · 한계: 길이 방향 — 끝단이 가장 어두움 · ④ 케이스)', targets: { len: 0.8, wid: 0.8 },
    cur: { count: 40, pitch: 10, milky: 1.43, Ulen: 0.61, Uwid: 0.6, eff: 0.107 }, best: { count: 40, pitch: 10, milky: 1.8, Ulen: 0.66, Uwid: 0.62, eff: 0.1 } };
  const h = resultLineHtml(r);
  { const hn = resultLineHtml({ ...r, targets: { ...(r.targets ?? {}), len: 0.8, wid: 0.8, judge: { all: 'near', len: 'near', wid: 'ok' } } }); if (!hn.includes('m3-rcard near') || !hn.includes('목표 근처') || !hn.includes('≈')) throw new Error('결과 카드 근처 표시'); }
  console.log(h.includes('m3-rcard bad') && h.includes('목표 미달') && h.includes('<th>Milky') && !h.includes('<th>LED') && !h.includes('<th>길이 균일도') && !h.includes('<th>광 효율') && h.includes('💡 한계: 길이 방향 — 끝단이 가장 어두움') && h.includes('data-ad="view"') && limitText('없음') === ''
    ? 'PASS 기구 최적화 결과 카드(판정·바뀐 사양만·한계 한 줄)' : (process.exitCode = 1, `FAIL 결과 카드 ${h}`)); }
{ const { milkyTable, milkyTableHtml } = await import('../src/ui/m3/autodesign-panel.js');
  // Milky 조정 표: 마지막 Milky 단계 기록(뒤에서부터 연속 'milky', ② 기준 'ledsRef' 제외)만 · 같은 Milky 는 정밀(나중) 값 · 믿는 행만 · Milky 오름차순
  const row = (m, u, w, e, t = true) => ({ milky: m, Ulen: u, Uwid: w, eff: e, trusted: t });
  const steps = [{ stage: 'milky', phase: 'ledsRef', rows: [row(9, 0.1, 0.1, 0.01)] }, { stage: 'leds' }, { stage: 'shape' },
    { stage: 'milky', phase: 'coarse', rows: [row(1, 0.6, 0.6, 0.11), row(3, 0.75, 0.7, 0.08), row(5, 0.8, 0.79, 0.05, false)] }, { stage: 'milky', phase: 'peak', precise: true, rows: [row(3, 0.78, 0.74, 0.081), row(3.5, 0.81, 0.8, 0.07)] }];
  const T = milkyTable(steps), h = milkyTableHtml(T, 3.5, { len: 0.8, wid: 0.8 });
  const many = Array.from({ length: 80 }, (_, k) => row(+(0.25 + k * 0.025).toFixed(3), 0.5, 0.5, 0.1)), hm = milkyTableHtml(many, 1.425, {});
  console.log((hm.match(/<tr/g) ?? []).length <= 14 && hm.includes('1.43 <span') && T.map((r) => `${r.milky}:${r.Ulen}`).join() === '1:0.6,3:0.78,3.5:0.81' && h.includes('data-ad="applyMilky" data-v="1"') && /class="sel"[^]*3\.50/.test(h) && h.includes('8.1%') && milkyTable([{ stage: 'shape' }]).length === 0 && milkyTable([...steps, { stage: 'guard' }]).length === 3
    ? 'PASS Milky 조정 표(마지막 Milky 단계만·정밀 값 우선·믿는 행·적용 단추)' : (process.exitCode = 1, `FAIL Milky 조정 표 ${JSON.stringify(T)} ${h}`)); }
{ const { shapeText } = await import('../src/ui/m3/autodesign-panel.js');
  ok(shapeText({ dt: 0, h: 0, R: 3, e: 0, c: 0, kL: [0, -0.5, -1, -0.5, 0], gm: 0.3 }) === '길이 두께 곡선 −1.00~+0.00 mm · 그 부품 Milky 0.30', '쐐기와 함께 낮춘 부품 Milky 도 표시(2026-12-15)');
  const t = shapeText({ dt: 0, h: 0, e: 0, c: 0, kL: [0.6, -0.23, -0.14, -0.23, 0.6], kW: [0, 0, 0] });
  console.log(t === '길이 두께 곡선 −0.23~+0.60 mm' ? 'PASS 형상 문구: 길이 두께 곡선(제어점 최소~최대) · 0 곡선 생략' : (process.exitCode = 1, `FAIL 형상 문구 ${t}`)); }
{ const { resultLineHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const base = { feasible: false, reason: '', targets: { len: 0.8, wid: 0.8 }, cur: { milky: 1, Ulen: 0.6, Uwid: 0.6, eff: 0.1 }, best: { milky: 2, Ulen: 0.7, Uwid: 0.6, eff: 0.09 } };
  const a = resultLineHtml(base), b = resultLineHtml({ ...base, unchanged: true }), c = resultLineHtml({ ...base, clash: 2 });
  console.log(a.includes('data-ad="continue"') && b.includes('지금 설계 그대로') && !c.includes('data-ad="continue"') ? 'PASS 결과 카드 [이 안에서 이어서] — 현재안 유지도(적용 없이), 겹침 = 없음' : (process.exitCode = 1, 'FAIL 이어서 단추')); }
{ const { makeGroup, ungroup, groupMembers, toggleVisibility } = await import('../src/ui/m3/feature-tree.js');
  const P = (name, role) => ({ ...setPartMaterial(defaultPart(0, name, 1), 'opaque'), ...(role ? { role } : {}) });
  const MM = { ...M, parts: [P('A'), P('B'), P('C'), P('D'), P('L1', 'light'), P('L2', 'light')], groups: [{ id: 'g1', name: '커버류', parts: [1, 2] }] };
  const ids = (S) => treeNodes(MM, { node: null, line: null, ...S }).map((n) => n.id).filter((i) => i.startsWith('part') || i.startsWith('group'));
  // 그룹은 첫 부품 자리에 · 펼침 = 부품 들여쓰기(depth 2) · 접힘 = 숨김 · 광원으로 옮긴 부품 = 부품 리스트에 안 보임(아래 광원 노드에 있음, 2026-11-12)
  const N = treeNodes(MM, { node: null, line: null }), g = N.find((n) => n.id === 'group:g1');
  const okT = ids({}).join() === 'parts,part:0,group:g1,part:1,part:2,part:3' && g.fold === 'open' && g.badge === '2' && N.find((n) => n.id === 'part:1').depth === 2 && N.find((n) => n.id === 'parts').badge === '4'
    && ids({ fold: { g1: true } }).join() === 'parts,part:0,group:g1,part:3' && ids({ fold: { parts: true } }).join() === 'parts'
    && treeNodes({ ...MM, groups: [{ id: 'g2', name: '섞임', parts: [3, 4] }] }, { node: null, line: null }).find((n) => n.id === 'group:g2')?.badge === '1';
  // 그룹 만들기: 다른 그룹에서 빼고, 빈 그룹은 지움 · 풀기 · 멤버
  const a = makeGroup(MM.groups, [2, 3], '새 그룹'), b = ungroup(a.groups, 'g1');
  const okG = a.groups.find((x) => x.id === 'g1').parts.join() === '1' && a.groups.find((x) => x.id === a.id).parts.join() === '2,3' && b.length === 1 && makeGroup([{ id: 'g1', name: 'x', parts: [1] }], [1], 'y').groups.length === 1
    && groupMembers(MM, 'g1').join() === '1,2' && groupMembers(MM, '_light').join() === '4,5';
  // 그룹 눈: 하나라도 보이면 모두 숨김, 다 숨었으면 모두 보임
  const v1 = toggleVisibility('group:g1', false, 6, [1], false, [1, 2]), v2 = toggleVisibility('group:g1', false, 6, [1, 2, 3], false, [1, 2]);
  const okV = v1.hidden.join() === '1,2' && v2.hidden.join() === '3';
  console.log(okT && okG && okV ? 'PASS 부품 그룹: 트리(펼침·접힘·자동 광원 묶음) · 만들기·풀기 · 그룹 보기 전환' : (process.exitCode = 1, `FAIL 부품 그룹 ${okT} ${okG} ${okV} ${ids({})}`)); }
{ const { stageAvailability } = await import('../src/ui/m3/autodesign-panel.js');
  const P = (role, untrace) => ({ ...setPartMaterial(defaultPart(0, 'x', 1), 'opaque'), ...(role ? { role } : {}), ...(untrace ? { untrace } : {}) });
  const a = stageAvailability({ parts: [P(), P('light'), P(null, true), P()], light: { kind: 'manual' }, observe: { faces: [] } }, { non25: [0, 0, 0, 0] });
  console.log(a.housing.parts.join() === '0,3' ? 'PASS ④ 대상 부품: 광원으로 옮긴 LED·추적 제외 부품 빼고' : (process.exitCode = 1, `FAIL ④ 대상 ${a.housing.parts}`)); }
{ // 기구 최적화 창(2026-10-30): 계산 순서(위치 → 케이스 면 → Milky → 형상) · 적용한 항목 = 고정(다시 최적화 단추) · 오른쪽 모니터(진행 줄·지표·기록)
  const { STAGES, factorBoardHtml, monitorHtml } = await import('../src/ui/m3/opt-dash.js');
  const order = STAGES.map(([k]) => k).join();
  const b = factorBoardHtml(null, { locked: { position: { txt: 'LED 17개' } }, leds: 'LED 17개', on: {} }, (k) => ({ on: false, box: `<input type="checkbox" data-ad="${k}">`, opt: '', why: '' }));
  const okLock = /✓ 고정/.test(b) && b.includes('data-adunlock="position"') && !b.includes('data-ad="position"') && b.includes('data-ad="shape"');
  const S = { tgLen: 0.8, tgWid: 0.8, t0: 0, tiles: { position: { status: 'done', frac: 1, evals: [{ label: '1열 17개', Ulen: 0.84, Uwid: 0.81 }] }, housing: { status: 'off', evals: [] }, shape: { status: 'run', frac: 0.46, evals: [] }, milky: { status: 'off', evals: [] } },
    seq: [{ k: 'position', label: '1열 17개', Ulen: 0.84, Uwid: 0.81 }], before: { Ulen: 0.55, Uwid: 0.62 }, log: [{ sec: 92, k: 'position', label: '1열 17개', Ulen: 0.84, Uwid: 0.81 }], locked: { milky: true } };
  const m = monitorHtml(S, 130);
  const okMon = m.indexOf('① 위치') < m.indexOf('③ 형상') && m.includes('46.0%') && /고정/.test(m) && m.includes('84.0%') && m.includes('▲29.0%p') && factorBoardHtml(S, { on: {} }).includes('1열 17개') && m.includes('od-plot');   // 후보 이름 = 항목 아래 상세 표(2026-11-17)
  console.log(order === 'position,milky,shape' && okLock && okMon ? 'PASS 기구 최적화 창: 계산 순서 · 고정 항목 · 모니터(진행 줄·지표·기록)' : (process.exitCode = 1, `FAIL 최적화 창: ${order} lock ${okLock} mon ${okMon}`)); }
{ // 트리 우클릭 메뉴(2026-10-30): 고른 부품 수에 맞는 항목 · 그룹에서 빼기 · Shift 범위 선택
  const { treeCtxItems, removeFromGroups, rangeSelect } = await import('../src/ui/m3/feature-tree.js');
  const M = { parts: [{}, {}, {}, {}], groups: [{ id: 'g1', name: '그룹 1', parts: [1, 2] }] };
  const a = treeCtxItems(M, { node: 'part:3', multi: ['part:0', 'part:3'] }, 'part:3').map((x) => x.k);
  const b = treeCtxItems(M, { node: 'part:1', multi: [] }, 'part:1').map((x) => x.k);
  const c = treeCtxItems(M, { node: 'group:g1', multi: [] }, 'group:g1').map((x) => x.k);
  const lab = treeCtxItems(M, { node: 'part:3', multi: ['part:0', 'part:3'] }, 'part:3')[0].label;
  const r = removeFromGroups(M.groups, [2]), r2 = removeFromGroups(M.groups, [1, 2]);
  const rg = rangeSelect(['part:0', 'part:1', 'part:2', 'part:3'], 'part:1', 'part:3');
  const ok = a.join() === 'group,rename,eye,untrace,remove' && /2개/.test(lab) && b.join() === 'group,out,rename,eye,untrace,remove' && c.join() === 'ungroup,rename,eye,untrace' && r[0].parts.join() === '1' && r2.length === 0 && rg.join() === 'part:1,part:2,part:3';
  console.log(ok ? 'PASS 트리 우클릭 메뉴: 그룹 만들기(N개)·그룹에서 빼기·그룹 해제·이름·보기 · Shift 범위 선택' : (process.exitCode = 1, `FAIL 우클릭 메뉴 ${a} | ${b} | ${c} | ${lab} | ${JSON.stringify(r)} | ${rg}`)); }
{ // 선택 선 TXT(2026-10-30): 지정 점을 지나는 길이·폭 방향 원자료(평활 없음), 값 = 2D 최대 대비 %(2D TXT 와 같은 기준), 관측면 밖 = 빈칸·빈 줄 뺌
  const { lineTxt } = await import('../src/ui/m3/results-panel.js');
  const G = { ns: 3, nw: 4, ds: 2, cell: 1, w0: -2, L: 6, valid: [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0] };
  const map = [0, 1, 2, 0, 0, 3, 4, 0, 0, 5, 8, 0];   // 2D 최대 8
  const t = lineTxt(G, map, { s: 3, w: 0.5 }).split(String.fromCharCode(10)).filter((r) => r && !r.startsWith('#'));
  const tab = String.fromCharCode(9);
  const ok1 = t[0] === `s (mm)${tab}값 (%)` && t[1] === `1${tab}25.00` && t[2] === `3${tab}50.00` && t[3] === `5${tab}100.00`;   // w=0.5 줄(j=2): 2,4,8
  const ok2 = t[4] === `w (mm)${tab}값 (%)` && t[5] === `0.5${tab}50.00` && t[6] === `-0.5${tab}37.50` && t.length === 7;   // s=3 칸(i=1): 위 = +w, 빈 줄(±1.5) 뺌
  console.log(ok1 && ok2 ? 'PASS 선택 선 TXT: 길이·폭 원자료 · 2D 최대 대비 % · 관측면 밖 뺌' : (process.exitCode = 1, `FAIL 선택 선 TXT ${JSON.stringify(t)}`)); }
{ // 2D 칸 위치(2026-11-02): 빈 줄을 잘라도 칸 번호 j 의 w 는 전체 격자 기준 — 최저점 라벨·마우스 읽기가 빈 줄 수만큼 어긋나던 것
  const { mapCellSW, mapViewG } = await import('../src/ui/m3/results-panel.js');
  const G = { ns: 2, nw: 6, ds: 2, cell: 1, w0: -3, L: 4, valid: [0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0] }, V = mapViewG(G), [s, w] = mapCellSW(G, 1, 3);
  console.log(V.jA === 2 && s === 3 && w === 0.5 && w >= V.w0 && w <= V.w0 + V.nw * G.cell ? 'PASS 2D 칸 위치: 표시 범위를 잘라도 w 가 맞음' : (process.exitCode = 1, `FAIL 2D 칸 위치 ${s} ${w} ${JSON.stringify(V.w0)}`)); }
{ // 큰 창 2D 기본 비율: 116×16 mm = 실제 비율, 400×4.4 mm = 폭 확대(실제 비율이면 띠가 납작함)
  const { defaultEqual } = await import('../src/ui/m3/results-panel.js');
  const G = (L, nw, cell) => ({ L, nw, cell, ns: 1, w0: 0, valid: new Uint8Array(nw).fill(1) });
  console.log(defaultEqual(G(116, 11, 1.5)) === true && defaultEqual(G(400, 4, 1.1)) === false && defaultEqual(undefined) === true ? 'PASS 큰 창 2D 기본 비율' : (process.exitCode = 1, 'FAIL 큰 창 2D 기본 비율')); }
{ // Excel 용 CSV(2026-11-02): 탭 → 쉼표, CRLF, 쉼표·따옴표 칸은 묶음, 빈칸 유지
  const { toCsv } = await import('../src/ui/m3/results-panel.js');
  const c = toCsv('# 이름 a,b\ns\t값\t\n1.5\t"x"\t2.00');
  console.log(c === '"# 이름 a,b"\r\ns,값,\r\n1.5,"""x""",2.00' ? 'PASS CSV 변환' : (process.exitCode = 1, `FAIL CSV 변환 ${JSON.stringify(c)}`)); }
{ // ② 관측면 지정(2026-11-12 사용자 결정): 면이 없으면 바로 클릭 대기 · 이미 있으면 메뉴만(면 바꾸기는 메뉴의 단추) · 대기 중 다시 누르면 끝내기
  const { obsCmd } = await import('../src/ui/m3/command-bar.js');
  const a = obsCmd({ node: 'parts', pick: null }, 0), b = obsCmd({ node: 'parts', pick: null }, 2), c = obsCmd({ node: 'obs', pick: 'obs' }, 2), d = obsCmd({ node: 'light', pick: 'led' }, 2);
  ok(a.node === 'obs' && a.pick === 'obs', '면 없음 = 바로 클릭 대기');
  ok(b.node === 'obs' && b.pick === null, `이미 지정 = 메뉴만 (${JSON.stringify(b)})`);
  ok(c.pick === null && d.pick === null, '대기 중 다시 누름 = 끝내기 · 다른 클릭 대기도 끝냄'); }
{ // 부품 리스트(2026-11-11): 소재 칸만 3D 색 배경, 이름은 그대로 · 계산 제외는 색 없이 흐리게(k-off)
  const { defaultLight, defaultObserve } = await import('../src/engine/mech3d/defs.js');
  const M = { parts: [{ name: 'A', material: { kind: 'milky', milky: 2 } }, { name: 'B', material: { kind: 'milky', milky: 2 }, untrace: true }], light: defaultLight(), observe: defaultObserve(), groups: [] };
  const h = treeHtml(M, { node: null, line: null }), a = h.match(/data-node="part:0">.*?<\/div>/s)?.[0] ?? '', b = h.match(/data-node="part:1">.*?<\/div>/s)?.[0] ?? '';
  ok(/class="m3-badge k-milky" style="background:#[0-9a-f]{6};color:#[0-9a-f]{6}"/.test(a) && !/m3-lbl"[^>]*style/.test(a), `소재 칸만 3D 색: ${a.slice(-120)}`);
  ok(/class="m3-badge k-off"/.test(b) && !/m3-badge[^>]*style=/.test(b), `계산 제외 = 색 없이 흐리게: ${b.slice(-90)}`); }
{ // 3D 우클릭 메뉴(2026-11-02): 부품 숨기기·이 부품만·숨긴 것 다시 보기 · LED · 여러 개 선택
  const { viewCtxItems } = await import('../src/ui/m3/feature-tree.js');
  const names = ['A', 'B', 'C'], k = (o) => viewCtxItems({ names, ...o }).map((x) => x.k).join();
  const ok3 = k({ part: 1 }) === 'hide,only,remove' && viewCtxItems({ names, part: 1 })[0].label === 'B 숨기기' && viewCtxItems({ names, part: 1 })[2].label === 'B 삭제' && viewCtxItems({ names, part: 1, multi: [0, 1] })[2].label === '선택한 부품 2개 삭제' && viewCtxItems({ names, part: 1, multi: [0, 1] })[2].ids.join() === '0,1'
    && k({ part: 1, multi: [0, 1] }) === 'hideSel,only,remove' && k({ part: 1, hidden: [2] }) === 'hide,only,remove,all'
    && k({ selPart: 2, hidden: [2] }) === 'show,all' && k({ isLed: true }) === 'led' && k({ hideLeds: true }) === 'led,all' && k({}) === '';
  console.log(ok3 ? 'PASS 3D 우클릭 메뉴' : (process.exitCode = 1, `FAIL 3D 우클릭 메뉴 ${k({ part: 1 })} | ${k({ part: 1, multi: [0, 1] })} | ${k({ selPart: 2, hidden: [2] })}`)); }
{ // LED 한 개씩 보기·취소선·제목(2026-11-02)
  const { toggleLed, viewCtxItems, treeHead, toggleVisibility: tv } = await import('../src/ui/m3/feature-tree.js');
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), okL = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  okL(eq(toggleLed(1, [0, 1, 2], [], false), { hiddenLeds: [1], hideLeds: false }) && eq(toggleLed(1, [0, 1, 2], [1], false).hiddenLeds, []), 'LED 한 개 끄기·켜기');
  okL(eq(toggleLed(1, [0, 1, 2], [], true), { hiddenLeds: [0, 2], hideLeds: false }) && eq(toggleLed(1, [0, 1, 2], [], false, true).hiddenLeds, [0, 2]), '전체 끔에서 누름 · Shift = 그 LED 만');
  okL(eq(tv('parts', false, 3, [1], true).hiddenLeds, []), '모두 보기 = 한 개씩 숨긴 LED 도');
  const ks = (o) => viewCtxItems(o).map((x) => x.k).join();
  okL(ks({ isLed: true, ledRank: 3 }) === 'led1,led' && viewCtxItems({ isLed: true, ledRank: 3 })[0].label === 'LED 3 숨기기', 'LED 우클릭 = 이 LED · 모두');
  okL(viewCtxItems({ hiddenLeds: [1, 2] })[0].label === '숨긴 것 모두 보기 (LED 2개)', '숨긴 LED 수');
  const L0 = { kind: 'manual', spec: { beam: 120 }, manual: { count: 2, rows: 1, pitch: 0 } }, O0 = { targetLen: .8, targetWid: .8, faces: [] }, mat = { kind: 'opaque' };
  const M0 = { light: L0, observe: O0, parts: [{ name: 'A', material: mat, untrace: true }, { name: 'B', material: mat }] };
  const rows = [{ n: 1, rank: 1, s: 5, excluded: false }, { n: 0, rank: 2, s: 9, excluded: true }];
  const N = treeNodes(M0, { node: 'leds', ledSel: 1, hidden: [], hiddenLeds: [0] }, undefined, rows), by = (id) => N.find((x) => x.id === id);
  okL(by('led:1').label === 'LED 1' && by('led:1').eye === 'on' && by('led:0').eye === 'off' && by('led:1').sel, 'LED 노드 = 위치 순 번호 · 눈 · 선택');
  okL(by('led:0').strike && by('led:0').badge === '빛 끔', '빛 끈 LED = 취소선');
  okL(by('part:0').strike && !by('part:1').strike, '계산 제외 부품 = 취소선');
  okL(treeNodes(M0, { node: null, hidden: [], fold: { leds: true } }, undefined, rows).every((x) => !x.id.startsWith('led:')), 'LED 접기');
  okL(treeNodes(M0, { node: null, hidden: [] }, undefined, Array.from({ length: 31 }, (_, i) => ({ n: i, rank: i + 1, s: i }))).every((x) => !x.id.startsWith('led:')), 'LED 31개 = 처음엔 접힘');
  const H = treeHtml(M0, { node: null, hidden: [] }, undefined, rows);
  okL(/class="m3-node[^"]* untr"[^>]*data-node="part:0"/.test(H) && treeHead().includes('구성') && !treeHead().includes('설계 트리'), 'untr 클래스 · 제목 구성');
  // 숨김 / 추적 제외 / 둘 다 — 줄 모양으로 확실히 구분(2026-12-02 사용자): 추적 제외 = ⊘ 표시 + 주황, 마우스 올리면 상태 글
  const H2 = treeHtml(M0, { node: null, hidden: [0, 1] }, undefined, rows), row = (h, i) => h.match(new RegExp(`<div class="m3-node[^>]*data-node="part:${i}"[^>]*>.*?</div>`, 's'))?.[0] ?? '';
  okL(/m3-untr-ic/.test(row(H, 0)) && !/m3-untr-ic/.test(row(H, 1)), '추적 제외 부품 = ⊘ 표시');
  okL(/title="광선 추적 제외"/.test(row(H, 0)) && /title="숨김"/.test(row(H2, 1)) && /title="숨김 · 광선 추적 제외"/.test(row(H2, 0)) && !/title="[^"]*(숨김|추적)/.test(row(H, 1)), '상태 글: 숨김 / 추적 제외 / 둘 다');
  okL(/class="m3-node[^"]*hid untr/.test(row(H2, 0)), '둘 다 = hid + untr');
  // 우클릭 메뉴(트리·3D 공용) — 광선 추적 제외 항목도 같은 ⊘ 표시(2026-12-02)
  const { ctxItemHtml } = await import('../src/ui/m3/feature-tree.js');
  okL(typeof ctxItemHtml === 'function' && /m3-untr-ic[^>]*>⊘<\/span>광선 추적 제외/.test(ctxItemHtml({ k: 'untrace', label: '광선 추적 제외' })) && /m3-untr-ic/.test(ctxItemHtml({ k: 'pcbOff', label: 'PCB 광선 추적 제외' })) && !/m3-untr-ic/.test(ctxItemHtml({ k: 'eye', label: '보이기 / 숨기기' })) && /data-k="untrace"/.test(ctxItemHtml({ k: 'untrace', label: 'x' })), '우클릭 메뉴 추적 제외 = ⊘'); }
{ // 우클릭 빛 계산 제외(2026-11-02)
  const { untraceItem, treeCtxItems, viewCtxItems } = await import('../src/ui/m3/feature-tree.js');
  const okU = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const M1 = { parts: [{ name: 'A' }, { name: 'B', untrace: true }, { name: 'L', role: 'light' }], groups: [{ id: 'g', name: 'G', parts: [0, 1] }] };
  okU(untraceItem(M1, [0]).label === '광선 추적 제외' && untraceItem(M1, [0]).on === true, '포함 부품 = 제외');
  okU(untraceItem(M1, [1]).label === '광선 추적 다시 포함' && untraceItem(M1, [1]).on === false, '제외 부품 = 다시 포함');
  okU(untraceItem(M1, [0, 1]).label === '선택한 부품 2개 광선 추적 제외' && untraceItem(M1, [0, 1]).on === true, '섞임 = 모두 제외');
  okU(untraceItem(M1, [2]) === null && untraceItem(M1, [0, 2]).ids.join() === '0', '광원 부품 제외 대상 아님');
  okU(treeCtxItems(M1, { node: 'part:1', multi: [] }, 'part:1').some((x) => x.k === 'untrace' && x.ids.join() === '1'), '트리 부품 우클릭');
  okU(treeCtxItems(M1, { node: 'group:g', multi: [] }, 'group:g').find((x) => x.k === 'untrace').ids.join() === '0,1', '트리 그룹 우클릭 = 그룹 전체');
  okU(viewCtxItems({ part: 0, untrace: untraceItem(M1, [0]) }).map((x) => x.k).join() === 'hide,only,untrace,remove', '3D 부품 우클릭'); }
{ // 최적화 최종 결과를 .uds 에(2026-11-22 사용자) — 적용 전 = 결과 카드(+최종 판정 seed), 적용 뒤 = 적용 요약 + 되돌리기 + 고정. 실행 환경(ctx)·미리보기 메쉬는 빼고 열 때 다시 만듦
  const { adToFile, adFromFile } = await import('../src/ui/m3/autodesign-panel.js');
  const enc = (sd) => ({ ...sd, enc: true }), dec = (j) => ({ ...j, origin: 'file' });
  const r = { design: { milky: 7.65, positions: [{ s: 1, w: 0 }] }, best: { Ulen: 0.81 }, feasible: true, ctx: { M0: {}, line: { f: () => 1 } }, preview: { parts: [1] }, seed: { photons: 9 }, effects: { milky: 0.1 } };
  const f1 = JSON.parse(JSON.stringify(adToFile({ result: r, running: null }, enc)));
  ok(f1.kind === 'result' && f1.data.design.milky === 7.65 && !('ctx' in f1.data) && !('preview' in f1.data) && f1.data.seed.enc, '적용 전: 결과 카드 저장(ctx·미리보기 빼고 · seed 는 글로)');
  const b1 = adFromFile(f1, dec);
  ok(b1.result.design.positions[0].s === 1 && b1.result.seed.photons === 9 && !b1.result.seed.origin && b1.result.ctx === undefined, '되살림: seed 는 최적화 판정 값으로(파일 표시 아님) · ctx 는 부르는 쪽이 붙임');
  const ap = { ...r, seed: null, at: '10:00 적용' }, undo = { milky: [1, { kind: 'milky', milky: 5 }] };
  const f2 = JSON.parse(JSON.stringify(adToFile({ result: null, applied: ap, undo, locked: { milky: { at: 1 } } }, enc)));
  const b2 = adFromFile(f2, dec);
  ok(f2.kind === 'applied' && !('ctx' in f2.data.applied) && b2.applied.at === '10:00 적용' && b2.undo.milky[1].milky === 5 && b2.locked.milky.at === 1, '적용 뒤: 적용 요약 · 되돌리기 · 고정 저장');
  ok(adToFile({ result: r, running: { frac: 0.5 } }, enc) === null && adToFile({ result: null, applied: ap, undo: null }, enc) === null && adToFile(null, enc) === null && adFromFile(null, dec) === null, '실행 중 · 되돌린 뒤 · 없음 = 저장 안 함'); }
{ // 지난 최적화 후보(2026-11-07): 실행마다 정밀값이 있는 후보(최종안 + 재확인 대안, 겹침 제외)를 모아 균일도 순 표 · 고르면 적용
  const { histFromRun, mergeHist } = await import('../src/ui/m3/autodesign-panel.js');
  const { histTableHtml } = await import('../src/ui/m3/opt-dash.js');
  const v = (Ulen, Uwid, eff = 0.4) => ({ stats: { Ulen, Uwid }, eff });
  const d1 = { milky: 1, count: 29, rows: 2 }, d2 = { milky: 1, count: 30, rows: 2 }, d3 = { milky: 1, count: 28, rows: 2 };
  const res = { best: d1, verified: v(0.72, 0.86), steps: [{ stage: 'ledsVerify', tried: [{ design: d3, verified: v(0.67, 0.86) }, { design: d1, verified: v(0.72, 0.86) }, { design: d2, verified: v(0.73, 0.85), clash: true }] }] };
  const lab = (d) => `${d.rows}열 × ${d.count}`, r = { clash: 0 };
  const h = histFromRun(res, r, '10:00', lab);
  ok(h.length === 2 && h[0].kind === 'final' && h[0].label === '2열 × 29' && h.some((e) => e.label === '2열 × 28') && !h.some((e) => e.label === '2열 × 30') && h[0].r === r, `후보 모음: 최종 + 대안, 겹침·중복 제외 (${h.map((e) => e.label).join(', ')})`);
  ok(histFromRun({ ...res, unchanged: true, steps: [] }, r, 't', lab).length === 0 && histFromRun(res, { clash: 2 }, 't', lab).every((e) => e.kind !== 'final'), '현재안 유지·겹친 최종안은 빼기');
  // 2026-11-25: 2열이 부품과 겹쳐 검토 안 한 단계(pick = null)에서 결과 화면이 멈춤(histFromRun 이 q.design 읽다 오류)
  { let e = null, n = -1; try { n = histFromRun({ ...res, steps: [...(res.steps ?? []), { stage: 'ledsTwoRow', one: null, tried: [], pick: null, chosen: false, clash: '2열 = LED 몸체가 부품과 겹침' }] }, r, 't', lab).length; } catch (x) { e = x; }
    ok(!e && n >= 0, `2열 겹침 단계(pick 없음)에서도 지난 후보 만들기 (${e?.message ?? n})`); }
  const all = mergeHist(h, histFromRun({ best: { milky: 2 }, verified: v(0.81, 0.82) }, r, '10:05', () => 'Milky 2'));
  ok(all.length === 3 && all[all.length - 1].label === 'Milky 2', '실행마다 이어 붙임');
  const t = histTableHtml(all, 0.8, 0.8, false), i81 = t.indexOf('Milky 2'), i72 = t.indexOf('2열 × 29'), i67 = t.indexOf('2열 × 28');
  ok(i81 > 0 && i81 < i72 && i72 < i67 && /data-hpick="2"/.test(t) && /균일도 순/.test(t) && /od-ok/.test(t), '균일도 순 표 · 통과 표시 · 적용 단추(원래 번호)');
  { const tie = [{ label: 'A', Ulen: 0.789, Uwid: 0.418, eff: 0.3 }, { label: 'B', Ulen: 0.838, Uwid: 0.412, eff: 0.3 }], tt = histTableHtml(tie, 0.8, 0.8, false);
    ok(tt.indexOf('>B') < tt.indexOf('>A'), '표시값(내림)이 같으면 다른 균일도가 높은 안이 위'); }
  ok(/disabled/.test(histTableHtml(all, 0.8, 0.8, true)) && histTableHtml([], 0.8, 0.8, false) === '', '실행 중엔 적용 막음 · 후보 없으면 표 없음'); }
{ // 결과 화면(2026-11-08): 판정 한 줄 · 변화 카드 3개(이전 → 이후, 막대) · 무엇을 바꿔서 얼마나(항목별 효과 ≈) · 단추 · 접힌 상세
  const { resultViewHtml, stageEffects } = await import('../src/ui/m3/autodesign-panel.js');
  const r = { feasible: false, reason: '목표 미달 · 한계: 폭 방향 — 폭 가장자리가 가장 어두움', targets: { len: 0.8, wid: 0.8 }, stages: { shape: true, milky: true },
    cur: { milky: 2, Ulen: 0.65, Uwid: 0.62, eff: 0.433 }, best: { milky: 3.6, Ulen: 0.75, Uwid: 0.77, eff: 0.549 }, shape: { dt: 2, h: 0, R: 0.9 } };
  const eff = stageEffects({ shape: { Ulen: 0.7, Uwid: 0.74 }, milky: { Ulen: 0.72, Uwid: 0.75 } }, r.cur, r.best);
  ok(Math.abs(eff.shape.dl + eff.milky.dl - 0.1) < 1e-9 && Math.abs(eff.shape.dw + eff.milky.dw - 0.15) < 1e-9 && eff.milky.dl > eff.shape.dl, `항목 효과 합 = 전체 변화(배분): ${JSON.stringify(eff)}`);
  const h = resultViewHtml(r, { effects: eff, hist: [{ label: 'Milky 3.6', Ulen: 0.75, Uwid: 0.77, eff: 0.5 }] });
  // 2026-11-25 사용자: [적용 안 함] 뒤에도 결과 다시 보기 — 보기만(적용·이어서·3D 바꾸기 단추 없음, 지난 후보에서 골라 적용)
  { const hv = resultViewHtml(r, { viewOnly: true, hist: [{ label: 'Milky 3.6', Ulen: 0.75, Uwid: 0.77, eff: 0.5 }] });
    ok(/적용 안 함 — 보기만/.test(hv) && !/data-ad="apply"/.test(hv) && !/data-ad="continue"/.test(hv) && !/data-ad="cancel"/.test(hv) && !/data-ad="pvSwap"/.test(hv) && /data-ad="toSet"/.test(hv) && /지난 후보/.test(hv), '보기만 결과 화면: 결정 단추 없음 · 설정 바꾸기·지난 후보 남음'); }
  { const src = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
    ok(/function adCancel\(\) \{ const st = adState\(\); st\.lastResult = st\.result;/.test(src) && /viewOnly: !st\.result && !!st\.lastResult/.test(src) && /st\.lastResult = null/.test(src), '적용 안 함 = 마지막 결과를 보기용으로 남김 · 새 실행·적용 때 지움'); }
  { const hs = resultViewHtml({ ...r, sharpErr: '노이즈 0.5% 재계산 실패(Worker 응답 없음 (chunk 90초)) — 노이즈 1.0% 값으로 판정' });
    ok(/rs-note warn[^>]*>⚠ [^<]*재계산 실패/.test(hs) && !/💡 노이즈 0\.5%/.test(hs), '정밀 재계산 실패 = 결과 화면에 경고 한 줄(2026-11-17)'); }
  ok(h.includes('목표 미달') && !/rs-card/.test(h), '판정 · 카드 없음(값은 진행 그래프 제목 줄, 2026-11-17 사용자)');
  { const { factorResult } = await import('../src/ui/m3/autodesign-panel.js'), F = (k) => factorResult(r, eff, {}, k);
    ok(!h.includes('class="rs-fb ') && F('shape').chg && F('milky').chg && F('milky').body.includes('3.60') && /길이 \+\d+\.\d%p/.test(F('milky').eff) && !F('position').chg && F('position').chip === '안 돌림', '결과 = 설계 인자 상자 자리에(이전 → 이후 · 효과 · 상태)'); }
  ok(h.includes('data-ad="apply"') && h.includes('data-ad="hpick" data-v="0"') && h.includes('<details class="rs-hist" data-keep="history">') && h.indexOf('data-ad="apply"') < h.indexOf('class="rs-hist"'), '적용 버튼 뒤 지난 후보 기본 접기');
  const closeResult = resultViewHtml({ ...r, feasible: true, best: { ...r.best, Ulen: 0.805, Uwid: 0.92 }, targets: { len: 0.8, wid: 0.8, judge: { all: 'near', len: 'near', wid: 'ok' } } });
  ok(closeResult.includes('목표 근처') && closeResult.includes('80.5% ≈') && !closeResult.includes('80.5% ✓'), '오차 범위 안 후보는 길이도 근처 표시');
  { const many = Array.from({ length: 6 }, (_, i) => ({ label: `M${i}`, Ulen: 0.7 + i * 0.01, Uwid: 0.7, eff: 0.5 })), hm = resultViewHtml(r, { hist: many }), h1 = resultViewHtml(r, { hist: many.slice(0, 1) });
    ok((hm.match(/data-ad="hpick"/g) ?? []).length === 6 && hm.includes('6개') && !hm.includes('data-ad="histAll"') && hm.includes('rs-histt') && h1.includes('rs-histt') && hm.includes('<colgroup>'), '지난 후보: 같은 크기 표(고정 높이 · 넘치면 스크롤 · 열 폭 고정)'); }
  { const { clip } = await import('../src/ui/m3/autodesign-panel.js'); ok(clip('가'.repeat(30), 10).includes('…') && clip('가'.repeat(30), 10).includes('title=') && clip('짧음', 10) === '짧음', '긴 글 = … + 전체는 마우스'); }
  ok((h.replace(/\stitle="[^"]*"/g, '').match(/한계/g) ?? []).length === 1, '한계 한 번만(화면에 보이는 글 기준 — 전체 설명은 마우스)');
  const a = resultViewHtml(null, { applied: { ...r, at: '13:57' } });
  ok(a.includes('적용됨') && a.includes('13:57') && a.includes('data-ad="revert"') && !a.includes('data-ad="apply"'), '적용 뒤: 적용됨 · 되돌리기');
  { const { factorResult } = await import('../src/ui/m3/autodesign-panel.js'); ok(/효과 ≈/.test(factorResult({ ...r, at: '13:57' }, eff, {}, 'shape').eff), '적용 뒤에도 항목별 효과'); } }
{ // 광분포 진행 그래프 안내선(2026-11-08): 오차·균일도 둘 다 가로·세로 안내선 + 눈금 글
  const { simPlotSvg, simCaption } = await import('../src/ui/m3/opt-dash.js');
  const H = [{ ph: 1e6, noise: 0.04, Ulen: 0.5, Uwid: 0.6 }, { ph: 4e6, noise: 0.02, Ulen: 0.7, Uwid: 0.75 }], svg = simPlotSvg(H, 0.01, { targetLen: 0.8, targetWid: 0.8 }, 600, 160);
  const parts = svg.split('<svg').slice(1), gl = (s, v) => (s.match(new RegExp(`class="od-gl ${v}"`, 'g')) ?? []).length;
  ok(parts.length === 2 && parts.every((s) => gl(s, 'h') >= 2 && gl(s, 'v') >= 2), `두 그래프 모두 가로·세로 안내선: ${parts.map((s) => `${gl(s, 'h')}/${gl(s, 'v')}`)}`);
  ok(/text-anchor="middle">[0-9,]+만</.test(svg), '세로 안내선 눈금 = 광선 수');
  ok(simCaption(H, 0.01, {}, 'done') === '광선 400만 / 총 400만', '광선 수 글'); }
{ // 관측면 우클릭(2026-11-08): 트리 '관측면' 행 · 3D 관측면 위 → 보이기/감추기
  const { treeCtxItems, treeHasCtx, viewCtxItems } = await import('../src/ui/m3/feature-tree.js');
  const M = { parts: [{}, {}] };
  const t1 = treeCtxItems(M, {}, 'obs', { obsOn: true }), t0 = treeCtxItems(M, {}, 'obs', { obsOn: false });
  const v1 = viewCtxItems({ part: 1, obsHit: true, obsOn: true }), v0 = viewCtxItems({ part: null, obsOn: false }), vn = viewCtxItems({ part: 1, obsHit: false, obsOn: true });
  const ok = treeHasCtx('obs') && t1[0]?.k === 'obsShow' && t1[0].label === '관측면 감추기' && t0[0]?.label === '관측면 보이기'
    && v1[0]?.k === 'obsShow' && v1[0].label === '관측면 감추기' && v0.some((x) => x.k === 'obsShow' && x.label === '관측면 보이기') && !vn.some((x) => x.k === 'obsShow');
  console.log(ok ? 'PASS 관측면 우클릭: 트리 · 3D 에서 보이기/감추기' : (process.exitCode = 1, `FAIL 관측면 우클릭 ${JSON.stringify([t1, t0, v1, v0, vn])}`)); }
{ // three.js 는 불투명 목록을 먼저, 투명 목록을 나중에 그린다 — 색지도가 불투명 목록이면 renderOrder 와 상관없이 투명 부품(확산판)이 위를 덮어 분포가 안 보임
  const { readFileSync } = await import('node:fs'), view = readFileSync(new URL('../src/ui/mech3d-view.js', import.meta.url), 'utf8');
  const mat = view.match(/obsMesh = new THREE\.Mesh\(g, new THREE\.MeshBasicMaterial\(\{([^}]*)\}/)?.[1] ?? '';
  console.log(/transparent:\s*true/.test(mat) ? 'PASS 관측면 색지도: 투명 부품 위에 그림' : (process.exitCode = 1, `FAIL 관측면 색지도 재질 ${mat}`));
  // 앞에 다른 부품이 있으면 가려져야(2026-11-30 사용자: 관측면만 보이는 문제) — 깊이 검사 켬. 투명 부품은 깊이를 안 써서 그 위엔 그대로 보임
  const hi = view.match(/function obsFill[\s\S]*?MeshBasicMaterial\(\{([^}]*)\}/)?.[1] ?? '';
  const okD = !/depthTest:\s*false/.test(mat) && !/depthTest:\s*false/.test(hi);
  console.log(okD ? 'PASS 관측면 색지도·강조: 앞 부품에 가려짐(깊이 검사)' : (process.exitCode = 1, 'FAIL 관측면 색지도·강조가 앞 부품을 뚫고 보임(depthTest false)')); }
{ // 구성 트리(2026-11-12 화면 다시 그리기 3단계): 관측면·부품·광원 = 같은 단계 묶음(아이콘·개수) · 광원은 처음 접힘(접혀도 LED 개수 보임)
  const okG = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { treeNodes: tn, treeHtml: th, treeHead: hd } = await import('../src/ui/m3/feature-tree.js');
  const N = tn(M, { node: null, line: { kind: 'line', closed: false, length: 116, width: 16 } });
  const top = N.filter((n) => n.grp0);
  okG(top.map((n) => n.id).join() === 'obs,parts,light' && top.every((n) => n.icon && !n.child), `같은 단계 묶음: ${top.map((n) => n.id).join()}`);
  okG(N[0].label === '관측면' && !N.some((n) => n.top), '관측면 이름에 기호 없음 · 밑줄 구분 없음');
  const lt = N.find((n) => n.id === 'light');
  okG(lt.fold === 'closed' && !N.some((n) => n.id === 'leds') && lt.badge === 'LED 10개', `광원 처음 접힘 · 배지에 개수: ${lt.badge}`);
  const open = tn(M, { node: null, line: null, fold: { light: false } });
  okG(open.some((n) => n.id === 'leds') && !/LED ×/.test(open.find((n) => n.id === 'light').badge), '펼치면 LED 줄이 따로 보이고 배지엔 개수 없음');
  okG(tn(M, { node: 'leds', line: null }).some((n) => n.id === 'leds'), 'LED 를 고르면(3D·트리) 광원이 접혀 있어도 펼쳐 보임');
  const H = th(M, { node: null, line: null });
  const part = { ...M.parts[0], role: 'part', material: { kind: 'opaque' }, reflMaterial: null, matAuto: false };
  const design = { ...M, groups: [], parts: [{ ...part, name: 'Cap:1' }, { ...part, name: 'Cap:2', matAuto: true }] };
  const shown = th(design, { node: 'part:0' });
  okG(!/select-(auto|unset)/.test(shown) && shown.includes('data-tact="select-same"'), '트리에서는 같은 이름 선택만 유지');
  okG(!th(design, { node: 'parts' }).includes('m3-part-select'), '소재 지정은 부품 속성의 두 탭에서만 제공');
  okG(!th(design, { fold: { parts: true } }).includes('m3-part-select') && !hd(design).includes('data-tact'), '부품을 접으면 선택 메뉴도 숨김');
  okG(/m3-node[^"]* g0[^"]*"[^>]*data-node="obs"/.test(H) && /class="m3-gi[^"]*"/.test(H) && hd().includes('구성'), 'HTML: 묶음 줄(g0) · 아이콘 · 제목 구성');
}
{ // 결과 요약 카드 종합 판정(2026-11-12 화면 다시 그리기 5단계) — judgeText 를 그대로 묶음(숫자·판정 규칙 안 바뀜)
  const okV = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { overallVerdict } = await import('../src/ui/m3/results-panel.js'), O = { targetLen: 0.8, targetWid: 0.8 };
  okV(overallVerdict({ Ulen: 0.85, Uwid: 0.9, relNoise: 0.01 }, O).cls === 'ok' && /통과/.test(overallVerdict({ Ulen: 0.85, Uwid: 0.9, relNoise: 0.01 }, O).text), '둘 다 합격 = 목표 통과');
  okV(overallVerdict({ Ulen: 0.5, Uwid: 0.9, relNoise: 0.01 }, O).cls === 'bad' && /미달/.test(overallVerdict({ Ulen: 0.5, Uwid: 0.9, relNoise: 0.01 }, O).text), '하나라도 미달 = 목표 미달');
  okV(overallVerdict({ Ulen: 0.5, Uwid: 0.5, relNoise: 0.2 }, O).cls === 'busy', '노이즈 큼 = 판정 보류');
  okV(overallVerdict({ Ulen: 0.85, Uwid: null, relNoise: 0.01 }, O).cls === 'ok', '폭 판정 불가 = 길이로만');
  okV(overallVerdict(null, O).cls === '' && overallVerdict({ empty: true }, O).text === '', '결과 없음 = 배지 없음');
  const a = overallVerdict({ Ulen: 0.79999, Uwid: 0.9, relNoise: 0.001 }, O), b = judgeText(0.79999, 0.8, null, 0.001);
  okV(a.cls === b.cls, `경계값도 judgeText 와 같은 판정(${a.cls} / ${b.cls})`);
}
{ // 아래 상태줄 시뮬레이션 상태 글(2026-11-12 화면 다시 그리기 6단계) — 예전 시뮬레이션 카드 글 그대로
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { simStateText } = await import('../src/ui/m3/opt-dash.js');
  okS(simStateText('running') === '계산 중' && simStateText('paused', '', true) === '중지됨' && simStateText('paused') === '일시정지', '계산 중 · 중지됨 · 일시정지');
  okS(simStateText('done', 'converged') === '계산 완료 — 노이즈 충분히 작음' && simStateText('done', 'adopted') === '계산 완료 — 기구 최적화 최종 판정 값' && simStateText('done', 'limit') === '계산 한도 도달 — 노이즈가 아직 큼', '완료 이유별 글');
  // '목표'는 균일도 판정에만(2026-11-12 평가: "완료 — 목표 정확도 도달" 옆 "✕ 목표 미달" 이 헷갈림)
  okS(simStateText('done', 'judgeLimit') === '계산 멈춤 — 판정 경계에서 5분 더 계산함(노이즈 0.5% 못 닿음)', '판정 경계 5분 한도 글(2026-11-22)');
  okS(simStateText('done', 'restored') === '계산 완료 — 파일에 저장된 결과', '저장된 결과 글(2026-11-22)');
  okS(['converged', 'adopted', 'limit', 'judgeLimit', 'restored'].every((r) => !/목표|미달/.test(simStateText('done', r))), '계산 상태 글에 목표·미달 없음');
  const { simCtl, optCtl } = await import('../src/ui/m3/run-ctl.js');
  okS(simCtl({ state: 'done' }).runLabel === '▶ 시뮬레이션 실행' && optCtl({}).runLabel === '▶ 최적화 시작' && optCtl({ running: true, paused: true }).runLabel === '▶ 최적화 이어서', '실행 단추 이름 = 무엇을 실행하는지');
  okS(simStateText('running', '', false, true) === '기구 최적화 중 — 일시정지(끝나면 이어서)' && simStateText('') === '', '기구 최적화 중 · 상태 없음');
}
{ // 판정 배지 옆 '다음 할 일' 단추(2026-11-12) — 미달·근처 = 기구 최적화 창, 통과 = 크게 보기, 계산 중·결과 없음 = 없음
  const okN = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { nextAction } = await import('../src/ui/m3/results-panel.js');
  okN(nextAction('bad')?.k === 'opt' && /최적화/.test(nextAction('bad').label) && nextAction('near')?.k === 'opt', '미달·근처 → 기구 최적화로 개선');
  okN(nextAction('ok')?.k === 'big' && /크게/.test(nextAction('ok').label), '통과 → 크게 보기');
  okN(nextAction('busy') === null && nextAction('') === null, '계산 중·결과 없음 → 단추 없음');
}
{ // 최적화 창 큰 숫자 = 시작값 포함 '지금까지 최고'(2026-11-12 평가: 21.8% → 6.3% → 45.7% 로 흔들려 나빠지는 줄 앎) · 방금 시험한 후보는 작게
  const okK = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])); tiles.milky = { status: 'run', frac: 0.4, evals: [] };
  const base = { tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.218, Uwid: 0.2 }, tiles };
  const big = (h) => [...h.matchAll(/class="om-v[^"]*">([^<]*)</g)].map((x) => x[1]);
  const a = monitorHtml({ ...base, seq: [{ k: 'milky', Ulen: 0.063, Uwid: 0.1 }] }, 5);
  okK(big(a)[0] === '21.8%' && big(a)[1] === '20.0%', `시작보다 나쁜 후보만 있으면 큰 숫자 = 시작값: ${big(a).join(' ')}`);
  okK(/방금 후보 6\.3%/.test(a), '방금 시험한 후보는 작은 글씨로');
  const b = monitorHtml({ ...base, seq: [{ k: 'milky', Ulen: 0.063, Uwid: 0.1 }, { k: 'milky', Ulen: 0.457, Uwid: 0.386 }, { k: 'milky', Ulen: 0.3, Uwid: 0.3 }] }, 9);
  okK(big(b)[0] === '≈45.7%' && /방금 후보 30\.0%/.test(b), `나은 후보가 나오면 그 값, 뒤에 나쁜 후보가 와도 유지: ${big(b).join(' ')}`);
  const c = monitorHtml({ ...base, seq: [{ k: 'milky', Ulen: 0.457, Uwid: 0.386 }], ended: true, endSec: 9, final: { Ulen: 0.44, Uwid: 0.38 } }, 9);
  okK(big(c)[0] === '44.0%' && !/방금 후보/.test(c), '끝나면 최종 판정 값, 방금 후보 글 없음');
}
{ // 최적화 뒤에도 미달 → 다음 할 일 안내(2026-11-12 평가) — 안 돌린 항목을 켜 보라고만(몰래 켜지 않음)
  const okT = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { nextTryText } = await import('../src/ui/m3/autodesign-panel.js');
  const r = { feasible: false, stages: { milky: true }, best: { Ulen: 0.457, Uwid: 0.386 }, targets: { len: 0.8, wid: 0.8 } };
  const t = nextTryText(r);
  okT(/위치/.test(t) && /형상/.test(t) && !/Milky/.test(t) && /−34\.3%p/.test(t) && /−41\.4%p/.test(t), `안 돌린 위치·형상 + 남은 차이: ${t}`);
  okT(nextTryText({ ...r, stages: { leds: true, shape: true, milky: true } }) === '' && nextTryText({ ...r, feasible: true }) === '', '다 돌렸거나 통과면 안내 없음');
  okT(/형상/.test(nextTryText({ ...r, stages: { position: true, leds: true, milky: true } })) && !/위치/.test(nextTryText({ ...r, stages: { position: true, leds: true, milky: true } })), '위치를 돌렸으면 형상만');
}
{ const { nextAction } = await import('../src/ui/m3/results-panel.js');
  console.log(nextAction('bad', 0.98)?.label === '최적화 진행 중 98.0%' && nextAction('bad', 0.98).k === 'opt' && nextAction('ok', 0.5)?.k === 'big' ? 'PASS 최적화 도는 중 = 판정 옆 단추에 진행률' : (process.exitCode = 1, `FAIL 최적화 진행률 단추: ${JSON.stringify(nextAction('bad', 0.98))}`)); }
{ // 떠 있는 창은 상단 바(메뉴) 아래로만(2026-11-12 평가: 접은 최적화 창이 메뉴를 가림)
  const okW = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { clampRect, fitRect } = await import('../src/ui/m3/monitor.js');
  okW(clampRect({ x: 100, y: 0, w: 400, h: 300 }, 1600, 900, 56).y === 56 && fitRect({ x: 100, y: 0, w: 400, h: 300 }, 1600, 900, 56).y === 56, '위 경계 = 상단 바 아래');
  okW(clampRect({ x: 100, y: 0, w: 400, h: 300 }, 1600, 900).y === 8, '위 경계를 안 주면 예전처럼 8');
  okW(fitRect({ x: 0, y: 0, w: 400, h: 2000 }, 1600, 900, 56).h <= 900 - 56 - 8, '높이도 상단 바 아래 공간에 맞춤');
  const { maxRect } = await import('../src/ui/m3/monitor.js'), m = maxRect?.(1600, 900, 96);   // 최적화 창 [⤢ 크게](2026-11-12 평가 5: 창이 작아 안에서 스크롤)
  { const { monTabsHtml } = await import('../src/ui/m3/monitor.js'), h = monTabsHtml?.('run', { set: true, run: true, result: false }) ?? '';   // 2026-11-17 사용자: 설정/진행/결과 탭 다시
    const bt = [...h.matchAll(/<button[^>]*data-mon-tab="(\w+)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2], m[0]]);
    okW(bt.map((x) => x[1]).join(' ') === '설정 진행 결과' && /class="on"/.test(bt[1]?.[2] ?? '') && /aria-selected="true"/.test(bt[1]?.[2] ?? '') && /disabled/.test(bt[2]?.[2] ?? '') && !/disabled/.test(bt[0]?.[2] ?? ''),
      `최적화 창 = 누르는 탭 3개(지금 화면 표시 · 결과 없으면 결과 탭 못 누름): ${h}`); }
  okW(m && m.x === 8 && m.y === 96 && m.w === 1584 && m.h === 900 - 96 - 8, `크게 = 상단 바·단계 막대 아래 화면 전체: ${JSON.stringify(m)}`);
}
{ // 최종 판정(몇 분)에도 남은 시간 — 90초 넘으면 분 단위(2026-11-12 평가: 검증 2~3분 동안 남은 시간 없음)
  const { etaText } = await import('../src/ui/m3/autodesign-panel.js');
  console.log(etaText(120000, 0.5) === '남은 약 2분' && etaText(60000, 0.5) === '남은 약 60초' ? 'PASS 남은 시간 분 단위' : (process.exitCode = 1, `FAIL 남은 시간 분 단위: ${etaText(120000, 0.5)}`));
  const { readFileSync } = await import('node:fs'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  console.log(!/\/몇 분\/\.test\(text\) \? ''/.test(app) ? 'PASS 몇 분 걸리는 단계에도 남은 시간 표시' : (process.exitCode = 1, 'FAIL 몇 분 단계에서 남은 시간을 숨김'));
}
{ // 실행 중 큰 숫자 = 대략값 안내(2026-11-12 평가: 실행 중 51.3/37.7 → 최종 53.6/46.1 이유 없음)
  const { monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])); tiles.milky = { status: 'run', frac: 0.4, evals: [] };
  const base = { tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.2, Uwid: 0.2 }, tiles, seq: [{ k: 'milky', Ulen: 0.5, Uwid: 0.4 }] };
  const run = monitorHtml(base, 5), end = monitorHtml({ ...base, ended: true, endSec: 9, final: { Ulen: 0.53, Uwid: 0.46 } }, 9);
  console.log(/om-uh" title="[^"]*대략값[^"]*정밀 재계산/.test(run) && /목표에 더 모자란/.test(run) && !/om-uh" title=/.test(end) ? 'PASS 실행 중 큰 숫자 = 대략값 · 최고 기준 안내' : (process.exitCode = 1, 'FAIL 대략값 안내'));
}
{ // 항목 카드 한 줄 설명(2026-11-12 평가: 무엇을 얼마나 바꾸는지 없음)
  const { factorBoardHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }]));
  const h = factorBoardHtml({ tgLen: 0.8, tgWid: 0.8, tiles }, { on: {} }, (k) => ({ on: true, box: `<input type="checkbox" data-ad="${k}">`, opt: '', why: '' }));
  const d = [...h.matchAll(/class="fb-i" title="([^"]*)"/g)].map((x) => x[1]);   // 설명 = ⓘ 에 마우스(2026-11-12)
  console.log(d.length === 3 && /LED/.test(d.join()) && /입광면/.test(d.join()) && /0~10/.test(d.join()) ? `PASS 항목 카드 설명 3개` : (process.exitCode = 1, `FAIL 항목 카드 설명: ${d.join(' | ')}`));
}
{ // 중지하면 돌던 항목 = '중지됨'(2026-11-12 평가: 중지 뒤에도 '진행 90.0%' 가 남음)
  const { stopTiles, factorBoardHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])); tiles.milky = { status: 'run', frac: 0.9, evals: [] }; tiles.position = { status: 'done', frac: 1, evals: [] };
  const S = { tgLen: 0.8, tgWid: 0.8, tiles }; stopTiles(S);
  const h = factorBoardHtml(S, { on: {} }, (k) => ({ on: true, box: '', opt: '', why: '' }));
  console.log(S.tiles.milky.status === 'stop' && /중지됨/.test(h) && !/진행 90/.test(h) && S.tiles.position.status === 'done' ? 'PASS 중지 = 돌던 항목 중지됨' : (process.exitCode = 1, `FAIL 중지 표시: ${S.tiles.milky.status}`));
}
{ // 적용 뒤에도 판정·참고 메모가 남음 · 적용한 후보는 '적용됨'(눌러도 같은 것 다시 적용 안 함)(2026-11-12 평가)
  const { resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const applied = { at: '12:00 적용', feasible: false, stages: { milky: true }, cur: { Ulen: 0.2, Uwid: 0.2, eff: 0.18 }, best: { Ulen: 0.536, Uwid: 0.461, eff: 0.115 }, targets: { len: 0.8, wid: 0.8 }, reason: '' };
  const hist = [{ label: 'Milky 4.50', kind: 'final', Ulen: 0.536, Uwid: 0.461, eff: 0.115, applied: true }];
  const h = resultViewHtml(null, { applied, hist });
  console.log(/적용됨/.test(h) && /남은 차이/.test(h) && /광 효율 .*감소/.test(h) && /data-v="0" disabled/.test(h) ? 'PASS 적용 뒤 메모 유지 · 적용한 후보 단추 잠금' : (process.exitCode = 1, 'FAIL 적용 뒤 메모·후보 단추'));
}
{ // ⑤ 단계 글: 적용한 뒤 = '적용됨 · 목표 미달'(2026-11-12 평가: '필요 — 목표 미달' 로 돌아가 적용이 안 된 줄 앎)
  const { flowState } = await import('../src/ui/m3/command-bar.js'), M = { observe: { targetLen: 0.8, targetWid: 0.8 } };
  const f = flowState({ state: 'done' }, { Ulen: 0.536, Uwid: 0.461 }, M, { applied: true }), g = flowState({ state: 'done' }, { Ulen: 0.85, Uwid: 0.9 }, M, { applied: true });
  console.log(f.opt.text === '적용됨 · 목표 미달' && f.opt.cls === 'need' && g.opt.text === '적용됨 · 목표 통과' && g.opt.done ? 'PASS ⑤ 적용됨 표시' : (process.exitCode = 1, `FAIL ⑤ 적용됨: ${f.opt.text} / ${g.opt.text}`));
}
{ // 문구 정리(2026-11-12 평가): '버리기' → '적용 안 함', 일시정지 '조각' 없음
  const { readFileSync } = await import('node:fs'), pn = readFileSync(new URL('../src/ui/m3/autodesign-panel.js', import.meta.url), 'utf8'), ap = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  console.log(!/>버리기</.test(pn) && />적용 안 함</.test(pn) && !/조각까지만 받음/.test(ap) ? 'PASS 문구: 적용 안 함 · 조각 없음' : (process.exitCode = 1, 'FAIL 문구 정리'));
}
{ // 회색 작은 글 줄이기(2026-11-12 사용자: 정신없음) — 화면엔 짧은 요약, 긴 설명은 마우스를 올리면(title) · 설정으로 돌아가는 단추
  const okG = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const vis = (h) => h.replace(/\s(title|aria-label)="[^"]*"/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const { factorBoardHtml, monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = () => Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }]));
  const fb = factorBoardHtml({ tgLen: 0.8, tgWid: 0.8, tiles: tiles() }, { on: {} }, (k) => ({ on: true, box: `<input type="checkbox" data-ad="${k}">`, opt: '', why: '' }));
  okG(!/class="fb-desc/.test(fb) && /title="LED 개수·간격/.test(fb) && !/LED 개수·간격/.test(vis(fb)) && (fb.match(/ⓘ/g) ?? []).length === 3, '항목 카드 설명 = ⓘ 에 마우스(화면엔 안 씀)');
  const t = tiles(); t.milky = { status: 'run', frac: 0.4, evals: [] };
  const run = monitorHtml({ tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.2, Uwid: 0.2 }, tiles: t, seq: [{ k: 'milky', Ulen: 0.5, Uwid: 0.4 }] }, 5);
  okG(!/om-kpi-note/.test(run) && /title="[^"]*대략값/.test(run) && /≈50\.0%/.test(vis(run)), `진행 중 큰 숫자 = ≈ 표시 + 설명은 마우스: ${vis(run).slice(0, 60)}`);
  const stop = monitorHtml({ tgLen: 0.8, tgWid: 0.8, before: {}, tiles: tiles(), seq: [], stopped: true }, 5);
  okG(/data-adset/.test(stop), '중지 뒤 = [설정 바꾸기] 단추');
  const { resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const r = { feasible: false, reason: '목표 미달 · 한계: 폭 방향 — 폭 가장자리가 가장 어두움(가장자리 감쇠)', targets: { len: 0.8, wid: 0.8 }, stages: { milky: true },
    cur: { milky: 2, Ulen: 0.25, Uwid: 0.19, eff: 0.192 }, best: { milky: 3.48, Ulen: 0.551, Uwid: 0.127, eff: 0.148 }, peek: { cap: 5, rows: [] }, hint: { finish: { part: 1 }, text: '백색 95%', Ulen: 0.6, Uwid: 0.15, base: { Ulen: 0.552, Uwid: 0.122 } } };
  const h = resultViewHtml(r, { hist: [{ label: 'Milky 3.48', Ulen: 0.551, Uwid: 0.127, eff: 0.148 }] });
  const notes = [...h.matchAll(/<(?:div|button)[^>]*class="rs-note[^"]*"[^>]*>([\s\S]*?)<\/(?:div|button)>/g)].map((x) => vis(x[1]));
  okG(notes.length >= 3 && notes.every((n) => n.length <= 42) && /광 효율 −4\.4%p/.test(vis(h)) && /어두워짐/.test(h) && !/어두워짐/.test(vis(h)), `참고 줄 = 짧게(≤42자) · 긴 글은 마우스: ${notes.join(' | ')}`);
  okG(/한계: 폭 방향/.test(vis(h)) && !/가장자리 감쇠/.test(vis(h)) && !/골라서/.test(vis(h)) && /data-ad="toSet"/.test(h), `판정 한계 짧게 · 지난 후보 머리 설명 숨김 · [설정 바꾸기]: ${vis(h).slice(0, 120)}`);
}
{ // 기구 최적화 그래프 = 정밀 검증 결과(최종안·대안 — 지난 후보 표의 값)도 실시간으로(2026-11-13 사용자: 표에 있던 값이 그래프엔 없음)
  const okV = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { pushEvals, factorChartSvg, monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const S = { tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.3, Uwid: 0.3 }, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), seq: [], log: [] };
  pushEvals(S, 'milky', [{ label: 'Milky 2', Ulen: 0.5, Uwid: 0.4 }]);
  pushEvals(S, 'final', [{ label: 'LED 8개', Ulen: 0.72, Uwid: 0.61 }]);
  pushEvals(S, 'final', [{ label: 'LED 10개', Ulen: 0.81, Uwid: 0.8, est: true }]);
  okV(S.seq.length === 3 && S.seq[1].k === 'verify' && S.seq[1].vf && S.verify.label === 'LED 10개' && S.tiles.milky.evals.length === 1, '검증 결과도 그래프 순서(seq)에 들어감 · 마지막 검증값 그대로');
  const g = factorChartSvg(S, S.before, 600, 170);
  okV((g.match(/class="od-vf/g) ?? []).length === 2 && /검증/.test(g) && /LED 8개 · 길이 72\.0%/.test(g), '그래프에 검증 점(길이·폭) · 검증 띠 · 마우스 값');
  const m = monitorHtml({ ...S, tiles: { ...S.tiles, milky: { status: 'run', frac: 0.5, evals: S.tiles.milky.evals } } }, 5);
  okV(/≈50\.0%/.test(m) && !/81\.0%/.test(m), '진행 지표(지금까지 최고)는 그대로 — 검증 점은 그래프에만');
}
{ // 2026-11-13 사용자: 큰 창 2D 확대·영역 선택이 아직 안 됨(링 = 늘 링 모양 그림이라 펼친 그림 조건에 안 걸림) · 진행 칸이 그래프 없이 빈 공간
  const okR = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8'), od = readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  okR(/v\.G\.closed && !cv\._flat \? 'ring'/.test(rp) && /cv\._flat = true/.test(rp), '링도 확대·영역 선택 = 펼친 그림으로 바꿈');
  okR(/od-noplot/.test(od) && /\.m3-big-prog\.od-noplot/.test(css), '추이 기록이 없으면 진행 칸 = 한 줄로 줄임');
}
{ // 2026-11-13 사용자 묶음: 그래프 인자별 점 수 맞춤 · 지난 후보 한 번만(스크롤 없이) · 2D 영역 표시가 실제 비율·링에서도 · 1:1 → 전체 보기 · 창 크게 · 하단 진행 대신 창
  const okB = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { thinSeq, factorChartSvg, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const seq = [];
  for (let i = 0; i < 60; i++) seq.push({ k: 'milky', label: `Milky ${i}`, Ulen: 0.5 + (i === 37 ? 0.2 : 0), Uwid: 0.5 + (i === 37 ? 0.1 : 0) });
  for (let i = 0; i < 6; i++) seq.push({ k: 'leds', label: `폭 ${i}`, Ulen: 0.55, Uwid: 0.5 });
  for (let i = 0; i < 5; i++) seq.push({ k: 'shape', label: `형상 ${i}`, Ulen: 0.52, Uwid: 0.5 });
  seq.push({ k: 'verify', vf: true, label: '검증', Ulen: 0.7, Uwid: 0.5 });
  const T = thinSeq(seq, 0.8, 0.8), cnt = (k) => T.list.filter(({ e }) => e.k === k).length;
  okB(cnt('milky') <= 12 && cnt('milky') >= 6 && cnt('leds') === 6 && cnt('shape') === 5 && cnt('verify') === 1, `인자별 표시 수 맞춤: Milky ${cnt('milky')} · 위치 ${cnt('leds')} · 형상 ${cnt('shape')} · 검증 ${cnt('verify')}`);
  okB(T.list.some(({ e }) => e.label === 'Milky 37') && T.list.every((x, n, a) => !n || a[n - 1].i < x.i) && T.cut.milky?.[1] === 60, 'Milky 최고 후보는 남김 · 순서 그대로 · 줄인 수 기록');
  const S = { tgLen: 0.8, tgWid: 0.8, seq, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])) };
  const g = factorChartSvg(S, { Ulen: 0.4, Uwid: 0.4 }, 700, 180);
  okB(/시험한 후보 72개/.test(g) && /Milky 60개 중 \d+개 표시/.test(g), '그래프 아래 글 = 전체 수 + 줄여 보인 인자');
  const { readFileSync } = await import('node:fs'), rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const css = rd('../styles.css'), rp = rd('../src/ui/m3/results-panel.js');
  okB(/\.m3-mon\[data-mode="result"\] #m3-dock/.test(css) && !/\.rs-histt \{ height: 113px/.test(css), '지난 후보 = 결과 화면에 한 번 · 높이 고정(스크롤) 없앰');
  const { regionOutline } = await import('../src/ui/m3/results-panel.js');
  const pts = regionOutline({ s0: 10, s1: 0, w0: -1, w1: 2 }, (s, w) => [s, w], 4);
  okB(pts.length === 10 && pts[0][0] === 0 && pts[0][1] === 2 && pts.some(([s, w]) => s === 10 && w === -1), `영역 테두리 점(링·실제 모양 그림용): ${pts.length}개`);
  okB(/regionOutline\(cv\._region/.test(rp) || /for \(const R of \[cv\._region, cv\._drag\]\)[\s\S]{0,300}regionOutline/.test(rp), '실제 모양·링 그림에도 선택 영역 표시');
  okB(/data-big-fit[^>]*>전체 보기/.test(rp) && !/>1:1</.test(rp), '1:1 → [전체 보기](확대했을 때만 켜짐)');
  okB(/if \(kind === 'map'\) \{[^{}]*drawMap\(cv, preview [^\n]*\n\s*\}\s*else drawPlot/.test(rp), '그림 그리기 if/else 그대로(전체 보기 단추 갱신 줄이 끼어 1D 가 2D 로 그려지던 실수 막음)');
  okB(/data-big-max/.test(rp) && /maxRect/.test(rp), '광분포 시뮬레이션 창 [⤢ 크게]');
  okB(/#m3-run \{ display: none/.test(css) && /\.m3-big-hd \{[^}]*flex-wrap: wrap/.test(css), '하단 진행 줄 숨김 — 실행·중지는 창 머리(좁아도 줄바꿈으로 보임)');
}
// 2026-11-13 사용자: 그룹 줄 = 일반 부품과 같은 단계 + 그룹 아이콘 · 빛 계산 제외 = 소재 배지에도 취소선 · 창 단추 정리
{ const okC = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const css = rd('../styles.css'), rp = rd('../src/ui/m3/results-panel.js'), mon = rd('../src/ui/m3/monitor.js');
  const MG = { ...M, groups: [{ id: 'g1', name: '그룹 1', parts: [1] }] };
  const h = treeHtml(MG, { node: null, line: null }), gRow = h.match(/<div class="m3-node[^"]*grp[^"]*"[^>]*>.*?<\/div>/s)?.[0] ?? '';
  okC(!/\.m3-node\.untr \{[^}]*(box-shadow|border-left)/.test(css) && /\.m3-untr-ic \{[^}]*color: #f0a020/.test(css) && /\.m3-node\.untr \.m3-lbl[^{]*\{[^}]*text-decoration-color: #f0a020/.test(css), '추적 제외 = ⊘ · 주황 취소선(왼쪽 줄 없음)');
  okC(/gi-group/.test(gRow) && /<svg/.test(gRow), '그룹 줄 = 그룹 아이콘');
  okC(/\.m3-node\.d1\.grp \.m3-fold \{[^}]*margin-left: -1\dpx/.test(css), '그룹 접기 화살표는 왼쪽 여백으로 — 눈·이름이 일반 부품과 같은 단계');
  okC(/\.m3-node\.untr \.m3-badge[^{]*\{[^}]*line-through/.test(css) || /\.m3-node\.untr \.m3-lbl, [^{]*\.m3-node\.untr \.m3-badge[^{]*\{[^}]*line-through/.test(css), '빛 계산 제외 = 소재 배지에도 취소선');
  okC(!/v\.toFixed\(2\)/.test(rp.match(/data-big-sum[\s\S]{0,600}/)?.[0] ?? 'v.toFixed(2)') && /u = \(t, v, g\) => [^\n]*fmtJudge\(v\)/.test(rp), '광분포 창 머리 균일도 = % (fmtJudge)');
  okC(/'⤢', on \? '원래 크기' : '전체화면'/.test(rp) && /'⤢', on \? '원래 크기' : '전체화면'/.test(mon) && !/'⤢ 크게'/.test(rp + mon), '[⤢ 크게] → [⤢ 전체화면]');
  const { setCtl } = await import('../src/ui/m3/run-ctl.js'), rc = rd('../src/ui/m3/run-ctl.js');
  okC(/\['stop', '■'\]/.test(rc) && /k === 'stop' \? '중지'/.test(rc), '중지 단추 = ■ 만(마우스 설명·읽기 이름 = 중지)');
  okC(/\.m3-big-hd \.m3-ctl button\[data-ctl="run"\][^{]*\{[^}]*font-size: 11px/.test(css) && /\.m3-mon-hd \.m3-ctl button\[data-ctl="run"\]/.test(css), '시뮬레이션 실행·최적화 시작 글씨 작게');
  okC(/function bigRectLoad[\s\S]{0,300}DEF_RECT/.test(rp), '광분포 창 기본 크기 = 기구 최적화 창과 같음(DEF_RECT)');
  okC(/\.m3-big-hd \{[^}]*font-size: 13px/.test(css), '두 창 머리 글자 크기 같음(13px)'); }
{ // 최적화 창: 균일도는 진행 줄 아래(그래프 바로 위)로 · 그래프 색(길이 파랑·폭 주황)으로 구분(2026-11-13 사용자)
  const { monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js'), { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const S = { tgLen: 0.8, tgWid: 0.8, before: { Ulen: 0.3, Uwid: 0.3 }, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), seq: [{ k: 'milky', Ulen: 0.5, Uwid: 0.4 }] };
  let f = 0; const okU = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) { f++; process.exitCode = 1; } };
  { // 2026-11-17 사용자: 균일도 = 그래프 제목 오른쪽에 약간 크게 · 따로 있던 카드 3개는 없앰
    const { monitorParts } = await import('../src/ui/m3/opt-dash.js');
    const m = monitorHtml(S, 5), t = m.indexOf('om-ct'), pl = m.indexOf('od-plot');
    okU(t >= 0 && t < pl && !/class="om-k\b/.test(m) && !/om-kpi"/.test(m), '균일도 = 그래프 제목 줄(그래프 위) · 카드 없음');
    const P = monitorParts(S, 5, { chart: false }), vis = P.kpi.replace(/\s(title)="[^"]*"/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    okU(!P.main.includes('om-ct') && /진행/.test(vis) && /길이 ≈50\.0%/.test(vis) && /폭 ≈40\.0%/.test(vis), `그래프를 따로 그리면 제목 줄도 그래프 칸으로: ${vis}`);
    okU(!/om-more/.test(P.main), '진행 칸의 \'상세 — 항목별 현황\' 표는 없앰(항목 아래 표로 옮김)');
    const src = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8');
    okU(/put\(h\.chart, '<div class="om-kpi-host"><\/div>' \+ chartHtml\(\)\)/.test(src), '그래프 칸 = 제목 줄(균일도) 먼저, 그 아래 그래프');
    okU(/class="om-v om-u1[^"]*"[^>]*>[^<]*≈50\.0%/.test(P.kpi) && /class="om-v om-u2[^"]*"[^>]*>[^<]*≈40\.0%/.test(P.kpi), '길이·폭 값에 그래프 색 구분');
    okU(/\.om-uh :is\(\.om-u1, \.om-u2\)\.ok\s*\{[^}]*color:\s*var\(--uniform-ok\)/.test(css) && /\.om-uh :is\(\.om-u1, \.om-u2\)\.bad\s*\{[^}]*color:\s*var\(--uniform-bad\)/.test(css), '⑤ 창 균일도 숫자 = 판정 색(위쪽 칸과 같음, 그래프 색 아님 — 2026-12-21 사용자)');
  }
}
{ // 접은 창(기구 최적화·광분포 시뮬레이션) = 진행 상태 + 아이콘만(글씨 빼고), 폭 = 내용만큼(2026-11-13 사용자)
  const { iconLabel, setCtl } = await import('../src/ui/m3/run-ctl.js'), { readFileSync } = await import('node:fs');
  const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8'), css = rd('../styles.css'), mon = rd('../src/ui/m3/monitor.js'), rp = rd('../src/ui/m3/results-panel.js');
  let f = 0; const okI = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) { f++; process.exitCode = 1; } };
  const b = { innerHTML: '', title: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  iconLabel(b, '⤢', '전체화면', '넓히기');
  okI(b.innerHTML === '⤢<span class="m3-tx"> 전체화면</span>' && b.attrs['aria-label'] === '전체화면' && b.title === '넓히기', `아이콘 + 글씨(접으면 숨길 칸): ${b.innerHTML}`);
  okI(/\.m3-mon\.min \.m3-tx, \.m3-big-in\.min \.m3-tx \{[^}]*display: none/.test(css), '접으면 글씨 숨김');
  okI(/<span class="m3-tx-s">최적화<\/span>/.test(mon) && /<span class="m3-tx-s">광분포<\/span>/.test(rp) && /\.m3-tx-s \{[^}]*display: none/.test(css) && /\.m3-mon\.min \.m3-tx-s, \.m3-big-in\.min \.m3-tx-s \{[^}]*display: inline/.test(css), '접으면 짧은 창 이름(최적화·광분포)은 남김(2026-11-13 사용자)');
  okI(/m3-fl" data-mon-step>5<\/i><span class="m3-tx">기구 최적화<\/span>/.test(mon) && /m3-fl" data-big-step>4<\/i><span class="m3-tx">광분포 시뮬레이션<\/span>/.test(rp), '창 제목 글씨도 접으면 숨김(번호 아이콘은 남음)');
  okI([mon, rp].every((x) => /iconLabel\(b, on \? '⤡' : '⤢'/.test(x)) && !/>✕ 닫기</.test(mon + rp), '전체화면·닫기 단추 = iconLabel');
  okI(!/data-mon-min|data-big-min/.test(mon + rp) && !/'펼치기' : '접기'/.test(mon + rp), '접기 단추 없음(2026-11-22 사용자: 상단 칩에 같은 정보 — 공간만 차지)');
  okI(/width = st\.min \? 'max-content'/.test(mon) && /width: m \? 'max-content'/.test(rp), '접은 창 폭 = 내용만큼');
  const box = { _h: '', set innerHTML(v) { this._h = v; this.btn = {}; for (const k of ['run', 'pause', 'stop']) this.btn[k] = { innerHTML: '', title: '', attrs: {}, setAttribute(a, x) { this.attrs[a] = x; } }; }, get innerHTML() { return this._h; }, querySelector(q) { const m = q.match(/data-ctl="(\w+)"/); return m ? this.btn?.[m[1]] : (this.btn ? {} : null); } };
  setCtl(box, { run: true, runLabel: '▶ 최적화 시작' }, () => {});
  okI(box.btn.run.innerHTML === '▶<span class="m3-tx"> 최적화 시작</span>', `실행 단추도 아이콘 + 글씨: ${box.btn.run.innerHTML}`);
}
{ // 설계 인자 머리의 체크, 이름, 도움말, 진행 칩을 같은 줄에 배치
  const css = (await import('node:fs')).readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const g = css.match(/\.fb-head \{[^}]*grid-template-columns: ([^;]+);/)?.[1] ?? '';
  const ok = g.trim().split(/\s+(?![^(]*\))/).length === 4 && /\.fb-head \.od-chip \{[^}]*grid-column: 4/.test(css);
  console.log(`${ok ? 'PASS' : 'FAIL'} 카드 머리 칸 4개 · 진행 칩 = 같은 줄 오른쪽 끝 (${g})`); if (!ok) process.exitCode = 1;
}
{ // 2026-11-15 사용자: 진행 줄 상자에 단계별 걸린 시간 · ① 위치 → ① 위치/개수 · 그래프에 '어떤 항목이 균일도를 올렸는지'(최고 갱신 표시 + 항목별 올린 폭)
  const { STAGES, applyProgress, pushEvals, monitorHtml, factorChartSvg, closePhase } = await import('../src/ui/m3/opt-dash.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  say(STAGES[0][1] === '① 위치/개수', `LED 항목 이름 = ① 위치/개수 (${STAGES[0][1]})`);
  const T = () => ({ status: 'wait', frac: 0, text: '', evals: [] }), S = { tgLen: 0.8, tgWid: 0.8, t0: 0, tiles: { position: T(), shape: { ...T(), status: 'off' }, milky: T() }, seq: [], log: [], before: { Ulen: 0.44, Uwid: 0.12 } };
  applyProgress(S, 'current', 0.5, '현재안', 0.01, 0);
  applyProgress(S, 'ledsRef', 0.5, '기준', 0.05, 62000);
  applyProgress(S, 'leds', 0.1, 'LED', 0.1, 100000);
  pushEvals(S, 'leds', [{ label: '70개', Ulen: 0.60, Uwid: 0.15 }, { label: '폭 위치 −1 mm', Ulen: 0.766, Uwid: 0.183 }, { label: '68개', Ulen: 0.5, Uwid: 0.1 }]);
  applyProgress(S, 'height', 0.5, '높이', 0.3, 400000);   // 같은 항목(위치/개수) 안 — 시간은 이어서
  applyProgress(S, 'milky', 0.2, 'Milky', 0.5, 475000);
  pushEvals(S, 'milky', [{ label: 'Milky 3.0', Ulen: 0.70, Uwid: 0.19 }, { label: 'Milky 3.6', Ulen: 0.79, Uwid: 0.209 }]);
  applyProgress(S, 'verify', 0.1, '검증', 0.9, 520000);
  say(S.tm.current === 62000 && S.tm.ref === 38000 && S.tm.position === 375000 && S.tm.milky === 45000 && S.ph === 'verify', `단계가 바뀔 때 걸린 시간을 쌓음 (${JSON.stringify(S.tm)})`);
  const m = monitorHtml(S, 600);   // 진행 중: 지금 단계는 지금까지 걸린 시간
  say(/현재안<\/b><span>✓ <i class="om-tm"[^>]*>1:02<\/i>/.test(m) && /기준 Milky<\/b><span>✓ <i class="om-tm"[^>]*>0:38<\/i>/.test(m) && /① 위치\/개수<\/b><span>✓.*?<i class="om-tm"[^>]*>6:15<\/i>/.test(m) && /검증<\/b><span>[^<]*<i class="om-tm"[^>]*>1:20<\/i>/.test(m), '진행 줄 상자에 단계별 걸린 시간');
  closePhase(S, 700000); S.ended = true; S.endSec = 700;
  say(S.tm.verify === 180000 && /검증<\/b><span>✓ <i class="om-tm"[^>]*>3:00<\/i>/.test(monitorHtml(S, 700)), `끝나면 검증 시간 확정 (${S.tm.verify})`);
  const doneHtml = monitorHtml({...S, final:{Ulen:.831, Uwid:.862}}, 700);
  const rows = [...doneHtml.matchAll(/<span class="om-sv"[^>]*>([^<]*)<\/span>/g)].map(row=>row[1]);
  say(rows[0]==='44.0% / 12.0%' && rows.at(-1)==='83.1% / 86.2%' && rows.includes('76.6% / 18.3%'), '진행 상자 둘째 줄에 현재안·후보·최종 길이와 폭 표시');
  const g = factorChartSvg(S, S.before, 700, 200);
  say((g.match(/class="od-up"/g) ?? []).length === 4, `최고가 갱신된 자리마다 표시 — 4개 (${(g.match(/class="od-up"/g) ?? []).length})`);
  say(/① 위치\/개수 · 폭 위치 −1 mm · 길이 60\.0% → 76\.6% · 폭 15\.0% → 18\.3%/.test(g), '표시에 마우스를 올리면 항목 · 바꾼 것 · 길이·폭 변화');
  say(/od-upl[^>]*>\+32\.6 \/ \+6\.3%p</.test(g) && /① 위치\/개수 — 길이 \+32\.6 · 폭 \+6\.3%p/.test(g) && /od-upl[^>]*>\+2\.4 \/ \+2\.6%p</.test(g), '항목마다 올린 폭(시작 대비 · 앞 항목 대비)을 길이·폭 함께 적음');
  { const g3 = factorChartSvg({ ...S, seq: [{ k: 'verify', vf: true, label: '현재안', Ulen: 0.7, Uwid: 0.16 }, ...S.seq] }, {}, 700, 200); say((g3.match(/class="od-up"/g) ?? []).length === 3 && /길이 70\.0% → 76\.6%/.test(g3), '시뮬레이션 값이 없으면 현재 설계 다시 계산 값이 시작'); }
  const g2 = factorChartSvg(S, { Ulen: 0.7, Uwid: 0.16 }, 700, 200);   // 시작(현재 설계)보다 못한 후보는 '올림' 이 아님
  say((g2.match(/class="od-up"/g) ?? []).length === 3 && /od-upl[^>]*>\+6\.6 \/ \+2\.3%p</.test(g2) && /길이 70\.0% → 76\.6%/.test(g2), `시작값을 넘긴 갱신만 표시 · 올린 폭은 시작 대비 (${(g2.match(/class="od-up"/g) ?? []).length})`);
}
{ // 2026-11-16: 계산이 실패(Worker 응답 없음 등)해도 진행 화면이 '진행 중' 으로 남고 시간이 계속 올라감 → 실패로 멈춤
  const { applyProgress, monitorHtml, failRun } = await import('../src/ui/m3/opt-dash.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const T = () => ({ status: 'wait', frac: 0, text: '', evals: [] }), S = { tgLen: 0.8, tgWid: 0.8, t0: 0, tiles: { position: { ...T(), status: 'off' }, shape: { ...T(), status: 'off' }, milky: T() }, seq: [], log: [], before: { Ulen: 0.44, Uwid: 0.12 } };
  applyProgress(S, 'current', 1, '현재안', 0.1, 0);
  applyProgress(S, 'milky', 0.5, 'Milky', 0.4, 60000);
  say(typeof failRun === 'function', 'failRun 있음');
  failRun?.(S, 'Worker 응답 없음 (chunk 90초)', 90000);
  const a = monitorHtml(S, 100), b = monitorHtml(S, 400), vis = (h) => h.replace(/<[^>]+>/g, ' ');
  say(S.stopped === true && S.tm?.milky === 30000 && a === b, '실패 = 멈춤 — 시간이 더 올라가지 않음');
  say(/끝나지 못했습니다/.test(vis(a)) && /Worker 응답 없음 \(chunk 90초\)/.test(vis(a)) && !/중지했습니다/.test(vis(a)) && /실패/.test(vis(a)) && !/진행 0/.test(vis(a)) && /data-adset/.test(a), `실패 문구와 이유를 진행 화면에 표시: ${vis(a).replace(/\s+/g, ' ').slice(0, 120)}`);
}
{ // 2026-11-16 사용자: 다크 모드에서 큰 창 2D 광량 분포 배경이 흰색 — 그림 칸도 작은 칸처럼 어두운 배경
  const css = (await import('fs')).readFileSync('styles.css', 'utf8');
  const ok = /#mech3d-wrap\[data-theme="dark"\][^{]*\.m3-big-cv[^{]*\{[^}]*background:\s*#1b2230/.test(css);
  console.log(`${ok ? 'PASS' : 'FAIL'} 다크 모드 큰 창 그림 배경 = #1b2230(작은 칸과 같음)`); if (!ok) process.exitCode = 1;
}
{ // 2026-11-16 사용자: 최적화 끝난 뒤 [이 안에서 이어서] 가 안 됨 — 결과 화면 카드에 체크 상자가 없어 '안 돌린 항목을 체크' 할 수 없었음
  const { factorBoardHtml } = await import('../src/ui/m3/opt-dash.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const cfg = (k) => ({ on: k === 'milky', box: `<input type="checkbox" data-ad="${k === 'position' ? 'leds' : k}" aria-label="${k} 사용">`, opt: '', why: '' });
  const res = (k) => (k === 'milky' ? { chg: true, chip: '바뀜', off: false, body: '2.00 → 3.45', eff: '' } : { chg: false, chip: '안 돌림', off: true, body: k === 'position' ? 'LED 72개' : '원본', eff: '' });
  const h = factorBoardHtml(null, {}, cfg, res);
  say(/data-ad="leds"/.test(h) && /data-ad="shape"/.test(h) && !/data-ad="milky"/.test(h), '결과 화면: 안 돌린 항목만 체크 상자(이어서 할 항목 고르기)');
  say(/LED 72개/.test(h) && /2\.00 → 3\.45/.test(h), '결과 값은 그대로 보임');
  const { factorResult } = await import('../src/ui/m3/autodesign-panel.js');
  const x = { cur: { milky: 2 }, best: { milky: 3.45 }, stages: { milky: true }, stepLeds: 72 };
  say(factorResult(x, {}, {}, 'shape')?.off === true && factorResult(x, {}, {}, 'milky')?.off === false, 'factorResult: 안 돌림 = off');
}
{ // 2026-11-16 점검: Ctrl+Z 로 적용을 되돌려도 지난 후보 표가 '적용됨'(누를 수 없음)으로 남음 — 설계가 바뀌면 표시를 풂
  const { histAfterRestore } = await import('../src/ui/m3/opt-dash.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const H = [{ applied: true }, { applied: false }];
  histAfterRestore?.(H, false); const keep = H[0].applied === true;
  histAfterRestore?.(H, true);
  say(typeof histAfterRestore === 'function' && keep && H.every((x) => x.applied === false), '되돌리기로 설계가 바뀌면 지난 후보 표의 적용됨 해제(보기만 바뀌면 그대로)');
}
{ // 2026-11-16 사용자: 상단 ④·⑤ 단계 칩과 떠 있는 창이 이어져 보이게 — 같은 색·번호 · 열림 밑줄 · 칩에서 펼쳐지는 애니메이션
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const css = (await import('fs')).readFileSync('styles.css', 'utf8');
  say(/--step-sim:/.test(css) && /--step-opt:/.test(css) && /\.m3-big-in\s*\{\s*--win-tint:\s*var\(--step-sim\)/.test(css) && /\.m3-mon\s*\{\s*--win-tint:\s*var\(--step-opt\)/.test(css), '창 색 = 단계 색 변수(④ sim · ⑤ opt)');
  say(/\[data-c="sim"\][^{]*\{[^}]*--step:\s*var\(--step-sim\)/.test(css) && /\[data-c="opt"\][^{]*\{[^}]*--step:\s*var\(--step-opt\)/.test(css) && /\.m3-flow i\s*\{[^}]*background:\s*var\(--step\)/.test(css), '칩 번호 원 = 같은 단계 색');
  say(/\.m3-flow\.win-open[^{]*\{[^}]*var\(--step\)/.test(css) && /\.m3-flow\.win-open::after/.test(css), '창이 열리면 칩에 같은 색 밑줄 + ▾');
  const { flyFrames } = await import('../src/ui/m3/monitor.js');
  const w = { left: 400, top: 200, width: 800, height: 600 }, c = { left: 600, top: 20, width: 160, height: 40 };
  const f = flyFrames?.(w, c, false) ?? [];
  const m = (s) => s.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+), ([-\d.]+)\)/).slice(1).map(Number);
  const [x, y, sx, sy] = f.length ? m(f[0].transform) : [];
  say(f.length === 2 && x === 200 && y === -180 && sx === 0.2 && Math.abs(sy - 40 / 600) < 1e-9 && f[0].opacity === 0.3 && f[1].transform === 'none' && f[1].opacity === 1, `열기 = 칩 자리에서 창 크기로 (${f[0]?.transform})`);
  const g = flyFrames?.(w, c, true) ?? [];
  say(g.length === 2 && g[0].transform === 'none' && g[1].transform === f[0]?.transform, '닫기 = 거꾸로(창 → 칩)');
  say(typeof flyFrames === 'function' && flyFrames(w, null, false) === null, '칩이 없으면 애니메이션 없음');
}
{ // 2026-11-16 사용자: 접은 창이 화면 끝까지 못 감 — 실제 폭(약 545px) 대신 720px 로 제한했음
  const { clampRect, collapsedRect } = await import('../src/ui/m3/monitor.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const r = collapsedRect?.({ x: 5000, y: 5000, w: 1040, h: 680 }, 545, 1024, 768, 126);
  say(r?.x === 1024 - 545 - 8 && r?.y === 768 - 40, `접은 창 = 실제 폭으로 오른쪽·아래 끝까지 (${JSON.stringify(r)})`);
  const s = collapsedRect?.({ x: 5000, y: 10, w: 1040, h: 680 }, 200, 1024, 768, 126);
  say(s?.x === 1024 - 200 - 8 && s?.y === 126, '좁은 접은 창도(최소 폭 제한 없음) · 위는 상단 막대 아래');
  const t = collapsedRect?.({ x: 5000, y: 300, w: 1040, h: 680 }, 0, 1024, 768, 126);
  say(t?.x === 1024 - 720 - 8, '폭을 못 재면(0) 예전 폭 720 으로');
  say(clampRect({ x: 5000, y: 300, w: 1040, h: 680 }, 1024, 768, 126).w === 1008, '펼친 창 제한은 그대로');
}
{ // 2026-11-16 사용자: 광분포 시뮬레이션 창 상단 진행 현황 그래프는 빼고 2D 분포를 넓게 — 진행률 막대·광선 수 줄은 남김
  const { simMiniHtml } = await import('../src/ui/m3/opt-dash.js');
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const h = simMiniHtml?.('42.3', '광선 189만') ?? '';
  say(/42\.3%/.test(h) && /od-bar/.test(h) && /광선 189만/.test(h) && !/od-simplot|<svg/.test(h), `큰 창 진행 줄 = 막대·광선 수만, 그래프 없음 (${h.slice(0, 60)})`);
  const src = (await import('fs')).readFileSync('src/ui/m3/opt-dash.js', 'utf8');
  say(!/mini\.innerHTML = `[^`]*simPlotSvg/.test(src), '큰 창에 추이 그래프를 그리지 않음');
}
{ // 2026-11-16 사용자: 큰 창에서 2D 분포를 넓게 — 2D : 1D 줄 = 2 : 1 로 시작
  const src = (await import('fs')).readFileSync('src/ui/m3/results-panel.js', 'utf8');
  const ok = /mountSplit\(\[C\('map'\), ov\.querySelector\('\.m3-big-row'\)\], \{ key: 'uds\.m3\.bigV2', dir: 'col', min: 120, init: \[2, 1\]/.test(src);
  console.log(`${ok ? 'PASS' : 'FAIL'} 큰 창 2D : 1D = 2 : 1 로 시작`); if (!ok) process.exitCode = 1;
}
{ // 2열 대안 안내·단추(2026-11-16) — 폭 미달로 끝난 결과에 계산해 둔 2열 안을 제안
  const { twoRowAltText, twoRowBtn, resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const t = { layout: { rows: 2, count: 6, rowGap: 2, positions: Array(12).fill({ s: 1, w: 0 }), layoutText: '2열 × 6개 같은 피치 17.7 mm (열 간격 ±2.0 mm)' }, est: { Ulen: 0.801, Uwid: 0.86 }, base: { Ulen: 0.8, Uwid: 0.17 }, clash: 0, offPcb: false };
  const tx = twoRowAltText({ twoRow: t }), c = (k, v) => { console.log(`${k ? 'PASS' : 'FAIL'} ${v}`); if (!k) process.exitCode = 1; };
  c(/2열 대안/.test(tx) && tx.includes('LED 총 12개') && tx.includes('86.0%') && tx.includes('17.0%') && /PCB/.test(tx) && !/0\.86/.test(tx), `2열 대안 문구: ${tx}`);
  c(twoRowAltText({}) === '' && twoRowBtn({}) === '', '대안 없으면 문구·단추 없음');
  c(/data-ad="twoRow"/.test(twoRowBtn({ twoRow: t })) && twoRowBtn({ twoRow: { ...t, clash: 2 } }) === '' && /겹/.test(twoRowAltText({ twoRow: { ...t, clash: 2 } })), '단추 data-ad=twoRow · LED 몸체가 겹치면 단추 없이 이유만');
  c(/PCB 폭 밖/.test(twoRowAltText({ twoRow: { ...t, offPcb: true } })), '지금 PCB 폭 밖이면 알림');
}
{ // 계산 실패 상태 글(2026-11-17) — 'error' 영어 그대로 나오던 것 → 한국어 + 원인
  const { simStateText } = await import('../src/ui/m3/opt-dash.js');
  const a = simStateText('error', '', false, false, 'Worker 응답 없음 (scene 30초)'), b = simStateText('error');
  const c = (k, v) => { console.log(`${k ? 'PASS' : 'FAIL'} ${v}`); if (!k) process.exitCode = 1; };
  c(simStateText('idle') === '계산 전' && ['idle', 'error', 'running', 'paused', 'done', 'pending', 'starting'].every((k) => !/^[a-z]+$/.test(simStateText(k))), `상태 글에 영어 상태 이름 없음 (idle → ${simStateText('idle')})`);
  c(a === '계산 실패 — Worker 응답 없음 (scene 30초) · ▶ 로 다시 계산' && b === '계산 실패 — ▶ 로 다시 계산' && !/error/.test(a + b), `계산 실패 글: ${a} | ${b}`);
}

{ // 2026-11-17 사용자: 항목별 상세 검토 = 항목 바로 아래 표 · 같이 시험한 후보는 한 줄 · 오른쪽에 그 줄 결과 · 창 = 진행·그래프 → 항목 → 결과
  const c = (k, v) => { console.log(`${k ? 'PASS' : 'FAIL'} ${v}`); if (!k) process.exitCode = 1; };
  const { pushEvals, itemTableHtml, factorBoardHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  const tiles = Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', frac: 0, evals: [] }]));
  const S = { tgLen: 0.8, tgWid: 0.8, tiles, seq: [], log: [] };
  pushEvals(S, 'milky', [{ label: 'Milky 1.00', Ulen: 0.5, Uwid: 0.3 }, { label: 'Milky 2.00', Ulen: 0.6, Uwid: 0.35 }]);
  pushEvals(S, 'milky', [{ label: 'Milky 2.50', Ulen: 0.65, Uwid: 0.4 }]);
  c(tiles.milky.evals.map((e) => e.bi).join() === '1,1,2', `같이 받은 후보 = 같은 묶음 번호: ${tiles.milky.evals.map((e) => e.bi)}`);
  // 2026-11-21 사용자: 상세 검토 = 표(후보 한 줄씩 · 항목 · 치수 · 길이 · 폭) — 묶음 번호는 묶음 첫 줄에만, 묶음 최고는 굵게
  const h = itemTableHtml(tiles.milky, 0.8, 0.8), rows = [...h.matchAll(/<tr class="fb-tr[^"]*">([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
  c(/<th>항목<\/th><th>치수<\/th><th>길이<\/th><th>폭<\/th>/.test(h) && rows.length === 3, `표 머리 항목·치수·길이·폭 · 후보마다 한 줄: ${rows.length}줄`);
  c(/rowspan="2"[^>]*>1</.test(rows[0]) && /<td[^>]*>Milky<\/td><td>2\.00<\/td>/.test(rows[0]) && /Milky<\/td><td>1\.00/.test(rows[1]) && !/rowspan/.test(rows[1]) && /rowspan="1"[^>]*>2</.test(rows[2]), '묶음 번호 = 첫 줄에만(rowspan) · 묶음 안은 좋은 순');
  c(/fb-tr-top/.test(h.match(/<tr class="fb-tr[^"]*">[\s\S]*?Milky<\/td><td>2\.00/)[0]) && /★/.test(rows[2]) && !/★/.test(rows[0]), '묶음 최고 = 굵게(fb-tr-top) · 전체 최고 = ★');
  c(/60\.0%/.test(rows[0]) && /35\.0%/.test(rows[0]), '길이·폭 값 칸');
  const many = { evals: Array.from({ length: 40 }, (_, i) => ({ label: `후보 ${i}`, Ulen: i / 100, Uwid: i / 100, bi: 1, eff: 0.5 })) }, hm = itemTableHtml(many, 0.8, 0.8);
  c((hm.match(/<tr class="fb-tr[ "]/g) ?? []).length === 5 && /외 35개/.test(hm) && /후보<\/td><td>39/.test(hm) && /<th class="lum-only">효율<\/th>/.test(hm) && /50\.0%/.test(hm), '후보가 많은 묶음 = 좋은 순 5줄 + 외 N개 · 효율 있으면 효율 칸');
  { // 2026-11-21 사용자: 묶음마다 '기준'(그때 함께 정해진 다른 인자) 한 줄 — 앞 묶음과 같으면 반복하지 않음
    const tb = { evals: [{ label: '폭 위치 0 mm', Ulen: 0.5, Uwid: 0.5, bi: 1, base: 'Milky 4.50' }, { label: '폭 위치 -1 mm', Ulen: 0.4, Uwid: 0.5, bi: 2, base: 'Milky 4.50' }, { label: '높이 +0.00 mm', Ulen: 0.7, Uwid: 0.8, bi: 3, base: 'Milky 7.35 · 2열×29개' }, { label: '높이 +0.48 mm', Ulen: 0.6, Uwid: 0.8, bi: 3, base: 'Milky 7.35 · 2열×29개' }, { label: '폭 위치 +1 mm', Ulen: 0.3, Uwid: 0.3, bi: 4 }] };
    const hb = itemTableHtml(tb, 0.8, 0.8), bl = [...hb.matchAll(/<tr class="fb-base"><td colspan="(\d)"[^>]*>기준: ([^<]*)<\/td><\/tr>/g)];
    c(bl.length === 2 && bl[0][2] === 'Milky 4.50' && bl[1][2] === 'Milky 7.35 · 2열×29개' && bl.every((m) => m[1] === '6' || m[1] === '5'), `기준 줄 = 바뀔 때만: ${bl.map((m) => m[2]).join(' | ')}`);
    c(hb.indexOf('기준: Milky 7.35') < hb.indexOf('높이 +0.00') && hb.indexOf('기준: Milky 4.50') < hb.indexOf('폭 위치 0 mm'), '기준 줄은 그 묶음 첫 줄 바로 위');
    const { readFileSync } = await import('node:fs'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
    const sites = [...app.matchAll(/A\.optDash\?\.evals\('(milky|shape|leds)'|A\.optDash\?\.evals\(stg,/g)];
    const lines = app.split('\n').filter((l) => /A\.optDash\?\.evals\((?:'(?:milky|shape|leds)'|stg)/.test(l));
    c(lines.length === 6 && lines.every((l) => /base: baseOf\(/.test(l)), `후보 기록 6곳 모두 기준(base) 함께: ${lines.map((l) => /base: baseOf\(/.test(l)).join(',')}`);
  }
  const { splitLabel } = await import('../src/ui/m3/opt-dash.js');
  const sp = (x) => JSON.stringify(splitLabel(x));
  c(sp('폭 위치 -1 mm') === '["폭 위치","-1 mm"]' && sp('높이 +0.48 mm') === '["높이","+0.48 mm"]' && sp('Milky 0.75') === '["Milky","0.75"]' && sp('54개 같은 피치 4.2 mm') === '["54개 같은 피치","4.2 mm"]' && splitLabel('두께 +0.20 · 포켓 0.30 R 2.0 mm') === null && splitLabel('변경 없음') === null, `후보 이름 → 항목·치수: ${sp('폭 위치 -1 mm')}`);
  c(/colspan="2"[^>]*>두께 \+0\.20 · 포켓/.test(itemTableHtml({ evals: [{ label: '두께 +0.20 · 포켓 0.30 R 2.0 mm', Ulen: 0.5, Uwid: 0.5 }] }, 0.8, 0.8)), '여러 치수가 섞인 이름(형상)은 항목·치수 두 칸에 걸쳐 그대로');
  const fb = factorBoardHtml(S, { on: {} }, (k) => ({ on: k === 'milky', box: '', opt: '' }));
  c(/<details class="fb-det" data-keep="det-milky"[\s\S]*fb-tr/.test(fb) && !/data-keep="det-shape"/.test(fb), '시험한 항목 상자 아래 = 펼치는 상세 표(시험 안 한 항목은 없음)');
  const { renderAutoPanel, resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const r = { feasible: false, targets: { len: 0.8, wid: 0.8 }, stages: { milky: true }, cur: { milky: 2, Ulen: 0.25, Uwid: 0.19, eff: 0.19 }, best: { milky: 3, Ulen: 0.55, Uwid: 0.13, eff: 0.15 } };
  c(!/rs-cards/.test(resultViewHtml(r)), '결과 화면 길이·폭·효율 카드 없음(그래프 제목 줄로)');
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8'), mon = readFileSync(new URL('../src/ui/m3/monitor.js', import.meta.url), 'utf8');
  const ord = (sel) => +(css.match(new RegExp(String.raw`\.m3-mon\[data-mode\]:not\(\[data-mode="set"\]\) ${sel} \{ order: (-?\d+)`))?.[1] ?? NaN);
  const o = [ord('\.m3-mon-body > #m3-dock'), ord('#m3-odchart'), ord('\.fb-body'), ord('#m3-auto')];
  c(o.every(Number.isFinite) && o[0] < o[1] && o[1] < o[2] && o[2] < o[3], `진행·결과 화면 순서 = 진행 현황 → 그래프 → 항목 → 결과: ${o}`);
  c(!/m3-mon-log/.test(mon) && /data-mon-tab/.test(mon), "'진행 기록' 접는 단추 대신 탭");
}
{ // 대칭 영역 검토 표시(2026-11-17) — 시뮬레이션 상태 줄 · 최적화 진행 줄
  const c = (k, v) => { console.log(`${k ? 'PASS' : 'FAIL'} ${v}`); if (!k) process.exitCode = 1; };
  const { symNote, monitorHtml, STAGES } = await import('../src/ui/m3/opt-dash.js');
  c(symNote?.({ label: '길이 ½ · 폭 ½', factor: 4, speed: 2, off: '' }) === '대칭 길이 ½ · 폭 ½ 합침 · 약 ×2 빠름' && symNote({ label: '폭 ½', factor: 2, speed: 1, off: '' }) === '대칭 폭 ½ 합침 · 폭 노이즈만 줄어듦' && symNote({ label: '길이 ½', factor: 1, off: '대칭 아님(결과 검사) — 전체 계산' }) === '대칭 아님 — 전체 계산' && symNote(null) === '', `대칭 문구: ${symNote?.({ label: '길이 ½ · 폭 ½', factor: 4 })}`);
  const S = { tgLen: 0.8, tgWid: 0.8, before: {}, tiles: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), seq: [], symNote: '대칭 길이 ½ 합침 · 약 ×2 빠름(빠른 검토)' };
  c(/대칭 길이 ½ 합침/.test(monitorHtml(S, 3)), '최적화 진행 줄에 대칭 사용 표시');
  const { readFileSync } = await import('node:fs'), m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  c(/id: 'sym', label: '대칭 영역 검토/.test(m) && /m3app\.setSymOn\(!m3app\.symOn\(\)\)/.test(m), '설정 메뉴: 대칭 영역 검토 켜기/끄기');
}
{ // 2026-11-17 사용자: 1D 프로파일 제목 옆 균일도 · 메인 화면 ④ 상태 글에 진행 %
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { uniTagHtml } = await import('../src/ui/m3/results-panel.js');
  const a = uniTagHtml('길이', { Ulen: 0.7416, seLen: 0.004, relNoise: 0.01 }, 0.8), b = uniTagHtml('폭', { Uwid: 0.853, seWid: 0.004, relNoise: 0.01 }, 0.8);
  { const vis = (h) => h.replace(/title="[^"]*"/g, '').replace(/<[^>]+>/g, '').trim();   // 보이는 글 = 숫자 + 목표('길이/폭 균일도' 글씨 뺌, 2026-11-22 사용자)
    okS(vis(a) === '74.1% 목표 80%' && /class="m3-uni bad"/.test(a) && vis(b) === '85.3% 목표 80%' && /m3-uni ok/.test(b) && /title="길이 균일도 · 목표 80%"/.test(a), `제목 옆 균일도: ${vis(a)} | ${vis(b)}`); }
  { const { readFileSync } = await import('node:fs'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
    okS(!/이 그림만<\/button>/.test(rp) && !/'⤢ 이 그림만'/.test(rp) && /data-big-one="\$\{k\}" title="이 그림만 화면 가득" aria-label="이 그림만 화면 가득">⤢<\/button>/.test(rp), '큰 창 [⤢] 단추 = 아이콘만(설명은 툴팁)'); }
  okS(/m3-uni near/.test(uniTagHtml('길이', { Ulen: 0.803, seLen: 0.01, relNoise: 0.01 }, 0.8)) && uniTagHtml('길이', { Ulen: 0.7, seLen: 0.05, relNoise: 0.08 }, 0.8) === '' && uniTagHtml('폭', { Uwid: null }, 0.8) === '' && uniTagHtml('길이', null, 0.8) === '', '근처 = near · 계산 초반(노이즈 5% 넘음)·값 없음 = 표시 안 함');
  const { simCardText } = await import('../src/ui/m3/opt-dash.js');
  okS(simCardText('running', 29.74) === '계산 중 29.7%' && simCardText('done', 100, 'converged') === '계산 완료 — 노이즈 충분히 작음' && simCardText('running', 50, '', false, true) === '기구 최적화 중 — 일시정지(끝나면 이어서)' && simCardText('paused', 40) === '일시정지 40.0%', `④ 상태 글에 진행 %: ${simCardText('running', 29.74)}`);
}
// 설계 인자 = 가로 3칸(2026-11-18 사용자) — 상세 검토 표는 칸 안에서 결과 줄 → 후보 줄로
{
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const last = (sel) => { let r = ''; for (const blk of css.split('}')) { const i = blk.indexOf('{'); if (i > 0 && blk.slice(0, i).split(',').some((s) => s.trim().replace(/\s+/g, ' ') === sel)) r = blk.slice(i + 1); } return r; };
  okS(/repeat\(3,/.test(last('.m3-mon .fb-cards')), `기구 최적화 창 설계 인자 = 가로 3칸: ${last('.m3-mon .fb-cards')}`);
  okS(!/grid/.test(last('.m3-mon .fb-tbl tr')) && !/display:\s*block/.test(last('.m3-mon .fb-tbl, .m3-mon .fb-tbl tbody')), '좁은 칸에서도 상세 검토 = 표(2026-11-21 사용자)');
  { const { FB_DESC } = await import('../src/ui/m3/opt-dash.js'); okS(/0~10/.test(FB_DESC.milky) && /10 = 빛 50% 가림/.test(FB_DESC.milky) && !/0~5/.test(FB_DESC.milky), `Milky 설명 = 눈금 A(0~10): ${FB_DESC.milky}`); }
}
// 큰 창 그림 크기(2026-11-18 사용자 스크린숏: 2D·1D 가 세로로 크게 늘어나 보임) — 칩에서 펼쳐지는 동안(transform scale) 잰 크기가 아니라 실제 칸 크기로
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { canvasPx } = await import('../src/ui/m3/results-panel.js');
  const cv = { clientWidth: 978, clientHeight: 306, getBoundingClientRect: () => ({ width: 300, height: 20 }) };
  const [W, H] = canvasPx(cv, 1.25);
  okS(W === 1223 && H === 383, `펼치는 중에도 실제 칸 크기 × DPR: ${W}x${H}`);
}
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  okS(/big\.ro\.observe\(ov\);\s*for \(const k of KINDS\) big\.ro\.observe\(cvs\[k\]\)/.test(rp), '큰 창: 그림 칸 크기가 바뀌어도 다시 그림(창 크기만 보지 않음)');
}
// 그래프 제목 = 짧게(2026-11-18 사용자) — 2D 광량 · 길이 1D · 폭 1D · 진행 · 계산 추이
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8'), rp = rd('../src/ui/m3/results-panel.js'), od = rd('../src/ui/m3/opt-dash.js');
  okS(/m3-tt">2D 광량 <i/.test(rp) && /m3-tt">길이 1D <i/.test(rp) && /m3-tt">폭 1D <i/.test(rp) && /TITLE = \{ map: '2D 광량', prof: '길이 1D', wprof: '폭 1D' \}/.test(rp), '결과 칸·큰 창 그래프 제목 짧게');
  okS(/<b>진행<\/b>/.test(od) && />계산 추이<\/summary>/.test(od) && !/방향 1D 프로파일/.test(rp + od), '진행 · 계산 추이 · 옛 긴 제목 없음');
}
// 부품 설정 회색 글(2026-11-18 사용자) — 보이는 글은 짧게, 긴 설명은 title 로 남김
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), mp = readFileSync(new URL('../src/ui/mech3d-panel.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  okS(!/>\(삭제 아님|>3D 뷰에서 면을 클릭하면|>체크 = 공기층 없이|>이 부품에 닿은 다른 부품 없음|>mm · 위치 = 부품 외곽 중심/.test(mp) && /title="삭제 아님 — 빛이 이 부품을 그냥 지나감"/.test(mp) && /title="3D 뷰에서 면을 클릭하면 그 면만 다르게 지정할 수 있습니다"/.test(mp), '긴 회색 설명 → 툴팁(2026-11-24: 짧은 글도 툴팁으로)');
  okS(/#m3-props \.mut \{ font-size: 11px; \}/.test(css), '부품 설정 회색 글 11px');
}
// 관측면·광원·결과 칸 회색 글(2026-11-18 사용자) — 짧게 + 긴 설명은 title
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), lp = readFileSync(new URL('../src/ui/mech3d-light-panel.js', import.meta.url), 'utf8'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  const longs = ['균일도·2D 분포에 적용 · 기본 30', '이 오차 이하가 되면 계산을 멈춤', '폭 균일도를 볼 때 길이 방향으로 묶는 길이', '테두리 근처는 균일도 판정에서 뺌', '도면·LED STEP 에서 LED 를 찾음'];
  okS(longs.every((t) => lp.includes(`title="${t}`) && !lp.includes(`>${t}`)), '긴 설명은 보이는 글이 아니라 툴팁');
  const { edgeNote } = await import('../src/ui/mech3d-light-panel.js');
  okS(edgeNote({ edgeExcl: 0.5 }, { edge: 0.23 }) === '좁은 면 → 폭 10% = 0.23 mm' && edgeNote({ edgeExcl: 0.5 }, { edge: 0.5 }) === '판정에서 뺌' && edgeNote({ edgeExcl: 0.5 }, null) === '판정에서 뺌', '좁은 면은 실제 가장자리 제외 값(폭 10%)을 보여 줌');
  okS(/sub: '최대 대비'/.test(rp) && /data-r="avgs" title="/.test(rp), '평균 광량 아래 = 최대 대비(설명은 툴팁)');
}
// 기구 최적화 창·광분포 창 회색 글(2026-11-18 사용자) — 짧게 + 긴 설명은 title
{
  const okS = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { readFileSync } = await import('node:fs'), rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8'), od = rd('../src/ui/m3/opt-dash.js'), ap = rd('../src/ui/m3/autodesign-panel.js'), rp = rd('../src/ui/m3/results-panel.js');
  okS(/title="적용은 위 \[적용\]">후보 \$\{n\}개 중 최고</.test(od), '후보 n개 중 최고(적용 안내는 툴팁)');
  okS(/title="[^"]*관측면 화살표[^"]*">[^<]{1,30}</.test(od) && /title="관측면 쪽을 뺀 바깥면을 반사 처리[^"]*">[^<]{1,30}</.test(od), '빛 적음 안내 2줄 짧게');
  okS(/title="길이 프로파일\(각 최대 = 1\)[^"]*">회색 현재 · 색 최적</.test(ap) && /title="[^"]*다른 인자는 최적안 그대로의 추정[^"]*">— 낮추면 <span class="lum-only">효율↑ · <\/span>균일도↓</.test(ap), '최적화 결과 회색 글 짧게');
  okS(rp.includes("'링 · 두께 확대 — [실제 비율] = 실제 모양'"), '2D 링 캡션 짧게');
}
{ // 2026-11-18 사용자: 광분포 창 = 파랑 · 기구 최적화 창 = 주황, 상단 ④·⑤ 칩과 같은 색(일체형) · 더 심플하게
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const css = (await import('fs')).readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const last = (re) => { const m = [...css.matchAll(re)]; return m.length ? m[m.length - 1][1].toLowerCase() : ''; };
  const hue = (hex) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  const sim = last(/--step-sim:\s*(#[0-9a-fA-F]{6})/g), opt = last(/--step-opt:\s*(#[0-9a-fA-F]{6})/g);
  say(hue(sim) >= 200 && hue(sim) <= 230, `광분포 창 색 = 파랑 (${sim})`);
  say(hue(opt) >= 15 && hue(opt) <= 35, `기구 최적화 창 색 = 주황 (${opt})`);
  say(/\.m3-next\.opt\s*\{[^}]*background:\s*var\(--step-opt\)/.test(css) && !/#6a4fc8|#a08cf0/i.test(css), '최적화 단추도 같은 주황(옛 보라 남지 않음)');
  say(/\.m3-big-in,\s*\.m3-mon\s*\{[^}]*border:\s*1px solid color-mix\(in srgb, var\(--win-tint\)/.test(css) && !/border:\s*1\.5px solid color-mix\(in srgb, var\(--win-tint\)/.test(css), '창 테두리 얇게(1px)');
}
{ // 2026-11-18 사용자: 색 점검 1·2·3 — ① 창 머리 번호 원은 끝나도 창 색 ② 최적화 창 안 강조색 = 주황 ③ 다크 테마 인자 카드 = 어두운 바탕
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const css = (await import('fs')).readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  say(/\.m3-big-hd \.m3-fl\.done,\s*#mech3d-wrap \.m3-mon-hd \.m3-fl\.done\s*\{[^}]*background:\s*var\(--win-tint\)/.test(css), '① 창 머리 번호 원 = 끝나도 창 색(✓ 글자로 끝 표시)');
  say(/\.m3-mon\s*\{[^}]*--m3-acc:\s*var\(--step-opt\)/.test(css) && /\.m3-big-in\s*\{[^}]*--m3-acc:\s*var\(--step-sim\)/.test(css), '② 창 안 강조색 = 창 색(탭 등)');
  say(/\.fb-card \.od-chip\.st-run\s*\{[^}]*background:\s*var\(--m3-acc/.test(css) && !/\.fb-card \.od-chip\.st-run\s*\{[^}]*#1f6fd1/.test(css), '② 계산 중 칩도 창 강조색');
  const dk = (sel) => css.split('}').some((r) => { const [h, b = ''] = r.split('{'); return h.trim().endsWith('[data-theme="dark"] ' + sel) && /background:\s*(var\(--m3-(panel|head)\)|color-mix\(in srgb, var\(--fb\) \d+%, var\(--m3-panel\)\))/.test(b); });
  say(dk('.fb-card') && dk('.fb-card .fb-head') && !/\.fb-card(?:\.fb-\w+)?\s*\{[^}]*background:[^;]*var\(--fb\b/.test(css), '인자 카드 본문은 공통 배경 유지');
  const tints = [...css.matchAll(/\.fb-card\.fb-on \.fb-head\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--fb\) (\d+)%, var\(--m3-head\)\)/g)];
  say(tints.length === 2 && tints.every(m => +m[1] > 0 && +m[1] <= 25), '두 테마 모두 선택한 인자 제목에만 옅은 색 적용');
}
{ // 2026-11-18 사용자: 설계 인자 색 = 창 색(파랑·주황)·판정 색(초록·빨강)과 겹치지 않게 — ① 위치 청록 · ③ 형상 보라 · ② Milky 핑크(3D·메뉴의 Milky 부품 색)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const fs = await import('fs'), od = fs.readFileSync('src/ui/m3/opt-dash.js', 'utf8'), ap = fs.readFileSync('src/ui/m3/autodesign-panel.js', 'utf8');
  const { FB_COL } = await import('../src/ui/m3/opt-dash.js');
  const colors = ['position','shape','milky'].map(k=>FB_COL[k]);
  say(new Set(colors).size===3 && colors.every(hex=>{
    // RGB 채널 차이로 원색 회귀 방지
    const channels = hex.slice(1).match(/../g).map(x=>parseInt(x,16));
    return Math.max(...channels)-Math.min(...channels)<=75;
  }) && !od.includes('class="fb-dot"') && ['position','shape','milky'].every(k=>ap.includes('FB_COL.'+k)), '그래프와 결과의 저채도 인자 색 공유 · 카드 머리 색 점 제거');
}
{ // 2026-11-18 사용자: 미리보기(광효율 1% 미만 · 칸 3 mm · 노이즈 2%) 결과는 합격/불합격 판정을 하지 않음
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { judgeStats, GRID_QUALITY } = await import('../src/engine/mech3d/tally.js');
  const { overallVerdict, judgeText } = await import('../src/ui/m3/results-panel.js');
  const { flowState } = await import('../src/ui/m3/command-bar.js');
  const O = { targetLen: 0.8, targetWid: 0.8, targetNoise: 0.01 }, st = { Ulen: 0.6, Uwid: 0.9, seLen: 0.001, seWid: 0.001, relNoise: 0.01 }, pv = { ...st, preview: true };
  say(GRID_QUALITY.preview?.cell === 3, '미리보기 칸 3 mm');
  say(judgeStats(pv, O).all === 'preview' && judgeStats(st, O).all === 'bad', '미리보기 = 판정 안 함(보통은 그대로 미달)');
  say(overallVerdict(pv, O).cls === 'preview' && /Quick/.test(overallVerdict(pv, O).text) && overallVerdict(st, O).cls === 'bad', '결과 배지 = 미리보기 — 판정 아님');
  say(judgeText(0.6, 0.8, 0.001, 0.01, true).cls === 'preview' && judgeText(0.6, 0.8, 0.001, 0.01).cls === 'bad', '길이·폭 줄도 미리보기면 판정 안 함');
  const f = flowState({ state: 'done', stats: pv, targetNoise: 0.02, preview: true }, pv, { observe: O }, {});
  say(/Quick/.test(f.sim.text) && !/미달|통과/.test(f.sim.text) && !f.sim.done && !/미달/.test(f.opt.text), `상단 ④·⑤ 칩도 판정 안 함 (${f.sim.text} | ${f.opt.text})`);
}
{ // 미리보기 — 1D 제목 옆 균일도도 합격/불합격 색 없음
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { uniTagHtml } = await import('../src/ui/m3/results-panel.js');
  const st = { Ulen: 0.6, Uwid: 0.9, seLen: 0.001, seWid: 0.001, relNoise: 0.01 };
  say(/m3-uni bad/.test(uniTagHtml('길이', st, 0.8)) && /m3-uni preview/.test(uniTagHtml('길이', { ...st, preview: true }, 0.8)), '1D 제목 균일도: 미리보기면 색 없음');
}
{ // 미리보기 단추(순수) — 미리보기 중 = [정밀 계산] · 정밀로 바꿨고 광효율이 여전히 1% 미만 = [미리보기로] · 그 밖 = 없음
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { previewBtn } = await import('../src/ui/m3/results-panel.js');
  const a = previewBtn({ preview: true, photometry: { eff: 0.006 } }, 'auto'), b = previewBtn({ preview: false, photometry: { eff: 0.006 } }, 'precise'), c = previewBtn({ preview: false, photometry: { eff: 0.03 } }, 'auto');
  say(a?.k === 'precise' && /Final/.test(a.label) && /0\.6%/.test(a.title) && /3 mm/.test(a.title), `미리보기 중 = [정밀 계산] (${a?.label} · ${a?.title})`);
  say(b?.k === 'auto' && /Quick/.test(b.label), '정밀 + 광효율 낮음 = [미리보기로]');
  say(c === null && previewBtn(null, 'auto') === null, '보통 = 단추 없음');
}

// 노이즈 목표 재계산(기구 최적화 '목표 근처 — 노이즈 0.5% 까지')도 첫 묶음을 작게 재고 시작해야 함(2026-11-18 다른 PC: 첫 묶음 ≈19만 광자를
// 속도를 모른 채 보내 느린 PC 에서 'Worker 응답 없음 (chunk 90초)')
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { readFileSync } = await import('node:fs'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  const m = app.match(/noise \? \{ N: Math\.ceil\(Math\.min\(capN[^}]*\}/);
  say(!!m && /firstN: 1000/.test(m[0]), `노이즈 목표 재계산도 첫 묶음 1000 광자로 속도부터 잼 (${m ? 'firstN ' + (/firstN/.test(m[0]) ? '있음' : '없음') : '호출 못 찾음'})`);
}

// 결과 위 모드 띠(2026-11-19 사용자: 미리보기·정밀 계산 구분이 헷갈림 · 미리보기 뒤 결과 칸이 위아래로 계속 움직임)
// 띠 = 늘 한 줄(높이 고정) — 미리보기 이유·남은 시간·단추가 광 효율 카드 안에서 줄 수를 바꿔 아래 그래프를 밀던 것을 여기로
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { modeBand } = await import('../src/ui/m3/results-panel.js');
  const pv = modeBand({ preview: true, state: 'running', progress: 40, stats: { relNoise: 0.03 }, photometry: { eff: 0.008 }, targetNoise: 0.02 }, 'auto', { quality: 'high' }, 30);
  say(pv.cls === 'pv' && /Quick/.test(pv.label) && pv.text === '판정 안 함 · 해상도 3 mm · 노이즈 2%' && /0\.8%/.test(pv.title) && pv.btn?.k === 'precise', `미리보기 띠: 판정 아님 · 이유(광효율) · 칸 · [정밀 계산] (${pv.label} ${pv.text})`);
  say(/계산 매우 느림/.test(pv.load?.text ?? ''), '미리보기 띠: 계산 부담·남은 시간도 띠에');
  const pr = modeBand({ preview: false, state: 'done', stats: { relNoise: 0.009 }, photometry: { eff: 0.2 }, targetNoise: 0.01 }, 'auto', { quality: 'high' }, 0);
  say(pr.cls === 'precise' && /Final/.test(pr.label) && pr.text === '고화질 0.5 mm · 노이즈 1%' && /판정/.test(pr.title) && !pr.btn, `정밀 띠: 판정 · 화질 · 노이즈 목표 (${pr.label} ${pr.text})`);
  const pl = modeBand({ preview: false, state: 'running', stats: { relNoise: 0.02 }, photometry: { eff: 0.006 }, targetNoise: 0.01 }, 'precise', { quality: 'low' }, 10);
  say(pl.cls === 'precise' && pl.btn?.k === 'auto', '정밀 + 광효율 1% 미만 = [미리보기로]');
  const id = modeBand(null, 'auto', { quality: 'low' }, 0);
  say(id.cls === 'idle' && !!id.label, `계산 전 띠 (${id.label})`);
  const { readFileSync } = await import('node:fs'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  const html = rp.slice(rp.indexOf('const topHtml = `'), rp.indexOf('const q = (k) =>'));
  say(html.indexOf('data-r="mode"') > 0 && html.indexOf('data-r="mode"') < html.indexOf('class="m3-sum"'), '띠는 결과 카드 위');
  const eff = html.slice(html.indexOf('광 효율'), html.indexOf('m3-sum-x'));
  say(!/data-r="effl"|data-r="pv"/.test(eff), '광 효율 카드에는 바뀌는 글·단추 없음(높이 고정)');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  say(/\.m3-mode\s*\{[^}]*height:\s*\d+px[^}]*white-space:\s*nowrap/.test(css), '띠 높이 고정 · 한 줄');
}

// 진행 카드 높이 고정(2026-11-19 사용자: 미리보기 뒤 결과 칸이 위아래로 계속 움직임) — 빛 도달 진단(관측면 도달 < 1%)이 1% 근처에서
// 나왔다 숨었다 + 여러 줄 상자라 카드 높이가 바뀌어 아래 결과가 밀렸음. 진단 = 한 줄 요약(누르면 펼침) · 한 계산 안에서는 한 번 나오면 유지 · 진행 막대 자리 늘 차지
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { reachDiag, createSimDash } = await import('../src/ui/m3/opt-dash.js');
  const d = reachDiag({ emitted: 1, escaped: 0.7 }, { '1|5': 0.695 }, ['a', 'b']);
  say(!!d && /관측면에 도착한 빛/.test(d.head) && !/<div/.test(d.head) && /빛이 간 곳/.test(d.body) && d.html === d.head + d.body, '진단 = 한 줄 머리(head) + 펼침 내용(body)');
  const { readFileSync } = await import('node:fs'), od = readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8');
  const fn = od.slice(od.indexOf('export function createSimDash'), od.indexOf('function render()', od.indexOf('export function createSimDash')));
  say(/<details class="od-diag" data-s="diag" hidden><summary data-s="diagh"><\/summary><div data-s="diagb"><\/div><\/details>/.test(od) && !/<div class="od-diag" data-s="diag"/.test(od), '진단 칸 = 접힌 한 줄(details) — 갱신해도 펼침 상태 유지(머리·내용 따로 바꿈)');
  say(/if \(d\) diag = d;/.test(fn) && /else if \(!ph \|\| ph < lastPh\) diag = null;/.test(fn), '진단: 한 계산 안에서는 한 번 나오면 유지(1% 근처 깜박임 없음) · 새 계산이면 지움');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  say(/\.od-diag > summary\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/.test(css), '진단 요약 = 한 줄(… 줄임)');
  say(/\.od-cardbar\.off\s*\{[^}]*visibility:\s*hidden/.test(css) && /cb\.classList\.toggle\('off'/.test(od), '진행 막대: 숨겨도 자리 차지(시작·끝에 높이 안 바뀜)');
}

// 오른쪽 결과 창 = 한 장의 '시뮬레이션 결과'(2026-11-22 사용자) — 위 1/4 보드(제목·진행 · 판정·모드 · 길이/폭 균일도 카드 · 계산 추이 | 광경로),
// 가운데 2/4 = 2D 광량, 아래 1/4 = 길이 1D | 폭 1D 좌우 나란히. 판정 숫자·규칙은 그대로, 배치만
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { readFileSync } = await import('node:fs'), rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const ix = rd('../index.html'), app = rd('../src/ui/m3/app.js'), rp = rd('../src/ui/m3/results-panel.js'), od = rd('../src/ui/m3/opt-dash.js'), css = rd('../styles.css');
  say(/<div class="m3-right"><div id="m3-dash" class="m3-dash"><div id="m3-simdash"[^>]*><\/div><div id="m3-material-review" hidden>\s*<select[^>]*><\/select>\s*<button[^>]*>소재 확인<\/button>\s*<\/div><div id="m3-reshead"[^>]*><\/div><div id="m3-simplots"[^>]*><\/div><\/div><div id="m3-res"/.test(ix), '오른쪽: 보드(진행 · 판정·카드 · 추이) 다음 결과 그림');
  // 새는 빛·광경로 = 화면 맨 아래 줄 한 줄로(2026-11-22 사용자: 더 심플하게)
  say(/<div class="m3-foot"><div id="m3-guide"[^>]*><\/div><div id="m3-run"[^>]*><\/div><div id="m3-insight" class="m3-insight"><span id="m3-leakslot"><\/span><span id="m3-pathslot"><\/span><\/div><div id="m3-status"/.test(ix), '맨 아래 줄: 지금·다음 안내 | 실행 | 새는 빛 · 광경로 | 점검');
  say(/createResultsPanel\(\$\('#m3-res'\), \{[^}]*foot: \$\('#m3-leakslot'\)/.test(app) && /createSimDash\(\$\('#m3-simdash'\), \{[^}]*pathsEl: \$\('#m3-pathslot'\)/.test(app), '새는 빛·광경로를 맨 아래 칸에 그림');
  const pl2 = od.slice(od.indexOf('plots.innerHTML'), od.indexOf('plots.innerHTML') + 600);
  say(/계산 추이/.test(pl2) && /pathsEl \?/.test(pl2), '광경로 칸이 아래로 가면 보드에는 계산 추이만(넓게)');
  say(/if \(foot\)/.test(rp) && /class="m3-leak" data-r="leak"/.test(rp), '새는 빛 단추(누르면 3D 강조)는 그대로, 자리만 아래로');
  say(/class="m3-fpaths"/.test(od) && /\.m3-insight\s*\{/.test(css), '광경로 = 한 줄(비중 · 경로), 전체는 툴팁');
  say(/createResultsPanel\(\$\('#m3-res'\), \{ head: \$\('#m3-reshead'\)/.test(app), '결과 패널: 판정·모드·카드는 보드 칸에');
  say(/createSimDash\(\$\('#m3-simdash'\), \{[^}]*plots: \$\('#m3-simplots'\)/.test(app), '진행 카드: 계산 추이·광경로는 보드 아래 칸에');
  say(/mountSplit\(\[\$\('#m3-dash'\), \$\('#m3-res'\)\], \{ key: 'uds\.m3\.dashSplit', dir: 'col', min: 80, init: \[1, 3\]/.test(app), '보드 : 그림 = 1 : 3(처음 비율, 새 열쇠라 예전 저장 비율 안 씀)');
  say(/class="m3-blkrow"/.test(rp) && /mountSplit\(\[q\('map'\)\.closest\('\.m3-blk'\), el\.querySelector\('\.m3-blkrow'\)\], \{ key: 'uds\.m3\.resSplit2', dir: 'col', min: 110, init: \[2, 1\]/.test(rp), '2D : 1D 줄 = 2 : 1');
  say(/mountSplit\(\[\.\.\.el\.querySelectorAll\('\.m3-blkrow > \.m3-blk'\)\], \{ key: 'uds\.m3\.resSplitH', dir: 'row'/.test(rp), '길이 1D | 폭 1D 좌우 나란히(폭 끌어 조절)');
  say(/if \(head\) head\.innerHTML = topHtml/.test(rp) && /el\.innerHTML = head \? blkHtml : topHtml \+ blkHtml/.test(rp), '판정·모드·카드 = head 칸(없으면 예전처럼 한 칸)');
  say(!rp.includes('data-r="lowPoint"') && rp.includes('data-r="next"'), '결과판은 부족량 설명 줄 없이 다음 작업 버튼 유지');
  const { mapToolsHtml } = await import('../src/ui/m3/results-panel.js');
  for (const large of [false, true]) {
    const bar = mapToolsHtml(large);
    const order = large ? ['data-big-lit','data-big-eq','data-orient="rot"','data-big-pan','화질','data-big-pal','data-big-q','data-big-resbox','data-big-unit']
      : ['data-r="lit"','data-r="mapEq"','data-orient="rot"','data-r="pan"','화질','data-r="pal"','data-r="quality"','data-r="resbox"'];
    say(order.every((key, i) => bar.indexOf(key) > (i ? bar.indexOf(order[i-1]) : -1)), '2D 도구 순서와 화질 메뉴 ' + (large ? '④' : '메인'));
  }
  say(/head\.onclick = el\.onclick/.test(rp), '보드 칸의 [다음 할 일] 단추도 동작');
  say(/data-s="step">4<\/i>\$\{plots \? '광분포 시뮬레이션 결과' : '광분포 시뮬레이션'\}<span class="m3-ad-sp">/.test(od), '보드 제목 = 광분포 시뮬레이션 결과(보드 칸이 있을 때)');
  const pl = od.slice(od.indexOf('plots.innerHTML'), od.indexOf('plots.innerHTML') + 600);
  say(pl.length > 100 && /계산 추이/.test(pl) && /광경로/.test(pl) && /od-simplot/.test(pl) && !/<details/.test(pl), '계산 추이·광경로 = 늘 보임(접는 칸 아님)');
  say(/q\('avgs'\)\.classList\.toggle\('m3-unit', lc\.ratio == null\)/.test(rp) && /\.m3-reshead \.m3-sum-c > \.s\.m3-unit\s*\{\s*display:\s*none/.test(css), '보드: 광량 보조 줄은 밝기 목표가 있을 때만("최대 대비" 는 툴팁)');
  say(/\.m3-sum-u:has\(> \.v\.ok\)\s*\{[^}]*border-color/.test(css) && /\.m3-sum-u:has\(> \.v\.bad\)\s*\{[^}]*border-color/.test(css) && /\.m3-sum-u:has\(> \.v\.near\)/.test(css), '길이/폭 카드 테두리·글씨 = 판정 색(합격·미달·근처, 2026-12-21 사용자: 바탕 전체는 너무 강렬)');
}

// 2D 분포 표시 다듬기(2026-11-22 사용자: 고화질인데 분포가 얼룩져 보임 — 표시만, 판정은 그대로): 1D 와 같은 SG 다듬기를 길이(s)·폭(w) 방향으로.
// 원자료는 그대로 두고 새 배열 · 관측면 밖 칸은 건드리지 않음 · LED 물결 높이는 5% 넘게 깎지 않음 · 칸이 적으면(< 40) 그 방향은 그대로
{
  const ns = 200, nw = 8, G = { ns, nw, ds: 0.5, valid: new Uint8Array(ns * nw).fill(1) };
  G.valid[5 * nw + 3] = 0;
  let sd = 1; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const pitch = 20, leds = Array.from({ length: 10 }, (_, i) => (i + 0.5) * pitch * G.ds);   // LED 간격 = 20칸
  const clean = (i) => 1 + 0.1 * Math.cos((2 * Math.PI * (i + 0.5 - pitch / 2)) / pitch);
  const map = new Float64Array(ns * nw); for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) map[i * nw + j] = clean(i) * (1 + 0.04 * (rnd() - 0.5) * 2);
  const raw = Float64Array.from(map), out = smoothMap(G, map, leds);
  ok(out !== map && map.every((v, k) => v === raw[k]), '원자료(판정 값)는 그대로 · 새 배열');
  ok(out[5 * nw + 3] === map[5 * nw + 3], '관측면 밖 칸 = 그대로');
  let e0 = 0, e1 = 0, n = 0; for (let i = 20; i < ns - 20; i++) for (let j = 0; j < nw; j++) { const k = i * nw + j; if (!G.valid[k]) continue; e0 += (map[k] - clean(i)) ** 2; e1 += (out[k] - clean(i)) ** 2; n++; }
  ok(e1 < e0 * 0.5, `노이즈 절반 넘게 줄어듦 (RMS ${Math.sqrt(e0 / n).toFixed(4)} → ${Math.sqrt(e1 / n).toFixed(4)})`);
  const amp = (a) => { let lo = Infinity, hi = -Infinity; for (let i = 40; i < 60; i++) { let v = 0; for (let j = 0; j < nw; j++) v += a[i * nw + j]; v /= nw; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
  const cm = new Float64Array(ns * nw); for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) cm[i * nw + j] = clean(i);
  ok(amp(smoothMap({ ...G, valid: new Uint8Array(ns * nw).fill(1) }, cm, leds)) >= 0.95 * amp(cm) - 1e-9, 'LED 물결 높이 95% 이상 유지');
  const small = { ns: 30, nw: 8, ds: 1, valid: new Uint8Array(240).fill(1) }, m2 = Float64Array.from({ length: 240 }, () => rnd());
  ok(smoothMap(small, m2, []).every((v, k) => v === m2[k]), '칸이 적은 방향(< 40)은 다듬지 않음');
}

// 진행 한 줄(2026-11-23 사용자: 진행률과 계산 오차를 같이 · 예상 시간·현재 시간도) — 결과판 머리 아래 한 줄
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { simProgLine, fmtClock } = await import('../src/ui/m3/opt-dash.js');
  say(fmtClock(5) === '0:05' && fmtClock(192) === '3:12' && fmtClock(3725) === '1:02:05', `시각 형식 (${fmtClock(5)} ${fmtClock(192)} ${fmtClock(3725)})`);
  const a = simProgLine({ state: 'running', pct: 79.7, noise: 0.0223, tgt: 0.02, elapsedSec: 192, etaSec: 50 });
  say(a === '79.7% · 오차 ±2.23% → ±2.00% · 경과 3:12 · 남은 약 0:50', `계산 중 (${a})`);
  const b = simProgLine({ state: 'running', pct: 12, noise: 0.05, tgt: 0.02, elapsedSec: 4, etaSec: null });
  say(b === '12.0% · 오차 ±5.00% → ±2.00% · 경과 0:04', `남은 시간 모르면 생략 (${b})`);
  const c = simProgLine({ state: 'done', pct: 100, noise: 0.0198, tgt: 0.02, elapsedSec: 242, etaSec: 10 });
  say(c === '100% · 오차 ±1.98% → ±2.00% · 걸린 시간 4:02', `완료 (${c})`);
  say(simProgLine({ state: 'idle', pct: 0, noise: NaN, tgt: 0.02, elapsedSec: 0 }) === '', '계산 전 = 빈 줄');
}
{ // 상단 ④ 칩 짧은 글(2026-11-23 사용자 — 균일도 숫자는 옆 결과 칸에 늘 보이므로 칩에서는 뺌 · 1280 폭에서 ⑤ 가 밀려 안 보이던 것)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { flowState } = await import('../src/ui/m3/command-bar.js');
  const M = { observe: { targetLen: 0.8, targetWid: 0.8, targetNoise: 0.01 } }, st = { Ulen: 0.58, Uwid: 0.64 };
  const a = flowState({ state: 'running', stats: { relNoise: 0.02 } }, st, M).sim, b = flowState({ state: 'done' }, st, M).sim, c = flowState({ state: 'done' }, { Ulen: 0.85, Uwid: 0.9 }, M).sim;
  say(a.chip === '계산 중 25.0%' && b.chip === '목표 미달' && c.chip === '목표 통과' && flowState(null, null, M).sim.chip === '–', `④ 칩 = 숫자 없이 (${a.chip} | ${b.chip} | ${c.chip})`);
}

{ // 결과판 짧은 글(2026-11-23 사용자 — 시뮬레이션 결과 글을 간략하게) — 카드 머리 상태 · 다음 할 일 단추
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { simShortState } = await import('../src/ui/m3/opt-dash.js'), { nextAction } = await import('../src/ui/m3/results-panel.js');
  const S = (...a) => simShortState(...a);
  say(S('running') === '계산 중' && S('paused') === '일시정지' && S('paused', '', true) === '중지됨' && S('done', 'converged') === '완료' && S('done', 'adopted') === '완료 · 최적화 값' && S('done', 'restored') === '완료 · 저장된 결과' && S('done', 'judgeLimit') === '멈춤 · 5분 한도' && S('done', 'limit') === '한도 도달' && S('error') === '계산 실패' && S('running', '', false, true) === '최적화 중 · 일시정지' && S('idle') === '계산 전',
    `상태 짧은 글 (${['running', 'done', 'error'].map((k) => S(k, 'converged')).join(' | ')})`);
  say(nextAction('bad').label === '최적화로 개선 →' && /기구 최적화/.test(nextAction('bad').title), `다음 할 일 단추 짧게 (${nextAction('bad').label})`);
}
{ // 상단 ⑤ 칩 짧은 글(2026-11-23 — ④ 가 이미 '목표 미달'·'목표 통과' 를 보여 줌 · 1280 폭에서 Dashboard 가 둘째 줄로 밀림)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { flowState } = await import('../src/ui/m3/command-bar.js');
  const M = { observe: { targetLen: 0.8, targetWid: 0.8, targetNoise: 0.01 } };
  const bad = flowState({ state: 'done' }, { Ulen: 0.58, Uwid: 0.64 }, M).opt, ok = flowState({ state: 'done' }, { Ulen: 0.85, Uwid: 0.9 }, M).opt;
  say(bad.chip === '필요' && bad.text === '필요 — 목표 미달' && ok.chip === '불필요' && flowState({ state: 'done' }, { Ulen: 0.58, Uwid: 0.64 }, M, { running: true, frac: 0.3 }).opt.chip === '진행 중 30.0%', `⑤ 칩 짧게 (${bad.chip} | ${ok.chip})`);
}
{ // 광속 미입력(2026-12-20 사용자: 정확하지 않은 휘도는 안 보임 — 2026-11-23 의 1 lm 가정 숫자를 대신함) = 입력 안내 · 판정 안 함 · 실제 광속 넣으면 그대로
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { lumCard } = await import('../src/ui/m3/results-panel.js');
  const st = { profile: Float64Array.from([1, 0.5]) }, ph = { eff: 0.2, lum: null, effLum: 0.1, area: 1000, nLeds: 10 };
  const { fmtLum } = await import('../src/ui/m3/results-panel.js');
  say(fmtLum(999.7) === '999' && fmtLum(32984) === '3.2만' && fmtLum(211125) === '21.1만', `휘도 짧은 표기 (${fmtLum(32984)})`);
  const a = lumCard(st, ph, null), b = lumCard(st, ph, 500);
  say(a.value === '광속 입력' && a.assumed === true && a.pass === null && a.sub === '' && /사양서/.test(a.tip), `광속 미입력 = 입력 안내 (${a.value})`);
  say(b.pass === null && b.assumed && b.value === '광속 입력', '목표가 있어도 광속이 없으면 판정 안 함');
  const r = lumCard(st, { ...ph, lum: 1234.4 }, 1000);
  say(r.value === '1234 cd/m²' && r.pass === true && !r.assumed, '실제 광속이면 판정 그대로');
}
{ // 광량 단위 전환(2026-11-24 사용자): 2D 눈금·상단 칸을 100% 기준(최대 = 100%) ↔ 휘도(cd/m²)로
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const R = await import('../src/ui/m3/results-panel.js');
  const st = { profile: Float64Array.from([1, 0.5]) }, ph = { eff: 0.2, lum: 1234.4, effLum: 0.1, area: 1000, nLeds: 10 };
  const p = R.lumCard(st, ph, 1000, 'pct', 0.1437), p0 = R.lumCard(st, ph, 1000, 'pct');
  say(p.value === '14%' && p.pass === null && p.sub === '평균 / 가장 밝은 칸' && !p.assumed, `100% 기준 = 2D 와 같은 기준(가장 밝은 칸 = 100%)의 평균 (${p.value} · ${p.sub})`);
  say(p0.value === '75%', `2D 값이 없으면 길이 프로파일 평균/최대 (${p0.value})`);
  say(R.mapMeanFrac?.({ valid: [1, 1, 0], area: [1, 3, 5] }, [2, 1, 50], 2) === 0.625, '2D 면적 평균 / 최대');
  say(R.lumCard(st, ph, 1000, 'lum').value === '1234 cd/m²' && R.lumCard(st, ph, 1000).value === '1234 cd/m²', '휘도 기준(기본)은 그대로 cd/m²');
  say(typeof R.mapLumMax === 'function' && R.mapLumMax({ valid: [1, 1, 0], area: [1, 3, 5] }, [2, 1, 50], 2, 100) === 160, '2D 최대 칸 휘도 = 평균 휘도 × 최대 / 면적 평균');
  say(R.mapLumMax?.({ valid: [1], area: [1] }, [1], 1, null) === null && R.mapLumMax?.({ valid: [0], area: [1] }, [1], 1, 100) === null, '휘도·유효 칸 없으면 null');
  say(R.barLabels?.('pct', 999)?.join() === '0%,20%,40%,60%,80%,100%', '100% 기준 눈금');
  say(R.barLabels?.('lum', 1000)?.join() === '0,200,400,600,800,1000' && R.barLabels?.('lum', 32984)?.at(-1) === '3.2만', `휘도 눈금 (${R.barLabels?.('lum', 32984)?.join()})`);
  say(R.barLabels?.('lum', null)?.join() === '0%,20%,40%,60%,80%,100%', '휘도를 모르면 % 눈금');
  say(R.levelText?.(0.873, 'pct', 1000) === '87.3%' && R.levelText?.(0.5, 'lum', 1000) === '500 cd/m²' && R.levelText?.(0.5, 'lum', null) === '50.0%', '마우스 값 글');
}
{ // 칸 뜻 툴팁(2026-11-24 사용성 3·4번) — 상단 길이·폭·효율 칸에 뜻을 짧은 한 줄로(사용자: 설명은 간단하게)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const R = await import('../src/ui/m3/results-panel.js');
  const w = R.uTip?.('wid', 12.4), w0 = R.uTip?.('wid'), l = R.uTip?.('len'), e = R.uTip?.('eff');
  const short = (t) => typeof t === 'string' && t.length <= 45;
  say(short(w) && w.includes('약 12 mm') && w.includes('최저 ÷ 최고') && w.includes('가장 낮은'), `폭 뜻 (${w})`);
  say(short(w0) && !w0.includes('mm') && w0.includes('구간'), '구간 길이 모르면 mm 없이');
  say(short(l) && l.includes('길이 방향') && l.includes('최저 ÷ 최고'), `길이 뜻 (${l})`);
  say(short(e) && e.includes('정면') && !e.includes('원뿔'), `효율 뜻 — 쉬운 말 (${e})`);
  say(R.ASSUMED_TIP.length <= 80, `가정 휘도 툴팁 짧게 (${R.ASSUMED_TIP.length}자)`);
}
{ // 부품 표시 이름은 소재와 무관하게 유지
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const M = await import('../src/engine/mech3d/materials.js');
  const P = [
    { name: '부품 1', material: { kind: 'opaque' }, finish: { kind: 'whiteDiffuse', R: 0.85 } },
    { name: '부품 2', material: { kind: 'milky', milky: 5, resin: 'PC' } },
    { name: '부품 3', material: { kind: 'opaque' }, finish: { kind: 'whiteDiffuse', R: 0.85 } },
    { name: '부품 4', role: 'pcb', material: { kind: 'opaque' }, finish: { kind: 'whiteDiffuse', R: 0.3 } },
    { name: '윗 커버', material: { kind: 'clear', resin: 'PC' } },
    { name: '부품 6', material: { kind: 'clear', resin: 'PMMA' } },
    { name: '부품 7', material: { kind: 'opaque' }, finish: { kind: 'black', R: 0.05 } },
  ];
  const n = M.partNames?.(P) ?? [];
  say(n.join('|') === '부품 1|부품 2|부품 3|부품 4|윗 커버|부품 6|부품 7', `도면 이름 (${n.join('|')})`);
  say(M.partName?.(P, 1) === '부품 2' && M.partName?.(P, 9) === '부품 10', '한 개 · 없는 번호');
}
{ // 계산 중 판정 = '예상'(2026-11-24 사용성): 판정 규칙·숫자는 그대로, 글만 '미달 예상'·'합격 예상' · 끝나면 '미달'·'합격'
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const a = judgeText(0.5, 0.8, null, 0.01, false, true), b = judgeText(0.9, 0.8, null, 0.01, false, true), c = judgeText(0.5, 0.8, null, 0.01);
  say(a.cls === 'bad' && a.text === '목표 80% · 미달 예상 −30.0%p', `계산 중 미달 (${a.text})`);
  say(b.cls === 'ok' && b.text === '목표 80% · 합격 예상', `계산 중 합격 (${b.text})`);
  say(c.cls === 'bad' && c.text === '목표 80% · 미달 −30.0%p', '끝난 뒤는 그대로');
}
{ // 종합 배지도 계산 중 = 예상
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { overallVerdict } = await import('../src/ui/m3/results-panel.js');
  const O = { targetLen: 0.8, targetWid: 0.8 }, bad = { Ulen: 0.5, Uwid: 0.9, relNoise: 0.01 }, ok = { Ulen: 0.9, Uwid: 0.9, relNoise: 0.01 };
  say(overallVerdict(bad, O, true).text === '✕ 목표 미달 예상' && overallVerdict(ok, O, true).text === '✓ 목표 통과 예상' && overallVerdict(bad, O).text === '✕ 목표 미달', '종합 배지 예상');
}
{ // 왼쪽 트리·속성창 단순화(2026-11-24 사용자: 겉 구조·메뉴 안도 심플하게) — 기능은 그대로, 글은 툴팁·접힌 구역으로
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const T = await import('../src/ui/m3/feature-tree.js'), MT = await import('../src/engine/mech3d/materials.js');
  const parts = [MT.setPartMaterialParam(MT.setPartMaterial(MT.defaultPart(0, '부품 1', 1), 'milky'), 'milky', 2), MT.setPartMaterial(MT.defaultPart(1, '부품 2', 1), 'clear'), MT.setPartMaterial(MT.defaultPart(2, '하우징', 1), 'clear')];
  const N = T.treeNodes({ ...M, parts }, { node: null, line: null }), b = (id) => N.find((n) => n.id === id);
  say(b('part:0').label === '부품 1' && b('part:0').badge === 'Milky 2.00' && b('part:1').label === '부품 2' && b('part:1').badge === '투명 PC 89%' && b('part:2').badge === '투명 89%', `부품 줄 = 도면 이름 + 소재 배지(바꾼 이름은 그대로): ${N.map((n) => `${n.label}/${n.badge}`).join(' | ')}`);
  const h = T.treeHtml({ ...M, parts }, { node: null, line: null });
  say(!/m3-tree-tip/.test(h) && /우클릭 = 그룹/.test(h), '트리 머리 안내 = 툴팁만');
  const { readFileSync } = await import('node:fs'), rd = (q) => readFileSync(new URL(q, import.meta.url), 'utf8'), mp = rd('../src/ui/mech3d-panel.js'), lp = rd('../src/ui/mech3d-light-panel.js');
  say(!/m3-tab-s/.test(mp) && !/>면별 지정 = 3D 에서 면 클릭</.test(mp) && !/>mm · 외곽 중심 기준</.test(mp), '부품 탭 부제·고정 안내 글 → 툴팁');
  say(!/>하늘색 = 관측면 · 다시 클릭 = 빼기/.test(lp) && !/>균일도 = 최저 ÷ 최고</.test(lp) && !/<span class="mut">3D 에서 LED 1개의 빛 나오는 면 클릭/.test(lp) && !/<span class="mut">LED 가 아닌 부품이 잡혔거나/.test(lp), '관측면·광원 고정 안내 글 → 툴팁');
  say(/<details class="m3-fix /.test(lp) && /<details class="m3-xfrange"/.test(mp), '고급 항목 접기(인식 고치기 · 위치 범위)');
  say(/faceRow : partFin\}<\/div>\$\{untraceHtml\(p\)\}`\s*:/.test(mp) && (mp.match(/\$\{untraceHtml\(p\)\}/g) ?? []).length === 1, '광선 추적 제외 = 기본 탭(2026-11-30 사용자)');
  say(/#m3-props \.m3-card \{[^}]*border: 0/.test(rd('../styles.css')), '속성창 카드 테두리 없앰');
}
{ // ⑤ 최적화 창 단순화(2026-11-24 사용자: 같은 원칙) — 반복 줄 · 진행 글 · 카드 표시 · 결과 버튼. 기능·판정은 그대로
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const AP = await import('../src/ui/m3/autodesign-panel.js'), OD = await import('../src/ui/m3/opt-dash.js');
  const vis = (s) => s.replace(/<title>[\s\S]*?<\/title>/g, '').replace(/<[^>]*>/g, ' ');
  const on = AP.autoCardHtml({ avail: { milky: { ok: true } }, sel: { milky: true }, running: null });
  const none = AP.autoCardHtml({ avail: { milky: { ok: true } }, sel: {}, running: null });
  say(!/켠 항목/.test(on) && !/위 ▶ 실행/.test(on) && /최적화할 항목을 체크/.test(none), `켠 항목 줄 없앰(카드에 보임) · 아무것도 안 켰을 때 안내는 남김: ${vis(on).trim()}`);
  const fb = OD.factorBoardHtml(null, { milky: 2 }, (k) => ({ on: k === 'milky', box: `<input type="checkbox" data-ad="${k}">`, opt: '', why: '' }));
  say(!/>켜짐</.test(fb) && !/>꺼짐</.test(fb) && /data-ad="milky"/.test(fb), '카드 = 체크 상자만(켜짐·꺼짐 글자 없음)');
  const tiles = Object.fromEntries(OD.STAGES.map(([k]) => [k, { status: k === 'milky' ? 'run' : 'off', frac: 0.24, evals: [] }]));
  say(/진행 24\.0%/.test(OD.factorBoardHtml({ tgLen: 0.8, tgWid: 0.8, tiles }, { milky: 2 }, null)), '실행 중 카드 = 진행 % 는 그대로');
  const S = { tgLen: 0.8, tgWid: 0.8, before: {}, tiles: Object.fromEntries(OD.STAGES.map(([k]) => [k, { status: 'off', evals: [] }])), seq: [], symNote: '대칭 길이 ½ 합침 · 약 ×2 빠름(빠른 검토)', t0: 0 };
  const mh = OD.monitorHtml(S, 13), st = mh.match(/<span class="mut od-simst"[^>]*>(.*?<\/span>)/);
  say(st && !/대칭/.test(st[1]) && /설계안 검토 중/.test(st[1]) && !/탐색 후보 0개/.test(st[1]) && /title="[^"]*대칭 길이 ½ 합침/.test(mh), `진행 줄 = 시간 · 후보 수만, 대칭 안내는 툴팁: ${st?.[1]}`);
  say(!/class="od-legend/.test(OD.chartHtml()) && /title="[^"]*최고 갱신[^"]*최종 판정/.test(OD.chartHtml()), '그래프 범례 줄 → 그래프 툴팁');
  const r = { feasible: false, reason: '목표 미달', targets: { len: 0.8, wid: 0.8 }, stages: { shape: true, milky: true }, cur: { milky: 2, Ulen: 0.65, Uwid: 0.62, eff: 0.43 }, best: { milky: 3.6, Ulen: 0.75, Uwid: 0.77, eff: 0.55 }, shape: { dt: 2, h: 0, R: 0.9 } };
  const rv = AP.resultViewHtml(r, {}), more = rv.match(/<details class="rs-more"[^>]*>([\s\S]*?)<\/details>/)?.[1] ?? '';
  say(/data-ad="toSet"/.test(more) && /data-ad="step"/.test(more) && /data-ad="view"/.test(more) && /더 보기/.test(more), '설정 바꾸기 · STEP · 프로파일·표 = 더 보기 안');
  const out = rv.replace(/<details class="rs-more"[\s\S]*?<\/details>/, '');
  say(/data-ad="apply"/.test(out) && /data-ad="cancel"/.test(out) && !/data-ad="continue"/.test(out) && /data-ad="continue"/.test(more) && /3D에서 원래 설계 보기/.test(more), '적용과 적용 안 함 우선 · 이어서와 미리보기 전환은 더 보기');
}
// 맨 아래 상태줄 단순화(2026-11-24 사용자): 광경로 1위만 보이고 나머지는 툴팁 · 알림 글 한 줄(긴 글은 … + 툴팁) · 새는 빛 | 광경로 | 점검 구분선
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { footPaths } = await import('../src/ui/m3/opt-dash.js');
  const P = [{ share: 0.9, t: 'LED → 투명 PC → Milky → 관측면' }, { share: 0.05, t: 'LED → Milky → 관측면 (케이스 반사 포함)' }, { share: 0.03, t: 'LED → 투명 PC → 관측면' }];
  const f = footPaths(P, (p) => `${(p.share * 100).toFixed(0)}% ${p.t}`);
  say(/<b>광경로<\/b> 90% LED → 투명 PC → Milky → 관측면/.test(f.html) && !/5%|3%/.test(f.html), '상태줄 광경로: 비중 1위 하나만 보임');
  say(/90% LED/.test(f.title) && /5% LED → Milky/.test(f.title) && /3% LED/.test(f.title), '상태줄 광경로: 나머지 경로는 툴팁에 모두');
  const e = footPaths([], (p) => p.t);
  say(e.html === '' && e.title === '', '광경로 없으면 빈 칸');
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8'), sb = readFileSync(new URL('../src/ui/m3/status-bar.js', import.meta.url), 'utf8');
  say(/\.m3-stxt\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/.test(css), '알림 글 = 한 줄(길면 …)');
  say(/setAttr\(S\.txt, 'title', tx\)/.test(sb), '알림 글 전체는 툴팁');
  say(/#m3-pathslot:not\(:empty\)[^{]*\{[^}]*border-left:\s*1px solid var\(--m3-line\)/.test(css), '새는 빛 | 광경로 사이 얇은 세로선');
  say(/\.m3-stxt\s*\{[^}]*border-left:\s*1px solid var\(--m3-line\)/.test(css), '점검 | 알림 글 사이 얇은 세로선');
}
// 상태줄 얇게(2026-11-24 사용자: 너무 두꺼움) — 44px → 28px, 위아래 여백 축소
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const mh = +(css.match(/\.m3-foot\s*\{[^}]*min-height:\s*(\d+)px/)?.[1] ?? 99);
  say(mh <= 28, `맨 아래 상태줄 높이 ≤ 28px: ${mh}`);
  say(/\.m3-foot > \.m3-status\s*\{[^}]*padding:\s*[0-2]px 12px/.test(css), '상태줄 위아래 여백 ≤ 2px');
}
// 점검 문구 짧게(2026-11-24 사용자) — 보이는 글은 '✓ 간섭·살두께 이상 없음', 무엇을 점검했는지는 툴팁
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { readFileSync } = await import('node:fs'), sb = readFileSync(new URL('../src/ui/m3/status-bar.js', import.meta.url), 'utf8');
  const m = sb.match(/<span class="mut m3-chkok"([^>]*)>([^<]*)<\/span>/);
  say(m && m[2] === '✓ 간섭·살두께 이상 없음', `점검 문구 짧게: ${m?.[2]}`);
  say(m && /title="[^"]*간섭[^"]*살두께/.test(m[1]), '점검 항목(간섭 · 살두께)은 툴팁');
}
// 소재 목록 간소화(2026-11-24 사용자) — 기본 = Milky · PC · PMMA · White · Gray · Black, 나머지(실측·반투과·금속 등)는 '기타 소재…' 확장 목록. 반사율은 표면 상태에서
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { materialGroups, MORE_ID } = await import('../src/engine/mech3d/material-pick.js');
  const { catalogOf } = await import('../src/engine/mech3d/housing-led.js');
  const { materialPickHtml, renderPartProps, setPartTab } = await import('../src/ui/mech3d-panel.js');
  const src = { milky: [{ id: 'm1', name: 'Makrolon DQ5122', n: 1.586 }], clear: [{ id: 'u:A', name: 'A', n: 1.58, T: 0.9, tRef: 2 }], refl: catalogOf(null) };
  const G = materialGroups(src), ids = G.flatMap((g) => g.items.map((it) => it.id)), names = G.flatMap((g) => g.items.map((it) => it.name));
  say(ids.join() === `milky,clear:PC,clear:PMMA,opaque:abs-white,opaque:abs-gray,opaque:abs-black,${MORE_ID}`, `기본 목록 6개 + 기타: ${ids.join()}`);
  say(['Milky', 'PC', 'PMMA', 'White', 'Gray', 'Black', '기타 소재…'].every((n) => names.includes(n)), `기본 이름 짧게: ${names.join(' · ')}`);
  say(G.map((g) => g.label).join() === '확산,투명,불투명,기타', `묶음 이름: ${G.map((g) => g.label).join()}`);
  const A = materialGroups(src, { all: true }), aids = A.flatMap((g) => g.items.map((it) => it.id));
  say(['milky:m1', 'clear:PS', 'clear:u:A', 'wt', 'opaque:pc-white', 'opaque:al-polish', 'opaque'].every((x) => aids.includes(x)) && !aids.includes(MORE_ID), '확장 목록 = 실측 · 반투과 · 금속 등 전체');
  const K = materialGroups(src, { keep: 'milky:m1' }), kids = K.flatMap((g) => g.items.map((it) => it.id));
  say(kids.includes('milky:m1') && !kids.includes('clear:PS'), '지금 쓰는 소재는 기본 목록에도 보임(실측 Milky)');
  say(/value="milky:m1" selected/.test(materialPickHtml({ material: { kind: 'milky', dbId: 'm1' } }, K)), '지금 소재 선택 상태 유지');
  // 표면 상태 = 반사율 칸(관리자 아니어도) · 소재 상한 표시 · 한 개만
  let html = ''; const el = { ownerDocument: null, querySelector: () => null, set innerHTML(v) { html = v; }, get innerHTML() { return html; }, querySelectorAll: () => [] };
  const M = { parts: [{ name: 'LED', material: { kind: 'clear', resin: 'PC', T: 0.89, tRef: 2 }, finish: { kind: 'gloss' }, faceFinish: {} }, { name: '케이스', material: { kind: 'opaque' }, reflMaterial: 'abs-white', finish: { kind: 'whiteDiffuse', R: 0.82 }, faceFinish: {} }], contacts: [] };
  setPartTab('basic');
  const sel = { part: 1, face: null, clearance: null, xfInfo: { center0: [0, 0, 0], size0: [10, 10, 2], lim: null }, catalog: catalogOf(null), meshInfo: null };
  renderPartProps(el, M, sel, [], {});
  const surf = html.slice(html.indexOf('표면 상태'));
  say((html.match(/data-m3-finishr="part"/g) ?? []).length === 1 && /data-m3-finishr="part"/.test(surf) && /value="82"/.test(surf) && /max="85"/.test(surf) && /최대 85%/.test(surf), '불투명: 표면 상태에 반사율 칸 1개(값 82 · 최대 85%)');
  say(/data-m3-finish="part"/.test(surf) && /value="gloss"[^>]*>광택</.test(surf) && /value="whiteDiffuse" selected/.test(surf), '반사 소재 부품도 표면 종류 고르기(광택·확산 등, 2026-11-30 사용자: 면 특성 차이가 표현돼야)');
  renderPartProps(el, M, { ...sel, admin: true }, [], {});
  say((html.match(/data-m3-finishr="part"/g) ?? []).length === 1, '관리자 모드에서도 반사율 칸 1개');
}
{ // 상단 결과 칸 중복(2026-11-25 사용자) — 프로젝트를 다시 열면(mount 재호출) 결과 패널을 새로 만들 때 이전 칸을 지우고 하나만
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const rp = (await import('node:fs')).readFileSync('src/ui/m3/results-panel.js', 'utf8');
  say(/kpi\.replaceChildren\(s\)/.test(rp) && !/kpi\.appendChild\(s\)/.test(rp), '상단 결과 칸: 다시 열어도 한 줄만(이전 칸 지움)');
}
{ // 프로젝트를 다시 열면(mount 재호출) 옛 최적화 창·결과 패널이 살아 있어 새 것과 번갈아 그래프를 비우고 채움 = 깜빡임(2026-11-25 사용자, 72-LED 재현)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const fs = await import('node:fs');
  let claimEl = null; try { ({ claimEl } = await import('../src/ui/m3/claim.js')); } catch { /* 아직 없음 */ }
  const el = {}, s1 = claimEl?.(el), s2 = claimEl?.(el);
  say(!!claimEl && s1.aborted && !s2.aborted, '같은 칸을 다시 맡으면 옛 담당은 멈춤(새 담당만 그림)');
  const od = fs.readFileSync('src/ui/m3/opt-dash.js', 'utf8'), rp = fs.readFileSync('src/ui/m3/results-panel.js', 'utf8');
  const body = (src, name) => src.slice(src.indexOf(`export function ${name}(`), src.indexOf(`export function ${name}(`) + 1500);
  say(/claimEl\(el\)/.test(body(od, 'createOptDash')) && /claimEl\(el\)/.test(body(od, 'createSimDash')) && /claimEl\(el\)/.test(body(rp, 'createResultsPanel')), '최적화 창·시뮬레이션 창·결과 패널: 다시 열면 옛 것 멈춤');
}
{ // ① 위치/개수 = LED 폭 위치·개수만, 높이(LED–커버 거리)는 검토 안 함(2026-11-25 사용자: 효과 없음 — 위치·개수 위주로)
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const app = (await import('node:fs')).readFileSync('src/ui/m3/app.js', 'utf8');
  say(/if \(k === 'position'\) \{[^}]*st\.sel\.height = false;/.test(app) && /height: false, housing: st\.sel\.housing/.test(app), '위치/개수 켜도 높이 검토 안 함');
  const { tileConfigHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const t = tileConfigHtml('position', { avail: { leds: { ok: true }, height: { ok: true } }, sel: { leds: true } });
  say(!/높이|LED–커버/.test(t.why ?? '') && !/높이|LED–커버/.test(t.html ?? ''), '위치/개수 설명에 높이 없음');
}
{ // N열 열 간격(2026-11-25 사용자) — k열을 폭 안에 고르게, 바깥 열은 벽에서 LED 반폭 + 0.3 mm 안쪽, LED 몸체가 겹치면(간격 < 2·반폭 + 0.2) 못 넣음
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { rowsSpacing } = await import('../src/engine/mech3d/placement.js');
  const { rowWs } = await import('../src/engine/mech3d/layout-solver.js');
  say(rowsSpacing?.(30, 3, 1.5) === 10 && rowWs(3, 10).join() === '-10,0,10', '폭 30·3열 = 간격 10(−10, 0, +10)');
  say(rowsSpacing?.(16, 4, 1.5) === 4 && Math.max(...rowWs(4, 4).map(Math.abs)) + 1.8 <= 8, '폭 16·4열 = 간격 4 · 바깥 열이 벽 안');
  say(rowsSpacing?.(16, 6, 1.5) === null && rowsSpacing?.(0, 3, 1) === null, '몸체가 겹치거나 폭을 모르면 못 넣음(null)');
  say(rowsSpacing?.(30, 3, 1.5, 6) === 7.2, '폭 위치를 옮기면(wc 6) 그만큼 좁힘');
  const app = (await import('node:fs')).readFileSync('src/ui/m3/app.js', 'utf8');
  say(/rowsMax: st\.sel\.oneRow \? 1 : ROWS_MAX/.test(app) && /const ROWS_MAX = 8/.test(app), '1열만 끄면 N열(최대 8열)까지 검토');
}
{ // LED 개수 상한 = LED 몸체 한계(2026-11-25 사용자) — 전에는 min(60, L/2). 이웃 몸체 최소 간격 = max(2, 2·반폭 + 0.2) · 열린 라인은 양 끝 반폭 + 0.3 mm 여유
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { maxLedsOnLine } = await import('../src/engine/mech3d/placement.js');
  say(maxLedsOnLine?.(670, true, 1.5) === 209, `닫힌 링 670 mm · 반폭 1.5 → 209개 (${maxLedsOnLine?.(670, true, 1.5)})`);
  say(maxLedsOnLine?.(100, false, 1.5) === 31 && maxLedsOnLine?.(100, false, 0.5) === 50, '열린 100 mm: 반폭 1.5 → 31개 · 작은 LED 는 최소 간격 2 mm → 50개');
  say(maxLedsOnLine?.(1, false, 1.5) === 1 && maxLedsOnLine?.(0, true, 1) === 1, '아주 짧아도 1개');
  const app = (await import('node:fs')).readFileSync('src/ui/m3/app.js', 'utf8');
  say(/nMaxL = maxLedsOnLine\(line\.length, line\.closed, ledHalfWidth\(M0, line\)\)/.test(app) && /nMax: nMaxL,/.test(app) && !/Math\.min\(60, Math\.floor\(line\.length \/ 2\)\)/.test(app), '최적화 개수 상한 = 몸체 한계(60개 제한 없음)');
}
// 결과 화면 시안 4(2026-11-25 사용자): 빛 분포 이전/이후 그림 · 기구 변경 단면 · 부품 영향 · 검토 흐름 · 시뮬레이션 근거
{
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const AP = await import('../src/ui/m3/autodesign-panel.js');
  say(AP.ledTotal({ count: 72 }) === 72 && AP.ledTotal({ rows: 3, count: 107 }) === 321 && AP.ledTotal({ rows: 1, count: 300, positions: Array(321).fill({}) }) === 321 && Number.isNaN(AP.ledTotal({})), 'LED 총 개수 = 열 × 개수 · 위치 목록 길이');
  // map: ns=4(길이) × nw=2(폭), i*nw+j
  const t = AP.thumbMap([1, 1, 2, 2, 3, 3, 4, 4], 4, 2, 2);
  say(t && t.w === 2 && t.h === 2 && t.v.length === 4 && Math.abs(t.v[1] - 1) < 1e-9 && Math.abs(t.v[0] - 1.5 / 3.5) < 1e-3, `빛 분포 그림 = 칸 평균 · 최대 1: ${JSON.stringify(t)}`);
  say(AP.thumbMap(null, 4) === null && AP.thumbMap([1, 2, 3], 2) === null, '맵 없거나 크기 안 맞으면 그림 없음');
  const big = AP.thumbMap(Array(220 * 7).fill(1), 220);
  say(big.w === 60 && big.h === 7, `큰 맵 = 길이 60칸 · 폭은 그대로(≤8): ${big.w}×${big.h}`);
  const svg = AP.mapThumbSvg(t);
  say(/<svg[^>]*class="rs-map"/.test(svg) && (svg.match(/<rect/g) ?? []).length === 4 && AP.mapThumbSvg(null) === '', '빛 분포 SVG = 칸마다 사각형');
  const steps = [
    { stage: 'ledsLateral', results: [{ wCenter: 0 }, { wCenter: 0.5 }, { wCenter: 1 }] },
    { stage: 'leds' }, { stage: 'ledsTwoRow', tried: [] },
    { stage: 'ledsRows', tried: [{ design: { rows: 3 } }, { design: { rows: 6 } }] },
    { stage: 'milky', phase: 'coarse', rows: [{ milky: 4 }, { milky: 7.5 }] }, { stage: 'milky', phase: 'peak', rows: [{ milky: 6.5 }] },
  ];
  const f = AP.reviewFlow(steps, { cur: { count: 72 }, nMax: 119, stages: { position: true, milky: true } });
  const txt = f.items.map((x) => `${x.t} ${x.v}`).join(' | ');
  say(txt === '위치 어두운 쪽 이동 | 개수 72 → 최대 119 | 열 2→6열 | Milky 4.0~7.5' && f.off.join() === '형상', `검토 흐름: ${txt} · 안 돌림 ${f.off}`);
  const f2 = AP.reviewFlow([{ stage: 'ledsLateral', results: [{ wCenter: -1 }, { wCenter: 1 }] }], { cur: { count: 10 }, stages: { position: true } });
  say(f2.items[0].v === '폭 양쪽 이동' && f2.off.join() === 'Milky,형상', `양쪽 이동 · 안 돌림 2개: ${f2.items[0].v} / ${f2.off}`);
  const cur = { count: 72, rows: 1, milky: 4, eff: 0.19 }, best = { count: 107, rows: 3, milky: 6.5, eff: 0.168, pitch: 6.3 };
  const pi = AP.partImpactText(cur, best);
  say(pi === 'LED 72 → 321개 (×4.5) · LED PCB 새로 설계 · Milky 4.00 → 6.50', `부품 영향: ${pi}`);
  say(AP.partImpactText({ count: 72, milky: 4 }, { count: 72, milky: 4 }) === '' && AP.partImpactText({ count: 72, milky: 4 }, { count: 72, milky: 5 }) === 'Milky 4.00 → 5.00', '바뀐 부품만');
  say(AP.brightText(cur, best) === '관측 광량 ×3.94' && AP.brightText({ count: 72 }, best) === '', `밝기 비 = 효율 × LED 수: ${AP.brightText(cur, best)}`);
  const sec = AP.mechSectionSvg(cur, best);
  say(/class="rs-sec"/.test(sec) && (sec.match(/class="rs-led"/g) ?? []).length === 4 && /1열 × 72/.test(sec) && /3열 × 107/.test(sec) && /Milky 6\.50/.test(sec), `기구 단면: LED 1 + 3 · 라벨: ${(sec.match(/class="rs-led"/g) ?? []).length}`);
  say(AP.runText({ n: 31, sec: 1080 }) === '탐색 후보 31개 · 정밀 검증 ✓ · 18분' && AP.runText(null) === '정밀 검증 ✓', `시뮬레이션 근거 줄: ${AP.runText({ n: 31, sec: 1080 })}`);
  const r = { feasible: false, reason: '목표 미달', targets: { len: 0.8, wid: 0.8 }, stages: { position: true, milky: true }, review: f, run: { n: 31, sec: 1080 },
    cur: { ...cur, Ulen: 0.505, Uwid: 0.126, thumb: t }, best: { ...best, Ulen: 0.802, Uwid: 0.496, thumb: t } };
  const h = AP.resultViewHtml(r, { hist: [{ label: 'x', Ulen: 0.8, Uwid: 0.49, eff: 0.17 }] });
  say(/class="rs-ba"/.test(h) && (h.match(/class="rs-map"/g) ?? []).length === 2 && /50\.5%/.test(h) && /80\.2%/.test(h) && /관측 광량 ×3\.94/.test(h), '결과 = 빛 분포 이전/이후 + 값 + 밝기');
  say(/class="rs-sec"/.test(h) && /class="rs-impact"/.test(h) && /data-ad="pvSwap"/.test(h) && /class="rs-flow"/.test(h) && /탐색 후보 31개/.test(h), '결과 = 기구 단면 · 부품 영향 · 3D 이전↔이후 · 검토 흐름 · 근거 줄');
  say(/폭 −30\.4%p/.test(h), '판정 옆 = 남은 차이');
  say(!/rs-fef|무엇을 바꿔서/.test(h), '결과 화면 긴 효과 표 없음');
}
{ // 시안 4 연결(app.js): 결과에 빛 분포 그림 · 검토 흐름 · 후보 수/시간 저장 · 3D 이전↔이후 단추
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { readFileSync } = await import('node:fs'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8'), od = readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8');
  say(/thumb: thumbMap\(C\?\.stats\?\.map/.test(app) && /thumb: thumbMap\(res\.verified\.stats\.map/.test(app), '이전/이후 빛 분포 그림 저장');
  say(/review: reviewFlow\(res\.steps/.test(app) && /run: A\.optDash\?\.summary\?\.\(\)/.test(app) && /function summary\(\)/.test(od), '검토 흐름 · 후보 수/시간 저장');
  say(/pvSwap: \(\) =>/.test(app) && /r\.pvBefore\) return null/.test(app), '3D 이전↔이후 = 결과 미리보기 끄고 켬');
}
{ // 검토 흐름에 간섭(2026-11-25): 열 검토가 부품 겹침으로 멈췄으면 '열' 칸에 표시
  const say = (c, t) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}`); if (!c) process.exitCode = 1; };
  const { reviewFlow } = await import('../src/ui/m3/autodesign-panel.js');
  const f = reviewFlow([{ stage: 'ledsTwoRow', tried: [] }, { stage: 'ledsRows', tried: [], clash: '3열 = LED 몸체가 부품과 겹침 — 더 많은 열은 검토 안 함' }], { cur: { count: 72 } });
  const g = reviewFlow([{ stage: 'ledsTwoRow', tried: [], clash: '2열 = LED 몸체가 부품과 겹침' }], { cur: { count: 72 } });
  const col = (x) => x.items.find((i) => i.t === '열')?.v;
  say(col(f) === '2열 · 3열 겹침' && col(g) === '2열 겹침', `열 칸: ${col(f)} / ${col(g)}`);
}

// 2D 광량에 지금 해상도(길이×폭, 실제 쓰는 칸) 표시(2026-11-26 사용자)
{ const { resText } = await import('../src/ui/m3/results-panel.js'), rp = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  const say = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  say(resText({ ds: 1.5, cell: 0.5 }) === '해상도 1.5×0.5 mm' && resText({ ds: 2, cell: 2 }) === '해상도 2 mm' && resText({ ds: 0.333333, cell: 0.25 }) === '해상도 0.33×0.25 mm' && resText(null) === '', `해상도 글: ${resText({ ds: 1.5, cell: 0.5 })}`);
  say(/data-r="resS"/.test(rp) && /data-r="resW"/.test(rp) && /resInputs\(q\('resS'\), q\('resW'\), observe, G, !!st\.preview\)/.test(rp) && /onRes\?\.\('cellS'/.test(rp) && /onRes\?\.\('cellW'/.test(rp), '2D 광량 제목줄 = 해상도 직접 입력(관측면 상세와 같은 값)');
  const { resInputs } = await import('../src/ui/m3/results-panel.js'), mk = () => ({ value: '', placeholder: '', title: '' }), a = mk(), b = mk();
  resInputs(a, b, { cellS: 2, cellW: null }, { ds: 2, cell: 0.5 });
  say(a.value === '2' && b.value === '' && b.placeholder === '0.5' && /해상도 2×0\.5 mm/.test(a.title), `입력 칸: 값 = 지정값 · 빈칸 = 지금 쓰는 값 흐리게 (${a.value}/${b.value}/${b.placeholder})`);
  resInputs(a, b, { cellS: null, cellW: null }, null);
  say(a.value === '' && a.placeholder === '자동', '계산 전 = 자동');
  resInputs(a, b, { cellS: 2 }, { ds: 3, cell: 3 }, true);
  say(/Quick/.test(a.title) && /Final/.test(a.title), `Quick 이면 3 mm 고정 · Final 에서 적용 안내: ${a.title}`); }

// 해상도 = 화질 드롭다운 하나로(2026-11-26 사용자) — 저·중·고 + 직접 입력(고르면 길이×폭 칸이 보임). 프리셋을 고르면 직접 값은 지움
{ const { qualityPick, qualityOptsHtml } = await import('../src/ui/m3/results-panel.js'), rp = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8'), app = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  const say = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const a = qualityPick({ quality: 'mid', cellS: null, cellW: null }), b = qualityPick({ quality: 'low', cellS: 2, cellW: 1 }), c = qualityPick({ quality: 'low', cellS: null, cellW: 0.5 });
  say(a.value === 'mid' && !a.custom && /직접 입력/.test(a.label) && b.value === 'custom' && b.custom && b.label === '직접 2×1 mm' && c.custom && c.label === '직접 자동×0.5 mm', `드롭다운 값: ${a.value} / ${b.label} / ${c.label}`);
  const h = qualityOptsHtml();
  say(/value="low"/.test(h) && /value="high"/.test(h) && /value="custom"/.test(h), '드롭다운 = 저·중·고 + 직접 입력');
  const tools = (await import('../src/ui/m3/results-panel.js')).mapToolsHtml;
  say(/data-r="resbox" hidden/.test(tools()) && /data-big-resbox hidden/.test(tools(true)), '직접 입력 칸은 직접 입력을 고를 때만(작은 화면·큰 창 모두)');
  say(/onQuality: \(v\) => A\.store\.update\('observe', \(m\) => \{ m\.observe\.quality = v; m\.observe\.cellS = null; m\.observe\.cellW = null; \}\)/.test(app), '프리셋 고르면 직접 해상도 지움'); }

// 2D 단위(휘도 cd/m² · 100%) 고르기 = 큰 창(팝업)에만(2026-11-26 사용자) — 메인 2D 제목줄엔 없음, 기능은 그대로(기억값 공유)
{ const rp = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  const say = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const { mapToolsHtml } = await import('../src/ui/m3/results-panel.js');
  say(!mapToolsHtml().includes('data-big-unit') && mapToolsHtml(true).includes('<select data-big-unit') && rp.includes("querySelector('[data-big-unit]').onchange"), '광량 단위는 큰 창의 화질 메뉴에서 변경'); }
{ // 광 효율 뜻(2026-11-30 사용자: 효율이 무엇 기준인지 설명) — 툴팁에 기준(관측면 빛 ÷ LED 방출, 확산면 = 모든 각도)
  const { readFileSync } = await import('node:fs'), rp = readFileSync(new URL('../src/ui/m3/results-panel.js', import.meta.url), 'utf8');
  const t = rp.match(/data-u="eff"[^>]*title="([^"]*)"/)?.[1] ?? '';
  console.log(/LED 방출/.test(t) && /확산/.test(t) && /보는 각도/.test(t) ? 'PASS 광 효율 툴팁 = 기준 설명' : (process.exitCode = 1, `FAIL 광 효율 툴팁 없음/부족: ${t}`));
}
{ // 2026-11-30 사용자: '빛 계산 제외' → '광선 추적 제외'(기본 탭) · 부품 묶음 우클릭 메뉴
  const { treeCtxItems, treeNodes } = await import('../src/ui/m3/feature-tree.js');
  const { untraceHtml } = await import('../src/ui/mech3d-panel.js');
  const okP = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  okP(/광선 추적 제외/.test(untraceHtml({ material: {} })) && !/빛 계산/.test(untraceHtml({ material: {} })), '부품 스위치 = 광선 추적 제외');
  const M2 = { parts: [{ name: 'A', material: { kind: 'opaque' } }, { name: 'B', untrace: true, material: { kind: 'opaque' } }, { name: 'L', role: 'light', material: { kind: 'opaque' } }], groups: [], light: { kind: 'none' }, observe: defaultObserve() };
  const t0 = treeCtxItems(M2, { node: 'parts', multi: [], hidden: [] }, 'parts');
  okP(t0.some((x) => x.k === 'partsHide' && /모두 숨기기/.test(x.label)), '부품 묶음 = 모두 숨기기');
  okP(t0.some((x) => x.k === 'untrace' && x.on === false && x.ids.join() === '1' && /광선 추적/.test(x.label)), '부품 묶음 = 추적 제외 모두 해제(제외된 부품만)');
  okP(t0.some((x) => x.k === 'fold'), '부품 묶음 = 접기/펼치기');
  const t1 = treeCtxItems(M2, { node: 'parts', multi: [], hidden: [0] }, 'parts');
  okP(t1.some((x) => x.k === 'eye' && /모두 보기/.test(x.label)) && !t1.some((x) => x.k === 'partsHide'), '숨긴 부품 있으면 = 모두 보기');
  const t2 = treeCtxItems({ ...M2, parts: [M2.parts[0]] }, { node: 'parts', multi: [], hidden: [] }, 'parts');
  okP(!t2.some((x) => x.k === 'untrace'), '제외된 부품 없으면 해제 항목 없음');
  const { hideAllParts } = await import('../src/ui/m3/feature-tree.js');
  okP(hideAllParts(M2).hidden.join() === '0,1' && hideAllParts(M2).hidePcb === false, '모두 숨기기 = 광원 부품 빼고');
  const nb = treeNodes(M2, { node: null, line: null }).find((n) => n.id === 'part:1');
  okP(!/추적 제외/.test(nb.badge) && nb.strike === true, `트리 배지에 '추적 제외' 없음(취소선만, 2026-12-01 사용자): ${nb.badge}`);
}
{ // 2026-11-30 사용자: 3D 우클릭 = 이 부품에 맞춤 · 시점 바꾸기
  const { viewNavItems } = await import('../src/ui/m3/feature-tree.js');
  const okN = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const a = viewNavItems({ part: 1, names: ['A', 'B'], view: 'iso' }), ks = a.map((x) => x.k).join();
  okN(ks === 'fitAll,view:top,view:front,view:side,xray,lines' && a[0].sep, `부품 위 = 전체 맞춤 + 시점(부품에 맞춤 없음, 2026-12-02 사용자): ${ks}`);
  const b = viewNavItems({ part: null, view: 'top' }).map((x) => x.k).join();
  okN(b === 'fitAll,view:front,view:side,view:iso,xray,lines', `빈 곳 = 전체 맞춤 + 시점: ${b}`);
  okN(viewNavItems({ part: null, view: 'bottom' }).every((x) => x.k !== 'view:top'), '반대 시점(아래)도 평면으로 봄');
  const c = viewNavItems({ part: null, view: 'iso', xray: true, lines: false });
  okN(c.find((x) => x.k === 'xray')?.label === '투시 끄기' && c.find((x) => x.k === 'lines')?.label === '선 보기 켜기', '투시 · 선 보기 켜기/끄기');
  const { readFileSync } = await import('node:fs'), vw = readFileSync(new URL('../src/ui/mech3d-view.js', import.meta.url), 'utf8'), ft = readFileSync(new URL('../src/ui/m3/feature-tree.js', import.meta.url), 'utf8');
  okN(/function fitAll\(only/.test(vw) && /it\.sep \? ' class="sep"'/.test(ft), '맞춤 = 부품만 가능 · 메뉴 구분선');
}
{ // 2026-12-01 사용자: 3D 우클릭이 안 되는 경우 · 숨김 글자 색 차이
  const { viewNavItems } = await import('../src/ui/m3/feature-tree.js');
  const okQ = (c, m) => console.log(c ? `PASS ${m}` : (process.exitCode = 1, `FAIL ${m}`));
  const p = viewNavItems({ part: 1, names: ['A', 'B'], view: 'iso', pick: true }).map((x) => x.k).join();
  okQ(p === 'pickEnd,fitAll,view:top,view:front,view:side,xray,lines', `고르기 중 우클릭 = 고르기 취소 + 맞춤·시점(부품 메뉴 없음): ${p}`);
  const { readFileSync } = await import('node:fs'), rd = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const app = rd('../src/ui/m3/app.js'), vw = rd('../src/ui/mech3d-view.js'), css = rd('../styles.css');
  okQ(!/if \(st\.session\.pick\) return;/.test(app), '고르기 중에도 우클릭 메뉴가 뜸');
  okQ(/movedPast\(p, e, 8\)/.test(vw), '우클릭 손떨림 허용 8px');
  okQ(/\.m3-node\.hid \.m3-lbl[^{]*\{[^}]*opacity/.test(css), '숨긴 부품 글자 = 흐리게');
}

{
  const { strict: assert } = await import('node:assert');
  const { bulkIds, bulkPlan } = await import('../src/ui/m3/bulk-properties.js');
  const p = { material: { kind: 'opaque' }, finish: { kind: 'specular', R: 0.7 }, faceFinish: { 2: { kind: 'black', R: 0.05 } } };
  const M = { parts: [p, p, { ...p, role: 'light' }], groups: [{ id: 'g', parts: [0, 1, 2, 1, 99] }] };
  assert.deepEqual(bulkIds(M, { node: 'group:g' }), [0, 1]);
  assert.deepEqual(bulkIds(M, { node: 'part:1', multi: ['part:0', 'part:1'] }), [0, 1]);
  assert.deepEqual(bulkIds(M, { node: 'group:_light' }), []);
  const r = bulkPlan([p,p], { percent: 100 });
  assert.equal(r.clamped, 2);
  assert.equal(r.next[0].finish.R, 0.99);
  assert.equal(p.finish.R, 0.7);
  assert.equal(r.next[1].material, p.material);
  assert.deepEqual(r.next[1].faceFinish, p.faceFinish);
  assert.ok(bulkPlan([p, { ...p, finish: { kind: 'gloss' } }], { percent: 60 }).error);
  assert.ok(bulkPlan([p], { percent: -1 }).error);
  assert.equal(bulkPlan([p], { finish: 'black', percent: 0 }).next[0].finish.R, 0);
  console.log('PASS 그룹 및 다중 선택, 표면 보존과 반사율 상한 검사');
}
{ // 3D 그리기 합치기(2026-12-22 사용자: 큰 도면 부품 클릭 지연) — render() 는 다음 프레임에 한 번만(클릭 한 번에 5~6번 그리던 것), 회전 중(controls change)은 바로 그림
  const { readFileSync } = await import('node:fs'), vw = readFileSync(new URL('../src/ui/mech3d-view.js', import.meta.url), 'utf8');
  const okR = /const render = \(\) => \{ if \(!rq\) rq = requestAnimationFrame\(/.test(vw) && /controls\.addEventListener\('change', \(\) => \{[^\n]*fitDepth\(\); renderNow\(\); \}\)/.test(vw) && /cancelAnimationFrame\(rq\)/.test(vw);
  console.log(okR ? 'PASS 3D 그리기 = 프레임당 한 번(회전은 바로)' : (process.exitCode = 1, 'FAIL 3D 그리기 = 프레임당 한 번(회전은 바로)')); }
{ // 클릭은 '움직임' 이 아님(2026-12-22 사용자: 부품 클릭이 한 박자 늦음) — 누르기만 해서는 저해상도·대체 메쉬로 바꾸지 않고, 카메라가 실제로 움직일 때만. 떼면 0.3초 기다림도 움직였을 때만
  const { readFileSync } = await import('node:fs'), vw = readFileSync(new URL('../src/ui/mech3d-view.js', import.meta.url), 'utf8');
  const st = vw.match(/controls\.addEventListener\('start', [^\n]*/)?.[0] ?? '', en = vw.match(/controls\.addEventListener\('end', [^\n]*/)?.[0] ?? '';
  const okC = st && !/wake\(|interact\(true\)|setLowRes/.test(st) && /if \(dragging && !moved\) \{ moved = true; wake\(Infinity\); interact\(true\); \}/.test(vw) && /if \(moved\) \{ wake\(300\); interact\(false\); \}/.test(en);
  console.log(okC ? 'PASS 클릭 = 저해상도 전환 없음(움직일 때만)' : (process.exitCode = 1, `FAIL 클릭 = 저해상도 전환 없음(움직일 때만) | ${st.slice(0, 90)} | ${en.slice(0, 90)}`)); }
