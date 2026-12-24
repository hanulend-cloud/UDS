// 동심 원통형 부품만 자동 변경한다. mm, 원본과 같은 삼각형·면 번호를 유지한다.
import { refitBvh } from './bvh.js';
import { judgeStats } from './tally.js';

function annulus(p,c,i) {
  const a=p?.positions;
  if (!a?.length || a.length>150000) return null;
  let lo=Infinity,hi=0,b=Infinity,t=-Infinity;
  for(let j=0;j<a.length;j+=3){
    const r=Math.hypot(a[j]-c[0],a[j+1]-c[1]);
    lo=Math.min(lo,r); hi=Math.max(hi,r);
    b=Math.min(b,a[j+2]); t=Math.max(t,a[j+2]);
  }
  if(!(lo>0 && hi-lo>.2 && t-b>.2))return null;
  let mask=0;
  for(let j=0;j<a.length;j+=3){
    const x=a[j]-c[0],y=a[j+1]-c[1],r=Math.hypot(x,y),z=a[j+2];
    if(Math.min(r-lo,hi-r)>.025 || Math.min(z-b,t-z)>.025)return null;
    mask|=1<<Math.floor((Math.atan2(y,x)+Math.PI)*8/Math.PI)%16;
  }
  return mask===65535 ? {i,lo,hi,b,t} : null;
}
export function detectCavity(parts,spec,line,sp,ref) {
  if(line?.kind!=='circle'|| !line.closed || line.frame.d[2]<.999999 || !ref || !line.data?.c)return null;
  const c=line.to3D(...line.data.c,0).slice(0,2);
  const rings=parts.map((p,i)=>spec[i]?.removed || spec[i]?.untrace || spec[i]?.role==='light' ||
    spec[i]?.ringMod || spec[i]?.shapeMod || spec[i]?.xform ? null : annulus(p,c,i));
  const cover=rings[sp], near=(a,b)=>Math.abs(a-b)<.05;
  if(!cover)return null;
  const R=(cover.lo+cover.hi)/2;
  const pcb=rings.find(x=>x && spec[x.i].role==='pcb' && x.lo<R && x.hi>R && x.t<ref.pos[2] && near((x.lo+x.hi)/2,R));
  if(!pcb)return null;
  const base=rings.find(x=>x && near(x.t,pcb.b) && x.lo<=pcb.lo && x.hi>=pcb.hi);
  const wall=x=>x && near(x.t,cover.b) && near(x.b,pcb.b) && spec[x.i]?.material?.kind==='opaque';
  const inner=rings.find(x=>wall(x) && near(x.lo,cover.lo) && x.hi<pcb.lo);
  const outer=rings.find(x=>wall(x) && near(x.hi,cover.hi) && x.lo>pcb.hi);
  if(!inner || !outer || !base || !(cover.b>ref.pos[2]) || !near(R,line.length/(2*Math.PI)))return null;
  const sign=Math.hypot(...line.to3D(...line.fromSW(0,1),0).slice(0,2).map((v,i)=>v-c[i]))>R?1:-1;
  const mesh=parts[sp], sides=new Set(),caps=new Set();
  for(let t=0;t<mesh.triangles.length;t+=3){
    const z=[0,1,2].map(k=>mesh.positions[mesh.triangles[t+k]*3+2]);
    (Math.max(...z)-Math.min(...z)>.1?sides:caps).add(mesh.faceIds[t/3]);
  }
  const faces=[...sides].filter(f=>Number.isInteger(f)&&!caps.has(f)&&!spec[sp].faceFinish?.[f]);
  return {c,base,pcb,inner,outer,cover,R,faces,sign,gap:cover.b-ref.pos[2]};
}
export function ringMesh(mesh,m) {
  const {c,lo,hi,b,t,low,high,z}=m;
  const P=mesh.positions, positions=new Float32Array(P.length);
  if(!(hi>lo && t>b && z[1]>z[0] && [low,high].every(q=>q[1]>q[0] && q[0]>0)))throw Error('링 단면 치수 오류');
  for(let j=0;j<P.length;j+=3){
    const x=P[j]-c[0],y=P[j+1]-c[1],r=Math.hypot(x,y),u=(r-lo)/(hi-lo),v=(P[j+2]-b)/(t-b);
    const q=((1-v)*(low[0]+u*(low[1]-low[0]))+v*(high[0]+u*(high[1]-high[0])))/r;
    positions[j]=c[0]+x*q;positions[j+1]=c[1]+y*q;positions[j+2]=z[0]+v*(z[1]-z[0]);
  }
  const vol=(i)=>low[i]**2+low[i]*high[i]+high[i]**2;
  const ratio=(vol(1)-vol(0))*(z[1]-z[0])/(3*(hi**2-lo**2)*(t-b));
  return {...mesh,positions,volume:mesh.volume==null?mesh.volume:mesh.volume*ratio,
    bvh:mesh.bvh?refitBvh(positions,mesh.triangles,mesh.bvh):null};
}

// 수치는 설계자가 바꿀 수 있는 검토 조건이다. 재료 물성이나 공정 보증값이 아니다.
export function ringInputs(sel={}) {
  const number=(key,fallback,min,max)=>{
    const v=sel[key]===undefined ? fallback : sel[key];
    if(!Number.isFinite(v)||v<min||v>max)throw Error('링 구조 설정값 범위를 확인하세요 ('+min+' ~ '+max+')');
    return v;
  };
  return {fast:!!sel.ringFast,tooling:sel.ringTooling!==false,
    wallR:number('wallR',95,1,99)/100,edgeR:number('edgeR',95,1,99)/100,boardR:number('boardR',90,1,99)/100,
    fixedFinish:!!sel.ringMeasured || ['wallR','edgeR','boardR'].some(k=>sel[k]!==undefined),
    measured:!!sel.ringMeasured && ['wallR','edgeR','boardR'].every(k=>Number.isFinite(sel[k])),
    draft:number('ringDraft',1,.1,5),seat:number('ringSeat',.3,.15,2),
    clearance:number('ringClearance',.25,.05,2),wallMin:number('ringWall',1,.8,3)};
}

export function cavityLayout(C,{n,rows,arm,dz,wall,flare,kind,R,milky,coated,lip=0,white=false},half,minWall) {
  const {inner,outer,pcb,base,cover,c}=C;
  const limits=C.limits, tooling=limits?.tooling;
  // 추가 살두께는 광학 공간 밖으로 배치해 바닥 개구를 유지한다.
  const offset=tooling ? Math.max(0,wall-.9) : 0;
  const w=wall+flare-offset, floor=base.t+dz, gap=C.gap-dz;
  const height=cover.b-floor;
  // 이형 방향을 Z로 놓고 양쪽 면이 상단으로 갈수록 좁아지게 한다.
  const draftRun=tooling ? height*Math.tan(limits.draft*Math.PI/180)+.02 : 0;
  const skirt=tooling ? lip+draftRun : 0;
  const seat=wall-lip;
  const pcbR=limits?.boardR??.9,edgeR=limits?.edgeR??R;
  const clearance=tooling ? limits.clearance : .12;
  const hw=Math.max((pcb.hi-pcb.lo)/2,arm+half+.18);
  const pitch=2*(C.R-arm)*Math.sin(Math.PI/n);
  if(![2,3].includes(rows) || !Number.isInteger(n) || n<3 || pitch<2*half+.2 ||
     (rows===3?arm:2*arm)<2*half+.15 || gap<.5 || floor-base.b<minWall ||
     lip<0 || lip>wall-.12 || Math.min(w+offset,wall)<minWall || C.R-hw<inner.lo+w+clearance || C.R+hw>outer.hi-w-clearance ||
     C.R-hw<base.lo || C.R+hw>base.hi || !(R>0 && R<1))return null;
  const assembly=Math.min(C.R-hw-inner.lo-w,outer.hi-w-C.R-hw);
  const draft=Math.atan2(Math.min(skirt-lip,flare+lip-offset),height)*180/Math.PI;
  const minSection=wall*Math.cos(Math.atan2(Math.max(Math.abs(skirt-lip),Math.abs(flare+lip-offset)),height));
  if(tooling && (seat+1e-8<limits.seat || minSection<Math.max(minWall,limits.wallMin) ||
    draft<limits.draft || inner.lo<=skirt))return null;
  const mods=[];
  const mod=(p,low,high,z,finish)=>mods.push({...p,c,low,high,z,finish});
  const band=[C.R-hw,C.R+hw], bed=[base.lo,base.hi];
  mod(base,bed,bed,[base.b,floor]);
  mod(pcb,band,band,[floor,pcb.t+dz],white?{kind:'whiteDiffuse',R:pcbR}:undefined);
  mod(inner,[inner.lo-skirt,inner.lo+w],[inner.lo-lip,inner.lo+wall-lip],[floor,cover.b],{kind,R});
  mod(outer,[outer.hi-w,outer.hi+skirt],[outer.hi-wall+lip,outer.hi+lip],[floor,cover.b],{kind,R});
  const positions=[];
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++)
    positions.push({s:2*Math.PI*C.R*(i+j/rows)/n,w:C.sign*arm*(1-2*j/(rows-1))});
  const cavity={outerDiameter:2*(outer.hi+skirt),innerDiameter:2*(inner.lo-skirt),mods,dz,gap,lip,white,pcbR,edgeR,measured:!!limits?.measured,tooling:!!tooling,skirt,draft,minSection,seat,assembly,fast:!!limits?.fast,pcbWidth:hw*2,wall,flare,arm,kind,R,
    edge:coated && C.faces?.length ? {part:cover.i,faces:C.faces}:null};
  return {positions,rows,count:n,rowCounts:Array(rows).fill(n),rowGap:arm,pitch:0,stepVirt:true,
    layoutText:rows+'열 × '+n+'개 · 열 간격 '+(arm*2/(rows-1)).toFixed(2)+' mm',milky,cavity,shape:null,dz:0};
}

// 가운데 열과 두 외곽 열은 각각 등간격. 정확한 수량과 광량은 전체 링에서 판정한다.
export async function searchCavity(cfg,io,current,stop){
  const {cavity:C,obs}=cfg,steps=[],seen=new Set(),pool=[],tested=new Map();
  const make=p=>cavityLayout(C,p,C.half,C.minWall);
  const W=Math.max(C.minWall+.08,.9,C.limits?.tooling ? Math.max(C.limits.wallMin+.05,C.limits.seat+.15) : 0), dz=-Math.min(1,Math.max(0,C.base.t-C.base.b-C.minWall-.1));
  const flare=C.limits?.tooling ? Math.max(0,C.limits.seat-.9+(C.cover.b-C.base.t-dz)*Math.tan(C.limits.draft*Math.PI/180)+.04) : 0;
  const bottom=C.limits?.tooling ? .9+flare : W;
  const margin=C.limits?.tooling ? C.limits.clearance : .12;
  const maxArm=Math.floor(10*(Math.min(C.outer.hi-C.R,C.R-C.inner.lo)-bottom-C.half-margin-.2))/10;
  const base={n:56,rows:3,arm:Math.min(maxArm,7.85),dz,wall:W,flare,kind:'specular',R:C.limits?.wallR??.95,milky:7,coated:true,lip:W-(C.limits?.tooling ? C.limits.seat:.2),white:true};
  const cap=cfg.milkyMax??10;
  const pass=v=>v?.screen && !v.sharpErr && !v.stats.quick && !v.stats.empty &&
    Number.isFinite(v.stats.Uwid) && Number.isFinite(v.stats.Ulen) &&
    v.stats.Ulen>=obs.targetLen && v.stats.Uwid>=obs.targetWid && judgeStats(v.stats,obs).all==='ok';
  const verify=async p=>{
    const key=JSON.stringify(p);
    if(tested.has(key))return tested.get(key);
    const d=make(p); if(!d || stop())return null;
    const inspection=await io.cavityInspect(d);
    if(inspection.count || stop()){
      steps.push({stage:'ringRejected',p,why:inspection.added?.slice(0,2)??inspection.state});
      return null;
    }
    io.progress?.('verify',.5,d.layoutText+' · 고화질 정밀 검증');
    const v=await io.cavityJudge(d);
    if(stop())return null;
    const score=Math.min(v.stats.Ulen-obs.targetLen,v.stats.Uwid-obs.targetWid),ok=pass(v);
    const why=ok ? '' : v.sharpErr || (!v.screen || v.stats.quick || v.stats.empty || !Number.isFinite(score)
      ? '정밀 계산 미완료' : score<0 ? '목표 미달' : '계산 오차를 고려하면 통과 미확정');
    steps.push({stage:'countCheck',layout:d.layoutText,count:d.positions.length,milky:p.milky,stats:v.stats,ok,why});
    const r={p,d,v,score,ok};
    tested.set(key,r);return r;
  };
  // 이전 통과안의 무차원 열 간격과 광학 거리 대비 피치로 시작하되 매번 원본 전체를 다시 검증한다.
  if(C.limits?.fast || (C.limits && cfg.minimizeLeds)){
    const n=Math.max(3,Math.ceil(2*Math.PI*C.R/(3*2.34*(C.gap-dz))));
    const arm=Math.min(maxArm,Math.round((C.cover.hi-C.cover.lo)*.315*100)/100);
    const candidate={...base,n,arm,milky:Math.min(base.milky,cap)};
    io.progress?.('leds',1,'링 초기 배치 '+n+'개 × 3열');
    io.progress?.('milky',1,'초기 Milky '+candidate.milky.toFixed(2));
    io.progress?.('shape',1,'초기 반사벽·PCB 치수 검사');
    const r=await verify(candidate);
    if(stop())return {cancelled:true};
    if(r?.ok && C.limits.fast)return {best:r.d,verified:r.v,feasible:true,current,steps,cancelled:false,reason:''};
  }
  const sample=async (stage,opts)=>{
    for(const o of opts){
      if(stop())return;
      const p={...base,...o};p.milky=Math.min(p.milky,cap);
      const key=JSON.stringify(p),d=make(p);
      if(!d || seen.has(key) || (C.limits?.fixedFinish && (p.kind!=='specular'||!p.white||!p.coated)))continue;
      seen.add(key);
      const r=await io.cavityProbe(d,seen.size,stage,(opts.indexOf(o)+1)/opts.length);
      if(!r || stop() || r.stats.empty || !Number.isFinite(r.stats.Uwid))continue;
      const s=r.stats;
      const score=Math.min(s.Ulen-obs.targetLen,s.Uwid-obs.targetWid);
      steps.push({stage:'cavityProbe',p,len:s.Ulen,wid:s.Uwid});
      pool.push({p,d,score,len:s.Ulen,wid:s.Uwid});
    }
  };
  const seed=[...tested.values()].find(r=>r.ok);
  const order=(a,b)=>b.score-a.score;
  if(seed){
    // 통과한 3열의 인접 수량과 더 적은 2열 대안부터 검증한다.
    pool.push({p:{...seed.p,rows:2,arm:Math.min(6.1,maxArm),n:Math.floor((seed.d.positions.length-1)/2)}});
  }else{
    await sample('leds',[{rows:2,n:52,arm:6.1},{rows:2,n:60,arm:6.6},{n:40,arm:7.25},{n:48},{},{arm:maxArm}]);
    if(stop())return {cancelled:true};
    if(!pool.length)throw Error('링 후보가 치수와 간섭 조건을 만족하지 않습니다. 반사벽 두께·안착 폭·PCB 여유를 확인하세요.');
    const lead=pool.sort(order)[0].p;
    await sample('milky',[{...lead,milky:4},{...lead,milky:5.5},{...lead,milky:8.5}]);
    if(stop())return {cancelled:true};
    const p=pool.sort(order)[0].p;
    await sample('shape',[{...p,lip:0,white:false},{...p,white:false},{...p,lip:0},
      {...p,lip:W/2},{...p,coated:false},{...p,kind:'whiteDiffuse'},{...p,dz:0},
      {...p,dz:dz/2},{...p,arm:p.arm-.25},{...p,arm:p.arm+.2},{...p,n:p.n+8}]);
    if(stop())return {cancelled:true};
  }
  let best=seed??[...tested.values()].filter(r=>Number.isFinite(r.score)).sort(order)[0]??null;
  for(const x of seed ? [] : pool.sort(order)){
    if(tested.size>=3)break;
    const r=await verify(x.p);
    if(stop())return {cancelled:true};
    if(!r || !Number.isFinite(r.v.stats.Uwid) || r.v.stats.empty)continue;
    if(!best || r.ok || r.score>best.score)best=r;
    if(r.ok)break;
  }
  if(!best)throw Error('링 구조 후보가 간섭·지지면 검사에서 탈락했습니다. '+(steps.find(s=>s.stage==='ringRejected')?.why??''));
  if(best.ok && cfg.minimizeLeds && !C.limits?.fast){
    const choices=[best.p,...[2,3].filter(rows=>rows!==best.p.rows).map(rows=>pool.find(x=>x.p.rows===rows)?.p).filter(Boolean)];
    for(const x of choices){
      let lo=2,hi=Math.min(x.n,Math.floor((best.d.positions.length-1)/x.rows)+1);
      if(x!==choices[0]){
        const r=await verify({...x,n:Math.min(x.n,Math.floor((best.d.positions.length-1)/x.rows))});
        if(stop())return {cancelled:true};
        if(!r?.ok)continue;
        best=r;hi=r.p.n;
      }
      if(seed && hi>3){
        const next=await verify({...x,n:hi-1});
        if(stop())return {cancelled:true};
        if(!next?.ok)continue;
        best=next;hi--;
      }
      while(hi-lo>1){
        const n=Math.floor((hi+lo)/2),r=await verify({...x,n});
        if(stop())return {cancelled:true};
        if(r?.ok){best=r;hi=n;}else lo=n;
      }
    }
  }
  return {best:best.d,verified:best.v,feasible:best.ok,current,steps,cancelled:false,
    reason:best.ok?'':'링 구조 변경 후에도 고화질 목표 통과를 확인하지 못했습니다.'};
}
