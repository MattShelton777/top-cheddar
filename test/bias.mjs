// mirror test: same two teams, swapped ends. Any gap is a side bias in the engine.
import { Match } from '../js/match.js'; import { makeRng } from '../js/util.js'; import { team } from './balance.mjs';
const N=+process.argv[2]||200; const G=[0,0],S=[0,0],H=[0,0],P=[0,0],F=[0,0];
for(let k=0;k<N;k++){const r=makeRng(k+9);const A=team(r,5),B=team(r,5);for(const T of [[A,B],[B,A]]){const m=new Match({teams:T,user:-1,seed:k*3+1});m.begin();while(m.state!=='over'){m.step();m.events.length=0;if(m.state==='periodEnd')m.nextPeriod();}
for(const t of[0,1]){G[t]+=m.score[t];S[t]+=m.shots[t];H[t]+=m.hits[t];P[t]+=m.poss[t];F[t]+=m.fow[t];}}}
const n=N*2;console.log('goals',G.map(x=>(x/n).toFixed(2)),'shots',S.map(x=>(x/n).toFixed(2)),'hits',H.map(x=>(x/n).toFixed(1)),'poss',P.map(x=>(x/n).toFixed(1)),'fow',F.map(x=>(x/n).toFixed(1)));
