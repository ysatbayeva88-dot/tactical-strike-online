// Матч 11 на 11: игроки, управление людьми, ИИ (позиции, открывания, прессинг),
// вратари, правила (аут, угловой, удар от ворот, офсайд), таймы, голы и запись повтора.
import * as THREE from 'three';
import { HL, HW, GW, GH, PEN_X, PEN_W, BOX_X, BOX_W, BALL_R, clamp, lerp } from './pitch.js';
import { passSpeed, rollTime } from './ball.js';
import { B } from './config.js';
import { PlayerModel, kitFor } from './models.js';

const G = 9.81, DRAG = 0.011;
const FORM = [[0.03, 0], [0.2, -0.68], [0.17, -0.24], [0.17, 0.24], [0.2, 0.68], [0.41, -0.72], [0.36, -0.22], [0.36, 0.22], [0.41, 0.72], [0.56, -0.2], [0.58, 0.2]];
const ROLE = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'];
const DIFF = [
  { react: 0.42, tackle: 0.24, passErr: 0.11, shotErr: 1.1, gk: 0.6, speed: 0.92, decide: 0.6, pressDist: 9, shootP: 0.5 },
  { react: 0.28, tackle: 0.36, passErr: 0.065, shotErr: 0.7, gk: 0.74, speed: 0.98, decide: 0.42, pressDist: 13, shootP: 0.7 },
  { react: 0.17, tackle: 0.48, passErr: 0.035, shotErr: 0.45, gk: 0.84, speed: 1.03, decide: 0.3, pressDist: 18, shootP: 0.85 },
];
const MATE = { react: 0.25, tackle: 0.5, passErr: 0.06, shotErr: 0.7, gk: 0.76, speed: 1.0, decide: 0.4, pressDist: 12, shootP: 0.7 };
const ANIMS = ['idle', 'run', 'kick', 'pass', 'cross', 'tackle', 'slide', 'fall', 'header', 'gk_idle', 'gk_dive', 'gk_hold', 'throw', 'celebrate'];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = clamp(t, 0, 1);
  return [Math.hypot(px - ax - dx * t, pz - az - dz * t), t];
}
// скорость для навесной передачи: горизонтальная с учётом сопротивления
function lobVelocity(dx, dz, T, y0, yT) {
  const d = Math.hypot(dx, dz) || 0.01;
  const vh = (Math.exp(DRAG * d * 0.9) - 1) / (DRAG * 0.9 * T);
  const vy = (yT - y0 + 0.5 * G * T * T) / T * (1 + 0.02 * T);
  return [dx / d * vh, vy, dz / d * vh];
}

class Player {
  constructor(m, team, idx, data, quality) {
    this.m = m; this.team = team; this.idx = idx; this.data = data;
    this.gk = idx === 0; this.role = ROLE[idx];
    this.pos = V(); this.vel = V(); this.facing = 0;
    this.anim = 'idle'; this.animT = 0; this.animT2 = 0; this.phase = Math.random() * 6; this.jumpY = 0; this.vy = 0;
    this.lockT = 0; this.kickCD = 0; this.tackleCD = 0; this.headCD = 0;
    this.human = 0; this.stamina = 1; this.sprint = false;
    this.target = V(); this.runT = 0; this.runTarget = V(); this.offside = false;
    this.decideT = Math.random() * 0.4; this.celeb = 0; this.dive = 0; this.diveH = 0; this.look = 0; this.lean = 0;
    this.buffer = null; this.charge = 0; this.pending = null; this.slideDir = V();
    this.baseSpeed = 6.6 + (data.speed - 75) * 0.025;
    this.model = new PlayerModel(data, kitFor(team.club, team.home, this.gk), { gk: this.gk, quality });
    m.scene.add(this.model.root);
    this.st = {};
  }
  get dir() { return _c.set(Math.sin(this.facing), 0, Math.cos(this.facing)); }
  setAnim(a) { if (this.anim !== a) { this.anim = a; this.animT = 0; this.animT2 = 0; } }
  get hasBall() { return this.m.ball.owner === this; }
  syncModel(dt, time) {
    const r = this.model.root;
    r.position.set(this.pos.x, 0, this.pos.z);
    r.rotation.y = this.facing;
    const st = this.st;
    st.anim = this.anim; st.animT = this.animT; st.animT2 = this.animT2; st.phase = this.phase;
    st.speed = Math.hypot(this.vel.x, this.vel.z); st.sprint = this.sprint; st.lean = this.lean;
    st.time = time; st.celeb = this.celeb; st.dive = this.dive; st.diveH = this.diveH; st.jumpY = this.jumpY;
    st.look = this.look;
    this.model.pose(st, dt);
  }
}

export class Match {
  constructor(o) {
    this.scene = o.scene; this.ball = o.ball; this.input = o.input; this.settings = o.settings;
    this.emit = o.emit || (() => {});
    this.quality = o.quality;
    this.diff = DIFF[clamp(o.settings.difficulty ?? 1, 0, 2)];
    this.teams = [0, 1].map(i => ({
      i, club: o.clubs[i], home: i === 0 || o.clubs[0].id === o.clubs[1].id ? i === 0 : true,
      humans: o.humans[i] || [], players: [], side: i === 0 ? 1 : -1, ctrl: {}, lastSwitch: {},
    }));
    // если формы одного цвета — гости играют в выездной
    const c0 = this.teams[0].club.kit[0], c1 = this.teams[1].club.kit[0];
    this.teams[1].home = !(colorDist(c0, c1) < 0.35);
    for (const t of this.teams) {
      t.kit = kitFor(t.club, t.home, false);
      t.players = t.club.players.map((d, k) => new Player(this, t, k, d, o.quality));
      t.ai = t.humans.length ? MATE : this.diff;
    }
    this.all = [...this.teams[0].players, ...this.teams[1].players];
    this.score = [0, 0]; this.half = 1; this.clock = 0; this.halfLen = (o.settings.half || 3) * 60;
    this.added = 4 + Math.random() * 10;
    this.stats = { shots: [0, 0], onTarget: [0, 0], poss: [0.01, 0.01], passes: [0, 0] };
    this.time = 0; this.state = 'intro'; this.stateT = 0;
    this.lastTouch = null; this.possTeam = 0;
    this.pendingPass = null; this.shot = null; this.setPiece = null;
    this.rec = []; this.recT = 0; this.replay = null;
    this.path = []; this.slowmo = 1;
    this.rings = {};
    for (const s of [1, 2]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: s === 1 ? 0x2f7bff : 0xff3b4e, transparent: true, opacity: 0.9, depthWrite: false }));
      ring.renderOrder = 2; ring.visible = false; this.scene.add(ring);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 3).rotateX(Math.PI / 2).translate(0, 0, 0.95), ring.material);
      ring.add(arrow);
      this.rings[s] = ring;
    }
    // подсветка игрока, которому пойдёт пас (видна до нажатия)
    this.passMarks = {};
    for (const s of [1, 2]) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 4).rotateX(Math.PI), mat); cone.position.y = 3.0; cone.renderOrder = 5;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.75, depthWrite: false }));
      ring.position.y = 0.035; ring.renderOrder = 2;
      g.add(cone, ring); g.visible = false; g.cone = cone; this.scene.add(g); this.passMarks[s] = g;
    }
    this.aim = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 4).translate(0, 2.4, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
    this.aim.visible = false; this.scene.add(this.aim);
    for (const t of this.teams) t.humans.forEach(s => { t.ctrl[s] = null; t.lastSwitch[s] = 0; });
    this.kickoffTeam = 0;
    this.setupKickoff(0, true);
  }

  dispose() {
    for (const p of this.all) { this.scene.remove(p.model.root); }
    for (const s in this.rings) this.scene.remove(this.rings[s]);
    for (const s in this.passMarks) this.scene.remove(this.passMarks[s]);
    this.scene.remove(this.aim);
    this.ball.owner = null;
  }

  // «Лёгкое» управление (по умолчанию): все помощи для команд людей включены
  get easy() { return this.settings.control !== 'normal'; }
  easyFor(t) { return this.easy && t.humans.length > 0; }

  // ---------- координаты команды ----------
  u(t, x) { return (x * t.side + HL) / (2 * HL); }
  xOf(t, u) { return t.side * HL * (2 * u - 1); }
  zOf(t, v) { return v * t.side * 30; }
  oppOf(t) { return this.teams[1 - t.i]; }
  attackGoal(t) { return _b.set(t.side * HL, 0, 0); }
  humanTeam(slot) { return this.teams.find(t => t.humans.includes(slot)); }

  offsideU(t) {
    const o = this.oppOf(t);
    const us = o.players.map(p => this.u(t, p.pos.x)).sort((a, b) => b - a);
    return Math.max(us[1] ?? 0.5, this.u(t, this.ball.pos.x), 0.5);
  }

  // ---------- расстановки ----------
  setupKickoff(teamIdx, first) {
    this.ball.owner = null;
    this.ball.place(0, 0);
    this.kickoffTeam = teamIdx;
    for (const t of this.teams) {
      t.players.forEach((p, k) => {
        let [u, v] = FORM[k];
        u = Math.min(u * 0.85, 0.455);
        if (t.i !== teamIdx && Math.hypot(this.xOf(t, u), this.zOf(t, v)) < 10.5) u = 0.5 - 10.5 / 105;
        p.pos.set(this.xOf(t, u), 0, this.zOf(t, v));
        p.vel.set(0, 0, 0); p.facing = t.side > 0 ? Math.PI / 2 : -Math.PI / 2;
        p.spTarget = [p.pos.x, p.pos.z];
        p.lockT = 0; p.setAnim(p.gk ? 'gk_idle' : 'idle'); p.offside = false; p.runT = 0; p.pending = null; p.buffer = null; p.jumpY = 0;
      });
    }
    const t = this.teams[teamIdx];
    const st = t.players[10], st2 = t.players[9];
    st.pos.set(-t.side * 0.4, 0, 0.2); st2.pos.set(-t.side * 1.6, 0, -6);
    st.spTarget = [st.pos.x, st.pos.z]; st2.spTarget = [st2.pos.x, st2.pos.z];
    this.setPiece = { type: 'kickoff', team: t, taker: st, spot: st.pos.clone(), wait: first ? 2.2 : 1.4 };
    this.state = 'setpiece'; this.stateT = 0;
    this.assignTaker();
    this.pendingPass = null; this.shot = null; this.lastTouch = null;
  }

  assignTaker() {
    const sp = this.setPiece, t = sp.team;
    if (t.humans.length) {
      const s = t.humans[0];
      for (const o of t.humans) if (t.ctrl[o] === sp.taker && o !== s) t.ctrl[o] = null;
      this.setCtrl(t, s, sp.taker);
    }
    for (const tt of this.teams) for (const s of tt.humans) if (!tt.ctrl[s] || (tt.ctrl[s] === sp.taker && tt !== t)) this.setCtrl(tt, s, this.bestSwitch(tt, s));
  }

  setCtrl(t, slot, p) {
    const old = t.ctrl[slot];
    if (old === p) return;
    if (old) old.human = 0;
    for (const s of t.humans) if (s !== slot && t.ctrl[s] === p) { t.ctrl[s] = old; if (old) old.human = s; }
    t.ctrl[slot] = p; if (p) p.human = slot;
    t.lastSwitch[slot] = this.time;
  }

  // ближайший к мячу (не вратарь, не у другого игрока)
  bestSwitch(t, slot, dirX = 0, dirZ = 0) {
    const b = this.ball.pos;
    const cur = t.ctrl[slot];
    let best = null, bs = Infinity;
    for (const p of t.players) {
      if (p.gk && !p.hasBall) continue;
      if (p.human && p.human !== slot) continue;
      let s = Math.hypot(p.pos.x - b.x, p.pos.z - b.z);
      if (dirX || dirZ) {
        const from = cur || p;
        const dx = p.pos.x - from.pos.x, dz = p.pos.z - from.pos.z, d = Math.hypot(dx, dz) || 1;
        const cos = (dx * dirX + dz * dirZ) / d;
        if (p === cur) continue;
        s = s * 0.5 - cos * 20 + d * 0.2;
      }
      if (s < bs) { bs = s; best = p; }
    }
    return best;
  }

  // ---------- главный цикл ----------
  update(dt) {
    if (this.state === 'replay') return this.updateReplay(dt);
    this.time += dt; this.stateT += dt;
    const ball = this.ball;
    // траектория мяча для ИИ
    if (this.shot && this.time - this.shot.t > 3) this.shot = null;
    this.computePath();
    this.humanInput(dt);
    for (const p of this.all) this.ai(p, dt);
    this.integrate(dt);
    this.ballLogic(dt);
    if (!ball.owner) ball.step(dt);
    this.contacts(dt);
    this.rules(dt);
    this.updateRings();
    if (this.state === 'play' || this.state === 'setpiece') {
      this.clock += dt;
      if (ball.owner) this.stats.poss[ball.owner.team.i] += dt;
    }
    this.record(dt);
  }

  syncVisuals(dt) {
    for (const p of this.all) p.syncModel(dt, this.time);
    this.ball.sync(dt);
  }

  computePath() {
    const b = this.ball, path = this.path;
    path.length = 0;
    if (b.owner) return;
    let x = b.pos.x, y = b.pos.y, z = b.pos.z, vx = b.vel.x, vy = b.vel.y, vz = b.vel.z;
    const dt = 0.05;
    for (let t = 0; t <= 3.0; t += dt) {
      path.push({ t, x, y, z });
      if (y > BALL_R + 0.01 || vy > 0.01) {
        vy -= G * dt; const k = 1 - DRAG * Math.hypot(vx, vy, vz) * dt; vx *= k; vy *= k; vz *= k;
        x += vx * dt; y += vy * dt; z += vz * dt;
        if (y < BALL_R) { y = BALL_R; if (vy < -1.2) { vy = -vy * 0.58; vx *= 0.86; vz *= 0.86; } else vy = 0; }
      } else {
        const s = Math.hypot(vx, vz);
        if (s > 0.01) { const kk = Math.max(0, s - (0.9 + 0.28 * s) * dt) / s; vx *= kk; vz *= kk; }
        x += vx * dt; z += vz * dt;
      }
    }
  }
  // точка перехвата мяча игроком: [x, z, t]
  intercept(p, maxH = 1.0) {
    const b = this.ball;
    if (b.owner || !this.path.length) return [b.pos.x, b.pos.z, Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) / 7];
    const spd = p.baseSpeed * 1.12;
    for (const q of this.path) {
      if (q.y > maxH + 0.4) continue;
      const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z) - 0.6;
      if (d / spd + 0.12 <= q.t) return [q.x, q.z, q.t];
    }
    const l = this.path[this.path.length - 1];
    return [l.x, l.z, 3 + Math.hypot(l.x - p.pos.x, l.z - p.pos.z) / spd];
  }

  // ---------- управление людьми ----------
  humanInput(dt) {
    const inp = this.input;
    for (const t of this.teams) for (const slot of t.humans) {
      const ev = inp.take(slot);
      let p = t.ctrl[slot];
      if (!p || (p.gk && !p.hasBall && this.state !== 'setpiece')) { p = this.bestSwitch(t, slot); this.setCtrl(t, slot, p); }
      if (!p) continue;
      const stick = inp.stick(slot);
      const dx = stick.x, dz = -stick.y, m = Math.hypot(dx, dz);
      const att = this.ball.owner ? this.ball.owner.team === t : (this.lastTouch ? this.lastTouch.team === t && this.pendingPass : false);
      p._stick = { x: dx, z: dz, m };
      p.sprint = inp.held(slot, B.SPRINT) && p.stamina > 0.05;
      // авто-смена
      if (this.settings.autoSwitch !== false && this.state === 'play' && !p.hasBall && p.lockT <= 0) this.autoSwitch(t, slot);
      p = t.ctrl[slot];
      if (this.state === 'setpiece') { this.humanSetPiece(t, slot, p, ev, dx, dz, m); continue; }
      if (this.state !== 'play') continue;
      // нажатия
      for (const b of ev.presses) {
        if (b === B.SHOT) {
          if (p.hasBall) p.charge = 0.0001;
          else if (!att) this.slide(p, m > 0.2 ? Math.atan2(dx, dz) : p.facing);
          else p.buffer = { type: 'shot', power: 0.6, t: 0.6, dx, dz };
        } else if (b === B.PASS) {
          if (p.hasBall) this.humanPass(p, 'pass', dx, dz, m);
          else if (att) { const o = this.ball.owner; if (o && o.team === t && !o.human) this.aiPassTo(o, p, 'pass'); else p.buffer = { type: 'pass', t: 0.6, dx, dz, m }; }
        } else if (b === B.THROUGH) {
          if (p.hasBall) this.humanPass(p, 'through', dx, dz, m);
          else if (att) { const o = this.ball.owner; if (o && o.team === t && !o.human) this.aiPassTo(o, p, 'through'); else p.buffer = { type: 'through', t: 0.6, dx, dz, m }; }
        } else if (b === B.CROSS) {
          if (p.hasBall) this.humanPass(p, 'cross', dx, dz, m);
          else if (!att || !this.ball.owner) { const n = this.bestSwitch(t, slot, m > 0.3 ? dx / m : 0, m > 0.3 ? dz / m : 0); if (n) this.setCtrl(t, slot, n); p = t.ctrl[slot]; }
          else p.buffer = { type: 'cross', t: 0.6, dx, dz, m };
        } else if (b === B.TACKLE) {
          if (p.hasBall) this.feint(p, dx, dz, m);
          else this.tackle(p);
        } else if (b === B.START) this.emit('pause');
      }
      for (const [b, sec] of ev.releases) {
        if (b === B.SHOT && p.charge > 0) {
          const pw = clamp(sec / 1.0, 0.15, 1);
          p.charge = 0;
          if (p.hasBall) this.shoot(p, pw, dx, dz, m);
        }
      }
      if (p.charge > 0) { p.charge = Math.max(0.0001, inp.holdTime(slot, B.SHOT)); if (!inp.held(slot, B.SHOT)) p.charge = 0; }
      // движение
      if (p.lockT > 0) continue;
      let wx = dx, wz = dz, mm = m;
      if (!att && mm < 0.2 && inp.held(slot, B.PASS) && this.ball.owner) {   // прессинг — подбегаем к владельцу
        const o = this.ball.owner.pos; const og = this.attackGoal(this.oppOf(t));
        _a.set(-og.x, 0, 0).sub(o).normalize().multiplyScalar(-1.2);
        const tx = o.x + (t.side < 0 ? 1.2 : -1.2), tz = o.z;
        wx = tx - p.pos.x; wz = tz - p.pos.z; mm = Math.min(1, Math.hypot(wx, wz) / 2); const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
      } else if (mm < 0.2 && this.pendingPass && this.pendingPass.to === p && !this.ball.owner) {  // помощь при приёме
        const [ix, iz] = this.intercept(p, 1.6); wx = ix - p.pos.x; wz = iz - p.pos.z; const l = Math.hypot(wx, wz);
        if (l > 0.25) { wx /= l; wz /= l; mm = Math.min(1, l / 1.5); } else mm = 0;
        p.facing += angDiff(p.facing, Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z)) * 0.2;
      }
      if (!att && inp.held(slot, B.THROUGH) && this.ball.owner) t.teamPress = this.time + 0.2;
      const sp = (p.sprint ? 1.22 : 0.86) * p.baseSpeed * (0.85 + 0.15 * p.stamina) * (p.hasBall ? 0.93 : 1);
      p.want = mm > 0.05 ? [wx / (Math.hypot(wx, wz) || 1) * sp * mm, wz / (Math.hypot(wx, wz) || 1) * sp * mm] : [0, 0];
    }
  }

  autoSwitch(t, slot) {
    const cur = t.ctrl[slot];
    const b = this.ball;
    if (b.owner && b.owner.team === t) {
      if (!b.owner.human && !b.owner.gk) this.setCtrl(t, slot, b.owner);
      return;
    }
    if (this.pendingPass && this.pendingPass.team === t && !b.owner) return;
    if (cur && (cur.sliding || cur.pending)) return;
    if (this.easy) {
      // по времени до мяча, с гистерезисом: не прыгаем туда-сюда
      if (this.time - t.lastSwitch[slot] < 1.3) return;
      const dc = cur ? Math.hypot(cur.pos.x - b.pos.x, cur.pos.z - b.pos.z) : 99;
      if (dc < 3.5) return;
      const tt = q => this.intercept(q, 1.9)[2] + (q.gk ? 99 : 0) + (q.human && q.human !== slot ? 99 : 0);
      let best = null, bt = Infinity;
      for (const q of t.players) { const v = tt(q); if (v < bt) { bt = v; best = q; } }
      if (!best || best === cur) return;
      const tc = cur ? tt(cur) : 99;
      const stickBusy = cur && cur._stick && cur._stick.m > 0.3;
      if (tc - bt > (stickBusy ? 1.1 : 0.6)) this.setCtrl(t, slot, best);
      return;
    }
    if (this.time - t.lastSwitch[slot] < 0.9) return;
    const best = this.bestSwitch(t, slot);
    if (!best || best === cur) return;
    const dc = cur ? Math.hypot(cur.pos.x - b.pos.x, cur.pos.z - b.pos.z) : 99;
    const db = Math.hypot(best.pos.x - b.pos.x, best.pos.z - b.pos.z);
    if (dc - db > 4 + (cur && cur._stick && cur._stick.m > 0.3 ? 4 : 0)) this.setCtrl(t, slot, best);
  }

  humanSetPiece(t, slot, p, ev, dx, dz, m) {
    const sp = this.setPiece;
    if (!sp || p !== sp.taker) return;
    if (this.stateT < 0.5) return;
    const dirX = m > 0.2 ? dx / m : 0, dirZ = m > 0.2 ? dz / m : 0;
    if (m > 0.2) p.facing += angDiff(p.facing, Math.atan2(dirX, dirZ)) * 0.15;
    for (const b of ev.presses) {
      if (b === B.START) { this.emit('pause'); continue; }
      if (b === B.SHOT) { p.charge = 0.0001; continue; }
      const kind = b === B.PASS ? 'pass' : b === B.THROUGH ? 'through' : b === B.CROSS ? 'cross' : null;
      if (kind) this.takeSetPiece(p, kind, dirX, dirZ, m);
    }
    for (const [b, sec] of ev.releases) if (b === B.SHOT && p.charge > 0) {
      p.charge = 0;
      this.takeSetPiece(p, sp.type === 'goalkick' || sp.type === 'throw' || sp.type === 'corner' ? 'cross' : 'shot', dirX, dirZ, m, clamp(sec, 0.2, 1));
    }
    if (p.charge > 0) p.charge = Math.max(0.0001, this.input.holdTime(slot, B.SHOT));
  }

  // ---------- действия ----------
  humanPass(p, kind, dx, dz, m) {
    const dirX = m > 0.2 ? dx / m : Math.sin(p.facing), dirZ = m > 0.2 ? dz / m : Math.cos(p.facing);
    const t = p.team;
    if (kind === 'cross' && this.inCrossZone(p)) {
      const tgt = this.crossTarget(p, dirX, dirZ);
      return this.doCross(p, tgt.x, tgt.z, tgt.p);
    }
    const hasStick = m > 0.2;
    const tgt = kind !== 'through' && (this.easy || !hasStick) ? this.pickAssist(p, dirX, dirZ, hasStick) : this.pickReceiver(p, dirX, dirZ, kind === 'through');
    // управление сразу переходит к получателю
    if (tgt && p.human && this.settings.autoSwitch !== false) this.setCtrl(t, p.human, tgt);
    if (!tgt) {
      // пас в свободную зону
      const d = kind === 'through' ? 16 : 11;
      return this.doPass(p, null, p.pos.x + dirX * d, p.pos.z + dirZ * d, kind === 'cross' ? 'lob' : 'ground');
    }
    if (kind === 'through') {
      const ad = t.side;
      const lead = clamp(Math.hypot(tgt.pos.x - p.pos.x, tgt.pos.z - p.pos.z) * 0.3, 4, 11);
      const lx = clamp(tgt.pos.x + ad * lead + tgt.vel.x * 0.4, -HL + 1, HL - 1), lz = clamp(tgt.pos.z + tgt.vel.z * 0.6 + dirZ * 2, -HW + 1, HW - 1);
      tgt.runT = 2.2; tgt.runTarget.set(lx, 0, lz);
      return this.doPass(p, tgt, lx, lz, 'through');
    }
    if (this.easy && kind !== 'cross') {
      const [lx, lz] = this.leadPoint(p, tgt);
      return this.doPass(p, tgt, lx, lz, 'ground');
    }
    const lead = 0.35;
    this.doPass(p, tgt, tgt.pos.x + tgt.vel.x * lead, tgt.pos.z + tgt.vel.z * lead, kind === 'cross' ? 'lob' : 'ground');
  }

  // помощь в пасе: ближайший свой в конусе ±45° от стика; без стика — ближайший открытый
  pickAssist(p, dirX, dirZ, hasStick) {
    let best = null, bs = Infinity;
    for (const q of p.team.players) {
      if (q === p) continue;
      const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 2.5 || d > 45) continue;
      const risk = this.laneRisk(p, q.pos.x, q.pos.z);
      let s;
      if (hasStick) {
        const cos = (dx * dirX + dz * dirZ) / d;
        if (cos < 0.7071) continue;                         // конус ±45°
        if (q.gk && cos < 0.95) continue;
        s = d * (1.25 - cos * 0.5) + risk * 6;
      } else {
        if (q.gk) continue;
        s = d + risk * 14 - (dx * p.team.side > 0 ? 2 : 0);  // открытый и чуть вперёд
      }
      if (s < bs) { bs = s; best = q; }
    }
    return best;
  }

  // точка паса с упреждением: туда, где будет партнёр, когда мяч докатится
  leadPoint(p, q) {
    let lx = q.pos.x, lz = q.pos.z;
    const vx = q.human ? q.vel.x * 0.5 : q.vel.x, vz = q.human ? q.vel.z * 0.5 : q.vel.z;
    for (let i = 0; i < 3; i++) {
      const d = Math.hypot(lx - p.pos.x, lz - p.pos.z);
      const T = Math.min(2.2, rollTime(passSpeed(d, 5.5), d) + 0.06);
      let ox = vx * T, oz = vz * T; const ol = Math.hypot(ox, oz);
      if (ol > 6) { ox *= 6 / ol; oz *= 6 / ol; }
      lx = q.pos.x + ox; lz = q.pos.z + oz;
    }
    return [clamp(lx, -HL + 1, HL - 1), clamp(lz, -HW + 1, HW - 1)];
  }

  // кому сейчас пойдёт пас (для подсветки)
  previewReceiver(p) {
    const st = p._stick || { x: 0, z: 0, m: 0 };
    const has = st.m > 0.2;
    const dx = has ? st.x / st.m : Math.sin(p.facing), dz = has ? st.z / st.m : Math.cos(p.facing);
    return this.easy || !has ? this.pickAssist(p, dx, dz, has) : this.pickReceiver(p, dx, dz, false);
  }

  pickReceiver(p, dirX, dirZ, through) {
    let best = null, bs = -Infinity;
    for (const q of p.team.players) {
      if (q === p) continue;
      const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 3 || d > 55) continue;
      const cos = (dx * dirX + dz * dirZ) / d;
      if (cos < 0.45) continue;
      if (q.gk && cos < 0.9) continue;
      let s = cos * 3 - d / 30 - this.laneRisk(p, q.pos.x, q.pos.z) * 0.6;
      if (through) s += (dx * p.team.side) / 20;
      if (s > bs) { bs = s; best = q; }
    }
    return best;
  }

  laneRisk(p, tx, tz) {
    const o = this.oppOf(p.team);
    let risk = 0;
    for (const q of o.players) {
      const [d, f] = segDist(q.pos.x, q.pos.z, p.pos.x, p.pos.z, tx, tz);
      const len = Math.hypot(tx - p.pos.x, tz - p.pos.z);
      const allow = 1.2 + f * len * 0.1;
      if (d < allow) risk += 1 - d / allow;
    }
    return risk;
  }

  inCrossZone(p) {
    const u = this.u(p.team, p.pos.x);
    return u > 0.68 && (Math.abs(p.pos.z) > 11 || u > 0.86);
  }
  crossTarget(p, dirX, dirZ) {
    const t = p.team, gx = t.side * HL;
    // лучший атакующий в штрафной
    let best = null, bs = -Infinity;
    for (const q of t.players) {
      if (q === p || q.gk) continue;
      const u = this.u(t, q.pos.x);
      if (u < 0.75) continue;
      const s = -Math.abs(q.pos.z) * 0.1 + u * 4 - this.nearestOpp(q, t)[1] * -0.3;
      if (s > bs) { bs = s; best = q; }
    }
    let x = gx - t.side * (8 + Math.random() * 4), z = clamp(-p.pos.z * 0.15, -6, 6);
    if (best) { x = clamp(best.pos.x + t.side * 1.5, -HL + 3, HL - 3); z = clamp(best.pos.z, -12, 12); if (Math.abs(gx - x) < 4) x = gx - t.side * 5; }
    z += dirZ * 3 * Math.sign(t.side);
    return { x, z, p: best };
  }

  nearestOpp(p, t) {
    let best = null, bd = Infinity;
    for (const q of this.oppOf(t || p.team).players) { const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (d < bd) { bd = d; best = q; } }
    return [best, bd];
  }

  // отложенный удар — синхронно с замахом в анимации
  queueKick(p, anim, delay, fn) {
    p.setAnim(anim); p.pending = { t: delay, fn };
    p.lockT = Math.max(p.lockT, delay + 0.1);
  }
  release(p) {
    const b = this.ball;
    if (b.owner === p) b.owner = null;
    p.kickCD = 0.32; this.lastTouch = p;
    b.pos.y = Math.max(b.pos.y, BALL_R);
    for (const q of this.all) q.offside = false;
  }
  markOffside(p) {
    if (!this.settings.offside) return;
    const t = p.team, lineU = this.offsideU(t), bu = this.u(t, this.ball.pos.x);
    for (const q of t.players) {
      if (q === p) continue;
      const qu = this.u(t, q.pos.x);
      q.offside = qu > 0.5 && qu > lineU + 0.003 && qu > bu + 0.003;
    }
  }

  doPass(p, to, tx, tz, kind) {
    let err = (1 - (p.data.passing || 75) / 100) * 0.12 + (p.human ? 0.01 : p.team.ai.passErr);
    const easy = this.easyFor(p.team) && kind !== 'lob';
    if (easy) err *= 0.15;
    const pressure = this.nearestOpp(p)[1] < 2 ? 1.6 : 1;
    this.queueKick(p, kind === 'lob' ? 'cross' : 'pass', easy ? 0.06 : 0.1, () => {
      if (this.ball.owner !== p) return;
      const b = this.ball;
      let dx = tx - b.pos.x, dz = tz - b.pos.z;
      const d = Math.hypot(dx, dz) || 0.1;
      const a = Math.atan2(dx, dz) + gauss() * err * pressure;
      const ux = Math.sin(a), uz = Math.cos(a);
      this.markOffside(p);
      this.release(p);
      if (kind === 'lob') {
        const T = 0.9 + d / 24;
        const [vx, vy, vz] = lobVelocity(ux * d, uz * d, T, b.pos.y, 0.4);
        b.kick(vx, vy, vz, 0);
      } else {
        const arrive = kind === 'through' ? 4.5 : easy ? (d > 22 ? 7 : 5.5) : 4.8;
        const v = clamp(passSpeed(d, arrive) * (1 + gauss() * err), easy ? 5 : 6, 32);
        b.kick(ux * v, d > 25 ? 0.6 : 0, uz * v, 0);
      }
      this.pendingPass = { from: p, to, team: p.team, t: this.time, kind, easy, sx: b.pos.x, sz: b.pos.z };
      this.stats.passes[p.team.i]++;
      this.emit('kick', { power: 0.35, p });
      if (to && to.team.humans.length && this.settings.autoSwitch !== false) {
        if (!to.human) {
          const slot = p.human || to.team.humans.find(s => to.team.ctrl[s] === p) || to.team.humans.find(s => to.team.ctrl[s] && !to.team.ctrl[s].hasBall) || 0;
          if (slot) this.setCtrl(to.team, slot, to);
        }
      }
    });
  }

  doCross(p, tx, tz, to) {
    this.queueKick(p, 'cross', 0.14, () => {
      if (this.ball.owner !== p) return;
      const b = this.ball;
      const err = p.human ? 1.2 : 2;
      tx += gauss() * err; tz += gauss() * err;
      const dx = tx - b.pos.x, dz = tz - b.pos.z, d = Math.hypot(dx, dz);
      const T = 1.0 + d / 30;
      const [vx, vy, vz] = lobVelocity(dx, dz, T, b.pos.y, 1.7);
      this.markOffside(p);
      this.release(p);
      // подкрутка внутрь — к воротам
      const side = p.team.side;
      const curl = (dz * side > 0 ? -1 : 1) * 4;
      b.kick(vx, vy, vz, curl);
      this.pendingPass = { from: p, to, team: p.team, t: this.time, kind: 'cross' };
      this.emit('kick', { power: 0.6, p });
    });
  }

  shoot(p, power, dx, dz, m) {
    const t = p.team, side = t.side;
    const gx = side * HL;
    const err = (p.human ? 0.45 : t.ai.shotErr) * (1.25 - (p.data.shot || 70) / 100) * (this.nearestOpp(p)[1] < 1.8 ? 1.5 : 1);
    // прицел: стик поперёк — к штанге, иначе дальний угол от вратаря
    const gk = this.oppOf(t).players[0];
    let aimZ;
    if (m > 0.25) aimZ = clamp(dz / m * 1.4, -1, 1) * (GW - 0.45);
    else aimZ = (gk.pos.z > p.pos.z * 0.2 ? -1 : 1) * (GW - 0.6);
    if (m > 0.25 && Math.abs(dz / m) < 0.3) aimZ = (gk.pos.z > 0 ? -1 : 1) * (GW - 0.7) * 0.8;
    // лёгкое управление: стик примерно в сторону ворот (±60°) или не тронут — точно в створ, в угол подальше от вратаря
    let assist = false;
    if (this.easyFor(t)) {
      const tx = gx - p.pos.x, tz = -p.pos.z, tl = Math.hypot(tx, tz) || 1;
      const cosG = m > 0.25 ? (dx * tx + dz * tz) / (m * tl) : 1;
      if (cosG > 0.5) {
        assist = true;
        const lat = m > 0.25 ? dz / m : 0;
        const sideZ = Math.abs(lat) > 0.22 ? Math.sign(lat) : (gk.pos.z > p.pos.z * 0.15 ? -1 : 1);
        aimZ = sideZ * (GW - 1.15);
      }
    }
    const dist = Math.hypot(gx - p.pos.x, aimZ - p.pos.z);
    let aimY = 0.35 + power * 1.25 + Math.max(0, power - 0.82) * 5 * Math.random();
    if (dist < 12) aimY *= 0.75;
    if (assist) aimY = Math.min(aimY, 1.9);
    // подкрутка: если стик отклонён вбок от направления удара
    const sx = gx - p.pos.x, sz = aimZ - p.pos.z, sl = Math.hypot(sx, sz) || 1;
    const rx = -sz / sl, rz = sx / sl;   // «право» относительно удара
    const lat = m > 0.25 && !assist ? (dx * rx + dz * rz) / m : 0;
    const S = 16 + power * 17 * (0.85 + (p.data.shot || 70) / 600);
    this.queueKick(p, 'kick', 0.15, () => {
      if (this.ball.owner !== p) return;
      const b = this.ball;
      const e2 = assist ? err * 0.8 : err;
      let tz = aimZ + gauss() * e2 * 1.3, ty = Math.max(0.15, aimY + gauss() * e2 * 0.6);
      if (assist) { tz = clamp(tz, -GW + 0.35, GW - 0.35); ty = Math.min(ty, GH - 0.3); }
      const d = Math.hypot(gx - b.pos.x, tz - b.pos.z);
      const T = (Math.exp(DRAG * d) - 1) / (DRAG * S);
      const spin = -lat * 18;
      // смещение от эффекта Магнуса компенсируем прицелом
      const shift = 0.5 * 0.0042 * Math.abs(spin) * S * T * T * Math.sign(-spin);
      const ex = gx - b.pos.x, ez = (tz - shift * (rz)) - b.pos.z, el = Math.hypot(ex, ez);
      const vy = (ty - b.pos.y + 0.5 * G * T * T) / T;
      this.release(p);
      b.kick(ex / el * S, Math.min(vy, S * 0.6), ez / el * S, spin);
      this.pendingPass = null;
      this.onShot(p, power);
      this.emit('kick', { power: 0.6 + power * 0.4, p, shot: true });
    });
  }

  onShot(p, power) {
    const t = p.team, o = this.oppOf(t), gk = o.players[0];
    this.stats.shots[t.i]++;
    this.shot = { by: p, team: t, t: this.time };
    // прогноз: где мяч пересечёт линию ворот
    const b = this.ball;
    let x = b.pos.x, y = b.pos.y, z = b.pos.z, vx = b.vel.x, vy = b.vel.y, vz = b.vel.z, tt = 0;
    const gx = t.side * HL; const dt = 0.01;
    while (tt < 3 && (gx - x) * t.side > 0) {
      vy -= G * dt; const k = 1 - DRAG * Math.hypot(vx, vy, vz) * dt; vx *= k; vy *= k; vz *= k;
      vz += 0.0042 * (b.spin.x * vy - b.spin.y * vx) * dt; vx += 0.0042 * (b.spin.y * vz) * dt;
      x += vx * dt; y += vy * dt; z += vz * dt; tt += dt;
      if (y < BALL_R) { y = BALL_R; vy = Math.abs(vy) > 1.2 ? -vy * 0.58 : 0; }
    }
    const onTarget = Math.abs(z) < GW - 0.05 && y < GH - 0.05 && tt < 3;
    if (onTarget) this.stats.onTarget[t.i]++;
    const ai = o.ai;
    const reach = Math.abs(z - gk.pos.z), speed = b.vel.length();
    const corner = Math.abs(z) / GW;
    let p_save = ai.gk + 0.08 - Math.max(0, speed - 20) * 0.022 - Math.max(0, reach - 1.2) * 0.12 - corner * 0.12 + (y > 1.8 && corner > 0.7 ? -0.1 : 0);
    if (Math.hypot(gx - p.pos.x, p.pos.z) > 25) p_save += 0.15;
    p_save = clamp(p_save, 0.08, 0.95);
    const result = !onTarget ? 'none' : Math.random() < p_save ? (speed < 21 && reach < 1.6 && Math.random() < 0.65 ? 'catch' : 'parry') : 'miss';
    gk.plan = { z: clamp(z, -GW - 0.6, GW + 0.6), y, t: this.time + tt, react: this.time + ai.react * (0.7 + Math.random() * 0.6), result, onTarget };
  }

  aiPassTo(o, p, kind) {
    if (o.pending || o.lockT > 0) return;
    if (kind === 'through') {
      const lx = clamp(p.pos.x + p.team.side * 7, -HL + 1, HL - 1), lz = p.pos.z;
      p.runT = 2; p.runTarget.set(lx, 0, lz);
      this.doPass(o, p, lx, lz, 'through');
    } else this.doPass(o, p, p.pos.x + p.vel.x * 0.35, p.pos.z + p.vel.z * 0.35, 'ground');
  }

  slide(p, ang) {
    if (p.lockT > 0 || p.tackleCD > 0 || p.gk) return;
    p.setAnim('slide'); p.lockT = 1.05; p.tackleCD = 1.4;
    p.facing = ang;
    p.slideDir.set(Math.sin(ang), 0, Math.cos(ang));
    const sp = Math.max(7.5, Math.hypot(p.vel.x, p.vel.z) + 2);
    p.vel.set(p.slideDir.x * sp, 0, p.slideDir.z * sp);
    p.sliding = true; p.slideHit = false;
    this.emit('slide', { p });
  }

  tackle(p) {
    if (p.lockT > 0 || p.tackleCD > 0) return;
    p.setAnim('tackle'); p.lockT = 0.35; p.tackleCD = 0.7;
    const o = this.ball.owner;
    if (!o || o.team === p.team) return;
    const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    const bd = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
    if (d > 1.9 && bd > 1.5) return;
    const front = (dx * Math.sin(p.facing) + dz * Math.cos(p.facing)) / (d || 1);
    if (o.pending && this.easyFor(o.team)) { p.lockT = 0.5; this.emit('tackle', { p, ok: false }); return; }   // замах паса не прерываем
    let chance = (p.human ? 0.62 : p.team.ai.tackle) - (o.human && this.easyFor(o.team) ? 0.15 : 0) + (front > 0.5 ? 0.1 : -0.22) - (o.feintT > 0 ? 0.5 : 0) + ((p.data.speed || 70) - 75) * 0.002;
    if (Math.random() < chance) {
      this.ball.owner = null; this.lastTouch = p;
      if (Math.random() < 0.5) { this.ball.owner = p; this.possTeam = p.team.i; this.gainBall(p); }
      else {
        const a = p.facing + rnd(0.6), v = 3 + Math.random() * 4;
        this.ball.kick(Math.sin(a) * v, 0, Math.cos(a) * v, 0);
      }
      o.lockT = 0.4; o.vel.multiplyScalar(0.3);
      this.emit('tackle', { p, ok: true });
    } else {
      p.lockT = 0.6;
      this.emit('tackle', { p, ok: false });
    }
  }

  feint(p, dx, dz, m) {
    if (p.lockT > 0) return;
    const a = m > 0.2 ? Math.atan2(dx, dz) : p.facing + (Math.random() < 0.5 ? 1.2 : -1.2);
    p.feintT = 0.45; p.facing = a;
    const sp = p.baseSpeed * 1.25;
    p.vel.set(Math.sin(a) * sp, 0, Math.cos(a) * sp);
    this.emit('feint', { p });
  }

  // ---------- ИИ ----------
  ai(p, dt) {
    p.kickCD = Math.max(0, p.kickCD - dt); p.tackleCD = Math.max(0, p.tackleCD - dt); p.headCD = Math.max(0, p.headCD - dt);
    p.runT = Math.max(0, p.runT - dt); p.feintT = Math.max(0, (p.feintT || 0) - dt);
    if (p.buffer) { p.buffer.t -= dt; if (p.buffer.t <= 0) p.buffer = null; }
    if (p.pending) { p.pending.t -= dt; if (p.pending.t <= 0) { const f = p.pending.fn; p.pending = null; f(); } }
    if (this.state === 'goal' || this.state === 'halftime' || this.state === 'fulltime') return this.aiCelebrate(p, dt);
    if (this.state === 'setpiece') return this.aiSetPiece(p, dt);
    if (this.state !== 'play') { p.want = [0, 0]; return; }
    if (p.human) {
      if (p.gk && p.hasBall) { p.hh = (p.hh || 0) + dt; if (p.hh < 3.5) return; }
      else { p.hh = 0; return; }
    }
    if (p.lockT > 0) { p.want = [0, 0]; return; }
    const b = this.ball, t = p.team;
    if (p.gk) return this.aiGK(p, dt);
    const owner = b.owner;
    if (owner === p) return this.aiCarrier(p, dt);
    if (owner && owner.team === t) return this.aiSupport(p, dt);
    if (owner) return this.aiDefend(p, dt);
    return this.aiLoose(p, dt);
  }

  moveTo(p, x, z, speedK = 1, arrive = 1.2) {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { p.want = [0, 0]; p.sprint = false; return d; }
    const ai = p.team.ai;
    const maxS = p.baseSpeed * ai.speed * (0.85 + 0.15 * p.stamina);
    let s = Math.min(maxS * speedK, d / arrive * maxS * 0.7 + 0.6);
    p.sprint = s > maxS * 0.95 && p.stamina > 0.1;
    if (p.sprint) s = Math.min(s * 1.0, maxS * 1.2);
    p.want = [dx / d * s, dz / d * s];
    return d;
  }

  formationTarget(p, attacking) {
    const t = p.team, [bu0, bv0] = FORM[p.idx];
    const bu = this.u(t, this.ball.pos.x), bv = this.ball.pos.z / (t.side * 30);
    let u, v;
    if (attacking) {
      u = bu0 + 0.1 + (bu - 0.38) * 0.55 + (p.role === 'FW' ? 0.06 : 0);
      v = bv0 * 1.1 + bv * 0.12;
      if (p.role === 'DF') u = Math.min(u, bu - 0.02, 0.58);
    } else {
      u = bu0 * 0.9 + (bu - 0.5) * 0.42 + 0.04;
      v = bv0 * 0.78 + bv * 0.3;
      if (p.role === 'DF') u = Math.max(0.05, Math.min(u, bu - 0.03));
      if (p.role === 'FW') u = Math.max(u, 0.42);
    }
    u = clamp(u, 0.04, 0.93); v = clamp(v, -1.05, 1.05);
    if (attacking && p.role !== 'DF') u = Math.min(u, this.offsideU(t) - 0.008);
    return [this.xOf(t, u), this.zOf(t, v)];
  }

  aiSupport(p, dt) {
    const t = p.team, b = this.ball;
    let [x, z] = this.formationTarget(p, true);
    if (p.runT > 0) { x = p.runTarget.x; z = p.runTarget.z; }
    else {
      // открываемся: не стоим рядом с владельцем
      const o = b.owner;
      const d = Math.hypot(x - o.pos.x, z - o.pos.z);
      if (d < 7) { const k = 7 / (d || 1); x = o.pos.x + (x - o.pos.x) * k; z = o.pos.z + (z - o.pos.z) * k; }
      // иногда рывок за спину защитникам
      if ((p.role === 'FW' || (p.role === 'MF' && Math.abs(FORM[p.idx][1]) > 0.5)) && Math.random() < dt * 0.18) {
        const lineX = this.xOf(t, this.offsideU(t));
        p.runT = 2.4; p.runTarget.set(clamp(lineX + t.side * 9, -HL + 4, HL - 4), 0, clamp(p.pos.z + rnd(6), -HW + 3, HW - 3));
      }
    }
    x = clamp(x, -HL + 1, HL - 1); z = clamp(z, -HW + 1, HW - 1);
    this.moveTo(p, x, z, p.runT > 0 ? 1.2 : 0.75);
    p.lookAtBall = true;
  }

  aiDefend(p, dt) {
    const t = p.team, o = this.ball.owner, ai = t.ai;
    // назначаем прессингующих раз в 0.3 с
    if (!t.pressT || this.time > t.pressT) {
      t.pressT = this.time + 0.3;
      const cand = t.players.filter(q => !q.gk && !q.human).map(q => [q, Math.hypot(q.pos.x - o.pos.x, q.pos.z - o.pos.z)]).sort((a, b) => a[1] - b[1]);
      let n = 1;
      const hum = t.players.filter(q => q.human).map(q => Math.hypot(q.pos.x - o.pos.x, q.pos.z - o.pos.z));
      if (hum.length && Math.min(...hum) < (cand[0] ? cand[0][1] : 99)) n = 0;
      if ((t.teamPress && this.time < t.teamPress) || (!t.humans.length && this.diff === DIFF[2] && this.u(this.oppOf(t), o.pos.x) > 0.6)) n++;
      t.pressers = new Set(cand.slice(0, n).filter(c => c[1] < ai.pressDist + 10).map(c => c[0]));
    }
    if (t.pressers && t.pressers.has(p)) {
      const og = -t.side * HL;
      const gx = og - o.pos.x, gz = -o.pos.z, gl = Math.hypot(gx, gz) || 1;
      const close = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z);
      const off = close > 4 ? 1.6 : 0.9;
      this.moveTo(p, o.pos.x + gx / gl * off + o.vel.x * 0.25, o.pos.z + gz / gl * off + o.vel.z * 0.25, close > 5 ? 1.2 : 0.9, 0.6);
      const easyCarrier = o.human && this.easyFor(o.team) ? 0.55 : 1;
      if (close < 1.6 && p.tackleCD <= 0 && Math.random() < dt * (0.8 + (1 - ai.react) * 1.2) * easyCarrier) {
        if (Math.random() < 0.15 && close < 1.4) this.slide(p, Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z));
        else { p.facing = Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z); this.tackle(p); }
      }
      return;
    }
    let [x, z] = this.formationTarget(p, false);
    // опека: защитник встаёт между ближайшим нападающим и воротами
    if (p.role === 'DF' || p.role === 'MF') {
      let mark = null, md = 9;
      for (const q of this.oppOf(t).players) {
        if (q === o || q.gk) continue;
        const d = Math.hypot(q.pos.x - x, q.pos.z - z);
        if (d < md) { md = d; mark = q; }
      }
      if (mark) {
        const og = -t.side * HL;
        const gx = og - mark.pos.x, gz = -mark.pos.z, gl = Math.hypot(gx, gz) || 1;
        const k = p.role === 'DF' ? 0.75 : 0.45;
        x = lerp(x, mark.pos.x + gx / gl * 1.6, k); z = lerp(z, mark.pos.z + gz / gl * 1.6, k);
      }
    }
    this.moveTo(p, x, z, 0.95);
  }

  aiLoose(p, dt) {
    const t = p.team;
    // кто бежит к мячу: адресат паса или лучший перехватчик
    if (!t.chaseT || this.time > t.chaseT) {
      t.chaseT = this.time + 0.15;
      let best = null, bt = Infinity, hb = Infinity;
      for (const q of t.players) {
        if (q.gk) continue;
        const [, , tt] = this.intercept(q, 1.9);
        if (q.human) { hb = Math.min(hb, tt); continue; }
        if (tt < bt) { bt = tt; best = q; }
      }
      const pp = this.pendingPass;
      if (pp && pp.team === t && pp.to && !pp.to.human && !pp.to.gk) best = pp.to;
      t.chaser = best; t.chaserT = bt; t.humanT = hb;
      // вторая команда бежит только если успевает
      t.chaseOk = !(hb < bt - 0.25);
    }
    const o = this.oppOf(t);
    if (t.chaser === p && t.chaseOk) {
      const otherT = Math.min(o.chaserT ?? 9, o.humanT ?? 9);
      const pp = this.pendingPass;
      const ours = pp && pp.team === t;
      const easyPass = pp && pp.easy && pp.team !== t && pp.to && this.time - pp.t < 2.5;
      if (easyPass) {
        const recT = this.intercept(pp.to, 1.6)[2];
        if (t.chaserT > recT - 0.35 && Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z) > 2.5) { const [x, z] = this.formationTarget(p, false); this.moveTo(p, x, z, 0.9); return; }
      }
      if (ours || t.chaserT < otherT + 0.5 || Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z) < 8) {
        const [ix, iz] = this.intercept(p, 1.9);
        this.moveTo(p, ix, iz, 1.25, 0.4);
        return;
      }
    }
    const att = this.lastTouch && this.lastTouch.team === t && this.pendingPass;
    const [x, z] = this.formationTarget(p, !!att);
    if (p.runT > 0) this.moveTo(p, p.runTarget.x, p.runTarget.z, 1.2);
    else this.moveTo(p, x, z, 0.85);
  }

  aiCarrier(p, dt) {
    const t = p.team, ai = t.ai, b = this.ball;
    p.decideT -= dt;
    const gx = t.side * HL;
    const distG = Math.hypot(gx - p.pos.x, p.pos.z);
    const [, press] = this.nearestOpp(p);
    if (p.decideT <= 0 && !p.pending) {
      p.decideT = ai.decide * (0.6 + Math.random() * 0.8);
      // удар
      const ang = Math.abs(Math.atan2(Math.abs(p.pos.z), Math.abs(gx - p.pos.x)));
      const block = this.laneRisk(p, gx, 0);
      if (distG < 28 && ang < 1.05 && (distG < 19 || block < 1.0) && Math.random() < ai.shootP * (distG < 18 ? 1.4 : 0.8)) {
        const pw = clamp(0.55 + distG / 60 + rnd(0.12), 0.45, 0.95);
        const gk = this.oppOf(t).players[0];
        const side = gk.pos.z > 0 ? -1 : 1;
        const fancy = Math.random() < 0.5;
        this.shoot(p, pw, fancy ? -t.side * 0.2 : 0, fancy ? side * 0.6 : 0, fancy ? 0.63 : 0);
        return;
      }
      // навес с фланга
      if (this.inCrossZone(p) && Math.abs(p.pos.z) > 13 && Math.random() < 0.6) {
        const tg = this.crossTarget(p, 0, 0);
        return this.doCross(p, tg.x, tg.z, tg.p);
      }
      // пас
      let best = null, bs = -Infinity;
      for (const q of t.players) {
        if (q === p) continue;
        const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < 5 || d > 42) continue;
        if (q.gk && press > 3) continue;
        const prog = (dx * t.side) / 12;
        const risk = this.laneRisk(p, q.pos.x, q.pos.z);
        const [, qPress] = this.nearestOpp(q);
        const off = q.offside || (this.settings.offside && this.u(t, q.pos.x) > Math.max(this.offsideU(t), 0.5) + 0.003 && this.u(t, q.pos.x) > this.u(t, p.pos.x)) ? 3 : 0;
        const s = prog + Math.min(qPress, 6) * 0.25 - risk * 2.2 - d / 40 - off;
        if (s > bs) { bs = s; best = q; }
      }
      // свободное пространство впереди
      let space = 15;
      for (const q of this.oppOf(t).players) {
        const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < 15 && (dx * t.side) / (d || 1) > 0.45) space = Math.min(space, d);
      }
      let doPass = false;
      if (best) {
        const safe = this.laneRisk(p, best.pos.x, best.pos.z) < 0.55;
        if (press < 2.3) doPass = bs > -1.2;
        else if (space > 8 && press > 3.5) doPass = safe && best.runT > 0 && bs > 1.0 && Math.random() < 0.35;
        else doPass = safe && bs > 0.7 && Math.random() < 0.45;
      }
      if (doPass) {
        if (best.runT > 0 && Math.random() < 0.6) return this.aiPassTo(p, best, 'through');
        return this.doPass(p, best, best.pos.x + best.vel.x * 0.35, best.pos.z + best.vel.z * 0.35, Math.hypot(best.pos.x - p.pos.x, best.pos.z - p.pos.z) > 28 ? 'lob' : 'ground');
      }
    }
    // ведение: к воротам, огибая соперников
    let tx = gx - p.pos.x, tz = -p.pos.z * 0.6;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    for (const q of this.oppOf(t).players) {
      const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 7 || d < 0.01) continue;
      const ahead = (dx * tx + dz * tz) / d;
      if (ahead < -0.2) continue;
      const w = (7 - d) / 7 * 1.3;
      tx -= dx / d * w * 0.8; tz -= dz / d * w;
    }
    if (Math.abs(p.pos.z) > HW - 4) tz -= Math.sign(p.pos.z) * 0.8;
    const l = Math.hypot(tx, tz) || 1;
    const sk = press > 6 ? 1.15 : 0.92;
    this.moveTo(p, p.pos.x + tx / l * 6, p.pos.z + tz / l * 6, sk, 0.3);
  }

  aiGK(p, dt) {
    const t = p.team, b = this.ball, side = t.side, gx = -side * HL;
    const owner = b.owner;
    p.look = 0;
    if (owner === p) {
      p.setAnim('gk_hold');
      p.holdT = (p.holdT || 0) + dt;
      if (p.holdT > 1.4 && !p.pending) {
        p.holdT = 0;
        // ближний защитник или длинный выбив
        let best = null, bs = -Infinity;
        for (const q of t.players) {
          if (q === p) continue;
          const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
          const s = -this.laneRisk(p, q.pos.x, q.pos.z) * 2 - d / 30 + this.nearestOpp(q)[1] * 0.3;
          if (s > bs) { bs = s; best = q; }
        }
        if (best && bs > 0.4 && Math.random() < 0.6) this.doPass(p, best, best.pos.x, best.pos.z, Math.hypot(best.pos.x - p.pos.x, best.pos.z - p.pos.z) > 25 ? 'lob' : 'ground');
        else { const tx = side * rnd(8) + side * 6, tz = rnd(20); this.doPass(p, null, tx, tz, 'lob'); }
      }
      // держится в штрафной
      this.moveTo(p, clamp(p.pos.x, -HL + 1, HL - 1), p.pos.z, 0.3);
      return;
    }
    p.holdT = 0;
    // реакция на удар
    const plan = p.plan;
    if (plan && this.shot && this.shot.team !== t && this.time >= plan.react && plan.onTarget && !p.diving) {
      const dz = plan.z - p.pos.z;
      const timeLeft = Math.max(0.12, plan.t - this.time);
      if (Math.abs(dz) > 0.75 || plan.y > 1.9) {
        p.diving = true; p.setAnim('gk_dive'); p.lockT = 1.25;
        p.dive = -(dz > 0 ? 1 : -1) * side;   // +1 — прыжок влево относительно взгляда вратаря
        p.diveH = clamp(plan.y / 2, 0, 1);
        let reachZ = dz;
        if (plan.result === 'miss') reachZ = dz * (0.55 + Math.random() * 0.25);
        const v = clamp(reachZ / Math.min(timeLeft, 0.6), -7, 7);
        p.vel.set(0, 0, v);
        p.facing = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.emit('dive', { p });
      }
    }
    // позиционирование
    const bx = b.pos.x, bz = b.pos.z;
    const dball = Math.hypot(bx - gx, bz);
    let dOut = clamp(1 + dball * 0.07, 1, 4.5);
    const oppOwner = owner && owner.team !== t;
    if (oppOwner && dball < 18 && Math.abs(owner.pos.z) < PEN_W) dOut = clamp(dball * 0.42, 2, 8);  // выход один на один
    const ang = Math.atan2(bz, (bx - gx) * side);
    let x = gx + side * Math.cos(ang) * dOut, z = clamp(Math.sin(ang) * dOut + bz * 0.04, -GW + 0.4, GW - 0.4);
    // свободный мяч в штрафной — выбегаем и забираем
    if (!owner && Math.abs(bx - gx) < 16.5 && Math.abs(bz) < PEN_W) {
      const [ix, iz, it] = this.intercept(p, 2.4);
      const opp = this.oppOf(t);
      let oppT = 9; for (const q of opp.players) oppT = Math.min(oppT, this.intercept(q, 1.6)[2]);
      if (it < oppT + 0.1 && Math.abs(ix - gx) < 16.5) { x = ix; z = iz; this.moveTo(p, x, z, 1.25, 0.3); p.setAnim('gk_idle'); return; }
    }
    if (oppOwner && Math.hypot(owner.pos.x - p.pos.x, owner.pos.z - p.pos.z) < 1.6 && p.tackleCD <= 0 && dball < 14) {
      p.tackleCD = 1.2;
      if (Math.random() < t.ai.gk * 0.55) { this.ball.owner = p; this.gainBall(p); this.emit('save', { p }); return; }
    }
    this.moveTo(p, x, z, 0.9, 0.6);
    p.setAnim('gk_idle');
  }

  aiSetPiece(p, dt) {
    const sp = this.setPiece; if (!sp) return;
    if (p === sp.taker) {
      p.want = [0, 0];
      const dx = sp.spot.x - p.pos.x, dz = sp.spot.z - p.pos.z;
      if (Math.hypot(dx, dz) > 0.4) { p.pos.x += dx * Math.min(1, dt * 8); p.pos.z += dz * Math.min(1, dt * 8); }
      if ((!p.human || this.stateT > 8) && this.stateT > sp.wait && !p.pending && !sp.done) this.aiTakeSetPiece(p);
      return;
    }
    const [x, z] = p.spTarget || [p.pos.x, p.pos.z];
    this.moveTo(p, x, z, 0.7, 1);
    if (p.gk) p.setAnim('gk_idle');
  }

  aiCelebrate(p, dt) {
    if (this.state !== 'goal') { this.moveTo(p, p.pos.x * 0.98, p.pos.z * 0.98, 0.25); return; }
    const g = this.goalInfo;
    if (p === g.scorer) {
      if (p.celebPhase === undefined) { p.celebPhase = 0; }
      if (this.stateT < 2.4) {
        const tx = clamp(g.cornerX, -HL + 1, HL - 1), tz = g.cornerZ;
        const d = this.moveTo(p, tx, tz, p.celeb === 2 ? 1.25 : 1.1, 0.3);
        if (p.celeb === 2 && d < 6) { p.want = [p.vel.x * 0.9, p.vel.z * 0.9]; }
      } else p.want = [p.vel.x * 0.8, p.vel.z * 0.8];
      p.setAnim('celebrate');
      return;
    }
    if (p.team === g.team && !p.gk) {
      const d = Math.hypot(g.scorer.pos.x - p.pos.x, g.scorer.pos.z - p.pos.z);
      if (d > 2.2) this.moveTo(p, g.scorer.pos.x, g.scorer.pos.z, 0.9, 0.5); else p.want = [0, 0];
      if (p.anim !== 'celebrate' && d < 12) { p.setAnim('celebrate'); p.celeb = 0; }
      return;
    }
    p.want = [p.vel.x * 0.5, p.vel.z * 0.5];
    if (p.anim !== 'idle' && p.anim !== 'gk_idle' && p.anim !== 'fall') p.setAnim(p.gk ? 'gk_idle' : 'idle');
  }

  // ---------- движение ----------
  integrate(dt) {
    const all = this.all;
    for (const p of all) {
      p.animT += dt; if (p.anim === 'throw' && p.animT2 > 0) p.animT2 += dt;
      p.lockT = Math.max(0, p.lockT - dt);
      if (p.sliding) {
        p.vel.multiplyScalar(Math.pow(0.18, dt));
        if (p.lockT <= 0.15) { p.sliding = false; }
      } else if (p.diving) {
        if (p.lockT < 0.5) p.vel.multiplyScalar(Math.pow(0.01, dt));
        if (p.lockT <= 0) { p.diving = false; p.plan = null; }
      } else if (p.lockT > 0 && (p.anim === 'fall' || p.anim === 'tackle' || p.pending)) {
        p.vel.multiplyScalar(Math.pow(0.05, dt));
      } else if (p.feintT > 0) {
        // финт — короткий рывок
      } else {
        const w = p.want || [0, 0];
        const ax = w[0] - p.vel.x, az = w[1] - p.vel.z, al = Math.hypot(ax, az);
        const acc = (p.hasBall ? 16 : 20) * dt;
        if (al > acc) { p.vel.x += ax / al * acc; p.vel.z += az / al * acc; } else { p.vel.x = w[0]; p.vel.z = w[1]; }
      }
      const sp = Math.hypot(p.vel.x, p.vel.z);
      p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
      p.pos.x = clamp(p.pos.x, -HL - 4, HL + 4); p.pos.z = clamp(p.pos.z, -HW - 3.5, HW + 3.5);
      // стамина
      if (p.sprint && sp > 5) p.stamina = Math.max(0, p.stamina - dt * 0.07); else p.stamina = Math.min(1, p.stamina + dt * 0.035);
      // направление взгляда
      const lockFace = p.sliding || p.diving || p.anim === 'fall' || (p.pending && p.anim !== 'throw');
      if (!lockFace) {
        let want = null;
        if (sp > 0.6) want = Math.atan2(p.vel.x, p.vel.z);
        else if (this.state === 'play' || this.state === 'setpiece') want = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
        if (p === this.setPiece?.taker && this.state === 'setpiece') want = null;
        if (want !== null) {
          const d = angDiff(p.facing, want);
          const rate = (p.hasBall ? (this.easyFor(p.team) ? 9.5 : 7) : 10) * dt;
          p.facing += clamp(d, -rate, rate);
          p.lean = clamp(d * sp * 0.06, -0.4, 0.4);
        }
      }
      // голова к мячу
      const ba = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
      p.look += (clamp(angDiff(p.facing, ba), -1.1, 1.1) - p.look) * Math.min(1, dt * 6);
      // фаза бега
      const stride = 1.15 + sp * 0.11;
      p.phase += sp / stride * Math.PI * dt;
      // анимации по умолчанию
      const busy = ['kick', 'pass', 'cross', 'tackle', 'slide', 'fall', 'header', 'gk_dive', 'throw', 'celebrate', 'gk_hold'];
      if (busy.includes(p.anim)) {
        const dur = { kick: 0.5, pass: 0.4, cross: 0.45, tackle: 0.4, slide: 1.1, fall: 1.35, header: 0.5, gk_dive: 1.3 }[p.anim];
        if (dur && p.animT > dur && !p.pending && p.lockT <= 0) p.setAnim(p.gk ? 'gk_idle' : 'run');
        if (p.anim === 'gk_hold' && !p.hasBall) p.setAnim('gk_idle');
        if (p.anim === 'throw' && this.state !== 'setpiece' && p.animT2 > 0.5) p.setAnim('run');
      } else if (!p.gk) p.anim = 'run';
      // прыжок (удар головой)
      if (p.jumpY > 0 || p.vy > 0) { p.vy -= G * dt; p.jumpY = Math.max(0, p.jumpY + p.vy * dt); if (p.jumpY <= 0) p.vy = 0; }
    }
    // расталкивание
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.64 && d2 > 1e-6) {
        if (a.sliding || b.sliding || a.diving || b.diving) continue;
        const d = Math.sqrt(d2), push = (0.8 - d) * 0.5;
        a.pos.x -= dx / d * push; a.pos.z -= dz / d * push; b.pos.x += dx / d * push; b.pos.z += dz / d * push;
      }
    }
  }

  // ---------- мяч ----------
  ballLogic(dt) {
    const b = this.ball, o = b.owner;
    if (!o) return;
    if (o.gk && (o.anim === 'gk_hold' || this.state === 'setpiece' && this.setPiece?.type !== 'goalkick')) {
      // в руках
      const d = o.dir;
      b.pos.set(o.pos.x + d.x * 0.35, 1.05 + o.jumpY, o.pos.z + d.z * 0.35); b.vel.set(0, 0, 0);
      return;
    }
    if (o.anim === 'throw') {
      b.pos.set(o.pos.x - Math.sin(o.facing) * 0.08, 2.15 * (o.model.scaleY || 1), o.pos.z - Math.cos(o.facing) * 0.08); b.vel.set(0, 0, 0);
      return;
    }
    const d = o.dir, sp = Math.hypot(o.vel.x, o.vel.z);
    const easy = this.easyFor(o.team);
    const reach = easy ? 0.36 + sp * 0.025 + (o.sprint ? 0.12 : 0) + Math.max(0, Math.sin(o.phase * 0.5)) * 0.05 * Math.min(1, sp / 4)
                       : 0.42 + sp * 0.045 + (o.sprint ? 0.25 : 0) + Math.max(0, Math.sin(o.phase * 0.5)) * 0.12 * Math.min(1, sp / 4);
    const tx = o.pos.x + d.x * reach, tz = o.pos.z + d.z * reach;
    const k = 1 - Math.exp(-dt * (easy ? 26 : 16));
    const nx = b.pos.x + (tx - b.pos.x) * k, nz = b.pos.z + (tz - b.pos.z) * k;
    b.vel.set((nx - b.pos.x) / dt, 0, (nz - b.pos.z) / dt);
    b.pos.set(nx, BALL_R, nz);
  }

  gainBall(p) {
    const b = this.ball;
    b.owner = p; b.vel.set(0, 0, 0); b.spin.set(0, 0, 0);
    const prevTeam = this.possTeam;
    this.possTeam = p.team.i;
    // офсайд
    const pp = this.pendingPass;
    if (pp && p.offside && pp.team === p.team && this.settings.offside) {
      this.callOffside(p);
      return;
    }
    for (const q of this.all) q.offside = false;
    this.lastTouch = p;
    this.pendingPass = null;
    if (this.shot && this.shot.team !== p.team) this.shot = null;
    if (p.gk) { p.setAnim('gk_hold'); p.holdT = 0; }
    // человек получает контроль
    const t = p.team;
    if (t.humans.length && this.settings.autoSwitch !== false && !p.human) {
      let slot = t.humans.find(s => t.ctrl[s] === p) || null;
      if (!slot) {
        const prev = pp && pp.from && pp.from.human;
        slot = prev || t.humans.reduce((a, s) => { const c = t.ctrl[s]; const d = c ? Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) : 99; return d < a[1] ? [s, d] : a; }, [t.humans[0], 1e9])[0];
      }
      this.setCtrl(t, slot, p);
    }
    if (prevTeam !== p.team.i) this.emit('turnover', { team: p.team });
    // буфер: удар/пас с ходу
    if (p.human && p.buffer) {
      const bf = p.buffer; p.buffer = null;
      if (bf.type === 'shot') this.shoot(p, bf.power, bf.dx, bf.dz, Math.hypot(bf.dx, bf.dz));
      else this.humanPass(p, bf.type, bf.dx, bf.dz, bf.m || 0);
    }
  }

  contacts(dt) {
    const b = this.ball;
    if (this.state !== 'play') return;
    // подкаты
    for (const p of this.all) {
      if (!p.sliding || p.slideHit) continue;
      const ep = this.pendingPass;
      if (!b.owner && ep && ep.easy && ep.team !== p.team && this.time - ep.t < 0.5) continue;
      const fx = p.pos.x + p.slideDir.x * 0.8, fz = p.pos.z + p.slideDir.z * 0.8;
      const bd = Math.hypot(b.pos.x - fx, b.pos.z - fz);
      if (bd < 1.15 && b.pos.y < 0.6) {
        p.slideHit = true;
        const o = b.owner;
        if (o && o.team !== p.team && o.pending && this.easyFor(o.team)) continue;
        if (o && o.team !== p.team) { o.setAnim('fall'); o.lockT = 1.3; o.vel.multiplyScalar(0.4); o.charge = 0; o.pending = null; this.emit('foulish', { p, o }); }
        if (o !== p) {
          b.owner = null; this.lastTouch = p; this.pendingPass = null;
          const v = 5 + Math.random() * 4, a = Math.atan2(p.slideDir.x, p.slideDir.z) + rnd(0.5);
          b.kick(Math.sin(a) * v, 0.5, Math.cos(a) * v, 0);
          this.emit('tackle', { p, ok: true });
        }
      }
    }
    if (b.owner) return;
    // вратарь: сейв по плану удара
    for (const t of this.teams) {
      const gk = t.players[0];
      if (!this.shot || this.shot.team === t || !gk.plan) continue;
      const plan = gk.plan;
      const dx = Math.abs(b.pos.x - gk.pos.x), dz = Math.abs(b.pos.z - gk.pos.z);
      const reachZ = gk.diving ? 1.35 : 0.9, reachY = gk.diving ? 2.5 : 2.3;
      if (dx < 0.7 && dz < reachZ && b.pos.y < reachY + gk.jumpY && (plan.result === 'catch' || plan.result === 'parry')) {
        const side = t.side;
        if (plan.result === 'catch') { b.place(gk.pos.x, gk.pos.z, 1); this.gainBall(gk); gk.plan = null; }
        else {
          const v = b.vel.length();
          const out = Math.sign(b.pos.z || rnd()) || 1;
          b.vel.set(side * (2 + Math.random() * 4), 2 + Math.random() * 4, out * (3 + v * 0.18));
          this.lastTouch = gk; gk.plan = null; this.shot = null;
        }
        this.emit('save', { p: gk, kind: plan.result });
        return;
      }
    }
    // удар головой
    if (b.pos.y > 1.25 && b.pos.y < 2.7 && b.speed > 4) {
      for (const p of this.all) {
        if (p.headCD > 0 || p.lockT > 0 || (p.gk && this.inOwnBox(p))) continue;
        if (this.lastTouch === p && p.kickCD > 0) continue;
        const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
        if (d < 0.85) { this.header(p); return; }
      }
    }
    // приём мяча
    const pp = this.pendingPass;
    // «магнитный» приём: мяч в радиусе ~1.5 м от адресата — сразу под ногу, без отскока
    if (pp && pp.to && pp.easy && b.pos.y < 1.7 && pp.to.lockT <= 0 && !(pp.to.offside && this.settings.offside)) {
      const q = pp.to, d = Math.hypot(b.pos.x - q.pos.x, b.pos.z - q.pos.z);
      if (d < 1.5) { this.gainBall(q); return; }
    }
    let best = null, bd = Infinity;
    for (const p of this.all) {
      if (p.lockT > 0 && !p.pending) continue;
      if (p.kickCD > 0 && this.lastTouch === p) continue;
      if (p.gk && p.plan && p.plan.result === 'miss' && this.shot) continue;
      const inBox = p.gk && this.inOwnBox(p);
      const maxH = inBox ? 2.5 : (b.speed < 12 ? 1.5 : 0.9);
      if (b.pos.y > maxH) continue;
      let r = inBox ? 1.25 : 0.72;
      if (pp && pp.easy && p.team !== pp.team) r = this.time - pp.t < 0.25 ? 0.25 : (inBox ? 0.55 : 0.45);   // перехват — только если защитник прямо на линии паса
      else if (pp && p.team !== pp.team && !inBox) r = 0.6;
      else if (pp && pp.to === p) r = 0.95;
      const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
      if (pp && pp.easy && p.team !== pp.team && (this.time - pp.t < 0.35 || Math.hypot(b.pos.x - pp.sx, b.pos.z - pp.sz) < 2.5)) continue;   // мяч проскочил мимо прессингующего
      if (d < r && pp && pp.easy && p.team !== pp.team && !(p.gk && inBox)) {
        // защитник на линии лёгкого паса перехватывает не всегда: один бросок на пас
        pp.rolls = pp.rolls || new Map();
        if (!pp.rolls.has(p)) pp.rolls.set(p, Math.random() < (b.speed > 12 ? 0.3 : 0.45));
        if (!pp.rolls.get(p)) continue;
      }
      if (d < r && d < bd) { bd = d; best = p; }
    }
    if (best) {
      const sp = b.speed;
      const inBox = best.gk && this.inOwnBox(best);
      if (!inBox && sp > 19 && Math.random() < 0.8) {
        // блок/отскок
        b.vel.multiplyScalar(-0.25 - Math.random() * 0.2); b.vel.x += rnd(3); b.vel.z += rnd(3);
        this.lastTouch = best; best.kickCD = 0.3; this.pendingPass = null;
        if (this.shot && this.shot.team !== best.team) this.shot = null;
        this.emit('block', { p: best });
      } else this.gainBall(best);
    }
  }

  inOwnBox(p) {
    const gx = -p.team.side * HL;
    return Math.abs(p.pos.x - gx) < 16.5 && Math.abs(p.pos.z) < PEN_W;
  }

  header(p) {
    const b = this.ball, t = p.team;
    p.setAnim('header'); p.headCD = 0.8; p.vy = 3.2; p.jumpY = 0.01;
    const gx = t.side * HL;
    const attack = this.u(t, b.pos.x) > 0.8 && Math.abs(b.pos.z) < PEN_W + 2;
    const pp = this.pendingPass;
    if (pp && p.offside && pp.team === t && this.settings.offside) { this.callOffside(p); return; }
    for (const q of this.all) q.offside = false;
    this.lastTouch = p; p.kickCD = 0.3; this.pendingPass = null;
    if (attack) {
      const tz = (Math.random() < 0.5 ? -1 : 1) * (GW - 0.5 - Math.random() * 1.2), ty = 0.3 + Math.random() * 1.2;
      const dx = gx - b.pos.x, dz = tz - b.pos.z, d = Math.hypot(dx, dz), S = 13 + Math.random() * 4;
      const T = d / S;
      b.kick(dx / d * S, (ty - b.pos.y + 0.5 * G * T * T) / T, dz / d * S, 0);
      this.onShot(p, 0.6);
    } else {
      const own = this.u(t, b.pos.x) < 0.4;
      const a = Math.atan2(t.side, own ? rnd(0.6) : rnd(1.0)) + rnd(0.4);
      const S = own ? 15 : 10;
      b.kick(Math.sin(a) * S * Math.abs(Math.sin(a) ? 1 : 1), own ? 6 : 3, Math.cos(a) * S, 0);
    }
    this.emit('header', { p });
  }

  // ---------- правила ----------
  rules(dt) {
    const b = this.ball;
    if (this.state === 'goal') {
      if (this.stateT > 4.2 && !this.replayAsked) { this.replayAsked = true; this.emit('replay'); }
      return;
    }
    if (this.state === 'halftime') { if (this.stateT > 4) this.startSecondHalf(); return; }
    if (this.state === 'transition') return;
    if (this.state === 'fulltime') return;
    if (this.state === 'out') { if (this.stateT > 1.1) this.beginSetPiece(); return; }
    if (this.state === 'setpiece') {
      const sp = this.setPiece;
      if (sp && sp.done && !sp.taker.pending) { this.state = 'play'; this.stateT = 0; this.setPiece = null; this.aim.visible = false; }
      if (sp) this.updateAim(sp);
      return;
    }
    if (this.state !== 'play') return;
    // конец тайма
    if (this.clock >= this.halfLen + this.added && Math.abs(b.pos.x) < 36) return this.endHalf();
    const p = b.pos;
    // гол
    if (Math.abs(p.x) > HL + BALL_R && Math.abs(p.z) < GW && p.y < GH) {
      const sideX = Math.sign(p.x);
      const scorerTeam = this.teams.find(t => t.side === sideX);
      return this.goal(scorerTeam);
    }
    // аут / за линию ворот
    if (Math.abs(p.z) > HW + BALL_R) {
      const last = this.lastTouch ? this.lastTouch.team : this.teams[0];
      return this.out('throw', this.oppOf(last), V(clamp(p.x, -HL + 0.5, HL - 0.5), 0, Math.sign(p.z) * (HW + 0.4)));
    }
    if (Math.abs(p.x) > HL + BALL_R) {
      const sideX = Math.sign(p.x);
      const defTeam = this.teams.find(t => t.side === -sideX);   // защищает эти ворота
      const last = this.lastTouch ? this.lastTouch.team : defTeam;
      if (last === defTeam) return this.out('corner', this.oppOf(defTeam), V(sideX * (HL - 0.3), 0, Math.sign(p.z) * (HW - 0.3)));
      return this.out('goalkick', defTeam, V(sideX * (HL - 5.5), 0, Math.sign(p.z || 1) * 4.5));
    }
  }

  callOffside(p) {
    this.emit('whistle', { kind: 'short' });
    this.emit('banner', { text: 'Офсайд', sub: p.data.name });
    this.ball.owner = null; this.ball.vel.multiplyScalar(0.2);
    for (const q of this.all) q.offside = false;
    this.pendingPass = null;
    this.out('free', this.oppOf(p.team), V(clamp(p.pos.x, -HL + 2, HL - 2), 0, clamp(p.pos.z, -HW + 1, HW - 1)), true);
  }

  out(type, team, spot, silent) {
    if (!silent) this.emit('whistle', { kind: 'short' });
    const names = { throw: 'Аут', corner: 'Угловой', goalkick: 'Удар от ворот', free: 'Штрафной' };
    if (!silent) this.emit('banner', { text: names[type], sub: team.club.name });
    this.state = 'out'; this.stateT = 0;
    this.nextSP = { type, team, spot };
    this.shot = null;
    for (const p of this.all) { p.charge = 0; p.buffer = null; }
    if (type === 'corner') this.emit('cheer', { level: 0.5, team });
  }

  beginSetPiece() {
    const { type, team, spot } = this.nextSP;
    const b = this.ball;
    b.owner = null; b.place(spot.x, spot.z);
    // исполнитель
    let taker;
    if (type === 'goalkick') taker = team.players[0];
    else {
      let bd = Infinity;
      for (const p of team.players) { if (p.gk) continue; const d = Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z); if (d < bd) { bd = d; taker = p; } }
    }
    this.setPiece = { type, team, taker, spot: spot.clone(), wait: 1.0 + Math.random() * 0.6 };
    // исполнитель встаёт за мяч
    const inward = V(-spot.x, 0, -spot.z).normalize();
    if (type === 'throw') inward.set(0, 0, -Math.sign(spot.z));
    if (type === 'goalkick') inward.set(team.side, 0, 0);
    const back = type === 'throw' ? 0 : 0.6;
    taker.pos.set(spot.x - inward.x * back, 0, spot.z - inward.z * back);
    if (type === 'throw') this.setPiece.spot.set(spot.x, 0, spot.z);
    else this.setPiece.spot.set(spot.x - inward.x * back, 0, spot.z - inward.z * back);
    taker.facing = Math.atan2(inward.x, inward.z); taker.vel.set(0, 0, 0);
    if (type === 'throw') { taker.setAnim('throw'); b.owner = taker; }
    else if (type === 'goalkick') { b.owner = null; taker.setAnim('idle'); }
    else taker.setAnim('idle');
    // расстановка остальных
    for (const p of this.all) {
      p.lockT = 0; p.sliding = false; p.diving = false; p.plan = null; p.pending = null; p.offside = false; p.jumpY = 0;
      if (p === taker) continue;
      let [x, z] = this.formationTarget(p, p.team === team);
      if (type === 'corner') [x, z] = this.cornerPos(p, team, spot);
      if (type === 'goalkick' && p.team !== team && Math.abs(x - spot.x) < 18 && Math.abs(z) < PEN_W + 1) x = spot.x - Math.sign(spot.x) * 19;
      if (p.gk && type !== 'goalkick') { x = -p.team.side * (HL - 1); z = 0; }
      const ds = Math.hypot(x - spot.x, z - spot.z);
      if (p.team !== team && ds < 9.15 && type !== 'throw') { const k = 9.3 / (ds || 1); x = spot.x + (x - spot.x) * k; z = spot.z + (z - spot.z) * k; }
      if (p.team !== team && type === 'throw' && ds < 3) { x += 2; }
      p.spTarget = [clamp(x, -HL + 0.5, HL - 0.5), clamp(z, -HW + 0.5, HW - 0.5)];
      // мгновенно ставим поближе (как после монтажной склейки)
      p.pos.x = lerp(p.pos.x, p.spTarget[0], 0.85); p.pos.z = lerp(p.pos.z, p.spTarget[1], 0.85);
      p.vel.set(0, 0, 0);
    }
    this.state = 'setpiece'; this.stateT = 0;
    this.assignTaker();
    this.emit('setpiece', { type, team });
  }

  cornerPos(p, att, spot) {
    const t = p.team, gx = Math.sign(spot.x) * HL;
    const inX = -Math.sign(spot.x);
    if (t === att) {
      const spots = [[6, -3], [7, 3], [11, 0], [10, -6], [12, 7], [16, -2], [20, 4], [30, -10], [40, 10], [45, 0]];
      const k = (p.idx + 3) % spots.length;
      if (p.gk) return [-t.side * (HL - 1), 0];
      if (p.role === 'DF' && p.idx <= 2) return [gx + inX * 45, (p.idx - 1.5) * 12];
      return [gx + inX * spots[k][0], spots[k][1] * Math.sign(spot.z || 1) * -1];
    }
    const spots = [[1.5, -3], [1.5, 3], [5, 0], [6, -5], [6, 5], [9, -2], [9, 3], [14, -7], [14, 7], [22, 0], [35, 0]];
    if (p.gk) return [gx + inX * 0.6, 0];
    const k = p.idx % spots.length;
    return [gx + inX * spots[k][0], spots[k][1]];
  }

  updateAim(sp) {
    const p = sp.taker;
    if (!p.human || sp.done) { this.aim.visible = false; return; }
    this.aim.visible = true;
    this.aim.position.set(this.ball.pos.x, 0.03, this.ball.pos.z);
    this.aim.rotation.y = p.facing;
  }

  takeSetPiece(p, kind, dirX, dirZ, m, power = 0.7) {
    const sp = this.setPiece; if (!sp || sp.done) return;
    sp.done = true;
    const b = this.ball, t = p.team;
    if (sp.type === 'kickoff') this.emit('whistle', { kind: 'short' });
    if (!dirX && !dirZ) { dirX = Math.sin(p.facing); dirZ = Math.cos(p.facing); }
    if (sp.type === 'throw') {
      p.animT2 = 0.0001;
      const tgt = this.pickReceiver(p, dirX, dirZ, false);
      const tx = tgt ? tgt.pos.x : p.pos.x + dirX * 12, tz = tgt ? tgt.pos.z : p.pos.z + dirZ * 12;
      p.pending = { t: 0.22, fn: () => {
        const dx = tx - b.pos.x, dz = tz - b.pos.z, d = Math.min(22, Math.hypot(dx, dz)), l = Math.hypot(dx, dz) || 1;
        b.owner = null; this.lastTouch = p; p.kickCD = 0.4;
        b.pos.z = clamp(b.pos.z, -HW + 0.15, HW - 0.15); b.pos.x = clamp(b.pos.x, -HL + 0.15, HL - 0.15);
        const [vx, vy, vz] = lobVelocity(dx / l * d, dz / l * d, 0.55 + d / 25, b.pos.y, 0.3);
        b.kick(vx, vy, vz, 0);
        this.pendingPass = { from: p, to: tgt, team: t, t: this.time, kind: 'throw' };
        if (tgt && t.humans.length && p.human && !tgt.human) this.setCtrl(t, p.human, tgt);
      } };
      p.lockT = 0.5;
      return;
    }
    // мяч на точке — переносим владение исполнителю и бьём
    b.owner = p;
    if (kind === 'shot') {
      const dist = Math.hypot(t.side * HL - b.pos.x, b.pos.z);
      if (dist < 35) return this.shoot(p, power, dirX, dirZ, m);
      kind = 'cross';
    }
    if (kind === 'cross') {
      if (sp.type === 'corner' || this.inCrossZone(p)) { const tg = this.crossTarget(p, dirX, dirZ); return this.doCross(p, tg.x, tg.z, tg.p); }
      const tgt = this.pickReceiver(p, dirX, dirZ, true);
      if (tgt) return this.doPass(p, tgt, tgt.pos.x, tgt.pos.z, 'lob');
      return this.doPass(p, null, b.pos.x + dirX * 35, b.pos.z + dirZ * 35, 'lob');
    }
    const tgt = this.pickReceiver(p, dirX, dirZ, kind === 'through');
    if (sp.type === 'kickoff' && !tgt) {
      const back = t.players[6];
      return this.doPass(p, back, back.pos.x, back.pos.z, 'ground');
    }
    if (tgt) return this.doPass(p, tgt, tgt.pos.x, tgt.pos.z, 'ground');
    this.doPass(p, null, b.pos.x + dirX * 12, b.pos.z + dirZ * 12, 'ground');
  }

  aiTakeSetPiece(p) {
    const sp = this.setPiece, t = p.team;
    const gx = t.side * HL;
    if (sp.type === 'kickoff') { const q = t.players[6]; const d = V(q.pos.x - p.pos.x, 0, q.pos.z - p.pos.z).normalize(); return this.takeSetPiece(p, 'pass', d.x, d.z, 1); }
    if (sp.type === 'corner') return Math.random() < 0.85 ? this.takeSetPiece(p, 'cross', 0, 0, 0) : this.takeSetPiece(p, 'pass', -Math.sign(p.pos.x), 0, 1);
    if (sp.type === 'goalkick') return Math.random() < 0.4 ? this.takeSetPiece(p, 'pass', t.side, rnd(0.8), 1) : this.takeSetPiece(p, 'cross', t.side, rnd(0.6), 1);
    if (sp.type === 'free' && Math.hypot(gx - p.pos.x, p.pos.z) < 28 && Math.random() < 0.6) return this.takeSetPiece(p, 'shot', 0, 0, 0, 0.75);
    // пас лучшему
    let best = null, bs = -Infinity;
    for (const q of t.players) {
      if (q === p || q.gk) continue;
      const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
      if (d < 4 || d > (sp.type === 'throw' ? 22 : 40)) continue;
      const s = (q.pos.x - p.pos.x) * t.side / 15 - this.laneRisk(p, q.pos.x, q.pos.z) - d / 30;
      if (s > bs) { bs = s; best = q; }
    }
    const dx = best ? best.pos.x - p.pos.x : t.side, dz = best ? best.pos.z - p.pos.z : 0, l = Math.hypot(dx, dz) || 1;
    this.takeSetPiece(p, 'pass', dx / l, dz / l, 1);
  }

  goal(team) {
    this.score[team.i]++;
    this.state = 'goal'; this.stateT = 0; this.replayAsked = false;
    const lt = this.lastTouch;
    const own = lt && lt.team !== team;
    const scorer = own ? team.players.slice(1).sort((a, b) => Math.hypot(a.pos.x - this.ball.pos.x, a.pos.z) - Math.hypot(b.pos.x - this.ball.pos.x, b.pos.z))[0] : (lt || team.players[10]);
    scorer.celeb = Math.floor(Math.random() * 4);
    const cz = scorer.pos.z > 0 ? HW - 6 : -HW + 6;
    this.goalInfo = { team, scorer, own, by: lt, cornerX: team.side * (HL - 8), cornerZ: Math.abs(scorer.pos.z) < 8 ? HW - 4 : cz, time: this.time, minute: this.minute() };
    this.shot = null; this.pendingPass = null; this.ball.owner = null;
    for (const p of this.all) { p.lockT = 0; p.sliding = false; p.charge = 0; p.buffer = null; p.pending = null; p.celebPhase = undefined; }
    this.emit('goal', this.goalInfo);
  }

  endHalf() {
    this.emit('whistle', { kind: this.half === 1 ? 'half' : 'full' });
    if (this.half === 1) {
      this.state = 'halftime'; this.stateT = 0;
      this.emit('banner', { text: 'Перерыв', sub: `${this.teams[0].club.short} ${this.score[0]} : ${this.score[1]} ${this.teams[1].club.short}` });
    } else {
      this.state = 'fulltime'; this.stateT = 0;
      this.emit('banner', { text: 'Матч окончен', sub: `${this.teams[0].club.short} ${this.score[0]} : ${this.score[1]} ${this.teams[1].club.short}` });
      this.emit('fulltime');
    }
  }
  startSecondHalf() {
    this.state = 'transition';
    this.half = 2; this.clock = 0; this.added = 4 + Math.random() * 12;
    for (const t of this.teams) t.side *= -1;
    for (const p of this.all) p.stamina = Math.min(1, p.stamina + 0.5);
    this.emit('fadeSwap', () => this.setupKickoff(1, true));
  }
  afterGoal() {
    const conceded = this.oppOf(this.goalInfo.team);
    this.setupKickoff(conceded.i, false);
  }

  minute() {
    const m = this.clock / this.halfLen * 45;
    return Math.min(45, m) + (this.half - 1) * 45;
  }
  clockText() {
    const m = this.clock / this.halfLen * 45;
    const base = (this.half - 1) * 45;
    if (m >= 45) { const extra = (m - 45); return { t: `${base + 45}:00`, add: `+${Math.max(1, Math.ceil(this.added / this.halfLen * 45))}` , ex: extra }; }
    const tot = base + m; const mm = Math.floor(tot), ss = Math.floor((tot - mm) * 60);
    return { t: `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, add: null };
  }

  updatePassMarks() {
    this.markT = (this.markT || 0) + 1;
    for (const s of [1, 2]) {
      const g = this.passMarks[s], t = this.humanTeam(s);
      const p = t && t.ctrl[s];
      let q = null;
      if (p && p.hasBall && !p.pending && (this.state === 'play' || (this.state === 'setpiece' && this.setPiece && this.setPiece.taker === p))) {
        if (!p._prev || this.markT % 4 === 0) p._prev = this.previewReceiver(p);
        q = p._prev;
      } else if (p) p._prev = null;
      g.visible = !!q;
      if (q) { g.position.set(q.pos.x, q.jumpY, q.pos.z); g.cone.position.y = 2.9 * (q.data.height || 1) + 0.25 + Math.sin(this.time * 6) * 0.12; }
    }
  }

  updateRings() {
    this.updatePassMarks();
    for (const s of [1, 2]) {
      const ring = this.rings[s];
      const t = this.humanTeam(s);
      const p = t && t.ctrl[s];
      ring.visible = !!p && this.state !== 'replay' && this.state !== 'goal';
      if (p) { ring.position.set(p.pos.x, 0.03, p.pos.z); ring.rotation.y = p._stick && p._stick.m > 0.2 ? Math.atan2(p._stick.x, p._stick.z) : p.facing; }
    }
  }

  // ---------- запись и повтор ----------
  record(dt) {
    this.recT += dt;
    if (this.recT < 1 / 30) return;
    this.recT = 0;
    const b = this.ball;
    const f = { b: [b.pos.x, b.pos.y, b.pos.z, b.rot.x, b.rot.y, b.rot.z, b.rot.w], p: new Float32Array(this.all.length * 11), time: this.time };
    this.all.forEach((p, i) => {
      const o = i * 11, a = f.p;
      a[o] = p.pos.x; a[o + 1] = p.pos.z; a[o + 2] = p.facing; a[o + 3] = ANIMS.indexOf(p.anim); a[o + 4] = p.animT;
      a[o + 5] = p.phase; a[o + 6] = Math.hypot(p.vel.x, p.vel.z); a[o + 7] = p.jumpY; a[o + 8] = p.dive; a[o + 9] = p.diveH; a[o + 10] = p.look;
    });
    this.rec.push(f);
    if (this.rec.length > 30 * 9) this.rec.shift();
  }

  startReplay() {
    const g = this.goalInfo;
    const endT = g.time + 1.0;
    const frames = this.rec.filter(f => f.time >= g.time - 6 && f.time <= endT);
    if (frames.length < 10) return false;
    this.replay = { frames, i: 0, f: 0, side: g.team.side };
    this.state = 'replay';
    this.ball.owner = null;
    return true;
  }
  updateReplay(dt) {
    const r = this.replay;
    const nearEnd = r.i > r.frames.length - 30 * 2.6;
    const speed = nearEnd ? 0.45 : 1;
    r.f += dt * 30 * speed;
    while (r.f >= 1) { r.f -= 1; r.i++; }
    if (r.i >= r.frames.length - 1) { this.emit('replayEnd'); r.i = r.frames.length - 2; r.f = 1; }
    const A = r.frames[r.i], Bf = r.frames[r.i + 1], k = r.f;
    const b = this.ball;
    b.pos.set(lerp(A.b[0], Bf.b[0], k), lerp(A.b[1], Bf.b[1], k), lerp(A.b[2], Bf.b[2], k));
    b.rot.set(A.b[3], A.b[4], A.b[5], A.b[6]);
    b.vel.set(0, 0, 0);
    this.all.forEach((p, i) => {
      const o = i * 11, a = A.p, c = Bf.p;
      p.pos.x = lerp(a[o], c[o], k); p.pos.z = lerp(a[o + 1], c[o + 1], k);
      p.facing = a[o + 2] + angDiff(a[o + 2], c[o + 2]) * k;
      p.anim = ANIMS[a[o + 3]] || 'run'; p.animT = lerp(a[o + 4], c[o + 4], k) ; if (c[o + 4] < a[o + 4]) p.animT = a[o + 4];
      p.phase = lerp(a[o + 5], c[o + 5], k);
      const s = lerp(a[o + 6], c[o + 6], k), f = p.facing;
      p.vel.set(Math.sin(f) * s, 0, Math.cos(f) * s);
      p.jumpY = lerp(a[o + 7], c[o + 7], k); p.dive = a[o + 8]; p.diveH = a[o + 9]; p.look = a[o + 10];
    });
    this.replayDt = dt * speed;
  }
  endReplay() { this.replay = null; this.state = 'goal'; this.afterGoal(); }

  // для HUD
  ctxFor(slot) {
    const t = this.humanTeam(slot);
    if (!t) return 'menu';
    const o = this.ball.owner;
    return o && o.team === t ? 'att' : 'def';
  }
}

function colorDist(a, b) {
  const x = new THREE.Color(a), y = new THREE.Color(b);
  return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b);
}
export { ANIMS };
