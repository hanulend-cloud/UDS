// LED 선택·속성 창(spec m3-cad-ui §4a) 순수 도우미: node test/m3-led-panel.mjs
import { beamPreset, beamSpec, ledOfHit, ledClashItems, dropStaleAdjust, setLedAdjust } from '../src/ui/m3/led-select.js';
import { pcbPanelHtml, ledPanelHtml, setLpTab, setManualOpen } from '../src/ui/mech3d-light-panel.js';
import { layoutKeyOf, validAdjust } from '../src/engine/mech3d/led-adjust.js';
import { defaultLight } from '../src/engine/mech3d/defs.js';
import { ok, done } from './mech3d-util.mjs';

// 배광 프리셋 ↔ 모델
ok(beamPreset({ model: 'lambertian', beam: 120 }) === 120 && beamPreset({ model: 'lambertian', beam: 77 }) === 120, '램버시안 = 넓게 120°');
ok(beamPreset({ model: 'gaussian', beam: 90 }) === 90 && beamPreset({ model: 'gaussian', beam: 60 }) === 60, '가우시안 90/60 = 보통/좁게');
ok(beamPreset({ model: 'gaussian', beam: 45 }) === 'custom' && beamPreset({ model: 'gaussian', beam: 120 }) === 'custom', '그 밖 = 직접 입력');
ok(JSON.stringify(beamSpec(120)) === '{"model":"lambertian","beam":120}' && JSON.stringify(beamSpec(90)) === '{"model":"gaussian","beam":90}', '120 → 램버시안, 그 밖 → 가우시안');
ok(beamSpec(5).beam === 10 && beamSpec(400).beam === 180 && beamSpec(180).beam === 180 && beamSpec(NaN) === null, '각도 10~180 으로 자름(180 입력 가능) · 숫자 아님 = null');

// 3D 클릭 → LED 번호
const lay = { leds: [2, 3, 5], pcb: 0, excluded: [3] };
ok(ledOfHit({ led: 4 }, 3, lay) === 4, '원뿔 클릭 = 그 번호');
ok(ledOfHit({ part: 3 + 5 }, 3, lay) === 2 && ledOfHit({ part: 3 + 3 }, 3, lay) === 1, 'LED 몸체 = lay.leds 안 위치(제외 LED 도 번호 유지)');
ok(ledOfHit({ part: 3 + 0 }, 3, lay) === null && ledOfHit({ part: 1 }, 3, lay) === null && ledOfHit(null, 3, lay) === null && ledOfHit({ part: 4 }, 3, null) === null, 'PCB·기구 부품·빈 곳·배치 없음 = null');

// 간섭 항목 중 그 LED 것: 발광점 항목 led = 발광점 배열 위치 → e.led, 몸체 항목 led = 부품 번호 → lay.leds 위치
{ const em = [{ led: 0 }, { led: 2 }], items = [{ led: 1, part: 0, kind: 'inside' }, { led: 5, part: 1, kind: 'overlap' }, { led: 2, part: 1, kind: 'overlap' }];
  const r = ledClashItems(items, 2, em, lay);
  ok(r.length === 2 && r[0].kind === 'inside' && r[1].part === 1 && r[1].led === 5, `LED 3 간섭 = 발광점 1건 + 몸체 1건 (${r.length})`);
  ok(ledClashItems(items, 0, [{}, {}], null).length === 0 && ledClashItems(items, 1, [{}, {}], null).length === 1, '직접 배치(번호 = 발광점 위치)'); }

// 오래된 개별 조정 지우기
{ const Lt = { ...defaultLight(), kind: 'manual' };
  ok(dropStaleAdjust(Lt) === '', '조정 없음 = 그대로');
  Lt.ledAdjust = { layoutKey: layoutKeyOf(Lt), items: { 2: { ds: 1, dz: 0 } } };
  ok(dropStaleAdjust(Lt) === '' && Lt.ledAdjust, '배치 그대로 = 유지');
  Lt.manual.count = 12;
  ok(dropStaleAdjust(Lt) === '배치가 바뀌어 개별 LED 조정을 지웠습니다' && !('ledAdjust' in Lt), '배치가 바뀜 = 알림 후 삭제'); }

// 개별 조정 쓰기: 0·null = 그 항목 삭제, 비면 ledAdjust 삭제, 오래된 조정 위에 쓰면 새로
{ const Lt = { ...defaultLight(), kind: 'manual' };
  setLedAdjust(Lt, 2, { ds: 2, dz: 0 });
  ok(validAdjust(Lt)?.[2]?.ds === 2 && Lt.ledAdjust.layoutKey === layoutKeyOf(Lt), '저장 = 현재 layoutKey');
  setLedAdjust(Lt, 4, { ds: 0, dz: -0.5 });
  ok(Object.keys(Lt.ledAdjust.items).join() === '2,4', '두 LED');
  setLedAdjust(Lt, 2, null); setLedAdjust(Lt, 4, { ds: 0, dz: 0 });
  ok(!('ledAdjust' in Lt), '모두 원래대로 = ledAdjust 삭제');
  Lt.ledAdjust = { layoutKey: 'old', items: { 1: { ds: 3, dz: 3 } } };
  setLedAdjust(Lt, 0, { ds: 1, dz: 0 });
  ok(Object.keys(Lt.ledAdjust.items).join() === '0' && Lt.ledAdjust.layoutKey === layoutKeyOf(Lt), '오래된 조정은 버리고 새로'); }

// LED 속성 창(2026-11-02): 기본 = 배치(추가·목록·옮기기)·빛 퍼짐·밝기·거리, 상세 = 발광면·배광·인식 고치기. ◀ ▶ 없음
const line = { length: 120, closed: false, width: 16 };
const man = { light: { ...defaultLight(), kind: 'manual' } };
const led = (o = {}) => ({ n: 2, total: 10, s: 35, gap: 6.25, adj: { ds: 0, dz: 0 }, excluded: false, clash: [], ...o });
const list = [{ n: 0, s: 5, excluded: false }, { n: 1, s: 15, excluded: false }, { n: 2, s: 35, excluded: false }];
const ui = (o = {}) => ({ line, ledList: list, ledGap: 6.25, ...o });
const commonLight = m => {
  setLpTab('light', 'detail');
  const html = ledPanelHtml(m, ui({ pickOnly: true }));
  setLpTab('light', 'basic');
  return html;
};
{ const basic = ledPanelHtml(man, ui());
  ok(!/data-lp-spec="fluxLm"/.test(commonLight(man)) && /밝기도 확인/.test(commonLight(man)), '밝기 확인 꺼짐 = 밝기 칸 대신 안내(2026-12-20)');
  man.observe = { ...man.observe, targetLumOn: true };
  let h = commonLight(man);
  ok(h.includes('data-lp-tab="basic"') && !h.includes('◀') && !h.includes('하나씩'), '탭 · ◀ ▶ 없음');
  ok(/data-lp-beam="120" aria-pressed="true"/.test(h) && /data-lp-beam="90" aria-pressed="false"/.test(h) && /data-lp-beam="60" aria-pressed="false"/.test(h), '120 = 넓게 눌림');
  ok(h.includes('넓게 120°') && h.includes('data-m3-sec="ledmodel"') && h.includes('가우시안'), '광원 밝기·배광에서 모델은 접어 둠');
  ok(basic.includes('data-lp-spec="sizeX"') && basic.includes('data-lp-spec="sizeY"') && basic.includes('data-lp-light') && !/data-lp-mauto|m3-ledlist|data-lp-beam|data-lp-unit/.test(basic), 'LED 기본은 발광면·거리와 광원 설정 바로가기');
  ok(/data-lp-spec="fluxLm"/.test(h) && h.includes('lm/개') && h.includes('사양서의 LED 밝기') && h.indexOf('data-lp-spec="fluxLm"') < h.indexOf('data-lp-beam='), '광원 공통 밝기와 단위가 지향각 위에 표시됨');
  setLpTab('leds', 'detail'); h = ledPanelHtml(man, ui());
  ok(!/data-lp-spec="fluxLm"/.test(h), '상세 탭엔 밝기 없음(중복 없음)');
  ok(/value="6.3" data-lp-dist/.test(basic) && !/data-lp-dist[^>]*disabled/.test(basic), '커버까지 거리 — LED 를 안 골라도 보임');
  ok(/data-lp-man="count"/.test(h) && /data-lp-man="pitch"/.test(h) && /data-lp-man="rows"/.test(h), '직접 배치: 개수·피치·열');
  ok((h.match(/<tr class="[^"]*" data-lp-ledsel="\d"/g) ?? []).length === 3 && h.includes('35.0 mm'), 'LED 목록: 줄마다 번호·위치');
  ok(!/data-lp-ledx/.test(h), '직접 배치 = ✕ 없음(개수로 조절)');
  ok(!/data-lp-adj=/.test(h) && h.includes('목록이나 3D'), '선택 없음 = 옮기기 칸 없음 + 안내'); }
{ const h = ledPanelHtml(man, ui({ led: led({ adj: { ds: 2, dz: -0.5 }, clash: ['커버와 간섭'] }) }));
  ok(/<tr class="on" data-lp-ledsel="2"/.test(h) && h.includes('LED 3 옮기기') && h.indexOf('LED 3 옮기기') < h.indexOf('m3-ledlist'), '고른 줄 강조 · 옮기기 제목');
  ok(/value="2"[^>]*data-lp-adj="ds"/.test(h) && /value="-0.5"[^>]*data-lp-adj="dz"/.test(h) && /data-lp-adjreset/.test(h), '조정 값 · [원래대로]');
  ok(/data-lp-ledsel=""/.test(h), '[선택 해제]');
  ok(/class="m3-clash"[^>]*>[^<]*커버와 간섭/.test(h), '이 LED 간섭 = 빨간 줄');
  ok(!/data-lp-adjreset/.test(ledPanelHtml(man, ui({ led: led() }))), '조정 없으면 [원래대로] 없음');
  const hr = ledPanelHtml(man, ui({ ledList: [{ n: 5, s: 1, rank: 1, excluded: false }], led: led({ n: 5, rank: 1 }) }));
  ok(hr.includes('<td>1</td>') && hr.includes('LED 1 옮기기') && /data-lp-ledsel="5"/.test(hr), '화면 번호 = 위치 순위, 내부 번호는 따로'); }
{ setLpTab('leds', 'basic'); const h = commonLight({ light: { ...man.light, spec: { ...man.light.spec, model: 'gaussian', beam: 90 } } });
  ok(/data-lp-beam="90" aria-pressed="true"/.test(h) && /data-lp-beamc[^>]*value=""/.test(h), '90 = 보통 눌림, 직접 입력 빈칸');
  const hc = commonLight({ light: { ...man.light, spec: { ...man.light.spec, model: 'gaussian', beam: 45 } } });
  ok(!/aria-pressed="true"/.test(hc) && /data-lp-beamc[^>]*value="45"/.test(hc), '45 = 직접 입력(버튼 안 눌림)'); setLpTab('leds', 'detail'); }
{ const face = { light: { ...man.light, manual: { ...man.light.manual, pcb: { kind: 'face', part: 1, face: 2 } } } };
  setLpTab('leds', 'basic'); const h = ledPanelHtml(face, ui()); setLpTab('leds', 'detail');
  ok(/data-lp-dist[^>]*disabled/.test(h) && h.includes('PCB 를 기구 면으로 지정'), '면 PCB = 거리 입력 비활성 + 이유'); }
{ const st = { name: 'a.stp', leds: [1, 2], pcb: 0, excluded: [], emitters: [{ part: 1, pos: [0, 0, 0], axis: [0, 0, 1] }], offset: [0, 0, 0], rot: [0, 0, 0], virtual: null };
  const ms = { light: { ...defaultLight(), kind: 'step', step: st } };
  const h = ledPanelHtml(ms, ui());
  ok((h.match(/data-lp-ledx="\d"/g) ?? []).length === 3 && h.includes('>✕<'), 'LED STEP: 줄마다 ✕');
  ok(ledPanelHtml(ms, ui({ ledList: [{ n: 0, s: 5, excluded: true }] })).includes('되살리기'), '빛 끈 LED = 되살리기');
  ok((h.match(/data-lp-edit="add"/g) ?? []).length === 1 && h.indexOf('data-lp-edit="add"') < h.indexOf('m3-ledlist'), '[+ LED 추가] 한 번, 목록 위');
  const hv = ledPanelHtml({ light: { ...ms.light, step: { ...st, virtual: { positions: [{ s: 1, w: 0, dz: 0 }] } } } }, ui());
  ok(/data-lp-ledx="0"/.test(hv) && /data-lp-edit="orig"/.test(hv), '편집한 배치 = ✕ · STEP 원래대로');
  ok(!/data-lp-ledx/.test(ledPanelHtml({ light: { ...ms.light, step: { ...st, virtual: { positions: [{ s: 1, w: 0, dz: 0 }] } } } }, ui({ line: null }))), '라인 없으면 편집한 배치 삭제 불가');
  setLpTab('leds', 'basic'); ok(ledPanelHtml({ light: { ...ms.light, step: { ...st, emitters: [] } } }, ui()).includes('빛 나오는 면을 아직 모름'), '발광면 없음 = 안내');
  ok(ledPanelHtml(ms, ui({ ledChange: { changed: true, moved: 1, pitchOrig: { uniform: true, p: 10 }, pitchCur: { uniform: true, p: 12 } } })).includes('원설계에서 변경됨'), '기본 탭에도 LED 변경 표시');
  setLpTab('leds', 'detail');
  const pick = ledPanelHtml(ms, ui({pickOnly:true}));
  ok((pick.match(/class="led-method"/g) ?? []).length === 3 && (pick.match(/data-lp-file>/g) ?? []).length === 1, '광원 지정 세 줄과 공통 STEP 파일 입력');
  ok(['ox','oy','oz','rx','ry','rz'].every(key => pick.includes(`data-lp-step="${key}"`)), '위치와 회전의 XYZ 보정 입력 유지');
  const d = ledPanelHtml(ms, ui());
  const original = p => ledPanelHtml(ms, ui({ ledChange: { changed: false, pitchOrig: { uniform: true, p } } }));
  ok(original(18.84).includes('간격 18.8 mm') && !original(null).includes('간격 - mm'), '원래 배치의 LED 간격은 길이 값이 있을 때만 표시');
  ok(!d.includes('인식 고치기') && !d.includes('램버시안') && commonLight(ms).includes('램버시안') && !/data-lp-spec="sizeX"/.test(d) && !/data-lp-solder/.test(d) && d.includes('m3-ledlist') && !/data-lp-spec="fluxLm"/.test(d), '상세 탭 = 배치 · 개별 이동, 배광은 광원으로');
  setLpTab('leds', 'basic'); }
{ // 지정은 광원 노드에서만, LED 노드·LED 한 개는 사양만(2026-11-04)
  const mech = { light: { ...defaultLight(), kind: 'step', step: { fromMech: [0, 1], leds: [0, 1], excluded: [], emitters: [{ pos: [0, 0, 0] }], offset: [0, 0, 0], rot: [0, 0, 0], name: 'x' } } };
  const shut = ledPanelHtml(mech, ui({ pickOnly: true })); ok(shut.includes('class="m3-fl">1</i> 광원(LED) 지정') && shut.indexOf('data-lp-mauto') < shut.indexOf('LED 수동 선택') && !shut.includes('data-lp-kind') && shut.includes('밝기·배광') && shut.includes('data-lp-geometry') && !shut.includes('data-lp-beam'), '광원 노드 = ① 칸: 자동 아래 수동(접힘)');
  setManualOpen(true); const p = ledPanelHtml(mech, ui({ pickOnly: true })); setManualOpen(false);
  ok(p.indexOf('LED 수동 선택') < p.indexOf('data-lp-kind') && ['value="click"', 'value="step"', 'value="manual"', 'value="none"'].every((o) => p.includes(o)) && p.includes('value="click" selected') && !p.includes('value="mech"'), '수동 선택을 누르면 방식 선택 칸');
  ok(ledPanelHtml(mech, ui({ pickOnly: true, pick: 'mled' })).includes('클릭 대기 중 — 취소') && ledPanelHtml(man, ui({ pickOnly: true })).includes('data-lp-kind'), '직접 지정 중이면 늘 펼침');
  const n = ledPanelHtml({ light: { ...man.light, kind: 'none' } }, ui()); ok(n.includes('LED 수동 선택') && !n.includes('role="tab"'), '광원 없음 = ① 칸');
  setLpTab('leds', 'basic'); const h = ledPanelHtml(man, ui()); ok(!h.includes('LED 수동 선택') && !h.includes('data-lp-mauto') && !h.includes('data-lp-kind') && h.includes('발광면 크기') && h.includes('role="tab"'), 'LED 기본 탭 = 사양만');
  const one = ledPanelHtml(man, ui({ led: led({}) })); ok(!one.includes('LED 수동 선택') && !one.includes('data-lp-kind'), 'LED 한 개 = 지정 없음');
  setLpTab('leds', 'detail'); const d = ledPanelHtml(man, ui()); ok(!d.includes('data-lp-kind') && !d.includes('인식 고치기') && (d.match(/data-lp-man="count"/g) ?? []).length === 1, 'LED 상세 탭 = 지정 없음'); setLpTab('leds', 'basic'); }
// 2026-11-18 사용자: 자동으로 잡힌 LED 발광면 크기 표시 + [이 크기로] (입력칸은 그대로 — 바로 바꾸지 않음)
{ setLpTab('leds', 'basic');
  const stp = { light: { ...defaultLight(), kind: 'step', spec: { ...defaultLight().spec, sizeX: 2, sizeY: 2 }, step: { name: 'a.step', leds: [1, 2], pcb: 0, excluded: [], ref: { part: 1, face: 7 }, emitters: [{ part: 1, face: 7, pos: [0, 0, 0], axis: [0, 0, 1], size: [2.84, 1.26] }, { part: 2, face: 7, pos: [5, 0, 0], axis: [0, 0, 1], size: [2.84, 1.26] }] } } };
  let h = ledPanelHtml(stp, ui());
  ok(h.includes('도면 2.84 × 1.26 mm') && h.includes('도면값 적용') && /data-lp-sizeauto="2.84,1.26"/.test(h) && /value="2" data-lp-spec="sizeX"/.test(h), `인식된 발광면 크기 표시 + [이 크기로] (입력은 2 그대로)`);
  stp.light.spec.sizeX = 2.84; stp.light.spec.sizeY = 1.26; h = ledPanelHtml(stp, ui());
  ok(/data-lp-sizeauto="2.84,1.26"[^>]*disabled/.test(h), '이미 같은 크기 = [이 크기로] 꺼짐');
  ok(!ledPanelHtml(man, ui()).includes('data-lp-sizeauto'), '직접 배치(인식 면 없음) = 표시 없음');
}
// LED 밝기 단위 lm/개 ↔ cd(2026-11-26 사용자): 사양서 광도(cd)로 넣으면 지향각에 맞춰 광속 환산. 빈칸 = 0(1 lm 가정, 판정 안 함)
{ const { ledSolid, syncFlux, setLedBright, setLedUnit } = await import('../src/ui/m3/led-select.js');
  ok(Math.abs(ledSolid({ model: 'lambertian', beam: 120 }) - Math.PI) < 1e-9, '램버시안 120° = π sr(1 cd → π lm)');
  const g90 = ledSolid({ model: 'gaussian', beam: 90 }), g60 = ledSolid({ model: 'gaussian', beam: 60 });
  ok(g60 < g90 && g90 < Math.PI * 1.2 && g60 > 0.5, `좁을수록 같은 cd 에 광속 적음 (90°:${g90.toFixed(3)} 60°:${g60.toFixed(3)} sr)`);
  const sp = { model: 'lambertian', beam: 120, fluxLm: 0, lumUnit: 'lm', intensityCd: 0 };
  setLedUnit(sp, 'cd'); setLedBright(sp, 2);
  ok(sp.lumUnit === 'cd' && sp.intensityCd === 2 && Math.abs(sp.fluxLm - 2 * Math.PI) < 1e-3, `cd 입력 → 광속 = cd × 입체각 (${sp.fluxLm})`);
  Object.assign(sp, { model: 'gaussian', beam: 60 }); syncFlux(sp);
  ok(sp.intensityCd === 2 && Math.abs(sp.fluxLm - 2 * g60) < 1e-3, '지향각 바꾸면 cd 그대로 · 광속 다시 계산');
  setLedUnit(sp, 'lm');
  ok(sp.lumUnit === 'lm' && Math.abs(sp.fluxLm - 2 * g60) < 1e-3, 'lm 으로 바꿔도 광속 그대로');
  Object.assign(sp, { model: 'lambertian', beam: 120 }); syncFlux(sp);
  ok(Math.abs(sp.fluxLm - 2 * g60) < 1e-3, 'lm 단위면 지향각 바꿔도 광속 그대로');
  setLedUnit(sp, 'cd');
  ok(Math.abs(sp.intensityCd * Math.PI - sp.fluxLm) < 1e-3, 'cd 로 바꾸면 지금 광속에 맞는 cd 로 채움');
  setLedBright(sp, 0);
  ok(sp.fluxLm === 0 && sp.intensityCd === 0, '빈칸·0 = 1 lm 가정(판정 안 함)');
  setLpTab('leds', 'basic');
  const m1 = { ...man, light: { ...man.light, spec: { ...man.light.spec, lumUnit: 'cd', intensityCd: 2, fluxLm: 2 * Math.PI } } }, h = commonLight(m1);
  ok(/data-lp-unit/.test(h) && /<option value="cd" selected>/.test(h) && /value="2" data-lp-spec="fluxLm"/.test(h) && /≈ 6\.28 lm/.test(h), '상세 탭: 단위 고르기 · cd 값 · 환산 광속 표시');
  const h2 = commonLight(man);
  ok(/<option value="mcd" selected>/.test(h2) && h2.includes('사양서의 LED 밝기'), '기본 = mcd · 빈칸 = 입력 안내');
  const { migrateMech3d } = await import('../src/engine/mech3d/defs.js');
  const a = migrateMech3d({ light: { ...defaultLight(), spec: { model: 'lambertian', beam: 120, fluxLm: 5 } } }), b = migrateMech3d({ light: { ...defaultLight(), spec: { model: 'lambertian', beam: 120, fluxLm: 1, lumUnit: 'cd', intensityCd: 3 } } });
  ok(a.light.spec.lumUnit === 'lm' && a.light.spec.fluxLm === 5 && Math.abs(b.light.spec.fluxLm - 3 * Math.PI) < 1e-3, '예전 저장 = lm 그대로 · cd 저장은 cd 로 광속 맞춤');
}
// 기본 단위 mcd(2026-11-26 사용자) — 새 프로젝트 = mcd, 예전 저장(단위 없음) = lm 그대로
{ const { setLedBright, setLedUnit } = await import('../src/ui/m3/led-select.js');
  ok(defaultLight().spec.lumUnit === 'mcd', '새 프로젝트 기본 단위 = mcd');
  const sp = { model: 'lambertian', beam: 120, fluxLm: 0, lumUnit: 'mcd', intensityCd: 0 };
  setLedBright(sp, 2000);
  ok(sp.intensityCd === 2 && Math.abs(sp.fluxLm - 2 * Math.PI) < 1e-3, `2000 mcd = 2 cd → ${sp.fluxLm} lm`);
  setLedUnit(sp, 'cd'); ok(sp.lumUnit === 'cd' && sp.intensityCd === 2, 'mcd → cd: 광도 그대로');
  setLedUnit(sp, 'mcd'); ok(sp.lumUnit === 'mcd' && Math.abs(sp.fluxLm - 2 * Math.PI) < 1e-3, 'cd → mcd: 광속 그대로');
  setLpTab('leds', 'basic');
  const m1 = { ...man, light: { ...man.light, spec: { ...man.light.spec, lumUnit: 'mcd', intensityCd: 2, fluxLm: 2 * Math.PI } } }, h = commonLight(m1);
  ok(/<option value="mcd" selected>/.test(h) && /value="2000" data-lp-spec="fluxLm"/.test(h) && /≈ 6\.28 lm/.test(h), '상세 탭: mcd 값 · 환산 광속');
  const { migrateMech3d } = await import('../src/engine/mech3d/defs.js');
  const c = migrateMech3d({ light: { ...defaultLight(), spec: { model: 'lambertian', beam: 120, fluxLm: 1, lumUnit: 'mcd', intensityCd: 1 } } });
  ok(c.light.spec.lumUnit === 'mcd' && Math.abs(c.light.spec.fluxLm - Math.PI) < 1e-3, 'mcd 저장 되살림');
}
// 관측면 상세 탭 짧게(2026-11-26 사용자, simple-ui 규칙) — 줄 짧게 · 설명은 툴팁 · 방향·점검 기준은 접기 · 칸 = 균일도와 2D 광량 분포 같은 격자
{ const { obsDetailHtml } = await import('../src/ui/mech3d-light-panel.js');
  const O = { ...(await import('../src/engine/mech3d/defs.js')).defaultObserve(), faces: [{ part: 0, face: 0 }] }, C = { minWall: 0.8, minReach: 0.5, maxLeak: 0.2 };
  const h = obsDetailHtml(O, C, { auto: { cellS: 1.5, cellW: 0.5, winS: 10, edge: 0.5 }, dir: [0, 0, 1] }), vis = h.replace(/title="[^"]*"/g, '');
  ok(/data-lp-obs="cellS"/.test(h) && /data-lp-obs="cellW"/.test(h) && /data-lp-obs="winS"/.test(h) && /data-lp-tgt="targetNoise"/.test(h) && /data-lp-obs="cone"/.test(h) && /data-lp-obs="edgeExcl"/.test(h) && /data-lp-chk="minWall"/.test(h) && /data-lp-chk="maxLeak"/.test(h) && /data-lp-dir="2"/.test(h), '기능 그대로(칸·창·오차·각도·가장자리·점검·방향)');
  ok(!/기본 30|폭 균일도용|도달하면 멈춤|판정에서 뺌|빈칸 = 자동/.test(vis), `보이는 글 짧게: ${vis.match(/기본 30|폭 균일도용|도달하면 멈춤|판정에서 뺌|빈칸 = 자동/g)}`);
  ok(/data-m3-sec="obsdir"/.test(h) && /data-m3-sec="obschk"/.test(h), '보는 방향·점검 기준 = 접기');
  ok(/2D 광량/.test(h.match(/title="[^"]*해상도[^"]*"/g)?.join('') ?? '') && />해상도</.test(h) && !/>칸</.test(h) && /해상도 · 오차/.test(h), '칸 → 해상도(2026-11-26 사용자) · 툴팁: 균일도·2D 광량 분포 같은 해상도');
  ok(/좁은 면/.test(obsDetailHtml(O, C, { auto: { edge: 0.2 } })), '좁은 면이면 실제 가장자리 값은 보임');
  // 2026-12-22 사용자: 가장자리를 빼면 판정하는 관측면 크기를 어딘가에 보여야 함 — 가장자리 제외 칸 옆에 '판정 110×10 mm'
  { const { judgeSize } = await import('../src/ui/mech3d-light-panel.js');
    const j = judgeSize({ length: 116, width: 16, closed: false }, 3), r = judgeSize({ length: 570, width: 23, closed: true }, 1);
    ok(j.len === 110 && j.wid === 10 && r.len === 570 && r.wid === 21 && judgeSize(null, 3) === null, '판정 크기 = 길이 − 2·제외(링은 길이 그대로) × 폭 − 2·제외');
    const hj = obsDetailHtml(O, C, { auto: { edge: 3, judge: { len: 110, wid: 10 } } }).replace(/title="[^"]*"/g, '');
    ok(/판정 110×10 mm/.test(hj), `가장자리 제외 칸 옆에 판정 크기 보임`); }
  // 관측 거리(2026-11-30 사용자) — 보는 범위 안 한 줄, 빈칸 = 면 위(0). 값 = 그대로 다시 보임
  ok(/data-lp-obs="dist"[^>]*data-lp-auto|data-lp-auto[^>]*data-lp-obs="dist"/.test(h) && />관측 거리</.test(h) && /placeholder="면 위"/.test(h), '관측 거리 칸(빈칸 = 면 위)');
  ok(/value="100" placeholder="면 위" data-lp-obs="dist"/.test(obsDetailHtml({ ...O, dist: 100 }, C, {})), '관측 거리 값 표시');
  // 스크린 크기(2026-11-30 사용자) — 거리를 넣었을 때만 보임, 빈칸 = 자동
  ok(!/data-lp-obs="screenW"/.test(h), '거리 없으면 스크린 크기 칸 숨김');
  const hs = obsDetailHtml({ ...O, dist: 50, screenW: 20 }, C, {});
  ok(/value="20" placeholder="자동" data-lp-obs="screenW" data-lp-auto/.test(hs) && />스크린 넓힘 ±</.test(hs), '거리 있으면 스크린 넓힘 칸(빈칸 = 자동)'); }
{
  setLpTab('pcb', 'detail');
  const html = pcbPanelHtml({ light: defaultLight(), parts: [{ name: '판', role: 'pcb' }] },
    { pcbInfo: [{ i: 0, size: [12, 3, 1], center: [-2, 0, 4] }] });
  ok(html.includes('<th>X</th><th>Y</th><th>Z</th>') && html.includes('크기</th><td>12</td><td>3</td><td>1</td>'), 'PCB 크기 축 순서');
  ok(html.includes('중심</th><td>-2</td><td>0</td><td>4</td>') && html.includes('data-lp-pcbopen="0"'), 'PCB 중심과 편집 대상');
  setLpTab('pcb', 'basic');
}
done();
{ // 3D 빛 원뿔 크기(2026-11-08): 넓은 지향각도 보이게 — 반각 60° 넘으면 빗변 길이 고정, 최대 89.5°(179°)
  const { coneDims } = await import('../src/ui/m3/cone-dims.js');
  const a = coneDims(30, 4), b = coneDims(80, 4), c = coneDims(90, 4), d = coneDims(85, 4);
  ok(Math.abs(a.ax - 4) < 1e-9 && Math.abs(a.r - 4 * Math.tan(Math.PI / 6)) < 1e-9, '좁은 원뿔 = 길이 그대로');
  ok(b.r < 9 && d.r > b.r && c.r > d.r && c.ax > 0 && c.ax < d.ax, `넓을수록 더 퍼지고 유한(80°:${b.r.toFixed(1)} 85°:${d.r.toFixed(1)} 90°:${c.r.toFixed(2)}/${c.ax.toFixed(3)})`); }
// 3D 클릭: PCB 는 앞의 빛 원뿔보다 우선(2026-11-13 사용자: PCB 가 일반 부품처럼 선택이 안 됨 — 원뿔이 PCB 를 덮어 LED 가 잡혔음)
{ const { coneWins, pcbNodeOfHit } = await import('../src/ui/m3/led-select.js');
  const isPcb = (i) => i === 4;
  ok(coneWins({ part: 2, t: 10 }, { distance: 5 }, isPcb), '일반 부품 앞 원뿔 = LED');
  ok(!coneWins({ part: 4, t: 10 }, { distance: 5 }, isPcb), 'PCB 앞 원뿔 = PCB 가 잡힘');
  ok(!coneWins({ part: 2, t: 3 }, { distance: 5 }, isPcb), '부품이 더 가까우면 부품');
  ok(coneWins(null, { distance: 5 }, isPcb) && !coneWins({ part: 2, t: 3 }, null, isPcb), '부품 없음 = 원뿔 · 원뿔 없음 = 부품');
  ok(pcbNodeOfHit({ part: 13 }, 10, { pcb: 3 }) === 'pcbs' && pcbNodeOfHit({ part: 12 }, 10, { pcb: 3 }) === null && pcbNodeOfHit({ part: 2 }, 10, { pcb: 3 }) === null, 'LED STEP 안 PCB 클릭 = PCB 메뉴'); }
