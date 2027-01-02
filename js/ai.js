/* 电脑指挥。生成器逐步产出动作，界面可逐条播放；中方的"参谋代管"与日军共用攻击评估。 */
(function (root) {
  'use strict';
  const G = root.GEO || require('./geo.js'), E = root.ENG || require('./engine.js');
  const { nb, dist, cities } = G, { TERR, STACK, clamp } = E;

  /* 到目标格的行军代价场（忽略敌军，但敌占格加价） */
  function trek(m) { // 每条格边的行军代价，不通者为 0，随地图缓存
    if (m.trek) return m.trek; const t = new Float64Array(G.N * 6);
    for (let a = 0; a < G.N; a++) for (let d = 0; d < 6; d++) {
      const e = a * 6 + d, j = nb(a, d); if (j < 0 || TERR[m.terr[j]].no) continue;
      const link = m.link[e], rv = m.riv[e]; t[e] = (link ? 1 : Math.min(3, TERR[m.terr[a]].mv) || 1) + (rv ? rv === 2 ? (link ? 1 : 2.5) : (link ? 0 : 0.7) : 0);
    }
    return m.trek = t;
  }
  const fields = new WeakMap(); // 代价场只随地图与敌军位置变化，己方调动后仍可沿用
  function field(S, side, goal) {
    const v = E.view(S), m = E.map(S), them = side === 'CN' ? 2 : 1;
    if (!v.sig) v.sig = {}; const sig = v.sig[side] || (v.sig[side] = [...v.at].filter(([h]) => v.occ[h] === them).map(([h]) => h).sort((a, b) => a - b).join());
    let box = fields.get(S); if (!box) fields.set(S, box = {});
    let q = box[side]; if (!q || q.sig !== sig || q.m !== m) q = box[side] = { sig, m, f: new Map() };
    if (q.f.has(goal)) return q.f.get(goal);
    const dd = new Float64Array(G.N).fill(1e9), h = new E.Heap(), t = trek(m);
    dd[goal] = 0; h.push(0, goal);
    while (h.size) {
      const a = h.pop(), c = h.k; if (c > dd[a]) continue;
      const x = v.occ[a] === them ? 0.8 : 0;
      for (let d = 0, e = a * 6; d < 6; d++, e++) {
        if (!t[e]) continue; const j = nb(a, d), n = c + (t[e] + x);
        if (n < dd[j]) { dd[j] = n; h.push(n, j); }
      }
    }
    q.f.set(goal, dd); return dd;
  }
  /* 当前战线目标：计划表中第一个未占领且已到期的 */
  function objective(S, front) {
    const op = S.ops?.find(o => o.f === front && o.goal), list = op ? [[op.goal, 1]] : E.scen(S).fronts[front] || [];
    for (const [n, t, pass] of list) {
      if (t > S.turn) continue;
      const h = G.loc(n);
      if (S.own[h] === 1) continue;
      if (pass && S.passed && S.passed[n]) continue;
      return { n, h };
    }
    return null;
  }

  /* 搜集对某敌格的最佳攻击组合 */
  function assemble(S, T, pool, side, want, maxHex) {
    const m = E.map(S), cand = [];
    for (const { u, R } of pool) {
      let best = null;
      for (let d = 0; d < 6; d++) {
        const p = nb(T, d); if (p < 0) continue;
        const e = R.get(p); if (!e || (!e.end && p !== u.hex)) continue;
        const rv = m.riv[T * 6 + d], k = rv === 2 ? 0.6 : rv === 1 ? 0.85 : 1;
        const s = k * 10 - e.c * 0.15 + (p === u.hex ? 1.2 : 0) + TERR[m.terr[p]].df * 0.4;
        if (!best || s > best.s) best = { p, s, k };
      }
      if (best) cand.push({ u, R, p: best.p, w: E.unitAtk(u) * best.k });
    }
    if (!cand.length) return null;
    cand.sort((a, b) => b.w - a.w);
    const load = {}, use = [], pos = {};
    let pl = null;
    for (const c of cand) {
      const opts = [];
      for (let d = 0; d < 6; d++) {
        const p = nb(T, d); if (p < 0) continue;
        const e = c.R.get(p); if (!e || (!e.end && p !== c.u.hex)) continue;
        const have = E.at(S, p).filter(x => !use.some(q => q.u === x)).length + (load[p] || 0) - (c.u.hex === p ? 1 : 0);
        if (have >= STACK) continue;
        const rv = m.riv[T * 6 + d], k = rv === 2 ? 0.6 : rv === 1 ? 0.85 : 1;
        opts.push([k * 10 + (load[p] ? 0 : 1.1) - e.c * 0.1 + (p === c.u.hex ? 0.8 : 0), p]);
      }
      if (!opts.length) continue;
      opts.sort((a, b) => b[0] - a[0]);
      const p = opts[0][1];
      if (!load[p] && Object.keys(load).length >= maxHex) continue;
      load[p] = (load[p] || 0) + 1; pos[c.u.id] = p; use.push({ u: c.u, R: c.R, p });
      pl = E.plan(S, use.map(q => q.u), T, { pos });
      if (!pl) return null;
      if (pl.r >= want) break;
      if (use.length >= 7) break;
    }
    return pl && { T, use, pl };
  }
  function* strike(S, a, side, adv) {
    for (const q of a.use) if (q.u.hex !== q.p) {
      const path = E.move(S, q.u, q.p, E.reach(S, q.u));
      if (path) yield { k: 'move', u: q.u, path };
    }
    const ids = a.use.filter(q => dist(q.u.hex, a.T) === 1).map(q => q.u.id);
    if (!ids.length) return;
    const f = E.plan(S, ids.map(i => E.unit(S, i)), a.T);
    if (!f || f.r < (side === 'JP' ? 0.72 : 0.95)) return;
    const air = S.air[side] > 0 && f.r > 0.8 && f.r < 1.7 && !f.def[0].virt, cost = E.artyCost(f.att);
    const arty = side === 'JP' ? f.r < 1.5 && E.rnd(S) < 0.55 : S.res.arms > cost + 25 && f.r < 1.8 && !f.def[0].virt;
    const res = E.battle(S, ids, a.T, { air, arty, adv });
    if (res) yield { k: 'battle', res };
  }

  /* ================= 日军 ================= */
  function* japan(S) {
    const sc = E.scen(S), sup = () => E.supplies(S, 'JP');
    S.passed = S.passed || {};
    for (const l of Object.values(sc.fronts)) for (const [n, , pass] of l) if (pass && S.own[G.loc(n)] === 1) S.passed[n] = 1;
    // 各战线无目标时，寻找附近可打的城市；未到期则休整
    const goal = {}, act = {};
    for (const f of new Set([...Object.keys(sc.fronts), ...(S.ops || []).map(o => o.f)])) { goal[f] = objective(S, f); act[f] = !!goal[f]; }
    const fit = u => u.org >= 42 && u.sup >= 22 && u.str > u.max * 0.42 && !u.acted && !u.busy;

    const late = sc.war && S.turn >= sc.war.from, lone = u => { const c = E.cityOn(S, u.hex); return c && E.at(S, u.hex).length < 2 ? c.vp : -1; }; // 独守一城者的城值
    const room = late && cities.filter(c => S.own[c.hex] === 1).length < sc.war.seize[1];
    const empty = T => room && E.cityOn(S, T) && !E.at(S, T).length && !S.quit?.[E.cityOn(S, T).n]; // 相持阶段，守备部队也会占领无人驻守的城
    const care = late ? 1.9 + sc.war.thrift * (1 - Math.min(1, S.jpRes / 350)) : 1.9; // 兵源越紧越惜兵
    for (let guard = 0; guard < 40; guard++) {
      const mine = S.units.filter(u => u.side === 'JP' && fit(u));
      const pool = mine.map(u => ({ u, R: E.reach(S, u) }));
      const targets = new Map();
      for (const q of pool) for (const h of q.R.keys()) for (let d = 0; d < 6; d++) {
        const j = nb(h, d); if (j < 0 || targets.has(j)) continue;
        if (E.defenders(S, j, 'JP')) targets.set(j, 1);
      }
      let best = null;
      for (const T of targets.keys()) {
        const near = pool.filter(q => {
          const g = goal[q.u.front];
          if (!g && empty(T) && dist(q.u.hex, T) <= sc.war.seize[0]) return lone(q.u) < E.cityOn(S, T).vp;
          if (q.u.front === 'gar') return dist(q.u.hex, T) <= 1 || (dist(q.u.hex, T) <= 3 && S.own[T] === 1);
          if (!g) return dist(q.u.hex, T) <= 1;
          const F = field(S, 'JP', g.h); return F[T] <= F[q.u.hex] + 1.5 || dist(q.u.hex, T) <= 1;
        });
        if (!near.length) continue;
        const a = assemble(S, T, near, 'JP', 1.55, 4); if (!a) continue;
        const c = E.cityOn(S, T), g = goal[a.use[0].u.front], F = g && field(S, 'JP', g.h), p = a.pl;
        const prog = F ? clamp(F[a.use[0].u.hex] - F[T], -2, 4) : 0;
        const pw = E.cityOn(S, T) && p.def[0].virt ? 0.95 : p.pw;
        let s = pw * (3 + prog * 1.6 + (c ? 2 + c.vp * 0.9 : 0) + (g && T === g.h ? 8 : 0) + (p.esc.length ? 0 : 5) + (S.own[T] === 1 ? 3 : 0)) + (p.ld - p.la * care) * 0.35;
        if (g && T === g.h && p.r > 0.8) s += 2.5; // 对主目标愿意硬啃
        if (p.r < 0.75) s -= 8;
        if (!act[a.use[0].u.front] && S.own[T] === 0 && !empty(T)) s -= 4;
        const far = sup()[T]; if (far > 9 && far < 1e8) s -= (far - 9) * 1.2;
        if (!best || s > best.s) best = { s, a };
      }
      if (!best || best.s < 2) break;
      let did = false;
      for (const step of strike(S, best.a, 'JP', best.a.use.length > 3 ? 2 : 1)) { did = true; yield step; }
      if (!did) for (const q of best.a.use) q.u.acted = 1;
    }

    // 行军与休整
    const rest = S.units.filter(u => u.side === 'JP' && !u.acted && !u.busy && u.mp > 0).sort((a, b) => b.str - a.str);
    const open = cities.filter(c => S.own[c.hex] === 1 && c.vp > 0 && !S.quit?.[c.n] && !E.at(S, c.hex).length), hot = c => S.units.some(u => u.side === 'CN' && dist(u.hex, c.hex) <= 3);
    const need = open.filter(hot).sort((a, b) => b.vp - a.vp), span = late ? 12 : 7; // 相持阶段分兵守城：先补受威胁的，再补空城
    if (late) need.push(...open.filter(c => !need.includes(c)).sort((a, b) => b.vp - a.vp));
    const taken = new Set(); // 本回合已派人回防的城
    for (const u of rest) {
      if (!S.units.includes(u) || u.mp <= 0) continue;
      const here = S.quit && S.quit[E.cityOn(S, u.hex)?.n]; // 身在待撤之城：必须离开；原防已失则改投最近的城
      if (u.pull != null && (S.own[u.pull] !== 1 || (!here && dist(u.hex, u.pull) <= 1))) delete u.pull;
      if (here && (u.pull == null || u.pull === u.hex)) { const c = cities.filter(c => S.own[c.hex] === 1 && !S.quit[c.n]).sort((a, b) => dist(a.hex, u.hex) - dist(b.hex, u.hex))[0]; if (c) u.pull = c.hex; }
      const R = E.reach(S, u), g = u.pull != null ? { h: u.pull } : goal[u.front], weak = !(u.org >= 42 && u.str > u.max * 0.42), cut = sup()[u.hex] > 1e8;
      let dest = u.hex;
      if ((u.front === 'gar' || !g) && u.pull == null && !(late && (cut || u.sup < 22))) {
        const c = need.find(c => !taken.has(c.hex) && dist(c.hex, u.hex) <= span && !(E.cityOn(S, u.hex) && E.at(S, u.hex).length === 1 && E.cityOn(S, u.hex).vp >= c.vp));
        if (c) { const F = field(S, 'JP', c.hex); let b = F[u.hex]; for (const [h, e] of R) if (e.end && F[h] < b - 0.01) { b = F[h]; dest = h; } if (dest === c.hex) taken.add(c.hex); }
      } else if (u.pull == null && (cut || weak || u.sup < 22)) { // 退向兵站
        let b = 1e9; for (const [h, e] of R) { if (!e.end && h !== u.hex) continue; const d = sup()[h] + (E.view(S).zoc.CN[h] ? 2 : 0) + (h === u.hex ? 0 : 1); if (d < b) { b = d; dest = h; } }
      } else {
        const F = field(S, 'JP', g.h), Z = E.view(S).zoc.CN;
        let b = -1e9;
        for (const [h, e] of R) {
          if (!e.end && h !== u.hex) continue;
          const d = sup()[h], fr = E.at(S, h).filter(x => x !== u).length;
          let near = 0; for (let k = 0; k < 6; k++) { const j = nb(h, k); if (j >= 0 && E.at(S, j).some(x => x.side === 'JP' && x !== u)) near++; }
          let s = -F[h] * 1.5 + Math.min(2, near) * 0.5 + fr * 0.4 + (h === u.hex ? 0.3 : 0);
          if (d < 1e8) s -= Math.max(0, d - 7) * 1.2; else s -= S.own[h] === 1 ? 6 : 1.5;
          if (Z[h] && !near && !fr) s -= 1;
          if (s > b) { b = s; dest = h; }
        }
      }
      if (dest !== u.hex) { const path = E.move(S, u, dest, R); if (path) yield { k: 'move', u, path }; }
    }
    E.vacate(S);
  }

  /* ================= 中方代管 ================= */
  const threats = new WeakMap();
  function threatMap(S) {
    const v = E.view(S); if (v.thr) return v.thr;
    const key = S.units.reduce((a, u) => u.side === 'JP' ? a + u.hex + ':' + E.unitAtk(u) + u.front + ';' : a, ''), old = threats.get(S); // 日军未变时沿用
    if (old?.key === key) return v.thr = old.th;
    const th = new Float64Array(G.N); threats.set(S, { key, th });
    for (const u of S.units) if (u.side === 'JP') { const p = E.unitAtk(u) * (u.front === 'gar' ? 0.35 : 1); for (let i = 0; i < G.N; i++) { const d = dist(i, u.hex); if (d <= 4) th[i] += p * (d <= 1 ? 1 : d === 2 ? 0.8 : d === 3 ? 0.5 : 0.22); } }
    return v.thr = th;
  }
  function* china(S, o) {
    o = o || {};
    const m = E.map(S), only = o.only, near = u => S.units.some(x => x.side === 'JP' && dist(x.hex, u.hex) <= 5); // 驻守的军只在敌军逼近时动用
    const mineOk = u => u.side === 'CN' && !u.acted && !u.busy && (!only || only.includes(u.id)) && (!u.post || (!only && near(u)));
    const keyV = c => (E.scen(S).keys[c.n] || 0) * 0.6 + c.vp * 0.6;
    // 1 反击
    for (let guard = 0; guard < 16; guard++) {
      const TH = threatMap(S);
      const pool = S.units.filter(u => mineOk(u) && u.org > 50 && u.str > u.max * 0.5 && u.sup > 30).filter(u => {
        const c = E.cityOn(S, u.hex); return !(c && keyV(c) > 4 && E.at(S, u.hex).length < 2 && TH[u.hex] > 30);
      }).map(u => ({ u, R: E.reach(S, u) }));
      const tg = new Set();
      for (const q of pool) for (const h of q.R.keys()) for (let d = 0; d < 6; d++) { const j = nb(h, d); if (j >= 0 && E.defenders(S, j, 'CN')) tg.add(j); }
      let best = null;
      for (const T of tg) {
        const a = assemble(S, T, pool, 'CN', 1.6, 4); if (!a) continue;
        const p = a.pl, c = E.cityOn(S, T); if (p.r < 1.12) continue;
        const s = p.pw * (2 + (c ? 2 + keyV(c) : 0) + (p.esc.length ? 0 : 7)) + p.ld * 2.2 - p.la * 0.9 - (TH[T] > 160 ? 3 : 0);
        if (!best || s > best.s) best = { s, a };
      }
      if (!best || best.s < 2.5) break;
      let did = false; const city = E.cityOn(S, best.a.T);
      for (const st of strike(S, best.a, 'CN', city || !best.a.pl.esc.length ? 1 : 0)) { did = true; yield st; }
      if (!did) for (const q of best.a.use) q.u.acted = 1;
    }
    // 2 防御部署
    const TH = threatMap(S), hot = cities.filter(c => S.own[c.hex] === 0).map(c => { let t = 0; for (const u of S.units) if (u.side === 'JP' && u.front !== 'gar') { const d = dist(u.hex, c.hex); if (d <= 9) t += E.unitAtk(u) / (1 + d * 0.8); } return { c, t, v: keyV(c), have: 0 }; }).filter(x => x.t > 4 && x.v > 0.5);
    const list = S.units.filter(mineOk).sort((a, b) => TH[b.hex] - TH[a.hex]);
    for (const u of S.units) if (u.side === 'CN') for (const x of hot) { const d = dist(u.hex, x.c.hex); if (d <= 2) x.have += E.unitDef(u) * (d ? 0.5 : 1); }
    for (const u of list) {
      if (!S.units.includes(u)) continue;
      const lvl = u.str / u.max, zone = E.view(S).zoc.JP[u.hex], c0 = E.cityOn(S, u.hex);
      if (u.type === 'gue') { yield* guerrilla(S, u); continue; }
      if (lvl < 0.45 && !zone && E.reinfNeed(S, u)) { E.reinforce(S, u); continue; }
      // 指派城市
      let tgt = null, tb = 0;
      for (const x of hot) { const d = dist(u.hex, x.c.hex), w = x.v * Math.min(3, x.t / 14) / (1 + x.have / (x.t * 3 + 20)) / (2 + d * 0.7); if (w > tb) { tb = w; tgt = x; } }
      const R = E.reach(S, u), F = tgt && field(S, 'CN', tgt.c.hex), sup = E.supplies(S, 'CN'), my = E.unitDef(u);
      let dest = u.hex, b = -1e9;
      for (const [h, e] of R) {
        if (!e.end && h !== u.hex) continue;
        const te = TERR[m.terr[h]], c = E.cityOn(S, h), fr = E.at(S, h).filter(x => x !== u), th = TH[h] * 0.75, dug = h === u.hex ? u.dig : 0;
        const pw = (fr.reduce((a, x) => a + E.unitDef(x) * (1 + 0.12 * x.dig), 0) + my * (1 + 0.12 * dug)) * te.df * (c ? 1 + 0.12 * c.size : 1) * (m.fort[h] ? 1.2 : 1);
        let s = 0;
        if (c) s += keyV(c) * (th > 8 ? 1 : 0.15) * (fr.length ? 0.45 : 1);
        if (F) s -= Math.max(0, F[h] - 1.5) * 1.1;
        if (th > 5) { s += te.df * 1.6 + (m.fort[h] ? 1.5 : 0) + dug * 0.6; if (pw < th * 0.8) s -= (th * 0.8 / Math.max(5, pw) - 1) * (c && keyV(c) > 6 ? 1.2 : 3); }
        let near = 0; for (let k = 0; k < 6; k++) { const j = nb(h, k); if (j >= 0 && E.at(S, j).some(x => x.side === 'CN' && x !== u)) near++; }
        s += Math.min(2, near) * 0.5; if (sup[h] > 10) s -= 4; if (h === u.hex) s += 0.6;
        if (lvl < 0.4 && th > 30) s -= 5;
        if (s > b) { b = s; dest = h; }
      }
      if (!tgt && TH[u.hex] < 5 && S.rail.CN > 0 && !zone) { // 后方部队沿铁路驰援
        const x = hot.slice().sort((a, b) => b.v * b.t / (b.have + 30) - a.v * a.t / (a.have + 30))[0], rr = x && E.railReach(S, u);
        if (x) { let bd = dist(u.hex, x.c.hex) - 3, to = -1; for (const h of rr) { const d = dist(h, x.c.hex); if (d < bd) { bd = d; to = h; } } if (to >= 0) { const from = u.hex; if (E.railMove(S, u, to)) { x.have += my; yield { k: 'move', u, path: [from, to], rail: 1 }; continue; } } }
      }
      if (dest !== u.hex) { const path = E.move(S, u, dest, R); if (path) yield { k: 'move', u, path }; if (tgt) tgt.have += my * 0.5; }
      else if (E.canAct(u)) { if (u.str < u.max * 0.82 && E.reinfNeed(S, u)?.n > 1.2) E.reinforce(S, u); else if (TH[u.hex] > 12 && u.dig < 3 && S.res.arms > 6) E.dig(S, u); }
      const c = E.cityOn(S, u.hex); u.st = c && keyV(c) >= 8 && E.supplies(S, 'CN')[u.hex] <= 10 ? 'hold' : u.str < u.max * 0.45 ? 'flex' : 'std';
      void c0;
    }
    if (o.econ !== false) economy(S);
  }
  function* guerrilla(S, u) {
    if (u.str < u.max * 0.6 && E.reinfNeed(S, u)) { E.reinforce(S, u); return; }
    const m = E.map(S), R = E.reach(S, u), TH = threatMap(S); let dest = u.hex, b = -1e9;
    for (const [h, e] of R) { if (!e.end && h !== u.hex) continue; let s = (m.rail[h] && S.own[h] === 1 && !S.broken[h] ? 4 : 0) + TERR[m.terr[h]].df * 1.5 - TH[h] * 0.035 - (E.view(S).zoc.JP[h] ? 0.8 : 0) - dist(h, u.hex) * 0.1; if (s > b) { b = s; dest = h; } }
    if (dest !== u.hex) { const p = E.move(S, u, dest, R); if (p) yield { k: 'move', u, path: p }; }
    if (m.rail[u.hex] && !S.broken[u.hex]) { E.sabotage(S, u); yield { k: 'sab', u, h: u.hex }; }
  }
  function economy(S) {
    const war = E.scen(S).war, need = war ? E.upkeep(S) : 0;
    if (war && S.hungry && S.ration < 0.6 && S.turn > war.from) { // 长期缺粮：裁撤后方最残破的军
      const u = S.units.filter(u => !u.home && u.type !== 'gue' && u.type !== 'elite' && u.type !== 'mech' && u.str < u.max * 0.7 && E.canDisband(S, u)).sort((a, b) => a.str - b.str)[0]; if (u) E.disband(S, u);
    }
    const list = S.units.filter(u => u.side === 'CN' && E.canAct(u) && !u.moved && u.str < u.max * 0.9).sort((a, b) => a.str / a.max - b.str / b.max);
    for (const u of list) if (S.res.men > 15 && S.res.arms > 10) E.reinforce(S, u);
    if (war && S.res.arms > 110) { const u = S.units.filter(u => u.type === 'inf' && u.str > u.max * 0.75 && E.canRefit(S, u)).sort((a, b) => b.exp - a.exp)[0]; if (u) E.refit(S, u); } // 械弹有余则换装
    const at = S.res.grain >= need * 2 || !war ? E.recruitAt(S) : []; // 长局先看养不养得起
    S.pol.draft = S.res.men < 40 && S.will > 48 ? 2 : S.res.men > 150 ? 0 : 1; S.pol.tax = S.res.grain < Math.max(80, need * 0.6) && S.will > 40 ? 2 : S.res.grain > Math.max(500, need * 4) ? 0 : 1;
    if (!at.length) return;
    const hub = at.sort((a, b) => b.size - a.size)[0];
    if (S.dead.some(d => d.side === 'CN') && S.res.men > 60 && S.res.arms > 45) { const d = S.dead.filter(d => d.side === 'CN' && E.REC[d.type])[0]; if (d) E.recruit(S, d.type === 'elite' && S.res.arms < 80 ? 'inf' : d.type, hub.hex, d); }
    else if (S.res.men > 80 && S.res.arms > 50 && S.res.grain > 160) E.recruit(S, 'inf', hub.hex);
  }
  root.AI = { japan, china, economy, field, threatMap, objective };
  if (typeof module !== 'undefined') module.exports = root.AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
