// Меню в стиле спортивных симуляторов: плитки, выбор команд и формы, настройки, пауза, итоги.
// Навигация: мышь, стрелки/WASD + Enter/Esc, стик и кнопки телефона.
import { KIT_COLORS } from './data.js';
import { QUALITY } from './gfx.js';

const $ = id => document.getElementById(id);
const MODE_NAMES = { pvp: 'Игрок 1 против Игрока 2', coop: 'Кооп: оба против бота', solo: 'Один против бота' };

export class Menu {
  constructor(app) {
    this.app = app;
    this.stack = [];
    this.cur = null;
    this.focus = null;
    document.querySelectorAll('#menu [data-act]').forEach(el => el.addEventListener('click', () => this.act(el.dataset.act, el)));
    document.addEventListener('mousemove', e => {
      const el = e.target.closest && e.target.closest('.tile,.btn,.sel,.row,.pl');
      if (el && this.cur && $(this.cur).contains(el)) this.setFocus(el, true);
    });
  }
  show(on) { $('menu').classList.toggle('on', on); }
  open(id, push = true) {
    if (push && this.cur && this.cur !== id) this.stack.push(this.cur);
    document.querySelectorAll('.scr').forEach(s => s.classList.toggle('on', s.id === id));
    document.querySelectorAll('#menu .focus').forEach(e => { if (!$(id).contains(e)) e.classList.remove('focus'); });
    this.cur = id;
    if (id === 'scrSetup') this.renderSetup();
    if (id === 'scrSettings') this.renderSettings();
    this.app.onScreen && this.app.onScreen(id);
    if (!this.focus || !$(id).contains(this.focus)) this.setFocus(this.items()[0], true);
  }
  back() {
    if (this.app.onBack && this.app.onBack(this.cur)) return;
    const prev = this.stack.pop();
    if (prev) this.open(prev, false);
  }
  reset(id) { this.stack = []; this.open(id, false); }
  items() {
    if (!this.cur) return [];
    return [...$(this.cur).querySelectorAll('.tile,.btn,.sel,.row,.pl')].filter(e => e.offsetParent !== null && !e.classList.contains('nofocus'));
  }
  setFocus(el, silent) {
    if (!el || el === this.focus) return;
    if (this.focus) this.focus.classList.remove('focus');
    this.focus = el; el.classList.add('focus');
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    if (!silent) this.app.audio.click();
    if (el._onFocus) el._onFocus();
  }
  nav(dir) {
    const f = this.focus;
    if (f && (dir === 'left' || dir === 'right') && (f._dec || f._inc)) { (dir === 'left' ? f._dec : f._inc)(); this.app.audio.click(); return; }
    const items = this.items();
    if (!f || !items.includes(f)) { this.setFocus(items[0]); return; }
    const r = f.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const el of items) {
      if (el === f) continue;
      const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
      const dx = x - cx, dy = y - cy;
      let main, side;
      if (dir === 'up') { main = -dy; side = Math.abs(dx); } else if (dir === 'down') { main = dy; side = Math.abs(dx); }
      else if (dir === 'left') { main = -dx; side = Math.abs(dy); } else { main = dx; side = Math.abs(dy); }
      if (main <= 4) continue;
      const s = main + side * 2.2;
      if (s < bs) { bs = s; best = el; }
    }
    if (best) this.setFocus(best);
  }
  ok() {
    const f = this.focus;
    if (!f) return;
    if (f.tagName === 'INPUT') return;
    const inp = f.querySelector('input');
    if (inp) { inp.focus(); inp.select(); return; }
    this.app.audio.select();
    if (f._ok) f._ok(); else if (f._inc && !f.dataset.act) f._inc(); else if (f.dataset.act) this.act(f.dataset.act, f);
  }
  handle(ev) {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      if (ev.type === 'ok' || ev.type === 'back' || ev.type === 'nav') { document.activeElement.blur(); if (ev.type === 'nav') this.nav(ev.dir); }
      return;
    }
    if (ev.type === 'nav') this.nav(ev.dir);
    else if (ev.type === 'ok') this.ok();
    else if (ev.type === 'back') this.back();
    else if (ev.type === 'start' && this.cur === 'scrPause') this.act('resume');
  }
  act(a, el) {
    const app = this.app;
    if (a.startsWith('mode:')) { app.sel.mode = a.slice(5); this.open('scrSetup'); return; }
    if (a === 'back') return this.back();
    if (a === 'settings') return this.open('scrSettings');
    if (a === 'help') return this.open('scrHelp');
    if (a === 'editor') return app.openEditor();
    if (a === 'kickoff') return app.startMatch();
    if (a === 'fullscreen') return app.fullscreen(true);
    if (a === 'windowed') return this.reset('scrMain');
    if (a === 'resume') return app.resume();
    if (a === 'restart') return app.restart();
    if (a === 'quit') return app.quit();
  }

  // ---------- выбор команд ----------
  renderSetup() {
    const app = this.app, s = app.sel;
    $('modeLbl').textContent = MODE_NAMES[s.mode];
    const ctrl = s.mode === 'pvp' ? ['P1', 'P2'] : s.mode === 'coop' ? ['P1 + P2', 'БОТ'] : ['P1', 'БОТ'];
    for (const [k, side] of [['teamH', 0], ['teamA', 1]]) {
      const box = $(k);
      const club = app.clubs[side === 0 ? s.home : s.away];
      box.innerHTML = `
        <span class="side">${side === 0 ? 'Хозяева' : 'Гости'}</span><span class="ctrl" style="background:${ctrl[side].startsWith('P') ? (side === 0 ? 'var(--p1)' : 'var(--p2)') : '#444'}">${ctrl[side]}</span>
        <div class="crest" style="background:linear-gradient(160deg, ${club.kit[0]}, ${shade(club.kit[0], 0.55)});color:${club.kit[1]}">${club.crest}</div>
        <div class="sel" data-k="club"><span class="arr">◀</span><span class="v"><span class="lab">Клуб</span>${club.name}</span><span class="arr">▶</span></div>
        <div class="rating">Рейтинг ${club.rating} · ${club.short}</div>
        <div class="sel" data-k="c0"><span class="arr">◀</span><span class="v"><span class="lab">Цвет футболки</span><span class="swatches"><i style="background:${club.kit[0]}"></i></span></span><span class="arr">▶</span></div>
        <div class="sel" data-k="c1"><span class="arr">◀</span><span class="v"><span class="lab">Второй цвет / шорты</span><span class="swatches"><i style="background:${club.kit[1]}"></i></span></span><span class="arr">▶</span></div>`;
      const focusedKey = this.focus && this.focus.closest && this.focus.closest('#' + k) ? this.focus.dataset.k : null;
      box.querySelectorAll('.sel').forEach(el => {
        const kk = el.dataset.k;
        const step = d => {
          if (kk === 'club') {
            const key = side === 0 ? 'home' : 'away';
            s[key] = (s[key] + d + app.clubs.length) % app.clubs.length;
          } else {
            const i = kk === 'c0' ? 0 : 1;
            const idx = KIT_COLORS.indexOf(club.kit[i]);
            club.kit[i] = KIT_COLORS[((idx < 0 ? 0 : idx) + d + KIT_COLORS.length) % KIT_COLORS.length];
            app.saveClubs();
          }
          this.renderSetup();
          app.onSetupChange && app.onSetupChange();
        };
        el._dec = () => step(-1); el._inc = () => step(1);
        el.querySelectorAll('.arr')[0].addEventListener('click', e => { e.stopPropagation(); step(-1); });
        el.querySelectorAll('.arr')[1].addEventListener('click', e => { e.stopPropagation(); step(1); });
        if (focusedKey === kk) { this.focus = null; this.setFocus(el, true); }
      });
    }
  }

  // ---------- настройки ----------
  renderSettings() {
    const app = this.app, st = app.settings;
    const rows = [
      ['control', 'Управление', 'Лёгкое: помощь в пасе и ударе, автоприём, мяч у ноги', v => v === 'normal' ? 'Обычное' : 'Лёгкое', () => { st.control = st.control === 'normal' ? 'easy' : 'normal'; }],
      ['half', 'Длительность тайма', 'Реальные минуты на тайм', v => v + ' мин', d => { st.half = Math.max(1, Math.min(10, st.half + d)); }],
      ['offside', 'Офсайд', 'Правило вне игры', v => v ? 'Вкл' : 'Выкл', () => { st.offside = !st.offside; }],
      ['difficulty', 'Сложность бота', 'Реакция, точность, вратарь', v => ['Любитель', 'Профи', 'Легенда'][v], d => { st.difficulty = (st.difficulty + d + 3) % 3; }],
      ['autoSwitch', 'Автосмена игрока', 'На ближайшего к мячу', v => v ? 'Вкл' : 'Выкл', () => { st.autoSwitch = !st.autoSwitch; }],
      ['fs', 'Во весь экран', 'Клавиша F или Enter на ноутбуке', () => document.fullscreenElement ? 'Вкл' : 'Выкл', () => { app.fullscreen(!document.fullscreenElement); }],
      ['quality', 'Графика', `Кадр ${app.gfx.renderSize().w}×${app.gfx.renderSize().h} · ${(app.gpu || 'GPU не определён').replace(/^ANGLE \(/, '').replace(/,.*$/, '').slice(0, 30)}`, v => v === 'auto' ? 'Авто (' + QUALITY[app.gfx.qname].label + ')' : QUALITY[v].label, d => { const o = ['auto', 'low', 'medium', 'high']; st.quality = o[(o.indexOf(st.quality) + d + 4) % 4]; app.applyQuality(); }],
      ['camera', 'Камера', 'Вид трансляции', v => ({ tv: 'ТВ', wide: 'Широкая', close: 'Близкая' })[v], d => { const o = ['tv', 'wide', 'close']; st.camera = o[(o.indexOf(st.camera) + d + 3) % 3]; app.tvcam.setPreset(st.camera); }],
      ['volume', 'Громкость', 'Трибуны, свисток, удары', v => v + '%', d => { st.volume = Math.max(0, Math.min(100, st.volume + d * 10)); app.audio.setVolume(st.volume / 100); }],
      ['fps', 'Счётчик FPS', 'В углу экрана', v => v ? 'Вкл' : 'Выкл', () => { st.fps = !st.fps; }],
    ];
    const box = $('setRows');
    const fk = this.focus && this.focus.dataset ? this.focus.dataset.k : null;
    box.innerHTML = rows.map(([k, name, sub, fmt]) => `<div class="row" data-k="${k}"><div class="k">${name}<small>${sub}</small></div><div class="val"><span class="arr">◀</span><span>${fmt(st[k])}</span><span class="arr">▶</span></div></div>`).join('');
    box.querySelectorAll('.row').forEach((el, i) => {
      const fn = rows[i][4];
      const ch = d => { fn(d); app.saveSettings(); this.renderSettings(); };
      el._dec = () => ch(-1); el._inc = () => ch(1);
      el.querySelectorAll('.arr')[0].addEventListener('click', e => { e.stopPropagation(); ch(-1); });
      el.querySelectorAll('.arr')[1].addEventListener('click', e => { e.stopPropagation(); ch(1); });
      el.addEventListener('click', () => ch(1));
      if (fk === rows[i][0]) { this.focus = null; this.setFocus(el, true); }
    });
  }

  result(m) {
    const [a, b] = m.teams, s = m.stats;
    const tot = s.poss[0] + s.poss[1];
    const pa = Math.round(s.poss[0] / tot * 100);
    const row = (n, x, y) => `<div class="row"><div class="k" style="text-align:right;flex:1;font:800 26px 'Barlow Condensed'">${x}</div><div style="flex:1.4;text-align:center;opacity:.65">${n}</div><div class="k" style="flex:1;font:800 26px 'Barlow Condensed'">${y}</div></div>`;
    const scorers = (m.goals || []).map(g => `${g.minute}' ${g.name}${g.own ? ' (авт.)' : ''}`);
    $('resultBox').innerHTML = `<div class="rows" style="width:min(56vw,760px)">
      <div class="row" style="justify-content:center;gap:30px;font:800 58px 'Barlow Condensed'"><span style="color:${a.kit.shirt === '#11141c' ? '#fff' : a.kit.shirt}">${a.club.short}</span><span>${m.score[0]} : ${m.score[1]}</span><span style="color:${b.kit.shirt === '#11141c' ? '#fff' : b.kit.shirt}">${b.club.short}</span></div>
      ${row('Владение', pa + '%', (100 - pa) + '%')}${row('Удары', s.shots[0], s.shots[1])}${row('В створ', s.onTarget[0], s.onTarget[1])}${row('Пасы', s.passes[0], s.passes[1])}
      ${scorers.length ? `<div class="row"><div class="k" style="opacity:.75;font-size:14px">⚽ ${scorers.join(' · ')}</div></div>` : ''}</div>`;
    $('resultBox').querySelectorAll('.row').forEach(r => r.classList.add('nofocus'));
  }
}

export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return '#' + [r, g, b].map(v => Math.round(v * k).toString(16).padStart(2, '0')).join('');
}
