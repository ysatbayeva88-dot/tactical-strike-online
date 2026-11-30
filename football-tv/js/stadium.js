// Стадион: газон с полосами и разметкой, ворота с сетками, рекламные борта,
// трибуны-чаша с болельщиками (InstancedMesh + шейдер прыжков), крыша и прожекторы.
import * as THREE from 'three';
import { HL, HW, GW, GH, GD, PEN_X, PEN_W, BOX_X, BOX_W } from './pitch.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- газон ----------
function pitchTexture(size) {
  const MX = 115, MZ = 78; // поле + поля по 5 м
  const w = size, h = Math.round(size * MZ / MX), k = w / MX;
  return canvasTex(w, h, (g) => {
    const X = x => (x + MX / 2) * k, Z = z => (z + MZ / 2) * k;
    // полосы
    const n = 20, sw = 105 / n;
    g.fillStyle = '#2f7d32'; g.fillRect(0, 0, w, h);
    for (let i = -2; i < n + 2; i++) {
      g.fillStyle = i % 2 ? '#357f34' : '#2c7430';
      g.fillRect(X(-HL + i * sw), 0, sw * k + 1, h);
    }
    // поперечный «шахматный» рисунок косилки, очень слабый
    g.globalAlpha = 0.025;
    for (let j = 0; j < 12; j++) { g.fillStyle = j % 2 ? '#fff' : '#000'; g.fillRect(0, Z(-MZ / 2 + j * MZ / 12), w, MZ / 12 * k); }
    // шум травы
    g.globalAlpha = 1;
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = (Math.random() - 0.5) * 16;
      d[i] += r * 0.6; d[i + 1] += r; d[i + 2] += r * 0.4;
    }
    g.putImageData(img, 0, 0);
    // виньетка у краёв (вытоптанные зоны у ворот)
    for (const s of [-1, 1]) {
      const gr = g.createRadialGradient(X(s * (HL - 6)), Z(0), 0, X(s * (HL - 6)), Z(0), 14 * k);
      gr.addColorStop(0, 'rgba(95,80,40,.18)'); gr.addColorStop(1, 'rgba(95,80,40,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    // разметка
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.fillStyle = 'rgba(255,255,255,.92)';
    g.lineWidth = Math.max(2, 0.12 * k);
    const rect = (x0, z0, x1, z1) => g.strokeRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k);
    rect(-HL, -HW, HL, HW);
    g.beginPath(); g.moveTo(X(0), Z(-HW)); g.lineTo(X(0), Z(HW)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), 9.15 * k, 0, Math.PI * 2); g.stroke();
    const dot = (x, z, r) => { g.beginPath(); g.arc(X(x), Z(z), r * k, 0, Math.PI * 2); g.fill(); };
    dot(0, 0, 0.22);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -HL : PEN_X, x1 = s < 0 ? -PEN_X : HL;
      rect(x0, -PEN_W, x1, PEN_W);
      rect(s < 0 ? -HL : BOX_X, -BOX_W, s < 0 ? -BOX_X : HL, BOX_W);
      dot(s * (HL - 11), 0, 0.2);
      // дуга штрафной
      const a = Math.acos((16.5 - 11) / 9.15);
      g.beginPath();
      if (s < 0) g.arc(X(-HL + 11), Z(0), 9.15 * k, -a, a);
      else g.arc(X(HL - 11), Z(0), 9.15 * k, Math.PI - a, Math.PI + a);
      g.stroke();
      // угловые дуги
      for (const t of [-1, 1]) {
        g.beginPath();
        const cx = X(s * HL), cz = Z(t * HW);
        const st = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : (t < 0 ? Math.PI / 2 : Math.PI);
        g.arc(cx, cz, 1 * k, st, st + Math.PI / 2); g.stroke();
      }
    }
  });
}

function netTexture() {
  const t = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const SPONSORS = ['VOLTEX', 'NEXARA', 'ORBITA AIR', 'KROSSWAY', 'PIXELBANK', 'AEROLUX', 'MONTEVA', 'ZENTRO', 'HYPERMILK', 'GOALNET'];
const SP_COL = ['#00e38c', '#2f7bff', '#ff3b4e', '#ffd400', '#ff7a00', '#7a2bd9', '#00b8d9', '#f06aa8'];
function adTexture(seed) {
  const t = canvasTex(2048, 64, (g, w, h) => {
    let x = 0, i = seed;
    while (x < w) {
      const name = SPONSORS[i % SPONSORS.length], col = SP_COL[(i * 3) % SP_COL.length];
      const bw = 256;
      g.fillStyle = i % 2 ? '#0b0f1a' : col; g.fillRect(x, 0, bw, h);
      g.fillStyle = i % 2 ? col : '#0b0f1a';
      g.font = '800 italic 40px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, x + bw / 2, h / 2 + 2);
      x += bw; i++;
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ---------- чаша трибун ----------
const IN_A = HL + 9.5, IN_B = HW + 8.5, IN_R = 7;
function stations(step) {
  const out = [];
  const A = IN_A - IN_R, B = IN_B - IN_R;
  // обходим по часовой: верхняя сторона (z=-), правый торец, нижняя, левый
  const pushLine = (x0, z0, x1, z1, nx, nz) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / step));
    for (let i = 0; i < n; i++) { const f = i / n; out.push({ x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, nx, nz }); }
  };
  const pushArc = (cx, cz, a0) => {
    const n = 8;
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI / 2; const nx = Math.cos(a), nz = Math.sin(a); out.push({ x: cx + nx * IN_R, z: cz + nz * IN_R, nx, nz }); }
  };
  pushLine(-A, -IN_B, A, -IN_B, 0, -1); pushArc(A, -B, -Math.PI / 2);
  pushLine(IN_A, -B, IN_A, B, 1, 0); pushArc(A, B, 0);
  pushLine(A, IN_B, -A, IN_B, 0, 1); pushArc(-A, B, Math.PI / 2);
  pushLine(-IN_A, B, -IN_A, -B, -1, 0); pushArc(-A, -B, Math.PI);
  out.push(out[0]);
  // длина по периметру (для UV)
  let s = 0; out[0].s = 0;
  for (let i = 1; i < out.length; i++) { s += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z); out[i].s = s; }
  return out;
}

function sweep(st, profile, material, opts = {}) {
  const nu = st.length, nv = profile.length;
  const pos = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2), col = new Float32Array(nu * nv * 3);
  const vlen = [0];
  for (let j = 1; j < nv; j++) vlen.push(vlen[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const p = st[i], [d, h] = profile[j], k = i * nv + j;
    pos[k * 3] = p.x + p.nx * d; pos[k * 3 + 1] = h; pos[k * 3 + 2] = p.z + p.nz * d;
    uv[k * 2] = p.s / (opts.uScale || 10); uv[k * 2 + 1] = vlen[j] / (opts.vScale || 1);
    const c = opts.color ? opts.color(p, j, i) : [1, 1, 1];
    col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
  }
  const idx = [];
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = (i + 1) * nv + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

const PROFILE = [[0, 0], [0, 1.4], [16, 12.4], [17.6, 12.4], [17.6, 14.4], [19, 14.6], [37, 31], [37, 36.5]];
function profileHeight(d) {
  for (let j = 1; j < PROFILE.length; j++) {
    const [d0, h0] = PROFILE[j - 1], [d1, h1] = PROFILE[j];
    if (d <= d1 && d1 > d0) return h0 + (h1 - h0) * (d - d0) / (d1 - d0);
  }
  return PROFILE[PROFILE.length - 1][1];
}

function seatTexture() {
  const t = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#1b2233'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a3348'; g.fillRect(0, 0, w, h * 0.55);
    g.fillStyle = '#0c0f17'; g.fillRect(0, h * 0.9, w, h * 0.1);
    for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, 0, 1, h * 0.55); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- болельщики ----------
function fanGeometry() {
  const parts = [];
  const add = (geo, part, tx, ty, tz) => {
    geo.translate(tx, ty, tz);
    const n = geo.attributes.position.count, a = new Float32Array(n).fill(part);
    geo.setAttribute('aPart', new THREE.BufferAttribute(a, 1));
    geo.deleteAttribute('uv');
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  add(new THREE.BoxGeometry(0.44, 0.56, 0.26), 0, 0, 0.78, 0);
  add(new THREE.IcosahedronGeometry(0.13, 0), 1, 0, 1.2, 0);
  add(new THREE.BoxGeometry(0.11, 0.46, 0.11), 2, -0.29, 0.8, 0);
  add(new THREE.BoxGeometry(0.11, 0.46, 0.11), 2, 0.29, 0.8, 0);
  add(new THREE.BoxGeometry(0.4, 0.5, 0.24), 3, 0, 0.25, 0.02);
  // склейка
  let total = 0; parts.forEach(p => total += p.attributes.position.count);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), part = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); part.set(p.attributes.aPart.array, o);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
  return g;
}

function crowdMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aPart; uniform float uTime; uniform float uExcite; uniform float uHomeEx; uniform float uAwayEx;
        float fanHash() { float seed = instanceMatrix[3][0] * 0.371 + instanceMatrix[3][2] * 0.713 + instanceMatrix[3][1] * 1.37; return fract(sin(seed) * 43758.5453); }`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        float h = fanHash();
        float side = instanceMatrix[3][0] < 0.0 ? uHomeEx : uAwayEx;
        float ex = clamp(uExcite * side, 0.0, 1.0);
        float sp = 5.0 + h * 5.0;
        float jump = max(0.0, sin(uTime * sp + h * 60.0));
        float idle = step(0.82, h) * 0.04 * jump;
        transformed.y += idle + jump * ex * (0.18 + h * 0.3);
        if (aPart > 1.5 && aPart < 2.5) {
          float up = clamp(ex * 1.4 + step(0.93, h) * 0.6, 0.0, 1.0);
          transformed.y += up * 0.62;
          transformed.x *= 1.0 + up * 0.25 * sin(uTime * 7.0 + h * 9.0);
        }`)
      .replace('#include <color_vertex>', `
        vColor = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          float hc = fanHash();
          vec3 skin = mix(vec3(0.95, 0.78, 0.62), vec3(0.30, 0.19, 0.12), fract(hc * 13.7));
          vec3 pants = mix(vec3(0.08, 0.09, 0.12), vec3(0.22, 0.26, 0.38), fract(hc * 5.3));
          vColor = aPart > 0.5 && aPart < 1.5 ? skin : (aPart > 2.5 ? pants : instanceColor);
        #endif`);
  };
  return m;
}

function glowTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,250,235,.85)');
    gr.addColorStop(0.4, 'rgba(200,220,255,.18)'); gr.addColorStop(1, 'rgba(200,220,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export class Stadium {
  constructor(scene, quality) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.uniforms = { uTime: { value: 0 }, uExcite: { value: 0 }, uHomeEx: { value: 1 }, uAwayEx: { value: 1 } };
    this.excite = 0; this.exciteTarget = 0;
    this.buildPitch(quality);
    this.buildGoals();
    this.buildBoards();
    this.buildBowl();
    this.buildCrowd(quality);
    this.buildLights();
    this.buildSky();
  }

  buildPitch(q) {
    const tex = pitchTexture(q.shadowSize >= 2048 ? 4096 : 2048);
    tex.anisotropy = q.aniso; tex.generateMipmaps = true;
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(115, 78), m);
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true;
    this.group.add(pitch);
    this.pitchMat = m;
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(2 * IN_A + 2, 2 * IN_B + 2), new THREE.MeshLambertMaterial({ color: 0x1f5524 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02; outer.receiveShadow = true;
    this.group.add(outer);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0x07090f }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3;
    this.group.add(ground);
    // угловые флажки
    const poleM = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }), flagM = new THREE.MeshLambertMaterial({ color: 0xffd400, side: THREE.DoubleSide });
    const flagG = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 1.15, 0), new THREE.Vector3(0.45, 1.32, 0)]);
    flagG.computeVertexNormals();
    this.flags = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), poleM);
      p.position.set(sx * HL, 0.75, sz * HW); p.castShadow = true;
      const f = new THREE.Mesh(flagG, flagM); f.position.set(sx * HL, 0, sz * HW);
      this.group.add(p, f); this.flags.push(f);
    }
  }

  buildGoals() {
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2 });
    const gray = new THREE.MeshLambertMaterial({ color: 0xcfd3da });
    const nt = netTexture();
    this.nets = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const post = new THREE.CylinderGeometry(0.06, 0.06, GH, 12);
      for (const z of [-GW, GW]) {
        const p = new THREE.Mesh(post, white); p.position.set(s * HL, GH / 2, z); p.castShadow = true; g.add(p);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, GH, 6), gray); b.position.set(s * (HL + GD), GH / 2, z); g.add(b);
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, GD, 6), gray); t.rotation.z = Math.PI / 2; t.position.set(s * (HL + GD / 2), GH, z); g.add(t);
        const bt = t.clone(); bt.position.y = 0.02; g.add(bt);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GW * 2 + 0.12, 12), white);
      bar.rotation.x = Math.PI / 2; bar.position.set(s * HL, GH, 0); bar.castShadow = true; g.add(bar);
      const bb = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, GW * 2, 6), gray);
      bb.rotation.x = Math.PI / 2; bb.position.set(s * (HL + GD), GH, 0); g.add(bb);
      const bb2 = bb.clone(); bb2.position.y = 0.02; g.add(bb2);
      // сетка
      const mk = (w, h, rx, ry) => { const t = nt.clone(); t.needsUpdate = true; t.repeat.set(w / 0.5, h / 0.5); return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, opacity: 0.8, depthWrite: false }); };
      const backG = new THREE.PlaneGeometry(GW * 2, GH, 18, 7);
      const back = new THREE.Mesh(backG, mk(GW * 2, GH));
      back.rotation.y = Math.PI / 2; back.position.set(s * (HL + GD), GH / 2, 0);
      g.add(back);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(GD, GW * 2), mk(GD, GW * 2));
      top.rotation.x = -Math.PI / 2; top.position.set(s * (HL + GD / 2), GH, 0); g.add(top);
      for (const z of [-GW, GW]) {
        const side = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), mk(GD, GH));
        side.position.set(s * (HL + GD / 2), GH / 2, z); g.add(side);
      }
      this.group.add(g);
      this.nets.push({ s, geo: backG, base: Float32Array.from(backG.attributes.position.array), hit: null, amp: 0, mesh: back });
    }
  }

  // прогиб сетки от мяча: z (поперёк) и y — точка удара
  netHit(side, z, y, power) {
    const n = this.nets.find(n => n.s === side);
    if (!n) return;
    n.hit = { z, y }; n.amp = Math.min(0.9, 0.25 + power * 0.03);
  }

  buildBoards() {
    this.adTex = [];
    const mk = (len, seed) => {
      const t = adTexture(seed); t.repeat.set(len / 30, 1); this.adTex.push(t);
      return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
    };
    const H = 0.95;
    const sides = [
      { len: 104, x: 0, z: -(HW + 4.5), ry: 0 }, { len: 104, x: 0, z: HW + 4.5, ry: Math.PI },
      { len: 30, x: -(HL + 5.2), z: -22, ry: Math.PI / 2 }, { len: 30, x: -(HL + 5.2), z: 22, ry: Math.PI / 2 },
      { len: 30, x: HL + 5.2, z: -22, ry: -Math.PI / 2 }, { len: 30, x: HL + 5.2, z: 22, ry: -Math.PI / 2 },
    ];
    const backM = new THREE.MeshLambertMaterial({ color: 0x10131b });
    sides.forEach((s, i) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(s.len, H), mk(s.len, i * 3));
      b.position.set(s.x, H / 2, s.z); b.rotation.y = s.ry;
      const box = new THREE.Mesh(new THREE.BoxGeometry(s.len, H, 0.3), backM);
      box.position.copy(b.position); box.rotation.y = s.ry; box.translateZ(-0.16);
      this.group.add(b, box);
    });
  }

  buildBowl() {
    const st = stations(3);
    this.st = st;
    const seatT = seatTexture();
    const mat = new THREE.MeshLambertMaterial({ map: seatT, vertexColors: true });
    const bowl = sweep(st, PROFILE, mat, {
      uScale: 0.6, vScale: 0.85,
      color: (p, j) => (j === 0 || j === 3 || j === 6) ? [0.55, 0.57, 0.62] : [1, 1, 1],
    });
    bowl.receiveShadow = false;
    this.group.add(bowl);
    // LED-кольцо между ярусами
    const ledT = adTexture(5); ledT.repeat.set(1, 1);
    this.adTex.push(ledT);
    const ring = sweep(st, [[17.5, 12.45], [17.5, 14.35]], new THREE.MeshBasicMaterial({ map: ledT, toneMapped: false, side: THREE.DoubleSide }), { uScale: -64, vScale: -1.9 });
    this.group.add(ring);
    // крыша
    const roofM = new THREE.MeshLambertMaterial({ color: 0x1a1f2b, side: THREE.DoubleSide });
    const roof = sweep(st, [[28, 37.5], [37, 36.5], [52, 37], [52, 39], [28, 39.3], [28, 37.5]], roofM, {});
    this.group.add(roof);
    const strip = sweep(st, [[28.2, 37.4], [28.2, 37.1]], new THREE.MeshBasicMaterial({ color: 0xeef3ff, toneMapped: false, side: THREE.DoubleSide }), {});
    this.group.add(strip);
    // большой экран над торцом
    this.screenCanvas = document.createElement('canvas'); this.screenCanvas.width = 512; this.screenCanvas.height = 192;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-1, 1]) {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(20, 7.5), new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }));
      scr.position.set(sx * (IN_A + 30), 34, 0); scr.rotation.y = -sx * Math.PI / 2;
      const fr = new THREE.Mesh(new THREE.BoxGeometry(21, 8.5, 0.8), roofM); fr.position.copy(scr.position); fr.rotation.y = scr.rotation.y; fr.translateZ(-0.45);
      this.group.add(fr, scr);
    }
    this.setScreen('ФУТБОЛ TV', '');
  }

  setScreen(top, bottom) {
    const g = this.screenCanvas.getContext('2d'), w = 512, h = 192;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0d1424'); gr.addColorStop(1, '#05070d');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#00e38c'; g.fillRect(0, h - 8, w, 8);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 italic 76px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillText(top, w / 2, bottom ? 72 : h / 2);
    if (bottom) { g.font = '700 40px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillStyle = '#9fb3d1'; g.fillText(bottom, w / 2, 148); }
    this.screenTex.needsUpdate = true;
  }

  buildCrowd(q) {
    // места: ряды на нижнем и верхнем ярусе
    const seats = [];
    const st = stations(0.62);
    const rows = [];
    for (let d = 1.0; d < 15.6; d += 0.88) rows.push(d);
    for (let d = 19.6; d < 36.2; d += 0.88) rows.push(d);
    for (const d of rows) {
      const h = profileHeight(d);
      // на внешних рядах периметр длиннее — пропускаем меньше мест
      for (let i = 0; i < st.length - 1; i++) {
        const p = st[i];
        const reps = 1 + Math.floor(d / 14);
        for (let r = 0; r < reps; r++) {
          const pn = st[i + 1], f = r / reps;
          const bx = p.x + (pn.x - p.x) * f, bz = p.z + (pn.z - p.z) * f;
          seats.push([bx + p.nx * d, h, bz + p.nz * d, Math.atan2(-p.nx, -p.nz)]);
        }
      }
    }
    // перемешиваем, чтобы при малом числе болельщиков заполнение было равномерным
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    this.seats = seats;
    const max = Math.min(seats.length, QUALITY_MAX);
    const geo = fanGeometry();
    const mesh = new THREE.InstancedMesh(geo, crowdMaterial(this.uniforms), max);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), ax = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < max; i++) {
      const s = seats[i];
      qt.setFromAxisAngle(ax, s[3] + (Math.random() - 0.5) * 0.5);
      const k = 0.9 + Math.random() * 0.2;
      sc.set(k, k * (0.92 + Math.random() * 0.16), k);
      ps.set(s[0] + (Math.random() - 0.5) * 0.15, s[1], s[2] + (Math.random() - 0.5) * 0.15);
      m4.compose(ps, qt, sc); mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, new THREE.Color(0x888888));
    }
    mesh.frustumCulled = false;
    mesh.count = Math.min(max, q.crowd);
    this.crowd = mesh;
    this.group.add(mesh);
  }
  setCrowdCount(n) { this.crowd.count = Math.min(this.crowd.instanceMatrix.count, n); }

  // раскраска болельщиков: хозяева — за левыми воротами и большая часть боковых трибун
  setTeams(homeCols, awayCols) {
    const c = new THREE.Color(), m4 = new THREE.Matrix4(), p = new THREE.Vector3();
    const neutral = ['#d8dde6', '#3a4256', '#1d2333', '#8a95a8', '#5a4636'];
    for (let i = 0; i < this.crowd.instanceMatrix.count; i++) {
      this.crowd.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
      const behindHome = p.x < -HL - 5, behindAway = p.x > HL + 5;
      const r = Math.random();
      let col;
      if (behindHome) col = r < 0.85 ? homeCols[r < 0.6 ? 0 : 1] : neutral[i % 5];
      else if (behindAway) col = r < 0.85 ? awayCols[r < 0.6 ? 0 : 1] : neutral[i % 5];
      else col = r < 0.45 ? homeCols[r < 0.3 ? 0 : 1] : r < 0.75 ? awayCols[r < 0.62 ? 0 : 1] : neutral[i % 5];
      c.set(col); c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      this.crowd.setColorAt(i, c);
    }
    this.crowd.instanceColor.needsUpdate = true;
  }

  buildLights() {
    const tex = glowTexture();
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const st = stations(13);
    this.glows = [];
    for (let i = 0; i < st.length - 1; i++) {
      const p = st[i];
      const s = new THREE.Sprite(mat); s.position.set(p.x + p.nx * 28.6, 37.2, p.z + p.nz * 28.6);
      s.scale.set(7, 7, 1); this.group.add(s); this.glows.push(s);
    }
  }

  buildSky() {
    const g = new THREE.SphereGeometry(600, 24, 12);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ float h = normalize(vP).y;
        vec3 c = mix(vec3(0.07,0.09,0.16), vec3(0.01,0.015,0.04), smoothstep(0.0, 0.6, h));
        c += vec3(0.10,0.08,0.05) * exp(-abs(h) * 14.0);
        float st = step(0.9985, fract(sin(dot(floor(vP.xz*0.4 + vP.y*0.3), vec2(12.9898,78.233))) * 43758.5453)) * smoothstep(0.15, 0.5, h);
        gl_FragColor = vec4(c + st * 0.6, 1.0); }`,
    });
    const sky = new THREE.Mesh(g, m); sky.renderOrder = -1;
    this.group.add(sky);
  }

  update(dt, t) {
    this.uniforms.uTime.value = t;
    this.excite += (this.exciteTarget - this.excite) * Math.min(1, dt * 3);
    this.exciteTarget *= Math.pow(0.5, dt / 2.2);
    this.uniforms.uExcite.value = 0.15 + this.excite;
    for (const tx of this.adTex) tx.offset.x = (tx.offset.x + dt * 0.012) % 1;
    for (const f of this.flags) f.rotation.y = Math.sin(t * 2.3 + f.position.x) * 0.35;
    // сетки
    for (const n of this.nets) {
      if (n.amp < 0.002 && !n.dirty) continue;
      const a = n.geo.attributes.position.array, b = n.base;
      for (let i = 0; i < a.length; i += 3) {
        let off = 0;
        if (n.hit) {
          const dz = b[i] + n.hit.z, dy = (b[i + 1] + GH / 2) - n.hit.y;   // локальные координаты плоскости
          off = n.amp * Math.exp(-(dz * dz + dy * dy) / 1.4);
        }
        a[i + 2] = b[i + 2] + off * n.s;
      }
      n.geo.attributes.position.needsUpdate = true;
      n.amp *= Math.pow(0.02, dt);
      n.dirty = n.amp >= 0.002;
    }
  }
  // реакция трибун: 0..1, side: 'home' | 'away' | null
  cheer(level, side) {
    this.exciteTarget = Math.max(this.exciteTarget, level);
    this.uniforms.uHomeEx.value = side === 'away' ? 0.25 : 1;
    this.uniforms.uAwayEx.value = side === 'home' ? 0.25 : 1;
  }
}

const QUALITY_MAX = 14000;
