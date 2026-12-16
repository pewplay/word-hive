// ================================================================
//  WORD HIVE — PewPlay
//  Seven wax cells hold seven letters, one golden in the middle.
//  Spell words of four letters or more that always use the centre
//  letter; a word using all seven letters earns a bonus. Daily
//  hive (same for everyone, progress saved) or random hives.
//  Zero-bar HUD: mode top-left, rank + score big top-centre,
//  red fullscreen + pause/sound top-right (also in the menu).
//  Single player, so no ping.
//  Word list: dict.js, the PewPlay word list (tools/pezzi).
// ================================================================
(function () {
  'use strict';
  const GAME_ID = 'word-hive';
  const D = window.DICT;
  const RANKS = [['Egg', 0], ['Larva', 0.03], ['Worker', 0.08], ['Forager', 0.15], ['Builder', 0.25], ['Guard', 0.4], ['Nurse', 0.5], ['Royal Jelly', 0.7], ['Queen Bee', 1]];
  const $ = id => document.getElementById(id);
  const els = {
    start: $('start'), play: $('play'), overlay: $('overlay'),
    rankName: $('rank-name'), scoreLine: $('score-line'), rankTrack: $('rank-track'), rankFill: $('rank-fill'),
    sbScore: $('sb-score'), sbWords: $('sb-words'),
    hudMode: $('hud-mode'), hudModeName: $('hud-mode-name'), hudModeSub: $('hud-mode-sub'),
    scoreboard: $('scoreboard'),
    typed: $('typed'), msg: $('msg'), hive: $('hive'),
    foundTitle: $('found-title'), foundList: $('found-list'), rankLadder: $('rank-ladder'),
    record: $('record'), ovTitle: $('ov-title'), ovText: $('ov-text'),
    ovPrimary: $('ov-primary'), ovExtra: $('ov-extra'), ovSecondary: $('ov-secondary'),
    btnSound: $('btn-sound'),
  };

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(GAME_ID + ':' + key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(GAME_ID + ':' + key, JSON.stringify(value)); } catch (e) { /* storage pieno o bloccato */ } },
  };

  // ── Suoni da codice (WebAudio, parte solo dopo un gesto) ───────
  let ac = null, muted = store.get('muted', false);
  function tone(freq, dur, type, vol, delay) {
    if (muted) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime + (delay || 0);
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* niente audio */ }
  }
  const sfx = {
    type: () => tone(520, 0.05, 'triangle', 0.04),
    good: () => { tone(700, 0.09, 'triangle', 0.09); tone(1050, 0.12, 'triangle', 0.06, 0.07); },
    bad: () => tone(170, 0.16, 'sawtooth', 0.05),
    shuffle: () => tone(880, 0.07, 'sine', 0.05),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.11, i * 0.09)),
  };
  function paintSound() {
    els.btnSound.setAttribute('aria-pressed', String(!muted));
    els.btnSound.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }

  // ── Puzzle ─────────────────────────────────────────────────────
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
  function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function makePuzzle(rnd) {
    prepMasks();
    const pangrams = masks.filter(([, m]) => bits(m) === 7);
    const fam = new Set(D.common), nice = pangrams.filter(([w]) => fam.has(w));
    for (let k = 0; k < 200; k++) {
      const src = rnd() < 0.7 && nice.length ? nice : pangrams;
      const [w] = src[Math.floor(rnd() * src.length)];
      const letters = [...new Set(w)].join('');
      const order = letters.split('').sort(() => rnd() - 0.5);
      for (const c of order) {
        if ('aeiou'.includes(c) && rnd() < 0.5) continue;
        const list = wordsFor(letters, c);
        if (list.length >= 18 && list.length <= 70) return { letters, center: c, words: list, seedWord: w };
      }
    }
    const [w] = pangrams[0], letters = [...new Set(w)].join('');
    return { letters, center: letters[0], words: wordsFor(letters, letters[0]), seedWord: w };
  }
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const points = (w, letters) => (w.length === 4 ? 1 : w.length) + (isPangram(w) && [...letters].every(c => w.includes(c)) ? 7 : 0);
  const isPangram = w => new Set(w).size === 7;

  let kind = 0; // 0 = daily, 1 = random
  let G = null, playing = false, overlayKind = null;

  function rankOf() {
    const f = G.total ? G.score / G.total : 0;
    let r = 0;
    RANKS.forEach(([, t], i) => { if (f >= t) r = i; });
    return r;
  }

  function newGame() {
    const day = today();
    const P = makePuzzle(kind === 0 ? seeded(day * 7919) : Math.random);
    const outer = P.letters.split('').filter(c => c !== P.center);
    const total = P.words.reduce((s, w) => s + points(w, P.letters), 0);
    G = { ...P, outer, total, found: [], typed: '', score: 0, day, rankIdx: 0, over: false };
    if (kind === 0) {
      const saved = store.get('daily', null);
      if (saved && saved.day === day && saved.letters === P.letters && saved.center === P.center && Array.isArray(saved.found)) {
        G.found = saved.found.filter(w => P.words.includes(w));
        G.score = G.found.reduce((s, w) => s + points(w, P.letters), 0);
        G.rankIdx = rankOf();
        if (G.found.length === P.words.length) G.over = true;
      }
    }
  }

  // ── Disegno (DOM) ──────────────────────────────────────────────
  function paintHive() {
    els.hive.innerHTML = '';
    const pos = [[50, 50]];
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 3;
      pos.push([50 + Math.cos(a) * 33, 50 + Math.sin(a) * 33]);
    }
    const letters = [G.center, ...G.outer];
    letters.forEach((ch, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell' + (i === 0 ? ' center' : '');
      b.dataset.letter = ch;
      b.textContent = ch;
      b.style.left = pos[i][0] + '%';
      b.style.top = pos[i][1] + '%';
      b.setAttribute('aria-label', 'Letter ' + ch.toUpperCase() + (i === 0 ? ', centre letter' : ''));
      b.addEventListener('click', () => { type(ch); b.blur(); });
      els.hive.appendChild(b);
    });
  }
  function paintTyped() {
    els.typed.innerHTML = '';
    for (const ch of G.typed) {
      const s = document.createElement('span');
      s.textContent = ch;
      if (ch === G.center) s.className = 'centre';
      else if (!G.letters.includes(ch)) s.className = 'bad';
      els.typed.appendChild(s);
    }
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.setAttribute('aria-hidden', 'true');
    els.typed.appendChild(caret);
    els.typed.setAttribute('aria-label', 'Current word: ' + (G.typed || 'empty'));
  }
  function paintScore() {
    els.rankName.textContent = RANKS[G.rankIdx][0];
    els.sbScore.textContent = G.score;
    els.scoreLine.textContent = 'of ' + G.total + ' points';
    els.sbWords.textContent = G.found.length + '/' + G.words.length;
    const pct = G.total ? Math.round(G.score / G.total * 100) : 0;
    els.rankFill.style.width = pct + '%';
    els.rankTrack.setAttribute('aria-valuenow', String(pct));
    els.foundTitle.textContent = 'You have found ' + G.found.length + ' word' + (G.found.length === 1 ? '' : 's');
    els.foundList.innerHTML = '';
    for (const w of G.found.slice().sort()) {
      const li = document.createElement('li');
      li.textContent = w;
      if (isPangram(w)) { li.className = 'pangram'; li.title = 'Hive word'; }
      els.foundList.appendChild(li);
    }
    els.rankLadder.innerHTML = '<span class="rl-title">Hive ranks</span>' + RANKS.map(([n], i) =>
      '<span class="rl' + (i === G.rankIdx ? ' now' : i < G.rankIdx ? ' done' : '') + '">' + n + '</span>').join('');
    els.hudModeName.textContent = kind === 0 ? 'Daily hive' : 'Random hive';
    els.hudModeSub.textContent = 'Centre letter ' + G.center.toUpperCase() + ' · 4+ letters';
  }
  function paintAll() { paintHive(); paintTyped(); paintScore(); }
  let msgTimer = null;
  function say(t) {
    els.msg.textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { els.msg.textContent = ''; }, 2600);
  }

  // ── Gioco ──────────────────────────────────────────────────────
  function type(ch) {
    if (!playing || G.over || overlayKind) return;
    if (G.typed.length < 19) { G.typed += ch; sfx.type(); paintTyped(); }
  }
  function submit() {
    if (!playing || G.over || overlayKind) return;
    const w = G.typed;
    if (!w) return;
    const bad = t => {
      say(t); sfx.bad();
      els.typed.classList.remove('shake'); void els.typed.offsetWidth; els.typed.classList.add('shake');
      setTimeout(() => { if (G.typed === w) { G.typed = ''; paintTyped(); } }, 450);
    };
    if (w.length < 4) return bad('Too short');
    if (!w.includes(G.center)) return bad('Missing the centre letter');
    if ([...w].some(c => !G.letters.includes(c))) return bad('Bad letters');
    if (G.found.includes(w)) return bad('Already found');
    if (!G.words.includes(w)) return bad(D.has(w) && !w.includes('s') ? 'Not in this hive’s list' : 'Not in the word list');
    const p = points(w, G.letters);
    G.found.push(w); G.score += p; G.typed = '';
    if (isPangram(w)) { say('Hive word! +' + p); sfx.win(); }
    else { say(['Nice!', 'Good!', 'Sweet!', 'Buzzing!'][Math.min(3, w.length - 4)] + ' +' + p); sfx.good(); }
    const r = rankOf();
    if (r > G.rankIdx) { G.rankIdx = r; say('Rank: ' + RANKS[r][0] + '!'); }
    if (kind === 0) store.set('daily', { day: G.day, letters: G.letters, center: G.center, found: G.found });
    if (G.rankIdx > store.get('bestRank', 0)) store.set('bestRank', G.rankIdx);
    paintTyped(); paintScore();
    if (G.found.length === G.words.length) {
      G.over = true;
      store.set('queens', store.get('queens', 0) + 1);
      setTimeout(() => finish(true), 700);
    }
  }
  function shuffle() {
    if (!playing || overlayKind) return;
    for (let i = G.outer.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [G.outer[i], G.outer[j]] = [G.outer[j], G.outer[i]];
    }
    sfx.shuffle(); paintHive();
  }
  function startGame(k) {
    kind = k;
    newGame();
    playing = true; overlayKind = null;
    store.set('played', store.get('played', 0) + 1);
    els.start.classList.add('hidden');
    els.play.classList.remove('hidden');
    els.hudMode.classList.remove('hidden');
    els.scoreboard.classList.remove('hidden');
    els.overlay.classList.add('hidden');
    els.msg.textContent = G.over ? 'You found every word in today’s hive!' : '';
    paintAll();
  }
  function showMenu() {
    playing = false; overlayKind = null;
    els.overlay.classList.add('hidden');
    els.play.classList.add('hidden');
    els.hudMode.classList.add('hidden');
    els.scoreboard.classList.add('hidden');
    els.start.classList.remove('hidden');
    const best = RANKS[store.get('bestRank', 0)][0], played = store.get('played', 0), queens = store.get('queens', 0);
    els.record.textContent = played
      ? 'Best rank: ' + best + ' · Hives played: ' + played + (queens ? ' · Every word found: ' + queens : '')
      : '';
  }

  // ── Pannello pausa / fine ──────────────────────────────────────
  function openPanel(kindName, eyebrow, text, primaryLabel, onPrimary, extraLabel, onExtra) {
    overlayKind = kindName;
    els.ovTitle.textContent = eyebrow;
    els.ovText.textContent = text;
    els.ovPrimary.textContent = primaryLabel;
    els.ovPrimary.onclick = () => { onPrimary(); };
    if (extraLabel) {
      els.ovExtra.textContent = extraLabel;
      els.ovExtra.classList.remove('hidden');
      els.ovExtra.onclick = () => { onExtra(); };
    } else els.ovExtra.classList.add('hidden');
    els.ovSecondary.textContent = 'Main menu';
    els.ovSecondary.onclick = showMenu;
    els.overlay.classList.remove('hidden');
    els.ovPrimary.focus();
  }
  function closePanel() { overlayKind = null; els.overlay.classList.add('hidden'); }
  function pause() {
    if (!playing || overlayKind || G.over) return;
    openPanel('pause', 'Paused',
      RANKS[G.rankIdx][0] + ' · ' + G.found.length + ' of ' + G.words.length + ' words · ' + G.score + ' points',
      'Resume', closePanel);
  }
  function finish(all) {
    const missed = G.words.filter(w => !G.found.includes(w))
      .sort((a, b) => b.length - a.length).slice(0, 6)
      .map(w => w.toUpperCase()).join(', ');
    const text = G.score + ' of ' + G.total + ' points · ' + G.found.length + '/' + G.words.length + ' words'
      + ' · Hive words found: ' + G.found.filter(isPangram).length
      + (missed ? '\nSome you missed: ' + missed : '');
    openPanel('finish', all ? 'Every word found!' : 'Rank: ' + RANKS[G.rankIdx][0], text,
      kind === 0 ? 'Random hive' : 'New hive', () => startGame(1),
      all ? null : 'Keep looking', closePanel);
  }

  // ── Input ──────────────────────────────────────────────────────
  const blurAfter = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
  blurAfter('btn-daily', () => startGame(0));
  blurAfter('btn-random', () => startGame(1));
  blurAfter('btn-del', () => { if (playing && !overlayKind) { G.typed = G.typed.slice(0, -1); paintTyped(); } });
  blurAfter('btn-enter', submit);
  blurAfter('btn-shuffle', shuffle);
  blurAfter('btn-finish', () => { if (playing && !overlayKind) finish(G.found.length === G.words.length); });
  blurAfter('btn-pause', pause);
  $('btn-sound').addEventListener('click', e => {
    muted = !muted; store.set('muted', muted); paintSound();
    if (!muted) sfx.good();
    e.currentTarget.blur();
  });

  document.addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      if (fsElement()) return; // Esc esce dal fullscreen, niente pausa
      if (overlayKind === 'pause') closePanel();
      else pause();
      return;
    }
    if (!playing || overlayKind) return;
    if (/^Key[A-Z]$/.test(e.code)) { e.preventDefault(); type(e.code.slice(3).toLowerCase()); }
    else if (e.code === 'Backspace') { e.preventDefault(); G.typed = G.typed.slice(0, -1); paintTyped(); }
    else if (e.code === 'Enter') { e.preventDefault(); submit(); }
    else if (e.code === 'Space') { e.preventDefault(); shuffle(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ── fullscreen: pulsante rosso dentro il gioco, anche in menu ──
  // Safari iPhone non ha il fullscreen degli elementi: pulsante nascosto.
  // Se la richiesta viene rifiutata (iframe senza allowfullscreen) si nasconde.
  const btnFs = $('btn-fullscreen');
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', e => {
    e.currentTarget.blur();
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  paintSound();
  showMenu();
})();
