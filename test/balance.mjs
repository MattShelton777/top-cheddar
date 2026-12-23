import { Match } from '../js/match.js';
import { makeRng } from '../js/util.js';
const N=+process.argv[2]||150; let id=1;
const mk=(r,k,n)=>({id:id++,name:'P'+id,num:1,pos:k,a:[0,0,0,0].map(()=>Math.max(1,Math.min(10,Math.round(n+r.gauss()*1)))),look:0});
export const team=(r,n)=>({lines:[0,1].map(()=>({F:[0,1,2].map(()=>mk(r,'F',n)),D:[0,1].map(()=>mk(r,'D',n))})),G:mk(r,'G',n)});
const run=(na,nb,diff)=>{let g=[0,0],sh=[0,0],hits=0,pen=0,time=0,w=0,ot=0,so=0,log=[],poss=[0,0],fr=0;
 for(let k=0;k<N;k++){const r=makeRng(k*77+5);const m=new Match({teams:[team(r,na),team(r,nb)],user:-1,seed:k+1});m.begin();let i=0;
  while(m.state!=='over'&&i<60*60*20){m.step();if(m.state==='periodEnd'&&m.t>.1){if(m.period===3)ot++;m.nextPeriod();}for(const e of m.events){if(e.type==='penalty')pen++;if(e.type==='freeze')fr++;if(e.type==='shootout')so++;}m.events.length=0;i++;
   if(!isFinite(m.puck.x+m.puck.y+m.sk[0].x))throw Error('NaN '+k+' '+m.state);}
  if(m.state!=='over')console.log('STUCK',k,m.state,m.period);
  g[0]+=m.score[0];g[1]+=m.score[1];sh[0]+=m.shots[0];sh[1]+=m.shots[1];hits+=m.hits[0]+m.hits[1];time+=m.time;w+=m.score[0]>m.score[1];log.push(...m.shotsLog);poss[0]+=m.poss[0];poss[1]+=m.poss[1];}
 const by=f=>{const l=log.filter(f),o=l.filter(x=>x.r==='goal'||x.r==='save');return l.length+' att, '+(o.length?(l.filter(x=>x.r==='goal').length/o.length*100).toFixed(0):'-')+'% of on-net score';};
 console.log(`\n${na} v ${nb}: goals ${g.map(x=>(x/N).toFixed(2))} shots ${sh.map(x=>(x/N).toFixed(1))} hits ${(hits/N).toFixed(1)} pens ${(pen/N).toFixed(2)} freezes ${(fr/N).toFixed(1)} min ${(time/N/60).toFixed(2)} win0 ${(w/N*100).toFixed(0)}% OT ${ot} SO ${so} poss ${poss.map(x=>(x/N).toFixed(0))}`);
 console.log(' one-timers',by(x=>x.oneT),'| close<60',by(x=>x.dist<60),'| 60-120',by(x=>x.dist>=60&&x.dist<120),'| far',by(x=>x.dist>=120));
 const c={};log.forEach(x=>c[x.r]=(c[x.r]||0)+1);console.log(' ',c,'tucks',log.filter(x=>x.tuck).length);};
if(process.argv[1].endsWith('balance.mjs')){console.time('t');run(5,5);run(7,4);run(9,9);console.timeEnd('t');}
