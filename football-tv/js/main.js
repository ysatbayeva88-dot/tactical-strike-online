// Точка входа «телевизора»: меню, матч, геймпады, камера, звук, повтор гола.
import * as THREE from 'three';
import { Input } from './input.js';
import { PadHost } from './net.js';
import { setupLobby } from './lobby.js';
import { Gfx, guessQuality, gpuInfo, QUALITY } from './gfx.js';
import { Stadium } from './stadium.js';
import { Ball } from './ball.js';
import { TVCamera } from './camera.js';
import { Match } from './match.js';
import { Hud } from './hud.js';
import { Audio } from './audio.js';
import { Menu } from './menu.js';
import { loadClubs, saveClubs, loadSettings, saveSettings } from './data.js';
import { PlayerModel, kitFor } from './models.js';
import { PAD_COLORS } from './config.js';
import { Editor } from './editor.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

const app = {
  input: new Input(), audio: new Audio(), hud: new Hud(),
  settings: loadSettings(), clubs: loadClubs(),
  sel: { mode: 'pvp', home: 0, away: 1 },
  mode: 'menu', match: null, paused: false, discon: 0,
};
window.__tv = app;
app.audio.setVolume(app.settings.volume / 100);

// ---------- графика ----------
const startQ = params.get('q') || (app.settings.quality === 'auto' ? guessQuality() : app.settings.quality);
const gfx = app.gfx = new Gfx($('gl'), startQ);
app.gpu = gpuInfo();
// слой интерфейса 16:9: логическая высота 640 px, масштаб под высоту кадра (крупно и одинаково на Full HD и 4K)
gfx.onLayout = st => {
  const k = st.h / 640, ui = $('ui'), lw = st.w / k;
  ui.style.left = st.x + 'px'; ui.style.top = st.y + 'px';
  ui.style.width = lw + 'px'; ui.style.height = '640px';
  ui.style.transform = `scale(${k})`;
  ui.style.setProperty('--vw', (lw / 100) + 'px');
};
gfx.resize();
const stadium = app.stadium = new Stadium(gfx.scene, gfx.q);
const ball = app.ball = new Ball(gfx.scene);
const tvcam = app.tvcam = new TVCamera(gfx.camera);
tvcam.setPreset(app.settings.camera);

app.applyQuality = () => {
  const q = app.settings.quality === 'auto' ? guessQuality() : app.settings.quality;
  if (q !== gfx.qname) setQuality(q);
};
function setQuality(q) {
  gfx.apply(q);
  stadium.setCrowdCount(QUALITY[q].crowd);
  const sh = QUALITY[q].shadows;
  if (app.match) for (const p of app.match.all) p.model.setShadows(sh);
  for (const m of showcase) m.setShadows(sh);
  if (app.editor && app.editor.model) app.editor.model.setShadows(sh);
}

// ---------- геймпады ----------
const host = app.host = new PadHost(app.input);
const lobby = setupLobby(host, app.input, () => {
  const m = app.match, out = {};
  if (m) for (const t of m.teams) for (const s of t.humans) out[s] = `Игрок ${s} · ${t.club.short}`;
  return out;
});
host.on('pad', (slot, on, voluntary) => {
  if (on) app.audio.select();
  const m = app.match;
  if (!m || app.mode !== 'match') return;
  const used = m.teams.some(t => t.humans.includes(slot));
  if (!used) return;
  if (!on && !voluntary) showDiscon(slot);
  if (on && app.discon === slot) hideDiscon(true);
});
host.start();

function showDiscon(slot) {
  app.discon = slot;
  $('dct').textContent = 'Переподключите геймпад';
  $('dcs').textContent = `Телефон Игрока ${slot} отключился. Откройте страницу геймпада снова (код ${host.code}) — игра продолжится автоматически.`;
  $('discon').classList.add('on');
  host.setPhase('paused');
}
function hideDiscon(resumed) {
  app.discon = 0;
  $('discon').classList.remove('on');
  if (!app.paused) host.setPhase('match');
  app.input.flush();
  if (resumed) app.hud.banner('Геймпад подключён', '', { dur: 1.2 });
}

// ---------- затемнение ----------
let fadeBusy = false;
function fade(to, ms = 420) {
  const f = $('fade');
  f.style.transition = `opacity ${ms}ms`;
  f.style.opacity = to;
  return new Promise(r => setTimeout(r, ms + 20));
}
async function cut(fn, ms = 380) {
  if (fadeBusy) { fn(); return; }
  fadeBusy = true;
  await fade(1, ms); fn(); await fade(0, ms);
  fadeBusy = false;
}
function flash() {
  if (fadeBusy) return;
  const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 0.9;
  requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity 420ms'; f.style.opacity = 0; }));
}

// ---------- витрина в меню ----------
const showcase = [];
function buildShowcase(clubIdx) {
  for (const m of showcase) gfx.scene.remove(m.root);
  showcase.length = 0;
  const club = app.clubs[clubIdx];
  [[9, -1.1, 0.3, 0.25], [10, 0.2, -0.6, -0.15], [0, 1.5, 0.4, -0.5]].forEach(([i, x, z, r]) => {
    const m = new PlayerModel(club.players[i], kitFor(club, true, i === 0), { gk: i === 0, quality: gfx.qname });
    m.root.position.set(x, 0, z); m.root.rotation.y = r;
    gfx.scene.add(m.root); showcase.push(m);
  });
}
let menuT = 0;
function menuCamera(dt) {
  menuT += dt;
  const ed = app.editor && app.editor.active;
  if (ed) {
    gfx.camera.position.set(-1.1, 1.25, 6.6);
    gfx.camera.lookAt(-0.12, 0.72, 0);
    gfx.camera.fov = 30;
  } else {
    const a = 0.5 + Math.sin(menuT * 0.12) * 0.35;
    gfx.camera.position.set(Math.sin(a) * 7.5 - 2.2, 1.6, Math.cos(a) * 7.5);
    gfx.camera.lookAt(-1.6, 1.1, 0);
    gfx.camera.fov = 34;
  }
  gfx.camera.updateProjectionMatrix();
}

// ---------- меню ----------
const menu = app.menu = new Menu(app);
app.saveClubs = () => saveClubs(app.clubs);
app.saveSettings = () => saveSettings(app.settings);
app.onSetupChange = () => buildShowcase(app.sel.home);
app.onScreen = id => {
  if (app.editor) app.editor.setActive(id === 'scrEditor');
  showcase.forEach(m => m.root.visible = id !== 'scrEditor' && app.mode === 'menu');
  lobby.mode(id === 'scrEditor' ? 'hide' : (app.mode === 'match' ? 'mini' : 'full'));
};
app.onBack = id => {
  if (id === 'scrPause') { app.resume(); return true; }
  if (id === 'scrEditor' && app.editor && app.editor.back()) return true;
  return false;
};
app.editor = new Editor(app, gfx.scene);
app.openEditor = () => { menu.open('scrEditor'); };

// ---------- матч ----------
app.startMatch = () => {
  cut(() => {
    if (app.match) app.match.dispose();
    for (const m of showcase) m.root.visible = false;
    const s = app.sel, humans = s.mode === 'pvp' ? [[1], [2]] : s.mode === 'coop' ? [[1, 2], []] : s.mode === 'cpu' ? [[], []] : [[1], []];
    const clubs = [app.clubs[s.home], app.clubs[s.away === s.home ? (s.home + 1) % app.clubs.length : s.away]];
    const m = app.match = new Match({ scene: gfx.scene, ball, input: app.input, settings: app.settings, clubs, humans, quality: gfx.qname, emit: onMatchEvent });
    m.goals = [];
    stadium.setTeams(m.teams[0].home ? clubs[0].kit : clubs[0].away, m.teams[1].home ? clubs[1].kit : clubs[1].away);
    stadium.setScreen(`${clubs[0].short} 0 : 0 ${clubs[1].short}`, 'ФУТБОЛ TV · LIVE');
    app.hud.setTeams(m); app.hud.show(true);
    menu.show(false); lobby.mode('mini');
    app.mode = 'match'; app.paused = false;
    for (const t of m.teams) for (const sl of t.humans) host.setInfo(sl, { color: padColor(t.kit, sl), team: t.club.name });
    host.setPhase('match');
    tvcam.tv(); tvcam.snap(ball.pos);
    app.input.flush();
    app.audio.whistle('long');
    app.hud.banner(`${clubs[0].short} — ${clubs[1].short}`, `Тайм ${app.settings.half} мин · ${['Любитель', 'Профи', 'Легенда'][app.settings.difficulty]}`, { dur: 2.2 });
    app.perf = { t: 0, n: 0 };
  }, 450);
};
function padColor(kit, slot) {
  const c = new THREE.Color(kit.shirt), hsl = c.getHSL({});
  if (hsl.l > 0.8 || hsl.l < 0.12) { const c2 = new THREE.Color(kit.sec).getHSL({}); return c2.l > 0.8 || c2.l < 0.12 ? PAD_COLORS[slot] : kit.sec; }
  return kit.shirt;
}
app.pause = () => {
  if (app.mode !== 'match' || app.paused) return;
  app.paused = true;
  menu.show(true); menu.reset('scrPause');
  host.setPhase('paused');
};
app.resume = () => {
  if (!app.paused) return;
  app.paused = false; menu.show(false); lobby.mode('mini');
  host.setPhase('match'); app.input.flush();
};
app.restart = () => { app.paused = false; app.startMatch(); };
app.quit = () => {
  cut(() => {
    if (app.match) { app.match.dispose(); app.match = null; }
    app.mode = 'menu'; app.paused = false; app.hud.show(false); app.hud.clearMarkers(); app.hud.replay(false);
    buildShowcase(app.sel.home);
    ball.place(0.6, 1.2);
    menu.show(true); menu.reset('scrMain'); lobby.mode('full');
    host.setPhase('menu');
    for (const s of [1, 2]) host.setInfo(s, { color: PAD_COLORS[s], team: '', ctx: 'menu' });
    stadium.setScreen('ФУТБОЛ TV', '');
  });
};

function onMatchEvent(type, d) {
  const m = app.match, au = app.audio;
  switch (type) {
    case 'kick': au.kick(d.power); if (d.shot) { stadium.cheer(0.35); au.cheer(0.3); } break;
    case 'whistle': au.whistle(d.kind); break;
    case 'banner': app.hud.banner(d.text, d.sub); break;
    case 'tackle': if (d.ok) au.thud(); break;
    case 'slide': au._noise(0.35, 'lowpass', 900, 300, 0.5, 0.25); break;
    case 'header': au.kick(0.3); break;
    case 'save': au.ooh(); stadium.cheer(0.5); app.hud.banner('Сейв!', d.p.data.name, { dur: 1.1 }); vibTeam(d.p.team, 60); break;
    case 'block': au.thud(); break;
    case 'foulish': au.thud(); for (const s of d.o.team.humans) if (d.o.team.ctrl[s] === d.o) host.vibrate(s, 120); break;
    case 'cheer': stadium.cheer(d.level); break;
    case 'pause': app.pause(); break;
    case 'setpiece': flash(); break;
    case 'goal': {
      const t = d.team;
      app.hud.score(m.score);
      app.hud.banner('ГОЛ!', `${d.own ? 'Автогол · ' : ''}${d.scorer.data.name} · ${Math.ceil(d.minute)}'`, { goal: true, color: t.kit.shirt, dur: 3.2 });
      au.goal(); au.whistle('short');
      stadium.cheer(1, t.i === 0 ? 'home' : 'away');
      stadium.setScreen(`${m.teams[0].club.short} ${m.score[0]} : ${m.score[1]} ${m.teams[1].club.short}`, `ГОЛ · ${d.scorer.data.name.toUpperCase()}`);
      m.goals.push({ minute: Math.ceil(d.minute), name: d.scorer.data.name, own: d.own, team: t.i });
      vibTeam(t, [80, 60, 200]);
      tvcam.shake = 0.4;
      setTimeout(() => { if (app.match === m && m.state === 'goal') tvcam.startOrbit(d.scorer.pos); }, 900);
      break;
    }
    case 'replay': cut(() => {
      if (!m.startReplay()) { m.endReplay(); tvcam.tv(); tvcam.snap(ball.pos); return; }
      tvcam.startReplay(m.goalInfo.team.side); tvcam.snap(ball.pos); app.hud.replay(true);
    }); break;
    case 'replayEnd': if (!m._replayEnding) { m._replayEnding = true; cut(() => { m.endReplay(); m._replayEnding = false; app.hud.replay(false); tvcam.tv(); tvcam.snap(ball.pos); }); } break;
    case 'fadeSwap': cut(() => { d(); tvcam.tv(); tvcam.snap(ball.pos); app.hud.banner('Второй тайм', '', { dur: 1.6 }); }); break;
    case 'fulltime':
      stadium.cheer(0.8);
      setTimeout(() => {
        if (app.match !== m) return;
        menu.result(m); menu.show(true); menu.reset('scrResult'); app.paused = true; host.setPhase('menu');
      }, 3200);
      break;
  }
}
function vibTeam(t, ms) { for (const s of t.humans) host.vibrate(s, ms); }

// ---------- режим ТВ: полный экран, скрытие курсора ----------
app.fullscreen = (on) => {
  const d = document, el = d.documentElement;
  if (on && !d.fullscreenElement) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { setFsMsg('Этот браузер не поддерживает полный экран — нажмите F11'); return; }
    Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
      if (menu.cur === 'scrStart') menu.reset('scrMain');
    }).catch(() => setFsMsg('Браузер не разрешил полный экран с телефона — нажмите Enter или F на ноутбуке (или F11)'));
  } else if (!on && d.fullscreenElement) d.exitFullscreen();
};
function setFsMsg(t) { const e = $('fsMsg'); if (e) e.textContent = t; if (menu.cur === 'scrSettings') app.hud.banner('Полный экран', t, { dur: 3 }); }
window.addEventListener('keydown', e => {
  if (e.code === 'KeyF' && !(e.target && e.target.tagName === 'INPUT')) app.fullscreen(!document.fullscreenElement);
});
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement && menu.cur === 'scrStart') menu.reset('scrMain');
  if (menu.cur === 'scrSettings') menu.renderSettings();
});
let cursorT = 0;
window.addEventListener('mousemove', () => { cursorT = 0; document.body.classList.remove('nocursor'); });
setInterval(() => { if (++cursorT > 3) document.body.classList.add('nocursor'); }, 1000);

// ---------- главный цикл ----------
let last = performance.now(), time = 0, fpsAcc = 0, fpsN = 0, fpsShow = 0;
const _tgt = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { fpsShow = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  dt = Math.min(dt, 1 / 20);
  time += dt;
  const input = app.input, m = app.match;
  const menuEvents = input.takeMenu();

  if (app.discon) for (const e of menuEvents) if (e.type === 'ok' && !e.pad) hideDiscon(false);
  const running = app.mode === 'match' && m && !app.paused && !app.discon;
  if (running) {
    for (const e of menuEvents) if (e.type === 'start' || (e.type === 'back' && e.esc)) app.pause();
    m.update(dt);
    const rdt = m.state === 'replay' ? m.replayDt : dt;
    m.syncVisuals(rdt);
    for (const e of ball.events) {
      if (e.t === 'net') { stadium.netHit(e.side, e.z, e.y, e.v); app.audio.net(); }
      else if (e.t === 'post') { app.audio.post(); tvcam.shake = 0.25; stadium.cheer(0.6); }
    }
    ball.events.length = 0;
    const danger = Math.max(0, (Math.abs(ball.pos.x) - 28) / 24);
    app.audio.setExcite(Math.min(1, danger * 0.6 + stadium.excite * 0.8));
    if (m.state === 'goal' && tvcam.mode === 'orbit') tvcam.update(m.goalInfo.scorer.pos, dt);
    else if (m.state === 'replay') tvcam.update(ball.pos, rdt);
    else tvcam.update(_tgt.set(ball.pos.x, 0, ball.pos.z), dt);
    for (const t of m.teams) for (const s of t.humans) host.setInfo(s, { ctx: m.ctxFor(s) });
    app.hud.update(dt, m, gfx.camera);
    autoQuality(dt);
  } else {
    if (app.mode === 'menu' || app.paused) {
      for (const e of menuEvents) menu.handle(e);
      input.take(1); input.take(2);
    }
    if (app.mode === 'menu') {
      menuCamera(dt);
      showcase.forEach((s, k) => s.pose({ anim: k === 2 ? 'gk_idle' : (Math.floor(time / 6 + k) % 4 === 0 ? 'celebrate' : 'idle'), animT: time, phase: 0, speed: 0, time: time + k, celeb: 3, look: 0 }, dt));
      if (app.editor.active) app.editor.update(dt, time);
      ball.sync(dt);
    } else if (m) m.syncVisuals(0.0001);
    app.hud.update(dt, null, gfx.camera);
  }
  stadium.update(dt, time);
  app.hud.fps(fpsShow, app.settings.fps);
  gfx.render();
}

function autoQuality(dt) {
  if (app.settings.quality !== 'auto' || !app.perf || params.get('q')) return;
  const p = app.perf;
  p.t += dt; p.n++;
  if (p.t > 4) {
    const fps = p.n / p.t; p.t = 0; p.n = 0;
    if (fps < 47) {
      const order = ['high', 'medium', 'low'];
      const i = order.indexOf(gfx.qname);
      if (i < 2) setQuality(order[i + 1]);
    }
  }
}

// ---------- старт ----------
buildShowcase(app.sel.home);
ball.place(0.6, 1.2);
menu.reset(document.fullscreenElement || params.get('autostart') ? 'scrMain' : 'scrStart');
lobby.mode('full');
$('loading').style.display = 'none';
fade(0, 600);
requestAnimationFrame(frame);
if (params.get('autostart')) { app.sel.mode = params.get('autostart'); setTimeout(() => app.startMatch(), 300); }
