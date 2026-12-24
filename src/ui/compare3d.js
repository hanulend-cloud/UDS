// 최적화 전후 3D 상하 비교(2026-12-15 사용자) — 3D 화면 위에 덮어 위 = 이전, 아래 = 이후. 카메라 하나를 둘이 같이 써서 돌리기·확대가 늘 같음.
// 자료 = m3/compare-pair.js(comparePair). 주 3D 화면과 따로 그려서 숨김·선택·단면 같은 보기 상태를 건드리지 않음. 닫으면 그래픽 자원을 모두 돌려줌
import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { partLook, lineLook, compareOpacity } from './m3/part-look.js';
import { VIEW_DIR, LOOKS, compareBarHtml, oppositeView, baseView } from './m3/view-bar.js';
import { installNav, isFitKey } from './m3/cam-nav.js';
import { viewNavItems, showCtxMenu } from './m3/feature-tree.js';

const BG = { light: 0xe6e9ee, dark: 0x0f1420 }, HOT = new THREE.Color(0xff7a1a), LED_C = 0xffcf3f, LED_LINE = 0x8e4fd0, EDGE_C = 0x39445a, GAP = 3;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// host = 3D 칸(.m3-vp) · A·B = { M, parts, leds, ledMeshes } · C = comparePair 결과 · onClose = 닫힌 뒤
export function openCompare3d(host, { A, B, C, onClose = null }) {
  const el = document.createElement('div'); el.className = 'c3d'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '최적화 전후 기구 비교');
  const vals = (k) => C.rows.map((r) => `<span title="${esc(r.tip ?? r.name)}">${esc(r.name)} <b>${esc(r[k])}</b></span>`).join('');
  el.innerHTML = `<canvas></canvas>
    <div class="c3d-cap c3d-a"><b class="c3d-t">이전</b>${vals('a')}</div><div class="c3d-cap c3d-b"><b class="c3d-t">이후</b>${vals('b')}</div>
    <div class="c3d-dim" data-d="a"></div><div class="c3d-dim" data-d="b"></div>
    <div class="c3d-btn">${C.note ? `<span class="c3d-note">${esc(C.note)}</span>` : ''}<button type="button" data-c="focus" title="${C.focus.kind === 'shape' ? '두께가 가장 많이 바뀐 자리를 크게' : '바뀐 부분을 크게'}">변경 부위</button><button type="button" data-c="all" title="기구 전체를 화면에 맞춤">전체</button><button type="button" data-c="close" title="비교 닫기 (Esc)">✕ 닫기</button></div>
    <div class="m3-views c3d-views">${compareBarHtml()}</div>`;
  host.appendChild(el);
  const cv = el.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1); renderer.autoClear = false;
  const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 1e5), junk = [], keep = (x) => (junk.push(x), x), V3 = (a) => new THREE.Vector3(...a);
  const fp = C.focus.part ?? -1, value = C.focus.kind === 'value';
  const items = [], edgesOf = (p) => { const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.BufferAttribute(p.positions, 3)); g0.setIndex(new THREE.BufferAttribute(p.triangles, 1)); const e = keep(new THREE.EdgesGeometry(g0, 25)); g0.dispose(); return e; };   // items = 모습(강조·실물·투시·선)을 바꿀 부품들
  let look = 'mark', view = null;

  function edgeOf(it) { if (!it.edge) { it.edge = new THREE.LineSegments(edgesOf(it.p), keep(new THREE.LineBasicMaterial({ color: EDGE_C }))); it.sc.add(it.edge); } return it.edge; }   // 모서리 계산은 오래 걸릴 수 있어 쓸 때만
  // 모습 바꾸기 — 주 3D 의 투시·선 설정은 건드리지 않음
  function paint() {
    const lines = look === 'lines', dark = host.dataset.theme === 'dark';
    for (const it of items) {
      const op = compareOpacity({ ...it, look, value }), mt = it.m.material, tr = op < 1;
      if (mt.transparent !== tr) { mt.transparent = tr; mt.needsUpdate = true; }
      mt.opacity = op; mt.depthWrite = !tr; mt.visible = !lines; it.m.renderOrder = tr ? 1 : 0;
      if (lines || it.on) { const c = edgeOf(it).material.color.set(lines ? it.line : EDGE_C); if (lines && dark) c.offsetHSL(0, 0, 0.18); }
      if (it.edge) it.edge.visible = lines || it.on;
    }
  }
  const build = (S, moved, dim, old = null) => {   // old = 이전 부품(윤곽선만 겹쳐 그림)
    const sc = new THREE.Scene(), solid = new THREE.Box3();
    sc.add(new THREE.HemisphereLight(0xffffff, 0xa8b0bd, 1.7)); const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(1, -1, 2); sc.add(sun);
    const mesh = (p, color, it, hot = null) => {
      const g = keep(new THREE.BufferGeometry()), T = p.triangles, P = p.positions, base = new THREE.Color(color), mx = hot ? Math.max(...[hot.reduce((m, v) => Math.max(m, v), 0), 1e-9]) : 0;
      if (hot) {   // 바뀐 면 = 주황(많이 바뀔수록 진하게) — 삼각형마다 색이 달라 꼭짓점을 나눔
        const q = new Float32Array(T.length * 3), col = new Float32Array(T.length * 3), c = new THREE.Color();
        for (let t = 0; t < hot.length; t++) { c.copy(base); if (hot[t] > 0) c.lerp(HOT, 0.35 + 0.65 * Math.sqrt(hot[t] / mx)); for (let k = 0; k < 3; k++) { const i = (3 * t + k) * 3, s = T[3 * t + k] * 3; for (let j = 0; j < 3; j++) q[i + j] = P[s + j]; col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; } }
        g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      } else { g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(T, 1)); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: hot ? 0xffffff : color, vertexColors: !!hot, side: THREE.DoubleSide, roughness: 0.6 })));
      sc.add(m); items.push({ ...it, m, p, sc, edge: null }); return m;
    };
    S.parts.forEach((p, i) => {
      const spec = S.M.parts[i]; if (spec?.role === 'light' || spec?.untrace) return;
      const L = partLook(spec), on = i === fp;
      const m = mesh(p, L.color, { kind: spec?.role === 'pcb' ? 'pcb' : spec?.material?.kind, op0: L.opacity, on, line: lineLook(spec) }, on ? moved : null); solid.expandByObject(m);
      if (on) edgeOf(items[items.length - 1]);
    });
    if (old) { const l = new THREE.LineSegments(edgesOf(old), keep(new THREE.LineBasicMaterial({ color: 0xff7a1a }))); l.renderOrder = 3; sc.add(l); }
    if (S.ledMeshes?.length) for (const p of S.ledMeshes) mesh(p, LED_C, { kind: 'led', on: false, line: LED_LINE });
    else if (S.leds.length) { const g = keep(new THREE.SphereGeometry(0.8, 14, 10)), mt = keep(new THREE.MeshStandardMaterial({ color: LED_C, emissive: 0x6b5200 })); for (const p of S.leds) { const m = new THREE.Mesh(g, mt); m.position.set(...p); sc.add(m); } }
    if (dim) {   // 치수선 — 부품 앞으로 보이게(가려지지 않음)
      const a = V3(dim.p), b = V3(dim.q), t = V3(C.focus.along).multiplyScalar(C.focus.half * 0.1), pts = [a, b, a.clone().sub(t), a.clone().add(t), b.clone().sub(t), b.clone().add(t)];
      const l = new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(pts)), keep(new THREE.LineBasicMaterial({ color: 0x111827, depthTest: false }))); l.renderOrder = 5; sc.add(l);
    }
    return { sc, solid };
  };
  const top = build(A, C.moved?.before ?? null, C.dim?.before), bot = build(B, C.moved?.after ?? null, C.dim?.after, C.focus.kind === 'shape' ? A.parts[fp] : null);
  const all = top.solid.clone().union(bot.solid), allS = all.getBoundingSphere(new THREE.Sphere());

  const controls = new TrackballControls(cam, cv); controls.staticMoving = true; controls.rotateSpeed = 2.5; controls.zoomSpeed = 1.2; controls.panSpeed = 0.8; controls.keys = ['', '', ''];
  let W = 1, H = 1, half = 1, pad = 0, raf = 0, dead = false;
  const bar = el.querySelector('.c3d-views'), dims = [...el.querySelectorAll('.c3d-dim')];
  function draw() {
    if (dead) return;
    const d = cam.position.distanceTo(allS.center); cam.near = Math.max(allS.radius / 2000, d - 1.5 * allS.radius); cam.far = d + 1.5 * allS.radius; cam.updateProjectionMatrix();
    renderer.setScissorTest(false); renderer.setClearColor(0x7a8598); renderer.clear(); renderer.setScissorTest(true); renderer.setClearColor(BG[host.dataset.theme === 'dark' ? 'dark' : 'light']);
    [[top, H - half], [bot, 0]].forEach(([s, y]) => { renderer.setViewport(0, y, W, half); renderer.setScissor(0, y, W, half); renderer.clear(); renderer.render(s.sc, cam); });
    if (C.dim) [[C.dim.before, 0], [C.dim.after, H - half]].forEach(([m, y0], k) => {   // 치수 글자 = 치수선 오른쪽
      const p = V3(m.p).add(V3(m.q)).multiplyScalar(0.5).project(cam), x = (p.x * 0.5 + 0.5) * W, y = (0.5 - p.y * 0.5) * half, vis = p.z < 1 && x > 0 && x < W - 20 && y > 0 && y < half;
      dims[k].hidden = !vis; dims[k].textContent = `${m.sum.toFixed(C.fine ? 2 : 1)} mm`; dims[k].style.transform = `translate(${(x + 10).toFixed(1)}px, ${(y0 + y - 11).toFixed(1)}px)`;
    }); else for (const x of dims) x.hidden = true;
  }
  const place = (c, h, dir, up) => { const tv = Math.tan((cam.fov * Math.PI) / 360); controls.target.copy(c); cam.up.copy(up).normalize(); cam.position.copy(c).addScaledVector(dir.clone().normalize(), h / tv); cam.lookAt(c); dir0.copy(dir).normalize(); controls.maxDistance = (allS.radius * 20) / tv; controls.update(); noteTurn(); draw(); };
  // 평면 시점 = 주 3D 처럼 원근 없이(화각 1° 로 멀리서 봄 — 카메라를 바꾸지 않아도 정투영과 거의 같음). 이동 속도는 화각에 맞춤
  let turned = false; const dir0 = new THREE.Vector3();   // 돌리면 방향 단추 켜짐 해제(주 3D 와 같음)
  const noteTurn = () => { const t = cam.position.clone().sub(controls.target).normalize().dot(dir0) < 0.99999; if (t !== turned) { turned = t; sync(); } };
  const lens = (flat) => { cam.fov = flat ? 1 : 20; controls.panSpeed = 0.8 * Math.tan((cam.fov * Math.PI) / 360) / Math.tan(Math.PI / 18); cam.updateProjectionMatrix(); };
  const focus = () => { view = null; lens(false); sync(); place(V3(C.focus.center), C.focus.half, V3(C.focus.dir), V3(C.focus.up)); };
  const fitAll = () => { const up = V3(C.focus.up), d = V3(C.focus.dir); view = null; lens(false); sync(); fitDir(d.addScaledVector(up, 0.6 * (Math.sign(d.dot(up)) || 1)), up); };
  const fitKeep = () => { if (turned) view = null; fitDir(cam.position.clone().sub(controls.target), cam.up.clone()); sync(); };   // 보는 방향은 그대로
  function setView(k) { const d = V3(VIEW_DIR[k]); view = k; lens(k !== 'iso'); sync(); fitDir(d, new THREE.Vector3(...(Math.abs(d.z) > 0.99 ? [0, 1, 0] : [0, 0, 1]))); }
  function setLook(k) { look = k; paint(); sync(); draw(); }
  function sync() {
    const on = (b, v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); };
    bar.querySelectorAll('[data-view]').forEach((b) => on(b, !turned && b.dataset.view === baseView(view)));
    bar.querySelectorAll('[data-look]').forEach((b) => on(b, b.dataset.look === look));
    const f = bar.querySelector('[data-flip]'); f.disabled = !oppositeView(view); on(f, !turned && !!view && baseView(view) !== view);
  }
  function fitDir(dir, up) {   // 상자 여덟 꼭짓점이 화각 안에 드는 가장 가까운 거리
    dir = dir.clone().normalize(); const rt = up.clone().cross(dir).normalize(), v = dir.clone().cross(rt), c = all.getCenter(new THREE.Vector3()), tv = Math.tan((cam.fov * Math.PI) / 360) / 1.15, th = tv * ((W - pad) / half);
    let dist = 1; for (let k = 0; k < 8; k++) { const p = new THREE.Vector3(k & 1 ? all.max.x : all.min.x, k & 2 ? all.max.y : all.min.y, k & 4 ? all.max.z : all.min.z).sub(c), z = p.dot(dir); dist = Math.max(dist, z + Math.abs(p.dot(rt)) / th, z + Math.abs(p.dot(v)) / tv); }
    place(c, dist * Math.tan((cam.fov * Math.PI) / 360), dir, up);
  }
  function resize() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h || dead) return;
    W = w; H = h; half = Math.floor((h - GAP) / 2); renderer.setSize(w, h, false); pad = Math.round(Math.min(bar.offsetWidth ? bar.offsetWidth + 18 : 0, w * 0.4));
    cam.aspect = (w + pad) / half; cam.setViewOffset(w + pad, half, pad, 0, w, half); cam.updateProjectionMatrix();   // 가운데 = 오른쪽 보기 막대를 뺀 영역의 가운데
    controls.handleResize(); draw();
  }
  const ro = new ResizeObserver(resize); ro.observe(el);
  const mo = new MutationObserver(() => { paint(); draw(); }); mo.observe(host, { attributes: true, attributeFilter: ['data-theme'] });   // 밝게/어둡게
  controls.minDistance = 0.5; controls.addEventListener('change', () => { noteTurn(); draw(); });
  let until = 0; const tick = () => { controls.update(); raf = performance.now() < until ? requestAnimationFrame(tick) : 0; }, wake = (ms) => { until = ms === Infinity ? Infinity : performance.now() + ms; if (!raf) raf = requestAnimationFrame(tick); };
  controls.addEventListener('start', () => wake(Infinity)); controls.addEventListener('end', () => wake(200));
  installNav(controls, cv, {   // 주 3D 와 같은 이동·휠 확대 — 위·아래 두 화면은 각각의 칸 기준
    frame: (e) => { const r = cv.getBoundingClientRect(), y = e.clientY - r.top; return { x: e.clientX - r.left, y: y > half ? y - (H - half) : y, w: W, h: half, pad }; },
    onWheel: () => wake(200),
  });
  function close() {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); controls.dispose(); window.removeEventListener('keydown', onKey, true);
    for (const x of junk) x.dispose(); renderer.dispose(); renderer.forceContextLoss(); el.remove(); onClose?.();
  }
  const onKey = (e) => {
    if (document.querySelector('.m3-ctx')) return;   // 우클릭 메뉴가 열려 있으면 메뉴가 먼저
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (isFitKey(e) && !e.target.closest?.('input, textarea, select, [contenteditable]')) { e.stopPropagation(); fitKeep(); }
  };
  window.addEventListener('keydown', onKey, true);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.view) setView(d.view); else if (d.look) setLook(d.look); else if ('fit' in d) fitKeep(); else if ('flip' in d) setView(oppositeView(view));
  });
  // 우클릭 메뉴(주 3D 와 같은 시점·투시·선) — 오른쪽 끌기(화면 이동) 뒤에는 열지 않음
  let dn = null; cv.addEventListener('pointerdown', (e) => { if (e.button === 2) dn = [e.clientX, e.clientY]; }, true);
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault(); if (dn && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 8) return;
    const menu = viewNavItems({ view: view ?? '' }).filter((x) => x.k !== 'xray' && x.k !== 'lines').concat(LOOKS.filter(([k]) => k !== look).map(([k, s], i) => ({ k: `look:${k}`, label: `보기: ${s}`, sep: !i })));
    showCtxMenu(document, e.clientX, e.clientY, menu, (k) => (k === 'fitAll' ? fitKeep() : k.startsWith('view:') ? setView(k.slice(5)) : setLook(k.slice(5))), host.closest('#mech3d-wrap') ?? document.body);
  });
  el.addEventListener('click', (e) => { const k = e.target.closest('[data-c]')?.dataset.c; if (k === 'focus') focus(); else if (k === 'all') fitAll(); else if (k === 'close') close(); });
  paint(); resize(); focus();
  return { close, el };
}
