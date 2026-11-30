// Рендерер, свет и пресеты графики (Низко / Средне / Высоко).
import * as THREE from 'three';

export const QUALITY = {
  low:    { label: 'Низко',  pixel: 0.8,  shadows: false, shadowSize: 0,    crowd: 3500,  aa: false, aniso: 2 },
  medium: { label: 'Средне', pixel: 1.0,  shadows: true,  shadowSize: 1024, crowd: 8000,  aa: true,  aniso: 4 },
  high:   { label: 'Высоко', pixel: 1.5,  shadows: true,  shadowSize: 2048, crowd: 14000, aa: true,  aniso: 8 },
};

export function guessQuality() {
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  if (/Mobi|Android/i.test(navigator.userAgent)) return 'low';
  if (mem <= 4 || cores <= 4) return 'medium';
  return 'high';
}

export class Gfx {
  constructor(canvas, qname) {
    this.qname = qname;
    const q = QUALITY[qname];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070d);
    this.scene.fog = new THREE.Fog(0x0a0f1c, 140, 330);
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 900);
    this.camera.position.set(0, 22, 50);

    const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x1d2a14, 0.75);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff6e8, 2.4);
    sun.position.set(-30, 70, 40);
    sun.target.position.set(0, 0, 0);
    const sc = sun.shadow.camera;
    sc.left = -62; sc.right = 62; sc.top = 42; sc.bottom = -42; sc.near = 10; sc.far = 180;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xc8d8ff, 0.7);
    fill.position.set(40, 50, -50);
    this.scene.add(fill);
    this.sun = sun;
    this.apply(qname);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  apply(qname) {
    this.qname = qname;
    const q = QUALITY[qname];
    this.q = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixel));
    const sh = q.shadows;
    if (this.renderer.shadowMap.enabled !== sh) {
      this.renderer.shadowMap.enabled = sh;
      this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
    }
    this.sun.castShadow = sh;
    if (sh && this.sun.shadow.mapSize.x !== q.shadowSize) {
      this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  render(cam) { this.renderer.render(this.scene, cam || this.camera); }
}
