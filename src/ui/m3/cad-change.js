// CAD 변경표(순수, 2026-12-14 기구설계자 검토 3-1) — 원래 도면 대비 바뀐 것을 원본 CAD 에 옮기기 쉽게 한 줄씩.
// LED = 개수·피치(led-change.js ledChange) · 부품 = 위치(xform.offset)·크기(xform.scale × 원래 크기 size0)·형상(shapeMod)·소재(처음 지정한 값 matFirst 대비)
import { assumedMaterialText } from '../../engine/mech3d/material-pick.js';
import { DEFAULT_FINISH_CATALOG } from '../../engine/mech3d/housing-led.js';
import { pitchText } from './led-change.js';

const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const sgn = (v) => `${v > 0 ? '+' : '−'}${f1(Math.abs(v))}`;
const SAME = 0.05;   // mm · Milky 이보다 작으면 그대로(반올림 차이)

// 처음 지정한 소재 기억 — 불투명이 아닌 소재가 처음 정해질 때 한 번(자동 Milky 3.0 포함). 이미 기억했으면 그대로. parts 를 바꿈
export function stampMatFirst(parts) {
  for (const p of parts ?? []) if (p?.material && p.material.kind !== 'opaque' && !p.matFirst) p.matFirst = { ...p.material };
  return parts;
}
const matText = (m) => (m?.kind === 'milky' ? `Milky ${f1(m.milky ?? 0)}${m.resin ? ` ${m.resin}` : ''}` : m?.kind === 'clear' ? `투명${m.resin ? ` ${m.resin}` : ''}` : m?.kind === 'whiteTrans' ? '반투과 백색' : '불투명');

// parts[i] = { name, material, matFirst?, xform?, shapeMod? } · size0[i] = 원래 외곽 크기 [x, y, z] mm(없으면 크기 줄 = 배율만) · led = ledChange 결과 | null
// 반환 [{ part, item, orig, cur, delta }] — 바뀐 항목만
export function cadChangeRows({ parts = [], size0 = [], led = null, ranks = new Map(), stepOffset = null }) {
  const rows = [];
  if (stepOffset?.some((v) => Math.abs(v) >= SAME)) {
    const shift = Array.from(stepOffset, (v) => v.toFixed(3)).join(', ');
    rows.push({ part: 'LED STEP', item: '전체 이동 XYZ (mm)', orig: '0, 0, 0', cur: shift, delta: shift });
  }
  if (led?.changed) {
    const po = led.pitchOrig, pc = led.pitchCur, dn = led.nCur - led.nOrig;
    const dp = po?.uniform && pc?.uniform && po.p != null && pc.p != null && Math.abs(pc.p - po.p) >= SAME ? `피치 ${sgn(pc.p - po.p)} mm` : '';
    rows.push({ part: 'LED', item: '개수 · 피치', orig: pitchText(po), cur: pitchText(pc), delta: [dn ? `${dn > 0 ? '+' : '−'}${Math.abs(dn)}개` : '', dp, !dn && !dp && led.moved ? `${led.moved}개 이동` : ''].filter(Boolean).join(' · ') });
  }
  if (led?.changed && led.rows) {
    const xyz = (v) => Array.from(v, (x) => x.toFixed(3)).join(', ');
    for (const row of led.rows) {
      if (row.state === 'same' || !row.pos) continue;
      rows.push({ part: `LED ${ranks.get(row.n) ?? row.n + 1}`, item: '발광점 XYZ (mm)',
        orig: row.origPos ? xyz(row.origPos) : '–', cur: xyz(row.pos),
        delta: row.d ? xyz(row.d) : '추가' });
    }
    for (const old of led.removedList ?? []) {
      if (old.pos) rows.push({ part: 'LED', item: '발광점 XYZ (mm)', orig: xyz(old.pos), cur: '–', delta: '제거' });
    }
  }
  parts.forEach((p, i) => {
    const name = p?.name ?? `부품 ${i + 1}`, xf = p?.xform;
    if (p?.ringMod) {
      const m = p.ringMod;
      const dims = (a,b) => a.toFixed(2)+' ~ '+b.toFixed(2);
      for (const [label,old,now] of [
        ['하단 반경',[m.lo,m.hi],m.low],['상단 반경',[m.lo,m.hi],m.high],['높이 Z',[m.b,m.t],m.z]
      ]) {
        if (old.some((v,j)=>Math.abs(now[j]-v)>=SAME))
          rows.push({part:name,item:label+' (mm)',orig:dims(...old),cur:dims(...now),
            delta:label==='높이 Z' ? '두께 '+(now[1]-now[0]).toFixed(2)+' mm' : '폭 '+(now[1]-now[0]).toFixed(2)+' mm'});
      }
    }
    const off = xf?.offset ?? [0, 0, 0];
    if (off.some((v) => Math.abs(v) >= SAME)) {
      const d = off.map((v, k) => (Math.abs(v) >= SAME ? `Δ${'xyz'[k]} ${sgn(v)}` : '')).filter(Boolean).join(' ') + ' mm';
      rows.push({ part: name, item: '위치', orig: '원래 위치', cur: d, delta: d });
    }
    const sc = xf?.scale ?? [1, 1, 1], s0 = size0[i];
    if (sc.some((v) => Math.abs(v - 1) >= 1e-4)) {
      if (s0) {
        const s1 = s0.map((v, k) => v * sc[k]);
        rows.push({ part: name, item: '크기', orig: s0.map(f1).join(' × '), cur: s1.map(f1).join(' × '), delta: s1.map((v, k) => (Math.abs(v - s0[k]) >= SAME ? `${'xyz'[k]} ${sgn(v - s0[k])}` : '')).filter(Boolean).join(' ') + ' mm' });
      } else rows.push({ part: name, item: '크기', orig: '배율 1', cur: sc.map((v) => `×${v.toFixed(3)}`).join(' '), delta: '' });
    }
    if (p?.shapeMod) {
      const labels = { dt: '두께 변화', h: '국부 높이', R: 'R', e: '끝단 변화', c: '폭 가장자리 변화' };
      const dims = Object.entries(labels)
        .filter(([key]) => Number.isFinite(p.shapeMod[key]) && p.shapeMod[key] !== 0)
        .map(([key, label]) => `${label} ${p.shapeMod[key].toFixed(3)} mm`);
      rows.push({ part: name, item: '형상', orig: '원본', cur: '입광면 변경',
        delta: [...dims, '상세 단면은 STEP 참조'].join(' · ') });
    }
    if (p?.matAuto) rows.push({ part: name, item: '가정한 소재', orig: '–', cur: assumedMaterialText(p, DEFAULT_FINISH_CATALOG), delta: '실제 사양 확인 필요' });
    const m0 = p?.matFirst, m1 = p?.material;
    if (m0 && m1) {
      if (m0.kind !== m1.kind || (['clear', 'milky'].includes(m0.kind) && m0.resin !== m1.resin)) rows.push({ part: name, item: '소재', orig: matText(m0), cur: matText(m1), delta: '' });
      else if (m1.kind === 'milky' && Math.abs((m1.milky ?? 0) - (m0.milky ?? 0)) >= SAME) rows.push({ part: name, item: 'Milky', orig: f1(m0.milky ?? 0), cur: f1(m1.milky ?? 0), delta: sgn((m1.milky ?? 0) - (m0.milky ?? 0)) });
    }
  });
  return rows;
}
// TXT(탭 구분, 엑셀에서 열기 = 데이터 › 텍스트/CSV · UTF-8 · 탭)
export function cadChangeTxt(rows, title = '') {
  const head = [`# UDS CAD 변경표${title ? ` — ${title}` : ''} · 원래 도면 대비(소재 = 처음 지정한 값 대비) · 원본 CAD 에 옮겨 반영`, '부품\t항목\t원래\t지금\t변경량'];
  if (!rows.length) return [...head, '# 변경 없음'].join('\n') + '\n';
  if (rows.some((r) => r.item === '발광점 XYZ (mm)')) {
    head.unshift('# LED 번호는 현재 배치 기준 · 원래 발광점은 가까운 위치로 추정 · STEP 전체 이동은 별도 표시 · 좌표와 이동량 순서 X, Y, Z');
  }
  return [...head, ...rows.map((r) => [r.part, r.item, r.orig, r.cur, r.delta].join('\t'))].join('\n') + '\n';
}
