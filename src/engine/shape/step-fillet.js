// 교차하는 트림 경계가 표면보다 크게 어긋난 길고 좁은 필렛에서 OCCT 7.6이
// 메모리를 소진하며 반복 세분화한 뒤 빈 면을 반환하는 경우가 있다.
// 주변 면의 정밀 경계와 CAD 곡면의 내부 점을 연결한다. 열린 경계, 구멍,
// 퇴화한 매개변수 등 안전하게 처리할 수 없는 형상은 일반 메시 경로로 돌려보낸다.
function collect(oc, shape, type, cast) {
  const ex = new oc.TopExp_Explorer_2(shape, type, oc.TopAbs_ShapeEnum.TopAbs_SHAPE), list = [];
  try {
    for (; ex.More(); ex.Next()) {
      const current = ex.Current();
      list.push(cast(current));
      current.delete();
    }
    return list;
  } finally { ex.delete(); }
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const xyz = p => [p.X(), p.Y(), p.Z()];
const mix = (a, b, t) => a + (b - a) * t;
function at(surface, u, v) {
  const p = surface.Value(u, v);
  try { return xyz(p); } finally { p.delete(); }
}

function edgeLength(oc, edge) {
  const props = new oc.GProp_GProps_1();
  try { oc.BRepGProp.LinearProperties(edge, props, false, false); return props.Mass(); }
  finally { props.delete(); }
}

// 양옆의 면이 쓰는 정점을 그대로 사용한다. 에지의 2D 곡선은 이 면의 UV 좌표계다.
function border(oc, face, edge, neighbor) {
  const loc = new oc.TopLoc_Location_1(), h = oc.BRep_Tool.Triangulation(neighbor, loc, 0);
  const uv = new oc.BRepAdaptor_Curve2d_2(edge, face), tr = loc.Transformation();
  let hp;
  try {
    if (h.IsNull()) throw new Error('인접 면 없음');
    hp = oc.BRep_Tool.PolygonOnTriangulation_1(edge, h, loc);
    if (hp.IsNull() || !hp.get().HasParameters()) throw new Error('곡면 경계 없음');
    const poly = hp.get(), row = [];
    for (let j = 1; j <= poly.NbNodes(); j++) {
      const p = h.get().Node(poly.Node(j)), q = p.Transformed(tr), st = uv.Value(poly.Parameter(j));
      row.push({ u: st.X(), v: st.Y(), p: xyz(q) });
      p.delete(); q.delete(); st.delete();
    }
    return row;
  } finally { hp?.delete(); tr.delete(); uv.delete(); h.delete(); loc.delete(); }
}

const span = (row, key) => row.at(-1)[key] - row[0][key];
function increasing(row, key) {
  if (span(row, key) < 0) row.reverse();
  if (row.length < 2 || row.some((p, i) => i && !(p[key] > row[i - 1][key]))) throw new Error('비단조 경계');
  for (const p of row) p.t = (p[key] - row[0][key]) / span(row, key);
  return row;
}
function interp(row, t, key) {
  let i = 1;
  while (i + 1 < row.length && row[i].t < t) i++;
  const a = row[i - 1], b = row[i];
  return mix(a[key], b[key], (t - a.t) / (b.t - a.t));
}

// 트림 곡선의 매개변수와 실제 3D 경계의 대응이 어긋난 경우 UV만 보정한다.
// 공유 정점 q.p 자체는 움직이지 않는다.
function project(surface, q) {
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  for(let iter=0;iter<6;iter++) {
    const p = at(surface,q.u,q.v), e = q.p.map((x,j) => x-p[j]);
    if(dot(e,e)<1e-16) break;
    const h = 1e-6;
    const a = at(surface,q.u+h,q.v).map((x,j) => (x-p[j])/h);
    const b = at(surface,q.u,q.v+h).map((x,j) => (x-p[j])/h);
    const aa=dot(a,a),ab=dot(a,b),bb=dot(b,b),ea=dot(e,a),eb=dot(e,b),d=aa*bb-ab*ab;
    if(!(d>0))break;
    q.u+= (ea*bb-eb*ab)/d;
    q.v+= (eb*aa-ea*ab)/d;
  }
}

// 두 단면의 정점 수는 서로 다를 수 있다. 각 경계 구간을 정확히 한 번씩 쓴다.
function join(a, b, add) {
  let i = 0, j = 0;
  while (i + 1 < a.length || j + 1 < b.length) {
    if (j + 1 === b.length || (i + 1 < a.length && a[i + 1].t + a[i].t < b[j + 1].t + b[j].t)) {
      add(a[i], b[j], a[i + 1]); i++;
    } else {
      add(a[i], b[j], b[j + 1]); j++;
    }
  }
}

export function triangulateFillet(surface, sides, ends, reversed, length, chord, angle) {
  for (const row of ends) {
    if (row.length < 4) throw new Error('단면 경계 부족');
    for (const q of row.slice(1, -1)) project(surface, q);
  }
  const [low, high] = sides.map(e => increasing(e, 'u')).sort((a,b) => a[0].v - b[0].v);
  const [left, right] = ends.map(e => increasing(e, 'v')).sort((a,b) => a[0].u - b[0].u);
  if (distance(left[0].p, low[0].p) > 1e-6 || distance(left.at(-1).p, high[0].p) > 1e-6 ||
      distance(right[0].p, low.at(-1).p) > 1e-6 || distance(right.at(-1).p, high.at(-1).p) > 1e-6) {
    throw new Error('열린 경계');
  }
  const pos = [], tri = [];
  const id = q => {
    if (q.index == null) { q.index = pos.length / 3; pos.push(...q.p); }
    return q.index;
  };
  // 네 모서리는 각 변의 공용 정점이다.
  for (const [i, end] of [[0,left],[-1,right]]) {
    low.at(i).index = id(end[0]);
    high.at(i).index = id(end.at(-1));
  }
  let maxError = 0, side = false;
  const add = (a,b,c) => {
    const det = (b.u-a.u)*(c.v-a.v)-(b.v-a.v)*(c.u-a.u);
    if (!Number.isFinite(det) || det === 0 || (det < 0) !== side) throw new Error('곡면 접힘');
    // 삼각형의 중심과 각 변 중점을 CAD 원곡면과 대조한다.
    const sample = (a,b,c) => {
      const n = c ? 3 : 2;
      const target = at(surface, (a.u+b.u+(c?.u ?? 0))/n, (a.v+b.v+(c?.v ?? 0))/n);
      const p = a.p.map((v,k) => (v + b.p[k] + (c?.p[k] ?? 0)) / n);
      const err = distance(p, target);
      if (!(err <= chord)) throw new Error('곡면 현 오차 초과');
      maxError = Math.max(err, maxError);
    };
    sample(a,b,c); sample(a,b); sample(b,c); sample(c,a);
    const ia = id(a), ib = id(b), ic = id(c);
    if ((det < 0) !== reversed) tri.push(ia,ic,ib);
    else tri.push(ia,ib,ic);
  };
  const n = Math.max(32, Math.ceil(2 * Math.PI / angle), left.length, right.length);
  const m = Math.max(8, Math.ceil(length / 2));
  if (n * m > 100000) throw new Error('필렛 범위 초과');
  const bottom = [], top = [], margin = Math.min(0.5 / length, 0.5 / m);
  let prev = left.slice(1, -1);
  const keep = (row, t) => {
    bottom.push({ ...row[0], index: id(row[0]), t });
    top.push({ ...row.at(-1), index: id(row.at(-1)), t });
  };
  keep(prev, 0);
  for (let i = 0; i <= m; i++) {
    const t = mix(margin, 1 - margin, i/m), row = [];
    for (let j = 1; j < n; j++) {
      const v0 = j/n;
      const u = mix(interp(left, v0, 'u'), interp(right, v0, 'u'), t);
      const v = mix(interp(low, t, 'v'), interp(high, t, 'v'), v0);
      row.push({ u, v, p: at(surface, u, v), t: v0 });
    }
    join(prev, row, add); keep(row, t); prev = row;
  }
  const last = right.slice(1, -1);
  join(prev, last, add); keep(last, 1);
  side = true;
  join(low, bottom, add); join(top, high, add);
  if (!pos.every(Number.isFinite)) throw new Error('곡면 좌표 오류');
  return { pos, tri, maxError };
}

export function meshFillets(oc, shape, chord, angle) {
  const { TopAbs_FACE: FACE, TopAbs_EDGE: EDGE } = oc.TopAbs_ShapeEnum;
  const faces = collect(oc, shape, FACE, s => oc.TopoDS.Face_1(s));
  const targets = new Map(), dispose = [...faces];
  let started = false;
  try {
    for (const [i, face] of faces.entries()) {
      const surface = new oc.BRepAdaptor_Surface_2(face, true);
      dispose.push(surface);
      if (surface.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_BSplineSurface) continue;
      const edges = collect(oc, face, EDGE, e => oc.TopoDS.Edge_1(e));
      dispose.push(...edges);
      const valid = edges.filter(e => !oc.BRep_Tool.Degenerated(e));
      if (valid.length !== 4) continue;
      const info = valid.map(e => ({ e, len: edgeLength(oc,e), tol: oc.BRep_Tool.Tolerance_2(e) })).sort((a,b) => b.len-a.len);
      if (!(info[1].len > 60 * info[2].len && info[3].len > 10 * chord)) continue;
      // 짧은 변의 STEP 허용오차가 두 배를 넘으면 기본 엔진이 수렴하지 않을 수 있다.
      // 퇴화 모서리가 있는 면은 기본 엔진으로 먼저 처리하고 실제 빈 면만 보완한다.
      const separate = edges.length === 4 && info[1].len > 100 * info[2].len &&
        Math.max(info[2].tol, info[3].tol) > 2 * chord;
      if (separate || edges.length > 4) targets.set(i, { face, surface, info, separate });
    }
    if (![...targets.values()].some(t => t.separate)) return null;
    const builder = new oc.BRep_Builder(), compound = new oc.TopoDS_Compound();
    dispose.push(builder, compound); builder.MakeCompound(compound);
    for (const [i, face] of faces.entries()) if (!targets.get(i)?.separate) builder.Add(compound, face);
    started = true;
    new oc.BRepMesh_IncrementalMesh_2(compound, chord, false, angle, false).delete();
    // 인접한 필렛이라도 정상적으로 삼각화된 면은 경계 정점을 제공해야 한다.
    for (const [i, { face, separate }] of targets) if (!separate) {
      const loc = new oc.TopLoc_Location_1(), mesh = oc.BRep_Tool.Triangulation(face, loc, 0);
      if (!mesh.IsNull() && mesh.get().NbTriangles() > 0) targets.delete(i);
      mesh.delete(); loc.delete();
    }
    const neighbors = new Map();
    for (const { info } of targets.values()) for (const { e } of info) neighbors.set(e.HashCode(2147483647), { edge:e, faces:[] });
    for (const [i, face] of faces.entries()) if (!targets.has(i)) {
      for (const e of collect(oc, face, EDGE, q => oc.TopoDS.Edge_1(q))) {
        const edge = neighbors.get(e.HashCode(2147483647));
        if (edge && edge.edge.IsSame(e)) edge.faces.push(face);
        e.delete();
      }
    }
    if ([...neighbors.values()].some(n => n.faces.length !== 1)) throw new Error('경계 인접 면 불일치');
    const patches = new Map();
    for (const [i, { face, surface, info }] of targets) {
      const rows = info.map(({e}) => border(oc,face,e,neighbors.get(e.HashCode(2147483647)).faces[0]));
      const reversed = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED;
      patches.set(i, triangulateFillet(surface, rows.slice(0,2), rows.slice(2), reversed, info[0].len, chord, angle));
    }
    return patches;
  } catch (e) {
    if (started) oc.BRepTools.Clean(shape, true);
    console.warn('[STEP] 곡면을 기본 엔진으로 다시 계산합니다.', e);
    return null;
  } finally { for (const object of dispose) object.delete(); }
}
