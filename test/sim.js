/* 自动对局：node test/sim.js [剧本|all] [局数] [难度] [-v]   环境变量 WORKERS 指定并行数
   中方由"参谋代管"执行，用来观察节奏与平衡。 */
const G=require('../js/geo.js');require('../js/scenarios.js');const E=require('../js/engine.js'),AI=require('../js/ai.js');
function check(S){ // 不变量
  const cnt={};for(const u of S.units){if(!(u.str>0)||!(u.org>=0&&u.org<=100)||!(u.sup>=0&&u.sup<=100))throw new Error('单位数值异常 '+JSON.stringify(u));if(E.TERR[E.map(S).terr[u.hex]].no)throw new Error('单位落水 '+u.n);(cnt[u.hex]=cnt[u.hex]||[]).push(u);}
  for(const [h,a] of Object.entries(cnt)){if(a.length>E.STACK)throw new Error('堆叠超限 '+E.place(S,+h));if(new Set(a.map(u=>u.side)).size>1)throw new Error('同格混编 '+E.place(S,+h));if(S.own[h]!==E.sideNo(a[0].side)&&a[0].type!=='gue')throw new Error('归属不符 '+a[0].n+' '+E.place(S,+h));}
  for(const k of ['men','grain','arms'])if(!(S.res[k]>=0))throw new Error('资源为负 '+k+S.res[k]);
}
const MARKS=[29,56,80,103,128,159,176]; // 长局时间线的取样回合
function play(id,seed,diff,v){const S=E.newGame(id,diff,seed),line=[];let steps=0,bat=0;const idle=process.env.IDLE; // IDLE=1 模拟玩家什么都不做
  while(!S.over){const {evs}=E.beginTurn(S);for(const e of evs)if(e.ch)E.applyFx(S,e.ch[0].fx);
    if(!idle)for(const a of AI.china(S)){steps++;if(a.k==='battle')bat++;}check(S);E.endSide(S,'CN');
    for(const a of AI.japan(S)){steps++;if(a.k==='battle')bat++;}check(S);E.endSide(S,'JP');
    if(v){const cn=S.units.filter(u=>u.side==='CN'),jp=S.units.filter(u=>u.side==='JP'),sm=a=>Math.round(a.reduce((x,u)=>x+u.str,0));
      console.log(`${String(S.turn).padStart(2)} ${E.dateStr(S)} 中${cn.length}/${sm(cn)} 日${jp.length}/${sm(jp)} 累计伤亡 ${S.stats.cn.toFixed(0)}:${S.stats.jp.toFixed(0)} 民心${S.will.toFixed(0)} 兵${S.res.men.toFixed(0)} 粮${S.res.grain.toFixed(0)} 械${S.res.arms.toFixed(0)} 失:${Object.keys(S.fell).filter(k=>S.fell[k]===S.turn).join(' ')} ${S.took.length?'复:'+S.took.join(' '):''}`);}
    E.endTurn(S);if(E.scen(S).war&&(S.over||MARKS.includes(S.turn-1))){const f=s=>S.units.reduce((a,u)=>a+(u.side===s?u.str:0),0);line.push([S.over?999:S.turn-1,f('CN'),f('JP'),S.jpRes,S.stats.cn,S.stats.jp,S.res.men,S.res.grain,S.res.arms,S.will,G.cities.filter(c=>S.own[c.hex]===1).length]);}}
  return {S,steps,bat,line};}
module.exports={play,check};
const wt=require('worker_threads'),os=require('os');
const digest=(sc,i,diff)=>{const r=play(sc,1000+i*77,diff),S=r.S;return {sc,line:r.line,end:S.turn,g:S.over.g,why:S.over.why,score:E.score(S).total,parts:E.score(S).parts,cn:S.stats.cn,jp:S.stats.jp,bat:r.bat,kill:S.stats.jpKill,ck:S.stats.cnKill,will:S.will,fell:Object.fromEntries(Object.entries(S.fell).filter(([k])=>S.own[G.cityByName[k].hex]===1))};};
if(!wt.isMainThread&&wt.workerData?.sim){wt.parentPort.on('message',j=>{if(!j)return wt.parentPort.close();try{wt.parentPort.postMessage(digest(j.sc,j.i,j.diff));}catch(e){wt.parentPort.postMessage({sc:j.sc,err:e.stack});}});}
else if(require.main===module){const a=process.argv.slice(2),id=a[0]||'all',n=+(a[1]||6),diff=['easy','norm','hard'].includes(a[2])?a[2]:'norm';
  if(a.includes('-v')){play(id,1000,diff,true);return;}
  const t0=Date.now(),jobs=[],out={};for(let i=0;i<n;i++)for(const sc of globalThis.SCEN)if(id==='all'||sc.id===id)jobs.push({sc:sc.id,i,diff});
  jobs.sort((x,y)=>(y.sc==='grand')-(x.sc==='grand')); // 长局先跑，收尾更齐
  const total=jobs.length,k=Math.max(1,Math.min(jobs.length,+process.env.WORKERS||Math.min(8,Math.floor(os.cpus().length/2))));let done=0;
  const report=()=>{for(const sc of globalThis.SCEN){const R=out[sc.id];if(!R)continue;const av=f=>R.reduce((x,r)=>x+f(r),0)/R.length,gr=[0,0,0,0];R.forEach(r=>gr[r.g]++);
      console.log(`== ${sc.n} [${diff}] ${R.length}局 均分${av(r=>r.score).toFixed(0)}(${Math.min(...R.map(r=>r.score))}~${Math.max(...R.map(r=>r.score))}) 大捷${gr[0]} 胜利${gr[1]} 相持${gr[2]} 失利${gr[3]} | 伤亡 中${av(r=>r.cn).toFixed(0)}千 日${av(r=>r.jp).toFixed(0)}千 | 会战${av(r=>r.bat).toFixed(0)} 歼日${av(r=>r.kill).toFixed(1)} 损军${av(r=>r.ck).toFixed(1)} 民心${av(r=>r.will).toFixed(0)}`);
      console.log('   '+Object.keys(sc.keys).map(c=>{const f=R.map(r=>r.fell[c]).filter(Boolean),h=sc.hist[c],[y,m,d]=sc.start,ht=h?((h[0]-y)*24+(h[1]-m)*2+(h[2]>15?1:0)-(d-1)+1):'—';return `${c} ${f.length}/${R.length}${f.length?'@'+(f.reduce((x,z)=>x+z,0)/f.length).toFixed(0):''}(史${ht})`;}).join(' '));
      if(sc.war){const why={};R.forEach(r=>{const k=r.why+(r.g===3||/提前/.test(r.why)?`(第${r.end}回合)`:'');why[k]=(why[k]||0)+1;});console.log('   结局 '+Object.entries(why).map(([k,n])=>k+'×'+n).join('；'));
        console.log('   回合 局数 我军 日军 日本兵源 累计我损 累计敌损 兵员 粮草 军械 民心 日占城');for(const t of [...MARKS,999]){const L=R.map(r=>r.line.find(x=>x[0]===t)).filter(Boolean);if(L.length)console.log('   '+[t===999?'终局':t,L.length,...L[0].slice(1).map((_,i)=>(L.reduce((a,x)=>a+x[i+1],0)/L.length).toFixed(0))].join('\t'));}}}
    console.log(`共${total}局 ${k}线程 ${((Date.now()-t0)/1000).toFixed(1)}秒`);};
  for(let w=0;w<k;w++){const W=new wt.Worker(__filename,{workerData:{sim:1}});const next=()=>{const j=jobs.shift();W.postMessage(j||null);};
    W.on('message',r=>{if(r.err){console.error(r.sc,r.err);process.exit(1);}(out[r.sc]=out[r.sc]||[]).push(r);if(++done===total)report();next();});next();}}
