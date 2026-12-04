// .uds → LightTools 모델 조건표(lt_spec.json): node tools/make-lt-spec.mjs <in.uds> <out.json>
// LightTools 는 .uds 를 못 열므로, 면 단위 광학 조건을 그대로 풀어 쓴다(면은 번호가 아니라 중심·법선·면적으로 찾음).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import initOpenCascade from 'opencascade.js/dist/node.js';
import { unpackBundle } from '../src/ui/project-bundle.js';
import { readStepParts } from '../src/engine/shape/step-import.js';
import { faceInfo } from '../src/engine/mech3d/led-detect.js';
import { migrateMech3d, LED_BODY_FINISH } from '../src/engine/mech3d/defs.js';
import { resolveFinish, clearMua, materialN } from '../src/engine/mech3d/materials.js';
import { presetMaterial, presetOptics, MIE_PRESETS } from '../src/engine/l2/mie-preset.js';
import { particleOptics } from '../src/engine/l2/mie.js';
import { loadTable } from '../test/l2-util.mjs';

const sig = (x, d = 7) => Number(x.toPrecision(d));
const r5 = (x) => { const v = Math.round(x * 1e5) / 1e5; return v === 0 ? 0 : v; };
// LightTools 입력용 농도: UDS 는 로그정규를 ±2.5σ 에서 자르므로, 자르지 않은 로그정규·단일 지름에서 같은 μs 가 되는 값을 따로 냄
function ltDensity(k, mus) {
  const opt = (d) => particleOptics({ d_um: d, nP: k.nP, nH: k.nH, lambda_um: k.lambda_um });
  let w = 0, sg = 0, v = 0, g = 0;
  for (let z = -5; z <= 5.0001; z += 0.05) { const o = opt(k.d_um * Math.exp(k.sigma * z)), q = Math.exp(-0.5 * z * z); w += q; sg += q * o.sigmaS; v += q * o.vol; g += q * o.sigmaS * o.g; }
  const N = mus / (sg / w), one = opt(k.d_um), N1 = mus / one.sigmaS;
  return { fullLognormal: { number_per_mm3: sig(N, 5), volumeFraction: sig(N * (v / w), 5), g: sig(g / sg, 5) }, singleDiameter: { number_per_mm3: sig(N1, 5), volumeFraction: sig(N1 * one.vol, 5), g: sig(one.g, 5) } };
}
const bbox = (P) => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const a = i % 3; min[a] = Math.min(min[a], P[i]); max[a] = Math.max(max[a], P[i]); }
  return { min: min.map(r5), max: max.map(r5) };
};

export async function buildLtSpec(buf) {
  const u = await unpackBundle(new Blob([buf])), doc = JSON.parse(u.text), proj = doc.project ?? doc;
  const M = structuredClone(proj.mech3d ?? proj.mech3dPending);
  if (!M) throw new Error('3D 기구 조건이 없는 .uds');
  M.light = migrateMech3d(M)?.light ?? M.light;
  const warnings = [], texts = {}, files = [];
  for (const f of u.files) {
    const b = Buffer.from(await f.file.arrayBuffer());
    texts[f.role] = b.toString('utf8');
    files.push({ role: f.role, name: f.name, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') });
  }
  if (!texts.mech) throw new Error('.uds 에 기구 STEP 이 없음');
  const oc = await initOpenCascade(), meshes = readStepParts(oc, texts.mech), table = loadTable();
  if (meshes.length !== M.parts.length) throw new Error(`STEP 부품 ${meshes.length} ≠ 조건 ${M.parts.length}`);

  const material = (m, name) => {
    if (m.kind === 'opaque') return { type: 'opaque' };
    if (m.kind === 'clear') return { type: 'transparent', n: materialN(m), absorption_per_mm: sig(clearMua(m)), volumeScatter: 'none', source: { resin: m.resin, transmittance: m.T, thickness_mm: m.tRef } };
    if (m.kind === 'milky' && !m.dbId) {
      const p = presetMaterial(table, m.milky, m.resin);
      if (p.clear) return { type: 'transparent', n: p.n, absorption_per_mm: sig(p.mua), volumeScatter: 'none' };
      const k = MIE_PRESETS[p.preset], o = presetOptics(p.preset);
      return {
        type: 'volumeScatter', n: p.n, absorption_per_mm: sig(p.mua), absorptionNote: 'LightTools 에는 이 값을 바탕 소재 흡수로 넣음(UDS 전체 흡수 = 수지 + 비드 몫)', absorptionResinOnly_per_mm: sig(p.muaResin),
        mie: { particle: k.bead, n_particle: k.nP, k_particle: 0, n_host: k.nH, diameter_um: k.d_um, distribution: 'lognormal', distributionBasis: '개수 기준 · 중앙값 = diameter_um · ln(d) 표준편차 = sigma_ln', sigma_ln: k.sigma, wavelength_um: k.lambda_um,
          volumeFraction: sig(p.phi), weightFraction: sig(p.wt), number_per_mm3: sig(p.mus / (o.sigmaS)), mus_per_mm: sig(p.mus), g: sig(p.g), musReduced_per_mm: sig(p.musR), sizeRange: 'UDS 는 ±2.5σ 까지만 적분', lightToolsInput: ltDensity(k, p.mus), matchRule: 'μs 를 mus_per_mm 에 맞춘다(농도를 조정) — 농도 값보다 μs·g 가 기준' },
        source: { resin: m.resin, milky: m.milky, preset: p.preset },
      };
    }
    warnings.push(`${name}: 소재 '${m.kind}'${m.dbId ? `(DB ${m.dbId})` : ''} 자동 변환 안 됨 — 사람이 확인`);
    return { type: 'manual', raw: m };
  };
  const surface = (f, name) => {
    if (f.kind === 'whiteDiffuse') return { type: 'lambertian', R: f.R, A: sig(1 - f.R), T: 0 };
    if (f.kind === 'gloss') return { type: 'fresnel', scatter: 'none' };
    if (f.kind === 'metal') return { type: 'mirror', R: f.R, A: sig(1 - f.R), T: 0 };
    warnings.push(`${name}: 면 처리 '${f.kind}' 자동 변환 안 됨 — 사람이 확인`);
    return { type: 'manual', raw: f };
  };
  const solid = (m) => m.kind !== 'opaque';
  const parts = M.parts.map((p, i) => {
    const mesh = meshes[i], name = `P${i}`, faces = [];
    for (let f = 0; f < mesh.faceCount; f++) {
      const g = faceInfo(mesh, f);
      const nrm = g.n ?? g.axis ?? g.normal, cen = g.c ?? g.pos ?? g.center;
      const touch = M.contacts.filter((c) => c.mode === 'contact').flatMap((c) => (c.a === i && c.faceA === f ? [{ part: c.b, face: c.faceB, area: c.area }] : c.b === i && c.faceB === f ? [{ part: c.a, face: c.faceA, area: c.area }] : []));
      const wall = solid(p.material) ? touch.filter((t) => !solid(M.parts[t.part].material)) : [];
      const cover = wall.reduce((s, t) => s + t.area, 0) / g.area;
      const face = { udsFace: f, center: cen.map(r5), normal: nrm.map(r5), area_mm2: sig(g.area), property: surface(resolveFinish(p, f), `${name} 면 ${f}`) };
      if (wall.length) {
        face.contactCoverage = sig(cover, 4);
        if (Math.abs(cover - 1) < 1e-3) face.property = { ...surface(resolveFinish(M.parts[wall[0].part], wall[0].face), name), from: `P${wall[0].part} 면 ${wall[0].face} 와 전면 접촉` };
        else warnings.push(`${name} 면 ${f}: 불투명 부품과 일부만 접촉(${(cover * 100).toFixed(1)} %) — 닿은 영역만 나눠서 지정`);
      }
      const oc2 = solid(p.material) ? touch.filter((t) => solid(M.parts[t.part].material)) : [];
      if (oc2.length) face.opticalContactWith = oc2.map((t) => ({ part: t.part, udsFace: t.face, area_mm2: sig(t.area), gap_mm: 0 }));
      if (M.observe.faces.some((o) => o.part === i && o.face === f)) face.observe = true;
      faces.push(face);
    }
    return { id: i, name, udsName: p.name, bbox: bbox(mesh.positions), volume_mm3: sig(mesh.volume), material: material(p.material, name), faces };
  });

  const L = M.light, sources = [], ledParts = [];
  if (L.kind === 'step' && texts.led) {
    const st = L.step, lm = readStepParts(oc, texts.led), on = new Set(st.leds), flux = L.spec.fluxLm > 0 ? L.spec.fluxLm : 1;
    if ([...st.offset, ...st.rot].some((v) => v)) warnings.push('LED STEP 이동/회전이 0 이 아님 — spec.ledPlacement 를 LightTools 에도 적용');
    if (L.spec.model !== 'lambertian' || L.spec.beam !== 120) warnings.push(`LED 배광 ${L.spec.model} ${L.spec.beam}° — 사람이 확인`);
    lm.forEach((m, i) => {
      const role = i === st.pcb ? 'pcb' : on.has(i) ? 'led' : 'other';
      ledParts.push({ id: i, role, bbox: bbox(m.positions), volume_mm3: sig(m.volume), property: role === 'pcb' ? { type: 'lambertian', R: L.pcbR ?? 0.3, T: 0 } : role === 'led' ? { type: 'lambertian', R: LED_BODY_FINISH.R, T: 0 } : { type: 'lambertian', R: 0.5, T: 0 } });
    });
    for (const e of [...st.emitters].sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1])) sources.push({ ledPart: e.part, udsFace: e.face, center: e.pos.map(r5), normal: e.axis.map(r5), xAxis: e.xAxis, size_mm: [L.spec.sizeX, L.spec.sizeY], angular: 'lambertian', flux_lm: flux, fluxAssumed: !(L.spec.fluxLm > 0), wavelength_um: 0.55 });
  } else warnings.push(`광원 '${L.kind}' 자동 변환 안 됨 — 사람이 확인`);

  const obs = M.observe.faces.map((o) => parts[o.part].faces[o.face]);
  if (obs.length !== 1) warnings.push(`관측면 ${obs.length}개 — 수신기를 면마다 만들 것`);
  const of0 = obs[0], part0 = parts[M.observe.faces[0]?.part];
  return {
    schema: 'uds-lt-spec/1', units: 'mm', wavelength_um: 0.55, polarizationTrace: true,
    note: 'LightTools 면 이름·번호는 UDS 와 다름 → center·normal·area_mm2 로 면을 찾을 것. 좌표 = STEP 좌표 그대로(이동·회전 0)',
    files, parts, ledPlacement: L.step ? { offset: L.step.offset, rot: L.step.rot } : null, ledParts, sources,
    receiver: { part: part0?.id, udsFace: of0?.udsFace, center: of0?.center, normal: of0?.normal, partBbox: part0?.bbox, rays: '면 밖으로 나가는 빛만', halfAngle_deg: M.observe.cone, secondHalfAngle_deg: 10, edgeExclude_mm: M.observe.edgeExcl, cell_mm: 1 },
    notTransferable: ['UDS δ-절단(Milky ≤5: 10°, >5: 5°) — LightTools 는 Mie 위상함수 전체', 'UDS 비드 흡수 몫 — 바탕 소재 흡수에 합쳐 넣음'],
    warnings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , inp, out] = process.argv;
  if (!inp || !out) { console.error('사용: node tools/make-lt-spec.mjs <in.uds> <out.json>'); process.exit(1); }
  const s = await buildLtSpec(fs.readFileSync(inp));
  fs.writeFileSync(out, JSON.stringify(s, null, 1) + '\n');
  console.log(`${out}: 부품 ${s.parts.length} · LED 부품 ${s.ledParts.length} · 광원 ${s.sources.length} · 경고 ${s.warnings.length}`);
  s.warnings.forEach((w) => console.log('  경고: ' + w));
}
