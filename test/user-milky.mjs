// 사용자 Milky 소재(비드 사양) — 2026-12-02: node test/user-milky.mjs
import { userMilkyEntry, nextUserMilkyName, usedUserMilky, restoreUserMilky, BEAD_CHOICES, isUserMilky, userMilkyFormOf } from '../src/model/user-milky.js';
import { validateEntry, createDb } from '../src/model/materials-db.js';
import { presetMaterial } from '../src/engine/l2/mie-preset.js';
import { partOptics } from '../src/engine/mech3d/optics.js';
import { defaultPart, setPartMaterial, setPartMaterialParam } from '../src/engine/mech3d/materials.js';
import { materialGroups, materialSummary } from '../src/engine/mech3d/material-pick.js';
import { trustLabel } from '../src/model/diffusion-model.js';
import { loadTable } from './l2-util.mjs';
import { ok, done } from './mech3d-util.mjs';
const near = (a, b, e) => Math.abs(a - b) <= e;

// 이름 기본값 — user_milky_1, 2, …(사용자 항목에서 비어 있는 다음 번호)
ok(nextUserMilkyName([]) === 'user_milky_1', '첫 이름 user_milky_1');
ok(nextUserMilkyName([{ name: 'user_milky_1' }, { name: 'user_milky_3' }]) === 'user_milky_4', '다음 번호 = 가장 큰 번호 + 1');

// 항목 만들기 — 비드 고르기 / 직접 굴절률, 범위 검사, 같은 이름 거부
const r1 = userMilkyEntry({ name: 'user_milky_1', host: 'PC', bead: 'silicone', d_um: '2' }, []);
ok(!r1.error && r1.entry.model === 'bead' && r1.entry.status === 'user', `비드 항목 생성 ${r1.error ?? ''}`);
ok(r1.entry.n === 1.586 && r1.entry.host === 'PC' && r1.entry.particle.nP === 1.43 && r1.entry.particle.d_um === 2, '바탕 수지 n · 비드 n · 크기');
ok(validateEntry(r1.entry).length === 0, `DB 검사 통과 ${validateEntry(r1.entry).join(',')}`);
ok(isUserMilky(r1.entry) && !isUserMilky({ model: 'mie' }), 'isUserMilky');
const rc = userMilkyEntry({ name: 'a', host: 'PMMA', bead: 'custom', nP: '1.55', d_um: '5' }, []);
ok(!rc.error && rc.entry.particle.nP === 1.55 && rc.entry.n === 1.49, '직접 입력 굴절률');
ok(userMilkyEntry({ name: 'b', host: 'PC', bead: 'PMMA', d_um: '0.05' }, []).error, '비드 크기 너무 작음 → 오류');
ok(userMilkyEntry({ name: 'b', host: 'PC', bead: 'custom', nP: '3', d_um: '2' }, []).error, '굴절률 범위 밖 → 오류');
ok(userMilkyEntry({ name: 'c', host: 'PC', bead: 'custom', nP: '1.586', d_um: '2' }, []).error, '수지와 같은 굴절률 = 산란 없음 → 오류');
ok(userMilkyEntry({ name: ' ', host: 'PC', bead: 'PMMA', d_um: '3' }, []).error, '이름 없음 → 오류');
ok(userMilkyEntry({ name: 'user_milky_1', host: 'PC', bead: 'PMMA', d_um: '3' }, [r1.entry]).error, '같은 이름 → 오류');
ok(BEAD_CHOICES.PMMA && BEAD_CHOICES.silicone && BEAD_CHOICES.PS, '비드 목록');
// 사양 수정 — 같은 id 유지, 자기 이름은 중복 아님, 다른 항목 이름과는 중복
{
  const fe = userMilkyFormOf(r1.entry);
  ok(fe.name === 'user_milky_1' && fe.host === 'PC' && fe.bead === 'silicone' && fe.d_um === 2 && fe.nP === '', `수정 양식 시작값 ${JSON.stringify(fe)}`);
  ok(userMilkyFormOf(rc.entry).bead === 'custom' && userMilkyFormOf(rc.entry).nP === 1.55, '직접 입력 비드 = 굴절률 채움');
  const e2 = userMilkyEntry({ ...fe, d_um: '5' }, [r1.entry, rc.entry], r1.entry.id);
  ok(!e2.error && e2.entry.id === r1.entry.id && e2.entry.particle.d_um === 5 && e2.entry.created === r1.entry.created, `수정 항목 = 같은 id·만든 날 ${e2.error ?? ''}`);
  ok(userMilkyEntry({ ...fe, name: rc.entry.name }, [r1.entry, rc.entry], r1.entry.id).error, '다른 항목 이름으로 바꾸기 = 오류');
}

// DB 에 저장 · 다시 읽기(검사 통과해야 사라지지 않음)
{
  let saved = null;
  const db = createDb([], [], (l) => { saved = l; });
  db.add(r1.entry);
  ok(saved?.length === 1 && createDb([], saved).list().length === 1, '저장 후 다시 읽어도 남음');
}

const table = await loadTable();
const db = createDb([], [r1.entry]);
const P = (milky, dbId = '', resin = 'PC') => { let p = setPartMaterial(defaultPart(0, 'd', 1), 'milky'); p = setPartMaterialParam(p, 'milky', milky); p = setPartMaterialParam(p, 'dbId', dbId); return setPartMaterialParam(p, 'resin', resin); };

// 계산 — μs′·흡수는 같은 수지 기본 비드 눈금, g·위상함수는 새 비드
{
  const base = partOptics(P(5), { table, db }), u = partOptics(P(5, r1.entry.id), { table, db });
  const a = presetMaterial(table, 5, 'PC');
  ok(u.transmissive && u.n === 1.586 && u.phase, '사용자 비드 = 투과 + 위상함수');
  ok(near(u.mus * (1 - u.g), a.musR, 1e-6 * a.musR), `μs′ 같음 (${(u.mus * (1 - u.g)).toFixed(4)} vs ${a.musR.toFixed(4)})`);
  ok(near(u.mua, base.mua, 1e-12), '흡수 같음(같은 Milky)');
  ok(Math.abs(u.g - base.g) > 1e-3, `g 다름 (${u.g.toFixed(4)} vs 기본 ${base.g.toFixed(4)})`);
  const z = partOptics(P(0, r1.entry.id), { table, db });
  ok(z.mus === 0 && z.phase === null, 'Milky 0 = 투명 수지');
  // 재가중: 같은 절단 각도면 Milky 가 달라도 g 같음
  const g1 = partOptics(P(2, r1.entry.id), { table, db, thetaC: 10 }).g, g2 = partOptics(P(4, r1.entry.id), { table, db, thetaC: 10 }).g;
  ok(g1 === g2, 'Milky 바뀌어도 g 고정(재가중 가능)');
  // 기본 비드와 같은 사양이면 기본 Milky 와 거의 같음
  const same = userMilkyEntry({ name: 's', host: 'PC', bead: 'PMMA', d_um: '3' }, []).entry, db2 = createDb([], [same]);
  const s = partOptics(P(5, same.id), { table, db: db2 });
  ok(near(s.g, base.g, 0.01) && near(s.mus * (1 - s.g), base.mus * (1 - base.g), 1e-3 * a.musR), `기본 사양 = 기본 Milky (g ${s.g.toFixed(4)} / ${base.g.toFixed(4)})`);
}

// 소재 이름 목록 — 사용자 Milky 는 기본 목록 '확산' 묶음에 바로 보임
{
  const G = materialGroups({ milky: [r1.entry] });
  ok(G[0].items.some((it) => it.id === `milky:${r1.entry.id}` && it.name === 'user_milky_1'), '기본 목록에 사용자 Milky');
  const s = materialSummary(P(5, r1.entry.id), { milky: [r1.entry] });
  ok(/사용자 Milky/.test(s) && /2\s?µm/.test(s), `요약 "${s}"`);
  ok(trustLabel({ ent: r1.entry }).code === 'assumed', '신뢰 표시 = 가정(측정값 없음)');
  // 실제 첨가량 — 'Milky 5 ≈ 비드 1.23 wt%'(값은 app.js 가 beadMaterial().wt 로 넘김), 없으면 안 보임
  const sw = materialSummary(P(5, r1.entry.id), { milky: [r1.entry], beadWt: 0.0123 });
  ok(/Milky 5 ≈ 비드 1\.23 wt%/.test(sw), `첨가량 표시 "${sw}"`);
  ok(!/wt%/.test(s), '첨가량 값 없으면 표시 없음');
  const { beadMaterial } = await import('../src/engine/l2/mie-preset.js');
  const w = beadMaterial(table, 5, r1.entry).wt;
  ok(w > 0 && w < 0.5, `beadMaterial wt 범위 ${w}`);
}

// .uds — 도면이 쓰는 사용자 Milky 만 넣기 · 열 때 없으면 등록
{
  const parts = [P(5, r1.entry.id), P(5), P(3, r1.entry.id), P(5, 'missing')];
  const used = usedUserMilky(parts, db);
  ok(used.length === 1 && used[0].id === r1.entry.id && !('origin' in used[0]), '쓰는 사용자 소재 1개(중복 없음)');
  const fresh = createDb([], []);
  const r = restoreUserMilky(used, fresh);
  ok(r.added.length === 1 && fresh.get(r1.entry.id)?.name === 'user_milky_1', '없으면 등록');
  ok(restoreUserMilky(used, fresh).added.length === 0, '이미 있으면 그대로');
  ok(restoreUserMilky([{ id: 'x', model: 'bead' }], fresh).added.length === 0, '틀린 항목은 무시');
}
// 메인 화면 양식(순수 HTML) — 이름 기본값 · 수지별 기본 비드 · 직접 입력 굴절률 칸 · 사용자 목록(쓰는 부품 있으면 지우기 없음)
{
  const { userMilkyFormHtml } = await import('../src/ui/mech3d-panel.js');
  const h = userMilkyFormHtml({ host: 'PMMA', list: [r1.entry, rc.entry], used: { [r1.entry.id]: 2 }, msg: '오류문구' });
  ok(/data-m3-um="name"[^>]*value="user_milky_2"/.test(h), '이름 칸 = 다음 user_milky 번호');
  ok(/data-m3-um="host"[\s\S]*value="PMMA" selected/.test(h), '바탕 수지 = 부품 수지');
  ok(/value="silicone" selected/.test(h) && /data-m3-um="d_um"[^>]*value="2"/.test(h), 'PMMA → 실리콘 2 µm 기본');
  ok(/data-m3-um="nP"[^>]*disabled/.test(h), '굴절률 칸은 직접 입력일 때만');
  ok(/data-m3-umok/.test(h) && /오류문구/.test(h), '저장 버튼 · 오류 표시');
  // 2026-12-02 사용자: 아래 목록 표 없이 — 찾기 칸(dropdown 검색)에서 고르면 가운데 입력 칸에 모든 사양 + wt
  ok(!/<table/.test(h) && !/data-m3-umedit=/.test(h), '열린 양식 = 목록 표 없음');
  ok(/<input[^>]*data-m3-umfind[^>]*list="/.test(h) && /<datalist[^>]*>[\s\S]*value="user_milky_1"[\s\S]*<\/datalist>/.test(h), '찾기 칸 = 사용자 Milky 이름 dropdown 검색');
  ok(/data-m3-umwt/.test(userMilkyFormHtml({ host: 'PC', list: [r1.entry], milky: 2 })), '새 소재 양식에도 wt 칸(가운데)');
  const hu = userMilkyFormHtml({ host: 'PC', list: [r1.entry, rc.entry], used: { [r1.entry.id]: 2 }, f: { ...userMilkyFormOf(rc.entry), edit: rc.entry.id } });
  ok(hu.includes(`data-m3-umdel="${rc.entry.id}"`) && !userMilkyFormHtml({ host: 'PC', list: [r1.entry], used: { [r1.entry.id]: 2 }, f: { ...userMilkyFormOf(r1.entry), edit: r1.entry.id } }).includes('data-m3-umdel'), '고른 소재: 안 쓰면 지우기, 쓰면 지우기 없음');
  ok(new RegExp(`data-m3-umfind[^>]*value="${rc.entry.name}"`).test(hu), '고른 소재 이름이 찾기 칸에');
  // 목록 표 — 비드끼리 첨가량 비교: 'Milky 5 ≈ 0.41 wt%'(값 없으면 칸 비움)
  const hw = userMilkyFormHtml({ host: 'PC', list: [r1.entry, rc.entry], wt5: { [r1.entry.id]: 0.0041 } });
  const he = userMilkyFormHtml({ host: 'PC', list: [r1.entry], f: { ...userMilkyFormOf(r1.entry), edit: r1.entry.id }, used: { [r1.entry.id]: 2 } });
  ok(/data-m3-um="name"[^>]*value="user_milky_1"/.test(he) && /value="silicone" selected/.test(he) && /수정 사양 저장/.test(he) && /부품 2개에 반영/.test(he), '수정 양식 = 기존 사양 · 저장 단추 · 쓰는 부품 수');
  ok(/<option value="user_milky_1"[^>]*label="[^"]*Milky 5 ≈ 0\.41 wt%/.test(hw), '찾기 목록에 Milky 5 ≈ wt%(비드끼리 비교)');
  // 2026-12-02 사용자: user_milky 를 고르면 소재 이름 바로 아래 사양 수정 칸이 늘 보임 — [수정 사양 저장]을 눌러야 반영
  const { basicMaterialHtml } = await import('../src/ui/mech3d-panel.js');
  const pU = { material: { kind: 'milky', milky: 2, dbId: r1.entry.id, resin: 'PC' } }, pG = { material: { kind: 'milky', milky: 2, resin: 'PC' } };
  const bu = basicMaterialHtml(pU, [r1.entry, rc.entry], [], { milkyUsed: { [r1.entry.id]: 2 } });
  ok(bu.includes(`data-m3-umid="${r1.entry.id}"`) && /수정 사양 저장/.test(bu) && /value="silicone" selected/.test(bu) && /부품 2개에 반영/.test(bu), 'user_milky 선택 = 사양 수정 칸 바로 보임(저장 단추)');
  ok(bu.indexOf('data-m3-umid') > bu.indexOf('data-m3-pick') && bu.indexOf('data-m3-umid') < bu.indexOf('data-m3-mat="milky"'), '수정 칸 = 소재 이름 바로 아래(확산 정도 위)');
  ok(!/data-m3-umedit=/.test(bu), '바로 보이는 수정 칸에는 목록 표 없음');
  ok(!/data-m3-umid/.test(basicMaterialHtml(pG, [r1.entry], [], {})), '일반 Milky = 수정 칸 없음');
  // 저장 전 미리보기(2026-12-02) — 칸을 바꾸면 '저장하면 Milky 2 ≈ 비드 0.31 wt% (지금 0.25)'
  const { umWtText } = await import('../src/ui/mech3d-panel.js');
  ok(typeof umWtText === 'function' && umWtText(2, 0.0031, 0.0025) === '저장하면 Milky 2 ≈ 비드 0.31 wt% (지금 0.25)' && umWtText(2, 0.0025, 0.0025) === 'Milky 2 ≈ 비드 0.25 wt%' && umWtText(2, null, 0.0025) === '' && umWtText(0, 0.003, 0.003) === '', '미리보기 글: 바뀌면 지금 값과 비교 · 값 없음/Milky 0 = 빈칸');
  const bw = basicMaterialHtml(pU, [r1.entry], [], { beadWt: 0.0025 });
  ok(/data-m3-umwt[^>]*>Milky 2 ≈ 비드 0\.25 wt%</.test(bw), '수정 칸에 지금 비드 양 표시(미리보기 자리)');
  const bn = basicMaterialHtml(pU, [r1.entry], [], { umForm: { open: true } });
  ok(/저장하고 적용/.test(bn) && !/data-m3-umid/.test(bn), '[＋ 새 Milky 소재] 양식을 열면 그 양식만');
}
// 배선(원본 확인) — 저장 글에 사용자 Milky · 열 때 등록 · 부품 처리기 · 2D 목록 제외
{
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  ok(/usedUserMilky\(spec\.mech3d\?\.parts/.test(src('main.js')) && /restoreUserMilky\(spec\.userMilky/.test(src('main.js')), 'main.js: .uds 저장·열기');
  ok(/wt5:/.test(src('ui/m3/app.js')) && /wt5/.test(src('ui/m3/property-panel.js')) && /wt5: sel\.wt5/.test(src('ui/mech3d-panel.js')), '찾기 목록 첨가량 배선');
  ok(/data-m3-umfind/.test(src('ui/mech3d-panel.js')) && /userMilkyGet/.test(src('ui/mech3d-panel.js')), '찾기 칸 배선(고르면 사양 불러옴)');
  ok(/beadWt:/.test(src('ui/m3/app.js')) && /beadWt/.test(src('ui/m3/property-panel.js')) && /beadWt/.test(src('ui/mech3d-panel.js')), '첨가량 값 배선(app → 속성 패널 → 요약)');
  ok(/onUserMilkyEdit:/.test(src('ui/m3/app.js')) && /h\.onUserMilkyEdit/.test(src('ui/mech3d-panel.js')), 'app.js: 수정 처리기');
  ok(/dataset\.m3Umid/.test(src('ui/mech3d-panel.js')), '바로 보이는 수정 칸 저장 = 그 항목 id 로 수정');
  ok(/userMilkyWtPreview:/.test(src('ui/m3/app.js')) && /h\.userMilkyWtPreview/.test(src('ui/mech3d-panel.js')), '저장 전 미리보기 배선');
  ok(/onUserMilkyAdd:/.test(src('ui/m3/app.js')) && /onUserMilkyDel:/.test(src('ui/m3/app.js')), 'app.js: 저장·지우기 처리기');
  ok(/model !== 'bead'/.test(src('ui/l2-panel.js')) && /model !== 'bead'/.test(src('ui/l2-advanced.js')), '2D(L2) 목록에서 제외');
}
done();
