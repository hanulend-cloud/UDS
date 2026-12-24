// 3D 화면 조작(2026-12-24): 끌기 = 커서와 같이 움직임 · 휠 = 커서 쪽으로 확대 · 돌리면 방향 단추 꺼짐 · 전후 비교 창 크기
import { readFileSync } from 'node:fs';
import { wheelScale, worldPerPx, planeOffset, zoomStep, panShift, isFitKey } from '../src/ui/m3/cam-nav.js';
let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
// 휠
ok(near(wheelScale({ deltaY: 100, deltaMode: 0 }) * wheelScale({ deltaY: -100, deltaMode: 0 }), 1), '휠 한 칸 위·아래 = 제자리');
ok(wheelScale({ deltaY: 100, deltaMode: 0 }) > 1.08 && wheelScale({ deltaY: 100, deltaMode: 0 }) < 1.2, '한 칸 = 8~20%');
ok(near(wheelScale({ deltaY: 3, deltaMode: 1 }), wheelScale({ deltaY: 100, deltaMode: 0 }), 0.01), '줄 단위 휠(Firefox)도 같은 양');
ok(wheelScale({ deltaY: 1e5, deltaMode: 0 }) < 1.5, '한 번에 튀지 않게 제한');
ok(wheelScale({ deltaY: 5, deltaMode: 0, ctrlKey: true }) > wheelScale({ deltaY: 5, deltaMode: 0 }), '트랙패드 두 손가락 확대는 더 크게');
// 화소당 mm
ok(near(worldPerPx({ isOrthographicCamera: true, top: 50, bottom: -50, zoom: 2 }, 999, 500), 0.1), '정투영 화소당 mm = 거리와 무관');
ok(near(worldPerPx({ isPerspectiveCamera: true, fov: 90 }, 100, 200), 1), '원근 화소당 mm');
// 커서 자리 — 오른쪽 단추 막대(pad)를 뺀 가운데가 기준
ok(planeOffset({ x: 350, y: 200, w: 800, h: 400, pad: 100 }, 0.5).every((v) => near(v, 0)), '가운데 커서 = 0');
{ // 확대 뒤에도 커서 밑 점이 그대로(정투영·원근 같은 식): 화면 위치 = (점 − 중심)/wpp
  const f = { x: 600, y: 90, w: 800, h: 400, pad: 100 }, wpp = 0.4, o = planeOffset(f, wpp), s = 0.8, z = zoomStep(o, s);
  const o2 = planeOffset(f, wpp * s);
  ok(near(z[0] + o2[0], o[0]) && near(z[1] + o2[1], o[1]), '커서 밑 점 고정');
}
{ const p = panShift(100, 60, 0.4); ok(near(p[0], -40) && near(p[1], 24), '끈 화소만큼 정확히 이동(반대로 카메라)'); }
// F 키 — 한글 입력 상태에서도, 브라우저 찾기(Ctrl+F)와는 겹치지 않게
ok(isFitKey({ key: 'ㄹ', code: 'KeyF' }) && isFitKey({ key: 'f', code: 'KeyF' }) && isFitKey({ key: 'F' }), 'F = 맞춤(한글 상태 포함)');
ok(!isFitKey({ key: 'f', code: 'KeyF', ctrlKey: true }) && !isFitKey({ key: 'g', code: 'KeyG' }), 'Ctrl+F 는 맞춤 아님');
// 연결
const v = src('../src/ui/mech3d-view.js'), c = src('../src/ui/compare3d.js'), a = src('../src/ui/m3/app.js');
ok(/installNav\(controls, canvas/.test(v) && /installNav\(controls, cv/.test(c), '주 3D 와 전후 비교가 같은 조작');
ok(/isFitKey\(e\)/.test(a) && /isFitKey\(e\)/.test(c), 'F 키 판정 공용');
const code = c.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n'), rz = code.match(/function resize\(\) \{[\s\S]*?\n  \}/)[0];
ok(/controls\.handleResize\(\)/.test(rz) && /draw\(\)/.test(rz), '전후 비교: 창 크기가 바뀌면 다시 그림(주석에 묻히지 않음)');
ok(/onTurn/.test(v) && /turned\?\.\(\)/.test(a), '돌리면 방향 단추 켜짐 해제');
ok(/webglcontextrestored/.test(v) && /onRestored: \(\) => \{ setStatus\('3D 화면 복구됨/.test(a), '3D 문맥이 돌아오면 다시 그림');
console.log(fail ? `${fail} FAIL` : 'all PASS'); process.exit(fail ? 1 : 0);
