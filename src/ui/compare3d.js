// 최적화 전후 3D 상하 비교(2026-12-15 사용자) — 3D 화면 위에 덮어 위 = 이전, 아래 = 이후. 카메라 하나를 둘이 같이 써서 돌리기·확대가 늘 같음.
// 자료 = m3/compare-pair.js(comparePair). 주 3D 화면과 따로 그려서 숨김·선택·단면 같은 보기 상태를 건드리지 않음. 닫으면 그래픽 자원을 모두 돌려줌
import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { partLook } from './m3/part-look.js';

const BG = { light: 0xe6e9ee, dark: 0x0f1420 }, HOT = new THREE.Color(0xff7a1a), LED_C = 0xffcf3f, GHOST = 0.1, GAP = 3;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// host = 3D 칸(.m3-vp) · A·B = { M, parts, leds, ledMeshes } · C = comparePair 결과 · onClose = 닫힌 뒤
export function openCompare3d(host, { A, B, C, onClose = null }) {
  const el = document.createElement('div'); el.className = 'c3d'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '최적화 전후 기구 비교');
  const vals = (k) => C.rows.map((r) => `<span title="${esc(r.tip ?? r.name)}">${esc(r.name)} <b>${esc(r[k])}</b></span>`).join('');
  el.innerHTML = `<canvas></canvas>
    <div class="c3d-cap c3d-a"><b class="c3d-t">이전</b>${vals('a')}</div><div class="c3d-cap c3d-b"><b class="c3d-t">이후</b>${vals('b')}</div>
    <div class="c3d-dim" data-d="a"></div><div class="c3d-dim" data-d="b"></div>
    <div class="c3d-btn">${C.note ? `<span class="c3d-note">${esc(C.note)}</span>` : ''}<button type="button" data-c="focus" title="${C.focus.kind === 'shape' ? '두께가 가장 많이 바뀐 자리를 크게' : '바뀐 부분을 크게'}">변경 부위</button><button type="button" data-c="all" title="기구 전체를 화면에 맞춤">전체</button><button type="button" data-c="close" title="비교 닫기 (Esc)">✕ 닫기</button></div>`;
  host.appendChild(el);
  const cv = el.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1); renderer.autoClear = false;
  const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 1e5), junk = [], keep = (x) => (junk.push(x), x), V3 = (a) => new THREE.Vector3(...a);
  const fp = C.focus.part ?? -1;

  const build = (S, moved, dim, old = null) => {   // old = 이전 부품(윤곽선만 겹쳐 그림)
    const sc = new THREE.Scene(), solid = new THREE.Box3();
    sc.add(new THREE.HemisphereLight(0xffffff, 0xa8b0bd, 1.7)); const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(1, -1, 2); sc.add(sun);
    const mesh = (p, color, opacity, hot = null) => {
      const g = keep(new THREE.BufferGeometry()), T = p.triangles, P = p.positions, base = new THREE.Color(color), mx = hot ? Math.max(...[hot.reduce((m, v) => Math.max(m, v), 0), 1e-9]) : 0;
      if (hot) {   // 바뀐 면 = 주황(많이 바뀔수록 진하게) — 삼각형마다 색이 달라 꼭짓점을 나눔
        const q = new Float32Array(T.length * 3), col = new Float32Array(T.length * 3), c = new THREE.Color();
        for (let t = 0; t < hot.length; t++) { c.copy(base); if (hot[t] > 0) c.lerp(HOT, 0.35 + 0.65 * Math.sqrt(hot[t] / mx)); for (let k = 0; k < 3; k++) { const i = (3 * t + k) * 3, s = T[3 * t + k] * 3; for (let j = 0; j < 3; j++) q[i + j] = P[s + j]; col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; } }
        g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      } else { g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(T, 1)); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: hot ? 0xffffff : color, vertexColors: !!hot, side: THREE.DoubleSide, roughness: 0.6, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })));
      m.renderOrder = opacity < 1 ? 1 : 0; sc.add(m); return m;
    };
    S.parts.forEach((p, i) => {
      const spec = S.M.parts[i]; if (spec?.role === 'light' || spec?.untrace) return;
      const L = partLook(spec), on = i === fp;
      const m = mesh(p, L.color, on ? (C.focus.kind === 'value' ? Math.max(0.5, L.opacity) : 1) : GHOST, on ? moved : null); solid.expandByObject(m);
      if (on) { const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.BufferAttribute(p.positions, 3)); g0.setIndex(new THREE.BufferAttribute(p.triangles, 1)); sc.add(new THREE.LineSegments(keep(new THREE.EdgesGeometry(g0, 25)), keep(new THREE.LineBasicMaterial({ color: 0x39445a })))); g0.dispose(); }
    });
    if (old) { const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.BufferAttribute(old.positions, 3)); g0.setIndex(new THREE.BufferAttribute(old.triangles, 1)); const l = new THREE.LineSegments(keep(new THREE.EdgesGeometry(g0, 25)), keep(new THREE.LineBasicMaterial({ color: 0xff7a1a }))); l.renderOrder = 3; sc.add(l); g0.dispose(); }
    if (S.ledMeshes?.length) for (const p of S.ledMeshes) mesh(p, LED_C, 1);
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
  let W = 1, H = 1, half = 1, raf = 0, dead = false;
  const dims = [...el.querySelectorAll('.c3d-dim')];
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
  const place = (c, h, dir, up) => { const tv = Math.tan((cam.fov * Math.PI) / 360); controls.target.copy(c); cam.up.copy(up).normalize(); cam.position.copy(c).addScaledVector(dir.clone().normalize(), h / tv); cam.lookAt(c); controls.update(); draw(); };
  const focus = () => place(V3(C.focus.center), C.focus.half, V3(C.focus.dir), V3(C.focus.up));
  function fitAll() {   // 상자 여덟 꼭짓점이 화각 안에 드는 가장 가까운 거리
    const up = V3(C.focus.up), dir = V3(C.focus.dir).addScaledVector(up, 0.6 * (Math.sign(V3(C.focus.dir).dot(up)) || 1)).normalize(), rt = up.clone().cross(dir).normalize(), v = dir.clone().cross(rt), c = all.getCenter(new THREE.Vector3()), tv = Math.tan((cam.fov * Math.PI) / 360) / 1.15, th = tv * cam.aspect;
    let dist = 1; for (let k = 0; k < 8; k++) { const p = new THREE.Vector3(k & 1 ? all.max.x : all.min.x, k & 2 ? all.max.y : all.min.y, k & 4 ? all.max.z : all.min.z).sub(c), z = p.dot(dir); dist = Math.max(dist, z + Math.abs(p.dot(rt)) / th, z + Math.abs(p.dot(v)) / tv); }
    place(c, dist * Math.tan((cam.fov * Math.PI) / 360), dir, up);
  }
  function resize() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h || dead) return;
    W = w; H = h; half = Math.floor((h - GAP) / 2); renderer.setSize(w, h, false); cam.aspect = w / half; cam.updateProjectionMatrix(); controls.handleResize(); draw();
  }
  const ro = new ResizeObserver(resize); ro.observe(el);
  const mo = new MutationObserver(draw); mo.observe(host, { attributes: true, attributeFilter: ['data-theme'] });   // 밝게/어둡게
  controls.minDistance = 0.5; controls.addEventListener('change', draw);
  let until = 0; const tick = () => { controls.update(); raf = performance.now() < until ? requestAnimationFrame(tick) : 0; }, wake = (ms) => { until = ms === Infinity ? Infinity : performance.now() + ms; if (!raf) raf = requestAnimationFrame(tick); };
  controls.addEventListener('start', () => wake(Infinity)); controls.addEventListener('end', () => wake(200)); cv.addEventListener('wheel', () => wake(200), { passive: true });
  function close() {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); controls.dispose(); window.removeEventListener('keydown', onKey, true);
    for (const x of junk) x.dispose(); renderer.dispose(); renderer.forceContextLoss(); el.remove(); onClose?.();
  }
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { const k = e.target.closest('[data-c]')?.dataset.c; if (k === 'focus') focus(); else if (k === 'all') fitAll(); else if (k === 'close') close(); });
  resize(); focus();
  return { close, el };
}
