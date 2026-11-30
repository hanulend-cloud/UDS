// 3D 글자 겹침 풀기(순수, 2026-11-30 사용자: 가운데 글자 'Milky'·'투명 PC'·'관측면'·'86%' 가 겹쳐 관측면을 가림)
// rects = [{ x, y, w, h, fixed? }] 화면 중심 px(y 아래로 +). 앞에서부터 놓고, 이미 놓인 글자와 겹치면 아래로 민다(고정 글자는 그대로).
// 반환 = 글자마다 아래로 민 px(0 = 그대로)
const GAP = 2;
export function declutter(rects) {
  const placed = [], dy = rects.map(() => 0);
  const order = rects.map((r, k) => k).sort((a, b) => (rects[b].fixed ? 1 : 0) - (rects[a].fixed ? 1 : 0));   // 고정 먼저
  for (const k of order) {
    const r = rects[k];
    let y = r.y;
    if (!r.fixed) {
      for (let guard = 0; guard < 50; guard++) {
        const o = placed.find((p) => Math.abs(p.x - r.x) < (p.w + r.w) / 2 && Math.abs(p.y - y) < (p.h + r.h) / 2);
        if (!o) break;
        y = o.y + (o.h + r.h) / 2 + GAP;   // 겹친 글자 바로 아래로
      }
    }
    dy[k] = y - r.y;
    placed.push({ x: r.x, y, w: r.w, h: r.h });
  }
  return dy;
}
