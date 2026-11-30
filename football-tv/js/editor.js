// Редактор игроков: имя, номер, причёска, цвет кожи и волос, борода, рост, телосложение, бутсы.
// Изменения сразу видны на 3D-модели и сохраняются в localStorage.
import { PlayerModel, kitFor } from './models.js';
import { HAIR, HAIR_NAMES, SKIN, HAIRC, BOOTS, BUILD, BUILD_NAMES, BEARD, BEARD_NAMES, POS_RU, resetClub } from './data.js';

const $ = id => document.getElementById(id);
const cyc = (arr, v, d) => arr[((arr.indexOf(v) < 0 ? 0 : arr.indexOf(v)) + d + arr.length) % arr.length];

export class Editor {
  constructor(app, scene) {
    this.app = app; this.scene = scene;
    this.active = false; this.club = 0; this.pi = 9; this.rot = 0; this.model = null;
    this.saveT = null;
    let drag = null;
    $('gl').addEventListener('pointerdown', e => { if (this.active) drag = e.clientX; });
    window.addEventListener('pointermove', e => { if (drag !== null) { this.rot += (e.clientX - drag) * 0.01; drag = e.clientX; } });
    window.addEventListener('pointerup', () => { drag = null; });
  }
  get clubData() { return this.app.clubs[this.club]; }
  get player() { return this.clubData.players[this.pi]; }

  setActive(a) {
    if (a === this.active) { if (a) this.render(); return; }
    this.active = a;
    $('menu').classList.toggle('editing', a);
    this.app.ball.mesh.visible = !a; this.app.ball.shadow.visible = !a;
    if (a) { this.club = this.app.sel.home; this.buildModel(); this.render(); }
    else if (this.model) { this.scene.remove(this.model.root); this.model = null; }
  }

  buildModel() {
    const p = this.player, club = this.clubData;
    if (this.model) this.scene.remove(this.model.root);
    this.model = new PlayerModel(p, kitFor(club, true, this.pi === 0), { gk: this.pi === 0, quality: this.app.gfx.qname });
    this.model.root.position.set(0, 0, 0);
    this.scene.add(this.model.root);
  }

  changed(rebuild = true) {
    if (rebuild) this.buildModel();
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.app.saveClubs(), 300);
    this.render(true);
  }

  render(keepFocus) {
    const menu = this.app.menu, club = this.clubData, p = this.player;
    const fk = keepFocus && menu.focus ? (menu.focus.dataset.k || (menu.focus.classList.contains('pl') ? 'pl' + menu.focus.dataset.i : null)) : null;
    // список игроков
    const list = $('plist');
    list.innerHTML = `<div class="sel" data-k="club"><span class="arr">◀</span><span class="v"><span class="lab">Клуб</span>${club.name}</span><span class="arr">▶</span></div>` +
      club.players.map((q, i) => `<div class="pl ${i === this.pi ? 'cur' : ''}" data-i="${i}"><span class="n">${q.number}</span><span class="p">${POS_RU[q.pos]}</span><span>${esc(q.name)}</span></div>`).join('');
    const csel = list.querySelector('.sel');
    const stepClub = d => { this.club = (this.club + d + this.app.clubs.length) % this.app.clubs.length; this.buildModel(); this.render(true); };
    csel._dec = () => stepClub(-1); csel._inc = () => stepClub(1);
    csel.querySelectorAll('.arr')[0].onclick = e => { e.stopPropagation(); stepClub(-1); };
    csel.querySelectorAll('.arr')[1].onclick = e => { e.stopPropagation(); stepClub(1); };
    list.querySelectorAll('.pl').forEach(el => {
      const i = +el.dataset.i;
      const pick = () => { if (this.pi === i) return; this.pi = i; this.buildModel(); this.render(true); };
      el._ok = () => { pick(); const first = $('edf').querySelector('.row'); if (first) menu.setFocus(first); };
      el._onFocus = () => pick();
      el.onclick = pick;
    });
    // подпись
    $('pvNum').textContent = p.number;
    $('pvName').textContent = p.name;
    // поля
    const rows = [
      ['name', 'Фамилия', `<input id="edName" maxlength="14" value="${esc(p.name)}">`, null],
      ['number', 'Номер', p.number, d => { p.number = ((p.number - 1 + d + 99) % 99) + 1; }],
      ['hair', 'Причёска', HAIR_NAMES[p.hair], d => { p.hair = cyc(HAIR, p.hair, d); }],
      ['skin', 'Цвет кожи', `<span class="colordot" style="background:${p.skin}"></span>`, d => { p.skin = cyc(SKIN, p.skin, d); }],
      ['hairColor', 'Цвет волос', `<span class="colordot" style="background:${p.hairColor}"></span>`, d => { p.hairColor = cyc(HAIRC, p.hairColor, d); }],
      ['beard', 'Борода', BEARD_NAMES[p.beard || 'none'], d => { p.beard = cyc(BEARD, p.beard || 'none', d); }],
      ['height', 'Рост', Math.round(p.height * 180) + ' см', d => { p.height = Math.max(0.9, Math.min(1.1, +(p.height + d * 0.011).toFixed(3))); }],
      ['build', 'Телосложение', BUILD_NAMES[p.build], d => { p.build = cyc(BUILD, p.build, d); }],
      ['boots', 'Бутсы', `<span class="colordot" style="background:${p.boots}"></span>`, d => { p.boots = cyc(BOOTS, p.boots, d); }],
    ];
    const f = $('edf');
    f.innerHTML = rows.map(([k, label, val, fn]) => `<div class="row" data-k="${k}"><div class="k">${label}</div><div class="val">${fn ? '<span class="arr">◀</span>' : ''}<span>${val}</span>${fn ? '<span class="arr">▶</span>' : ''}</div></div>`).join('') +
      `<div class="btnrow" style="padding:8px"><div class="btn" data-k="rnd">Случайно</div><div class="btn" data-k="reset">Сбросить клуб</div><div class="btn primary" data-k="done">Готово</div></div>`;
    f.querySelectorAll('.row').forEach((el, i) => {
      const fn = rows[i][3];
      if (fn) {
        const ch = d => { fn(d); this.changed(); };
        el._dec = () => ch(-1); el._inc = () => ch(1);
        el.querySelectorAll('.arr')[0].onclick = e => { e.stopPropagation(); ch(-1); };
        el.querySelectorAll('.arr')[1].onclick = e => { e.stopPropagation(); ch(1); };
      }
    });
    const inp = $('edName');
    inp.addEventListener('input', () => {
      p.name = inp.value.trim() || '—';
      $('pvName').textContent = p.name;
      const li = list.querySelector(`.pl[data-i="${this.pi}"] span:last-child`); if (li) li.textContent = p.name;
      clearTimeout(this.nameT); this.nameT = setTimeout(() => { this.buildModel(); this.app.saveClubs(); }, 300);
    });
    f.querySelector('[data-k=rnd]')._ok = () => this.randomize();
    f.querySelector('[data-k=reset]')._ok = () => { resetClub(this.app.clubs, this.club); this.buildModel(); this.render(true); };
    f.querySelector('[data-k=done]')._ok = () => { this.app.saveClubs(); this.app.menu.focus = null; this.app.menu.back(); };
    f.querySelectorAll('.btn').forEach(b => b.onclick = () => b._ok());
    // восстановить фокус
    let el = null;
    if (fk) el = fk.startsWith('pl') ? list.querySelector(`.pl[data-i="${fk.slice(2)}"]`) : (list.querySelector(`[data-k="${fk}"]`) || f.querySelector(`[data-k="${fk}"]`));
    document.querySelectorAll('#menu .focus').forEach(e => e.classList.remove('focus'));
    menu.focus = null;
    menu.setFocus(el || list.querySelector(`.pl[data-i="${this.pi}"]`) || csel, true);
  }

  randomize() {
    const p = this.player, r = a => a[Math.floor(Math.random() * a.length)];
    p.hair = r(HAIR); p.skin = r(SKIN); p.hairColor = r(HAIRC); p.beard = r(BEARD); p.build = r(BUILD); p.boots = r(BOOTS);
    p.height = +(0.93 + Math.random() * 0.15).toFixed(3);
    this.changed();
  }

  back() {
    const f = this.app.menu.focus;
    if (f && $('edf').contains(f)) { this.app.menu.setFocus($('plist').querySelector(`.pl[data-i="${this.pi}"]`)); return true; }
    this.app.saveClubs();
    return false;
  }

  update(dt, time) {
    if (!this.model) return;
    this.rot += dt * 0.35;
    this.model.root.rotation.y = this.rot;
    const anim = this.pi === 0 ? 'gk_idle' : (Math.floor(time / 5) % 3 === 2 ? 'celebrate' : 'idle');
    this.model.pose({ anim, animT: time, phase: 0, speed: 0, time, celeb: 3, look: 0 }, dt);
  }
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
