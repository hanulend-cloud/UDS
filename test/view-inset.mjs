// 3D 보기 단추 막대가 덮는 오른쪽 폭(2026-11-30 사용자: 맞춤을 해도 도면 오른쪽이 보기 단추에 가려짐): node test/view-inset.mjs
import { rightInset } from '../src/ui/m3/view-bar.js';
import { ok, done } from './mech3d-util.mjs';

const cv = { left: 0, right: 700, top: 0, bottom: 500, width: 700 };
ok(rightInset(cv, { left: 630, right: 690, top: 80, bottom: 400, width: 60 }) === 78, '단추 막대 왼쪽 끝부터 캔버스 오른쪽 끝까지 + 여백 8 = 78');
ok(rightInset(cv, null) === 0 && rightInset(cv, { left: 0, right: 0, top: 0, bottom: 0, width: 0 }) === 0, '막대 없음·숨김 = 0');
ok(rightInset(cv, { left: 720, right: 780, top: 80, bottom: 400, width: 60 }) === 0, '캔버스 밖 = 0');
ok(rightInset(cv, { left: 630, right: 690, top: 600, bottom: 700, width: 60 }) === 0, '세로로 안 겹침 = 0');
ok(rightInset({ ...cv, right: 200, width: 200 }, { left: 60, right: 190, top: 80, bottom: 400, width: 130 }) === 80, '좁은 창: 캔버스 폭의 40% 까지만');
done();
