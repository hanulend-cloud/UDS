// 3D 기구 부품 소재 → 광학 물성 — spec 2026-10-14 §3.2, §6.1·§6.2(Milky 레벨 = 입자 농도: μs·μa 비례, 위상함수 고정).
// 반환: 불투명 { transmissive:false } / 투과성 { transmissive:true, n, mus, g, mua, phase(null = HG(g)) }
import { l2Material, L2_G, MUA_RESIN, MILKY_UI_MAX } from '../l2/material.js';
import { musRFromMilky } from '../l2/milky.js';
import { presetMaterial, presetOptics, truncatePhase, thetaCFor, milkyEff, clearResinMua, beadMaterial, beadOptics } from '../l2/mie-preset.js';

// 일반 Milky = 기본 비드 Mie + 델타 절단(spec 2026-11-20 §3.4) — 위상함수·g 는 비드마다 하나(Milky 는 μs·μa 만 바꿈 → 재가중 최적화 유지)
const cutCache = new Map();
function presetCut(key, g, deg) { const k = `${key}|${deg}`; if (!cutCache.has(k)) cutCache.set(k, truncatePhase(presetOptics(key).phase, g, deg)); return cutCache.get(k); }
// 사용자 Milky(비드 사양) — 비드 광학 객체마다 절단 결과 기억
const beadCut = new WeakMap();
function beadCutOf(opt, deg) { let m = beadCut.get(opt); if (!m) beadCut.set(opt, m = new Map()); if (!m.has(deg)) m.set(deg, truncatePhase(opt.phase, opt.g, deg)); return m.get(deg); }
import { particleOptics } from '../l2/mie.js';
import { materialN, clearMua } from './materials.js';

// 표의 수직 입사 행(μ = cosθ 가 1 에 가장 가까운 각도 행)
export function normalRow(table) {
  const R = table.grids.rows; let best = 0;
  for (let k = 0; k < table.angleRows; k++) if (Math.abs(R[k] - 1) < Math.abs(R[best] - 1)) best = k;
  return best;
}

const phaseCache = new Map();
function miePhaseOf(ent) {
  const p = ent.particle, key = `${ent.id}|${p.d_um}|${p.nP}|${ent.n}|${p.lambda_um ?? 0.55}`;
  if (!phaseCache.has(key)) {
    phaseCache.set(key, particleOptics({ d_um: p.d_um, nP: p.nP, nH: ent.n, lambda_um: p.lambda_um ?? 0.55 }).phase);
  }
  return phaseCache.get(key);
}

function whiteTransMusR(table, T, tRef, n) {
  const row = normalRow(table), Tof = (musR) => { const q = table.query(musR * tRef, L2_G, n, row, 0); return q.Tb + q.Ts; };
  if (Tof(0) <= T) return 0;
  let lo = Math.log(1e-6), hi = Math.log(1e4);
  for (let i = 0; i < 80; i++) { const mid = 0.5 * (lo + hi); if (Tof(Math.exp(mid)) > T) lo = mid; else hi = mid; }
  return Math.exp(0.5 * (lo + hi));
}

// thetaC: 절단 각도 고정(재가중 격자 — 기준 Milky 의 구간 각도로 통일해 위상함수·g 를 같게). 없으면 그 Milky 의 구간 각도
export function partOptics(part, { table, db = null, thetaC = null }) {
  const m = part.material;
  if (m.kind === 'opaque') return { transmissive: false };
  const n0 = materialN(m);   // 측정 굴절률(있으면) · 수지 기본값
  if (m.kind === 'clear') {
    return { transmissive: true, n: n0, mus: 0, g: 0, mua: clearMua(m), phase: null };
  }
  if (m.kind === 'whiteTrans') {
    const musR = whiteTransMusR(table, m.T, m.tRef, n0);
    return { transmissive: true, n: n0, mus: musR / (1 - L2_G), g: L2_G, mua: MUA_RESIN, phase: null };
  }
  // milky
  const ent = m.dbId ? db?.get(m.dbId) : null;
  if (!ent) {
    const a = presetMaterial(table, Math.min(m.milky, MILKY_UI_MAX), m.resin);
    if (a.clear) return { transmissive: true, n: n0, mus: 0, g: 0, mua: a.mua, phase: null };   // Milky 0 = 투명 수지
    const t = presetCut(a.preset, a.g, thetaC ?? thetaCFor(a.milky));
    return { transmissive: true, n: n0, mus: a.mus * t.scale, g: t.g, mua: a.mua, phase: t.phase };
  }
  if (ent.model === 'bead') {   // 사용자 Milky — 기본 Milky 와 같은 절단·흡수 규칙, 비드만 다름
    const a = beadMaterial(table, Math.min(m.milky, MILKY_UI_MAX), ent);
    if (a.clear) return { transmissive: true, n: ent.n, mus: 0, g: 0, mua: a.mua, phase: null };
    const t = beadCutOf(beadOptics(ent), thetaC ?? thetaCFor(a.milky));
    return { transmissive: true, n: ent.n, mus: a.mus * t.scale, g: t.g, mua: a.mua, phase: t.phase };
  }
  const mk = milkyEff(Math.min(m.milky, MILKY_UI_MAX));
  if (mk === 0) return { transmissive: true, n: ent.n, mus: 0, g: 0, mua: clearResinMua(m.resin), phase: null };   // Milky 0 = 투명 수지
  const musR = musRFromMilky(table, mk), f = ent.fitted;
  const mua = f.musR > 0 ? MUA_RESIN + Math.max(0, f.mua - MUA_RESIN) * (musR / f.musR) : MUA_RESIN;
  return { transmissive: true, n: ent.n, mus: musR / (1 - f.g), g: f.g, mua, phase: ent.model === 'mie' && ent.particle ? miePhaseOf(ent) : null };
}
