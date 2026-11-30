// Процедурная 3D-модель футболиста: голова с лицом, причёски, шея, торс, руки, ноги, бутсы,
// номер и фамилия на спине. Каждая кость — один меш с цветами вершин (мало вызовов отрисовки).
// Анимации (бег, спринт, удар, пас, подкат, празднование, прыжок вратаря) — процедурные.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _c = new THREE.Color();
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  _c.set(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const T = (g, x = 0, y = 0, z = 0) => { g.translate(x, y, z); return g; };
const S = (g, x = 1, y = 1, z = 1) => { g.scale(x, y, z); return g; };
const R = (g, x = 0, y = 0, z = 0) => { if (x) g.rotateX(x); if (y) g.rotateY(y); if (z) g.rotateZ(z); return g; };
function merge(list) { return mergeGeometries(list.filter(Boolean), false); }
function mix(a, b, k) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString(); }
// капсула вдоль -Y от 0 до -len
function limb(r0, r1, len, col, seg = 10) {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg, 1, false);
  T(g, 0, -len / 2, 0);
  const top = T(new THREE.SphereGeometry(r0, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0, 0);
  const bot = T(new THREE.SphereGeometry(r1, seg, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0, -len, 0);
  return [paint(g, col), paint(top, col), paint(bot, col)];
}

// ---------- голова ----------
function headGeo(d, hd) {
  const skin = d.skin, hair = d.hairColor, parts = [];
  const r = 0.112;
  parts.push(paint(S(new THREE.SphereGeometry(r, 18, 14), 0.9, 1.06, 1.0), skin));                // череп
  parts.push(paint(T(S(new THREE.SphereGeometry(r * 0.84, 14, 10), 0.86, 0.8, 0.95), 0, -0.05, 0.018), skin)); // челюсть
  parts.push(paint(T(S(new THREE.SphereGeometry(0.034, 8, 6), 0.45, 1, 0.75), -0.1, -0.005, 0), mix(skin, '#000', 0.08)));  // уши
  parts.push(paint(T(S(new THREE.SphereGeometry(0.034, 8, 6), 0.45, 1, 0.75), 0.1, -0.005, 0), mix(skin, '#000', 0.08)));
  // нос
  parts.push(paint(T(R(S(new THREE.ConeGeometry(0.019, 0.05, 6), 1, 1, 0.8), -0.25), 0, -0.012, 0.11), mix(skin, '#000', 0.05)));
  // глаза: белок + радужка
  for (const sx of [-1, 1]) {
    parts.push(paint(T(S(new THREE.SphereGeometry(0.017, 8, 6), 1.2, 0.8, 0.6), sx * 0.037, 0.018, 0.093), '#f4f1ea'));
    parts.push(paint(T(new THREE.SphereGeometry(0.0095, 6, 5), sx * 0.037, 0.018, 0.1025), '#2a1a10'));
    // бровь
    parts.push(paint(T(R(new THREE.BoxGeometry(0.036, 0.008, 0.012), 0, 0, sx * -0.12), sx * 0.038, 0.043, 0.098), mix(hair, '#000', 0.2)));
  }
  // рот
  parts.push(paint(T(new THREE.BoxGeometry(0.036, 0.007, 0.01), 0, -0.052, 0.098), mix(skin, '#6b1d1d', 0.55)));
  // борода
  const bc = d.beard;
  if (bc === 'stubble') parts.push(paint(T(S(new THREE.SphereGeometry(r * 0.855, 14, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), 0.87, 0.82, 0.97), 0, -0.05, 0.02), mix(skin, hair, 0.35)));
  if (bc === 'goatee') parts.push(paint(T(S(new THREE.SphereGeometry(0.03, 8, 6), 1.1, 1.3, 0.7), 0, -0.088, 0.075), hair));
  if (bc === 'full') parts.push(paint(T(S(new THREE.SphereGeometry(r * 0.87, 14, 10, 0, Math.PI * 2, Math.PI * 0.47, Math.PI * 0.53), 0.9, 0.9, 1.0), 0, -0.052, 0.022), hair));
  // волосы
  const cap = (k = 1.06, theta = 0.55, col = hair) => paint(T(S(new THREE.SphereGeometry(r * k, 18, 10, 0, Math.PI * 2, 0, Math.PI * theta), 0.92, 1.05, 1.02), 0, 0.006, -0.008), col);
  const h = d.hair;
  if (h === 'short') { parts.push(cap(1.07, 0.5)); parts.push(paint(T(S(new THREE.SphereGeometry(r * 1.03, 14, 8, Math.PI * 1.02, Math.PI * 0.96, Math.PI * 0.3, Math.PI * 0.32), 0.93, 1.05, 1.02), 0, 0, -0.004), hair)); }
  else if (h === 'buzz') parts.push(cap(1.025, 0.52, mix(skin, hair, 0.7)));
  else if (h === 'curly' || h === 'afro') {
    parts.push(cap(1.06, 0.52));
    const n = h === 'afro' ? 70 : 34, rr = h === 'afro' ? 0.155 : 0.12;
    for (let i = 0; i < n; i++) {
      const u = (i * 0.618034) % 1, v = (i + 0.5) / n;
      const phi = u * Math.PI * 2, th = Math.acos(1 - v * (h === 'afro' ? 1.15 : 0.95));
      const x = Math.sin(th) * Math.cos(phi) * rr * 0.95, y = Math.cos(th) * rr + (h === 'afro' ? 0.02 : 0), z = Math.sin(th) * Math.sin(phi) * rr - 0.01;
      if (z > 0.07 && y < 0.07) continue;
      parts.push(paint(T(new THREE.IcosahedronGeometry(h === 'afro' ? 0.04 : 0.028, 0), x, y, z), i % 3 ? hair : mix(hair, '#fff', 0.08)));
    }
  } else if (h === 'dreads') {
    parts.push(cap(1.07, 0.55));
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * 0.15 + (i / 21) * Math.PI * 1.7, len = 0.16 + (i % 4) * 0.03;
      const x = Math.sin(a + Math.PI) * 0.1, z = Math.cos(a + Math.PI) * 0.1 - 0.01;
      const g = new THREE.CylinderGeometry(0.014, 0.011, len, 5); T(g, 0, -len / 2, 0);
      R(g, -z * 2.2, 0, x * 2.2);
      parts.push(paint(T(g, x, 0.05, z), i % 2 ? hair : mix(hair, '#000', 0.25)));
    }
  } else if (h === 'ponytail') {
    parts.push(cap(1.07, 0.56));
    const tail = new THREE.CylinderGeometry(0.03, 0.012, 0.22, 7); T(tail, 0, -0.11, 0); R(tail, 0.5);
    parts.push(paint(T(tail, 0, 0.05, -0.12), hair));
    parts.push(paint(T(R(new THREE.TorusGeometry(0.026, 0.008, 5, 10), Math.PI / 2 - 0.5), 0, 0.05, -0.115), '#e8e8e8'));
  } else if (h === 'mohawk') {
    parts.push(cap(1.02, 0.5, mix(skin, hair, 0.55)));
    parts.push(paint(T(S(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), 0.22, 1.3, 1.15), 0, 0.03, -0.01), hair));
  } else if (h === 'long') {
    parts.push(cap(1.08, 0.58));
    const back = new THREE.CylinderGeometry(0.1, 0.12, 0.2, 14, 1, true, Math.PI * 0.55, Math.PI * 0.9);
    parts.push(paint(T(back, 0, -0.05, -0.012), hair));
  }
  return merge(parts);
}

// ---------- тело ----------
function buildGeos(d, kit, gk) {
  const shirt = kit.shirt, sec = kit.sec, shorts = kit.shorts, socks = kit.socks, skin = d.skin, boots = d.boots;
  const bw = d.build === 'slim' ? 0.9 : d.build === 'strong' ? 1.12 : 1.0;
  const geos = {};
  // торс (lathe) — шире в плечах
  const prof = [[0.135, 0], [0.15, 0.08], [0.148, 0.2], [0.17, 0.33], [0.185, 0.42], [0.16, 0.5], [0.075, 0.545], [0.05, 0.55]].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = S(new THREE.LatheGeometry(prof, 18), bw, 1, 0.66);
  const collar = T(R(S(new THREE.TorusGeometry(0.058, 0.012, 6, 16), 1, 1, 0.9), Math.PI / 2), 0, 0.53, 0.008);
  const sideStripeL = T(S(new THREE.BoxGeometry(0.012, 0.42, 0.06), 1, 1, 1), -0.152 * bw, 0.22, 0);
  const sideStripeR = T(S(new THREE.BoxGeometry(0.012, 0.42, 0.06), 1, 1, 1), 0.152 * bw, 0.22, 0);
  geos.torso = merge([paint(torso, shirt), paint(collar, sec), paint(sideStripeL, sec), paint(sideStripeR, sec)]);
  // таз (шорты)
  const pelvis = S(new THREE.CylinderGeometry(0.15, 0.165, 0.2, 14), bw, 1, 0.7);
  geos.pelvis = merge([paint(T(pelvis, 0, -0.02, 0), shorts), paint(T(S(new THREE.CylinderGeometry(0.152, 0.152, 0.03, 14), bw, 1, 0.7), 0, 0.085, 0), mix(shorts, '#000', 0.25))]);
  // шея
  geos.neck = merge([paint(T(new THREE.CylinderGeometry(0.048, 0.056, 0.11, 10), 0, 0.04, 0), skin)]);
  geos.head = headGeo(d);
  // руки
  const armR = 0.048 * bw;
  const upper = [...limb(armR * 1.08, armR * 0.92, 0.28, skin)];
  const sleeveLen = gk ? 0.27 : 0.14;
  upper.push(paint(T(new THREE.CylinderGeometry(armR * 1.4, armR * 1.3, sleeveLen, 10), 0, -sleeveLen / 2 + 0.02, 0), shirt));
  upper.push(paint(T(new THREE.CylinderGeometry(armR * 1.32, armR * 1.32, 0.022, 10), 0, -sleeveLen + 0.02, 0), sec));
  upper.push(paint(T(new THREE.SphereGeometry(armR * 1.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.015, 0), shirt));
  geos.upperArm = merge(upper);
  const fore = [...limb(armR * 0.9, armR * 0.72, 0.25, gk ? shirt : skin)];
  const hand = gk ? paint(T(S(new THREE.SphereGeometry(0.055, 10, 8), 0.75, 1.1, 0.95), 0, -0.3, 0), kit.gloves || '#f2f2f2')
                  : paint(T(S(new THREE.SphereGeometry(0.042, 8, 6), 0.65, 1.15, 0.9), 0, -0.29, 0), skin);
  fore.push(hand);
  if (gk) fore.push(paint(T(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), 0, -0.24, 0), kit.gloves || '#f2f2f2'));
  geos.foreArm = merge(fore);
  // ноги
  const legR = 0.072 * bw;
  const thigh = [...limb(legR * 1.15, legR * 0.85, 0.42, skin)];
  thigh.push(paint(T(new THREE.CylinderGeometry(legR * 1.45, legR * 1.3, 0.2, 12), 0, -0.07, 0), shorts));
  geos.thigh = merge(thigh);
  const shin = [paint(T(S(new THREE.SphereGeometry(legR * 0.9, 10, 8), 1, 1, 1), 0, -0.01, 0), skin)];
  shin.push(paint(T(new THREE.CylinderGeometry(legR * 0.95, legR * 0.62, 0.36, 10), 0, -0.22, 0), socks));
  shin.push(paint(T(new THREE.CylinderGeometry(legR * 1.0, legR * 0.98, 0.04, 10), 0, -0.06, 0), mix(socks, sec, 0.6)));
  shin.push(paint(T(S(new THREE.SphereGeometry(legR * 0.85, 10, 6), 1, 1.9, 0.75), 0, -0.21, 0.025), socks));   // щиток
  geos.shin = merge(shin);
  // бутса
  const boot = R(S(new THREE.CapsuleGeometry(0.048, 0.15, 4, 10), 1, 1, 0.72), Math.PI / 2);
  const sole = T(new THREE.BoxGeometry(0.09, 0.016, 0.25), 0, -0.032, 0.035);
  const swoosh = T(R(new THREE.BoxGeometry(0.004, 0.02, 0.12), 0.25), 0.047, 0.0, 0.03);
  const swoosh2 = T(R(new THREE.BoxGeometry(0.004, 0.02, 0.12), 0.25), -0.047, 0.0, 0.03);
  const bootCol2 = new THREE.Color(boots).getHSL({}).l > 0.5 ? '#111' : '#f2f2f2';
  geos.foot = merge([paint(T(boot, 0, 0, 0.04), boots), paint(sole, mix(boots, '#000', 0.5)), paint(swoosh, bootCol2), paint(swoosh2, bootCol2)]);
  return { geos, bw };
}

function backTexture(name, number, color, outline) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.strokeStyle = outline; g.lineWidth = 5; g.lineJoin = 'round';
  g.font = '800 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  const nm = (name || '').toUpperCase().slice(0, 14);
  g.save(); const w = g.measureText(nm).width; if (w > 230) { g.translate(128, 0); g.scale(230 / w, 1); g.translate(-128, 0); }
  g.strokeText(nm, 128, 42); g.fillText(nm, 128, 42); g.restore();
  g.font = '800 150px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.lineWidth = 8; g.strokeText(String(number), 128, 160); g.fillText(String(number), 128, 160);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

let SHARED = null;
function sharedMats(quality) {
  if (!SHARED || SHARED.q !== quality) {
    SHARED = {
      q: quality,
      body: quality === 'low' ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0 }),
      blob: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }),
    };
  }
  return SHARED;
}
const BLOB_GEO = new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2);

export function kitFor(club, home, gk) {
  const k = home ? club.kit : club.away;
  if (gk) {
    const opts = ['#1fd17a', '#ffd400', '#ff7a00', '#7a2bd9', '#11141c', '#f06aa8'];
    const shirt = opts.find(c => c !== k[0] && c !== k[1]) || '#1fd17a';
    return { shirt, sec: '#11141c', shorts: '#11141c', socks: shirt, num: '#11141c', numOut: '#ffffff', gloves: '#f6f6f6' };
  }
  const light = new THREE.Color(k[0]).getHSL({}).l > 0.55;
  return { shirt: k[0], sec: k[1], shorts: k[1] === k[0] ? (light ? '#11141c' : '#f2f2f2') : k[1], socks: k[0], num: k[1] !== k[0] ? k[1] : (light ? '#11141c' : '#fff'), numOut: light ? 'rgba(255,255,255,.6)' : 'rgba(0,0,0,.5)' };
}

export class PlayerModel {
  constructor(data, kit, opts = {}) {
    this.data = data; this.kit = kit; this.gk = !!opts.gk;
    this.quality = opts.quality || 'medium';
    this.root = new THREE.Group();
    this.build();
  }
  build() {
    const old = this.root.children.slice();
    old.forEach(o => this.root.remove(o));
    this.disposeList?.forEach(g => g.dispose());
    const d = this.data, kit = this.kit;
    const { geos, bw } = buildGeos(d, kit, this.gk);
    this.disposeList = Object.values(geos);
    const mats = sharedMats(this.quality);
    const mat = mats.body;
    const shadows = opts_shadow(this.quality);
    const mk = (geo, parent, x = 0, y = 0, z = 0) => {
      const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j);
      if (geo) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadows; j.add(m); j.mesh = m; }
      return j;
    };
    const s = d.height || 1;
    this.scaleY = s;
    const body = new THREE.Group(); this.root.add(body); this.body = body;
    body.scale.setScalar(s);
    const J = this.j = {};
    J.hips = mk(geos.pelvis, body, 0, 0, 0);
    J.spine = mk(geos.torso, J.hips, 0, 0.07, 0);
    J.neck = mk(geos.neck, J.spine, 0, 0.53, 0.0);
    J.head = mk(geos.head, J.neck, 0, 0.17, 0.01);
    const sw = 0.2 * bw;
    J.shL = mk(geos.upperArm, J.spine, -sw, 0.46, 0); J.shR = mk(geos.upperArm, J.spine, sw, 0.46, 0);
    J.elL = mk(geos.foreArm, J.shL, 0, -0.29, 0); J.elR = mk(geos.foreArm, J.shR, 0, -0.29, 0);
    const hw = 0.085 * bw;
    J.thL = mk(geos.thigh, J.hips, -hw, -0.05, 0); J.thR = mk(geos.thigh, J.hips, hw, -0.05, 0);
    J.knL = mk(geos.shin, J.thL, 0, -0.43, 0); J.knR = mk(geos.shin, J.thR, 0, -0.43, 0);
    J.anL = mk(geos.foot, J.knL, 0, -0.42, 0); J.anR = mk(geos.foot, J.knR, 0, -0.42, 0);
    // номер и фамилия на спине, номер на груди
    if (this.backTex) this.backTex.dispose();
    this.backTex = backTexture(d.name, d.number, kit.num, kit.numOut);
    const decalMat = new THREE.MeshStandardMaterial({ map: this.backTex, transparent: true, alphaTest: 0.35, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), decalMat);
    back.position.set(0, 0.31, -0.123 * 1.0); back.rotation.y = Math.PI; back.rotation.x = 0.06;
    J.spine.add(back);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), decalMat);
    front.position.set(0.07 * bw, 0.36, 0.118); front.rotation.x = -0.1;
    J.spine.add(front);
    // круговая тень (для режима без теней) и индикатор управления
    this.blob = new THREE.Mesh(BLOB_GEO, mats.blob); this.blob.position.y = 0.015; this.blob.renderOrder = 1;
    this.root.add(this.blob);
    this.blob.visible = !shadows;
    // кэш поз
    this.cur = {};
    for (const k in J) this.cur[k] = { x: 0, y: 0, z: 0 };
    this.bodyCur = { x: 0, z: 0, y: 0 };
  }
  rebuild(data, kit) { if (data) this.data = data; if (kit) this.kit = kit; this.build(); }
  setShadows(on) {
    this.root.traverse(o => { if (o.isMesh && o !== this.blob && o.material === sharedMats(this.quality).body) o.castShadow = on; });
    this.blob.visible = !on;
  }

  // st: {anim, animT, phase, speed, sprint, lean, look, side, celeb, jumpY, dive}
  pose(st, dt) {
    const P = {};
    const set = (k, x = 0, y = 0, z = 0) => { P[k] = { x, y, z }; };
    let bodyX = 0, bodyZ = 0, bodyY = 0, blend = 14;
    const sp = st.speed || 0, ph = st.phase || 0, t = st.animT || 0;
    const run = Math.min(1, sp / 7.5);
    const A = 0.22 + run * 0.72;
    const sL = Math.sin(ph), sR = Math.sin(ph + Math.PI);
    // базовая локомоция
    const loco = () => {
      if (sp < 0.4) {
        const br = Math.sin(st.time * 1.8) * 0.02;
        set('spine', 0.05 + br); set('neck', -0.03); set('head', 0, 0, 0);
        set('shL', 0.05, 0, -0.12); set('shR', 0.05, 0, 0.12); set('elL', -0.35); set('elR', -0.35);
        set('thL', -0.08, 0, -0.03); set('thR', -0.02, 0, 0.03); set('knL', 0.16); set('knR', 0.08); set('anL', -0.06); set('anR', -0.04);
        bodyY = -0.012;
      } else {
        const lean = 0.06 + run * 0.2 + (st.sprint ? 0.08 : 0);
        set('spine', lean, -sL * 0.12 * run, 0); set('neck', -lean * 0.6);
        set('thL', -sL * A - 0.08 * run, 0, -0.02); set('thR', -sR * A - 0.08 * run, 0, 0.02);
        set('knL', 0.12 + Math.max(0, Math.cos(ph)) * (0.5 + run * 1.1)); set('knR', 0.12 + Math.max(0, Math.cos(ph + Math.PI)) * (0.5 + run * 1.1));
        set('anL', -0.15 + Math.max(0, -Math.cos(ph)) * 0.3); set('anR', -0.15 + Math.max(0, -Math.cos(ph + Math.PI)) * 0.3);
        set('shL', sL * A * 0.85, 0, -0.1); set('shR', sR * A * 0.85, 0, 0.1);
        set('elL', -0.6 - run * 0.7); set('elR', -0.6 - run * 0.7);
        bodyY = Math.abs(Math.cos(ph)) * 0.035 * (0.4 + run) - 0.02 * run;
        bodyZ = (st.lean || 0) * 0.5;
        blend = 22;
      }
    };
    switch (st.anim) {
      case 'kick': case 'pass': case 'cross': {
        loco();
        const dur = st.anim === 'kick' ? 0.5 : 0.38, k = t / dur;
        const pw = st.anim === 'kick' ? 1 : st.anim === 'cross' ? 0.85 : 0.6;
        let th, kn;
        if (k < 0.4) { const f = k / 0.4; th = 0.2 + f * 0.7 * pw; kn = 0.4 + f * 1.1 * pw; }
        else if (k < 0.65) { const f = (k - 0.4) / 0.25; th = 0.9 * pw - f * 2.0 * pw; kn = 1.5 * pw - f * 1.4 * pw; }
        else { const f = Math.min(1, (k - 0.65) / 0.35); th = -1.1 * pw + f * 0.9 * pw; kn = 0.1 + f * 0.2; }
        set('thR', th, st.anim === 'pass' ? -0.35 : 0, 0.05); set('knR', kn); set('anR', 0.25);
        set('thL', -0.15, 0, -0.05); set('knL', 0.3);
        set('shL', -0.3, 0, -0.9 * pw); set('shR', 0.3, 0, 0.6 * pw); set('elL', -0.4); set('elR', -0.4);
        set('spine', k < 0.5 ? 0.15 : -0.12 * pw, 0, 0);
        bodyY = -0.03; blend = 26;
        break;
      }
      case 'tackle': {
        loco();
        const k = Math.min(1, t / 0.35);
        set('thR', -0.9 * Math.sin(k * Math.PI), -0.3, 0.2); set('knR', 0.25);
        set('spine', 0.35); set('shL', -0.4, 0, -0.5); set('shR', 0.2, 0, 0.5);
        bodyY = -0.08; blend = 24;
        break;
      }
      case 'slide': {
        const k = Math.min(1, t / 0.15);
        set('thR', -0.7 * k, 0, 0.1); set('knR', 0.05); set('anR', 0.35);
        set('thL', 0.05, 0, -0.2); set('knL', 1.7 * k); set('anL', 0.2);
        set('spine', -0.1 * k); set('neck', 0.55 * k);
        set('shL', 0.7, 0, -0.7 * k); set('shR', 0.5, 0, 0.5 * k); set('elL', -0.2); set('elR', -0.5);
        bodyX = -0.95 * k; bodyY = -0.66 * k; blend = 18;
        if (t > 0.75) { const u = Math.min(1, (t - 0.75) / 0.35); bodyX *= 1 - u; bodyY *= 1 - u; }
        break;
      }
      case 'fall': {
        const k = Math.min(1, t / 0.35), up = t > 0.9 ? Math.min(1, (t - 0.9) / 0.4) : 0;
        bodyX = 1.4 * k * (1 - up); bodyY = -0.78 * k * (1 - up);
        set('shL', -2.2 * k * (1 - up), 0, -0.3); set('shR', -2.2 * k * (1 - up), 0, 0.3);
        set('thL', 0.2); set('thR', -0.1); set('knL', 0.3); set('knR', 0.5);
        blend = 12;
        break;
      }
      case 'header': {
        const k = Math.min(1, t / 0.45);
        set('thL', -0.4, 0, -0.1); set('thR', 0.1, 0, 0.1); set('knL', 0.9); set('knR', 0.7);
        set('shL', -0.4, 0, -1.2); set('shR', -0.4, 0, 1.2); set('elL', -0.7); set('elR', -0.7);
        set('spine', k < 0.5 ? -0.25 : 0.35); set('neck', k < 0.5 ? -0.3 : 0.4);
        blend = 20;
        break;
      }
      case 'gk_idle': {
        if (sp > 1.2) { loco(); break; }
        set('spine', 0.32); set('neck', -0.3);
        set('thL', -0.5, 0, -0.18); set('thR', -0.5, 0, 0.18); set('knL', 0.85); set('knR', 0.85); set('anL', -0.3); set('anR', -0.3);
        set('shL', -0.7, 0, -0.45); set('shR', -0.7, 0, 0.45); set('elL', -0.6); set('elR', -0.6);
        bodyY = -0.14; blend = 10;
        if (sp > 0.3) { set('thL', -0.5 + sL * 0.3, 0, -0.25); set('thR', -0.5 + sR * 0.3, 0, 0.25); }
        break;
      }
      case 'gk_dive': {
        const side = st.dive || 1, high = st.diveH || 0.5;
        const k = Math.min(1, t / 0.28), land = t > 0.7 ? Math.min(1, (t - 0.7) / 0.25) : 0;
        bodyZ = -side * (1.25 * k) * (1 - land * 0.1);
        bodyY = (high * 0.6 * Math.sin(Math.min(1, t / 0.6) * Math.PI)) - 0.75 * land;
        set('shL', -0.3, 0, side > 0 ? -2.9 : -2.2); set('shR', -0.3, 0, side > 0 ? 2.2 : 2.9);
        set('elL', -0.2); set('elR', -0.2);
        set('thL', -0.2, 0, side < 0 ? -0.35 : -0.1); set('thR', -0.2, 0, side > 0 ? 0.35 : 0.1); set('knL', 0.3); set('knR', 0.3);
        set('spine', 0, 0, -side * 0.15);
        blend = 20;
        break;
      }
      case 'gk_hold': {
        loco();
        set('shL', -1.1, 0, 0.25); set('shR', -1.1, 0, -0.25); set('elL', -1.3); set('elR', -1.3);
        break;
      }
      case 'throw': {
        const k = Math.min(1, t / 0.5);
        const back = st.animT2 > 0 ? Math.max(0, 1 - st.animT2 / 0.25) : 1;
        set('shL', -2.9 * back - 0.6 * (1 - back), 0, -0.15); set('shR', -2.9 * back - 0.6 * (1 - back), 0, 0.15);
        set('elL', -1.2 * back); set('elR', -1.2 * back);
        set('spine', -0.2 * back + 0.25 * (1 - back)); set('thL', -0.1); set('thR', 0.15); set('knR', 0.2);
        blend = 16; void k;
        break;
      }
      case 'celebrate': {
        const c = st.celeb || 0;
        if (c === 0) { // бег с поднятыми руками
          loco(); set('shL', -0.2, 0, -2.6 + Math.sin(st.time * 9) * 0.15); set('shR', -0.2, 0, 2.6 - Math.sin(st.time * 9) * 0.15); set('elL', -0.2); set('elR', -0.2);
        } else if (c === 1) { // самолёт
          loco(); set('shL', 0, 0, -1.45); set('shR', 0, 0, 1.45); set('elL', 0); set('elR', 0); bodyZ = Math.sin(st.time * 2.5) * 0.35; set('spine', 0.25);
        } else if (c === 2) { // скольжение на коленях
          if (sp > 2) { set('thL', 0.1); set('thR', 0.1); set('knL', 1.9); set('knR', 1.9); set('anL', 0.6); set('anR', 0.6); bodyY = -0.55; set('spine', -0.45); set('neck', 0.3);
            set('shL', -0.4, 0, -2.5); set('shR', -0.4, 0, 2.5); set('elL', -0.2); set('elR', -0.2); }
          else { set('thL', 0.0); set('thR', 0.0); set('knL', 1.75); set('knR', 1.75); set('anL', 0.6); set('anR', 0.6); bodyY = -0.5; set('spine', -0.3); set('neck', 0.45);
            set('shL', -0.5, 0, -2.2 - Math.sin(st.time * 8) * 0.3); set('shR', -0.5, 0, 2.2 + Math.sin(st.time * 8) * 0.3); }
        } else { // прыжки с кулаком
          const j = Math.abs(Math.sin(st.time * 6));
          if (sp > 1) loco(); else { set('thL', -0.1 - j * 0.3); set('thR', -0.1 - j * 0.3); set('knL', 0.3 + j * 0.5); set('knR', 0.3 + j * 0.5); }
          set('shR', -0.3, 0, 2.9); set('elR', -0.5 - j * 0.6); set('shL', 0.2, 0, -0.4); set('elL', -1.6);
          if (sp <= 1) bodyY = j * 0.35;
        }
        blend = 14;
        break;
      }
      default: loco();
    }
    // голова смотрит на мяч
    if (st.look !== undefined && st.anim !== 'slide' && st.anim !== 'gk_dive' && st.anim !== 'fall') {
      const h = P.head || { x: 0, y: 0, z: 0 };
      P.head = { x: h.x + (st.lookUp || 0), y: Math.max(-1.0, Math.min(1.0, st.look)), z: 0 };
    }
    // применение с плавным смешиванием
    const k = 1 - Math.exp(-dt * blend);
    for (const key in this.j) {
      const tgt = P[key] || { x: 0, y: 0, z: 0 }, c = this.cur[key];
      c.x += (tgt.x - c.x) * k; c.y += (tgt.y - c.y) * k; c.z += (tgt.z - c.z) * k;
      const r = this.j[key].rotation; r.x = c.x; r.y = c.y; r.z = c.z;
    }
    const b = this.bodyCur;
    b.x += (bodyX - b.x) * k; b.z += (bodyZ - b.z) * k; b.y += (bodyY - b.y) * k;
    this.body.rotation.set(b.x, 0, b.z);
    this.body.position.y = (0.98 + b.y) * this.scaleY + (st.jumpY || 0);
    this.blob.scale.setScalar(1 + Math.abs(b.x) * 0.6);
  }
}

function opts_shadow(q) { return q !== 'low'; }
