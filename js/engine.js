/* 规则引擎：移动、控制区、会战、补给、征募、经济与事件。无界面依赖，可在 Node 里跑。 */
(function (root) {
  'use strict';
  const G = root.GEO || require('./geo.js');
  const { N, nb, dist, cities, cityByName } = G;
  const STACK = 3, FULL = 5, LIMIT = 10; // 堆叠上限；补给充足 / 勉强的兵站距离
  const K = 0.105; // 伤亡系数

  const TERR = {
    plain: { n: '平原', mv: 1, df: 1, sp: 1 }, paddy: { n: '水网稻田', mv: 1.5, df: 1.2, sp: 1.1 }, hill: { n: '丘陵', mv: 2, df: 1.35, sp: 1.5 },
    mount: { n: '山地', mv: 3, df: 1.7, sp: 2.2 }, desert: { n: '荒漠草原', mv: 2, df: 1, sp: 1.8 }, flood: { n: '黄泛区', mv: 3, df: 1.35, sp: 3 },
    lake: { n: '湖泊', no: 1 }, sea: { n: '海域', no: 1 }, out: { n: '界外', no: 1 }
  };
  const TYPES = {
    inf: { n: '步兵军', mp: 4, atk: 1.0, def: 1.2, max: 22 }, elite: { n: '精锐军', mp: 4, atk: 1.55, def: 1.75, max: 26 }, weak: { n: '地方军', mp: 4, atk: 0.75, def: 0.95, max: 22 },
    cav: { n: '骑兵军', mp: 6, atk: 0.95, def: 0.8, max: 11 }, gue: { n: '敌后军', mp: 5, atk: 1.05, def: 1.0, max: 18 }, mech: { n: '机械化军', mp: 6, atk: 2.1, def: 1.9, max: 26 },
    jdiv: { n: '常设师团', mp: 4, atk: 3.4, def: 3.5, max: 25 }, jres: { n: '特设师团', mp: 4, atk: 2.7, def: 2.9, max: 22 }, jsec: { n: '警备师团', mp: 4, atk: 2.3, def: 2.6, max: 15 },
    jbrig: { n: '混成旅团', mp: 4, atk: 2.2, def: 2.7, max: 8 }, jtank: { n: '战车师团', mp: 7, atk: 4.2, def: 2.7, max: 13 }
  };
  const TRAITS = {
    守城: '据守城市时防御 +20%', 山地: '丘陵山地攻防 +15%', 攻坚: '进攻 +10%', 大刀: '进攻时不惧近战，进攻 +6%、防御 +4%', 顽强: '更不易溃退，士气损失 −20%',
    游击: '不受控制区阻滞，就地取粮，可深入敌后', 机动: '每回合机动力 +1', 天炉: '同格部队防御 +10%'
  };
  const STANCE = { std: { n: '固守', d: '按形势进退' }, hold: { n: '死守', d: '不轻易后撤，但伤亡加重' }, flex: { n: '机动防御', d: '且战且退，保存兵力' } };
  const REC = {
    weak: { n: '地方军', str: 15, men: 15, arms: 8, grain: 10, t: 2 }, inf: { n: '步兵军', str: 18, men: 18, arms: 18, grain: 14, t: 3 },
    elite: { n: '精锐军', str: 20, men: 20, arms: 46, grain: 18, t: 4 }, cav: { n: '骑兵军', str: 9, men: 9, arms: 12, grain: 12, t: 2 }
  };
  const REFIT = { arms: 30, t: 2 };
  const DRAFT = [{ n: '缓征', men: 0.6, will: 1 }, { n: '常征', men: 1, will: 0 }, { n: '急征', men: 1.6, will: -2 }];
  const TAX = [{ n: '减赋', g: 0.65, will: 1 }, { n: '常赋', g: 1, will: 0 }, { n: '加征', g: 1.5, will: -2 }];
  const level = S => { const d = DIFF[S.diff], m = scen(S).war?.mild ?? 1; return m === 1 ? d : { n: d.n, jp: 1 + (d.jp - 1) * m, inc: 1 + (d.inc - 1) * m }; }; // 长局回合多，难度差会逐回合累积，故收窄
  const DIFF = { easy: { n: '从容', jp: 0.88, inc: 1.2 }, norm: { n: '艰苦', jp: 1, inc: 1 }, hard: { n: '危局', jp: 1.18, inc: 0.82 } };
  const foe = s => s === 'CN' ? 'JP' : 'CN';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const r1 = v => Math.round(v * 10) / 10;

  function rnd(S) { // mulberry32，状态随存档
    let t = S.rng = (S.rng + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  const map = S => G.build(S.flags);
  const army = (S, side) => S.units.reduce((a, u) => a + (u.side === side ? u.str : 0), 0);
  const scen = S => root.SCEN.find(x => x.id === S.scen);
  const counts = (S, c) => !c.far || !!scen(S).war; // 昆明只在长局计入收入、补给与编练

  /* 剧本参数可写常数，也可写 [[起始回合, 值], …]，随战争进程变化 */
  const sched = (v, t) => Array.isArray(v) ? v.reduce((a, q) => q[0] <= t ? q[1] : a, v[0][1]) : v;
  const now = (S, k) => sched(scen(S)[k], S.turn);

  /* ---------- 日期与天候 ---------- */
  function date(S, t) {
    const [y, m, h] = scen(S).start, k = (y * 24 + (m - 1) * 2 + h - 1) + (t ?? S.turn) - 1;
    return { y: Math.floor(k / 24), m: Math.floor((k % 24) / 2) + 1, h: k % 2, k };
  }
  const dateStr = (S, t) => { const d = date(S, t); return `${d.y}年${d.m}月${d.h ? '下' : '上'}半月`; };
  function weather(S) {
    const { m, h } = date(S);
    if (m === 12 || m <= 2) return { id: 'cold', n: '严寒', d: '北纬36度以北河流封冻，可徒涉；北方部队士气恢复减半' };
    if ((m === 6 && h) || (m === 7 && !h)) return { id: 'rain', n: '梅雨', d: '江淮江南道路泥泞，移动 +0.5，空中支援减半' };
    if (m === 7 || m === 8) return { id: 'hot', n: '酷暑', d: '行军疫病，南方部队士气恢复略减' };
    if (m === 9 || m === 10) return { id: 'harvest', n: '秋收', d: '新粮登场，粮赋大增' };
    return { id: 'fair', n: '晴和', d: '无特别影响' };
  }
  const HARV = { 5: 0.8, 6: 1.7, 7: 1.3, 8: 0.9, 9: 1.7, 10: 1.8, 11: 1.0 };

  /* ---------- 索引（随 S.ver 失效） ---------- */
  const views = new WeakMap();
  function touch(S) { S.ver++; }
  function view(S) {
    let v = views.get(S);
    if (v && v.ver === S.ver) return v;
    const m = map(S), at = new Map(), zoc = { CN: new Uint8Array(N), JP: new Uint8Array(N) }, frozen = weather(S).id === 'cold';
    for (const u of S.units) {
      if (u.hex < 0) continue;
      if (!at.has(u.hex)) at.set(u.hex, []);
      at.get(u.hex).push(u);
      if (u.str < 4 || u.org < 10) continue;
      for (let d = 0; d < 6; d++) {
        const j = nb(u.hex, d);
        if (j < 0 || TERR[m.terr[j]].no) continue;
        if (m.riv[u.hex * 6 + d] === 2 && !(frozen && G.hexLat(j) > 36)) continue;
        zoc[u.side][j] = 1;
      }
    }
    const occ = new Uint8Array(N); // 0 空，1 我军，2 日军
    for (const [h, us] of at) occ[h] = us[0].side === 'CN' ? 1 : 2;
    v = { ver: S.ver, at, zoc, frozen, occ };
    views.set(S, v);
    return v;
  }
  const at = (S, h) => view(S).at.get(h) || [];
  const enemyAt = (S, h, side) => { const a = at(S, h); return a.length && a[0].side !== side ? a : null; };
  const cityOn = (S, h) => { const c = map(S).cityAt[h]; return c >= 0 ? cities[c] : null; };
  const owns = (S, name, side) => S.own[cityByName[name].hex] === (side === 'JP' ? 1 : 0);
  const sideNo = s => s === 'JP' ? 1 : 0;
  const unit = (S, id) => S.units.find(u => u.id === id);
  const T = u => TYPES[u.type];
  const maxMp = u => T(u).mp + (u.tr.includes('机动') ? 1 : 0);
  const pol = u => u.side === 'JP' ? 'JP' : 'CN';

  /* ---------- 移动 ---------- */
  function stepCost(S, side, a, d, v, m) {
    const j = nb(a, d);
    if (j < 0) return Infinity;
    const te = TERR[m.terr[j]];
    if (te.no) return Infinity;
    const link = m.link[a * 6 + d], me = sideNo(side), broken = S.broken[a] || S.broken[j];
    let c = te.mv;
    if (link === 2 && !broken && S.own[a] === me && S.own[j] === me) c = 0.5;
    else if (link) c = Math.min(c, m.terr[j] === 'mount' ? 1.5 : 1);
    const rv = m.riv[a * 6 + d];
    if (rv && !(v.frozen && G.hexLat(j) > 36)) c += rv === 2 ? (link ? 1 : 2) : (link ? 0 : 1);
    if (S.wx === 'rain' && c >= 1 && G.hexLat(j) < 33) c += 0.5;
    return c;
  }
  const blocked = (S, side, j) => !!enemyAt(S, j, side) || (S.own[j] !== sideNo(side) && (S.gar[j] || 0) > 0);

  class Heap { // 键与值分存两列；pop 返回值，键留在 this.k
    constructor() { this.K = []; this.V = []; this.k = 0; this.size = 0; }
    push(k, v) { const { K, V } = this; let i = this.size++; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
    pop() {
      const { K, V } = this, t = V[0], n = --this.size; this.k = K[0];
      if (n) { const k = K[n], v = V[n]; let i = 0; for (; ;) { const l = 2 * i + 1; let s = i, b = k; if (l < n && K[l] < b) { s = l; b = K[l]; } if (l + 1 < n && K[l + 1] < b) { s = l + 1; b = K[l + 1]; } if (s === i) break; K[i] = b; V[i] = V[s]; i = s; } K[i] = k; V[i] = v; }
      return t;
    }
  }

  /* 可达范围：Map(格 → {c 已耗, p 前一格, end 能否停留}) */
  function reach(S, u) {
    const out = new Map([[u.hex, { c: 0, p: -1, end: true }]]);
    if (u.mp <= 0 || u.busy) return out;
    const v = view(S), m = map(S), ez = v.zoc[foe(u.side)], gue = u.type === 'gue', h = new Heap(), full = u.mp >= maxMp(u);
    h.push(0, u.hex);
    while (h.size) {
      const a = h.pop(), c = h.k;
      if (c > out.get(a).c || out.get(a).stop) continue;
      for (let d = 0; d < 6; d++) {
        const j = nb(a, d);
        if (j < 0 || blocked(S, u.side, j)) continue;
        let k = stepCost(S, u.side, a, d, v, m);
        if (k === Infinity) continue;
        if (a === u.hex && full) k = Math.min(k, u.mp); // 全力强渡、翻越，至少能走一格
        const nc = c + k;
        if (nc > u.mp + 1e-9) continue;
        const stop = ez[j] && !gue, old = out.get(j);
        if (old && old.c <= nc) continue;
        out.set(j, { c: nc, p: a, stop, end: (v.at.get(j) || []).length < STACK });
        h.push(nc, j);
      }
    }
    return out;
  }
  function setOwner(S, h, side) {
    if (S.own[h] === sideNo(side)) return;
    S.own[h] = sideNo(side);
    const c = cityOn(S, h);
    if (!c) return;
    S.gar[h] = 0;
    const lost = side === 'JP';
    if (lost) { S.will = clamp(S.will - c.vp * 0.7 * (scen(S).willK || 1), 0, 100); S.res.arms = Math.max(0, S.res.arms - c.arms * 1.5); S.fell[c.n] = S.turn; S.took = S.took.filter(x => x !== c.n); }
    else { S.will = clamp(S.will + (S.back.includes(c.n) ? 0.3 : 0.6 + c.vp * 0.6), 0, 100); S.back.push(c.n); S.took.push(c.n); }
    log(S, lost ? 'bad' : 'good', lost ? `${c.n}失守` : `我军克复${c.n}`, h);
    S.cityEv.push([c.n, side]);
  }
  function move(S, u, dest, R) {
    R = R || reach(S, u);
    const e = R.get(dest);
    if (!e || !e.end || dest === u.hex) return null;
    const path = [dest];
    while (R.get(path[0]).p >= 0) path.unshift(R.get(path[0]).p);
    u.hex = dest; u.mp = e.stop ? 0 : Math.max(0, u.mp - e.c); u.dig = 0; u.moved = 1;
    if (u.type === 'gue') { if (path.length) setOwner(S, dest, u.side); }
    else for (const h of path) setOwner(S, h, u.side);
    touch(S);
    return path;
  }
  /* 多军合兵一处：够得着的先进驻目标格（每格至多 STACK 个军，守备强的优先），其余就近靠拢；
     目标不在敌控制区时，靠拢的军也不踏入敌控制区。只排计划不落子，返回按执行顺序的 [{ u, to }]。
     F 为到目标格的代价场，R 为 Map(编号 → reach 结果)，可省 */
  function gather(S, us, h, F, R) {
    const out = [], rest = [], mv = new Map(), n = j => at(S, j).length + (mv.get(j) || 0), R0 = u => R?.get(u.id) || reach(S, u);
    const go = (u, to) => { mv.set(u.hex, (mv.get(u.hex) || 0) - 1); mv.set(to, (mv.get(to) || 0) + 1); out.push({ u, to }); };
    for (const u of us.filter(u => u.hex !== h).sort((a, b) => unitDef(b) - unitDef(a))) { const r = R0(u); if (r.has(h) && n(h) < STACK) go(u, h); else rest.push([u, r]); }
    for (const [u, r] of rest.sort((a, b) => F[a[0].hex] - F[b[0].hex])) {
      const z = view(S).zoc[foe(u.side)]; let to = -1, b = F[u.hex] - 0.01;
      for (const [j, e] of r) {
        if (j === h || j === u.hex || n(j) >= STACK || (z[j] && !z[h])) continue;
        const s = F[j] + (S.own[j] === sideNo(u.side) ? 0 : 0.5) + e.c * 0.001;
        if (s < b) { b = s; to = j; }
      }
      if (to >= 0) go(u, to);
    }
    return out;
  }
  /* 铁路输送：沿己方铁路，起止都不在敌控制区 */
  function railReach(S, u) {
    const out = new Set(), m = map(S), v = view(S), ez = v.zoc[foe(u.side)], me = sideNo(u.side);
    if (u.moved || u.acted || u.busy || S.rail[u.side] <= 0 || !m.rail[u.hex] || ez[u.hex] || S.own[u.hex] !== me) return out;
    const q = [[u.hex, 0]], seen = new Set([u.hex]);
    while (q.length) {
      const [a, n] = q.shift();
      if (n >= 26) continue;
      for (let d = 0; d < 6; d++) {
        const j = nb(a, d);
        if (j < 0 || m.link[a * 6 + d] !== 2 || seen.has(j) || S.own[j] !== me || S.broken[a] || S.broken[j] || blocked(S, u.side, j) || (ez[j] && !at(S, j).length)) continue;
        seen.add(j); q.push([j, n + 1]);
        if (!ez[j] && at(S, j).length < STACK) out.add(j);
      }
    }
    return out;
  }
  function railMove(S, u, dest) {
    if (!railReach(S, u).has(dest)) return false;
    u.hex = dest; u.mp = 0; u.acted = 1; u.moved = 1; u.dig = 0; S.rail[u.side]--;
    touch(S); return true;
  }

  /* ---------- 补给 ---------- */
  /* 每条格边的运粮代价：[路况完好, 铁路已毁]，不通者为 0。随地图与封冻与否缓存 */
  function haul(m, frozen) {
    const key = frozen ? 'haulF' : 'haul'; if (m[key]) return m[key];
    const ok = new Float64Array(N * 6), cut = new Float64Array(N * 6);
    for (let a = 0; a < N; a++) for (let d = 0; d < 6; d++) {
      const e = a * 6 + d, j = nb(a, d); if (j < 0 || TERR[m.terr[j]].no) continue;
      const l = m.link[e], w = m.riv[e] === 2 && l !== 2 && !frozen ? 0.4 : 0, sp = TERR[m.terr[j]].sp, by = m.cj[a] && m.cj[j] ? 0.5 : l ? Math.min(sp, 0.8) : sp;
      ok[e] = (l === 2 ? 0.35 : by) + w; cut[e] = by + w;
    }
    return m[key] = [ok, cut];
  }
  const lastSup = new WeakMap();
  function supplyMap(S, side) {
    const v = view(S), m = map(S), me = sideNo(side), ez = v.zoc[foe(side)], sc = scen(S), [ok, cut] = haul(m, v.frozen), us = me + 1, occ = v.occ, own = S.own, bad = new Uint8Array(N);
    for (const k in S.broken) if (S.broken[k]) bad[k] = 1;
    /* 己方在后方调动多半不改变通路。通路、归属、敌踪、断轨都没变时，直接沿用上次的结果 */
    const sig = new Uint8Array(N); for (let j = 0; j < N; j++) sig[j] = (occ[j] === us || (!occ[j] && own[j] === me && !ez[j]) ? 1 : 0) | (own[j] === me ? 2 : 0) | bad[j] << 2 | (occ[j] && occ[j] !== us ? 8 : 0);
    let box = lastSup.get(S); if (!box) lastSup.set(S, box = {});
    const old = box[side]; if (old && old.ok === ok && old.beach === S.beach.length && old.sig.every((x, j) => x === sig[j])) return old.dd;
    const src = side === 'CN' ? cities.filter(c => (c.rear || (sc.cnSrc || []).includes(c.n)) && counts(S, c) && S.own[c.hex] === 0).map(c => c.hex)
      : sc.jpSrc.filter(n => owns(S, n, 'JP')).map(n => cityByName[n].hex).concat(S.beach.filter(h => S.own[h] === 1), cities.filter(c => c.port && S.own[c.hex] === 1).map(c => c.hex)); // 日军握有制海权，港口皆可卸载
    const run = starts => {
      const dd = new Float64Array(N).fill(1e9), pre = new Int16Array(N).fill(-1), h = new Heap();
      for (const [x, s] of starts) if (s < dd[x]) { dd[x] = s; h.push(s, x); }
      while (h.size) {
        const a = h.pop(), c = h.k;
        if (c > dd[a]) continue;
        for (let d = 0, e = a * 6; d < 6; d++, e++) {
          if (!ok[e]) continue;
          const j = nb(a, d);
          if (occ[j] !== us && (occ[j] || own[j] !== me || ez[j])) continue;
          const n = c + (bad[a] || bad[j] ? cut[e] : ok[e]);
          if (n < dd[j]) { dd[j] = n; pre[j] = a; h.push(n, j); }
        }
      }
      return [dd, pre];
    };
    const [raw, far] = run(src.map(h => [h, 0])), dep = src.map(h => [h, 0]);
    for (const c of cities) if (S.own[c.hex] === me && counts(S, c) && raw[c.hex] < 1e8 && !enemyAt(S, c.hex, side)) dep.push([c.hex, side === 'CN' ? (c.size > 1 ? 0 : 2) : Math.min(5, raw[c.hex] * 0.14) + (c.size > 1 ? 0 : 1.5)]);
    const [dd, near] = run(dep);
    trails.set(dd, [near, far]); box[side] = { ok, beach: S.beach.length, sig, dd };
    return dd;
  }
  /* 补给来路：从 h 沿补给线回溯到源头，返回途经各格（首格为 h，末格为源头）；断粮返回 null。
     先走到最近的兵站城市，再由兵站走到源头 */
  const trails = new WeakMap();
  function supplyRoute(S, side, h, dd = supplies(S, side)) {
    if (!(dd[h] < 1e8)) return null;
    const out = [h];
    for (const pre of trails.get(dd)) for (let j = pre[out[out.length - 1]]; j >= 0; j = pre[j]) out.push(j);
    return out;
  }
  const srcName = (S, h) => place(S, h) + (cityOn(S, h) ? '' : '登陆场');
  function supplies(S, side) { // 缓存
    const v = view(S); v.sup = v.sup || {};
    return v.sup[side] || (v.sup[side] = supplyMap(S, side));
  }
  const supLevel = d => d <= FULL ? 2 : d <= LIMIT ? 1 : 0;

  /* ---------- 会战 ---------- */
  const supMod = u => u.sup >= 50 ? 1 : u.sup >= 25 ? 0.87 : u.sup > 0 ? 0.7 : 0.5;
  const unitAtk = u => u.str * T(u).atk * (0.4 + 0.6 * u.org / 100) * supMod(u) * (1 + 0.08 * u.exp);
  const unitDef = u => u.str * T(u).def * (0.5 + 0.5 * u.org / 100) * (0.4 + 0.6 * supMod(u)) * (1 + 0.08 * u.exp);
  /* 城市自有守备：日占城市驻有独立守备大队，较中方保安团为强 */
  const garMax = (S, h) => { const c = cityOn(S, h); return c ? c.size + (S.own[h] === 1 ? scen(S).war ? sched(scen(S).war.gar, S.turn) : 2 : 0) : 0; }; // 长局相持阶段，日占城市另有伪军协防
  const garUnit = (S, h) => {
    const g = S.gar[h] || 0, jp = S.own[h] === 1;
    return { id: -1, virt: 1, n: jp ? '守备队' : '保安团', side: jp ? 'JP' : 'CN', type: jp ? 'jbrig' : 'weak', str: g * (jp ? 2.6 : 2.4), max: 13, org: 80, exp: 0, sup: 80, dig: 1, tr: [], hex: h, ag: '', st: 'std' };
  };
  function defenders(S, h, side) {
    const a = enemyAt(S, h, side);
    if (a) return a;
    return S.own[h] !== sideNo(side) && (S.gar[h] || 0) > 0 && cityOn(S, h) ? [garUnit(S, h)] : null;
  }
  /* 水面火力：日军在沿海及已控制的长江江段可得舰炮支援 */
  function naval(S, h) {
    const m = map(S);
    if (now(S, 'noNavy')) return false;
    if (m.coast[h]) return true;
    if (!m.cj[h] || !owns(S, '上海', 'JP')) return false;
    return cities.some(c => c.size && m.cj[c.hex] && S.own[c.hex] === 1 && dist(c.hex, h) <= 3);
  }
  const airEff = (S, h) => (S.wx === 'rain' ? 0.5 : 1) * (map(S).terr[h] === 'mount' ? 0.5 : 1);
  function groups(us) {
    const g = {}; us.forEach(u => g[u.ag] = (g[u.ag] || 0) + 1);
    const k = Object.keys(g).length, top = Math.max(...Object.values(g));
    return clamp(1 + 0.05 * (top - 1) - (us[0].side === 'CN' ? 0.05 : 0.02) * Math.max(0, k - 2), 0.85, 1.15);
  }
  function plan(S, att, h, o) {
    o = o || {};
    const m = map(S), v = view(S), pos = o.pos || {}, side = att[0].side, def = defenders(S, h, side);
    if (!def) return null;
    const te = TERR[m.terr[h]], mods = [], add = (s, t, x) => { if (Math.abs(x - 1) > 0.004) mods.push([s, t, x]); return x; };
    let raw = 0, A = 0, qa = 0, sa = 0;
    const dirs = new Set(), rough = m.terr[h] === 'hill' || m.terr[h] === 'mount';
    for (const u of att) {
      const from = pos[u.id] ?? u.hex, d = G.dirTo(h, from);
      dirs.add(d);
      const base = unitAtk(u); raw += base;
      let k = 1; const rv = m.riv[h * 6 + d];
      if (rv && !(v.frozen && G.hexLat(h) > 36)) k *= rv === 2 ? 0.6 : 0.85;
      if (u.type === 'jtank' || u.type === 'mech') k *= rough ? 0.6 : m.terr[h] === 'paddy' ? 0.75 : 1.05;
      if (u.tr.includes('攻坚')) k *= 1.1;
      if (u.tr.includes('大刀')) k *= 1.06;
      if (u.tr.includes('山地') && rough) k *= 1.15;
      A += base * k; qa += u.str * Math.pow(T(u).def, 1.35); sa += u.str;
    }
    add('A', '渡河与兵种', A / raw);
    const c = cityOn(S, h), jpA = side === 'JP';
    A *= add('A', '多路会攻', 1 + 0.08 * Math.min(4, dirs.size - 1));
    A *= add('A', '指挥协同', groups(att));
    if (o.arty) A *= add('A', '炮火准备', 1.2);
    if (o.air) A *= add('A', '空中支援', 1 + 0.22 * airEff(S, h));
    if (jpA && (naval(S, h))) A *= add('A', '舰炮支援', 1.2);
    let D = 0, rd = 0, qd = 0, sd = 0, dg = 0, org = 0;
    const lead = def.some(u => u.tr.includes('天炉'));
    for (const u of def) {
      let k = 1 + 0.12 * u.dig;
      if (u.tr.includes('守城') && c) k *= 1.2;
      if (u.tr.includes('山地') && rough) k *= 1.15;
      if (u.tr.includes('大刀')) k *= 1.04;
      if (lead) k *= 1.1;
      const b = unitDef(u); rd += b; D += b * k; dg += u.dig * u.str; org += u.org * u.str;
      qd += u.str * Math.pow(T(u).def, 1.35); sd += u.str;
    }
    dg /= sd; org /= sd;
    add('D', '工事与特长', D / rd);
    D *= add('D', te.n, te.df);
    const cf = c ? 1 + 0.12 * c.size : 1, ff = m.fort[h] ? 1.22 : 1;
    D *= add('D', '城防', cf); D *= add('D', '既设国防工事', ff);
    if (!def[0].virt) D *= add('D', '指挥协同', groups(def));
    if (!jpA && naval(S, h)) D *= add('D', '舰炮支援', 1.2);
    if (o.airD) D *= add('D', '空中支援', 1 + 0.18 * airEff(S, h));
    const dj = level(S).jp * ((!jpA && now(S, 'jpKD')) || now(S, 'jpK') || 1);
    if (jpA) A *= add('A', '日军战备', dj); else D *= add('D', '日军战备', dj);
    qa /= sa; qd /= sd;
    const st = def[0].st || 'std', cover = Math.sqrt(te.df * (1 + 0.12 * dg) * cf * ff);
    const r = A / Math.max(0.1, D), esc = escapes(S, h, def[0].side, att.map(u => pos[u.id] ?? u.hex), o.pos ? new Set(att.map(u => u.id)) : null);
    const la = Math.min(K * D / qa, sa * 0.3);
    let ld = K * A / (qd * cover) * (st === 'hold' ? 1.15 : st === 'flex' ? 0.62 : 1);
    ld = Math.min(ld, sd * (st === 'flex' ? 0.3 : 0.45));
    let thr = 1.12 + (c ? 0.06 * c.size : 0) + (ff > 1 ? 0.08 : 0) + (st === 'hold' ? 0.32 : st === 'flex' ? -0.22 : 0) + (org > 70 ? 0.08 : org < 35 ? -0.25 : 0) + (def.some(u => u.tr.includes('顽强')) ? 0.1 : 0);
    if (def[0].virt) thr = 0.85;
    return { att, def, A, D, r, la, ld, sa, sd, thr, esc, mods, pw: pLuck(thr / r), h, side };
  }
  /* 运气为两均匀数之和，取值 0.8~1.2；返回 P(运气 > x) */
  const pLuck = x => x <= 0.8 ? 1 : x >= 1.2 ? 0 : x <= 1 ? 1 - ((x - 0.8) / 0.4) ** 2 * 2 : ((1.2 - x) / 0.4) ** 2 * 2;
  function escapes(S, h, side, from, movers) {
    const m = map(S), v = view(S), out = [], ez = v.zoc[foe(side)];
    for (let d = 0; d < 6; d++) {
      const j = nb(h, d);
      if (j < 0 || TERR[m.terr[j]].no || from.includes(j) || blocked(S, side, j)) continue;
      const a = at(S, j); if (a.length >= STACK) continue;
      const danger = !a.length && (ez[j] || from.some(f => G.dirTo(f, j) >= 0 && m.riv[f * 6 + G.dirTo(f, j)] !== 2));
      out.push({ j, danger, river: m.riv[h * 6 + d] === 2 });
    }
    return out;
  }
  function killUnit(S, u, why) {
    S.flow[u.side].gone += Math.max(0, u.str); // 溃散残部：计入损失，不计入歼敌分
    S.units = S.units.filter(x => x !== u);
    S.dead.push({ n: u.n, ag: u.ag, cmd: u.cmd, type: u.type, tr: u.tr, side: u.side, t: S.turn });
    log(S, u.side === 'JP' ? 'good' : 'bad', `${u.n}（${u.cmd}）${why || '覆没'}`, u.hex);
    if (u.side === 'JP') { S.will = clamp(S.will + 5, 0, 100); S.stats.jpKill++; } else { S.will = clamp(S.will - 1.2, 0, 100); S.stats.cnKill++; }
    touch(S);
  }
  function battle(S, attIds, h, o) {
    o = o || {};
    const att = attIds.map(i => unit(S, i)).filter(u => u && !u.acted && dist(u.hex, h) === 1), side = att[0]?.side;
    if (!att.length) return null;
    const enemy = foe(side), cost = artyCost(att);
    const arty = !!o.arty && (side === 'JP' || S.res.arms >= cost), air = !!o.air && S.air[side] > 0;
    const p0 = plan(S, att, h, { arty });
    if (!p0) return null;
    // 守方有剩余架次且战况吃紧时自动支援
    const airD = S.air[enemy] > 0 && !p0.def[0].virt && p0.r > 0.85 && p0.r < 1.7;
    const p = plan(S, att, h, { arty, air, airD });
    if (arty && side === 'CN') S.res.arms -= cost;
    if (air) S.air[side]--; if (airD) S.air[enemy]--;
    const L = 0.8 + 0.2 * (rnd(S) + rnd(S)), x = p.r * L, win = x > p.thr;
    const luck2 = 0.85 + 0.3 * rnd(S);
    const la = Math.min(p.la * luck2 / Math.sqrt(L), p.sa * 0.33), ld0 = p.ld * L * (1.7 - luck2 * 0.7), virt = p.def[0].virt;
    const trapped = !p.esc.length, st = p.def[0].st;
    const inCity = !!cityOn(S, h) || map(S).fort[h];
    let ld = Math.min(ld0 * (trapped ? 1.35 : 1), p.sd * 0.6);
    const res = { h, side, att: att.map(u => u.id), names: [att.map(u => u.n), p.def.map(u => u.n)], pre: [...att, ...(virt ? [] : p.def)].map(u => ({ ...u })), // pre：战前快照，供演示
      from: [...new Set(att.map(u => u.hex))], r: p.r, win, la, ld, killed: [], retreat: [], adv: [], city: cityOn(S, h)?.n, airD, trapped };
    for (const u of att) {
      const q = la * u.str / p.sa; u.str = Math.max(0, u.str - q);
      u.org = Math.max(0, u.org - clamp(6 + 8 / p.r, 8, 32) * (u.tr.includes('顽强') ? 0.8 : 1)); u.sup = Math.max(0, u.sup - 14); u.exp = Math.min(3, u.exp + 0.12);
      u.acted = 1; u.mp = 0; u.dig = 0; u.fought = 1;
    }
    stat(S, side, la);
    if (virt) { ld = win ? p.sd : p.sd * 0.4; S.gar[h] = win ? 0 : Math.max(0, S.gar[h] - (x > 0.6 ? 1 : 0)); res.ld = ld; stat(S, enemy, ld); }
    else {
      const def = p.def.slice();
      let tot = 0;
      for (const u of def) {
        const q = Math.min(u.str, ld * u.str / p.sd); u.str -= q; tot += q;
        u.org = Math.max(0, u.org - clamp(6 + 8 * p.r, 7, 34) * (u.tr.includes('顽强') ? 0.8 : 1) * (st === 'flex' ? 0.75 : 1));
        u.sup = Math.max(0, u.sup - 9); u.exp = Math.min(3, u.exp + 0.12); u.fought = 1; u.dig = Math.max(0, u.dig - (win ? 0 : 1));
      }
      if (win) for (const u of def.sort((a, b) => b.str - a.str)) {
        const es = escapes(S, h, u.side, res.from).sort((a, b) => a.danger - b.danger || rs(S, u, a) - rs(S, u, b));
        if (es.length) {
          const e = es[0]; let ex = (e.danger ? 0.14 : 0) + (e.river ? 0.08 : 0) + (x > p.thr * 1.6 ? 0.08 : 0);
          const q = u.str * ex; u.str -= q; tot += q; u.org = Math.max(0, u.org - (e.danger ? 14 : 5));
          res.retreat.push([u.id, h, e.j]); u.hex = e.j; u.dig = 0; if (u.type !== 'gue') setOwner(S, e.j, u.side); touch(S);
        } else { // 四面被围：据城死战，或就地覆没
          const q = u.str * (inCity ? 0.1 : 0.3); u.str -= q; tot += q; u.org = Math.max(0, u.org - (inCity ? 10 : 25));
          if (u.org <= 4 || u.str < u.max * (inCity ? 0.16 : 0.28) || (!inCity && x > p.thr * 1.7)) { const k = u.str * 0.7; tot += k; u.str -= k; killUnit(S, u, '陷入重围，全军覆没'); res.killed.push(u.n); }
        }
      }
      for (const u of def) if (u.str < 2.2 && S.units.includes(u)) { killUnit(S, u, '伤亡殆尽'); res.killed.push(u.n); }
      res.ld = tot; stat(S, enemy, tot);
    }
    for (const u of att) if (u.str < 2.2) { killUnit(S, u, '伤亡殆尽'); res.killed.push(u.n); }
    touch(S);
    res.clear = !at(S, h).length;
    if (res.clear && win) {
      const n = o.adv ?? 1;
      for (const u of att.filter(u => S.units.includes(u)).slice(0, n)) { res.adv.push([u.id, u.hex]); u.hex = h; setOwner(S, h, side); touch(S); }
    }
    res.la = la;
    if (side === 'CN' && win && !virt) S.will = clamp(S.will + 0.4, 0, 100);
    S.bat.push({ t: S.turn, h, side, win, la: r1(la), ld: r1(res.ld), city: res.city, k: res.killed.length, f: res.from, a: res.names[0], d: res.names[1] });
    const tag = place(S, h), w = side === 'CN' ? '我军' : '日军';
    log(S, (side === 'CN') === win ? 'good' : 'bad', `${tag}：${w}进攻${win ? (res.clear ? '得手' : '突入，守军苦撑') : '受挫'}，敌伤亡${num(side === 'CN' ? res.ld : la)}，我伤亡${num(side === 'CN' ? la : res.ld)}`, h);
    return res;
  }
  const num = k => k >= 10 ? `${r1(k / 10)}万` : `${Math.max(1, Math.round(k * 10)) * 100}人`;
  const artyCost = us => Math.max(1, Math.round(us.reduce((a, u) => a + u.str, 0) * 0.13));
  const rs = (S, u, e) => { const d = supplies(S, u.side)[e.j]; return Math.min(30, d) + (S.own[e.j] === sideNo(u.side) ? 0 : 6) + (e.river ? 1 : 0) + at(S, e.j).length * 0.5; };
  /* 兵力流水：gone 溃散残部，fill 补入现有部队，join 新到部队，out 调离战场（单位千人） */
  const newFlow = () => ({ from: 1, CN: { gone: 0, fill: 0, join: 0, out: 0 }, JP: { gone: 0, fill: 0, join: 0, out: 0 } });
  const loss = (S, side) => S.stats[side === 'CN' ? 'cn' : 'jp'] + S.flow[side].gone;
  const totals = S => { const o = {}; for (const s of ['CN', 'JP']) o[s] = { loss: loss(S, s), fill: S.flow[s].fill, join: S.flow[s].join, out: S.flow[s].out }; return o; };
  function stat(S, side, k) { S.stats[side === 'CN' ? 'cn' : 'jp'] += k; }
  function place(S, h) {
    const c = cityOn(S, h); if (c) return c.n;
    const p = G.PASSES.find(p => p.hex === h); if (p) return p.n;
    let b = null, bd = 99; for (const c of cities) { const d = dist(c.hex, h); if (d < bd) { bd = d; b = c; } }
    const dx = G.cx(h) - G.cx(b.hex), dy = G.cy(h) - G.cy(b.hex), ns = dy < -20 ? '北' : dy > 20 ? '南' : '', ew = dx < -20 ? '西' : dx > 20 ? '东' : '';
    return b.n + (ew + ns || '近郊') + (ew + ns ? '面' : '');
  }
  function log(S, k, t, h) { S.log.push({ t: S.turn, k, x: t, h: h ?? -1 }); if (S.log.length > 260) S.log.splice(0, 60); }

  /* ---------- 部队行动 ---------- */
  const canAct = u => !u.acted && !u.busy;
  const canDig = (S, u) => canAct(u) && !u.moved && S.res.arms >= 1 && u.dig < 4;
  function dig(S, u) { // 构筑工事
    if (!canDig(S, u)) return false;
    u.dig = Math.min(4, u.dig + 2); u.acted = 1; u.mp = 0; u.dug = 1; S.res.arms -= 1; touch(S); return true;
  }
  function reinfNeed(S, u, res = S.res) {
    if (!canAct(u) || u.moved) return null;
    const lv = supLevel(supplies(S, 'CN')[u.hex]);
    if (!lv && u.type !== 'gue') return null;
    const z = view(S).zoc.JP[u.hex], c = cityOn(S, u.hex), rate = (z ? 0.14 : c ? 0.4 : 0.28) * (lv === 2 ? 1 : 0.6);
    const amt = Math.min(u.max - u.str, u.max * rate, res.men);
    if (amt < 0.4) return null;
    const ak = { elite: 0.75, mech: 1.1, inf: 0.42, cav: 0.5, weak: 0.28, gue: 0.18 }[u.type];
    const n = Math.min(amt, res.arms / ak);
    return n < 0.4 ? null : { n, arms: n * ak };
  }
  function reinforce(S, u) {
    const q = reinfNeed(S, u); if (!q) return 0;
    u.exp *= u.str / (u.str + q.n); u.str += q.n; S.flow.CN.fill += q.n; S.res.men = Math.max(0, S.res.men - q.n); S.res.arms = Math.max(0, S.res.arms - q.arms); u.acted = 1; u.mp = 0; touch(S);
    return q.n;
  }
  function reinfPlan(S, us) { // 多军一并补充：缺额最大的先补，逐个扣库存；只估算不执行
    const res = { men: S.res.men, arms: S.res.arms }, o = { list: [], n: 0, arms: 0 };
    for (const u of us.slice().sort((a, b) => a.str / a.max - b.str / b.max)) { const q = reinfNeed(S, u, res); if (!q) continue; res.men -= q.n; res.arms -= q.arms; o.list.push(u); o.n += q.n; o.arms += q.arms; }
    return o;
  }
  function canRefit(S, u) { const c = cityOn(S, u.hex); return u.side === 'CN' && (u.type === 'inf' || u.type === 'weak') && canAct(u) && !u.moved && c && c.size > 1 && S.own[u.hex] === 0 && !view(S).zoc.JP[u.hex] && S.res.arms >= REFIT.arms; }
  function refit(S, u) { if (!canRefit(S, u)) return false; S.res.arms -= REFIT.arms; u.busy = REFIT.t; u.to = u.type === 'weak' ? 'inf' : 'elite'; u.acted = 1; u.mp = 0; touch(S); return true; }
  const canDisband = (S, u) => u.side === 'CN' && canAct(u) && !u.moved && supLevel(supplies(S, 'CN')[u.hex]) > 0 && !view(S).zoc.JP[u.hex];
  function disband(S, u) { // 裁撤：八成兵员归队，器械收回一部分，番号留待重建
    if (!canDisband(S, u)) return 0;
    const men = u.str * 0.8, arms = u.str * ({ elite: 0.5, mech: 0.7, inf: 0.25, cav: 0.3, weak: 0.12, gue: 0.05 }[u.type]);
    S.res.men += men; S.res.arms += arms; S.flow.CN.out += u.str; S.units = S.units.filter(x => x !== u);
    if (REC[u.type]) S.dead.push({ n: u.n, ag: u.ag, cmd: u.cmd, type: u.type, tr: u.tr, side: 'CN', t: S.turn });
    log(S, '', `${u.n}裁撤，兵员${num(men)}归队`, u.hex); touch(S); return men;
  }
  function sabotage(S, u) { // 破坏铁路
    if (!canAct(u) || !map(S).rail[u.hex] || S.broken[u.hex]) return false;
    S.broken[u.hex] = u.type === 'gue' ? 4 : 3; u.acted = 1; u.mp = 0; touch(S); return true;
  }
  function recruitAt(S) { return cities.filter(c => c.size > 1 && counts(S, c) && S.own[c.hex] === 0 && !view(S).zoc.JP[c.hex] && supplies(S, 'CN')[c.hex] <= FULL && at(S, c.hex).length + S.train.filter(q => q.hex === c.hex).length < STACK); }
  function recruit(S, type, hex, dead) {
    const R = REC[type], q = dead ? 0.8 : 1;
    if (S.res.men < R.men || S.res.arms < R.arms * q || S.res.grain < R.grain || !recruitAt(S).some(c => c.hex === hex)) return false;
    let id;
    if (dead) { id = dead; S.dead = S.dead.filter(d => d !== dead); }
    else { const p = scen(S).pool.filter(x => !S.used.includes(x[0]))[0]; if (!p) return false; id = { n: p[0], cmd: p[1], ag: '新编', tr: [] }; S.used.push(p[0]); }
    S.res.men -= R.men; S.res.arms -= R.arms * q; S.res.grain -= R.grain;
    S.train.push({ n: id.n, cmd: id.cmd, ag: id.ag, tr: id.tr, type, hex, t: S.turn + R.t, str: R.str });
    return true;
  }

  /* ---------- 经济 ---------- */
  function income(S) {
    const inc = { men: 0, grain: 0, arms: 0 }, sup = supplies(S, 'CN'), k = level(S).inc, hv = HARV[date(S).m] || 0.55;
    for (const c of cities) {
      if (S.own[c.hex] !== 0 || !counts(S, c)) continue;
      const q = sup[c.hex] < 1e8 ? 1 : 0.3; // 与后方断绝的城市难以上缴
      inc.men += c.men * q; inc.grain += c.grain * q; inc.arms += c.arms * q * (view(S).zoc.JP[c.hex] ? 0.5 : 1);
    }
    const w = 0.55 + 0.75 * S.will / 100;
    inc.men *= 0.52 * w * DRAFT[S.pol.draft].men * k * (now(S, 'incMen') || 1); inc.grain *= 0.62 * hv * TAX[S.pol.tax].g * (0.75 + 0.4 * S.will / 100) * k * (now(S, 'incGrain') || 1);
    inc.arms = inc.arms * 0.42 * k * (now(S, 'incArms') || 1) + S.aid;
    return inc;
  }
  /* 长局里军队日常也要消耗械弹，军队越大、装备越精，耗得越多 */
  const WEAR = { elite: 0.034, mech: 0.05, inf: 0.01, cav: 0.007, weak: 0.003, gue: 0.001 };
  const wear = S => { const k = scen(S).war ? sched(scen(S).war.wear, S.turn) : 0; return k ? k * S.units.reduce((a, u) => a + (u.side === 'CN' ? u.str * WEAR[u.type] : 0), 0) : 0; };
  function upkeep(S) { return S.units.filter(u => u.side === 'CN').reduce((a, u) => a + eat(S, u), 0); }
  const atHome = u => u.home > 0 && dist(u.hex, u.home) <= 3; // 地方守备部队在驻地就地供养，粮耗三成
  const eat = (S, u) => (atHome(u) ? 0.3 : 1) * ration(S, u), ration = (S, u) => u.type === 'gue' ? u.str * 0.03 : supplies(S, 'CN')[u.hex] <= LIMIT ? u.str * 0.092 * (1 + Math.min(1, supplies(S, 'CN')[u.hex] / 12)) : 0;

  /* ---------- 阵营回合收束 ---------- */
  function endSide(S, side) {
    const sup = supplies(S, side), wx = S.wx, z = view(S).zoc[foe(side)], m = map(S);
    let ratio = 1;
    if (side === 'CN') { const need = upkeep(S); ratio = need ? clamp(S.res.grain / need, 0, 1) : 1; S.res.grain = Math.max(0, S.res.grain - need); S.hungry = ratio < 0.98; S.ration = ratio; if (S.hungry) log(S, 'bad', `粮秣不济，各军只领到${Math.round(ratio * 100)}%口粮`); }
    for (const u of S.units.slice()) {
      if (u.side !== side) continue;
      const lv = supLevel(sup[u.hex]), t = m.terr[u.hex];
      let gain = lv === 2 ? 52 : lv === 1 ? 27 : 0;
      if (side === 'CN') { gain *= ratio; if (S.short) gain *= 0.8; } // short：械弹入不敷出且库存已空
      const forage = u.type === 'gue' ? 34 : (t === 'plain' || t === 'paddy') ? 10 : 4;
      u.sup = clamp(u.sup - 25 + Math.max(gain, forage), 0, 100); u.lv = lv;
      if (u.sup <= 0) { const q = u.str * 0.07; u.str -= q; stat(S, side, q); u.org = Math.max(0, u.org - 14); }
      else {
        let g = side === 'JP' ? 13 : 7 + 9 * S.will / 100;
        if (u.fought) g *= 0.4; else if (!u.moved) g *= 1.35;
        if (z[u.hex]) g *= 0.7; if (cityOn(S, u.hex) && S.own[u.hex] === sideNo(side)) g += 3;
        if (wx === 'cold' && G.hexLat(u.hex) > 36) g *= 0.6; if (wx === 'hot' && G.hexLat(u.hex) < 32) g *= 0.85;
        if (u.sup < 25) g = -5; else if (u.sup < 50) g *= 0.6;
        u.org = clamp(u.org + g, 0, 100);
      }
      if (!u.moved && !u.fought && !u.dug) u.dig = Math.min(m.fort[u.hex] || cityOn(S, u.hex) ? 3 : 2, u.dig + 1) > u.dig ? u.dig + 1 : u.dig;
      if (u.busy && --u.busy === 0 && u.to) { u.type = u.to; u.max = TYPES[u.type].max; u.org = Math.max(u.org, 70); log(S, 'good', `${u.n}换装整训完毕，编为${T(u).n}`, u.hex); delete u.to; }
      if (u.str < 1.5) killUnit(S, u, '断粮溃散');
    }
    if (side === 'JP') { jpRefill(S, sup); if (scen(S).war) rebuild(S); }
    for (const u of S.units) if (u.side === side) { u.fought = 0; }
    touch(S);
  }
  function jpRefill(S, sup) {
    const war = scen(S).war; let add = now(S, 'jpRepl') * level(S).jp;
    if (war) { // 国内兵源有限：其他战场先抽走一部分，余下的才运来中国；在华储备满了就不再运
      S.jpRes = Math.max(0, S.jpRes - sched(war.drain, S.turn));
      add = Math.min(add, S.jpRes, Math.max(0, war.cap - S.jpMen)); S.jpRes -= add;
    }
    S.jpMen += add;
    const fed = []; // 本回合补兵的去向与来源，供界面标注
    for (const u of S.units.filter(u => u.side === 'JP').sort((a, b) => a.str / a.max - b.str / b.max)) {
      const lv = supLevel(sup[u.hex]); if (!lv || S.jpMen <= 0) continue;
      const q = Math.min(u.max - u.str, u.max * (u.fought ? 0.07 : 0.16) * (lv / 2), S.jpMen);
      if (q > 0.1) { u.str += q; S.jpMen -= q; S.flow.JP.fill += q; fed.push({ id: u.id, n: u.n, q, src: supplyRoute(S, 'JP', u.hex, sup).pop() }); }
    }
    S.fed = { t: S.turn, l: fed };
    if (fed.length) log(S, '', `日军补充兵员${num(fed.reduce((a, x) => a + x.q, 0))}：${fedBySrc(S).map(g => `${srcName(S, g.src)}${num(g.q)}`).join('、')}`, fedBySrc(S)[0].src);
  }
  /* 长局：兵源尚足而在华兵力低于编制时，重组被歼的师团。每次降一等，兵源用完就不再重组 */
  const NORTH = /华北|关东|驻蒙|第1军|第2军|第12军/, DOWN = { jdiv: 'jres', jres: 'jsec' };
  function rebuild(S) {
    const w = scen(S).war; if (S.turn < w.from || S.jpRes < 60) return;
    const have = S.units.concat(S.pend.filter(u => u.t <= S.turn + 9)).reduce((a, u) => a + (u.side === 'JP' ? u.str : 0), 0);
    const d = S.dead.find(d => d.side === 'JP' && d.type !== 'jtank'); if (!d || have >= sched(w.est, S.turn)) return;
    const type = DOWN[d.type] || d.type, str = Math.round(TYPES[type].max * 0.9), north = NORTH.test(d.ag);
    S.dead = S.dead.filter(x => x !== d); S.jpRes -= str;
    S.pend.push(Object.assign(mk(S, [d.n, d.ag, d.cmd, type, str, north ? '天津' : [121.3, 31.6], { t: S.turn + 8, f: 'gar', land: north ? 0 : 1, org: 80 }], 'JP'), { again: 1 }));
  }
  /* 长局：日军自选的攻势，每次限期。丢了要地就集兵反扑（fp）；日程上没有会战时，挑我军薄弱处机动进攻（jd） */
  function initiative(S) {
    const w = scen(S).war; if (!w || S.turn <= w.from) return; // 转入守势的当回合不出击
    const tight = 1 + w.thrift * (1 - Math.min(1, S.jpRes / 350)); // 兵源越紧，出击越少
    const near = (n, r, k) => { // 能抽到的兵力与守军之比；抽不出三支部队，或胜算太低，就不打
      const h = cityByName[n].hex, l = muster(S, h, r, k); if (l.length < 3) return 0;
      let d = 8; for (const u of S.units) if (u.side === 'CN') { const q = dist(u.hex, h); if (q <= 2) d += unitDef(u) * (q ? 0.4 : 1); }
      const q = l.reduce((a, u) => a + unitAtk(u), 0) / d; return q < 0.6 ? 0 : Math.min(1.6, q);
    };
    const pick = (l, last, r, k) => l.map(n => [n, near(n, r, k) * (cityByName[n].vp + (scen(S).keys[n] || 0) * 0.3 + 1) * (n === last ? 0.6 : 1)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
    const go = (f, n, r, k, len, x) => { startOp(S, { f, from: n, r, k, len, goal: n }); S.intel += x; log(S, 'bad', `侦报：${x}`, cityByName[n].hex); };
    if (S.turn < w.till && S.turn >= (S.fpAt || 0)) {
      const c = pick(w.core.concat(w.hubs).filter(n => owns(S, n, 'CN') && (S.took.includes(n) || S.back.includes(n) || w.core.includes(n))), S.fpGo, 9, w.back[0]);
      if (c) { go('fp', c, 9, w.back[0], 5, `日军正在${c}附近集结，企图反扑。`); S.fpAt = S.turn + Math.round(w.back[1] * tight); S.fpGo = c; }
    }
    const [k, len, gap, till, max] = w.raid, held = cities.filter(c => S.own[c.hex] === 1), wait = Math.min(gap * 1.5, gap * (1 + Math.max(0, held.length - max) * 0.02)); // 占城越多，兵力越摊薄，间隔越长；因打完即撤，不受兵源所限
    if (S.turn < till && S.turn >= (S.jdAt || w.from) + Math.round(wait)) {
      const busy = S.ops.map(o => o.goal);
      const c = pick(cities.filter(c => c.vp > 1 && S.own[c.hex] === 0 && !busy.includes(c.n) && held.some(x => dist(x.hex, c.hex) <= 6)).map(c => c.n), S.jdGo, 8, k);
      if (c) { go('jd', c, 8, k, len, `日军在${c}当面集结，有进犯之势。`); S.jdGo = c; }
    }
  }
  function fedBySrc(S) { // 上次补兵按来源归并，多者在前
    const g = new Map(); for (const x of S.fed?.l || []) { if (!g.has(x.src)) g.set(x.src, { src: x.src, q: 0, l: [] }); const e = g.get(x.src); e.q += x.q; e.l.push(x); }
    return [...g.values()].sort((a, b) => b.q - a.q);
  }
  function sweep(S) { // 孤立的空格随四邻易手；城防队恢复；铁路修复
    const m = map(S), ch = [];
    for (let i = 0; i < N; i++) {
      if (TERR[m.terr[i]].no || at(S, i).length || m.cityAt[i] >= 0) continue;
      let n = 0, e = 0;
      for (let d = 0; d < 6; d++) { const j = nb(i, d); if (j < 0 || TERR[m.terr[j]].no) continue; n++; if (S.own[j] !== S.own[i]) e++; }
      if (n >= 3 && e >= n - (n > 5 ? 1 : 0)) ch.push(i);
    }
    for (const i of ch) S.own[i] ^= 1;
    const z = view(S).zoc;
    for (const c of cities) { const h = c.hex, s = S.own[h] === 1 ? 'CN' : 'JP'; if ((S.gar[h] || 0) < garMax(S, h) && !z[s][h] && rnd(S) < 0.5) S.gar[h] = (S.gar[h] || 0) + 1; }
    if (scen(S).war) for (const c of cities) S.gar[c.hex] = Math.min(S.gar[c.hex] || 0, garMax(S, c.hex));
    for (const k of Object.keys(S.broken)) { S.broken[k] -= S.own[k] === 1 && z.CN[k] ? 0.5 : 1; if (S.broken[k] <= 0) delete S.broken[k]; }
  }

  /* ---------- 事件与增援 ---------- */
  function applyFx(S, fx) {
    if (!fx) return;
    for (const k of ['men', 'grain', 'arms']) if (fx[k]) S.res[k] = Math.max(0, S.res[k] + fx[k]);
    if (fx.will) S.will = clamp(S.will + fx.will, 0, 100);
    if (fx.aid) S.aid = Math.max(0, S.aid + fx.aid);
    if (fx.airCN) S.airMax.CN = Math.max(0, S.airMax.CN + fx.airCN);
    if (fx.airJP) S.airMax.JP = Math.max(0, S.airMax.JP + fx.airJP);
    if (fx.org) for (const u of S.units) if (u.side === 'CN') u.org = clamp(u.org + fx.org, 0, 100);
    if (fx.jpMen) { const q = S.jpRes == null ? fx.jpMen : Math.min(fx.jpMen, S.jpRes); S.jpMen += q; if (S.jpRes != null) S.jpRes -= q; }
    if (fx.jpRes && S.jpRes != null) S.jpRes += fx.jpRes;
    if (fx.flags) { S.flags = Object.assign({}, S.flags, fx.flags); touch(S); }
    if (fx.cut) for (const n of fx.cut) for (let d = -1; d < 6; d++) { const j = d < 0 ? G.loc(n) : nb(G.loc(n), d); if (j >= 0 && map(S).rail[j] && S.own[j] === 1) S.broken[j] = Math.max(S.broken[j] || 0, 5); }
    if (fx.leave) leave(S, fx.leave);
    if (fx.calm) for (const u of S.units.concat(S.pend)) if (u.side === 'JP') u.front = 'gar'; // 转入守势，各线不再有进攻目标
    if (fx.op) for (const o of [].concat(fx.op)) startOp(S, o);
    if (fx.railCN) S.railMax.CN = Math.max(1, S.railMax.CN + fx.railCN);
    if (fx.flood) {
      S.flags = Object.assign({}, S.flags, { flood: true }); touch(S);
      for (const u of S.units) if (G.FLOOD.includes(u.hex) || G.FLOOD.some(h => dist(h, u.hex) === 1)) { const k = u.side === 'JP' ? 0.16 : 0.05; stat(S, u.side, u.str * k); u.str *= 1 - k; u.org = Math.max(5, u.org - (u.side === 'JP' ? 30 : 10)); u.sup = Math.min(u.sup, u.side === 'JP' ? 20 : 60); }
      for (const n of ['开封', '郑州', '商丘', '许昌']) S.broken[cityByName[n].hex] = 6;
    }
    if (fx.inland) S.aid += fx.inland;
    if (fx.pull) for (const n of fx.pull) { const u = S.units.find(u => u.n === n); if (u) { S.units = S.units.filter(x => x !== u); S.flow[u.side].fill += Math.min(u.max, u.str + 6) - u.str; S.pend.push(Object.assign(u, { xfer: 1, from: place(S, u.hex), hex: -1, t: S.turn + 1, at: fx.to, land: 1, front: fx.front || u.front, ag: fx.ag || u.ag, str: Math.min(u.max, u.str + 6), org: 90, sup: 90 })); } touch(S); }
    if (fx.nochan) { /* 仅叙事 */ }
  }
  function leave(S, names) { // 部队调离中国战场，不算损失
    for (const n of names) {
      const u = S.units.find(u => u.n === n) || S.pend.find(u => u.n === n); if (!u) continue;
      if (u.hex >= 0) { S.flow[u.side].out += u.str; log(S, u.side === 'JP' ? 'good' : '', `${u.n}调离中国战场`, u.hex); S.gone.push({ n: u.n, side: u.side, t: S.turn, h: u.hex, str: u.str }); }
      S.units = S.units.filter(x => x !== u); S.pend = S.pend.filter(x => x !== u);
    }
    S.dead = S.dead.filter(d => d.side !== 'JP' || !names.includes(d.n));
    touch(S);
  }
  /* 可抽调的日军：r 格内优先，不足再向外找五格，强者在前。每座大城留下最弱的一支看守 */
  function muster(S, h, r, k) {
    const busy = new Set(S.ops.map(x => x.f)), stay = new Set();
    for (const c of cities) if (c.vp >= 3) { const l = at(S, c.hex); if (l.length && l[0].side === 'JP') stay.add(l.reduce((a, u) => unitAtk(u) < unitAtk(a) ? u : a)); }
    const far = u => dist(u.hex, h) > r ? 1 : 0;
    return S.units.filter(u => u.side === 'JP' && dist(u.hex, h) <= r + 5 && u.str > u.max * 0.45 && !busy.has(u.front) && !stay.has(u)).sort((a, b) => far(a) - far(b) || unitAtk(b) - unitAtk(a)).slice(0, k);
  }
  /* 有期限的攻势：把抽调的部队编入战线 f，到期转入守势；retire 所列各线打完即止，弃城撤回原防 */
  function startOp(S, o) {
    const back = scen(S).war.retire.includes(o.f);
    if (o.k) muster(S, G.loc(o.from), o.r, o.k).forEach(u => { u.front = o.f; delete u.pull; if (back) u.base = u.hex; });
    S.ops = S.ops.filter(x => x.f !== o.f).concat({ f: o.f, t: S.turn, till: S.turn + o.len, goal: o.goal });
    if (o.k && o.f !== 'fp') S.jdAt = S.turn; // 刚打过一仗，隔一阵才有下一次机动进攻
  }
  function endOps(S) {
    const end = S.ops.filter(o => o.till <= S.turn).map(o => o.f); if (!end.length) return;
    const w = scen(S).war, out = []; for (const o of S.ops) if (end.includes(o.f) && w.retire.includes(o.f)) for (const n of new Set([o.goal, ...(scen(S).fronts[o.f] || []).map(x => x[0])])) if (cityByName[n] && owns(S, n, 'JP') && S.fell[n] >= o.t && !w.core.includes(n) && !w.hubs.includes(n)) out.push(n); // 据点夺回后要守住，不撤
    if (out.length) { S.quit = Object.assign({}, S.quit, Object.fromEntries(out.map(n => [n, S.turn + 6]))); S.intel = `日军攻势已尽，正准备撤出${out.join('、')}。`; log(S, 'good', `侦报：${S.intel}`, cityByName[out[0]].hex); }
    for (const u of S.units.concat(S.pend)) if (u.side === 'JP' && end.includes(u.front)) { u.front = 'gar'; if (u.base != null) { u.pull = u.base; delete u.base; } }
    S.ops = S.ops.filter(o => !end.includes(o.f));
  }
  function vacate(S) { // 待撤的城里日军走空，即归还我方
    for (const [n, t] of Object.entries(S.quit || {})) {
      const c = cityByName[n]; if (S.own[c.hex] !== 1 || at(S, c.hex).length) { if (t <= S.turn) delete S.quit[n]; continue; } // 逾期仍走不掉的，就地转为守备
      S.own[c.hex] = 0; S.gar[c.hex] = 0; S.will = clamp(S.will + c.vp * 0.5 * (scen(S).willK || 1), 0, 100); S.cityEv.push([n, 'CN']); log(S, 'good', `日军撤出${n}，我军收复`, c.hex); touch(S);
    }
  }
  function mk(S, a, side) { // 数组定义 → 单位
    const [n, ag, cmd, type, str, place, o] = a, t = TYPES[type];
    return { id: S.nid++, side, n, ag, cmd, type, str, max: o?.max ?? Math.max(t.max, str), org: o?.org ?? (side === 'JP' ? 92 : type === 'weak' ? 72 : 82), exp: o?.exp ?? (type === 'elite' ? 1 : side === 'JP' && type === 'jdiv' ? 1 : 0), sup: 85, dig: o?.dig ?? 0, tr: o?.tr ? o.tr.split(' ') : [], st: 'std', hex: -1, at: place, t: o?.t || 1, front: o?.f || '', land: o?.land ? 1 : 0, ...(o?.of ? { of: o.of } : {}), mp: 0, acted: 0, moved: 0, busy: 0, ...(o?.home ? { home: -1, post: 1 } : {}) };
  }
  const settle = u => { if (u.home === -1) u.home = u.hex; }; // 地方守备部队记下驻地
  function spot(S, u) {
    const m = map(S), w = G.loc(u.at), me = sideNo(u.side);
    let best = -1, bs = 1e9;
    for (let i = 0; i < N; i++) {
      const d = dist(i, w); if (d > (u.land ? 5 : 8) || TERR[m.terr[i]].no || at(S, i).length >= STACK || blocked(S, u.side, i)) continue;
      if (u.land) { if (!m.coast[i]) continue; if (S.own[i] !== me && d > 3) continue; }
      else if (S.own[i] !== me && S.turn > 0) continue;
      const s = d + at(S, i).length * 0.1 + (S.own[i] !== me ? 0.3 : 0);
      if (s < bs) { bs = s; best = i; }
    }
    return best;
  }
  const arrived = (S, q) => q.of ? `由${q.of}就地升格，驻${place(S, q.h)}` : q.land ? `在${place(S, q.h)}登陆` : `到达${place(S, q.h)}`;
  function arrive(S) {
    const got = [], news = []; // news：本回合到场的日军，from 为调来之地，空为新到
    for (const u of S.pend.filter(u => u.t <= S.turn)) {
      if (u.of) { // 由旅团就地升格；旅团已被歼或调走，就没有这个师团
        const b = S.units.find(x => x.n === u.of && x.side === u.side); S.pend = S.pend.filter(x => x !== u); S.dead = S.dead.filter(d => d.n !== u.of); if (!b) continue;
        const add = Math.max(0, Math.min(u.max, b.str + 6) - b.str); S.flow[u.side].join += add; Object.assign(u, { hex: b.hex, str: b.str + add, org: b.org, exp: b.exp, sup: b.sup, dig: b.dig, front: b.front });
        S.units = S.units.map(x => x === b ? u : x); news.push({ id: u.id, n: u.n, h: u.hex, str: add, of: u.of, from: '' }); log(S, '', `日军${u.of}升格为${u.n}`, u.hex); delete u.of; touch(S); continue;
      }
      const h = spot(S, u);
      if (h < 0) { u.t = S.turn + 1; if (scen(S).war && u.side === 'CN') u.at = '重庆'; continue; } // 集结地已失，改到重庆报到
      S.pend = S.pend.filter(x => x !== u); u.hex = h; S.units.push(u); settle(u);
      if (u.side === 'JP') { const q = { id: u.id, n: u.n, h, str: u.str, land: u.land, from: u.xfer ? u.from || '他处' : '', again: u.again }; news.push(q); log(S, 'bad', `日军${q.from ? '' : '新到'}${u.n}${q.from ? `自${q.from}调来` : ''}，${arrived(S, q)}`, h); }
      if (u.xfer) { delete u.xfer; delete u.from; } else S.flow[u.side].join += u.str; // 内部调动不算新到
      if (u.land) { S.own[h] = 1; if (!S.beach.includes(h)) S.beach.push(h); }
      else if (S.own[h] !== sideNo(u.side)) S.own[h] = sideNo(u.side);
      touch(S); got.push(u);
    }
    S.news = { t: S.turn, l: news };
    for (const q of S.train.filter(q => q.t <= S.turn)) {
      const u = mk(S, [q.n, q.ag, q.cmd, q.type, q.str, null], 'CN'); u.tr = q.tr; u.exp = 0; u.org = 65; u.hex = q.hex;
      if (S.own[q.hex] !== 0 || at(S, q.hex).length >= STACK) { u.at = '重庆'; u.hex = spot(S, u); if (u.hex < 0) { q.t++; continue; } }
      S.train = S.train.filter(x => x !== q); S.units.push(u); S.flow.CN.join += u.str; touch(S); got.push(u); log(S, 'good', `${u.n}编练成军`, u.hex);
    }
    return got;
  }
  function beginTurn(S) { // 新回合开始：返回要展示的事件
    S.wx = weather(S).id;
    S.air = { CN: S.airMax.CN, JP: S.airMax.JP }; S.rail = { CN: S.railMax.CN, JP: S.railMax.JP };
    S.bat = S.bat.filter(b => b.t >= S.turn - 2); S.gone = []; S.intel = ''; endOps(S); initiative(S); // 战斗记录只留近两回合，免得存档越滚越大
    const got = arrive(S);
    for (const u of S.units) { u.mp = u.busy ? 0 : maxMp(u); u.acted = u.busy ? 1 : 0; u.moved = 0; u.dug = 0; }
    touch(S);
    const sc = scen(S), evs = [];
    for (const e of sc.events) if (!S.done.includes(e.id) && e.t <= S.turn && (e.till || 999) >= S.turn && (!e.if || cond(S, e.if))) { S.done.push(e.id); if (e.fx) applyFx(S, e.fx); evs.push(e); if (!e.quiet) log(S, 'ev', e.n); }
    const sum = totals(S), was = S.mark; S.mark = sum; S.rep = {}; // 与上次简报之间的增减
    for (const s of ['CN', 'JP']) { S.rep[s] = {}; for (const k in sum[s]) S.rep[s][k] = sum[s][k] - (was ? was[s][k] || 0 : 0); }
    return { evs, got };
  }
  function cond(S, c) {
    if (c.cn && !c.cn.every(n => owns(S, n, 'CN'))) return false;
    if (c.jp && !c.jp.every(n => owns(S, n, 'JP'))) return false;
    if (c.noflag && S.flags[c.noflag]) return false;
    if (c.weak && army(S, 'CN') >= c.weak) return false; // 我军总兵力（千）低于此数才发生
    if (c.jweak && army(S, 'JP') >= c.jweak) return false; // 在华日军低于此数才发生
    if (c.near) { const h = cityByName[c.near[0]].hex; if (!S.units.some(u => u.side === 'JP' && dist(u.hex, h) <= c.near[1])) return false; }
    return true;
  }
  function endTurn(S) { // 双方都结束后
    sweep(S);
    const inc = income(S);
    const sc = scen(S), war = sc.war, am = S.res.arms + inc.arms - wear(S);
    if (war) { // 弹尽粮绝须同时缺粮缺械；日军则看兵力与据点
      S.dry = S.ration < 0.6 && am < 1 ? S.dry + 1 : Math.max(0, S.dry - 1);
      S.spent = S.turn > war.from && (army(S, 'JP') < war.jpMin || !war.core.some(n => owns(S, n, 'JP'))) ? S.spent + 1 : 0;
    }
    S.short = am < 0;
    if (war && S.turn > war.from) S.res.men -= Math.max(0, S.res.men - 200) * 0.1; // 壮丁久置不用，逃亡病故
    S.res.men += inc.men; S.res.grain += inc.grain; S.res.arms = Math.max(0, am);
    S.will = clamp(S.will + DRAFT[S.pol.draft].will + TAX[S.pol.tax].will + Math.max(0, 60 - S.will) * 0.045 - (S.hungry ? 2 : 0) - Math.min(3, (S.stats.cn - (S.cn0 || 0)) * 0.022) * (scen(S).willK || 1) - (war && S.turn > war.from ? Math.max(0, S.will - 55) * 0.03 : 0), 0, 100); // 伤亡愈重，民心愈沉；长局打得越久越疲惫
    S.cn0 = S.stats.cn;
    S.last = inc;
    const o = outcome(S);
    S.hist.push({ t: S.turn, cn: r1(S.stats.cn), jp: r1(S.stats.jp), vp: vps(S), will: Math.round(S.will) });
    if (o) { S.over = o; return; }
    S.turn++;
    touch(S);
  }

  /* ---------- 胜负 ---------- */
  const vps = S => cities.reduce((a, c) => a + (S.own[c.hex] === 0 ? c.vp : 0), 0);
  function score(S) {
    const sc = scen(S);
    let k = 0; for (const [n, v] of Object.entries(sc.keys)) if (owns(S, n, 'CN')) k += v;
    const parts = { 城池: k, 歼敌: Math.round(S.stats.jp * sc.killK), 军力: Math.round(S.units.filter(u => u.side === 'CN').reduce((a, u) => a + u.str, 0) * sc.armyK), 民心: Math.round(S.will * 0.15) };
    return { parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
  }
  function grade(S) { const s = score(S).total, g = scen(S).grades; return s >= g[0] ? 0 : s >= g[1] ? 1 : s >= g[2] ? 2 : 3; }
  const GRADES = ['大捷', '胜利', '相持', '失利'];
  function outcome(S) {
    const sc = scen(S);
    if (S.will <= 0) return { g: 3, why: '民心涣散，抗战难以为继' };
    if (sc.lose && sc.lose.some(n => owns(S, n, 'JP'))) return { g: 3, why: `${sc.lose.find(n => owns(S, n, 'JP'))}陷落，战局崩溃` };
    if (sc.war) {
      if (S.dry >= sc.war.dry) return { g: 3, why: '弹尽粮绝，前线全面瓦解' };
      if (army(S, 'CN') < sc.war.cnMin) return { g: 3, why: '主力丧尽，无兵可战' };
      if (S.spent >= sc.war.spent) return { g: Math.min(1, grade(S)), early: 1, why: '在华日军主力尽失、兵源枯竭，日本提前投降' };
      if (S.turn >= sc.turns) { const g = grade(S); return { g, why: '1945年8月15日，日本宣布无条件投降' + (g === 3 ? '；但国土大半沦陷，主力所剩无几，胜利来自盟军' : '') }; }
    }
    if (S.turn >= sc.turns) return { g: grade(S), why: '战役期满' };
    return null;
  }
  const gradeName = (S, g) => (scen(S).gradeN || GRADES)[g];

  /* ---------- 开局 ---------- */
  function newGame(id, diff, seed) {
    const sc = root.SCEN.find(x => x.id === id);
    const S = { v: 2, scen: id, diff: diff || 'norm', rng: seed ?? 19370707, turn: 0, ver: 0, nid: 1, flags: Object.assign({}, sc.map), own: new Array(N).fill(0), gar: {}, broken: {}, beach: [], units: [], pend: [], train: [], dead: [], used: [],
      res: Object.assign({}, sc.res), will: sc.will, aid: sc.aid || 0, pol: { draft: 1, tax: 1 }, jpMen: sc.jpMen, airMax: Object.assign({}, sc.air), railMax: Object.assign({}, sc.rail), air: { CN: 0, JP: 0 }, rail: { CN: 0, JP: 0 },
      log: [], done: [], fell: {}, took: [], back: [], cityEv: [], stats: { cn: 0, jp: 0, cnKill: 0, jpKill: 0 }, flow: newFlow(), mark: null, rep: null, bat: [], hist: [], wx: 'fair', hungry: false, over: null,
      ops: [], gone: [], jpRes: sc.war ? sc.war.res * level({ scen: id, diff: diff || 'norm' }).jp : null, ration: 1, short: false, dry: 0, spent: 0, intel: '' };
    const poly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [e, f] = p[j]; if ((b > y) !== (f > y) && x < (e - a) * (y - b) / (f - b) + a) c = !c; } return c; };
    for (let i = 0; i < N; i++) if (sc.jpArea.some(p => poly(p, G.hexLon(i), G.hexLat(i)))) S.own[i] = 1;
    for (const n of sc.jpCity || []) S.own[cityByName[n].hex] = 1;
    for (const n of sc.cnCity || []) S.own[cityByName[n].hex] = 0;
    for (const c of cities) S.gar[c.hex] = garMax(S, c.hex);
    for (const a of sc.cn) { const u = mk(S, a, 'CN'); S.pend.push(u); }
    for (const a of sc.jp) { const u = mk(S, a, 'JP'); S.pend.push(u); }
    // 初始部署：允许部署在指定格并取得控制权
    for (const u of S.pend.filter(u => u.t <= 1)) {
      const w = G.loc(u.at), m = map(S);
      let h = w;
      if (TERR[m.terr[h]].no || at(S, h).length >= STACK || enemyAt(S, h, u.side)) { h = -1; let b = 1e9; for (let i = 0; i < N; i++) { const d = dist(i, w); if (d < b && d < 5 && !TERR[m.terr[i]].no && at(S, i).length < STACK && !enemyAt(S, i, u.side) && (u.side === 'CN') === (S.own[i] === 0) && (!u.land || m.coast[i])) { b = d; h = i; } } }
      if (h < 0) throw new Error('无法部署 ' + u.n);
      S.pend = S.pend.filter(x => x !== u); u.hex = h; S.units.push(u); settle(u);
      S.own[h] = sideNo(u.side); if (u.land && !S.beach.includes(h)) S.beach.push(h);
      if (!u.dig) u.dig = 1; touch(S);
    }
    S.turn = 1; touch(S);
    return S;
  }
  /* 存读档 */
  const save = S => { const o = Object.assign({}, S); o.own = S.own.join(''); return JSON.stringify(o); };
  function upgrade(o) { // 第 1 版存档：地图向西加宽前的格号逐一换算；长局补上延长后的部队与兵源
    const w = G.W - G.WEST, mv = h => h >= 0 ? (h / w | 0) * G.W + h % w + G.WEST : h, keys = q => Object.fromEntries(Object.entries(q || {}).map(([k, v]) => [mv(+k), v]));
    const own = new Array(N).fill(0); o.own.forEach((v, h) => { own[mv(h)] = v; }); o.own = own;
    o.gar = keys(o.gar); o.broken = keys(o.broken); o.beach = o.beach.map(mv);
    for (const u of [...o.units, ...o.pend, ...o.train]) if (u.hex != null) u.hex = mv(u.hex);
    for (const l of [o.log, o.bat, o.news?.l]) for (const x of l || []) { x.h = mv(x.h); if (x.f) x.f = x.f.map(mv); }
    for (const x of o.fed?.l || []) x.src = mv(x.src); for (const q of o.got || []) q[2] = mv(q[2]);
    o.gar[cityByName['昆明'].hex] ??= garMax(o, cityByName['昆明'].hex);
    Object.assign(o, { v: 2, ops: [], gone: [], jpRes: null, ration: 1, short: false, dry: 0, spent: 0 });
    const sc = scen(o); if (!sc.war) return;
    o.jpRes = Math.max(0, (sc.war.res - (o.flow?.JP.fill || 0)) * level(o).jp);
    const seen = new Set([...o.units, ...o.pend, ...o.dead, ...o.train].map(u => u.side + u.n).concat(o.train.map(q => 'CN' + q.n), o.used.map(n => 'CN' + n)));
    for (const [side, l] of [['CN', sc.cn], ['JP', sc.jp]]) for (const a of l) if (!seen.has(side + a[0])) { const u = mk(o, a, side); u.t = Math.max(u.t, o.turn + 1); o.pend.push(u); }
  }
  const load = s => { const o = typeof s === 'string' ? JSON.parse(s) : s; o.own = typeof o.own === 'string' ? [...o.own].map(Number) : o.own; o.ver = (o.ver || 0) + 1;
    if ((o.v || 1) < 2) upgrade(o);
    if (o.flow) for (const q of [o.flow, o.mark, o.rep]) for (const s of ['CN', 'JP']) if (q) q[s].out ??= 0;
    if (!o.flow) { const h = (o.hist || []).at(-1); o.flow = newFlow(); o.flow.from = o.turn; o.mark = totals(o); o.mark.CN.loss = h ? h.cn : 0; o.mark.JP.loss = h ? h.jp : 0; o.rep = null; } // 旧存档没有流水，从载入时记起
    return o;
  };

  root.ENG = { army, sched, now, counts, wear, atHome, gradeName, STACK, FULL, LIMIT, TERR, TYPES, TRAITS, STANCE, REC, REFIT, DRAFT, TAX, DIFF, level, GRADES, Heap, rnd, map, scen, date, dateStr, weather, view, touch, at, enemyAt, cityOn, owns, sideNo, foe, unit, T, maxMp, stepCost, blocked, reach, move, gather, railReach, railMove,
    supplies, supLevel, supplyRoute, srcName, fedBySrc, arrived, unitAtk, unitDef, defenders, plan, battle, artyCost, canAct, canDig, dig, reinfNeed, reinfPlan, reinforce, canRefit, refit, canDisband, disband, eat, sabotage, recruitAt, recruit, income, upkeep, endSide, endTurn, beginTurn, applyFx, vacate, vps, score, grade, outcome, loss, totals, newGame, save, load, place, num, log, naval, garMax, clamp, r1 };
  if (typeof module !== 'undefined') module.exports = root.ENG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
