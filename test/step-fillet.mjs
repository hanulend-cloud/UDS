// node test/step-fillet.mjs — 공유 경계 유지, CAD 오차, 뒤집은 면 및 실패 시 검증
import assert from 'node:assert/strict';
import { triangulateFillet } from '../src/engine/shape/step-fillet.js';

const xyz = (u,v) => [55*u,0.2*Math.cos(v*Math.PI/2),0.2*Math.sin(v*Math.PI/2)];
const surface = { Value(u,v) {
  const [x,y,z] = xyz(u,v);
  return { X:()=>x, Y:()=>y, Z:()=>z, delete() {} };
} };
function sample(reversed, alter) {
  const sides = [0,1].map(v => [0,.5,1].map(u => ({u,v,p:xyz(u,v)})));
  const ends = [0,1].map((u,j) => Array.from({length:31+j*3}, (_,i) => {
    const v = i/(30+j*3);
    // 경계 점은 정확하지만 CAD의 UV 대응만 틀어진 경우
    return {u:u + Math.sin(v*Math.PI)*.0007, v, p:xyz(u,v)};
  }));
  ends[1].reverse(); sides[0].reverse();
  alter?.(sides,ends);
  return triangulateFillet(surface,sides,ends,reversed,55,.01,.1);
}
const a = sample(false), b = sample(true);
assert.deepEqual(a.pos,b.pos);
assert.ok(a.maxError<.01);
const edges = new Map();
for(let i=0;i<a.tri.length;i+=3) {
  const [x,y,z] = a.tri.slice(i,i+3);
  assert.deepEqual(b.tri.slice(i,i+3),[x,z,y]);
  for(const [p,q] of [[x,y],[y,z],[z,x]]) {
    const key = [Math.min(p,q),Math.max(p,q)].join(',');
    edges.set(key,(edges.get(key)??0)+(p<q?1:-1));
  }
}
const boundary=[...edges.values()].filter(n=>n!==0);
assert.equal(boundary.length,2+2+30+33);
assert.ok(boundary.every(n=>Math.abs(n)===1));
assert.throws(()=>sample(false,(_,e)=>{e[0][0].p[0]+=1;}), /열린 경계/);
assert.throws(()=>sample(false,(s)=>{s[0][1].p[2]+=0.1;}), /오차/);
console.log('PASS 필렛 표면 오차, 공유 경계, 방향, 열린 경계 및 정밀도 초과 차단');
