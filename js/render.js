/* 地图绘制：底图预渲染一次，控制区、城市、部队与特效逐帧叠加。 */
(function (root) {
  'use strict';
  const G = root.GEO, E = root.ENG, U = 1.2, PAD = 90, { nb, cities } = G;
  const X = i => G.cx(i) * U, Y = i => G.cy(i) * U, HR = G.R * U;
  const WW = (G.W - 0.5) * G.D * U, WH = (G.H - 1) * G.ROW * U;
  const C = { sea: '#7d9ea3', sea2: '#6b8e95', plain: '#dcd8ae', paddy: '#c2d0a4', hill: '#cfc08d', mount: '#b59d6e', desert: '#e6d9ae', flood: '#b8a06a', lake: '#7d9ea3', out: '#a9a28c', ink: '#1a1612', river: '#4d7f8c', cn: '#1d3f73', cn2: '#2f6470', jp: '#8a5a1c', red: '#c3201c', white: '#fbfaf6', gold: '#ffcf3a', src: '#7a4300', line: '#ff8a1f' };
  const DISP = '"ZCOOL QingKe HuangYou","Noto Sans SC","Microsoft YaHei",sans-serif', BODY = '"Noto Sans SC","Microsoft YaHei",sans-serif';
  const hash = (i, k) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const corner = (i, k, f = 1) => { const a = Math.PI / 180 * (60 * k - 30); return [X(i) + HR * f * Math.cos(a), Y(i) + HR * f * Math.sin(a)]; };
  function hexPath(p, i, f) { for (let k = 0; k < 6; k++) { const q = corner(i, k, f); k ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]); } p.closePath(); return p; }
  const ll = q => { const [x, y] = G.proj(q[0], q[1]); return [x * U, y * U]; };
  function smooth(p, pts) { // 沿格边的折线，取中点平滑
    p.moveTo(pts[0][0] * U, pts[0][1] * U);
    for (let i = 1; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; p.quadraticCurveTo(a[0] * U, a[1] * U, (a[0] + b[0]) / 2 * U, (a[1] + b[1]) / 2 * U); }
    const z = pts[pts.length - 1]; p.lineTo(z[0] * U, z[1] * U); return p;
  }

  /* ---------- 底图 ---------- */
  const bases = {};
  const PROV = [['河 北', 115.6, 37.75], ['山 西', 112.0, 38.95], ['山 东', 117.9, 36.45], ['河 南', 113.4, 33.55], ['江 苏', 119.6, 33.2], ['安 徽', 116.7, 32.35], ['浙 江', 120.0, 28.65], ['江 西', 115.5, 27.75], ['湖 北', 112.4, 31.2], ['湖 南', 111.9, 27.8], ['广 东', 113.9, 23.6], ['广 西', 108.6, 23.6], ['福 建', 118.1, 25.95], ['四 川', 105.4, 30.1], ['贵 州', 107.3, 27.15], ['云 南', 103.35, 24.35], ['陕 西', 108.9, 35.5], ['甘 肃', 105.0, 35.3], ['绥 远', 110.0, 41.1], ['察哈尔', 115.6, 41.25], ['热 河', 118.6, 41.2]];
  const SEAS = [['渤 海', 119.4, 38.6, 30], ['黄 海', 121.5, 35.2, 38], ['东 海', 121.9, 27.2, 38], ['南 海', 115.6, 21.9, 36]];
  const HILLS = [['太行山', 113.65, 36.95, -80], ['秦 岭', 108.6, 33.75, 0], ['大别山', 115.6, 31.35, 28], ['武夷山', 117.35, 27.2, -52], ['南 岭', 112.6, 25.2, 0], ['大巴山', 108.2, 32.15, 8], ['雪峰山', 110.5, 27.75, -70], ['罗霄山', 113.95, 26.7, -84], ['吕梁山', 111.1, 37.75, -80]];
  function peak(c, x, y, s, tall, tint) {
    c.beginPath(); c.moveTo(x - s, y); c.quadraticCurveTo(x - s * 0.35, y - s * tall * 0.45, x - s * 0.08, y - s * tall); c.quadraticCurveTo(x + s * 0.3, y - s * tall * 0.55, x + s, y); c.closePath(); c.fillStyle = tint; c.fill();
    c.beginPath(); c.moveTo(x - s * 0.08, y - s * tall); c.quadraticCurveTo(x + s * 0.3, y - s * tall * 0.55, x + s, y); c.lineTo(x + s * 0.12, y); c.quadraticCurveTo(x + s * 0.1, y - s * tall * 0.5, x - s * 0.08, y - s * tall); c.fillStyle = 'rgba(74,52,28,.55)'; c.fill();
    c.strokeStyle = 'rgba(48,34,20,.8)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - s, y); c.quadraticCurveTo(x - s * 0.35, y - s * tall * 0.45, x - s * 0.08, y - s * tall); c.quadraticCurveTo(x + s * 0.3, y - s * tall * 0.55, x + s, y); c.stroke();
    c.strokeStyle = 'rgba(48,34,20,.45)'; c.beginPath(); for (const k of [0.3, 0.55]) { c.moveTo(x - s * k, y - s * tall * (0.86 - k)); c.lineTo(x - s * k - s * 0.12, y - 1); } c.stroke();
  }
  function base(S) {
    const m = E.map(S), key = JSON.stringify(S.flags) + (root.fontsOk ? 1 : 0);
    if (bases[key]) return bases[key];
    for (const k of Object.keys(bases)) delete bases[k];
    const q = Math.min(1.5, Math.sqrt(1.3e7 / ((WW + 2 * PAD) * (WH + 2 * PAD)))) * (matchMedia('(max-width:820px)').matches ? 0.75 : 1);
    const cv = document.createElement('canvas'); cv.width = (WW + 2 * PAD) * q; cv.height = (WH + 2 * PAD) * q; cv.q = q;
    const c = cv.getContext('2d'); c.scale(q, q); c.translate(PAD, PAD); c.lineJoin = c.lineCap = 'round';
    c.fillStyle = C.sea; c.fillRect(-PAD, -PAD, WW + 2 * PAD, WH + 2 * PAD);
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 1.4; // 版画式水纹
    for (let y = -PAD, r = 0; y < WH + PAD; y += 11, r++) for (let x = 850 + hash(r, 1) * 60; x < WW + PAD; x += 46 + hash(r, x | 0) * 50) { const w = 12 + hash(r, x + 9 | 0) * 22; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 4, x + w, y); c.stroke(); }
    const shape = p => { const z = new Path2D(); p.forEach((v, i) => { const a = ll(v); i ? z.lineTo(a[0], a[1]) : z.moveTo(a[0], a[1]); }); z.closePath(); return z; };
    const coast = shape(G.COAST), tw = shape(G.TAIWAN);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 9; c.stroke(coast); c.stroke(tw);
    const land = new Path2D(coast); for (let i = 0; i < G.N; i++) if (m.coast[i]) hexPath(land, i, 1);
    c.fillStyle = C.plain; c.fill(coast); c.fillStyle = C.out; c.fill(tw);
    c.save(); c.clip(land, 'nonzero');
    for (let i = 0; i < G.N; i++) {
      const t = m.terr[i]; if (t === 'sea') continue;
      const p = hexPath(new Path2D(), i, 1.02); c.fillStyle = C[t]; c.fill(p);
      c.fillStyle = hash(i, 3) > 0.5 ? `rgba(255,255,255,${hash(i, 4) * 0.09})` : `rgba(60,40,10,${hash(i, 4) * 0.07})`; c.fill(p);
    }
    // 边缘的格外陆地延展，避免出现硬边
    c.restore();
    c.strokeStyle = 'rgba(40,30,18,.75)'; c.lineWidth = 2; c.stroke(coast); c.stroke(tw);
    // 格线
    const grid = new Path2D(); for (let i = 0; i < G.N; i++) if (!E.TERR[m.terr[i]].no) hexPath(grid, i, 1);
    c.strokeStyle = 'rgba(50,38,20,.17)'; c.lineWidth = 1; c.stroke(grid);
    // 省名
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(70,48,24,.26)'; c.font = `46px ${DISP}`;
    for (const [n, lo, la] of PROV) { const p = ll([lo, la]); c.fillText(n, p[0], p[1]); }
    // 地貌
    for (let i = 0; i < G.N; i++) {
      const t = m.terr[i], x = X(i), y = Y(i), h = k => hash(i, k);
      if (t === 'mount') { peak(c, x - 12 + h(1) * 6, y + 2 + h(2) * 5, 13 + h(3) * 4, 1.15, '#cdb584'); peak(c, x + 11 + h(4) * 5, y + 13 + h(5) * 5, 14 + h(6) * 4, 1.05, '#c3a973'); if (h(7) > 0.45) peak(c, x + 6 + h(8) * 8, y - 8, 10 + h(9) * 3, 1.1, '#d2bb8c'); }
      else if (t === 'hill') { c.strokeStyle = 'rgba(70,50,25,.5)'; c.lineWidth = 1.2; for (let k = 0; k < 2 + (h(1) > 0.6); k++) { const a = x - 16 + h(k + 2) * 30, b = y - 14 + h(k + 6) * 30, w = 8 + h(k + 9) * 5; c.beginPath(); c.arc(a, b, w, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); c.beginPath(); c.moveTo(a + w * 0.45, b - w * 0.75); c.lineTo(a + w * 0.35, b - w * 0.4); c.moveTo(a + w * 0.7, b - w * 0.55); c.lineTo(a + w * 0.55, b - w * 0.25); c.stroke(); } }
      else if (t === 'paddy') { c.strokeStyle = 'rgba(48,92,78,.45)'; c.lineWidth = 1.3; for (let k = 0; k < 4; k++) { const a = x - 18 + h(k) * 32, b = y - 16 + h(k + 5) * 32; c.beginPath(); c.moveTo(a - 5, b); c.lineTo(a + 5, b); c.moveTo(a - 2, b); c.lineTo(a - 3, b - 4); c.moveTo(a + 1, b); c.lineTo(a + 1, b - 5); c.moveTo(a + 3, b); c.lineTo(a + 5, b - 4); c.stroke(); } }
      else if (t === 'desert') { c.fillStyle = 'rgba(110,80,40,.35)'; for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(x - 22 + h(k) * 44, y - 20 + h(k + 8) * 40, 1.1, 0, 7); c.fill(); } }
      else if (t === 'flood') { c.strokeStyle = 'rgba(94,66,22,.55)'; c.lineWidth = 1.6; for (let k = 0; k < 5; k++) { const a = x - 22 + h(k) * 26, b = y - 18 + k * 9; c.beginPath(); c.moveTo(a, b); c.quadraticCurveTo(a + 7, b - 5, a + 14, b); c.quadraticCurveTo(a + 20, b + 4, a + 26, b); c.stroke(); } }
      else if (t === 'lake') { const p = new Path2D(); for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2, r = HR * (0.8 + 0.16 * Math.sin(a * 3 + i)); k ? p.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)) : p.moveTo(x + r, y); } c.fillStyle = C.plain; c.fill(hexPath(new Path2D(), i, 1.02)); c.fillStyle = C.lake; c.fill(p); c.strokeStyle = 'rgba(40,60,66,.7)'; c.lineWidth = 1.6; c.stroke(p); }
    }
    // 河流
    for (const rv of m.rivers) {
      const p = smooth(new Path2D(), rv.path);
      if (rv.k === 0) { c.setLineDash([3, 7]); c.strokeStyle = 'rgba(90,70,30,.6)'; c.lineWidth = 3; c.stroke(p); c.setLineDash([]); continue; }
      const w = rv.k === 2 ? 8 : 4; c.strokeStyle = 'rgba(30,52,60,.6)'; c.lineWidth = w + 2.2; c.stroke(p); c.strokeStyle = rv.id === 'hh' ? '#a08a4e' : C.river; c.lineWidth = w; c.stroke(p);
      if (rv.k === 2) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.4; c.stroke(p); }
    }
    c.font = `600 17px ${BODY}`;
    for (const rv of m.rivers) if (rv.path.length > 7) for (const f of rv.k === 2 ? [0.18, 0.45, 0.7, 0.88] : [0.42]) {
      const k = Math.floor(rv.path.length * f), a = rv.path[Math.max(0, k - 2)], b = rv.path[Math.min(rv.path.length - 1, k + 2)]; let an = Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(an) > Math.PI / 2) an += Math.PI;
      c.save(); c.translate((a[0] + b[0]) / 2 * U, (a[1] + b[1]) / 2 * U); c.rotate(an); c.fillStyle = '#17454f'; c.strokeStyle = 'rgba(236,230,200,.8)'; c.lineWidth = 3.5; c.font = `600 ${rv.k === 2 ? 17 : 13}px ${BODY}`; c.strokeText(rv.n, 0, rv.k === 2 ? -13 : -10); c.fillText(rv.n, 0, rv.k === 2 ? -13 : -10); c.restore();
    }
    // 公路与铁路
    const way = l => { const p = new Path2D(); l.forEach((h, i) => { if (i === 0) p.moveTo(X(h), Y(h)); else p.lineTo(X(h), Y(h)); }); return p; };
    c.strokeStyle = 'rgba(110,62,28,.55)'; c.lineWidth = 1.8; c.setLineDash([5, 4]); for (const l of m.roadLines) c.stroke(way(l)); c.setLineDash([]);
    for (const l of m.railLines) { const p = way(l); c.strokeStyle = '#2a211a'; c.lineWidth = 4.6; c.stroke(p); c.strokeStyle = '#f2ecd6'; c.lineWidth = 2.4; c.lineCap = 'butt'; c.setLineDash([9, 9]); c.stroke(p); c.setLineDash([]); c.lineCap = 'round'; }
    // 山名海名
    for (const [n, lo, la, r] of HILLS) { const p = ll([lo, la]); c.save(); c.translate(p[0], p[1]); c.rotate(r * Math.PI / 180); c.font = `22px ${DISP}`; c.strokeStyle = 'rgba(226,208,160,.85)'; c.lineWidth = 4; c.fillStyle = '#4a3216'; c.strokeText(n, 0, 0); c.fillText(n, 0, 0); c.restore(); }
    c.fillStyle = 'rgba(255,255,255,.6)'; for (const [n, lo, la, z] of SEAS) { const p = ll([lo, la]); c.font = `${z}px ${DISP}`; c.fillText(n, p[0], p[1]); }
    { const p = ll([120.95, 23.8]); c.font = `20px ${DISP}`; c.fillStyle = 'rgba(40,34,24,.7)'; c.fillText('台湾', p[0], p[1]); const v = ll([105.2, 22.0]); c.fillText('越 南', v[0], v[1]); }
    return bases[key] = cv;
  }

  /* ---------- 兵牌 ---------- */
  const P2 = s => new Path2D(s);
  const ICON = { // 24×24 剪影
    elite: P2('M4 11Q4 3 12 3Q20 3 20 11L22 13H2ZM8 13.6h8v1.6q0 3-4 3t-4-3ZM2 24q1-6 10-6t10 6Z'),
    inf: P2('M6 7Q12 3 18 7V11H6ZM5 11.6h14l1 1.6H4ZM8 13.8h8v1.4q0 3-4 3t-4-3ZM2 24q1-6 10-6t10 6Z'),
    weak: P2('M1 12.5L12 3L23 12.5Q12 9.6 1 12.5ZM8 13h8v2.2q0 3-4 3t-4-3ZM2 24q1-6 10-6t10 6Z'),
    gue: P2('M6 8Q12 3.5 18 8L17.4 11H6.6ZM5.4 11.6h13.2l.8 1.5H4.6ZM8 13.8h8v1.4q0 3-4 3t-4-3ZM2 24q1-6 10-6t10 6ZM21 1l2 1.2-3.6 13-2-.8ZM16.6 14.6l4.4 1.6-.4 1-4.4-1.6Z'),
    cav: P2('M7 24Q7 17 11 13L6 15L4 12L9 6L10 2L13 5Q20 7 20 16Q20 21 18 24Z'),
    mech: P2('M2 15h20l1.5 3-2.5 4H3L.5 18ZM6 14l1.5-5h7l1.5 5ZM15 10.4l9-1v1.6l-8.6 1Z'),
    jp: P2('M6 7Q12 3.5 18 7V10.6H6ZM5 11h14v1.4H5ZM5 12.6h2.6V19H5.6ZM16.4 12.6H19L18.4 19H16.4ZM8.2 13h7.6v2.2q0 3-3.8 3t-3.8-3ZM2 24q1-5.6 10-5.6T22 24Z')
  };
  ICON.jtank = ICON.mech;
  const icon = u => ICON[u.type] || ICON.jp;
  function short(u) {
    const n = u.n; let r;
    if ((r = n.match(/八路军(\d+)师/))) return r[1] + '师';
    if ((r = n.match(/^暂编第(\d+)军/))) return '暂' + r[1]; if ((r = n.match(/^新编第(\d+)军/))) return '新' + r[1];
    if ((r = n.match(/骑兵第(\d+)/))) return '骑' + r[1]; if ((r = n.match(/^第(\d+)军/))) return r[1] + '军'; if ((r = n.match(/^第(\d+)师团/))) return r[1] + '师'; if ((r = n.match(/混成第(\d+)/))) return r[1] + '旅';
    if (n.includes('战车')) return '战车'; if (n.includes('集团军一部')) return '29集'; return n.replace(/守备队|兵团|支队|军区|留守部队|保安部队|行营部队|绥靖部队|民团/, '').slice(0, 3);
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  const CW = 40, CH = 38;
  function counter(c, u, x, y, o) {
    const jp = u.side === 'JP', elite = u.type === 'elite', dim = !jp && o.phase && (u.acted || u.busy || (u.mp <= 0 && u.moved)), col = jp ? C.jp : u.type === 'gue' ? C.cn2 : C.cn;
    c.save(); c.translate(x - CW / 2, y - CH / 2);
    c.fillStyle = 'rgba(20,14,8,.45)'; rr(c, 2, 2.5, CW, CH, 4); c.fill();
    c.fillStyle = col; rr(c, 0, 0, CW, CH, 4); c.fill();
    c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(2, 2, CW - 4, 16);
    c.strokeStyle = o.sel ? '#fff' : jp ? '#3b2408' : '#0c1c36'; c.lineWidth = o.sel ? 2.6 : 1.3; rr(c, 0, 0, CW, CH, 4); c.stroke();
    if (o.sel) { c.strokeStyle = C.red; c.lineWidth = 2; rr(c, -2.6, -2.6, CW + 5.2, CH + 5.2, 6); c.stroke(); }
    if (o.lod) { c.save(); c.translate(3, 2); c.scale(0.72, 0.72); c.fillStyle = elite ? C.gold : C.white; c.fill(icon(u)); c.restore(); }
    c.fillStyle = C.white; c.textAlign = 'right'; c.textBaseline = 'middle'; c.font = `700 ${o.lod ? 12.5 : 17}px ${BODY}`;
    if (o.lod) { c.fillText(Math.round(u.str), CW - 3, 11); c.textAlign = 'center'; c.font = `700 13.5px ${BODY}`; c.fillText(short(u), CW / 2, 25.5); }
    else { c.textAlign = 'center'; c.fillText(short(u).replace(/[军师]$/, ''), CW / 2, 17); }
    c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(3, 32.5, CW - 6, 3.2); c.fillStyle = u.org > 60 ? '#e9e2c4' : u.org > 30 ? '#f0b93a' : '#f0523c'; c.fillRect(3, 32.5, (CW - 6) * u.org / 100, 3.2);
    if (o.lod) {
      if (u.dig > 0) { c.strokeStyle = C.white; c.lineWidth = 1.5; c.beginPath(); for (let k = 0; k < u.dig; k++) { c.moveTo(4 + k * 5, 21); c.lineTo(6.2 + k * 5, 18.6); c.lineTo(8.4 + k * 5, 21); } c.stroke(); }
      if (u.sup < 30) { c.fillStyle = '#f0523c'; c.beginPath(); c.arc(CW - 1, 1, 5.5, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = `700 8px ${BODY}`; c.textAlign = 'center'; c.fillText('粮', CW - 1, 1.4); }
    }
    if (dim) { c.fillStyle = 'rgba(28,24,20,.5)'; rr(c, 0, 0, CW, CH, 4); c.fill(); }
    if (elite) { c.strokeStyle = C.gold; c.globalAlpha = dim ? 0.7 : 1; c.lineWidth = o.lod ? 2.4 : 4; rr(c, 1.7, 1.7, CW - 3.4, CH - 3.4, 3); c.stroke(); c.globalAlpha = 1; } // 精锐军：金框金徽，行动后仍可辨认
    if (u.busy) { c.fillStyle = '#fff'; c.font = `700 12px ${BODY}`; c.textAlign = 'center'; c.fillText('整训', CW / 2, 11); }
    c.restore();
  }

  /* ---------- 逐帧 ---------- */
  let hatch, cache = {};
  function overlays(S) {
    if (cache.ver === S.ver && cache.S === S) return cache;
    const m = E.map(S), jp = new Path2D(), fr = new Path2D();
    for (let i = 0; i < G.N; i++) {
      if (E.TERR[m.terr[i]].no) continue;
      if (S.own[i] === 1) hexPath(jp, i, 1);
      for (const d of [0, 4, 5]) { const j = nb(i, d); if (j < 0 || E.TERR[m.terr[j]].no || S.own[i] === S.own[j]) continue; const [a, b] = G.EDGE[d], p = corner(i, a), q = corner(i, b); fr.moveTo(p[0], p[1]); fr.lineTo(q[0], q[1]); }
    }
    return cache = { ver: S.ver, S, jp, fr };
  }
  function draw(cv, V) { // V: {S, cam, sel, many, reach, rail, plan, box, atk, sup, hover, anim, fx, phase, tgt}
    const S = V.S, dpr = cv.dpr, w = cv.width / dpr, h = cv.height / dpr, z = V.cam.z, c = cv.getContext('2d'), m = E.map(S), now = performance.now();
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = C.sea; c.fillRect(0, 0, w, h);
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - V.cam.x * z), dpr * (h / 2 - V.cam.y * z)); c.lineJoin = c.lineCap = 'round';
    const b = base(S); c.imageSmoothingQuality = 'high'; c.drawImage(b, -PAD, -PAD, WW + 2 * PAD, WH + 2 * PAD);
    const L = V.cam.x - w / 2 / z - 60, Rr = V.cam.x + w / 2 / z + 60, Tp = V.cam.y - h / 2 / z - 60, B = V.cam.y + h / 2 / z + 60, vis = i => { const x = X(i), y = Y(i); return x > L && x < Rr && y > Tp && y < B; };
    if (!hatch) { const p = document.createElement('canvas'); p.width = p.height = 10; const q = p.getContext('2d'); q.strokeStyle = 'rgba(122,28,18,.38)'; q.lineWidth = 2; q.beginPath(); q.moveTo(-2, 12); q.lineTo(12, -2); q.moveTo(-7, 7); q.lineTo(7, -7); q.moveTo(3, 17); q.lineTo(17, 3); q.stroke(); hatch = c.createPattern(p, 'repeat'); }
    const st = V.stage, o = st && cache && cache.S === S ? cache : overlays(S), lw = Math.max(1, 0.8 / z); // 演示会战时暂留战前态势
    let seen = E.view(S).at;
    if (st) { const ids = new Set(st.units.map(u => u.id)), q = new Map(); for (const [i, us] of seen) { const l = us.filter(u => !ids.has(u.id)); if (l.length) q.set(i, l); } for (const u of st.units) { if (!q.has(u.hex)) q.set(u.hex, []); q.get(u.hex).push(u); } seen = q; }
    const cntAt = i => (seen.get(i) || []).length;
    if (V.sup) {
      const d = E.supplies(S, 'CN'), g = [new Path2D(), new Path2D(), new Path2D()];
      for (let i = 0; i < G.N; i++) if (!E.TERR[m.terr[i]].no && (S.own[i] === 0 || E.at(S, i).some(u => u.side === 'CN')) && vis(i)) hexPath(g[E.supLevel(d[i])], i, 0.94);
      ['rgba(196,34,28,.5)', 'rgba(236,178,40,.5)', 'rgba(36,112,84,.42)'].forEach((f, k) => { c.fillStyle = f; c.fill(g[k]); });
    }
    c.fillStyle = 'rgba(128,40,24,.13)'; c.fill(o.jp); c.fillStyle = hatch; c.fill(o.jp);
    c.strokeStyle = C.white; c.lineWidth = 6.5; c.stroke(o.fr); c.strokeStyle = C.red; c.lineWidth = 3.4; c.stroke(o.fr);
    for (const k of Object.keys(S.broken)) { const i = +k; if (!vis(i)) continue; c.strokeStyle = C.white; c.lineWidth = 6; const x = X(i) + 17, y = Y(i) + 17; for (const s of [6, 3]) { c.lineWidth = s; c.strokeStyle = s === 6 ? C.white : C.red; c.beginPath(); c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); c.stroke(); } }
    if (V.reach) for (const part of [true, false]) { // 编组时，只有部分军够得着的格画得淡些
      const p = new Path2D(); for (const [i, e] of V.reach) if (e.end && i !== V.selHex && !!e.part === part) hexPath(p, i, 0.93); c.fillStyle = `rgba(255,255,255,${part ? 0.2 : 0.42})`; c.fill(p); c.strokeStyle = part ? 'rgba(29,63,115,.5)' : '#1d3f73'; c.lineWidth = part ? 1.4 : 2; c.stroke(p);
    }
    if (V.rail && V.rail.size) { const p = new Path2D(); for (const i of V.rail) hexPath(p, i, 0.7); c.fillStyle = 'rgba(29,63,115,.4)'; c.fill(p); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(p); }
    if (V.targets) for (const i of V.targets) { const p = hexPath(new Path2D(), i, 0.95); c.strokeStyle = C.white; c.lineWidth = 6; c.stroke(p); c.strokeStyle = C.red; c.lineWidth = 3.4; c.stroke(p); }
    if (V.hover >= 0 && !E.TERR[m.terr[V.hover]].no) { c.strokeStyle = 'rgba(20,16,12,.8)'; c.lineWidth = 2; c.stroke(hexPath(new Path2D(), V.hover, 0.98)); }
    if (V.atk) { const p = hexPath(new Path2D(), V.atk.h, 1); c.fillStyle = 'rgba(195,32,28,.35)'; c.fill(p); for (const f of new Set(V.atk.ids.map(id => E.unit(S, id)?.hex).filter(x => x >= 0))) arrow(c, f, V.atk.h, C.cn, 1); }
    if (st) { c.fillStyle = st.side === 'JP' ? 'rgba(195,32,28,.42)' : 'rgba(29,63,115,.38)'; c.fill(hexPath(new Path2D(), st.h, 1)); }
    if (V.route?.length > 1 && !st) { // 所看日军的补给线，由源头通到该部
      const p = new Path2D(); V.route.forEach((i, k) => k ? p.lineTo(X(i), Y(i)) : p.moveTo(X(i), Y(i)));
      c.strokeStyle = C.ink; c.lineWidth = 11 * lw; c.stroke(p); c.strokeStyle = C.line; c.lineWidth = 7.5 * lw; c.stroke(p); // 粗实线，与黑白相间的铁路区分
    }
    // 城市
    const keys = E.scen(S).keys, big = z > 0.62;
    for (const t of cities) {
      if (!vis(t.hex)) continue;
      const x = X(t.hex), y = Y(t.hex), occ = cntAt(t.hex), jp = S.own[t.hex] === 1, s = 5 + t.size * 2.6;
      if (m.fort[t.hex] || t.fort) wall(c, x, y + 23);
      if (!occ || !big) { c.fillStyle = C.white; c.strokeStyle = C.ink; c.lineWidth = 2; c.beginPath(); if (t.size > 1) c.rect(x - s, y - s, s * 2, s * 2); else c.arc(x, y, s, 0, 7); c.fill(); c.stroke(); c.fillStyle = jp ? C.jp : C.cn; c.beginPath(); if (t.size > 1) c.rect(x - s + 4, y - s + 4, s * 2 - 8, s * 2 - 8); else c.arc(x, y, s - 3.4, 0, 7); c.fill(); }
    }
    for (const p of G.PASSES) if (vis(p.hex)) { wall(c, X(p.hex), Y(p.hex) + (E.at(S, p.hex).length ? 23 : 6)); if (z > 0.55) label(c, p.n, X(p.hex), Y(p.hex) + (E.at(S, p.hex).length ? -27 : 22), 12.5, C.ink); }
    // 日军上一轮进攻的留痕：目标格虚线框，箭头指来路
    for (const t of V.trace || []) {
      if (!vis(t.h)) continue; const p = hexPath(new Path2D(), t.h, 0.95);
      c.strokeStyle = C.white; c.lineWidth = 6 * lw; c.stroke(p); c.strokeStyle = C.red; c.lineWidth = 3 * lw; c.setLineDash([9 * lw, 6 * lw]); c.stroke(p); c.setLineDash([]);
      for (const f of t.f) arrow(c, f, t.h, C.red, 1, 1.15 * lw, 0.04);
    }
    if (st) { const p = hexPath(new Path2D(), st.h, 0.99 + 0.05 * Math.sin((now - st.t0) / 120)); c.strokeStyle = C.white; c.lineWidth = 9 * lw; c.stroke(p); c.strokeStyle = st.side === 'JP' ? C.red : C.cn; c.lineWidth = 5 * lw; c.stroke(p); }
    // 部队
    const an = new Map((V.anim || []).map(a => [a.id, a])), on = new Set(V.many.length ? V.many : V.sel ? [V.sel] : []);
    for (const [i, us] of seen) {
      if (!vis(i)) continue;
      const list = us.filter(u => !an.has(u.id)); if (on.size) list.sort((a, b) => on.has(a.id) - on.has(b.id));
      list.forEach((u, k) => { const f = (k - (list.length - 1) / 2) * 6; counter(c, u, X(i) + f, Y(i) - f, { sel: on.has(u.id), lod: z > 0.6, phase: V.phase }); });
      if (list.length > 1) { c.fillStyle = C.ink; c.beginPath(); c.arc(X(i) - 24, Y(i) - 17, 8, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = `700 11px ${BODY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(list.length, X(i) - 24, Y(i) - 16.5); }
    }
    for (const t of cities) if (vis(t.hex)) { const k = keys[t.n], o2 = cntAt(t.hex); if (z < 0.42 && t.size < 2 && !k) continue; label(c, (k ? '★' : '') + t.n, X(t.hex), Y(t.hex) + (o2 && big ? 28 : 13 + t.size * 3.4), (t.size > 2 ? 17 : t.size > 1 ? 15 : 13) / Math.max(0.62, Math.min(1, z * 1.15)), S.own[t.hex] === 1 ? '#7a1c12' : C.ink); }
    if (z > 0.5) for (const t of V.trace || []) if (vis(t.h) && t.h !== st?.h) { // 破 / 守 圆标，放在离箭头最远的一角
      const near = p => Math.max(...t.f.map(f => { const dx = X(f) - X(t.h), dy = Y(f) - Y(t.h); return (dx * p[0] + dy * p[1]) / Math.hypot(dx, dy); }));
      const p = [[25, -19], [25, 13], [-25, 13]].sort((a, b) => near(a) - near(b))[0]; badge(c, t.win ? '破' : '守', X(t.h) + p[0], Y(t.h) + p[1], t.win ? C.red : C.cn);
    }
    if (V.feed && !st && z > 0.4) { // 日军上回合补兵与本回合新到：兵牌上沿的标签；补兵的来源地标“源”
      const g = Math.max(1, 0.7 / z);
      for (const [i, q] of V.feed.at) if (vis(i)) pill(c, [q.n && '新到', q.q && '+' + q.q.toFixed(1)].filter(Boolean).join(' '), X(i), Y(i) - 25 - (cntAt(i) - 1) * 3, g, q.n ? C.red : C.src);
      for (const i of V.feed.src) if (vis(i)) badge(c, '源', X(i) - 27, Y(i) + 12, C.src, g);
    }
    if (V.route?.length && !st) { const i = V.route[V.route.length - 1]; if (!V.feed?.src.includes(i) || z <= 0.4) badge(c, '源', X(i) - 27, Y(i) + 12, C.src, lw); }
    if (V.plan) { // 编组行军预览：虚线指向各军落脚格，圆标为到达数
      const to = new Map(), p = new Path2D(); for (const q of V.plan) { to.set(q.to, (to.get(q.to) || 0) + 1); p.moveTo(X(q.u.hex), Y(q.u.hex)); p.lineTo(X(q.to), Y(q.to)); }
      c.strokeStyle = C.white; c.lineWidth = 6 * lw; c.stroke(p); c.strokeStyle = C.cn; c.lineWidth = 3 * lw; c.setLineDash([9 * lw, 7 * lw]); c.stroke(p); c.setLineDash([]);
      for (const [i, n] of to) { const k = cntAt(i) ? 1 : 0; badge(c, n, X(i) + 25 * k, Y(i) + 13 * k, C.cn); }
    }
    if (V.box) { const [x0, y0, x1, y1] = V.box; c.fillStyle = 'rgba(29,63,115,.16)'; c.fillRect(x0, y0, x1 - x0, y1 - y0); c.strokeStyle = C.white; c.lineWidth = 4 / z; c.strokeRect(x0, y0, x1 - x0, y1 - y0); c.strokeStyle = C.cn; c.lineWidth = 2 / z; c.strokeRect(x0, y0, x1 - x0, y1 - y0); }
    // 行军动画
    let live = false;
    if (st) {
      live = true; for (const f of st.from) arrow(c, f, st.h, st.side === 'JP' ? C.red : C.cn, Math.min(1, (now - st.t0) / st.grow), 1.35 * lw);
    }
    for (const a of V.anim || []) {
      const u = E.unit(S, a.id); if (!u) continue; const t = Math.min(1, (now - a.t0) / a.dur), n = a.path.length - 1, f = t * n, k = Math.min(n - 1, Math.floor(f)), q = f - k; live = true;
      counter(c, u, X(a.path[k]) + (X(a.path[k + 1]) - X(a.path[k])) * q, Y(a.path[k]) + (Y(a.path[k + 1]) - Y(a.path[k])) * q, { lod: z > 0.6 });
    }
    for (const f of V.fx || []) {
      const t = (now - f.t0) / f.dur; if (t < 0) { live = true; continue; } if (t >= 1) continue; live = true;
      if (f.k === 'mark') { const p = hexPath(new Path2D(), f.h, 1.25 - 0.25 * Math.min(1, t * 4)); c.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1; c.strokeStyle = C.white; c.lineWidth = 9 * lw; c.stroke(p); c.strokeStyle = C.red; c.lineWidth = 5 * lw; c.stroke(p); c.globalAlpha = 1; }
      else if (f.k === 'arrow') { c.globalAlpha = t > 0.75 ? (1 - t) * 4 : 1; arrow(c, f.a, f.b, f.c, Math.min(1, t * 3)); c.globalAlpha = 1; }
      else if (f.k === 'boom') for (let k = 0; k < 7; k++) { const a = hash(f.h, k) * 6.28, r = 6 + hash(f.h, k + 9) * 20, tt = t * 1.6 - k * 0.09; if (tt < 0 || tt > 1) continue; const x = X(f.h) + Math.cos(a) * r, y = Y(f.h) + Math.sin(a) * r, s = 5 + tt * 15; c.globalAlpha = 1 - tt; burst(c, x, y, s, k); c.globalAlpha = 1; }
      else { c.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1; label(c, f.x, X(f.h), Y(f.h) - 34 - t * 16 + (f.dy || 0), 17, f.c, 5); c.globalAlpha = 1; }
    }
    return live;
  }
  function burst(c, x, y, s, k) { c.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? s * 0.45 : s * (0.8 + hash(k, i) * 0.4), a = i / 16 * 6.283; c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 1.6; c.stroke(); c.beginPath(); c.arc(x, y, s * 0.3, 0, 7); c.fillStyle = C.red; c.fill(); }
  function wall(c, x, y) { c.fillStyle = C.white; c.strokeStyle = C.ink; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 15, y + 5); c.lineTo(x - 15, y - 4); for (let k = 0; k < 5; k++) { const a = x - 15 + k * 6; c.lineTo(a, y - 4); c.lineTo(a + 3, y - 4); c.lineTo(a + 3, y - 1); c.lineTo(a + 6, y - 1); } c.lineTo(x + 15, y + 5); c.closePath(); c.fill(); c.stroke(); }
  function label(c, t, x, y, s, col, lw) { c.font = `700 ${s}px ${BODY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeStyle = 'rgba(250,247,232,.92)'; c.lineWidth = lw || 4; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }
  function badge(c, t, x, y, col, g = 1) { c.beginPath(); c.arc(x, y, 10 * g, 0, 7); c.fillStyle = col; c.fill(); c.strokeStyle = C.white; c.lineWidth = 1.8; c.stroke(); c.fillStyle = '#fff'; c.font = `700 ${12.5 * g}px ${BODY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y + 0.5); }
  function pill(c, t, x, y, g, col) { c.font = `700 ${11 * g}px ${BODY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(t).width + 9 * g, h = 14 * g; rr(c, x - w / 2, y - h / 2, w, h, 3 * g); c.fillStyle = col; c.fill(); c.strokeStyle = C.white; c.lineWidth = 1.4 * g; c.stroke(); c.fillStyle = '#fff'; c.fillText(t, x, y + 0.5); }
  function arrow(c, a, b, col, k, g = 1, s0 = 0.2) { // 箭尖止于目标兵牌边缘，不遮兵力数字
    const x0 = X(a), y0 = Y(a), dx = X(b) - x0, dy = Y(b) - y0, n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, s = s0 * n, e = s + (0.62 * n - s) * k, w = 6 * g; c.beginPath(); const P = (l, o) => [x0 + ux * l - uy * o, y0 + uy * l + ux * o]; [P(s, w * 0.6), P(e - 9 * g, w), P(e - 11 * g, w * 2.1), P(e + 5, 0), P(e - 11 * g, -w * 2.1), P(e - 9 * g, -w), P(s, -w * 0.6)].forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); c.fillStyle = col; c.strokeStyle = C.white; c.lineWidth = 2; c.stroke(); c.fill(); }

  /* ---------- 封面：木刻 ---------- */
  function poster(cv) {
    const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; cv.width = w * d; cv.height = h * d;
    const c = cv.getContext('2d'); c.scale(d, d); const R = k => hash(k, 77), s = Math.max(w / 2000, h / 480);
    c.fillStyle = '#b91d19'; c.fillRect(0, 0, w, h);
    const cut = (x, y, l, t, a, col) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -t, l, 0); c.quadraticCurveTo(0, t, -l, 0); c.fillStyle = col; c.fill(); c.restore(); };
    // 横向刀痕的烟云
    for (let i = 0, y = 6; y < h * 0.62; y += 7 * s, i++) for (let x = R(i) * 60; x < w; x += (50 + R(i * 31 + (x | 0)) * 120) * s) { const f = Math.sin(x / (170 * s) + y / (60 * s)) + Math.sin(x / (75 * s) - y / (38 * s)); if (f > 0.25) cut(x, y + Math.sin(x / (120 * s)) * 6 * s, (22 + R(x | 0) * 44) * s, (1.2 + f * 1.5) * s, 0.02, y > h * 0.36 ? '#f5efe4' : '#7f0f10'); else if (f < -0.9) cut(x, y, 34 * s, 1.8 * s, 0, '#7f0f10'); }
    const ridge = (A, y0, k, p) => x => y0 - A * (Math.sin(x / (230 * s) * k + p) * 0.55 + Math.sin(x / (97 * s) * k + p * 2.1) * 0.28 + Math.sin(x / (41 * s) * k + p * 3.3) * 0.1);
    const fill = (f, col) => { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 5) c.lineTo(x, f(x)); c.lineTo(w, h); c.closePath(); c.fillStyle = col; c.fill(); };
    const far = ridge(60 * s, h * 0.4, 1.1, 0.6); fill(far, '#5d0f0f'); for (let i = 0; i < 150; i++) { const x = R(i + 5) * w, y = far(x) + 8 + R(i + 900) * 90 * s; cut(x, y, 16 * s, 1.5 * s, far(x + 8) > far(x) ? 0.75 : -0.75, '#b91d19'); }
    const mid = ridge(70 * s, h * 0.55, 0.8, 2.4); fill(mid, '#14100e');
    for (let i = 0; i < 520; i++) { const x = R(i + 11) * w, t = R(i + 2100), y = mid(x) + (16 + t * 190) * s, sl = mid(x + 12) - mid(x - 12); cut(x, y, (12 + R(i + 77) * 20) * s, (1.1 + (1 - t) * 1.8) * s, sl > 0 ? 0.85 + R(i) * 0.25 : -0.85 - R(i) * 0.25, '#f5efe4'); }
    // 长城
    const wl = 15 * s; c.beginPath(); for (let x = 0; x <= w; x += 4) c.lineTo(x, mid(x) - wl); for (let x = w; x >= 0; x -= 4) c.lineTo(x, mid(x) + 5 * s); c.closePath(); c.fillStyle = '#f5efe4'; c.fill(); c.strokeStyle = '#14100e'; c.lineWidth = 2 * s; c.stroke();
    c.fillStyle = '#f5efe4'; for (let x = 0; x < w; x += 11 * s) { const y = mid(x); c.fillRect(x, y - wl - 6 * s, 6 * s, 7 * s); c.strokeRect(x, y - wl - 6 * s, 6 * s, 6 * s); }
    c.lineWidth = 1.1 * s; for (let x = 4; x < w; x += 15 * s) { c.beginPath(); c.moveTo(x, mid(x) - wl + 5 * s); c.lineTo(x + 9 * s, mid(x + 9 * s) - wl + 5 * s); c.moveTo(x + 6 * s, mid(x) - wl + 11 * s); c.lineTo(x + 15 * s, mid(x + 15 * s) - wl + 11 * s); c.stroke(); }
    for (let k = 0; k < 9; k++) { const x = (90 + k * 215) * s; if (x > w) break; const y = mid(x), tw = 40 * s, th = 48 * s; c.fillStyle = '#f5efe4'; c.lineWidth = 2.4 * s; c.beginPath(); c.moveTo(x - tw / 2, y + 8 * s); c.lineTo(x - tw / 2 + 3 * s, y - th); c.lineTo(x + tw / 2 - 3 * s, y - th); c.lineTo(x + tw / 2, y + 8 * s); c.closePath(); c.fill(); c.stroke(); for (let q = 0; q < 4; q++) { c.fillRect(x - tw / 2 + 2 * s + q * 10 * s, y - th - 8 * s, 6.5 * s, 9 * s); c.strokeRect(x - tw / 2 + 2 * s + q * 10 * s, y - th - 8 * s, 6.5 * s, 8 * s); } c.fillStyle = '#14100e'; c.beginPath(); c.moveTo(x + 4 * s, y + 7 * s); c.lineTo(x + 6 * s, y - th); c.lineTo(x + tw / 2 - 3 * s, y - th); c.lineTo(x + tw / 2, y + 7 * s); c.fill(); for (const q of [-11, -2]) c.fillRect(x + q * s, y - th * 0.62, 5 * s, 10 * s); }
    // 近景：雾带与行军队列
    const near = ridge(16 * s, h * 0.95, 0.7, 5.1); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 6) c.lineTo(x, near(x) - (66 + 10 * Math.sin(x / (90 * s))) * s); c.lineTo(w, h); c.closePath(); c.fillStyle = '#f5efe4'; c.fill();
    for (let i = 0; i < 130; i++) { const x = R(i + 400) * w; cut(x, near(x) - (22 + R(i + 60) * 38) * s, (20 + R(i) * 40) * s, 1.6 * s, 0, i % 3 ? '#c9bfae' : '#14100e'); }
    fill(near, '#14100e');
    const man = (x, k) => { const z = s * (1.0 + R(k + 3) * 0.08); c.save(); c.translate(x, near(x) + 3 * s); c.scale(z, z); c.fillStyle = c.strokeStyle = '#14100e'; c.lineCap = c.lineJoin = 'round'; const g = k % 2 ? 1 : -1;
      c.lineWidth = 6; c.beginPath(); c.moveTo(0, -26); c.lineTo(6 * g + 3, -14); c.lineTo(7 * g, 0); c.moveTo(0, -26); c.lineTo(-5 * g + 2, -14); c.lineTo(-11 * g, -1); c.stroke();
      c.beginPath(); c.moveTo(-6, -50); c.lineTo(7, -50); c.lineTo(8, -24); c.lineTo(-7, -24); c.fill(); c.beginPath(); c.arc(-9, -41, 7.5, 0, 7); c.fill(); c.lineWidth = 4.4; c.beginPath(); c.moveTo(5, -47); c.lineTo(12, -37); c.lineTo(7, -42); c.stroke(); c.beginPath(); c.arc(2, -56, 5, 0, 7); c.fill();
      const t = k % 4; c.beginPath(); if (t === 0) { c.moveTo(-12, -57); c.lineTo(2, -69); c.lineTo(16, -57); } else if (t === 1 || t === 2) { c.moveTo(-6, -57); c.quadraticCurveTo(-6, -66, 2, -66); c.quadraticCurveTo(10, -66, 11, -57); } else { c.moveTo(-4, -58); c.lineTo(-4, -64); c.lineTo(7, -64); c.lineTo(8, -59); c.lineTo(12, -58); } c.closePath(); c.fill();
      if (k % 5 === 3) { c.lineWidth = 2.4; c.beginPath(); c.moveTo(-3, -36); c.lineTo(-12, -62); c.stroke(); c.beginPath(); c.moveTo(-10, -61); c.lineTo(-15, -63); c.quadraticCurveTo(-24, -80, -20, -91); c.lineTo(-13, -84); c.closePath(); c.fill(); }
      else { c.lineWidth = 3; c.beginPath(); c.moveTo(10, -34); c.lineTo(-9, -72); c.stroke(); c.lineWidth = 1.7; c.beginPath(); c.moveTo(-9, -72); c.lineTo(-15, -85); c.stroke(); }
      c.restore(); };
    for (let k = 0, x = 22 * s; x < w + 20; k++, x += (43 + R(k + 40) * 14) * s) man(x, k);
    for (let i = 0; i < 70; i++) { const x = R(i + 700) * w, y = near(x) + (10 + R(i + 33) * 50) * s; cut(x, y, (10 + R(i) * 26) * s, 1.7 * s, 0.05, '#f5efe4'); }
  }
  root.RND = { U, X, Y, HR, WW, WH, C, draw, poster, short, icon, counter, CW, CH, hash };
})(globalThis);
