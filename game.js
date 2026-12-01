// ================================================================
//  WORD HIVE — PewPlay
//  @bg #2a1a08
//  @accent #f2a81d
//  @files art.js dict.js
//  Sette celle di cera d'api con una lettera ciascuna: componi parole
//  di almeno 4 lettere che usino sempre la lettera centrale. Una parola
//  che usa tutte e sette le lettere vale un bonus. Puzzle del giorno
//  uguale per tutti, oppure alveari casuali.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;
  const GAME_ID = 'word-hive';
  const D = window.DICT;
  const RANKS = [['Egg', 0], ['Larva', 0.03], ['Worker', 0.08], ['Forager', 0.15], ['Builder', 0.25], ['Guard', 0.4], ['Nurse', 0.5], ['Royal Jelly', 0.7], ['Queen Bee', 1]];

  let kind = 0, frozen = false;
  let G = null, geo = {}, cells = [], BTN = [];
  let masks = null;

  const maskOf = w => { let m = 0; for (const ch of w) m |= 1 << (ch.charCodeAt(0) - 97); return m; };
  const bits = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  function prepMasks() {
    if (masks) return;
    masks = [];
    for (const w of D.core) if (w.length >= 4 && !w.includes('s')) { const m = maskOf(w); if (bits(m) <= 7) masks.push([w, m]); }
  }
  function wordsFor(letters, center) {
    const M = maskOf(letters), cb = 1 << (center.charCodeAt(0) - 97);
    return masks.filter(([, m]) => (m & ~M) === 0 && (m & cb)).map(([w]) => w);
  }
  // generatore pseudo-casuale con seme (per il puzzle del giorno)
  function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function makePuzzle(rnd) {
    prepMasks();
    const pangrams = masks.filter(([, m]) => bits(m) === 7);
    const fam = new Set(D.common), nice = pangrams.filter(([w]) => fam.has(w));
    for (let k = 0; k < 200; k++) {
      const src = rnd() < 0.7 && nice.length ? nice : pangrams, [w, m] = src[Math.floor(rnd() * src.length)];
      const letters = [...new Set(w)].join('');
      const order = letters.split('').sort(() => rnd() - 0.5);
      for (const c of order) {
        if ('aeiou'.includes(c) && rnd() < 0.5) continue;
        const list = wordsFor(letters, c);
        if (list.length >= 18 && list.length <= 70) return { letters, center: c, words: list, seedWord: w };
      }
    }
    const [w] = pangrams[0]; const letters = [...new Set(w)].join(''); return { letters, center: letters[0], words: wordsFor(letters, letters[0]) };
  }
  function today() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function newGame() {
    const day = today(), rnd = kind === 0 ? seeded(day * 7919) : Math.random;
    const P = makePuzzle(rnd);
    const outer = P.letters.split('').filter(c => c !== P.center);
    const total = P.words.reduce((s, w) => s + points(w, P.letters), 0);
    G = { ...P, outer, total, found: [], typed: '', score: 0, msg: '', msgT: 0, shake: 0, pop: -1, popT: 0, day, rankIdx: 0, over: false };
    if (kind === 0) { const saved = store.get('daily', null); if (saved && saved.day === day && saved.letters === P.letters) { G.found = saved.found.filter(w => P.words.includes(w)); G.score = G.found.reduce((s, w) => s + points(w, P.letters), 0); G.rankIdx = rankOf(); } }
  }
  function prep() { newGame(); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
  function points(w, letters) { const pg = new Set(w).size === 7 && [...letters].every(c => w.includes(c)); return (w.length === 4 ? 1 : w.length) + (pg ? 7 : 0); }
  function isPangram(w) { return new Set(w).size === 7; }
  function rankOf() { const f = G.score / G.total; let r = 0; RANKS.forEach(([, t], i) => { if (f >= t) r = i; }); return r; }
  function say(t, c = '#fff', d = 1.2) { G.msg = t; G.msgT = d; G.msgCol = c; }

  function type(ch) { if (G.typed.length < 19) { G.typed += ch; sfx.tone(520, 0.03, 'triangle', 0.05); } }
  function submit() {
    const w = G.typed; if (!w) return;
    const bad = t => { say(t, '#ffd0b0'); G.shake = 0.35; sfx.tone(170, 0.15, 'sawtooth', 0.06); G.clearT = 0.5; };
    if (w.length < 4) return bad('Too short');
    if (!w.includes(G.center)) return bad(`Missing the centre letter`);
    if ([...w].some(c => !G.letters.includes(c))) return bad('Bad letters');
    if (G.found.includes(w)) return bad('Already found');
    if (!G.words.includes(w)) { if (D.has(w) && !w.includes('s')) return bad('Not in this hive’s list'); return bad('Not in the word list'); }
    const p = points(w, G.letters);
    G.found.push(w); G.score += p; G.typed = '';
    if (isPangram(w)) { say(`Hive word! +${p}`, '#ffe066', 1.8); sfx.win(); PP.burst(geo.cx, geo.cy, ['#ffd84a', '#f2a81d', '#fff3b0'], 40, 260, 4, 1, 300); }
    else { say(['Nice!', 'Good!', 'Sweet!', 'Buzzing!'][Math.min(3, w.length - 4)] + ` +${p}`, '#fff3c0'); sfx.tone(700, 0.08, 'triangle', 0.1); sfx.tone(1050, 0.1, 'triangle', 0.07); }
    const r = rankOf(); if (r > G.rankIdx) { G.rankIdx = r; say(`Rank: ${RANKS[r][0]}!`, '#ffe066', 2); }
    if (kind === 0) store.set('daily', { day: G.day, letters: G.letters, found: G.found });
    const bk = 'bestRank', best = store.get(bk, 0); if (G.rankIdx > best) store.set(bk, G.rankIdx);
    if (G.found.length === G.words.length) { store.set('queens', store.get('queens', 0) + 1); finish(true); }
  }
  function finish(all) {
    G.over = true;
    PP.game.overDelay = 600;
    const missed = G.words.filter(w => !G.found.includes(w)).sort((a, b) => b.length - a.length).slice(0, 6).map(w => w.toUpperCase()).join(', ');
    PP.result({ title: all ? 'Every word found!' : `Rank: ${RANKS[G.rankIdx][0]}`, score: G.score, label: `of ${G.total} points`, record: false,
      stats: [{ label: 'Words', value: `${G.found.length}/${G.words.length}` }, { label: 'Hive words', value: G.found.filter(isPangram).length }], text: missed ? `Some you missed: ${missed}` : '' });
  }

  function update(dt) {
    if (!G) return;
    G.msgT -= dt; G.shake = Math.max(0, G.shake - dt); G.popT = Math.max(0, G.popT - dt);
    if (G.clearT > 0) { G.clearT -= dt; if (G.clearT <= 0) G.typed = ''; }
  }

  // ── DISEGNO ─────────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, land = W > H * 1.1;
    const R = land ? Math.min(H * 0.1, W * 0.075) : Math.min(W * 0.13, H * 0.075);
    const cx = land ? W * 0.33 : W / 2, cy = land ? H * 0.47 : H * 0.47;
    geo = { W, H, land, R, cx, cy, list: land ? { x: W * 0.6, y: 96, w: W * 0.38, h: H - 116 } : { x: 12, y: 96, w: W - 24, h: H * 0.45 - R * 2.55 - 120 } };
  }
  function hexPath(ctx, x, y, r) { ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
  function comb(ctx) {
    const { W, H } = geo;
    A.drawSprite(ctx, 'combBg', 0, 0, W, H, (c, w, h) => {
      c.fillStyle = '#3a2408'; c.fillRect(0, 0, w, h);
      // favo di sfondo: celle esagonali con miele scuro
      const r = 26, dx = r * Math.sqrt(3), dy = r * 1.5, rr = A.rng(3);
      for (let y = -r, row = 0; y < h + r; y += dy, row++) for (let x = (row % 2) * dx / 2 - dx; x < w + dx; x += dx) {
        const fill = rr();
        const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
        if (fill < 0.55) { g.addColorStop(0, '#d8901a'); g.addColorStop(0.7, '#a8620c'); g.addColorStop(1, '#5a3006'); } else { g.addColorStop(0, '#5a3a14'); g.addColorStop(1, '#2a1804'); }
        c.fillStyle = g; hexPath(c, x, y, r - 2); c.fill();
        c.strokeStyle = 'rgba(255,210,120,.22)'; c.lineWidth = 2; hexPath(c, x, y, r - 1); c.stroke();
        if (fill < 0.55) { c.fillStyle = 'rgba(255,240,190,.35)'; c.beginPath(); c.ellipse(x - r * 0.3, y - r * 0.35, r * 0.25, r * 0.1, -0.5, 0, 7); c.fill(); }
      }
      const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7); v.addColorStop(0, 'rgba(20,10,0,.35)'); v.addColorStop(1, 'rgba(20,10,0,.85)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
    });
  }
  function cellSprite(center) {
    return (c, S) => {
      const r = S * 0.46, x = S / 2, y = S / 2;
      c.fillStyle = 'rgba(0,0,0,.45)'; hexPath(c, x + 2, y + 5, r); c.fill();
      const g = c.createLinearGradient(0, y - r, 0, y + r);
      if (center) { g.addColorStop(0, '#ffd34a'); g.addColorStop(0.6, '#f2a81d'); g.addColorStop(1, '#b86c08'); }
      else { g.addColorStop(0, '#fff4d2'); g.addColorStop(0.6, '#f1dca0'); g.addColorStop(1, '#c9a860'); }
      c.fillStyle = g; hexPath(c, x, y, r); c.fill();
      // cera: venature morbide e bordo in rilievo
      c.save(); hexPath(c, x, y, r); c.clip();
      const rr = A.rng(center ? 2 : 8); for (let k = 0; k < 40; k++) { c.fillStyle = `rgba(${center ? '255,240,180' : '255,255,255'},${0.05 + rr() * 0.06})`; c.beginPath(); c.ellipse(x + (rr() - 0.5) * S, y + (rr() - 0.5) * S, S * 0.1 * rr() + 2, S * 0.03 + 1, rr() * 3, 0, 7); c.fill(); }
      const hl = c.createRadialGradient(x - r * 0.35, y - r * 0.45, 0, x - r * 0.35, y - r * 0.45, r * 0.8); hl.addColorStop(0, 'rgba(255,255,255,.45)'); hl.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = hl; c.fillRect(0, 0, S, S);
      c.restore();
      c.strokeStyle = center ? '#8a4a04' : '#a88444'; c.lineWidth = S * 0.025; hexPath(c, x, y, r); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = S * 0.015; hexPath(c, x, y, r * 0.92); c.stroke();
    };
  }
  function drawCells(ctx) {
    const { R, cx, cy } = geo, S = Math.round(R * 2.1);
    cells = [{ ch: G.center, x: cx, y: cy, c: true }];
    G.outer.forEach((ch, i) => { const a = i * Math.PI / 3; cells.push({ ch, x: cx + Math.cos(a) * R * 1.9, y: cy + Math.sin(a) * R * 1.9, c: false }); });
    cells.forEach((cl, i) => {
      const pop = G.pop === i ? 1 - G.popT * 3 : 1, s = S * (G.pop === i && G.popT > 0 ? 0.92 : 1);
      ctx.drawImage(A.sprite(cl.c ? 'hexC' + S : 'hexO' + S, S, S, cellSprite(cl.c)), cl.x - s / 2, cl.y - s / 2, s, s);
      PP.text(cl.ch.toUpperCase(), cl.x, cl.y + 2, R * 0.72, cl.c ? '#3a1a00' : '#4a3010', 'center', 900);
      void pop;
    });
  }
  function rankBar(ctx) {
    const { W, land } = geo, x = land ? geo.list.x : 14, w = land ? geo.list.w : W - 120, y = 24;
    PP.text(RANKS[G.rankIdx][0], x, y, 16, '#ffd86a', 'left', 900);
    const bx = x + 120, bw = w - 180, f = clamp(G.score / G.total, 0, 1);
    if (bw > 60) {
      ctx.strokeStyle = 'rgba(255,220,140,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx + bw, y); ctx.stroke();
      RANKS.forEach(([, t], i) => { const px = bx + bw * Math.min(1, t / 0.7); ctx.fillStyle = i <= G.rankIdx ? '#f2a81d' : 'rgba(255,220,140,.35)'; ctx.beginPath(); ctx.arc(px, y, i === G.rankIdx ? 9 : 4, 0, 7); ctx.fill(); if (i === G.rankIdx) PP.text(`${G.score}`, px, y + 1, 10, '#3a1a00', 'center', 900); });
      void f;
    }
  }
  function foundPanel(ctx) {
    const L = geo.list; if (L.h < 50) return;
    ctx.fillStyle = 'rgba(255,240,200,.08)'; ctx.strokeStyle = 'rgba(255,220,140,.25)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, 14); ctx.fill(); ctx.stroke();
    PP.text(`You have found ${G.found.length} word${G.found.length === 1 ? '' : 's'}`, L.x + 14, L.y + 20, 13, 'rgba(255,240,210,.8)', 'left', 800);
    const list = G.found.slice().sort(), colW = 120, cols = Math.max(1, Math.floor((L.w - 20) / colW)), rows = Math.max(1, Math.floor((L.h - 44) / 21));
    list.slice(0, cols * rows).forEach((w, k) => { const c = Math.floor(k / rows), r = k % rows; PP.text(w.charAt(0).toUpperCase() + w.slice(1), L.x + 14 + c * colW, L.y + 46 + r * 21, 14, isPangram(w) ? '#ffd84a' : '#fff4dc', 'left', isPangram(w) ? 900 : 700); });
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout(); comb(ctx); rankBar(ctx); foundPanel(ctx); drawCells(ctx);
    // parola digitata
    const ty = geo.cy - geo.R * 3.1, sh = G.shake > 0 ? Math.sin(G.shake * 60) * 7 * G.shake : 0;
    if (G.typed) {
      ctx.font = `900 ${geo.R * 0.6}px ${PP.FONT}`; const tw = ctx.measureText(G.typed.toUpperCase()).width; let x = geo.cx - tw / 2 + sh;
      for (const ch of G.typed) { const U = ch.toUpperCase(), cw = ctx.measureText(U).width; PP.text(U, x + cw / 2, ty, geo.R * 0.6, ch === G.center ? '#ffc21a' : G.letters.includes(ch) ? '#fff4dc' : 'rgba(255,255,255,.35)', 'center', 900); x += cw; }
    } else if (G.msgT > 0) { ctx.globalAlpha = clamp(G.msgT * 2, 0, 1); PP.text(G.msg, geo.cx, ty, Math.min(24, geo.R * 0.4), G.msgCol, 'center', 900); ctx.globalAlpha = 1; }
    else { ctx.fillStyle = 'rgba(255,200,80,.5)'; ctx.fillRect(geo.cx - 1, ty - geo.R * 0.3, 2, geo.R * 0.6 * (Math.sin(PP.time * 6) > 0 ? 1 : 0)); }
    // pulsanti
    BTN = [];
    const bw = Math.min(110, (geo.land ? W * 0.6 : W) / 3 - 14), by = geo.cy + geo.R * 2.8, labels = [['Delete', 'del'], ['⟳', 'shuffle'], ['Enter', 'enter']];
    let bx = geo.cx - (bw * 3 + 24) / 2;
    for (const [l, a] of labels) { const r = A.button(ctx, bx, by, a === 'shuffle' ? bw : bw, 46, l, { primary: a === 'enter', color: '#f2a81d' }); BTN.push({ ...r, a }); bx += bw + 12; }
    { const L = geo.list, fx = geo.land ? L.x + L.w - 132 : geo.cx - 60, fy = geo.land ? L.y + L.h - 46 : by + 58; const r = A.button(ctx, fx, fy, 120, 34, 'Finish', { size: 13 }); BTN.push({ ...r, a: 'finish' }); }
    PP.drawFx();
    if (kind === 0) PP.text('Daily hive', geo.land ? 16 : W / 2, geo.land ? H - 16 : H - 14, 12, 'rgba(255,230,180,.55)', geo.land ? 'left' : 'center', 800);
  }

  // ── INPUT ───────────────────────────────────────
  function act(a) {
    if (a === 'del') G.typed = G.typed.slice(0, -1);
    else if (a === 'enter') submit();
    else if (a === 'finish') finish(false);
    else if (a === 'shuffle') { PP.shuffle(G.outer); sfx.noise(0.12, 0.05, 1400); }
  }
  function pointerDown(p) {
    if (!G || frozen || G.over) return;
    for (const b of BTN) if (A.hit(p, b)) return act(b.a);
    cells.forEach((c, i) => { if (Math.hypot(p.x - c.x, p.y - c.y) < geo.R * 0.92) { type(c.ch); G.pop = i; G.popT = 0.12; } });
  }
  function keyDown(code) {
    if (!G || frozen || G.over) return;
    if (/^Key[A-Z]$/.test(code)) type(code.slice(3).toLowerCase());
    else if (code === 'Backspace') act('del');
    else if (code === 'Enter') act('enter');
    else if (code === 'Space') act('shuffle');
  }

  function demo(n) {
    kind = 1; frozen = true; prepMasks();
    const rnd = seeded([0, 41, 77, 1203][n]); const P = makePuzzle(rnd);
    const outer = P.letters.split('').filter(c => c !== P.center), total = P.words.reduce((s, w) => s + points(w, P.letters), 0);
    G = { ...P, outer, total, found: [], typed: '', score: 0, msg: '', msgT: 0, shake: 0, pop: -1, popT: 0, day: 0, rankIdx: 0, over: false };
    const fam = new Set(D.common), easy = P.words.filter(w => fam.has(w) || w.length <= 5);
    G.found = easy.slice(0, [0, 9, 16, 5][n]);
    if (n === 2) { const pg = P.words.find(isPangram); if (pg && !G.found.includes(pg)) G.found.push(pg); G.msg = `Hive word! +${points(pg, P.letters)}`; G.msgT = 99; G.msgCol = '#ffe066'; }
    G.score = G.found.reduce((s, w) => s + points(w, P.letters), 0); G.rankIdx = rankOf();
    if (n === 1) { const w = P.words.find(w => !G.found.includes(w) && w.length >= 6) || P.words[0]; G.typed = w.slice(0, Math.max(3, w.length - 2)); }
    if (n === 3) { G.typed = ''; }
  }
  function icon(c, S) {
    c.fillStyle = '#3a2408'; c.fillRect(0, 0, S, S);
    const r = S * 0.2, sp = Math.round(r * 2.1);
    const pos = [[0, 0, true, 'h']].concat([0, 1, 2, 3, 4, 5].map(i => { const a = i * Math.PI / 3; return [Math.cos(a) * r * 1.8, Math.sin(a) * r * 1.8, false, 'iveword'[i]]; }));
    for (const [x, y, ce, ch] of pos) { c.drawImage(A.sprite((ce ? 'hexC' : 'hexO') + sp, sp, sp, cellSprite(ce)), S / 2 + x - sp / 2, S / 2 + y - sp / 2, sp, sp); c.font = `900 ${r * 0.7}px ${PP.FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#3a1a00'; c.fillText(ch.toUpperCase(), S / 2 + x, S / 2 + y + 1); }
  }

  PP.run({
    id: GAME_ID,
    title: 'Word Hive',
    intro: 'Make words of four or more letters from the seven cells of the hive.\nEvery word must use the golden centre letter; use all seven for a bonus.',
    stats: () => [{ label: 'Best rank', value: RANKS[store.get('bestRank', 0)][0], hi: true }, { label: 'Hives', value: store.get('played', 0) }],
    choices: () => [{ label: 'Puzzle', style: 'cards', value: kind, onChange: i => { kind = i; PP.showMain(); }, options: [{ label: 'Daily hive', desc: 'A new hive every day, progress saved' }, { label: 'Random hive', desc: 'A fresh hive whenever you want one' }] }],
    playLabel: 'Enter the hive',
    pauseText: () => `${RANKS[G.rankIdx][0]} · ${G.found.length} words`,
    init() { kind = store.get('kind', 0); },
    start() { frozen = false; store.set('kind', kind); start(); },
    update, draw, pointerDown, keyDown, demo, icon,
  });
})();
