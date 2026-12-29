// 3D 기구 뷰 — spec 2026-10-14 §3, 2026-10-15 m3-cad-ui §2. 부품을 소재 종류별 색으로 그리고, 선택 부품·면을 강조한다.
// 보기: 등각(원근) · 평면 XY / 정면 XZ / 측면 YZ(정투영). 원점 축 + 회전 축 창(gizmo). 관측면 색지도 덧그림, 설계 점검 표식, 단면 평면.
// 클릭(드래그 아님) → onPick({ part, face, ray:{o,d}, worldPerPixel }) 또는 onPick(null)(선택 모드에선 { part:null, face:null, ray }).
// 회전·이동·확대는 TrackballControls(Z 위): 드래그 회전, 휠 확대, 우클릭·Shift/Ctrl 드래그 이동.
import * as THREE from 'three';
import { partOpacity } from './m3/part-look.js';
import { VIEW_DIR } from './m3/view-bar.js';
import { installNav } from './m3/cam-nav.js';
import { hardEdges, faceEdges } from './m3/edge-lines.js';
import { srgbColorsToLinear } from './m3/colormap.js';
import { coneDims } from './m3/cone-dims.js';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { intersectRay } from '../engine/mech3d/bvh.js';
import { obsGeom } from './obs-geom.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { coneWins } from './m3/led-select.js';   // 3D 클릭: 원뿔 vs 부품(PCB 우선)
import { obsPickWins, obsLook } from './m3/obs-pick.js';
import { declutter } from './m3/label-declutter.js';   // 3D 글자 겹침 풀기   // 3D 클릭: 관측면은 가장 가까운 면일 때만

const KIND_COLOR = { milky: 0xf072aa, clear: 0x2a93fb, whiteTrans: 0xf2efe6, opaque: 0x8a909c, pcb: 0x2f6b3a, led: 0xffcf3f };
const KIND_OPACITY = { milky: 0.85, clear: 0.35, whiteTrans: 0.95, opaque: 1, pcb: 1, led: 1 };
const OBS_HI = 0x2ee6ff, LED_SEL = new THREE.Color(0xff7a1a), CONE_DARK = 0xffd84a, CONE_LIGHT = 0xc98a00, CONE_SEL = 0xff7a1a, CONE_SEG = 16, CONE_RAYS = 6;   // 빛 원뿔 = 노란 점선(흐리게), 선택 LED 몸체·원뿔 = 주황 점선
const SEL_TINT = new THREE.Color(0xffb020), FACE_COLOR = new THREE.Color(0xff5a36), OBS_COLOR = new THREE.Color(0x29d3e0);
// 보기 방향(카메라 쪽). 평면은 z 축과 아주 조금 어긋나게 — up(z) 을 바꾸지 않으려고(OrbitControls 회전축은 생성 때 up 으로 고정)
const SECTION_N = { x: [-1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] };   // 단면: 좌표 ≤ pos 쪽만 남김

export function createMech3dView(canvas, { onPick, onContext = null, gizmo = null, onLost = null, onInteract = null, onTurn = null, onRestored = null, rightInset = null }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // 그래픽 메모리 부족 등으로 3D 문맥이 끊기면 화면이 빈 채로 남음 — 알려서 원인을 보이게(2026-11-06)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => { render(); onRestored?.(); });   // 그래픽이 돌아오면 바로 다시 그림(2026-12-24) — 예전엔 화면을 건드릴 때까지 빈 채
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  // 배경 테마: 'light' = 흐린 회색(화면 전체와 통일), 'dark' = 어두운 남색. 빛 원뿔 색도 대비에 맞춤
  const BG = { light: 0xe6e9ee, dark: 0x0f1420 };
  let theme = 'light', CONE_COLOR = CONE_LIGHT, lastOver = null;
  scene.background = new THREE.Color(BG.light);
  const persp = new THREE.PerspectiveCamera(35, 1, 0.1, 1e5);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e5);
  persp.up.set(0, 0, 1); ortho.up.set(0, 0, 1);
  // orthoHalf = 모델 외곽 구가 들어가는 정투영 반높이(가로가 좁으면 resize 에서 ÷ 가로세로비로 키움 — 시안의 aspect 맞춤)
  let displayed = null;
  let camera = persp, viewName = 'iso', model = { c: new THREE.Vector3(), r: 10 }, orthoHalf = 10;
  // 숨은 캔버스(폭 0)에서는 1 — 이때 맞춤은 pendingFit 으로 미뤘다가 첫 표시(resize) 때 다시 한다
  // 오른쪽을 덮는 보기 단추 막대 폭(px, 2026-11-30 사용자: 맞춤을 해도 도면 오른쪽이 가려짐) — 화면 중심·맞춤은 남은 왼쪽 영역 기준(setViewOffset)
  const inset = () => { const w = canvas.clientWidth, p = rightInset?.() ?? 0; return w > 0 && p > 0 && p < w * 0.5 ? p : 0; };
  const aspect = () => (canvas.clientWidth > 0 ? (canvas.clientWidth - inset()) / (canvas.clientHeight || 400) : 1);   // 맞춤용 = 남은 영역 가로세로비
  let pendingFit = false;
  // 화면 좌상단 주광과 측후면 보조광. 모델을 뒤집어도 곡면·턱이 읽히도록 카메라와 함께 회전한다.
  const lights = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff9f2, 2.15), rim = new THREE.DirectionalLight(0xd8e8ff, 1.25);
  key.position.set(-0.65, 0.95, 1);
  rim.position.set(1, 0.35, -0.45);
  lights.add(new THREE.HemisphereLight(0xffffff, 0xbac6db, 1.05), key, rim);
  scene.add(lights);
  // 원점 축: x 빨강 · y 초록 · z 파랑. CAD 관례대로 원점에 두고(모델 구석으로 옮기지 않음) 길이만 모델 크기(r)에 맞춘다
  const annotations = new THREE.Group();
  scene.add(annotations);
  const axes = new THREE.AxesHelper(10); annotations.add(axes);
  // 자유 회전(2026-11-06): 위·아래 끝에서 멈추던 OrbitControls 대신 TrackballControls — 어느 방향으로든 계속 돎. 왼쪽 = 회전, 휠 = 확대, 우클릭·Shift/Ctrl 드래그 = 이동
  const controls = new TrackballControls(camera, canvas);
  controls.rotateSpeed = 2.5; controls.zoomSpeed = 1.2; controls.panSpeed = 0.8;
  controls.staticMoving = true;          // 놓으면 바로 멈춤(관성 없음)
  controls.keys = ['', '', ''];          // A·S·D 로 모드가 바뀌지 않게(앱 단축키와 겹침)
  // Trackball 은 update() 를 프레임마다 불러야 움직임 — 누르는 동안(+휠 뒤 잠깐)만 돌림
  // 조작 중(드래그·휠)에는 화소 밀도를 1로 낮춰 그린다 — 고DPI 화면에서 전체 장면을 매 프레임 2~3배 픽셀로 그리던 것이 버벅임의 원인(2026-11-10). 멈추면 원래 밀도로 되돌림
  let lowRes = false;
  // 조작 중에는 선·화살표·글씨·외곽선 같은 덧그림도 잠깐 숨긴다(부품이 많은 도면에서 그리기 호출을 줄임) — 멈추면 그대로 되돌림(2026-11-11)
  // 같은 재질 부품을 한 덩어리로 묶은 조작용 메쉬(proxies) — 조작 중에만 보이고, 부품 메쉬는 레이어 1로 옮겨 그리기만 막는다(클릭 판정은 그대로)
  // 색·숨김·재질이 바뀌면 proxyDirty 로 표시해 다음 조작 때 다시 묶음
  let proxies = [], proxyDirty = true;
  const dropProxies = () => { for (const p of proxies) { scene.remove(p); p.geometry.dispose(); } proxies = []; };
  function buildProxies() {
    dropProxies();
    const groups = new Map();
    for (const m of meshes) { if (!m.visible) continue; if (!groups.has(m.material)) groups.set(m.material, []); groups.get(m.material).push(m); }
    for (const [mat, list] of groups) {
      let nv = 0, ni = 0;
      for (const m of list) { nv += m.geometry.getAttribute('position').count; ni += m.geometry.index.count; }
      const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
      let vo = 0, io = 0;
      for (const m of list) {
        const g = m.geometry, P = g.getAttribute('position').array, N = g.getAttribute('normal').array, C = g.getAttribute('color').array, I = g.index.array;
        pos.set(P, vo * 3); nrm.set(N, vo * 3); col.set(C, vo * 3);   // 법선을 빠뜨리면 빛이 0으로 계산돼 어둡게 보인다
        for (let j = 0; j < I.length; j++) idx[io + j] = I[j] + vo;
        vo += P.length / 3; io += I.length;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const p = new THREE.Mesh(g, mat); p.renderOrder = list[0].renderOrder; p.visible = false;
      scene.add(p); proxies.push(p);
    }
    proxyDirty = false;
  }
  // 조작 중에는 선·화살표·글씨·외곽선 같은 덧그림을 잠깐 숨기고 묶음 메쉬를 보인다. 선 보기(면이 감춰진 상태)는 그대로 둔다. 멈추면 전부 되돌림(2026-11-11)
  let moveHidden = [];
  const setMoveHidden = (on) => {
    if (!on) {
      for (const o of moveHidden) o.visible = true;
      moveHidden = [];
      for (const p of proxies) p.visible = false;
      for (const m of meshes) m.layers.set(0);
      return;
    }
    if (lines) return;
    if (proxyDirty) buildProxies();
    // 관측면(테두리·화살표·글씨·색지도)과 LED 원뿔은 조작 중에도 그대로 둔다(2026-11-11) — 면 수가 적은 덧그림이라 부담이 작음. 그 밖의 덧그림만 숨김
    const extra = [pathGroup, markers, selOutline, guide, ...meshes.map((m) => m.userData.edges)];
    moveHidden = extra.filter((o) => o?.visible);
    for (const o of moveHidden) o.visible = false;
    for (const m of meshes) m.layers.set(1);
    for (const p of proxies) p.visible = true;
  };
  const setLowRes = (on) => {
    if (lowRes === on) return false;
    lowRes = on;
    renderer.setPixelRatio(on ? Math.min(window.devicePixelRatio || 1, 1) : window.devicePixelRatio || 1);
    setMoveHidden(on);
    return true;
  };
  let spin = 0, spinUntil = 0;
  const tick = () => { controls.update(); if (spinUntil === Infinity || performance.now() < spinUntil) spin = requestAnimationFrame(tick); else { spin = 0; if (setLowRes(false)) render(); } };
  const wake = (ms) => { setLowRes(true); spinUntil = ms === Infinity ? Infinity : Math.max(spinUntil === Infinity ? 0 : spinUntil, performance.now() + ms); if (!spin) spin = requestAnimationFrame(tick); };
  // 조작 중 알림(onInteract(true/false), 2026-11-12) — 계산이 GPU 를 잘게 쓰게 해 화면이 끊기지 않게. 끝난 뒤 0.4초 더 기다렸다 false
  let iOn = false, iOff = null;
  const interact = (on) => { if (!onInteract) return; clearTimeout(iOff); if (on) { if (!iOn) { iOn = true; onInteract(true); } } else iOff = setTimeout(() => { iOn = false; onInteract(false); }, 400); };
  // 누르기만 한 클릭은 움직임이 아님(2026-12-22 사용자: 부품 클릭이 한 박자 늦음) — 예전엔 누르는 순간 저해상도·대체 메쉬로 바꾸고 선택 외곽선을 숨겼다가
  // 뗀 뒤 0.3초 지나서야 원래대로 그려 선택 강조가 늦게 보였음. 이제 카메라가 실제로 움직일 때(controls change)만 바꿈
  let dragging = false, moved = false;
  controls.addEventListener('start', () => { dragging = true; moved = false; spinUntil = Infinity; if (!spin) spin = requestAnimationFrame(tick); });
  controls.addEventListener('end', () => { dragging = false; spinUntil = 0; if (moved) { wake(300); interact(false); } });
  installNav(controls, canvas, {   // 이동 = 커서를 그대로 따라옴 · 휠 = 커서 쪽으로 확대(2026-12-24)
    frame: (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, pad: inset() }; },
    onWheel: () => { wake(300); interact(true); interact(false); },
  });
  // 확대·축소 한계 — 끝없이 멀어져 도면을 잃어버리지 않게(전체의 20배 ~ 0.5%). 정투영은 orthoHalf 가 맞춤마다 바뀌므로 그때마다 다시 계산
  const setLimits = () => { const { r } = viewBounds(); controls.minDistance = r * 0.02; controls.maxDistance = r * 80; controls.minZoom = orthoHalf / (r * 22); controls.maxZoom = orthoHalf / (r * 0.005); };
  // 방향 단추로 고른 시점에서 돌렸는지 — 돌리면 단추 켜짐을 끔(이동·확대는 그대로)
  let isTurned = false; const dir0 = new THREE.Vector3(0, 0, 1), dirV = new THREE.Vector3();
  const noteTurn = (reset = false) => {
    dirV.copy(camera.position).sub(controls.target).normalize(); if (reset) dir0.copy(dirV);
    const t = !reset && (isTurned || dirV.dot(dir0) < 0.99999);
    if (t !== isTurned) { isTurned = t; onTurn?.(t); }
  };
  // Shift/Ctrl + 왼쪽 드래그 = 화면 이동, Shift/Ctrl + 오른쪽 드래그 = 위로 확대·아래로 축소(2026-11-11)
  // Trackball 은 mouseButtons 값을 동작이 아니라 실제 event.button 번호로 비교하므로(LEFT → MIDDLE → RIGHT 순),
  // 수정키가 눌린 버튼이 원하는 분기로 가게 번호를 바꾼다. 오른쪽+수정키는 MIDDLE(휠 확대 분기)에 2번 버튼을 연결한다.
  canvas.addEventListener('pointerdown', (e) => {
    const mod = e.shiftKey || e.ctrlKey;
    const panWithLeft = e.button === THREE.MOUSE.LEFT && mod;
    const zoomWithRight = e.button === THREE.MOUSE.RIGHT && mod;
    controls.mouseButtons.LEFT = panWithLeft ? THREE.MOUSE.RIGHT : THREE.MOUSE.LEFT;
    controls.mouseButtons.MIDDLE = zoomWithRight ? THREE.MOUSE.RIGHT : THREE.MOUSE.MIDDLE;
    controls.mouseButtons.RIGHT = panWithLeft ? THREE.MOUSE.LEFT : THREE.MOUSE.RIGHT;
  }, { capture: true });
  // 부품 재질은 투명도별로 공유(2026-11-06) — 부품마다 따로 만들면 큰 도면(부품 4500개)의 첫 그리기에서 재질 준비만 4.7초 걸려 화면이 멈췄음
  const partMats = new Map();
  const partMat = (op) => {
    const k = Math.round(op * 1000);
    let m = partMats.get(k);
    if (!m) { m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.49, polygonOffset: k === 1000, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: clip, opacity: k / 1000, transparent: k < 1000, depthWrite: k >= 1000 }); partMats.set(k, m); }
    return m;
  };
  const clip = [];                       // 단면 평면(0 또는 1개) — 부품·덧그림 재질이 같은 배열을 공유

  // 회전 축 창(왼쪽 아래 작은 캔버스): 카메라 방향만 따라 도는 축 + X/Y/Z 글자
  let gz = null;
  if (gizmo) {
    const r = new THREE.WebGLRenderer({ canvas: gizmo, antialias: true, alpha: true }), s = new THREE.Scene(), c = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    c.up.set(0, 0, 1); s.add(new THREE.AxesHelper(1.2));
    const lbl = (t, col, p) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const x = cv.getContext('2d'); x.font = '900 104px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';   // 어두운·밝은 배경 모두 보이게 어두운 테두리
      x.lineWidth = 18; x.strokeStyle = '#0b0f17'; x.strokeText(t, 64, 68); x.fillStyle = col; x.fillText(t, 64, 68);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false })); sp.position.set(...p); sp.scale.set(0.95, 0.95, 0.95); s.add(sp);
    };
    lbl('X', '#ff6b6b', [1.5, 0, 0]); lbl('Y', '#5fe07a', [0, 1.5, 0]); lbl('Z', '#6fb0ff', [0, 0, 1.5]);
    gz = { r, s, c };
  }
  // 그리기는 다음 프레임에 한 번만(2026-12-22 사용자: 큰 도면 부품 클릭 지연) — 클릭 한 번에 setKinds·setHidden·setSelection… 이 저마다 그려 큰 도면에서 수백 ms.
  // 회전·이동(controls change)은 renderNow 로 바로
  let rq = 0;
  const render = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; renderNow(); }); };
  const renderNow = () => {
    if (rq) { cancelAnimationFrame(rq); rq = 0; }
    if (pathItems.length) pathLayout();   // 광경로 화살표·글씨 = 화면 px 크기
    if (obsUi) obsLayout();
    if (ledUi) ledLayout();
    if (obsUi || ledUi || pathItems.length) declutterLabels();   // 글자 겹침 풀기(2026-11-30 사용자) — 화면 px 기준, 관측면 글자는 그대로
    for (const d of [obsMinDot, obsMaxDot]) if (d?.visible) d.scale.setScalar(OBS_MIN_PX * worldPerPx(d.position));
    obsStart?.children.forEach((o) => { if (o.isSprite && obsStart.visible) o.scale.setScalar(o.userData.px * worldPerPx(o.position)); });   // '0' 글자 = 화면 크기 고정   // 화면 크기 고정(최저·최고 같은 크기)
    lights.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    if (displayed?.type !== camera.type) displayed = camera.clone(false);
    else displayed.copy(camera, false);
    if (gz) { gz.c.position.copy(camera.position).sub(controls.target).normalize().multiplyScalar(5.6); gz.c.up.copy(camera.up); gz.c.lookAt(0, 0, 0); gz.r.render(gz.s, gz.c); }
  };
  // 원근 near/far 를 모델 둘레로 좁힌다(r≈700mm 같은 큰 모델에서 깊이 정밀도) — 카메라 ~ 모델 중심 거리 기준.
  // (controls.target 은 이동(pan)으로 모델에서 멀어질 수 있어 모델 중심을 쓴다.) 정투영은 거리가 고정이라 setView 값 그대로
  // 보이는 범위 = 부품 + 가상 관측면(관측 거리, 2026-11-30 사용자: 멀리 있는 관측면이 잘림)
  let extraBox = null;
  function viewBounds() {
    if (solo) return solo.bounds;
    if (!extraBox || extraBox.isEmpty()) return model;
    const s = new THREE.Sphere(model.c.clone(), model.r), e = extraBox.getBoundingSphere(new THREE.Sphere()); s.union(e);
    return { c: s.center, r: s.radius };
  }
  function fitDepth() {
    if (!camera.isPerspectiveCamera) return;
    const { c, r } = viewBounds(), d = camera.position.distanceTo(c);
    const near = Math.max(r / 1000, d - 1.5 * r), far = d + 1.5 * r;
    if (near !== camera.near || far !== camera.far) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); }
  }
  controls.addEventListener('change', () => { if (dragging && !moved) { moved = true; wake(Infinity); interact(true); } noteTurn(); fitDepth(); renderNow(); });

  let solo = null;
  let xray = false, dim = null, lines = false, obsShow = true;   // obsShow = 관측면 보이기(테두리·채움·화살표·색지도)
  // 선 보기(2026-11-08): 면은 감추고(클릭 판정은 그대로) 부품마다 다른 색의 외곽 모서리선만 — 부품 구조 확인용
  const HIDE_MAT = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  // 색 = 부품 소재·면 처리(looks[i].line, part-look.js lineLook) · LED 도면 부품은 종류별. 같은 계열끼리도 구분되게 밝기를 부품마다 조금씩
  const LINE_KIND = { led: 0x8e4fd0, pcb: 0x2f6b3a, opaque: 0x7a808a };
  const lineColor = (i) => {
    const c = new THREE.Color(looks[i]?.line ?? LINE_KIND[kinds[i]] ?? 0x3a4a8c), hsl = c.getHSL({});
    const l = hsl.l + (((i * 0.37) % 1) - 0.5) * 0.14 + (theme === 'dark' ? 0.18 : 0);
    return c.setHSL(hsl.h, hsl.s, Math.max(0.2, Math.min(0.8, l)));
  };
  // 일반·투시·선·선택 강조가 모서리 기하를 공유한다. 면 위에는 깊이 검사를 통과한 선만 겹친다.
  const edgeCache = new WeakMap();
  function edgeGeo(g, positions) {
    let e = edgeCache.get(g);
    if (!e) {
      e = new THREE.BufferGeometry();
      e.setAttribute('position', new THREE.BufferAttribute(positions ?? hardEdges(g.getAttribute('position').array, g.index.array, 25), 3));
      edgeCache.set(g, e);
    }
    return e;
  }
  const highlighted = i => !solo?.ids.has(i) && (sel?.part === i || multiSel.has(i));
  function styleEdges(m) {
    const e = m.userData.edges, i = m.userData.part;
    if (!e) return;
    const picked = highlighted(i);
    const faded = !solo?.ids.has(i) && (ghost?.(i) || dim?.(i)) && !picked;
    if (lowRes && !lines && e.visible) { moveHidden.push(e); e.visible = false; }
    if (lines) {
      e.material.color.copy(picked ? (kinds[i] === 'led' ? LED_SEL : SEL_TINT) : lineColor(i));
      e.material.opacity = faded ? 0.25 : 1;
    } else {
      e.material.color.set(xray && theme === 'dark' ? 0xb4c9e1 : 0x142136);
      e.material.opacity = faded ? 0.08 : xray ? 0.25 : 0.68;
    }
  }
  function attachEdges(m, positions) {
    if (m.userData.edges) return;
    const g = edgeGeo(m.geometry, positions);
    if (!g.getAttribute('position').count) return;
    const e = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ clippingPlanes: clip, transparent: true, depthWrite: false }));
    e.renderOrder = 1.5;
    m.add(e);
    m.userData.edges = e;
    styleEdges(m);
  }
  // 첫 화면과 선택을 막지 않게 작은 부품은 몇 ms씩, 큰 부품은 한 번에 하나씩 별도 스레드에서 준비.
  let edgeJob = 0, edgeWorker = null;
  function stopEdges() {
    cancelAnimationFrame(edgeJob);
    edgeWorker?.terminate();
    edgeWorker = null;
  }
  function prepareEdges() {
    const todo = meshes.filter(m => m.visible && !m.userData.edges);
    let next = 0, fallback = false;
    function step() {
      const until = performance.now() + 6;
      while (next < todo.length) {
        const m = todo[next++], g = m.geometry;
        if (!m.visible || m.userData.edges) continue;
        if (!fallback && !edgeCache.has(g) && g.index.count > 60000) {
          try {
            edgeWorker ??= new Worker(new URL('./m3/edge-worker.js', import.meta.url), { type: 'module' });
            edgeWorker.onmessage = ({ data }) => { attachEdges(m, data); render(); edgeJob = requestAnimationFrame(step); };
            edgeWorker.onerror = () => { stopEdges(); fallback = true; next--; edgeJob = requestAnimationFrame(step); };
            // 광학 엔진과 공유 중인 배열은 전송으로 분리하지 않는다.
            edgeWorker.postMessage([g.getAttribute('position').array, g.index.array]);
            render();
            return;
          } catch { fallback = true; }
        }
        attachEdges(m);
        if (performance.now() >= until) break;
      }
      render();
      if (next < todo.length) edgeJob = requestAnimationFrame(step);
      else stopEdges();
    }
    if (todo.length) edgeJob = requestAnimationFrame(step);
  }
  const fatMats = new Set();   // 굵은 선 재질 — 창 크기가 바뀌면 resolution 갱신
  let pathGroup = null, pathItems = [], obsUi = null, obsFillMesh = null, obsMinDot = null, obsMaxDot = null;   // obsMinDot = 2D 최저점과 같은 위치의 빨간 점(2026-11-17)   // 광경로 그룹 · 화면 크기 맞춤 항목 · 관측면 표시(render 가 쓰므로 위에 선언)
  let looks = [];   // 부품별 색·투명도(없으면 종류 기본값)
  let meshes = [], partsRef = [], kinds = [], sel = null, obsSet = new Set(), overlay = null, obsMesh = null, markers = null, coneMeshes = [];

  function resize() {
    if (canvas.clientWidth === 0) return;
    if (pendingFit) { pendingFit = false; setView(viewName); return; }   // 숨김 중 미룬 맞춤 — setView 가 resize 를 다시 부른다
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(lowRes ? Math.min(dpr, 1) : dpr); if (gz) gz.r.setPixelRatio(dpr);
    const w = canvas.clientWidth, h = canvas.clientHeight || 400, pad = inset(), a = (w - pad) / h, aT = (w + pad) / h, half = orthoHalf / Math.min(1, a);
    renderer.setSize(w, h, false);
    controls.handleResize();   // Trackball 은 화면 크기로 마우스 이동량을 잼
    for (const m of fatMats) m.resolution.set(w, h);   // 굵은 선(관측면 테두리) 두께 = 화면 px
    // 가상 화면 = 캔버스 + 오른쪽 pad, 그중 오른쪽 w 만 그림 → 중심이 남은 영역(왼쪽 w − pad) 가운데로. pad 0 = 예전과 같음
    persp.aspect = aT; ortho.left = -half * aT; ortho.right = half * aT; ortho.top = half; ortho.bottom = -half;
    for (const c of [persp, ortho]) { if (pad > 0) c.setViewOffset(w + pad, h, pad, 0, w, h); else c.clearViewOffset(); c.updateProjectionMatrix(); }
    if (gz) gz.r.setSize(gizmo.clientWidth || 90, gizmo.clientHeight || 90, false);
    render();
  }
  new ResizeObserver(resize).observe(canvas);

  function colorize(i) {
    const m = meshes[i], p = partsRef[i], col = m.geometry.getAttribute('color');
    const base = new THREE.Color(looks[i]?.color ?? KIND_COLOR[kinds[i]]);
    const partCol = highlighted(i) ? (kinds[i] === 'led' ? LED_SEL : base.clone().lerp(SEL_TINT, 0.6)) : base;
    const T = p.triangles;
    // 이 부품의 관측면 면 번호를 한 번만 모아 둔다 — 삼각형마다 문자열 키를 만들면 큰 도면에서 느림(2026-11-11)
    const obsF = new Set();
    for (const k of obsSet) { const sep = k.indexOf('|'); if (+k.slice(0, sep) === i) obsF.add(+k.slice(sep + 1)); }
    const isolated = solo?.ids.has(i);
    const selFace = sel?.part === i ? sel.face : undefined;
    const faceColor = isolated && selFace != null ? base.clone().lerp(FACE_COLOR, 0.45) : FACE_COLOR;
    for (let t = 0; t < T.length / 3; t++) {
      const isSel = selFace !== undefined && selFace === p.faceIds[t];
      const c = isSel ? faceColor : !isolated && obsF.has(p.faceIds[t]) ? OBS_COLOR : partCol;
      for (let j = 0; j < 3; j++) col.setXYZ(T[t * 3 + j], c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    applyDisplay(i, m);
  }
  function applyDisplay(i, m) {
    proxyDirty = true;
    const picked = highlighted(i);
    const op0 = looks[i]?.opacity ?? KIND_OPACITY[kinds[i]];
    const op = partOpacity({ kind: kinds[i], op0, xray, ghost: !!ghost?.(i), dim: !solo?.ids.has(i) && !!dim?.(i), picked });
    m.material = lines ? HIDE_MAT : partMat(op);
    m.renderOrder = m.material.transparent ? 1 : 0;
    // 면을 숨긴 상태에서는 모서리가 아직 없는 부품도 바로 보이도록 한다.
    if (lines && m.visible && !m.userData.edges) attachEdges(m);
    else styleEdges(m);
  }

  // 보기 전환: 등각 = 원근, 나머지 = 정투영. 모델 외곽 구(model)에 맞춘다
  function setView(name) {
    viewName = VIEW_DIR[name] ? name : 'iso';
    const { c, r } = viewBounds(), d = new THREE.Vector3(...VIEW_DIR[viewName]).normalize();
    camera = viewName === 'iso' ? persp : ortho;
    // 원근: 세로 반화각 17.5° 로 외곽 구가 들어가는 거리, 가로가 좁으면 ÷ 가로세로비(시안과 같은 맞춤)
    const dist = viewName === 'iso' ? ((r / Math.sin((17.5 * Math.PI) / 180)) * 1.1) / Math.min(1, aspect()) : r * 4;
    camera.position.copy(c).addScaledVector(d, dist);
    camera.near = Math.max(1e-3, r / 100); camera.far = dist + r * 100;
    if (camera.isOrthographicCamera) { orthoHalf = r * 1.1; camera.zoom = 1; }
    // 위·아래 평면 보기는 시선이 Z 축과 거의 평행해서 Z 를 위쪽으로 쓰면 화면 세로축이 없어져 상하 이동이 0 이 됨 → 이때만 Y 를 위쪽으로(2026-11-11)
    const flat = Math.abs(d.z) > 0.99;
    controls.object = camera; controls.target.copy(c); camera.up.set(...(flat ? [0, 1, 0] : [0, 0, 1])); camera.lookAt(c);   // 자유 회전으로 기울어진 위쪽을 Z 로 되돌림

    setLimits();
    fitDepth(); camera.updateProjectionMatrix();   // resize() 가 숨김으로 건너뛰어도 near/far·zoom 반영
    if (canvas.clientWidth === 0) pendingFit = true;   // 가로세로비를 모름 → 첫 표시 때 다시 맞춤
    noteTurn(true);
    if (solo && !pendingFit) { fitAll(); return; }
    resize(); controls.update(); render();
  }
  const fit = () => setView(viewName);
  // 맞춤(2026-10-30): 지금 보이는(숨기지 않은) 부품 전체를 창에 꽉 차게 — 보는 방향(회전)은 그대로, 중심·거리·확대만.
  // 정투영은 화면 가로·세로 크기에 맞춤, 원근은 모든 점이 화각 안에 들어오는 가장 가까운 거리로 맞춤
  // only = 부품 번호 배열(2026-11-30 3D 우클릭 '이 부품에 맞춤') — 그 부품만(숨김 상관없이), 가상 관측면은 안 넣음
  function fitAll(only = null) {
    if (solo) only = [...solo.ids];
    const box = new THREE.Box3(), pick = Array.isArray(only) && only.length ? new Set(only) : null;
    if (pick) meshes.forEach((m, i) => { if (pick.has(i)) box.expandByObject(m); });
    else { meshes.forEach((m) => { if (m.visible) box.expandByObject(m); }); if (box.isEmpty()) meshes.forEach((m) => box.expandByObject(m)); }
    if (!pick && extraBox && !box.isEmpty()) box.union(extraBox);   // 가상 관측면도 화면 안에
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    const d = camera.position.clone().sub(controls.target); if (d.lengthSq() < 1e-12) d.set(...VIEW_DIR[viewName] ?? [1, 1, 1]); d.normalize();
    const a = aspect();
    camera.updateMatrixWorld();
    const rt = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const tv = Math.tan((persp.fov * Math.PI) / 360) / 1.15, th = tv * a;
    let ex = 0, ey = 0, dist = 0;
    const p = new THREE.Vector3();
    function include(x, y, z) {
      p.set(x, y, z).sub(c);
      const w = Math.abs(p.dot(rt)), h = Math.abs(p.dot(up));
      if (camera.isOrthographicCamera) { ex = Math.max(ex, w); ey = Math.max(ey, h); }
      else dist = Math.max(dist, p.dot(d) + Math.max(w / th, h / tv));
    }
    if (solo) {
      // 원형 부품을 사각 상자로 맞추면 등각에서 빈 여백이 크다. 단독 확대 시 실제 꼭짓점을 투영한다.
      for (const i of solo.ids) {
        const xyz = meshes[i].geometry.getAttribute('position').array;
        for (let j = 0; j < xyz.length; j += 3) include(xyz[j], xyz[j + 1], xyz[j + 2]);
      }
    } else {
      for (let k = 0; k < 8; k++) include(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z);
    }
    if (camera.isOrthographicCamera) {
      orthoHalf = Math.max(ey, ex / a, r * 0.02) * Math.min(1, a) * 1.12; camera.zoom = 1;
      camera.position.copy(c).addScaledVector(d, r * 4); camera.near = Math.max(1e-3, r / 100); camera.far = r * 104; setLimits();
      controls.target.copy(c); camera.updateProjectionMatrix(); resize(); controls.update(); render(); return;   // lookAt 다시 안 함(평면 보기 회전 유지)
    } else {
      camera.position.copy(c).addScaledVector(d, Math.max(dist, r * 0.05));
    }
    controls.target.copy(c); camera.lookAt(c);
    fitDepth(); camera.updateProjectionMatrix(); resize(); controls.update(); render();
  }

  // 선택만 보기 — 트리의 숨김 설정과 카메라를 보존한다. 덧그림은 그룹 단위로 꺼서
  // 보는 동안 결과가 갱신되어도 관측면·LED 등이 다시 나타나거나 클릭을 가로채지 않는다.
  function selectedParts() {
    return [...new Set([sel?.part, ...multiSel])].filter(i => meshes[i]?.geometry.index.count && !hiddenFn?.(i));
  }
  function setSolo(ids) {
    if (!ids?.length && !solo) return null;
    setLowRes(false);
    const before = solo?.before ?? { camera: camera.clone(false), target: controls.target.clone(),
      orthoHalf, viewName, isTurned, dir: dir0.clone() };
    const prev = solo;
    if (ids?.length) {
      const box = new THREE.Box3();
      const visible = new Set(ids.filter(i => meshes[i]?.geometry.index.count && !hiddenFn?.(i)));
      for (const i of visible) box.expandByObject(meshes[i]);
      if (box.isEmpty()) return null;
      solo = { ids: visible, before, bounds: { c: box.getCenter(new THREE.Vector3()), r: box.getSize(new THREE.Vector3()).length() / 2 || 1 },
        box: [...box.min.toArray(), ...box.max.toArray()] };
    } else solo = null;
    annotations.visible = !solo;
    setHidden(hiddenFn);
    for (const i of new Set([...(prev?.ids ?? []), ...(ids ?? [])])) if (meshes[i]) colorize(i);
    updateOutline();
    if (solo) {
      setLimits();
      fitAll();
      return solo.box;
    }
    camera = before.camera.isOrthographicCamera ? ortho : persp;
    camera.copy(before.camera, false);
    viewName = before.viewName;
    orthoHalf = before.orthoHalf;
    isTurned = before.isTurned;
    dir0.copy(before.dir);
    controls.object = camera;
    controls.target.copy(before.target);
    setLimits();
    resize();
    controls.update();
    render();
    return null;
  }

  // parts: 런타임 scene.parts, kindsOf: 부품별 소재 종류 배열, keepCamera: 카메라를 다시 맞추지 않음(LED 위치 보정 등)
  function setParts(parts, kindsOf, { keepCamera = false, looks: lookOf = [] } = {}) {
    if (solo) setSolo(null);
    clearMeshes();
    dropProxies(); proxyDirty = true;
    partsRef = parts; kinds = kindsOf.slice(); looks = lookOf;
    meshes = parts.map((p, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.positions.length), 3));
      g.setIndex(new THREE.BufferAttribute(p.triangles, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, partMat(1));
      m.userData.part = i;
      m.visible = !hiddenFn?.(i);
      scene.add(m);
      return m;
    });
    meshes.forEach((_, i) => colorize(i));
    prepareEdges();
    rebuildGuides();   // 부품이 바뀌었으므로 면 경계 안내선도 다시
    updateOutline();   // 메쉬가 새로 만들어졌으므로 선택 외곽선도 다시
    const box = new THREE.Box3(); meshes.forEach((m) => box.expandByObject(m));
    model = { c: box.getCenter(new THREE.Vector3()), r: box.getSize(new THREE.Vector3()).length() / 2 || 10 };
    axes.scale.setScalar((model.r * 0.3) / 10);
    liftObs();
    if (keepCamera) { render(); return; }
    setView(viewName);
  }

  // 바뀐 부품만 재착색
  const isPcb = (i) => kinds[i] === 'pcb' || !!looks[i]?.pcb;   // PCB = 원뿔보다 우선해서 클릭(2026-11-13)
  function setKinds(kindsOf, lookOf = []) {
    const old = kinds, oldL = looks; kinds = kindsOf.slice(); looks = lookOf;
    meshes.forEach((_, i) => { if (old[i] !== kinds[i] || oldL[i]?.color !== looks[i]?.color || oldL[i]?.opacity !== looks[i]?.opacity || oldL[i]?.line !== looks[i]?.line) colorize(i); }); render();
  }
  // LED 빛 원뿔(spec m3-cad-ui §4a) — 꼭짓점 = 발광점, 축 = 발광 방향, 반각 = 배광/2(그림은 80° 까지), 길이 len(축 방향).
  // 원뿔 여럿을 기하 하나로 합친다(LED ~120개도 메쉬 1개). 삼각형 k·CONE_SEG… = 원뿔 k → userData.nums[k] = LED 번호(클릭용)
  function coneMesh(list, color, opacity) {
    const P = new Float32Array(list.length * (CONE_SEG + 1) * 3), I = new Uint32Array(list.length * CONE_SEG * 3);
    list.forEach((c, k) => {
      const a = new THREE.Vector3(...c.axis).normalize(), u = new THREE.Vector3(Math.abs(a.x) < 0.9 ? 1 : 0, Math.abs(a.x) < 0.9 ? 0 : 1, 0).cross(a).normalize(), w = a.clone().cross(u);
      const { ax: len, r } = coneDims(c.half, c.len > 0 ? c.len : 4), b0 = k * (CONE_SEG + 1);
      P.set(c.pos, b0 * 3);
      for (let i = 0; i < CONE_SEG; i++) {
        const t = (2 * Math.PI * i) / CONE_SEG, q = (b0 + 1 + i) * 3;
        for (let j = 0; j < 3; j++) P[q + j] = c.pos[j] + a.getComponent(j) * len + r * (Math.cos(t) * u.getComponent(j) + Math.sin(t) * w.getComponent(j));
        I.set([b0, b0 + 1 + i, b0 + 1 + ((i + 1) % CONE_SEG)], (k * CONE_SEG + i) * 3);
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    // 면은 그리지 않고 클릭 판정에만 쓴다(colorWrite 끔) — 보이는 것은 coneLines 의 점선
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    m.renderOrder = 2; m.userData.nums = list.map((c) => c.n);
    return m;
  }
  // 원뿔 윤곽 점선: 꼭짓점→테두리 선 CONE_RAYS 개(테두리 원은 그리지 않음 — LED 마다 노란 원이 화면을 가림)
  // 일반 보기에서는 가려진 LED가 앞쪽 확산판 위에 비치지 않게 한다. 선택 LED는 계속 강조한다.
  function coneLines(list, color, opacity, selected = false) {
    const pts = [];
    list.forEach((c) => {
      const a = new THREE.Vector3(...c.axis).normalize(), u = new THREE.Vector3(Math.abs(a.x) < 0.9 ? 1 : 0, Math.abs(a.x) < 0.9 ? 0 : 1, 0).cross(a).normalize(), w = a.clone().cross(u);
      const { ax: len, r } = coneDims(c.half, c.len > 0 ? c.len : 4), o = new THREE.Vector3(...c.pos);
      const rim = (t) => o.clone().addScaledVector(a, len).addScaledVector(u, r * Math.cos(t)).addScaledVector(w, r * Math.sin(t));
      for (let i = 0; i < CONE_RAYS; i++) pts.push(o.clone(), rim((2 * Math.PI * i) / CONE_RAYS));
    });
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const ls = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity, depthWrite: false, depthTest: !selected, clippingPlanes: clip }));
    ls.computeLineDistances(); ls.renderOrder = 2;
    return ls;
  }
  // over = { obsFaces:[{part,face}], line3d: Float32Array(x,y,z...) | null, cones:[{pos,axis,half(°),len,n}], coneSel: LED 번호 | null } — 관측면 강조, 라인, LED 빛 원뿔
  // 원뿔은 표시 전용(관측면 색지도·점검 표식과 별개 무리) · 선택 모드가 아닐 때 클릭하면 onPick({ led: n })
  function setTheme(t) {
    theme = t === 'dark' ? 'dark' : 'light';
    scene.background = new THREE.Color(BG[theme]);
    CONE_COLOR = theme === 'dark' ? CONE_DARK : CONE_LIGHT;
    for (const m of meshes) styleEdges(m);
    if (lastOver) setOverlay(lastOver); else render();
  }
  // 관측면 선택 표시(2026-12-24 사용자: 골랐는지 안 보임) — 덧그림을 다시 만들지 않고 색·두께·이름표만 바꿈(obsLook). 새로 만들면 setOverlay 끝에서 다시 적용
  let obsMarks = [], obsSelOn = false;
  const markObs = () => { const L = obsLook(obsSelOn); for (const f of obsMarks) f(L); };
  function setObsSelected(on) { if (obsSelOn === !!on) return; obsSelOn = !!on; markObs(); render(); }
  // 관측면 테두리 — 고른 면 삼각형들의 바깥 모서리(한 번만 쓰인 모서리)만
  function obsOutline(faces) {
    if (!faces.length) return null;
    const arr = obsGeom(partsRef, faces).edges;   // 좌표는 캐시(클릭마다 전 삼각형을 다시 훑지 않게, 2026-12-22)
    if (!arr.length) return null;
    // 선 2겹(화면 px 두께, 가려도 보임): 바깥 짙은 테두리 2.5px + 안쪽 밝은 하늘색 1.2px — 과하지 않게(2026-11-03, 기존 4/2px)
    const grp = new THREE.Group(), w = canvas.clientWidth || 800, h = canvas.clientHeight || 400;
    for (const [k, col, ro] of [['outer', 0x062a33, 4], ['inner', OBS_HI, 4.1]]) {
      const g = new LineSegmentsGeometry(); g.setPositions(arr);
      const m = new LineMaterial({ color: col, linewidth: obsLook(false)[k], depthTest: false, transparent: true, opacity: 0.95 }); m.resolution.set(w, h); fatMats.add(m);
      obsMarks.push((L) => { m.linewidth = L[k]; if (k === 'inner') m.color.set(L.color); });
      m.addEventListener('dispose', () => fatMats.delete(m));
      const ls = new LineSegments2(g, m); ls.renderOrder = ro; grp.add(ls);
    }
    return grp;
  }
  // 관측면 채움(하늘색 반투명, 가려도 보임) — opacity: 투시 0.4 · 보통 0.3 · 결과 색지도 위 0.12
  function obsFill(faces, opacity = 0.4) {
    const pos = faces.length ? obsGeom(partsRef, faces).fill : [];
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: OBS_HI, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide }));   // 앞 부품에 가려짐(2026-11-30)
    m.renderOrder = 3; return m;
  }
  // "관측면" 글자 — 빛 방향 화살표 끝(가려도 보임)
  // 관측면 표시(글씨 + 빛 방향 화살표) — 화면 px 크기(확대·축소와 무관), obsLayout() 이 render 마다 맞춤
  const OBS_ARROW_PX = 46, OBS_HEAD_PX = 13, OBS_TEXT_PX = 18;
  function obsLayout() {
    const o = obsUi, u = worldPerPx(o.base), L = OBS_ARROW_PX * u, hl = OBS_HEAD_PX * u;
    const tail = o.incoming ? o.base.clone().addScaledVector(o.a, L) : o.base.clone();
    const pa = o.shaft.geometry.getAttribute('position'), e = tail.clone().addScaledVector(o.dir, L - hl);
    pa.setXYZ(0, tail.x, tail.y, tail.z); pa.setXYZ(1, e.x, e.y, e.z); pa.needsUpdate = true;
    o.head.scale.setScalar(hl); o.head.position.copy(tail).addScaledVector(o.dir, L - hl / 2);
    o.label.scale.set(OBS_TEXT_PX * u * o.label.userData.aspect, OBS_TEXT_PX * u, 1);
    o.label.position.copy(o.base).addScaledVector(o.a, L + OBS_TEXT_PX * u);
  }
  // 화면에서 겹치는 3D 글자(광경로 이름표·% · 관측면)를 아래로 밀어 풀기(2026-11-30 사용자: 가운데 글자가 겹쳐 관측면을 가림).
  // 위치는 pathLayout·obsLayout 이 render 마다 새로 정하므로 밀린 양이 쌓이지 않음. 이름표의 지시선 시작점도 같이 옮김
  function declutterLabels() {
    const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const items = [];
    if (obsUi?.label && shown(obsUi.label)) items.push({ sp: obsUi.label, fixed: true });
    if (ledUi?.label) items.push({ sp: ledUi.label });
    for (const it of pathItems) {
      if (it.pct) items.push({ sp: it.pct });
      it.names?.labels.forEach((sp, j) => items.push({ sp, leader: it.names.leaders[j] }));
    }
    if (items.length < 2) return;
    camera.updateMatrixWorld();
    const W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, rects = [], use = [];
    for (const x of items) {
      if (!shown(x.sp)) continue;
      const v = x.sp.position.clone().project(camera); if (v.z > 1) continue;
      const u = worldPerPx(x.sp.position);
      rects.push({ x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, w: x.sp.scale.x / u, h: x.sp.scale.y / u, fixed: !!x.fixed }); use.push({ ...x, u });
    }
    const dy = declutter(rects), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    dy.forEach((d, k) => {
      if (!d) return;
      const { sp, leader, u } = use[k], m = up.clone().multiplyScalar(-d * u);
      sp.position.add(m);
      if (leader) { const pa = leader.geometry.getAttribute('position'); pa.setXYZ(0, pa.getX(0) + m.x, pa.getY(0) + m.y, pa.getZ(0) + m.z); pa.needsUpdate = true; }
    });
  }
  function setDim(fn) { dim = fn; meshes.forEach((_, i) => colorize(i)); render(); }
  function setDisplay(mode) {
    const xr = mode === 'xray', wire = mode === 'lines';
    if (xr === xray && wire === lines) return;
    setLowRes(false);
    const changeFill = xr !== xray;
    lines = wire;
    xray = xr;
    meshes.forEach((m, i) => applyDisplay(i, m));
    if (changeFill && lastOver) setOverlay(lastOver);
    render();
  }
  const setLines = on => setDisplay(on ? 'lines' : xray ? 'xray' : 'solid');
  function setObsShow(on) { obsShow = !!on; if (obsMesh) obsMesh.visible = obsShow; if (obsStart) obsStart.visible = obsShow && !!obsMesh; for (const d of [obsMinDot, obsMaxDot]) if (d) d.visible = obsShow && d.userData.on; if (lastOver) setOverlay(lastOver); else render(); }
  const setXray = on => setDisplay(on ? 'xray' : lines ? 'lines' : 'solid');
  // 화면 1 px 이 pos 에서 몇 mm 인지 — 광경로 화살표·글씨를 확대·축소와 상관없이 같은 화면 크기로(render 마다)
  function worldPerPx(pos) {
    const h = canvas.clientHeight || 400;
    if (camera.isOrthographicCamera) return (camera.top - camera.bottom) / camera.zoom / h;
    const d = Math.max(1e-6, pos.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())));
    return (2 * d * Math.tan((camera.fov * Math.PI) / 360)) / h;
  }
  // 광경로 화살표(app.drawLightPaths) — paths = [{ pts:[[x,y,z]…], share, label, offset, names?, namePts?(이름마다 pts 번호 — 없으면 0,1,2…), axis?, side? }]
  // 선 = 화면 px 두께(굵기 ∝ 비중), 화살촉·점·이름표·% 글씨 = 화면 px 크기 — pathLayout() 이 render 마다 크기·위치를 맞춤
  const HEAD_PX = 11, DOT_PX = 4, NAME_PX = 15, PCT_PX = 18, LADDER_PX = 22, SIDE_PX = 70;
  function spriteText(text, w, h, font, fg, bg) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 1);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); sp.renderOrder = 6; sp.userData.aspect = w / h;
    return sp;
  }
  function pathLayout() {
    for (const it of pathItems) {
      for (const hd of it.heads) { const u = worldPerPx(hd.tip) * HEAD_PX; hd.mesh.scale.setScalar(u); hd.mesh.position.copy(hd.tip).addScaledVector(hd.dir, -u / 2); }
      for (const dt of it.dots) dt.mesh.scale.setScalar(worldPerPx(dt.at) * DOT_PX);
      if (it.names) {
        const { V, n, sd, labels, leaders } = it.names, u = worldPerPx(V[0]);
        // 이름표 사다리 = 경로가 나아가는 쪽으로(2026-11-30: 관측 방향이 아래(−z)인 면이면 이름표가 경로 반대쪽으로 쌓여 LED 아래로 빠졌음)
        const ax = n > 1 && V[n - 1].clone().sub(V[0]).dot(it.names.ax) < 0 ? it.names.ax.clone().negate() : it.names.ax;
        const base = V[0].clone().addScaledVector(sd, -SIDE_PX * u), span = Math.max(V[0].distanceTo(V[n - 1]), LADDER_PX * u * (n - 1));
        labels.forEach((sp, j) => {
          sp.scale.set(NAME_PX * u * sp.userData.aspect, NAME_PX * u, 1);
          sp.position.copy(base).addScaledVector(ax, n > 1 ? (span * j) / (n - 1) : 0);
          const e = sp.position.clone().addScaledVector(sd, (NAME_PX * u * sp.userData.aspect) / 2), pa = leaders[j].geometry.getAttribute('position');
          pa.setXYZ(0, e.x, e.y, e.z); pa.setXYZ(1, V[j].x, V[j].y, V[j].z); pa.needsUpdate = true;
        });
      }
      const u = worldPerPx(it.end), sp = it.pct;
      sp.scale.set(PCT_PX * u * sp.userData.aspect, PCT_PX * u, 1);
      const wpx = PCT_PX * sp.userData.aspect;
      sp.position.copy(it.end).addScaledVector(it.side, u * (wpx / 2 + 10 + it.offset * (wpx + 8)));   // 끝점 옆 · 두 번째 경로 % 는 한 칸 더 옆(겹침 방지)
    }
  }
  function setLightPaths(paths) {
    if (pathGroup) { annotations.remove(pathGroup); pathGroup.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); pathGroup = null; }
    pathItems = [];
    if (paths?.length) {
      pathGroup = new THREE.Group();
      const COL = [0xff5fa2, 0xb388ff], w = canvas.clientWidth || 800, h = canvas.clientHeight || 400;
      const coneG = new THREE.ConeGeometry(0.42, 1, 12), dotG = new THREE.SphereGeometry(1, 10, 8);
      for (const p of paths) {
        const col = COL[p.offset % COL.length], sh = Math.max(0.15, Math.min(1, p.share));
        const V = p.pts.map((q) => new THREE.Vector3(...q)), mat = new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 });
        const it = { heads: [], dots: [], names: null, pct: null, end: V[V.length - 1], side: new THREE.Vector3(...(p.side ?? [1, 0, 0])).normalize(), offset: p.offset };
        // 줄기: 화면 px 두께 선(비중이 클수록 굵게)
        const seg = [];
        for (let i = 0; i + 1 < V.length; i++) if (V[i].distanceTo(V[i + 1]) > 1e-6) seg.push(V[i].x, V[i].y, V[i].z, V[i + 1].x, V[i + 1].y, V[i + 1].z);
        if (seg.length) {
          const g = new LineSegmentsGeometry(); g.setPositions(seg);
          const lm = new LineMaterial({ color: col, linewidth: 2 + 3 * sh, depthTest: false, transparent: true, opacity: 0.9 }); lm.resolution.set(w, h); fatMats.add(lm); lm.addEventListener('dispose', () => fatMats.delete(lm));
          const ls = new LineSegments2(g, lm); ls.renderOrder = 5; pathGroup.add(ls);
        }
        for (let i = 0; i + 1 < V.length; i++) {
          const d = V[i + 1].clone().sub(V[i]); if (d.length() < 1e-6) continue;
          const dir = d.normalize(), cone = new THREE.Mesh(coneG, mat); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); cone.renderOrder = 5; pathGroup.add(cone);
          it.heads.push({ mesh: cone, tip: V[i + 1], dir });
        }
        // 첫 경로: 머무는 곳마다 점 + 이름표(옆으로 빼서 축 방향으로 고르게 — 얇은 적층에서도 안 겹침) + 가는 지시선
        if (p.names?.length) {
          const NV = p.namePts ? p.namePts.map((k) => V[k]) : V, n = p.names.length, lmat = new THREE.LineBasicMaterial({ color: 0x9aa7b8, depthTest: false, transparent: true, opacity: 0.8 }), labels = [], leaders = [];
          p.names.forEach((nm, j) => {
            const dot = new THREE.Mesh(dotG, mat); dot.position.copy(NV[j]); dot.renderOrder = 5; pathGroup.add(dot); it.dots.push({ mesh: dot, at: NV[j] });
            const t3 = spriteText(nm, 128, 32, '20px sans-serif', '#e6ebf2', 'rgba(20,26,38,.78)'); pathGroup.add(t3); labels.push(t3);
            const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([NV[j].clone(), NV[j].clone()]), lmat); ln.renderOrder = 5; pathGroup.add(ln); leaders.push(ln);
          });
          it.names = { V: NV, n, ax: new THREE.Vector3(...(p.axis ?? [0, 0, 1])).normalize(), sd: new THREE.Vector3(...(p.side ?? [1, 0, 0])).normalize(), labels, leaders };
        }
        it.pct = spriteText(p.label, 120, 36, 'bold 24px sans-serif', '#' + col.toString(16).padStart(6, '0'), 'rgba(20,26,38,.75)'); pathGroup.add(it.pct);
        pathItems.push(it);
      }
      annotations.add(pathGroup);
    }
    render();
  }
  function setOverlay(over) {
    lastOver = over;
    const prev = obsSet;
    const oFaces = obsShow ? over.obsFaces ?? [] : [];
    obsSet = new Set(oFaces.map((f) => `${f.part}|${f.face}`));
    if (overlay) { annotations.remove(overlay); overlay.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    overlay = new THREE.Group(); coneMeshes = []; obsMarks = [];
    if (over.line3d?.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(over.line3d, 3));
      const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x29d3e0, depthTest: false }));
      ln.renderOrder = 2; overlay.add(ln);
    }
    // 관측면 강조: 고른 면들의 바깥 테두리(밝은 하늘색, 가려도 보이게) + 빛 방향 화살표(over.obsArrow = { pos, axis, len, incoming })
    // 가상 관측면은 이동한 위치에서만 표시하고 선택한다.
    const moved = !!(obsShow && over.screen);
    const ob = moved ? null : obsOutline(oFaces);
    if (ob) overlay.add(ob);
    // 색지도가 있으면 하늘색 채움을 투명하게 두어 2D 와 같은 원색·대비를 유지한다(메쉬는 클릭 판정용으로 남김).
    const of = moved ? null : obsFill(oFaces, obsMesh ? 0 : xray ? 0.4 : 0.3);
    obsFillMesh = of;   // 클릭 판정용(앞 부품에 가려도 관측면을 선택)
    if (of) { overlay.add(of); obsMarks.push((L) => of.material.color.set(L.color)); }   // 색지도가 있으면 투명이라 색지도 색은 그대로
    // 가상 관측면(관측 거리, 2026-11-30) — over.screen = screen-plane.js 결과: 옅은 채움 + 점선 테두리(스크린) + 실선(판정 범위)
    const sp = obsShow ? over.screen : null;
    extraBox = null;
    if (sp) {
      extraBox = new THREE.Box3(); for (let k = 0; k < sp.fill.length; k += 3) extraBox.expandByPoint(new THREE.Vector3(sp.fill[k], sp.fill[k + 1], sp.fill[k + 2]));
      fitDepth();
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(sp.fill, 3));
      const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: OBS_HI, clippingPlanes: clip, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
      fm.renderOrder = 1;
      if (!obsMesh) { overlay.add(fm); obsFillMesh = fm; }
      else { fg.dispose(); fm.material.dispose(); }   // 색지도가 있으면 채움 대신 색지도
      const lines = (arrs, mat) => { obsMarks.push((L) => mat.color.set(L.color)); for (const a of arrs) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const l = new THREE.Line(g, mat); l.computeLineDistances(); l.renderOrder = 3; overlay.add(l); } };
      lines(sp.edges, new THREE.LineDashedMaterial({ color: OBS_HI, dashSize: 2, gapSize: 1.2, depthTest: false }));
      lines(sp.judge, new THREE.LineBasicMaterial({ color: OBS_HI, depthTest: false }));
    }
    const oa = obsShow ? over.obsArrow : null;
    obsUi = null;
    if (oa) {   // 들어오는 빛 = 면을 향해, 나가는 빛 = 면에서 밖으로 — 길이·글씨는 화면 px(obsLayout)
      const a = new THREE.Vector3(...oa.axis).normalize(), dirv = oa.incoming ? a.clone().negate() : a.clone();
      const shaft = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: OBS_HI, depthTest: false })); shaft.renderOrder = 4; overlay.add(shaft);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1, 16), new THREE.MeshBasicMaterial({ color: OBS_HI, depthTest: false }));
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirv); head.renderOrder = 4; overlay.add(head);
      const texts = [spriteText(obsLook(false).label, 112, 34, 'bold 22px sans-serif', '#2ee6ff', 'rgba(10,40,48,.8)'), spriteText(obsLook(true).label, 184, 34, 'bold 22px sans-serif', '#2a1a00', 'rgba(255,176,32,.95)')], label = texts[0];
      texts.forEach((t) => overlay.add(t));
      obsMarks.push((L) => { texts.forEach((t, i) => { t.visible = !!i === obsSelOn; }); if (obsUi) obsUi.label = texts[+obsSelOn]; shaft.material.color.set(L.color); head.material.color.set(L.color); });
      obsUi = { base: new THREE.Vector3(...oa.pos), a, dir: dirv, incoming: !!oa.incoming, shaft, head, label };
    }
    const cs = over.cones ?? [], on = cs.filter((c) => c.n === over.coneSel), off = cs.filter((c) => c.n !== over.coneSel);
    if (off.length) { coneMeshes.push(coneMesh(off, CONE_COLOR, 0)); overlay.add(coneLines(off, CONE_COLOR, 0.45)); }
    if (on.length) { coneMeshes.push(coneMesh(on, CONE_SEL, 0)); overlay.add(coneLines(on, CONE_SEL, 0.9, true)); }
    coneMeshes.forEach((m) => overlay.add(m));
    markObs();
    annotations.add(overlay);
    const touched = new Set([...prev, ...obsSet].map((k) => +k.split('|')[0]));
    meshes.forEach((_, i) => { if (touched.has(i)) colorize(i); }); render();
  }
  // LED 선택 표시(2026-12-24 사용자: 관측면처럼 보이게) — 몸체 굵은 주황 테두리(가려도 보임) + 'LED n 선택됨' 이름표. 화살표는 없음(결과 색지도를 가림).
  // q = { text, one, items: [{ part(장면 번호) | null, pos, axis }], at: { pos, axis } | null } | null. 관측면 덧그림과 따로 두어 클릭마다 다시 만들지 않음
  let ledGrp = null, ledUi = null;
  const LED_RING_PX = 9, LED_EDGE_MAX = 60000;
  function setLedMark(q) {
    if (ledGrp) { annotations.remove(ledGrp); ledGrp.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
    ledGrp = null; ledUi = null;
    if (q) {
      ledGrp = new THREE.Group();
      const w = canvas.clientWidth || 800, h = canvas.clientHeight || 400, L = obsLook(true), k = q.one ? 1 : 0.6, segs = [], rings = []; let n = 0;
      for (const it of q.items) {
        const m = it.part != null ? meshes[it.part] : null;
        const a = m && m.geometry.index.count <= LED_EDGE_MAX ? edgeGeo(m.geometry).getAttribute('position').array : null;
        if (a?.length && n + a.length <= LED_EDGE_MAX * 6) { segs.push(a); n += a.length; } else if (it.pos) rings.push(it);   // 몸체가 없거나(직접 배치) 너무 복잡하면 고리로
      }
      if (n) {
        const P = new Float32Array(n); let o = 0; for (const a of segs) { P.set(a, o); o += a.length; }
        for (const [col, lw, ro] of [[0x2a1a00, L.outer * k, 4.2], [L.color, L.inner * k, 4.3]]) {
          const g = new LineSegmentsGeometry(); g.setPositions(P);
          const m = new LineMaterial({ color: col, linewidth: lw, depthTest: false, transparent: true, opacity: 0.95 }); m.resolution.set(w, h); fatMats.add(m);
          m.addEventListener('dispose', () => fatMats.delete(m));
          const ls = new LineSegments2(g, m); ls.renderOrder = ro; ls.frustumCulled = false; ledGrp.add(ls);
        }
      }
      const rm = rings.map((it) => {
        const r = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 28), new THREE.MeshBasicMaterial({ color: L.color, depthTest: false, transparent: true, side: THREE.DoubleSide }));
        r.position.set(...it.pos); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...it.axis).normalize()); r.renderOrder = 4.3; ledGrp.add(r); return r;
      });
      ledUi = { rings: rm, base: null };
      if (q.at) {
        const a = new THREE.Vector3(...q.at.axis).normalize(), wd = 40 + q.text.length * 17;
        const label = spriteText(q.text, wd, 34, 'bold 22px sans-serif', '#2a1a00', 'rgba(255,176,32,.95)');
        ledGrp.add(label); Object.assign(ledUi, { base: new THREE.Vector3(...q.at.pos), a, label });
      }
      annotations.add(ledGrp);
    }
    render();
  }
  // 화면 px 크기로 — 이름표는 빛이 나가는 반대쪽(관측면 이름표·색지도를 가리지 않게)
  function ledLayout() {
    for (const r of ledUi.rings) r.scale.setScalar(LED_RING_PX * worldPerPx(r.position));
    const o = ledUi; if (!o.base) return;
    const u = worldPerPx(o.base);
    o.label.scale.set(OBS_TEXT_PX * u * o.label.userData.aspect, OBS_TEXT_PX * u, 1);
    o.label.position.copy(o.base).addScaledVector(o.a, -2 * OBS_TEXT_PX * u);
  }
  // 선택 강조: 색 강조 + 밝은 외곽선(다른 부품에 가려도 보이게 깊이 검사 끔)
  let selOutline = null;
  // 선택 외곽선(2026-11-11): 하이라이트를 먼저 그린 뒤에 만든다(모서리는 edgeGeo 캐시)
  let outlineReq = 0;
  function updateOutline() {
    if (selOutline) { scene.remove(selOutline); selOutline.material.dispose(); selOutline = null; }   // 모서리 기하는 캐시가 가짐 — 여기서 버리지 않음
    const id = ++outlineReq, draw = () => {
      if (id !== outlineReq || selOutline || solo) return;
      const m = sel?.part != null ? meshes[sel.part] : null;
      if (!m || !m.visible) return;   // 숨긴 부품은 외곽선도 감춤
      selOutline = new THREE.LineSegments(edgeGeo(m.geometry), new THREE.LineBasicMaterial({ color: 0xffb020, clippingPlanes: clip, depthTest: false, transparent: true, opacity: 0.95 }));
      selOutline.renderOrder = 3;
      scene.add(selOutline); render();
    }, g = meshes[sel?.part]?.geometry;
    // 작은 부품·이미 만든 모서리 = 강조와 같은 화면에. 큰 부품 첫 번째만 강조를 먼저 그린 뒤(2026-12-24)
    if (g && !edgeCache.has(g) && g.index.count > 60000) requestAnimationFrame(() => setTimeout(draw, 0)); else draw();
  }
  let multiSel = new Set();   // 함께 고른 부품(Shift+클릭) — 같은 색으로 강조
  function setSelection(s, multi = []) {
    const prevPart = sel?.part, prevMulti = multiSel;
    if (prevPart === s?.part && sel?.face === s?.face && multi.length === prevMulti.size && multi.every(i => prevMulti.has(i))) return;
    sel = s; multiSel = new Set(multi);
    // 선택이 바뀐 부품만 다시 칠한다(2026-11-11) — 예전엔 화면을 다시 그릴 때마다 전체 부품(삼각형 수백만 개)을 훑어 클릭·갱신이 느렸음
    const touched = new Set([prevPart, sel?.part, ...prevMulti, ...multiSel]);
    for (const i of touched) if (i != null && i >= 0 && i < meshes.length) colorize(i);
    if (prevPart !== sel?.part || !selOutline !== !sel) updateOutline();
    render();
  }
  // 선택 모드별 클릭 대상·투시: pickable(i) = 클릭 가능한 부품, ghostOf(i) = 반투명으로 비출 부품(둘 다 null = 전체/없음)
  let pickable = null, ghost = null, hiddenFn = null;
  // 보기 켜기/끄기: hiddenOf(i) = true 이면 그리지 않고 클릭도 안 됨(null = 모두 보임)
  // 바뀐 것이 없으면 그대로 — 갱신마다 안내선·외곽선을 새로 만들지 않게(2026-12-24)
  function setHidden(hiddenOf) {
    hiddenFn = hiddenOf; let ch = false;
    meshes.forEach((m, i) => { const v = (!solo || solo.ids.has(i)) && !hiddenFn?.(i); if (m.visible !== v) { m.visible = v; ch = true; } });
    if (!ch) return;
    setLowRes(false);
    stopEdges();
    prepareEdges();
    proxyDirty = true; rebuildGuides();
    updateOutline(); render();
  }
  // guides = 관측면 고르는 중에만 면 경계 안내선을 보임(2026-11-11)
  function setPickMode(pickableFn, ghostFn, guides = false) { pickable = pickableFn; ghost = ghostFn; showGuides = !!guides && !!pickableFn; rebuildGuides(); meshes.forEach((_, i) => colorize(i)); render(); }

  // 단면: sec = { axis:'x'|'y'|'z', pos } | null
  function setSection(sec) {
    clip.length = 0;
    if (sec) clip.push(new THREE.Plane(new THREE.Vector3(...SECTION_N[sec.axis]), sec.pos));
    render();
  }
  // 관측면 색지도 덧그림(colormap.buildObsOverlay) — 모양은 격자가 바뀔 때만, 색은 setObsColors 로 자주.
  // geom = { positions, triangles, dir? }: buildObsOverlay 가 이미 0.01mm 띄웠으므로(가상 검출면), 큰 모델(lift = max(0.01, r·1e-4))에서
  // 모자라는 만큼만 관측 방향 dir 로 메쉬를 더 띄운다(dir 없으면 polygonOffset 만)
  let obsDir = null;
  function liftObs() {
    if (!obsMesh) return;
    const extra = Math.max(0.01, model.r * 1e-4) - 0.01;
    if (obsDir && extra > 0) obsMesh.position.set(...obsDir).normalize().multiplyScalar(extra); else obsMesh.position.set(0, 0, 0);
  }
  function setObsSurface(geom) {
    const had = !!obsMesh;
    if (obsMesh) { annotations.remove(obsMesh); obsMesh.geometry.dispose(); obsMesh.material.dispose(); obsMesh = null; }
    if (geom) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(geom.positions, 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geom.positions.length).fill(0.45), 3));
      g.setIndex(new THREE.BufferAttribute(geom.triangles, 1));
      // 깊이 검사 켬(2026-11-30 사용자: 앞 부품이 있어도 관측면만 보임) — 불투명 부품은 가리고, 투명 부품은 깊이를 안 써서 그 위엔 그대로 보임
      // transparent: three.js 는 투명 목록을 불투명 목록 뒤에 그리므로, 불투명이면 renderOrder 와 상관없이 투명 부품(확산판)이 색지도를 덮는다
      obsMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: clip, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      obsMesh.renderOrder = 2.5;
      obsDir = geom.dir ?? null; liftObs(); obsMesh.visible = obsShow;
      annotations.add(obsMesh);
    }
    if (!obsMesh) for (const d of [obsMinDot, obsMaxDot]) if (d) { d.userData.on = false; d.visible = false; }
    if (!obsMesh && obsStart) obsStart.visible = false;   // 색지도가 없어지면 최저·최고점도
    if (had !== !!obsMesh && lastOver) { setOverlay(lastOver); return; }   // 색지도가 생기거나 없어지면 관측면 채움 진하기를 바꿈
    render();
  }
  // 2D 광량 분포 최저점(빨간 점)을 3D 관측면에도(2026-11-17 사용자) — pos = 관측면 덧그림 위 점 | null. 화면 지름 OBS_MIN_PX, 가려도 보임, 단면에선 잘림
  const OBS_MIN_PX = 8;
  // 최고점 = 빨간 고리(선만, 안은 비움) — 최저점과 같은 화면 크기(2026-11-17 사용자)
  function obsDot(fill) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'); x.beginPath(); x.arc(32, 32, 26, 0, 2 * Math.PI);
    if (fill) { x.fillStyle = '#e5484d'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#ffffff'; x.stroke(); } else { x.lineWidth = 13; x.strokeStyle = '#e5484d'; x.stroke(); }   // 최고점 = 빨간 선만, 안은 비움
    const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, depthWrite: false, transparent: true, clippingPlanes: clip }));
    d.renderOrder = fill ? 4 : 3.9; annotations.add(d); return d;
  }
  function placeDot(d, pos) { d.userData.on = !!pos; if (pos) d.position.set(...pos); d.visible = !!pos && obsShow; }
  function setObsMin(pos) {
    if (!obsMinDot && pos) obsMinDot = obsDot(true);
    if (obsMinDot) placeDot(obsMinDot, pos);
    render();
  }
  function setObsMax(pos) {
    if (!obsMaxDot && pos) obsMaxDot = obsDot(false);
    if (obsMaxDot) placeDot(obsMaxDot, pos);
    render();
  }
  // 링 시작점 s = 0 단면(2026-11-18 사용자) — 흰 점선(폭 방향) + 진행 방향 화살표 + '0'. sec = { line:[p], arrow:[a0,a1]|null } | null. 색지도와 함께 보이고 숨음, 가려도 보임
  let obsStart = null;
  function setObsStart(sec) {
    if (obsStart) { annotations.remove(obsStart); obsStart.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); obsStart = null; }
    if (sec?.line?.length >= 2) {
      const grp = new THREE.Group(), lift = obsMesh ? obsMesh.position.clone() : new THREE.Vector3(), V = (p) => new THREE.Vector3(...p).add(lift);
      const mat = (o) => ({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true, clippingPlanes: clip, ...o });
      const len = V(sec.line[0]).distanceTo(V(sec.line.at(-1)));
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(sec.line.map(V)), new THREE.LineDashedMaterial(mat({ dashSize: len / 12, gapSize: len / 18 })));
      ln.computeLineDistances(); ln.renderOrder = 4.2; grp.add(ln);
      if (sec.arrow) {
        const a0 = V(sec.arrow[0]), a1 = V(sec.arrow[1]), u = a1.clone().sub(a0).normalize(), h = a0.distanceTo(a1) * 0.35;
        const n = obsDir ? new THREE.Vector3(...obsDir).normalize() : new THREE.Vector3(0, 0, 1), side = new THREE.Vector3().crossVectors(n, u).normalize().multiplyScalar(h * 0.6);
        const tip = a1, b = a1.clone().addScaledVector(u, -h);
        const ar = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a0, a1, tip, b.clone().add(side), tip, b.clone().sub(side)]), new THREE.LineBasicMaterial(mat({})));
        ar.renderOrder = 4.2; grp.add(ar);
        const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
        x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = 'rgba(10,14,22,.85)'; x.strokeText('0', 32, 34); x.fillStyle = '#fff'; x.fillText('0', 32, 34);
        const lb = new THREE.Sprite(new THREE.SpriteMaterial(mat({ map: new THREE.CanvasTexture(cv) })));
        lb.position.copy(a0).addScaledVector(u, -h * 1.2); lb.userData.px = 16; lb.renderOrder = 4.3; grp.add(lb);
      }
      grp.visible = obsShow && !!obsMesh; obsStart = grp; annotations.add(grp);
    }
    render();
  }
  function setObsColors(colors) {
    if (!obsMesh) return;
    const a = obsMesh.geometry.getAttribute('color'); srgbColorsToLinear(colors, a.array); a.needsUpdate = true; render();
  }
  // 설계 점검 표식: ring(원, 화면을 향함) · line(거리선) · tris(새는 면 강조). 깊이 무시(가려도 보임).
  // 단면 평면(clip)은 일부러 적용하지 않는다 — 잘린 쪽에 있는 문제 위치도 보여야 하므로
  const ringTex = new Map();
  // lw = 선 굵기(텍스처 px, 기본 7). 얇은 고리(원설계 LED 위치 등)는 작은 값을 씀(2026-11-11)
  function ringTexture(color, lw = 7) {
    const key = `${color}|${lw}`;
    if (!ringTex.has(key)) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const x = cv.getContext('2d'); x.strokeStyle = `#${color.toString(16).padStart(6, '0')}`; x.lineWidth = lw; x.beginPath(); x.arc(32, 32, 26, 0, 2 * Math.PI); x.stroke();
      ringTex.set(key, new THREE.CanvasTexture(cv));
    }
    return ringTex.get(key);
  }
  function setCheckMarkers(list) {
    // Sprite 기하는 three 가 공유하므로 버리지 않는다(재질만 — 원 텍스처는 ringTex 캐시가 유지)
    if (markers) { annotations.remove(markers); markers.traverse((o) => { if (!o.isSprite) o.geometry?.dispose(); o.material?.dispose(); }); }
    markers = new THREE.Group();
    for (const m of list ?? []) {
      let o;
      if (m.type === 'ring') {
        o = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(m.color, m.thin ? 2.5 : 7), depthTest: false, transparent: true }));
        // dia = 지름(mm, LED 발광면 크기) — 고리 바깥 지름이 그 크기가 되도록(텍스처 원은 가장자리까지 0.92 쯤)
        const s = m.dia > 0 ? m.dia / 0.92 : (model.r * 0.04 * (m.size ?? 12)) / 12; o.scale.set(s, s, s); o.position.set(...m.pos);
      } else if (m.type === 'line') {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([...m.a, ...m.b]), 3));
        o = new THREE.Line(g, new THREE.LineBasicMaterial({ color: m.color, depthTest: false }));
      } else if (m.type === 'arrow') {
        // 화살표: 몸통 선 + 끝 원뿔 머리(길이의 30%)
        const a = new THREE.Vector3(...m.axis).normalize(), L = m.len > 0 ? m.len : 1, hl = 0.3 * L;
        o = new THREE.Group();
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...m.pos), new THREE.Vector3(...m.pos).addScaledVector(a, L - hl)]);
        const shaft = new THREE.Line(g, new THREE.LineBasicMaterial({ color: m.color, clippingPlanes: clip, depthWrite: false, transparent: true })); shaft.renderOrder = 3; o.add(shaft);
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.35 * hl, hl, 12), new THREE.MeshBasicMaterial({ color: m.color, clippingPlanes: clip, depthWrite: false, transparent: true }));
        head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a);
        head.position.set(...m.pos).addScaledVector(a, L - hl / 2); head.renderOrder = 3; o.add(head);
      } else if (m.type === 'tris') {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); g.setIndex(new THREE.BufferAttribute(m.triangles, 1));
        o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: m.opacity ?? 0.5, side: THREE.DoubleSide, depthTest: false }));
      } else continue;
      o.renderOrder = 3; markers.add(o);
    }
    annotations.add(markers); render();
  }

  // 관측면 선택 안내선(2026-11-11): 같은 부품 안에서 면 번호가 바뀌는 경계를 가는 선으로 표시 — 관측면을 고르는 중에만
  let showGuides = false, guide = null;
  const guideMat = new THREE.LineBasicMaterial({ color: 0x5b6472, transparent: true, opacity: 0.45, depthTest: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const segCache = new WeakMap();
  function faceBoundarySegs(p) {
    let s = segCache.get(p);
    if (s) return s;
    s = faceEdges(p.positions, p.triangles, p.faceIds);   // 숫자 표(2026-12-24) — 예전 문자열 열쇠는 큰 도면에서 1.3~2.4초
    segCache.set(p, s);
    return s;
  }
  let guideReq = 0;
  function rebuildGuides() {
    const id = ++guideReq;
    if (guide) { annotations.remove(guide); guide.geometry.dispose(); guide = null; }
    if (!showGuides) return;
    // 아직 안 만든 큰 부품은 화면을 먼저 그리고 한 부품씩(2026-12-24: 큰 도면에서 [선택한 면 변경] 첫 클릭이 0.6초 멈춤) — 다 되면 안내선 표시
    const todo = meshes.filter((m) => m.visible && !segCache.has(partsRef[m.userData.part])).map((m) => partsRef[m.userData.part]);
    if (todo.reduce((a, p) => a + p.triangles.length, 0) > 150000) {
      const step = () => {
        if (id !== guideReq) return;
        const t = performance.now(); while (todo.length && performance.now() - t < 12) faceBoundarySegs(todo.pop());
        if (todo.length) setTimeout(step, 0); else { rebuildGuides(); render(); }
      };
      requestAnimationFrame(() => setTimeout(step, 0)); return;
    }
    const list = meshes.filter((m) => m.visible).map((m) => faceBoundarySegs(partsRef[m.userData.part]));
    const n = list.reduce((a, s) => a + s.length, 0);
    if (!n) return;
    const all = new Float32Array(n);
    let o = 0; for (const s of list) { all.set(s, o); o += s.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    guide = new THREE.LineSegments(g, guideMat); guide.renderOrder = 2; annotations.add(guide);
  }
  // 화면에 그린 카메라로 누른 순간의 광선을 보존한다. 휠·맞춤 직후에는 다음 프레임의 투영이 이미 바뀌었을 수 있다.
  const ray = new THREE.Raycaster();
  ray.layers.enableAll();
  const front = new THREE.Vector3();
  function aim(x, y) {
    const r = canvas.getBoundingClientRect(), cam = displayed ?? camera;
    if (!r.width || !r.height) return false;
    ray.setFromCamera(new THREE.Vector2(2 * (x - r.left) / r.width - 1, 1 - 2 * (y - r.top) / r.height), cam);
    const depth = -front.setFromMatrixColumn(cam.matrixWorld, 2).dot(ray.ray.direction);
    // 원근 카메라의 near/far는 카메라 축 방향 거리다.
    ray.near = cam.near / depth;
    ray.far = cam.far / depth;
    return true;
  }
  function pickPart(filter) {
    const o = ray.ray.origin, d = ray.ray.direction;
    let near = ray.near, far = ray.far;
    // 단면 안에 남은 광선 구간만 검사한다. 잘려 나간 첫 면 뒤의 교차도 BVH로 찾는다.
    if (clip.length) {
      const a = clip[0].distanceToPoint(o), b = clip[0].normal.dot(d);
      if (b > 0) near = Math.max(near, -a / b);
      else if (b < 0) far = Math.min(far, -a / b + 1e-9);
      else if (a < 0) return null;
      if (near > far) return null;
    }
    let best = null;
    for (const m of meshes) {
      const part = m.userData.part, p = partsRef[part];
      if (!m.visible || !p.triangles.length || (filter && !filter(part))) continue;
      const bvh = p.bvh;
      if (bvh && bvh.positions === p.positions && bvh.triangles === p.triangles) {
        const h = intersectRay(bvh, o.x, o.y, o.z, d.x, d.y, d.z, near, far);
        if (h) { far = h.t; best = { part, tri: h.tri, t: far }; }
      } else {
        // 가상 LED 등 원본과 좌표가 다르거나 BVH가 없는 부품만 직접 검사한다.
        const h = ray.intersectObject(m, false).find(x => x.distance >= near && x.distance < far);
        if (h) { far = h.distance; best = { part, tri: h.faceIndex, t: far }; }
      }
    }
    return best;
  }
  const ppFace = pp => pp ? { part: pp.part, face: partsRef[pp.part].faceIds[pp.tri], t: pp.t } : null;
  function obsWins(pp) {
    if (solo || !obsShow) return false;
    // 실제 면은 이미 검사했다. 거리를 띄운 가상 관측면만 표시 위치에서 따로 검사한다.
    if (!lastOver?.screen) return obsPickWins(ppFace(pp), obsSet, null);
    const screen = obsMesh ?? obsFillMesh;
    const hit = screen && ray.intersectObject(screen, false).find(h => !clip.length || clip[0].distanceToPoint(h.point) >= 0);
    return !!hit && (!pp || hit.distance < pp.t);
  }
  const coneHit = () => solo ? null : ray.intersectObjects([...coneMeshes].reverse(), false).find(h => !clip.length || clip[0].distanceToPoint(h.point) >= 0);
  let down = null, rdown = null;
  const movedPast = (p, e, limit) => Math.hypot(e.clientX - p.x, e.clientY - p.y) > limit;
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary) { down = null; return; }
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, parts: partsRef };
    if (e.button === 0) {
      if (!aim(p.x, p.y)) { down = null; return; }
      const cam = displayed ?? camera, h = canvas.getBoundingClientRect().height;
      const size = 2 / (cam.projectionMatrix.elements[5] * h);
      down = { ...p, ray: ray.ray.clone(), near: ray.near, far: ray.far,
        pixel: size, depth: cam.isOrthographicCamera ? 0 : -front.dot(ray.ray.direction) };
    } else if (e.button === 2) rdown = p;
  });
  canvas.addEventListener('pointermove', e => {
    if (rdown?.id === e.pointerId && movedPast(rdown, e, 8)) rdown.dragged = true;
    if (down?.id !== e.pointerId) return;
    if (movedPast(down, e, 4)) down = null;
    else if (e.pointerType === 'mouse' && e.buttons === 1) e.stopImmediatePropagation();
  }, { capture: true });
  canvas.addEventListener('pointercancel', () => { down = rdown = null; });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = rdown; rdown = null;
    if (!onContext || p?.dragged || (p && movedPast(p, e, 8)) || !aim(p?.x ?? e.clientX, p?.y ?? e.clientY)) return;
    // 원뿔과 부품 중 더 가까운 쪽 — 왼쪽 클릭 판정과 같은 규칙(2026-11-11)
    const pp = pickPart(null), cone = coneHit(), ch = coneWins(pp, cone, isPcb) ? cone : null;
    const led = ch ? ch.object.userData.nums[Math.floor(ch.faceIndex / CONE_SEG)] : null;
    const obs = !ch && obsWins(pp);
    const hp = obs && lastOver?.screen ? null : pp?.part ?? null;
    onContext({ obs, part: hp, face: hp != null ? partsRef[hp]?.faceIds?.[pp.tri] ?? null : null, led, x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = down; down = null;
    if (!p || p.id !== e.pointerId || e.button !== 0 || movedPast(p, e, 4) || p.parts !== partsRef) return;
    ray.ray.copy(p.ray); ray.near = p.near; ray.far = p.far;
    if (lowRes) { spinUntil = 0; setLowRes(false); render(); }
    // 빛 원뿔(위에 그려짐)이 먼저 — 선택 모드가 아닐 때만. 선택 원뿔을 앞에 둔다
    // 원뿔과 부품 중 더 가까운 쪽을 고른다(2026-11-11) — 원뿔이 부품 뒤에 있으면 앞 부품이 잡힌다(예전엔 원뿔이 무조건 먼저라 LED 가 자주 잡혔음)
    const pp = pickPart(pickable ? (i) => pickable(i) : null);
    const ch = pickable ? null : coneHit();
    if (coneWins(pp, ch, isPcb)) { onPick({ part: null, face: null, led: ch.object.userData.nums[Math.floor(ch.faceIndex / CONE_SEG)] }); return; }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;   // Shift(Ctrl)+클릭 = 여러 개 고르기(끌면 화면 이동) — 2026-11-06
    if (!pickable && !add && obsWins(pp)) { onPick({ obs: true, ...(lastOver?.screen ? { part: null, face: null } : ppFace(pp)) }); return; }   // 관측면을 눌렀을 때만 관측면(2026-11-30 사용자) — 같은 부품의 다른 면·앞 부품은 부품 선택
    // 선택 모드(pickable 지정)에서는 클릭 광선도 넘긴다 — 빈 곳 클릭이어도 { part: null, face: null, ray } (가까운 LED 맞춤용)
    const rr = { o: ray.ray.origin.toArray(), d: ray.ray.direction.toArray() };
    // 클릭 깊이의 화소당 mm(LED 맞춤 반경용) — 정투영은 깊이와 무관
    const distance = pp?.t ?? Math.max(ray.near, controls.target.clone().sub(ray.ray.origin).dot(ray.ray.direction));
    const wpp = p.depth ? p.pixel * p.depth * distance : p.pixel;
    if (!pp) { onPick(pickable ? { part: null, face: null, ray: rr, worldPerPixel: wpp, add } : null); return; }
    onPick({ part: pp.part, face: partsRef[pp.part].faceIds[pp.tri], ray: rr, worldPerPixel: wpp, add });
  });

  function clearMeshes() {
    stopEdges();
    setLowRes(false);
    for (const m of meshes) {
      scene.remove(m);
      m.geometry.dispose();
      edgeCache.get(m.geometry)?.dispose();
      m.userData.edges?.material.dispose();
    }
    meshes = [];
  }
  // 다 쓴 보기(불러오기 미리보기)의 그래픽 메모리를 돌려줌 — 큰 도면에서 3D 문맥 두 개가 메모리를 나눠 쓰지 않게
  function dispose() { if (rq) { cancelAnimationFrame(rq); rq = 0; } dropProxies(); clearMeshes(); HIDE_MAT.dispose(); for (const m of partMats.values()) m.dispose(); partMats.clear(); renderer.dispose(); renderer.forceContextLoss(); }
  return { dispose, selectedParts, setSolo, setDisplay, setTheme, theme: () => theme, setLightPaths, setXray, xray: () => xray, setLines, lines: () => lines, setObsShow, obsShow: () => obsShow, setDim, setParts, setKinds, setHidden, setSelection, setOverlay, setObsSelected, setLedMark, setPickMode, render, setView, fit, fitAll, viewName: () => viewName, turned: () => isTurned, setSection, setObsSurface, setObsColors, setObsMin, setObsMax, setObsStart, setCheckMarkers };
}
