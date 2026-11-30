// 관측면 클릭 규칙(2026-11-30 사용자: 관측면을 눌렀을 때만 관측면, 부품의 다른 면을 누르면 그 부품): node test/obs-pick.mjs
import { obsPickWins } from '../src/ui/m3/obs-pick.js';
import { ok, done } from './mech3d-util.mjs';

const obs = new Set(['0|1']);
ok(obsPickWins({ part: 0, face: 1, t: 10 }, obs, { distance: 10 }) === true, '가장 가까운 면 = 관측면 → 관측면');
ok(obsPickWins({ part: 0, face: 2, t: 8 }, obs, { distance: 10 }) === false, '같은 부품의 다른 면(앞쪽) → 부품');
ok(obsPickWins({ part: 3, face: 0, t: 5 }, obs, { distance: 10 }) === false, '앞에 다른 부품 → 그 부품');
ok(obsPickWins({ part: 3, face: 0, t: 50 }, obs, { distance: 20 }) === true, '가상 관측면(거리)이 부품보다 앞 → 관측면');
ok(obsPickWins(null, obs, { distance: 20 }) === true, '부품 없이 가상 관측면만 → 관측면');
ok(obsPickWins({ part: 0, face: 1, t: 10 }, obs, null) === true, '관측면 채움 교차가 없어도 맞힌 면이 관측면이면 → 관측면');
ok(obsPickWins({ part: 3, face: 0, t: 5 }, obs, null) === false && obsPickWins(null, obs, null) === false, '관측면 없음 → 아님');
done();
