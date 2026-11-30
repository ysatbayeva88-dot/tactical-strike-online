// HUD как в ТВ-трансляции: табло со счётом и временем, баннеры, метки игроков, радар.
import * as THREE from 'three';
import { HL, HW } from './pitch.js';

const $ = id => document.getElementById(id);
const _v = new THREE.Vector3();

export class Hud {
  constructor() {
    this.el = $('hud');
    this.bannerT = 0;
    this.markers = {};
    this.radar = $('radar').getContext('2d');
    this.radarT = 0;
  }
  show(on) { this.el.classList.toggle('on', on); }
  setTeams(m) {
    const [a, b] = m.teams;
    $('tmH').firstChild.textContent = a.club.short; $('tmA').firstChild.textContent = b.club.short;
    $('barH').style.background = a.kit.shirt; $('barA').style.background = b.kit.shirt;
    this.colors = [a.kit.shirt, b.kit.shirt];
    this.score([0, 0]);
  }
  score(s) { $('gH').textContent = s[0]; $('gA').textContent = s[1]; }
  clock(m) {
    const c = m.clockText();
    $('clock').textContent = c.t;
    $('halfLbl').textContent = m.half === 1 ? '1Т' : '2Т';
    const ad = $('added');
    if (c.add) { ad.style.display = 'block'; ad.textContent = c.add; } else ad.style.display = 'none';
  }
  banner(text, sub = '', opts = {}) {
    const b = $('banner');
    $('bt').textContent = text; $('bs').textContent = sub;
    b.className = 'on' + (opts.goal ? ' goal' : '');
    if (opts.color) b.style.setProperty('--gc', opts.color);
    this.bannerT = opts.dur || 1.8;
  }
  replay(on) { $('replayTag').classList.toggle('on', on); if (on) { this.bannerT = 0; $('banner').className = ''; } }

  // ctrl: [{slot, p, color}]
  update(dt, m, cam) {
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').className = ''; }
    if (!m) return;
    this.clock(m);
    // метки управляемых игроков
    const box = $('markers'), W = box.clientWidth, H = box.clientHeight;
    const seen = new Set();
    const info = [];
    for (const t of m.teams) for (const slot of t.humans) {
      const p = t.ctrl[slot];
      if (!p) continue;
      seen.add(slot);
      let mk = this.markers[slot];
      if (!mk) {
        mk = document.createElement('div'); mk.className = 'mk';
        mk.innerHTML = `<span class="tag" style="background:${slot === 1 ? 'var(--p1)' : 'var(--p2)'}"></span><div class="pw"><i></i></div>`;
        box.appendChild(mk); this.markers[slot] = mk;
      }
      _v.set(p.pos.x, 2.25 * (p.data.height || 1) + p.jumpY, p.pos.z).project(cam);
      const vis = _v.z < 1 && m.state !== 'replay' && m.state !== 'goal';
      mk.style.display = vis ? 'block' : 'none';
      mk.style.left = ((_v.x + 1) / 2 * W) + 'px'; mk.style.top = ((1 - _v.y) / 2 * H) + 'px';
      mk.firstChild.textContent = `P${slot} · ${p.data.name}`;
      const pw = mk.lastChild;
      if (p.charge > 0) { pw.style.display = 'block'; pw.firstChild.style.width = Math.min(100, p.charge * 100) + '%'; }
      else pw.style.display = 'none';
      info.push({ slot, p, t });
    }
    for (const s in this.markers) if (!seen.has(+s)) { this.markers[s].remove(); delete this.markers[s]; }
    // панель внизу
    const ci = $('ctrlInfo');
    const html = info.map(({ slot, p }) => `<div class="pinfo"><div class="pb" style="background:${slot === 1 ? 'var(--p1)' : 'var(--p2)'}">${p.data.number}</div><span class="nm">${p.data.name}</span><div class="stam"><i style="width:${Math.round(p.stamina * 100)}%"></i></div></div>`).join('');
    if (ci._h !== html) { ci.innerHTML = html; ci._h = html; }
    // подсказка на стандартах
    const sp = m.state === 'setpiece' && m.setPiece && !m.setPiece.done ? m.setPiece : null;
    const hint = $('spHint');
    if (sp && sp.taker.human) {
      const n = { kickoff: 'Начальный удар', throw: 'Аут', corner: 'Угловой', goalkick: 'Удар от ворот', free: 'Штрафной' }[sp.type];
      const txt = `P${sp.taker.human} · ${n}: <b>✕</b> пас · <b>□</b> навес/длинный · <b>○</b> удар (держать) · стик — направление`;
      if (hint._t !== txt) { hint.innerHTML = txt; hint._t = txt; }
      hint.style.display = 'block';
    } else hint.style.display = 'none';
    // радар 15 раз в секунду
    this.radarT -= dt;
    if (this.radarT <= 0) { this.radarT = 1 / 15; this.drawRadar(m); }
  }

  drawRadar(m) {
    const g = this.radar, w = 420, h = 272;
    const X = x => (x + HL) / (2 * HL) * w, Z = z => (z + HW) / (2 * HW) * h;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, 9.15 / 105 * w, 0, Math.PI * 2); g.stroke();
    g.strokeRect(0, Z(-20.16), X(-HL + 16.5), Z(20.16) - Z(-20.16));
    g.strokeRect(X(HL - 16.5), Z(-20.16), w - X(HL - 16.5), Z(20.16) - Z(-20.16));
    for (const t of m.teams) {
      for (const p of t.players) {
        g.fillStyle = this.colors[t.i];
        g.beginPath(); g.arc(X(p.pos.x), Z(p.pos.z), p.human ? 9 : 6.5, 0, Math.PI * 2); g.fill();
        g.lineWidth = p.human ? 3 : 1.5; g.strokeStyle = p.human ? (p.human === 1 ? '#2f7bff' : '#ff3b4e') : 'rgba(0,0,0,.6)'; g.stroke();
        if (p.human) { g.fillStyle = '#fff'; g.font = '800 13px sans-serif'; g.textAlign = 'center'; g.fillText(p.human, X(p.pos.x), Z(p.pos.z) - 12); }
      }
    }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(m.ball.pos.x), Z(m.ball.pos.z), 5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke();
  }
  fps(v, show) { const e = $('fps'); e.style.display = show ? 'block' : 'none'; if (show) e.textContent = v + ' FPS'; }
  clearMarkers() { for (const s in this.markers) this.markers[s].remove(); this.markers = {}; }
}
