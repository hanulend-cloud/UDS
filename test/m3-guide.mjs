// 하단 안내(2026-12-15 사용자) — 지금 하는 일 · 다음 할 일: node test/m3-guide.mjs
import { guideOf } from '../src/ui/m3/guide.js';
import { ok, done } from './mech3d-util.mjs';
import { readFileSync } from 'node:fs';

const M = (o = {}) => ({ parts: [{}], light: { kind: 'step', step: { emitters: [{}] }, spec: { fluxLm: 5 } }, observe: { faces: [{}], targetLen: 0.8, targetWid: 0.8 }, ...o });
const S = (o = {}) => ({ line: {}, ...o }), calc = (state, len, wid, o = {}) => ({ state, progress: 42, stats: len == null ? null : { Ulen: len, Uwid: wid, relNoise: 0.01 }, ...o });
const g = (o = {}) => guideOf({ M: M(), S: S(), calc: calc('done', 0.9, 0.9), ad: {}, flux: true, checksBad: false, ...o }), is = (x, now, next, act) => x.now.includes(now) && x.next.includes(next) && (x.act ?? null) === act;
const t = (x, now, next, act, m) => ok(is(x, now, next, act), `${m}: 지금 ${x.now} › 다음 ${x.next} [${x.act ?? ''}]`);
t(g({ M: M({ parts: [] }) }), '도면 없음', '가져오기', null, '처음');
t(g({ M: M({ light: { kind: 'none' } }) }), '도면 준비됨', 'LED', 'led', 'LED 전');
t(g({ S: S({ ledLoading: true }), M: M({ light: { kind: 'step', step: null } }) }), '불러오는 중', '기다', null, 'LED 읽는 중');
t(g({ S: S({ pick: 'led' }) }), 'LED 지정 중', '클릭', null, 'LED 고르는 중');
t(g({ M: M({ observe: { faces: [], targetLen: 0.8, targetWid: 0.8 } }), S: S({ line: null }) }), 'LED 지정됨', '관측면', 'obs', '관측면 전');
t(g({ S: S({ pick: 'obs' }) }), '관측면 선택됨', 'Esc', null, '관측면 선택 후 추가 선택 안내');
t(g({ calc: calc('done', 0.5, 0.9), ad: { result: { feasible: true, targets: { judge: { all: 'near' } } } } }), '후보가 목표 근처', '고화질', 'opt', '오차 범위 안 후보');
t(g({ M: M({ observe: { faces: [] } }), S: S({ pick: 'obs' }) }), '관측면 지정 중', '클릭', null, '관측면 고르는 중');
t(g({ S: S({ line: null, lineErr: '라인을 찾지 못함' }) }), '라인을 찾지 못함', '다시 지정', 'obs', '라인 실패');
t(g({ M: M({ observe: { faces: [{}], targetLen: 0, targetWid: 0.8 } }) }), '관측면 지정됨', '목표', 'tgt', '목표 전');
t(g({ calc: calc('running', 0.5, 0.6) }), '광분포 계산 중 42.0%', '기다', null, '계산 중');
t(g({ calc: calc('paused', 0.5, 0.6) }), '멈춤', '이어서', 'resume', '일시정지');
t(g({ calc: calc('error', null, null, { error: 'x' }) }), '계산 실패', '다시 계산', 'run', '실패');
t(g({ calc: calc('done', 0.5, 0.9) }), '목표 미달', '기구 최적화', 'opt', '미달');
t(g(), '목표 통과', '저장', null, '통과');
t(g({ flux: false, M: M({ observe: { faces: [{}], targetLen: 0.8, targetWid: 0.8, targetLumOn: true } }) }), '목표 통과', '광속', 'flux', '통과·광속 미입력(밝기도 확인 켬)');
t(g({ flux: false }), '목표 통과', '저장', null, '통과·밝기 확인 끔 = 광속을 권하지 않음(2026-12-20)');
t(g({ checksBad: true }), '목표 통과', '점검', null, '통과·점검 경고');
t(g({ ad: { running: { frac: 0.62, text: '확산도 후보 비교' } } }), '기구 최적화 62.0% — 확산도 후보 비교', '기다', null, '최적화 중');
t(g({ ad: { running: { frac: 0.62 }, paused: true } }), '기구 최적화 멈춤', '이어서', 'opt', '최적화 멈춤');
t(g({ calc: calc('done', 0.5, 0.9), ad: { result: { feasible: true } } }), '목표를 통과하는 안', '적용', 'opt', '결과 통과');
t(g({ calc: calc('done', 0.5, 0.9), ad: { result: { feasible: false } } }), '가장 가까운 안', '적용', 'opt', '결과 미달');
t(g({ calc: calc('done', 0.5, 0.9), ad: { result: { feasible: true, clash: 2 } } }), '적용 불가', '지난 후보', 'opt', '결과 겹침');
t(g({ calc: calc('done', 0.5, 0.9), ad: { result: { unchanged: true } } }), '더 나은 안 없음', '다른 항목', 'opt', '현재안 유지');
t(g({ calc: calc('done', 0.5, 0.9), ad: { undo: {} } }), '적용 후에도 목표 미달', '이어서', 'opt', '적용 뒤 미달');
t(g({ calc: calc('done', 0.5, 0.9, { preview: true, stats: { Ulen: 0.5, Uwid: 0.9, relNoise: 0.01, preview: true } }) }), 'Quick', 'Final 계산', 'final', 'Quick');
// 2026-12-15 사용자: 길이 88.2% · 폭 81.4% 로 목표 80% 를 넘었는데 '최적화 적용' 을 안내했음 — 두 값이 목표 이상이면 오차 범위 안이어도 통과로
const near = calc('done', 0.882, 0.814, { stats: { Ulen: 0.882, Uwid: 0.814, relNoise: 0.01, seLen: 0.01, seWid: 0.01 } });
t(g({ calc: near }), '목표 근처 — 수치는 목표 이상', '고화질', null, '두 값이 목표 이상(오차 범위 안)');
t(g({ calc: near, ad: { undo: {} } }), '적용 후 균일도 목표 근처', '고화질', null, '적용 뒤 두 값이 목표 이상');
t(g({ calc: near, ad: { result: { feasible: false } } }), '목표 근처', '고화질', null, '지금 설계가 이미 통과 — 미달 결과를 적용하라고 안내하지 않음');
t(g({ calc: near, ad: { result: { feasible: true, unchanged: true } } }), '목표 근처', '고화질', null, '통과한 현재안 유지');
t(g({ calc: calc('done', 0.882, 0.794, { stats: { Ulen: 0.882, Uwid: 0.794, relNoise: 0.01, seLen: 0.01, seWid: 0.01 } }) }), '목표 근처', '기구 최적화', 'opt', '한 값이 목표 아래 = 근처 그대로');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), app = readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
ok(/class="m3-foot"><div id="m3-guide"[^>]*aria-live="off"/.test(html) && /renderGuide\(\)/.test(app), '하단 맨 왼쪽 자리 · 앱 연결');
ok(/st\.lastResult = r; st\.result = null;[^\n]*적용할 변경이 없음/.test(app), '지금 설계와 같은 후보를 적용하면 적용 대기 결과를 남기지 않음');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
ok(/\.m3-guide\[data-st="run"\] \.gd-dot\s*\{[^}]*animation:\s*gd-blink\b[^}]*infinite/.test(css) &&
  !/\.gd-dot\s*\{[^}]*animation:\s*none/.test(css), '동작 줄이기 설정과 관계없이 진행 중 램프 점멸');
const above = { ...near, stats: {...near.stats,win:[0,10]} };
ok(g({calc:above}).cls==='ok' && g({calc:above,checksBad:true}).cls==='near', '목표 이상은 상단과 같은 파랑 · 별도 점검 경고는 주황 유지');
ok(g({calc:calc('done',.72,.94)}).cls==='bad' && g({calc:calc('running')}).cls==='run', '미달과 계산 중 램프 구분');
ok(g({ad:{running:{frac:.4}}}).task==='opt' && !g({ad:{running:{},paused:true}}).task &&
  !g({ad:{result:{feasible:true}}}).task, '최적화 실행 중에만 상단 진행 표시');
ok(['run','ok','bad','check'].every(key=>css.includes('border-color: var(--uniform-'+key+')') && css.includes('--gd: var(--uniform-'+key+')')), '상단과 하단의 상태 색상 공유');
ok(!/m3-sum-u[^{]*\{[^}]*background: var\(--uniform-(run|ok|bad|check)\)/.test(css) && ['run','ok','bad','check'].every(key=>css.includes('--u-bg: var(--uniform-'+key+'-bg)')), '균일도 칸 바탕 = 순수 판정 색, 글씨 흰색(2026-12-21 사용자)');
done();
