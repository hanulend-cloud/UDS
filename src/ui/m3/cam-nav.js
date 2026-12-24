// 3D 화면 조작 공용(주 3D · 전후 비교, 2026-12-24) — TrackballControls 의 회전은 그대로 쓰고 이동·휠 확대만 CAD 처럼 바꾼다.
// 이동: 잡은 곳이 커서를 그대로 따라옴(예전엔 등각 1.4배, 평면은 모델 크기에 따라 0.2~3배로 제각각)
// 휠: 커서 밑이 고정된 채 확대(예전엔 늘 화면 가운데로, 한 칸 3%)
const STEP = Math.log(1.12) / 100;   // 휠 한 칸(100 px) = 12%
// 휠 이벤트 → 보이는 범위 배율(1보다 작으면 확대)
export function wheelScale({ deltaY, deltaMode = 0, ctrlKey = false }) {
  let px = deltaY * (deltaMode === 1 ? 100 / 3 : deltaMode === 2 ? 100 : 1);
  if (ctrlKey && Math.abs(px) < 50) px *= 5;   // 트랙패드 두 손가락 확대 = 작은 값의 ctrl+휠로 들어옴
  return Math.exp(Math.max(-300, Math.min(300, px)) * STEP);
}
// 화면 중심 깊이의 화소당 mm. dist = 카메라 ~ 회전 중심
export const worldPerPx = (cam, dist, h) => (cam.isOrthographicCamera ? (cam.top - cam.bottom) / cam.zoom : 2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / h;
// 화면 중심 → 커서 [오른쪽, 위] mm. pad = 오른쪽 보기 막대가 덮는 폭(중심은 남은 영역 가운데)
export const planeOffset = ({ x, y, w, h, pad = 0 }, wpp) => [(x - (w - pad) / 2) * wpp, (h / 2 - y) * wpp];
// 배율 s 로 바꿀 때 커서 밑이 그대로 있으려면 중심이 옮겨 갈 양
export const zoomStep = (off, s) => [off[0] * (1 - s), off[1] * (1 - s)];
// 끈 화소 → 중심이 옮겨 갈 양 [오른쪽, 위]
export const panShift = (dx, dy, wpp) => [-dx * wpp, dy * wpp];
// 맞춤 단축키 F — 한글 입력 상태('ㄹ')에서도 되고, Ctrl+F(브라우저 찾기)는 아님
export const isFitKey = (e) => !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'KeyF' || e.key === 'f' || e.key === 'F');

// frame(e) = 커서가 있는 화면 { x, y, w, h, pad }(px). onWheel = 그리기 깨우기(움직임 반영은 controls.update 가 함)
export function installNav(controls, canvas, { frame, onWheel }) {
  const axes = () => {
    const cam = controls.object, rt = cam.position.clone(), up = cam.position.clone();
    cam.updateMatrixWorld(); rt.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1);
    return { cam, rt, up, eye: cam.position.clone().sub(controls.target) };
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // 캡처 단계에서 먼저 받아 Trackball 의 휠 처리를 대신함
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.deltaY) return;
    const { cam, rt, up, eye } = axes(), d = eye.length(), f = frame(e);
    let s = wheelScale(e);
    if (cam.isOrthographicCamera) s = cam.zoom / clamp(cam.zoom / s, controls.minZoom, controls.maxZoom);
    else s = clamp(d * s, controls.minDistance, controls.maxDistance) / d;
    const [a, b] = zoomStep(planeOffset(f, worldPerPx(cam, d, f.h)), s);
    controls.target.addScaledVector(rt, a).addScaledVector(up, b);
    if (cam.isOrthographicCamera) { cam.zoom /= s; cam.updateProjectionMatrix(); } else eye.multiplyScalar(s);
    cam.position.copy(controls.target).add(eye);
    onWheel?.();
  }, { capture: true, passive: false });
  // 이동 = 오른쪽 끌기 · Shift/Ctrl + 왼쪽 끌기 · 두 손가락 끌기(두 손가락의 가운데 기준, 2026-12-24). 두 손가락 확대·한 손가락 회전은 Trackball 처리 그대로
  let pan = null; const fingers = new Map();
  const begin = (x, y, e) => { pan = { x, y, dx: 0, dy: 0, h: frame(e).h, on: true }; };
  const move = (x, y) => { if (!pan?.on) return; pan.dx += x - pan.x; pan.dy += y - pan.y; pan.x = x; pan.y = y; };
  const mid = () => { const [a, b] = [...fingers.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size >= 2) begin(...mid(), e); else pan = null;
      return;
    }
    fingers.clear();
    const mod = e.shiftKey || e.ctrlKey;
    if ((e.button === 2 && !mod) || (e.button === 0 && mod)) begin(e.clientX, e.clientY, e); else pan = null;
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') { move(e.clientX, e.clientY); return; }
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size >= 2) move(...mid());
  }, { capture: true });
  const lift = (e) => {   // 남은 이동량은 다음 update 에서 마저 반영
    if (e.pointerType !== 'touch') { move(e.clientX, e.clientY); if (pan) pan.on = false; return; }
    fingers.delete(e.pointerId);
    if (fingers.size >= 2) [pan.x, pan.y] = mid(); else if (pan) pan.on = false;   // 셋 → 둘: 가운데가 바뀌어도 튀지 않게 다시 잡기
  };
  canvas.addEventListener('pointerup', lift, { capture: true });
  canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); pan = null; }, { capture: true });
  controls.panCamera = function () {
    if (!pan || (!pan.dx && !pan.dy)) return;
    const { cam, rt, up, eye } = axes(), [a, b] = panShift(pan.dx, pan.dy, worldPerPx(cam, eye.length(), pan.h));
    pan.dx = pan.dy = 0;
    controls.target.addScaledVector(rt, a).addScaledVector(up, b);   // 카메라 위치는 update 가 target + 거리로 맞춤
  };
}
