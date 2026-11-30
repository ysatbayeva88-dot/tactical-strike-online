import * as THREE from 'three';
import { Input } from './input.js';
import { PadHost } from './net.js';
import { setupLobby } from './lobby.js';
import { Gfx, guessQuality } from './gfx.js';
import { Stadium } from './stadium.js';
import { Ball } from './ball.js';
import { TVCamera } from './camera.js';
import { B } from './config.js';

const input = new Input();
const host = new PadHost(input);
const lobby = setupLobby(host, input);
host.start();
const q = new URLSearchParams(location.search).get('q') || guessQuality();
const gfx = new Gfx(document.getElementById('gl'), q);
const stadium = new Stadium(gfx.scene, gfx.q);
stadium.setTeams(['#1d4fd8', '#e8eef7'], ['#d81e2c', '#11141c']);
const ball = new Ball(gfx.scene);
const tvcam = new TVCamera(gfx.camera);
document.getElementById('loading').style.display = 'none';
document.getElementById('fade').style.opacity = 0;
lobby.mode('mini');
let last = performance.now(), t = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
  for (const s of [1, 2]) {
    const ev = input.take(s); const st = input.stick(s);
    for (const [i, sec] of ev.releases) if (i === B.SHOT) { const p = 12 + Math.min(1, sec) * 22; ball.kick(p, 3 + sec * 6, -st.y * 8, st.x * 25); }
    for (const i of ev.presses) if (i === B.PASS) ball.place(30, (Math.random() - .5) * 10);
  }
  ball.step(dt); ball.sync(dt);
  for (const e of ball.events) if (e.t === 'net') stadium.netHit(e.side, e.z, e.y, e.v);
  ball.events.length = 0;
  stadium.update(dt, t);
  tvcam.update(ball.pos, dt);
  gfx.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__tv = { input, host, ball, stadium, tvcam, gfx };
