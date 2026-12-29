import { bulkPlan } from './bulk-properties.js';
// 3D 기구 모드 화면(CAD식) — spec 2026-10-15 m3-cad-ui §2·§3.
// main.js 는 mount(ctx) / unmount() / setStatus(t) / flush() / isMounted() 만 부른다.
// 저장 상태 = ctx.mspec(spec.mech3d), 세션 상태 = store.session. 흐름: store.update(tag) → onChange(tag)
//   observe → 관측 라인 다시 인식 · 물리 태그 → 점진 계산 재시작 · 기하 점검 태그 → 점검 ①②③ · target → 판정만 다시. 모두 다시 그림.
// 점진 계산 갱신(1초마다)은 store 알림 없이 결과 패널·상태 띠·색지도만 다시 그린다(입력 중 속성 패널이 다시 그려지지 않게).
import { getMech3d, getLedMesh, setLedMesh, saveLedIDB, applyPartMods, redetectContacts } from '../../engine/mech3d/runtime.js';
import { createMonitor } from './monitor.js';
import { reportError, logQuiet, noteError } from '../error-log.js';
import { ledChange, ledDeltaText, ledDeltaXYZ, pitchOf } from './led-change.js';
import { installCommitInputs } from './commit-input.js';
import { createHistory } from './history.js';
import { cadChangeRows, cadChangeTxt, stampMatFirst } from './cad-change.js';
import { translationOf, stepHowNote } from '../../export/brep-match.js';
import { mountSplit, mountColSplit } from './pane-split.js';
import { findLeds, supportPart, emitterFaceAway, autoLedGroup, autoStepLeds, findPcbParts } from '../../engine/mech3d/led-detect.js';
import { loadClear, saveClear, clearExportJson, clearImport, parseMaterialFile } from '../../model/material-io.js';
import { newStepMaterialPlan } from '../../engine/mech3d/auto-material.js';
import { materialSetup } from './material-setup.js';
import { assumedMaterialText } from '../../engine/mech3d/material-pick.js';
import { partName, partNames, matchSurface, surfaceKinds, setPartMaterial, setPartMaterialParam, userMaterialPart, syncPcb, setPcbOff, pcbAllOff, setPcbR, pcbPickPlan, pcbNames, clampPcbPct, CLEAR_BASE, applyClearEntry, clearEntryFromForm, editClearEntry, syncClearParts } from '../../engine/mech3d/materials.js';
import { userMilkyEntry, isUserMilky, beadText, usedUserMilky, restoreUserMilky } from '../../model/user-milky.js';
import { beadMaterial } from '../../engine/l2/mie-preset.js';
import { MILKY_UI_MAX } from '../../engine/l2/material.js';
import { lineFromData, lightData, obsDirection, widthDirection, ledRowAxis } from '../../engine/mech3d/line.js';
import { tallyGeometry, tallyStats, fineGain, autoCells, autoWidthCell, edgeOf, quickErr, QUICK_SE, obsDist } from '../../engine/mech3d/tally.js';
import { isUntraced, tracedParts } from '../../engine/mech3d/scene3d.js';
import { bounds } from '../../engine/mech3d/mesh.js';
import { runGeomChecks, checkInterference, offSupport, boxTravel, checkLeak } from '../../engine/mech3d/checks.js';
import { createStore, PHYSICS, GEOM_CHECK, PERSIST_TAGS, physicsKey } from './store.js';
import { lumFor, createProgressive, photonCap, fmtProg, interactOverlap, slowPortText, previewWanted, seedToJson, seedFromJson } from './progressive.js';
import { createPool } from './pool.js';
import * as L from './leds.js';
import { afterPaint, onlyParts } from '../after-paint.js';
import { buildObsOverlay, cellColors, extractFaces, mapMinCell, mapMaxCell, obsPoint, startSection, paletteCss } from './colormap.js';
import { mountCommandBar, obsCmd, stepState } from './command-bar.js';
import { removeParts, restoreParts } from '../../engine/mech3d/part-remove.js';
import { overlayKey, obsCentroid } from '../obs-geom.js';
import { treeCtxItems as treeCtxItemsP, matchingParts, renderFeatureTree, toggleVisibility, viewKeep, togglePcb, makeGroup, ungroup, groupMembers, rangeSelect, obsFacesAfterClick, sameFacePick, removeFromGroups, viewCtxItems, showCtxMenu, toggleLed, ledFoldDefault, untraceItem, hideAllParts, viewNavItems } from './feature-tree.js';
import { mountSplitter, mountDockSplitter, mountFacSplitter, mountKpiAlign } from './splitter.js';
import { createOptDash, createSimDash, simPct, traceFrac, verifyCreep, VERIFY_SCALE, verifyText, histAfterRestore, symNote } from './opt-dash.js';
import { geomQuery, geomLimit, geomClash } from './geom-client.js';
import { renderPropertyPanel } from './property-panel.js';
import { optCtl, rerunAsk } from './run-ctl.js';
import { judgeStats, missWatch, fmtJudge, fmtMilky } from '../../engine/mech3d/tally.js';
import { watchNumInputs } from './num-fit.js';
import { meshInfo, clearDbHtml, clearAddFormHtml, reflAddFormHtml, wireMaterialDb, dbFormState, setPartTab } from '../mech3d-panel.js';
import { isAdmin } from '../../model/admin.js';
import { renderAdvanced } from '../l2-advanced.js';
import { defaultRowGap, renderReflDb, setLpTab, refreshObsNow, refreshLedLum, judgeSize } from '../mech3d-light-panel.js';
import { positionsFromLayout, addPosition, alignPositions } from '../../engine/mech3d/led-edit.js';
import { createResultsPanel, coarseHint } from './results-panel.js';
const SHOW_TREND = false;   // 결과판 계산 추이 그래프(2026-11-23 사용자 — 일단 숨김)
import { renderStatusBar, leakText } from './status-bar.js';
import { createAdRunner, resumable } from './autodesign-run.js';
import { renderAutoPanel, scopePresets, seedFits, milkyTable, stageAvailability, clampCap, overallFrac, etaText, reusableCurrent, defaultHousingPart, applyDz, applyFinish, capDefault, nextFinish, finishText, shapeText, tileConfigHtml, AD_ITEMS, resultStageFlags, histFromRun, mergeHist, stageEffects, factorResult, adToFile, adFromFile, gridUndo, restoreGrid, thumbMap, reviewFlow } from './autodesign-panel.js';
import { ledHeightRange, heightCandidates, catalogOf, finishCandidatesFor, setReflMaterial, partFinishEdit } from '../../engine/mech3d/housing-led.js';
import { migrateFinishCatalog, reflectPatch, copyAsUser, entryFromForm, addSamples, parsePercents, uniqueReflId } from '../../model/reflect-db.js';
import { detectCavity, ringMesh, ringInputs } from '../../engine/mech3d/ring-cavity.js';
import { intersectRay } from '../../engine/mech3d/bvh.js';
import { ringPlan, runAutoDesign, shapeTotal, shapeBudget, sameDesign } from '../../engine/mech3d/autodesign.js';
import { milkyRows, milkyTraceOpts, MILKY_STEADY_SE } from '../../engine/mech3d/milky-search.js';
import { detectSym, ledsSW, symStats, symInfo } from '../../engine/mech3d/symmetry.js';
import { candidateGrid } from '../../engine/mech3d/basis.js';
import { ledAtS, clampRowGap, rowGapOptions, rowGapsFit, rowGapNeeds, wrapS, rowsSpacing, maxLedsOnLine } from '../../engine/mech3d/placement.js';
import { virtualEmittersAt, stepRefEmitter, ledMounts, xyPositions } from '../../engine/mech3d/virtual-leds.js';
import { rw4, rowWs } from '../../engine/mech3d/layout-solver.js';
const ROWS_MAX = 8;   // ① 위치/개수 N열 상한(2026-11-25 사용자 — 폭 미달이면 2열에서 멈추지 않고 계속, 실제 한도는 폭·LED 몸체)
import { LOAD_LABEL } from '../../engine/shape/step-load-plan.js';
import { partLook, lineLook } from './part-look.js';
import { comparePair } from './compare-pair.js';
import { guideOf, renderGuide as drawGuide } from './guide.js';
import { mapShape, faceShape } from './map-shape.js';
import { screenPlane, buildScreenOverlay } from './screen-plane.js';
import { caseKey, caseCand, caseFp, mergeCaseRows } from './shape-cases.js';
import { sectionPair, heightsFor, deformPart, refinedFor, minThickness, pathFromLine, swOnPath, ledEll, lineVarH, splineInput, partFrame, shapeReferenceFrame, bumpCenters, fieldThickness, clampField, fieldRoom, lensCandidates, swingCandidates, edgeCandidates, sideLitEnds, wedgeCandidates } from '../../engine/mech3d/shape-opt.js';
import { interferenceKeys, newInterference, travelDistance } from '../../engine/mech3d/clearance.js';
import { pacer } from '../../engine/mech3d/yield.js';
import { scaleMoveMesh, isIdentityXform } from '../../engine/mech3d/xform.js';
import { defaultChecks, setLumOn } from '../../engine/mech3d/defs.js';
import { validAdjust } from '../../engine/mech3d/led-adjust.js';
import { beamSpec, syncFlux, setLedBright, setLedUnit, ledOfHit, ledClashItems, dropStaleAdjust, setLedAdjust, pcbNodeOfHit, ledMark } from './led-select.js';
import { obsSelected } from './obs-pick.js';
import { keepStepSource } from '../step-sources.js';
import { viewBarHtml, oppositeView, baseView, rightInset } from './view-bar.js';
import { isFitKey } from './cam-nav.js';
import { nameIndices, mergeNames } from './path-names.js';   // 광경로 이름표 자리
import { readTheme, nextTheme, applyPageTheme, THEME_KEY } from '../theme.js';
import { openDiffusionModelDlg } from './diffusion-model-dlg.js';
import { trustRows, trustLabel } from '../../model/diffusion-model.js';

const $ = (s) => document.querySelector(s);
// 보기 방향 단추 = 3D 위 보기 막대(view-bar.js)
let A = null;       // 마운트 상태 { ctx, store, pool, prog, view, results, cmd, ... }
let viewP = null;   // 3D 뷰는 한 번만 만든다(같은 캔버스에 WebGL 문맥을 다시 만들지 않음)
// 계산 Worker 풀도 한 번만 — 3D↔평판 전환·다시 마운트에도 유지(Worker 시작·L2 표 적재 수 초 방지). resetWorkers() 로만 종료.
// sceneKey 는 모듈 전체에서 이어지는 번호 — 유지된 Worker 의 장면 캐시가 다른 마운트의 같은 이름과 섞이지 않게
let pool = null, sceneSeq = 0;
function getPool(ctx) {
  pool ??= createPool({ dbLists: ctx.dbLists, l2Raw: ctx.l2Raw ?? (() => null), onStatus: (t) => setStatus(t), onGpu: gpuBadge, onGpuNote: (t) => logQuiet('GPU', t) });
  gpuBadge(pool.gpu());
  return pool;
}
export function resetWorkers() { pool?.killAll('계산 Worker 초기화'); }
// 시작 시 미리 띄우기(main.js — 3D 모드로 열 때 IndexedDB·화면 준비와 겹쳐 Worker 모듈·L2 표를 적재)
export function warmWorkers(ctx) { getPool(ctx).warm(); }

export const isMounted = () => !!A;
// 소재 DB 가 밖(파일 메뉴)에서 바뀜 — 계산 Worker 의 실측 DB 갱신 · 부품 측정 투명 소재 맞춤 · 다시 그림
export function materialsChanged(msg) {
  if (!A) return;
  pool?.setDb(A.ctx.dbLists());
  const list = loadClear();
  A.store.update('material', (m, x) => { for (const e of list) m.parts = syncClearParts(m.parts, e.id, e); x.status = msg; });
}
export function adminChanged() { if (A) A.store.update('session', (_, x) => { x.status = isAdmin() ? '관리자 모드 켬 — 소재 DB 관리·숫자 물성 칸이 보임' : '관리자 모드 끔'; }); }
// 3D 화면 조작 구간(2026-11-18) — 늦은 계산 Worker 기록에 '그동안 조작했는지'. 최근 50개만
const interactIv = [];
function noteInteract(on) { const t = performance.now(), l = interactIv.at(-1); if (on) { if (!l || l[1] != null) interactIv.push([t, null]); if (interactIv.length > 50) interactIv.shift(); } else if (l && l[1] == null) l[1] = t; }
export function setStatus(t) { if (/실패|오류|응답 없음|시간 초과/.test(t ?? '')) reportError('작업', t); A?.store.update('session', (_, s) => { s.status = t; }); }
// 오류 기록에 함께 남길 '그때 하던 일' — 최적화 단계 · 계산 상태 · 도면 크기 · 장치
export function errorContext() {
  if (!A) return '3D 화면 아님';
  const s = A.prog?.snapshot?.(), g = pool?.gpu?.(), M = A.store.mspec;
  let tris = 0; try { for (const p of getMech3d()?.parts ?? []) tris += p.triangles.length / 3; } catch { tris = 0; }
  return [A.ad?.running ? `기구 최적화: ${String(A.ad.running.text ?? '').replace(/ · 남은.*/, '')}` : '', `계산 ${s?.state ?? '–'}${s?.photons ? ` · 광선 ${Math.round(s.photons / 1e4)}만` : ''}`, `부품 ${M.parts.length}개 · 삼각형 ${tris.toLocaleString()}`, `화질 ${M.observe.quality ?? 'low'}`, g?.ok ? `GPU ${g.name ?? ''}` : 'CPU'].filter(Boolean).join(' / ');
}
export function flush() { A?.store.flush(); }
export function importLed(file) { if (!A) return; if (A.store.mspec.light.kind !== 'step') A.store.update('light', (m) => { m.light.kind = 'step'; }); importLedStep(file); }   // 예제 프로젝트 — LED STEP 을 코드에서 불러옴(같은 이름이면 저장된 기준 LED 로 재인식)
// 상단 메뉴(main.js) → 3D 명령. 3D 화면이 아니면 false
export function command(id) {
  if (!A) return false;
  const h = cmdHandlers(), st = A.store, click = (sel) => document.querySelector(sel)?.click();
  switch (id) {
    case 'view:top': case 'view:front': case 'view:side': case 'view:iso': click(`#m3-views [data-view="${id.slice(5)}"]`); break;
    case 'theme': click('#m3-views [data-theme-toggle]'); break;
    case 'fit': h.onFit(); break;
    case 'section': h.onSection(); break;
    case 'show-all': st.update('view', (_, x) => { exitSolo(); x.hidden = []; x.hideLeds = false; x.hiddenLeds = []; x.hidePcb = false; }); break;
    case 'deselect': st.update('session', (_, x) => { x.sel = null; x.ledSel = null; x.pick = null; x.focusCheck = null; }); break;
    case 'led-pick': h.onLed(); break;
    case 'obs-pick': h.onObs(); break;
    case 'target': setLpTab('obs', 'basic'); st.update('session', (_, x) => { x.node = 'obs'; x.sel = null; x.ledSel = null; }); break;
    case 'calc': h.onToggleCalc(); break;
    case 'auto': adSetOpen(true); break;
    case 'export-mech': exportMechStep(); break;
    case 'export-led': exportLedStep(); break;
    case 'cad-change': openCadChange(); break;
    case 'undo': histStep('undo'); break;
    case 'redo': histStep('redo'); break;
    default: return false;
  }
  return true;
}
export const canUndo = () => !!A?.hist?.canUndo();
export const canRedo = () => !!A?.hist?.canRedo();
export const theme = () => { try { return readTheme(localStorage); } catch { return 'light'; } };
// 상단 바 ☀/☾ 단추 = '보기 › 어두운 화면' 메뉴 = 3D 보기 단추 — 셋 다 같은 동작. 3D 화면이 아직 없으면 화면 색만 바꿈
export function toggleTheme() {
  const b = document.querySelector('#m3-views [data-theme-toggle]');
  if (b) { b.click(); return; }
  const t = nextTheme(theme()); try { localStorage.setItem(THEME_KEY, t); } catch {} applyPageTheme(document, t);
}
// 3D 기구·LED STEP 내보내기 — 부품마다 가장 정확한 모양으로 한 파일(src/export/brep-step.js)
let mechStepBusy = false;
const stepBase = (n, d) => String(n ?? d).replace(/\.(stp|step)$/i, '').replace(/[/\\:*?"<>|]/g, '_');
// 원본 곡면(2026-12-14 3-2): 바꾸지 않은 부품 = 원본 STEP 솔리드 · 크기·위치 = 원본 + 정확한 변환 · 형상 = B-스플라인 맞춤 · 나머지 = 삼각형(완료 알림에 이름)
const boxInfo = (m) => { const b = bounds(m.positions); return { lo: [b[0], b[1], b[2]], hi: [b[3], b[4], b[5]], center: [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2) }; };
async function exportMechStep() {
  const rt = getMech3d();
  if (!rt || mechStepBusy) return;
  const M = A.store.mspec;
  const parts = rt.parts.map((m, i) => {
    const raw = rt.raw?.parts?.[i], p = M.parts[i], xf = isIdentityXform(p?.xform) ? null : p.xform, info = raw ? boxInfo(raw) : {};
    let spline = null;
    if (raw && p?.shapeMod) { const base = xf ? scaleMoveMesh(raw, xf, info.center) : raw; try { spline = splineInput(base, heightsFor(base, p.shapeMod.frame, p.shapeMod.cell), p.shapeMod); } catch { /* 삼각형으로 */ } }
    return { src: raw ? { volume: raw.volume ?? null, lo: info.lo, hi: info.hi } : null, center: info.center, xform: xf, spline, mesh: { positions: m.positions, triangles: m.triangles } };
  });
  let sources = []; try { sources = ((await A.ctx.stepTexts?.('mech')) ?? []).filter(Boolean); } catch { sources = []; }
  exportBrep({ sources, parts }, '3D 기구', stepBase(M.name, 'mech'), partNames(M.parts));
}
function exportBrep(data, label, name, names) {
  if (mechStepBusy) return;
  const w = new Worker(new URL('../../export/brep-step-worker.js', import.meta.url), { type: 'module' });
  mechStepBusy = true;
  const end = () => { w.terminate(); mechStepBusy = false; };
  setStatus(`${label} STEP 생성 중… 부품 ${data.parts.length}개${data.sources.length ? ' · 원본 곡면 사용' : ' · 원본 STEP 없음 — 삼각형 근사'}`);
  w.onmessage = (ev) => {
    if (ev.data.type === 'done') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ev.data.stepText], { type: 'application/step' })); a.download = `${name}-uds.stp`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); setStatus(`${label} STEP 내보내기 완료 — ${stepHowNote(ev.data.how, names)}`); }
    else setStatus(`STEP 실패: ${ev.data.message}`);
    end();
  };
  w.onerror = (e) => { setStatus(`STEP 실패: ${e.message ?? e}`); end(); };
  w.postMessage(data);
}
// LED STEP Export — 지금 배치(옮기기·개수 편집 반영)의 PCB·LED 를 도면 좌표 그대로
export const canExportLed = () => !!A && A.store.mspec.light.kind === 'step' && !!getLedMesh();
async function exportLedStep() {
  if (!canExportLed()) return;
  const M = A.store.mspec, parts = L.stepLayout(M, A.store.session.line)?.parts?.filter(Boolean) ?? [];
  if (!parts.length) { setStatus('내보낼 LED 가 없음'); return; }
  // 원본 곡면(2026-12-14 3-2): 배치된 LED·PCB 가 LED STEP 원본 부품을 옮기기만 한 것이면 원본 솔리드 + 이동, 아니면(늘린 PCB 등) 삼각형
  const raw = L.stepLayout(M, null)?.parts ?? [];
  const data = parts.map((m) => {
    for (const r of raw) { const t = r && translationOf(r, m); if (t) { const bi = boxInfo(r); return { src: { volume: r.volume ?? null, lo: bi.lo, hi: bi.hi }, center: [0, 0, 0], xform: { offset: t }, mesh: { positions: m.positions, triangles: m.triangles } }; } }
    return { src: null, mesh: { positions: m.positions, triangles: m.triangles } };
  });
  let sources = []; try { sources = ((await A.ctx.stepTexts?.('led')) ?? []).filter(Boolean); } catch { sources = []; }
  exportBrep({ sources, parts: data }, 'LED', `${stepBase(M.light.step?.name, 'led')}-layout`, parts.map((_, i) => `LED·PCB ${i + 1}`));
}
// 제목 옆 계산 장치 표시 — GPU 사용 중 / CPU 만(GPU 없음·실패). g = pool.gpu(): null = 확인 중
function gpuBadge(g) {
  if (g && !g.ok && g.error && g.error !== '설정에서 끔') {
    if (!/다시 켜기 실패/.test(g.error)) reportError('GPU', g.error); else noteError('GPU', g.error);
    if (g.max) noteError('GPU', g.retry ? `CPU 로 계산 중 · GPU 다시 켜는 중(${g.retry}/${g.max})` : 'GPU 다시 켜기를 모두 씀 — CPU 로 계속');
  }
  if (g?.recovered) { noteError('GPU', `GPU 복구됨(${g.recovered}번째 시도) — 다시 GPU 로 계산`, true); setStatus('GPU 복구됨 — 다시 GPU 로 계산'); }
  const el = document.getElementById('gpu-badge'); if (!el) return;
  const cores = pool?.cpuWorkers?.() ?? Math.max(1, Math.min(15, (navigator.hardwareConcurrency ?? 4) - 1));
  el.hidden = false;
  el.className = `gpu-badge ${g?.ok ? 'on' : ''}`;
  el.textContent = !g ? 'GPU 확인 중…' : g.ok ? '⚡ GPU 사용' : g.retry ? `CPU 계산 · GPU 복구 중 ${g.retry}/${g.max}` : 'CPU 계산';
  el.title = !g ? '계산 장치 확인 중' : g.ok ? `GPU 가속 사용 중: ${g.name ?? 'GPU'} + CPU ${cores}코어` : `GPU 사용 안 함${g.error ? ` (${g.error})` : ' (GPU 없음)'} — CPU ${cores}코어로 계산`;
}
globalThis.__m3 = () => A;   // 브라우저 점검용: __m3().prog.snapshot(), __m3().timing, __m3().checks

function getView() {
  viewP ??= import('../mech3d-view.js').then(({ createMech3dView }) => {
    const v = createMech3dView($('#mech3d-canvas'), { onPick: (s) => {
      if (!A) return;
      pickingView = true;
      try { onPick(s); } finally { pickingView = false; }
    }, onContext: (c) => { if (A) onViewContext(c); }, gizmo: $('#m3-axes'), rightInset: () => rightInset($('#mech3d-canvas')?.getBoundingClientRect(), $('#m3-views')?.getBoundingClientRect()), onTurn: () => { if (A) syncDirBtns(); }, onRestored: () => { setStatus('3D 화면 복구됨 — 그대로 이어서 쓰면 됩니다'); if (A) renderView(); }, onInteract: (on) => { noteInteract(on); pool?.setInteractive?.(on); },
      onLost: () => { const n = getMech3d()?.combined?.partOf?.length ?? 0; reportError('3D 화면', `3D 화면 끊김 — 그래픽 메모리 부족으로 보임(삼각형 ${Math.round(n / 1e4)}만 개)`); setStatus(`3D 화면이 끊겨 도면이 안 보임 — 그래픽 메모리 부족으로 보임(삼각형 ${Math.round(n / 1e4)}만 개). 다른 프로그램·탭을 닫고 새로고침하세요`); } });
    const el = $('#m3-views');
    el.innerHTML = viewBarHtml();
    el.querySelector('[data-fit]').onclick = () => v.fitAll();
    const goView = (k) => { v.setView(k); A?.store.update('view', (_, s) => { s.view = k; }); };
    el.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => goView(b.dataset.view); });
    el.querySelector('[data-flip]').onclick = () => { const o = oppositeView(A?.store.session.view); if (o) goView(o); };   // 반대 = 지금 방향의 짝(다시 누르면 돌아옴)
    // 3D 배경 밝게/어둡게 — 보는 사람별 편의 설정(새로고침해도 유지)
    const tb = el.querySelector('[data-theme-toggle]'), vp = $('#mech3d-canvas').parentElement;
    const applyTheme = (t) => { v.setTheme(t); vp.dataset.theme = t; const wr = $('#mech3d-wrap'); if (wr) wr.dataset.theme = t; applyPageTheme(document, t); tb.textContent = t === 'dark' ? '☀ 밝게' : '☾ 어둡게'; tb.setAttribute('aria-pressed', String(t === 'dark')); tb.title = '화면 밝게/어둡게(3D 배경 포함)'; };
    el.querySelector('[data-solid]').onclick = () => setDisplayMode('solid');
    el.querySelector('[data-section]').onclick = () => command('section');
    el.querySelector('[data-solo]').onclick = toggleSolo;
    el.querySelector('[data-xray]').onclick = () => setXrayOn(!xrayOn());
    el.querySelector('[data-lines]').onclick = () => setLinesOn(!linesOn());
    el.querySelector('[data-paths]').onclick = () => setPathsOn(!pathsOn());
    el.querySelector('[data-obs]').onclick = () => setObsOn(!obsOn());
    applyTheme(theme());
    tb.onclick = () => { const t = nextTheme(v.theme()); try { localStorage.setItem(THEME_KEY, t); } catch {} applyTheme(t); };
    return v;
  });
  return viewP;
}

// ---- 마운트 ----
// 반사 소재표 행 = 반사 소재 DB(없으면 기본 소재표)
const reflCat = () => catalogOf(A?.ctx.reflectDb?.() ?? null);
let monitor = null;   // ⑤ 기구 최적화 창 — 화면(DOM) 하나에 하나, 기구가 바뀌어도 유지
export async function mount(ctx) {
  installCommitInputs();
  mountSplitter(document.querySelector('.m3-main'));   // 좌·우 창 폭 끌어서 조절(한 번만 붙음)
  mountKpiAlign(document.getElementById('m3-kpi'), document.querySelector('.m3-right'));   // 결과 요약 칸 = ④ 결과창 폭(2026-12-21 사용자)
  mountDockSplitter(document.querySelector('#m3-dock'), document.querySelector('#mech3d-wrap'));   // 아래 칸 높이 조절
  // ⑤ 기구 최적화 창(떠 있는 창) — 설계 인자 현황·기구 최적화 칸을 기본 화면에서 빼서 담음. 여닫기 = 명령줄 [5 기구 최적화]
  monitor ??= createMonitor({ anchor: () => document.querySelector('#m3-cmd [data-c="opt"]'), host: $('#mech3d-wrap'), items: [$('#m3-factor'), $('#m3-dock')], onTab: (m) => { if (!A) return; adState().view = m; renderAuto(); }, onChange: (on) => { const b = document.querySelector('#m3-cmd [data-c="opt"]'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } winOpenChip('opt', on); if (on && A && !adState().open) adSetOpen(true); if (A) { renderMarkers(); adDetectPath(); } } });
  // 기구 최적화 창 안: 왼쪽 설계 인자 ↔ 오른쪽 실행·진행 폭 조절(가운데 세로 경계선 끌기, 보는 사람별)
  // 실행 줄·결과 카드(#m3-auto) = 왼쪽 설계 인자 바로 아래(2026-10-30) — 고르고 → 실행 → 결과를 한 칸에서, 오른쪽은 진행 모니터만
  if ($('#m3-auto') && $('#m3-auto').parentElement !== $('#m3-factor')) $('#m3-factor')?.appendChild($('#m3-auto'));
  mountColSplit($('#m3-factor')?.parentElement, { onChange: () => window.dispatchEvent(new Event('resize')) });   // 설계 인자 아래 칸 좌우 폭(2026-11-05)
  mountFacSplitter(document.querySelector('#m3-factor'), document.querySelector('.m3-left'));   // 왼쪽 맨 아래(부품 속성 밑) 설계 인자 현황 높이 조절
  if (A && A.ctx.mspec === ctx.mspec) { A.ctx = ctx; return; }   // 같은 기구 — 그대로
  unmount();
  const pool = getPool(ctx);
  pool.setDb(ctx.dbLists()); pool.warm();   // 첫 작업 전에 Worker 를 띄워 L2 표를 적재(이미 떠 있으면 소재 DB 만 갱신)
  applyPartMods(ctx.mspec.parts);   // 저장된 부품 크기·위치 조절을 장면에 반영
  const store = createStore(ctx.mspec, { persist: ctx.persist, normalize: (m, tag) => { if (tag === 'material') stampMatFirst(m.parts); } });   // 처음 지정한 소재 기억(CAD 변경표, 2026-12-14)
  stampMatFirst(ctx.mspec.parts);
  L.resetLedCaches();
  rebuildMechLight(ctx.mspec);   // 도면 광원: 메쉬가 없으면(저장소 비워짐) 기구 도면에서 다시 복사
  const v0 = L.validateLedStep(ctx.mspec, store.session);   // main.js:982 의 시작 시 검증을 여기서
  if (v0.status) store.session.status = v0.status;
  if (v0.changed) ctx.persist();
  // 프로젝트 소재표(finishCatalog, §2.3d) → 반사 소재 DB 사용자 항목으로 한 번 이관(spec P4 §2.3e)
  if (ctx.mspec.finishCatalog != null && ctx.reflectDb?.()) {
    const { moved } = migrateFinishCatalog(ctx.mspec, ctx.reflectDb());
    store.session.status = moved.length ? `프로젝트 반사 소재표 → 반사 소재 DB 사용자 항목 ${moved.length}개로 옮김(${moved.map((x) => x.name).join(', ')})` : store.session.status;
    ctx.persist();
  }
  const a = A = { ctx, store, pool, materialSetup: materialSetup(store.mspec), view: null, meshShown: null, lineKey: '', Gc: null, obsShown: null, checks: {}, markKey: '', timing: { start: 0, first: null, noise5: null } };
  a.prog = createProgressive({ ports: pool.ports(), onUpdate: onCalc, onSlow: (x) => reportError('계산', slowPortText(x, interactOverlap(interactIv, x.t0, x.t1), x.t1 - x.t0)), opts: { targetNoise: ctx.mspec.observe.targetNoise ?? 0.01 } });
  a.results = createResultsPanel($('#m3-res'), { head: $('#m3-reshead'), kpi: $('#m3-kpi'), foot: $('#m3-leakslot'), onFlux: goFlux, onPreview: (k) => setCalcMode(k), onOpt: () => { if (monitor) { monitor.open(); monitor.expand(); } }, onNote: (t) => setStatus(t), onCalc: (k) => calcCtl(k), calcBusy: () => !!A?.ad?.running, onLeak: () => A.store.update('session', (_, s) => { s.focusCheck = s.focusCheck === 'leak' ? null : 'leak'; }), onBig: (node) => { A?.simDash?.attach(node); winOpenChip('sim', !!node); }, anchor: () => document.querySelector('#m3-cmd [data-c="sim"]'), fileName: () => String(A?.store?.mspec?.name ?? 'uds').replace(/\.(stp|step)$/i, ''), onQuality: (v) => A.store.update('observe', (m) => { m.observe.quality = v; m.observe.cellS = null; m.observe.cellW = null; }),   /* 프리셋 = 직접 해상도 지움(2026-11-26) */ onRes: (k, v) => A.store.update('observe', (m) => { m.observe[k] = v; }),   /* 2D 광량 제목줄 해상도 직접 입력 = 관측면 상세의 길이·폭 해상도(2026-11-26) */ onPalette: () => { syncLegend(); if (A?.prog) paintObs(A.prog.snapshot()); } });
  syncLegend();   // 기억한 색 표로 3D 범례
  // 균일도 그래프 칸 = 창 왼쪽 아래(실행·결과 밑, 2026-11-05)
  let chartEl = $('#m3-odchart'); if (!chartEl) { chartEl = document.createElement('div'); chartEl.id = 'm3-odchart'; $('#m3-factor')?.appendChild(chartEl); }
  a.optDash = createOptDash($('#m3-optdash'), { history: () => { const st = A?.ad; return st ? { list: st.hist ?? [], tgLen: A.store.mspec.observe.targetLen, tgWid: A.store.mspec.observe.targetWid, busy: !!st.running } : null; }, onPick: (i) => adPickHist(i), onPartial: () => adRunPartial(), onSet: () => { if (A) { adState().view = 'set'; renderAuto(); } }, chart: chartEl, result: (k) => adFactorResult(k), config: (k) => (A?.tileState ? tileConfigHtml(k, A.tileState) : { on: false, html: '' }), onSel: (k, v) => adSel(k, v), onUnlock: (k) => adUnlock(k), board: $('#m3-factor'), now: () => (A ? factorNow() : {}) }); a.simDash = createSimDash($('#m3-simdash'), { onCtl: (k) => calcCtl(k), bar: $('#m3-run'), plots: $('#m3-simplots'), pathsEl: $('#m3-pathslot') });
  // 오른쪽 위 보드(진행·판정·균일도 카드·계산 추이·광경로) ↕ 아래 2D·1D: 경계선 끌어 높이 조절(보는 사람별). 처음 = 1 : 3(2026-11-22 사용자 — 보드 1/4)
  // 계산 추이(오차·균일도 그래프) 일단 숨김(2026-11-23 사용자) — 다시 보이려면 SHOW_TREND = true. 숨기면 보드는 글 높이만, 아래 2D·1D 가 나머지
  if (!SHOW_TREND) $('#m3-dash').classList.add('no-trend');
  else mountSplit([$('#m3-dash'), $('#m3-res')], { key: 'uds.m3.dashSplit', dir: 'col', min: 80, init: [1, 3], onChange: () => window.dispatchEvent(new Event('resize')) });   // 아래 칸 = 기구 최적화 · 오른쪽 맨 위 = 광분포 시뮬레이션(항상 보임, 계산 제어 단추)
  a.cmd = mountCommandBar($('#m3-cmd'), cmdHandlers());
  if (monitor?.isOpen()) $('#m3-cmd [data-c="opt"]')?.classList.add('on');
  winOpenChip('opt', !!monitor?.isOpen());   // 지난번 열어 둔 창은 칩 막대보다 먼저 열림 — 열림 표시를 여기서 맞춤
  a.unsub = store.subscribe(onChange);
  // 되돌리기(Ctrl+Z): 저장 상태 + 보기 켜기/끄기 + 고정 항목 — 바뀐 때만 한 칸
  rememberLedMesh();
  a.hist = createHistory({ capture: histCapture, restore: histRestore });
  a.unsubHist = store.subscribe((tag) => { if (HIST_TAGS.has(tag) && A === a) a.hist.note(); });
  // 메인 작업면을 누르면 떠 있는 창만 숨긴다. 도구 창끼리 전환하거나 상단 버튼을 누를 때는 제외.
  a.hideTools = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    a.results.hideBig();
    if (monitor?.isOpen()) monitor.close();
  };
  document.querySelector('.m3-main').addEventListener('pointerdown', a.hideTools, true);
  a.keydown = onKey; window.addEventListener('keydown', onKey);
  const view = await getView();
  if (A !== a) return;   // 기다리는 사이 이탈
  a.view = view;
  view.setObsSurface(null); view.setCheckMarkers([]);
  renderAll();
  refreshLine();
  rerunGeomChecks();
  restartCalc();
}
export function unmount() {
  closeCompare();
  if (!A) return;
  const a = A; A = null;   // 먼저 비워서 cancel 의 onUpdate 가 그리지 않게
  a.ad?.runner?.cancel(); a.ad?.stepWorker?.terminate();
  document.querySelector('.m3-main')?.removeEventListener('pointerdown', a.hideTools, true);
  a.results?.closeBig();   // 떠 있는 광량 분포 창 — 다른 프로젝트의 그림이 남지 않게
  $('#m3-auto').hidden = true;
  a.prog.dispose(); a.unsub(); a.unsubHist?.(); a.store.dispose();   // 풀은 유지(진행 중 청크는 ≤0.5초 — 끝나면 버려짐)
  window.removeEventListener('keydown', a.keydown);
  if (a.view) { a.view.setSolo(null); a.view.setObsSurface(null); a.view.setCheckMarkers([]); a.view.setSection(null); }
  $('#m3-legend').hidden = true;
}

// ---- 변경 처리 ----
const paint = afterPaint();
let pickingView = false;
function onChange(tag) {
  if (!A) return;
  const M = A.store.mspec;
  // 기구 최적화: 물리 편집이면 실행 중 = 중지(스냅샷과 어긋남), 결과 표시 중 = 결과 지움(옛 값 기준)
  const ad = A.ad;
  if (ad && PHYSICS.has(tag)) {
    if (ad.applied) {
      ad.applied.pending = true;
      if (tag === 'material' || tag === 'light') ad.applied.edited = true;
    }
    if (ad.caseSel) { ad.caseSel = null; ad.casePv = null; A.meshShown = null; }   // 형상 후보 미리보기는 지금 조건으로 만든 것
    if (ad.running && ad.runner && !ad.runner.stopped) { ad.runner.cancel(); A.store.session.status = '편집으로 기구 최적화를 중지함'; }
    else if (ad.result && !(ad.result.fileKey && ad.result.fileKey === physicsKey(M))) { ad.result = null; A.meshShown = null; A.store.session.status = '값이 바뀌어 기구 최적화 결과를 지움'; }   // 파일에서 되살린 결과는 설계가 실제로 바뀔 때만(열 때 같은 값으로 다시 맞추는 갱신은 그대로)
  }
  if (tag === 'light' || tag === 'observe') A.materialSetup.changed();
  if (tag === 'light') { const t = dropStaleAdjust(M.light); if (t) A.store.session.status = t; }   // 배치가 바뀌어 무효가 된 LED 개별 조정(spec §4a)
  if (tag === 'observe' || tag === 'material') refreshLine();   // material: 부품 크기·위치가 바뀌면 라인도 다시(키가 같으면 건너뜀)
  if (PHYSICS.has(tag)) restartCalc();
  if (tag === 'target') A.prog.setJudge({ obs: M.observe, targetNoise: M.observe.targetNoise ?? 0.01, fluxLm: M.light.spec.fluxLm ?? 0 });
  if (tag === 'observe') paint.later('geom', () => { if (A) rerunGeomChecks(); }); else if (GEOM_CHECK.has(tag)) { paint.cancel('geom'); rerunGeomChecks(); }   // 면 클릭 = 강조를 먼저 그린 뒤 점검(2026-12-24)
  if (pickingView && tag === 'session') {
    // 3D 강조를 먼저 그리고, 연속 선택에서는 마지막 속성창과 트리만 갱신한다.
    const owner = A;
    renderView();
    paint.later('pickPanels', () => { if (owner === A) renderAll(tag, true); });
    return;
  }
  if (tag !== 'view') paint.cancel('pickPanels');
  renderAll(tag);
}
// ---- 되돌리기·다시 실행(2026-11-02) ----
const HIST_TAGS = new Set([...PERSIST_TAGS, 'view']);
function rememberLedMesh() { const g = getLedMesh(); if (g?.name) (A.ledMeshes ??= new Map()).set(g.name, g); }   // 광원을 바꾼 뒤 되돌릴 때 쓸 LED 메쉬
function histCapture() {
  rememberLedMesh();
  const S = A.store.session;
  return JSON.stringify({ m: { ...A.store.mspec, viewState: undefined, shapeCases: undefined }, v: { hidden: S.hidden ?? [], hideLeds: !!S.hideLeds, hiddenLeds: S.hiddenLeds ?? [], hidePcb: !!S.hidePcb }, locked: Object.keys(A.ad?.locked ?? {}).sort() });
}
function histRestore(next, was) {
  const st = A.store, S = st.session, M = st.mspec, n = JSON.parse(next), w = JSON.parse(was);
  Object.assign(S, n.v);
  const ad = A.ad;
  if (ad && JSON.stringify(n.locked) !== JSON.stringify(w.locked)) {   // 최적화 [적용]을 되돌림 — 고정·[되돌리기] 도 함께
    for (const k of w.locked) if (!n.locked.includes(k)) { delete ad.locked?.[k]; adSel(k, true); }
    for (const k of n.locked) if (!w.locked.includes(k)) { ad.locked[k] = { at: Date.now() }; adSel(k, false); }
    ad.undo = null; ad.applied = null; ad.lastLock = null;
  }
  const mChanged = JSON.stringify(n.m) !== JSON.stringify(w.m);
  if (ad) histAfterRestore(ad.hist, mChanged);   // 설계가 바뀜 = 지난 후보 표 '적용됨' 해제
  if (!mChanged) { st.update('view'); return; }   // 보기만 바뀜 = 계산 그대로
  // spec.mech3d 객체는 main.js 와 공유 — 같은 객체 안을 바꿔 넣음(불러오기와 같은 경로로 메쉬·광원 다시 맞춤)
  const cases0 = M.shapeCases;   // 형상 후보 표는 되돌리기 대상이 아님
  for (const k of Object.keys(M)) delete M[k];
  Object.assign(M, n.m);
  A.materialSetup.reset();
  if (cases0) M.shapeCases = cases0;
  S.xfMsg = null; S.pick = null; S.multi = [];
  const want = M.light?.step?.name;
  if (want && getLedMesh()?.name !== want) {
    const g = A.ledMeshes?.get(want);
    if (g) setLedMesh(g.name, g.parts); else rebuildMechLight(M);
    if (A.ctx.canSave?.() !== false) saveLedIDB().catch(() => {});
  }
  L.resetLedCaches(); applyPartMods(M.parts); A.meshShown = null; A.geom = null;
  if (ad) { ad.result = null; if (ad.running && ad.runner && !ad.runner.stopped) ad.runner.cancel(); }
  st.update('target'); st.update('material');
}
function histStep(k) {
  const h = A?.hist; if (!h) return;
  if (!h[k]()) { setStatus(k === 'undo' ? '되돌릴 작업이 없음' : '다시 실행할 작업이 없음'); return; }
  setStatus(k === 'undo' ? '되돌림 (Ctrl+Y = 다시 실행)' : '다시 실행함');
  renderView(); renderAuto();
}
function setUntrace(it) {
  if (!it) return;
  A.store.update('material', (m) => { for (const i of it.ids) m.parts[i] = { ...m.parts[i], untrace: it.on || undefined }; });
}
function onKey(e) {
  // Ctrl+Z / Ctrl+Y(Ctrl+Shift+Z) — 어디서든. 입력칸에 고치던 글자가 있으면 그 칸의 되돌리기(브라우저 기본). 한글 입력 상태에서도 되게 e.code
  if (A && (e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    const t = e.target, editing = t.matches?.('input, textarea') && !['checkbox', 'radio', 'range'].includes(t.type) && t.value !== t.defaultValue;
    if (editing) return;
    e.preventDefault();
    histStep(e.code === 'KeyY' || e.shiftKey ? 'redo' : 'undo');
    return;
  }
  if (!A || e.target.closest?.('input, select, textarea')) return;
  if (e.key === 'Escape' && A.solo) { toggleSolo(); return; }
  if (e.key === 'Escape') A.store.update('session', (_, s) => { s.sel = null; s.ledSel = null; s.pick = null; s.focusCheck = null; });
  else if (isFitKey(e)) A.view?.fitAll();   // 맞춤(보는 방향 그대로)
}

// ---- 관측 라인 (main.js:266-282) — 관측면·방향이 바뀌면 Worker 0 에서 다시 인식 ----
async function refreshLine() {
  const st = A.store, O = st.mspec.observe, S = st.session, pool = A.pool, key = JSON.stringify([O.faces, O.dir, st.mspec.parts.map((p) => [p.xform ?? null, p.shapeMod ?? null, p.ringMod ?? null])]);
  if (key === A.lineKey) return;
  A.lineKey = key; S.line = null; S.lineErr = '';
  if (!O.faces.length) return;
  const parts = onlyParts(L.rawParts(getMech3d().parts), O.faces);   // 관측면 부품만 복사(2026-12-24: 큰 도면 전체 복사 50 ms)
  try {
    const dir = O.dir ?? obsDirection(parts, O.faces);
    let axis = null; try { axis = ledRowAxis(L.currentEmitters(st.mspec, null).map((e) => e.pos)); } catch { axis = null; }   // 넓은 판 관측면 = LED 배열 방향이 길이(2026-11-30)
    const r = await pool.call(pool.worker(0), { type: 'line', parts, faces: O.faces, dir, axis });
    if (A?.store === st && key === A.lineKey) { S.line = lineFromData(r.lineData); afterLine(); }
  } catch (e) {
    if (A?.store === st && key === A.lineKey) { S.line = null; S.lineErr = `라인 인식 실패: ${e.message}`; afterLine(); }
  }
}
function afterLine() {
  const held = A.adSeedLine; A.adSeedLine = null;
  if (held && A.store.session.line && seedFits(held, geometry(tallyObs(A.store.mspec.observe, A.store.mspec.observe.dir ?? A.store.session.line.frame.d, A.store.session.line)))) { A.adSeed = held; A.adSeedSealed = false; }
  paint.cancel('geom'); restartCalc(); rerunGeomChecks(); A.store.update('session');
}

// ---- 점진 계산 ----
// 집계 격자 인자(빈칸 = 자동) — tally.js 계약: cellS·cellW·winS(null = 자동). 구버전 obs.cell 은 쓰지 않음 (main.js:284)
const tallyObs = (O, dir, line = null) => ({ ...O, dir: line?.data?.surface === 'cylinder' && O.dir == null ? null : dir, localDir: line?.data?.surface === 'cylinder' && O.dir == null, cell: null, cellS: O.cellS ?? null, cellW: O.cellW ?? null, winS: O.winS ?? null });
// 집계 격자 — (라인, cellS, cellW, winS, 가장자리 제외) 별로 캐시(계산 ≈60ms). 색지도 덧그림도 같은 캐시에 (main.js:286-290)
function geometry(obs) {
  const S = A.store.session, key = JSON.stringify([obs.cellS, obs.cellW, obs.quality, obs.winS, obs.edgeExcl, obs.dist ?? null, obs.screenW ?? null]);
  if (!A.Gc || A.Gc.line !== S.line || A.Gc.key !== key) A.Gc = { line: S.line, key, G: tallyGeometry(S.line, obs), overlay: null };
  return A.Gc.G;
}
// 디바운스가 끝날 때 부르는 작업 생성기 — 라인·광원이 없으면 null(안내), 직접 배치 오류는 던짐(계산 실패로 표시)
// 작업 생성(현재 또는 기구 최적화 후보 설계) — M: spec.mech3d(복사본 가능), mechParts: 기구 메쉬(형상 후보면 바뀐 부품 포함)
// 기구 최적화는 실행 시작 때 스냅샷(line·G·obs)을 넘김 — 실행 중 라인이 바뀌어도 같은 기준
export function jobFor(M, mechParts, { emitters = null, line = null, G = null, obs = null, preview = false } = {}) {
  const ln = line ?? A.store.session.line;
  if (!ln) return null;
  const em = emitters ?? L.currentEmitters(M, ln);
  if (!em.length) return null;
  const o = obs ?? tallyObs(M.observe, M.observe.dir ?? ln.frame.d, ln), g = G ?? geometry(o);
  const isStep = M.light.kind === 'step' && getLedMesh(), lay = isStep ? L.stepLayout(M, ln) : null, ms = JSON.parse(JSON.stringify(M));
  let ledParts = isStep ? L.rawParts(getLedMesh().parts) : null;
  // 가상 배치·개별 조정(spec §4a): 부품은 이미 월드 좌표 → composeScene 이 다시 변환하지 않게 offset·rot = 0, 번호는 그 배치 기준
  if (lay?.virtual || lay?.adjusted) {
    ledParts = L.rawParts(lay.parts);
    ms.light.step = { ...ms.light.step, offset: [0, 0, 0], rot: [0, 0, 0], leds: lay.leds, pcb: lay.pcb, excluded: lay.excluded, emitters: JSON.parse(JSON.stringify(lay.emitters)), virtual: null };
  }
  return {
    sceneKey: `s${++sceneSeq}`, preview, G: g, obs: o, sym: jobSym(g, ln, em), nLeds: em.length, fluxLm: M.light.spec.fluxLm ?? 0, maxPhotons: photonCap(o.quality),   // 화질이 높을수록(칸 많음) 계산 한도도 — 오차 목표 1%(2%의 4배 광자)에 맞춰 4억 기준
    scene: { mechParts: L.rawParts(mechParts), mspec: ms, ledParts, lineData: lightData(ln), G: g, obs: o, emitters: em },
  };
}
// 속성 머리용 실제 메쉬 외곽·부피 — 메쉬 객체별 캐시(크기·위치·형상이 바뀌면 runtime 이 새 객체를 만듦)
const MESH_INFO = new WeakMap();
function partMeshInfo(i) {
  const m = getMech3d()?.parts?.[i];
  if (!m?.positions) return null;
  if (!MESH_INFO.has(m)) MESH_INFO.set(m, meshInfo(m));
  return MESH_INFO.get(m);
}
// PCB 메뉴 상세 탭용(2026-11-18) — 도면 PCB·LED STEP PCB 의 실제 메쉬 외곽 크기·중심 mm
const boxOf = (m) => { if (!m?.positions) return null; const b = bounds(m.positions); return { size: [0, 1, 2].map((k) => b[k + 3] - b[k]), center: [0, 1, 2].map((k) => (b[k + 3] + b[k]) / 2) }; };
function pcbUi(M) {
  const parts = getMech3d()?.parts ?? [], st = M.light.kind === 'step' ? M.light.step : null;
  const pcbInfo = M.parts.map((p, i) => (p.role === 'pcb' ? { i, ...boxOf(parts[i]) } : null)).filter((x) => x?.size);
  const lp = st && !st.fromMech && st.pcb >= 0 ? L.ledPartsNow(M)?.[st.pcb] : null;
  return { pcbInfo, stepPcbInfo: boxOf(lp) };
}
// 광효율 1% 미만 자동 미리보기(2026-11-18 사용자) — A.calcMode 'auto' | 'precise'([정밀 계산]), A.previewOn = 지금 미리보기로 계산하는지.
// 미리보기 = 칸 3 mm(화질 'preview' · 칸 직접 입력 무시) · 노이즈 2% · 판정 안 함. 기구 최적화는 쓰지 않음(자기 작업을 만듦)
function makeJob() {
  if (!A) return null;
  const M = A.store.mspec, ln = A.store.session.line;
  if (!A.previewOn || !ln || A.pvHold) return jobFor(M, getMech3d().parts);
  return jobFor(M, getMech3d().parts, { obs: tallyObs({ ...M.observe, quality: 'preview', cellS: null, cellW: null }, M.observe.dir ?? ln.frame.d, ln), preview: true });
}
function setCalcMode(k) { if (!A) return; A.calcMode = k === 'precise' ? 'precise' : 'auto'; A.previewOn = A.calcMode === 'auto'; restartCalc(); }
const PREVIEW_MIN_PH = 2e4;   // 광효율이 이만큼 광선으로 안정된 뒤에 미리보기를 켜고 끔(광효율 1% 면 맞은 광선 ≈200개 — 오차 ≈7%)
function previewCheck(snap) {
  if (!A || A.ad?.running || A.pvHold || !snap?.sceneKey || !(snap.state === 'running' || snap.state === 'done') || !((snap.photons ?? 0) >= PREVIEW_MIN_PH)) return false;
  const want = previewWanted(A.calcMode ?? 'auto', snap.photometry?.eff, !!snap.preview);
  if (want === !!snap.preview) return false;
  A.previewOn = want; restartCalc(); return true;
}
// 기구 최적화 중이면 미룸 — 점진 계산이 공유 Worker 에 장면을 보내면 실행이 '장면이 바뀜' 으로 실패. 끝나면 adRun 이 다시 부름
// 거친 메시로 먼저 연 동안(2026-11-06) — 판정 값이 거친 메시로 틀어지지 않게 계산·최적화를 막음. 정밀 메시가 오면 meshRefined
let refining = false;
export function setRefining(on) { refining = !!on; }
export const isRefining = () => refining;
// 반환 = 자동 인식한 LED 수(광원이 없을 때만 시도). 화면은 한 번만 다시 그림(LED 인식이 광원을 바꾸면 그 갱신이 곧 다시 그림)
export function meshRefined() {
  refining = false;
  if (!A) return null;
  A.rawShown = getMech3d()?.raw ?? A.rawShown;   // 같은 도면 — 카메라·숨김 유지
  A.geom = null; A.clashAsk = null; L.resetLedCaches();
  const n = A.store.mspec.light.kind === 'none' ? autoMechLight() : null;
  if (!n) A.store.update('material');   // 계산 시작 · 점검 다시 · 화면 다시 그림
  return n;
}
// 관측 거리 — '관측면' 화살표·글자를 가상 관측면 높이로(2026-11-30 사용자: 관측면이 옮겨 간 느낌)
function liftArrow(a, line, O) {
  if (!a || !O || !line) return a;
  const d = line.frame.d, dot = (p) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2], h = dot(line.to3D(0, 0, 0)) + obsDist(O) - dot(a.pos);
  return { ...a, pos: a.pos.map((x, k) => x + h * d[k]) };
}
// 가상 관측면 3D 좌표 — 같은 격자(G)·거리면 다시 안 만듦
const screenMemo = new WeakMap();
function screenFor(line, O) {
  const obs = tallyObs(O, O.dir ?? line.frame.d, line), G = geometry(obs), m = screenMemo.get(G);
  if (m?.line === line && m.dist === O.dist) return m.sp;
  let sp = null; try { sp = screenPlane(line, G, obs); } catch (e) { console.warn('[3D] 가상 관측면 계산 실패', e); }
  screenMemo.set(G, { line, dist: O.dist, sp });
  return sp;
}
// 2D 광량 분포를 모양대로 그릴 칸 모서리 좌표(2026-11-06) — 라인·격자가 같으면 다시 안 만듦
const shapeMemo = new WeakMap();
function shapeFor(line, G) {
  if (!line || !G || typeof line.fromSW !== 'function') return null;
  const m = shapeMemo.get(G), Gc = A.Gc?.G === G ? A.Gc : null;
  if (m?.line === line && (m.faced || !Gc)) return m.shape;
  let shape = null; try { shape = mapShape(line, G); } catch (e) { console.warn('[2D] 모양 계산 실패', e); }
  if (shape && Gc) try { shape.face = faceShape(overlayOf(Gc), line); } catch (e) { console.warn('[2D] 실제 면 윤곽 실패 — 계산 칸으로 그림', e); }   // 3D 관측면과 같은 윤곽
  shapeMemo.set(G, { line, shape, faced: !!Gc });
  return shape;
}
// 3D 관측면 덧그림(격자마다 한 번) — 3D 색지도와 2D 실제 비율 그림이 같이 씀
const overlayOf = (Gc) => (Gc.overlay ??= (obsDist(A.store.mspec.observe) && buildScreenOverlay(A.store.session.line, Gc.G, A.store.mspec.observe)) || buildObsOverlay(getMech3d().parts, A.store.mspec.observe.faces, A.store.session.line, Gc.G));
function restartCalc() {
  if (refining) { A.store.session.status = '정밀 메시를 만드는 중 — 끝나면 계산을 시작합니다'; return; }
  if (A.ad?.running) { A.ad.deferred = true; return; }
  if (A.adSeedSealed) { A.adSeed = null; A.adSeedSealed = false; }   // 적용 뒤에 또 바뀜 = 그 판정 값은 이제 맞지 않음
  A.pvHold = !!A.adSeed || !!fileSimSeed();   // 기구 최적화 최종 판정·파일에 저장된 결과를 이어받는 계산 = 정밀 그대로(미리보기로 바꾸지 않음)
  A.timing = { start: 0, first: null, noise5: null }; A.prog.restart(makeJob, () => { const s = A.adSeed; A.adSeed = null; A.adSeedSealed = false; return s ?? fileSimSeed(); });
}
function guidance(snap) {
  const M = A.store.mspec, S = A.store.session;
  if (snap.state === 'error') return `계산 실패: ${snap.error}`;
  if (!M.parts.length) return '도면을 추가하세요 — 파일 › 가져오기';   // 하단 안내와 같은 순서(2026-12-15)
  if (!S.ledLoading && !stepState(M).led) return '광원을 지정하세요 — 진행 단계 ① 광원(LED) 지정';
  if (!M.observe.faces.length) return '관측면을 지정하세요 — 진행 단계 ② 관측면 지정';
  if (!S.line) return S.lineErr || '관측 라인 인식 중…';
  if (snap.state === 'idle' && snap.reason === 'notReady') return S.ledLoading ? 'LED STEP 불러오는 중…' : '광원을 지정하세요 — 진행 단계 ① 광원(LED) 지정';   // 읽는 중엔 지정 안내 대신(2026-11-30)
  if (!snap.stats) return snap.state === 'pending' ? '' : '계산 시작 중…';
  if (snap.stats.empty) return '판정할 유효 셀이 없음 — 관측면이 너무 좁거나 가장자리 제외가 큼';
  return '';
}
// 결과를 .uds 에(2026-11-22 사용자) — 연 파일의 결과(fileRes)는 설계 열쇠(physicsKey)가 같을 때만 그 계산으로 받음(다시 계산 안 함).
// 끝난 계산은 A.simSave 로 남겨 저장할 때 넣음(설계가 바뀌었으면 안 넣음). resultsStamp = 결과가 바뀌면 바뀌는 값(자동 저장·번호 저장의 '바뀜')
let fileRes = null;
export function setFileResults(r) { fileRes = r ?? null; if (A) A.adFileDone = false; }
const fileSimSeed = () => { const f = fileRes?.sim; return f && A && f.key === physicsKey(A.store.mspec) ? seedFromJson(f.seed) : null; };
export function resultsForFile() {
  if (!A) return fileRes;
  const key = physicsKey(A.store.mspec);
  const sim = A.simSave?.key === key ? { key, seed: seedToJson(A.simSave.seed) } : fileRes?.sim?.key === key ? fileRes.sim : null;
  const adNow = A.adFileDone || !fileRes?.ad ? adToFile(A.ad, seedToJson) : null, ad = adNow ? { key, ...adNow } : !A.adFileDone && fileRes?.ad?.key === key ? fileRes.ad : null;   // 아직 안 되살린 파일 결과는 그대로
  return sim || ad ? { v: 1, ...(sim ? { sim } : {}), ...(ad ? { ad } : {}) } : null;
}
// 파일에 저장된 최적화 결과 되살리기 — 라인이 잡히고 정밀 메시가 된 뒤 한 번. 설계가 같을 때만. 적용 전 결과는 실행 환경(ctx)을 지금 설계로 다시 만듦(adRun 과 같은 격자)
function adCtxNow() {
  const M0 = adClone(A.store.mspec), line = A.store.session.line, rt = getMech3d();
  const lowQ = (M0.observe.quality ?? 'low') === 'low', obs = tallyObs({ ...M0.observe, quality: 'low' }, M0.observe.dir ?? line.frame.d, line), G = lowQ ? geometry(tallyObs(M0.observe, M0.observe.dir ?? line.frame.d, line)) : tallyGeometry(line, obs);
  return { M0, line, G, obs, rt, mp: adMilkyPart(M0, adAvail(M0)) };
}
function restoreAdFromFile() {
  if (A.adFileDone || !fileRes?.ad || !A.store.session.line || refining || !getMech3d()) return;
  A.adFileDone = true;
  if (fileRes.ad.key !== physicsKey(A.store.mspec)) return;
  const b = adFromFile(fileRes.ad, seedFromJson); if (!b) return;
  const st = adState();
  if (b.result) { st.milkyPart = adMilkyPart(A.store.mspec, adAvail(A.store.mspec)); st.result = { ...b.result, ctx: adCtxNow(), fileKey: fileRes.ad.key }; }
  else { st.applied = b.applied; st.undo = b.undo; st.locked = b.locked; }
  setStatus(b.result ? '파일에 저장된 기구 최적화 결과를 불러옴(적용 전)' : '파일에 저장된 기구 최적화 적용 결과를 불러옴');
  renderAuto();
}
export const adStamp = () => { const st = A?.ad; return st?.result ? `r${st.result.best?.Ulen ?? ''}:${st.result.best?.Uwid ?? ''}` : st?.undo && st.applied ? `a${st.applied.at ?? ''}` : ''; };
export const resultsStamp = () => `${A?.simSave ? `${A.simSave.key.length}:${A.simSave.seed.photons}:${A.simSave.seed.reason}` : ''}|${adStamp()}`;
function keepSimResult(snap) {
  if (snap.state !== 'done' || snap.preview || !A.prog?.exportSeed) return;
  const key = physicsKey(A.store.mspec);
  if (A.simSave?.key === key && A.simSave.seed.photons === snap.photons) return;
  const seed = A.prog.exportSeed(); if (!seed) return;
  A.simSave = { key, seed };
  A.ctx.persist?.();   // 파일 자동 저장(골라 둔 파일이 있으면)
}
function onCalc(snap) {
  if (!A) return;
  const S = A.store.session, M = A.store.mspec, T = A.timing, now = performance.now();
  S.calc = snap;
  // 적용 당시 설계 기록은 보존하고 같은 설계의 재계산만 결과 카드에 반영한다.
  const applied = A.ad?.applied;
  if (applied && A.ad.undo && !A.ad.running && snap.state === 'done' && !snap.preview &&
      snap.stats && !snap.stats.empty && !snap.stats.preview && Number.isFinite(snap.stats.Ulen)) {
    const s = snap.stats, judge = judgeStats(s, M.observe);
    applied.best = { ...applied.best, Ulen:s.Ulen, Uwid:s.Uwid, eff:snap.photometry?.eff, lum:snap.photometry?.lum,
      profile:s.profile, thumb:thumbMap(s.map, s.profile?.length ?? 0) };
    applied.targets = { len:M.observe.targetLen, wid:M.observe.targetWid, judge };
    applied.feasible = judge.all === 'ok';
    applied.checkedQuality = M.observe.quality ?? 'low';
    applied.pending = false;
    renderAuto();
  }
  if (snap.state === 'error') reportError('계산', `계산 실패: ${snap.error}`);
  if (snap.state === 'starting' && !T.start) T.start = now;   // 성능 기준(spec §6)은 장면 준비 시작부터
  if (T.start && snap.stats && T.first == null) T.first = (now - T.start) / 1000;
  if (T.start && snap.stats?.relNoise != null && snap.stats.relNoise <= 0.05 && T.noise5 == null) T.noise5 = (now - T.start) / 1000;
  updateLeakCheck(snap);
  keepSimResult(snap);
  restoreAdFromFile();
  if (previewCheck(snap)) return;   // 미리보기 켜기·끄기 = 새로 계산(이 결과는 버림)
  A.results.update({ snap, calcMode: A.calcMode ?? 'auto', observe: M.observe, message: guidance(snap), shape: shapeFor(S.line, snap?.G), leds: ledSW(M, S.line), ledsOrig: (() => { const c = ledChangeNow(M, S.line); return c?.changed ? c.orig : []; })(), leak: leakText(A.checks.leak, partNames(M.parts)) });
  A.simDash?.sample(snap, snap.etaNoise ?? snap.targetNoise ?? M.observe.targetNoise ?? 0.01, M.observe, partNames(M.parts), M.parts.length, !!adState().running, M.parts.flatMap((p, i) => (isUntraced(p) ? [i] : [])));
  drawLightPaths();
  adDetectPath();
  monitorSummary();
  if (A.adMode === 'set' && !A.ad?.running && monitor?.isOpen?.()) { const t = performance.now(); if (!(t - (A.nowT ?? 0) < 500) || snap.state === 'done') { A.nowT = t; renderAuto(); } }   // 설정 화면의 '지금' 카드 = 계산 갱신을 따라감(0.5초마다, 끝나면 바로)
  paintObs(snap);
  A.cmd.update(S, M, snap.stats ?? null);
  if (S.node === 'obs') refreshObsNow($('#m3-props'), M, snap.state === 'done' ? snap.stats : null, snap.photometry ?? null);
  refreshLedLum($('#m3-props'), M, snap.photometry ?? null);   // LED 광속 옆 예상 휘도   // ③ 목표 표 '지금' 칸
  renderStatus();
}
// 관측면 색지도: 격자가 바뀌면 덧그림 메쉬를 다시 만들고, 갱신마다 색만 바꾼다
// 3D 범례 막대 = 2D 와 같은 색 표(2026-11-22)
function syncLegend() { const b = document.querySelector('#m3-legend .bar'); if (b) b.style.background = paletteCss(); }
function paintObs(snap) {
  const v = A.view, Gc = A.Gc, st = snap.stats;
  if (!v) return;
  if (!st || st.empty || !Gc || snap.G !== Gc.G) {
    if (A.obsShown && snap.state !== 'running' && snap.state !== 'done' && snap.state !== 'paused') { v.setObsSurface(null); A.obsShown = null; $('#m3-legend').hidden = true; }
    return;
  }
  if (A.obsShown !== Gc) {
    // 관측 거리(2026-11-30 사용자: 관측면이 옮겨 간 느낌) — 색지도는 가상 관측면 위 스크린 전체에
    overlayOf(Gc);
    v.setObsSurface({ ...Gc.overlay, dir: A.store.session.line.frame.d });   // dir: 큰 모델에서 덧그림을 더 띄움(buildObsOverlay 와 같은 방향)
    v.setObsStart?.(startSection(Gc.overlay, Gc.G));   // 링 = 시작점 s = 0 단면 흰 점선 + 방향(2026-11-18) · 직선 = 없음
    A.obsShown = Gc; $('#m3-legend').hidden = false;
  }
  v.setObsColors(Gc.overlay.screen ? cellColors(Gc.overlay.cells, st.mapAll ?? st.map, Gc.G.validAll) : cellColors(Gc.overlay.cells, st.map, Gc.G.valid));
  // 2D 광량 분포 파란 점과 같은 최저 칸(전체 칸 지도 · 2D 와 같은 규칙)을 3D 관측면에도(2026-11-17 사용자)
  const FG = Gc.G.validAll ? { ...Gc.G, valid: Gc.G.validAll } : Gc.G, kMin = mapMinCell(FG, st.mapAll ?? st.map);
  const at = (k) => (k >= 0 ? obsPoint(Gc.overlay, Gc.G, (Math.floor(k / Gc.G.nw) + 0.5) * Gc.G.ds, Gc.G.w0 + ((k % Gc.G.nw) + 0.5) * Gc.G.cell) : null);
  v.setObsMin?.(at(kMin));
  v.setObsMax?.(st.relNoise <= 0.05 ? at(mapMaxCell(FG, st.mapAll ?? st.map)) : null);   // 최고점 = 빨간 고리 · 계산 초반(노이즈 5% 넘음)은 숨김(2026-11-17)
}

// ---- 설계 점검 ----
function rerunGeomChecks() {
  const M = A.store.mspec, S = A.store.session, rt = getMech3d();
  if (!rt) return;
  let emitters = [];
  try { emitters = L.currentEmitters(M, S.line); } catch { emitters = []; }
  // LED STEP 의 PCB(합친 장면 번호 = 기구 부품 수 + pcb)는 LED 몸체와 늘 맞닿으므로 간섭 검사에서 뺀다
  const pcb = M.light.kind === 'step' ? L.stepLayout(M, S.line)?.pcb ?? -1 : -1, exclude = pcb >= 0 ? [rt.parts.length + pcb] : [];
  Object.assign(A.checks, runGeomChecks({ rt, mspec: M, emitters, bodies: L.ledBodies(M, S.line), obsParts: new Set(M.observe.faces.map((f) => f.part)), beam: M.light.spec.beam, exclude }));
  refreshClash();
  renderMarkers(); renderStatus();
  const changes = A.materialSetup.ready(rt, emitters, M.observe.dir ?? S.line?.frame.d, reflCat);
  if (!changes.length) return;
  // 점검 콜백 안에서 store를 다시 갱신하지 않는다. 대기 중 입력이 바뀌면 이전 계획은 버린다.
  const owner = A, key = A.materialSetup.key;
  setTimeout(() => {
    if (A !== owner || key !== A.materialSetup.key || getMech3d() !== rt) return;
    applyMaterialChanges(changes);
  }, 0);
}

function applyMaterialChanges(changes) {
  const { store, hist } = A;
  const apply = changes.filter(c => store.mspec.parts[c.i] === c.before);
  if (!apply.length) return 0;
  hist?.cut();
  store.update('material', (m, x) => {
    for (const c of apply) m.parts[c.i] = c.after;
    const restored = apply.filter(c => c.role === 'restore').length;
    const count = apply.length - restored;
    x.status = [count && `소재·표면 ${count}개 자동 설정`, restored && `${restored}개 원래대로`, '부품에서 확인 · Ctrl+Z 되돌리기'].filter(Boolean).join(' · ');
  });
  hist?.cut();
  return apply.length;
}

// 신규 도면의 정밀 메쉬가 준비될 때 한 번만 호출. 저장 파일 복원·미리보기는 제외한다.
export function setStepMaterials(mspec) {
  if (!A || A.store.mspec !== mspec || mspec.observe.faces.length) return '';
  try {
    const emitters = L.currentEmitters(mspec, null) ?? [];
    const changes = newStepMaterialPlan({ rt: getMech3d(), mspec, emitters, catalog: reflCat() });
    const count = applyMaterialChanges(changes);
    return count ? ` · 소재·표면 ${count}개 자동 설정` : '';
  } catch (e) {
    console.warn('[STEP] 소재 추정 보류', e);
    return '';
  }
}
// 부품끼리 겹친 곳(2026-11-02) — 장면·계산 제외가 바뀔 때만 다시. 결과 = 3D 표식(renderMarkers) + 상태 띠 배지
function refreshClash() {
  const M = A.store.mspec, rt = getMech3d(), off = M.parts.map((p) => !!p.untrace || p.role === 'light'), k = off.join();
  if (A.clashAsk?.rt === rt && A.clashAsk.k === k) return;
  const ask = A.clashAsk = { rt, k };
  A.checks.clash = { status: 'na', count: 0, items: [] };
  geomClash(rt.parts.map((p, i) => (off[i] ? null : p))).then((r) => {
    if (!A || A.clashAsk !== ask) return;
    const items = r.clashes ?? [], nm = (i) => partName(A.store.mspec.parts, i);
    A.checks.clash = r.error ? { status: 'na', count: 0, items: [] } : { status: items.length ? 'bad' : 'ok', count: items.length, items, names: items.map((c) => `${nm(c.a)} – ${nm(c.b)} ${c.depth.toFixed(2)} mm`).join('\n') };
    renderMarkers(); renderStatus();
  });
}
function updateLeakCheck(snap) {
  const M = A.store.mspec;
  A.checks.leak = snap.ledger.escaped > 0 ? checkLeak({ leak: snap.leak, escaped: snap.ledger.escaped, maxLeak: M.checks?.maxLeak ?? 0.2 }) : { status: 'na', ratio: null, worst: null };
  const k = JSON.stringify([A.checks.leak.status, A.checks.leak.worst?.part, A.checks.leak.worst?.face]);
  if (k !== A.markKey) { A.markKey = k; renderMarkers(); }
}
// 3D 표식: ① 빨간 원(간섭) ② 거리선(LED 축 → 관측면, 도달 부족이면 주황 + 원) ③ 주황 원(가장 얇은 곳) ④ 주황 면(가장 많이 새는 면). 상태 띠 배지 클릭 = 크게
function renderMarkers() {
  if (!A?.view) return;
  const C = A.checks, f = A.store.session.focusCheck, M = A.store.mspec, rt = getMech3d(), out = [];
  const size = (id) => (f === id ? 20 : 12);
  // ③ 형상 바꿀 부품 — 기구 최적화 창이 열려 있고 ③ 을 켰으면 보라색으로 덮어 표시
  const ad = A.ad, spi = ad?.sel?.shape && monitor?.isOpen() ? ad.sel.shapePart : -1;
  if (spi >= 0 && rt?.parts[spi]) out.push({ type: 'tris', positions: rt.parts[spi].positions, triangles: rt.parts[spi].triangles, color: 0xa855f7, opacity: 0.35 });
  // 원설계 LED 위치 = 회색 고리(바뀌었을 때만) — 지금 LED 와 견주어 변경이 3D 에서 보이게(2026-11-02)
  const chgM = ledChangeNow();
  // 고리 지름 = LED 발광면 크기(mm), 선은 얇게(2026-11-11)
  const ledDia = Math.max(M.light.spec.sizeX ?? 2, M.light.spec.sizeY ?? 2);
  if (chgM?.changed && !A.store.session.hideLeds) for (const o of chgM.orig) out.push({ type: 'ring', pos: o.pos, color: 0x9aa7b8, dia: ledDia, thin: true });
  const hidP = new Set(A.store.session.hidden ?? []);
  for (const c of C.clash?.items ?? []) {   // 부품끼리 겹친 부위 = 빨간 면 + 가장 깊은 곳 빨간 원(둘 다 숨긴 쌍은 뺌)
    if (hidP.has(c.a) && hidP.has(c.b)) continue;
    if (c.triangles.length) out.push({ type: 'tris', positions: c.positions, triangles: c.triangles, color: 0xff3b30, opacity: 0.6 });
    out.push({ type: 'ring', pos: c.pos, color: 0xff3b30, size: size('clash') });
  }
  for (const it of C.interference?.items ?? []) out.push({ type: 'ring', pos: it.pos, color: it.kind === 'potted' ? 0xffa000 : 0xff3b30, size: size('interference') });   // 포팅 LED(투과 부품 안) = 주황 경고
  const hidA = new Set(A.store.session.hiddenLeds ?? []), emA = hidA.size ? ledsNow().em : [];
  // 방향 화살표는 LED 마다 항상 그린다(2026-11-11) — 설계 점검을 아직 안 했거나 축 광선이 몸체에 먼저 막혀 닿는 거리가 없어도 방향은 보이게.
  // 길이는 닿는 거리가 있으면 그 기준, 없으면 빛 원뿔 길이(4)
  const arrowItems = C.reach?.items?.length ? C.reach.items : ledsNow().em.map((e, i) => ({ led: i, pos: e.pos, axis: e.axis, dist: null }));
  for (const it of arrowItems) {
    const col = 0x4cd964;   // LED 방향 화살표만(도달 경고 고리는 뺌 — 직진만 봐서 도광 구조에서 잘못 경고, 2026-10-29)
    // LED 방향 = 화살표, 빛 원뿔(len = min(4, 0.4·간격))보다 1.6배 길게 — 단 닿는 면을 넘지 않게(간격의 90%). LED 를 끄면(hideLeds) 함께 숨김
    const len = it.dist != null ? Math.min(1.6 * Math.min(4, 0.4 * it.dist), 0.9 * it.dist) : 4;
    if (!A.store.session.hideLeds && !hidA.has(emA[it.led]?.led ?? it.led)) out.push({ type: 'arrow', pos: it.pos, axis: it.axis, len, color: col });
  }
  if (C.wall?.pos && (C.wall.status === 'warn' || f === 'wall')) out.push({ type: 'ring', pos: C.wall.pos, color: 0xffa000, size: size('wall') });
  const w = C.leak?.worst;
  if (w && w.part >= 0 && rt?.parts[w.part] && f === 'leak') {   // 결과 패널의 '새는 빛' 을 눌렀을 때만
    const t = extractFaces(rt.parts[w.part], new Set([w.face]));
    out.push({ type: 'tris', positions: t.positions, triangles: t.triangles, color: 0xff8c1a, opacity: f === 'leak' ? 0.8 : 0.5 });
  }
  // 선택 부품이 다른 부품·LED 와 겹친 곳만 빨간 고리(간격 표·치수선은 없앰)
  const cl = A.clrShown;
  if (cl) {
    for (const r of [...cl.rows, ...cl.leds]) {
      if (r.depth > 0) out.push({ type: 'ring', pos: r.pa, color: 0xff3b30, size: 14 });   // 겹칠 때만 표시(간격 선은 그리지 않음 — 2026-10-27)
    }
  }
  A.view.setCheckMarkers(out);
}

// 간섭 상대 이름 — 키 'p:j'(기구 부품) | 'l:j'(LED STEP 메쉬) | 'e:k'(발광점)
function hitName(M, key, line = A.store.session.line) {
  const [k, j] = [key[0], +key.slice(2)];
  if (k === 'p') return partName(M.parts, j);
  if (k === 'l') {   // j = 배치(원래/가상) 번호 — 가상 LED 는 복사 순번
    const lay = L.stepLayout(M, line), i = lay?.virtual ? lay.leds.indexOf(j) : -1;
    return j === (lay?.pcb ?? M.light.step?.pcb) ? 'PCB' : `LED ${(i >= 0 ? i : j) + 1}`;
  }
  return `LED ${j + 1} 발광점`;
}
// 선택 부품의 기하(간격 표·축별 가능 범위) — 큰 부품은 수 초~수십 초라 Worker(geom-client)에서. 결과 캐시: 장면·부품·변환·LED 가 같으면 재사용.
// 아직 없으면 요청만 하고 null(화면은 먼저 그림 — 가능 범위·간격 줄은 빈 채로) → 결과가 오면 다시 그림
const NO_LED = [];
function selGeom(i) {
  const M = A.store.mspec, S = A.store.session, rt = getMech3d();
  if (!rt?.parts[i] || !rt.raw?.parts[i]) return null;
  const stp = M.light.kind === 'step', lp = (stp && L.ledPartsNow(M, S.line)) || NO_LED;   // 같은 '없음' 배열 — 새 [] 면 캐시가 매번 어긋나 결과를 버림
  let em = []; try { em = L.currentEmitters(M, S.line); } catch { em = []; }
  const ek = JSON.stringify(em.map((e) => [e.pos, e.axis])), xk = JSON.stringify(M.parts[i].xform ?? null), g = A.geom;
  if (g && g.rt === rt && g.i === i && g.lp === lp && g.ek === ek && g.xk === xk) return g.r;   // r = null: 계산 중
  const ask = { rt, i, lp, ek, xk, r: null };
  A.geom = ask;
  // 화면을 먼저 그린 뒤 요청한다(2026-11-11) — 장면 부품을 Worker 로 올리는 복사(큰 도면은 수백 MB)가 같은 작업 안에서 돌면 하이라이트가 그 뒤에야 보임
  requestAnimationFrame(() => setTimeout(() => {
    if (!A || A.geom !== ask) return;
    geomQuery({ cur: rt.parts, raw: rt.raw.parts, led: lp, i, xf: M.parts[i].xform ?? null, emitters: em, limEmitters: stp ? em : [] }).then((r) => {
      if (!A || A.geom !== ask) return;
      if (r.stale) { A.geom = null; renderAll('geom'); return; }   // 그사이 장면이 바뀜 — 다시 요청
      ask.r = r.error ? { error: r.error } : r;
      renderAll('geom');
    });
  }, 0));
  return null;
}
// 선택 부품의 크기·위치 — 원본 외곽(바로 계산) + 가능 범위(Worker 결과 · 없으면 null = 입력 제한 없이). 표시·입력 제한용으로 여유 TOL 을 뺀다
function xformInfoOf(i) {
  const M = A.store.mspec, rt = getMech3d();
  if (!rt?.raw?.parts[i]) return null;
  const b = bounds(rt.raw.parts[i].positions), center0 = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2), size0 = [0, 1, 2].map((k) => b[k + 3] - b[k]);
  const g = selGeom(i), r = g?.lim;
  if (!r) return { center0, size0, lim: null };
  if (g.limOut) return g.limOut;
  // 0.01mm 단위로 안쪽 내림 — 맞닿음(간격 ≤ TOL)은 간섭이 아니므로 벽에 딱 맞는 치수(예: 16.00)도 입력 가능
  const cut = (v, sg) => (Number.isFinite(v) ? sg * Math.floor(Math.abs(v) * 100 + 1e-6) / 100 : v);
  const s = M.parts[i].xform?.scale ?? [1, 1, 1];
  const lim = {
    move: r.move.map(([lo, hi]) => [cut(lo, -1), cut(hi, 1)]),
    size: r.size.map((v, k) => (Number.isFinite(v) ? Math.max(r.size0[k] * s[k], cut(v, 1)) : v)),
    uniform: Number.isFinite(r.uniform) ? Math.max(1, Math.floor(r.uniform * 1e4) / 1e4) : r.uniform,
  };
  g.limOut = { center0: r.center0, size0: r.size0, lim };
  return g.limOut;
}
// 선택 부품의 간격 표(Worker 결과 · 없으면 null)
function clearanceOf(i) {
  const M = A.store.mspec, g = selGeom(i), r = g?.clr;
  if (!r) return null;
  if (g.clrOut) return g.clrOut;
  g.clrOut = {
    i, rows: r.parts.map((x) => ({ ...x, name: partName(M.parts, x.part) })),
    leds: r.leds.slice(0, 3).map((x) => ({ ...x, name: hitName(M, `l:${x.part}`) })),
    ledMin: r.ledMin, ledAxial: r.ledAxial,
  };
  return g.clrOut;
}

// ---- 기구 최적화(P4) ----
// sel.oneRow = ② 1열만(재료비 — 기본 끔 2026-11-07: 1열·2열 모두 찾음, 켜면 1열만) · open = 늘 true(접기 없음 — 기구 최적화 칸은 ⑤ 창 안에만 있고 창을 닫으면 숨김, 2026-10-29)
function adState() { return (A.ad ??= { open: true, sel: { milky: true, leds: false, shape: false, shapePart: -1, milkyMax: null, height: false, housing: false, housingPart: -1, housingSpecial: false, boost: false, oneRow: false }, running: null, result: null, undo: null, milkyPart: null, runner: null, info: null, stepBusy: false, stepWorker: null, locked: {}, lastLock: null, hist: [], flash: '', view: 'set', showChart: false }); }   // view = 창 화면(설정·진행·결과)   // hist = 지난 최적화 후보(지난 후보 표) · flash = 결과 카드 안내 한 줄 · locked = 적용해서 고정한 항목(position·housing·shape·milky)
function adInfo() {   // 부품별 비 2.5D 비율(부품 윗면 기준 — partFrame) — 라인이 있을 때만. (기구·라인) 별 캐시(높이맵 계산이 무거움)
  const st = adState(), S = A.store.session, rt = getMech3d();
  if (!st.info || st.info.rt !== rt || st.info.line !== S.line) { const F = S.line && shapeReferenceFrame(S.line); st.info = { rt, line: S.line, non25: F && rt ? rt.parts.map((p) => { try { return heightsFor(p, partFrame(p, F), 0.5).non25; } catch { return Infinity; } }) : [], boxes: rt ? rt.parts.map((p) => bounds(p.positions)) : [] }; }   // boxes = ④ 기본 대상용 외곽
  return st.info;
}
// LED 빛이 처음 맞는 부품 — LED 축 방향 광선(최대 5개)의 다수결. (기구·라인·광원 배치)별 메모, 못 재면 null
function adFirstHit(M) {
  const st = adState(), line = A.store.session.line, rt = getMech3d();
  if (!line || !rt) return null;
  const key = JSON.stringify([M.light.kind, M.light.step?.offset, M.light.step?.virtual, M.light.manual, M.parts.map((p) => [p.role, p.untrace])]);
  if (st.fh?.rt === rt && st.fh.line === line && st.fh.key === key) return st.fh.v;
  let v = null;
  try {
    const em = L.currentEmitters(M, line), pick = em.length > 5 ? [0, 1, 2, 3, 4].map((i) => em[Math.round((i * (em.length - 1)) / 4)]) : em, cnt = new Map();
    for (const e of pick) {
      let t = Infinity, k = -1;
      rt.parts.forEach((m, i) => { const p = M.parts[i]; if (!p || p.role === 'light' || p.role === 'pcb' || p.untrace) return; const h = rayT(m, e.pos, e.axis); if (h < t) { t = h; k = i; } });
      if (k >= 0) cnt.set(k, (cnt.get(k) ?? 0) + 1);
    }
    v = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  } catch { v = null; }
  st.fh = { rt, line, key, v };
  return v;
}
const adAvail = (M) => stageAvailability(M, { ...adInfo(), path: adState().path ?? null, firstHit: adFirstHit(M) });
// 광경로 위 부품 검출 — 계산 중인 장면(Worker 0)에서 광자로 재서 ③ 형상·② 케이스 대상 목록을 좁힘. 장면마다 한 번, 기구 최적화 창이 열려 있을 때만.
// 최적화 실행 중에는 Worker 장면이 후보로 바뀌므로 쉼. 관측면에 빛이 안 닿으면 path = null(전체 목록)
function adDetectPath() {
  const a = A, st = a?.ad;
  if (!st || st.running || !monitor?.isOpen()) return;
  const sceneKey = a.prog?.snapshot?.().sceneKey, port = a.pool?.ports?.()[0];
  if (!sceneKey || !port || st.pathKey === sceneKey || performance.now() < (st.pathWait ?? 0)) return;
  st.pathKey = sceneKey;
  port.send({ type: 'partsOnPath', sceneKey, nMech: a.store.mspec.parts.length }).then((r) => {
    if (A !== a || st.pathKey !== sceneKey) return;
    if (!r?.result) { st.pathKey = null; return; }   // 장면이 그새 바뀜 — 다음 갱신에서 다시
    st.path = r.result.observed > 0 ? { shares: r.result.shares } : null;
    // 아직 관측면에 닿은 빛이 없으면(계산 막 시작) 2 초 뒤 다시 잼 — 예전엔 그 장면 동안 '광경로 검출 전' 으로 굳었음(2026-11-12 평가)
    if (!st.path) { st.pathKey = null; st.pathWait = performance.now() + 2000; }
    renderAuto(); renderMarkers();
  }, () => { if (st.pathKey === sceneKey) st.pathKey = null; });
}
const adMilkyPart = (M, avail) => (avail.milky.ok ? (avail.milky.parts.find((i) => M.observe.faces.some((f) => f.part === i)) ?? avail.milky.parts[0]) : null);
const adClone = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
// 기구 최적화 카드 펼침 상태 — 새로고침해도 기억(브라우저별 편의 설정)
const AD_OPEN_KEY = 'uds.m3.autoOpen';
function adSetOpen(v) { adState().open = v; try { localStorage.setItem(AD_OPEN_KEY, v ? '1' : '0'); } catch {} renderAuto(); }
// 기구 최적화 항목·설정 바꾸기(왼쪽 칸·가운데 타일 공용)
function adSel(k, v) {
  const st = adState(); if (st.running) return;
  st.flash = '';
  if (k === 'priority') {
    st.sel.keepCount = v === 1;
    st.sel.uniformity = v === 2;
  } else if (k === 'keepCount') {
    st.sel.keepCount = v; st.sel.uniformity = false;
  } else if (k === 'position') { st.sel.positionChosen = true; const av = adAvail(A.store.mspec); st.sel.leds = !!v && !!av.leds?.ok; st.sel.height = false; }   // ① 위치/개수 = LED 폭 위치·개수만 — 높이는 검토 안 함(2026-11-25 사용자: 효과 없음)
  else st.sel[k] = k === 'milkyMax' ? clampCap(v) : v;
  if(['wallR','edgeR','boardR'].includes(k))st.sel.ringMeasured=false;
  if(k==='ringMeasured' && v){
    for(const [name,def] of Object.entries({wallR:95,edgeR:95,boardR:90}))st.sel[name]??=def;
  }
  if (k === 'shapePart') st.sel.shapeAuto = false;   // 직접 고르면 검출 결과가 바뀌어도 그대로(목록에서 빠질 때만 다시 자동)
  if (k === 'housingPart') st.sel.housingAuto = false;
  st.sel.boost = false;   // 보완 자동 추가는 화면에서 뺌(④ 케이스 면은 2026-10-30 다시 켬 — 설계 인자 ④ 줄)
  renderAuto(); renderMarkers();   // ③ 대상 부품 강조 갱신
}
// 설계 인자 현황판의 '지금 설계' 값 — Milky(① 대상 부품) · LED 개수 · 형상 변경 여부 · 지금 균일도
function factorNow() {
  const M = A.store.mspec, S = A.store.session, st = adState(), mp = A.tileState?.milkyPart ?? null, sel = A.tileState?.sel ?? st.sel ?? {};
  let n = null; try { n = ledsNow(M, S.line).list.length; } catch { n = null; }
  const stt = A.prog?.snapshot()?.stats, on = (k) => !!st.sel?.[k];
  return { milky: mp != null ? +M.parts[mp].material.milky : null, milkyCap: Number.isFinite(sel.milkyMax) ? sel.milkyMax : null, leds: n != null ? `LED ${n}개` : '–', shape: M.parts.some((p) => p.shapeMod) ? '형상 변경됨' : '원래 형상',
    housing: (() => { const hp = sel.housingPart; if (!(hp >= 0) || !M.parts[hp]) return '–'; const f = M.parts[hp].finish; return `${M.parts[hp].name} · ${f ? finishText({ ...f, ...(M.parts[hp].coating ? { coating: M.parts[hp].coating } : {}) }, reflCat()) : '–'}`; })(),
    on: { milky: on('milky'), position: on('leds') || on('height') || on('position'), shape: on('shape'), housing: on('housing') }, Ulen: stt?.Ulen, Uwid: stt?.Uwid, eff: A.prog?.snapshot()?.photometry?.eff, tgLen: M.observe.targetLen, tgWid: M.observe.targetWid, locked: st.locked ?? {} };
}
const withChecks = (r) => (r ? { ...r, targetLum: A.store.mspec.observe.targetLum ?? null, lumOn: !!A.store.mspec.observe.targetLumOn, matPending: A.store.mspec.parts.filter((p) => p.matAuto).length } : null);   // 항목별 판정에 쓰는 지금 값
// 양끝에서 축 방향으로 쏘는 도광 바는 길이 전체에 LED를 재배치하지 않는 것이 기본.
// 사용자가 LED 변경을 직접 선택하면 일반 배치 탐색과 간섭 검사를 진행한다.
function endFed(M, line) {
  if (!line || line.closed || M.light.kind !== 'step') return false;
  try {
    const sOf = (p) => line.toSW(...line.to2D(p))[0], dist = Math.min(25, line.length / 3);
    return !!sideLitEnds(L.currentEmitters(M, line).map(({ pos, axis }) => {
      const s = sOf(pos), along = (sOf(pos.map((x, i) => x + axis[i] * dist)) - s) / dist;
      return { s, along, normal: Math.sqrt(Math.max(0, 1 - along * along)) };
    }), line.length);
  } catch { return false; }
}
function renderAuto() {
  const el = $('#m3-auto'), st = adState();
  renderGuide();
  A?.results?.setOptRun?.(st.running ? st.running.frac ?? 0 : null);   // 결과 칸 판정 옆 단추 = '최적화 진행 중 N%'
  monitorSummary();
  el.hidden = false;   // 닫혀 있어도 한 줄 머리는 늘 보인다(메뉴가 사라진 것처럼 보이지 않게)
  $('#m3-dock')?.classList.toggle('collapsed', !st.open);   // 접으면 아래 칸 = 한 줄(대시보드 숨김)
  const M = A.store.mspec, avail = adAvail(M);
  if (!st.running && !st.sel.positionChosen && !st.locked?.position) {
    st.sel.leds = !!avail.leds.ok && !endFed(M, A.store.session.line);
  }
  adDetectPath();
  if (!st.running && !avail.shape.parts?.includes(st.sel.shapePart)) st.sel.shapeAuto = true;   // 직접 고른 대상이 목록에서 빠지면 다시 자동
  if (!st.running && !avail.housing.parts?.includes(st.sel.housingPart)) st.sel.housingAuto = true;
  if (!st.running && st.sel.shapeAuto !== false) st.sel.shapePart = avail.shape.ok ? avail.shape.parts[0] : -1;   // 자동 = 빛이 가장 많이 지나는 부품(검출 전 = 첫 후보)
  if (!st.running && st.sel.housingAuto !== false) { const k = defaultHousingPart(M, adInfo().boxes); st.sel.housingPart = avail.housing.ok ? (avail.housing.parts.includes(k) ? k : avail.housing.parts[0]) : -1; }   // ② 자동 = 관측 부품을 감싸는 가장 큰 불투명 부품(광경로 위일 때), 아니면 빛이 가장 많이 닿는 부품
  const mp = st.running ? st.milkyPart : adMilkyPart(M, avail), sel = { ...st.sel, ringAvailable:M.light.kind==='step' && A.store.session.line?.kind==='circle', endFed: !st.sel.positionChosen && avail.leds.ok && !st.sel.leds && !st.locked?.position && endFed(M, A.store.session.line), milkyMax: st.sel.milkyMax ?? capDefault(st.sel, avail, mp != null ? M.parts[mp].material.milky : 0) };
  const hm = st.sel.housingPart >= 0 ? reflCat().find((e) => !e.special && e.id === M.parts[st.sel.housingPart]?.reflMaterial) : null;   // ④ 대상 반사 소재
  A.tileState = { avail, sel, running: st.running, names: partNames(M.parts), milkyPart: mp, housingMat: hm ? { name: hm.name, max: hm.max } : null, path: st.path ?? null };
  if (!st.open) {   // 설정(tileState)은 위에서 먼저 — 설계 인자 현황 줄 체크가 접힘과 무관하게 보이게
    el.innerHTML = '<button type="button" class="m3-ad-collapsed" data-ad="open" aria-expanded="false"><i class="m3-fl">5</i>기구 최적화 <span class="mut">— 목표 미달일 때 Milky·LED 위치·형상 후보 찾기 · 펼치기 ▴</span></button>';
    el.querySelector('[data-ad="open"]').onclick = () => { adSetOpen(true); };
    A.optDash?.refresh();   // 접혀 있어도 설계 인자 현황의 체크 상자는 갱신
    return;
  }
  { const g = pool?.gpu?.(); A.optDash?.setDev?.(!g ? '' : g.ok ? 'GPU 계산' : g.retry ? 'CPU 계산(GPU 복구 중)' : 'CPU 계산'); }
  A.optDash?.refresh();
  // 창 화면(2026-11-08): 설정 · 진행 · 결과 — 실행하면 진행, 끝나면 결과로 넘어감. 탭 없음 — 머리에 단계 표시만, 진행 기록은 결과 아래 접는 칸(2026-11-12)
  const hasRes = !!(st.result || st.lastResult || (st.undo && st.applied) || st.hist?.length), hasRun = !!st.running || !!A.optDash?.hasRun?.();
  let mode = st.view ?? 'set'; if (mode === 'result' && !hasRes) mode = 'set'; if (mode === 'run' && !hasRun) mode = 'set';
  monitor?.setMode?.(mode, { set: true, run: hasRun, result: hasRes }); A.adMode = mode;
  monitor?.el?.classList.toggle('show-chart', !!st.showChart);
  const effects = (st.result ?? (st.undo ? st.applied : null))?.effects ?? null;   // 항목별 효과 — 실행이 끝날 때 결과에 붙임(적용 뒤에도 남음)
  renderAutoPanel(el, { mode, hasResult: hasRes && mode === 'set' && !st.running, now: factorNow(), effects, hist: st.hist, locked: st.locked, flash: st.flash, caseView: adCaseView(), avail, sel, running: st.running && { ...st.running, paused: !!st.paused }, result: withChecks(st.result ?? st.lastResult), viewOnly: !st.result && !!st.lastResult, resultOpen: !!st.resultOpen, names: partNames(M.parts), canRevert: !!st.undo, applied: st.undo ? withChecks(st.applied) : null, noLine: !A.store.session.line, noLed: A.store.session.line ? adBlock() : '', milkyPart: mp, housingMat: hm ? { name: hm.name, max: hm.max } : null, catalog: reflCat() }, {
    onSel: (k, v) => adSel(k, v),
    onAction: (k, v) => ({ scope: () => { const p = scopePresets(avail, st.sel).find((x) => x.k === v); if (p) for (const [q, on] of Object.entries(p.sel)) adSel(q, on); }, caseSort: () => adCaseSort(v), casePick: () => adCasePick(v), caseRun: adCaseRun, applyBlocked: () => { st.flash = `LED ${st.result?.clash ?? ''}개가 부품과 겹치거나 PCB 밖에 놓여 적용할 수 없음 — 다른 후보(오른쪽 '지난 최적화 후보' 표)를 고르거나 [취소] 후 LED 배치·개수를 바꿔 다시 실행하세요`; renderAuto(); }, shapeDeep: adShapeDeep, continue: adContinue, reduceRing, applyMilky: () => adApplyMilky(+v), hpick: () => adPickHist(+v), chart: () => { st.showChart = !st.showChart; renderAuto(); }, toSet: () => { st.view = 'set'; renderAuto(); }, toResult: () => { st.view = 'result'; renderAuto(); }, close: () => monitor?.close(), apply: adApply, applyAlt: adApplyAlt, twoRow: adTwoRow, cancel: adCancel, revert: adRevert, step: adStep, view: () => { st.resultOpen = true; renderAuto(); }, hide: () => { st.resultOpen = false; renderAuto(); }, cmp3d: () => openCompare(), exLed: () => command('export-led'), exMech: () => command('export-mech'), exCad: () => command('cad-change'), pvSwap: () => { const r = st.result; if (!r) return; r.pvBefore = !r.pvBefore; A.meshShown = null; renderView(); renderAuto(); } })[k]?.(),
  });
}
// 접은 창에 보일 현재 결과 — 실행 중 = 진행률, 결과 있음 = 후보 값, 그 밖 = 지금 값(길이·폭 균일도)
// 기구 최적화를 시작할 수 없는 이유 — 없으면 ''. 페이지를 연 직후 LED 도면을 읽기 전에 실행하면 'LED 가 없음' 으로 실패했음
let adLedCache = null;
function adBlock(M = A.store.mspec, line = A.store.session.line) {
  if (refining) return '정밀 메시를 만드는 중 — 끝난 뒤 실행하세요';
  if (!line) return '관측 라인이 없음';
  if (M.light.kind === 'none') return 'LED 를 먼저 지정하세요 — ① 광원(LED) 지정';
  if (M.light.kind === 'step' && M.light.step && !getLedMesh()) return 'LED 도면을 읽는 중';
  const key = JSON.stringify(M.light), mesh = getLedMesh();   // 계산 갱신마다 불림 — 광원이 그대로면 다시 안 잼
  if (adLedCache?.key !== key || adLedCache.line !== line || adLedCache.mesh !== mesh) { let n = 0; try { n = L.currentEmitters(M, line).length; } catch { n = 0; } adLedCache = { key, line, mesh, n }; }
  return adLedCache.n ? '' : 'LED 를 먼저 지정하세요 — ① 광원(LED) 지정';
}
function monitorSummary() {
  if (!A || !monitor) return;
  A.cmd?.update(A.store.session, A.store.mspec);   // 상단 ⑤ 표시 — 계산이 끝난 뒤 최적화가 끝나거나 중지돼도 바뀌게
  monitor.setDone(!A.ad?.running && (!!A.ad?.result || !!A.cmd?.flow?.()?.opt?.done));   // 창 제목 ✓ = 최적화를 끝냈거나 할 필요 없음
  const st0 = A.ad, av0 = adAvail(A.store.mspec), nSel = AD_ITEMS.filter(([, , ks]) => ks.some((k) => st0?.sel?.[k] && av0[k]?.ok)).length, block = adBlock();
  monitor.setCtl(optCtl({ running: !!st0?.running, paused: !!st0?.paused, canRun: !block && nSel > 0, hasResult: !!st0?.result, why: block || '펼쳐서 최적화할 항목을 체크하세요' }), adCtl);
  const st = A.ad, M = A.store.mspec, cell = (t, v, g) => `<b class="${Number.isFinite(v) && Number.isFinite(g) ? (v + 1e-9 >= g ? 'ok' : 'bad') : ''}">${t} ${fmtJudge(v)}</b>`;   // 판정 값 = 내림(결과 창과 같게)
  if (st?.running) { monitor.setSummary(`<b>${st.paused ? '일시정지' : '진행'} ${fmtProg((st.running.frac ?? 0) * 100)}%</b>`); return; }
  const b = st?.result?.best, sn = A.prog?.snapshot(), s = sn?.stats, calc = ['running', 'pending', 'starting'].includes(sn?.state) ? `<b>계산 ${fmtProg(sn.progress ?? simPct(s?.relNoise, sn.targetNoise))}%</b> ` : '';
  if (!b && (!s || s.empty || s.relNoise > 0.05)) { monitor.setSummary(`<b>실행 전</b> ${calc || `<span>${!A.store.session.line ? '관측면 지정 전' : sn?.state === 'paused' ? '계산 일시정지' : '계산 대기'}</span>`}`); return; }   // 초반 값은 노이즈 · 계산하지 않을 때 '계산 중' 으로 보이던 것(2026-11-07)
  const U = b ? [b.Ulen, b.Uwid] : [s.Ulen, s.Uwid], pv = !b && !!s?.preview, c2 = (t, v, g) => (pv ? `<b>${t} ${fmtJudge(v)}</b>` : cell(t, v, g));   // 미리보기 = 판정 색 없음
  monitor.setSummary(`${b ? '<b>진행 100%</b> <span>후보</span> ' : `<b>실행 전</b> ${calc}`}${pv ? '<span>Quick</span> ' : ''}${c2('길이', U[0], M.observe.targetLen)} ${c2('폭', U[1], M.observe.targetWid)}`);
}
function adStop() { const st = adState(); if (!st.running || !st.runner) return; st.paused = false; st.runner.cancel(); setStatus('기구 최적화 중지됨'); A.optDash?.stop(); }
function adPause(on) {
  const st = adState(); if (!st.running || !st.runner) return;
  st.paused = on; on ? st.runner.pause() : st.runner.resume(); A.optDash?.setPaused(on);
  setStatus(on ? '기구 최적화 일시정지 — 지금 계산하던 부분까지만 끝내고 멈춤' : '기구 최적화 이어서 실행'); renderAuto();
}
function adCtl(k) {
  if (!A) return;   // 3D 화면이 아직 준비 전(예제 불러오는 중)에 누름 — 오류 창 대신 무시(2026-11-12)
  const st = adState();
  if (k === 'pause') adPause(true);
  else if (k === 'stop') adStop();
  else if (st.running) { if (st.paused) adPause(false); }
  else { if (st.result) { if (!globalThis.confirm?.(rerunAsk(st.result.best))) return; adCancel(); } adRunBoost(); }
}
// 광분포 시뮬레이션 단추: 실행 = 일시정지면 이어서, 그 밖에는 처음부터 · 기구 최적화 중에는 쓰지 않음
function calcCtl(k) {
  if (!A || A.ad?.running) return;
  const s = A.prog.snapshot();
  if (k === 'pause') A.prog.pause();
  else if (k === 'stop') A.prog.stop();
  else if (s.state === 'paused' && !s.stopped) A.prog.resume();
  else if (!['running', 'pending', 'starting'].includes(s.state)) restartCalc();
}
// 실행 문맥 = 시작 때 스냅샷 { M0: mspec 복사, line, G, obs, rt: 기구 런타임, mp: ① 대상 부품 } — 평가·미리보기·적용이 모두 이것 기준
// 형상 원본 = 원본 메쉬 + 크기·위치 조절(이미 적용된 shapeMod 는 빼고 — 적용 때 shapeMod 를 바꿔 끼우므로 평가와 같게)
// 같은 (원본, xform) 이면 같은 객체 — 세분·높이맵 메모(메쉬 객체 기준)가 맞도록
function adBaseMesh(i, ctx) {
  const rt = ctx.rt, raw = (rt.raw ?? rt).parts[i], xf = ctx.M0.parts[i].xform;
  if (isIdentityXform(xf)) return raw;
  const st = adState(), k = JSON.stringify(xf), c = (st.base ??= [])[i];
  if (c && c.raw === raw && c.k === k) return c.mesh;
  const b = bounds(raw.positions), mesh = scaleMoveMesh(raw, xf, [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]);
  st.base[i] = { raw, k, mesh };
  return mesh;
}
// 형상 후보 메쉬 — 세분은 메모(refinedFor: 후보 27개도 R 3개 → 세분 3번). hDiv = R/hMax(STEP 은 거칠게 3)
// hBottom = lineVarH(mod) — runtime.applyPartMods 와 같게(평가 형상 = 적용 형상)
const QUICK_MS = 60000;   // 빠른 검토: 후보당 시간 상한(2026-11-15 사용자 확인) — 오차가 ±2.5%p(QUICK_SE)에 닿으면 그 전에 멈춤
const SHAPE_CRN = 424242;   // 형상 후보 공통 시드 기준(같은 난수 비교)
const adShapeMesh = (base, mod, hDiv = 8) => deformPart(refinedFor(base, mod.frame, bumpCenters(mod), mod.R, Math.max(0.1, mod.R / hDiv), lineVarH(mod)), mod.frame, heightsFor(base, mod.frame, mod.cell), mod);
// ② 설계 → LED STEP 배치(step.virtual): Solver 위치 목록이면 { positions }(STEP 편집 배치), 아니면 균등 { count, pitch, rows, rowGap }
const stepVirtOf = (d, rw) => (d.positions ? { positions: d.positions.map((q) => ({ s: q.s, w: q.w ?? 0, dz: d.cavity?.dz ?? 0, mount: q.mount })) } : { count: d.count, pitch: d.pitch, ...rw });
const samePos = (a, b) => JSON.stringify((a ?? null) && a.map((q) => [q.s, q.w ?? 0, q.mount ?? null])) === JSON.stringify((b ?? null) && b.map((q) => [q.s, q.w ?? 0, q.mount ?? null]));
// 설계 → (mspec 복사본, 기구 메쉬) — 형상은 후보 메쉬로 바꾼 부품 포함
// 탐색, 정밀 검증, 전후 비교, 실제 적용에서 같은 원래 실장 자세를 사용한다.
function xyDesign(d, ctx) {
  if (!ctx?.mounts || !d?.positions?.length) return d;
  return { ...d, positions: xyPositions(ctx.line, d.positions, ctx.mounts, { lockRotation: ctx.lockRotation }) };
}
function applyCavity(M,cavity){
  if(cavity.edge){
    const cover=M.parts[cavity.edge.part];
    for(const f of cavity.edge.faces)cover.faceFinish[f]={kind:'specular',R:cavity.edgeR??cavity.R};
  }
  for(const m of cavity.mods){
    M.parts[m.i].ringMod=m;
    if(m.finish)applyFinish(M,{part:m.i,...m.finish});
  }
}
function designScene(d, ctx) {
  d = xyDesign(d, ctx);
  const M = adClone(ctx.M0), rt = ctx.rt, mp = ctx.mp;
  if (mp != null && d.milky != null) M.parts[mp] = setPartMaterialParam(M.parts[mp], 'milky', d.milky);
  const rw = { rows: d.rows === 2 ? 2 : 1, rowGap: d.rows === 2 ? d.rowGap ?? 0 : 0 };   // 열 배치(spec P4 §2.2b) — d.rows 없음 = 1열
  if (M.light.kind === 'manual' && d.count != null && d.rows >= 3 && d.positions?.length) Object.assign(M.light.manual, { count: d.positions.length, pitch: 0, rows: 1, rowGap: 0, positions: d.positions });   // N열(3열 이상, 2026-11-25) = 위치 목록 그대로 · 저장 형식(1|2열)과 맞게 총수 1열로
  else if (M.light.kind === 'manual' && d.count != null) { Object.assign(M.light.manual, { count: d.count, pitch: d.pitch }, d.rows != null ? rw : {}); if (d.positions?.length) M.light.manual.positions = d.positions; }
  if (M.light.kind === 'step' && M.light.step && d.count != null && d.stepVirt) M.light.step.virtual = stepVirtOf(d, rw);   // Solver 위치 목록 = STEP 편집 배치
  if (d.finish) applyFinish(M, d.finish);   // ④ 그 부품 기본 면 처리
  if (d.dz) applyDz(M, d.dz, ctx.line.frame.d);   // ⑤ STEP offset(+발광점) / 직접 배치 깊이 — 가상 배치는 stepLayout 이 offset 을 따름
  let parts = rt.parts;
  if(d.cavity){
    applyCavity(M,d.cavity);
    parts=parts.slice();
    // 같은 실행 내에서 치수와 원본 메시가 같은 부품만 재사용한다.
    const meshes=ctx.ringMeshes ??= new Map();
    for(const m of d.cavity.mods){
      const base=parts[m.i],key=JSON.stringify(m),old=meshes.get(m.i);
      const mesh=old?.base===base && old.key===key ? old.mesh : ringMesh(base,m);
      meshes.set(m.i,{base,key,mesh});
      parts[m.i]=mesh;
    }
  }
  if (d.shape) {
    const i = d.shape.part, base = adBaseMesh(i, ctx), mod = shapeModFor(d.shape, M, ctx.line, shapeFrame(base, ctx.line));
    // 동일한 형상에 Milky만 다시 계산하면 세분과 변형을 반복하지 않는다.
    const key = JSON.stringify(mod);
    const cached = ctx.lastMesh;
    const mesh = cached?.base === base && cached.key === key ? cached.mesh : adShapeMesh(base, mod);
    ctx.lastMesh = { base, key, mesh };
    if (d.shape.gm != null && M.parts[i].material?.kind === 'milky') M.parts[i] = setPartMaterialParam(M.parts[i], 'milky', d.shape.gm);   // 쐐기와 함께 낮춘 도광부 Milky(2026-12-15)
    parts = rt.parts.map((p, j) => (j === i ? mesh : p)); M.parts[i].shapeMod = mod;
  }
  return { M, parts };
}
// LED 중심 = 그 설계(M: ② 가 바꾼 개수·피치 반영)의 발광점을 관측 평면에 투영
// e·c 용 중심선(관측 좌표 path·halfW·closed·L)과 ℓ(LED 피치: 직접·가상 배치 = 그 피치/균등 L/n, LED STEP 원래 = 발광점 평균 간격, 1개 = L/4)도 저장 — shapeMod 만으로 형상 결정
const adPaths = new WeakMap();   // 라인·기준 좌표별 중심선 메모(후보마다 다시 표본하지 않게)
// ③ 형상 기준 좌표 = 대상 부품 윗면 방향(관측면이 기울거나 꺾여도 부품 두께를 바르게 — 2026-10-29). 원본 메쉬별 메모
const SHAPE_F = new WeakMap();
const shapeFrame = (base, line) => { let m = SHAPE_F.get(base); if (!m || m.line !== line) SHAPE_F.set(base, (m = { line, F: partFrame(base, shapeReferenceFrame(line)) })); return m.F; };
function shapeModFor({ dt, h, R, e = 0, c = 0, kL = null, kW = null, kF = null }, M, line, F = line.frame) {   // kL·kW = 길이·폭 두께 곡선(제어점, mm)   // F = 형상 기준 좌표(shapeFrame — 대상 부품 윗면 방향)
  const em = L.currentEmitters(M, line);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const centers = em.map((x) => [dot(x.pos, F.u), dot(x.pos, F.v)]);
  let PM = adPaths.get(line); if (!PM) adPaths.set(line, (PM = new Map()));
  const fk = F.d.map((x) => x.toFixed(6)).join(); let P = PM.get(fk); if (!P) PM.set(fk, (P = pathFromLine(line, F)));   // 기준 좌표별
  const lv = M.light.kind === 'step' ? M.light.step?.virtual ?? null : null, lay = M.light.kind === 'manual' ? M.light.manual : lv && !lv.positions ? lv : null;   // 편집한 배치 = 발광점 간격으로
  const ell = ledEll({ pitch: lay?.pitch ?? 0, count: lay?.count ?? 0, ss: centers.map(([x, y]) => swOnPath(P, x, y)[0]), L: P.L });
  return { frame: { u: F.u, v: F.v, d: F.d }, dt, h, R, e, c, ...(kL?.some((v) => v) ? { kL } : {}), ...(kW?.some((v) => v) ? { kW } : {}), ...(kF?.v?.some((v) => v) ? { kF } : {}), centers, cell: 0.5, path: P.path, halfW: P.halfW, closed: P.closed, L: P.L, ell };
}
// LED 아래 받침(PCB) 검사 준비(2026-12-15) — 광원으로 옮긴 원래 LED·추적 제외 부품은 뺌. 반환 { off(발광점들) = PCB 밖·허공 LED 번호, n, half, down } | null
function ledSupport(M0, rt, line) {
  const ref = stepRefEmitter(M0.light.step); if (!ref) return null;
  const { partOf } = rt.combined, skip = M0.parts.map((p) => p.role === 'light' || !!p.untrace), mask = new Uint8Array(partOf.length); for (let t = 0; t < partOf.length; t++) if (skip[partOf[t]]) mask[t] = 1;
  const al = Math.hypot(...ref.axis) || 1, n = ref.axis.map((v) => v / al), half = ledHalfWidth(M0, line) * 0.9;
  const down = (p) => { const h = intersectRay(rt.bvh, p[0], p[1], p[2], -n[0], -n[1], -n[2], 1e-6, Infinity, -1, -1, mask); return h ? { t: h.t, pcb: M0.parts[partOf[h.tri]]?.role === 'pcb' } : null; };
  const lateral = (e) => widthDirection(line, e.s ?? line.toSW(...line.to2D(e.pos))[0], n);
  return { off: (emitters) => offSupport({ down, ref: ref.pos, emitters, lateral, half }), n, half, down, ref };
}
// 같은 위치, 같은 상대 부품인 경우만 기존 간섭으로 인정한다.
async function inspectDesign(d, ctx, M0, rt, line) {
  if (M0.light.kind !== 'step') return { state: 'unchecked', count: 0 };
  try {
    const tick = pacer(), sup = d.cavity || Math.abs(d.dz ?? 0) > 1e-9 ? null : ledSupport(M0, rt, line);
    async function hits(M, mech) {
      const lay = L.stepLayout(M, line), em = L.currentEmitters(M, line);
      if (lay?.err || !lay?.leds?.length || !em.length) throw Error('LED 배치 확인 필요');
      const out = new Map(), parts = tracedParts(mech, M.parts);
      function add(i, key) {
        const pos = em[i]?.pos;
        if (!pos) throw Error('LED 위치 확인 필요');
        out.set(pos.map(x => x.toFixed(4)).join(',') + '/' + key, 'LED ' + (i + 1) + ' · ' + (key === 'support' ? '지지면 이탈' : '부품 ' + (Number(key.slice(2)) + 1)));
      }
      const byPart = new Map(em.map((e, i) => [e.part, i]));
      const excluded = new Set(lay.excluded);
      for (const k of lay.leds) {
        if (excluded.has(k)) continue;
        await tick();
        const i = byPart.get(k);
        if (i == null || !lay.parts[k]) throw Error('발광면이 지정되지 않은 LED');
        if(d.cavity && M!==M0){
          const pcb=d.cavity.mods[1], P=lay.parts[k].positions;
          let z=Infinity;
          for(let j=0;j<P.length;j+=3){
            z=Math.min(z,P[j+2]);
            const r=Math.hypot(P[j]-pcb.c[0],P[j+1]-pcb.c[1]);
            if(r<pcb.low[0]+.04 || r>pcb.low[1]-.04)add(i,'support');
          }
          if(Math.abs(z-pcb.z[1])>.03)add(i,'support');
        }
        for (const key of interferenceKeys(lay.parts[k], parts, [], []).keys()) add(i, key);
      }
      const boxes = checkInterference({ rt: { ...rt, parts: mech }, mspec: M, bodies: L.ledBodies(M, line), exclude: ledPcbEx(M, line, rt) });
      for (const x of boxes.items) if (x.kind !== 'potted') add(byPart.get(x.led), 'p:' + x.part);
      for (const i of sup?.off(em) ?? []) add(i, 'support');
      return out;
    }
    const { M, parts } = designScene(d, ctx), before = await hits(M0, rt.parts), after = await hits(M, parts);
    const added = [], existing = [];
    for (const [k, label] of after) (before.has(k) ? existing : added).push(label);
    return { state: 'checked', count: added.length, added, existing };
  } catch (err) {
    console.warn('LED 간섭 검사 실패', err);
    return { state: 'failed', count: 1 };
  }
}
async function designClash(...args) { return (await inspectDesign(...args)).count; }
// ② LED 폭 위치 이동 후보(2026-10-30) — LED STEP 만. 지금 배치(s 목록)를 폭 c(기준 LED 대비 mm)로 옮겨 봄: −16~+16 mm, 1 mm 간격.
// 받는 조건: (1) LED 몸체가 기구 부품과 새로 겹치지 않음 (2) 몸체 양쪽 가장자리 아래가 원래와 같은 높이의 면(PCB 위 — 가장자리 밖으로 떠 있지 않음). 링·곡선은 LED마다 로컬 폭 방향(X·Y)을 사용.
// 광원으로 옮긴 원래 LED·추적 제외 부품은 검사에서 뺌. 반환 { cs:[0 포함], ss } | null
async function lateralCandidates(M0, line, rt, ctx) {
  if (M0.light.kind !== 'step' || !line) return null;
  let em = []; try { em = L.currentEmitters(M0, line); } catch { return null; }
  const ref = stepRefEmitter(M0.light.step); if (!em.length || !ref) return null;
  const ss = [...new Set(em.map((e) => rw4(wrapS(line, line.toSW(...line.to2D(e.pos))[0]))))].sort((a, b) => a - b);
  const off = M0.parts.map((p) => p.role === 'light' || !!p.untrace), mech = rt.parts.map((p, j) => (off[j] ? null : p));
  const sup = ledSupport(M0, rt, line), { n, half } = sup, down = (p) => sup.down(p)?.t ?? Infinity, t0 = down(ref.pos), cs = [0];
  const okAt = (e) => { const lat = widthDirection(line, e.s, n); return [-1, 0, 1].every((sg) => Math.abs(down(e.pos.map((v, k) => v + sg * half * lat[k])) - t0) < 0.3); };
  // 개수를 바꾸면 LED 가 사이 자리에도 놓임(2026-12-15) — 처음~끝 LED 사이를 2 mm 안쪽으로 훑음. 안 옮겼을 때 PCB 위인 자리만 비교
  const at = (w, L0) => virtualEmittersAt({ parts: L.ledPartsNow(M0), step: M0.light.step, line, positions: xyPositions(line, L0.map((s) => ({ s, w })), ctx.mounts, { lockRotation: ctx.lockRotation }) });
  let mid = []; try { const N = Math.min(400, Math.ceil((ss.at(-1) - ss[0]) / 2)); const all = Array.from({ length: Math.max(0, N - 1) }, (_, i) => ss[0] + ((i + 1) * (ss.at(-1) - ss[0])) / N), em0 = at(0, all); mid = all.filter((_, i) => okAt(em0[i])); } catch { mid = []; }
  const tick = pacer();   // LED 마다 화면에 양보 — 후보 하나(LED 72개 검사)가 0.9초씩 화면을 멈췄음(2026-11-15)
  const clashN = async (c) => { const { M, parts } = designScene({ ...ctx.cur, positions: ss.map((s) => ({ s, w: c })), count: ss.length, rows: 1, rowGap: 0, stepVirt: true }, ctx); const lay = L.stepLayout(M, line);
    const tp = tracedParts(mech, M.parts), bx = boxClashN(M, line, rt); let n = 0;
    for (const k of lay?.leds ?? []) { await tick(); if (lay.parts[k] && C_interf(lay.parts[k], tp)) n++; }
    return { lay, n: Math.max(bx, n) }; };
  let base = 0; try { base = (await clashN(0)).n; } catch { return null; }
  // c mm 옮긴 자리가 들어가는가(겹침이 늘지 않고 PCB 위) — 소수 자리(2열 ±1.5 등)도 같은 검사(2026-11-26)
  const fitAt = async (c) => {
    await tick();
    try {
      const { lay, n: nc } = await clashN(c); if (nc > base) return false;
      return (lay.emitters ?? []).every(okAt) && (!mid.length || at(c, mid).every(okAt));   // 전에는 처음·가운데·끝 3개만 봤음
    } catch { return false; }   // 배치 실패 = 후보 아님
  };
  for (let c = -16; c <= 16; c++) if (c && await fitAt(c)) cs.push(c);   // 1 mm 간격(2026-11-03) — 비교는 엔진이 2 mm 로 훑고 ±1 mm
  return cs.length > 1 ? { cs, ss, fitAt } : null;
}
const C_interf = (m, mech) => newInterference(m, mech, [], new Map()) != null;   // 겹침이 있는가만 — 찾는 즉시 멈춤(깊이를 끝까지 재지 않음)
// 결과 프로파일 아래에 찍을 LED 위치(라인 좌표 s, w) — 배치·라인이 같으면 캐시
// 원설계 LED 위치 = LED STEP 그대로(편집·최적화·개별 조정·빛 끔 전) · 직접 배치 = 최적화를 처음 적용하기 전 값(light.originManual). 기준이 없으면 null
let ledChgCache = null;
function ledOriginOf(M, line) {
  const Lt = M.light;
  if (Lt.kind === 'step' && Lt.step?.emitters?.length) return L.currentEmitters({ ...M, light: { ...Lt, ledAdjust: null, step: { ...Lt.step, virtual: null, excluded: [] } } }, line);
  if (Lt.kind === 'manual' && (Lt.originManual || Lt.ledAdjust)) return L.currentEmitters({ ...M, light: { ...Lt, ledAdjust: null, manual: { ...Lt.manual, ...Lt.originManual } } }, line);
  return null;
}
function ledChangeNow(M = A.store.mspec, line = A.store.session.line) {
  if (!line) return null;
  const key = JSON.stringify([M.light, M.parts.map((p) => p.xform ?? null)]);
  if (ledChgCache?.key === key && ledChgCache.line === line) return ledChgCache.v;
  let v = null;
  try {
    const O = ledOriginOf(M, line);
    if (O?.length) {
      const sw = (e) => { const [s, w] = line.toSW(...line.to2D(e.pos)); return { s, w, pos: e.pos }; };
      const { list, em } = ledsNow(M, line), cur = list.length ? list.filter((r) => r.e && !r.excluded).map((r) => ({ ...sw(r.e), n: r.n })) : em.map((e, n) => ({ ...sw(e), n }));
      v = ledChange(O.map(sw), cur);
    }
  } catch { v = null; }
  ledChgCache = { key, line, v };
  return v;
}
let ledSWCache = null;
function ledSW(M, line) {
  if (!line) return [];
  const key = JSON.stringify([M.light, M.parts.map((p) => p.xform ?? null)]);   // 배치·높이가 바뀌면 다시
  if (ledSWCache?.key === key && ledSWCache.line === line) return ledSWCache.v;
  let v = [];
  try { v = L.currentEmitters(M, line).map((e) => { const [s, w] = line.toSW(...line.to2D(e.pos)); return { s, w }; }); } catch { v = []; }
  ledSWCache = { key, line, v };
  return v;
}
// 3D 광경로 화살표 — 주광경로 1개(실제 광자 경로, 굵기·숫자 = 비중)만. 이름표 = 지나는 부품 이름만(관측면 글씨는 관측면 화살표 하나). 보기 메뉴로 켜고 끔(uds.m3.paths)
let pathKey = '';
export const pathsOn = () => { try { return localStorage.getItem('uds.m3.paths') === '1'; } catch { return false; } };
export function setPathsOn(v) { try { localStorage.setItem('uds.m3.paths', v ? '1' : '0'); } catch {} pathKey = ''; drawLightPaths(); syncViewBtns(); }
// 대칭 영역 검토(2026-11-17 사용자 확인: 기본 켜짐) — 대칭 칸을 합쳐 빠르게. 최종 판정에는 쓰지 않음. 보는 사람별(uds.m3.sym)
export const symOn = () => { try { return localStorage.getItem('uds.m3.sym') !== '0'; } catch { return true; } };
export function setSymOn(v) { try { localStorage.setItem('uds.m3.sym', v ? '1' : '0'); } catch {} if (A) restartCalc(); }
// 작업의 대칭 정보 — 꺼짐 = null. 계산 중 비대칭이 보이면 symStats 가 off 를 적음(그 작업 동안 유지)
const jobSym = (G, line, em) => { if (!symOn()) return null; try { return detectSym(G, ledsSW(line, em)); } catch { return null; } };
// 이전 설정 두 개가 모두 켜져 있으면 실제로 보이던 선 보기를 우선한다.
function initialDisplay() {
  try {
    if (localStorage.getItem('uds.m3.lines') === '1') return 'lines';
    if (localStorage.getItem('uds.m3.xray') === '1') return 'xray';
  } catch {}
  return 'solid';
}
let displayMode = initialDisplay();
export const xrayOn = () => displayMode === 'xray';
export const linesOn = () => displayMode === 'lines';
export function setDisplayMode(mode) {
  displayMode = mode;
  try {
    localStorage.setItem('uds.m3.xray', xrayOn() ? '1' : '0');
    localStorage.setItem('uds.m3.lines', linesOn() ? '1' : '0');
  } catch {}
  A?.view?.setDisplay(mode);
  syncViewBtns();
}
export const setXrayOn = on => setDisplayMode(on ? 'xray' : 'solid');
export const setLinesOn = on => setDisplayMode(on ? 'lines' : 'solid');
// 관측면 보이기(기본 보임) — 보는 사람별 설정(uds.m3.obs). 관측면 고르는 중에는 늘 보임
export const obsOn = () => { try { return localStorage.getItem('uds.m3.obs') !== '0'; } catch { return true; } };
const obsShowNow = () => obsOn() || A?.store?.session?.pick === 'obs';
export function setObsOn(v) { try { localStorage.setItem('uds.m3.obs', v ? '1' : '0'); } catch {} A?.view?.setObsShow?.(obsShowNow()); syncViewBtns(); }
function syncViewBtns() {
  const el = document.querySelector('#m3-views'); if (!el) return;
  const set = (q, on) => { const b = el.querySelector(q); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
  const solo = !!A?.solo;
  set('[data-solid]', displayMode === 'solid'); set('[data-xray]', xrayOn()); set('[data-lines]', linesOn());
  set('[data-solo]', solo); set('[data-section]', !!A?.store.session.section);
  set('[data-paths]', !solo && pathsOn()); set('[data-obs]', !solo && obsOn());
  for (const b of el.querySelectorAll('[data-obs], [data-paths]')) b.disabled = solo;
  const b = el.querySelector('[data-solo]');
  if (b) {
    b.textContent = solo ? '복귀' : '선택만';
    b.disabled = !solo && (!!A?.store.session.pick || !A?.view?.selectedParts().length);
    b.title = solo ? '원래 시점과 표시 상태로 복귀 (Esc)' : '3D 화면이나 목록에서 부품을 선택한 뒤 해당 부품만 확대합니다.';
  }
}
function drawLightPaths() {
  if (!A?.view?.setLightPaths) return;
  const M = A.store.mspec, S = A.store.session, rt = getMech3d(), P = pathsOn() ? (A.simDash?.paths() ?? []).slice(0, 1) : [];   // 주광경로 1개만(2026-10-29: 두 경로·이름표가 헷갈림)
  const key = JSON.stringify(P.map((p) => [p.parts, p.refl, Math.round(p.share * 20)]));   // 5% 단위로 바뀔 때만 다시 그림
  if (key === pathKey) return;
  pathKey = key;
  if (!P.length || !rt) { A.view.setLightPaths([]); return; }
  let em = []; try { em = L.currentEmitters(M, S.line); } catch { em = []; }
  const avg = (pts) => pts.reduce((a, q) => a.map((v, k) => v + q[k] / pts.length), [0, 0, 0]);
  const ctr = (m) => { const b = bounds(m.positions); return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; };
  const oa = obsArrow(M, S.line, rt);
  if (!em.length || !oa) { A.view.setLightPaths([]); return; }
  // 빛 기둥 하나: 관측면 중심에 가장 가까운 LED 에서 관측 방향(축)으로 곧게 — 거친 부품마다 그 깊이에 멈춤점(이름표), 끝은 관측면.
  // (예전: LED 평균점에서 단계마다 옆으로 밀어 계단 → 화살표가 퍼져 판 가장자리 분포처럼 보임, 2026-10-27 의견)
  const ax = oa.axis, dotA = (q) => (q[0] - oa.pos[0]) * ax[0] + (q[1] - oa.pos[1]) * ax[1] + (q[2] - oa.pos[2]) * ax[2];
  const perp = (q) => { const t = dotA(q); return Math.hypot(...q.map((v, k) => v - oa.pos[k] - ax[k] * t)); };
  const ledE = em.reduce((a, e) => (perp(e.pos) < perp(a.pos) ? e : a)), led = ledE.pos;
  const at = (t) => led.map((v, k) => v + ax[k] * (t - dotA(led)));   // LED 를 지나는 축 위 깊이 t 의 점
  const up = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], side = S.line?.frame?.u ?? [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]], sl = Math.hypot(...side) || 1;
  const gap = Math.max(1.5, Math.min(6, oa.len * 0.2));   // 경로 2개는 나란히(살짝 옆)
  const base = P.map((p, i) => {
    const stops = [['LED', at(dotA(led))], ...p.parts.map((q) => [partName(M.parts, q), at(dotA(ctr(rt.parts[q])))]), ['관측면', at(0)]];
    const pts = stops.map(([, q]) => q.map((v, k) => v + (side[k] / sl) * gap * i)), last = pts[pts.length - 1];
    const nm = ['LED', ...p.parts.map((q) => partName(M.parts, q))];   // 이름표 = LED + 경로가 지나는 부품(2026-11-30 사용자: 각 부품 이름). 관측면은 관측면 글씨가 따로 있음
    return { pts: [...pts, last.map((v, k) => v + ax[k] * oa.len * 0.6)], names: nm, namePts: nm.map((_, k) => k), axis: ax, side: side.map((v) => v / sl), share: p.share, label: `${(p.share * 100).toFixed(0)}%${p.refl ? ' 반사' : ''}`, offset: i };
  });
  A.view.setLightPaths(base);   // 먼저 곧은 기둥(바로), 이어서 Worker 가 실제 광자 경로를 찾으면 바꿔 그림
  realLightPaths(P, base, ledE, key, oa, rt.parts.length, rt);
}
// 실제 광경로 — 계산 중인 장면(Worker 0)에서 그 경로로 관측면에 닿은 MC 광자 하나(면 적중 수 중앙값)의 꺾인 길:
// 부품 면에서 굴절·반사·내부 전반사로 꺾이는 모습. 이름표 = LED · 처음 들어간 부품 면 · 관측면 출사점. 못 찾으면 곧은 기둥 그대로
async function realLightPaths(P, base, ledE, key, oa, nMech, rt) {
  const sceneKey = A.prog?.snapshot?.().sceneKey, port = A.pool?.ports?.()[0];
  if (!sceneKey || !port) return;
  const out = await Promise.all(P.map(async (p, i) => {
    let r = null;
    try { r = await port.send({ type: 'path', sceneKey, emitter: ledE, want: `${p.refl ? 'R' : ''}:${p.parts.join('>')}`, nMech }); } catch { return base[i]; }
    const g = r?.path; if (!g?.pts?.length) return base[i];
    const end = g.pts[g.pts.length - 1], tail = end.map((v, k) => v + g.dir[k] * oa.len * 0.6);
    // 이름표 = 그 부품에 처음 들어간 점(들어간 횟수가 부품 수와 같을 때) — 다르면 부품 상자 안 첫 점(nameIndices, 예전엔 이름표를 뺐음). LED = 출발점
    const boxes = p.parts.map((q) => { const b = bounds(rt.parts[q].positions); return { min: b.slice(0, 3), max: b.slice(3, 6) }; });
    const at = g.enter?.length === p.parts.length ? g.enter : nameIndices(g.pts, boxes);
    // 반사한 불투명 부품(케이스 등)도 경로 순서대로 '… 반사' 이름표(samplePath refl)
    const m = mergeNames(base[i].names.map((n, k) => [n, k === 0 ? 0 : at[k - 1]]), (g.refl ?? []).map(([q, j]) => [partName(A.store.mspec.parts, q), j]));
    return { ...base[i], pts: [...g.pts, tail], names: m.names, namePts: m.at };
  }));
  if (!A || key !== pathKey || !pathsOn()) return;   // 그사이 프로젝트를 닫음·경로가 바뀜·꺼짐
  A.view.setLightPaths(out);
}
// 관측면 빛 방향 화살표 — 고른 면들의 면적 가중 중심에서 관측 방향(d) 으로. 들어오는 빛(mode 'in') 이면 면을 향해 그림
function obsArrow(M, line, rt) {
  const O = M.observe; if (!O.faces?.length || !rt) return null;
  const g = obsCentroid(rt.parts, O.faces);   // 관측면 부품만 훑고 캐시(2026-12-22: 큰 도면에서 클릭마다 전 부품 삼각형을 훑어 150 ms+)
  if (!g) return null;
  const axis = O.dir ?? line?.frame?.d ?? obsDirection(rt.parts, O.faces);
  return { pos: g.pos, axis, len: Math.max(4, Math.min(25, 0.18 * g.diag)), incoming: false };
}
// LED 몸체 반폭(관측 평면 u·v 투영 중 큰 쪽의 반) — LED STEP = 기준 LED 몸체, 직접 배치 = 발광면 크기의 반. ② 끝벽·측벽 여유
function ledHalfWidth(M, line) {
  const F = line.frame, sp = M.light.spec ?? {};
  if (M.light.kind === 'step') {
    const ref = stepRefEmitter(M.light.step), P = ref ? L.ledPartsNow(M, null)?.[ref.part]?.positions : null;
    if (P) {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let i = 0; i < P.length; i += 3) { const u = P[i] * F.u[0] + P[i + 1] * F.u[1] + P[i + 2] * F.u[2], v = P[i] * F.v[0] + P[i + 1] * F.v[1] + P[i + 2] * F.v[2]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      return Math.max(u1 - u0, v1 - v0) / 2;
    }
  }
  return Math.max(sp.sizeX ?? 2, sp.sizeY ?? 2) / 2;
}
const adJob = (M, parts, ctx, o = {}) => { const j = jobFor(M, parts, { line: ctx.line, G: ctx.G, obs: ctx.obs, ...o }); if (!j) throw new Error('LED 가 없음'); return j; };
const adEff = (r) => { let t = 0; for (const b of r.batches) for (const v of b) t += v; return t / r.ledger.emitted; };
// ⑤ 높이 범위 [아래, 위](관측 방향 d 이동량 mm) + gap(현재 발광점 → 관측 부품 +d 축 거리 최소, 모르면 NaN)
// LED STEP(원래·가상) = LED 부품(PCB 포함) 각각을 기구 부품에 대해 travelDistance(이미 겹친 상대는 뺌) · 직접 배치(깊이) = 발광점 ±d 광선
const rayT = (m, p, d) => (m?.bvh ? intersectRay(m.bvh, p[0], p[1], p[2], d[0], d[1], d[2], 1e-6, Infinity)?.t ?? Infinity : Infinity);
// LED 외곽 상자가 부품과 겹치는 LED 수(상태 표시줄 ① 간섭과 같은 기준) — 렌즈가 둥글어 메쉬로는 비켜 가도(여유 0.05 mm) 상자가 겹치면 경고가 뜨므로 최적화도 같은 기준으로 피함
const ledPcbEx = (M, line, rt) => { const pcb = L.stepLayout(M, line)?.pcb ?? -1; return pcb >= 0 ? [rt.parts.length + pcb] : []; };
const boxClashN = (M, line, rt) => new Set(checkInterference({ rt, mspec: M, bodies: L.ledBodies(M, line), exclude: ledPcbEx(M, line, rt) }).items.filter((x) => x.kind !== 'potted').map((x) => x.led)).size;
// ② 로 옮긴 자리의 ⑤ 범위(2026-11-03) — 같은 구조라 LED 5개만, 하나 잴 때마다 화면에 양보(전부 재면 12.9 초 멈춤 실측). 직접 배치·실패 = 처음 범위
async function adHeightRangeAt(M, line, rt, fallback) {
  if (M.light.kind !== 'step') return fallback;
  try {
    const d = line.frame.d, nd = d.map((v) => -v), mech = rt.parts, all = L.ledPartsNow(M, line) ?? [], pick = all.length > 5 ? [0, 1, 2, 3, 4].map((i) => all[Math.round((i * (all.length - 1)) / 4)]) : all;
    if (!pick.length) return fallback;
    const bs = L.ledBodies(M, line), bPick = bs.length > 5 ? [0, 1, 2, 3, 4].map((i) => bs[Math.round((i * (bs.length - 1)) / 4)]) : bs, ex = ledPcbEx(M, line, rt);
    let up = boxTravel({ rt, mspec: M, bodies: bPick, d, maxD: 10, exclude: ex }), down = boxTravel({ rt, mspec: M, bodies: bPick, d: nd, maxD: 10, exclude: ex });
    for (const p of pick) {
      await new Promise((res) => setTimeout(res, 0));
      const pre = interferenceKeys(p, mech, [], []), obs = mech.map((m, j) => (pre.has(`p:${j}`) ? null : m));
      up = Math.min(up, travelDistance(p, obs, d, 10)); down = Math.min(down, travelDistance(p, obs, nd, 10));
    }
    return ledHeightRange({ up, down });
  } catch { return fallback; }
}
async function adHeightInfo(M0, line, rt) {
  const d = line.frame.d, nd = d.map((v) => -v), mech = rt.parts, em = L.currentEmitters(M0, line);
  let up = Infinity, down = Infinity;
  if (M0.light.kind === 'step') {
    const tick = pacer();   // LED 마다 화면에 양보(40 개면 1.9 초 걸림)
    for (const p of L.ledPartsNow(M0, line) ?? []) {
      await tick();
      const pre = interferenceKeys(p, mech, [], []), obs = mech.map((m, j) => (pre.has(`p:${j}`) ? null : m));
      up = Math.min(up, travelDistance(p, obs, d, 10)); down = Math.min(down, travelDistance(p, obs, nd, 10));
    }
  } else for (const e of em) for (const m of mech) { up = Math.min(up, rayT(m, e.pos, d)); down = Math.min(down, rayT(m, e.pos, nd)); }
  const range = ledHeightRange({ up, down });
  if (M0.light.kind === 'manual') range[1] = Math.min(range[1], Math.max(0, M0.light.manual.pcb.depth - 0.3));   // 깊이 > 0 유지
  const op = [...new Set(M0.observe.faces.map((f) => f.part))];
  let gap = Infinity; for (const e of em) for (const i of op) gap = Math.min(gap, rayT(mech[i], e.pos, d));
  return { range, gap: Number.isFinite(gap) ? gap : NaN };
}
// 보완 자동 추가(목표 미달 시): 체크한 항목만으로 목표 미달이면 다른 항목을 더해 다시 실행 — 바꾸는 비용이 적은 순서:
// ④ 케이스 면(표면 처리) → ⑤ LED 높이(기구 치수) → ④+⑤ → ② LED 배치(PCB·LED 수) → ②+④ → ②+④+⑤. 처음 통과한 안에서 멈춤.
// 체크한 항목만의 결과는 base 로 결과 위에 남기고, 보완 실행이 실패·중지되면 직전 결과를 다시 보여 줌. 적용은 사용자가 정함
const BOOST_SETS = [['housing'], ['height'], ['housing', 'height'], ['leds'], ['leds', 'housing'], ['leds', 'housing', 'height']];
const BOOST_LABEL = { housing: '④ 케이스 면', height: '⑤ LED 높이', leds: '② LED 배치', milky: '① Milky' };
// 최적화 대시보드 — 실행 시작 때 체크한 항목으로 초기화, 끝나면 결과 표시
function dashReset(only = null, done = []) {   // only = 이번에 돌릴 단계(이어서 최적화) — 없으면 체크 상태 · done = 이미 끝난 항목(중지 뒤 정밀 판정)
  const st = adState(), avail = adAvail(A.store.mspec), O = A.store.mspec.observe;
  const on = (k) => (only ? !!only[k] : !!st.sel[k] && !!avail[k]?.ok);
  A.optDash?.reset({ stages: { milky: on('milky'), position: on('leds') || on('height'), shape: on('shape'), housing: on('housing') }, tgLen: O.targetLen, tgWid: O.targetWid, locked: { ...(st.locked ?? {}) }, done });
}
// 중지 뒤 — 끝난 항목까지 반영한 안만 최종 판정(2026-11-12 평가 9). 중지한 뒤 설계를 바꿨으면 쓰지 않음
const adSig = () => JSON.stringify([A.store.mspec, !!adState().sel.keepCount, !!adState().sel.uniformity, adState().sel.lockRotation !== false]);
function adRunPartial() {
  const st = adState(), P = st.partial;
  if (!P || st.running) return;
  if (P.sig !== adSig()) { st.partial = null; A.optDash?.setPartial(null); setStatus('중지한 뒤 설계가 바뀌어 그 안을 쓸 수 없습니다 — 다시 최적화하세요'); return; }
  const has = (k) => P.done.includes(k), g = P.stages ?? {};
  const only = Object.fromEntries(['leds', 'height', 'shape', 'milky', 'housing'].map((k) => [k, !!g[k] && has(k)]));
  const tiles = [...(only.leds || only.height ? ['position'] : []), ...['shape', 'milky', 'housing'].filter((k) => only[k])];   // 진행 줄 = 반영하는 항목은 완료로
  dashReset(only, tiles); adRun({ stages: only, partial: P });
}
// 검증 후보 이름(⑥) — 바뀐 항목만 짧게
function verifyLabel(d) {
  const t = [];
  if (d.milky != null) t.push(`Milky ${fmtMilky(+d.milky)}`);
  if (d.layoutText) t.push(d.layoutText); else if (d.count != null && d.stepVirt) t.push(`${d.rows >= 2 ? `${d.rows}열×` : ''}${d.count}개`);
  if (d.finish) t.push(finishText(d.finish, reflCat()));
  if (d.dz) t.push(`높이 ${d.dz >= 0 ? '+' : ''}${(+d.dz).toFixed(2)}`);
  if (d.shape) t.push('형상');
  return t.length ? t.join(' · ') : '현재안';
}
// 상세 검토 '기준' 줄(2026-11-21 사용자) — 그 후보를 잴 때 함께 정해져 있던 다른 인자. drop = 이 단계가 바꾸는 필드(빼고 씀)
function baseOf(d, drop) { const e = { ...d, ...drop }, t = verifyLabel(e); return t || (e.count != null ? `LED ${e.rows >= 2 ? `${e.rows}열×` : ''}${e.count}개` : '지금 설계 그대로'); }
async function adRunBoost() {
  const st = adState();
  dashReset();
  let r = await adRun();
  if (!r || r.feasible || !st.result) return;
  if (st.sel.boost === false) return;
  const b0 = st.result, base = { Ulen: b0.best.Ulen, Uwid: b0.best.Uwid, milky: b0.best.milky, reason: b0.reason, unchanged: b0.unchanged };
  const avail = adAvail(A.store.mspec), checked = r.stages;
  const sets = BOOST_SETS.filter((set) => set.every((k) => !checked[k] && avail[k]?.ok));
  let good = b0;
  for (const [i, set] of sets.entries()) {
    const added = set.map((k) => BOOST_LABEL[k]);
    A.optDash?.addStages({ position: set.includes('leds') || set.includes('height') }, `보완 ${i + 1}/${sets.length}: ${added.join(' + ')}`);
    r = await adRun({ stages: { ...checked, ...Object.fromEntries(set.map((k) => [k, true])) }, added, base, step: `${i + 1}/${sets.length}` });
    if (!r) {   // 실패·중지 — 직전 결과를 다시 보여 줌
      if (A && !st.running) { st.result = { ...good, note: `보완(${added.join(' + ')}) 계산이 끝나지 못함 — 직전 결과를 표시` }; A.meshShown = null; renderView(); renderAuto(); }
      return;
    }
    good = st.result;
    if (r.feasible) return;
  }
}
// 상단 ④·⑤ 칩 = 떠 있는 창이 열려 있음(같은 색 밑줄 + ▾, 2026-11-16 사용자)
function winOpenChip(k, on) { const b = document.querySelector(`#m3-cmd [data-c="${k}"]`); if (!b) return; b.classList.toggle('win-open', !!on); b.setAttribute('aria-pressed', String(!!on)); }
const progress0 = (t) => { const st = A?.ad; if (st?.running) { st.running = { ...st.running, text: t }; renderAuto(); } };
// 지금 화면의 균일도가 저·중화질 값이면 { Ulen, Uwid, q } — 고화질·미리보기·계산 중이면 null
function shownNow() {
  const s = A.prog.snapshot(), q = s.state === 'done' && !s.stats?.empty ? coarseHint(s.stats, s.G) : null;
  return q ? { Ulen: s.stats.Ulen, Uwid: s.stats.Uwid ?? null, q: q.text } : null;
}
// 결과가 열린 동안만 유지한다. 광학 입력, 도면 또는 관측면이 바뀌면 다시 계산한다.
const ringResults=new WeakMap();
const ringSignature=()=>JSON.stringify([A.store.mspec,adState().sel]);
function reduceRing(){
  const st=adState(),seed=ringResults.get(st.result),rt=getMech3d();
  if(st.running)return;
  if(!seed || seed.sig!==ringSignature() || seed.line!==A.store.session.line ||
    seed.parts.length!==rt.parts.length || seed.parts.some((p,i)=>p!==rt.parts[i])){
    st.view='set';st.flash='설계나 설정이 바뀌었습니다. 최적화를 다시 시작하세요.';renderAuto();return;
  }
  st.sel.ringFast=false;st.sel.uniformity=false;st.sel.keepCount=false;
  dashReset();adRun({ringResume:seed});
}
async function adRun(opt = {}) {
  closeCompare();
  const a = A, st = adState(), S = A.store.session;
  if (!S.line || st.running) return null;
  st.flash = '';
  const why = adBlock();
  if (why) { setStatus(why); return null; }
  if (/^기구 최적화 실패/.test(S.status ?? '')) setStatus('');   // 지난 실패 문구는 지움
  const M0 = adClone(A.store.mspec), line = S.line, rt = getMech3d();   // 실행 격리 — 편집은 실행을 중지시킴(onChange)
  // 탐색은 기존 격자, 최종안과 기준안은 0.5 mm 이하에서 동일 조건으로 검증.
  const fineGrid = { quality: 'high', cellS: M0.observe.cellS > 0 ? Math.min(0.5, M0.observe.cellS) : null,
    cellW: M0.observe.cellW > 0 ? Math.min(0.5, M0.observe.cellW) : null };
  const shown0 = shownNow();   // 시작 전 화면 값(저·중화질) — 결과 '이전' 칸에 함께
  Object.assign(M0.observe, fineGrid);
  const avail = adAvail(M0), stages = opt.stages ? { ...opt.stages } : { milky: st.sel.milky && avail.milky.ok, leds: st.sel.leds && avail.leds.ok, shape: st.sel.shape && avail.shape.ok && avail.shape.parts.includes(st.sel.shapePart),
    height: false, housing: st.sel.housing && avail.housing.ok && avail.housing.parts.includes(st.sel.housingPart) };
  if (stages.leds) stages.height = false;
  st.milkyPart = adMilkyPart(M0, avail);
  const hpSel = avail.housing?.parts?.includes(st.sel.housingPart) ? st.sel.housingPart : defaultHousingPart(M0, adInfo().boxes);   // 보완으로 ④ 를 더했으면 기본 케이스 부품
  // 후보 선별은 저화질 격자, 단계 생략과 추천안 판정은 고화질 격자에서만 한다.
  const obs = tallyObs({ ...M0.observe, quality: 'low' }, M0.observe.dir ?? line.frame.d, line);
  const G = tallyGeometry(line, obs), sp = st.sel.shapePart, hp = stages.housing ? hpSel : -1;
  const mounts = stages.leds ? ledMounts(line, L.currentEmitters(M0, line), M0.light.kind === 'step' ? M0.light.step : null) : null;
  const ctx = { M0, line, G, obs, rt, mp: st.milkyPart, mounts, lockRotation: st.sel.lockRotation !== false };
  const obsS = tallyObs(M0.observe, M0.observe.dir ?? line.frame.d, line), Gs = tallyGeometry(line, obsS), ctxS = { ...ctx, G: Gs, obs: obsS };
  if (G.ds > 1.2 * Gs.ds) obs.fineCell = Gs.ds;   // 후보의 길이 균일도를 최종 화질에서 나올 값으로 비교(2026-12-19 사용자) — 1.5 mm 격자에 묻힌 LED 무늬 때문에 통과로 보였다가 최종에서 떨어짐. 저화질은 그대로
  // 후보 설계의 대칭(빠른 검토 합치기) — 형상 칸 변형(kF·kL·kW)이 든 설계는 좌우가 다를 수 있어 합치지 않음
  const symFor = (d, Md, g = G) => (symOn() && !(d?.shape && (d.shape.kF || d.shape.kL || d.shape.kW)) ? jobSym(g, line, L.currentEmitters(Md, line)) : null);
  { const i0 = symOn() ? symInfo(G, jobSym(G, line, L.currentEmitters(M0, line))) : null, t = symNote(i0); A.optDash?.setSym(t && !i0.off ? `${t}(빠른 검토)` : t); }   // 진행 줄 안내 — 최종 판정은 전체 영역
  const R = (st.runner = createAdRunner({ ports: A.pool.ports(), chunkTimeoutMs: 90000, onSlow: (x) => reportError('기구 최적화', slowPortText({ ...x, last: false }, 0, x.ms)) }));   // 늦은 Worker 는 빼고 계속(2026-11-22) — 기록만   // 높은 Milky 청크는 30 초를 넘기기도 함
  // 같은 Worker 를 쓰므로 점진 계산은 멈춤 — 대기(디바운스) 중이면 장면을 곧 보내므로 취소. 사용자 일시정지 여부는 기억(끝나고 그대로)
  const snap0 = A.prog.snapshot(), ps = snap0.state, currentVerified = reusableCurrent(snap0, G), curS = reusableCurrent(snap0, Gs), currentScreen = curS ? { ...curS, sharp: true } : null;   // 수렴한 점진 결과 = 현재안(verify 생략)
  st.userPaused = ps === 'paused'; st.deferred = ['paused', 'running', 'pending', 'starting'].includes(ps);
  if (ps === 'pending') A.prog.cancel(); else A.prog.pause();
  st.running = { frac: 0, text: '준비' }; st.view = 'run'; st.result = null; st.lastResult = null; st.caseSel = null; st.casePv = null; A.meshShown = null; renderView(); renderAuto();
  let hInfo = null; if (stages.height) { try { hInfo = await adHeightInfo(M0, line, rt); } catch { stages.height = false; } if (A !== a) return null; }   // 범위 계산 실패 = ⑤ 생략. 실행 중 표시(running) 뒤에 해야 양보하는 동안 두 번 실행되지 않음
  // LED STEP: 현재 = 가상이면 그 개수·피치, 아니면 현재 발광점 수·0(stepOrig = 원래 위치) · stepVirt = 설계가 가상 배치인가(② 가 STEP 에서 돌면 엔진이 true)
  const stp = M0.light.kind === 'step', sv0 = stp ? M0.light.step?.virtual ?? null : null, sv = sv0 && !sv0.positions ? sv0 : null;   // STEP 에서 편집한 배치(positions) = 원래 배치처럼 '현재 그대로'
  let nOrig = 0; if (stp && !sv) { try { nOrig = L.currentEmitters(M0, line).length; } catch { nOrig = 0; } }
  const rsrc = stp ? sv : M0.light.manual, rows = rsrc?.rows === 2 ? 2 : 1;   // 열 배치 — STEP 원래 위치 = 1열
  const cur = { milky: ctx.mp != null ? M0.parts[ctx.mp].material.milky : null, count: stp ? (sv ? sv.count : nOrig) : M0.light.manual?.count ?? 0, pitch: stp ? sv?.pitch ?? 0 : M0.light.manual?.pitch ?? 0, rows, rowGap: rows === 2 ? rsrc.rowGap ?? 0 : 0, shape: null, finish: null, dz: 0, ...(stp ? { stepOrig: !sv, stepVirt: !!sv } : {}) };
  ctx.cur = cur;
  // ② LED 폭 위치 이동 후보(PCB 위·간섭 없음) — 위치 단계를 켰고 LED STEP 일 때만
  let latS = null, lateral = null, latFit = null;
  const fracOk = new Map();   // 소수 폭 자리 검사 결과(2열 간격) — basis 가 여러 번 불려도 한 번만
  if (stages.leds) { progress0('LED 폭 위치 후보 찾는 중'); try { const lc = await lateralCandidates(M0, line, rt, ctx); if (lc) { lateral = st.sel.keepCount && lc.ss.length !== mounts.length ? null : lc.cs; latS = lc.ss; latFit = lc.fitAt; } } catch { lateral = null; } if (A !== a) return null; }
  // ④ 후보 = 반사 소재 상한 안(+ 특수 허용 시 특수 처리) — 소재 미지정 = 전체 등급(spec P4 §2.3d)
  const finCands = (k) => finishCandidatesFor({ catalog: reflCat(), materialId: M0.parts[k].reflMaterial, current: M0.parts[k].finish, allowSpecial: !!st.sel.housingSpecial });
  const finishCands = stages.housing ? finCands(hp) : null;
  const varTot = { height: (hInfo ? heightCandidates(hInfo.range, 7).length : 0) + 2, housing: (finishCands?.length ?? 0) + 2 }, varI = { height: 0, housing: 0 };   // 진행률 분모 = 1차 후보 + 정밀 2개
  const minWall = { ...defaultChecks(), ...(M0.checks ?? {}) }.minWall, t0 = R.now();
  // ③ 변수 범위(Δt·h·R·e·c) — 엔진이 선별 → 격자 → 압축. 진행률 분모는 io.shapePlan 으로 받음(격자 크기 모르는 선별 중엔 최대 격자 27 로 어림)
  // ③ 입광면 보정 지도 — 길이 절점 간격 = LED 피치의 ⅛(2~6 mm, LED 물결을 잡게), 폭 7 절점. 광자 = 압축 마지막 단계 예산(광 효율 반비례)
  // ③ 기본 = 빠른 형상(LED 중심 렌즈 후보, 2026-11-05). opt.precise = 정밀(측정 응답으로 입광면 곡면 전체를 풂 — 시간이 더 걸림)
  const quickShape = !!stages.shape && !opt.precise, caseLog = [];   // caseLog = 후보 표에 남길 평가 결과
  const lens = quickShape ? (() => {
    const base = adBaseMesh(sp, ctx), F = shapeFrame(base, line), H = heightsFor(base, F, 0.5), thick = minThickness(H, shapeModFor({ dt: 0, h: 0, R: 1 }, M0, line, F));
    const pitch = cur.count > 1 ? (cur.pitch > 0 ? cur.pitch : line.length / cur.count) : line.length, P0 = shapeModFor({ dt: 0, h: 0, R: 1 }, M0, line, F), lay = M0.light.kind === 'step' ? L.stepLayout(M0, line) : null, rOut = fieldRoom(H, P0, F, 8, 3, [...rt.parts.filter((_, j) => j !== sp), ...(lay?.pcb >= 0 && !M0.light.pcbOff ? [lay.parts[lay.pcb]] : [])]);   // 두껍게 할 여유 = 기구 부품·LED STEP PCB 까지(간섭 직전). LED 는 렌즈가 비켜 가므로 후보 평가에서 거름
    const room = Math.min(...rOut), arg = { thick, minWall, pitch, roomOut: Number.isFinite(room) ? room : thick }, cands = opt.shapeDeep ? lensCandidates(arg) : swingCandidates(arg), sm = opt.startShape ?? M0.parts[sp]?.shapeMod;
    // 측면 입광이면 쐐기 후보(아랫면만 입광 반대쪽으로 얇게, 2026-12-15) — 렌즈·두께 후보에 더함. LED 축이 관측 방향과 거의 수직 + 경로 양 끝에서 안쪽으로
    const sideLit = (() => { try { const dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sOf = (q) => swOnPath(P0, dt3(q, F.u), dt3(q, F.v))[0]; return sideLitEnds(L.currentEmitters(M0, line).map((e) => { const ax = e.axis ?? F.d, s = sOf(e.pos); return { s, along: sOf(e.pos.map((v, k) => v + ax[k])) - s, normal: Math.abs(dt3(ax, F.d)) }; }), P0.L); } catch { return null; } })();
    if (!sideLit && line.width > 0 && obs.targetWid > 0) cands.push(...edgeCandidates(arg));   // 폭 목표가 있을 때만
    if (sideLit) { const mt = M0.parts[sp]?.material; cands.push(...wedgeCandidates({ thick, minWall, ends: sideLit, R: Math.round(250 * pitch) / 1e3 || 1, milky: mt?.kind === 'milky' && sp !== st.milkyPart ? mt.milky ?? 0 : 0 })); }   // 도광부 Milky ×0.6 안도(③ Milky 대상이 아닌 부품만)
    if (cands.length && sm) cands.push((({ dt, h, R, e, c, kL, kW, kF }) => ({ dt, h, R, e, c, kL, kW, kF }))(sm));   // 이미 적용한 형상도 후보 — 더 나으면 유지
    const sb = shapeBudget(currentVerified?.eff ?? snap0.photometry?.eff).schedule;
    return { cands, sideLit, thick, schedule: [[99, sb[0][1], sb[0][2]], [opt.shapeDeep ? 6 : 2, sb[1][1], sb[1][2]]], why: `움직일 여유가 없음(두께 ${thick.toFixed(2)} mm · 최소 살두께 ${minWall} mm · 입광면 앞 틈 ${Number.isFinite(room) ? room.toFixed(2) : '–'} mm) — 형상을 바꾸지 못함` };
  })() : null;
  const shapeField = stages.shape && !quickShape ? (() => { const pitch = cur.count > 1 ? (cur.pitch > 0 ? cur.pitch : line.length / cur.count) : line.length, ds = Math.min(6, Math.max(2, pitch / 8)), sb = shapeBudget(currentVerified?.eff ?? snap0.photometry?.eff).schedule.at(-1); return { ns: Math.ceil(line.length / ds) + (line.closed ? 0 : 1), nw: 7, N: sb[1], maxMs: sb[2], W: line.width / 2, ledSOf: (d) => { try { const q = L.currentEmitters(designScene(d, ctx).M, line).map((e) => line.toSW(...line.to2D(e.pos))[0]).sort((a, b) => a - b); return q.filter((v, i) => !i || v - q[i - 1] > 1e-6); } catch { return []; } } }; })() : null;
  let shapeI = 0, shapeScr = 0, shapeTot = 1;
  const progress = (stage, frac, text, trace = null) => {   // 전체 진행률(단계 무게) + 남은 시간
    if (A !== a || R.stopped) return;
    const f = Math.max(st.running?.frac ?? 0, overallFrac(stages, stage, frac)), eta = stage === 'verify' ? '' : etaText(R.now() - t0, f);   // 몇 분 걸리는 최종 판정에도 남은 시간(2026-11-12 평가) · 검증 단계는 재계산 횟수를 몰라 틀림(2026-12-24 검토 2: '남은 약 21초'가 4분 넘게) — 단계 문구의 '최대 N분'으로
    const t1 = stage === 'verify' ? verifyText(text) : text;   // 판정 전 표현(2026-12-24 검토 3)
    const tx = opt.added?.length ? `보완 ${opt.step ?? ''} (${opt.added.join(' + ')}) · ${t1}` : t1;
    A.optDash?.progress(stage, frac, tx, f, trace);
    st.running = { frac: f, text: eta ? `${tx} · ${eta}` : tx }; renderAuto();
  };
  // 현재안 계산·최종 판정은 한 번의 긴 계산 — 계산하는 동안에도 %가 오르게(광선 수·시간 한도 기준, 0.3 초마다)
  let lastP = null, lastTick = 0, verifyRun = 0;
  const vCreep = verifyCreep();
  const report = (stage, frac, text) => { lastP = { stage, frac, text }; progress(stage, stage === 'verify' ? VERIFY_SCALE * frac : frac, text); };   // 검증 = 엔진 값 70%(뒤 재계산 자리, 2026-12-24 검토 2)
  const traceTick = (f, count, run) => {
    if (!lastP || (lastP.stage !== 'current' && lastP.stage !== 'verify') || R.now() - lastTick < 300) return;
    lastTick = R.now();
    const v = lastP.stage === 'verify' ? vCreep(lastP.frac, f, run) : traceFrac(lastP.stage, lastP.frac, f);   // 검증 = 재계산마다 계속 오름(2026-12-24 검토 2)
    // 재검증마다 개별 추적률은 새로 시작한다. 전체와 단계 진행률은 기존 최대값을 유지한다.
    const detail = lastP.stage === 'verify' ? (/LED \d+개/.test(lastP.text) ? '' : ' · LED ' + count + '개') + ' · ' + run + '차 계산 ' + Math.min(99, Math.floor(f * 100)) + '%' : '';
    progress(lastP.stage, v, lastP.text + detail, run ? {run, f} : null);
  };
  const io = {
    progress: report,
    kept: (q) => { if (A === a) kept = q; },   // 항목이 끝날 때마다 — 중지하면 '끝난 항목까지 반영한 안'(평가 9)
    now: () => R.now(),   // 일시정지한 시간은 시간 한도에서 뺌
    cancelled: () => R.stopped,
    shapePlan: ({ screen, total }) => { shapeScr = screen; shapeTot = Math.max(1, total ?? shapeTotal(screen, 27)); },
    ringSeconds:()=>Math.round((R.now()-t0)/1000),
    async cavityInspect(d){
      const chk=await inspectDesign(d,ctx,M0,rt,line);
      if(chk.count)return chk;
      const {parts,M}=designScene(d,ctx),live=tracedParts(rt.parts,M0.parts);
      const after=tracedParts(parts,M.parts);
      for(const {i} of d.cavity.mods){
        const before=interferenceKeys(rt.parts[i],live,[],[]);
        const key=newInterference(parts[i],after,[],before,.02);
        if(key!=null)return {count:1,added:['기구 간섭 '+i+' / '+key]};
      }
      return chk;
    },
    async cavityProbe(d,index,stage,frac){
      report(stage,frac,'링 구조 '+index+' · '+d.layoutText+' · 거리 '+d.cavity.gap.toFixed(2)+' mm');
      const {M,parts}=designScene(d,ctx);
      const trace=await R.trace(adJob(M,parts,ctxS),{N:96000,batches:6,crn:SHAPE_CRN});
      if(R.stopped)return null;
      const stats=tallyStats(Gs,trace.batches,obsS);
      A.optDash?.evals(stage,[{label:d.layoutText+' · Milky '+fmtMilky(d.milky),Ulen:stats.Ulen,Uwid:stats.Uwid,ok:!stats.empty,est:true,eff:adEff(trace)}]);
      return {stats};
    },
    screenGrid: Gs,
    async ringPsf(d) {
      const { M, parts } = designScene(d,ctx);
      const emitters = L.currentEmitters(M,line);
      const nearest = s => emitters.reduce((a,b)=>Math.abs(a.s-s)<Math.abs(b.s-s)?a:b);
      const pair = [nearest(0),nearest(line.length/2)];
      if (pair.some((e,i)=>!(Math.abs(e.s-line.length*i/2)<1e-4))) return null;
      const r = await R.trace(adJob(M,parts,ctx,{emitters:pair}),{N:80000,batches:4,crn:SHAPE_CRN});
      if (R.stopped) return null;
      const stats = tallyStats(G,r.batches,obs);
      if (stats.empty) return null;
      // 양쪽 주광점의 폭 위치(관측면 중심 기준 절댓값)를 구한다.
      const col = new Float64Array(G.nw);
      for (let i=0;i<stats.map.length;i++) if (G.valid[i]) col[i%G.nw]+=stats.map[i];
      const mid = (G.nw-1)/2;
      let left=0, right=G.nw-1;
      for (let j=0;j<mid;j++) {
        if (col[j]>col[left]) left=j;
        if (col[G.nw-1-j]>col[right]) right=G.nw-1-j;
      }
      return {profile:stats.profile,peak:(right-left)*G.cell/2,gain:obs.fineCell?k=>fineGain(G.ds,obs.fineCell,obs.smooth,k/line.length):null};
    },
    async ringProbe(d) {
      const { M: Md, parts } = designScene(d, ctx);
      const r = await R.trace(adJob(Md, parts, ctx), { N: 64000, batches: 4, crn: SHAPE_CRN });
      const stats = symStats(G, r.batches, obs), eff = adEff(r);
      const score = Math.min(stats.Ulen - obs.targetLen, stats.Uwid - obs.targetWid);
      const ok = !stats.empty && Number.isFinite(stats.Uwid);
      A.optDash?.evals('leds', [{ label: d.layoutText, Ulen: stats.Ulen, Uwid: stats.Uwid, ok, eff, est: true, base: baseOf(d, { layoutText: null, count: null }) }]);
      return { ok, stats, score };
    },
    async milkyRows(d, ms, { precise = false, peek = false, ref = false, ring = false } = {}) {   // ref = 위치 계산용 기준 Milky 찾기 — Milky 후보 칸에 넣지 않음(진행 줄 '기준 Milky' 칸, 2026-11-12)   // 재가중 기준 = 창 가운데. 시간 제한(Milky 4~5 는 광자당 ~10배) — 경계가 든 창은 정밀 재추적
      const { M: Md, parts } = designScene({ ...d, milky: ms[Math.floor(ms.length / 2)] }, ctx);
      const { steady, ...to } = milkyTraceOpts(ms[Math.floor(ms.length / 2)], { precise });   // Milky 3 이상 창 = 오차 ±5%p 까지(30초 상한) — 후보 값 흔들림 줄이기
      const sy = symFor(d, Md), r = await R.trace(adJob(Md, parts, ctx), { ...(ring ? { N:100000, minN:64000, maxMs:15000 } : to), seedBase: precise ? 12000001 : 10000001, ...(steady ? { until: (bs) => quickErr(symStats(G, bs, obs, null, sy), obs) <= MILKY_STEADY_SE } : {}), rw: { part: ctx.mp, milkies: ms } });
      const rows = milkyRows(G, obs, { milkies: ms, batches: r.rwBatches, ess: r.ess, emitted: r.ledger.emitted, sym: sy });
      if (!peek && !ref) A.optDash?.evals('milky', rows.filter((q) => q.trusted).map((q) => ({ label: `Milky ${fmtMilky(+q.milky)}`, v: +q.milky, Ulen: q.Ulen, Uwid: q.Uwid, eff: q.eff, base: baseOf(d, { milky: null }) })));   // 믿을 수 있는(ESS 충분) 격자점만
      return rows;
    },
    // ② 후보 = (s, w) 격자(spec P4 §2.2b): s 2 mm × w ∈ {0, ±δk}, δk = 0.2/0.27/0.33·W(반폭 − 0.5 로 자름) — 후보 수 ≈ (L/2+1)·7, 후보당 ≤ 1.2만 광자(60 s 예산)
    async basis(d, bo = {}) {   // bo.rows = k(3 이상) → 그 열 수 배치만 볼 후보 격자(2026-11-25 N열) · ①·④ 를 함께 켜면 실행기가 d.milky = 거친 최고점 · d.finish = 최고 등급으로 넘김(§2.2c)
      const wc = rw4(d.wCenter ?? 0), { M: Md, parts } = designScene({ ...d, rows: 1, rowGap: 0 }, ctx), ledHalf = ledHalfWidth(Md, line);
      const nk = bo.rows >= 3 ? rowsSpacing(line.width, bo.rows, ledHalf, wc) : null;   // k열 열 간격(못 넣으면 null)
      // 열 자리가 실제로 들어가는지(2026-11-25 사용자) — 폭 위치 후보(lateral = 겹치지 않고 PCB 위인 자리)에 모든 열이 들어야 함. 2열은 들어가는 간격으로 거름(좁게 붙이는 간격 포함)
      const inLat = (w) => !Array.isArray(lateral) || (lateral.includes(Math.floor(w + 1e-9)) && lateral.includes(Math.ceil(w - 1e-9)));
      if (bo.rows >= 3 && (!nk || !rowWs(bo.rows, nk, wc).every(inLat))) return { cand: [], maps: [], emitted: 1, gaps: [] };
      const minGap = Math.max(2, 2 * ledHalf + 0.2), okFrac = new Set();
      if (!nk && !st.sel.oneRow && latFit) for (const w of rowGapNeeds(lateral, wc, rowGapOptions(line), minGap)) {   // 1 mm 어림으로 안 되는 소수 자리(±1.5 등)는 직접 검사(2026-11-26)
        if (!fracOk.has(w)) fracOk.set(w, await latFit(w)); if (A !== a) return { cand: [], maps: [], emitted: 1, gaps: [] };
        if (fracOk.get(w)) okFrac.add(w);
      }
      const gaps = nk ? [nk] : st.sel.oneRow ? [] : rowGapsFit(lateral, wc, rowGapOptions(line), minGap, okFrac);   // 1열만 = 2열 후보 계산 생략
      const cand = candidateGrid(line, { sStep: 2, wOffsets: nk ? rowWs(bo.rows, nk, wc) : [wc, ...gaps.flatMap((g) => [rw4(wc - g), rw4(wc + g)])] });   // 폭 위치(wc) 중심
      const grid = xyPositions(line, cand, ctx.mounts, { lockRotation: ctx.lockRotation });
      let sets;
      if (Md.light.kind === 'step') {   // 기준 LED 발광점을 후보 위치로 · 장면은 LED 몸체 없이(PCB·기타만 = 가상 0개)
        sets = virtualEmittersAt({ parts: L.ledPartsNow(Md), step: Md.light.step, line, positions: grid }).map((e) => [e]);
        Md.light.step.virtual = { count: 0, pitch: 0 };
      } else sets = grid.map(({ s, w, mount }) => [ledAtS(line, s, Md.light.manual, rt, w, mount)]);
      // 시간 예산 60 s(spec §2.2c): 후보당 1.2만 광자, 넘치면 줄임(≥ 3000) — 지도는 후보마다 방출 1 기준(emitted = 1)
      const r = await R.traceEach(adJob(Md, parts, ctx, { emitters: sets[0] }), sets, { N: 30000, maxMs: 60000, minN: 3000, onProgress: (i, n) => progress('leds', 0.8 * i / n, `LED 위치 계산 ${i}/${n}`) });
      progress('leds', 0.85, 'LED 개수와 위치 조합 비교 중');
      // 간섭 방지: LED 몸체 반폭 + 0.3 mm 만큼 라인 끝에서 떨어지게(끝벽), 2열 간격도 반폭만큼 안쪽(측벽)
      // 폭 위치를 옮긴 배치(wc ≠ 0)는 그만큼 한쪽 벽에 가까움 — 열 간격 한계에 |wc| 를 더함(2026-11-16: 빼먹어 벽에 겹치는 2열 간격이 후보에 들었음)
      const m = ledHalf + 0.3, gapsOk = nk ? gaps : gaps.filter((g) => !(line.width > 0) || Math.abs(wc) + g + m <= line.width / 2 + 1e-9);
      return { cand, maps: r.maps, emitted: r.emitted, gaps: gapsOk, sMargin: m, minGap: Math.max(2, 2 * ledHalf + 0.2) };
    },
    async evalShapes(d, cands, N, maxMs = 2500, screen = false, retryLabel = '') {   // 단계별 광자·시간 제한은 halving 일정(6만/20만/60만 · 2.5/4/6초)
      const out = [], base = adBaseMesh(sp, ctx), H = heightsFor(base, shapeFrame(base, line), 0.5);
      let fieldT = null, fieldR = null, t00 = null;
      const others = rt.parts.map((p, j) => (j === sp ? null : p));
      const lp = (M0.light.kind === 'step' && L.stepLayout(designScene(d, ctx).M, ctx.line)?.parts) || [];   // ② 가 바꾼 가상 배치 몸체 포함
      // 기준 겹침 = '변화 없음' 형상(같은 세분·변형 경로)의 겹침 — 원본 메쉬로 재면 케이스 벽에 닿아 있는 부품(접촉)은
      // 세분 메쉬가 늘 '새 간섭' 으로 잡혀 모든 후보가 탈락했음(2026-10-21)
      const zc = { dt: 0, h: 0, R: cands[0]?.R ?? 1, e: 0, c: 0 }, zp = designScene({ ...d, shape: { part: sp, ...zc } }, ctx).parts[sp];
      const before = new Map(); for (const M of [interferenceKeys(base, others, lp, []), interferenceKeys(zp, others, lp, [])]) for (const [k, v] of M) before.set(k, Math.max(before.get(k) ?? 0, v ?? 0));   // 부품별 기존 겹침 깊이
      for (const c of cands) {
        if (R.stopped) break;
        if (retryLabel) report('verify',.81,retryLabel+' '+(out.length+1)+'/'+cands.length);
        else { progress('shape', Math.min(1, shapeI / shapeTot), shapeI < shapeScr ? `형상 변수 선별 ${shapeI + 1}/${shapeScr}` : `형상 후보 ${Math.min(shapeI + 1, shapeTot) - shapeScr}/${shapeTot - shapeScr}`); shapeI++; }
        if (c.kF) {   // 얇은 자리는 덜 깎고, 입광면 앞에 부품·LED 가 가까운 자리는 덜 더함
          const P0 = shapeModFor({ dt: 0, h: 0, R: 1 }, designScene(d, ctx).M, line, shapeFrame(base, line));
          c.kF = clampField(c.kF, (fieldT ??= fieldThickness(H, P0, c.kF.ns, c.kF.nw)), minWall, H.t0 / 2, (fieldR ??= fieldRoom(H, P0, shapeFrame(base, line), c.kF.ns, c.kF.nw, [...others, ...lp])));
        }
        const { M: Md, parts } = designScene({ ...d, shape: { part: sp, ...c } }, ctx), mod = Md.parts[sp].shapeMod;
        const thin = minThickness(H, mod) < Math.min(minWall, (t00 ??= minThickness(H, { ...mod, dt: 0, h: 0, e: 0, c: 0, kL: null, kW: null, kF: null })) - 1e-3);   // 칸 중심 + LED 중심. 원래부터 얇은 자리(뾰족한 가장자리 등)는 더 얇아질 때만 탈락 — 전에는 변형 없는 안까지 탈락할 수 있었음
        const clash = !thin && newInterference(parts[sp], others, lp, before, 0.05) != null;   // 새 겹침 또는 기존보다 0.05 mm 넘게 깊어짐 — 찾는 즉시 멈춤(깊은 겹침도 빠르게)
        if (thin || clash) { caseLog.push({ layout: d.rowCounts ? JSON.stringify(d.positions) : null, c: caseCand(c), ok: false, why: thin ? '살두께' : '간섭' }); out.push({ cand: c, ok: false, why: thin ? '살두께' : '간섭' }); A.optDash?.evals('shape', [{ label: shapeText(c), ok: false, why: thin ? '살두께' : '간섭', base: baseOf(d, { shape: null }) }]); continue; }
        // 같은 난수 비교(crn) — 형상 후보마다 같은 광자 난수(시드·청크·포트 고정)로 추적해 후보 차이만 남김(노이즈 ↓). N 전부(시간 제한 없음)
        const grid = screen ? ctxS : ctx;
        const r = await R.trace(adJob(Md, parts, grid), { N, batches: 4, crn: SHAPE_CRN }), stt = symStats(screen ? Gs : G, r.batches, screen ? obsS : obs);
        out.push({ cand: c, ok: !stt.empty, stats: stt, eff: adEff(r), ...(screen && d.rowCounts ? { grid: Gs } : {}) });
        caseLog.push({ layout: d.rowCounts ? JSON.stringify(d.positions) : null, c: caseCand(c), Ulen: stt.Ulen, Uwid: stt.Uwid, ok: !stt.empty, ...(stt.empty ? { why: '빛 없음' } : {}), N });
        A.optDash?.evals('shape', [{ label: (d.rowCounts ? d.layoutText + ' · ' : '') + shapeText(c), Ulen: stt.Ulen, Uwid: stt.Uwid, ok: !stt.empty, eff: adEff(r), base: baseOf(d, { shape: null }) }]);
      }
      return out;
    },
    async evalLateral(d, cs) {   // ② LED 폭 위치 후보 — 지금 배치(s)를 폭 c 로 옮긴 설계를 같은 난수로 짧게 비교
      const ss = latS ?? [], out = [], { N } = shapeBudget(currentVerified?.eff ?? snap0.photometry?.eff).screen;
      for (const [i, c] of cs.entries()) {
        if (R.stopped) break;
        progress('leds', (0.3 * i) / cs.length, `LED 폭 위치 ${c > 0 ? '+' : ''}${c} mm (${i + 1}/${cs.length})`);
        const dd = { ...d, positions: ss.map((s) => ({ s, w: c })), count: ss.length, rows: 1, rowGap: 0, stepVirt: true }, { M: Md, parts } = designScene(dd, ctx);
        const r = await R.trace(adJob(Md, parts, ctx), { N, batches: 4, crn: SHAPE_CRN }), stt = symStats(G, r.batches, obs, null, symFor(dd, Md));
        const layout = { count: ss.length, pitch: 0, rows: 1, rowGap: 0, positions: dd.positions, wCenter: c, stepVirt: true, layoutKind: 'lateral-current', layoutText: `현재 배치 · 폭 위치 ${c > 0 ? '+' : ''}${c} mm` };
        out.push({ cand: { wCenter: c, layout }, ok: !stt.empty, stats: stt, eff: adEff(r) });
        A.optDash?.evals('leds', [{ label: `폭 위치 ${c > 0 ? '+' : ''}${c} mm`, Ulen: stt.Ulen, Uwid: stt.Uwid, ok: !stt.empty, eff: adEff(r), base: baseOf(d, { wCenter: 0 }) }]);
      }
      return out;
    },
    async evalVariants(d, cands, N, maxMs = 2500) {   // ⑤ { dz } · ④ { finish } 후보 — 형상 평가와 같은 예산(간섭은 범위가 이미 피함)
      const out = [], stg = cands.length && 'dz' in cands[0] ? 'height' : 'housing', nm = stg === 'height' ? 'LED 높이' : '케이스 면';
      for (const c of cands) {
        if (R.stopped) break;
        if (stages[stg]) { const k = ++varI[stg]; progress(stg, Math.min(1, (k - 1) / varTot[stg]), `${nm} 후보 ${Math.min(k, varTot[stg])}/${varTot[stg]}`); }   // ① 보완 계산(④ 미선택)은 ① 진행률 그대로
        const { M: Md, parts } = designScene({ ...d, ...('dz' in c ? { dz: c.dz } : { finish: c.finish }) }, ctx);
        const r = await R.trace(adJob(Md, parts, ctx), { N, maxMs, minN: Math.min(N, 3e4), batches: 4 }), stt = symStats(G, r.batches, obs, null, symFor({ ...d, ...c }, Md));
        out.push({ cand: c, ok: !stt.empty, stats: stt, eff: adEff(r) });
        if (stages[stg]) A.optDash?.evals(stg, [{ label: 'dz' in c ? `높이 ${c.dz >= 0 ? '+' : ''}${(+c.dz).toFixed(2)} mm` : finishText(c.finish, reflCat()), Ulen: stt.Ulen, Uwid: stt.Uwid, ok: !stt.empty, eff: adEff(r) , base: baseOf(d, 'dz' in c ? { dz: 0 } : { finish: null })}]);
      }
      return out;
    },
    heightRange: (d) => adHeightRangeAt(designScene(d, ctx).M, line, rt, hInfo?.range ?? [0, 0]),   // ⑤ 후보 범위 = ② 로 옮긴 자리 기준
    async verify(d, { noise = null, from = null, screen = false, maxMs = 600000, rough = false, estimate = false, quick = false, stopMiss = false } = {}) {   // quick = 빠른 검토(2026-11-15 사용자): 오차 ±2.5%p 에 닿을 때까지(후보당 최대 60 초) · 최소 광자 수 없음 — Milky 가 높아도 시간이 일정, 오차(seLen·seWid)로 목표 달성 가능성을 봄. 최종안·현재안은 정밀 재계산   // estimate = 화면 격자 판정의 광자 수를 정하는 짧은 추정(8 초)   // screen = 화면 화질 격자로(칸이 작을수록 칸마다 광자가 적음 → 칸 비만큼 광자를 더). noise = 그 노이즈까지(잰 값에서 필요한 광자 수를 노이즈, 10 분 한도). 정밀 재판정(현재안·최종안): 250만 광자(최소 150만, 20초까지) — 광자가 적으면 균일도(최저÷최고)가 노이즈 때문에 낮게 나옴(6초 제한 때 0.69 vs 실제 0.78)
      const { M: Md, parts } = designScene(d, ctx);
      const count = L.currentEmitters(Md, line).length;
      const run = lastP?.stage === 'verify' ? ++verifyRun : 0;
      const tick = f => traceTick(f, count, run);
      // 링 후보의 광자 수 추정도 화면 격자로 계산해 같은 설계의 정밀 검증에 이어 쓴다.
      const scr = screen || !!(estimate && d.rowCounts && !quick), gridK = scr && !from?.screen ? Math.max(G.ds / Gs.ds, G.cell / Gs.cell) : 1, capN = photonCap(scr ? obsS.quality : 'low'), sig = JSON.stringify(d), resume = noise ? resumable(from, sig, scr) : null;   // 같은 설계·격자를 더 정밀하게 잴 때는 앞 계산에 이어서(N = 전체 광자 수)
      // 같은 배치 통계로 목표 오차를 연속 두 번 확인. 임계값 부근의 추가 검증은 엔진이 그대로 수행한다.
      let stable = 0;
      let gaveUp = false; const missed = stopMiss ? missWatch(obs) : null;   // 중간 후보: 미달이 분명해지면 멈춤(2026-12-26)
      const converged = bs => {
        const s = tallyStats(scr ? Gs : G, bs, scr ? obsS : obs);
        if (missed?.(s)) return gaveUp = true;
        const valid = !s.empty && Number.isFinite(s.relNoise) && s.relNoise <= noise * .95 &&
          Number.isFinite(s.Ulen) && (!(obs.targetWid > 0) || Number.isFinite(s.Uwid));
        stable = valid ? stable + 1 : 0;
        return stable >= 2;
      };
      const eff0 = currentVerified?.eff ?? snap0.photometry?.eff, r = await R.trace(adJob(Md, parts, scr ? ctxS : ctx), noise ? { N: Math.ceil(Math.min(capN, Math.max(rough ? 2e5 : 1.5e6, 1.1 * gridK * (from?.photons ?? 5e7) * ((from?.stats?.relNoise ?? 0.01) / noise) ** 2))), maxMs, minN: rough ? 2e5 : 1.5e6, chunkN: 2e5, firstN: 1000, batches: 10, keepRaw: true, resume, until: converged, untilMs: 1800, onProgress: tick } : { N: Math.ceil(Math.min(1.5e7, 5e6 * Math.max(1, 0.5 / (eff0 > 0 ? eff0 : 0.5)))), maxMs: quick ? QUICK_MS : estimate ? 8000 : d.shape?.kF ? 60000 : 45000, minN: quick ? 0 : rough || estimate ? 2e5 : 1.5e6, firstN: 1000, ...(quick ? { until: (bs) => quickErr(tallyStats(scr ? Gs : G, bs, scr ? obsS : obs), obs) <= QUICK_SE } : {}), batches: 10, keepRaw: true, onProgress: tick });   // 효율이 낮으면 관측면에 닿는 빛이 적어 광자를 더. 실측: 20 초(노이즈 2%) 판정 0.73~0.76 vs 수렴값 0.78~0.79 — 노이즈가 칸 최소·최대를 벌려 낮게 나오므로 시간을 늘림(2026-11-03). 입광면 보정 메쉬는 추적이 느려 같은 시간이면 노이즈가 커져 현재안과 공정하게 비교가 안 됨 → 시간 더
      const qk = quick && !noise, sy = qk ? symFor(d, Md, scr ? Gs : G) : null;   // 대칭 합치기 = 빠른 검토만(정밀 검증·최종 판정은 전체 영역 그대로, 2026-11-17)
      let stt = scr ? symStats(Gs, r.batches, obsS, null, sy) : symStats(G, r.batches, obs, null, sy);   // 판정 값 = 노이즈 보정값(빠른 검토·정밀 모두 같은 추정)
      if (qk) stt = { ...stt, quick: true };
      A.optDash?.evals('final', [{ label: verifyLabel(d), Ulen: stt.Ulen, Uwid: stt.Uwid, ok: !stt.empty, est: estimate || rough || qk }]);   // 그래프 네모 점(짧은 추정 = 속 빈 네모)
      const ledger = r.kept?.ledger;
      const lum = ledger?.emitted > 0 && ledger.lumEsc != null ? lumFor({
        effLum: ledger.lumEsc / ledger.emitted, area: (scr ? Gs : G).area.reduce((a, b) => a + b, 0),
        nLeds: L.currentEmitters(Md, line).length,
      }, Md.light.spec?.fluxLm) : null;
      return { stats: stt, lum, eff: adEff(r), photons: r.photons, screen: scr, sig, raw: scr ? r.kept : null, ...(qk ? { quick: true } : {}), ...(gaveUp ? { missed: true } : {}) };
    },
    skip(keys) {
      for (const k of keys) stages[k] = false;
      A.optDash?.skip(keys);
    },
    clash: stp ? (d) => designClash(d, ctx, M0, rt, line) : null,   // 최종 판정 LED 늘리기·줄이기에서 부품과 겹치는 안 건너뜀(2026-11-07)
    trace: (stage, list) => A.optDash?.evals(stage, list),   // 엔진이 직접 알리는 결과(② 배치 Solver 최선안·대안)
  };
  // ① 보완 계산 — ④ 를 안 쓸 때만: 기본 케이스 부품의 면 처리 한 단계 위(최고 등급이면 생략)
  let housingProbe = null;
  if (stages.milky && !stages.housing && avail.housing?.ok) {
    const k = defaultHousingPart(M0, adInfo().boxes), nf = avail.housing.parts.includes(k) ? nextFinish(M0.parts[k].finish, finCands(k).filter((f) => !f.current)) : null;   // 소재 상한 안(특수 허용 시 특수 포함) — 없으면 안내 생략
    if (nf) housingProbe = { part: k, kind: nf.kind, R: nf.R, ...(nf.coating ? { coating: nf.coating } : {}), cur: { part: k, ...M0.parts[k].finish, ...(M0.parts[k].coating ? { coating: M0.parts[k].coating } : {}) } };   // cur = 지금 면(같은 계산에서 비교)
  }
  let res = null, kept = null;
  st.partial = null;
  const nMaxL = maxLedsOnLine(line.length, line.closed, ledHalfWidth(M0, line));   // 개수 상한 = LED 몸체 한계(2026-11-25 사용자, 전에는 60개)
  try {
    let ring = null;
    if (quickShape && stp && stages.leds && stages.milky && !stages.housing && !st.sel.oneRow && !st.sel.keepCount &&
        sp === ctx.mp && !opt.partial && !opt.caseCheck && !opt.shapeDeep && !M0.parts[sp]?.shapeMod &&
        !M0.light.step.virtual && line.kind === 'circle' && line.closed && !obs.targetLum) {
      const ref = stepRefEmitter(M0.light.step);
      const distance = ref ? Math.abs(line.to3D(...line.to2D(ref.pos), 0)[2] - ref.pos[2]) : 0;
      ring = ringPlan({line, mounts, gapOptions:lateral, half:ledHalfWidth(M0,line),
        thick:lens.thick, minWall, maxCount:nMaxL, distance});
    }
    const cavity=ring && st.sel.ringStructure ? detectCavity(rt.parts,M0.parts,line,sp,stepRefEmitter(M0.light.step)) : null;
    if(cavity){
      let half=ledHalfWidth(M0,line);
      const bodies=L.ledPartsNow(M0,null);
      for(const em of M0.light.step.emitters){
        const P=bodies[em.part].positions;
        for(let k=0;k<P.length;k+=3)half=Math.max(half,Math.hypot(P[k]-em.pos[0],P[k+1]-em.pos[1]));
      }
      Object.assign(cavity,{half,minWall,limits:ringInputs(st.sel)});
    }
    if(st.sel.ringStructure && !cavity && !opt.partial && stages.leds && line.kind==='circle')
      throw Error('링 구조 변경에는 동심 링 바닥·PCB·양쪽 벽과 LED 위치·개수, Milky, 형상 선택이 필요합니다. 1열만·개수 유지는 해제하세요.');
    res = await runAutoDesign({ ring, cavity, ringResume:opt.ringResume, preferMargin: !!st.sel.uniformity, minimizeLeds: stages.leds && !st.sel.keepCount && !st.sel.uniformity && !opt.partial,
      stopOnTarget: !opt.partial && !opt.caseCheck && !opt.shapeDeep, stages, obs, G, line, current: cur, milkyMax: st.sel.milkyMax ?? null, housingProbe, finishText: (f) => finishText(f, reflCat()), fixedCount: st.sel.keepCount ? mounts?.length : null, nMax: nMaxL, pitchRange: null, stepMode: stp, currentIrregular: stages.leds && (() => { try { const q = pitchOf(L.currentEmitters(M0, line).map((e) => { const [s, w] = line.toSW(...line.to2D(e.pos)); return { s, w }; })); return !q.uniform; } catch { return false; } })(),
      shapePart: sp, shapeField, ...(opt.caseCheck ? { shapeCands: [opt.caseCheck], schedule: [[1, lens.schedule[0][1], lens.schedule[0][2]]], curve: false, fixedShape: true } : quickShape ? { shapeCands: lens.cands,
        // 양쪽 입광 도광 바에서만 중앙을 얇게 한 곡선을 먼저 검증한다.
        priorityShape: lens.sideLit?.left && lens.sideLit.right
          ? lens.cands.filter(c => c.kL?.length > 5 && c.gm == null && !c.kF && !c.kW && !c.h && !c.dt)
              .sort((a, b) => Math.min(...a.kL) - Math.min(...b.kL))[0] : null,
        schedule: lens.schedule, curve: false, shapeEmptyWhy: lens.cands.length ? null : lens.why } : {}),
      shapeStart: stages.shape && M0.parts[sp]?.shapeMod ? (({ dt, h, R, e, c, kL, kW, kF }) => ({ dt, h, R, e, c, kL, kW, kF }))(M0.parts[sp].shapeMod) : null,   // 이미 적용한 형상에서 이어서
      lateral, rowsOptions: st.sel.oneRow ? [1] : [1, 2], rowsMax: st.sel.oneRow ? 1 : ROWS_MAX, currentVerified: opt.partial?.currentVerified ?? currentVerified, partial: opt.partial?.d ?? null, screenGrid: true, currentScreen:opt.ringResume?.current ?? currentScreen, heightRange: hInfo?.range ?? null, housingPart: hp, finishCands,
    }, io);
  } catch (e) { if (A === a && !R.stopped) { setStatus(`기구 최적화 실패: ${e.message}`); A.optDash?.fail(e.message); } }
  if (A !== a) return;   // 그사이 이탈
  const inspection = res && !res.cancelled && !R.stopped ? await inspectDesign(res.best, ctx, M0, rt, line) : null;
  const clashN = inspection?.count ?? 0;
  const alt = res?.unchanged ? res.steps?.find(x => x.stage === 'guard') : null;
  const altOk = alt?.tried && alt.triedVerified?.stats && !(await designClash(alt.tried, ctx, M0, rt, line));   // running 을 끄기 전에 — 양보하는 동안 다시 실행되지 않게
  // 2열 대안(2026-11-16) — 최종안에 2열 배치만 얹어 간섭·PCB 폭을 미리 확인(LED STEP: 폭 이동 후보 cs = PCB 위·간섭 없는 폭 위치)
  let twoRow = null;
  if (res?.twoRow && !res.cancelled && !R.stopped) {
    const t = res.twoRow, ws = [...new Set(t.layout.positions.map((q) => q.w))], cs = lateral ?? [0];
    twoRow = { ...t, layout: xyDesign(t.layout, ctx), clash: await designClash({ ...res.best, ...t.layout }, ctx, M0, rt, line), offPcb: !!stp && ws.some((w) => !(cs.includes(Math.floor(w + 1e-9)) && cs.includes(Math.ceil(w - 1e-9)))) };
  }
  if (A !== a) return;
  globalThis.__adLast = res;   // 진단용(콘솔에서 단계별 결과 확인)
  st.running = null; st.runner = null; st.paused = false;
  if (R.stopped && kept?.done?.length && !opt.partial) { st.partial = { ...kept, stages, sig: adSig() }; A.optDash?.setPartial(st.partial); }
  if (res && !res.cancelled && !R.stopped) {
    st.view = 'result';
    const C = res.current;   // 현재안 = 최종안과 같은 추정기
    let nStep = null; if (M0.light.kind === 'step') { try { nStep = L.currentEmitters(M0, line).length; } catch { nStep = 0; } }
    const smI = sp >= 0 && M0.parts[sp]?.shapeMod ? sp : M0.parts.findIndex((p) => p.shapeMod), sm = smI >= 0 ? M0.parts[smI].shapeMod : null;   // 비교표 '현재' 열 — 이미 적용된 형상(표시만)
    st.resultOpen = false;   // 끝나면 결과 카드(요약)만 — 자세한 결과 창은 [자세히]
    let wall = null, section = null;
    if (res.best.shape?.part != null) {
      const sh = res.best.shape, base = adBaseMesh(sh.part, ctx), F = shapeFrame(base, line);
      const candidate = designScene(res.best, ctx);
      const mm = minThickness(heightsFor(base, F, 0.5), candidate.M.parts[sh.part].shapeMod);
      try {
        section = sectionPair(rt.parts[sh.part], candidate.parts[sh.part], line, !!sh.kW || line.closed);
      } catch (err) { console.warn('단면 추출 실패',err); }
      if (A !== a) return;
      wall = { name: M0.parts[sh.part]?.name ?? ('부품 ' + (sh.part + 1)), mm };
    }
    const ledCoords = (m) => L.currentEmitters(m, line).map(e => e.pos.slice(0,2));
    const layoutDiff = stages.leds && res.best.positions?.length ?
      { before: ledCoords(M0), after: ledCoords(designScene(res.best, ctx).M) } : null;
    st.result = { layoutDiff, countSkip: res.steps?.find(s => s.stage === 'countSkip'), edgeLow:res.steps?.find(s=>s.stage==='ringFit')?.edgeLow, retryCount:res.steps?.find(s=>s.stage==='ringFit')?.count, countChecks: res.steps?.filter(s => s.stage === 'countCheck').map(s => ({ count:s.count, layout:s.layout, milky:s.milky, len:s.stats.Ulen, wid:s.stats.Uwid, ok:s.ok, why:s.why, elapsed:s.elapsed, reuse:s.reuse })), fineGrid, lockRotation: ctx.lockRotation, wall, section, endFed: endFed(M0, line), keptLayout: res.steps?.some((x) => x.stage === 'ledsRejected'), skipped: res.steps?.find((x) => x.stage === 'targetMet')?.skipped, seed: res.verified?.raw ?? null, shapeLimited: !!res.steps?.find((x) => x.stage === 'shapeField')?.limited, milkyRows: stages.milky && !res.best.shape ? milkyTable(res.steps ?? []) : null, targets: { len: obs.targetLen, wid: obs.targetWid, judge: judgeStats(res.verified?.stats, A.store.mspec.observe) }, design: xyDesign(res.best, ctx), feasible: res.feasible, reason: res.reason, shapeSwing: stages.shape && quickShape && !opt.shapeDeep && !opt.caseCheck, caseCheck: !!opt.caseCheck, shapeNote: res.shapeNote ?? null, sharpErr: res.verified?.sharpErr ?? null, hint: res.hint ?? null, peek: res.peek ?? null, lowered: res.milkyLowered ?? null, shape: res.best.shape ?? null, screen: res.steps?.find((x) => x.stage === 'shapeScreen')?.gains ?? null, stepLeds: nStep, unchanged: !!res.unchanged, ctx, stages: resultStageFlags(stages),
      added: opt.added ?? [], base: opt.base ?? null, inspection, clash: clashN, oneRow: !!st.sel.oneRow, twoRow,
      finish: stages.housing ? (() => { const c = { ...M0.parts[hp].finish, ...(M0.parts[hp].coating ? { coating: M0.parts[hp].coating } : {}) }; return { cur: c, best: res.best.finish ?? c }; })() : null, height: stages.height && hInfo ? { dz: res.best.dz ?? 0, gap: hInfo.gap } : null,
      cur: { ...cur, shape: sm ? { dt: sm.dt, h: sm.h, R: sm.R, e: sm.e ?? 0, c: sm.c ?? 0, kF: sm.kF ?? null } : null, Ulen: C?.stats?.Ulen, Uwid: C?.stats?.Uwid, shown: shown0, lum: C?.lum, eff: C?.eff ?? NaN, profile: C?.stats?.profile ?? null, thumb: thumbMap(C?.stats?.map, C?.stats?.profile?.length ?? 0) },
      best: { ...res.best, ...(stp ? { stepOrig: !res.best.stepVirt } : {}), Ulen: res.verified.stats.Ulen, Uwid: res.verified.stats.Uwid, lum: res.verified.lum, eff: res.verified.eff, profile: res.verified.stats.profile ?? null, thumb: thumbMap(res.verified.stats.map, res.verified.stats.profile?.length ?? 0) },
      review: reviewFlow(res.steps ?? [], { cur, nMax: nMaxL, stages: resultStageFlags(stages) }), run: A.optDash?.summary?.() ?? null, lum0: M0.light.spec?.fluxLm > 0 ? A.prog?.snapshot?.()?.photometry?.lum ?? null : null };   // 결과 화면 시안 4(2026-11-25): 빛 분포 그림 · 검토 흐름 · 후보 수/시간
    if(res.feasible && res.best.cavity?.fast && res.ringSeed && res.current?.screen && !clashN){
      st.result.canReduceRing=true;
      ringResults.set(st.result,{sig:ringSignature(),line,parts:rt.parts.slice(),p:res.ringSeed,
        key:JSON.stringify(res.ringSeed),verified:res.verified,current:res.current});
    }
    const gd = alt;
    if (altOk) st.result.alt = { design: xyDesign(gd.tried, ctx), Ulen: gd.triedVerified.stats.Ulen, Uwid: gd.triedVerified.stats.Uwid, eff: gd.triedVerified.eff, milky: gd.tried.milky };
    if (stages.shape) adSaveCases({ opt, res, M0, sp, stages, caseLog });
  }
  // Worker 에 기구 최적화 장면이 올라가 있음 — 진행 중이던 계산·실행 중 편집은 다시 시작, 끝난 계산은 그대로.
  // restart 는 일시정지 상태를 이어가므로(wantPaused) 사용자가 멈춘 게 아니면 resume(대기 중 resume = 일시정지 요청 해제)
  if (res && !res.cancelled && !R.stopped && st.result) { const tm = new Date(); if (st.result && !st.result.effects) st.result.effects = stageEffects(A.optDash?.stageBests?.(), st.result.cur, st.result.best);   // 항목별 효과(단계 최고값 → 전체 변화에 배분)
    st.hist = mergeHist(st.hist, histFromRun(res, { ...st.result }, `${tm.getHours()}:${String(tm.getMinutes()).padStart(2, '0')}`, verifyLabel)); }   // 지난 후보 표
  if (st.deferred) { st.deferred = false; restartCalc(); if (st.userPaused) A.prog.pause(); else A.prog.resume(); }
  A.meshShown = null; renderView(); renderAuto();
  if (res && !res.cancelled && !R.stopped && st.result) A.ctx.persist?.();   // 최적화 결과도 파일에(2026-11-22)
  if (res && !res.cancelled && !R.stopped && st.result) A.optDash?.finish(!!res.feasible, res.feasible ? '' : res.reason ?? '', st.result?.best?.eff, res.verified?.stats ?? null, {
    milky: Number.isFinite(res.best.milky) ? 'Milky ' + fmtMilky(res.best.milky) : null,
    shape: res.best.shape ? shapeText(res.best.shape) : '원래 형상',
    position: st.result.keptLayout ? '기존 배치 유지' : null,
  });
  return res && !res.cancelled && !R.stopped && st.result ? { feasible: !!res.feasible, stages: st.result.stages } : null;
}
// 형상 후보 표(2026-11-05) — 마지막 실행 1회분을 mspec.shapeCases 에 저장. 스윙 뒤 이어서 한 정밀 탐색은 합침. 고른 후보를 계산하면 그 행에 정식 값
function adSaveCases({ opt, res, M0, sp, stages, caseLog }) {
  const M = A.store.mspec, cs = M.shapeCases, fp = caseFp(M0, sp);
  const mark = (rows, c, v, extra = {}) => rows.map((r) => (caseKey(r.c) === caseKey(c) ? { ...r, ...extra, ...(v ? { exact: { Ulen: v.stats.Ulen, Uwid: v.stats.Uwid, eff: v.eff } } : {}) } : r));
  if (opt.caseCheck) {   // 쓸 수 없는 후보(unchanged)·조건이 바뀐 표에는 값을 남기지 않음 — 결과 카드에는 보임
    if (!cs || res.unchanged || cs.fp !== fp) return;
    A.store.update('meta', (m) => { m.shapeCases = { ...cs, rows: mark(cs.rows, opt.caseCheck, res.verified) }; });
    return;
  }
  if (!caseLog.length) return;
  const mixed = Object.entries(stages).some(([k, v]) => k !== 'shape' && v), prev = opt.shapeDeep && cs?.part === sp && cs.fp === fp ? cs.rows.map(({ rec, ...r }) => r) : [];
  const comparable = res.best.rowCounts ? caseLog.filter(x => x.layout === JSON.stringify(res.best.positions)) : caseLog;
  let rows = mergeCaseRows(prev, comparable);
  const bestC = res.steps?.find((x) => x.stage === 'shape')?.best?.cand, gd = res.unchanged ? res.steps?.find((x) => x.stage === 'guard') : null;
  if (bestC && !mixed) rows = mark(rows, bestC, res.unchanged ? gd?.triedVerified : res.verified, res.unchanged ? {} : { rec: true });
  else if (bestC && !res.unchanged) rows = mark(rows, bestC, null, { rec: true });
  A.store.update('meta', (m) => { m.shapeCases = { part: sp, fp, mixed, rows }; });
}
function adCaseView() {
  const st = adState(), M = A.store.mspec, cs = M.shapeCases;
  if (!cs?.rows?.length || !M.parts[cs.part]) return null;
  return { cases: cs, fp: caseFp(M, cs.part), sort: st.caseSort ?? { key: 'dt', dir: 1 }, sel: st.caseSel ?? null, tg: { len: M.observe?.targetLen, wid: M.observe?.targetWid }, name: M.parts[cs.part].name, busy: !!st.running };
}
function adCaseSort(k) {
  const st = adState(), o = st.caseSort ?? { key: 'dt', dir: 1 };
  st.caseSort = o.key === k ? { key: k, dir: -o.dir } : { key: k, dir: k === 'Ulen' || k === 'Uwid' ? -1 : 1 };
  renderAuto();
}
function adCasePick(v) {
  const st = adState();
  st.caseSel = v && v !== st.caseSel ? v : null; st.casePv = null; A.meshShown = null;
  renderView(); renderAuto();
}
function adCasePreview() {
  const st = A.ad;
  if (!st?.caseSel) return null;
  if (st.casePv) return st.casePv;
  const M = A.store.mspec, cs = M.shapeCases, row = cs?.rows.find((r) => caseKey(r.c) === st.caseSel), line = A.store.session.line, rt = getMech3d();
  if (!row || !line || !rt) return null;
  try {
    const { M: Md, parts } = designScene({ shape: { part: cs.part, ...row.c } }, { M0: adClone(M), line, rt, mp: null });
    return (st.casePv = { M: Md, parts, raw: rt.raw });
  } catch (e) { console.warn('[형상 후보] 미리보기 실패', e); st.caseSel = null; setStatus(`이 후보를 3D 로 만들지 못함: ${e.message}`); return null; }
}
function adCaseRun() {
  const st = adState(), cs = A.store.mspec.shapeCases, row = cs?.rows.find((r) => caseKey(r.c) === st.caseSel);
  if (!row || st.running) return;
  st.sel.shapePart = cs.part; st.result = null; dashReset({ shape: true });
  adRun({ stages: { shape: true }, caseCheck: row.c });
}
// 비교 중 3D 미리보기 — 고른 형상 후보가 먼저, 아니면 결과(결과마다 한 번 만들어 둠, meshKey 비교용 객체)
function adPreview() { return adCasePreview() ?? adResultPreview(); }
function adResultPreview() {
  const r = A.ad?.result;
  if (!r) return null;
  if (r.pvBefore) return null;   // [3D 이전↔이후] = 지금 설계 그대로 보기
  if (!r.preview) { const { M, parts } = designScene(r.design, r.ctx); r.preview = { M, parts, raw: r.ctx.rt.raw }; }
  return r.preview;
}
// [전후 비교](2026-12-15 사용자) — 3D 칸을 위(이전)·아래(이후)로 나눠 바뀐 부위를 크게. 최적화 창은 3D 를 가리므로 닫았다가, 비교를 닫으면 다시 엶
let cmp3d = null, cmpBusy = false;
const closeCompare = () => { const c = cmp3d; cmp3d = null; c?.close(); };
async function openCompare() {
  const st = adState(), r = st.result ?? (st.undo ? st.applied : null) ?? st.lastResult, a = A;
  if (!r?.design || !r.ctx || cmpBusy) return;
  const say = (t) => { st.flash = t; renderAuto(); };
  cmpBusy = true;
  try {
    const { openCompare3d } = await import('../compare3d.js'); if (A !== a) return;
    const line = r.ctx.line, side = (M, parts) => { const n = ledsNow(M, line); return { M, parts, leds: n.em.map((e) => [...e.pos]), ledMeshes: n.lay ? n.lay.leds.filter((k) => !(n.lay.excluded ?? []).includes(k)).map((k) => n.lay.parts[k]).filter(Boolean) : null }; };
    const D = designScene(r.design, r.ctx), from = side(r.ctx.M0, r.ctx.rt.parts), to = side(D.M, D.parts), host = $('#mech3d-canvas').parentElement;
    const C = comparePair(from, to, { line, shapePart: r.design.shape?.part ?? null, aspect: host.clientWidth / Math.max(1, host.clientHeight / 2) });
    if (!C) { say('이전과 이후의 기구가 같음 — 비교할 변경이 없습니다'); return; }
    closeCompare(); const wasOpen = !!monitor?.isOpen(); monitor?.close();
    cmp3d = openCompare3d(host, { A: from, B: to, C, onClose: () => { host.classList.remove('comparing-designs'); const user = !!cmp3d; cmp3d = null; if (user && wasOpen && A === a) monitor?.open(); } });   // 사람이 닫았을 때만 최적화 창으로 돌아감
    if (cmp3d) host.classList.add('comparing-designs');
  } catch (e) { console.error('[전후 비교] 실패', e); say(`전후 비교를 열지 못함: ${e.message ?? e}`); }
  finally { cmpBusy = false; }
}
// 결과 화면의 설계 인자 상자 내용(같은 자리에 이전 → 이후 · 효과)
function adFactorResult(k) {
  const st = A?.ad; if (!st || A.adMode !== 'result') return null;
  const x = st.result ?? (st.undo ? st.applied : null);
  return x ? factorResult(x, x.effects ?? null, st.locked ?? {}, k) : null;
}
function adCancel() { const st = adState(); st.lastResult = st.result; st.result = null; st.view = 'set'; A.meshShown = null; renderView(); renderAuto(); A.ctx.persist?.(); }
// 적용 = 바뀐 항목만 씀(① Milky 값이 다르면 · ② 를 돌렸고 개수·피치가 다르면(LED STEP = step.virtual) · ③ 형상). 되돌리기용으로 그 항목의 전체 복사본을 남김
function adApply() {
  const st = adState(), r = st.result, d = xyDesign(r?.design, r?.ctx);
  st.flash = '';
  if (!d || r.unchanged) return;
  if (r.clash > 0) { st.flash = 'LED 간섭 검사 결과를 확인하세요. 적용하지 않았습니다.'; renderAuto(); return; }
  const M = A.store.mspec, mp = r.ctx.mp, Lm = M.light.manual;
  const milkyCh = mp != null && d.milky != null && d.milky !== M.parts[mp].material.milky;
  const rw = { rows: d.rows === 2 ? 2 : 1, rowGap: d.rows === 2 ? d.rowGap ?? 0 : 0 }, rowsCh = (o) => (o?.rows === 2 ? 2 : 1) !== rw.rows || (rw.rows === 2 && o.rowGap !== rw.rowGap);   // 열 배치도 비교
  const lightCh = !!r.stages?.leds && M.light.kind === 'manual' && d.count != null && !!d.positions?.length && (d.count !== Lm.count || d.pitch !== Lm.pitch || rowsCh(Lm) || !samePos(d.positions, Lm.positions));
  const sv = M.light.kind === 'step' ? M.light.step?.virtual ?? null : null;   // LED STEP: 가상 배치로 바뀌었고 이전과 다르면
  const stepCh = !!r.stages?.leds && M.light.kind === 'step' && !!M.light.step && d.count != null && !!d.stepVirt && (!sv || (d.positions ? !samePos(d.positions, sv.positions) : sv.count !== d.count || sv.pitch !== d.pitch || rowsCh(sv)));
  const mod = d.shape ? adResultPreview().M.parts[d.shape.part].shapeMod : null;
  const fp = d.finish?.part, pf = fp != null ? M.parts[fp]?.finish : null, pc = fp != null ? M.parts[fp]?.coating ?? null : null;
  const finCh = fp != null && !(pf?.kind === d.finish.kind && (pf?.R ?? null) === (d.finish.R ?? null) && pc === (d.finish.coating ?? null));   // ④ 면 처리(특수 처리 표시 포함)가 다르면
  const dzCh = Math.abs(d.dz ?? 0) > 1e-9 && (M.light.kind === 'step' ? !!M.light.step : M.light.manual?.pcb?.kind === 'depth');   // ⑤ 이동 있음
  const gmCh = d.shape?.gm != null && M.parts[d.shape.part]?.material?.kind === 'milky' && M.parts[d.shape.part].material.milky !== d.shape.gm;   // 쐐기와 함께 고른 도광부 Milky
  if (!(milkyCh || lightCh || stepCh || mod || gmCh || finCh || dzCh)) { st.lastResult = r; st.result = null; A.meshShown = null; st.flash = '적용할 변경이 없음 — 이 안은 지금 설계와 같습니다'; setStatus(st.flash); renderAuto(); return; }   // 상태줄은 창에 가려 안 보임 — 결과 카드에(2026-11-07)
  A.hist?.hold();   // 적용 한 번 = 되돌리기 한 칸(형상 적용은 오래 걸릴 수 있음)
  // 화면 = 최종 판정 값 그대로(다시 재면 노이즈로 판정이 뒤집힘). 형상 변경은 관측 라인을 다시 잡으므로 라인이 잡힌 뒤에 넘김(afterLine)
  // — 전에는 형상만 버리고 처음부터 재서 노이즈 1% 값(최저÷최고라 약 2%p 낮음)이 나와 결과 카드와 달랐음(2026-11-05)
  A.adSeed = mod || d.cavity ? null : r.seed ?? null; A.adSeedSealed = false; A.adSeedLine = mod || d.cavity ? r.seed ?? null : null;
  const undo = { cavity:d.cavity ? [...d.cavity.mods.map(m=>m.i),...(d.cavity.edge?[d.cavity.edge.part]:[])].map(i=>[i,adClone(M.parts[i])]) : null, milky: milkyCh ? [mp, adClone(M.parts[mp].material)] : null, manual: lightCh ? adClone(Lm) : null, stepVirt: stepCh ? { v: adClone(sv) } : null, shape: mod ? [d.shape.part, adClone(M.parts[d.shape.part].shapeMod ?? null)] : null, shapeMilky: gmCh ? [d.shape.part, adClone(M.parts[d.shape.part].material)] : null,
    finish: finCh ? [fp, adClone(pf), pc] : null, dz: dzCh ? (M.light.kind === 'step' ? { step: adClone({ offset: M.light.step.offset, emitters: M.light.step.emitters }) } : { depth: M.light.manual.pcb.depth }) : null };
  const tm = new Date();
  st.applied = { ...r, seed: null, catalog: reflCat(), at: `${tm.getHours()}:${String(tm.getMinutes()).padStart(2, '0')} 적용` };   // 적용 뒤 요약(이전 → 적용 후) — renderAutoPanel 이 compareHtml 과 같은 인자로 그림
  st.result = null; st.lastResult = null; A.meshShown = null;
  // 이번 실행에서 돌린 항목 = 🔒 고정(체크 해제) — 다음 실행은 나머지만. [되돌리기]·[다시 최적화] 로 풀림
  const ran = r.stages ?? {}, lockK = [ran.leds || ran.height ? 'position' : null, ran.housing ? 'housing' : null, ran.shape ? 'shape' : null, ran.milky ? 'milky' : null].filter(Boolean);
  st.locked ??= {}; for (const k of lockK) st.locked[k] = { at: tm.getTime() };
  st.lastLock = lockK;
  for (const k of lockK) { if (k === 'position') { st.sel.positionChosen = true; st.sel.leds = false; st.sel.height = false; } else st.sel[k] = false; }
  const grid = gridUndo(M.observe, r.fineGrid); if (grid) undo.grid = { prev: grid, fine: { ...r.fineGrid } };   // 화질도 되돌리기에(2026-12-25)
  if (undo.milky || undo.manual || undo.stepVirt || undo.shape || undo.shapeMilky || undo.finish || undo.dz) st.undo = undo;
  // 후보 전체를 한 번에 반영해 중간 상태로 광선 계산·기하 검사·화면 갱신을 반복하지 않는다.
  A.store.update('material', (m, x) => {
    if (r.fineGrid) Object.assign(m.observe, r.fineGrid);
    if (milkyCh) m.parts[mp] = setPartMaterialParam(m.parts[mp], 'milky', d.milky);
    if (dzCh && m.light.kind === 'manual' && Lm.pcb?.kind === 'depth') {
      m.light.originManual ??= adClone(Lm);
      m.light.originManual.pcb ??= adClone(Lm.pcb);
    }
    if (lightCh) {
      m.light.originManual ??= adClone({ count:Lm.count, pitch:Lm.pitch, rows:Lm.rows ?? 1, rowGap:Lm.rowGap ?? 0, positions:Lm.positions ?? null });
      Object.assign(m.light.manual, { count:d.count, pitch:d.pitch }, rw);
      if (d.positions) m.light.manual.positions = adClone(d.positions);
      else delete m.light.manual.positions;
    }
    if (stepCh) {
      m.light.step.virtual = stepVirtOf(d, rw);
      if (x.pick === 'led' || x.pick === 'ledx') x.pick = null;
    }
    if (gmCh) m.parts[d.shape.part] = setPartMaterialParam(m.parts[d.shape.part], 'milky', d.shape.gm);
    if (mod) {
      m.parts[d.shape.part].shapeMod = mod;
      applyPartMods(m.parts);
      m.contacts = redetectContacts(m.contacts, d.shape.part);
    }
    if(d.cavity){
      applyCavity(m,d.cavity);
      applyPartMods(m.parts);
      m.contacts=redetectContacts(m.contacts);
    }
    if (finCh) applyFinish(m, d.finish);
    if (dzCh) applyDz(m, d.dz, r.ctx.line.frame.d);
    if (lightCh || stepCh || dzCh) {
      const notice = dropStaleAdjust(m.light);
      if (notice) x.status = notice;
    }
  });
  A.hist?.release();
  if (st.applied) st.applied.edited = false;
  A.adSeedSealed = true;
  for (const x of st.hist ?? []) x.applied = x.kind === 'final' && !!x.design && sameDesign(x.design, d);   // 지난 후보 표: 적용한 안 = '적용됨'(2026-11-12)
  setStatus(undo.milky || undo.manual || undo.stepVirt || undo.shape || undo.finish || undo.dz ? (A.adSeed || A.adSeedLine ? '적용함 — 최종 판정 값을 화면에 표시' : '적용함 — 다시 계산 중') : '적용할 변경이 없음(지금 설계와 같음)');
  renderAuto();
}
// 이 안에서 이어서(2026-10-30) — 결과를 적용한 뒤, 체크했지만 이번 실행에서 돌리지 않은 항목만 그 위에서 최적화(예: ③ 형상 결과 → ② 위치·① Milky).
// 적용한 형상·배치는 장면(getMech3d)에 들어가 다음 실행의 출발점이 됨. 적용은 [되돌리기] 로 취소 가능
// 스윙 결과에서 정밀 탐색으로 — 찾은 형상을 후보에 넣어 넓게 다시 탐색(적용 전이라 그대로 비교)
function adShapeDeep() {
  const st = adState(), r = st.result; if (!r || st.running) return;
  const start = r.design?.shape ?? null;
  st.result = null; dashReset({ shape: true });
  adRun({ stages: { shape: true }, shapeDeep: true, startShape: start });
}
async function adContinue() {
  const st = adState(), r = st.result; if (!r || st.running) return;
  const done = r.stages ?? {}, s = st.sel, av = adAvail(A.store.mspec);
  const next = { milky: !!(s.milky && !done.milky && av.milky.ok), leds: !!(s.leds && !done.leds && av.leds.ok), height: !!(s.height && !done.height && av.height.ok), housing: !!(s.housing && !done.housing && av.housing.ok && av.housing.parts.includes(s.housingPart)),
    shape: !!(s.shape && !done.shape && av.shape.ok && av.shape.parts.includes(s.shapePart)) };
  if (!Object.values(next).some(Boolean)) { st.flash = '이어서 최적화할 항목이 없음 — 설정 탭에서 아직 돌리지 않은 항목(위치·Milky·형상)을 체크한 뒤 다시 누르세요'; setStatus(st.flash); renderAuto(); return; }   // 상태줄은 이 창에 가려 안 보임 — 결과 카드에 표시
  if (!r.unchanged) adApply();   // 현재안 유지면 적용할 것 없이 그대로 이어서
  dashReset(next);
  // 적용(형상·크기 변경)이면 관측 라인을 다시 인식함 — 그동안 S.line 이 비어 실행이 바로 빠져나가던 것(2026-10-30). 라인이 생길 때까지 기다림(최대 30초)
  const a = A;
  for (let k = 0; k < 150 && A === a && !A.store.session.line; k++) await new Promise((res) => setTimeout(res, 200));
  if (A !== a) return;
  if (!A.store.session.line) { setStatus('관측 라인을 다시 인식하지 못해 이어서 최적화를 시작하지 못함'); return; }
  adRun({ stages: next });
}
// [2열로 이어서](2026-11-16) — 폭 미달 결과의 2열 대안을 적용한 뒤, 체크한 형상·Milky 만 그 위에서 다시 최적화(위치는 다시 안 돌림 — 2열 배치 유지)
async function adTwoRow() {
  const st = adState(), r = st.result, t = r?.twoRow; if (!t?.layout || t.clash > 0 || st.running) return;
  const s = st.sel, av = adAvail(A.store.mspec);
  const next = { milky: !!(s.milky && av.milky.ok), leds: false, height: false, housing: false, shape: !!(s.shape && av.shape.ok && av.shape.parts.includes(s.shapePart)) };
  Object.assign(r, { seed: null, design: { ...r.design, ...t.layout }, unchanged: false, clash: 0, twoRow: null, best: { ...r.best, ...t.layout, Ulen: t.est.Ulen, Uwid: t.est.Uwid } });
  adApply();
  if (!next.milky && !next.shape) { st.flash = '2열 배치를 적용함 — 형상·Milky 를 체크하고 다시 실행하면 그 위에서 최적화합니다'; setStatus(st.flash); renderAuto(); return; }
  dashReset(next);
  const a = A;
  for (let k = 0; k < 150 && A === a && !A.store.session.line; k++) await new Promise((res) => setTimeout(res, 200));
  if (A !== a) return;
  if (!A.store.session.line) { setStatus('관측 라인을 다시 인식하지 못해 이어서 최적화를 시작하지 못함'); return; }
  adRun({ stages: next });
}
// Milky 조정 표에서 고른 Milky 로 적용 — 최적안의 다른 인자는 그대로, Milky 와 그 추정 균일도·효율만 바꿈
function adApplyMilky(v) {
  const r = adState().result, row = r?.milkyRows?.find((x) => Math.abs(x.milky - v) < 1e-6);   // 버튼 값 = 표 값 그대로(반올림하면 1.525 같은 줄을 못 찾아 아무 일도 안 했음)
  if (!r || !row) { setStatus('Milky 적용 실패: 표에서 그 값을 찾지 못함'); return; }
  Object.assign(r, { design: { ...r.design, milky: row.milky }, unchanged: false, best: { ...r.best, milky: row.milky, Ulen: row.Ulen, Uwid: row.Uwid, eff: row.eff } });
  adApply();
}
// [후보로 바꾸기] — '현재안 유지'(뚜렷이 낫지 않음)여도 찾은 후보로 바꿈
function adApplyAlt() {
  const r = adState().result, a = r?.alt;
  if (!a) return;
  Object.assign(r, { seed: null, design: a.design, unchanged: false, best: { ...r.best, ...a.design, Ulen: a.Ulen, Uwid: a.Uwid, eff: a.eff } });
  adApply();
}
// 지난 후보 표에서 고른 안 적용(2026-11-07) — 그 실행의 결과를 바탕으로 사양만 바꿔 adApply(adApplyAlt 와 같은 길). 최종안이면 화면 값(seed)도 그대로
async function adPickHist(i) {
  const st = adState(), e = st.hist?.[i], a = A;
  if (!e || st.running) return;
  // 적용 전에 겹침·PCB 밖을 다시 봄(2026-12-15) — 전에는 무조건 0 으로 두어 막지 못했음
  const c = e.r?.ctx, bad = c?.M0 && c.rt && c.line ? await designClash(e.design, c, c.M0, c.rt, c.line) : 1;
  if (A !== a || st.running) return;
  if (bad > 0) { st.flash = 'LED 간섭 검사를 통과하지 못했습니다. 다른 후보를 고르세요.'; renderAuto(); return; }
  st.result = { ...e.r, section:null, picked: true, effects: null, preview: null, seed: e.kind === 'final' ? e.r.seed ?? null : null, design: e.design, unchanged: false, clash: 0, best: { ...e.r.best, ...e.design, Ulen: e.Ulen, Uwid: e.Uwid, eff: e.eff } };
  adApply();
  for (const x of st.hist) x.applied = x === e;
  setStatus(`지난 후보 적용: ${e.label} — 길이 ${fmtJudge(e.Ulen)} · 폭 ${fmtJudge(e.Uwid)}`);
  monitor?.expand?.(); renderAuto(); A.optDash?.refresh();
}
// 되돌리기 = 적용한 항목을 저장한 복사본으로 통째로 바꿈
// [다시 최적화] — 고정 풀고 다시 체크(값은 지금 적용된 것에서 출발)
function adUnlock(k) {
  const st = adState(); if (st.running) return;
  delete st.locked?.[k]; st.lastLock = (st.lastLock ?? []).filter((x) => x !== k);
  adSel(k, true);
}
function adRevert() {
  closeCompare();
  const st = adState(), u = st.undo;
  if (!u) return;
  st.undo = null; st.result = null; st.view = 'set'; A.meshShown = null;
  for (const k of st.lastLock ?? []) { delete st.locked?.[k]; adSel(k, true); }   // 되돌리면 그 항목 고정도 풀고 다시 체크
  st.lastLock = null;
  if (u.grid) A.store.update('observe', (m) => { restoreGrid(m.observe, u.grid.prev, u.grid.fine); });
  if(u.cavity) A.store.update('material',m=>{
    for(const [i,part] of u.cavity)m.parts[i]=adClone(part);
    applyPartMods(m.parts); m.contacts=redetectContacts(m.contacts);
  });
  if (u.milky) A.store.update('material', (m) => { m.parts[u.milky[0]] = { ...m.parts[u.milky[0]], material: adClone(u.milky[1]) }; });
  if (u.manual) A.store.update('light', (m) => { m.light.manual = adClone(u.manual); });
  if (u.stepVirt) A.store.update('light', (m) => { m.light.step.virtual = adClone(u.stepVirt.v); });   // null(원래 위치) 또는 이전 가상 값
  if (u.shapeMilky) A.store.update('material', (m) => { m.parts[u.shapeMilky[0]] = { ...m.parts[u.shapeMilky[0]], material: adClone(u.shapeMilky[1]) }; });
  if (u.shape) A.store.update('material', (m) => { if (u.shape[1]) m.parts[u.shape[0]].shapeMod = adClone(u.shape[1]); else delete m.parts[u.shape[0]].shapeMod; applyPartMods(m.parts); m.contacts = redetectContacts(m.contacts, u.shape[0]); });
  if (u.finish) A.store.update('material', (m) => { const q = { ...m.parts[u.finish[0]], finish: adClone(u.finish[1]) }; if (u.finish[2]) q.coating = u.finish[2]; else delete q.coating; m.parts[u.finish[0]] = q; });
  if (u.dz) A.store.update('light', (m) => { if (u.dz.step) Object.assign(m.light.step, adClone(u.dz.step)); else m.light.manual.pcb.depth = u.dz.depth; });
  for (const x of st.hist ?? []) x.applied = false;
  dashReset(); setStatus('되돌림 — 적용 전 설계로 다시 계산합니다');   // 지난 실행의 '✓ 완료'·'적용함' 문구가 남지 않게(2026-11-12 평가)
  renderView(); renderAuto();
}
function adStep() {
  const st = adState(), r = st.result, d = r?.design;
  if (!d?.shape || st.stepBusy) return;   // 생성 중 반복 클릭 무시
  const { M } = adResultPreview(), i = d.shape.part, name = M.parts[i].name, file = `${String(name ?? 'part').replace(/[/\\:*?"<>|]/g, '_')}-p4.stp`;
  const base = adBaseMesh(i, r.ctx), mod = M.parts[i].shapeMod, mesh = adShapeMesh(base, mod, 3), nTri = mesh.triangles.length / 3;   // 내보내기는 거친 세분(hMax = R/3) — 삼각형 수 줄임
  let spline = null; try { spline = splineInput(base, heightsFor(base, mod.frame, mod.cell), mod); } catch { /* 메쉬 경로 */ }   // 직사각형·평평한 윗면이면 B-스플라인 곡면 솔리드
  const w = new Worker(new URL('../../export/mesh-step-worker.js', import.meta.url), { type: 'module' });
  st.stepBusy = true; st.stepWorker = w;
  const end = () => { w.terminate(); if (st.stepWorker === w) { st.stepWorker = null; st.stepBusy = false; } };
  setStatus(spline ? 'STEP 생성 중… (곡면)' : nTri > 30000 ? `STEP 생성 중… 삼각형 ${nTri}개 — 많아서 오래 걸리거나 실패할 수 있음` : 'STEP 생성 중…');
  w.onmessage = (ev) => {
    if (ev.data.type === 'done') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ev.data.stepText], { type: 'application/step' })); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); setStatus(ev.data.note ? `STEP 내보내기 완료 — ${ev.data.note}` : 'STEP 내보내기 완료'); }
    else setStatus(`STEP 실패: ${ev.data.message}`);
    end();
  };
  w.onerror = (e) => { setStatus(`STEP 실패: ${e.message ?? e}`); end(); };
  w.postMessage({ mesh: { positions: mesh.positions, triangles: mesh.triangles }, spline, name });
}

// 3D 도면에서 광원 지정 — 클릭한 부품과 같은 모양(면 수·부피·면적·크기)의 기구 부품을 모두 광원 그룹으로 옮긴다:
// 메쉬를 LED STEP 처럼 복사(발광면 인식·배치 편집·기구 최적화를 그대로 씀)하고, 원본은 role 'light'(빛 계산·보기에서 빠짐 — 삭제 아님).
// 클릭한 면 = 발광면(렌즈 윗면으로 보정). PCB 는 기구 부품 그대로 남김(면 처리 그대로 계산)
// 새 기구 STEP 을 불러온 직후: 같은 모양이 반복되는 작은 부품(LED)을 찾아 바로 도면 광원으로(발광면 = PCB 반대쪽).
// 광원이 이미 지정돼 있거나 못 찾으면 그대로. 틀렸으면 광원 노드의 [직접 고르기]·[도면 광원 해제]로 고친다
// force = 광원 속성의 [자동 선택] — 이미 지정된 광원이 있어도 다시 찾음(도면 광원은 먼저 해제)
export const pcbNote = () => A?.pcbNote ?? '';   // 마지막 도면 광원 지정의 PCB 인식 결과(불러오기 상태줄)
const whyTxt = (rs) => rs.slice(0, 3).map((r) => `같은 부품 ${r.count}개: ${r.why}`).join(' · ');
// LED 가 도면 부품이 아닐 때: 지정된 LED STEP 파일 안에서 찾음(2026-11-05). 찾으면 LED 개수, 못 찾으면 null(이유는 A.autoWhy)
function autoStepLight() {
  const st = A.store, M = st.mspec, s0 = M.light.step, parts = s0 && !s0.fromMech ? L.ledPartsNow(M) : null;
  if (!parts) return null;
  const why = [], g = autoStepLeds(parts, getMech3d()?.parts ?? [], { why });
  if (!g) { A.autoWhy = `LED STEP ${whyTxt(why) || '같은 모양 부품 2개 이상이 없음'}`; return null; }
  const had = M.light.kind === 'step' && s0.emitters?.length && s0.leds?.includes(g.ref) && s0.ref?.face === g.face;
  if (had) {   // 이미 같은 LED 를 쓰는 중 — 고친 내용(빛 끈 LED 등)을 그대로 두고 알려만 줌
    st.update('session', (_, x) => { x.pick = null; x.node = 'light'; x.hideLeds = false; x.ledInfo = `LED STEP 의 LED ${s0.leds.length}개를 이미 쓰는 중 — 도면에는 LED 부품이 없음`; });
    return s0.leds.length;
  }
  const off = s0.excluded?.length ?? 0;
  let n = null;
  st.update('light', (m, x) => {
    try {
      m.light.kind = 'step'; L.applyStepRecognition(m, x, m.light.step, { part: g.ref, face: g.face });
      n = m.light.step.leds.length; x.ledInfo = `LED STEP 에서 자동 인식 — ${x.ledInfo}${off && !m.light.step.excluded.length ? ` · 빛 끈 LED ${off}개 다시 켬` : ''}`;
      x.pick = null; x.node = 'light'; x.hideLeds = false;
    } catch (e) { A.autoWhy = `LED STEP: ${e.message}`; }
  });
  return n;
}
// LED 자동 선택: 도면 부품 → 없으면 LED STEP 파일
function autoLed() { const n = autoMechLight(true); if (n) return n; const w = A.autoWhy; return autoStepLight() ?? ((A.autoWhy ||= w), null); }
export function autoMechLight(force = false) {
  if (!A) return null;
  if (force && A.store.mspec.light.step?.fromMech) mechLightClear();
  const M = A.store.mspec, rt = getMech3d();
  if (!rt || (!force && M.light.kind && M.light.kind !== 'none')) return null;
  const cand = rt.parts.map((p, i) => ({ positions: p.positions, triangles: p.triangles, faceIds: p.faceIds, faceCount: rt.raw.parts[i]?.faceCount }));
  const why = [], g = autoLedGroup(cand, { skip: new Set(M.observe.faces.map((f) => f.part)), why });
  A.autoWhy = g ? '' : whyTxt(why);   // 못 찾은 이유(onMechAuto 안내)
  if (!g) return null;
  mechLightFromPick({ part: g.ref, face: g.face }, true);
  if (g.rejected?.length) A.store.update('session', (_, x) => { x.ledInfo = `${x.ledInfo ?? ''} — 더 많은 후보를 뺀 이유: ${whyTxt(g.rejected)}`; });
  return g.leds.length;
}
function mechLightFromPick(s, auto = false) {
  const st = A.store, M = st.mspec, rt = getMech3d(), obsP = new Set(M.observe.faces.map((f) => f.part));
  const cand = rt.parts.map((p, i) => ({ positions: p.positions, triangles: p.triangles, faceCount: rt.raw.parts[i]?.faceCount }));
  const leds = findLeds(cand, s.part).filter((i) => !obsP.has(i));
  if (!leds.includes(s.part)) { st.update('session', (_, x) => { x.status = '관측면 부품은 광원으로 지정할 수 없음'; }); return; }
  const parts = leds.map((i) => { const p = rt.parts[i], r = rt.raw.parts[i] ?? {}; return { positions: p.positions.slice(), triangles: p.triangles.slice(), faceIds: p.faceIds.slice(), faceCount: r.faceCount, volume: r.volume }; });
  // 발광면 = 받침 부품(PCB) 반대쪽 — 옆면·아랫면을 눌러도 부품(확산판) 쪽으로 빛이 나가게. 받침 = 클릭 LED 에 가장 가까운 기구 부품
  const sup = supportPart(rt.parts, rt.parts[s.part], new Set(leds)), face = emitterFaceAway(parts[leds.indexOf(s.part)], s.face, sup >= 0 ? rt.parts[sup] : null);
  // LED 받침 판 = PCB 부품(부품은 그대로, 확산 반사 30% 면). 못 찾으면 이유만 안내
  const pf = findPcbParts(rt.parts, leds, { skip: obsP }), pcbTxt = pf.pcbs.length ? ` · PCB ${pf.pcbs.length}개 인식(부품 유지, 반사율 30% 면)` : pf.rejected.length ? ` · PCB 못 찾음: ${M.parts[pf.rejected[0].part]?.name ?? '받침 부품'} ${pf.rejected[0].why}` : ' · PCB 못 찾음';
  A.pcbNote = pcbTxt;
  const name = `${String(M.name ?? '3D 도면').replace(/\.(stp|step)$/i, '')} · 도면 광원 ${leds.length}개`;
  if (!M.light.step?.fromMech) A.prevLight = { light: JSON.parse(JSON.stringify({ kind: M.light.kind, step: M.light.step ?? null })), mesh: getLedMesh() };   // 해제 때 되돌릴 이전 광원(LED STEP 메쉬 포함 — 이번 세션)
  setLedMesh(name, parts); L.resetLedCaches(); if (A.ctx.canSave?.() !== false) saveLedIDB().catch(() => {});
  st.update('light', (m, x) => {
    if (m.parts.some((p, i) => p.role === 'pcb' && leds.includes(i))) m.parts = syncPcb(m.parts, m.parts.map((p, i) => (p.role === 'pcb' && !leds.includes(i) ? i : -1)).filter((i) => i >= 0));   // PCB 였던 부품을 LED 로 고르면 먼저 원래대로
    // 광원이 된 부품 이름 = LED 1, LED 2 …(원래 이름은 nameOrig 에 — 해제하면 되돌림). 광원에서 빠진 부품은 원래 이름으로
    m.parts = m.parts.map((p, i) => {
      const q = { ...p }; if (q.role !== 'pcb') delete q.role;
      if (q.nameOrig != null && !leds.includes(i)) { q.name = q.nameOrig; delete q.nameOrig; }
      if (leds.includes(i)) { q.role = 'light'; q.nameOrig ??= p.name; q.name = `LED ${leds.indexOf(i) + 1}`; }
      return q;
    });
    m.parts = syncPcb(m.parts, pf.pcbs);
    m.light.kind = 'step';
    m.light.step = { name, offset: [0, 0, 0], rot: [0, 0, 0], ref: null, leds: [], excluded: [], pcb: -1, emitters: [], fromMech: leds };
    try { L.applyStepRecognition(m, x, m.light.step, { part: leds.indexOf(s.part), face }); x.ledInfo = auto ? `LED ${leds.length}개 자동 인식(같은 모양 반복 부품 · PCB 반대쪽 발광) — 틀리면 [직접 고르기]${pcbTxt}` : `도면 부품 ${leds.length}개를 광원으로 — ${x.ledInfo}${face !== s.face ? ' (받침 부품 반대쪽 면에서 발광)' : ''}${pcbTxt}`; }
    catch (e) { x.ledInfo = `발광면 인식 실패: ${e.message} — LED 노드에서 발광면을 다시 클릭하세요`; }
    x.pick = null; x.node = 'light'; x.hideLeds = false;
  });
}
function rebuildMechLight(M) {
  const st = M.light?.step, rt = getMech3d(), ids = st?.fromMech;
  if (!ids?.length || !rt || getLedMesh()?.name === st.name || !ids.every((i) => rt.parts[i])) return;
  setLedMesh(st.name, ids.map((i) => { const p = rt.parts[i], r = rt.raw.parts[i] ?? {}; return { positions: p.positions.slice(), triangles: p.triangles.slice(), faceIds: p.faceIds.slice(), faceCount: r.faceCount, volume: r.volume }; }));
}
// 도면 광원 해제 — 옮긴 부품을 다시 기구 부품으로(빛 계산·보기 복귀), 광원은 지정 전 상태로(이번 세션에 지정했으면 LED STEP 메쉬까지) — 모르면 '지정 안 함'
function mechLightClear() {
  const pv = A.prevLight; A.prevLight = null;
  if (pv?.mesh) { setLedMesh(pv.mesh.name, pv.mesh.parts); L.resetLedCaches(); if (A.ctx.canSave?.() !== false) saveLedIDB().catch(() => {}); }
  A.store.update('light', (m, x) => {
    m.parts = m.parts.map((p) => { if (p.role !== 'light') return p; const q = { ...p }; delete q.role; if (q.nameOrig != null) { q.name = q.nameOrig; delete q.nameOrig; } return q; });   // 이름도 원래대로
    if (pv) { m.light.kind = pv.light.kind; m.light.step = pv.light.step; } else { m.light.kind = 'none'; m.light.step = null; }
    x.pick = null; x.ledInfo = pv ? '도면 광원 해제 — 이전 광원으로 되돌림' : '도면 광원 해제 — 부품을 다시 기구로 계산';
  });
}
// 3D 우클릭(2026-11-02) — 누른 부품을 고르고 보기 켜기/끄기 메뉴. 면 고르기 중에는 메뉴 없음
// 고른 부품들(트리 Ctrl/Shift+클릭 · 3D Shift+클릭) → 새 그룹
function groupSelected() {
  const st = A.store, S = st.session;
  const ps = [...new Set([...(S.multi ?? []), ...(S.node?.startsWith('part:') ? [S.node] : [])])].filter((x) => x.startsWith('part:')).map((x) => +x.slice(5));
  if (!ps.length) return;
  let gid = null; st.update('meta', (m) => { const r = makeGroup(m.groups, ps); m.groups = r.groups; gid = r.id; });
  st.update('session', (_, x) => { x.multi = []; x.node = `group:${gid}`; x.sel = null; x.fold = { ...x.fold, [gid]: false, parts: false }; });
}
// 부품 삭제·되살리기(2026-12-22 사용자) — 번호는 그대로, 삭제 표시(part-remove.js). 트리·3D 우클릭 공용. Ctrl+Z 로도 되돌림
function removeOrRestore(k, ids) {
  const st = A.store, M0 = st.mspec;
  if (!ids?.length) return;
  const PN = partNames(M0.parts), names = ids.slice(0, 5).map((i) => PN[i] ?? `부품 ${i + 1}`).join(', ') + (ids.length > 5 ? ` 외 ${ids.length - 5}개` : '');
  if (k === 'remove' && !confirm(`부품 ${ids.length}개를 삭제할까요?\n${names}\n\n빛 계산·간섭·목록에서 빠집니다. 되돌리기: Ctrl+Z 또는 '부품' 우클릭 › 삭제한 부품 되살리기`)) return;
  let obsLost = 0;
  st.update('material', (m, x) => {
    const r = k === 'remove' ? removeParts(m, ids) : restoreParts(m, ids); obsLost = r.obsFaces ?? 0;
    Object.assign(m, r.M);
    if (applyPartMods(m.parts)) m.contacts = redetectContacts(m.contacts);
    if (k === 'remove') { const del = new Set(ids); x.multi = []; x.node = null; x.sel = null; x.hidden = (x.hidden ?? []).filter((i) => !del.has(i)); }
  });
  if (obsLost) st.update('observe', () => {});   // 관측면 면이 빠졌으면 라인을 다시 인식
  setStatus(k === 'remove' ? `부품 ${ids.length}개 삭제: ${names}${obsLost ? ` · 관측면에서 면 ${obsLost}개도 뺌` : ''} — Ctrl+Z 로 되돌림` : `삭제한 부품 ${ids.length}개 되살림: ${names} (관측면·그룹은 다시 지정)`);
}
function onViewContext({ obs = false, part, face, led, x, y }) {
  const st = A.store, M = st.mspec, nMech = getMech3d().parts.length;
  if (st.session.pick) {   // 고르기 중(관측면·발광면 등) = 고르기 취소 + 맞춤·시점만(예전: 아무 메뉴도 안 뜸)
    const nav = viewNavItems({ pick: true, view: A.view?.viewName?.() ?? 'iso', xray: !!xrayOn(), lines: !!linesOn() });
    showCtxMenu(document, x, y, nav, (k) => (k === 'pickEnd' ? st.update('session', (_, q) => { q.pick = null; q.focusCheck = null; }) : k === 'fitAll' ? A.view?.fitAll() : k.startsWith('view:') ? $(`#m3-views [data-view="${k.slice(5)}"]`)?.click() : k === 'xray' ? setXrayOn(!xrayOn()) : k === 'lines' ? setLinesOn(!linesOn()) : null), $('#mech3d-wrap'));
    return;
  }
  if (obs) { part = null; led = null; if (st.session.node !== 'obs') st.update('session', (_, q) => { q.multi = []; q.node = 'obs'; q.sel = null; q.ledSel = null; }); }   // 관측면 위(앞 부품에 가려도) = 관측면 메뉴
  const mech = part != null && part < nMech ? part : null, isLed = led != null || (part != null && part >= nMech);
  if (mech != null && st.session.node !== `part:${mech}` && !(st.session.multi ?? []).includes(`part:${mech}`)) st.update('session', (_, q) => { q.multi = []; q.node = `part:${mech}`; q.sel = { part: mech, face: null }; q.ledSel = null; });
  const S = st.session, sel = S.node?.startsWith('part:') ? +S.node.slice(5) : null, multi = (S.multi ?? []).filter((q) => q.startsWith('part:')).map((q) => +q.slice(5));
  const LS = ledsNow(), rows = ledRows(LS), ln = isLed ? ledOfHit({ part, led }, nMech, LS.lay) : null;
  const utIds = mech == null ? [] : multi.length > 1 && multi.includes(mech) ? multi : [mech];
  const ut = untraceItem(M, utIds);
  const items = viewCtxItems({ untrace: ut, part: mech, isLed, ledRank: rows.find((r) => r.n === ln)?.rank ?? null, selPart: sel, multi, hidden: S.hidden ?? [], hideLeds: !!S.hideLeds, hidePcb: !!S.hidePcb, hiddenLeds: S.hiddenLeds ?? [], names: partNames(M.parts), obsOn: obsOn(), obsHit: obs || mech != null && (M.observe?.faces ?? []).some((f) => f.part === mech && f.face === face) });
  items.push(...viewNavItems({ part: mech, names: partNames(M.parts), view: A.view?.viewName?.() ?? 'iso', xray: !!xrayOn(), lines: !!linesOn() }));   // 맞춤 · 시점(2026-11-30 사용자)
  if (mech != null && multi.length > 1 && multi.includes(mech)) items.unshift({ k: 'group', label: `선택한 부품 ${multi.length}개로 새 그룹` });
  showCtxMenu(document, x, y, items, (k) => (k === 'fitAll' ? A.view?.fitAll() : k.startsWith('view:') ? $(`#m3-views [data-view="${k.slice(5)}"]`)?.click() : k === 'xray' ? setXrayOn(!xrayOn()) : k === 'lines' ? setLinesOn(!linesOn()) : k === 'obsShow' ? setObsOn(!obsOn()) : k === 'remove' ? removeOrRestore('remove', items.find((x) => x.k === 'remove')?.ids) : k === 'group' ? groupSelected() : k === 'untrace' ? setUntrace(ut) : st.update('view', (m, q) => {
    const n = m.parts.length, tv = (id, only = false) => Object.assign(q, toggleVisibility(id, only, n, q.hidden, q.hideLeds));
    if (k === 'hide') tv(`part:${mech}`);
    else if (k === 'show') tv(`part:${sel}`);
    else if (k === 'only') tv(`part:${mech}`, true);
    else if (k === 'hideSel') q.hidden = [...new Set([...(q.hidden ?? []), ...multi])];
    else if (k === 'led') q.hideLeds = !q.hideLeds;
    else if (k === 'led1') Object.assign(q, toggleLed(ln, rows.map((r) => r.n), q.hiddenLeds, q.hideLeds));
    else if (k === 'all') { exitSolo(); q.hidden = []; q.hideLeds = false; q.hiddenLeds = []; q.hidePcb = false; }
  })), $('#mech3d-wrap'));
}
// ---- 3D 클릭 (main.js:393-425) — 기구 부품 수(nMech) 이상인 번호는 LED STEP 부품 ----
function onPick(s) {
  const st = A.store, M = st.mspec, S = st.session, nMech = getMech3d().parts.length, pick = S.pick;
  const say = (t) => st.update('session', (_, x) => { x.status = t; });
  if (!pick && s?.obs) { st.update('session', (_, x) => { const again = sameFacePick(x, s); x.node = again ? 'parts' : 'obs'; x.obsHit = `${s.part}.${s.face}`; x.sel = null; x.multi = []; x.ledSel = null; }); return; }   // 관측면 클릭 = 관측면 선택 · 같은 면 다시 클릭 = 해제
  if (!pick && s) {   // LED 몸체·빛 원뿔 클릭 = LED 선택(spec §4a)
    const n = ledOfHit(s, nMech, M.light.kind === 'step' ? L.stepLayout(M, S.line) : null);
    if (n != null) { st.update('session', (_, x) => { x.ledSel = n; x.node = 'leds'; x.sel = null; }); return; }
  }
  if (s && s.part == null && pick !== 'led' && pick !== 'ledx') s = null;   // 선택 모드 빈 곳 클릭(광선만) — LED 모드에서만 씀
  if ((pick === 'led' || pick === 'ledx') && s && M.light.step?.virtual) { say('배치를 편집한 상태 — [STEP 원래대로] 뒤에 지정하세요'); return; }   // 클릭 번호 = 가상 부품
  if ((pick === 'led' || pick === 'ledx') && s && s.part != null && s.part < nMech) { say('LED STEP 부품(PCB·LED)을 클릭하세요 — 기구 부품은 이 모드에서 선택되지 않음'); return; }
  if (pick === 'obs' && s && s.part < nMech) {   // 클릭 = 이 면만 · 고른 면 다시 클릭 = 해제 · Shift(Ctrl)+클릭 = 더하기/빼기
    st.update('observe', (m) => { m.observe.faces = obsFacesAfterClick(m.observe.faces, { part: s.part, face: s.face }, !!s.add); });
    return;
  }
  if (pick === 'led' && s && M.light.step) {
    const p = L.snapLedPick(M, s, nMech, true);
    if (!p) { say('가까운 LED 를 찾지 못함 — LED 가까이를 클릭하세요'); return; }
    st.update('light', (m, x) => {
      try {
        L.applyStepRecognition(m, x, m.light.step, { part: p.part, face: p.face });
        if (p.snapped) x.ledInfo += ' (가까운 LED · 윗면 발광으로 가정 — 측면 발광 LED 는 확대해서 발광면을 직접 클릭)';
        x.pick = null; x.status = '';
      } catch (e) { x.ledInfo = `LED 인식 실패: ${e.message}`; }
    });
    return;
  }
  if (pick === 'ledx' && s && M.light.step) {
    const p = L.snapLedPick(M, s, nMech, false);
    if (!p) { say('가까운 LED 를 찾지 못함 — LED 가까이를 클릭하세요'); return; }
    st.update('light', (m, x) => {
      const stp = m.light.step, i = p.part; stp.excluded ??= []; x.status = '';
      const k = stp.excluded.indexOf(i); if (k >= 0) stp.excluded.splice(k, 1); else if (stp.leds.includes(i)) stp.excluded.push(i);
    });
    return;
  }
  if (pick === 'mled' && s && s.part != null) { if (s.part >= nMech) { say('기구 도면 부품(LED)을 클릭하세요'); return; } mechLightFromPick(s); return; }
  if (pick === 'mpcb' && s && s.part != null) {   // PCB 수동 선택 — 끝내기 전까지 계속 클릭(다시 클릭 = 해제)
    const a = pcbPickPlan(M, s.part, nMech);
    if (a.err) { say(a.err); return; }
    st.update('light', (m, x) => {
      if (a.ids) m.parts = syncPcb(m.parts, a.ids); else m.light.step.pcb = a.stepPcb;
      const ns = pcbNames(m); x.status = ns.length ? `PCB: ${ns.join(', ')}` : 'PCB 없음 — LED 받침 판을 고르세요'; x.node = 'pcbs';
    });
    return;
  }
  if (pick === 'pcb' && s && s.part < nMech) { st.update('light', (m, x) => { m.light.manual.pcb = { kind: 'face', part: s.part, face: s.face }; x.pick = null; }); return; }
  if (s?.add && s.part != null && s.part < nMech) {   // Shift(Ctrl)+클릭 = 부품 여러 개 고르기(그룹 만들기·함께 숨기기) — 다시 누르면 빠짐
    st.update('session', (_, x) => {
      const id = `part:${s.part}`, set = new Set(x.multi ?? []);
      if (!set.size && x.node?.startsWith('part:')) set.add(x.node);
      if (set.has(id)) set.delete(id); else set.add(id);
      x.multi = [...set]; const last = x.multi[x.multi.length - 1] ?? null;
      x.node = last ?? 'parts'; x.sel = last ? { part: +last.slice(5), face: last === id ? s.face : null } : null; x.ledSel = null;
      x.status = x.multi.length > 1 ? `부품 ${x.multi.length}개 선택 — 속성에서 함께 변경 · 우클릭으로 그룹 만들기` : x.status;
    });
    return;
  }
  if (!pick && pcbNodeOfHit(s, nMech, M.light.kind === 'step' ? L.stepLayout(M, S.line) : null)) { st.update('session', (_, x) => { x.node = 'pcbs'; x.sel = null; x.multi = []; x.ledSel = null; }); return; }   // LED STEP 안 PCB = PCB 메뉴
  st.update('session', (_, x) => {
    const again = s && s.part < nMech && sameFacePick(x, s);   // 같은 면 다시 클릭 = 해제 · 같은 부품의 다른 면 = 그 면 선택(2026-12-24)
    x.sel = again ? null : s && s.part < nMech ? s : null; x.multi = []; x.ledSel = null;
    if (x.sel) x.node = `part:${x.sel.part}`; else if (again) x.node = 'parts';
  });   // LED STEP 부품은 소재 편집 대상이 아님
}

// 투명 소재 측정값(사용자 항목) — 브라우저 저장(uds.clear.v1), 모든 프로젝트 공용
const clearUser = () => loadClear();
function saveClearUser(list) { if (A?.ctx?.canSave && !A.ctx.canSave()) return; saveClear(list); }
// ---- 속성 편집 처리기 (main.js:348-361, 426-451) — 태그가 계산·점검 범위를 정한다 ----
function propHandlers() {
  const st = A.store, ctx = A.ctx;
  const part = (i, fn) => st.update('material', (m) => { m.parts[i] = fn(m.parts[i]); });
  const chooseMaterial = (part, id) => {
      const [k, ...rest] = id.split(':'), ref = rest.join(':'), kind = { milky: 'milky', clear: 'clear', wt: 'whiteTrans', opaque: 'opaque' }[k];
      if (!kind) return part;
      let p = userMaterialPart(part.material.kind === kind ? part : setPartMaterial(part, kind));   // 사용자가 고름(2026-12-14)
      if (kind === 'milky') {
        p = setPartMaterialParam(p, 'dbId', ref);
        const ent = ref ? ctx.materialDb()?.get(ref) : null, tbl = ctx.l2Table();
        if (isUserMilky(ent)) p = setPartMaterialParam(p, 'resin', ent.host);   // 사용자 Milky(비드 사양) — 확산 정도는 지금 값 그대로
        else if (ent && tbl) p = setPartMaterialParam(p, 'milky', Math.round(ctx.milkyFromMusR(tbl, ent.fitted.musR) * 100) / 100);   // 그 소재의 측정 확산 정도에서 시작
      } else if (kind === 'clear') p = applyClearEntry(p, CLEAR_BASE.find((e) => e.id === ref) ?? clearUser().find((e) => e.id === ref));
      return matchSurface(p, kind === 'opaque' && ref ? reflCat().find(e => e.id === ref) : null);
  };
  return {
    chooseMaterial,
    onPartsTab: mode => st.update('session', (_, x) => {
      x.partsTab = mode;
    }),
    onBulk: (ids, patch) => st.update('material', (m, x) => {
      if (patch.confirmAuto) {
        if (!ids.every(i => m.parts[i]?.matAuto)) return;
        for (const i of ids) m.parts[i] = userMaterialPart(m.parts[i]);
        x.status = `부품 ${ids.length}개의 소재를 지금 값으로 확정했습니다.`;
        return;
      }
      const plan = bulkPlan(ids.map(i => m.parts[i]), patch, chooseMaterial, reflCat());
      if (plan.error) { x.status = plan.error; return; }
      ids.forEach((i, j) => { m.parts[i] = plan.next[j]; });
      x.status = `부품 ${ids.length}개에 적용 완료` + (plan.clamped ? ` · 반사율 상한 적용 ${plan.clamped}개` : '');
    }),
    onKind: (i, k) => part(i, (p) => userMaterialPart(setPartMaterial(p, k))),   // 사용자가 고름 = 자동 Milky 표시 지움 · 불투명이면 다시 자동으로 안 바꿈(2026-12-14)
    onPartPcbR: (i, v) => { const R = clampPcbPct(v); if (R != null) part(i, (p) => setPcbR(p, R)); else st.update('session', () => {}); },
    onUntrace: (i, on) => part(i, (p) => ({ ...p, untrace: on || undefined })),   // 추적 제외 — 'material' 태그로 다시 계산·점검
    onMat: (i, key, v) => part(i, (p) => {
      if (key === 'dbId' || key === 'resin') p = matchSurface(p);
      let q = setPartMaterialParam(p, key, v);
      // DB 소재 선택: Milky 칸을 그 소재의 피팅 μs' 에 해당하는 값으로(Milky = 농도 — 이후 사용자가 조절)
      const ent = key === 'dbId' && v ? ctx.materialDb()?.get(v) : null, tbl = ctx.l2Table();
      if (isUserMilky(ent)) q = setPartMaterialParam(q, 'resin', ent.host);   // 사용자 Milky = 확산 정도는 그대로
      else if (ent && tbl) q = setPartMaterialParam(q, 'milky', Math.round(ctx.milkyFromMusR(tbl, ent.fitted.musR) * 100) / 100);
      return userMaterialPart(q);
    }),
    // 면 처리: 반사 소재(또는 특수 처리) 상한을 넘으면 상한으로 자르고 알림(spec P4 §2.3d)
    onFinish: (i, face, f) => st.update('material', (m, x) => {
      const r = partFinishEdit(m.parts[i], face, f, reflCat());
      m.parts[i] = r.part;
      if (r.clamped) x.status = r.adjustable ? `반사율은 최대 ${Math.round(r.max * 100)}% — ${Math.round(r.max * 100)}% 로 맞췄습니다` : `소재 상한(${Math.round(r.max * 100)}%) 초과 — 특수 표면처리는 기구 최적화 ④ 에서 허용`;
    }),
    // 측정값으로 반사 소재 추가(spec P4 §2.3e) — 사용자 항목 등록 후 이 부품에 적용. f = 양식 문자열(% 단위) → 오류 문구 | 없음
    onReflAdd: (i, f) => {
      const db = ctx.reflectDb?.(); if (!db) return '반사 소재 DB 없음';
      const r = entryFromForm(f); if (r.error) return r.error;
      const e = { ...r.entry, id: uniqueReflId(db, r.entry.id) };
      try { db.add(e); } catch (err) { return err.message; }
      st.update(i == null ? 'session' : 'material', (m, x) => { if (i != null) m.parts[i] = userMaterialPart(setReflMaterial(m.parts[i], e.id, reflCat())); x.status = `반사 소재 "${e.name}" 등록${i != null ? ' · 적용' : ''}(R ${pct1(e.R)}%, 상한 ${pct1(e.Rmax)}%)`; });
      return null;
    },

    // 소재 이름 고르기(소재 DB) — 종류가 바뀌면 그 종류 기본값에서 시작, 물성은 DB 항목 값
    onMatPick: (i, id) => st.update('material', (m, x) => {
      const p = chooseMaterial(m.parts[i], id);
      m.parts[i] = p; x.status = `${p.name} · 소재와 기본 표면 적용 · ${surfaceKinds(p)[p.finish.kind].label}${p.finish.R != null ? " " + pct1(p.finish.R) + "%" : ""}`;
    }),

    // 새 사용자 Milky(비드 사양, 메인 화면 양식) — 소재 DB 사용자 항목에 저장 + 이 부품에 적용. 오류 문구 | null
    onUserMilkyAdd: (i, f) => {
      const db = ctx.materialDb?.(); if (!db) return '소재 DB 가 아직 준비되지 않음';
      const r = userMilkyEntry(f, db.list()); if (r.error) return r.error;
      try { db.add(r.entry); } catch (err) { return err.message; }
      pool?.setDb(ctx.dbLists()); ctx.onMaterialDbChanged?.();
      const e = r.entry;
      st.update('material', (m, x) => { const p0 = m.parts[i].material?.kind === 'milky' ? m.parts[i] : setPartMaterial(m.parts[i], 'milky'); m.parts[i] = userMaterialPart(matchSurface(setPartMaterialParam(setPartMaterialParam(p0, 'dbId', e.id), 'resin', e.host))); x.status = `새 Milky 소재 "${e.name}" 저장 · 적용 (${beadText(e)})`; });
      return null;
    },
    // 저장 전 비드 양 미리보기 — 칸 값으로 사양을 만들어(DB 는 그대로) 이 Milky 값의 비드 무게 비율. { wt } | { error } | null(표 아직 없음)
    userMilkyWtPreview: (id, f, milky) => {
      const db = ctx.materialDb?.(), r = db ? userMilkyEntry(f, db.list(), id) : null, table = ctx.l2Table?.();
      if (!r) return null; if (r.error) return { error: r.error }; if (!table) return null;
      try { const a = beadMaterial(table, Math.min(+milky || 0, MILKY_UI_MAX), r.entry); return { wt: a.clear ? null : a.wt }; } catch { return null; }
    },
    userMilkyGet: (id) => { const e = ctx.materialDb?.()?.get(id); return isUserMilky(e) ? e : null; },
    // 사용자 Milky 사양 수정 — 같은 id 로 덮어씀 → 쓰는 부품 모두 반영(바탕 수지가 바뀌면 부품 수지도). 오류 문구 | null
    onUserMilkyEdit: (id, f) => {
      const db = ctx.materialDb?.(), old = db?.get(id); if (!isUserMilky(old)) return '사용자 Milky 소재가 아님';
      const r = userMilkyEntry(f, db.list(), id); if (r.error) return r.error;
      try { db.add(r.entry); } catch (err) { return err.message; }
      pool?.setDb(ctx.dbLists()); ctx.onMaterialDbChanged?.();
      const e = r.entry;
      st.update('material', (m, x) => {
        let k = 0;
        m.parts.forEach((p, j) => { if (p.material?.kind === 'milky' && p.material.dbId === id) { k++; if (p.material.resin !== e.host) m.parts[j] = setPartMaterialParam(p, 'resin', e.host); } });
        x.status = `Milky 소재 "${e.name}" 사양 변경 (${beadText(e)}) — 쓰는 부품 ${k}개에 반영`;
      });
      return null;
    },
    onUserMilkyDel: (id) => {
      const db = ctx.materialDb?.(), e = db?.get(id);
      if (!isUserMilky(e)) return '사용자 Milky 소재가 아님';
      if (st.mspec.parts.some((p) => p.material?.kind === 'milky' && p.material.dbId === id)) return `"${e.name}" 을 쓰는 부품이 있어 지우지 않음`;
      db.remove(id); pool?.setDb(ctx.dbLists()); ctx.onMaterialDbChanged?.();
      st.update('session', (_, x) => { x.status = `Milky 소재 "${e.name}" 지움`; });
      return null;
    },
    // 투명 소재 측정값 DB 관리(상세 탭) — edit: arg = { key, value } · delete. 쓰던 부품 소재도 맞춤. 오류 문구 | null
    onClearDb: (op, id, arg) => {
      const list = clearUser(), k = list.findIndex((e) => e.id === id);
      if (k < 0) return '없는 항목';
      let e = null;
      if (op === 'edit') { const r = editClearEntry(list[k], arg.key, arg.value); if (r.error) return r.error; e = r.entry; list[k] = e; } else if (op === 'delete') list.splice(k, 1); else return null;
      saveClearUser(list);
      st.update('material', (m, x) => { m.parts = syncClearParts(m.parts, id, e); x.status = e ? `측정 소재 "${e.name}" 수정 — 쓰는 부품에 반영` : '측정 소재 삭제 — 쓰던 부품은 바탕 수지 기본값으로'; });
      return null;
    },
    // 소재 DB 내보내기·불러오기(상세 탭 구역) — db = clear | milky, op = export | import(text)
    onDbIo: (db, op, text) => {
      try {
        if (db === 'clear') {
          if (op === 'export') { downloadText('uds-clear.json', clearExportJson(clearUser()), 'application/json'); setStatus('투명 소재 측정값을 uds-clear.json 으로 내보냄'); return; }
          const r = clearImport(parseMaterialFile(text).clear, clearUser()); saveClearUser(r.list);
          st.update('material', (m, x) => { for (const e of r.list) if (r.added.includes(e.id)) m.parts = syncClearParts(m.parts, e.id, e); x.status = `투명 소재 불러옴 ${r.added.length}건${r.rejected.length ? ` · 거부 ${r.rejected.length}건: ${r.rejected.join('; ')}` : ''}`; });
          return;
        }
        const mdb = ctx.materialDb?.(); if (!mdb) { setStatus('실측소재 DB 없음'); return; }
        if (op === 'export') { downloadText('uds-materials.json', mdb.exportJson('user'), 'application/json'); setStatus('실측 Milky 소재(사용자)를 uds-materials.json 으로 내보냄'); return; }
        const r = mdb.importJson(JSON.stringify({ entries: parseMaterialFile(text).milky }));
        pool?.setDb(ctx.dbLists()); ctx.onMaterialDbChanged?.();
        st.update('material', (_, x) => { x.status = `실측 Milky 소재 불러옴 ${r.added.length}건${r.rejected.length ? ` · 거부 ${r.rejected.length}건: ${r.rejected.join('; ')}` : ''}`; });
      } catch (e) { setStatus(`불러오기 실패: ${e.message}`); }
    },
    // 측정값으로 투명 소재 등록(같은 이름 = 덮어씀) 후 이 부품에 적용. f = 양식 문자열 → 오류 문구 | null
    onClearAdd: (i, f) => {
      const r = clearEntryFromForm(f); if (r.error) return r.error;
      saveClearUser([...clearUser().filter((e) => e.id !== r.entry.id), r.entry]);
      const e = r.entry;
      st.update('material', (m, x) => { if (i != null) m.parts[i] = userMaterialPart(matchSurface(applyClearEntry(m.parts[i], e))); else m.parts = syncClearParts(m.parts, e.id, e); x.status = `측정 소재 "${e.name}" 등록${i != null ? ' · 적용' : ''}(n ${e.n}, 투과율 ${Math.round(e.T * 1000) / 10}% @ ${e.tRef} mm)`; });
      return null;
    },
    // 반사 소재 DB 관리(목표 노드) — 바뀐 뒤 다시 그림(부품 속성·기구 최적화 ④ 후보·카드). 오류 문구 | null
    onReflDb: (op, id, arg) => {
      const db = ctx.reflectDb?.(); if (!db) { setStatus('반사 소재 DB 없음'); return '반사 소재 DB 없음'; }
      if (op === 'export') { downloadText('uds-reflect.json', db.exportJson('all'), 'application/json'); setStatus('반사 소재 DB 를 uds-reflect.json 으로 내보냄'); return null; }
      let msg = '', err = null;
      try {
        if (op === 'rename') { db.update(id, { name: arg }); msg = `이름 바꿈: ${arg}`; }
        else if (op === 'samples') {
          const e = db.get(id), { values, bad } = parsePercents(arg?.values);
          if (bad.length || !values.length) err = bad.length ? `측정 반사율은 0~100 % 숫자: ${bad.join(', ')}` : '측정 반사율 %를 입력하세요';
          else { const q = db.update(id, addSamples(e, values.map((R) => ({ R, cond: arg.cond ?? '', note: arg.note ?? '' })))); msg = `"${q.name}" 측정 ${q.samples.length}회 · R ${pct1(q.R)}% · 상한 ${pct1(q.Rmax)}%`; }
        } else if (op === 'remove') { const e = db.get(id); if (db.remove(id)) msg = `"${e?.name ?? id}" 삭제 — 이 소재를 쓰던 부품은 "없는 소재" 로 표시`; }
        else if (op === 'copy') { const c = copyAsUser(db.get(id)); c.id = uniqueReflId(db, c.id); db.add(c); msg = `사용자 사본 "${c.name}" 을 만들었습니다`; }
        else if (op === 'import') { const r = db.importJson(arg); msg = `반사 소재 불러옴 ${r.added.length}건${r.rejected.length ? ` · 거부 ${r.rejected.length}건: ${r.rejected.join('; ')}` : ''}`; }
      } catch (e) { err = `반사 소재 DB ${op === 'import' ? '불러오기' : '고침'} 실패: ${e.message}`; }
      if (err) { setStatus(err); return err; }
      st.update('session', (_, x) => { x.status = msg || x.status; });
      return null;
    },
    // 크기·위치 조절: 장면을 바꾸고 접촉면을 다시 찾는다(같은 면 쌍은 모드 유지). xf = null → 원래대로
    // 새 간섭이 생기면 간섭 직전까지만 적용(limitXform). 직접 배치 LED 는 라인을 따라 다시 놓이므로 고정 LED(STEP)만 장애물
    // 간섭 확인(limitXform)은 큰 부품에서 수 초~수십 초 — Worker 에서 하고 결과로 적용(그사이 장면이 바뀌면 버림)
    onXform: (i, want, note = '') => {
      const apply = (xf, msg) => st.update('material', (m, x) => {
        x.xfMsg = msg ? { part: i, text: msg } : null;
        if (xf) m.parts[i].xform = xf; else delete m.parts[i].xform;
        if (applyPartMods(m.parts)) m.contacts = redetectContacts(m.contacts, i);
      });
      if (!want) { apply(null, note); return; }
      const m = st.mspec, x = st.session, rt = getMech3d(), stp = m.light.kind === 'step';
      let em = []; try { em = stp ? L.currentEmitters(m, x.line) : []; } catch { em = []; }
      setStatus('간섭 확인 중…');
      geomLimit({ cur: rt.parts, raw: rt.raw.parts, led: (stp && L.ledPartsNow(m, x.line)) || NO_LED, i, oldXf: m.parts[i].xform ?? null, newXf: want, emitters: em }).then((r) => {
        if (!A || getMech3d() !== rt) return;
        if (r.error || r.stale) { apply(want, `간섭 확인을 못 함(${r.error ?? '장면이 바뀜'}) — 입력값 그대로 적용`); return; }
        const q = r.lx;
        apply(q.xf, q.limited ? `${hitName(st.mspec, q.hit, st.session.line)}과(와) 간섭 — 간섭 직전(입력의 ${Math.round(q.t * 100)}%)까지만 적용` : note);
      });
    },
    onContact: (i, mode) => st.update('contacts', (m) => { m.contacts[i] = { ...m.contacts[i], mode }; }),
    // 'mech' = 3D 도면에서 지정: 자동 선택(반복되는 LED 모양 부품) → 못 찾으면 도면 LED 의 발광면 클릭 대기(pick 'mled'). 다른 방식으로 바꾸면 도면 광원 원본을 기구로 되돌림
    onLightKind: (k) => {
      if (k === 'mech' && autoLed()) return;   // 먼저 자동 선택 — 못 찾으면 LED 발광면 클릭 대기
      if (k !== 'mech' && k !== 'click' && A.store.mspec.light.step?.fromMech) mechLightClear();
      st.update('light', (m, x) => { if (k === 'mech' || k === 'click') {   // click = 수동: 자동 선택 없이 바로 클릭 대기
 x.pick = 'mled'; x.ledInfo = '3D 도면에서 LED 하나의 발광면(빛이 나오는 면)을 클릭하세요 — 같은 모양 부품을 모두 광원으로'; } else { m.light.kind = k; x.pick = null; x.ledInfo = ''; } });   // 방식을 바꾸면 지난 안내(자동 선택 실패 등)는 지움
    },
    onMechLightClear: () => mechLightClear(),
    // [자동 선택] — 같은 모양이 반복되는 작은 부품(LED)을 찾아 광원으로(발광면 = PCB 반대쪽). 못 찾으면 LED 하나를 직접 클릭하게
    onMechAuto: () => {
      A.autoWhy = '';
      const n = autoLed();
      if (!n) st.update('light', (m, x) => { const stp = m.light.kind === 'step' && !m.light.step?.fromMech && L.ledPartsNow(m) && !m.light.step.virtual;   // 클릭 대상 = 있는 LED — LED STEP 이면 그 LED, 아니면 도면 부품
        x.pick = stp ? 'led' : 'mled'; x.node = 'light'; x.ledInfo = `자동 선택: LED 를 못 찾음${A.autoWhy ? `(${A.autoWhy})` : '(같은 모양 부품 2개 이상이 없음)'}${stp ? ' — 3D 에서' : ' — LED 가 따로 STEP 파일이면 [LED STEP 불러오기], 기구 도면에 LED 가 있으면 3D 도면에서'} LED 하나의 빛 나오는 면을 직접 클릭하세요`; });
    },
    onLedFile: (f) => importLedStep(f),
    onPick: (mode) => st.update('session', (_, x) => { x.pick = mode; }),
    onStep: (key, v) => st.update('light', (m, x) => {
      const s = m.light.step; (key[0] === 'o' ? s.offset : s.rot)['xyz'.indexOf(key[1])] = v;
      if (s.ref) { try { L.applyStepRecognition(m, x, s, s.ref); } catch (e) { s.emitters = []; x.ledInfo = `LED 인식 실패: ${e.message}`; } }
    }),
    // LED STEP 배치 편집(spec m3-cad-ui §4b): 지금 배치(제외·개별 이동 반영)를 위치 목록으로 굳힌 뒤 추가·같은 간격 | orig = STEP 원래대로
    onLedEdit: (op) => st.update('light', (m, x) => ledEdit(m, x, op)),
    onManual: (key, v) => st.update('light', (m, x) => {
      const Lm = m.light.manual;
      if (key === 'pcbKind') { Lm.pcb = v === 'depth' ? { kind: 'depth', depth: 10 } : { kind: 'face' }; if (x.pick === 'pcb') x.pick = null; }
      else if (key === 'depth') Lm.pcb.depth = v;
      else if (key === 'rows') { Lm.rows = v === 2 ? 2 : 1; if (Lm.rows === 2 && !(Lm.rowGap > 0)) Lm.rowGap = defaultRowGap(x.line); }   // 처음 2열 = 0.27·W
      else if (key === 'rowGap') { const g = x.line ? Math.floor(clampRowGap(x.line, v) * 10 + 1e-9) / 10 : Math.max(0, v); Lm.rowGap = g; if (g !== v) x.status = `열 간격 보정: ±${g}mm(관측 폭 안으로)`; }
      else Lm[key] = key === 'count' ? Math.max(1, Math.round(v)) : v;
      if (['side', 'depth', 'pcbKind'].includes(key)) Lm.positions?.forEach(q => { delete q.mount; });
      if (['count', 'pitch', 'rows', 'rowGap'].includes(key)) delete Lm.positions;   // 손으로 고치면 Solver 위치 목록은 버림
    }),
    onPcbOff: (on) => st.update('light', (m) => { setPcbOff(m, on); }),
    onPcbR: (v) => { const R = clampPcbPct(v); if (R != null) st.update('light', (m) => { m.light.pcbR = R; }); else st.update('session', () => {}); },   // 빈칸·숫자 아님 = 원래 값으로 다시 그림
    onLedSpec: (key, v) => st.update(key === 'fluxLm' ? 'target' : 'light', (m) => { m.light.spec[key] = v; syncFlux(m.light.spec); }),   // cd 단위면 배광·지향각 바뀐 만큼 광속 다시
    onLightSettings: goFlux,
    onLedBright: (v) => st.update('target', (m) => { setLedBright(m.light.spec, v); }),
    onLedUnit: (u) => st.update('target', (m) => { setLedUnit(m.light.spec, u); }),
    onGoNode: (id, tab = null) => { if (id === 'light') setLpTab('light', 'basic'); if (tab) setPartTab(tab); st.update('session', (_, x) => { x.node = id; if (id === 'leds') { x.fold = { ...x.fold, light: false }; x.pick = null; } x.multi = []; x.ledSel = null; x.sel = id.startsWith('part:') ? { part: +id.slice(5), face: null } : null; }); },   // PCB 메뉴 상세 → 그 부품 상세 탭 · LED STEP PCB → 광원(위치 보정)
    onLedSize: (a, b) => st.update('light', (m) => { m.light.spec.sizeX = a; m.light.spec.sizeY = b; }),   // [이 크기로] = 인식된 발광면 크기(한 번에 — 되돌리기 1번)   // 광속은 휘도 환산만 — 재계산 없음
    // LED 선택·속성(spec §4a)
    onLedSel: (n) => st.update('session', (_, x) => { x.ledSel = n; if (n != null) { x.node = 'leds'; x.sel = null; } }),
    onLedBeam: (a) => { const b = beamSpec(a); if (b) st.update('light', (m) => { Object.assign(m.light.spec, b); syncFlux(m.light.spec); }); },   // 120 = 램버시안, 그 밖 = 가우시안
    onLedDist: (g) => ledDist(g),
    onLedAdjust: (n, adj) => st.update('light', (m) => { setLedAdjust(m.light, n, adj); }),
    // 이 LED 삭제: 원래 STEP = 제외 토글(번호 n = step.leds 위치) · 편집한 배치 = 목록에서 뺌
    onLedExclude: (n) => st.update('light', (m, x) => {
      const stp = m.light.step;
      if (stp?.virtual) { ledEdit(m, x, 'del', n); return; }
      const p = stp?.leds?.[n]; if (p == null) return;
      stp.excluded ??= []; const k = stp.excluded.indexOf(p); if (k >= 0) stp.excluded.splice(k, 1); else stp.excluded.push(p);
    }),
    onObs: (key, v) => st.update('observe', (m) => { m.observe[key] = v; }),
    onClearObs: () => st.update('observe', (m) => { m.observe.faces = []; }),
    onObsDir: (v) => st.update('observe', (m) => { m.observe.dir = v ? (() => { const l = Math.hypot(...v); return v.map((x) => x / l); })() : null; }),
    onRetryLine: () => { A.lineKey = ''; refreshLine(); },
    onTarget: (key, v) => st.update('target', (m) => { m.observe[key] = v; }),
    onLumOn: (on) => st.update('target', (m) => setLumOn(m, on)),   // [밝기도 확인] — 휘도·효율 보이기
    onLedBright: (v) => st.update('target', (m) => { setLedBright(m.light.spec, v); }),
    onLedUnit: (u) => st.update('target', (m) => { setLedUnit(m.light.spec, u); }),
    onCheckParam: (key, v) => st.update('target', (m) => { m.checks[key] = v; }),
    // 반사 소재표 — id = null → 기본값으로(저장 삭제). 계산에는 영향 없음(기구 최적화 ④ 후보·부품 편집기 상한만)
    // 반사 소재 DB 칸 고침(spec P4 §2.3e) — 사용자 항목은 그대로, 공용 항목은 사용자 사본 "… (수정)" 을 만들어 고침. 부품 반사율은 그대로(다음 편집부터 새 상한)
    onCatalog: (id, key, v) => st.update('session', (_, x) => {
      const db = A.ctx.reflectDb?.(), e = db?.get(id);
      if (!e) { x.status = '반사 소재 DB 없음'; return; }
      try {
        if (e.origin === 'user') db.update(id, reflectPatch(e, key, v));
        else { const c = copyAsUser(e); db.add({ ...c, ...reflectPatch(c, key, v) }); x.status = `공용 소재는 고칠 수 없어 사용자 사본 "${c.name}" 을 만들었습니다`; }
      } catch (err) { x.status = `반사 소재 고침 실패: ${err.message}`; }
    }),
  };
}
const pct1 = (v) => Math.round(v * 1000) / 10;
// 사용자 파일 저장(Blob 링크) — l2-advanced.js download 와 같은 방식
function downloadText(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
// CAD 변경표 창(파일 메뉴, 2026-12-14 기구설계자 검토 3-1) — 원래 도면 대비 바뀐 값. 원본 CAD 에 옮겨 반영하도록 TXT 저장
function cadChangeNow() {
  const M = A.store.mspec, rt = getMech3d();
  const size0 = M.parts.map((_, i) => { const P = rt?.raw?.parts[i]?.positions; if (!P) return null; const b = bounds(P); return [0, 1, 2].map((k) => b[k + 3] - b[k]); });
  let led = null; try { led = ledChangeNow(); } catch { led = null; }
  const ranks = new Map(ledRows(ledsNow()).map((r) => [r.n, r.rank]));
  const stepOffset = M.light.kind === 'step' ? M.light.step?.offset : null;
  return cadChangeRows({ ranks, stepOffset, parts: M.parts.map((p, i) => ({ ...p, name: partName(M.parts, i) })), size0, led });
}
const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function openCadChange() {
  if (!A) return;
  document.querySelector('.m3-cadchg')?.remove();
  const rows = cadChangeNow(), name = stepBase(A.store.mspec.name, 'design');
  const dlg = document.createElement('div');
  dlg.className = 'zoom-modal m3-fitdlg m3-cadchg';
  dlg.innerHTML = `<div class="zoom-modal-inner" role="dialog" aria-modal="true" aria-label="CAD 변경표">
    <div class="zoom-modal-hd"><span>CAD 변경표 <span class="mut" title="소재 = 처음 지정한 값 대비 · 형상 변경은 STEP 내보내기로 확인">원래 도면 대비 — 원본 CAD 에 옮겨 반영</span></span><span><button data-cc-txt${rows.length ? '' : ' disabled'} title="탭 구분 TXT — 엑셀: 데이터 › 텍스트/CSV · UTF-8 · 탭">TXT 저장</button> <button data-cc-close>✕ 닫기</button></span></div>
    <div class="m3-fitdlg-body">${rows.length ? `${rows.some((row) => row.item === '발광점 XYZ (mm)') ? '<div class="mut">현재 LED 번호 기준 · 원래 위치는 근접 매칭 추정 · STEP 전체 이동은 별도 표시</div>' : ''}<table class="m3-cctab"><thead><tr><th>부품</th><th>항목</th><th>원래</th><th>지금</th><th>변경량</th></tr></thead><tbody>${rows.map((r) => `<tr>${[r.part, r.item, r.orig, r.cur, r.delta].map((v) => `<td>${escH(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<div class="mut">원래 도면 대비 바뀐 것이 없습니다.</div>'}</div></div>`;
  document.body.appendChild(dlg);
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  const close = () => { dlg.remove(); document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey);
  dlg.querySelector('[data-cc-close]').onclick = close;
  dlg.querySelector('[data-cc-txt]').onclick = () => { downloadText(`${name}-CAD변경표.txt`, cadChangeTxt(rows, name), 'text/plain;charset=utf-8'); setStatus(`CAD 변경표 ${rows.length}줄을 TXT 로 저장`); };
}
// 확산 모델 (Mie) 창(설정 메뉴 맨 아래) — 보기 전용. 부품 두께 = 메시 외곽 크기의 최솟값(부품 속성 요약과 같은 근사)
function diffusionCtx() {
  const db = A.ctx.materialDb?.(), parts = A.store.mspec.parts;
  return { table: A.ctx.l2Table?.(), dbList: db?.list() ?? [], parts, dbGet: (id) => db?.get(id) ?? null,
    thickOf: (i) => { const s = partMeshInfo(i)?.size; return s ? Math.min(...s) : null; }, trustRows, trustLabel };
}
export function openDiffusionModel() { if (A) openDiffusionModelDlg(diffusionCtx()); }
// 소재 DB 관리 창(관리자 모드) — 확산(실측 Milky: BSDF·투과율·Haze 측정 → 피팅 → 저장) · 투명(측정 굴절률·투과율) · 반사(측정 반사율).
// 여기서 넣은 항목은 부품의 소재 고르기 목록에 이름으로 나타남. 각 탭: 측정 txt · 파장 가중 · 편집 · 내보내기/불러오기
const MDB_TABS = [['milky', '확산 (Milky · BSDF)'], ['clear', '투명 (굴절률·투과율)'], ['refl', '반사 (반사율)']];
export function openMaterialDb(tab = 'milky') {
  if (!A) return;
  if (!isAdmin()) { setStatus('소재 DB 관리는 관리자 모드에서 — 설정 > 관리자 모드'); return; }
  const ctx = A.ctx, h = propHandlers();
  document.querySelector('.m3-matdb')?.remove();
  const dlg = document.createElement('div');
  dlg.className = 'zoom-modal m3-fitdlg m3-matdb';
  dlg.innerHTML = `<div class="zoom-modal-inner" role="dialog" aria-modal="true" aria-label="소재 DB 관리">
    <div class="zoom-modal-hd"><span>소재 DB 관리 <span class="mut">관리자 · 여기서 넣은 소재는 부품의 소재 목록에 이름으로 나타남</span></span><button data-md-close>✕ 닫기</button></div>
    <div class="m3-tabs" role="tablist">${MDB_TABS.map(([k, t]) => `<button type="button" role="tab" data-md-tab="${k}">${t}</button>`).join('')}</div>
    <div class="m3-fitdlg-body" data-md-body></div></div>`;
  document.body.appendChild(dlg);
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  const close = () => { dlg.remove(); document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey);
  dlg.querySelector('[data-md-close]').onclick = close;
  const body = dlg.querySelector('[data-md-body]'), used = (f) => A.store.mspec.parts.reduce((o, p) => { const id = f(p); if (id) o[id] = (o[id] ?? 0) + 1; return o; }, {});
  const draw = () => {
    dlg.querySelectorAll('[data-md-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mdTab === tab)));
    if (tab === 'milky') {
      const db = ctx.materialDb?.(), table = ctx.l2Table?.();
      if (!db || !table) { body.innerHTML = '<div class="mut">실측소재 DB·L2 응답표가 아직 준비되지 않았습니다</div>'; return; }
      body.innerHTML = '<div class="mut">측정값(파장별·각도별 BSDF txt, 투과율·반사율·Haze)을 넣고 [피팅] → [DB 저장]. 저장한 소재는 부품 소재 목록의 "확산 (Milky)" 묶음에 나타남.</div><div data-fit-adv></div>';
      const host = body.querySelector('[data-fit-adv]');
      const actx = { table, db, viewNote: '측정 → 피팅 → 저장',
        onDbChanged: () => {
          pool?.setDb(ctx.dbLists()); ctx.onMaterialDbChanged?.();
          const gone = A.store.mspec.parts.some((p) => p.material?.dbId && !db.get(p.material.dbId));   // 지워진 소재를 쓰던 부품은 일반 Milky 로
          A.store.update(gone ? 'material' : 'session', (m, x) => { for (const p of m.parts) if (p.material?.dbId && !db.get(p.material.dbId)) p.material = { ...p.material, dbId: '' }; x.status = '실측 Milky 소재 DB 바뀜'; });
          renderAdvanced(host, actx, null);
        } };
      renderAdvanced(host, actx, null);
      return;
    }
    if (tab === 'clear') {
      const list = clearUser(), f = dbFormState(body, 'clear');
      body.innerHTML = `<div class="m3-links"><button type="button" class="m3-link" data-m3-clearadd aria-expanded="${f.addOpen ? 'true' : 'false'}">＋ 측정값으로 새 소재</button> <span class="mut">기본 소재(PC·PMMA 등 일반값)는 목록에 늘 있음</span></div>${f.addOpen ? clearAddFormHtml(f.msg) : ''}
        <div class="m3-sub">측정 소재 ${list.length}개</div>${clearDbHtml(list, used((p) => p.material?.matId))}`;
      wireMaterialDb(body, h, draw, list);
      return;
    }
    const f = dbFormState(body, 'refl');
    body.innerHTML = `<div class="m3-links"><button type="button" class="m3-link" data-m3-refladd aria-expanded="${f.addOpen ? 'true' : 'false'}">＋ 측정값으로 새 소재</button> <span class="mut">기본 소재 값을 고치려면 표에서 [복사] 후 [＋측정]</span></div>${f.addOpen ? reflAddFormHtml(f.msg) : ''}<div data-md-refl></div>`;
    renderReflDb(body.querySelector('[data-md-refl]'), reflCat(), h, draw);
    wireMaterialDb(body, h, draw);
  };
  dlg.querySelectorAll('[data-md-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.mdTab; draw(); }; });
  draw();
}
// LED STEP 불러오기 (main.js:452-469)
function importLedStep(file) {
  const st = A.store, say = (t, loading) => { if (A?.store === st) st.update('session', (_, x) => { x.ledInfo = t; if (loading != null) x.ledLoading = loading; }); };
  say(`${file.name} 읽는 중…`, true);   // ledLoading = 읽는 동안 'LED 0개'·'광원을 지정하세요' 대신 불러오는 중(2026-11-30)
  keepStepSource('led', file).catch(() => {});   // 통합 프로젝트 파일(.uds)에 넣을 원본
  file.text().then((text) => {
    const w = new Worker(new URL('../../engine/mech3d/mech3d-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (m) => {
      if (m.data.key) { say(`${LOAD_LABEL[m.data.key] ?? ''}${m.data.text ? ` — ${m.data.text}` : ''}`); return; }   // 진행 알림 — 결과가 아님
      w.terminate();
      if (m.data.error) { say(`불러오기 실패: ${m.data.error}`, false); return; }
      if (A?.store !== st) return;
      st.update('session', (_, x) => { x.ledLoading = false; });
      setLedMesh(file.name, m.data.parts); if (A?.ctx.canSave?.() !== false) saveLedIDB().catch(() => {}); L.resetLedCaches();
      st.update('light', (M, x) => {
        // 같은 이름의 LED STEP 을 다시 불러옴(저장소 비워짐 등) — 저장된 기준 LED·위치 보정·제외·가상 배치로 재인식
        const old = M.light.step;
        M.light.kind = 'step';   // 첫 화면 [LED STEP 불러오기] 로 바로 불러와도 방식이 LED STEP 으로(2026-11-07)
        if (old?.ref && old.name === file.name) {
          M.light.step = { ...old, leds: [], pcb: -1, emitters: [] };
          try { L.applyStepRecognition(M, x, M.light.step, old.ref); x.ledInfo = `저장된 LED 지정 복원 — ${x.ledInfo}`; x.pick = null; x.node = 'light'; return; }
          catch (e) { x.status = `저장된 LED 지정으로 인식 실패(${e.message}) — 새로 지정하세요`; }
        }
        M.light.step = { name: file.name, offset: [0, 0, 0], rot: [0, 0, 0], ref: null, leds: [], excluded: [], pcb: -1, emitters: [] };
        x.ledInfo = `부품 ${m.data.parts.length}개 — LED 하나의 발광면을 클릭하세요`; x.pick = 'led'; x.node = 'light';   // 발광면·제외 클릭 버튼은 광원 노드에
      });
      if (!st.mspec.light.step?.emitters?.length) autoStepLight();   // 새 파일 — 자동으로 찾고, 못 찾으면 위의 클릭 안내 그대로
    };
    w.onerror = (e) => { w.terminate(); say(`불러오기 실패: ${e.message ?? e}`, false); };
    w.postMessage({ text });
  }).catch((e) => say(`불러오기 실패: ${e.message}`, false));
}
// 명령 막대
const flash = (n) => { if (!n) return; n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); n.classList.remove('m3-flash'); void n.offsetWidth; n.classList.add('m3-flash'); };
function cmdHandlers() {
  return {
    onImport: (f) => A.ctx.onImportMech3d(f),
    // ① LED 지정: 광원이 아직 없거나 발광 방향 미지정이면 먼저 자동 선택(같은 부품 2개 이상 · PCB 위 · PCB 반대쪽 발광) — 못 찾으면 기존 흐름
    onLed: () => { setLpTab('light', 'basic'); const L0 = A.store.mspec.light; if ((L0.kind === 'none' || (L0.kind === 'step' && !L0.step?.emitters?.length)) && autoLed()) return; A.store.update('session', (m, x) => { const stp = m.light.kind === 'step' && m.light.step; x.node = 'light'; x.pick = stp && !stp.virtual ? (x.pick === 'led' ? null : 'led') : null; }); },
    onObs: () => A.store.update('session', (m, x) => Object.assign(x, obsCmd(x, m.observe.faces?.length ?? 0))),   // 이미 지정 = 메뉴만(면 바꾸기는 메뉴의 단추)
    onTarget: () => { setLpTab('obs', 'basic'); A.store.update('session', (_, x) => { x.node = 'obs'; x.sel = null; x.ledSel = null; x.pick = null; });
      setTimeout(() => { const q = $('[data-lp-tgt="targetLen"]'); q?.scrollIntoView?.({ block: 'center' }); q?.focus(); q?.select?.(); }, 0); },   // 목표 = 관측면 기본 탭의 ③ 칸
    onSection: () => A.store.update('view', (_, x) => {
      if (x.section) { x.section = null; return; }
      const b = A.solo?.box ?? bounds(getMech3d().combined.positions);
      x.section = { axis: 'x', pos: (b[0] + b[3]) / 2, box: b };
    }),
    onFit: () => A.view?.fitAll(),   // 맞춤 = 보이는 부품 전체를 창에 꽉 차게(보는 방향은 그대로)
    onToggleCalc: () => {   // '⏸ 계산 중'(대기·장면 준비 포함) → 일시정지, 일시정지 → 재개, 그 밖(완료·오류·대기) → 다시 계산
      // 기구 최적화 중: 계산이 끝났거나 대기였으면(미룬 계산 없음) = 다시 계산 요청, 아니면 일시정지 여부를 뒤집음
      if (A.ad?.running) { const st = A.ad; st.userPaused = st.deferred ? !st.userPaused : false; st.deferred = true; setStatus(st.userPaused ? '기구 최적화가 끝나도 계산은 멈춰 둠' : '기구 최적화가 끝나면 계산 재개'); return; }
      const s = A.prog.snapshot().state;
      if (s === 'running' || s === 'pending' || s === 'starting') A.prog.pause(); else if (s === 'paused') A.prog.resume(); else restartCalc();
    },
    onAuto: () => adSetOpen(!adState().open),
    // 흐름 4·5단계 단추 — 해당 칸을 보여 주고 잠깐 강조(모니터가 열려 있으면 그 안에서)
    onSim: () => A.results.toggleBig(),
    onMaterials: (tab) => A.store.update('session', (_, x) => { x.node = 'parts'; x.partsTab = tab === 'auto' ? 'auto' : 'unset'; x.sel = null; x.multi = []; x.ledSel = null; x.pick = null; }),   // ④ 칸 주황 '소재 N' = 부품 소재 목록(2026-12-21 사용자)
    onOpt: () => { if (!monitor) return; if (monitor.isOpen()) monitor.close(); else { monitor.open(); monitor.expand(); } },   // ⑤ 단추 = 내용이 보이게(지난번 접어 둔 상태로 열지 않음)   // ⑤ 기구 최적화 창 열고 닫기(기본 화면에는 최적화 칸 없음)
    adFlow: () => ({ running: !!A?.ad?.running, frac: A?.ad?.running?.frac, result: !!A?.ad?.result, applied: !!A?.ad?.undo }),   // undo 가 있으면 적용한 상태(되돌리면 없어짐)
  };
}

// ---- LED 선택·속성(spec §4a) ----
// LED STEP 배치 편집(store.update 안에서) — op: add | align | del(n) | orig. 개별 이동(ledAdjust)은 위치 목록에 녹이고 지움
function ledEdit(m, x, op, n = null) {
  const stp = m.light.kind === 'step' ? m.light.step : null;
  if (!stp) return;
  x.hiddenLeds = [];   // 번호가 바뀜
  if (op === 'orig') { stp.virtual = null; m.light.ledAdjust = null; x.ledSel = null; x.status = 'LED 를 STEP 원래 배치로 되돌림'; return; }
  const line = x.line, lay = line ? L.stepLayout(m, line) : null;
  if (!lay || lay.err) { x.status = `LED 배치를 편집할 수 없음: ${lay?.err ?? '관측면(라인)을 먼저 지정하세요'}`; return; }
  let P;
  try { P = positionsFromLayout(lay, stp, line, op === 'del' ? n : null); } catch (e) { x.status = e.message; return; }
  if (op === 'add') { const r = addPosition(P, line); P = r.positions; x.ledSel = r.index; x.node = 'leds'; x.sel = null; x.status = `LED 추가 — ${P.length}개(가장 넓은 빈자리)`; }
  else if (op === 'align') { P = alignPositions(P, line); x.status = `같은 간격으로 정렬 — ${P.length}개`; }
  else if (op === 'del') { if (!P.length) { x.status = '마지막 LED 는 삭제할 수 없음'; return; } x.ledSel = null; x.status = `LED 삭제 — ${P.length}개 남음`; }
  if ((x.pick === 'led' || x.pick === 'ledx')) x.pick = null;   // 편집한 배치에서는 발광면·제외 클릭 안 씀
  stp.virtual = { positions: P }; m.light.ledAdjust = null;
}
// 현재 배치의 LED 목록 — 번호 n: LED STEP(원래·가상) = lay.leds 위치(제외 LED 포함), 직접 배치 = 발광점 순서
// → { lay, em(계산 발광점), list:[{ n, part(배치 부품 번호|null), e(발광점|null), excluded }] }
function ledsNow(M = A.store.mspec, line = A.store.session.line) {
  let em = []; try { em = L.currentEmitters(M, line); } catch { em = []; }
  const lay = M.light.kind === 'step' ? L.stepLayout(M, line) : null;
  if (!lay) return { lay: null, em, list: em.map((e, n) => ({ n, part: null, e, excluded: false })) };
  const ex = new Set(lay.excluded ?? []), byN = new Map(em.map((e) => [e.led, e]));
  return { lay, em, list: lay.leds.map((p, n) => ({ n, part: p, e: byN.get(n) ?? null, excluded: ex.has(p) })) };
}
// 발광점별 커버(관측면 부품)까지 관측 방향 d 거리(못 찾음 = NaN) — (발광점 배열, 기구, 라인, 관측 부품) 별 캐시
function ledGaps(em, M = A.store.mspec) {
  const S = A.store.session, rt = getMech3d();
  if (!S.line || !rt || !em.length) return em.map(() => NaN);
  const op = [...new Set(M.observe.faces.map((f) => f.part))], k = op.join();
  const c = A.gapC;
  if (c && c.em === em && c.rt === rt && c.line === S.line && c.k === k) return c.gaps;
  const d = S.line.frame.d, gaps = em.map((e) => { let g = Infinity; for (const i of op) g = Math.min(g, rayT(rt.parts[i], e.pos, d)); return Number.isFinite(g) ? g : NaN; });
  A.gapC = { em, rt, line: S.line, k, gaps };
  return gaps;
}
const minFinite = (a) => a.reduce((m, v) => (Number.isFinite(v) && !(v >= m) ? v : m), NaN);
// LED 속성 창 정보 — { n, total, s(라인 위치), gap(최소 커버 거리), adj, excluded, clash:[문구] }
// LED 의 라인 위치(mm) — 발광점이 없으면(빛 끈 LED) 몸체 중심으로
function ledLineS(LS, it) {
  const line = A.store.session.line;
  let pos = it.e?.pos ?? null;
  if (!pos && it.part != null && LS.lay?.parts[it.part]) { const b = bounds(LS.lay.parts[it.part].positions); pos = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2); }
  return Number.isFinite(it.e?.s) ? it.e.s : pos && line ? line.toSW(...line.to2D(pos))[0] : NaN;
}
// LED 목록 = 라인 위치 순(도면에 저장된 순서는 뒤섞여 있음) — rank = 화면에 보이는 번호(1부터), n = 내부 번호
function ledRows(LS) {
  const chg = ledChangeNow();   // 원설계 대비 — 트리·목록에 표시
  const rows = LS.list.map((it) => { const c = chg?.byN.get(it.n) ?? null; return { n: it.n, s: ledLineS(LS, it), excluded: it.excluded, chg: c, delta: ledDeltaText(c), dxyz: ledDeltaXYZ(c) }; }).sort((a, b) => (Number.isFinite(a.s) ? a.s : Infinity) - (Number.isFinite(b.s) ? b.s : Infinity) || a.n - b.n);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
function ledUi(LS, n) {
  const M = A.store.mspec, it = LS.list[n];
  if (!it) return null;
  const s = ledLineS(LS, it);
  const nm = (p) => partName(M.parts, p);
  const say = { inside: (p) => `발광점이 ${nm(p)} 안에 있음 — 간섭`, overlap: (p) => `LED 몸체가 ${nm(p)}과(와) 겹침 — 간섭`, 'body-inside': (p) => `LED 몸체가 ${nm(p)} 안에 있음 — 간섭` };
  const clash = [...new Set(ledClashItems(A.checks.interference?.items, n, LS.em, LS.lay).filter((x) => say[x.kind]).map((x) => say[x.kind](x.part)))];
  return { n, rank: ledRows(LS).find((r) => r.n === n)?.rank ?? n + 1, total: LS.list.length, s, gap: minFinite(ledGaps(LS.em)), adj: validAdjust(M.light)?.[n] ?? { ds: 0, dz: 0 }, excluded: it.excluded, clash };
}
// 커버까지 거리(공통) → 모든 LED 를 관측 방향으로 같은 양 이동(기구 최적화 ⑤ 와 같은 applyDz: STEP offset·발광점 / 직접 배치 깊이)
function ledDist(g) {
  const st = A.store, M = st.mspec, S = st.session;
  if (!S.line) return;
  if (M.light.kind === 'manual' && M.light.manual.pcb?.kind !== 'depth') return;
  const gap = minFinite(ledGaps(ledsNow().em));
  if (!Number.isFinite(gap)) { setStatus('LED 앞쪽에서 커버(관측면 부품)를 찾지 못함'); return; }
  let dz = gap - g, note = '';
  if (M.light.kind === 'manual') { const dp = M.light.manual.pcb.depth; if (dp - dz < 0.1) { dz = dp - 0.1; note = ' — 관측면 아래 깊이 0.1 mm 까지만'; } }
  if (Math.abs(dz) < 1e-6) return;
  st.update('light', (m, x) => {
    if (m.light.kind === 'manual' && m.light.manual.pcb?.kind === 'depth') {
      m.light.originManual ??= adClone(m.light.manual);
      m.light.originManual.pcb ??= adClone(m.light.manual.pcb);
    }
    applyDz(m, dz, S.line.frame.d); x.status = `모든 LED 를 커버 쪽으로 ${dz > 0 ? '+' : ''}${dz.toFixed(2)} mm 옮김${note}`; });
}

// ---- 그리기 ----
function lineInfo() {
  const S = A.store.session, M = A.store.mspec, l = S.line;
  if (l) return `라인: ${{ line: '직선', circle: '원', path: '곡선' }[l.kind]}${l.closed ? '(닫힘)' : ''} · 길이 ${l.length.toFixed(1)}mm · 폭 ${l.width.toFixed(1)}mm${l.data?.pieces ? ` · 떨어진 면 ${l.data.pieces}조각(틈은 판정에서 뺌)` : ''}${l.branched ? ' · ⚠ 갈래 있음(가장 긴 경로 사용)' : ''}${M.observe.faces.some((f) => isUntraced(M.parts[f.part])) ? ' · 관측 부품이 광선 추적 제외 — 그 자리의 가상 평면에서 잼' : ''}`;
  return M.observe.faces.length && !S.lineErr ? '라인 인식 중…' : '';
}
// 자동 격자 값(표시용 — tally.js 규칙과 같음. w 칸은 최대 국소 폭 대신 라인 폭으로 근사) (main.js:376)
function autoGrid() { const l = A.store.session.line, O = A.store.mspec.observe; return l ? { ...autoCells(l.length, l.width, O.quality), cellW: autoWidthCell(l, O), edge: edgeOf(l, O), judge: judgeSize(l, edgeOf(l, O)), winS: Math.max(5, l.length / 10) } : null; }   // 폭 칸 = 실제 쓰는 값(좁은 면은 띠 ÷ 4)
// 소재 확인 창 — 'ok'(이 소재가 맞음) | 'change'(소재 바꾸기) | null(닫음)
function askMaterial(name, value) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'ex-pick mat-ask'; d.setAttribute('aria-label', '소재 확인');
    d.innerHTML = '<h3>소재 확인</h3><p></p><p class="mut">소재와 표면 사양이 다르면 균일도와 휘도도 달라집니다.</p><div class="mat-ask-b"><button type="button" data-v="change">소재 바꾸기</button><button type="button" class="primary" data-v="ok">이 소재가 맞음</button></div>';
    d.querySelector('p').textContent = `「${name}」의 소재가 정해지지 않아 가정값(${value})으로 계산했습니다.`;
    let v = null;
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { v = b.dataset.v; d.close(); } });
    d.addEventListener('close', () => { d.remove(); resolve(v); });
    document.body.appendChild(d); d.showModal(); d.querySelector('[data-v="ok"]').focus();
  });
}
function renderMaterialReview(store) {
  const box = $('#m3-material-review');
  const parts = store.mspec.parts;
  const pending = parts.flatMap((part, i) => part.matAuto ? [i] : []);
  box.hidden = pending.length === 0;
  if (box.hidden) return;

  const select = box.querySelector('select');
  const current = Number(select.value), catalog = reflCat();
  const options = pending.map((i) => new Option(
    `소재 확인 필요 ${pending.length}개 · ${partName(parts, i)} · 가정값 ${assumedMaterialText(parts[i], catalog)}`, String(i)));
  select.replaceChildren(...options);
  if (pending.includes(current)) select.value = String(current);
  box.querySelector('button').onclick = async () => {
    const i = Number(select.value);
    if (!store.mspec.parts[i]?.matAuto) return;
    setPartTab('basic');
    store.update('session', (_, session) => {
      session.node = `part:${i}`;
      session.sel = { part: i, face: null };
      session.multi = [];
      session.pick = null;
      session.ledSel = null;
      session.status = '가정한 소재가 맞는지 확인하세요.';
    });
    const item = store.mspec.parts[i], surface = item.finish;
    const finish = surfaceKinds(item)[surface.kind]?.label ?? surface.kind;
    const value = assumedMaterialText(item, reflCat()) + ' · ' + finish + (surface.R == null ? '' : ' ' + pct1(surface.R) + '%');
    const pick = await askMaterial(partName(parts, i), value);
    if (A?.store !== store || store.mspec.parts[i] !== item) return;
    if (pick === 'ok') store.update('material', (m, x) => { m.parts[i] = userMaterialPart(m.parts[i]); x.status = `${partName(m.parts, i)} 소재를 확정했습니다.`; });
    else if (pick === 'change') {
      store.update('session', (_, x) => { x.status = '왼쪽 부품 속성의 [소재] 에서 실제 쓸 소재를 고르세요.'; });
      const pick0 = document.querySelector('#m3-props select[data-m3-pick]'); pick0?.scrollIntoView({ block: 'center' }); pick0?.focus();
    }
  };
}

function renderAll(tag = 'all', viewReady = false) {
  const st = A.store, M = st.mspec, S = st.session;
  document.documentElement.dataset.lum = M.observe.targetLumOn ? 'on' : 'off';   // 휘도·효율 표시(styles.css .lum-only · .lum-off)
  const LS = ledsNow();
  if (A.ledTotal > 0 && LS.list.length > 0 && A.ledTotal !== LS.list.length && S.hiddenLeds?.length) S.hiddenLeds = [];   // 개수가 바뀌면(최적화 적용 등) 번호가 달라짐. 라인·LED 를 읽는 중(0개)은 판단 안 함 — 저장된 숨김이 새로고침 때 지워지지 않게
  if (LS.list.length > 0) A.ledTotal = LS.list.length;
  if (S.ledSel != null && !(S.ledSel < LS.list.length)) S.ledSel = null;   // 배치가 바뀌어 번호가 없어짐
  if (!viewReady) renderView();
  const lay = M.light.kind === 'step' ? L.stepLayout(M, S.line) : undefined;   // LED STEP 실제 배치(가상 실패 표시용)
  renderMaterialReview(st);
  S.ledChange = ledChangeNow();   // 트리 LED 노드 표시용
  renderFeatureTree($('#m3-tree'), M, S, {
    onNode: (id, o = {}) => st.update('session', (_, x) => {
      if (id.startsWith('led:')) { x.multi = []; x.node = 'leds'; x.sel = null; x.ledSel = +id.slice(4); return; }   // LED 한 개 = 3D 표시 + 속성 창 옮기기
      if (id === 'parts') x.partsTab = null;
      if (o.range && id.startsWith('part:')) {   // Shift+클릭 = 지금 고른 부품부터 여기까지 범위(화면 순서)
        const from = x.node?.startsWith('part:') ? x.node : id;
        x.multi = rangeSelect(o.order ?? [], from, id); x.node = id; x.sel = { part: +id.slice(5), face: null }; return;
      }
      if (o.multi && id.startsWith('part:')) {   // Ctrl+클릭 = 하나씩 더하기·빼기(지금 선택한 부품도 포함)
        const set = new Set(x.multi ?? []); if (!set.size && x.node?.startsWith('part:')) set.add(x.node);
        if (set.has(id)) set.delete(id); else set.add(id);
        x.multi = [...set];
        x.node = x.multi.at(-1) ?? 'parts';
        x.sel = x.multi.length ? { part: +x.node.slice(5), face: null } : null;
        return;
      }
      x.multi = []; x.node = id; x.sel = id.startsWith('part:') ? { part: +id.slice(5), face: null } : null; if (id !== 'leds') x.ledSel = null;
      if (x.pick === 'mpcb' && id !== 'pcbs') x.pick = null;   // PCB 메뉴를 벗어나면 수동 선택 끝(버튼이 안 보이는데 클릭이 PCB 를 바꾸지 않게)
    }),
    onEye: (id, only) => st.update('view', (m, x) => Object.assign(x, id === 'pcbs' ? togglePcb(m, x) : id.startsWith('led:') ? toggleLed(+id.slice(4), ledsNow().list.map((it) => it.n), x.hiddenLeds, x.hideLeds, only) : toggleVisibility(id, only, m.parts.length, x.hidden, x.hideLeds, id.startsWith('group:') ? groupMembers(m, id.slice(6)) : []))),
    onFold: (id) => st.update('session', (_, x) => { const k = id === 'parts' || id === 'leds' || id === 'light' ? id : id.slice(6), def = k === '_light' || (k === 'light' && !(x.node === 'leds' || x.node?.startsWith?.('led:'))) || (k === 'leds' && ledFoldDefault(A.ledTotal)); x.fold = { ...x.fold, [k]: !(x.fold?.[k] ?? def) }; }),   // 접기·펼치기(세션)
    // 우클릭: 고른 것에 없으면 그것만 고름(고른 것 위에서 우클릭하면 여러 개 그대로)
    onCtxSelect: (id) => st.update('session', (_, x) => {
      if (id.startsWith('led:')) { x.multi = []; x.node = 'leds'; x.sel = null; x.ledSel = +id.slice(4); return; }
      if (id === x.node || (x.multi ?? []).includes(id)) return;
      x.multi = []; x.node = id; x.sel = id.startsWith('part:') ? { part: +id.slice(5), face: null } : null;
    }),
    obsOn: () => obsOn(),
    onTreeAct: (k) => {   // 우클릭 메뉴: 새 그룹(선택한 부품들) · 그룹에서 빼기 · 그룹 해제 · 광원 지정
      if (k === 'select-same') {
        st.update('session', (m, x) => {
          const ids = matchingParts(m, x, 'same');
          if (!ids.length) return;
          x.multi = ids; x.node = ids[0]; x.sel = { part: +ids[0].slice(5), face: null };
        });
        return;
      }
      if (k === 'obsShow') { setObsOn(!obsOn()); return; }
      // 부품 삭제·되살리기(2026-12-22 사용자) — 트리 우클릭
      if (k === 'remove' || k === 'restore') { const it = treeCtxItemsP(st.mspec, st.session, k === 'remove' ? st.session.node ?? '' : 'parts').find((x) => x.k === k); removeOrRestore(k, it?.ids); return; }
      if (k === 'partsHide') { st.update('view', (m, x) => { Object.assign(x, hideAllParts(m)); }); return; }   // 부품 묶음 우클릭: 모두 숨기기
      if (k === 'ledAuto') { propHandlers().onMechAuto(); return; }
      if (k === 'ledClick') { propHandlers().onLightKind('click'); return; }
      if (k === 'pcbOff') { st.update('light', (m) => { setPcbOff(m, !pcbAllOff(m)); }); return; }
      if (k === 'pcbClick') { st.update('session', (_, x) => { x.node = 'pcbs'; x.pick = 'mpcb'; }); return; }
      if (k === 'ledFace' || k === 'ledOut') { st.update('session', (_, x) => { x.node = 'light'; x.pick = k === 'ledFace' ? 'led' : 'ledx'; }); return; }
      if (k === 'ledClear') { mechLightClear(); return; }
      if (k === 'ledShowAll') { st.update('view', (_, x) => { x.hiddenLeds = []; x.hideLeds = false; }); return; }
      if (k === 'ledOff') { if (A.store.session.ledSel != null) propHandlers().onLedExclude(A.store.session.ledSel); return; }
      if (k === 'out') {
        const ps = [...new Set([...(S.multi ?? []), ...(S.node?.startsWith('part:') ? [S.node] : [])])].filter((x) => x.startsWith('part:')).map((x) => +x.slice(5));
        st.update('meta', (m) => { m.groups = removeFromGroups(m.groups, ps); }); st.update('session', (_, x) => { x.multi = []; });
        return;
      }
      if (k === 'group') groupSelected();
      else if (k === 'ungroup' && S.node?.startsWith('group:') && S.node !== 'group:_light') {
        const gid = S.node.slice(6); st.update('meta', (m) => { m.groups = ungroup(m.groups, gid); }); st.update('session', (_, x) => { x.node = 'parts'; });
      }
    },
    onRename: (id, name) => st.update('meta', (m) => {   // 이름 더블클릭 → 바꾸기(부품·사용자 그룹) — 계산 다시 안 함
      if (id.startsWith('part:')) { const p = m.parts[+id.slice(5)]; if (p) p.name = name; }
      else if (id.startsWith('group:')) { const g = (m.groups ?? []).find((x) => x.id === id.slice(6)); if (g) g.name = name; }
    }),
    onRedraw: () => st.update('session'),
    onUntrace: setUntrace,
  }, lay, M.light.kind === 'none' ? [] : ledRows(LS));
  const pi = S.node?.startsWith('part:') ? +S.node.slice(5) : -1, clr = pi >= 0 ? clearanceOf(pi) : null;
  if (clr !== A.clrShown) { A.clrShown = clr; renderMarkers(); }
  watchNumInputs($('#m3-props'));
  if (tag !== 'view') renderPropertyPanel($('#m3-props'), M, S, { admin: isAdmin(), dbList: A.ctx.materialDb()?.list() ?? [], catalog: reflCat(), clearList: clearUser(), clearUsed: M.parts.reduce((o, p) => { const id = p.material?.matId; if (id) o[id] = (o[id] ?? 0) + 1; return o; }, {}), milkyUsed: M.parts.reduce((o, p) => { const id = p.material?.kind === 'milky' && p.material.dbId; if (id) o[id] = (o[id] ?? 0) + 1; return o; }, {}), auto: autoGrid(), dir: M.observe.dir ?? S.line?.frame.d, lineInfo: lineInfo(), clearance: clr, xfInfo: pi >= 0 ? xformInfoOf(pi) : null, meshInfo: pi >= 0 ? partMeshInfo(pi) : null, beadWt: pi >= 0 ? beadWtOf(M.parts[pi]) : null, wt5: pi >= 0 && M.parts[pi].material?.kind === 'milky' ? userMilkyWt5() : {}, xfMsg: S.xfMsg?.part === pi ? S.xfMsg.text : '', lay: lay ?? null, led: S.node === 'leds' && S.ledSel != null ? ledUi(LS, S.ledSel) : null, ...(S.node === 'leds' ? { ledList: ledRows(LS), ledGap: minFinite(ledGaps(LS.em)), ledChange: ledChangeNow() } : {}), ...(S.node === 'pcbs' ? pcbUi(M) : {}) }, propHandlers());
  if (tag === 'session' || tag === 'all') renderMarkers();
  A.cmd.update(S, M);
  renderStatus();
  renderAuto();
}
// LED 광속 입력 칸으로 — 결과의 '미확인' 휘도 · 하단 안내
const goFlux = () => { setLpTab('obs', 'basic'); A.store.update('session', (_, x) => { x.node = 'obs'; x.multi = []; x.sel = null; x.ledSel = null; x.pick = null; }); setTimeout(() => { const f = document.querySelector('#m3-props [data-lp-spec="fluxLm"]'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); f.select?.(); } }, 60); };
// 하단 안내(2026-12-15 사용자) — 지금 하는 일 · 다음 할 일. 화면·계산·최적화가 바뀔 때마다
function renderGuide() {
  if (!A) return;
  const M = A.store.mspec, ad = A.ad ?? {}, C = A.checks ?? {};
  drawGuide($('#m3-guide'), guideOf({ M, S: A.store.session, calc: A.store.session.calc, ad, flux: M.light.spec?.fluxLm > 0, checksBad: [C.interference, C.wall, C.clash].some((x) => x?.status === 'warn' || x?.status === 'bad') }), (k) => {
    const h = cmdHandlers();
    ({ led: h.onLed, obs: h.onObs, tgt: () => document.querySelector('#m3-cmd [data-c="tgt"]').click(), run: () => calcCtl('run'), resume: () => calcCtl('run'), final: () => setCalcMode('precise'), flux: goFlux, opt: () => { if (monitor) { monitor.open(); monitor.expand(); } } })[k]?.();
  });
}
function renderStatus() {
  renderGuide();
  const S = A.store.session, M = A.store.mspec;
  const lt = S.ledSel != null && A.ledTotal ? `LED ${ledRows(ledsNow()).find((r) => r.n === S.ledSel)?.rank ?? S.ledSel + 1}/${A.ledTotal}` : '';
  renderStatusBar($('#m3-status'), { calc: S.calc, targetNoise: S.calc?.targetNoise ?? M.observe.targetNoise ?? 0.01, checks: A.checks, focus: S.focusCheck, text: lt && S.status ? `${lt} · ${S.status}` : lt || S.status }, {
    onCheck: (id) => A.store.update('session', (_, s) => { s.focusCheck = s.focusCheck === id ? null : id; }),
  });
}
// 3D 뷰 (main.js:336-373 의 뷰 부분) + 보기 버튼 · 단면 조절
// 임시 확대는 표시 설정만 바꾼다. 숨김 목록·도면·광학 설정과 분리한다.
function exitSolo() {
  if (!A.solo) return;
  A.view.setSolo(null);
  Object.assign(A.store.session, { view: A.view.viewName(), section: A.solo.section });
  A.solo = null;
}
function toggleSolo() {
  if (!A?.view) return;
  if (A.solo) exitSolo();
  else {
    const ids = A.view.selectedParts();
    const box = A.view.setSolo(ids);
    if (!box) return;
    A.solo = { ids, box, section: A.store.session.section };
    A.store.session.section = null;
  }
  renderView();
}
function renderSoloInfo() {
  const el = $('#m3-solo-info');
  el.hidden = !A.solo;
  if (!A.solo) return;
  const { ids, box } = A.solo;
  const name = ids.length > 1 ? `부품 ${ids.length}개` : partNames(A.store.mspec.parts)[ids[0]] ?? '광원 부품';
  el.querySelector('strong').textContent = name;
  const size = ['X', 'Y', 'Z'].map((axis, i) => `${axis} ${+(box[i + 3] - box[i]).toFixed(2)}`);
  el.querySelector('span').textContent = `외형 약 ${size.join(' · ')} mm`;
}
function renderView() {
  const v = A.view, cur = getMech3d();
  if (!v || !cur) return;
  const M = A.store.mspec, S = A.store.session, stp = M.light.kind === 'step' ? M.light.step : null;
  const pv = adPreview();   // 기구 최적화 비교 중 = 최적안 미리보기(형상 메쉬·LED 위치)
  const lay = stp ? L.stepLayout(pv?.M ?? M, S.line) : null, lp = lay?.parts ?? null;   // 원래/가상 배치(캐시 객체) — 미리보기면 최적안 배치(몸체 = 화살표)
  const ledSet = new Set(lay?.leds ?? []), exSet = new Set(lay?.excluded ?? []);   // 제외된 LED 는 회색(불투명) — 발광 화살표도 빠짐
  const kinds = [...M.parts.map((p) => p.material.kind), ...(lp ?? []).map((_, i) => (i === lay.pcb ? 'pcb' : ledSet.has(i) && !exSet.has(i) ? 'led' : 'opaque'))];
  const looks = M.parts.map((p) => ({ ...partLook(p), line: lineLook(p), pcb: p.role === 'pcb' }));
  const meshKey = [pv ?? cur, lp];   // 기구·LED 메쉬(위치 보정 포함 — 캐시 객체)가 바뀌면 다시 그림. 카메라는 기구가 바뀔 때만 맞춤
  if (!A.meshShown || A.meshShown.some((x, i) => x !== meshKey[i])) {
    exitSolo();
    // 도면 원본을 따로 기억 — meshShown 은 최적화 시작·취소·적용·되돌리기에도 비워져서, 그것과 비교하면 그때마다 숨긴 부품이 풀리고 카메라가 돌아갔음(2026-11-05)
    const { keepCamera, reset } = viewKeep(A.rawShown, cur.raw); A.rawShown = cur.raw;
    if (reset) { S.hidden = []; S.hideLeds = false; S.hiddenLeds = []; S.hidePcb = false; }   // 다른 기구를 불러오면 보기 상태 초기화
    A.meshShown = meshKey; A.overKey = null;   // 부품 메쉬가 바뀌면 관측면 테두리·원뿔도 다시(위치가 바뀌었을 수 있음)
    try { v.setParts([...(pv ?? cur).parts, ...(lp ?? [])], kinds, { keepCamera, looks }); }
    catch (e) { console.error('[3D] 그리기 실패', e); setStatus(`3D 화면 그리기 실패: ${e.message ?? e}`); }   // 빈 화면으로 조용히 끝나지 않게(실패 = 오류 기록)
  } else v.setKinds(kinds, looks);
  const hid = new Set(S.hidden), nMech = M.parts.length;
  const hidL = new Set(S.hiddenLeds ?? []), hidLP = new Set([...hidL].map((n) => lay?.leds[n]));   // 한 개씩 숨긴 LED → 그 몸체 메쉬 · 빛 원뿔 · 화살표(PCB 는 그대로)
  const hidden = i => i < nMech ? hid.has(i) || M.parts[i]?.role === 'light' : S.hideLeds || hidLP.has(i - nMech) || (!!S.hidePcb && i - nMech === lay?.pcb);
  v.setHidden(hidden);   // 도면 광원 원본은 숨김(광원 그룹이 대신 보임)
  const dk = `${M.parts.map((p) => (p.untrace ? 1 : 0)).join('')}|${M.light.pcbOff ? lay?.pcb ?? '' : ''}`;
  if (A.dimKey !== dk) { A.dimKey = dk; v.setDim((i) => (i < nMech ? !!M.parts[i]?.untrace : !!M.light.pcbOff && i - nMech === lay?.pcb)); }
  const hk = `${!!S.hideLeds}|${S.hiddenLeds ?? ''}|${S.hidden ?? ''}`;
  if (A.ledsHid !== hk) { A.ledsHid = hk; renderMarkers(); }   // LED 켜기/끄기 → 방향 화살표도
  const LS = ledsNow(pv?.M ?? M, S.line), body = !pv && S.ledSel != null ? LS.list[S.ledSel]?.part ?? null : null;
  v.setSelection(S.sel ?? (body != null && lp?.[body] ? { part: cur.parts.length + body, face: null } : null), (S.multi ?? []).filter((q) => q.startsWith('part:')).map((q) => +q.slice(5)));   // 선택 LED 몸체 = 부품 선택처럼 강조
  const sp = (pv?.M ?? M).light.spec, half = sp.model === 'gaussian' ? sp.beam / 2 : 60, gaps = ledGaps(LS.em, pv?.M ?? M);
  // LED 를 끄면(트리 눈 단추) 지향각(빛 원뿔·방향 화살표)도 함께 숨김
  const cones = S.hideLeds ? [] : LS.em.map((e, i) => ({ pos: e.pos, axis: e.axis, half, len: Number.isFinite(gaps[i]) ? Math.min(4, 0.4 * gaps[i]) : 4, n: e.led ?? i })).filter((c) => !hidL.has(c.n));
  // 인식한 라인 중심선은 그리지 않음(가로줄이 결과 색을 가린다는 의견 — 2026-10-26). 라인 정보는 관측면 속성 창 글자로
  const scr = S.line && obsDist(M.observe) ? screenFor(S.line, M.observe) : null;   // 가상 관측면(관측 거리, 2026-11-30)
  const over = { obsFaces: M.observe.faces, line3d: null, cones, coneSel: pv ? null : S.ledSel, obsArrow: liftArrow(obsArrow(M, S.line, cur), S.line, scr ? M.observe : null), screen: scr };
  const ok = overlayKey(over);   // 내용이 같으면 다시 그리지 않음 — 부품 클릭마다 원뿔·화살표·관측면 테두리를 새로 만들던 것(15 ms+, 2026-12-22 사용자: 선택 지연)
  if (A.overKey !== ok || A.overView !== v) { A.overKey = ok; A.overView = v; v.setOverlay(over); }
  v.setObsSelected?.(obsSelected(S));
  // LED 선택 표시 — 내용이 바뀔 때만 다시 만듦
  const lm = pv || (S.ledSel == null && S.node !== 'light' && S.node !== 'leds') ? null : ledMark(S, ledRows(LS).map((r) => ({ ...r, part: LS.list[r.n]?.part ?? null, e: LS.list[r.n]?.e ?? null }))), mk = lm ? JSON.stringify([lm.text, lm.items.map((r) => [r.n, r.part, r.e?.pos, r.e?.axis])]) : '';
  if (A.ledMarkKey !== mk || A.ledMarkView !== v || (lm && A.ledMarkMesh !== A.meshShown)) { A.ledMarkKey = mk; A.ledMarkView = v; A.ledMarkMesh = A.meshShown; v.setLedMark?.(lm && { ...lm, items: lm.items.map((r) => ({ part: r.part != null && lp?.[r.part] ? cur.parts.length + r.part : null, pos: r.e?.pos, axis: r.e?.axis })) }); }
  // 선택 모드: LED 발광면/제외 → LED STEP 부품만 클릭되고 기구물은 투시, 관측면·PCB 면 → 기구 부품만 클릭
  const nM = cur.parts.length, led = S.pick === 'led' || S.pick === 'ledx', mech = S.pick === 'obs' || S.pick === 'pcb' || S.pick === 'mled';
  const pmk = `${led ? 'led' : mech ? 'mech' : ''}|${nM}|${S.pick === 'obs'}`;   // 바뀔 때만 — 부를 때마다 모든 부품 색을 다시 칠함(큰 도면 60 ms, 2026-12-22)
  if (A.pickKey !== pmk || A.pickView !== v || A.meshShown !== A.pickMesh) { A.pickKey = pmk; A.pickView = v; A.pickMesh = A.meshShown; v.setPickMode(led ? (i) => i >= nM : mech ? (i) => i < nM : null, led ? (i) => i < nM : null, S.pick === 'obs'); }   // 관측면 고를 때만 면 경계 안내선
  if (A.solo && (S.pick || S.node === 'obs' || A.solo.ids.some(hidden)
    || v.selectedParts().some(i => !A.solo.ids.includes(i)))) exitSolo();
  renderSoloInfo();
  if (v.viewName() !== S.view) v.setView(S.view);
  v.setDisplay(displayMode);
  if (v.obsShow?.() !== obsShowNow()) v.setObsShow(obsShowNow());
  syncViewBtns();
  syncDirBtns();
  v.setSection(S.section);
  renderSectionCtl();
}
// 방향 단추 켜짐 = 그 시점 그대로일 때만(2026-12-24) — 끌어서 돌리면 꺼짐, 다시 누르면 그 시점으로
function syncDirBtns() {
  const S = A.store.session, on = !A.view?.turned?.(), box = $('#m3-views'); if (!box) return;
  box.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', on && b.dataset.view === baseView(S.view)));
  { const f = $('#m3-views [data-flip]'); if (f) { const rev = on && baseView(S.view) !== S.view; f.disabled = !oppositeView(S.view); f.classList.toggle('on', rev); f.setAttribute('aria-pressed', String(rev)); } }
}
function renderSectionCtl() {
  const el = $('#m3-section'), sec = A.store.session.section;
  el.hidden = !sec;
  if (!sec) return;
  const b = sec.box, k = 'xyz'.indexOf(sec.axis), lo = b[k], hi = b[k + 3];
  el.innerHTML = `단면 <select data-s="axis">${['x', 'y', 'z'].map((a) => `<option ${a === sec.axis ? 'selected' : ''}>${a}</option>`).join('')}</select>
    <input type="range" min="${lo}" max="${hi}" step="${(hi - lo) / 200 || 0.1}" value="${sec.pos}" data-s="pos"> <b>${sec.pos.toFixed(1)}</b> mm`;
  el.querySelector('[data-s="axis"]').onchange = (e) => A.store.update('view', (_, s) => { const a = e.target.value, kk = 'xyz'.indexOf(a); s.section = { ...s.section, axis: a, pos: (b[kk] + b[kk + 3]) / 2 }; });
  el.querySelector('[data-s="pos"]').oninput = (e) => {   // 끄는 중에는 store 알림 없이 평면만(다시 그리면 슬라이더가 끊김)
    const s = A.store.session; s.section = { ...s.section, pos: +e.target.value };
    A.view.setSection(s.section); el.querySelector('b').textContent = s.section.pos.toFixed(1);
  };
}

// 사용자 Milky 부품의 실제 비드 첨가량(무게 비율) — 요약 줄 'Milky 5 ≈ 비드 ○ wt%'. 응답표가 아직 없거나 Milky 0 이면 null
function beadWtOf(p) {
  const m = p?.material, ent = m?.kind === 'milky' && m.dbId ? A.ctx.materialDb?.()?.get(m.dbId) : null, table = ent?.model === 'bead' ? A.ctx.l2Table?.() : null;
  if (!table) return null;
  try { const a = beadMaterial(table, Math.min(+m.milky || 0, MILKY_UI_MAX), ent); return a.clear ? null : a.wt; } catch { return null; }
}
// 사용자 Milky 목록 표 — 같은 Milky 5 에서 비드별 첨가량(무게 비율) { id: wt }
function userMilkyWt5() {
  const table = A.ctx.l2Table?.(), out = {};
  if (!table) return out;
  for (const e of A.ctx.materialDb?.()?.list() ?? []) if (isUserMilky(e)) { try { out[e.id] = beadMaterial(table, 5, e).wt; } catch { /* 계산 불가 = 칸 비움 */ } }
  return out;
}
