// Рендерер, свет, пресеты графики (Низко / Средне / Высоко), постобработка и кадр 16:9 для ТВ.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// renderH — высота кадра в пикселях, до которой рендерим (для Full HD и 4K экранов)
export const QUALITY = {
  low:    { label: 'Низко',  renderH: 720,  shadows: false, shadowSize: 0,    crowd: 3500,  aa: false, aniso: 2, post: false },
  medium: { label: 'Средне', renderH: 1080, shadows: true,  shadowSize: 2048, crowd: 8000,  aa: true,  aniso: 4, post: false },
  high:   { label: 'Высоко', renderH: 1620, shadows: true,  shadowSize: 4096, crowd: 14000, aa: true,  aniso: 8, post: true },
};

const TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|WebOS|NetCast|HbbTV|BRAVIA|AFT[A-Z]|CrKey|Android TV|GoogleTV|Roku|VIDAA|PhilipsTV|Opera TV|Viera/i;
let gpuName = null;
export function gpuInfo() {
  if (gpuName !== null) return gpuName;
  gpuName = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    gpuName = String(gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : '');
  } catch (e) {}
  return gpuName;
}
export function isSmartTV() { return TV_UA.test(navigator.userAgent); }

// Автонастройка: мощная видеокарта — «Высоко», встроенная — «Средне», Smart TV/телефон/программный рендер — «Низко»
export function guessQuality() {
  const ua = navigator.userAgent;
  if (isSmartTV() || /Mobi|Android|iPhone|iPad/i.test(ua)) return 'low';
  const gpu = gpuInfo();
  if (/SwiftShader|llvmpipe|Software|Mali|Adreno|PowerVR|VideoCore|Microsoft Basic/i.test(gpu)) return 'low';
  if (/NVIDIA|GeForce|RTX|GTX|Quadro|Radeon ?(RX|Pro)|Apple M\d|Arc\(TM\)? A\d/i.test(gpu)) return 'high';
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  if (mem <= 2 || cores <= 2) return 'low';
  return 'medium';
}

// цветокоррекция «как в трансляции»: контраст, насыщенность, тёплый оттенок, виньетка
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, contrast: { value: 1.07 }, saturation: { value: 1.14 }, vignette: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast, saturation, vignette; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
      col = (col - 0.5) * contrast + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, saturation);
      col *= vec3(1.02, 1.0, 0.975);
      vec2 d = vUv - 0.5; col *= 1.0 - vignette * dot(d, d) * 1.7;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`,
};

export class Gfx {
  constructor(canvas, qname) {
    this.canvas = canvas;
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
    this.stage = { x: 0, y: 0, w: 1280, h: 720 };
    this.apply(qname);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => setTimeout(() => this.resize(), 50));
  }

  apply(qname) {
    this.qname = qname;
    const q = QUALITY[qname];
    this.q = q;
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
    if (q.post && !this.composer) this.buildComposer();
    this.resize();
  }

  buildComposer() {
    const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: this.renderer.capabilities.isWebGL2 ? 4 : 0 });
    const c = new EffectComposer(this.renderer, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.45, 0.88);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    c.addPass(new ShaderPass(GradeShader));
    this.composer = c;
  }

  // кадр 16:9 по центру экрана (чёрные поля, если пропорции другие); интерфейс масштабируется под высоту кадра
  resize() {
    const W = window.innerWidth, H = window.innerHeight;
    let w = W, h = Math.round(W * 9 / 16);
    if (h > H) { h = H; w = Math.round(H * 16 / 9); }
    const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
    this.stage = { x, y, w, h };
    const cs = this.canvas.style;
    cs.left = x + 'px'; cs.top = y + 'px'; cs.width = w + 'px'; cs.height = h + 'px';
    const dpr = window.devicePixelRatio || 1;
    const pr = Math.max(0.5, Math.min(dpr, this.q.renderH / h));
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
      this.bloom.setSize(Math.round(w * pr / 2), Math.round(h * pr / 2));
    }
    this.camera.aspect = 16 / 9;
    this.camera.updateProjectionMatrix();
    this.onLayout && this.onLayout(this.stage);
  }

  render(cam) {
    if (this.q.post && this.composer) {
      if (cam && cam !== this.camera) this.composer.passes[0].camera = cam;
      this.composer.render();
    } else this.renderer.render(this.scene, cam || this.camera);
  }
  renderSize() { return { w: Math.round(this.stage.w * this.pixelRatio), h: Math.round(this.stage.h * this.pixelRatio) }; }
}
