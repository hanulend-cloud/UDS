// GPU(WebGPU) 3D MC 추적기 — mc3d.runMC3D 와 같은 물리 규칙을 WGSL 로 옮긴 것. GPU 가 있으면 자동 사용, 없거나 실패하면 null(호출자가 CPU 로).
// 광원 표본(출발점·방향)은 CPU 가 뽑아 넘기고(sources.js 그대로), GPU 는 광자마다 끝까지 추적해 기록 1줄을 남긴다:
//   [0 탈출(1/0), 1 마지막 출사 부품(−1 없음), 2 그 면, 3-5 출사점, 6-8 탈출 방향, 9 탈출 가중치, 10 tL, 11 tK,
//    12 불투명 면 반사 여부, 13-17 들어간 투과 부품 차례(−1 빈칸), 18 면 흡수, 19 체적 흡수, 20 소실, 21 RR 손실, 22 RR 이득, 23 관측면 통과 수 nX,
//    24~ 관측면 통과 기록 XK 개 × [x,y,z, dx,dy,dz, w, tL, tK] (2026-11-30 관측면 = 검출면: 바깥에서 닿을 때 모두 · 안에서 굴절로 나올 때. XK 를 넘는 기록은 버림)]
// 기록을 job.runChunkGpu 가 CPU 집계기(tally.makeAccumulator)에 그대로 넣으므로 집계·광경로·새는 빛 규칙은 CPU 와 같다.
// 정밀도: GPU 는 f32 — 좌표를 장면 중심 기준으로 옮기고 tMin = 2e-5 mm(CPU 1e-9)로 둔다. 결과는 CPU 와 노이즈 범위에서 같다(시험: test/gpu-vs-cpu 브라우저 점검).
import { coinFlags } from './mc3d.js';

export const XK = 3, XR = 9, REC = 24 + XK * XR;
const WG = 64;
const OPT = 14;   // 부품 광학 표 한 줄: n, mus, g, mua, 투과, 위상표 번호, 0, 0, 경계 상자(lo, hi)
const PART_BOX_MARGIN = 0.1;   // 맞붙은 면 틈(COIN_GAP 0.04)보다 넉넉히
const TIR_TRAP = 2000;
const SW = 57;   // 이어 돌리기 상태 한 줄(u32 개수) — 셰이더 ST 배치와 같게
export const EV_BUDGET = 256;
const INTERACTIVE_MS = 8, INTERACTIVE_GAP_MS = 8;   // 3D 화면 조작 중: 한 번의 GPU 실행 목표 시간 · 실행 사이 쉬는 시간(화면 한 장 몫)   // 한 번의 GPU 실행에서 광자마다 따라가는 사건 수 상한(넘으면 다음 실행에서 이어 감)   // 산란 없는 매질에서 이만큼 연달아 전반사 = 갇힘(직육면체 투명판은 방향이 몇 개로 닫혀 영영 못 나옴)
const KIND = { whiteDiffuse: 0, metal: 1, specular: 1, black: 2, gloss: 3 };   // 광택면 = 정반사(금속과 같은 셰이더 분기)

const WGSL = /* wgsl */`
struct Prm {
  n: u32, base: u32, seed: u32, track: i32,
  w0: f32, wMin: f32, maxEvents: u32, nCon: u32,
  oP: u32, oNM: u32, oBOX: u32, oPH: u32,
  oOPT: u32, oFIN: u32, oT: u32, oTI: u32,
  oMETA: u32, oORD: u32, oCON: u32, nOrd: u32,
  round: u32, budget: u32, first: u32, pad1: u32,
};
@group(0) @binding(0) var<uniform> prm: Prm;
@group(0) @binding(1) var<storage, read> F: array<f32>;
@group(0) @binding(2) var<storage, read> U: array<u32>;
@group(0) @binding(3) var<storage, read> SRC: array<f32>;
@group(0) @binding(4) var<storage, read_write> OUT: array<f32>;
// 이어 돌리기(2026-11-12) — 한 번의 실행(dispatch)에서 광자마다 사건 budget 개까지만 따라가고 상태를 ST 에 남김. 다음 실행(round>0)이 이어 감.
// 갇혀 오래 도는 광자 하나가 dispatch 를 수 초 붙잡아 Windows GPU 감시(약 2초)에 걸려 장치가 멈추던 것을 막음. 난수 상태까지 저장 → 결과는 한 번에 돈 것과 비트 일치
@group(0) @binding(5) var<storage, read_write> ST: array<u32>;
@group(0) @binding(6) var<storage, read_write> CNT: array<atomic<u32>>;   // [0], [1]은 두 목록의 광자 수
const SW: u32 = ${SW}u;
fn stF(k: u32, v: f32) { ST[k] = bitcast<u32>(v); }
fn stV(k: u32, v: vec3f) { stF(k, v.x); stF(k + 1u, v.y); stF(k + 2u, v.z); }
fn stI(k: u32, v: i32) { ST[k] = bitcast<u32>(v); }
fn ldF(k: u32) -> f32 { return bitcast<f32>(ST[k]); }
fn ldV(k: u32) -> vec3f { return vec3f(ldF(k), ldF(k + 1u), ldF(k + 2u)); }
fn ldI(k: u32) -> i32 { return bitcast<i32>(ST[k]); }

const T_MIN: f32 = 2e-5;
const BIG: f32 = 1e30;
const PI: f32 = 3.14159265358979;
const SCAT_GAP: f32 = 1e-4;
const COIN_GAP_PLANAR: f32 = 0.02; const COIN_GAP: f32 = 0.04; const COIN_PLANAR_DOT: f32 = -0.9999; const COIN_DOT: f32 = -0.97; const COIN_BOX: f32 = 0.05; const COIN_BARY: f32 = 1e-6;

var<private> rs: u32;
fn rnd() -> f32 {
  rs = rs * 747796405u + 2891336453u;
  var w = ((rs >> ((rs >> 28u) + 4u)) ^ rs) * 277803737u;
  w = (w >> 22u) ^ w;
  return f32(w >> 8u) * (1.0 / 16777216.0);
}
fn hash(x0: u32) -> u32 { var x = x0; x = x ^ (x >> 16u); x = x * 0x7feb352du; x = x ^ (x >> 15u); x = x * 0x846ca68bu; x = x ^ (x >> 16u); return x; }

fn pos(v: u32) -> vec3f { let o = prm.oP + v * 3u; return vec3f(F[o], F[o + 1u], F[o + 2u]); }
fn nrm(t: u32) -> vec3f { let o = prm.oNM + t * 3u; return vec3f(F[o], F[o + 1u], F[o + 2u]); }
fn tv(t: u32, k: u32) -> u32 { return U[prm.oT + t * 3u + k]; }
fn tPart(t: u32) -> i32 { return i32(U[prm.oTI + t * 4u]); }
fn tFace(t: u32) -> i32 { return i32(U[prm.oTI + t * 4u + 1u]); }
fn tFin(t: u32) -> u32 { return U[prm.oTI + t * 4u + 2u]; }
fn tCoin(t: u32) -> bool { return (U[prm.oTI + t * 4u + 3u] & 1u) != 0u; }
fn tSkip(t: u32) -> bool { return (U[prm.oTI + t * 4u + 3u] & 2u) != 0u; }   // 추적 제외 부품
fn tObs(t: u32) -> bool { return (U[prm.oTI + t * 4u + 3u] & 4u) != 0u; }   // 관측면 삼각형(통과 기록)
// 부품 광학: [n, mus, g, mua], [투과(1/0), 위상표 번호(−1 = HG), 0, 0]
fn oN(q: i32) -> f32 { if (q < 0) { return 1.0; } return F[prm.oOPT + u32(q) * ${OPT}u]; }
fn oMus(q: i32) -> f32 { return F[prm.oOPT + u32(q) * ${OPT}u + 1u]; }
fn oG(q: i32) -> f32 { return F[prm.oOPT + u32(q) * ${OPT}u + 2u]; }
fn oMua(q: i32) -> f32 { return F[prm.oOPT + u32(q) * ${OPT}u + 3u]; }
fn oTr(q: i32) -> bool { return F[prm.oOPT + u32(q) * ${OPT}u + 4u] > 0.5; }
fn oPh(q: i32) -> i32 { return i32(F[prm.oOPT + u32(q) * ${OPT}u + 5u]); }
// 매질이 q 인데 그 부품 경계 상자 밖 = 면을 뚫고 샌 광자(f32 tMin 2e-5 안쪽 등) — 면을 다시 못 만나 μa 로 다 줄 때까지 수만 번 산란
fn outOfPart(q: i32, x: vec3f) -> bool {
  let o = prm.oOPT + u32(q) * ${OPT}u + 8u;
  return x.x < F[o] || x.y < F[o + 1u] || x.z < F[o + 2u] || x.x > F[o + 3u] || x.y > F[o + 4u] || x.z > F[o + 5u];
}
fn finKind(f: u32) -> u32 { return u32(F[prm.oFIN + f * 2u]); }
fn finR(f: u32) -> f32 { return F[prm.oFIN + f * 2u + 1u]; }

// ---- 교차 ----
var<private> hu: f32; var<private> hv: f32;
fn hitTri(t: u32, o: vec3f, d: vec3f) -> f32 {
  let a = pos(tv(t, 0u)); let e1 = pos(tv(t, 1u)) - a; let e2 = pos(tv(t, 2u)) - a;
  let p = cross(d, e2); let det = dot(e1, p);
  if (abs(det) < 1e-14) { return -1.0; }
  let inv = 1.0 / det; let s = o - a;
  let u = dot(s, p) * inv;
  if (u < 0.0 || u > 1.0) { return -1.0; }
  let q = cross(s, e1); let v = dot(d, q) * inv;
  if (v < 0.0 || u + v > 1.0) { return -1.0; }
  return dot(e2, q) * inv;
}
fn safeInv(x: f32) -> f32 { if (abs(x) < 1e-20) { return select(-1e20, 1e20, x >= 0.0); } return 1.0 / x; }
var<private> hitT: f32; var<private> hitI: i32;
fn intersect(o: vec3f, d: vec3f, tMax: f32, s1: i32, s2: i32) -> bool {
  hitT = tMax; hitI = -1;
  if (prm.nOrd == 0u) { return false; }
  let inv = vec3f(safeInv(d.x), safeInv(d.y), safeInv(d.z));
  var next = 0u;
  loop {
    if (prm.oMETA + next * 2u >= prm.oORD) { break; }
    let n = next; let b = prm.oBOX + n * 6u;
    let cnt = i32(U[prm.oMETA + n * 2u + 1u]); let first = i32(U[prm.oMETA + n * 2u]);
    next = select(u32(first), n + 1u, cnt > 0);
    let lo = (vec3f(F[b], F[b + 1u], F[b + 2u]) - o) * inv; let hi = (vec3f(F[b + 3u], F[b + 4u], F[b + 5u]) - o) * inv;
    let mn = min(lo, hi); let mx = max(lo, hi);
    let near = max(max(mn.x, mn.y), mn.z); let far = min(min(mx.x, mx.y), mx.z);
    if (far < near || far < T_MIN || near > hitT) { continue; }
    if (cnt > 0) {
      for (var i = first; i < first + cnt; i = i + 1) {
        let tri = U[prm.oORD + u32(i)];
        if (i32(tri) == s1 || i32(tri) == s2 || tSkip(tri)) { continue; }
        let s = hitTri(tri, o, d);
        if (s >= T_MIN && s < hitT) { hitT = s; hitI = i32(tri); }
      }
    } else { next = n + 1u; }
  }
  return hitI >= 0;
}
// 점 x 에서 tri 와 맞붙은 다른 부품 삼각형(없으면 −1) — mc3d.partnerAt 과 같은 규칙
var<private> partnerTol: f32;
fn partnerAt(tri: u32, x: vec3f) -> i32 {
  if (!tCoin(tri)) { return -1; }
  let q = tPart(tri); let Nt = nrm(tri);
  var best = -1; var bestD: f32 = BIG; partnerTol = 0.0;
  var next = 0u;
  loop {
    if (prm.oMETA + next * 2u >= prm.oORD) { break; }
    let n = next; let b = prm.oBOX + n * 6u;
    let cnt = i32(U[prm.oMETA + n * 2u + 1u]); let first = i32(U[prm.oMETA + n * 2u]);
    next = select(u32(first), n + 1u, cnt > 0);
    if (F[b] > x.x + COIN_BOX || F[b + 3u] < x.x - COIN_BOX || F[b + 1u] > x.y + COIN_BOX || F[b + 4u] < x.y - COIN_BOX || F[b + 2u] > x.z + COIN_BOX || F[b + 5u] < x.z - COIN_BOX) { continue; }
    if (cnt > 0) {
      for (var i = first; i < first + cnt; i = i + 1) {
        let c = U[prm.oORD + u32(i)];
        if (tPart(c) == q || tSkip(c)) { continue; }
        let Nc = nrm(c); let dt = dot(Nt, Nc);
        if (dt > COIN_DOT) { continue; }
        let tol = select(COIN_GAP, COIN_GAP_PLANAR, dt <= COIN_PLANAR_DOT);
        let a = pos(tv(c, 0u)); let dist = dot(x - a, Nc);
        if (abs(dist) > tol || abs(dist) >= bestD) { continue; }
        let p = x - dist * Nc - a; let u = pos(tv(c, 1u)) - a; let v = pos(tv(c, 2u)) - a;
        let uu = dot(u, u); let uv = dot(u, v); let vv = dot(v, v); let pu = dot(p, u); let pv = dot(p, v); let den = uu * vv - uv * uv;
        if (!(den > 0.0)) { continue; }
        let s = (vv * pu - uv * pv) / den; let t = (uu * pv - uv * pu) / den;
        if (s < -COIN_BARY || t < -COIN_BARY || s + t > 1.0 + COIN_BARY) { continue; }
        best = i32(c); bestD = abs(dist); partnerTol = tol;
      }
    } else { next = n + 1u; }
  }
  return best;
}
// 짝 면 모드: 1 = 광학 접촉, 2 = 공기막. contacts 지정 우선(접촉 → 공기막 순), 없으면 접촉
fn modeOf(q: i32, f: i32, q2: i32) -> u32 {
  var air = false;
  for (var i = 0u; i < prm.nCon; i = i + 1u) {
    let o = prm.oCON + i * 4u;
    if (i32(U[o]) == q && i32(U[o + 1u]) == f && i32(U[o + 2u]) == q2) { if (U[o + 3u] == 1u) { return 1u; } air = true; }
  }
  return select(1u, 2u, air);
}

// ---- 면 상호작용 ----
fn randPol(d: vec3f) -> vec3f {
  var a: vec3f; if (abs(d.z) < 0.9) { a = vec3f(-d.y, d.x, 0.0); } else { a = vec3f(0.0, -d.z, d.y); }
  a = normalize(a); let b = cross(d, a);
  let ph = 2.0 * PI * rnd(); return cos(ph) * a + sin(ph) * b;
}
fn lambert(M: vec3f) -> vec3f {
  let u1 = rnd(); let u2 = rnd(); let r = sqrt(u1); let ph = 2.0 * PI * u2;
  var t: vec3f; if (abs(M.z) < 0.9) { t = vec3f(-M.y, M.x, 0.0); } else { t = vec3f(0.0, -M.z, M.y); }
  t = normalize(t); let b = cross(M, t);
  return r * cos(ph) * t + r * sin(ph) * b + sqrt(max(0.0, 1.0 - u1)) * M;
}
fn fresnelR(d: vec3f, N: vec3f, n1: f32, n2: f32) -> f32 {
  var dn = dot(d, N); if (dn > 0.0) { dn = -dn; }
  let cosI = min(1.0, -dn); let eta = n1 / n2; let k = 1.0 - eta * eta * (1.0 - cosI * cosI);
  if (k <= 0.0) { return 1.0; }
  let cosT = sqrt(k);
  let rs_ = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT); let rp = (n2 * cosI - n1 * cosT) / (n2 * cosI + n1 * cosT);
  return 0.5 * (rs_ * rs_ + rp * rp);
}
// 광자 상태(전역 private — 보조 함수가 고침)
var<private> d: vec3f; var<private> E: vec3f; var<private> Nn: vec3f;
var<private> ndir: vec3f; var<private> nE: vec3f; var<private> hasDir: bool; var<private> hasE: bool; var<private> absorbed: bool;
// reflectFinish: 입사 쪽 반구로 되돌리거나(hasDir) 흡수
fn reflectBy(f: u32, nInc: f32) {
  let dn = dot(d, Nn); let M = select(Nn, -Nn, dn > 0.0); let spec = d - 2.0 * dn * Nn;
  let k = finKind(f); let R = finR(f);
  if (k == 0u) { if (rnd() < R) { ndir = lambert(M); hasDir = true; hasE = false; } else { absorbed = true; } }
  else if (k == 1u) { if (rnd() < R) { ndir = spec; hasDir = true; hasE = false; } else { absorbed = true; } }
  else if (k == 2u) {
    let Fr = fresnelR(d, Nn, nInc, 1.5); let u = rnd();
    if (u < Fr) { ndir = spec; hasDir = true; hasE = false; }
    else if (u < Fr + (1.0 - Fr) * R) { ndir = lambert(M); hasDir = true; hasE = false; }
    else { absorbed = true; }
  } else { if (rnd() < fresnelR(d, Nn, nInc, 1.5)) { ndir = spec; hasDir = true; hasE = false; } else { absorbed = true; } }
}
fn polv(as_: f32, ap: f32, s: vec3f, k: vec3f) -> vec3f { let v = as_ * s + ap * cross(s, k); let l = length(v); if (l < 1e-12) { return s; } return v / l; }
// 편광 Fresnel n1 → n2 — 반사면 true. ndir·nE 설정
var<private> tir: bool;
fn fresnel(n1: f32, n2: f32) -> bool {
  var dn = dot(d, Nn); var I = Nn; if (dn > 0.0) { I = -Nn; dn = -dn; }
  let cosI = min(1.0, -dn); let eta = n1 / n2; let r = d - 2.0 * dn * I;
  var s = cross(d, I); var sl = length(s);
  if (sl < 1e-9) { s = E; sl = length(s); if (sl == 0.0) { sl = 1.0; } }
  s = s / sl;
  let Es = dot(E, s); let Ep = dot(E, cross(s, d));
  let k = 1.0 - eta * eta * (1.0 - cosI * cosI);
  hasDir = true; hasE = true;
  if (k <= 0.0) { tir = true; ndir = r; nE = polv(Es, Ep, s, r); return true; }
  let cosT = sqrt(k);
  let rs_ = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT); let rp = (n2 * cosI - n1 * cosT) / (n2 * cosI + n1 * cosT);
  let ts = 2.0 * n1 * cosI / (n1 * cosI + n2 * cosT); let tp = 2.0 * n1 * cosI / (n2 * cosI + n1 * cosT);
  let t = eta * d + (eta * cosI - cosT) * I;
  let R = Es * Es * rs_ * rs_ + Ep * Ep * rp * rp;
  if (R >= 1.0 || rnd() < R) { ndir = r; nE = polv(rs_ * Es, rp * Ep, s, r); return true; }
  ndir = t; nE = polv(ts * Es, tp * Ep, s, t); return false;
}
// 공기막: nCur → 공기 → B(투과 nB 또는 불투명 면 처리 finB). 0 = A 로, 1 = B 로, 2 = 흡수
fn filmCross(nCur: f32, bTr: bool, nB: f32, finB: u32) -> u32 {
  if (fresnel(nCur, 1.0)) { return 0u; }
  for (var k = 0; k < 100; k = k + 1) {
    let sd = d; let se = E;
    d = ndir; E = nE;
    if (!bTr) {
      hasDir = false; reflectBy(finB, 1.0);
      if (absorbed) { d = sd; E = se; return 2u; }
      ndir = normalize(ndir); nE = randPol(ndir); hasE = true;
    } else if (!fresnel(1.0, nB)) { d = sd; E = se; return 1u; }
    d = ndir; E = nE;
    let back = !fresnel(1.0, nCur);
    d = sd; E = se;
    if (back) { return 0u; }
  }
  absorbed = true; return 2u;
}

// ---- 매질 스택 ----
var<private> stk: array<i32, 8>; var<private> sn: i32; var<private> stkOver: bool;
fn sTop() -> i32 { if (sn > 0) { return stk[sn - 1]; } return -1; }
fn sLast(v: i32) -> i32 { for (var i = sn - 1; i >= 0; i = i - 1) { if (stk[i] == v) { return i; } } return -1; }
fn sDel(i: i32) { for (var j = i; j < sn - 1; j = j + 1) { stk[j] = stk[j + 1]; } sn = sn - 1; }
fn sPush(v: i32) { if (sn < 8) { stk[sn] = v; sn = sn + 1; } else { stkOver = true; } }

// 광경로(들어간 투과 부품 차례 최대 5 · 불투명 면 반사)
var<private> seq: array<i32, 5>; var<private> nSeq: i32; var<private> refl: bool;
var<private> nX: u32; var<private> oRec: u32;
fn xRec(x: vec3f, dir: vec3f, w: f32, tL: f32, tK: f32) {   // 관측면 통과 기록(OUT 의 그 광자 줄 24~)
  if (nX >= ${XK}u) { return; }
  let o = oRec + 24u + nX * ${XR}u;
  OUT[o] = x.x; OUT[o + 1u] = x.y; OUT[o + 2u] = x.z; OUT[o + 3u] = dir.x; OUT[o + 4u] = dir.y; OUT[o + 5u] = dir.z; OUT[o + 6u] = w; OUT[o + 7u] = tL; OUT[o + 8u] = tK;
  nX = nX + 1u;
}
fn note(q: i32, entering: bool) {
  if (!entering || q < 0) { return; }
  if (oTr(q)) { if ((nSeq == 0 || seq[nSeq - 1] != q) && nSeq < 5) { seq[nSeq] = q; nSeq = nSeq + 1; } } else { refl = true; }
}
fn sampleHG(g: f32, u: f32) -> f32 {
  if (abs(g) < 1e-6) { return 2.0 * u - 1.0; }
  let f = (1.0 - g * g) / (1.0 - g + 2.0 * g * u); return (1.0 + g * g - f * f) / (2.0 * g);
}

@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= prm.n) { return; }
  // 두 목록을 번갈아 사용한다. 원래 번호로 난수 상태와 출력 슬롯에 접근한다.
  var i = gid.x;
  if (prm.round > 0u) {
    if (gid.x >= atomicLoad(&CNT[(prm.round - 1u) & 1u])) { return; }
    i = atomicLoad(&CNT[4u + ((prm.round - 1u) & 1u) * prm.pad1 + gid.x]);
  }
  let p = prm.base + i;
  rs = hash(prm.seed ^ hash((prm.first + p) * 2654435761u + 1u));   // first = 나눠 보낸 묶음의 첫 광자 번호(나눠도 같은 난수)
  let so = p * 6u;
  var x = vec3f(SRC[so], SRC[so + 1u], SRC[so + 2u]);
  d = normalize(vec3f(SRC[so + 3u], SRC[so + 4u], SRC[so + 5u]));
  E = randPol(d);
  var w = prm.w0;
  var skipPA = -1; var skipFA = -1; var skipPB = -1; var skipFB = -1; var skipTol: f32 = 0.0; var skipX = vec3f(0.0); var skipN = vec3f(0.0);
  var lastTri = -1; var lastTri2 = -1; var tirRun = 0u;
  var tL: f32 = 0.0; var tK: f32 = 0.0;
  sn = 0; stkOver = false; nSeq = 0; refl = false; nX = 0u; oRec = i * ${REC}u;
  var exitPart = -1; var exitFace = -1; var exitX = vec3f(0.0);
  var esc = 0.0; var absS: f32 = 0.0; var absV: f32 = 0.0; var lost: f32 = 0.0; var rrL: f32 = 0.0; var rrG: f32 = 0.0;
  let b = i * SW; var e0 = 0u;
  if (prm.round > 0u) {   // 지난 실행에서 남긴 상태로 이어 감(끝난 광자는 그대로 둠)
    if (ST[b + 55u] != 0u) { return; }
    rs = ST[b]; x = ldV(b + 1u); d = ldV(b + 4u); E = ldV(b + 7u); w = ldF(b + 10u);
    skipPA = ldI(b + 11u); skipFA = ldI(b + 12u); skipPB = ldI(b + 13u); skipFB = ldI(b + 14u); skipTol = ldF(b + 15u); skipX = ldV(b + 16u); skipN = ldV(b + 19u);
    lastTri = ldI(b + 22u); lastTri2 = ldI(b + 23u); tirRun = ST[b + 24u]; tL = ldF(b + 25u); tK = ldF(b + 26u);
    sn = ldI(b + 27u); stkOver = ST[b + 28u] != 0u; for (var k = 0u; k < 8u; k = k + 1u) { stk[k] = ldI(b + 29u + k); }
    nSeq = ldI(b + 37u); refl = ST[b + 38u] != 0u; for (var k = 0u; k < 5u; k = k + 1u) { seq[k] = ldI(b + 39u + k); }
    exitPart = ldI(b + 44u); exitFace = ldI(b + 45u); exitX = ldV(b + 46u);
    absS = ldF(b + 49u); absV = ldF(b + 50u); lost = ldF(b + 51u); rrL = ldF(b + 52u); rrG = ldF(b + 53u);
    e0 = ST[b + 54u]; nX = ST[b + 56u];
  }
  let eStop = e0 + prm.budget;
  for (var e = e0; ; e = e + 1u) {
    if (e > prm.maxEvents || stkOver) { lost = lost + w; break; }
    if (e >= eStop) {   // 이번 실행 몫 끝 — 상태를 남기고 다음 실행에서 이어 감
      ST[b] = rs; stV(b + 1u, x); stV(b + 4u, d); stV(b + 7u, E); stF(b + 10u, w);
      stI(b + 11u, skipPA); stI(b + 12u, skipFA); stI(b + 13u, skipPB); stI(b + 14u, skipFB); stF(b + 15u, skipTol); stV(b + 16u, skipX); stV(b + 19u, skipN);
      stI(b + 22u, lastTri); stI(b + 23u, lastTri2); ST[b + 24u] = tirRun; stF(b + 25u, tL); stF(b + 26u, tK);
      stI(b + 27u, sn); ST[b + 28u] = select(0u, 1u, stkOver); for (var k = 0u; k < 8u; k = k + 1u) { stI(b + 29u + k, stk[k]); }
      stI(b + 37u, nSeq); ST[b + 38u] = select(0u, 1u, refl); for (var k = 0u; k < 5u; k = k + 1u) { stI(b + 39u + k, seq[k]); }
      stI(b + 44u, exitPart); stI(b + 45u, exitFace); stV(b + 46u, exitX);
      stF(b + 49u, absS); stF(b + 50u, absV); stF(b + 51u, lost); stF(b + 52u, rrL); stF(b + 53u, rrG);
      ST[b + 54u] = e; ST[b + 55u] = 0u; ST[b + 56u] = nX;
      let slot = atomicAdd(&CNT[prm.round & 1u], 1u);
      atomicStore(&CNT[4u + (prm.round & 1u) * prm.pad1 + slot], i);
      return;
    }
    let cur = sTop();
    var sFree = BIG;
    if (cur >= 0 && oMus(cur) > 0.0) { sFree = -log(max(1.0 - rnd(), 1e-30)) / oMus(cur); }
    let h = intersect(x, d, sFree + SCAT_GAP, lastTri, lastTri2);   // 면 바로 앞 산란은 면 적중으로 — 면에 붙어 산란하면 다음 광선이 T_MIN 안쪽 면을 못 봐 새어 나감
    if (!h && sFree >= BIG) {
      if (cur >= 0) { lost = lost + w; break; }
      esc = 1.0; break;
    }
    let t = select(sFree, hitT, h);
    x = x + t * d;
    if (cur == prm.track && prm.track >= 0) { tL = tL + t; if (!h) { tK = tK + 1.0; } }
    if (cur >= 0 && oMua(cur) > 0.0) { let a = w * (1.0 - exp(-oMua(cur) * t)); absV = absV + a; w = w - a; }
    if (!h) {   // 체적 산란
      tirRun = 0u;
      if (outOfPart(cur, x)) { lost = lost + w; break; }   // CPU 의 '매질 안에서 교차 없음 = 소실' 과 같은 처리
      skipPA = -1; lastTri = -1; lastTri2 = -1;
      let ph = oPh(cur); var cth: f32;
      if (ph >= 0) { let tt = rnd() * 4096.0; let k = min(4095u, u32(tt)); let f = tt - f32(k); let o = prm.oPH + u32(ph) * 4097u + k; cth = F[o] + f * (F[o + 1u] - F[o]); }
      else { cth = sampleHG(oG(cur), rnd()); }
      let sth = sqrt(max(0.0, 1.0 - cth * cth)); let phi = 2.0 * PI * rnd(); let cp = cos(phi); let spp = sin(phi);
      if (abs(d.z) > 0.99999) { d = vec3f(sth * cp, sth * spp, sign(d.z) * cth); }
      else {
        let tmp = sqrt(1.0 - d.z * d.z);
        d = vec3f(sth * (d.x * d.z * cp - d.y * spp) / tmp + d.x * cth, sth * (d.y * d.z * cp + d.x * spp) / tmp + d.y * cth, -sth * cp * tmp + d.z * cth);
      }
      d = normalize(d); E = randPol(d);
    } else {
      let tri = u32(hitI); let q = tPart(tri); let face = tFace(tri);
      Nn = nrm(tri);
      let prevTri = lastTri;
      lastTri = hitI; lastTri2 = -1;
      if (skipPA >= 0 && ((q == skipPA && face == skipFA) || (q == skipPB && face == skipFB))
        && abs(dot(Nn, skipN)) > -COIN_DOT && abs(dot(x - skipX, skipN)) <= skipTol + 1e-5) { lastTri2 = prevTri; continue; }
      skipPA = -1;
      let entering = dot(d, Nn) < 0.0;
      hasDir = false; hasE = false; absorbed = false; tir = false; var lostHere = false;
      let nCur = oN(cur);
      let tri2 = partnerAt(tri, x);
      note(q, entering); if (tri2 >= 0) { note(tPart(u32(tri2)), !entering); }
      if (tri2 >= 0) {
        let q2 = tPart(u32(tri2)); let triA = select(tri, u32(tri2), entering); let triB = select(u32(tri2), tri, entering);
        let A = tPart(triA); let B = tPart(triB);
        let mode = modeOf(q, face, q2);
        if (!oTr(A)) { lostHere = true; }
        else if (finKind(tFin(triA)) != 3u) { reflectBy(tFin(triA), nCur); }
        else if (oTr(B) && finKind(tFin(triB)) != 3u) { reflectBy(tFin(triB), nCur); }
        else if (mode == 1u) {
          if (!oTr(B)) { reflectBy(tFin(triB), nCur); }
          else if (!fresnel(nCur, oN(B))) { let k = sLast(A); if (k >= 0) { sDel(k); } sPush(B); }
        } else {
          let r = filmCross(nCur, oTr(B), oN(B), tFin(triB));
          if (r == 1u && oTr(B)) { let k = sLast(A); if (k >= 0) { sDel(k); } sPush(B); }
        }
        lastTri2 = tri2;
        skipPA = A; skipFA = tFace(triA); skipPB = B; skipFB = tFace(triB); skipTol = partnerTol; skipX = x; skipN = Nn;
      } else if (!oTr(q)) {
        if (entering) { if (tObs(tri)) { xRec(x, d, w, tL, tK); } reflectBy(tFin(tri), nCur); } else { lostHere = true; }   // 불투명 = 닿을 때
      } else if (select(sLast(q) < 0, sLast(q) >= 0, entering)) { lastTri2 = prevTri; }
      else if (finKind(tFin(tri)) != 3u) { if (entering && tObs(tri)) { xRec(x, d, w, tL, tK); } reflectBy(tFin(tri), nCur); }   // 반사 코팅 = 바깥에서 닿을 때
      else if (entering) { if (tObs(tri)) { xRec(x, d, w, tL, tK); } if (!fresnel(nCur, oN(q))) { sPush(q); } }   // 관측면 = 닿는 빛 모두(면 상태와 상관없이)
      else {
        var other = -1;
        for (var k = sn - 1; k >= 0; k = k - 1) { if (stk[k] != q) { other = stk[k]; break; } }
        if (!fresnel(nCur, oN(other))) {
          sDel(sLast(q));
          if (other >= 0 && sTop() != other) { sPush(other); }
          if (sn == 0) { exitPart = q; exitFace = face; exitX = x; }
          if (tObs(tri)) { xRec(x, normalize(ndir), w, tL, tK); }
        }
      }
      if (lostHere) { lost = lost + w; break; }
      if (absorbed) { absS = absS + w; break; }
      // 갇힌 광자·샌 광자가 dispatch 하나를 수 초~수십 초 붙잡으면 D3D TDR(2초) 로 GPU 장치를 잃음(DXGI_ERROR_DEVICE_HUNG). 끝까지 돈 결과와 같게 집계: 흡수 매질이면 언젠가 다 흡수, 아니면 소실
      if (tir && cur >= 0 && oMus(cur) <= 0.0) {
        tirRun = tirRun + 1u;
        if (tirRun >= ${TIR_TRAP}u) { if (oMua(cur) > 0.0) { absV = absV + w; w = 0.0; } else { lost = lost + w; } break; }
      } else { tirRun = 0u; }
      if (hasDir) {
        d = normalize(ndir);
        if (hasE) { E = nE; } else { E = randPol(d); }
      }
    }
    if (w < prm.wMin) {
      if (rnd() < 0.1) { rrG = rrG + 9.0 * w; w = w * 10.0; } else { rrL = rrL + w; break; }
    }
  }
  ST[b + 55u] = 1u;
  let o = i * ${REC}u;
  OUT[o] = esc; OUT[o + 1u] = f32(exitPart); OUT[o + 2u] = f32(exitFace);
  OUT[o + 3u] = exitX.x; OUT[o + 4u] = exitX.y; OUT[o + 5u] = exitX.z;
  OUT[o + 6u] = d.x; OUT[o + 7u] = d.y; OUT[o + 8u] = d.z; OUT[o + 9u] = select(0.0, w, esc > 0.5);
  OUT[o + 10u] = tL; OUT[o + 11u] = tK; OUT[o + 12u] = select(0.0, 1.0, refl);
  for (var k = 0; k < 5; k = k + 1) { OUT[o + 13u + u32(k)] = select(-1.0, f32(seq[k]), k < nSeq); }
  OUT[o + 18u] = absS; OUT[o + 19u] = absV; OUT[o + 20u] = lost; OUT[o + 21u] = rrL; OUT[o + 22u] = rrG; OUT[o + 23u] = f32(nX);
  for (var k = nX * ${XR}u; k < ${XK * XR}u; k = k + 1u) { OUT[o + 24u + k] = 0.0; }   // 안 쓴 통과 칸 = 0(슬라이스마다 같은 OUT 을 다시 써서 지난 값이 남음)
}
`;

// 한 묶음 최대 광선(2026-12-16 검토 — mapAsync 'Invalid Buffer' 원인): 광선 1개 = 기록 204 바이트라 수백만 개를 한 번에 보내면 버퍼가 장치 한도(2 GB)·그래픽 메모리를 넘어
// 만들어지지 않고, 그 사실이 맨 끝 mapAsync 에서야 드러났음 → job.runChunkGpu 가 이 크기로 나눠 보냄(한 번의 실행은 어차피 65,536개까지라 속도는 같음)
// 전위 순서로 저장된 BVH. 내부 노드의 첫 칸을 해당 서브트리 다음 번호로 변환한다.
// 두 자식의 방문 순서와 잎의 삼각형 순서는 유지하고 광선별 스택을 없앤다.
export function threadedMeta(meta) {
  const m = Uint32Array.from(meta);
  for (let n = 0; n < m.length / 2; n++) {
    if (m[2*n+1]) continue;
    let end = m[2*n];
    while (!m[2*end+1]) {
      const right = m[2*end];
      if (!(right > end && right < m.length / 2)) throw Error('잘못된 BVH 자식 번호');
      end = right;
    }
    m[2*n] = end + 1;
  }
  return m;
}

export const GPU_PART_MAX = 1 << 18, GPU_PART_MIN = 1024;
const SLICE_MAX = 1 << 16;
export const gpuPartMax = (lim) => Math.max(1, Math.min(GPU_PART_MAX, Math.floor(Math.min(lim?.maxBufferSize ?? 2 ** 28, lim?.maxStorageBufferBindingSize ?? 2 ** 27) / (REC * 4))));
const MB = (b) => `${(b / 1048576).toFixed(b < 1e7 ? 1 : 0)} MB`;
const GPU_WAIT_MS = 20000;   // 슬라이스 하나의 목표는 수십 ms — 이만큼 답이 없으면 멈춘 것
// GPU 를 찾아 추적기를 만든다. GPU 가 없거나 실패하면 null. 반환 { name, trace(S, opts) → Promise<{ rec, ms }>, lost }
export async function createGpuTracer() {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu) return null;
  let adapter = null;
  try { adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' }); } catch { return null; }
  if (!adapter) return null;
  const lim = adapter.limits, info = adapter.info ?? {};
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize, maxBufferSize: lim.maxBufferSize } });
  let dead = false, lostWhy = null, stray = null;   // stray = 오류 범위 밖에서 난 첫 WebGPU 오류
  device.addEventListener?.('uncapturederror', (e) => { stray ??= String(e?.error?.message ?? e); });
  // GPU 가 멈추면(드라이버 재설정 — DXGI_ERROR_DEVICE_HUNG 등) 완료 알림이 영영 안 올 수 있음 → 소실·시간 초과 때 실패로 끝내 청크가 CPU 로 넘어가게(2026-11-02)
  const lost = device.lost.then((info) => { dead = true; const w = [info?.reason, info?.message].filter(Boolean).join(': '); lostWhy ??= `GPU 장치를 잃음${w ? ` (${w})` : ''}`; throw new Error(lostWhy); });
  lost.catch(() => {});
  const guarded = (p) => { let id; const late = new Promise((_, rej) => { id = setTimeout(() => { dead = true; rej(new Error(`GPU 응답 없음 (${GPU_WAIT_MS / 1000}초)`)); }, GPU_WAIT_MS); }); return Promise.race([p, lost, late]).finally(() => clearTimeout(id)); };
  const mod = device.createShaderModule({ code: WGSL });
  const ci = await mod.getCompilationInfo?.();
  const errs = ci?.messages?.filter((m) => m.type === 'error') ?? [];
  if (errs.length) throw new Error(`GPU 셰이더 오류: ${errs.map((m) => `${m.lineNum}:${m.message}`).join(' / ')}`);
  const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const scenes = new Map();
  let slice0 = 1024, lastSc = null, interactive = false, iSlice = 256;   // interactive: 3D 화면을 돌리는 중 — 실행을 짧게(≈INTERACTIVE_MS) 나누고 사이에 화면 그릴 틈을 줌(결과는 같음)   // 슬라이스 크기 — 청크 사이에 기억(매 청크 4096 부터 다시 키우면 느림)
  const name = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ').trim() || 'GPU';

  // 버퍼 만들기를 오류 범위로 감싸 실패를 그 자리에서 앎 — 용도·크기·장치 한도·광선 수·최초 오류를 메시지에. gpuAlloc = 묶음을 줄이면 될 수 있음
  async function checked(what, N, make) {
    const made = []; let out = null, thrown = null;
    const create = (use, d) => { made.push([use, d.size]); return device.createBuffer({ ...d, label: `uds ${use}` }); };
    device.pushErrorScope('out-of-memory'); device.pushErrorScope('validation');
    try { out = make(create); } catch (e) { thrown = e; }
    const [val, oom] = await guarded(Promise.all([device.popErrorScope(), device.popErrorScope()]));
    if (!val && !oom && !thrown) return out;
    if (!val && !oom && !made.length) throw thrown;
    throw Object.assign(new Error(`GPU 버퍼를 만들지 못함(${oom ? 'GPU 메모리 부족' : '장치 오류'}) — ${what}: ${made.map(([u, b]) => `${u} ${MB(b)}`).join(' · ')}${N ? ` · 광선 ${N.toLocaleString('en-US')}개` : ''} · 장치 한도 버퍼 ${MB(lim.maxBufferSize)} / 연결 ${MB(lim.maxStorageBufferBindingSize)} · ${name} · 최초 오류: ${String((oom ?? val ?? thrown).message ?? thrown).trim().slice(0, 300)}`), { gpuAlloc: !!N });
  }
  // 도면 버퍼 = 쓰는 계산 수(busy)를 셈 — 계산 중에 새 도면이 오면(설계 변경) 앞 도면은 old 로 표시만 하고, 쓰던 계산이 끝날 때 해제(2026-12-16).
  // 바로 해제하면 하던 계산이 'used in submit while destroyed' 로 실패해 GPU 가 꺼졌음
  const freeScene = (S, e) => { if (scenes.get(S) === e) scenes.delete(S); e.sc?.F.destroy(); e.sc?.U.destroy(); e.sc = null; };
  async function takeScene(S) {
    for (const [K, e] of [...scenes]) if (K !== S) { if (e.busy) e.old = true; else freeScene(K, e); }   // 앞 장면 버퍼 해제 — 최적화는 후보마다 새 장면이라 쓰레기 수거를 기다리면 GPU 메모리에 쌓임
    let e = scenes.get(S);
    if (!e) { e = { busy: 0, old: false, sc: null, p: null }; scenes.set(S, e); e.p = upload(S); }
    e.old = false; e.busy++;
    try { e.sc = await e.p; } catch (x) { e.busy--; if (scenes.get(S) === e) scenes.delete(S); throw x; }
    return e;
  }
  const leaveScene = (S, e) => { if (--e.busy === 0 && e.old) freeScene(S, e); };

  // 장면 → GPU 버퍼(장면마다 한 번). 좌표는 장면 중심 기준(f32 정밀도)
  async function upload(S) {
    const { P, T, normals: NM, partOf, faceOf, finOf, fins, optics, bvh } = S, nT = partOf.length, flag = coinFlags(S);
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
    const c = lo.map((v, k) => (Number.isFinite(v) ? (v + hi[k]) / 2 : 0));
    // 위상표(Mie) — 부품마다 번호
    const phs = [], phIdx = optics.map((o) => { if (!o.transmissive || !o.phase?.inv) return -1; let k = phs.indexOf(o.phase.inv); if (k < 0) { k = phs.length; phs.push(o.phase.inv); } return k; });
    const box = bvh.box.slice(); for (let n = 0; n < box.length; n += 6) for (let k = 0; k < 3; k++) { box[n + k] -= c[k]; box[n + 3 + k] -= c[k]; }
    const Pc = new Float32Array(P.length); for (let i = 0; i < P.length; i++) Pc[i] = P[i] - c[i % 3];
    const opt = new Float32Array(optics.length * OPT);
    optics.forEach((o, q) => { if (o.transmissive) opt.set([o.n, o.mus, o.g, o.mua, 1, phIdx[q]], q * OPT); else opt.set([1, 0, 0, 0, 0, -1], q * OPT); opt.fill(Infinity, q * OPT + 8, q * OPT + 11); opt.fill(-Infinity, q * OPT + 11, q * OPT + 14); });
    for (let t = 0; t < nT; t++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) {   // 부품 경계 상자(장면 중심 기준 · 여유 포함)
      const a = Pc[T[t * 3 + v] * 3 + k], o = partOf[t] * OPT + 8 + k;
      opt[o] = Math.min(opt[o], a - PART_BOX_MARGIN); opt[o + 3] = Math.max(opt[o + 3], a + PART_BOX_MARGIN);
    }
    const fin = new Float32Array(fins.length * 2);
    fins.forEach((f, k) => { const kk = KIND[f.kind]; if (kk == null) throw new Error(`GPU: 알 수 없는 면 처리 ${f.kind}`); fin[k * 2] = kk; fin[k * 2 + 1] = f.R ?? 0; });
    const con = [];
    for (const [key, v] of S.contact) { const [a, f] = key.split('|').map(Number); con.push(a, f, v.part, 1); }
    for (const [key, v] of S.film) { const [a, f] = key.split('|').map(Number); con.push(a, f, v.part, 2); }
    // F(f32) = P · NM · BOX · PH · OPT · FIN, U(u32) = T · TI · META · ORD · CON
    const Fparts = [Pc, NM, box, ...phs.map((a) => Float32Array.from(a)), opt, fin];
    let off = 0; const fo = Fparts.map((a) => { const o = off; off += a.length; return o; });
    const F = new Float32Array(Math.max(4, off)); Fparts.forEach((a, k) => F.set(a, fo[k]));
    const TI = new Uint32Array(nT * 4); for (let t = 0; t < nT; t++) { TI[t * 4] = partOf[t]; TI[t * 4 + 1] = faceOf[t]; TI[t * 4 + 2] = finOf[t]; TI[t * 4 + 3] = flag[t] | (S.skip?.[t] ? 2 : 0); }   // 관측면 비트(4)는 trace 때 setObs
    const Uparts = [Uint32Array.from(T), TI, threadedMeta(bvh.meta), Uint32Array.from(bvh.order), Uint32Array.from(con)];
    off = 0; const uo = Uparts.map((a) => { const o = off; off += a.length; return o; });
    const Ub = new Uint32Array(Math.max(4, off)); Uparts.forEach((a, k) => Ub.set(a, uo[k]));
    const [bF, bU] = await checked('도면', 0, (create) => [['도면 값', F], ['도면 번호', Ub]].map(([use, arr]) => { const b = create(use, { size: Math.max(16, arr.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, arr); return b; }));
    const sc = {
      c, F: bF, U: bU,
      off: { oP: fo[0], oNM: fo[1], oBOX: fo[2], oPH: phs.length ? fo[3] : 0, oOPT: fo[3 + phs.length], oFIN: fo[4 + phs.length], oT: uo[0], oTI: uo[1], oMETA: uo[2], oORD: uo[3], oCON: uo[4] },
      nCon: con.length / 4, nOrd: bvh.order.length, TI, oTIbytes: uo[1] * 4, obsKey: '',
    };
    return sc;
  }

  // 관측면 삼각형 비트(4) — 관측면이 바뀔 때만 TI 를 다시 씀(장면 버퍼는 그대로)
  function setObs(S, sc, obsFaces) {
    const key = JSON.stringify((obsFaces ?? []).map((f) => `${f.part}|${f.face}`).sort());
    if (key === sc.obsKey) return;
    const want = new Set(JSON.parse(key)), TI = sc.TI;
    for (let t = 0; t < TI.length / 4; t++) TI[t * 4 + 3] = (TI[t * 4 + 3] & ~4) | (want.has(`${S.partOf[t]}|${S.faceOf[t]}`) ? 4 : 0);
    device.queue.writeBuffer(sc.U, sc.oTIbytes, TI); sc.obsKey = key;
  }
  // starts: Float32Array(N·6) 광원 표본(원래 좌표). 슬라이스마다 ≈ targetMs 가 되게 나눠 보냄(GPU 감시 시간 초과 방지)
  async function trace(S, { starts, N, seed, first = 0, track = -1, w0, wMin, maxEvents = 100000, targetMs = 120, evBudget = EV_BUDGET, obsFaces = null }) {
    if (dead) throw new Error(lostWhy ?? 'GPU 장치를 잃음');
    const held = await takeScene(S);
    try { return await run(S, held.sc, { starts, N, seed, first, track, w0, wMin, maxEvents, targetMs, evBudget, obsFaces }); } finally { leaveScene(S, held); }
  }
  async function run(S, sc, { starts, N, seed, first, track, w0, wMin, maxEvents, targetMs, evBudget, obsFaces }) {
    let maxMs = 0;
    const t0 = performance.now(); setObs(S, sc, obsFaces);
    if (sc !== lastSc) { lastSc = sc; slice0 = 1024; }   // 새 장면은 작은 슬라이스부터(이전 장면보다 훨씬 느릴 수 있음 — 한 번의 dispatch 가 길면 GPU 감시 시간 초과)
    const st = new Float32Array(N * 6); for (let i = 0; i < N * 6; i++) st[i] = starts[i] - (i % 6 < 3 ? sc.c[i % 6] : 0);
    const outBytes = N * REC * 4, nS = Math.min(N, SLICE_MAX), bufs = [];   // 셰이더는 슬라이스 안 번호로 씀 → 결과 버퍼는 슬라이스 크기만, 되읽기 버퍼만 전체
    let src, out, rb, ub, stb, cnt, cntRb, bg; const zero = new Uint32Array(4);
    try {
      await checked('광선 묶음', N, (create) => {
        const mk = (use, size, usage) => { const b = create(use, { size: Math.max(16, size), usage }); bufs.push(b); return b; }, U = GPUBufferUsage;
        src = mk('출발점', st.byteLength, U.STORAGE | U.COPY_DST); out = mk('결과', nS * REC * 4, U.STORAGE | U.COPY_SRC); rb = mk('되읽기', outBytes, U.MAP_READ | U.COPY_DST);
        ub = mk('설정', 96, U.UNIFORM | U.COPY_DST); stb = mk('이어 돌리기', nS * SW * 4, U.STORAGE);   // 이어 돌리기 상태(슬라이스 최대 크기만큼)
        cnt = mk('남은 광선', 16 + 8 * nS, U.STORAGE | U.COPY_DST | U.COPY_SRC); cntRb = mk('남은 광선 되읽기', 16, U.MAP_READ | U.COPY_DST);
        device.queue.writeBuffer(src, 0, st);
        bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: ub } }, { binding: 1, resource: { buffer: sc.F } }, { binding: 2, resource: { buffer: sc.U } },
          { binding: 3, resource: { buffer: src } }, { binding: 4, resource: { buffer: out } }, { binding: 5, resource: { buffer: stb } }, { binding: 6, resource: { buffer: cnt } }] });
      });
    } catch (e) { for (const b of bufs) b.destroy(); throw e; }
    const pb = new ArrayBuffer(96), pu = new Uint32Array(pb), pi = new Int32Array(pb), pf = new Float32Array(pb), O = sc.off;
    let base = 0, slice = slice0, rounds = 0;
    try {
      while (base < N) {
        const calm = interactive, cap = calm ? iSlice : slice;   // 조작 중에는 따로 잰 작은 슬라이스
        const n = Math.min(cap, N - base);
        pu[0] = n; pu[1] = base; pu[2] = seed >>> 0; pi[3] = track; pf[4] = w0; pf[5] = wMin; pu[6] = maxEvents; pu[7] = sc.nCon;
        pu.set([O.oP, O.oNM, O.oBOX, O.oPH, O.oOPT, O.oFIN, O.oT, O.oTI, O.oMETA, O.oORD, O.oCON, sc.nOrd], 8);
        // 실행마다 광자당 사건 evBudget 개까지 — 남은 광자가 없을 때까지 이어 실행(한 번의 실행이 GPU 감시 시간을 넘지 않게)
        let ms = 0, active = n;
        for (let round = 0; ;) {
          // 소수의 긴 경로는 최대 4회 연속 제출하고 한 번만 읽는다.
          // 매 회 직전 목록 길이까지만 진행하므로 끝난 광자는 재실행하지 않는다.
          const group = !calm && round > 0 && active <= 1024 && evBudget <= EV_BUDGET ? 4 : 1;
          const ts = performance.now();
          for (let j = 0; j < group; j++) {
            pu[0] = active; pu[20] = round+j; pu[21] = evBudget; pu[22] = first; pu[23] = nS;
            device.queue.writeBuffer(ub, 0, pb);
            device.queue.writeBuffer(cnt, ((round+j) & 1)*4, zero, 0, 1);
            const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
            pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(Math.ceil(active / WG)); pass.end();
            if (j === group-1) enc.copyBufferToBuffer(cnt, 0, cntRb, 0, 16);
            device.queue.submit([enc.finish()]);
          }
          // mapAsync는 바로 앞의 복사가 끝날 때까지 기다린다. 전체 큐를 다시 기다리지 않는다.
          // 조작 중에는 GPU 실행 시간만 재서 기존 슬라이스 제어를 유지한다.
          if (calm) await guarded(device.queue.onSubmittedWorkDone());
          else await guarded(cntRb.mapAsync(GPUMapMode.READ));
          if (dead) throw new Error(lostWhy ?? 'GPU 장치를 잃음');
          const dt = performance.now() - ts; maxMs = Math.max(maxMs, dt);
          if (round === 0) ms = dt;   // 슬라이스 크기는 첫 실행(대부분의 광자) 시간으로 잼
          rounds += group;
          round += group;
          if (calm) await new Promise((r) => setTimeout(r, INTERACTIVE_GAP_MS));   // 화면이 한 장 그릴 틈
          if (calm) await guarded(cntRb.mapAsync(GPUMapMode.READ));
          const left = new Uint32Array(cntRb.getMappedRange())[(round-1) & 1];
          cntRb.unmap();
          if (left === 0) break;
          active = left;
        }
        // 출력은 슬라이스 자리(base)에 — 셰이더는 i = 슬라이스 안 번호로 쓰므로 여기서 옮김
        const enc = device.createCommandEncoder();
        enc.copyBufferToBuffer(out, 0, rb, base * REC * 4, n * REC * 4);
        device.queue.submit([enc.finish()]);
        base += n;
        // 다 찬 슬라이스로만 잼. 한 번에 두 배를 넘기지 않고 6만 5천 광자를 넘기지 않는다 — 크게 잡은 한 번의 실행이 Windows GPU 감시 시간(약 2초)을 넘기면 드라이버가 장치를 멈춤(DXGI_ERROR_DEVICE_HUNG, 2026-11-11)
        if (calm) { if (n >= iSlice) iSlice = Math.max(256, Math.min(iSlice * 2, SLICE_MAX, Math.round(n * INTERACTIVE_MS / Math.max(0.1, ms)))); }
        else if (n >= slice) slice = slice0 = Math.max(1024, Math.min(slice * 2, SLICE_MAX, Math.round(n * targetMs / Math.max(1, ms))));
      }
      await guarded(rb.mapAsync(GPUMapMode.READ));
      if (stray) throw new Error(`GPU 계산 오류 — 최초 오류: ${stray.slice(0, 300)}`);   // 오류가 난 실행의 결과(0 값)를 빛이 없는 것으로 세지 않게
      const rec = new Float32Array(rb.getMappedRange().slice(0));
      rb.unmap();
      for (let p = 0; p < N; p++) { const o = p * REC; if (rec[o + 1] >= 0) for (let k = 0; k < 3; k++) rec[o + 3 + k] += sc.c[k]; for (let j = 0; j < rec[o + 23]; j++) for (let k = 0; k < 3; k++) rec[o + 24 + j * XR + k] += sc.c[k]; }
      return { rec, ms: performance.now() - t0, rounds, maxMs };
    } catch (e) { if (stray && !String(e?.message).includes('최초 오류')) e = new Error(`GPU 계산 오류 — 최초 오류: ${stray.slice(0, 300)} · ${e?.message ?? e}`); throw e; } finally { for (const b of bufs) b.destroy(); }
  }
  return { name, trace, setInteractive: (on) => { interactive = !!on; }, get lost() { return dead; }, get lostWhy() { return lostWhy; }, maxN: gpuPartMax(lim), note: () => {}, destroy() { dead = true; lostWhy ??= 'GPU 를 끔'; try { device.destroy(); } catch { /* 이미 없어진 장치 */ } } };
}
