// 사용자 Milky 소재(2026-12-02 사용자) — 메인 화면에서 비드 사양(바탕 수지·비드 굴절률·크기)으로 만들어 소재 DB 사용자 항목에 저장.
// 확산 정도(Milky = 농도)는 부품마다. 계산: μs′·흡수 = 같은 수지 기본 비드의 Milky 눈금, g·위상함수 = 이 비드의 Mie(mie-preset beadMaterial).
// 3D 전용(2D L2 목록에는 안 나옴). .uds 에는 도면이 쓰는 항목만 함께 넣고, 열 때 DB 에 없으면 등록.
import { BEADS, HOST } from '../engine/l2/mie-material.js';
import { MIE_PRESETS } from '../engine/l2/mie-preset.js';
import { newId, validateEntry } from './materials-db.js';

export const BEAD_CHOICES = { PMMA: { label: 'PMMA 비드', ...BEADS.PMMA }, silicone: { label: '실리콘 비드', ...BEADS.silicone }, PS: { label: 'PS 비드', ...BEADS.PS } };
export const BEAD_D = { min: 0.2, max: 30 };
export const BEAD_N = { min: 1.3, max: 2.0 };
export const isUserMilky = (e) => e?.model === 'bead';
// 수지별 기본 비드(일반 Milky 와 같은 사양) — 양식 시작값
export const defaultBeadFor = (host) => { const p = MIE_PRESETS[host === 'PMMA' ? 'PMMA' : 'PC']; return { bead: p.bead, d_um: p.d_um }; };

export function nextUserMilkyName(list = []) {
  let k = 0;
  for (const e of list) { const m = /^user_milky_(\d+)$/.exec(e?.name ?? ''); if (m) k = Math.max(k, +m[1]); }
  return `user_milky_${k + 1}`;
}

// f = 양식 값(문자열) { name, host, bead, nP(직접 입력일 때), d_um } · list = 지금 DB 목록 · editId = 수정하는 항목 id(같은 id·만든 날 유지) → { entry } | { error }
export function userMilkyEntry(f, list = [], editId = null) {
  const name = String(f.name ?? '').trim();
  if (!name) return { error: '이름을 넣으세요' };
  if (list.some((e) => e.name === name && e.id !== editId)) return { error: `같은 이름 "${name}" 이 이미 있음` };
  const host = HOST[f.host] ? f.host : null;
  if (!host) return { error: '바탕 수지는 PC 또는 PMMA' };
  const b = BEAD_CHOICES[f.bead], nP = b ? b.nP : +f.nP;
  if (!(nP >= BEAD_N.min && nP <= BEAD_N.max)) return { error: `비드 굴절률은 ${BEAD_N.min}~${BEAD_N.max}` };
  if (Math.abs(nP - HOST[host].n) < 0.005) return { error: '비드 굴절률이 수지와 같으면 빛이 퍼지지 않음' };
  const d = +f.d_um;
  if (!(d >= BEAD_D.min && d <= BEAD_D.max)) return { error: `비드 크기는 ${BEAD_D.min}~${BEAD_D.max} µm` };
  const prev = editId ? list.find((e) => e.id === editId) : null;
  const entry = { id: prev ? prev.id : newId(name), name, status: 'user', model: 'bead', n: HOST[host].n, host,
    particle: { type: b ? f.bead : 'custom', nP, rho: b ? b.rho : 1.2, d_um: d, sigma: 0.25, lambda_um: 0.55 }, created: prev?.created ?? new Date().toISOString().slice(0, 10), ...(prev ? { modified: new Date().toISOString().slice(0, 10) } : {}) };
  const errs = validateEntry(entry);
  return errs.length ? { error: errs.join(', ') } : { entry };
}

// 수정 양식 시작값 — 저장된 항목 → 양식 값
export const userMilkyFormOf = (e) => ({ name: e.name, host: e.host, bead: BEAD_CHOICES[e.particle.type] ? e.particle.type : 'custom', nP: BEAD_CHOICES[e.particle.type] ? '' : e.particle.nP, d_um: e.particle.d_um });
export const beadText = (e) => `${BEAD_CHOICES[e.particle.type]?.label ?? `비드 n ${e.particle.nP}`} ${e.particle.d_um} µm · ${e.host}`;

// .uds 에 넣을 항목 — 부품이 쓰는 사용자 Milky(중복 없이, origin 뺌)
export function usedUserMilky(parts, db) {
  const out = new Map();
  for (const p of parts ?? []) {
    const id = p.material?.kind === 'milky' && p.material.dbId, e = id ? db?.get(id) : null;
    if (isUserMilky(e) && !out.has(id)) { const { origin, ...rest } = e; out.set(id, rest); }
  }
  return [...out.values()];
}
// .uds 를 열 때 — DB 에 없는 항목만 등록(틀린 항목은 무시)
export function restoreUserMilky(entries, db) {
  const added = [];
  for (const e of entries ?? []) {
    if (!isUserMilky(e) || db.get(e.id) || validateEntry(e).length) continue;
    try { db.add(e); added.push(e.id); } catch { /* 공용 DB 와 같은 id 등 */ }
  }
  return { added };
}
