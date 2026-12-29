// UI 배선 + 실시간 재계산 — 프로젝트.md §3 출력6
import { showStepLoad } from './ui/step-load-overlay.js';
import { installPressFeedback } from './ui/press-feedback.js';
import { stepCacheKey, stepCacheGet, stepCachePut, cacheWorthy } from './engine/mech3d/step-cache.js';
import { isFreshStart, shouldWarnClose } from './ui/fresh-start.js';
import { LOAD_LABEL, stepTimingText } from './engine/shape/step-load-plan.js';
import { bundleJson, parseMaterialFile, loadClear, saveClear, clearImport } from './model/material-io.js';
import { isAdmin, setAdmin } from './model/admin.js';
import { DEFAULT_SPEC, LEVEL_DEFAULTS } from './model/defaults.js';
import { buildGeometry, combinedEffect, activeLevels, effectiveEdgeMargin } from './model/geometry.js';
import { computeField, computeCameraLuminance, evalGrid, l2Describe } from './engine/directLit.js';
import { initL2, browserLoader, l2State, l2Raw, setMaterialDb, materialDb } from './engine/l2/runtime.js';
import { createDb } from './model/materials-db.js';
import { usedUserMilky, restoreUserMilky } from './model/user-milky.js';
import { createReflectDb } from './model/reflect-db.js';
import { renderL2Panel } from './ui/l2-panel.js';
import { migrateMilkyV13 } from './engine/l2/material.js';
import { milkyFromMusR } from './engine/l2/milky.js';
import { setBodyMesh, reorientBody, clearBody, bodyInfo, saveBodyIDB, loadBodyIDB, importedBodyActive, getBody } from './engine/shape/runtime.js';
import { mountShapeControls, setShapeStatus, renderShapeInfo } from './ui/shape-panel.js';
import { metrics, centerZoneFrac } from './engine/uniformity.js';
import { GRID } from './engine/solver.js';
import { PAD } from './ui/canvas-util.js';
import { drawSection } from './ui/section.js';
import { drawIso } from './ui/iso.js';
import { drawPlan } from './ui/plan.js';
import { drawHeatmap } from './ui/heatmap.js';
import { buildLevels, updateLevels, renderVerdict, drawProfiles } from './ui/analysis.js';
import { setMech3dMesh, setBlankMech3d, appendMech3dMesh, contactsWithAdded, getMech3d, initialMech3dSpec, saveMech3dIDB, loadMech3dIDB, loadLedIDB, getLedMesh, applyPartMods, redetectContacts, prepInWorker } from './engine/mech3d/runtime.js';
import { matchesPending, restorePending, appendPartsSpec, sourcesOf, restoreStep, isBlankMech3d } from './engine/mech3d/restore.js';
import { bounds } from './engine/mech3d/mesh.js';
import { migrateMech3d } from './engine/mech3d/defs.js';
import * as m3app from './ui/m3/app.js';
import { partCountText } from './ui/m3/feature-tree.js';
import { installErrorLog, openErrorLog, reportError } from './ui/error-log.js';
import { mountMenubar } from './ui/menubar.js';
import { fileMenuItems } from './ui/file-menu.js';
import { APP_VERSION, APP_DATE } from './version.js';
import { createProjectFile, projectFileLabel } from './ui/project-file.js';
import { isBundle, unpackBundle } from './ui/project-bundle.js';
import { pendingBanner, bundleReading } from './ui/pending-banner.js';
import { NO_SERVER, fetchFailText } from './ui/fetch-fail.js';
import { pickSources, stepSourceTexts, sourcesKey, keepStepSource, loadStepSources, onStepSourcesChange, bundleProject, setStepSourcePins } from './ui/step-sources.js';
import { createTabLock, openChannel } from './ui/tab-lock.js';
import { readTheme, applyPageTheme, themeButton } from './ui/theme.js';
// 화면 전체 테마를 3D 화면이 뜨기 전에 먼저 적용(상단 바가 깜빡이지 않게)
try { applyPageTheme(document, readTheme(localStorage)); } catch {}
installPressFeedback();   // 모든 버튼 공통 클릭 표시
// 상단 바 ☀/☾ — 어느 단추·메뉴로 바꿔도 <html data-theme> 를 보고 모양을 맞춤
{ const b = document.getElementById('hd-theme');
  if (b) {
    const sync = () => { const v = themeButton(document.documentElement.dataset.theme); b.textContent = v.icon; b.title = v.title; b.setAttribute('aria-label', v.title); b.setAttribute('aria-pressed', v.pressed); };
    b.onclick = () => m3app.toggleTheme();
    new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); sync();
  } }

const LS_KEY = 'uds.spec.v11';

// 좌측: 가장 기본적인 설계 조건만 — 그룹(타겟/LED/목표)으로 묶어 표시
// [path, label, unit, min, max, step]
const CONTROL_GROUPS = [
  { name: '타겟', items: [
    ['target.xLen', 'X', 'mm', 1, 2000, 1],
    ['target.yLen', 'Y', 'mm', 1, 2000, 1],
    ['space.depth', '깊이', 'mm', 3, 150, 1],
  ] },
  { name: 'LED', items: [
    ['led.sizeX', '크기X', 'mm', 0.2, 30, 0.1],
    ['led.sizeY', '크기Y', 'mm', 0.2, 30, 0.1],
    ['led.beamX', '지향각X', '°', 10, 180, 5],
    ['led.beamY', '지향각Y', '°', 10, 180, 5],
    ['led.fluxLm', '광속(0=상대값)', 'lm', 0, 500, 1],
  ] },
  { name: '목표', items: [
    ['goal.U0', '균일도', '', 0.30, 0.98, 0.01],
    ['goal.centerArea', '중심부 면적비', '', 0.50, 1.00, 0.01],
    ['goal.edgeMargin', '판정제외 마진', '', 0, 0.30, 0.01],
    { path: 'goal.metric', label: '판정기준', options: [['illum', '조도'], ['lumin', '휘도']] },
    ['goal.tMin', '최소 투과율(L2)', '', 0, 1, 0.05],
  ] },
  { name: '기구', items: [
    ['levels.1.thk', '몸체두께', 'mm', 0.5, 20, 0.5],
    ['opt.maxOverhang', '최대 오버행(비율)', '', 0, 0.5, 0.01],
    ['body.n', '몸체 굴절률(측벽반사)', '', 1.0, 1.9, 0.01],
  ] },
];

let spec = null;
let timer;
const $ = (s) => document.querySelector(s);

const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
function set(o, p, v) {
  const ks = p.split('.'); const last = ks.pop();
  ks.reduce((x, k) => (x[k] ??= {}, x[k]), o)[last] = v;
}

// ---- 좌측 폼 (타겟/LED/목표 그룹) ----
function buildForm() {
  const form = $('#controls');
  form.innerHTML = '';
  for (const { name, items } of CONTROL_GROUPS) {
    const grp = document.createElement('div'); grp.className = 'ctl-group';
    const gl = document.createElement('span'); gl.className = 'grp-label'; gl.textContent = name;
    grp.appendChild(gl);
    for (const item of items) {
      const row = document.createElement('label'); row.className = 'ctl';
      if (Array.isArray(item)) {
        const [path, label, unit, min, max, step] = item;
        row.title = `범위 ${min}~${max}${unit ? unit : ''}`;
        const span = document.createElement('span'); span.textContent = label;
        const input = document.createElement('input');
        input.type = 'number'; input.min = min; input.max = max; input.step = step;
        input.value = get(spec, path) ?? '';
        input.dataset.path = path;
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          if (Number.isNaN(v)) return;
          set(spec, path, v); schedule();
        });
        row.appendChild(span);
        if (unit) { const u = document.createElement('i'); u.textContent = unit; row.appendChild(u); }
        row.appendChild(input);
      } else {
        // 드롭다운(select) 항목 — 예: 판정기준(조도/휘도). 숫자 범위 입력과 달리 옵션 목록만 있음.
        const { path, label, options } = item;
        row.title = label;
        const span = document.createElement('span'); span.textContent = label;
        const sel = document.createElement('select');
        sel.dataset.path = path;
        for (const [val, text] of options) {
          const o = document.createElement('option'); o.value = val; o.textContent = text;
          sel.appendChild(o);
        }
        sel.value = get(spec, path) ?? options[0][0];
        sel.addEventListener('change', () => {
          set(spec, path, sel.value);
          if (path === 'goal.metric') { syncMetric(sel.value); forceHeatOnNextRun = true; }
          schedule();
        });
        row.appendChild(span);
        row.appendChild(sel);
      }
      grp.appendChild(row);
    }
    if (name === '기구') {   // L3 몸체 출처(생성 평판 / 불러온 STEP)
      const sh = document.createElement('div'); sh.className = 'ctl-shape'; sh.id = 'shape-ctl';
      grp.appendChild(sh);
      mountShapeControls(sh, { onFile: importStep, onFlip: () => reorient({ flipZ: !spec.body.shape.flipZ }), onRot: () => reorient({ rot: (spec.body.shape.rot + 1) % 4 }), onClear: clearShape });
    }
    form.appendChild(grp);
  }
  $('#btn-sample-project').onclick = () => openSampleMenu();
  $('#btn-blank-project').onclick = () => openBlankProject();
  $('#file-project-start').onchange = $('#file-mech3d-start').onchange = (e) => { const f = e.target.files?.[0]; if (f && /\.(json|uds)$/i.test(f.name)) { importJson(e); return; } if (f) importMech3d(f); e.target.value = ''; };   // 시작 화면 = 프로젝트·STEP 모두
  $('#file-materials').onchange = (e) => { const f = e.target.files?.[0]; if (f) importMaterials(f); e.target.value = ''; };
  $('#file-mech3d').onchange = (e) => { const f = e.target.files?.[0], noSplit = nextNoSplit; nextNoSplit = false; if (f) importMech3d(f, null, { noSplit }); e.target.value = ''; };
  $('#file-led').onchange = (e) => { const f = e.target.files?.[0]; if (f) m3app.importLed(f); e.target.value = ''; };
  $('#file-import').onchange = importJson;
}

function onLevelParam(level, field, value) {
  spec.levels[level][field] = value;
  if (level === 2 && field === 'milky') spec.levels[2].material = '';   // Milky 를 직접 바꾸면 추상 소재로
  schedule();
}
function onToggleLevel(level, checked) {
  spec.levels[level].on = checked;
  schedule();
}

// ---- 계산 Worker (형상 몸체 spec §4 S2: 광선관 solver 는 탐색 1회 수 초 — 메인 스레드 밖에서) ----
// 단독 행 캐시는 Worker 가 보관(해당 레벨/공통 조건 미변경 시 재사용). soloReset 이면 다음 요청에서 비운다.
let soloReset = false;
function markSoloReset() { soloReset = true; }
let solver = null, psfWorkers = [];
// 평판 계산 Worker 시작 — L2 응답표·소재 DB·불러온 몸체를 Worker 쪽에도 싣는다(메인은 L2 카드 표시용으로 따로 보유).
// 3D 모드로 시작하면 만들지 않는다(3D 계산 Worker 와 CPU·L2 적재를 다투지 않게) — 평판 계산이 처음 필요할 때 만든다.
function startSolver() {
  solver = new Worker(new URL('./engine/solve-worker.js', import.meta.url), { type: 'module' });
  solver.onmessage = onSolverMessage;
  solver.onerror = (e) => { $('#timing').textContent = `계산 Worker 오류: ${e.message ?? e}`; };
  solver.postMessage({ type: 'init', l2Base: new URL('./engine/l2/data/', import.meta.url).href, db: dbLists() });
  // PSF 병렬 풀(교차 출처 격리일 때): 보조 Worker 를 여기(메인)서 만들고 MessageChannel 로 계산 Worker 와 직접 연결
  if (globalThis.crossOriginIsolated) {
    const K = Math.min(7, (navigator.hardwareConcurrency ?? 2) - 2), ports = [];
    for (let k = 0; k < K; k++) {
      const w = new Worker(new URL('./engine/shape/psf-worker.js', import.meta.url), { type: 'module' }), ch = new MessageChannel();
      w.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
      ports.push(ch.port1); psfWorkers.push(w);
    }
    if (ports.length) solver.postMessage({ type: 'pool', ports }, ports);
  }
  syncBody();
}
// 3D 모드로 들어갈 때 평판 계산이 돌고 있으면 멈춘다(취소 메시지가 없어 Worker 를 종료) — 평판으로 돌아오면 다시 만들어 계산
function stopFlatSolve() {
  clearTimeout(timer);
  if (!solver || !busy) return;
  solver.terminate(); for (const w of psfWorkers) w.terminate();
  solver = null; psfWorkers = []; busy = false; pending = true; markSoloReset();
}
const dbLists = () => { const l = materialDb()?.list() ?? []; return { base: l.filter((e) => e.origin === 'base'), user: l.filter((e) => e.origin !== 'base') }; };
function syncBody() {
  const b = getBody();
  solver?.postMessage({ type: 'body', body: b ? { name: b.name, positions: b.mesh.positions, triangles: b.mesh.triangles, orient: b.orient } : null });
}

// ---- L3 몸체: STEP 불러오기 (형상 몸체 spec §3.1) ----
function importStep(file) {
  const el = $('#shape-ctl');
  setShapeStatus(el, `${file.name} 읽는 중…`, 'busy');
  file.text().then((text) => {
    const w = new Worker(new URL('./engine/shape/shape-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (m) => {
      if (m.data.stage) { setShapeStatus(el, m.data.stage, 'busy'); return; }
      w.terminate();
      if (m.data.error) { setShapeStatus(el, `불러오기 실패: ${m.data.error}`, 'err'); return; }
      const r = m.data.result;
      spec.body.shape = { source: 'step', name: file.name, flipZ: false, rot: 0 };
      setBodyMesh(file.name, { positions: r.positions, triangles: r.triangles }, spec.body.shape);
      tabLock.write('bodyIDB', () => saveBodyIDB().catch(() => {}));   // 읽기 전용 탭은 메쉬도 저장하지 않음
      const note = r.solidCount > 1 ? ` (솔리드 ${r.solidCount}개 중 가장 큰 1개 사용)` : '';
      if (!spec.levels[3].on) { spec.levels[3].on = true; buildLevels($('#levels'), spec, onToggleLevel, onLevelParam); }
      setShapeStatus(el, `불러옴: ${file.name}${note}`);
      syncBody(); markSoloReset(); schedule();
    };
    w.onerror = (e) => { w.terminate(); setShapeStatus(el, `불러오기 실패: ${e.message ?? e}`, 'err'); };
    w.postMessage({ name: file.name, text });
  });
}
function reorient(change) {
  spec.body.shape = { ...spec.body.shape, ...change };
  reorientBody({ flipZ: spec.body.shape.flipZ, rot: spec.body.shape.rot });
  syncBody(); markSoloReset(); schedule();
}
function clearShape() {
  spec.body.shape = { source: 'plate', name: '', flipZ: false, rot: 0 };
  clearBody(); syncBody(); markSoloReset(); schedule();
}

// ---- 상단 메뉴(파일·편집·보기·계산·설정·도움말) ----
function resetAll() { projFile?.clear(); spec = structuredClone(DEFAULT_SPEC); markSoloReset(); mount(); m3app.unmount(); m3app.resetWorkers(); applyMode(); schedule(); }

async function newProject() {
  if (!confirm('지금 프로젝트를 닫고 빈 화면에서 새로 시작할까요?\n(파일로 저장하지 않은 작업은 사라집니다 — 먼저 [파일 › 다른 이름으로 저장] 권장)')) return;
  projFile?.clear(); m3app.setFileResults(null); m3app.unmount(); spec.mech3d = null; spec.mech3dPending = null; spec.mode = 'mech3d'; persist(); applyMode(); $('#m3-start-msg').textContent = '';   // 예제를 자동으로 열지 않음 — 시작 화면에서 고름(2026-11-05)
}
// 시작 화면의 [새 프로젝트] — 도면 없는 작업 화면. 첫 Import 가 도면을 엶
function openBlankProject() {
  if (spec.mech3dPending && !confirm('보관 중인 3D 설정이 있습니다. 버리고 새 프로젝트를 시작할까요?')) return;
  projFile?.clear(); m3app.setFileResults(null); m3app.unmount();
  spec.mech3d = setBlankMech3d().spec; spec.mech3dPending = null; spec.mode = 'mech3d';
  persist(); applyMode(); $('#m3-start-msg').textContent = '';
}
// 메뉴·시작 화면의 [예제 불러오기…] — examples/index.json 목록에서 골라 엶(2026-11-07). 지금 프로젝트를 닫으므로 확인 후. 목록·예제를 못 받으면 지금 프로젝트를 닫지 않음
async function openSampleMenu(pre = null) {   // pre = 메뉴에서 바로 고른 예제(고르기 창 없이)
  let list = pre ? [pre] : null;
  if (!pre) try { list = await fetchExamples(); }
  catch (e) { alert(`예제 목록을 열 수 없습니다. 지금 프로젝트는 그대로 둡니다.
${fetchFailText(e, 'examples/index.json')}`); return; }
  const ex = pre ?? (await pickExample(list)); if (!ex) return;
  if ((spec.mech3d || spec.mech3dPending) && !confirm(`지금 프로젝트를 닫고 예제 '${ex.title}'를 불러올까요?
(파일로 저장하지 않은 작업은 사라집니다)`)) return;
  let file;   // 예제 = 통합 프로젝트 파일(.uds, 2026-11-12) — 프로젝트 열기와 같은 경로
  try { const r = await fetch(ex.project, { cache: 'no-store' }); if (!r.ok) throw { status: r.status }; file = new File([await r.blob()], ex.project.split('/').pop()); }
  catch (e) { alert(`예제를 열 수 없습니다. 지금 프로젝트는 그대로 둡니다.
${fetchFailText(e, ex.project)}`); return; }
  try { if (ex.theme && !localStorage.getItem('uds.m3.theme')) localStorage.setItem('uds.m3.theme', ex.theme); } catch {}
  startLoading(`예제 '${ex.title}' 여는 중…`);   // 여는 동안 시작 화면 선택 단추를 숨김(2026-11-24 사용성 6번) — 3D 화면이 뜨면 applyMode 가 풂
  projFile?.clear(); m3app.setFileResults(null); m3app.unmount(); spec.mech3d = null; spec.mech3dPending = null; spec.mode = 'mech3d'; persist(); applyMode();
  openProjectFile(file).then(() => projFile?.opened(file.name)).catch((e) => { startLoading(null); $('#m3-start-msg').textContent = `예제 열기 실패: ${e.message ?? e}`; });
}
// 예제 고르기 창 → 고른 항목 | null(닫음)
function pickExample(list) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'ex-pick'; d.setAttribute('aria-label', '예제 고르기');
    const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    d.innerHTML = `<h3>예제 열기</h3><div class="ex-list">${list.map((x, i) => `<button type="button" data-i="${i}"><b>${esc(x.title)}</b><span>${esc(x.about)}</span></button>`).join('')}</div>
      <p class="ex-note">예제 파일은 프로그램 폴더의 examples 에 있습니다.</p><div class="ex-act"><button type="button" data-x>닫기</button></div>`;
    // 닫으면 바로 지우고 답함 — close 이벤트에만 맡기면 창이 문서에 남아 다음 선택이 옛 창에 걸리는 일이 있었음
    let done = false;
    const finish = (out) => { if (done) return; done = true; if (d.open) d.close(); d.remove(); resolve(out); };
    d.onclick = (e) => { if (e.target === d) { finish(null); return; } const b = e.target.closest('button'); if (b) finish(b.dataset.i != null ? list[+b.dataset.i] : null); };
    d.onclose = () => finish(null);   // Esc
    document.querySelectorAll('dialog.ex-pick').forEach((x) => x.remove());
    document.body.appendChild(d); d.showModal();
  });
}
const GUIDE = `사용 순서 (3D 기구 설계)
1. 파일 › 가져오기 › 기구 STEP — 케이스·도광판·커버 등 모든 부품(도면이 열려 있으면 그 도면에 추가)
2. 왼쪽 트리에서 부품을 골라 소재(Milky·투명·불투명)와 반사 소재를 정함
3. 파일 › 가져오기 › LED STEP → LED 하나의 발광면 클릭(편집 › LED 발광면 지정)
4. 편집 › 관측면 지정 → 빛을 보는 면 클릭 — 계산이 시작됨
5. 계산 › 기구 최적화 — 바꿀 항목을 체크하고 실행 → 결과 비교 후 [적용]
6. 파일 › 다른 이름으로 저장 — 고른 파일에 이후 변경이 실시간 저장됨(되돌리기 Ctrl+Z)`;
// 소재·표면 DB 꾸러미(실측 Milky · 반사 소재 · 투명 측정값의 사용자 항목) — 다른 PC 로 옮기기
function exportMaterials() {
  const text = bundleJson({ milky: materialDb()?.exportJson('user'), reflect: reflectDb?.exportJson('user'), clear: loadClear() });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'uds-material-db.json'; a.click(); URL.revokeObjectURL(a.href);
}
async function importMaterials(file) {
  try {
    const d = parseMaterialFile(await file.text()), msg = [], rej = [];
    if (d.milky.length && materialDb()) { const r = materialDb().importJson(JSON.stringify({ entries: d.milky })); msg.push(`실측 Milky ${r.added.length}`); rej.push(...r.rejected); }
    if (d.reflect.length && reflectDb) { const r = reflectDb.importJson(JSON.stringify({ entries: d.reflect })); msg.push(`반사 소재 ${r.added.length}`); rej.push(...r.rejected); }
    if (d.clear.length) { const r = clearImport(d.clear, loadClear()); if (tabLock.canWrite()) saveClear(r.list); msg.push(`투명 ${r.added.length}`); rej.push(...r.rejected); }
    solver?.postMessage({ type: 'db', db: dbLists() }); markSoloReset();
    const text = `소재·표면 DB 불러옴: ${msg.join(' · ') || '없음'}${rej.length ? ` · 거부 ${rej.length}건` : ''}`;
    if (m3app.isMounted()) m3app.materialsChanged(text); else alert(text + (rej.length ? `\n${rej.join('\n')}` : ''));
  } catch (e) { alert(`소재 DB 불러오기 실패: ${e.message}`); }
}
function setupMenubar() {
  const m3 = () => m3app.isMounted();
  let exList = null;   // 예제 목록(파일 › 예제 열기 ▸) — 받으면 메뉴를 다시 만듦
  const fileItems = () => fileMenuItems({ admin: isAdmin, m3, canExportLed: () => m3app.canExportLed(), examples: exList });
  const menus = [
    { label: '파일', items: fileItems() },   // 목적별 묶음(2026-12-14) — src/ui/file-menu.js
    { label: '편집', items: [
      { id: 'undo', label: '되돌리기', key: 'Ctrl+Z', enabled: () => m3app.canUndo() },
      { id: 'redo', label: '다시 실행', key: 'Ctrl+Y', enabled: () => m3app.canRedo() },
      '-',
      { id: 'deselect', label: '선택 해제', key: 'Esc', enabled: m3 },
      { id: 'led-pick', label: 'LED 발광면 지정', enabled: m3 },
      { id: 'obs-pick', label: '관측면 지정', enabled: m3 },
    ] },
    { label: '보기', items: [
      { id: 'view:top', label: '평면 (XY)', enabled: m3 }, { id: 'view:front', label: '정면 (XZ)', enabled: m3 },
      { id: 'view:side', label: '측면 (YZ)', enabled: m3 }, { id: 'view:iso', label: '등각', enabled: m3 },
      { id: 'fit', label: '화면 맞춤', key: 'F', enabled: m3 }, { id: 'section', label: '단면 켜기/끄기', enabled: m3 },
      { id: 'show-all', label: '모든 부품 보기', enabled: m3 },
      '-',
      { id: 'theme', label: '어두운 화면', tip: '3D 배경 포함', checked: () => m3app.theme() === 'dark', enabled: m3 },
      { id: 'solid', label: '일반 보기', tip: '면 음영과 모서리', checked: () => !m3app.linesOn() && !m3app.xrayOn(), enabled: m3 },
      { id: 'xray', label: '투시 보기', tip: '전체 반투명', checked: () => m3app.xrayOn(), enabled: m3 },
      { id: 'lines', label: '선 보기', tip: '부품별 색 외곽선', checked: () => m3app.linesOn(), enabled: m3 },
      { id: 'obs', label: '관측면 표시', checked: () => m3app.obsOn(), enabled: m3 },
      { id: 'paths', label: '광경로 화살표', checked: () => m3app.pathsOn(), enabled: m3 },
    ] },
    { label: '계산', items: [
      { id: 'calc', label: '다시 계산 / 일시정지', enabled: m3 },
      { id: 'auto', label: '기구 최적화 열기', enabled: m3 },
    ] },
    { label: '설정', items: [
      { id: 'target', label: '목표 · 정밀도 · 점검 기준…', tip: '목표 균일도 · 계산 정밀도 · 설계 점검 기준', enabled: m3 },
      { id: 'auto', label: '기구 최적화 기본값…', tip: 'Milky 상한 · 보완 자동 추가', enabled: m3 },
      { id: 'sym', label: '대칭 영역 검토', tip: '대칭인 칸을 합쳐 빠르게 — 최종 판정은 전체 영역', checked: () => m3app.symOn(), enabled: m3 },
      '-',   // 개발자 메뉴를 합침(2026-11-24 사용자: 상단 메뉴 단순화 7 → 6개)
      { id: 'admin', label: '관리자 모드', tip: '소재 DB 관리', checked: isAdmin },
      { id: 'mat-db', label: '소재 DB 관리…', enabled: m3, hidden: () => !isAdmin() },
      { id: 'mie-model', label: '확산 모델…', tip: 'Mie', enabled: m3 },
    ] },
    { label: '도움말', items: [{ id: 'guide', label: '사용 순서' }, { id: 'catalog', label: '실측 소재 카탈로그', tip: 'PDF' }, { id: 'errlog', label: '오류 기록…' }, { id: 'about', label: '버전 정보' }] },
  ];
  const run = (id) => {
    if (id === 'new') return newProject();
    if (id === 'open-sample') return openSampleMenu();
    if (id === 'open-json' || id === 'open') return openProject();
    if (id.startsWith('ex:')) return openSampleMenu(exList?.[+id.slice(3)]);
    if (id === 'save-json') { m3app.flush(); return projFile.save(); }
    if (id === 'save-as') { m3app.flush(); return projFile.saveAs(); }
    if (id === 'mat-export') return exportMaterials();
    if (id === 'mat-import') return $('#file-materials').click();
    if (id === 'import-mech') return $('#file-mech3d').click();
    if (id === 'import-mech-whole') { nextNoSplit = true; return $('#file-mech3d').click(); }   // 잘라 읽은 모양이 이상할 때 — 저장본도 새로 만듦
    if (id === 'import-led') return $('#file-led').click();
    if (id === 'reset') { if (confirm('모든 설정을 기본값으로 되돌릴까요? (불러온 기구·LED 설정도 지워짐)')) resetAll(); return; }
    if (id === 'mat-db') return m3app.openMaterialDb();
    if (id === 'mie-model') return m3app.openDiffusionModel();
    if (id === 'sym') return m3app.setSymOn(!m3app.symOn());
    if (id === 'admin') { setAdmin(!isAdmin()); return m3app.adminChanged(); }
    if (id === 'paths') return m3app.setPathsOn(!m3app.pathsOn());
    if (id === 'solid') return m3app.setDisplayMode('solid');
    if (id === 'xray') return m3app.setXrayOn(!m3app.xrayOn());
    if (id === 'lines') return m3app.setLinesOn(!m3app.linesOn());
    if (id === 'obs') return m3app.setObsOn(!m3app.obsOn());
    if (id === 'guide') return alert(GUIDE);
    if (id === 'catalog') return window.open('./docs/catalog/material-catalog.pdf', '_blank');   // 소재 DB 의 측정값 소재 설명(tools/material-catalog.mjs 로 다시 만듦)
    if (id === 'errlog') return openErrorLog();
    if (id === 'about') return alert(`Uniform Design Simulator ${APP_VERSION} (${APP_DATE})
3D 기구 설계 — 도광·확산 부품의 균일도 해석과 기구 최적화
예제 프로젝트: 평판 구조 + LED STEP 10개 1열`);
    m3app.command(id);
  };
  mountMenubar($('#menubar'), menus, run);
  fetchExamples().then((L) => { exList = L; menus[0].items = fileItems(); }).catch(() => {});   // 실패 = '예제 고르기…' 한 줄 그대로
}
async function fetchExamples() { const r = await fetch('examples/index.json', { cache: 'no-store' }); if (!r.ok) throw { status: r.status }; return r.json(); }

// ---- 3D 기구 모드 (spec 2026-10-14 §3, 2026-10-15 m3-cad-ui) — 화면·계산은 src/ui/m3/app.js ----
let reflectDb = null;   // 반사 소재 DB — 시작 시 불러옴
function m3ctx() {
  return {
    mspec: spec.mech3d, persist, canSave: () => tabLock.canWrite(), stepTexts: (role) => stepSourceTexts(spec, role), dbLists, materialDb, reflectDb: () => reflectDb, l2Table: () => l2State().table, l2Raw, milkyFromMusR,
    onImportMech3d: importMech3d,
    onMaterialDbChanged: () => { solver?.postMessage({ type: 'db', db: dbLists() }); markSoloReset(); },   // 3D 실측 맞춤 대화상자에서 실측소재 DB 가 바뀜 → 평판 solver 도
  };
}
function startLoading(text) { const el = $('#m3-start'); el.classList.toggle('m3-loading', !!text); if (text) $('#m3-start-msg').textContent = text; }
function applyMode() {
  // 3D 가 메인 화면: mode 'mech3d' + 기구 메쉬 = 3D 화면, mode 'mech3d' + 기구 없음 = 시작 화면, 'flat' = 평판(초기 검토)
  const m3 = spec.mode === 'mech3d' && !!spec.mech3d && !!getMech3d(), start = spec.mode === 'mech3d' && !m3, flat = !m3 && !start;
  $('#mech3d-wrap').hidden = !m3;
  $('#m3-start').hidden = !start; if (m3 && $('#m3-start').classList.contains('m3-loading')) { startLoading(null); $('#m3-start-msg').textContent = ''; }
  $('#design-wrap').hidden = !flat;
  $('#results-wrap').hidden = !flat;
  $('#inputbar').hidden = !flat;
  if (m3) stopFlatSolve();
  if (m3) m3app.mount(m3ctx()).catch((e) => m3app.setStatus(`3D 화면 오류: ${e.message ?? e}`))
    .then(() => { if (spec._milkyScaleNote) { m3app.setStatus(`Milky 눈금 변경(10 = 빛 50% 가림): 50% 넘게 가리던 ${spec._milkyScaleNote.join(', ')} 은(는) Milky 10 으로 맞춤`); delete spec._milkyScaleNote; } });
  else m3app.unmount();
  renderPendingBanner();
}
let stepReading = null;   // .uds 안의 기구 STEP 을 읽는 중 { name, size } — 띠가 '찾을 수 없음' 대신 '읽는 중'
// 메쉬 없이 남은 3D 설정(spec.mech3dPending) 안내 띠 — 같은 기구 STEP 을 다시 불러오면 복원
function renderPendingBanner() {
  const el = $('#m3-pending'), P = spec.mech3dPending, B = pendingBanner(P, stepReading);
  el.hidden = B.hidden;
  if (B.hidden) return;
  el.querySelector('[data-text]').textContent = B.text;
  for (const q of ['[data-tail]', '[data-reload]', '[data-drop]']) el.querySelector(q).hidden = B.reading;   // 읽는 동안 = 단추 없음
  if (B.reading) { el.querySelector('[data-name]').textContent = ''; return; }
  el.querySelector('[data-name]').textContent = P.name ? ` (${sourcesOf(P).map((s) => s.name).join(' → ')} · 부품 ${P.parts?.length ?? 0}개)` : '';
  el.querySelector('[data-reload]').onclick = () => $('#file-mech3d').click();
  el.querySelector('[data-drop]').onclick = () => {
    if (!confirm('저장된 3D 설정(소재·관측면·LED·목표 등)을 버릴까요? 되돌릴 수 없습니다.')) return;
    spec.mech3dPending = null; persist(); renderPendingBanner();
  };
}
// 원본 메쉬 부품 → 같은 기구 판정용 { volume, size }
const partInfo = (parts) => parts.map((p) => { const b = bounds(p.positions); return { volume: p.volume, size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]] }; });
// 지금 spec.mech3d 를 메쉬 없는 보관 상태로(버리지 않음) — 평판 모드로 시작
function shelveMech3d() { spec.mech3dPending = spec.mech3d; spec.mech3d = null; }   // 모드는 그대로 — 3D 면 시작 화면 + 안내 띠
// 기본 프로젝트 v3(data/projects/v3.json — 사용자가 정한 기준 화면): 평판 구조 + LED STEP 10개 1열.
// 저장 설정을 보관분(mech3dPending)으로 두고 기구 STEP 을 불러오면 복원 경로를 그대로 탐 → 이어서 같은 이름 LED STEP = 저장된 기준 LED 로 재인식.
// 3D 배경 테마는 사용자가 따로 고른 적이 없을 때만 v3 값으로. 프로젝트가 없는 첫 실행이면 자동으로 연다.
async function loadSampleProject(ask = true, url = 'data/projects/v3.json') {
  const say = (t) => { $('#m3-start-msg').textContent = t; };
  if (ask && spec.mech3dPending && !confirm('보관 중인 3D 설정이 있습니다. 예제 프로젝트로 바꿀까요?')) return;
  try {
    say('예제 프로젝트 불러오는 중…');
    const get = async (url) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; };
    const P = await (await get(url)).json();
    try { if (P.theme && !localStorage.getItem('uds.m3.theme')) localStorage.setItem('uds.m3.theme', P.theme); } catch {}
    const file = async (url) => new File([await (await get(url)).text()], url.split('/').pop());
    const mech = await file(P.mech), led = P.led ? await file(P.led) : null;   // 기구만 있는 예제(도면 안 LED) = LED STEP 없음
    spec.mech3dPending = P.mech3d ? migrateMech3d(P.mech3d) ?? P.mech3d : null; spec.mech3d = null; spec.mode = 'mech3d';   // 예제도 저장 프로젝트처럼 옛 값 갱신(오차 목표 2% → 1% 등)
    importMech3d(mech, async () => {
      for (let i = 0; i < 200 && !m3app.isMounted(); i++) await new Promise((r) => setTimeout(r, 100));
      if (led) m3app.importLed(led);
    });
  } catch (e) { say(`예제 프로젝트 불러오기 실패: ${e instanceof TypeError ? NO_SERVER : e.message ?? e}`); }
}
// 기구 STEP 불러오기(평판·3D 모드 공통) — spec.mech3d 를 새로 만들고 3D 모드로
// 오래 걸린 불러오기 안내(2026-11-06) — 형상 변환이 2분을 넘고 나눠 읽지 못했으면 CAD 에서 줄이는 방법을 알려 줌
const slowTip = (tm, info) => ((tm?.transfer ?? 0) > 120000 && !info?.cut
  ? ' · 빨리 열려면 CAD 에서 빛과 무관한 부품(나사·보스·브래킷 등)을 빼고 내보내세요(부품이 하나로 합쳐진 파일은 나눠 읽을 수 없음). 같은 파일은 다음부터 저장본으로 바로 열림' : '');
let nextNoSplit = false, restoring = null;   // restoring = { pend, parts } 여러 파일 프로젝트 복원 중 지금까지 읽은 부품
// worker = 통합 파일의 여러 STEP 이 함께 쓰는 Worker(OpenCASCADE 58MB wasm 을 한 번만 로드, 2026-11-19) — 이어 읽을 파일이 없으면 여기서 끝냄
function importMech3d(file, onDone = null, { noSplit = false, onMore = null, worker = null } = {}) {
  const say = (t) => { if (m3app.isMounted()) m3app.setStatus(t); else $('#timing').textContent = t; };
  const adding = !!spec.mech3d?.parts?.length && !!getMech3d();   // 도면이 열려 있으면 그 도면에 추가(교체 없음 — 다른 도면은 새 프로젝트에서)
  if (adding && m3app.isRefining()) { say('정밀 메시를 만드는 중입니다 — 끝난 뒤 Import 하세요'); return; }
  if (adding && sourcesOf(spec.mech3d).some((s) => s.name === file.name) && !confirm(`${file.name} 은(는) 이미 이 도면에 있습니다. 같은 부품이 겹칠 수 있습니다. 그래도 추가할까요?`)) return;
  say(`${file.name} 읽는 중…`);
  keepStepSource('mech', file).catch(() => {});   // 통합 프로젝트 파일(.uds)에 넣을 원본(압축 보관)
  // 2 MB 이상 = 불러오기 화면(진행률·경과 시간·취소·저해상도 미리보기). 작은 파일은 금방 끝나 깜빡이기만 함
  let w = null, ov = null;
  if (file.size >= 2e6) ov = showStepLoad(file, { onCancel: () => { w?.terminate(); say('불러오기 취소'); if (stepReading) { stepReading = null; renderPendingBanner(); } } });
  (async () => {
    // 변환 결과 저장(2026-11-06) — 같은 파일(이름·크기·수정 시각)이면 파일을 읽기 전에 저장본으로(충돌 검사 구조까지 저장 — 작업자 없이 바로)
    const ck = stepCacheKey(file), hit = cacheWorthy(file) && !noSplit ? await stepCacheGet(ck) : null, text = hit?.prep ? null : await file.text();
    w = worker ?? new Worker(new URL('./engine/mech3d/mech3d-worker.js', import.meta.url), { type: 'module' });
    let handed = false;   // 다음 파일로 넘김(같은 Worker 를 이어 씀)
    // 거친 메시로 먼저 열기(2026-11-06): 새 도면(복원할 저장 설정 없음)일 때만 — 복원은 부품 크기 비교가 거친 메시로 틀릴 수 있어 정밀 메시를 기다림
    const pend0 = spec.mech3dPending ?? (spec.mech3d && !getMech3d() ? spec.mech3d : null), early = !!ov && !pend0 && !hit && !adding;
    let opened = false, lastSay = 0;
    const handle = async (m0) => {
      const m = m0;
      if (m.data.preview) { ov?.preview(m.data.preview); }
      if (m.data.coarse && early) {   // 거친 메시로 3D 화면을 엶 — 작업은 바로, 계산은 정밀 메시 뒤
        try {
          m3app.unmount(); m3app.setRefining(true);
          setMech3dMesh(file.name, m.data.coarse.parts, m.data.coarse);
          spec.mech3d = initialMech3dSpec(null); spec.mode = 'mech3d'; spec.mech3dPending = null;
          applyMode(); opened = true; ov?.close();
          say(`거친 메시로 먼저 열었음: ${file.name} · 부품 ${m.data.coarse.parts.length}개 — 정밀 메시를 만드는 중(계산·LED 자동 인식은 끝난 뒤). 소재·관측면 지정은 지금 해도 됩니다`);
        } catch (e) { opened = false; m3app.setRefining(false); console.error('[불러오기] 거친 메시로 열기 실패', e); }
        return;
      }
      if (m.data.key) {
        if (opened) { if (Date.now() - lastSay > 1000) { lastSay = Date.now(); say(`정밀 메시를 만드는 중 — ${LOAD_LABEL[m.data.key] ?? ''}${m.data.text ? ` ${m.data.text}` : ''} · 소재·관측면 지정은 지금 해도 됩니다`); } return; }
        ov?.stage(m.data.key, m.data.frac ?? 0, m.data.text ?? ''); if (!ov) say(`${LOAD_LABEL[m.data.key] ?? ''}${m.data.text ? ` — ${m.data.text}` : ''}`); return;
      }
      if (!worker) w.terminate();
      // '읽는 중' 띠는 변환 끝이 아니라 설정 복원이 끝날 때 풂(2026-11-17 — 그 사이 LED STEP 읽기 등을 기다리는 동안 '찾을 수 없음' 띠가 떴음). 다음 파일이 있으면 next 가 새로 켬
      const mine = stepReading, doneReading = () => { if (mine && stepReading === mine) { stepReading = null; renderPendingBanner(); } };
      if (m.data.error) { doneReading(); ov?.close(); if (opened) m3app.setRefining(false); say(`불러오기 실패: ${m.data.error}${opened ? ' — 지금 화면은 거친 메시라 계산하지 않음. 다시 불러오세요' : ''}`); return; }
      const info = m.data.info ?? {};
      const after = () => `${m.data.relaxed ? ` · 큰 파일이라 메시 간격을 ${m.data.relaxed.linDefl} mm 로 넓힘(곡면 값이 조금 달라질 수 있음)` : ''}${info.cached ? ` · 저장해 둔 변환 결과로 엶${m.data.timing ? `(처음 불러올 때 ${stepTimingText(m.data.timing)})` : ''}` : `${ov ? ` · 걸린 시간: ${stepTimingText(m.data.timing)}` : ''}${info.fast ? ' · 대용량 고속 엔진으로 읽음' : info.cut ? ` · 부품 단위 ${info.workers}조각으로 나눠 읽음(모양이 이상하면 관리자 모드의 파일 › 가져오기 › 기구 STEP, 통째로)` : info.noSplit ? ' · 나누지 않고 읽음' : ''}${info.roots && cacheWorthy(file) ? ` · STEP 부품(루트) ${info.roots}개` : ''}${info.slow?.ms > 5000 ? ` · 가장 오래 걸린 부품 변환 ${stepTimingText({ transfer: info.slow.ms }).replace('형상 변환 ', '')}` : ''}${slowTip(m.data.timing, info)}`}`;
      // 다음에 같은 파일을 바로 열 수 있게 저장(큰 파일만) — 화면 준비와 따로
      const keep = () => { if (!info.cached && cacheWorthy(file) && m.data.prep?.bvh) stepCachePut(ck, { prep: m.data.prep, relaxed: m.data.relaxed ?? null, timing: m.data.timing ?? null, info }).catch(() => {}); };
      if (opened) {   // 정밀 메시로 바꿔 끼움 — 그동안 지정한 소재·관측면·숨김은 그대로(면 번호가 같음)
        try {
          const M = spec.mech3d;
          setMech3dMesh(file.name, m.data.parts, m.data.prep);
          M.contacts = initialMech3dSpec(m.data.prep?.contacts ?? null).contacts;
          if (applyPartMods(M.parts)) M.contacts = redetectContacts(M.contacts);
          tabLock.write('mech3dIDB', () => saveMech3dIDB().catch(() => {}));
          const nLed = m3app.meshRefined(), matNote = m3app.setStepMaterials(M); persist(); keep();
          say(`정밀 메시로 바꿈: ${file.name} · ${partCountText(M.parts)}${nLed ? ` · LED 자동 인식(틀리면 광원에서 다시 지정)${m3app.pcbNote()}` : ''}${matNote} — ${M.observe.faces.length ? '계산을 시작합니다' : '관측면을 지정하세요'}${after()}`);
        } catch (e) { m3app.setRefining(false); say(`정밀 메시로 바꾸기 실패: ${e.message ?? e}`); }
        return;
      }
      ov?.stage('prep', 1, '화면 준비'); await new Promise((r) => setTimeout(r, 50));   // 아래 화면 준비 전에 100% 근처를 그릴 틈
      if (adding) {   // 열린 도면에 추가 — 기존 부품 번호·지정 유지, LED 자동 인식 없음(지정한 광원이 말없이 바뀌지 않게)
        try {
          const M = spec.mech3d;
          m3app.unmount();
          const base = appendMech3dMesh(m.data.parts);
          appendPartsSpec(M, partInfo(m.data.parts), file.name);
          applyPartMods(M.parts);
          M.contacts = contactsWithAdded(M.contacts, base, m.data.prep?.contacts ?? null, m.data.relaxed ? { chord: m.data.relaxed.linDefl } : {});
          spec.mode = 'mech3d';
          tabLock.write('mech3dIDB', () => saveMech3dIDB().catch(() => {})); keep();
          persist(); applyMode(); onDone?.();
          for (let i = 0; i < 200 && !m3app.isMounted(); i++) await new Promise((r) => setTimeout(r, 50));
          m3app.setStatus(`추가함: ${file.name} · 부품 ${m.data.parts.length}개(부품 ${base + 1}번부터) · 전체 ${M.parts.length}개 — 새 부품의 소재를 정하세요. LED 면 광원에서 직접 지정${after()}`);
          ov?.close();
        } catch (e) { ov?.close(); say(`추가 실패: ${e.message ?? e}`); }
        doneReading(); return;
      }
      try {
        // 저장된 3D 설정(메쉬 없음 — 보관분, 또는 평판 모드로 나간 뒤 새로고침해 메쉬 미적재)이 있으면: 같은 기구 = 복원, 다르면 물어봄(취소 = 보관 유지·불러오기 중단)
        const pend = spec.mech3dPending ?? (spec.mech3d && !getMech3d() ? spec.mech3d : null);
        let parts = m.data.parts, prep = m.data.prep, sceneName = file.name;
        // Import 로 합친 프로젝트 — 저장 순서대로 파일을 다시 받아 모두 모이면 복원
        if (pend && sourcesOf(pend).length > 1) {
          const srcs = sourcesOf(pend);
          if (restoring?.pend !== pend) restoring = { pend, parts: [] };
          const st = restoreStep(pend, partInfo(restoring.parts), partInfo(parts));
          if (st.status === 'more') {
            restoring.parts.push(...parts); if (m.data.relaxed) restoring.chord = Math.max(restoring.chord ?? 0, m.data.relaxed.linDefl); ov?.close();
            const t = `${file.name} 읽음 (${st.k}/${st.n}) — 다음 파일을 Import 하세요: ${st.next}`; say(t); $('#m3-start-msg').textContent = t;
            doneReading(); handed = !!onMore; onMore?.();   // 통합 파일에서 여는 중이면 다음 파일을 바로
            return;
          }
          if (st.status === 'done') {   // 합친 장면의 BVH·접촉면은 Worker 에서(화면 스레드면 부품 52개·34만 삼각형에서 39초 멈춤, 2026-11-19). Worker 실패 = null → 화면 스레드
            parts = [...restoring.parts, ...parts]; sceneName = srcs[0].name;
            const ch = Math.max(restoring.chord ?? 0, m.data.relaxed?.linDefl ?? 0);
            ov?.stage('prep', 1, '여러 STEP 합치는 중'); say(`여러 STEP 합치는 중 — 부품 ${parts.length}개`);
            prep = await prepInWorker(parts, { contacts: true, ...(ch ? { chord: ch } : {}) });
            if (prep) { parts = parts.map((p, i) => ({ ...p, ...prep.parts[i] })); prep = { ...prep, parts }; } }
          restoring = null;
        }
        const same = !!pend && matchesPending(pend, partInfo(parts));
        if (pend && !same && !confirm(`${file.name}: 저장된 3D 설정${pend.name ? `(${pend.name})` : ''}과 부품 구성이 다릅니다. 새 기구로 시작할까요?
(취소 = 저장된 설정을 그대로 두고 불러오기 중단)`)) {
          ov?.close(); doneReading(); say('불러오기 취소 — 저장된 3D 설정은 그대로 보관됨'); return;
        }
        m3app.unmount();
        setMech3dMesh(sceneName, parts, prep);   // BVH·합친 메쉬·접촉면은 Worker 가 만들어 옴
        let ms = initialMech3dSpec(prep?.contacts ?? null), restored = same ? restorePending(pend, ms) : null;
        if (restored) {
          ms = restored;
          if (applyPartMods(ms.parts)) ms.contacts = redetectContacts([...(pend.contacts ?? []), ...ms.contacts]);   // 크기·위치·형상 변경 반영 후 접촉면 재검출(같은 면 키 mode 유지)
          if (ms.light?.step && !getLedMesh()) await loadLedIDB();   // LED STEP 메쉬 — 없으면 mount 의 validateLedStep 이 안내(지정은 유지)
        }
        if (m.data.relaxed?.linDefl > 0) ms.importChord = m.data.relaxed.linDefl;
        else delete ms.importChord;
        spec.mech3d = ms; spec.mode = 'mech3d'; spec.mech3dPending = null;
        tabLock.write('mech3dIDB', () => saveMech3dIDB().catch(() => {})); keep();
        persist(); applyMode(); onDone?.();
        if (!restored) for (let i = 0; i < 200 && !m3app.isMounted(); i++) await new Promise((r) => setTimeout(r, 50));   // mount 는 비동기
        const matTarget = spec.mech3d;
        const nLed = restored ? null : m3app.autoMechLight();   // 새 기구: 반복되는 작은 부품(LED)을 광원으로 자동 지정
        const matNote = restored ? '' : m3app.setStepMaterials(matTarget);
        m3app.setStatus(restored
          ? `설정 복원 · ${sceneName} · ${partCountText(ms.parts)}${pend.name && pend.name !== sceneName ? ` (저장 이름 ${pend.name})` : ''}${after()}`
          : `불러옴: ${file.name} · 부품 ${m.data.parts.length - (nLed ?? 0)}개${nLed ? ` · LED ${nLed}개 자동 인식(틀리면 광원에서 다시 지정)${m3app.pcbNote()}` : ''}${matNote} — 다음: ${nLed ? '' : 'LED 지정 → '}관측면 지정${matNote ? '' : ' 시 소재·표면 자동 설정'}${after()}`);
        ov?.close();
      } catch (e) { ov?.close(); say(`불러오기 실패: ${e.message ?? e}`); }
      doneReading();   // 복원 끝(성공이면 보관 설정이 없어 띠가 숨음)
    };
    w.onmessage = async (m0) => {
      const end = !(m0.data.preview || m0.data.coarse || m0.data.key);
      try { await handle(m0); } finally { if (end && worker && !handed) worker.terminate(); }   // 함께 쓰는 Worker — 이어 읽을 파일이 없으면 끝냄
    };
    w.onerror = (e) => { w.terminate(); ov?.close(); if (stepReading) { stepReading = null; renderPendingBanner(); } say(`불러오기 실패: ${e.message ?? e}`); };   // 실패하면 '읽는 중' 띠를 풂
    if (hit?.prep) w.onmessage({ data: { parts: hit.prep.parts, prep: hit.prep, relaxed: hit.relaxed, timing: hit.timing, info: { ...(hit.info ?? {}), cached: true } } });   // 작업자 없이
    else w.postMessage({ text, bytes: file.size, early, noSplit });
  })().catch((e) => { ov?.close(); say(`불러오기 실패: ${e.message ?? e}`); });
}

// 실측소재 선택 — 소재의 μs'·g·μa 를 쓰고, Milky 입력칸에는 그 소재의 Milky(파생값)를 보여 준다
function onSelectMaterial(id) {
  spec.levels[2].material = id;
  const ent = id ? materialDb()?.get(id) : null;
  if (ent) {
    const d = l2Describe(spec, spec.space.depth, { milky: 0, pcb: spec.levels[2].pcb, material: id });
    if (!d.error) spec.levels[2].milky = Math.round(d.info.milky * 100) / 100;
    const inp = document.querySelector('.lv[data-lv="2"] input[data-f="milky"]');
    if (inp) inp.value = spec.levels[2].milky;
  }
  schedule();
}

// '적용' — 그 레벨의 자동탐색 참고값을 실제 슬라이더(spec.levels)에 복사
function onApplyAuto(level, params) {
  spec.levels[level] = { ...spec.levels[level], ...params };
  buildLevels($('#levels'), spec, onToggleLevel, onLevelParam);
  schedule();
}

// ---- 재계산 ----
let autoHeat = false;  // 판정 격자를 정확도 우선(1.5mm)으로 낮춰 연산이 느려져 수동 렌더로 되돌림
let last = null;   // { spec 상태 파생값 } — 조도 렌더링 버튼용

function schedule() {
  if (spec.mode === 'mech3d') return;
  clearTimeout(timer);
  $('#timing').textContent = '계산 대기 중…';
  timer = setTimeout(runAsync, 220);
}

// 판정 격자가 정확도 우선(1.5mm)이라 run() 이 수 초 걸릴 수 있다 — run() 자체는 동기라 그 사이
// 브라우저가 완전히 멈춘 것처럼 보이므로, 먼저 '계산 중' 을 그리고 페인트를 기다린 뒤 시작한다.
// 페인트(‘계산 중’ 표시) 뒤 실행 — 백그라운드·숨김 탭에서는 requestAnimationFrame 이 멈춰 계산이 영영 시작되지
// 않으므로, 150ms 안에 프레임이 오지 않으면 타이머로 실행한다(둘 중 먼저 온 쪽 1회만).
function afterPaint(fn) {
  let done = false;
  const go = () => { if (!done) { done = true; fn(); } };
  requestAnimationFrame(() => requestAnimationFrame(go));
  setTimeout(go, 150);
}

// 계산은 Worker 에서(화면 멈춤 없음). 진행 중 새 입력이 오면 최신 요청 1개만 남겨 끝난 뒤 이어서 보낸다.
let jobId = 0, busy = false, pending = false, jobT0 = 0, lastSolo = null, lastActiveSet = null, resultText = '';
function runAsync() { run(); }

function run() {
  persist();
  if (spec.mode === 'mech3d') return;   // 3D 모드에서는 평판 계산을 돌리지 않음
  if (!solver) startSolver();
  if (busy) { pending = true; return; }
  busy = true; pending = false; jobT0 = performance.now();
  const active = activeLevels(spec), eg = evalGrid(spec, GRID);
  solver.postMessage({
    type: 'run', id: ++jobId, spec: JSON.parse(JSON.stringify(spec)), active, evalGrid: { nx: eg.nx, ny: eg.ny },
    soloLevels: [2, 3, 4, 5], resetSolo: soloReset, heat: (autoHeat || forceHeatOnNextRun) ? heatReq() : null,
  });
  soloReset = false; resultText = '';
  $('#timing').textContent = '계산 중…';
}

let poolSize = 1;
function onSolverMessage(e) {
  const m = e.data;
  if (m.type === 'ready') { poolSize = m.pool ?? 1; return; }
  if (m.type === 'progress') {
    if (m.id !== jobId || !busy) return;
    const tail = `${m.phase} · 평가 ${m.evals}회 · ${((performance.now() - jobT0) / 1000).toFixed(1)}s${pending ? ' (입력 변경 대기)' : ''}`;
    $('#timing').textContent = resultText ? `${resultText} · ⏳ ${tail}` : `계산 중… ${tail}`;
    return;
  }
  if (m.type === 'result') { globalThis.__poolStats = m.poolStats; applyResult({ ...m, solo: lastSolo }, pending); return; }   // 설계안 먼저 — 레벨별 표는 이전 값 유지
  if (m.type === 'solo') {
    busy = false;
    lastSolo = m.solo;
    if (lastActiveSet) updateLevels($('#levels'), m.solo, lastActiveSet, spec.goal.U0, onApplyAuto);
    if (!pending) $('#timing').textContent = `${resultText} · 레벨별 표 포함 총 ${((performance.now() - jobT0) / 1000).toFixed(1)}s`;
    if (pending) run();
    return;
  }
  if (m.type === 'heat') { if (m.id === heatId) drawHeatResult(m.res); return; }
  if (m.type === 'error') { busy = false; $('#timing').textContent = `계산 오류: ${m.message.split(String.fromCharCode(10))[0]}`; console.error(m.message); if (pending) run(); }
}

function applyResult({ combo, common, resEval, solo, heat, evals }, stale) {
  const t0 = jobT0;
  const active = common.active ?? activeLevels(spec);
  const activeSet = new Set(active);
  const tags = active.map((l) => `L${l}`);
  const depth = combo.depth;
  const pitchX = combo.pitchX;
  // pitchY == null → 1행(1D)이 최적이라는 뜻. combo.pitchX로 대체하면 안 됨(엉뚱한 촘촘한 Y 피치로
  // 재해석되어 실제(예: 1행) 배치와 다른 여러 행이 그려지는 버그가 됨). anchoredAxis()는
  // pitch ≥ 2·usable 일 때만 1행을 낸다(usable = Y − LED크기, 대략) — target.yLen을 그대로 넣으면
  // LED 크기가 타겟 대비 작을수록(흔한 경우) 이 조건을 못 만족해 여전히 2행이 그려지는 버그가
  // 있었다(실측: 100×10mm, LED 1mm → usable 9mm, 2·usable=18 > yLen 10 → 조건 미충족).
  // Infinity는 항상 조건을 만족시켜 타겟 크기와 무관하게 1행을 확실히 강제한다.
  const pitchY = combo.pitchY ?? Infinity;
  const eff = combinedEffect(spec, depth, active);
  // common·resEval 은 Worker 가 계산(solveCombo 와 완전히 동일한 격자 → 표시 균일도 = 판정 균일도)
  const edgeMargin = effectiveEdgeMargin(spec.goal.edgeMargin ?? 0, eff.edgeBoost);
  const m = metrics(resEval.field, resEval.nx, resEval.ny, edgeMargin);
  m.U0 = combo.U0;                    // 판정값과 완전 일치 보장
  resEval.metrics = m;
  resEval.edgeMargin = edgeMargin;    // 히트맵이 실제 판정 마진과 동일하게 표시하도록 전달
  // 중심부(경계에서 od 안쪽) — 1차 판정 영역. 히트맵에 영역·수치를 표시하도록 전달
  const cz = centerZoneFrac(spec.goal.centerArea ?? 0.95);
  const center = { fx: Math.max(cz.fx, edgeMargin), fy: Math.max(cz.fy, edgeMargin), areaFrac: spec.goal.centerArea ?? 0.95,
    U0c: combo.U0c, centerBright: combo.centerBright, fullPass: combo.fullPass };
  resEval.center = center;

  const geomFixture = { x: spec.target.xLen + 2 * Math.max(0, combo.padX ?? 0), y: spec.target.yLen + 2 * Math.max(0, combo.padY ?? 0) };
  resEval.fixture = geomFixture;      // 오버행이 있으면 LED가 타겟 밖까지 나가므로, 히트맵에도
                                       // "타겟보다 큰 기구 영역"을 점선으로 표시해 LED가 빨간
                                       // 타겟 경계 밖에 보이는 게 정상임을 알 수 있게 함.

  const geom = buildGeometry(spec, {
    depth, ledPitch: pitchX, ledPitchY: pitchY, active,
    decenterX: eff.decenterX, decenterY: eff.decenterY,
    padX: combo.padX, padY: combo.padY,
  });
  resEval.view = geom.view;
  drawIso($('#iso'), geom);
  drawPlan($('#plan'), geom);
  drawSection($('#section-mini'), geom, sizeVisuals(geom.view.x1 - geom.view.x0, '#section-mini'));

  lastActiveSet = activeSet;
  if (solo) updateLevels($('#levels'), solo, activeSet, spec.goal.U0, onApplyAuto);
  // L2 카드: 현재 Milky 슬라이더 값의 물성·검증(활성 여부와 무관하게 보여 줌 — 소재 판단용)
  const l2eff = { milky: spec.levels[2].milky ?? 0, pcb: spec.levels[2].pcb ?? '혼재' };
  renderL2Panel(document.querySelector('[data-l2]'), l2Describe(spec, depth, { ...l2eff, material: spec.levels[2].material ?? '' }, activeSet.has(2) ? eff.edgeBoost : null, combo.padX ?? 0, combo.padY ?? 0), spec.goal.tMin ?? 0.5, {
    table: l2State().table, db: materialDb(), materialId: spec.levels[2].material ?? '',
    onSelectMaterial: onSelectMaterial,
    onDbChanged: () => {   // 선택 중이던 소재가 삭제되면 추상 Milky 로 되돌림(“찾을 수 없음” 경고 대신)
      if (spec.levels[2].material && !materialDb()?.get(spec.levels[2].material)) spec.levels[2].material = '';
      solver?.postMessage({ type: 'db', db: dbLists() }); markSoloReset(); schedule();
    },
  });
  renderVerdict($('#verdict'), combo, tags, spec.goal);
  renderShapeInfo($('#shape-ctl'), spec.body.shape?.source === 'step' ? bodyInfo(spec) : null, spec.body.shape ?? {}, activeSet.has(3));

  last = { common, m, depth, view: geom.view, edgeMargin, fixture: geomFixture, center };
  last.combo = combo; last.geom = geom; last.active = active;
  // X·Y 프로파일 그래프는 히트맵과 같은 필드(조도/휘도 단위 선택 포함)를 그대로 써서 그린다
  // (renderHeat 안에서) — 여기선 히트맵과 함께 stale 처리만 한다. 판정기준(조도/휘도)을 막
  // 바꾼 직후에는 자동 렌더링이 꺼져 있어도 강제로 한 번 그려서, 방금 고른 단위가 바로 보이게 한다.
  if (heat) { drawHeatResult(heat); forceHeatOnNextRun = false; }
  else if (autoHeat || forceHeatOnNextRun) { renderHeat(); forceHeatOnNextRun = false; }
  else { $('#pane-heat').classList.add('stale'); $('#pane-prof').classList.add('stale'); }

  resultText =
    `연산 ${(performance.now() - t0).toFixed(0)} ms (평가 ${evals}회, 백그라운드${poolSize > 1 ? ` · 병렬 ${poolSize}스레드` : ''})${stale ? ' · 입력 변경 반영 중…' : ''} · 목표 균일도 ${(spec.goal.U0 * 100).toFixed(0)}% · 깊이 ${depth}mm`
    + (spec._l2MigrationNote ? ' · ⚠ L2 모델 변경: 저장된 설계의 Milky 를 새 눈금으로 변환했습니다(결과가 이전과 다를 수 있음)' : '');
  $('#timing').textContent = resultText;
  delete spec._l2MigrationNote;
  delete spec._milkyScaleNote;   // 1회성 고지 — 다음 저장부터 빠짐
}

// 조도 히트맵 렌더 — 버튼 / 자동. 격자는 X·Y 정사각 셀이며 셀 크기는 최대 0.5mm(타겟이 작아
// 기존 220 분할 셀이 0.5mm 보다 작으면 그 더 작은 셀 유지). 총 셀 수는 HEAT_MAX_CELLS 로 캡
// (예: 2000×2000mm 타겟을 0.5mm 로 그리면 1600만 셀 → 브라우저가 멈춤).
const HEAT_CELL_MAX_MM = 0.5;
const HEAT_MAX_CELLS = 1.5e6;
function heatGrid(spec) {
  const X = spec.target.xLen, Y = spec.target.yLen;
  let cell = Math.min(HEAT_CELL_MAX_MM, X / 219);
  cell = Math.max(cell, Math.sqrt((X * Y) / HEAT_MAX_CELLS));
  return { nx: Math.max(2, Math.round(X / cell) + 1), ny: Math.max(2, Math.round(Y / cell) + 1), cell };
}
let lastHeat = null;   // 최종 렌더링된(res.field가 화면에 실제 쓰인) 결과 — 팝업 확대 시 재계산 없이 재사용
// 히트맵 단위 = spec.goal.metric('illum'|'lumin')과 항상 같은 값 — "판정기준"이 조도/휘도
// 어느 쪽이냐에 따라 히트맵·프로파일 등 화면 전체가 일관되게 바뀌도록 단일 값으로 묶는다
// (예전엔 상대값(%)/조도(lux)/휘도(cdm2) 3택 + 판정기준 이렇게 서로 다른 두 컨트롤이 있어
// 헷갈렸다 — 이제 goal.metric 하나가 판정과 표시를 모두 결정한다). 'illum'이면 조도장
// (computeField) 그대로(숫자만 lux 환산) — 색 패턴 불변(상수배). 'lumin'이면 항상
// computeCameraLuminance로 그림을 다시 그린다 — half cone angle(원뿔 반각)만큼 "핫스팟(단일
// 광선 직시)"과 "조도장(반구 적분,/π)"을 섞은 값이라, 확산재(L2/L5, blur>0) 유무와 무관하게
// coneDeg를 바꾸면 그림이 바뀐다(directLit.js 주석 참고).
// fluxLm=0(상대 모드)이면 lux/cd·m² 실단위가 무의미해 heatmap.js가 자동으로 상대값(%)으로
// 되돌린다.
let heatUnit = 'illum';
let forceHeatOnNextRun = false;   // 판정기준(조도/휘도)을 막 바꿨을 때 자동렌더링 꺼져있어도 1회 강제로 히트맵을 그림
let heatConeDeg = 10;   // 육안 시야각 렌더링(휘도) 파라미터 — half cone angle(°): 관측 원뿔 반각(0=핫스팟 직시, 90=조도장과 동일)
let profilePick = null;   // 히트맵을 클릭해 고른 단면 위치({x,y}mm) — X·Y 프로파일 그래프에 그 단면을 추가로 표시
function heatOpt() { return { unit: heatUnit, fluxLm: spec.led.fluxLm ?? 0, pick: profilePick }; }
// goal.metric ↔ heatUnit ↔ 두 select(목표 판정기준 / 히트맵 단위)를 항상 같은 값으로 맞춘다.
// 어느 쪽에서 바꾸든(판정기준 드롭다운, 히트맵 단위 드롭다운, JSON 불러오기) 이 함수를 거친다.
function syncMetric(value) {
  heatUnit = value === 'lumin' ? 'lumin' : 'illum';
  spec.goal.metric = heatUnit;
  const gsel = document.querySelector('select[data-path="goal.metric"]');
  if (gsel) gsel.value = heatUnit;
  const usel = $('#heat-unit');
  if (usel) usel.value = heatUnit;
  updateHeatTitle();
}
function updateHeatTitle() {
  const label = { illum: '조도 히트맵', lumin: '휘도 히트맵 (육안 시야각, cd/m²)' }[heatUnit];
  const el = $('#heat-title');
  if (el) el.textContent = label;
  const btn = $('#heat-render');
  if (btn) btn.textContent = heatUnit === 'lumin' ? '휘도 렌더링' : '조도 렌더링';
  const eyeCtl = $('#heat-eye-ctl');
  if (eyeCtl) eyeCtl.hidden = heatUnit !== 'lumin';
  const profEl = $('#prof-title');
  if (profEl) profEl.textContent = `X·Y축 ${heatUnit === 'lumin' ? '휘도' : '조도'} 프로파일`;
}
function heatReq() {
  const hg = heatGrid(spec);
  return { nx: hg.nx, ny: hg.ny, cell: hg.cell, unit: heatUnit, cone: heatConeDeg };
}
// 히트맵: Worker 에 요청하고 결과로 그린다(판정 수치는 조도 기준 그대로 — 휘도 단위면 시야각 렌더링으로 바꿔 그림)
let heatId = 0;
function renderHeat() {
  if (!last || !solver) return;
  heatId++;
  solver.postMessage({ type: 'heat', id: heatId, spec: JSON.parse(JSON.stringify(spec)), common: last.common, heat: heatReq() });
  $('#pane-heat').classList.add('stale');
}
function drawHeatResult(res) {
  if (!last) return;
  res.metrics = last.m;
  res.edgeMargin = last.edgeMargin;
  res.view = last.view;
  res.fixture = last.fixture;
  res.center = last.center;
  res.cellMm = heatGrid(spec).cell;
  lastHeat = res;
  drawHeatmap($('#heatmap'), res, sizeVisuals(last.view.x1 - last.view.x0, '#pane-heat'), heatOpt());
  drawProfiles($('#anprofile'), res, spec.goal.U0, profilePick);
  $('#pane-heat').classList.remove('stale');
  $('#pane-prof').classList.remove('stale');
}

// 히트맵 클릭 → 그 위치(mm)를 X·Y 프로파일 단면으로 고정. heatmap.js가 drawHeatmap 때마다
// canvas._heat 에 화면(px)↔실좌표(mm) 역변환 정보를 저장해두므로, 클릭 시점의 최신 값을 그대로
// 쓴다(줌 팝업으로 옮겨져도 같은 엘리먼트라 그대로 동작). 더블클릭하면 선택 해제.
function setupHeatPick() {
  const canvas = $('#heatmap');
  const posFromEvent = (e) => {
    const d = canvas._heat; if (!d) return null;
    const rect = canvas.getBoundingClientRect();
    const mxp = e.clientX - rect.left, myp = e.clientY - rect.top;
    const x = d.view.x0 + (mxp - d.ox0) / d.s;
    const y = d.view.y1 - (myp - d.oy) / d.s;
    if (!lastHeat) return null;
    const ex = lastHeat.extent;
    return { x: Math.min(ex.x1, Math.max(ex.x0, x)), y: Math.min(ex.y1, Math.max(ex.y0, y)) };
  };
  canvas.addEventListener('click', (e) => {
    const p = posFromEvent(e); if (!p) return;
    profilePick = p;
    if (lastHeat) {
      drawHeatmap(canvas, lastHeat, sizeVisuals(last.view.x1 - last.view.x0, '#' + canvas.parentElement.id), heatOpt());
      drawProfiles($('#anprofile'), lastHeat, spec.goal.U0, profilePick);
    }
  });
  canvas.addEventListener('dblclick', () => {
    profilePick = null;
    if (lastHeat) {
      drawHeatmap(canvas, lastHeat, sizeVisuals(last.view.x1 - last.view.x0, '#' + canvas.parentElement.id), heatOpt());
      drawProfiles($('#anprofile'), lastHeat, spec.goal.U0, profilePick);
    }
  });
}

// X 스케일(px/mm) — 지정한 pane(ref)의 실제 폭 기준으로 계산 (호출부마다 자기 폭을 넘김).
function sizeVisuals(worldW, ref) {
  const w = $(ref).clientWidth || 300;
  return (w - PAD.L - PAD.R) / (worldW || spec.target.xLen);
}

// ---- 그래프 팝업 확대 ----
// 각 pane의 실제 canvas를 모달로 옮겨 그 canvas 자신의(커진) 크기로 다시 그린다 — 별도
// 복제본이 아니라 동일 엘리먼트를 재사용하므로, 닫을 때 원래 위치로 되돌리기만 하면 된다.
const ZOOM_PANES = [
  { pane: '#pane-iso', canvas: '#iso', title: '3D 입체도', kind: 'iso' },
  { pane: '#pane-heat', canvas: '#heatmap', title: '조도 히트맵', kind: 'heat' },
  { pane: '#pane-prof', canvas: '#anprofile', title: 'X·Y축 조도 프로파일', kind: 'profile' },
  { pane: '#pane-plan', canvas: '#plan', title: 'TOP VIEW · 평면 배치', kind: 'plan' },
  { pane: '#pane-section-mini', canvas: '#section-mini', title: 'SIDE VIEW · 단면 형상', kind: 'sectionMini' },
];
let zoomState = null; // { canvas, originalParent, originalNext, kind, ctl, ctlOriginalParent, ctlOriginalNext }

function redrawZoomKind(kind, canvas) {
  if (!last) return;
  const worldW = last.view.x1 - last.view.x0;
  switch (kind) {
    case 'sectionMini':
      drawSection(canvas, last.geom, sizeVisuals(worldW, refFor(canvas)));
      break;
    case 'iso': drawIso(canvas, last.geom); break;
    case 'plan': drawPlan(canvas, last.geom); break;
    case 'profile': if (lastHeat) drawProfiles(canvas, lastHeat, spec.goal.U0, profilePick); break;
    case 'heat': if (lastHeat) drawHeatmap(canvas, lastHeat, 1e9, heatOpt()); break;
  }
}
// sizeVisuals는 컨테이너의 clientWidth를 읽으므로, canvas의 현재 부모(원래 pane 또는
// 확대 중이면 #zoom-slot)를 그대로 ref로 써서 어느 쪽이든 자기 크기에 맞게 그려지게 한다.
function refFor(canvas) { return '#' + canvas.parentElement.id; }

function openZoom(cfg) {
  const canvas = $(cfg.canvas);
  const modal = $('#zoom-modal');
  const slot = $('#zoom-slot');
  // 히트맵은 조도/휘도 전환 컨트롤(.heat-ctl)도 캔버스와 같이 모달로 옮긴다 — 확대해서 볼 때
  // 좁은 원래 패널에 갇혀 있던 단위 전환·거리/눈간격 입력을 그대로 쓸 수 있게 하기 위함
  // (아이디가 그대로라 mount()에서 이미 걸어둔 이벤트 리스너가 그대로 작동한다).
  const ctl = cfg.kind === 'heat' ? $('.heat-ctl') : null;
  zoomState = {
    canvas, originalParent: canvas.parentNode, originalNext: canvas.nextSibling, kind: cfg.kind,
    ctl, ctlOriginalParent: ctl?.parentNode ?? null, ctlOriginalNext: ctl?.nextSibling ?? null,
  };
  // 히트맵·프로파일은 조도/휘도 단위에 따라 제목이 바뀌므로(heat-title 참고) 고정 문자열 대신
  // 현재 단위를 반영한 제목을 쓴다.
  const unitLabel = heatUnit === 'lumin' ? '휘도' : '조도';
  $('#zoom-title').textContent = cfg.kind === 'heat' ? ($('#heat-title')?.textContent || cfg.title)
    : cfg.kind === 'profile' ? `X·Y축 ${unitLabel} 프로파일` : cfg.title;
  if (ctl) $('#zoom-modal-ctl-slot').appendChild(ctl);
  slot.appendChild(canvas);
  modal.hidden = false;
  // 레이아웃이 안정된 뒤(모달 크기 확정 후) 새 크기로 다시 그린다
  requestAnimationFrame(() => requestAnimationFrame(() => redrawZoomKind(cfg.kind, canvas)));
}

function closeZoom() {
  if (!zoomState) return;
  const { canvas, originalParent, originalNext, kind, ctl, ctlOriginalParent, ctlOriginalNext } = zoomState;
  originalParent.insertBefore(canvas, originalNext);
  if (ctl && ctlOriginalParent) ctlOriginalParent.insertBefore(ctl, ctlOriginalNext);
  $('#zoom-modal').hidden = true;
  zoomState = null;
  requestAnimationFrame(() => requestAnimationFrame(() => redrawZoomKind(kind, canvas)));
}

function setupZoom() {
  for (const cfg of ZOOM_PANES) {
    const pane = $(cfg.pane);
    if (!pane || pane.querySelector('.pane-zoom-btn')) continue;
    const btn = document.createElement('button');
    btn.className = 'pane-zoom-btn'; btn.title = '확대'; btn.textContent = '⤢';
    btn.addEventListener('click', (e) => { e.stopPropagation(); openZoom(cfg); });
    // 제목줄(pane-title)이 있으면 그 줄 맨 끝에, 없으면(단면·아이소) 우상단 오버레이로.
    // 히트맵의 .heat-ctl(단위 선택 등)은 항목이 많아 그 안에 넣으면 좁은 패널에서 확대 버튼
    // 자체가 밀려나 안 보이는 문제가 있었다 — title(space-between) 맨 끝에 따로 둔다.
    const title = pane.querySelector('.pane-title');
    if (title) title.appendChild(btn);
    else { btn.classList.add('overlay'); pane.appendChild(btn); }
  }
  $('#zoom-close').addEventListener('click', closeZoom);
  $('#zoom-modal').addEventListener('click', (e) => { if (e.target.id === 'zoom-modal') closeZoom(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && zoomState) closeZoom(); });
  window.addEventListener('resize', () => { if (zoomState) redrawZoomKind(zoomState.kind, zoomState.canvas); });
}

// ---- 저장/불러오기 ----
// 다른 탭에서 편집 중이면(tabLock 읽기 전용) 쓰지 않는다 — 3D 저장소의 디바운스 저장·flush 도 이 함수를 거친다
function persist() { tabLock.write('spec', () => { try { localStorage.setItem(LS_KEY, JSON.stringify(spec)); } catch {} projFile?.touched(); }); }
function load() { try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch { return null; } }
function downloadJson(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: /\.uds$/i.test(name) ? 'application/octet-stream' : 'application/json' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
// .uds·.json 저장 글 — 도면이 쓰는 사용자 Milky(비드 사양) 소재를 함께(2026-12-02 사용자). 열 때 DB 에 없으면 등록
function projectText() {
  const um = usedUserMilky(spec.mech3d?.parts, materialDb());
  return JSON.stringify(um.length ? { ...spec, userMilky: um } : spec, null, 2);
}
function applyProjectText(text) {
  spec = JSON.parse(text);
  if (spec.userMilky) { const db = materialDb(); if (db) restoreUserMilky(spec.userMilky, db); delete spec.userMilky; }
  migrate(spec);
  // 지금 메쉬와 다른 기구면 버리지 않고 보관(안내 띠) — 같은 기구 STEP 을 다시 불러오면 복원
  if (isBlankMech3d(spec.mech3d)) setBlankMech3d();
  else if (spec.mech3d && !(getMech3d() && matchesPending(spec.mech3d, partInfo(getMech3d().raw.parts)))) shelveMech3d();
  persist(); mount(); m3app.unmount(); applyMode(); schedule();
}
function importJson(e) {   // 파일 API 가 없는 브라우저 — 이름만 표시, 저장은 다운로드
  const f = e.target.files[0]; if (!f) return;
  e.target.value = '';
  if (/\.(stp|step)$/i.test(f.name)) { openStepFile(f); return; }   // 열기… = STEP 도
  openProjectFile(f).then(() => projFile?.opened(f.name)).catch((x) => alert(`프로젝트 열기 실패: ${x?.message ?? x}`));
}
// 통합 프로젝트 파일(.uds, 2026-11-12) — 프로젝트 + 기구·LED STEP 원본. 옛 .json = 프로젝트만(STEP 은 따로 다시 불러옴)
// STEP 도면은 반드시 함께(2026-11-13) — 원본이 없으면 덮어쓸 .uds 안의 도면을 되살리고, 그래도 없으면 저장하지 않음(머리 [STEP 원본 지정])
async function packProject(text, name, prev = null) {
  if (!/\.uds$/i.test(name)) return text;
  return bundleProject(spec, text, prev, undefined, undefined, stepFromScreen, m3app.resultsForFile());   // 시뮬레이션 결과도 함께(2026-11-22 사용자)
}
// STEP 원본이 없으면 화면에 보이는 형상(불러온 그대로의 부품 메쉬)을 STEP 으로 만들어 보관 — 묻지 않음(2026-11-13 사용자 결정).
// 부품 수정(크기·위치·형상)은 프로젝트 설정에 있어 열 때 다시 반영되므로 원본 메쉬(raw)로 만든다. 삼각형 근사라 원본보다 거침
const meshStepText = (parts) => new Promise((res, rej) => {
  const w = new Worker(new URL('./export/assembly-step-worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (ev) => { w.terminate(); if (ev.data.type === 'done') res(ev.data.stepText); else rej(new Error(ev.data.message)); };
  w.onerror = (e) => { w.terminate(); rej(new Error(e.message ?? 'STEP 만들기 실패')); };
  w.postMessage({ meshes: parts.map((p) => ({ positions: p.positions, triangles: p.triangles })) });
});
async function stepFromScreen(lack) {
  const M = spec.mech3d, raw = getMech3d()?.raw, made = [];
  for (const l of lack) {
    let parts = null;
    if (l.role === 'mech' && M && raw) { let off = 0; for (const s of sourcesOf(M)) { if (s.name === l.name) { parts = raw.parts.slice(off, off + s.parts); break; } off += s.parts; } }
    else if (l.role === 'led' && getLedMesh()) parts = getLedMesh().parts;
    if (!parts?.length) continue;
    try { await keepStepSource(l.role, new File([await meshStepText(parts)], l.name, { lastModified: Date.now() })); made.push(l.name); } catch { /* 못 만들면 저장 멈춤 표시 */ }
  }
  if (made.length && m3app.isMounted()) m3app.setStatus(`STEP 원본이 없어 화면 형상으로 만들어 함께 저장: ${made.join(', ')} (삼각형 근사)`);
}
setStepSourcePins(() => spec);
// [STEP 원본 지정] — 빠진 도면과 같은 이름의 STEP 을 골라 보관 → 바로 다시 저장
function pickMissingStep() {
  const lack = pickSources(spec).lack; if (!lack.length) { projFile.save({ version: false }); return; }
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.stp,.step'; inp.multiple = true;
  inp.onchange = async () => {
    const got = [...inp.files], wrong = [];
    for (const f of got) { const l = lack.find((x) => x.name.toLowerCase() === f.name.toLowerCase()); if (l) await keepStepSource(l.role, f); else wrong.push(f.name); }
    const still = pickSources(spec).missing;
    if (wrong.length || still.length) alert(`${wrong.length ? `이름이 다른 파일은 넣지 않음: ${wrong.join(', ')}
` : ''}${still.length ? `아직 필요한 STEP: ${still.join(', ')} (같은 이름의 파일)` : ''}`);
    projFile.save({ version: false });
  };
  inp.click();
}
async function openProjectFile(f) {
  m3app.setFileResults(null);
  if (!(await isBundle(f))) { applyProjectText(await f.text()); return; }
  const U = await unpackBundle(f);
  m3app.setFileResults(U.results);   // 저장된 결과 — 설계가 같으면 계산 없이 그대로(app.js fileSimSeed)
  stepReading = bundleReading(U.files);   // 설정(보관 띠)을 넣기 전에 '읽는 중' — 아래 STEP 저장(수 초)동안 '찾을 수 없음' 띠가 뜨던 문제(2026-11-17)
  applyProjectText(U.text);
  for (const s of U.files) await keepStepSource(s.role, s.file, s.gz);
  const mech = U.files.filter((s) => s.role === 'mech').map((s) => s.file), led = U.files.find((s) => s.role === 'led')?.file ?? null;
  const ledNow = async () => {   // 기구가 열린 뒤 — 같은 이름 LED STEP = 저장된 기준 LED 로 재인식
    for (let i = 0; i < 200 && !m3app.isMounted(); i++) await new Promise((r) => setTimeout(r, 100));
    if (led && getLedMesh()?.name !== led.name) m3app.importLed(led);
  };
  if ((!spec.mech3dPending && spec.mech3d) || !mech.length) { if (stepReading) { stepReading = null; renderPendingBanner(); } ledNow(); return; }   // 지금 메쉬가 같은 기구면 다시 읽지 않음(설정 없는 파일 = 새 기구로 읽음)
  const sw = mech.length > 1 ? new Worker(new URL('./engine/mech3d/mech3d-worker.js', import.meta.url), { type: 'module' }) : null;   // 여러 STEP = Worker 하나로(엔진 로드 한 번)
  const next = (k) => { stepReading = { name: mech[k].name, size: mech[k].size }; renderPendingBanner(); importMech3d(mech[k], ledNow, { onMore: () => next(k + 1), worker: sw }); };   // 여러 파일 = 저장 순서대로
  next(0);
}
// 열기…로 고른 기구 STEP(2026-12-14) — 도면이 열려 있으면 닫고 이 STEP 으로 새로 시작(부품 추가 = 가져오기 › 기구 STEP)
function openStepFile(f) {
  if ((spec.mech3d || spec.mech3dPending) && !confirm(`지금 프로젝트를 닫고 '${f.name}' 로 새로 시작할까요?\n(지금 도면에 부품을 더하려면 파일 › 가져오기 › 기구 STEP)\n파일로 저장하지 않은 작업은 사라집니다`)) return;
  projFile?.clear(); m3app.setFileResults(null); m3app.unmount(); spec.mech3d = null; spec.mech3dPending = null; spec.mode = 'mech3d'; persist(); applyMode();
  importMech3d(f);
}
async function openProject() {
  try { if (await projFile.open()) return; } catch (x) { alert(`프로젝트 열기 실패: ${x?.message ?? x}`); return; }
  $('#file-import').click();
}
// 프로젝트 파일 이름·저장 상태(머리) + 탭 제목
let projFile = null;
function renderProjFile(st) {
  if (st.err) reportError('파일', `파일 저장 실패: ${st.err}`);
  const el = $('#proj-file'); if (!el) return;
  const d = projectFileLabel(st);
  el.dataset.kind = d.kind; el.title = d.title ?? (st.hasFile ? '이 파일에 실시간 저장됨' : '파일 › 다른 이름으로 저장 — 고른 파일에 실시간 저장');
  el.querySelector('[data-pf="name"]').textContent = d.name;
  { const n = el.querySelector('[data-pf="st"]'); n.textContent = d.status; n.title = d.status; }   // 좁은 화면에서 … 로 잘려도 마우스를 올리면 전체
  const b = el.querySelector('[data-pf="act"]'); b.hidden = !d.action; b.textContent = d.actionText ?? ''; b.onclick = () => { m3app.flush(); if (d.action === 'regrant') projFile.regrant(); else if (d.action === 'pickStep') pickMissingStep(); else projFile.saveAs(); };
  document.title = `${d.name} — Uniform Design Simulator`;
}
function setupProjectFile() {
  const mechName = () => String(spec?.mech3d?.name ?? spec?.mech3dPending?.name ?? 'uds-project').replace(/\.(stp|step)$/i, '');
  projFile = createProjectFile({ getText: () => projectText(), onOpen: (f) => openProjectFile(f), onOther: (f) => openStepFile(f), read: (f) => f, pack: packProject, extra: () => `${sourcesKey(spec)}|${m3app.resultsStamp()}`, onState: renderProjFile, suggest: () => `${mechName()}.uds`, names: { get: () => { try { return sessionStorage.getItem('uds.proj.name'); } catch { return null; } }, set: (v) => { try { if (v) sessionStorage.setItem('uds.proj.name', v); else sessionStorage.removeItem('uds.proj.name'); } catch {} } }, download: downloadJson });
  onStepSourcesChange(() => projFile?.touched());   // STEP 원본 압축이 끝나면 통합 파일에도
  window.addEventListener('keydown', (e) => {   // 어느 칸에 있어도(브라우저의 페이지 저장 대신)
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyO') { e.preventDefault(); openProject(); return; }   // 파일 › 열기…(2026-12-14)
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyS') return;
    e.preventDefault(); m3app.flush();
    if (e.shiftKey) projFile.saveAs(); else projFile.save();
  });
  if (freshStart) projFile.clear(); else projFile.restore();   // 새로 시작이면 지난 파일에 이어 쓰지 않음(핸들도 지움)
}

function mount() {
  buildForm();
  buildLevels($('#levels'), spec, onToggleLevel, onLevelParam);
  $('#heat-render').onclick = renderHeat;
  const auto = $('#heat-auto');
  auto.checked = autoHeat;
  auto.onchange = () => { autoHeat = auto.checked; if (autoHeat) renderHeat(); };
  // 히트맵 단위 select = 목표 판정기준(goal.metric) select와 항상 같은 값. 여기서 바꾸면
  // 판정기준 자체가 바뀌므로(솔버 재탐색 필요) schedule()로 전체 재계산한다.
  heatUnit = spec.goal.metric === 'lumin' ? 'lumin' : 'illum';
  const unitSel = $('#heat-unit');
  unitSel.value = heatUnit;
  unitSel.onchange = () => { syncMetric(unitSel.value); forceHeatOnNextRun = true; schedule(); };
  const coneInput = $('#heat-cone');
  coneInput.value = heatConeDeg;
  coneInput.oninput = () => {
    heatConeDeg = Math.min(90, Math.max(0, parseFloat(coneInput.value) || 10));
    if (heatUnit === 'lumin') renderHeat();
  };
  updateHeatTitle();
}

// 구버전 저장값 보정
function migrate(s) {
  s.mode = 'mech3d'; delete s.flatChosen;   // 3D 가 메인 화면(v3) — 실행·불러오기는 늘 3D 로 시작, 평판(초기 검토)은 그 자리에서 고를 때만
  s.levels ??= {};
  for (const l of [1, 2, 3, 4, 5]) {
    const cur = s.levels[l] || {};
    const def = LEVEL_DEFAULTS[l];
    s.levels[l] = Object.fromEntries(Object.keys(def).map((k) => [k, k in cur ? cur[k] : def[k]]));
  }
  s.levels[1].on = true;   // L1(몸체두께)은 필수 입력바 항목 — 더 이상 개별 토글이 없다
  s.preview ??= structuredClone(DEFAULT_SPEC.preview);
  if (s.preview.level == null) s.preview.level = 3;
  s.body ??= structuredClone(DEFAULT_SPEC.body);
  s.body.shape ??= structuredClone(DEFAULT_SPEC.body.shape);
  s.mode ??= 'flat';
  s.mech3d ??= null;
  if (s.mech3d) migrateMech3d(s.mech3d);
  s.mech3dPending ??= null;   // 메쉬(IndexedDB)를 잃은 3D 설정 보관 — 같은 기구 STEP 을 다시 불러오면 복원
  if (s.mech3dPending) migrateMech3d(s.mech3dPending);
  // ver<10 저장값은 판정제외 마진 5% 를 품고 있어 새 기본(0 = 타겟 전체 판정)을 덮어쓴다 —
  // 마진과 오버행 설정을 버리고 현재 기본값으로 시작한다. ver 10 에서 사용자가 직접 넣은 값은 유지.
  if (!(s.ver >= 10)) {
    if (s.opt) { delete s.opt.maxOverhang; delete s.opt.maxOverhangMm; }
    if (s.goal) delete s.goal.edgeMargin;
  }
  // ver<13: L2 Milky 정의 변경(1~10 휴리스틱 → 0~10 소재 산란 성능, spec §4). 구 모델의 투과율과 같은
  // 차폐율이 되도록 변환하고 9.0 으로 상한(구 milky 10 이 신 눈금에서 완전 차폐로 바뀌지 않게).
  if (!(s.ver >= 13) && s.levels?.[2]) {
    const m = s.levels[2].milky ?? 1;
    s.levels[2].milky = migrateMilkyV13(m);
    s.levels[2].pcb ??= '혼재';
    if (m > 1) s._l2MigrationNote = true;
  }
  // ver<14: Milky 눈금 A(2026-11-20, 사용자 결정) — 같은 차폐율이 2배 숫자(10 = 50% 가림). 같은 소재가 유지되도록 ×2.
  // 이전 5 초과(50% 넘게 가림)는 새 눈금에 없어 10 으로 — 그런 부품이 있으면 1회 안내
  if (!(s.ver >= 14)) {
    const capped = [];
    const x2 = (m, name) => { const v = Math.round((+m || 0) * 2 * 1000) / 1000; if (v > 10) capped.push(name); return Math.min(10, v); };
    if (s.levels?.[2] && s.levels[2].milky != null) s.levels[2].milky = x2(s.levels[2].milky, 'L2 확산판');
    for (const p of s.mech3d?.parts ?? []) if (p?.material?.kind === 'milky' && p.material.milky != null) p.material = { ...p.material, milky: x2(p.material.milky, p.name ?? '부품') };
    if (capped.length) s._milkyScaleNote = capped;
  }
  s.ver = DEFAULT_SPEC.ver;
  // opt.pitchMin은 UI로 편집하지 않는 내부 보조 하한값 — 구버전 저장값(예: 6mm 고정)이
  // LED 크기 기반 최소 피치를 덮어쓰지 않도록 항상 현재 기본값으로 갱신
  s.opt = { ...DEFAULT_SPEC.opt, ...(s.opt || {}), pitchMin: DEFAULT_SPEC.opt.pitchMin };
  s.goal = { ...DEFAULT_SPEC.goal, ...(s.goal || {}) };
}

// ---- 시작 ----
// 탭 동시 편집 잠금(src/ui/tab-lock.js): 이미 다른 탭이 열려 있으면 이 탭은 읽기 전용(저장 안 함, 화면 조작·계산은 됨).
// [이 탭에서 편집하기] → take 알림(다른 탭은 읽기 전용, 예약된 디바운스 저장도 무시됨) → 세션 플래그를 남기고
// 새로고침해 최신 저장값을 다시 읽은 뒤 편집 탭으로 시작한다(그 사이 연 탭도 시작 시 take 로 읽기 전용).
// 프로그램을 새로 열면 브라우저에 남은 프로젝트를 불러오지 않음 — 새로고침만 이어서(2026-11-05)
const freshStart = isFreshStart(sessionStorage, performance.getEntriesByType('navigation')[0]?.type);
let leaveOk = false;   // 프로그램이 스스로 새로고침할 때는 나가기 확인을 띄우지 않음(같은 탭이라 작업이 이어짐)
const TAKE_FLAG = 'uds.tab.take';
let takeOnStart = false;
try { takeOnStart = sessionStorage.getItem(TAKE_FLAG) === '1'; sessionStorage.removeItem(TAKE_FLAG); } catch {}
const tabLock = createTabLock({
  channel: openChannel(window), takeOnStart,
  id: Date.now().toString(36).padStart(10, '0') + '-' + Math.random().toString(36).slice(2, 8),
  onChange: (role) => { $('#tab-lock').hidden = role !== 'readonly'; if (role !== 'editor') $('#tab-changed').hidden = true; },
});
// take 는 새로고침 뒤(takeOnStart)에 알린다 — 여기서 먼저 편집 탭이 되면 pagehide flush 가 이 탭의
// 오래된 메모리 설정을 써 버리므로, 이 탭은 읽기 전용인 채로 떠난다.
$('#tab-lock [data-take]').onclick = () => {
  try { sessionStorage.setItem(TAKE_FLAG, '1'); } catch {}
  leaveOk = true; location.reload();
};
$('#tab-lock [data-reload]').onclick = () => { leaveOk = true; location.reload(); };
$('#tab-changed [data-reload]').onclick = () => { leaveOk = true; location.reload(); };
$('#tab-changed [data-close]').onclick = () => { $('#tab-changed').hidden = true; };
// 편집 탭인데 다른 탭이 설정 키를 바꿈(잠금 이전 버전 탭·비정상 종료 뒤 등) — 막지 않고 안내만
window.addEventListener('storage', (e) => { if (e.key === LS_KEY && tabLock.canWrite()) $('#tab-changed').hidden = false; });
// L2 산란 응답표(≈4MB) 로드·자체검증 — 실패해도 앱은 뜨고 L2 결과만 "신뢰 불가"로 표시된다.
$('#timing').textContent = 'L2 산란 응답표 로드 중…';
await initL2(browserLoader());
// 실측소재 DB: 공용(data/materials-db.json, git 공유) + 사용자(브라우저 저장)
{
  const MAT_KEY = 'uds.materials.v1';
  let base = [], user = [];
  try { base = (await (await fetch('./data/materials-db.json')).json()).entries ?? []; } catch { base = []; }
  try { user = JSON.parse(localStorage.getItem(MAT_KEY) || '[]'); } catch { user = []; }
  setMaterialDb(createDb(base, user, (list) => tabLock.write(MAT_KEY, () => { try { localStorage.setItem(MAT_KEY, JSON.stringify(list)); } catch {} })));
}
// 반사 소재 DB(spec P4 §2.3e): 공용(data/reflect-db.json) + 사용자(브라우저 저장) — 3D 모드 ctx.reflectDb()
{
  const REFL_KEY = 'uds.reflect.v1';
  let base = [], user = [];
  try { base = (await (await fetch('./data/reflect-db.json')).json()).entries ?? []; } catch { base = []; }
  try { user = JSON.parse(localStorage.getItem(REFL_KEY) || '[]'); } catch { user = []; }
  reflectDb = createReflectDb(base, user, (list) => tabLock.write(REFL_KEY, () => { try { localStorage.setItem(REFL_KEY, JSON.stringify(list)); } catch {} }));
}
spec = (freshStart ? null : load()) || structuredClone(DEFAULT_SPEC);
migrate(spec);
if (freshStart) persist();   // 지난 프로젝트를 저장값에서도 지움 — 안 그러면 새로고침 때 되살아남(다른 탭이 편집 중이면 저장하지 않음)
if (spec.mode === 'mech3d') m3app.warmWorkers({ dbLists, l2Raw });   // 3D 계산 Worker 를 먼저 띄움(몸체·기구 복원과 겹치게)
// 불러온 L3 몸체 복원(IndexedDB) — 없으면 평판으로 되돌림
if (spec.body.shape.source === 'step' && !(await loadBodyIDB({ flipZ: spec.body.shape.flipZ, rot: spec.body.shape.rot }))) {
  spec.body.shape = structuredClone(DEFAULT_SPEC.body.shape);
}
// 3D 기구 복원(IndexedDB) — 메쉬가 없으면 설정은 보관(mech3dPending, 안내 띠)하고 평판 모드로
if (isBlankMech3d(spec.mech3d)) setBlankMech3d();
else if (spec.mode === 'mech3d' && spec.mech3d && !(await loadMech3dIDB())) { shelveMech3d(); persist(); }
if (spec.mech3d?.light?.step) await loadLedIDB();   // 검증은 m3app.mount 에서
loadStepSources().then(() => projFile?.touched?.());   // .uds 에 넣을 STEP 원본(지난 세션에 불러온 것)
// 평판 계산 Worker — 평판 모드로 시작할 때만 지금 만든다(3D 모드면 평판 계산이 처음 필요할 때 run() 이 만든다)
if (spec.mode !== 'mech3d') startSolver();
mount();
setupZoom();
setupHeatPick();
setupMenubar();
installErrorLog({ context: () => m3app.errorContext() });
setupProjectFile();
window.addEventListener('resize', schedule);
// 3D 모드 디바운스 저장 마저 쓰기(탭 닫기·새로고침·모바일 백그라운드)
window.addEventListener('pagehide', () => m3app.flush());
window.addEventListener('beforeunload', (e) => {
  m3app.flush();
  if (!leaveOk && shouldWarnClose(!!(spec?.mech3d || spec?.mech3dPending), projFile?.state())) { e.preventDefault(); e.returnValue = ''; }   // 저장 안 한 프로젝트 — 브라우저가 나가기 확인을 띄움(문구는 브라우저 고정)
});
forceHeatOnNextRun = true;   // 첫 계산에 히트맵 포함
applyMode();
document.body.classList.remove('booting');   // 시작 화면 가림 해제 — 모드가 정해지기 전 예전(평판) 화면이 잠깐 보이지 않게
// 프로젝트 없는 첫 실행 = 시작 화면(기존 파일 / 예제) — 예제를 자동으로 열어 계산하지 않음(2026-11-05)
schedule();
