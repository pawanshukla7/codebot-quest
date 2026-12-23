#!/usr/bin/env node
/*
 * Headless Chromium UI smoke test for Codebot Quest (CDP over WebSocket).
 * Usage: node tools/ui_test.mjs
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'ui');
const TMP = process.env.CQ_TMP || path.join(os.tmpdir(), 'codebot-ui-profile');
const PORT = 9333;
const URL = 'file://' + path.join(ROOT, 'assets', 'index.html');

mkdirSync(OUT, { recursive: true });
rmSync(TMP, { recursive: true, force: true });

const chrome = spawn('chromium-browser', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + TMP,
  '--window-size=412,915',
  '--force-device-scale-factor=1',
  '--allow-file-access-from-files',
  'about:blank'
], { stdio: ['ignore', 'ignore', 'ignore'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch (e) { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('Chromium did not start');
}

let ws;
let nextId = 1;
const pending = new Map();
const errors = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true
  });
  if (res.exceptionDetails) {
    throw new Error('Eval failed: ' + JSON.stringify(res.exceptionDetails.exception || res.exceptionDetails));
  }
  return res.result.value;
}

async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(OUT, name + '.png');
  writeFileSync(file, Buffer.from(res.data, 'base64'));
  return file;
}

async function waitFor(expr, timeout = 6000, label = expr) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expr)) return true;
    await sleep(80);
  }
  throw new Error('Timeout waiting for: ' + label);
}

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('CHECK FAILED: ' + msg);
  passed++;
  console.log('  ok - ' + msg);
}

async function main() {
  const target = await getTarget();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + JSON.stringify(m.params.exceptionDetails.exception || m.params.exceptionDetails));
    } else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
      errors.push('console.' + m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 412, height: 915, deviceScaleFactor: 1, mobile: true
  });
  await send('Page.navigate', { url: URL });
  await sleep(900);

  console.log('1. First launch -> How to Play');
  check(await evaluate(`!document.getElementById('howtoOverlay').classList.contains('hidden')`), 'How-to overlay shown on first launch');
  check(await evaluate(`document.fonts.check('16px Fredoka')`), 'Fredoka font loaded');
  await shot('01-howto');

  await evaluate(`document.getElementById('howtoClose').click()`);
  await sleep(350);
  console.log('2. Home / level map');
  check(await evaluate(`document.getElementById('howtoOverlay').classList.contains('hidden')`), 'How-to overlay closes');
  check(await evaluate(`document.querySelectorAll('.level-tile').length === 12`), '12 level tiles');
  check(await evaluate(`document.querySelectorAll('.level-tile.locked').length === 11`), '11 levels locked initially');
  check(await evaluate(`document.getElementById('playLabel').textContent`) === 'Play Level 1', 'Play button says Play Level 1');
  await shot('02-home');

  console.log('3. Level 1: bump, fix, win');
  await evaluate(`document.querySelector('.level-tile[data-level="1"]').click()`);
  await sleep(500);
  check(await evaluate(`!document.getElementById('game').classList.contains('hidden')`), 'Game screen visible');
  check(await evaluate(`document.querySelectorAll('#boardInner .cell').length === 25`), '5x5 board grid built');
  check(await evaluate(`document.getElementById('repeatPanel').classList.contains('hidden')`), 'Repeat panel hidden before chapter 3');
  check(await evaluate(`getComputedStyle(document.getElementById('tray')).display`) === 'flex', 'tray visible');
  const overflow = await evaluate(`(function(){
    var ids=['game','stage','tip','tray','pad','clearBtn','runBtn'];
    var vh=window.innerHeight, bad=[];
    ids.forEach(function(id){var r=document.getElementById(id).getBoundingClientRect(); if(r.bottom>vh+1||r.top<-1) bad.push(id+':'+Math.round(r.top)+'-'+Math.round(r.bottom));});
    return {bad:bad, vh:vh, board: Math.round(document.getElementById('board').getBoundingClientRect().width)};
  })()`);
  check(overflow.bad.length === 0, 'no vertical overflow on 412x915 game screen (' + JSON.stringify(overflow) + ')');
  check(overflow.board >= 250, 'board rendered large enough: ' + overflow.board + 'px');
  await shot('03-level1');

  // Add wrong card (W) and run -> bump
  await evaluate(`document.querySelector('.arrow-btn[data-dir="W"]').click()`);
  await sleep(120);
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 1`), '1 card added');
  await evaluate(`document.getElementById('runBtn').click()`);
  await sleep(1300);
  let tip = await evaluate(`document.getElementById('tip').textContent`);
  check(/can't go there/i.test(tip), 'bump at edge gives friendly tip: ' + tip);
  check(await evaluate(`document.getElementById('runLabel').textContent === 'Run'`), 'Run button returns to Run after bump');
  check(await evaluate(`document.querySelectorAll('#tray .card.bad').length === 1`), 'bad card highlighted');
  await shot('04-bump');
  // Tap card to remove
  await evaluate(`document.querySelector('#tray .card').click()`);
  await sleep(150);
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 0`), 'tapping a card removes it');

  // Add E x4 and run
  for (let i = 0; i < 4; i++) {
    await evaluate(`document.querySelector('.arrow-btn[data-dir="E"]').click()`);
    await sleep(70);
  }
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 4`), '4 E cards added');
  await evaluate(`document.getElementById('runBtn').click()`);
  await sleep(400);
  check(await evaluate(`document.getElementById('app').dataset.running === 'true'`), 'running state set while animating');
  await shot('05-running');
  await waitFor(`!document.getElementById('winOverlay').classList.contains('hidden')`, 7000, 'win overlay');
  await sleep(1300);
  check(await evaluate(`document.querySelectorAll('#winStars .win-star.lit').length === 3`), '3 stars earned (path + gems + par)');
  check((await evaluate(`document.getElementById('winTitle').textContent`)) === 'Super Coder!', 'win title for 3 stars');
  await shot('06-win');

  // Progress saved
  const saved = await evaluate(`JSON.parse(localStorage.getItem('codebot-quest-v1') || '{}')`);
  check(saved.stars && saved.stars['1'] === 3 && saved.unlocked === 2, 'progress saved: ' + JSON.stringify(saved));

  console.log('4. Next level + back navigation');
  await evaluate(`document.getElementById('nextBtn').click()`);
  await sleep(450);
  check(await evaluate(`document.getElementById('levelBadge').textContent === 'Level 2'`), 'Next Level goes to level 2');
  check(await evaluate(`document.getElementById('levelName').textContent === 'Up and Over'`), 'level 2 title shown');
  await evaluate(`document.getElementById('backBtn').click()`);
  await sleep(350);
  check(await evaluate(`!document.getElementById('home').classList.contains('hidden')`), 'Home button returns to map');
  check(await evaluate(`document.getElementById('totalStars').textContent === '3'`), 'total stars = 3 on home');
  check(await evaluate(`document.getElementById('playLabel').textContent === 'Play Level 2'`), 'Play label updated to level 2');
  check(await evaluate(`!document.querySelector('.level-tile[data-level="2"]').classList.contains('locked')`), 'level 2 unlocked');
  await shot('07-home-progress');

  console.log('5. Unlock all + Loop level with repeat chips');
  await evaluate(`localStorage.setItem('codebot-quest-v1', JSON.stringify({stars:{1:3}, unlocked:12, muted:false, seenHowto:true})); location.reload()`);
  await sleep(900);
  check(await evaluate(`document.getElementById('howtoOverlay').classList.contains('hidden')`), 'How-to not shown again after seen');
  await evaluate(`document.querySelector('.level-tile[data-level="7"]').click()`);
  await sleep(500);
  check(await evaluate(`!document.getElementById('repeatPanel').classList.contains('hidden')`), 'repeat panel visible on loop level 7');
  check(await evaluate(`document.querySelectorAll('.repeat-chip').length === 5`), '5 repeat chips (x1..x5)');
  // E x5
  await evaluate(`document.querySelector('.repeat-chip[data-n="5"]').click()`);
  await sleep(100);
  check(await evaluate(`document.querySelector('.repeat-chip.active').dataset.n === '5'`), 'x5 chip active');
  await evaluate(`document.querySelector('.arrow-btn[data-dir="E"]').click()`);
  await sleep(140);
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 1 && document.querySelector('#tray .card .card-count').textContent === '×5'`), 'repeat card E x5 created');
  check(await evaluate(`document.querySelector('.repeat-chip.active').dataset.n === '1'`), 'repeat resets to x1 after adding');
  // S x3
  await evaluate(`document.querySelector('.repeat-chip[data-n="3"]').click()`);
  await sleep(80);
  await evaluate(`document.querySelector('.arrow-btn[data-dir="S"]').click()`);
  await sleep(140);
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 2`), '2 repeat cards in tray');
  const overflow7 = await evaluate(`(function(){
    var ids=['game','stage','tip','tray','repeatPanel','pad','clearBtn','runBtn'];
    var vh=window.innerHeight, bad=[];
    ids.forEach(function(id){var r=document.getElementById(id).getBoundingClientRect(); if(r.bottom>vh+1||r.top<-1) bad.push(id+':'+Math.round(r.top)+'-'+Math.round(r.bottom));});
    return {bad:bad, vh:vh, board: Math.round(document.getElementById('board').getBoundingClientRect().width)};
  })()`);
  check(overflow7.bad.length === 0, 'no vertical overflow with loop panel (' + JSON.stringify(overflow7) + ')');
  await shot('08-level7');
  await evaluate(`document.getElementById('runBtn').click()`);
  await waitFor(`!document.getElementById('winOverlay').classList.contains('hidden')`, 8000, 'win overlay L7');
  await sleep(1200);
  check(await evaluate(`document.querySelectorAll('#winStars .win-star.lit').length === 3`), '3 stars on level 7 (2 cards = par, all gems)');
  check(/used 2 cards · Best: 2/.test(await evaluate(`document.getElementById('winStats').textContent`)), 'win stats show 2 cards / par 2');
  await shot('09-win-loop');

  console.log('6. Bug level 10 (prefilled, fails, fix with repeat)');
  await evaluate(`document.getElementById('mapBtn').click()`);
  await sleep(350);
  await evaluate(`document.querySelector('.level-tile[data-level="10"]').click()`);
  await sleep(500);
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 5`), 'level 10 starts with 5 prefilled buggy cards');
  await shot('10-bug-prefilled');
  await evaluate(`document.getElementById('runBtn').click()`);
  await sleep(1900);
  tip = await evaluate(`document.getElementById('tip').textContent`);
  check(/rock/i.test(tip), 'buggy prefilled program bumps into rock: ' + tip);
  check(await evaluate(`!document.getElementById('winOverlay').classList.contains('hidden') === false`), 'no win on buggy code');
  await shot('11-bug-bump');
  await evaluate(`document.getElementById('clearBtn').click()`);
  await sleep(150);
  await evaluate(`document.querySelector('.repeat-chip[data-n="4"]').click()`);
  await sleep(80);
  await evaluate(`document.querySelector('.arrow-btn[data-dir="E"]').click()`);
  await sleep(150);
  await evaluate(`document.getElementById('runBtn').click()`);
  await waitFor(`!document.getElementById('winOverlay').classList.contains('hidden')`, 6000, 'win overlay L10');
  await sleep(900);
  check(await evaluate(`document.querySelectorAll('#winStars .win-star.lit').length === 3`), 'level 10 fixed with 1 card -> 3 stars');
  await shot('12-bug-fixed-win');

  console.log('7. Hint popover + final level 12');
  await evaluate(`document.getElementById('nextBtn').click()`);
  await sleep(450);
  check(await evaluate(`document.getElementById('levelBadge').textContent === 'Level 11'`), 'level 11 after level 10');
  await evaluate(`document.getElementById('clearBtn').click()`);
  await sleep(100);
  await evaluate(`document.getElementById('hintBtn').click()`);
  await sleep(250);
  check(await evaluate(`!document.getElementById('hintPop').classList.contains('hidden')`), 'hint popover opens');
  const hintText = await evaluate(`document.getElementById('hintText').textContent`);
  check(/Start your code with/.test(hintText), 'hint suggests first step: ' + hintText);
  await shot('13-hint');
  await evaluate(`document.getElementById('hintClose').click()`);
  await sleep(100);
  check(await evaluate(`document.getElementById('hintPop').classList.contains('hidden')`), 'hint closes');

  await evaluate(`document.getElementById('backBtn').click()`);
  await sleep(300);
  await evaluate(`document.querySelector('.level-tile[data-level="12"]').click()`);
  await sleep(500);
  // clear prefilled and enter N3 E5 N3 E1
  await evaluate(`document.getElementById('clearBtn').click()`);
  await sleep(100);
  for (const [dir, n] of [['N', 3], ['E', 5], ['N', 3], ['E', 1]]) {
    await evaluate(`document.querySelector('.repeat-chip[data-n="${n}"]').click()`);
    await sleep(70);
    await evaluate(`document.querySelector('.arrow-btn[data-dir="${dir}"]').click()`);
    await sleep(110);
  }
  check(await evaluate(`document.querySelectorAll('#tray .card').length === 4`), 'level 12 program has 4 cards');
  await shot('14-level12');
  await evaluate(`document.getElementById('runBtn').click()`);
  await waitFor(`!document.getElementById('winOverlay').classList.contains('hidden')`, 9000, 'win overlay L12');
  await sleep(1300);
  check(await evaluate(`document.getElementById('nextLabel').textContent === 'Back to Map'`), 'final level CTA says Back to Map');
  check(await evaluate(`document.querySelectorAll('#winStars .win-star.lit').length === 3`), '3 stars on final level');
  await shot('15-final-win');

  console.log('8. Android back handler');
  check(await evaluate(`window.handleBack() === true`), 'back from win overlay handled');
  await sleep(250);
  check(await evaluate(`!document.getElementById('home').classList.contains('hidden')`), 'back went home');
  check(await evaluate(`window.handleBack() === false`), 'back on home not handled (lets Android exit)');

  console.log('9. Compact screen 360x640');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await sleep(250);
  await shot('16-home-360x640');
  await evaluate(`document.querySelector('.level-tile[data-level="12"]').click()`);
  await sleep(500);
  const overflow12 = await evaluate(`(function(){
    var ids=['game','stage','tip','tray','repeatPanel','pad','clearBtn','runBtn'];
    var vh=window.innerHeight, bad=[];
    ids.forEach(function(id){var r=document.getElementById(id).getBoundingClientRect(); if(r.bottom>vh+1||r.top<-1) bad.push(id+':'+Math.round(r.top)+'-'+Math.round(r.bottom));});
    return {bad:bad, vh:vh, board: Math.round(document.getElementById('board').getBoundingClientRect().width)};
  })()`);
  check(overflow12.bad.length === 0, 'no vertical overflow on 360x640 level 12 (' + JSON.stringify(overflow12) + ')');
  await shot('17-level12-360x640');

  console.log('10. Narrow desktop/tablet 800x1100');
  await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 1100, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await shot('18-level12-tablet');
  await evaluate(`document.getElementById('backBtn').click()`);
  await sleep(300);
  await shot('19-home-tablet');

  console.log('11. AndroidBridge persistence path');
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__saved = [];
      window.AndroidBridge = {
        loadProgress: function () { return JSON.stringify({ stars: { 1: 2 }, unlocked: 3, muted: true, seenHowto: true }); },
        saveProgress: function (s) { window.__saved.push(s); }
      };`
  });
  await send('Page.navigate', { url: URL });
  await sleep(900);
  check(await evaluate(`document.getElementById('howtoOverlay').classList.contains('hidden')`), 'bridge progress respected (how-to seen)');
  check(await evaluate(`document.getElementById('totalStars').textContent === '2'`), 'stars loaded through AndroidBridge');
  check(await evaluate(`document.getElementById('playLabel').textContent === 'Play Level 2'`), 'unlocked levels loaded through AndroidBridge');
  check(await evaluate(`document.getElementById('soundHome').textContent === '🔇'`), 'muted flag loaded through AndroidBridge');
  await evaluate(`document.getElementById('soundHome').click()`);
  await sleep(150);
  const bridged = await evaluate(`(function(){ var a = window.__saved; return a.length ? JSON.parse(a[a.length-1]) : null; })()`);
  check(bridged && bridged.muted === false && bridged.unlocked === 3 && bridged.stars['1'] === 2, 'progress saved through AndroidBridge: ' + JSON.stringify(bridged));
  check(await evaluate(`document.getElementById('soundHome').textContent === '🔊'`), 'sound button reflects unmuted state');

  console.log('\nConsole/JS errors: ' + (errors.length ? '\n  ' + errors.join('\n  ') : 'none'));
  check(errors.length === 0, 'no console errors or JS exceptions');
  console.log(`\nALL ${passed} UI CHECKS PASSED. Screenshots in ${OUT}`);
}

try {
  await main();
} catch (e) {
  console.error('\nUI TEST FAILED: ' + e.message);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch (e) {}
  chrome.kill('SIGKILL');
}
