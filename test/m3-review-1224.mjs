// 2026-12-24 기구설계자 검토 1~8 수정: node test/m3-review-1224.mjs
import { coarseHint } from '../src/ui/m3/results-panel.js';
import { ok, done } from './mech3d-util.mjs';

{ // 1) 결과 요약 칸에 계산 화질 표시 — 저·중화질 값은 고화질에서 달라질 수 있음(판정·숫자는 그대로)
  const st = { Ulen: 0.738, Uwid: 0.709, relNoise: 0.02 };
  const lo = coarseHint(st, { ds: 1.5, cell: 1.5 }), mid = coarseHint(st, { ds: 1, cell: 1 });
  ok(lo?.text === '저화질' && /1\.5 mm/.test(lo.tip) && /고화질/.test(lo.tip), `저화질 표시 ${lo?.text}`);
  ok(mid?.text === '중화질', '중화질 표시');
  ok(coarseHint(st, { ds: 0.5, cell: 0.5 }) === null, '고화질 = 표시 없음');
  ok(coarseHint({ ...st, preview: true }, { ds: 1.5, cell: 1.5 }) === null, 'Quick = 표시 없음');
  ok(coarseHint({}, { ds: 1.5, cell: 1.5 }) === null, '값 없음 = 표시 없음');
}
{ // 1) 최적화 결과 이전·이후 칸 — 계산 기준을 밝힘(이전·이후 모두 고화질 · 2026-12-25 고침)
  const { resultViewHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const r = { feasible: true, fineGrid: true, cur: { Ulen: 0.66, Uwid: 0.594, milky: 3 }, best: { Ulen: 0.931, Uwid: 0.806, milky: 3.75 }, targets: { len: 0.8, wid: 0.8 } };
  const h = resultViewHtml(r);
  ok(/최적화 시작 시점 · 고화질/.test(h) && /저·중화질 화면 값보다/.test(h), '이전 = 고화질로 다시 계산(툴팁에 화면 값과의 차이 설명)');
  ok(/정밀 검증 · 고화질/.test(h), '이후 = 정밀 검증 · 고화질');
  ok(!/시작 시점 · 고화질/.test(resultViewHtml({ ...r, fineGrid: false })), '정밀 검증을 안 했으면 기준이 같아 표시 없음');
}
{ // 2) 최종 검증의 재계산이 여러 번이어도 진행률이 멈추지 않음 · 남은 시간은 검증 단계에서 안 보임(재계산 횟수를 미리 알 수 없음)
  const { verifyCreep } = await import('../src/ui/m3/opt-dash.js');
  const vc = verifyCreep(); let last = 0, mono = true;
  for (let run = 1; run <= 17; run++) for (const f of [0, 0.3, 0.7, 0.99]) { const v = vc(0.5, f, run); if (v < last - 1e-12) mono = false; last = v; }
  ok(mono && last > 0.95 && last < 1, `재계산 17회 — 계속 오르고 100% 전에서 멈춤 (${(last * 100).toFixed(1)}%)`);
  const v1 = verifyCreep(); v1(0.5, 0.9, 1); const a = v1(0.5, 0, 2), b = v1(0.5, 0.5, 2);
  ok(b > a && a >= 0.5, '새 재계산이 시작돼도 뒤로 가지 않고 그 안에서 오름');
  const { VERIFY_SCALE } = await import('../src/ui/m3/opt-dash.js');
  ok(verifyCreep()(0.8, 0, 1) >= VERIFY_SCALE * 0.8 && VERIFY_SCALE < 1, '엔진 단계 값은 눌러 담아 뒤 재계산 자리를 남김');
  const v2 = verifyCreep(); v2(0.9, 0.99, 1); let top = 0; for (let run = 2; run <= 4; run++) top = v2(0.9, 0.99, run);
  ok(top < 0.98, `엔진이 90% 를 알려도 재계산 3번 뒤 아직 여유(${(top * 100).toFixed(1)}%)`);
  const app = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  ok(/stage === 'verify' \? '' : etaText\(/.test(app) && /stage === 'verify' \? VERIFY_SCALE \* frac : frac/.test(app), '검증 단계: 남은 시간 표시 안 함 · 엔진 값 눌러 담음');
}
{ // 3) 검증 중 문구 — 판정이 끝나기 전 '목표 미달'·'겨우 통과'가 번갈아 보이지 않게(판정 전 표현, 하는 일은 그대로)
  const { verifyText } = await import('../src/ui/m3/opt-dash.js');
  ok(verifyText('목표 미달 — Milky 3.75 로 올려 정밀 재확인(몇 분 걸림)') === '판정 전 재확인 · Milky 3.75 로 올려 정밀 재확인(몇 분 걸림)', 'Milky 재확인');
  ok(verifyText('겨우 통과 — 판정 오차 ±1.0%p 까지 다시 계산(최대 3분)') === '판정 전 재확인 · 판정 오차 ±1.0%p 까지 다시 계산(최대 3분)', '겨우 통과');
  ok(verifyText('목표 미달 · LED 54개 정밀 재검증') === '판정 전 재확인 · LED 54개 정밀 재검증', '· 구분도');
  ok(['목표 근처 — 노이즈', '목표 통과 — 더 낮은 Milky', '최종 화질 미달 — LED 9개'].every((t) => verifyText(t).startsWith('판정 전 재확인 · ')), '근처·통과·최종 화질 미달');
  ok(verifyText('개수별 후보 — LED 52개 빠른 검토') === '보완 탐색 · LED 52개 빠른 검토', 'LED 개수 보완 탐색');
  ok(verifyText('최종 화질로 판정(몇 분 걸림)') === '최종 화질로 판정(몇 분 걸림)', '그 밖은 그대로');
  const app = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  ok(/stage === 'verify' \? verifyText\(text\) : text/.test(app), '최적화 진행 문구에 연결');
}
{ // 4) 단계 칸 값이 시작보다 낮을 때 — 이 단계는 Milky 를 바꾸기 전 값임을 알림(LED 를 바꾼 효과가 없었다고 오해하지 않게)
  const { stageTip } = await import('../src/ui/m3/opt-dash.js');
  const before = { Ulen: 0.738, Uwid: 0.709 }, best = { Ulen: 0.734, Uwid: 0.709, label: '2열 × 27 · 피치 15.0' };
  const t = stageTip('position', best, before, 0.8, 0.8);
  ok(t.low && /2열 × 27/.test(t.tip) && /Milky/.test(t.tip) && /다음 단계/.test(t.tip), `낮음 표시 + 이 단계 안 · 다음 단계 설명: ${t.tip}`);
  ok(!stageTip('position', { ...best, Ulen: 0.9, Uwid: 0.85 }, before, 0.8, 0.8).low, '시작보다 좋으면 낮음 표시 없음');
  ok(!stageTip('milky', best, before, 0.8, 0.8).low, 'Milky 단계에는 해당 없음');
  const { TILE_NOTE } = await import('../src/ui/m3/autodesign-panel.js');
  ok(!/도광판 아랫면/.test(TILE_NOTE.shape) && /입광면/.test(TILE_NOTE.shape) && /확산판/.test(TILE_NOTE.shape), `6) ③ 형상 설명이 직하형 확산판에도 맞음: ${TILE_NOTE.shape}`);
  ok(/stageTip\(k, stageBest\(t, tl, tw\), S\.before, tl, tw\)/.test((await import('node:fs')).readFileSync(new URL('../src/ui/m3/opt-dash.js', import.meta.url), 'utf8')), '단계 칸에 연결');
}
{ // 7) 적용한 뒤 도면 반영 단추(LED STEP · 기구 STEP · CAD 변경표) · LED 좌표 표는 이전·이후 같은 정렬
  const { resultViewHtml, exportRowHtml } = await import('../src/ui/m3/autodesign-panel.js');
  const ap = { at: '8:13', cur: { Ulen: 0.66, Uwid: 0.59, milky: 3, count: 40, rows: 1 }, best: { Ulen: 0.93, Uwid: 0.81, milky: 3.75, count: 27, rows: 2 }, targets: { len: 0.8, wid: 0.8 }, layoutDiff: { before: [[7, 8], [17, 8]], after: [[400.2, 10.4], [392.7, 5.6], [8, 5.6]] } };
  const e = exportRowHtml(ap);
  ok(/data-ad="exLed"/.test(e) && /data-ad="exCad"/.test(e) && !/data-ad="exMech"/.test(e), 'LED 배치가 바뀌면 LED STEP · CAD 변경표(형상 그대로면 기구 STEP 없음)');
  ok(/data-ad="exMech"/.test(exportRowHtml({ ...ap, layoutDiff: null, cur: { ...ap.cur, count: 27, rows: 2 }, best: { ...ap.best, shape: { dt: 0.2 } } })) , '형상이 바뀌면 기구 STEP');
  const h = resultViewHtml(null, { applied: ap });
  ok(h.includes(e) && /도면 반영/.test(h), '적용됨 화면에 도면 반영 줄');
  ok(!/도면 반영/.test(resultViewHtml(ap)), '적용 전 결과에는 없음');
  const rows = [...h.matchAll(/<tr><td>(\d+)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[2], m[3]]);
  const xs = (k) => rows.map((r) => parseFloat(r[k])).filter(Number.isFinite);
  const asc = (a) => a.every((v, i) => !i || v >= a[i - 1]);
  ok(rows.length === 3 && asc(xs(0)) && asc(xs(1)), `LED 좌표 표 이전·이후 모두 X 오름차순: ${JSON.stringify(rows)}`);
  const app = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/app.js', import.meta.url), 'utf8');
  ok(/exLed: \(\) => command\('export-led'\)/.test(app) && /exMech: \(\) => command\('export-mech'\)/.test(app) && /exCad: \(\) => command\('cad-change'\)/.test(app), '단추가 파일 › 내보내기와 같은 동작');
}
{ // 5) 1280 폭 단계 막대 — '진행 단계' 머리말·'(기본값)' 숨김, ⑤ 짧은 상태는 줄이지 않음 · '(기본값)' 은 따로 감쌈(숫자·툴팁 그대로)
  const css = (await import('node:fs')).readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const q = css.match(/@media \(min-width: 1260px\) and \(max-width: 1359px\) \{[^}]*\}[^}]*\}[^}]*\}[^}]*\}/)?.[0] ?? '';
  ok(/\.m3-cmd > \.m3-sec \{ display: none; \}/.test(q) && /\[data-dflt\] \{ display: none; \}/.test(q), '1260~1359 px: 머리말·(기본값) 숨김');
  ok(/\[data-flow="opt"\]\[data-short\] \{ flex: none; overflow: visible; \}/.test(css), '⑤ 상태 글자 안 줄임');
  ok(/\.m3-kpi \.m3-wfine\.q:not\(\[hidden\]\)::before \{ content: none; \}/.test(css), '화질 표시는 ⚠ 아이콘으로 바뀌지 않음');
  const cb = (await import('node:fs')).readFileSync(new URL('../src/ui/m3/command-bar.js', import.meta.url), 'utf8');
  ok(/d\.dataset\.dflt = ''/.test(cb), '(기본값) 을 따로 감쌈');
}
{ // 8) 상태 줄 부품 수 = 왼쪽 목록과 같은 기준(LED 몸체는 따로)
  const { partCountText } = await import('../src/ui/m3/feature-tree.js');
  const parts = [{ name: '하우징' }, { name: '확산판' }, { name: 'PCB' }, ...Array.from({ length: 40 }, () => ({ role: 'light' }))];
  ok(partCountText(parts) === '부품 3개 · LED 40개', partCountText(parts));
  ok(partCountText([{}, { removed: true }, {}]) === '부품 2개', '삭제한 부품은 빼고 LED 없으면 부품만');
  const main = (await import('node:fs')).readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(!/(설정 복원|불러옴|정밀 메시로 바꿈)[^`]*부품 \$\{(ms|m\.data)\.parts\.length\}개/.test(main) && /partCountText\(ms\.parts\)/.test(main), '불러오기·설정 복원 문구에 연결');
}
done();
