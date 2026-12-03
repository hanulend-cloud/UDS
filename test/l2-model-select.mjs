// 소재 모델 선택 규칙: node test/l2-model-select.mjs
// 비드 사양(particle)이 있는 소재는 HG 가 맞더라도 항상 Mie 로 피팅한다 (2026-12-03 사용자 결정 —
// 새 HPA 정의에서 DQ5122 가 HG g 0.70 으로 맞아 버림. 실제 비드 g ≈ 0.99 와 동떨어져 "겉은 Milky, 속은 Mie" 에 어긋남).
import fs from 'node:fs';
import { useMieFor } from '../src/engine/l2/material-fit.js';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fail++; };

ok(useMieFor({ particle: { type: 'PMMA' } }) === true, '비드 사양(PMMA) 있음 → Mie');
ok(useMieFor({}) === false, '비드 사양 없음 → HG');
ok(useMieFor({ particle: { type: '없는비드' } }) === false, '모르는 비드 종류 → HG');

const db = JSON.parse(fs.readFileSync(new URL('../data/materials-db.json', import.meta.url))).entries;
for (const e of db.filter((x) => x.particle)) ok(e.model === 'mie', `DB ${e.name}: 비드 사양 있음 → model mie (현재 ${e.model})`);

console.log(fail ? `${fail} FAIL` : 'l2-model-select all PASS');
process.exitCode = fail ? 1 : 0;
