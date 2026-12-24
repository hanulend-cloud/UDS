// 화면을 먼저 그린 뒤 무거운 일(2026-12-24 사용자: 면 선택 지연) — 클릭 강조가 점검·라인 인식을 기다리지 않게.
// later(이름, fn): 다음 그리기 뒤 한 번. 같은 이름을 또 부르면 마지막 것만 · cancel(이름): 취소.
// 화면이 가려져 그리기가 안 와도 0.2초 뒤에는 실행
export function afterPaint(win = globalThis) {
  const jobs = new Map();
  return {
    later(name, fn) {
      jobs.set(name, fn);
      const go = () => { if (jobs.get(name) !== fn) return; jobs.delete(name); fn(); };
      win.requestAnimationFrame(() => win.setTimeout(go, 0)); win.setTimeout(go, 200);
    },
    cancel: (name) => { jobs.delete(name); },
  };
}
// 라인 인식에 보낼 부품 — 관측면이 있는 부품만 메쉬를 넣고 나머지는 빈 메쉬(부품 번호는 그대로)
export function onlyParts(parts, faces) {
  const want = new Set(faces.map((f) => f.part));
  return parts.map((p, i) => (want.has(i) ? p : { positions: new Float32Array(0), triangles: new Uint32Array(0), faceIds: new Int32Array(0), faceCount: 0, volume: 0 }));
}
