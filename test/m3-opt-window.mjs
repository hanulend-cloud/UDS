// 기구 최적화 창 높이 = 내용(2026-12-19) — 빈 자리 없이, 화면보다 길 때만 안에서 스크롤
import { readFileSync } from 'node:fs';
import { autoY, maxH } from '../src/ui/m3/monitor.js';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
ok(autoY(150, 300, 900, 100) === 150, '다 보이면 제자리');
ok(autoY(600, 500, 900, 100) === 392, '내용이 늘어 아래가 나가면 올림');
ok(autoY(600, 2000, 900, 100) === 100, '아주 길어도 상단 바 아래까지만');
ok(maxH(900, 100) === 792, '최대 높이 = 상단 바 아래 화면');
ok(maxH(900, 100, 300) === 300 && maxH(900, 100, 5000) === 792, '손으로 줄이면 그 높이까지만(넘는 내용은 스크롤)');
const src = readFileSync(new URL('../src/ui/m3/monitor.js', import.meta.url), 'utf8');
ok(/el\.style\.maxHeight/.test(src) && /ResizeObserver/.test(src), '내용이 바뀌면 높이·위치를 다시 맞춤');
process.exit(bad ? 1 : 0);
