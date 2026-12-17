// Independent OCCT solids with the same topology, parameter curves and units.
// Compare every entity, allowing only renumbering and exact 3D translations.
function signature(block, start, end) {
  const body = block.replace(/\s+/g, '');
  const prefix = body.slice(0, body.indexOf('MANIFOLD_SOLID_BREP'));
  if (!prefix.endsWith('#' + (start + 8) + '=') ||
      !body.includes('CYLINDRICAL_SURFACE') || body.includes('B_SPLINE') ||
      !body.includes('#' + (start + 2) + '=PRODUCT_DEFINITION(') ||
      !prefix.includes('ADVANCED_BREP_SHAPE_REPRESENTATION(\'\',(#11,#' + (start + 8) + '),#' + (end - 6) + ');') ||
      !body.includes("LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.)") ||
      !body.endsWith("=PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#" + (start + 4) + "));")) return null;
  let origin, valid = true, next = start + 8;
  const key = body.slice(prefix.length).replace(/CARTESIAN_POINT\('',\(([^()]+)\)\)|'[^']*'|#(\d+)(=?)/g, (s, coords, id, eq) => {
    if (id) {
      if (+id < start || +id >= end || (eq && +id !== ++next)) valid = false;
      return '#' + (+id - start) + eq;
    }
    if (!coords) return s;
    const p = coords.split(',').map(Number);
    if (p.length === 2) return s;
    if (p.length !== 3 || !p.every(Number.isFinite)) valid = false;
    origin ??= p;
    return 'P(' + p.map((x, i) => x - origin[i]).join(',') + ')';
  });
  return valid && origin && next === end - 1 ? { key, origin } : null;
}

export function compactTranslations(text, startTemplate = null) {
  if (!text.includes('Open CASCADE STEP processor') || /NEXT_ASSEMBLY_USAGE_OCCURRENCE|MAPPED_ITEM|CONTEXT_DEPENDENT_SHAPE_REPRESENTATION/.test(text)) return null;
  const roots = Array.from(text.matchAll(/^#(\d+) = SHAPE_DEFINITION_REPRESENTATION\(/gm));
  if (roots.length < 3 || !text.includes("#12 = CARTESIAN_POINT('',(0.,0.,0.));")) return null;
  const copies = new Map(), removed = [], chunks = [];
  let base, offset = 0;
  for (let i = 1; i < roots.length - 1; i++) {
    const start = +roots[i][1], end = +roots[i + 1][1];
    if (end - start < 20000 || (base && end - start !== base.size)) continue;
    const block = text.slice(roots[i].index, roots[i + 1].index);
    // Begin reading the first plate while the other roots are checked.
    if (!base && startTemplate && i === 1 && roots[3] && +roots[3][1] - end === end - start && block.includes('CYLINDRICAL_SURFACE')) {
      const header = text.slice(0, roots[0].index);
      const frame = text.slice(0, roots[1].index).match(/^#11 = AXIS2_PLACEMENT_3D\('',#12,#13,#14\);\s*#12 = CARTESIAN_POINT\('',\(0\.,0\.,0\.\)\);\s*#13 = DIRECTION\('',\(0\.,0\.,1\.\)\);\s*#14 = DIRECTION\('',\(1\.,0\.,-?0\.\)\);/m);
      if (frame) startTemplate(header + frame[0] + '\n' + block + text.slice(text.lastIndexOf('ENDSEC;')), start + 2);
    }
    const sig = signature(block, start, end);
    if (!sig) continue;
    if (!base) { base = { ...sig, size: end - start, unit: start + 2 }; continue; }
    if (sig.key !== base.key) continue;
    const delta = sig.origin.map((x, j) => x - base.origin[j]);
    if (!delta.every(Number.isFinite)) continue;
    copies.set(start + 2, delta);
    chunks.push(text.slice(offset, roots[i].index));
    offset = roots[i + 1].index;
    removed.push([start, end]);
  }
  if (!copies.size) return null;
  chunks.push(text.slice(offset));
  const reduced = chunks.join('');
  for (const m of reduced.matchAll(/#(\d+)/g)) {
    const n = +m[1];
    if (removed.some(([lo, hi]) => n >= lo && n < hi)) return null;
  }
  return { reduced, unit: base.unit, copies };
}

// Recover double precision before translating a perforated plate. Adding offsets
// to already rounded Float32 vertices can change contact and ray intersections.
export function precisePlate(text, part) {
  const points = new Map(), axes = new Map(), coords = [new Map(), new Map(), new Map()];
  const add = (axis, v) => {
    const k = Math.fround(v), prev = coords[axis].get(k);
    if (!Number.isFinite(v) || (prev != null && Math.abs(prev - v) > 1e-10)) throw new Error('모호한 반복 좌표');
    coords[axis].set(k, v);
  };
  for (const m of text.matchAll(/#(\d+)\s*=\s*CARTESIAN_POINT\s*\(\s*''\s*,\s*\(([^()]+)\)/g)) {
    const p = m[2].split(',').map(Number);
    if (p.length !== 3) continue;
    points.set(+m[1], p);
    p.forEach((v, i) => add(i, v));
  }
  for (const m of text.matchAll(/#(\d+)\s*=\s*AXIS2_PLACEMENT_3D\s*\(\s*''\s*,\s*#(\d+)/g)) axes.set(+m[1], +m[2]);
  // Only reuse the regular through-hole pattern with identical face subdivisions.
  const count = new Uint32Array(part.faceCount);
  for (const f of part.faceIds) count[f]++;
  const segments = count[count.length - 1] / 2;
  if (!Number.isInteger(segments) || segments < 4 || segments > 512) throw new Error('반복 원통 분할 확인 실패');
  let cylinders = 0;
  for (const m of text.matchAll(/CYLINDRICAL_SURFACE\s*\(\s*''\s*,\s*#(\d+)\s*,\s*([^)]+)\)/g)) {
    cylinders++;
    const p = points.get(axes.get(+m[1])), r = Number(m[2]);
    for (let i = 0; i < segments; i++) {
      const a = 2 * Math.PI * i / segments;
      add(0, p[0] + r * Math.cos(a));
      add(1, p[1] + r * Math.sin(a));
    }
  }
  if (cylinders !== part.faceCount - 6 || !count.subarray(6).every((n) => n === 2 * segments)) {
    throw new Error('반복 타공판의 면 구성 불일치');
  }
  return Float64Array.from(part.positions, (x, j) => {
    const v = coords[j % 3].get(x);
    if (v == null) throw new Error('반복 형상 원본 좌표 확인 실패');
    return v;
  });
}
