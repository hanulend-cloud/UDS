// 새 도면은 두 입력 중 나중에 지정한 쪽에서 시작한다. 파일을 여는 동작과 되돌리기는 입력으로 보지 않는다.
import { autoMaterialPlan } from '../../engine/mech3d/auto-material.js';

function selection(m) {
  const { kind, step, manual } = m.light;
  const source = kind === 'step' && step
    ? [step.name, step.ref, step.fromMech, step.leds, step.offset, step.rot]
    : kind === 'manual' ? manual : null;
  return JSON.stringify([m.observe.faces, m.observe.dir, kind, source]);
}

export function materialSetup(m) {
  let key, pending, lastFaces;
  function reset() {
    key = selection(m);
    lastFaces = JSON.stringify(m.observe.faces);
    pending = false;
  }
  reset();
  return {
    reset,
    get key() { return key; },
    changed() {
      const next = selection(m);
      if (key === next) return;
      key = next;
      pending = m.observe.faces.length > 0 && m.light.kind !== 'none';
    },
    // 직접 배치 광원은 관측 라인 인식 후 발광점이 생기므로 그때까지 기다린다.
    ready(rt, emitters, dir, catalog) {
      if (!pending || !emitters.length) return [];
      pending = false;
      const faces = JSON.stringify(m.observe.faces);
      const changes = autoMaterialPlan({ rt, mspec: m, emitters, dir, catalog: catalog(), restore: lastFaces !== faces });
      lastFaces = faces;
      return changes;
    },
  };
}
