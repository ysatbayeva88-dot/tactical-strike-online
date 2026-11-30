// ТВ-камера сбоку (как в трансляции) + камеры повтора и празднования.
import * as THREE from 'three';
import { HL, HW, clamp } from './pitch.js';

const PRESETS = {
  tv:    { h: 17, d: 39, fov: 30, lead: 0.9 },
  wide:  { h: 29, d: 60, fov: 30, lead: 0.85 },
  close: { h: 11, d: 27, fov: 34, lead: 0.95 },
};

export class TVCamera {
  constructor(cam) {
    this.cam = cam;
    this.look = new THREE.Vector3();
    this.pos = new THREE.Vector3(0, 20, 46);
    this.preset = 'tv';
    this.mode = 'tv';
    this.shake = 0;
    this.orbitT = 0;
    this._v = new THREE.Vector3();
  }
  setPreset(p) { this.preset = PRESETS[p] ? p : 'tv'; }

  // мгновенно поставить камеру (после затемнения)
  snap(target) { this.update(target, 1, true); }

  update(target, dt, snap) {
    const P = PRESETS[this.preset];
    const k = snap ? 1 : 1 - Math.exp(-dt * 2.4);
    if (this.mode === 'tv') {
      const tx = clamp(target.x * P.lead, -HL + 8, HL - 8);
      const tz = clamp(target.z, -HW, HW);
      const wantLook = this._v.set(tx, 0, tz * 0.55 - 2);
      this.look.lerp(wantLook, k);
      // камера чуть смещается к углу, когда мяч у ворот
      const edge = clamp((Math.abs(target.x) - 30) / 22, 0, 1);
      const px = this.look.x * 0.86, pz = P.d + tz * 0.18 - edge * 4, ph = P.h + edge * 1.5;
      this.pos.lerp(this._v.set(px, ph, pz), k);
      this.cam.fov += ((P.fov - edge * 2) - this.cam.fov) * k;
    } else if (this.mode === 'orbit') {
      // празднование: облёт вокруг игрока
      this.orbitT += dt * 0.35;
      const r = 9, a = this.orbitBase + this.orbitT;
      this.look.lerp(this._v.set(target.x, 1.3, target.z), 1 - Math.exp(-dt * 4));
      this.pos.lerp(this._v.set(target.x + Math.sin(a) * r, 2.8, target.z + Math.cos(a) * r), 1 - Math.exp(-dt * 2));
      this.cam.fov += (38 - this.cam.fov) * k;
    } else if (this.mode === 'replay') {
      // низкая камера за воротами, следит за мячом
      const s = this.replaySide;
      this.look.lerp(this._v.set(target.x, Math.max(0.5, target.y * 0.6), target.z), 1 - Math.exp(-dt * 5));
      this.pos.lerp(this._v.set(s * (HL + 6.5), 3.2, clamp(target.z * 0.5 + this.replayZ, -22, 22)), 1 - Math.exp(-dt * 2));
      this.cam.fov += (40 - this.cam.fov) * k;
    } else if (this.mode === 'free') {
      // позиции задаются извне (меню, редактор)
    }
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.25;
      this.cam.position.x += (Math.random() - 0.5) * a; this.cam.position.y += (Math.random() - 0.5) * a;
    }
    this.cam.lookAt(this.look);
    this.cam.updateProjectionMatrix();
  }
  startOrbit(target) { this.mode = 'orbit'; this.orbitT = 0; this.orbitBase = Math.atan2(this.pos.x - target.x, this.pos.z - target.z); }
  startReplay(side) { this.mode = 'replay'; this.replaySide = side; this.replayZ = (Math.random() - 0.5) * 16; }
  tv() { this.mode = 'tv'; }
}
