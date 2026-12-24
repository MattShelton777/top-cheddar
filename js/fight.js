// The fight minigame, separate from drawing so it can be simulated.
export function newFight(me, op, rng = Math.random) { return { me, op, rng, t: 0, st: 'ask', hp: [100, 100], gas: 100, a: 0, b: 0, cd: 0, bcd: 1.1, tel: 0, hit: [0, 0], guard: false, og: 0, spam: 0, ev: [] }; }
// inp: {punch: fresh press, block: held}
// os: opponent speed, slows his swings but not yours
export function stepFight(F, dt, inp, os = 1) {
  const r = F.rng, S = p => p.a[3], ev = F.ev; for (const i of [0, 1]) F.hit[i] = Math.max(0, F.hit[i] - dt);
  F.t += dt; F.a = Math.max(0, F.a - dt); F.b = Math.max(0, F.b - dt); F.cd -= dt; F.og = Math.max(0, F.og - dt); F.spam = Math.max(0, F.spam - dt * .9); F.gas = Math.min(100, F.gas + dt * (inp.block ? 34 : 24)); F.guard = inp.block && F.a <= 0;
  if (inp.punch && F.cd <= 0) {
    F.a = .18; F.cd = .3; F.guard = false; const tired = F.gas < 22; F.gas = Math.max(0, F.gas - 20); F.spam += 1; const open = F.open > F.t;
    if (F.og > 0) { ev.push('blocked'); F.cd = .62; F.tel = F.tel > 0 ? F.tel : .26; }                         // punched into his guard: here comes the counter
    else { const d = (5.6 + S(F.me) * .8 - S(F.op) * .3 + r() * 4) * (tired ? .35 : 1) * (open ? 1.45 : 1); F.hp[1] -= d; F.hit[1] = .16; ev.push('land'); if (r() < .12 + F.spam * .12) F.og = .5 + r() * .3; }
  }
  F.bcd -= dt * os;
  if (F.tel > 0) { F.tel -= dt * os; if (F.tel <= 0) { F.b = .2; F.bcd = .55 + r() * .8 - S(F.op) * .035; if (F.guard) { ev.push('parry'); F.og = 0; F.cd = 0; F.open = F.t + .75; F.bcd += .5; } else { F.hp[0] -= 7 + S(F.op) * 1.35 - S(F.me) * .4 + r() * 5; F.hit[0] = .2; F.cd = Math.max(F.cd, .25); ev.push('ouch'); } } }
  else if (F.bcd <= 0) { F.tel = .46 - S(F.op) * .012; F.og = 0; }
  if (F.hp[0] <= 0 || F.hp[1] <= 0 || F.t > 18) { F.win = F.hp[1] <= F.hp[0] ? 1 : 0; F.st = 'end'; F.t = 0; }
}
