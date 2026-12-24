import { judgeStats, fmtJudge } from '../../engine/mech3d/tally.js';
import { fmtProg } from './progressive.js';
import { defaultObserve } from '../../engine/mech3d/defs.js';
import { matchingParts } from './feature-tree.js';
const TG0 = defaultObserve();   // 기본 목표 그대로인지 알려 줌(2026-12-16 검토)
// 명령 막대 — ① LED 지정 ② 관측면 지정 ③ 목표 설정(사용 순서). 나머지는 상단 메뉴
// h = { onLed(), onObs(), onTarget() }
// 사용 순서대로 ① LED 지정 → ② 관측면 지정 → ③ 목표 설정(2026-10-27). 끝난 단계는 ✓. 계산 제어는 오른쪽 위 '광분포 시뮬레이션' 카드로 옮김
export function stepState(M) {
  const L = M.light, led = L.kind === 'step' ? (L.step?.emitters?.length ?? 0) > 0 : L.kind === 'manual';
  const O = M.observe, tgOk = O.targetLen > 0 && O.targetWid > 0;   // 목표 둘 다 입력됨 = ✓
  return { led, obs: (O.faces?.length ?? 0) > 0, tgOk, tgt: `${Math.round(O.targetLen * 100)}% / ${Math.round(O.targetWid * 100)}%${O.targetLen === TG0.targetLen && O.targetWid === TG0.targetWid ? ' (기본값)' : ''}` };
}
// ② 관측면 지정 단추(순수, 2026-11-12 사용자 결정) — 면이 없으면 바로 3D 클릭 대기. 이미 지정돼 있으면 관측면 메뉴만 열고
// 면 바꾸기는 메뉴의 [면 다시 지정] 으로(사용 중 실수로 면이 바뀌지 않게). 클릭 대기 중에 누르면 끝내기
export function obsCmd(S, nFaces) {
  return { node: 'obs', pick: S.pick === 'obs' ? null : nFaces > 0 ? null : 'obs' };
}
// 강조할 단계 버튼(순수, 2026-12-19) — ②·③ 은 같은 속성 창(node 'obs')을 쓰므로 마지막에 누른 쪽(last)으로 가름. 예전엔 ② 를 눌러도 ③ 이 켜졌음
export function stepOn(S, last) {
  if (S.pick === 'led' || S.pick === 'ledx' || S.pick === 'mled') return 'led';
  if (S.pick === 'obs') return 'obs';
  if (S.node === 'obs') return last === 'tgt' ? 'tgt' : 'obs';
  return S.node === 'light' || S.node === 'leds' ? 'led' : null;
}
// 흐름 4·5단계 상태(순수, 2026-10-29) — 4 광분포 시뮬레이션(지금 설계의 빛 분포·균일도) → 5 기구 최적화(후보를 찾아 적용 → 4 가 다시 검증)
// calc = 점진 계산 스냅숏, stats = 그 결과, ad = { running, result } (기구 최적화). 반환 { sim:{ text, cls, done }, opt:{ text, cls, done } }
export function flowState(calc, stats, M, ad = {}) {
  const O = M.observe, st = calc?.state ?? 'idle', rn = calc?.stats?.relNoise ?? stats?.relNoise, tn = calc?.targetNoise ?? O.targetNoise ?? 0.01;
  const has = !!stats && !stats.empty, pc = fmtJudge;   // 판정 값은 어디서나 내림(결과 창·목표 표와 같게, 2026-11-07)
  const J = has ? judgeStats(stats, O).all : '', pass = J === 'ok';
  const res = has ? `${pc(stats.Ulen, O.targetLen)} / ${pc(stats.Uwid, O.targetWid)}` : '';
  const running = st === 'running' || st === 'pending' || st === 'starting', done = st === 'done';
  const sim = running ? { text: `계산 중 ${fmtProg(calc?.progress ?? (Number.isFinite(rn) && rn > 0 ? Math.min(1, (tn / rn) ** 2) * 100 : 0))}%${res ? ` · ${res}` : ''}`, cls: 'run', done: false }
    : st === 'paused' ? { text: `${calc?.stopped ? '중지됨' : '일시정지'}${res ? ` · ${res}` : ''}`, cls: '', done: false }
    : done && J === 'preview' ? { text: `Quick · ${res}`, cls: '', done: false }   // 광효율 1% 미만 자동 미리보기 = 판정 안 함(2026-11-18)
    : done && has ? { text: `${res} ${pass ? '목표 통과' : J === 'near' ? '목표 근처' : '목표 미달'}`, cls: pass ? 'ok' : J === 'near' ? 'near' : 'bad', done: true }
    : { text: '–', cls: '', done: false };
  sim.chip = res ? sim.text.replace(running ? ` · ${res}` : st === 'paused' ? ` · ${res}` : J === 'preview' ? ` · ${res}` : `${res} `, '') : sim.text;   // 상단 칩 = 숫자 없이(옆 결과 칸에 늘 보임, 2026-11-23 사용자)
  const opt = ad.running ? { text: Number.isFinite(ad.frac) ? `진행 중 ${fmtProg(ad.frac * 100)}%` : '진행 중', cls: 'run', done: false }   // 진행률 %(2026-11-22 사용자 — 창의 진행률과 같은 값)
    : ad.result ? { text: '결과 확인 · 적용', cls: 'run', done: false }
    : J === 'preview' ? { text: 'Final 계산 뒤', cls: '', done: false }
    : !sim.done ? { text: '시뮬레이션 뒤', cls: '', done: false }
    : ad.applied ? (pass ? { text: '적용됨 · 목표 통과', cls: 'ok', done: true } : { text: `적용됨 · ${J === 'near' ? '목표 근처' : '목표 미달'}`, cls: J === 'near' ? 'near' : 'need', done: false })   // 적용한 뒤(2026-11-12)
    : pass ? { text: '불필요(목표 통과)', cls: 'ok', done: true }
    : J === 'near' ? { text: '선택 — 목표 근처', cls: 'near', done: false }
    : { text: '필요 — 목표 미달', cls: 'need', done: false };
  opt.chip = opt.text.replace(/ — 목표 (미달|근처)$/, '').replace(/^불필요\(목표 통과\)$/, '불필요');   // 상단 칩 = 짧게(④ 가 판정을 보여 줌, 2026-11-23) · 전체 글은 툴팁
  return { sim, opt };
}
// 소재 빠진 부품 수 — 미지정(불투명으로 계산) + 확인 필요(가정값). ④ 칸 주황 표시용(2026-12-21 사용자)
export function matMissing(M) {
  const unset = M?.parts ? matchingParts(M, null, 'unset').length : 0, auto = M?.parts ? matchingParts(M, null, 'auto').length : 0;
  return { n: unset + auto, unset, auto, tab: unset ? 'unset' : 'auto' };
}
export function mountCommandBar(el, h) {
  let lastStats = null, lastFlow = null;
  el.innerHTML = `<span class="m3-sec" title="1 → 5 순서대로 진행">진행 단계</span><button type="button" class="m3-step" data-c="led" aria-pressed="false" title="LED 자동 지정 — 틀리면 3D 에서 LED 를 클릭"><i>1</i> 광원(LED) 지정</button><span class="m3-arrow">›</span>
    <button type="button" class="m3-step" data-c="obs" aria-pressed="false" title="사람이 보는 면 — 여기서 균일도를 잼. 3D 에서 면 클릭"><i>2</i> 관측면 지정</button><span class="m3-arrow">›</span>
    <button type="button" class="m3-step" data-c="tgt" aria-pressed="false"><i>3</i> 목표 설정 <span class="mut" data-tgt></span></button><span class="m3-arrow">›</span>
    <button type="button" class="m3-step m3-flow" data-c="sim" title="결과 창 크게 보기 — 설계를 바꾸면 자동 계산"><i>4</i> 광분포 시뮬레이션 <span data-flow="sim"></span><span class="m3-matw" data-matw hidden></span><span class="m3-winic" aria-hidden="true">⧉</span></button><span class="m3-arrow">›</span>
    <button type="button" class="m3-step m3-flow" data-c="opt" title="목표 미달이면 LED 위치·Milky·형상을 자동 개선"><i>5</i> 기구 최적화 <span data-flow="opt"></span><span class="m3-winic" aria-hidden="true">⧉</span></button>`;
  const b = (k) => el.querySelector(`[data-c="${k}"]`);
  b('led').onclick = () => h.onLed();
  let last = null;   // ②·③ 중 마지막에 누른 것 — 다른 곳을 고르면 지움
  b('obs').onclick = () => { last = 'obs'; h.onObs(); };
  b('tgt').onclick = () => { last = 'tgt'; h.onTarget(); toggle(b('obs'), false); toggle(b('tgt'), true); };   // 이미 같은 창이면 다시 그리지 않을 수 있어 바로 켬
  b('sim').onclick = () => h.onSim?.();
  el.querySelector('[data-matw]').onclick = (e) => { e.stopPropagation(); h.onMaterials?.(e.currentTarget.dataset.tab); };   // 표시만 누르면 소재 목록(④ 창은 안 엶)
  b('opt').onclick = () => h.onOpt?.();
  const toggle = (n, on) => {
    if (n.classList.contains('on') !== on) n.classList.toggle('on', on);
    const v = on ? 'true' : 'false';
    if (n.getAttribute('aria-pressed') !== v) n.setAttribute('aria-pressed', v);
  };
  return {
    flow: () => lastFlow,
    // S = 세션, M = 설계(단계 완료 표시), stats = 지금 계산 결과(없으면 마지막 값 유지)
    update(S, M, stats) {
      if (stats !== undefined) lastStats = stats;
      if (S.node !== 'obs') last = null;
      const on = stepOn(S, last);
      for (const k of ['led', 'obs', 'tgt']) toggle(b(k), on === k);
      if (!M) return;
      const st = stepState(M);
      [['led', st.led, '1'], ['obs', st.obs, '2'], ['tgt', st.tgOk, '3']].forEach(([k, d, n]) => { const x = b(k); x.classList.toggle('done', d); const i = x.querySelector('i'); if (i.textContent !== n) i.textContent = n; });   // 끝나도 번호 그대로(초록 + 작은 ✓ = CSS, 2026-12-21 사용자)
      { const w = el.querySelector('[data-matw]'), m = matMissing(M), tx = m.n ? `소재 ${m.n}` : '';
        if (w.hidden !== !m.n) w.hidden = !m.n; if (w.textContent !== tx) w.textContent = tx; w.dataset.tab = m.tab;
        const tip = m.n ? `소재를 정하지 않은 부품 ${m.n}개(미지정 ${m.unset} · 확인 필요 ${m.auto}) — 결과가 실제와 다를 수 있음. 누르면 목록 열기` : ''; if (w.title !== tip) w.title = tip; }
      const t = el.querySelector('[data-tgt]'); if (t.textContent !== st.tgt) { const m = st.tgt.replace(/ \(기본값\)$/, ''); t.textContent = m; if (m !== st.tgt) { const d = document.createElement('small'); d.dataset.dflt = ''; d.textContent = ' (기본값)'; t.append(d); } }   // '(기본값)' 은 따로 — 좁은 화면에서 숨김(2026-12-24 기구 검토 5) { const tt = `목표 균일도(길이 / 폭) — ${st.tgt}`, bt = b('tgt'); if (bt.title !== tt) bt.title = tt; }
      // 4 광분포 시뮬레이션 · 5 기구 최적화 — 상태 문구(색 = 통과/미달/필요)와 끝난 단계 ✓
      const f = flowState(S.calc, lastStats, M, h.adFlow?.() ?? {});
      lastFlow = f;
      for (const [k, n] of [['sim', '4'], ['opt', '5']]) {
        const x = b(k), s = el.querySelector(`[data-flow="${k}"]`), c = `m3-fs ${f[k].cls}`, i = x.querySelector('i');
        const tx = f[k].chip ?? f[k].text; if (k === 'opt') s.dataset.short = tx.replace('적용됨 · ', ''); if (s.textContent !== tx) s.textContent = tx; if (s.title !== f[k].text) s.title = f[k].text;
        if (s.className !== c) s.className = c;
        x.classList.toggle('done', f[k].done); x.classList.toggle('need', f[k].cls === 'need');
        if (i.textContent !== n) i.textContent = n;
      }
    },
  };
}
