/* 界面与流程 */
{
  const { GEO: G, ENG: E, AI, RND: R, SCEN } = globalThis;
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k) { try { return localStorage.getItem('yicun-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('yicun-' + k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem('yicun-' + k); } catch { } } };
  const pref = Object.assign({ speed: 'std', sound: true, tip: 0, trace: true, feed: true }, JSON.parse(store.get('pref') || '{}'));
  const savePref = () => store.set('pref', JSON.stringify(pref));
  const map = $('map'), dlg = $('dlg'), panel = $('panel');
  let S = null, undo = [], lastSave = null, busy = false, skip = false, dirty = true, tab = 'sit';
  const V = { S: null, cam: { x: 1100, y: 1100, z: 0.8 }, sel: 0, many: [], multi: false, R: null, plan: null, box: null, selHex: -1, reach: null, rail: null, targets: null, atk: null, sup: false, hover: -1, anim: [], fx: [], phase: true, look: -1 };
  const n0 = v => Math.round(v), n1 = v => (Math.round(v * 10) / 10).toFixed(1), k2 = v => v >= 10 ? n1(v / 10) + '万' : n1(v) + '千', sg = v => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v));
  const few = l => l.length > 3 ? `${l.slice(0, 2).join('、')}等 ${l.length} 部` : l.join('、');
  const sel = () => S && V.sel ? E.unit(S, V.sel) : null;
  /* 编组：选中两个以上的军时 V.many 存各军编号、V.sel 为 0；单选时反之 */
  const group = () => S ? V.many.map(i => E.unit(S, i)).filter(Boolean) : [], picked = () => V.many.length ? V.many : V.sel ? [V.sel] : [];
  const redraw = () => { dirty = true; };

  /* ---------- 画布与镜头 ---------- */
  function size() { const r = $('field').getBoundingClientRect(); if (!r.width) return; map.dpr = Math.min(2, devicePixelRatio || 1); map.width = Math.round(r.width * map.dpr); map.height = Math.round(r.height * map.dpr); clampCam(); redraw(); }
  const minZ = () => Math.max(0.24, Math.min(map.width / map.dpr / (R.WW + 100), map.height / map.dpr / (R.WH + 100)));
  function clampCam() { const c = V.cam; c.z = Math.min(1.8, Math.max(minZ(), c.z)); c.x = Math.min(R.WW, Math.max(0, c.x)); c.y = Math.min(R.WH, Math.max(0, c.y)); }
  const toWorld = (px, py) => [V.cam.x + (px - map.width / map.dpr / 2) / V.cam.z, V.cam.y + (py - map.height / map.dpr / 2) / V.cam.z];
  function hexAt(px, py) { const [x, y] = toWorld(px, py), i = G.atKm(x / R.U, y / R.U); return Math.hypot(R.X(i) - x, R.Y(i) - y) < R.HR * 1.05 ? i : -1; }
  function zoomBy(f, px, py) { const w = map.width / map.dpr, h = map.height / map.dpr; px ??= w / 2; py ??= h / 2; const a = toWorld(px, py); V.cam.z *= f; clampCam(); V.cam.x = a[0] - (px - w / 2) / V.cam.z; V.cam.y = a[1] - (py - h / 2) / V.cam.z; clampCam(); redraw(); }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let glide = null;
  function pan(h, ms = 260, force) { const x = R.X(h), y = R.Y(h), w = map.width / map.dpr / 2 / V.cam.z, q = map.height / map.dpr / 2 / V.cam.z; if (!force && Math.abs(x - V.cam.x) < w * 0.72 && Math.abs(y - V.cam.y) < q * 0.72) return false; if (calm || ms < 40) { V.cam.x = x; V.cam.y = y; clampCam(); redraw(); return true; } glide = { x0: V.cam.x, y0: V.cam.y, x, y, t0: performance.now(), ms }; redraw(); return true; }
  function frame(t) {
    if (glide) { const k = Math.min(1, (t - glide.t0) / glide.ms), e = k * k * (3 - 2 * k); V.cam.x = glide.x0 + (glide.x - glide.x0) * e; V.cam.y = glide.y0 + (glide.y - glide.y0) * e; if (k >= 1) glide = null; dirty = true; }
    if (dirty && S && !$('game').hidden && map.width) { dirty = false; if (R.draw(map, V)) dirty = true; }
    requestAnimationFrame(frame);
  }

  /* ---------- 声响 ---------- */
  let ac = null;
  function boom(v = 0.16) { if (!pref.sound) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const n = ac.sampleRate * 0.5, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 7); const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 340; g.gain.value = v; s.buffer = b; s.connect(f).connect(g).connect(ac.destination); s.start(); } catch { } }

  /* ---------- 对话框 ---------- */
  let dlgDone = null, lock = false;
  function modal(html, o = {}) {
    dlg.className = o.solemn ? 'solemn' : ''; lock = !!o.lock;
    dlg.innerHTML = `<div class="in">${o.lock ? '' : '<button class="hd" data-x aria-label="关闭">关闭</button>'}${html}</div>`;
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
    return new Promise(r => { dlgDone = r; });
  }
  function close(v) { if (dlg.open) dlg.close(); const d = dlgDone; dlgDone = null; if (d) d(v); }
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (!lock) close(); });
  let toastT; function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2600); }

  /* ---------- 存档 ---------- */
  function persist() { if (!S) return; lastSave = E.save(S); store.set('auto', lastSave); }
  const pushUndo = () => { undo.push(E.save(S)); if (undo.length > 25) undo.shift(); };
  function doUndo() { if (busy || !undo.length) return; const ids = picked(); S = V.S = E.load(undo.pop()); select(ids); persist(); toast('已撤回一步'); }

  /* ---------- 选择 ---------- */
  const foes = us => [...new Set(us.filter(E.canAct).flatMap(u => [0, 1, 2, 3, 4, 5].map(d => G.nb(u.hex, d))).filter(j => j >= 0 && E.defenders(S, j, 'CN')))];
  function choose(u, go) {
    V.atk = null; V.look = -1; V.railMode = false; V.rail = null; V.many = []; V.R = V.plan = null;
    if (!u || u.side !== 'CN') { V.sel = 0; V.selHex = -1; V.reach = V.targets = null; render(); return; }
    V.sel = u.id; V.selHex = u.hex; tab = 'unit';
    V.reach = E.canAct(u) && u.mp > 0 ? E.reach(S, u) : null;
    V.targets = foes([u]);
    if (go) pan(u.hex, 260, true);
    render();
  }
  const movers = us => us.filter(u => E.canAct(u) && u.mp > 0 && !u.post); // 驻守的军不随编组移动
  function select(ids, go) { // 选中若干军，不足两个则退回单选
    const us = [...new Set(ids)].map(i => E.unit(S, i)).filter(u => u?.side === 'CN'); if (us.length < 2) { choose(us[0], go); return; }
    V.atk = null; V.look = -1; V.railMode = false; V.rail = V.plan = V.reach = null; V.sel = 0; V.selHex = -1; V.many = us.map(u => u.id); tab = 'unit';
    const mv = movers(us); V.R = new Map(mv.map(u => [u.id, E.reach(S, u)])); V.targets = foes(us);
    if (mv.length) { // 各军可达范围的并集，n 为够得着的军数
      V.reach = new Map();
      for (const u of mv) for (const [h, e] of V.R.get(u.id)) { const here = h === u.hex; if (!here && !e.end) continue; const q = V.reach.get(h) || { n: 0, end: false }; q.n++; if (!here) q.end = true; V.reach.set(h, q); }
      for (const q of V.reach.values()) q.part = q.n < mv.length;
    }
    if (go) pan(us[0].hex, 260, true);
    render();
  }
  function toggle(us) { const ids = picked(), all = us.every(u => ids.includes(u.id)); select(all ? ids.filter(i => !us.some(u => u.id === i)) : ids.concat(us.map(u => u.id))); }
  const inBox = b => S.units.filter(u => u.side === 'CN' && (R.X(u.hex) - b[0]) * (R.X(u.hex) - b[2]) <= 0 && (R.Y(u.hex) - b[1]) * (R.Y(u.hex) - b[3]) <= 0).map(u => u.id);
  function look(h) { V.look = h; V.atk = null; tab = 'hex'; render(); }
  const idle = () => { const th = AI.threatMap(S); return S.units.filter(u => u.side === 'CN' && E.canAct(u) && u.mp > 0 && !u.moved && !u.post).sort((a, b) => th[b.hex] - th[a.hex] || a.id - b.id); };
  function nextIdle() { const l = idle(); if (!l.length) { toast('各军均已下达命令'); return; } const k = l.findIndex(u => u.id === V.sel); choose(l[(k + 1) % l.length], true); }

  function click(h, alt, add) { // alt 右键，add 按住 Shift 或 Ctrl
    if (busy || h < 0) return;
    const us = E.at(S, h), mine = us.length && us[0].side === 'CN', u = sel(), g = V.many, can = V.reach?.get(h)?.end, foe = E.defenders(S, h, 'CN');
    if (V.railMode && (u || g.length)) { if (V.rail.has(h)) railTo(h); else select(picked()); return; }
    if (mine && !alt && (add || V.multi)) { toggle(us); return; }
    if (add) return; // 多选时点偏了，不当作移动
    if (mine && !(alt && (can || g.length))) { const k = us.findIndex(x => x.id === V.sel), ids = can ? picked().filter(i => !us.some(x => x.id === i)) : []; choose(us[(k + 1) % us.length]); V.join = ids.length ? { ids, h } : null; if (V.join) render(); return; }
    if (foe && S.own[h] !== undefined && foe[0].side === 'JP') { openAttack(h); return; }
    if (g.length && V.reach) { if (can) marchAll(g, h); else toast(mine ? '此格已满，或选中的军本回合到不了' : '选中的军本回合到不了这里'); return; }
    if (u && V.reach?.get(h)?.end && h !== u.hex) { march(u, h); return; }
    if (u && V.reach) { choose(null); look(h); return; }
    look(h);
  }
  function slide(u, path) { if (calm) return; V.anim = V.anim.filter(a => a.id !== u.id); V.anim.push({ id: u.id, path, t0: performance.now(), dur: Math.min(520, 130 * (path.length - 1) + 60) }); const a = V.anim[V.anim.length - 1]; setTimeout(() => { V.anim = V.anim.filter(x => x !== a); redraw(); }, a.dur); redraw(); }
  function march(u, h) { pushUndo(); const p = E.move(S, u, h); if (!p) { undo.pop(); return; } slide(u, p); choose(u); persist(); }
  const tell = (p, h, n) => { const a = p.filter(q => q.to === h).length, b = p.length - a, c = n - p.length; return [a && `${a} 个军抵达`, b && `${b} 个军停在附近`, c > 0 && `${c} 个军不动`].filter(Boolean).join('，'); };
  const away = (ids, h) => ids.filter(i => E.unit(S, i)?.hex !== h).length;
  function marchAll(ids, h) { // 编组行军：整体算一步，可一次撤回
    const p = E.gather(S, movers(ids.map(i => E.unit(S, i)).filter(Boolean)), h, AI.field(S, 'CN', h)), t = tell(p, h, away(ids, h)); if (!p.length) { toast('没有可调动的军'); return; }
    pushUndo(); for (const q of p) { const path = E.move(S, q.u, q.to); if (path) slide(q.u, path); } select(ids); persist(); toast(`${E.place(S, h)}：${t}`);
  }
  const preview = h => { V.plan = V.many.length && V.R && !V.railMode && !V.atk && V.reach?.get(h)?.end ? E.gather(S, movers(group()), h, AI.field(S, 'CN', h), V.R) : null; };
  const riders = () => V.many.length ? group().filter(u => !u.post) : [sel()];
  function railTo(h) {
    const ids = picked(), us = riders().sort((a, b) => E.unitDef(b) - E.unitDef(a)); let n = 0;
    pushUndo(); for (const u of us) { const from = u.hex; if (E.railMove(S, u, h)) { slide(u, [from, h]); n++; } } if (!n) undo.pop();
    select(ids); persist(); toast(`${ids.length > 1 ? `${n} 个军` : us[0].n}乘车抵${E.place(S, h)}${n < ids.length ? `，${ids.length - n} 个军未动` : ''}`);
  }
  function batch(a, us) { // 编组统一下令，整体算一步
    const ids = V.many, by = f => us.slice().sort((x, y) => f(x) - f(y));
    if (a === 'post') { const on = us.every(u => u.post) ? 0 : 1; for (const u of us) u.post = on; select(ids); persist(); return; }
    const [list, f, say] = { dig: [by(u => u.dig), E.dig, '构筑工事'], ref: [E.reinfPlan(S, us).list, E.reinforce, '补充兵员'], sab: [by(u => u.type === 'gue' ? 0 : 1), E.sabotage, '破坏铁路'], up: [us, E.refit, '开始换装整训'] }[a]; let n = 0;
    pushUndo(); for (const u of list) if (f(S, u)) n++; if (!n) { undo.pop(); return; }
    if (a === 'sab') boom(0.1); select(ids); persist(); toast(`${n} 个军${say}`);
  }
  function openAttack(h) {
    const near = S.units.filter(u => u.side === 'CN' && E.canAct(u) && G.dist(u.hex, h) === 1);
    if (!near.length) { V.look = h; V.atk = null; tab = 'hex'; render(); if (picked().length) toast('先把部队机动到相邻格，才能发起会战'); return; }
    const mine = picked(), on = u => mine.includes(u.id); near.sort((a, b) => on(b) - on(a) || E.unitAtk(b) - E.unitAtk(a));
    const ids = near.filter(u => on(u) || (!(V.many.length && near.some(on)) && u.org > 30 && u.sup > 10)).map(u => u.id); // 编组会攻时只默认勾选编组内的军
    V.atk = { h, near: near.map(u => u.id), ids: ids.length ? ids : [near[0].id], arty: false, air: false, adv: 1 }; V.reach = null; V.targets = null; tab = 'atk'; render();
  }
  function fight() {
    const a = V.atk; if (!a || !a.ids.length) return;
    const res = E.battle(S, a.ids, a.h, { arty: a.arty, air: a.air, adv: a.adv }); if (!res) return;
    undo = []; showBattle(res, 1); persist(); V.atk = null; V.look = a.h; tab = 'res'; V.res = res; V.sel = 0; V.many = []; V.selHex = -1; render();
  }
  function showBattle(r, k, staged) {
    const t = performance.now(), F = (o, d, dur) => V.fx.push(Object.assign(o, { t0: t + d * k, dur: dur * k }));
    V.fx = V.fx.filter(f => t < f.t0 + f.dur); // 清掉放完的
    if (!staged) for (const f of r.from) F({ k: 'arrow', a: f, b: r.h, c: r.side === 'CN' ? R.C.cn : R.C.red }, 0, 1300);
    F({ k: 'boom', h: r.h }, staged ? 0 : 240, 900);
    const own = r.side === 'CN'; F({ k: 'text', h: r.h, x: `${own ? '敌' : '我'}损 ${E.num(r.ld)}`, c: own ? '#1d3f73' : '#a31612' }, 520, 1400);
    F({ k: 'text', h: r.from[0], x: `${own ? '我' : '敌'}损 ${E.num(r.la)}`, c: own ? '#a31612' : '#1d3f73', dy: 6 }, 520, 1400);
    boom(); redraw();
  }

  /* ---------- 右侧面板 ---------- */
  const bar = (t, v, m, txt, cls) => `<span>${t}</span><u class="${cls || ''}"><i style="width:${Math.max(0, Math.min(100, v / m * 100))}%"></i></u><span>${txt}</span>`;
  const lvN = ['断绝', '勉强', '充足'];
  function ground(h) { const m = E.map(S), t = E.TERR[m.terr[h]], c = E.cityOn(S, h), o = [t.n]; if (m.rail[h]) o.push(S.broken[h] ? '铁路已破坏' : '铁路'); if (m.fort[h]) o.push('国防工事'); if (c && S.own[h] === 1) o.push('日占'); return o.join('，'); }
  const force = s => { const l = S.units.filter(u => u.side === s); return { n: l.length, str: l.reduce((a, u) => a + u.str, 0) }; };
  let foeTurn = false; // 日军行动期间边打边留痕，之后保留到下一次日军行动
  function trace() {
    const o = {}; if (S && pref.trace) for (const x of S.bat) if (x.side === 'JP' && x.f && x.t === (foeTurn ? S.turn : S.turn - 1)) { const q = o[x.h] = o[x.h] || { h: x.h, f: [] }; q.f = [...new Set([...q.f, ...x.f])]; q.win = x.win; }
    V.trace = Object.values(o); redraw();
  }
  /* 日军补兵与新到。补兵记于日军回合末，标注到日军下次行动为止 */
  const fedNow = () => S.fed?.t === S.turn - 1 && !foeTurn ? S.fed.l : [], newNow = () => S.news?.t === S.turn && !foeTurn ? S.news.l : [];
  const fedList = () => fedNow().length ? E.fedBySrc(S) : [], sumQ = l => l.reduce((a, x) => a + x.q, 0), came = q => `${q.again ? '国内重组后再来，' : ''}${q.from ? `自${q.from}调来，` : ''}${E.arrived(S, q)}`;
  function feed() {
    V.feed = V.route = null; if (foeTurn || !S) return;
    const h = tab === 'hex' ? V.look : tab === 'atk' && V.atk ? V.atk.h : -1; if (h >= 0 && E.at(S, h)[0]?.side === 'JP') V.route = E.supplyRoute(S, 'JP', h);
    if (!pref.feed) return;
    const at = new Map(), put = (id, k, v) => { const u = E.unit(S, id); if (!u) return; const q = at.get(u.hex) || { q: 0, n: 0 }; q[k] += v; at.set(u.hex, q); };
    for (const x of fedNow()) put(x.id, 'q', x.q); for (const x of newNow()) put(x.id, 'n', 1);
    V.feed = { at, src: fedList().map(g => g.src) };
  }
  function foeNote(u) { // 某支日军的补给来源、上回合补兵与来历
    const lv = E.supLevel(E.supplies(S, 'JP')[u.hex]), r = E.supplyRoute(S, 'JP', u.hex), f = fedNow().find(x => x.id === u.id), n = newNow().find(x => x.id === u.id), o = [];
    if (n) o.push(`<b>本回合${n.from ? '' : '新到，'}${came(n)}</b>`);
    o.push(!r ? '<span class="up">补给断绝，补不到兵</span>' : `补给来自${E.srcName(S, r[r.length - 1])}${lv ? `，${lvN[lv]}` : '<span class="up">，路程过远，补不到兵</span>'}`);
    if (f) o.push(`上回合补兵 ${E.num(f.q)}`);
    return o.join('；');
  }
  function render() {
    redraw(); if (!S) return; if (!V.stage) trace(); feed(); const cn = force('CN'), jp = force('JP');
    const inc = E.income(S), eat = E.upkeep(S), use = E.wear(S), L = (n, v, d, low) => `<li class="${low ? 'low' : ''}"><i>${n}</i><b>${v}</b><em>${d}</em></li>`;
    $('date').textContent = E.dateStr(S); const w = E.weather(S); $('wx').textContent = `${w.n}，第 ${S.turn} / ${E.scen(S).turns} 回合`; $('wx').title = w.d;
    $('res').innerHTML = L('兵员', n0(S.res.men) + '千', '每回合 ' + sg(inc.men), S.res.men < 10) + L('粮草', n0(S.res.grain), `收 ${n0(inc.grain)}，耗 ${n0(eat)}`, S.res.grain < eat) + L('军械', n0(S.res.arms), use ? `收 ${n0(inc.arms)}，耗 ${n0(use)}` : '每回合 ' + sg(inc.arms), S.res.arms < 8) + L('民心', n0(S.will), S.will > 65 ? '高昂' : S.will > 35 ? '尚稳' : '低落', S.will < 30) + L('空军', `${S.air.CN}/${S.airMax.CN}`, '可用架次') + L('车皮', `${S.rail.CN}/${S.railMax.CN}`, '铁路输送') + L('日军', k2(jp.str), `我军 ${k2(cn.str)}`).replace('<li class=""', '<li class="foe"');
    $('end').disabled = busy; const k = busy ? 0 : idle().length; $('end').textContent = S.over ? '查看战果' : k ? `结束回合（${k} 军待命）` : '结束回合';
    $('tools').innerHTML = [['sit', '态势'], ['units', '部队'], ['multi', '多选'], ['next', '下一待命军'], ['undo', '撤回'], ['sup', '补给图'], ['trace', '敌攻标示'], ['feed', '敌援标示'], ['rec', '征募'], ['gov', '军政'], ['log', '战报'], ['auto', '参谋代管'], ['help', '战法'], ['menu', '存档与设置']].map(([a, t]) => `<button data-t="${a}" ${a === 'sup' ? `aria-pressed="${V.sup}"` : a === 'multi' ? `aria-pressed="${V.multi}"` : a === 'trace' || a === 'feed' ? `aria-pressed="${pref[a]}"` : ''} ${(busy && !['sup', 'trace', 'feed', 'help'].includes(a)) || (a === 'undo' && !undo.length) ? 'disabled' : ''}>${t}</button>`).join('');
    $('legend').hidden = !V.sup; map.style.cursor = V.multi ? 'crosshair' : '';
    const u = sel();
    panel.innerHTML = tab === 'atk' && V.atk ? pAttack() : tab === 'res' && V.res ? pResult(V.res) : tab === 'hex' && V.look >= 0 ? pHex(V.look) : V.many.length ? pGroup(group()) : u ? pUnit(u) : pSit();
  }
  function foeFlow() { // 态势面板：日军上回合补兵与本回合新到
    const g = fedList(), n = newNow(); if (!g.length && !n.length) return '';
    return `<p class="flow">${g.length ? `上回合日军补兵 <b>${E.num(sumQ(g))}</b>，来自${g.map(x => `<button class="lk" data-h="${x.src}">${E.srcName(S, x.src)}</button> ${E.num(x.q)}`).join('、')}。` : ''}${n.length ? `本回合到场：${n.map(x => `<button class="lk" data-h="${x.h}">${x.n}</button>（${came(x)}）`).join('、')}。` : ''}</p>`;
  }
  function pSit() {
    const cn = force('CN'), jp = force('JP'), mx = Math.max(cn.str, jp.str, 1), sc = E.scen(S), s = E.score(S), g = E.grade(S), nx = g ? sc.grades[g - 1] - s.total : 0, name = k => E.gradeName(S, k);
    const tip = pref.tip < 3 && S.turn <= 2 ? `<p class="sub">点选地图上的蓝色兵牌即可下令：点亮格移动，点红框敌军发起会战。按住 Shift 点选或拖框可选中多个军，一起下令。按空格可跳到下一支待命的军。</p>` : '';
    return `<h2>${sc.n}</h2><p class="sub">${sc.goal}</p>${tip}
    <h3>敌我兵力</h3><div class="bars">${bar('我军', cn.str, mx, k2(cn.str), 'c')}${bar('日军', jp.str, mx, k2(jp.str), 'j')}</div>
    <p class="sub">我军 ${cn.n} 个军，日军 ${jp.n} 个师团、旅团，不含城市守备队。日军人少而火力强，不能只比人数。</p>${foeFlow()}<button data-a="foes">查看日军序列</button>
    ${sc.war ? pWar(sc) : ''}    <h3>战局</h3><div class="pair"><span>若此刻${sc.war ? '终战' : '期满'}<br><b>${name(g)}</b>（${s.total} 分）</span><span>${g ? `距“${name(g - 1)}”<br><b>还差 ${nx} 分</b>` : `大捷所需<br><b>${sc.grades[0]} 分</b>`}</span><span>敌累计损失<br><b>${k2(E.loss(S, 'JP'))}</b></span><span>我累计损失<br><b>${k2(E.loss(S, 'CN'))}</b></span></div>
    <h3>必争之地</h3><table class="keys"><tr><th>城市</th><th>分值</th><th>现状</th><th>史实</th></tr>${Object.entries(sc.keys).sort((a, b) => b[1] - a[1]).map(([n, v]) => { const h = sc.hist[n], jp = E.owns(S, n, 'JP'); return `<tr data-h="${G.cityByName[n].hex}"><td>${n}</td><td>${v}</td><td class="${jp ? 'lost' : ''}">${jp ? '日占' : '我军'}</td><td>${h ? dayOf(h) + (sc.war ? '' : '失') : sc.pre?.[n] || '未失'}</td></tr>`; }).join('')}</table>`;
  }
  const dayOf = h => E.scen(S).war ? h.join('.') : `${h[1]}月${h[2]}日`, when = t => { const d = E.dateStr(S, t); return E.scen(S).war ? d.slice(2) : d.replace(/^\d+年/, ''); }; // 长局跨八年，日期带年份
  function pWar(sc) { // 长局：日本兵源与终局条件
    const w = sc.war, full = w.res * E.level(S).jp, rate = E.now(S, 'jpRepl') * E.level(S).jp, n = (v, m) => v ? `<b class="lost">已 ${v}/${m} 回合</b>` : `须持续 ${m} 回合`;
    return `<h3>持久战：${E.sched(w.era, S.turn)}</h3><div class="bars">${bar('日本兵源', S.jpRes, full, k2(S.jpRes), 'j')}</div>
    <p class="sub">这是日本还能投入中国的兵员，开战时为 ${k2(full)}。眼下每回合至多运来 ${n1(rate)} 千；被歼师团也从中重组，且素质逐次下降。${S.jpRes < 1 ? '<b>兵源已经枯竭，日军再无补充。</b>' : `用完便不再补充${S.done.includes('guandong') ? '' : '；只有在华日军危急时，会从关东军抽调一次'}。`}</p>
    <ul class="ends"><li><b class="up">日本投降</b>坚持到 1945 年 8 月；或在华日军不足 ${k2(w.jpMin)}人、或失去全部据点，${n(S.spent, w.spent)}。</li>
    <li><b class="lost">抗战失败</b>重庆陷落；民心归零；我军总兵力不足 ${k2(w.cnMin)}人；或弹尽粮绝（口粮不足六成且军械耗尽），${n(S.dry, w.dry)}。</li></ul>`;
  }
  function pUnit(u) {
    const t = E.T(u), d = E.supplies(S, 'CN')[u.hex], lv = E.supLevel(d), mates = E.at(S, u.hex), can = E.canAct(u), rn = E.reinfNeed(S, u), m = E.map(S), jn = V.join?.h === u.hex ? V.join.ids.map(i => E.unit(S, i)).filter(Boolean) : [], c = E.cityOn(S, u.hex);
    const why = u.busy ? `换装整训，还需 ${u.busy} 回合` : u.acted ? '本回合已行动' : u.mp <= 0 ? '机动力已尽，仍可会战' : `机动力 ${n1(u.mp)}`;
    return `<h2>${u.n}</h2><p class="sub">${u.ag}，${u.cmd}，${t.n}${u.exp >= 1 ? `，${['', '老练', '精锐', '百战'][Math.floor(u.exp)]}` : ''}<br>${E.place(S, u.hex)}（${ground(u.hex)}）${u.home ? `<br>${E.atHome(u) ? `地方守备部队，在${E.place(S, u.home)}一带就地供养，粮耗三成` : `已离开驻地${E.place(S, u.home)}，粮耗照常`}` : ''}</p>
    <div class="bars">${bar('兵力', u.str, u.max, `${n1(u.str)} / ${u.max} 千`)}${bar('士气', u.org, 100, n0(u.org), u.org < 35 ? 'x' : '')}${bar('粮弹', u.sup, 100, n0(u.sup), u.sup < 25 ? 'x' : 'w')}${bar('工事', u.dig, 4, `${u.dig} 级`)}</div>
    <div class="pair"><span>攻击力 <b>${n0(E.unitAtk(u))}</b></span><span>防御力 <b>${n0(E.unitDef(u) * (1 + 0.12 * u.dig))}</b></span><span>补给 <b class="${lv ? '' : 'dn'}">${lvN[lv]}</b></span><span>${why}</span></div>
    ${u.tr.length ? `<ul class="mods" style="margin-top:8px">${u.tr.map(x => `<li><b>${x}</b><span style="text-align:right">${E.TRAITS[x]}</span></li>`).join('')}</ul>` : ''}
    ${jn.length ? `<div class="acts"><button class="go wide" data-a="join">命${jn.length > 1 ? ` ${jn.length} 个军` : jn[0].n}移入此格<small>与${u.n}合兵，每格至多 ${E.STACK} 个军</small></button></div>` : ''}
    <h3>守备方针</h3><div class="seg">${Object.entries(E.STANCE).map(([k, s]) => `<button data-s="${k}" aria-pressed="${u.st === k}" title="${s.d}">${s.n}</button>`).join('')}</div><p class="sub">${E.STANCE[u.st].d}</p>
    <div class="acts">
      <button data-a="dig" ${can && !u.moved && u.dig < 4 && S.res.arms >= 1 ? '' : 'disabled'}>构筑工事<small>工事 +2，军械 1</small></button>
      <button data-a="ref" ${rn ? '' : 'disabled'}>补充兵员<small>${rn ? `+${n1(rn.n)}千，军械 ${n1(rn.arms)}` : u.str >= u.max - 0.4 ? '已满员' : u.moved || u.acted ? '本回合已行动' : lv ? '兵员或军械不足' : '补给断绝'}</small></button>
      <button data-a="rail" ${E.railReach(S, u).size ? '' : 'disabled'}>铁路输送<small>余 ${S.rail.CN} 次，起讫须离敌</small></button>
      <button data-a="sab" ${can && m.rail[u.hex] && !S.broken[u.hex] ? '' : 'disabled'}>破坏铁路<small>断路数回合</small></button>
      <button data-a="up" ${E.canRefit(S, u) ? '' : 'disabled'}>换装整训<small>${c && c.size > 1 ? `军械 ${E.REFIT.arms}，${E.REFIT.t} 回合` : '须在后方大城'}</small></button>
      <button data-a="post" aria-pressed="${!!u.post}">${u.post ? '解除驻守' : '原地驻守'}<small>${u.post ? '重新列入待命' : '不再提醒、不代管'}</small></button>
      <button class="wide" data-a="cut" ${E.canDisband(S, u) ? '' : 'disabled'}>裁撤归建<small>${E.canDisband(S, u) ? `兵员 +${n1(u.str * 0.8)}千，收回部分军械，省粮 ${n1(E.eat(S, u))}` : '须有补给、远离敌军且未行动'}</small></button>
    </div>
    ${mates.length > 1 ? `<h3>同格部队</h3><div class="chips">${mates.map(x => `<button data-u="${x.id}" aria-pressed="${x === u}">${x.n}<small>${n1(x.str)}千，士气${n0(x.org)}</small></button>`).join('')}</div><div class="acts"><button class="wide" data-a="stack">选中此格全部 ${mates.length} 个军</button></div>` : ''}`;
  }
  function pGroup(us) { // 编组面板
    const sum = f => us.reduce((a, u) => a + f(u), 0), str = sum(u => u.str), avg = k => sum(u => u[k] * u.str) / str, can = us.filter(E.canAct).length, post = us.filter(u => u.post).length, lo = us.filter(u => !E.supLevel(E.supplies(S, 'CN')[u.hex])).length;
    const dig = Math.min(us.filter(u => E.canDig(S, u)).length, Math.floor(S.res.arms)), rf = E.reinfPlan(S, us), sab = new Set(us.filter(u => E.canAct(u) && E.map(S).rail[u.hex] && !S.broken[u.hex]).map(u => u.hex)).size, fit = us.filter(u => E.canRefit(S, u)).length, up = Math.min(fit, Math.floor(S.res.arms / E.REFIT.arms)), rail = riders().some(u => E.railReach(S, u).size);
    const hs = new Set(us.map(u => u.hex)), near = S.units.filter(u => u.side === 'CN' && hs.has(u.hex)).sort((a, b) => a.hex - b.hex), st = u => u.busy ? '，整训中' : u.acted ? '，已行动' : u.post ? '，驻守' : u.moved ? `，机动力 ${n1(u.mp)}` : '';
    const B = (a, t, n, d) => `<button data-a="${a}" ${n ? '' : 'disabled'}>${t}<small>${d}</small></button>`;
    return `<h2>已选 ${us.length} 个军</h2><p class="sub">${can} 个可行动${post ? `，${post} 个驻守（不随编组移动）` : ''}${lo ? `，<span class="dn">${lo} 个补给断绝</span>` : ''}。点亮格一起移动，点红框敌军会攻。每格至多 ${E.STACK} 个军，多出的停在附近。</p>
    <div class="bars">${bar('兵力', str, sum(u => u.max), k2(str))}${bar('士气', avg('org'), 100, n0(avg('org')), avg('org') < 35 ? 'x' : '')}${bar('粮弹', avg('sup'), 100, n0(avg('sup')), avg('sup') < 25 ? 'x' : 'w')}</div>
    <h3>守备方针</h3><div class="seg">${Object.entries(E.STANCE).map(([k, s]) => `<button data-s="${k}" aria-pressed="${us.every(u => u.st === k)}" title="${s.d}">${s.n}</button>`).join('')}</div>
    <h3>统一下令</h3><div class="acts">
      ${B('dig', '构筑工事', dig, dig ? `${dig} 个军，军械 ${dig}` : S.res.arms < 1 ? '军械不足' : '没有可施工的军')}
      ${B('ref', '补充兵员', rf.list.length, rf.list.length ? `${rf.list.length} 个军，+${n1(rf.n)}千，军械 ${n1(rf.arms)}` : '没有可补充的军')}
      ${B('rail', '铁路输送', rail, `余 ${S.rail.CN} 次，起讫须离敌`)}
      ${B('sab', '破坏铁路', sab, sab ? `${sab} 处，断路数回合` : '不在完好的铁路上')}
      ${B('up', '换装整训', up, up ? `${up} 个军，军械 ${up * E.REFIT.arms}，${E.REFIT.t} 回合` : S.res.arms < E.REFIT.arms ? `军械不足 ${E.REFIT.arms}` : '须在后方大城')}
      ${B('post', post === us.length ? '解除驻守' : '原地驻守', 1, post === us.length ? '重新列入待命' : '不再提醒、不代管')}
    </div>
    <h3>编组</h3><p class="sub">点选可移出，或加入同格的军。</p><div class="chips">${near.map(u => `<button data-g="${u.id}" aria-pressed="${V.many.includes(u.id)}">${u.n}<small>${E.place(S, u.hex)}，${n1(u.str)}千${st(u)}</small></button>`).join('')}</div>
    <div class="acts"><button class="wide" data-a="sit">取消选择</button></div>`;
  }
  function pHex(h) {
    const us = E.at(S, h), c = E.cityOn(S, h), m = E.map(S), t = E.TERR[m.terr[h]], jp = S.own[h] === 1;
    if (t.no) return `<h2>${t.n}</h2><p class="sub">部队不能进入。</p>`;
    const d = E.supplies(S, 'CN')[h], from = fedList().find(g => g.src === h);
    return `<h2>${E.place(S, h)}</h2><p class="sub">${ground(h)}。通行耗 ${t.mv}，防御 ×${t.df}${jp ? '' : `，我军补给${lvN[E.supLevel(d)]}`}</p>
    ${c && !E.counts(S, c) ? '<p class="sub">此城只在长局计入收入与补给。</p>' : c ? `<div class="pair"><span>城市规模 <b>${c.size}</b></span><span>自有守备 <b>${S.gar[h] || 0}</b> 级</span><span>兵员 <b>${c.men}</b></span><span>粮赋 <b>${c.grain}</b></span><span>军械 <b>${c.arms}</b></span><span>战略值 <b>${c.vp}</b></span></div>` : ''}
    ${us.length ? `<h3 class="${us[0].side === 'JP' ? 'jp' : ''}">${us[0].side === 'JP' ? '日军' : '我军'}</h3>${us.map(u => `<p style="margin:10px 0 0"><b>${u.n}</b> <small>${u.ag}，${u.cmd}，${E.T(u).n}</small></p><div class="bars" style="margin:4px 0">${bar('兵力', u.str, u.max, n1(u.str) + '千')}${bar('士气', u.org, 100, n0(u.org), u.org < 35 ? 'x' : '')}${bar('粮弹', u.sup, 100, n0(u.sup), u.sup < 25 ? 'x' : 'w')}</div>${u.side === 'JP' ? `<p class="sub">${foeNote(u)}</p>` : ''}`).join('')}` : ''}
    ${V.route?.length > 1 ? '<p class="sub">地图上的橙色粗线是它的补给线。切断后日军须绕路，无路可绕就补不到兵。</p>' : ''}${from ? `<h3 class="jp">补兵来源地</h3><p class="sub">上回合由此补兵 ${E.num(from.q)}：${from.l.map(x => `${x.n} ${E.num(x.q)}`).join('、')}</p>` : ''}
    <div class="acts">${c && !jp ? '<button class="wide" data-a="rec">在此编练新军</button>' : ''}<button class="wide" data-a="sit">返回战局态势</button></div>`;
  }
  function pAttack() {
    const a = V.atk, us = a.ids.map(i => E.unit(S, i)).filter(Boolean), cost = us.length ? E.artyCost(us) : 0, arty = a.arty && S.res.arms >= cost, p = us.length && E.plan(S, us, a.h, { arty, air: a.air && S.air.CN > 0 });
    const list = `<div class="chips">${a.near.map(i => { const u = E.unit(S, i); return `<button data-p="${i}" aria-pressed="${a.ids.includes(i)}">${u.n}<small>攻${n0(E.unitAtk(u))}，士气${n0(u.org)}</small></button>`; }).join('')}</div>`;
    if (!p) return `<h2>会攻${E.place(S, a.h)}</h2><p class="sub">选择至少一支参战部队。</p>${list}<div class="acts"><button class="wide" data-a="back">取消</button></div>`;
    const sh = p.A / (p.A + p.D) * 100, md = s => p.mods.filter(m => m[0] === s).map(m => `<li><span>${m[1]}</span><b class="${m[2] > 1 ? 'up' : 'dn'}">×${m[2].toFixed(2)}</b></li>`).join('') || '<li>无修正</li>';
    return `<h2>会攻${E.place(S, a.h)}</h2><p class="sub">守敌：${p.def.map(u => `${u.n}（${n1(u.str)}千，士气${n0(u.org)}，工事${u.dig}）`).join('、')}<br>${ground(a.h)}${p.esc.length ? '' : '，<b class="up">敌已无退路</b>'}${p.def.filter(u => u.id > 0).map(u => `<br>${p.def.length > 1 ? u.n + '：' : ''}${foeNote(u)}`).join('')}</p>
    <div class="odds"><span style="width:${sh}%">我 ${n0(p.A)}</span><span style="width:${100 - sh}%">敌 ${n0(p.D)}</span></div>
    <div class="pair"><span>得手机会<br><b>${n0(p.pw * 100)}%</b></span><span>战力比<br><b>${p.r.toFixed(2)} : 1</b></span><span>预计我损<br><b>${E.num(p.la)}</b></span><span>预计敌损<br><b>${E.num(p.ld)}</b></span></div>
    <h3>参战部队</h3>${list}
    <h3>火力与进占</h3><div class="chips"><button data-a="arty" aria-pressed="${arty}" ${S.res.arms >= cost ? '' : 'disabled'}>炮火准备<small>军械 ${cost}</small></button><button data-a="air" aria-pressed="${a.air && S.air.CN > 0}" ${S.air.CN > 0 ? '' : 'disabled'}>空中支援<small>余 ${S.air.CN} 架次</small></button></div>
    <p class="sub" style="margin-top:12px">得手后进占的部队数</p><div class="seg">${[0, 1, 2, 3].map(k => `<button data-n="${k}" aria-pressed="${a.adv === k}">${k || '不进占'}</button>`).join('')}</div>
    <div class="acts"><button class="go" data-a="fight">发起会战<small>参战各军本回合不能再动</small></button><button data-a="back">取消</button></div>
    <h3>战力修正</h3><div class="pair"><ul class="mods">${md('A')}</ul><ul class="mods">${md('D')}</ul></div>`;
  }
  function pResult(r) {
    const own = r.side === 'CN', ok = own === r.win;
    return `<h2>${E.place(S, r.h)}会战</h2><p class="${ok ? 'up' : 'dn'}">${r.win ? (r.clear ? (own ? '敌军溃退，我军得手。' : '守军后撤。') : '守军伤亡惨重，但仍据守不退。') : '攻势受挫，未能突破。'}</p>
    <div class="pair"><span>${own ? '我军' : '敌军'}损失<br><b>${E.num(r.la)}</b></span><span>${own ? '敌军' : '我军'}损失<br><b>${E.num(r.ld)}</b></span></div>
    <p class="sub" style="margin-top:12px">进攻：${r.names[0].join('、')}<br>防守：${r.names[1].join('、')}</p>${r.killed.length ? `<p><b>${r.killed.join('、')}</b> 被歼灭。</p>` : ''}${r.airD ? '<p class="sub">守方空军临时出动支援。</p>' : ''}
    <div class="acts"><button data-a="next">下一待命军</button><button data-a="sit">战局态势</button></div>`;
  }

  panel.addEventListener('click', e => {
    const b = e.target.closest('button,tr[data-h]'); if (!b || busy) return; const u = sel(), g = group(), a = b.dataset.a, D = b.dataset;
    if (D.h) { pan(+D.h, 260, true); return; }
    if (D.u && !(e.shiftKey || e.ctrlKey || e.metaKey)) { choose(E.unit(S, +D.u)); return; }
    if (D.g || D.u) { toggle([E.unit(S, +(D.g || D.u))]); return; }
    if (D.s && (u || g.length)) { pushUndo(); for (const x of g.length ? g : e.shiftKey ? E.at(S, u.hex) : [u]) x.st = D.s; persist(); render(); return; }
    if (g.length && ['dig', 'ref', 'sab', 'up', 'post'].includes(a)) { batch(a, g); return; }
    if (D.p) { const i = +D.p, k = V.atk; k.ids = k.ids.includes(i) ? k.ids.filter(x => x !== i) : k.ids.concat(i); render(); return; }
    if (D.n) { V.atk.adv = +D.n; render(); return; }
    const act = f => { pushUndo(); if (f()) { persist(); choose(E.unit(S, u.id)); } else undo.pop(); };
    if (a === 'dig') act(() => E.dig(S, u)); else if (a === 'ref') act(() => E.reinforce(S, u)); else if (a === 'sab') act(() => { const ok = E.sabotage(S, u); if (ok) boom(0.1); return ok; }); else if (a === 'up') act(() => E.refit(S, u));
    else if (a === 'cut') { pushUndo(); const n = u.n, q = E.disband(S, u); if (!q) undo.pop(); else { persist(); choose(null); toast(`${n}裁撤，${n1(q)} 千人归队，番号可在“征募”里重建`); } }
    else if (a === 'post') { u.post = u.post ? 0 : 1; persist(); render(); }
    else if (a === 'rail') { V.railMode = true; V.rail = new Set(riders().flatMap(x => [...E.railReach(S, x)])); V.reach = V.plan = null; toast('选择铁路沿线的目的地'); redraw(); }
    else if (a === 'join') { const { ids, h } = V.join; V.join = null; if (ids.length > 1) marchAll(ids, h); else { const j = E.unit(S, ids[0]); choose(j); march(j, h); } }
    else if (a === 'stack') select(E.at(S, u.hex).map(x => x.id));
    else if (a === 'arty' || a === 'air') { V.atk[a] = !V.atk[a]; render(); }
    else if (a === 'fight') fight(); else if (a === 'back') select(picked()); else if (a === 'sit') { tab = 'sit'; V.look = -1; choose(null); }
    else if (a === 'next') nextIdle(); else if (a === 'rec') dRecruit(V.look); else if (a === 'foes') dFoes();
  });

  /* ---------- 各类对话框 ---------- */
  function dUnits() {
    const g = {}, soon = S.pend.filter(u => u.side === 'CN' && (!E.scen(S).war || u.t <= S.turn + 12)).sort((a, b) => a.t - b.t); S.units.filter(u => u.side === 'CN').forEach(u => (g[u.ag] = g[u.ag] || []).push(u));
    modal(`<h2>战斗序列</h2><p class="sub">同一集团军并肩作战有协同加成。点选可定位，“全选”可让整个集团军一起行动。</p>${Object.entries(g).sort((a, b) => b[1].length - a[1].length).map(([n, us]) => `<h3 class="all">${n}${us.length > 1 ? `<button data-ag="${esc(n)}">全选</button>` : ''}</h3><ul class="list">${us.map(u => `<li data-go="${u.id}" data-h="${u.hex}"><span><b>${u.n}</b> ${u.cmd}<br><small>${E.place(S, u.hex)}，${E.T(u).n}${u.busy ? '，整训中' : u.acted ? '，已行动' : u.post ? '，驻守' : ''}</small></span><small>${n1(u.str)}/${u.max}千<br>士气${n0(u.org)} 粮弹${n0(u.sup)}</small></li>`).join('')}</ul>`).join('')}${soon.length ? `<h3>在途增援</h3><ul class="list">${soon.map(u => `<li><span><b>${u.n}</b> ${u.cmd}</span><small>${E.dateStr(S, u.t)}</small></li>`).join('')}</ul>` : ''}`);
  }
  function dFoes() {
    const g = {}, f = force('JP'); S.units.filter(u => u.side === 'JP').forEach(u => (g[u.ag] = g[u.ag] || []).push(u)); const sum = l => l.reduce((a, u) => a + u.str, 0);
    modal(`<h2>日军序列</h2><p class="sub">共 ${f.n} 个师团、旅团，${k2(f.str)}人。点选可定位，并显示它的补给线。</p>${foeFlow()}${Object.entries(g).sort((a, b) => sum(b[1]) - sum(a[1])).map(([n, us]) => `<h3>${n}　${k2(sum(us))}</h3><ul class="list">${us.sort((a, b) => b.str - a.str).map(u => `<li data-h="${u.hex}" data-foe="1"><span><b>${u.n}</b><br><small>${E.place(S, u.hex)}，${E.T(u).n}<br>${foeNote(u)}</small></span><small>${n1(u.str)}/${u.max}千</small></li>`).join('')}</ul>`).join('')}`);
  }
  let rc = { type: 'inf', hex: -1 };
  function dRecruit(h) {
    const at = E.recruitAt(S); if (h >= 0) rc.hex = h; if (!at.some(c => c.hex === rc.hex)) rc.hex = at[0]?.hex ?? -1;
    const q = E.REC[rc.type], ok = d => S.res.men >= q.men && S.res.arms >= q.arms * (d ? 0.8 : 1) && S.res.grain >= q.grain && rc.hex >= 0, pool = E.scen(S).pool.filter(p => !S.used.includes(p[0]))[0], dead = S.dead.filter(d => d.side === 'CN' && E.REC[d.type]);
    modal(`<h2>征募与编练</h2><p class="sub">库存：兵员 ${n0(S.res.men)} 千，军械 ${n0(S.res.arms)}，粮草 ${n0(S.res.grain)}</p>
    <h3>兵种</h3><div class="seg">${Object.entries(E.REC).map(([k, r]) => `<button data-r="${k}" aria-pressed="${rc.type === k}">${r.n}</button>`).join('')}</div>
    <p class="sub" style="margin-top:8px">需兵员 ${q.men} 千、军械 ${q.arms}、粮草 ${q.grain}，${q.t} 回合成军</p>
    <h3>编练地点</h3>${at.length ? `<div class="seg">${at.slice(0, 12).map(c => `<button data-c="${c.hex}" aria-pressed="${rc.hex === c.hex}">${c.n}</button>`).join('')}</div>` : '<p>眼下没有补给充足、远离敌军且有驻地的大城。</p>'}
    <div class="row"><button class="go" data-m="rec" ${pool && ok() ? '' : 'disabled'}>${pool ? `编练${pool[0]}（${pool[1]}）` : '番号已用尽'}</button></div>
    ${dead.length ? `<h3>重建番号</h3><p class="sub">以所选兵种重建，军械省两成。</p><div class="row">${dead.map((d, i) => `<button data-d="${i}" ${ok(1) ? '' : 'disabled'}>${d.n}</button>`).join('')}</div>` : ''}
    ${S.train.length ? `<h3>编练中</h3><ul class="list">${S.train.map(t => `<li><span>${t.n}，${E.TYPES[t.type].n}</span><small>${E.place(S, t.hex)}，${E.dateStr(S, t.t)}成军</small></li>`).join('')}</ul>` : ''}
    <h3>补充前线</h3><p class="sub">优先补给缺额最大、未与敌接触的部队。</p><button data-m="fill">一键补充后方各军</button>`);
  }
  function fillAll() { pushUndo(); let n = 0, k = 0; const z = E.view(S).zoc.JP; for (const u of E.reinfPlan(S, S.units.filter(u => u.side === 'CN' && u.str < u.max * 0.92 && !z[u.hex])).list) { const q = E.reinforce(S, u); if (q) { n += q; k++; } } if (!k) undo.pop(); persist(); close(); toast(k ? `补充 ${k} 个军，共 ${n1(n)} 千人` : '没有可补充的部队'); choose(null); }
  function dGov() {
    const i = E.income(S), e = E.upkeep(S);
    modal(`<h2>军政</h2><p class="sub">民心 ${n0(S.will)}。民心影响征兵、粮赋与士气恢复，归零即告失败。</p>
    <h3>征兵</h3><div class="seg">${E.DRAFT.map((d, k) => `<button data-pd="${k}" aria-pressed="${S.pol.draft === k}">${d.n}</button>`).join('')}</div><p class="sub">兵员 ×${E.DRAFT[S.pol.draft].men}，民心每回合 ${sg(E.DRAFT[S.pol.draft].will)}</p>
    <h3>粮赋</h3><div class="seg">${E.TAX.map((d, k) => `<button data-pt="${k}" aria-pressed="${S.pol.tax === k}">${d.n}</button>`).join('')}</div><p class="sub">粮草 ×${E.TAX[S.pol.tax].g}，民心每回合 ${sg(E.TAX[S.pol.tax].will)}</p>
    <h3>收支</h3><table><tr><th>项目</th><th>每回合入</th><th>每回合出</th><th>库存</th></tr><tr><td>兵员（千人）</td><td>${n1(i.men)}</td><td>随补充与编练</td><td>${n0(S.res.men)}</td></tr><tr><td>粮草</td><td>${n1(i.grain)}</td><td>${n1(e)}</td><td>${n0(S.res.grain)}</td></tr><tr><td>军械</td><td>${n1(i.arms)}（外援与内迁 ${n0(S.aid)}）</td><td>${E.wear(S) ? `日常损耗 ${n1(E.wear(S))}，另加炮火、补充` : '随炮火、补充'}</td><td>${n0(S.res.arms)}</td></tr></table><p class="sub" style="margin-top:10px">六月夏收、九月十月秋收，粮赋大增；冬春青黄不接，须预留军粮。${E.scen(S).war ? '战事越久，兵员和军械收入越低，军队越大、装备越精则耗费越多；壮丁存到 200 千以上，每回合会逃亡、病故一成。养不起时，可在部队面板裁撤残部。' : ''}</p>`);
  }
  function dLog() { modal(`<h2>战报</h2><ul class="list">${S.log.slice().reverse().slice(0, 90).map(l => `<li class="${l.k}" ${l.h >= 0 ? `data-h="${l.h}"` : ''}><span>${esc(l.x)}</span><small>${when(l.t)}</small></li>`).join('') || '<li>尚无战报</li>'}</ul>`); }
  function dHelp() {
    const m = [['平原', '1', '×1.0', '日军重装备最能发挥'], ['水网稻田', '1.5', '×1.2', '战车战力减损'], ['丘陵', '2', '×1.35', ''], ['山地', '3', '×1.7', '战车战力减损，空袭减半'], ['黄泛区', '3', '×1.35', '决堤后形成']];
    return modal(`<h2>战法</h2><p>每回合半个月，每格约五十公里。蓝牌为我军（青色为敌后军，金框为精锐军），褐牌为日军，红线为战线，斜纹为日占区。兵牌右上数字是兵力（千人），底部横条是士气。</p>
    <h3>一个回合</h3><p>先看态势与补给，再移动、筑工事、补充或会战，最后结束回合，由日军行动。日军兵力少而精，正面硬拼往往吃亏；让它深入，断它的铁路，再合围孤军。</p>
    <h3>移动与控制区</h3><p>进入敌军相邻格即须停下。沿己方铁路行军极快；"铁路输送"可作战略调动，但每回合车皮有限。每格至多驻三个军。右键可直接把选中的军移入友军所在格。</p>
    <h3>多选部队</h3><p>按住 Shift（或 Ctrl）点选兵牌，可逐个加入或移出；按住 Shift 拖动可框选。也可打开"多选"直接点选、拖框，触屏用此法点选；在"部队"里可全选一个集团军。选中多个军后，点亮格一起移动，先到满三个军，其余停在附近，悬停可预览；深色格各军都够得着，浅色格只有部分够得着。点敌军即以编组会攻；右侧可统一构筑工事、补充兵员、铁路输送、设守备方针。每道命令算一步，可一次撤回。</p>
    <h3>看清日军动向</h3><p>日军进攻时，目标格亮红，红箭头指出来路。回合结束后，红色虚线格与箭头留在图上，圆标"破"表示敌军得手，"守"表示守住，直到日军下一次行动；可用"敌攻标示"开关。双方总兵力见顶栏与"态势"。</p>
    <h3>日军的增援与补兵</h3><p>日军有两种来路：按史实日程到场的师团，以及每回合发给缺员部队的兵员。兵牌上沿的红签"新到"是本回合到场的部队，棕签（如 +1.8）是上回合补进的兵力，单位千人；圆标"源"是这批兵员的来源地。点日军兵牌可看它的补给线（橙色粗线），切断到无路可绕，它就补不到兵。可用"敌援标示"开关。</p>
    <h3>会战</h3><p>点选敌军后，相邻各军可一起会攻。从多个方向夹击、同一集团军协同、炮火与空中支援都能加成；渡河进攻、番号混杂会减损。敌军无路可退时损失倍增，乃至全歼。</p>
    <h3>河川与地形</h3><p>渡中小河流进攻 ×0.85，渡长江、黄河 ×0.6，且大江隔断控制区。严冬时北方河流封冻，天险不存。</p>
    <div class="scroll"><table><tr><th>地形</th><th>通行</th><th>防御</th><th>备注</th></tr>${m.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>
    <h3>粮草与补给</h3><p>补给从后方大城沿铁路、公路、长江输送，越远越弱；路线被敌军或其控制区切断即告断绝。粮弹低于 25 士气不再恢复，耗尽则持续减员。日军同样如此，孤军深入便是战机。</p>
    <h3>征兵</h3><p>兵员来自所控城市与征兵力度。急征、加征见效快，但伤民心。伤亡过重、丢失名城也会挫伤民心。</p>
    <h3>守备方针</h3><p>固守按形势进退；死守不轻言后撤，伤亡更重；机动防御且战且退，伤亡最轻。用死守换时间，用机动防御换兵力。</p>
    <h3>长局：全面抗战</h3><p>从 1937 年 8 月打到 1945 年 8 月，共 192 回合，中途可以存档。武汉会战后转入相持，日军只发动有期限的攻势。日本的兵源是一个定数，越往后补充越少，1941 年底起又被太平洋战场抽走；兵源和据点可在"态势"里查看。日军被打垮会提前投降，我军弹尽粮绝、重庆陷落则失败。</p><p>川、滇、黔、桂、湘、豫等省有地方守备部队，默认原地驻守，在驻地附近粮耗三成，可解除驻守后调用。养不起的部队可以裁撤，兵员归队，番号留待重建。</p>
    <h3>快捷键</h3><p>空格：下一待命军；回车：结束回合；Z：撤回；M：多选；S：补给图；方向键：移动视野；加减号：缩放；Esc：取消选择。</p>
    <h3>史实说明</h3><p>编制、主官与战役进程据通行战史简化，兵力与战力为便于平衡的近似值。日军师团兵力与中国一个军相当，故同列。八路军三个师以集团军所属战略单位入列。</p>`);
  }
  function dMenu() {
    const slot = k => { const s = store.get('slot' + k); let t = '空'; if (s) try { const o = JSON.parse(s), z = SCEN.find(x => x.id === o.scen); t = `${z.n}，${E.dateStr(o)}`; } catch { t = '无法读取'; } return `<li><span>存档 ${k}<br><small>${t}</small></span><button data-sv="${k}">保存</button><button data-ld="${k}" ${s ? '' : 'disabled'}>读取</button></li>`; };
    modal(`<h2>存档与设置</h2><p class="sub">每一步自动存档，存于本机浏览器。</p><ul class="list">${[1, 2, 3].map(slot).join('')}</ul>
    <h3>日军行动演示</h3><div class="seg">${[['std', '标准'], ['fast', '快速'], ['skip', '不演示']].map(([k, t]) => `<button data-sp="${k}" aria-pressed="${pref.speed === k}">${t}</button>`).join('')}</div>
    <h3>炮声</h3><div class="seg"><button data-so="1" aria-pressed="${pref.sound}">开</button><button data-so="0" aria-pressed="${!pref.sound}">关</button></div>
    <div class="row"><button data-m="quit">返回封面</button></div>`);
  }
  dlg.addEventListener('click', e => {
    const b = e.target.closest('button,li[data-h]'); if (!b) { return; } const D = b.dataset;
    if ('x' in D) close(); else if (D.v !== undefined) close(+D.v);
    else if (D.ag) { close(); select(S.units.filter(u => u.side === 'CN' && u.ag === D.ag).map(u => u.id), true); }
    else if (D.go) { const id = +D.go; close(); choose(E.unit(S, id), true); }
    else if (D.h) { close(); if (D.foe) { choose(null); look(+D.h); } pan(+D.h, 260, true); V.fx.push({ k: 'mark', h: +D.h, t0: performance.now(), dur: 2600 }); redraw(); }
    else if (D.r) { rc.type = D.r; dRecruit(-1); } else if (D.c) { rc.hex = +D.c; dRecruit(-1); }
    else if (D.d !== undefined) { pushUndo(); const d = S.dead.filter(d => d.side === 'CN' && E.REC[d.type])[+D.d]; if (!E.recruit(S, rc.type, rc.hex, d)) undo.pop(); persist(); render(); dRecruit(-1); }
    else if (D.pd) { S.pol.draft = +D.pd; persist(); render(); dGov(); } else if (D.pt) { S.pol.tax = +D.pt; persist(); render(); dGov(); }
    else if (D.sv) { store.set('slot' + D.sv, E.save(S)) ? dMenu() : toast('此浏览器无法保存'); }
    else if (D.ld) { const s = store.get('slot' + D.ld); close(); resume(E.load(s)); }
    else if (D.sp) { pref.speed = D.sp; savePref(); dMenu(); } else if (D.so) { pref.sound = D.so === '1'; savePref(); dMenu(); }
    else if (D.m === 'rec') { pushUndo(); if (!E.recruit(S, rc.type, rc.hex)) undo.pop(); persist(); render(); dRecruit(-1); } else if (D.m === 'fill') fillAll();
    else if (D.m === 'quit') { close(); cover(); } else if (D.m === 'again') { close('again'); }
  });
  $('tools').addEventListener('click', e => { const t = e.target.closest('button')?.dataset.t; if (t) tool(t); });
  function tool(t) {
    if (t === 'sup') { V.sup = !V.sup; render(); return; } if (t === 'trace' || t === 'feed') { pref[t] = !pref[t]; savePref(); render(); return; } if (t === 'help') { dHelp(); return; } if (busy) return;
    if (t === 'sit') { tab = 'sit'; V.look = -1; choose(null); } else if (t === 'units') dUnits(); else if (t === 'multi') { V.multi = !V.multi; render(); toast(V.multi ? '多选已开：点兵牌加入或移出，鼠标拖动可框选' : '多选已关，已选的军保留'); } else if (t === 'next') nextIdle(); else if (t === 'undo') doUndo(); else if (t === 'rec') dRecruit(-1); else if (t === 'gov') dGov(); else if (t === 'log') dLog(); else if (t === 'menu') dMenu(); else if (t === 'auto') delegate();
  }
  async function delegate() {
    const ids = idle().map(u => u.id); if (!ids.length) { toast('没有待命的部队'); return; }
    const ok = await modal(`<h2>参谋代管</h2><p>由参谋部为 ${ids.length} 个尚未下令的军安排进退、反击与补充。你已下令或设为"原地驻守"的军不受影响。</p><p class="sub">会战一经发起不能撤回。</p><div class="row"><button class="go" data-v="1">照此办理</button><button data-x>再想想</button></div>`);
    if (!ok) return; busy = true; skip = false; choose(null); $('enemy').hidden = false; $('enemy').querySelector('b').textContent = '参谋部调度中'; $('enemy').className = 'own'; undo = [];
    await play(AI.china(S, { only: ids, econ: false })); $('enemy').hidden = true; busy = false; persist(); tab = 'sit'; render(); toast('参谋部已部署完毕');
  }

  /* ---------- 回合流程 ---------- */
  const wait = ms => skip || ms <= 0 ? Promise.resolve() : new Promise(r => { const t = setTimeout(r, ms); wakers.push(() => { clearTimeout(t); r(); }); });
  let wakers = [];
  $('skip').addEventListener('click', () => { skip = true; wakers.forEach(f => f()); wakers = []; V.fx = []; V.anim = []; });
  async function play(gen) {
    const f = pref.speed === 'std' ? 1 : 0.4; if (pref.speed === 'skip') skip = true;
    let last = performance.now();
    for (const a of gen) {
      wakers = [];
      if (skip) { if (performance.now() - last > 40) { redraw(); await new Promise(r => setTimeout(r, 0)); last = performance.now(); } continue; }
      if (a.k === 'move') { const h = a.path[a.path.length - 1], w = map.width / map.dpr / 2 / V.cam.z, q = map.height / map.dpr / 2 / V.cam.z; if (Math.abs(R.X(h) - V.cam.x) < w && Math.abs(R.Y(h) - V.cam.y) < q) { slide(a.u, a.path); await wait(170 * f); } }
      else if (a.k === 'battle') await stage(a.res, f);
      redraw(); await wait(1);
    }
    redraw();
  }
  async function stage(r, f) { // 先亮出战前态势与目标格，再打响，最后让双方进退
    const jp = r.side === 'JP', who = $('enemy').querySelector('b'), old = who.textContent, at = E.place(S, r.h);
    V.stage = { side: r.side, h: r.h, from: r.from, units: r.pre, t0: performance.now(), grow: 420 * f };
    who.textContent = `${jp ? '日军' : '我军'}进攻${at}：${few(r.names[0])} → ${few(r.names[1])}`; redraw();
    if (pan(r.h, 300 * f)) { await wait(320 * f); if (V.stage) V.stage.t0 = performance.now(); }
    await wait(900 * f); if (!skip) showBattle(r, f, true); await wait(520 * f);
    V.stage = null; trace();
    if (!skip) { who.textContent = `${at}：${r.win ? r.clear ? '守军溃退' : '守军苦撑' : jp ? '日军受挫' : '未能攻克'}`; for (const [id, a, b] of r.retreat) { const u = E.unit(S, id); if (u) slide(u, [a, b]); } for (const [id, a] of r.adv) { const u = E.unit(S, id); if (u) slide(u, [a, r.h]); } }
    await wait(800 * f); who.textContent = old;
  }
  async function endTurn() {
    if (busy || !S) return; if (S.over) { finish(); return; } busy = true; skip = false; undo = []; V.multi = false; choose(null); tab = 'sit'; $('enemy').querySelector('b').textContent = '日军行动中'; $('enemy').className = ''; $('enemy').hidden = false; foeTurn = true; render();
    E.endSide(S, 'CN'); await play(AI.japan(S)); foeTurn = false; await wait(300); E.endSide(S, 'JP'); E.endTurn(S); $('enemy').hidden = true; V.fx = []; V.anim = [];
    if (S.over) { busy = false; persist(); render(); finish(); return; }
    if (pref.tip < 3) { pref.tip++; savePref(); }
    openTurn();
  }
  async function openTurn() {
    const { evs, got } = E.beginTurn(S); S.q = evs.map(e => e.id); S.got = got.filter(u => u.side === 'CN').map(u => [u.n, u.cmd, u.hex]);
    persist(); busy = false; V.S = S; render(); await briefing();
  }
  function tally() { // 简报里的敌我兵力增减表
    const r = S.rep, a = E.totals(S), v = x => !(x >= 0.05) ? '0' : k2(x); if (!r) return '';
    const row = (n, k) => `<tr><td>${n}</td><td>${v(r.CN[k])}</td><td>${v(r.JP[k])}</td><td>${v(a.CN[k])}</td><td>${v(a.JP[k])}</td></tr>`;
    return `<h3>敌我兵力增减</h3><div class="scroll"><table class="tally"><tr><th rowspan="2"></th><th colspan="2">上回合</th><th colspan="2">累计</th></tr><tr><th>我军</th><th>日军</th><th>我军</th><th>日军</th></tr>${row('损失', 'loss')}${row('补充兵员', 'fill')}${row('新到部队', 'join')}${a.CN.out + a.JP.out > 0.05 ? row('调离与裁撤', 'out') : ''}</table></div>
      <p class="sub">现有兵力：我军 ${k2(force('CN').str)}，日军 ${k2(force('JP').str)}。损失含断粮减员、溃散和城市守备队；日军内部调动不算新到。${S.flow.from > 1 ? `此局为旧存档，累计补充与新到从第 ${S.flow.from} 回合记起。` : ''}</p>`;
  }
  function foeNews() { // 简报：新到与调动分开列
    const n = newNow(), f = l => l.map(x => `${x.n}（${came(x)}）`).join('、'), a = n.filter(x => !x.from), b = n.filter(x => x.from);
    const o = S.gone || [], off = s => o.filter(x => x.side === s).map(x => `${x.n}（${E.num(x.str)}）`).join('、');
    return `${S.intel ? `<p class="lost"><b>侦报：</b>${S.intel}</p>` : ''}${off('JP') ? `<p class="up"><b>日军调离：</b>${off('JP')}</p>` : ''}${off('CN') ? `<p><b>我军调离：</b>${off('CN')}</p>` : ''}${a.length ? `<p><b>日军新到：</b>${f(a)}</p>` : ''}${b.length ? `<p><b>日军调动：</b>${f(b)}</p>` : ''}`;
  }
  function foeFed() { // 简报：日军补兵按来源地列出
    const g = fedList(); if (!g.length) return '';
    return `<h3>日军补兵来源</h3><ul class="list">${g.map(x => `<li data-h="${x.src}"><span>${E.srcName(S, x.src)}<br><small>${x.l.slice().sort((a, b) => b.q - a.q).map(y => `${y.n} ${E.num(y.q)}`).join('、')}</small></span><small>${E.num(x.q)}</small></li>`).join('')}</ul>`;
  }
  async function briefing() { // 可在读档后重放
    const t = S.turn - 1, b = S.bat.filter(x => x.t === t);
    if (t > 0 && S.briefed !== S.turn) {
      const ev = S.cityEv, li = b.map(x => `<li class="${(x.side === 'CN') === x.win ? 'good' : 'bad'}" data-h="${x.h}"><span>${E.place(S, x.h)}，${x.side === 'CN' ? '我攻' : '敌攻'}${x.win ? '，守方溃退' : '，未克'}${x.k ? `，${x.k} 部被歼` : ''}${x.a ? `<br><small>${few(x.a)} 攻 ${few(x.d)}</small>` : ''}</span><small>我损 ${E.num(x.side === 'CN' ? x.la : x.ld)}<br>敌损 ${E.num(x.side === 'CN' ? x.ld : x.la)}</small></li>`).join('');
      const last = {}; ev.forEach(([n, s]) => last[n] = s); const lost = Object.keys(last).filter(n => last[n] === 'JP'), won = Object.keys(last).filter(n => last[n] === 'CN');
      S.briefed = S.turn; S.cityEv = []; const w = E.weather(S);
      await modal(`<h2 class="d">${E.dateStr(S)}</h2><p>${w.n}：${w.d}。</p>${lost.length ? `<p class="lost"><b>失守：</b>${lost.join('、')}</p>` : ''}${won.length ? `<p class="up"><b>克复：</b>${won.join('、')}</p>` : ''}${S.hungry ? '<p class="lost">粮秣不济，各军减额发放。请加征粮赋，或在部队面板裁撤残部。</p>' : ''}${S.short ? '<p class="lost">械弹入不敷出，库存已空，各军补给打八折。</p>' : ''}${S.dry ? `<p class="lost"><b>弹尽粮绝已 ${S.dry} 回合</b>，再有 ${E.scen(S).war.dry - S.dry} 回合前线就会瓦解。</p>` : ''}${S.spent ? `<p class="up"><b>日军濒于崩溃</b>，再坚持 ${E.scen(S).war.spent - S.spent} 回合，日本就会提前投降。</p>` : ''}
      ${S.got?.length ? `<p><b>增援到达：</b>${S.got.map(g => `${g[0]}（${E.place(S, g[2])}）`).join('、')}</p>` : ''}${foeNews()}
      ${tally()}${foeFed()}<h3>上回合会战</h3>${li ? `<ul class="list">${li}</ul>` : '<p>前线无大战。</p>'}<div class="row"><button class="go" data-x>进入战局</button></div>`); persist();
    }
    while (S.q?.length) {
      const e = E.scen(S).events.find(x => x.id === S.q[0]), body = e.x.split('\n\n').map(p => `<p>${p}</p>`).join('');
      if (e.ch) { const poor = c => ['men', 'grain', 'arms'].some(k => (c.fx[k] || 0) < 0 && S.res[k] < -c.fx[k]); const v = await modal(`<h2>${e.n}</h2>${body}<div class="choices">${e.ch.map((c, i) => `<button data-v="${i}" ${poor(c) ? 'disabled' : ''}><b>${c.l}</b><small>${c.d}${poor(c) ? '（库存不足）' : ''}</small></button>`).join('')}</div>`, { lock: 1, solemn: e.solemn }); E.applyFx(S, e.ch[v].fx); E.log(S, 'ev', `${e.n}：${e.ch[v].l}`); }
      else await modal(`<h2>${e.n}</h2>${body}<div class="row"><button class="go" data-x>${e.solemn ? '铭记' : '知道了'}</button></div>`, { solemn: e.solemn });
      S.q.shift(); persist(); render();
    }
    if (S.turn === 1 && !pref.seen) { pref.seen = 1; savePref(); await dHelp(); }
  }
  async function finish() {
    const sc = E.scen(S), s = E.score(S), mx = Math.max(...Object.values(s.parts), 1), H = Object.entries(sc.hist).filter(x => x[1]);
    const [y, m, d] = sc.start, turnOf = h => (h[0] - y) * 24 + (h[1] - m) * 2 + (h[2] > 15 ? 1 : 0) - (d - 1) + 1;
    const rows = H.map(([n, h]) => { const jp = E.owns(S, n, 'JP'), f = jp ? S.fell[n] || 1 : 0, k = (f || S.turn + 1) - turnOf(h), early = !f && k < 0; return `<tr><td>${n}</td><td>${dayOf(h)}</td><td class="${jp ? 'lost' : 'up'}">${jp ? when(f) : sc.war && S.fell[n] ? '失而复得' : '仍在我手'}</td><td class="${k >= 0 || early ? 'up' : 'dn'}">${early || (sc.war && !f && S.fell[n]) ? '—' : k > 0 ? `多守 ${k} 回合` : k < 0 ? `早失 ${-k} 回合` : '相当'}</td></tr>`; }).join('');
    store.del('auto'); lastSave = null;
    const r = await modal(`<span class="stamp">${E.gradeName(S, S.over.g)}</span><p><b>${sc.n}</b>，${S.over.why}。战略评分 ${s.total}${S.over.g ? `，大捷需 ${sc.grades[0]}` : ''}。</p>
    <div class="bars">${Object.entries(s.parts).map(([k, v]) => bar(k, v, mx, v)).join('')}</div><p>敌军损失 ${k2(E.loss(S, 'JP'))}，被歼 ${S.stats.jpKill} 部；我军损失 ${k2(E.loss(S, 'CN'))}，失去 ${S.stats.cnKill} 个军。</p>
    <h3>与史实对照</h3><div class="scroll"><table><tr><th>城市</th><th>史实失陷</th><th>本局</th><th>对比</th></tr>${rows}</table></div><div class="row"><button class="go" data-m="quit">返回封面</button><button data-m="again">再战一局</button></div>`);
    if (r === 'again') start(S.scen, S.diff);
  }

  /* ---------- 封面 ---------- */
  let pick = SCEN[0].id, diff = 'norm';
  function cover() {
    $('title').hidden = false; $('game').hidden = true; const sc = SCEN.find(s => s.id === pick), a = store.get('auto'); let c = '';
    if (a) try { const o = JSON.parse(a); c = `<button id="cont">继续上局（${SCEN.find(s => s.id === o.scen).n}，${E.dateStr(o)}）</button>`; } catch { }
    $('scens').innerHTML = SCEN.map(s => `<button role="radio" data-id="${s.id}" aria-checked="${s.id === pick}"><b>${s.n}</b><span>${s.lv}</span><span>${s.sub}</span><span>${s.len}</span></button>`).join('');
    $('brief').innerHTML = `<h2>${sc.n}</h2><p>${sc.d}</p><p><b>目标</b>　${sc.goal}</p><div class="seg" role="group" aria-label="难度">${Object.entries(E.DIFF).map(([k, v]) => `<button data-df="${k}" aria-pressed="${diff === k}">${v.n}</button>`).join('')}</div><div class="row"><button class="go" id="go">开始战役</button>${c}</div>`;
    R.poster($('poster'));
  }
  $('title').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.id) { pick = b.dataset.id; cover(); } else if (b.dataset.df) { diff = b.dataset.df; cover(); } else if (b.id === 'go') start(pick, diff); else if (b.id === 'cont') resume(E.load(store.get('auto'))); });
  function enter() { $('title').hidden = true; $('game').hidden = false; V.S = S; V.sel = 0; V.many = []; V.multi = false; V.join = V.box = V.plan = V.R = V.atk = V.reach = V.targets = V.rail = null; V.fx = []; V.anim = []; undo = []; tab = 'sit'; size(); }
  function start(id, d) { S = E.newGame(id, d, (Math.random() * 2 ** 31) | 0); enter(); V.cam.z = 0.95; pan(G.cityByName[E.scen(S).focus].hex, 0, true); openTurn(); }
  function resume(s) { S = s; enter(); const u = S.units.find(u => u.side === 'CN' && E.view(S).zoc.JP[u.hex]); V.cam.z = 0.95; pan(u ? u.hex : G.cityByName[E.scen(S).focus].hex, 0, true); render(); if (S.over) finish(); else briefing(); }

  /* ---------- 输入 ---------- */
  const pt = new Map(); let drag = null, pinch = 0;
  const xy = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  map.addEventListener('pointerdown', e => { map.setPointerCapture(e.pointerId); pt.set(e.pointerId, xy(e)); if (pt.size === 1) { const add = e.shiftKey || e.ctrlKey || e.metaKey; drag = { p: xy(e), x: V.cam.x, y: V.cam.y, moved: false, b: e.button, add, box: (add || V.multi) && e.pointerType === 'mouse' && e.button === 0 && !busy }; } else { drag && (drag.moved = true); const [a, b] = [...pt.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } glide = null; });
  map.addEventListener('pointermove', e => {
    const p = xy(e);
    if (pt.has(e.pointerId)) {
      pt.set(e.pointerId, p);
      if (pt.size === 2) { const [a, b] = [...pt.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomBy(q / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = q; return; }
      if (drag) { const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (Math.hypot(dx, dy) > 6) drag.moved = true; if (drag.moved && drag.box) { V.box = [...toWorld(...drag.p), ...toWorld(...p)]; $('status').textContent = `框选 ${inBox(V.box).length} 个军`; redraw(); } else if (drag.moved) { V.cam.x = drag.x - dx / V.cam.z; V.cam.y = drag.y - dy / V.cam.z; clampCam(); redraw(); } }
      return;
    }
    if (e.pointerType === 'mouse' && S) { const h = hexAt(p[0], p[1]); if (h !== V.hover) { V.hover = h; preview(h); tipLine(h); redraw(); } }
  });
  const up = e => { const d = drag, b = V.box; V.box = null; if (b) { redraw(); $('status').textContent = ''; } pt.delete(e.pointerId); if (pt.size) { drag = null; return; } drag = null; pinch = 0; if (b && e.type === 'pointerup' && !busy) { const ids = inBox(b); if (ids.length) select(picked().concat(ids)); return; } if (d && !d.moved && e.type === 'pointerup') { const h = hexAt(...xy(e)); if (e.pointerType !== 'mouse') tipLine(h); click(h, d.b === 2, d.add); if (e.pointerType === 'mouse') tipLine(h); } };
  map.addEventListener('pointerup', up); map.addEventListener('pointercancel', up); map.addEventListener('contextmenu', e => e.preventDefault());
  map.addEventListener('pointerleave', () => { V.hover = -1; V.plan = null; $('status').textContent = ''; redraw(); });
  map.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0014)), ...xy(e)); }, { passive: false });
  function tipLine(h) { const st = $('status'); if (h < 0 || !S || E.TERR[E.map(S).terr[h]].no) { st.textContent = ''; return; } const us = E.at(S, h), e = V.reach?.get(h); st.textContent = `${E.place(S, h)}，${ground(h)}${us.length ? '：' + us.map(u => `${u.n} ${n1(u.str)}千`).join('、') : ''}${V.plan ? `（${tell(V.plan, h, away(V.many, h))}）` : e && e.end && !V.many.length && h !== V.selHex ? `（移动耗 ${n1(e.c)}${e.stop ? '，进入敌控制区' : ''}）` : ''}`; }
  $('zoom').addEventListener('click', e => { const z = e.target.closest('button')?.dataset.z; if (z) zoomBy(z > 0 ? 1.3 : 1 / 1.3); });
  $('end').addEventListener('click', endTurn);
  addEventListener('keydown', e => {
    if ($('game').hidden || dlg.open || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key, on = e.target.closest?.('button');
    if ((k === ' ' || k === 'Enter') && on) return;
    const mv = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[k];
    if (mv) { V.cam.x += mv[0] / V.cam.z; V.cam.y += mv[1] / V.cam.z; clampCam(); redraw(); } else if (k === '+' || k === '=') zoomBy(1.2); else if (k === '-') zoomBy(1 / 1.2); else if (k === ' ') { if (!busy) nextIdle(); } else if (k === 'Enter') endTurn(); else if (k === 'z' || k === 'Z') doUndo(); else if (k === 's' || k === 'S') tool('sup'); else if (k === 'm' || k === 'M') tool('multi'); else if (k === 'Escape') { if (!busy) { V.multi = false; tab = 'sit'; V.look = -1; choose(null); } } else return;
    e.preventDefault();
  });
  const ro = new ResizeObserver(() => { if (!$('game').hidden) size(); if (!$('title').hidden) R.poster($('poster')); }); ro.observe($('field')); ro.observe($('title'));

  /* ---------- 启动 ---------- */
  function boot(d) { requestAnimationFrame(frame); if (d?.s) { try { resume(E.load(d.s)); return; } catch { } } cover(); }
  globalThis.fontsOk = false;
  const warm = document.fonts ? Promise.all([document.fonts.load('46px "ZCOOL QingKe HuangYou"', '河北山西东南江苏安徽浙湖广福建四川贵州云陕甘肃绥远察哈尔热渤黄海太行秦岭大别武夷巴雪峰罗霄吕梁台湾越'), document.fonts.load('700 14px "Noto Sans SC"', '军师旅暂新骑城市上海南京武汉')]) : Promise.resolve();
  warm.then(() => { globalThis.fontsOk = true; redraw(); }, () => { });
  window.claude?.hot?.snapshot?.(() => ({ s: lastSave }));
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
  globalThis.GAME = { get S() { return S; }, V }; // 便于调试
}
