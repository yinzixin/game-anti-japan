// 用法: node test/dump.js 剧本 [JP|CN]  打印控制区/补给字符图
const G=require('../js/geo.js');require('../js/scenarios.js');const E=require('../js/engine.js');
exports.dump=(g,side)=>{const m=E.map(g),d=side&&E.supplies(g,side);
for(let r=0;r<G.H;r++){let s=(r&1)?' ':'';for(let c=0;c<G.W;c++){const i=r*G.W+c,u=E.at(g,i),ci=m.cityAt[i];
let ch=E.TERR[m.terr[i]].no?'  ':ci>=0?G.cities[ci].n[0]:g.own[i]?'# ':'. ';
if(d&&!E.TERR[m.terr[i]].no&&ci<0)ch=(d[i]>1e8?(g.own[i]?'# ':'. '):String(Math.min(99,Math.round(d[i]))).padEnd(2));
if(u.length)ch=(u[0].side==='JP'?'J':'c')+u.length;s+=ch;}console.log(String(r).padStart(2)+' '+s);}};
if(require.main===module){const g=E.newGame(process.argv[2],'norm',1);E.beginTurn(g);exports.dump(g,process.argv[3]);}
