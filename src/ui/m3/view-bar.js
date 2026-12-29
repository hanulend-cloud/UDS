// 3D 위 보기 막대(2026-11-12 화면 다시 그리기 4단계) — 예전 오른쪽 세로 보기 단추 묶음을 3D 위쪽 가운데 얇은 막대로.
// 단추 data-* 는 예전과 같음(app.js 가 그대로 연결). 반대 방향 = [반대] 단추 하나(지금 방향의 짝)
export const VIEWS = [['top', '평면 (XY)', 'XY', 'bottom', '아래에서 본 평면 (−Z 쪽)'], ['front', '정면 (XZ)', 'XZ', 'back', '뒤에서 본 정면 (+Y 쪽)'], ['side', '측면 (YZ)', 'YZ', 'side2', '반대쪽 측면 (−X 쪽)'], ['iso', '등각', '등각']];
// 시점마다 보는 방향(모델 → 눈) — 주 3D 와 전후 비교가 같이 씀. bottom·back·side2 = 반대쪽(2026-11-06)
export const VIEW_DIR = { top: [0, -1e-3, 1], front: [0, -1, 0], side: [1, 0, 0], iso: [0.7, -1.1, 0.9], bottom: [0, -1e-3, -1], back: [0, 1, 0], side2: [-1, 0, 0] };
const PAIR = Object.fromEntries(VIEWS.filter((v) => v[3]).flatMap(([k, , , r]) => [[k, r], [r, k]]));
export const oppositeView = (v) => PAIR[v] ?? null;
export const baseView = (v) => (VIEWS.some((x) => x[3] === v) ? PAIR[v] : v);
const b = (attr, label, title, pressed) => `<button type="button" ${attr}${pressed != null ? ` aria-pressed="${pressed}"` : ''} title="${title}">${label}</button>`;
const dirGroup = () => `<div class="m3-vb-g">${VIEWS.map(([k, t, s]) => b(`data-view="${k}"`, s, `${t} 보기`)).join('')}${b('data-flip', '⇄ 반대', '지금 방향의 반대쪽에서 보기(평면 ↔ 아래, 정면 ↔ 뒤, 측면 ↔ 반대 측면)', 'false')}</div>`;
// 전후 비교 화면의 모습(2026-12-20 사용자) — 하나만 켜짐. 광경로·관측면은 비교 화면에 없어서 뺌
export const LOOKS = [['mark', '강조', '바뀐 부품만 또렷하게, 나머지는 아주 흐리게'], ['solid', '실물', '모든 부품을 소재 그대로 — 주 3D 화면의 일반 보기와 같음'], ['xray', '투시', '전체 부품 반투명 — 속 구조를 봄'], ['lines', '선', '면을 감추고(투명) 부품마다 외곽선만 표시']];
export const compareBarHtml = (look = 'mark') => dirGroup() + `<div class="m3-vb-g">${b('data-fit', '⤢ 맞춤', '기구 전체를 창에 맞춤 — 보는 방향은 그대로 (F)')}${LOOKS.map(([k, s, t]) => b(`data-look="${k}"`, s, t, String(k === look))).join('')}</div>`;
export function viewBarHtml() {
  return dirGroup()
    + `<div class="m3-vb-g">${b('data-fit', '⤢ 맞춤', '지금 보이는 도면 전체를 창에 맞춤 — 보는 방향은 그대로 (F)&#10;끌기 = 회전 · 오른쪽 끌기(Shift+끌기) = 이동 · 휠 = 커서 쪽으로 확대')}${b('data-solo', '선택만', '부품을 선택하고 누르면 해당 부품만 확대합니다. 다시 누르거나 Esc로 복귀합니다.', 'false')}</div>`
    + `<div class="m3-vb-g">${b('data-solid', '일반', '음영과 보이는 모서리로 외형 확인', 'true')}${b('data-xray', '투시', '앞쪽 부품을 반투명하게 표시해 내부 구조 확인', 'false')}${b('data-lines', '선', '면을 감추고 부품마다 다른 색의 외곽선만 표시 — 부품 구조 확인', 'false')}${b('data-section', '단면', 'X, Y, Z 방향으로 잘라 내부 확인', 'false')}</div>`
    + `<div class="m3-vb-g">${b('data-paths', '광경로', '광경로 화살표 켜기/끄기', 'false')}${b('data-obs', '관측면', '관측면 표시(테두리·화살표·색지도) 보이기/감추기 — 관측면을 고를 때는 늘 보임', 'true')}</div>`
    + `<div class="m3-vb-g">${b('data-theme-toggle', '', '화면 밝게/어둡게(3D 배경 포함)', 'false')}</div>`;
}
// 보기 단추 막대가 캔버스 오른쪽을 덮는 폭 px(순수, 2026-11-30 사용자: 맞춤을 해도 도면 오른쪽이 단추에 가려짐) — 3D 화면 중심·맞춤은 남은 왼쪽 영역 기준.
// 막대 없음·숨김·안 겹침 = 0, 여백 8px, 좁은 창은 캔버스 폭의 40% 까지만
export function rightInset(cv, bar) {
  if (!cv || !bar || !(bar.width > 0)) return 0;
  if (bar.left >= cv.right || bar.right <= cv.left || bar.top >= cv.bottom || bar.bottom <= cv.top) return 0;
  return Math.round(Math.min(cv.right - bar.left + 8, cv.width * 0.4));
}
