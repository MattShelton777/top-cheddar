// Plays many seasons automatically and checks nothing drifts, breaks or bloats.
import { League, ovr, GAMES, ROSTER } from '../js/league.js';
const runs=+process.argv[2]||6,years=+process.argv[3]||15; let bad=0,fired=0;const en=[]; const ck=(c,m)=>{if(!c){bad++;if(bad<15)console.log('FAIL',m);}};
const winpct=[],cups=[],avgs={},size=[],chd=[],goals=[],inj=[];let pay=[];
for(let k=0;k<runs;k++){const L=League.create({team:k*5%32,seed:k*991+7});const s=L.s;
 for(let y=0;y<years;y++){let guard=0,ij=0;while((s.phase==='season'||s.phase==='playoffs')&&guard++<80){if(s.inbox){if(s.inbox.k==='dlg'){if(!L.answer(k%2))L.answer(1);s.inbox=null;}else{if(L.rng()<.5)L.trade(s.inbox.o);s.inbox=null;}}
   const rep=L.playWeek();if(rep)ij+=rep.inj.length;for(const p of L.me.roster)L.autoRaise(p);for(const f of['train','rehab','arena'])if(s.ched>L.facCost(f)+4)L.upgrade(f);
   for(const p of L.me.roster){ck(p.a.every(v=>v>=1&&v<=10),'attr '+p.a);ck(isFinite(p.mor+p.con+p.xp+p.sal),'nan');}
   ck(L.me.roster.length<=ROSTER,'roster '+L.me.roster.length);if(s.phase==='season')ck(L.s.teams.every(t=>t.w+t.l+t.o===s.week),'gp');}
  ck(s.phase==='awards','phase '+s.phase);{const d=L.depth(L.me);en.push([...d.F.slice(0,3),...d.D.slice(0,2)].reduce((a,p)=>a+p.con,0)/5);}const t=L.me;winpct.push(t.w/GAMES);inj.push(ij);goals.push(s.teams.reduce((a,t)=>a+t.gf,0)/32/GAMES);cups.push(s.champ===s.user);chd.push(s.ched);
  const v=s.teams.filter(t=>t.i!==s.user).flatMap(t=>t.roster.map(ovr));(avgs[y]??=[]).push(v.reduce((a,b)=>a+b)/v.length);pay.push(L.payroll());
  if(s.fired){fired++;L.takeJob(s.jobs[0]);}L.toOffseason();for(const id of s.exp){const p=L.me.roster.find(x=>x.id===id);if(p)L.extend(p,3);}L.toDraft();while(s.myPicks.length){const p=s.pool[0];if(L.draft(p.id))L.passPick();}L.toFA();let g=0;const need={F:6,D:4,G:1};for(const pos in need)while(L.me.roster.filter(p=>p.pos===pos).length<need[pos]&&g++<20){const c=s.fa.find(p=>p.pos===pos&&p.sal<=L.space());if(!c||L.sign(c.id))break;}
  L.newYear();const js=JSON.stringify(s);size.push(js.length);if(y%5===0)new League(JSON.parse(js));}
}
const m=a=>(a.reduce((x,y)=>x+ +y,0)/a.length).toFixed(2);console.log('fails',bad,'| win% auto-managed sim',m(winpct),'cup rate',m(cups),'goals/g',m(goals),'injuries/yr',m(inj),'payroll',m(pay),'cheddar',m(chd),'save KB',(Math.max(...size)/1024).toFixed(0));
console.log('fired',fired,'top-line energy at season end',m(en));console.log('CPU avg ovr by year',Object.values(avgs).map(m).join(' '));process.exit(bad?1:0);
