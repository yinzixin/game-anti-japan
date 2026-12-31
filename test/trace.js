// node test/trace.js 剧本 城市 半径 [起,止]  观察某地区的会战经过
const G=require('../js/geo.js');require('../js/scenarios.js');const E=require('../js/engine.js'),AI=require('../js/ai.js');
const [,,id,city,rad='5',span='1,99']=process.argv,h0=G.loc(city),[t0,t1]=span.split(',').map(Number);
const S=E.newGame(id,'norm',1000);
while(!S.over){const {evs}=E.beginTurn(S);for(const e of evs)if(e.ch)E.applyFx(S,e.ch[0].fx);
 for(const [side,gen] of [['CN',AI.china(S)],['JP',AI.japan(S)]]){for(const a of gen)if(a.k==='battle'&&G.dist(a.res.h,h0)<=+rad&&S.turn>=t0&&S.turn<=t1){const r=a.res;console.log(`T${S.turn} ${side==='CN'?'中攻':'日攻'} ${E.place(S,r.h)} r=${r.r.toFixed(2)} ${r.win?'胜':'败'} [${r.names[0].join(',')}]→[${r.names[1].join(',')}] 攻损${r.la.toFixed(1)} 守损${r.ld.toFixed(1)} ${r.killed.length?'歼:'+r.killed:''}`);}
  E.endSide(S,side);}
 if(S.turn>=t0&&S.turn<=t1)console.log(`-- T${S.turn}末 附近日军: `+S.units.filter(u=>u.side==='JP'&&G.dist(u.hex,h0)<=+rad).map(u=>`${u.n}@${E.place(S,u.hex)} ${u.str.toFixed(0)}k 气${u.org.toFixed(0)} 粮${u.sup.toFixed(0)}`).join(' | '));
 E.endTurn(S);}
