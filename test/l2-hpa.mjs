// HPA 정의 검사: node test/l2-hpa.mjs
// HPA = 산란광 분포의 반광각(데이터시트 정의). 산란되지 않은 직진광(Tb)은 빼고 계산한다 (2026-12-03 사용자 결정).
// 소재 피팅(fit.js)도 같은 정의 — 실측소재 DB 는 새 기준으로 재피팅(node tools/fit-db.mjs).
import { hpaStats, hpaDeg } from '../src/engine/l2/slab-table.js';
import { N_ANG, angEdgeDeg } from '../src/engine/l2/mc-slab.js';
import { predictSample } from '../src/engine/l2/fit.js';
import { loadTable } from './l2-util.mjs';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fail++; };

// 램버시안 산란광: 각 구간 파워 ∝ ∫cosθ·sinθ dθ = (sin²θ₁ − sin²θ₀)/2 → HPA 60°
const D = Math.PI / 180;
const ang = Float64Array.from({ length: N_ANG }, (_, k) => {
  const a = Math.min(angEdgeDeg(k), 90) * D, b = Math.min(angEdgeDeg(k + 1), 90) * D;
  return Math.sin(b) ** 2 - Math.sin(a) ** 2;
});
const s = ang.reduce((x, y) => x + y, 0);
for (let k = 0; k < N_ANG; k++) ang[k] /= s;

const withTb = { Tb: 0.3, Ts: 0.5, ang, nScat: Infinity };
const noTb = { Tb: 0, Ts: 0.5, ang, nScat: Infinity };

const h = hpaStats(withTb).hpa;
ok(Math.abs(h - 60) < 3, `직진광 30%가 있어도 HPA는 산란광 기준 ≈ 60° (값 ${h.toFixed(1)}°)`);
ok(Math.abs(h - hpaStats(noTb).hpa) < 1e-9, '직진광 유무와 무관하게 같은 HPA');
ok(Math.abs(hpaDeg(withTb) - h) < 1e-9, 'hpaDeg 도 같은 정의');

// 소재 피팅의 예측 HPA 도 같은 정의(2026-12-03: 기존 확산 데이터 모두 새 기준으로 재피팅)
const p = predictSample(loadTable(), { musR: 0.0466, g: 0.9, n: 1.586, mua: 0.001 }, 2);
ok(p.q.Tb > 0.1 && p.hpa > 5, `피팅 예측 HPA 도 직진광 제외 (Tb ${(p.q.Tb * 100).toFixed(0)}%, HPA ${p.hpa.toFixed(1)}°)`);
ok(Math.abs(p.hpa - hpaStats(p.q).hpa) < 1e-9, '피팅 예측 HPA = hpaStats 기본 정의');

ok(hpaStats({ Tb: 0.9, Ts: 0, ang: new Float64Array(N_ANG), nScat: Infinity }).hpa === 0, '산란광이 없으면 HPA 0');

console.log(fail ? `${fail} FAIL` : 'l2-hpa all PASS');
process.exitCode = fail ? 1 : 0;
