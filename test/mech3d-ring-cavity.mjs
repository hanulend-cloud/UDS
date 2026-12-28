import assert from 'node:assert/strict';
import { ringForecast, ringInputs, cavityLayout, ringMesh, searchCavity } from '../src/engine/mech3d/ring-cavity.js';
const C={R:106.5,c:[0,0],sign:-1,half:2.27,minWall:.8,gap:3.8,faces:[3,4],
  cover:{i:2,lo:95,hi:118,b:10,t:12.5},pcb:{i:4,lo:99,hi:114,b:2,t:3.6},
  inner:{i:14,lo:95,hi:97,b:2,t:10},outer:{i:13,lo:116,hi:118,b:2,t:10},
  base:{i:3,lo:95,hi:118,b:0,t:2}};
const p={n:40,rows:3,arm:7.5,dz:-1,wall:.9,flare:.3,kind:'specular',R:.95,milky:5,coated:true};
const d=cavityLayout(C,p,C.half,C.minWall);
assert.equal(d.positions.length,120);
assert.equal(new Set(d.positions.map(q=>q.w)).size,3);
assert.ok(d.cavity.pcbWidth>15 && d.cavity.gap===4.8);
assert.deepEqual(d.cavity.edge.faces,[3,4]);
for(const override of [{wall:.4},{n:300},{dz:-1.4},{arm:9},{arm:2}]){
  assert.equal(cavityLayout(C,{...p,...override},C.half,C.minWall),null);
}
const m={positions:new Float32Array([116,0,2,118,0,2,118,0,10,116,0,10]),volume:1};
const out=ringMesh(m,d.cavity.mods[3]);
assert.ok(Math.abs(out.positions[0]-116.8)<1e-4 && Math.abs(out.positions[9]-117.1)<1e-4);
assert.equal(out.positions[2],1);
assert.equal(m.positions[2],2);
const cfg={cavity:C,obs:{targetLen:.8,targetWid:.8},minimizeLeds:true};
const probe=async e=>({stats:{Ulen:.89,Uwid:e.rows===3 ? .91:.65}});
const judge=async e=>({screen:true,stats:{Ulen:e.count>=31 ? .9:.65,Uwid:e.rows===3 ? .92:.66,relNoise:.01}});
const io={cavityProbe:probe,cavityInspect:async()=>({count:0}),cavityJudge:judge};
const r=await searchCavity(cfg,io,null,()=>false);
assert.ok(r.feasible && r.best.rows===3 && r.best.count===31);
assert.ok(r.steps.some(q=>q.stage==='countCheck' && q.count===90 && !q.ok));
const near=await searchCavity(cfg,{...io,cavityJudge:async()=>({screen:true,stats:{Ulen:.81,Uwid:.81,relNoise:.02}})},null,()=>false);
assert.equal(near.feasible,false);
assert.equal((await searchCavity(cfg,io,null,()=>true)).cancelled,true);
assert.throws(()=>ringInputs({edgeR:101}));
assert.throws(()=>ringInputs({ringWall:NaN}));
const limits=ringInputs({wallR:92,edgeR:91,boardR:86,ringFast:true,ringMeasured:true});
const controlled={...cfg,cavity:{...C,limits}};
const fast=await searchCavity(controlled,{...io,
  cavityProbe:()=>{throw Error('이미 통과한 후보 재탐색');},
  cavityJudge:async()=>({screen:true,stats:{Ulen:.89,Uwid:.9,relNoise:.01}})},null,()=>false);
const q=fast.best.cavity;
assert.ok(fast.feasible && fast.steps.length===1 && q.fast && q.measured);
assert.deepEqual([q.mods[2].finish.R,q.edgeR,q.mods[1].finish.R],[.92,.91,.86]);
assert.ok(q.minSection>=1 && q.draft>=1 && q.seat>=.3 && q.assembly>=.25);
assert.ok(q.mods[3].low[1]>q.mods[3].high[1] && q.mods[3].low[0]<q.mods[3].high[0]);
assert.ok(q.mods[2].low[1]>q.mods[2].high[1] && q.mods[2].low[0]<q.mods[2].high[0]);
assert.equal(cavityLayout(controlled.cavity,p,2.27,.8),null);
const fail=await searchCavity(controlled,{...io,cavityJudge:async()=>({screen:true,sharpErr:'uncertain',stats:{Ulen:.9,Uwid:.89}})},null,()=>false);
assert.equal(fail.steps.find(s=>s.stage==='countCheck').why,'uncertain');
assert.ok(!fail.feasible && fail.steps.some(s=>s.stage==='cavityProbe'));
assert.equal(ringInputs({}).measured,false);
assert.equal(ringInputs({wallR:80}).fixedFinish,true);
assert.equal(ringInputs({ringMeasured:true}).measured,false);
assert.ok(q.outerDiameter>236 && q.innerDiameter<190);
assert.ok(Math.abs(q.mods[2].low[1]-95.9)<1e-6);
const minimum=await searchCavity({...cfg,cavity:{...C,limits:ringInputs()}},{...io,
  cavityProbe:()=>{throw Error('검증된 초기안을 다시 탐색함');},
  cavityJudge:async d=>({screen:true,stats:{Ulen:d.positions.length>=60 ? .88 : .71,Uwid:.89,relNoise:.01}})},null,()=>false);
assert.deepEqual(minimum.steps.map(s=>s.count),[57,60,58]);
assert.equal(minimum.best.positions.length,60);
assert.ok(minimum.feasible && !minimum.best.cavity.fast);
const forecast=ringForecast(23,4.8,.8,3,7.25,.95);
assert.ok(Math.abs(forecast.pitch-2.34*4.8)<1e-6);
assert.ok(ringForecast(23,4.8,.9,3,7.25,.95).pitch<forecast.pitch);
assert.ok(ringForecast(23,4.8,.8,2,6.1,.95).width<forecast.width);
const resume={p:fast.ringSeed,key:JSON.stringify(fast.ringSeed),verified:fast.verified};
const calls=[];
const continued=await searchCavity({...controlled,cavity:{...C,limits:{...limits,fast:false}},ringResume:resume},
  {...io,ringSeconds:()=>12,cavityJudge:async (d,opts)=>{
    calls.push(d.positions.length);
    assert.ok(opts.reducing && opts.predicted>0 && opts.predicted<=1);
    // 조기 종료값은 표시값이 좋아도 추천할 수 없다.
    return {screen:true,cut:true,stats:{Ulen:.93,Uwid:.9,relNoise:.01}};
  }},null,()=>false);
assert.deepEqual(calls,[57,58]);
assert.ok(continued.feasible && continued.best.positions.length===60);
assert.ok(continued.steps[0].reuse && continued.steps[0].elapsed===12);
assert.ok(continued.steps.slice(1).every(s=>!s.ok && s.why.includes('생략')));
console.log('all PASS');
