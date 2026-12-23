/*
 * Codebot Quest - UI, audio, animation, progress.
 * Rules live in engine.js, level data in levels.js.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var Engine = window.Engine;
  var LEVELS = window.Levels.LEVELS;
  var CHAPTERS = window.Levels.CHAPTERS;

  var STORAGE_KEY = 'codebot-quest-v1';
  var STEP_MS = 235;

  var progress = null;
  var level = null;
  var program = [];
  var currentRepeat = 1;
  var running = false;
  var runToken = 0;
  var collected = 0;
  var boardEls = null; // { robot, gems: Map, trails }
  var trailKeys = new Set();
  var lastAddedIndex = -1;
  var confettiRAF = 0;

  /* ------------------------------------------------------------------ */
  /* Sound (Web Audio, no files, created on first tap)                  */
  /* ------------------------------------------------------------------ */

  var Sfx = {
    ctx: null,
    ensure: function () {
      if (progress && progress.muted) return null;
      try {
        if (!this.ctx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (e) {
        return null;
      }
    },
    note: function (freq, delay, dur, type, vol) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var t = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.12));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + (dur || 0.12) + 0.03);
      } catch (e) { /* audio is optional */ }
    },
    click: function () { this.note(560, 0, 0.06, 'triangle', 0.07); },
    add: function () { this.note(480, 0, 0.06, 'triangle', 0.09); this.note(720, 0.055, 0.08, 'triangle', 0.09); },
    remove: function () { this.note(320, 0, 0.08, 'triangle', 0.07); },
    chip: function () { this.note(660, 0, 0.05, 'sine', 0.07); },
    step: function (i) { this.note(380 + (i % 4) * 50, 0, 0.055, 'square', 0.028); },
    gem: function () {
      var self = this;
      [880, 1108, 1320].forEach(function (f, i) { self.note(f, i * 0.055, 0.13, 'sine', 0.1); });
    },
    bump: function () { this.note(150, 0, 0.15, 'sawtooth', 0.06); this.note(100, 0.07, 0.18, 'sawtooth', 0.055); },
    fail: function () { this.note(392, 0, 0.14, 'sine', 0.07); this.note(311, 0.14, 0.22, 'sine', 0.07); },
    win: function () {
      var self = this;
      [523, 659, 784, 1047, 1319].forEach(function (f, i) { self.note(f, i * 0.1, 0.34, 'triangle', 0.11); });
      this.note(1568, 0.55, 0.5, 'sine', 0.07);
    },
    star: function (i) { this.note(880 + i * 220, 0, 0.18, 'triangle', 0.09); },
    locked: function () { this.note(220, 0, 0.12, 'triangle', 0.055); },
    stop: function () { this.note(300, 0, 0.1, 'triangle', 0.06); }
  };

  /* ------------------------------------------------------------------ */
  /* Progress persistence (SharedPreferences bridge + localStorage)     */
  /* ------------------------------------------------------------------ */

  function defaultProgress() {
    return { stars: {}, unlocked: 1, muted: false, seenHowto: false };
  }

  function loadProgress() {
    var raw = '';
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.loadProgress === 'function') {
        raw = window.AndroidBridge.loadProgress() || '';
      }
    } catch (e) { /* not on Android */ }
    if (!raw) {
      try { raw = localStorage.getItem(STORAGE_KEY) || ''; } catch (e) { /* ignore */ }
    }
    var p = defaultProgress();
    if (raw) {
      try {
        var d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          if (d.stars && typeof d.stars === 'object') {
            Object.keys(d.stars).forEach(function (k) {
              var id = parseInt(k, 10);
              var s = parseInt(d.stars[k], 10) || 0;
              if (id >= 1 && id <= LEVELS.length && s > 0) p.stars[id] = Math.max(0, Math.min(3, s));
            });
          }
          p.unlocked = Math.max(1, Math.min(LEVELS.length, parseInt(d.unlocked, 10) || 1));
          p.muted = !!d.muted;
          p.seenHowto = !!d.seenHowto;
        }
      } catch (e) { /* corrupt data -> fresh start */ }
    }
    return p;
  }

  function saveProgress() {
    var raw = JSON.stringify(progress);
    try { localStorage.setItem(STORAGE_KEY, raw); } catch (e) { /* ignore */ }
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.saveProgress === 'function') {
        window.AndroidBridge.saveProgress(raw);
      }
    } catch (e) { /* ignore */ }
  }

  function starsFor(id) { return progress.stars[id] || 0; }

  function totalStars() {
    return LEVELS.reduce(function (n, l) { return n + starsFor(l.id); }, 0);
  }

  function nextPlayInfo() {
    var next = LEVELS.find(function (l) { return l.id <= progress.unlocked && starsFor(l.id) === 0; });
    if (next) return { id: next.id, label: 'Play Level ' + next.id };
    var imperfect = LEVELS.find(function (l) { return l.id <= progress.unlocked && starsFor(l.id) < 3; });
    if (imperfect) return { id: imperfect.id, label: 'Earn More Stars' };
    return { id: 1, label: 'Play Again' };
  }

  /* ------------------------------------------------------------------ */
  /* Screens, home map, how-to                                          */
  /* ------------------------------------------------------------------ */

  function showScreen(name) {
    $('home').classList.toggle('hidden', name !== 'home');
    $('game').classList.toggle('hidden', name !== 'game');
    if (name === 'game') requestAnimationFrame(fitBoard);
  }

  function updateSoundButtons() {
    var icon = progress.muted ? '🔇' : '🔊';
    var label = progress.muted ? 'Turn sound on' : 'Mute sound';
    $('soundHome').textContent = icon;
    $('soundGame').textContent = icon;
    $('soundHome').setAttribute('aria-label', label);
    $('soundGame').setAttribute('aria-label', label);
  }

  function toggleSound() {
    progress.muted = !progress.muted;
    saveProgress();
    updateSoundButtons();
    if (!progress.muted) Sfx.click();
  }

  function openHowto() {
    $('howtoOverlay').classList.remove('hidden');
  }

  function closeHowto() {
    $('howtoOverlay').classList.add('hidden');
    if (!progress.seenHowto) {
      progress.seenHowto = true;
      saveProgress();
    }
    Sfx.click();
  }

  function levelTileHTML(l, playId) {
    var s = starsFor(l.id);
    var unlocked = l.id <= progress.unlocked;
    var isNext = l.id === playId && s === 0;
    var stars = [1, 2, 3].map(function (i) {
      return '<span class="mini-star ' + (i <= s ? 'on' : '') + '">★</span>';
    }).join('');
    return '<button type="button" class="level-tile ' + (unlocked ? '' : 'locked ') + (isNext ? 'current' : '') +
      '" data-level="' + l.id + '" aria-label="Level ' + l.id + ': ' + l.name + (unlocked ? '' : ' (locked)') + '">' +
      '<span class="tile-num">' + (unlocked ? l.id : '🔒') + '</span>' +
      '<span class="tile-name">' + l.name + '</span>' +
      '<span class="tile-stars">' + stars + '</span>' +
      (isNext ? '<span class="tile-play">PLAY ▶</span>' : '') +
      '</button>';
  }

  function renderHome() {
    $('totalStars').textContent = String(totalStars());
    updateSoundButtons();
    var info = nextPlayInfo();
    $('playLabel').textContent = info.label;

    var html = '';
    CHAPTERS.forEach(function (ch) {
      var ls = LEVELS.filter(function (l) { return l.chapter === ch.id; });
      html += '<section class="chapter ch-' + ch.id + '">' +
        '<div class="chapter-head">' +
          '<span class="chapter-ico">' + ch.icon + '</span>' +
          '<span class="chapter-name">' + ch.name + '</span>' +
          '<span class="chapter-sub">' + ch.sub + '</span>' +
        '</div>' +
        '<div class="level-row">' + ls.map(function (l) { return levelTileHTML(l, info.id); }).join('') + '</div>' +
        '</section>';
    });
    $('levelMap').innerHTML = html;
  }

  function showHome() {
    stopRunSilently();
    hideHint();
    closeWinOverlay();
    $('howtoOverlay').classList.add('hidden');
    level = null;
    showScreen('home');
    renderHome();
    $('home').scrollTop = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Board rendering                                                    */
  /* ------------------------------------------------------------------ */

  function buildBoard() {
    var inner = $('boardInner');
    inner.innerHTML = '';
    inner.style.setProperty('--cols', level.cols);
    inner.style.setProperty('--rows', level.rows);

    var walls = Engine.getWalls(level);
    var gems = new Map();
    var goalKey = Engine.key(level.goal.x, level.goal.y);

    for (var y = 0; y < level.rows; y++) {
      for (var x = 0; x < level.cols; x++) {
        var k = Engine.key(x, y);
        var cell = document.createElement('div');
        var cls = 'cell ' + (((x + y) % 2) ? 'odd' : 'even');
        if (walls.has(k)) cls += ' wall';
        if (k === goalKey) cls += ' goal';
        cell.className = cls;

        if (walls.has(k)) {
          var rock = document.createElement('span');
          rock.className = 'rock';
          rock.textContent = '🪨';
          cell.appendChild(rock);
        } else if (k === goalKey) {
          var rocket = document.createElement('span');
          rocket.className = 'rocket';
          rocket.textContent = '🚀';
          cell.appendChild(rocket);
        }

        var gemAt = level.gems.find(function (g) { return g.x === x && g.y === y; });
        if (gemAt) {
          var gem = document.createElement('span');
          gem.className = 'gem';
          gem.textContent = '⭐';
          cell.appendChild(gem);
          gems.set(k, gem);
        }
        inner.appendChild(cell);
      }
    }

    var trails = document.createElement('div');
    trails.className = 'trails';
    trails.id = 'trails';
    inner.appendChild(trails);

    var robot = document.createElement('div');
    robot.className = 'robot';
    robot.id = 'robot';
    robot.innerHTML = '<svg class="bot-svg" viewBox="0 0 100 100"><use href="#bot"/></svg>';
    inner.appendChild(robot);

    boardEls = { robot: robot, gems: gems, trails: trails };
    trailKeys = new Set();
  }

  function fitBoard() {
    if (!level || $('game').classList.contains('hidden')) return;
    var stage = $('stage');
    var rect = stage.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    var size = Math.max(140, Math.floor(Math.min(rect.width, rect.height) - 10));
    var board = $('board');
    board.style.width = size + 'px';
    board.style.height = size + 'px';
    var inner = $('boardInner');
    var cw = inner.clientWidth || (size - 18);
    inner.style.setProperty('--cell', (cw / level.cols) + 'px');
  }

  function placeRobot(x, y, dir, instant) {
    if (!boardEls) return;
    var el = boardEls.robot;
    var deg = Engine.DIRS[dir] ? Engine.DIRS[dir].deg : 0;
    if (instant) el.classList.add('no-anim');
    el.style.transform = 'translate(' + (x * 100) + '%, ' + (y * 100) + '%) rotate(' + deg + 'deg)';
    if (instant) {
      void el.offsetWidth;
      el.classList.remove('no-anim');
    }
  }

  function resetBoardVisual() {
    if (!level || !boardEls) return;
    collected = 0;
    boardEls.gems.forEach(function (g) { g.classList.remove('collected'); });
    boardEls.trails.innerHTML = '';
    trailKeys = new Set();
    $('board').classList.remove('shake');
    boardEls.robot.classList.remove('bump');
    $('boardInner').querySelectorAll('.bump-fx').forEach(function (el) { el.remove(); });
    clearCardActive();
    placeRobot(level.start.x, level.start.y, level.start.dir, true);
  }

  function addTrail(x, y) {
    if (!boardEls) return;
    var k = Engine.key(x, y);
    if (trailKeys.has(k)) return;
    trailKeys.add(k);
    var dot = document.createElement('div');
    dot.className = 'trail';
    dot.style.transform = 'translate(' + (x * 100) + '%, ' + (y * 100) + '%)';
    boardEls.trails.appendChild(dot);
  }

  function showBumpFx(x, y) {
    var fx = document.createElement('div');
    fx.className = 'bump-fx';
    fx.textContent = '💥';
    fx.style.setProperty('--bx', (x * 100) + '%');
    fx.style.setProperty('--by', (y * 100) + '%');
    fx.style.transform = 'translate(' + (x * 100) + '%, ' + (y * 100) + '%)';
    $('boardInner').appendChild(fx);
    setTimeout(function () { if (fx.parentNode) fx.parentNode.removeChild(fx); }, 520);
  }

  /* ------------------------------------------------------------------ */
  /* Tray, palette, repeat chips                                        */
  /* ------------------------------------------------------------------ */

  function arrowSvg() {
    return '<svg class="arrow-svg" viewBox="0 0 24 24"><use href="#arrow"/></svg>';
  }

  function renderTray() {
    var tray = $('tray');
    tray.innerHTML = '';
    if (!program.length) {
      var empty = document.createElement('div');
      empty.className = 'tray-empty';
      empty.textContent = 'Tap the arrows below ⬇️';
      tray.appendChild(empty);
    } else {
      program.forEach(function (c, i) {
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'card dir-' + c.d + (c.n > 1 ? ' repeat' : '') + (i === lastAddedIndex ? ' new' : '');
        card.dataset.index = String(i);
        card.setAttribute('aria-label', 'Card ' + (i + 1) + ': ' + Engine.DIRS[c.d].label +
          (c.n > 1 ? ' ' + c.n + ' times' : ''));
        card.innerHTML = arrowSvg() + (c.n > 1 ? '<span class="card-count">×' + c.n + '</span>' : '');
        tray.appendChild(card);
      });
    }
    lastAddedIndex = -1;
    var n = program.length;
    $('codeMeta').textContent = n === 0 ? '0 cards' : n + (n === 1 ? ' card' : ' cards');
    if (n > 0) tray.scrollLeft = tray.scrollWidth;
  }

  function renderRepeatChips() {
    var wrap = $('repeatChips');
    if (!level || !level.loops) {
      wrap.innerHTML = '';
      return;
    }
    var html = '';
    for (var n = 1; n <= Engine.MAX_REPEAT; n++) {
      html += '<button type="button" class="repeat-chip ' + (n === currentRepeat ? 'active' : '') +
        '" data-n="' + n + '" aria-label="Repeat ' + n + (n > 1 ? ' times' : ' time') + '">×' + n + '</button>';
    }
    wrap.innerHTML = html;
  }

  function updateTip(text, pop) {
    var el = $('tip');
    el.textContent = text;
    if (pop) {
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
    }
  }

  function updateControls() {
    $('app').dataset.running = running ? 'true' : 'false';
    $('runIcon').textContent = running ? '⏹' : '▶';
    $('runLabel').textContent = running ? 'Stop' : 'Run';
    $('clearBtn').disabled = running;
    $('hintBtn').disabled = running;
  }

  function addCard(dir) {
    if (!level || running) return;
    if (!Engine.DIRS[dir]) return;
    hideHint();
    var n = level.loops ? Math.max(1, Math.min(Engine.MAX_REPEAT, currentRepeat)) : 1;
    program.push({ d: dir, n: n });
    lastAddedIndex = program.length - 1;
    resetBoardVisual();
    renderTray();
    Sfx.add();
    if (level.loops && currentRepeat > 1) {
      currentRepeat = 1;
      renderRepeatChips();
    }
    updateTip('Press Run ▶ to test your code!');
  }

  function removeCard(index) {
    if (!level || running) return;
    if (index < 0 || index >= program.length) return;
    hideHint();
    program.splice(index, 1);
    lastAddedIndex = -1;
    resetBoardVisual();
    renderTray();
    Sfx.remove();
    if (program.length) {
      updateTip('Press Run ▶ to test your code!');
    } else {
      updateTip(level.intro || 'Tap arrows to add cards!');
    }
  }

  function clearProgram() {
    if (!level || running) return;
    hideHint();
    program = [];
    currentRepeat = 1;
    lastAddedIndex = -1;
    resetBoardVisual();
    renderRepeatChips();
    renderTray();
    Sfx.remove();
    updateTip(level.loops ? 'Tap ×n then an arrow to make a repeat card!' : 'Tap the arrows to add cards!');
  }

  function setCardActive(index) {
    clearCardActive();
    var card = $('tray').querySelector('.card[data-index="' + index + '"]');
    if (!card) return;
    card.classList.add('active');
    try {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    } catch (e) {
      var tray = $('tray');
      var left = card.offsetLeft;
      if (left < tray.scrollLeft || left + card.offsetWidth > tray.scrollLeft + tray.clientWidth) {
        tray.scrollLeft = Math.max(0, left - 20);
      }
    }
  }

  function markCardBad(index) {
    var card = $('tray').querySelector('.card[data-index="' + index + '"]');
    if (card) {
      card.classList.remove('active');
      card.classList.add('bad');
    }
  }

  function clearCardActive() {
    var tray = $('tray');
    if (!tray) return;
    tray.querySelectorAll('.card.active, .card.bad').forEach(function (c) {
      c.classList.remove('active', 'bad');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Hint                                                               */
  /* ------------------------------------------------------------------ */

  function hintCardHTML(card) {
    var n = card.n || 1;
    return '<span class="card dir-' + card.d + (n > 1 ? ' repeat' : '') + '">' + arrowSvg() +
      (n > 1 ? '<span class="card-count">×' + n + '</span>' : '') + '</span>';
  }

  function hideHint() {
    $('hintPop').classList.add('hidden');
  }

  function showHint() {
    if (!level || running) return;
    hideHint();
    var sol = level.solution;
    var k = 0;
    while (k < program.length && k < sol.length &&
           program[k].d === sol[k].d && (program[k].n || 1) === (sol[k].n || 1)) {
      k++;
    }
    var text = '';
    var cards = [];
    var badIndex = -1;
    if (k < program.length && k < sol.length) {
      text = 'Check card ' + (k + 1) + '. It should be:';
      cards = [sol[k]];
      badIndex = k;
    } else if (k === sol.length && program.length > sol.length) {
      text = 'You have extra cards. Try removing card ' + (k + 1) + '!';
      badIndex = k;
    } else if (k === program.length && k < sol.length) {
      text = k === 0 ? 'Start your code with:' : 'Great start! Add this next:';
      cards = [sol[k]];
    } else {
      text = 'Your code looks ready! Press Run ▶';
    }
    $('hintText').textContent = text;
    $('hintCards').innerHTML = cards.map(hintCardHTML).join('');
    $('hintPop').classList.remove('hidden');
    if (badIndex >= 0) {
      var el = $('tray').querySelector('.card[data-index="' + badIndex + '"]');
      if (el) el.classList.add('bad');
    }
    Sfx.click();
  }

  /* ------------------------------------------------------------------ */
  /* Running the program                                                */
  /* ------------------------------------------------------------------ */

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function stopRunSilently() {
    runToken++;
    running = false;
    clearCardActive();
    if ($('board')) $('board').classList.remove('shake');
    if (boardEls && boardEls.robot) boardEls.robot.classList.remove('bump');
    updateControls();
  }

  function stopRun() {
    stopRunSilently();
    Sfx.stop();
    updateTip('Stopped! Change your code or press Run to try again.', true);
  }

  async function runProgram() {
    if (!level) return;
    if (running) {
      stopRun();
      return;
    }
    hideHint();
    if (!program.length) {
      Sfx.locked();
      updateTip('Add some cards first! Tap the arrows below ⬇️', true);
      return;
    }

    resetBoardVisual();
    running = true;
    var token = ++runToken;
    updateControls();
    updateTip('Run, Bolt, run! 🤖', true);

    var steps = Engine.expandProgram(program);
    var pos = { x: level.start.x, y: level.start.y };
    var board = $('board');
    var robot = boardEls.robot;

    for (var i = 0; i < steps.length; i++) {
      if (token !== runToken) return;
      var s = steps[i];
      setCardActive(s.cardIndex);

      var res = Engine.stepRobot(level, pos, s.dir);
      if (!res.moved) {
        placeRobot(pos.x, pos.y, s.dir, false);
        markCardBad(s.cardIndex);
        robot.classList.remove('bump');
        void robot.offsetWidth;
        robot.classList.add('bump');
        board.classList.remove('shake');
        void board.offsetWidth;
        board.classList.add('shake');
        var tx = pos.x + Engine.DIRS[s.dir].dx;
        var ty = pos.y + Engine.DIRS[s.dir].dy;
        if (Engine.inBounds(level, tx, ty)) showBumpFx(tx, ty);
        Sfx.bump();
        await sleep(420);
        if (token !== runToken) return;
        robot.classList.remove('bump');
        board.classList.remove('shake');
        running = false;
        updateControls();
        updateTip(res.reason === 'wall'
          ? "Bonk! There's a rock in the way. Change your code and try again!"
          : "Oops! Bolt can't go there. Change your code and try again!", true);
        return;
      }

      pos = { x: res.x, y: res.y };
      placeRobot(pos.x, pos.y, s.dir, false);
      addTrail(pos.x, pos.y);
      Sfx.step(i);
      await sleep(STEP_MS);
      if (token !== runToken) return;

      var gem = boardEls.gems.get(Engine.key(pos.x, pos.y));
      if (gem && !gem.classList.contains('collected')) {
        gem.classList.add('collected');
        collected++;
        Sfx.gem();
        await sleep(90);
        if (token !== runToken) return;
      }

      if (pos.x === level.goal.x && pos.y === level.goal.y) {
        await sleep(160);
        if (token !== runToken) return;
        clearCardActive();
        winLevel();
        return;
      }
    }

    if (token !== runToken) return;
    running = false;
    clearCardActive();
    updateControls();
    updateTip('So close! Change your code and press Run again.', true);
    Sfx.fail();
  }

  function winLevel() {
    running = false;
    clearCardActive();
    updateControls();
    var allGems = collected >= level.gems.length;
    var stars = Engine.rating(level, program, { allGems: allGems });
    var prev = starsFor(level.id);
    if (stars > prev) progress.stars[level.id] = stars;
    var nextUnlock = Math.min(LEVELS.length, level.id + 1);
    if (progress.unlocked < nextUnlock) progress.unlocked = nextUnlock;
    saveProgress();
    Sfx.win();
    openWinOverlay(stars, allGems);
  }

  function openWinOverlay(stars, allGems) {
    var win = $('winOverlay');
    $('winKicker').textContent = 'Level ' + level.id + ' Complete!';
    $('winTitle').textContent = ['You Did It!', 'Great Job!', 'Super Coder!'][stars - 1] || 'Hooray!';
    var starEls = $('winStars').querySelectorAll('.win-star');
    starEls.forEach(function (s) { s.classList.remove('lit'); });
    $('winMsg').textContent = allGems
      ? 'You collected every star! ⭐'
      : 'Can you collect all the stars too?';
    var word = program.length === 1 ? 'card' : 'cards';
    $('winStats').textContent = 'You used ' + program.length + ' ' + word + ' · Best: ' + level.par;
    var isLast = level.id >= LEVELS.length;
    $('nextLabel').textContent = isLast ? 'Back to Map' : 'Next Level';
    $('nextIcon').textContent = isLast ? '🗺️' : '▶';
    win.classList.remove('hidden');
    starEls.forEach(function (el, i) {
      if (i < stars) {
        setTimeout(function () {
          if (win.classList.contains('hidden')) return;
          el.classList.add('lit');
          Sfx.star(i);
        }, 260 + i * 260);
      }
    });
    startConfetti();
  }

  function closeWinOverlay() {
    $('winOverlay').classList.add('hidden');
    stopConfetti();
    $('winStars').querySelectorAll('.win-star').forEach(function (s) { s.classList.remove('lit'); });
  }

  /* ------------------------------------------------------------------ */
  /* Confetti                                                           */
  /* ------------------------------------------------------------------ */

  function startConfetti() {
    var canvas = $('confetti');
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, rect.width);
    var h = Math.max(1, rect.height);
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var colors = ['#ffd95a', '#5ee6a8', '#ff8fb8', '#67dcff', '#a98bff', '#fff3c4', '#ffa94d'];
    var parts = [];
    for (var i = 0; i < 130; i++) {
      parts.push({
        x: Math.random() * w,
        y: -30 - Math.random() * h * 0.5,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 2 + Math.random() * 3.2,
        size: 5 + Math.random() * 7,
        color: colors[(Math.random() * colors.length) | 0],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.28,
        round: Math.random() < 0.35
      });
    }
    var start = performance.now();
    var DURATION = 3800;
    cancelAnimationFrame(confettiRAF);

    function frame(now) {
      var t = now - start;
      ctx.clearRect(0, 0, w, h);
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.035;
        p.rot += p.vr;
        if (p.y > h + 20 && t < DURATION) {
          p.y = -20;
          p.x = Math.random() * w;
          p.vy = 2 + Math.random() * 2.5;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        }
        ctx.restore();
      }
      if (t < DURATION) {
        confettiRAF = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    }
    confettiRAF = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    cancelAnimationFrame(confettiRAF);
    confettiRAF = 0;
    var canvas = $('confetti');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  /* ------------------------------------------------------------------ */
  /* Level lifecycle                                                    */
  /* ------------------------------------------------------------------ */

  function startLevel(id) {
    var next = LEVELS.find(function (l) { return l.id === id; }) || LEVELS[0];
    stopRunSilently();
    hideHint();
    closeWinOverlay();
    level = next;
    program = level.prefilled ? level.prefilled.map(function (c) { return { d: c.d, n: c.n || 1 }; }) : [];
    currentRepeat = 1;
    collected = 0;
    lastAddedIndex = -1;
    $('levelBadge').textContent = 'Level ' + level.id;
    $('levelName').textContent = level.name;
    $('repeatPanel').classList.toggle('hidden', !level.loops);
    renderRepeatChips();
    buildBoard();
    resetBoardVisual();
    renderTray();
    updateControls();
    updateTip(level.intro || (level.loops
      ? 'Tap ×n then an arrow to make a repeat card!'
      : 'Tap arrows to build a path, then press Run!'));
    showScreen('game');
    requestAnimationFrame(fitBoard);
  }

  /* ------------------------------------------------------------------ */
  /* Events + init                                                      */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    $('soundHome').addEventListener('click', toggleSound);
    $('soundGame').addEventListener('click', toggleSound);
    $('playBtn').addEventListener('click', function () {
      Sfx.click();
      startLevel(nextPlayInfo().id);
    });
    $('howtoBtn').addEventListener('click', function () {
      Sfx.click();
      openHowto();
    });
    $('howtoClose').addEventListener('click', closeHowto);
    $('howtoOverlay').addEventListener('click', function (e) {
      if (e.target === $('howtoOverlay')) closeHowto();
    });

    $('levelMap').addEventListener('click', function (e) {
      var tile = e.target.closest('.level-tile');
      if (!tile) return;
      var id = parseInt(tile.dataset.level, 10);
      if (id > progress.unlocked) {
        Sfx.locked();
        tile.classList.add('shake');
        setTimeout(function () { tile.classList.remove('shake'); }, 360);
        return;
      }
      Sfx.click();
      startLevel(id);
    });

    $('backBtn').addEventListener('click', function () {
      Sfx.click();
      showHome();
    });

    $('pad').addEventListener('click', function (e) {
      var btn = e.target.closest('.arrow-btn');
      if (!btn) return;
      addCard(btn.dataset.dir);
    });

    $('tray').addEventListener('click', function (e) {
      var card = e.target.closest('.card');
      if (!card || running) return;
      var idx = parseInt(card.dataset.index, 10);
      if (!isNaN(idx)) removeCard(idx);
    });

    $('repeatChips').addEventListener('click', function (e) {
      var chip = e.target.closest('.repeat-chip');
      if (!chip || running || !level) return;
      currentRepeat = parseInt(chip.dataset.n, 10) || 1;
      Sfx.chip();
      renderRepeatChips();
      hideHint();
      updateTip(currentRepeat > 1
        ? 'Now tap an arrow to add a ×' + currentRepeat + ' card!'
        : 'Tap an arrow to add a card!');
    });

    $('clearBtn').addEventListener('click', clearProgram);
    $('hintBtn').addEventListener('click', function () {
      if (running) return;
      if ($('hintPop').classList.contains('hidden')) showHint();
      else hideHint();
    });
    $('hintClose').addEventListener('click', hideHint);
    $('runBtn').addEventListener('click', runProgram);

    $('nextBtn').addEventListener('click', function () {
      Sfx.click();
      if (level && level.id < LEVELS.length) startLevel(level.id + 1);
      else showHome();
    });
    $('replayBtn').addEventListener('click', function () {
      Sfx.click();
      if (level) startLevel(level.id);
    });
    $('mapBtn').addEventListener('click', function () {
      Sfx.click();
      showHome();
    });

    window.addEventListener('resize', fitBoard);
    if (window.ResizeObserver) new ResizeObserver(fitBoard).observe($('stage'));
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  }

  // Android hardware/gesture back button calls this via MainActivity.
  window.handleBack = function () {
    if (!$('howtoOverlay').classList.contains('hidden')) {
      closeHowto();
      return true;
    }
    if (!$('hintPop').classList.contains('hidden')) {
      hideHint();
      return true;
    }
    if (!$('winOverlay').classList.contains('hidden')) {
      showHome();
      return true;
    }
    if (!$('game').classList.contains('hidden')) {
      showHome();
      return true;
    }
    return false;
  };

  function init() {
    progress = loadProgress();
    bindEvents();
    showScreen('home');
    renderHome();
    if (!progress.seenHowto) openHowto();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
