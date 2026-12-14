// 원본 곡면 STEP 내보내기 Worker(2026-12-14 3-2) — 입력 { sources: [STEP 글], parts: [...] }(brep-step.js) → { type:'done', stepText, how } | { type:'error', message }
import { loadOc } from '../engine/shape/oc-loader.js';
import { brepAssemblyStepText } from './brep-step.js';

self.onmessage = async (ev) => {
  try {
    const oc = await loadOc(), r = brepAssemblyStepText(oc, ev.data);
    self.postMessage({ type: 'done', stepText: r.stepText, how: r.how });
  } catch (e) { self.postMessage({ type: 'error', message: e.message ?? String(e) }); }
};
