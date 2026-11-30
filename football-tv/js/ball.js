// Мяч: гравитация, сопротивление воздуха, эффект Магнуса (подкрутка), отскоки,
// трение качения, штанги/перекладина и сетка ворот.
import * as THREE from 'three';
import { HL, HW, GW, GH, GD, POST_R, BALL_R } from './pitch.js';

const G = 9.81, DRAG = 0.011, MAGNUS = 0.0042, ROLL_C0 = 0.9, ROLL_C1 = 0.28;

// дистанция качения от скорости v0 до va (по модели dv/dt = -(c0 + c1 v))
function rollDist(v0, va) {
  const k = ROLL_C0 / ROLL_C1;
  return ((v0 - va) - k * Math.log((v0 + k) / (va + k))) / ROLL_C1;
}
// начальная скорость, чтобы мяч прокатился d метров и пришёл со скоростью va
export function passSpeed(d, va = 4) {
  let lo = va, hi = 45;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (rollDist(m, va) < d) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// время качения на дистанцию d от скорости v0
export function rollTime(v0, d) {
  const k = ROLL_C0 / ROLL_C1;
  // численно
  let v = v0, x = 0, t = 0;
  const dt = 0.02;
  while (x < d && v > 0.05 && t < 10) { v -= (ROLL_C0 + ROLL_C1 * v) * dt; x += v * dt; t += dt; }
  return t;
}

function ballTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, 512, 256);
  // оригинальный рисунок: изогнутые полосы и треугольники
  const cols = ['#11141c', '#00b37a', '#e3263f'];
  for (let i = 0; i < 6; i++) {
    g.save(); g.translate(i * 86 + 40, 128); g.rotate(i * 0.9);
    g.fillStyle = cols[i % 3];
    g.beginPath(); g.moveTo(-34, -20); g.quadraticCurveTo(0, -60, 34, -20); g.lineTo(18, 30); g.quadraticCurveTo(0, 10, -18, 30); g.closePath(); g.fill();
    g.restore();
  }
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2;
  for (let y = 32; y < 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(128, y + 20, 384, y - 20, 512, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Ball {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, BALL_R, 0);
    this.vel = new THREE.Vector3();
    this.spin = new THREE.Vector3();     // угловая скорость (рад/с) для подкрутки
    this.owner = null;                   // игрок, который ведёт мяч
    this.events = [];                    // 'post', 'net', 'bounce'
    this.inNet = 0;                      // 0 — нет, ±1 — в воротах справа/слева
    const geo = new THREE.SphereGeometry(BALL_R, 20, 14);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45 }));
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.renderOrder = 1;
    this.shadow = sh; scene.add(sh);
    this.rot = new THREE.Quaternion();
    this._q = new THREE.Quaternion(); this._ax = new THREE.Vector3(); this._tmp = new THREE.Vector3();
  }

  place(x, z, y = BALL_R) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.inNet = 0; }

  kick(vx, vy, vz, spinY = 0) {
    this.vel.set(vx, vy, vz);
    this.spin.set(0, spinY, 0);
    this.inNet = 0;
  }

  get airborne() { return this.pos.y > BALL_R + 0.02; }
  get speed() { return this.vel.length(); }

  step(dt) {
    const n = Math.ceil(dt / 0.008);
    const h = dt / n;
    for (let i = 0; i < n; i++) this._sub(h);
  }

  _sub(dt) {
    const p = this.pos, v = this.vel;
    const sp = v.length();
    if (p.y > BALL_R + 0.005 || v.y > 0.01) {
      // в воздухе
      v.y -= G * dt;
      v.multiplyScalar(1 - DRAG * sp * dt);
      // Магнус: a = k * (spin × v)
      const s = this.spin;
      v.x += MAGNUS * (s.y * v.z - s.z * v.y) * dt;
      v.z += MAGNUS * (s.x * v.y - s.y * v.x) * dt;
      v.y += MAGNUS * (s.z * v.x - s.x * v.z) * dt;
      s.multiplyScalar(1 - 0.35 * dt);
    } else {
      // качение
      p.y = BALL_R; v.y = 0;
      if (sp > 0.001) {
        const dec = (ROLL_C0 + ROLL_C1 * sp) * dt;
        const k = Math.max(0, sp - dec) / sp;
        v.x *= k; v.z *= k;
        // лёгкая подкрутка на земле
        const s = this.spin.y;
        if (Math.abs(s) > 0.1) { const a = -s * 0.0015 * dt * sp; const c = Math.cos(a), si = Math.sin(a); const vx = v.x * c - v.z * si; v.z = v.x * si + v.z * c; v.x = vx; }
        this.spin.multiplyScalar(1 - 2 * dt);
      }
    }
    p.addScaledVector(v, dt);
    // отскок от земли
    if (p.y < BALL_R) {
      p.y = BALL_R;
      if (v.y < -1.2) {
        if (v.y < -3) this.events.push({ t: 'bounce', v: -v.y });
        v.y = -v.y * 0.58; v.x *= 0.86; v.z *= 0.86;
        this.spin.multiplyScalar(0.6);
      } else v.y = 0;
    }
    this._goals(dt);
  }

  _goals(dt) {
    const p = this.pos, v = this.vel;
    if (Math.abs(p.x) < HL - 1.2 || Math.abs(p.z) > GW + GD + 1) return;
    const s = Math.sign(p.x);
    const gx = s * HL;
    const R = POST_R + BALL_R;
    // штанги (вертикальные отрезки)
    for (const z of [-GW, GW]) {
      if (p.y < GH + R) {
        const dx = p.x - gx, dz = p.z - z, d = Math.hypot(dx, dz);
        if (d < R && d > 1e-5) this._bounce(dx / d, 0, dz / d, R - d, 'post');
      }
    }
    // перекладина (горизонтальная по Z)
    if (Math.abs(p.z) < GW) {
      const dx = p.x - gx, dy = p.y - GH, d = Math.hypot(dx, dy);
      if (d < R && d > 1e-5) this._bounce(dx / d, dy / d, 0, R - d, 'post');
    }
    // внутри ворот — сетка гасит мяч
    const ax = Math.abs(p.x);
    if (ax > HL && ax < HL + GD + 0.5 && Math.abs(p.z) < GW + 0.05 && p.y < GH + 0.05) {
      if (!this.inNet && ax > HL + BALL_R) this.inNet = s;
      if (ax > HL + GD - BALL_R) {
        p.x = s * (HL + GD - BALL_R);
        if (v.x * s > 0) { this.events.push({ t: 'net', side: s, z: p.z, y: p.y, v: Math.abs(v.x) }); v.x *= -0.12; v.z *= 0.4; v.y *= 0.4; }
      }
      if (Math.abs(p.z) > GW - BALL_R) { p.z = Math.sign(p.z) * (GW - BALL_R); v.z *= -0.15; v.x *= 0.7; }
      if (p.y > GH - BALL_R && v.y > 0) { p.y = GH - BALL_R; v.y *= -0.1; v.x *= 0.6; }
    }
    // сетка снаружи (мяч прилетел сбоку/сверху в ворота с внешней стороны)
    if (!this.inNet && ax > HL + 0.1 && ax < HL + GD) {
      if (Math.abs(p.z) < GW + 0.15 && Math.abs(p.z) > GW - 0.15 && p.y < GH) { v.z *= -0.2; v.x *= 0.5; p.z = Math.sign(p.z) * (GW + 0.16); }
      if (p.y < GH + 0.15 && p.y > GH - 0.15 && Math.abs(p.z) < GW && v.y < 0) { v.y *= -0.2; v.x *= 0.5; p.y = GH + 0.16; }
    }
  }

  _bounce(nx, ny, nz, depth, kind) {
    const v = this.vel;
    const vn = v.x * nx + v.y * ny + v.z * nz;
    this.pos.x += nx * depth; this.pos.y += ny * depth; this.pos.z += nz * depth;
    if (vn < 0) {
      const e = 1.72; // 1 + коэффициент восстановления
      v.x -= e * vn * nx; v.y -= e * vn * ny; v.z -= e * vn * nz;
      if (-vn > 2) this.events.push({ t: kind, v: -vn });
      this.spin.multiplyScalar(0.5);
    }
  }

  // визуал
  sync(dt) {
    const p = this.pos;
    this.mesh.position.copy(p);
    const v = this._tmp.set(this.vel.x, 0, this.vel.z);
    const sp = v.length();
    if (sp > 0.01) {
      this._ax.set(v.z, 0, -v.x).normalize();
      this._q.setFromAxisAngle(this._ax, sp / BALL_R * dt);
      this.rot.premultiply(this._q);
    }
    if (Math.abs(this.spin.y) > 0.1) { this._q.setFromAxisAngle(this._ax.set(0, 1, 0), this.spin.y * dt * 0.5); this.rot.premultiply(this._q); }
    this.mesh.quaternion.copy(this.rot);
    this.shadow.position.set(p.x, 0.012, p.z);
    const hk = Math.max(0.25, 1 - p.y / 12);
    this.shadow.scale.setScalar(0.9 + p.y * 0.05);
    this.shadow.material.opacity = 0.38 * hk;
  }

  // где окажется мяч через t секунд (грубый прогноз без столкновений)
  predict(t, out) {
    const p = this.pos, v = this.vel;
    out = out || new THREE.Vector3();
    if (!this.airborne && Math.abs(v.y) < 0.01) {
      const sp = Math.hypot(v.x, v.z);
      if (sp < 0.01) return out.copy(p);
      // интегрируем качение
      let s = sp, d = 0, tt = 0; const dt = 0.03;
      while (tt < t && s > 0.02) { s -= (ROLL_C0 + ROLL_C1 * s) * dt; d += Math.max(0, s) * dt; tt += dt; }
      return out.set(p.x + v.x / sp * d, BALL_R, p.z + v.z / sp * d);
    }
    // полёт (без сопротивления, с отскоком)
    let x = p.x, y = p.y, z = p.z, vx = v.x, vy = v.y, vz = v.z; const dt = 0.02;
    for (let tt = 0; tt < t; tt += dt) {
      vy -= G * dt; const k = 1 - DRAG * Math.hypot(vx, vy, vz) * dt; vx *= k; vy *= k; vz *= k;
      x += vx * dt; y += vy * dt; z += vz * dt;
      if (y < BALL_R) { y = BALL_R; if (vy < -1.2) { vy = -vy * 0.58; vx *= 0.86; vz *= 0.86; } else { vy = 0; const s = Math.hypot(vx, vz); if (s > 0.01) { const kk = Math.max(0, s - (ROLL_C0 + ROLL_C1 * s) * dt) / s; vx *= kk; vz *= kk; } } }
    }
    return out.set(x, y, z);
  }
}

export { HL, HW };
