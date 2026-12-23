// 하단 안내(2026-12-15 사용자) — 지금 무엇을 하는 중인지 · 다음에 무엇을 하면 되는지. 판단(guideOf)은 순수, 그리기(renderGuide)는 값이 바뀔 때만
import { judgeStats } from '../../engine/mech3d/tally.js';
import { stepState } from './command-bar.js';
import { fmtProg, bothUniformitiesMet } from './progressive.js';

const LABEL = { led: '광원(LED) 지정', obs: '관측면 지정', tgt: '목표 설정', run: '다시 계산', resume: '이어서 계산', final: 'Final 계산', opt: '기구 최적화 열기', flux: '광속 입력' };
// d = { M, S(세션), calc(스냅숏), ad: { running, paused, result, undo }, flux(광속 입력됨), checksBad } → { now, next, act?(단추), cls: 'run'|'ok'|'near'|'bad'|'todo' }
export function guideOf({ M, S, calc = {}, ad = {}, flux = true, checksBad = false }) {
  const r = (cls, now, next, act = null) => ({ cls, now, next, act });
  if (!M.parts?.length) return r('todo', '도면 없음', '파일 › 가져오기 › 기구 STEP 으로 도면 추가');
  if (ad.running) {
    const p = `기구 최적화 ${fmtProg((ad.running.frac ?? 0) * 100)}%`;
    return ad.paused ? r('todo', '기구 최적화 멈춤', '최적화 창에서 이어서 실행', 'opt') : { ...r('run', `${p}${ad.running.text ? ` — ${ad.running.text}` : ''}`, '기다리면 결과가 나옴'), task: 'opt' };
  }
  if (['led', 'ledx', 'mled'].includes(S.pick)) return r('todo', 'LED 지정 중', '3D 에서 LED 를 클릭');
  if (S.pick === 'obs' && stepState(M).obs) return r('todo', '관측면 선택됨', '다른 면을 추가하거나 Esc로 선택 완료');
  if (S.pick === 'obs') return r('todo', '관측면 지정 중', '3D 에서 빛을 볼 면을 클릭');
  const st = stepState(M), cs = calc?.state ?? 'idle';
  if (S.ledLoading) return r('run', 'LED 도면 불러오는 중', '잠시 기다림');
  if (!st.led) return r('todo', '도면 준비됨', 'LED 를 지정', 'led');
  if (!st.obs) return r('todo', 'LED 지정됨', '빛을 볼 면(관측면)을 지정', 'obs');
  if (!S.line) return S.lineErr ? r('bad', S.lineErr, '관측면을 다시 지정', 'obs') : r('run', '관측면 모양 인식 중', '잠시 기다림');
  if (!st.tgOk) return r('todo', '관측면 지정됨', '길이·폭 균일도 목표를 입력', 'tgt');
  if (cs === 'error') return r('bad', '광분포 계산 실패', '설계를 확인한 뒤 다시 계산', 'run');
  if (cs === 'paused') return r('todo', '광분포 계산 멈춤', calc.stopped ? '다시 계산하면 결과가 나옴' : '이어서 계산하면 결과가 나옴', calc.stopped ? 'run' : 'resume');
  if (cs !== 'done') return r('run', `광분포 계산 중${Number.isFinite(calc?.progress) ? ` ${fmtProg(calc.progress)}%` : ''}`, '기다리면 목표 통과 여부가 나옴');
  const J = calc.stats && !calc.stats.empty ? judgeStats(calc.stats, M.observe).all : '', O = M.observe, s = calc.stats;
  // 두 값 모두 목표 이상이면 불필요한 재최적화를 권하지 않음
  const thin = J === 'near' && s.Ulen + 1e-9 >= O.targetLen && (s.Uwid == null || !Number.isFinite(O.targetWid) || s.Uwid + 1e-9 >= O.targetWid), met = J === 'ok' || thin;
  const res = met && ad.result && (ad.result.unchanged || !ad.result.feasible) ? null : ad.result;   // 지금 설계가 이미 통과면 미달인 결과를 적용하라고 하지 않음
  if (res) {
    if (res.unchanged) return r('near', '최적화 끝 — 더 나은 안 없음', '다른 항목도 체크해 다시 실행', 'opt');
    if (res.clash > 0) return r('bad', '최적화 끝 — 적용 불가(LED 자리 문제)', '지난 후보에서 다른 안을 고르기', 'opt');
    if (res.targets?.judge?.all === 'near') return r('near', '최적화 끝 — 후보가 목표 근처', res.fineGrid ? '고화질에서도 판정 보류 · 다른 설계 인자 검토' : '변경점을 확인하고 적용 후 고화질로 재확인', 'opt');
    return res.feasible ? r('ok', '최적화 끝 — 목표를 통과하는 안을 찾음', '결과를 확인하고 적용', 'opt') : r('near', '최적화 끝 — 목표에 가장 가까운 안을 찾음', '적용한 뒤 이어서 최적화', 'opt');
  }
  if (J === 'preview') return r('near', 'Quick 결과(대략 계산, 판정 안 함)', 'Final 계산으로 목표 통과 여부 확인', 'final');
  if (!J) return r('bad', '판정할 값이 없음', '관측면이 너무 좁은지 확인하고 다시 지정', 'obs');
  if (s.relNoise > 0.05) return r('near', '노이즈 큼 — 판정 보류', '다시 계산해 균일도 확인', 'run');
  if (met) {
    const lum = calc.photometry?.lum, tL = O.targetLum;   // 균일도만 통과하고 휘도 목표에 못 미치면 저장을 권하지 않음(2026-12-16 검토)
    const uniformity = thin ? '균일도 목표 근처' : '균일도 통과';
    if (flux && tL > 0 && Number.isFinite(lum) && lum < tL) return r('near', `${ad.undo ? '적용 후 ' : ''}${uniformity} · 밝기 목표 미달(${Math.round(lum)} / ${Math.round(tL)} cd/m²)`, 'LED 광속·개수를 늘리거나 Milky 를 낮춤', 'flux');
    const now = `${ad.undo ? '적용 후 ' : ''}${thin ? '균일도 목표 근처 — 수치는 목표 이상' : '균일도 목표 통과'}`;
    if (checksBad) return r('near', now, '오른쪽 점검 경고를 눌러 위치 확인');
    if (thin && O.quality === 'high') return r('near', now, '고화질에서도 판정 보류 · 목표 여유를 늘려 재검토', 'opt');
    if (thin) return r(bothUniformitiesMet(s, O, cs) ? 'ok' : 'near', now, '고화질로 재확인 후 저장');
    return flux || !O.targetLumOn ? r('ok', now, '파일로 저장') : r('ok', now, 'LED 광속을 입력하면 밝기도 확인 가능', 'flux');
  }
  const word = J === 'near' ? '목표 근처' : '목표 미달';
  return ad.undo ? r(J === 'near' ? 'near' : 'bad', `적용 후에도 ${word}`, '다른 항목으로 이어서 최적화', 'opt') : r(J === 'near' ? 'near' : 'bad', word, '기구 최적화로 개선', 'opt');
}
const HANDLER = new WeakMap();
export function renderGuide(el, g, onAct) {
  if (!el) return;
  if (!HANDLER.has(el)) {
    el.innerHTML = '<i class="gd-dot" aria-hidden="true"></i><span class="gd-now"><em>지금</em> <b></b></span><span class="gd-next"><em>다음</em> <b></b></span><button type="button" hidden></button>';
    el.querySelector('button').addEventListener('click', (e) => HANDLER.get(el)?.(e.currentTarget.dataset.act));
  }
  HANDLER.set(el, onAct);
  const set = (n, v) => { if (n.textContent !== v) { n.textContent = v; n.parentElement.title = n.parentElement.textContent; } };
  if (el.dataset.st !== g.cls) el.dataset.st = g.cls;
  if (el.dataset.task !== (g.task ?? '')) el.dataset.task = g.task ?? '';
  set(el.querySelector('.gd-now b'), g.now); set(el.querySelector('.gd-next b'), g.next);
  const b = el.querySelector('button'), hid = !g.act;
  if (b.hidden !== hid) b.hidden = hid;
  if (g.act && b.dataset.act !== g.act) { b.dataset.act = g.act; b.textContent = LABEL[g.act]; }
}
