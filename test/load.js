const G=require('../js/geo.js'),S=require('../js/scenarios.js'),E=require('../js/engine.js');
for(const s of S){const t=Date.now();const g=E.newGame(s.id,'norm',1);E.beginTurn(g);
const cn=g.units.filter(u=>u.side=='CN'),jp=g.units.filter(u=>u.side=='JP'),i=E.income(g);
console.log(s.id,'CN',cn.length,Math.round(cn.reduce((a,u)=>a+u.str,0)),'JP',jp.length,Math.round(jp.reduce((a,u)=>a+u.str,0)),'待到',g.pend.length,'收入',Object.entries(i).map(([k,v])=>k+v.toFixed(1)).join(' '),'耗粮',E.upkeep(g).toFixed(1),Date.now()-t+'ms');
for(const k of Object.keys(s.keys).concat(Object.keys(s.hist).filter(k=>s.hist[k])))if(!G.cityByName[k])console.log('未知城市',k);
for(const f of Object.values(s.fronts))for(const q of f)G.loc(q[0]);
for(const u of g.pend)G.loc(u.at);
for(const u of g.units){const d=E.supplies(g,u.side)[u.hex],w=G.loc(u.at);if(d>5||G.dist(w,u.hex)>0)console.log('  ',u.side,u.n,'在',E.place(g,u.hex),'偏',G.dist(w,u.hex),'补给',d>1e8?'断':d.toFixed(1));}}
