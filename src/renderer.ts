import * as THREE from 'three';
import { AtmosphereId } from './types';

export interface RendererStatusCallback {
  onStatusChange: (ok: boolean, message: string) => void;
}

const POST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;
  uniform float uExposure;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uSharpen;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  varying vec2 vUv;

  vec3 acesFilm(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;

    // Subtle crispness on pixel-art render target so edges read cleanly
    if (uSharpen > 0.001) {
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
      vec3 blur = (n + s + e + w) * 0.25;
      c = clamp(c + (c - blur) * uSharpen, 0.0, 1.5);
    }

    // Exposure & filmic tone curve
    c *= uExposure;
    c = acesFilm(c);

    // S-curve contrast around mid-grey
    c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);

    // Split-tone grading: cool shadows, warm highlights
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(uShadowTint, uHighlightTint, smoothstep(0.15, 0.85, luma));

    // Vibrance / saturation lift
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, uSaturation);

    // Subtle cinematic edge vignette (keeps center bright and focused)
    vec2 dist = (vUv - 0.5) * vec2(1.18, 1.0);
    float vig = 1.0 - smoothstep(0.42, 0.92, length(dist)) * uVignette;
    c *= vig;

    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`;

export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly hemiLight: THREE.HemisphereLight;
  readonly dirLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;

  private renderTarget: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMat: THREE.ShaderMaterial;
  private readonly quadMesh: THREE.Mesh;

  private targetHeight = 360;
  private focusX = 0;
  private focusZ = 0;
  private initializedFocus = false;

  // Smooth directional camera kickback (no chaotic random shake)
  private kickX = 0;
  private kickZ = 0;
  private kickVelX = 0;
  private kickVelZ = 0;

  private contextLost = false;
  private readonly mount: HTMLElement;
  private readonly statusCb: RendererStatusCallback;

  private readonly raycaster = new THREE.Raycaster();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.15);
  private readonly ndc = new THREE.Vector2();
  private readonly hitVec = new THREE.Vector3();

  // Angled isometric 2.5D camera (40 deg, NE at top, Hades 2 style) for wider arena readability
  private readonly camOffsetX = -11.6;
  private readonly camOffsetY = 20.4;
  private readonly camOffsetZ = 13.8;

  constructor(mount: HTMLElement, renderHeight: number, statusCb: RendererStatusCallback) {
    this.mount = mount;
    this.targetHeight = renderHeight;
    this.statusCb = statusCb;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setClearColor(0x1b222a, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b222a);
    this.scene.fog = new THREE.FogExp2(0x1b222a, 0.0068);

    // 3-Point Stylized Lighting Rig (Key + Cool Fill + Back Rim — zero shadow cost)
    const hemi = new THREE.HemisphereLight(0x88a8c8, 0x262d36, 0.88);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const dir = new THREE.DirectionalLight(0xffe9c8, 1.58);
    dir.position.set(22, 32, 10);
    this.scene.add(dir);
    this.dirLight = dir;

    const rim = new THREE.DirectionalLight(0x7cb8ff, 0.62);
    rim.position.set(-24, 18, -22);
    this.scene.add(rim);
    this.rimLight = rim;

    const aspect = Math.max(0.5, mount.clientWidth / Math.max(1, mount.clientHeight));
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 160);

    this.renderTarget = this.createTarget(mount.clientWidth, mount.clientHeight);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uTexelSize: { value: new THREE.Vector2(1 / this.renderTarget.width, 1 / this.renderTarget.height) },
        uExposure: { value: 1.12 },
        uContrast: { value: 1.16 },
        uSaturation: { value: 1.24 },
        uVignette: { value: 0.34 },
        uSharpen: { value: 0.28 },
        uShadowTint: { value: new THREE.Color(0x90a4be) },
        uHighlightTint: { value: new THREE.Color(0xfff4e2) }
      },
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false
    });
    const qGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(qGeo, this.quadMat);
    this.quadScene.add(this.quadMesh);

    this.setupContextListeners();
    this.resize();
  }

  private createTarget(viewW: number, viewH: number): THREE.WebGLRenderTarget {
    const safeW = Math.max(1, viewW);
    const safeH = Math.max(1, viewH);
    const aspect = safeW / safeH;
    const h = Math.max(180, Math.min(720, Math.round(this.targetHeight)));
    const w = Math.max(240, Math.round(h * aspect));
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      type: THREE.UnsignedByteType
    });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.generateMipmaps = false;
    return rt;
  }

  private setupContextListeners(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.statusCb.onStatusChange(false, 'WebGL Context Lost — restoring...');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.resize();
      this.statusCb.onStatusChange(true, 'WebGL OK (Restored)');
    });
  }

  setRenderHeight(h: number): void {
    if (Math.abs(h - this.targetHeight) < 1) return;
    this.targetHeight = h;
    this.resize();
  }

  applyAtmosphere(atmosphere: AtmosphereId, isHub: boolean): void {
    let bgHex = 0x1b222a;
    let fogDensity = 0.0065;
    let exposure = 1.12;
    let contrast = 1.16;
    let saturation = 1.24;
    let vignette = 0.32;
    let shadowTint = 0x90a4be;
    let highlightTint = 0xfff4e2;

    if (isHub) {
      bgHex = atmosphere === 'monochrome' ? 0x111214 : 0x10141a;
      fogDensity = 0.0055;
      exposure = 1.14;
      contrast = 1.15;
      saturation = atmosphere === 'monochrome' ? 0.0 : 1.18;
      vignette = 0.36;

      this.hemiLight.color.setHex(0x6e84a0);
      this.hemiLight.groundColor.setHex(0x28211b);
      this.hemiLight.intensity = 0.92;
      this.dirLight.color.setHex(0xffdfa8);
      this.dirLight.intensity = 1.28;
      this.dirLight.position.set(18, 34, 14);
      this.rimLight.color.setHex(0x7ca6d8);
      this.rimLight.intensity = 0.55;
      this.rimLight.position.set(-20, 16, -18);
    } else {
      switch (atmosphere) {
        case 'autumn':
          bgHex = 0x241a18;
          fogDensity = 0.0072;
          exposure = 1.16;
          contrast = 1.18;
          saturation = 1.32;
          vignette = 0.34;
          shadowTint = 0x8290b0;
          highlightTint = 0xffe4be;
          this.hemiLight.color.setHex(0xb89684);
          this.hemiLight.groundColor.setHex(0x3a2822);
          this.hemiLight.intensity = 0.84;
          this.dirLight.color.setHex(0xffb866);
          this.dirLight.intensity = 1.72;
          this.dirLight.position.set(28, 22, 14);
          this.rimLight.color.setHex(0x6b94cc);
          this.rimLight.intensity = 0.65;
          this.rimLight.position.set(-26, 16, -20);
          break;
        case 'night_rain':
          bgHex = 0x0c1524;
          fogDensity = 0.0088;
          exposure = 1.22;
          contrast = 1.2;
          saturation = 1.24;
          vignette = 0.4;
          shadowTint = 0x7c9bc6;
          highlightTint = 0xffe6bd;
          this.hemiLight.color.setHex(0x527aa8);
          this.hemiLight.groundColor.setHex(0x162234);
          this.hemiLight.intensity = 0.78;
          this.dirLight.color.setHex(0x98c4f4);
          this.dirLight.intensity = 1.18;
          this.dirLight.position.set(-16, 30, 14);
          this.rimLight.color.setHex(0xc4e2ff);
          this.rimLight.intensity = 0.72;
          this.rimLight.position.set(24, 18, -22);
          break;
        case 'snow':
          bgHex = 0x56687c;
          fogDensity = 0.0082;
          exposure = 1.12;
          contrast = 1.18;
          saturation = 1.18;
          vignette = 0.28;
          shadowTint = 0x84a0c4;
          highlightTint = 0xfff8ee;
          this.hemiLight.color.setHex(0xb4cde6);
          this.hemiLight.groundColor.setHex(0x4a5a6e);
          this.hemiLight.intensity = 0.96;
          this.dirLight.color.setHex(0xfff4e4);
          this.dirLight.intensity = 1.56;
          this.dirLight.position.set(18, 32, 12);
          this.rimLight.color.setHex(0x7ac0f8);
          this.rimLight.intensity = 0.68;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'heatwave':
          bgHex = 0x4e3c2c;
          fogDensity = 0.0068;
          exposure = 1.14;
          contrast = 1.2;
          saturation = 1.28;
          vignette = 0.32;
          shadowTint = 0x8c8ea8;
          highlightTint = 0xfff0cc;
          this.hemiLight.color.setHex(0xdcb88c);
          this.hemiLight.groundColor.setHex(0x4c3a2c);
          this.hemiLight.intensity = 0.88;
          this.dirLight.color.setHex(0xffe09c);
          this.dirLight.intensity = 1.74;
          this.dirLight.position.set(16, 38, 8);
          this.rimLight.color.setHex(0x7ca2c8);
          this.rimLight.intensity = 0.54;
          this.rimLight.position.set(-24, 16, -20);
          break;
        case 'heavy_fog':
          bgHex = 0x414e56;
          fogDensity = 0.0105;
          exposure = 1.15;
          contrast = 1.2;
          saturation = 1.22;
          vignette = 0.34;
          shadowTint = 0x849aa8;
          highlightTint = 0xf4f8fa;
          this.hemiLight.color.setHex(0x9cb4c2);
          this.hemiLight.groundColor.setHex(0x3a444a);
          this.hemiLight.intensity = 0.92;
          this.dirLight.color.setHex(0xedf4f8);
          this.dirLight.intensity = 1.48;
          this.dirLight.position.set(22, 30, 14);
          this.rimLight.color.setHex(0x88c0dc);
          this.rimLight.intensity = 0.66;
          this.rimLight.position.set(-24, 16, -20);
          break;
        case 'monochrome':
          bgHex = 0x16181a;
          fogDensity = 0.0085;
          exposure = 1.18;
          contrast = 1.28;
          saturation = 0.0;
          vignette = 0.42;
          shadowTint = 0x989ca2;
          highlightTint = 0xffffff;
          this.hemiLight.color.setHex(0xb4b8be);
          this.hemiLight.groundColor.setHex(0x282a2e);
          this.hemiLight.intensity = 0.85;
          this.dirLight.color.setHex(0xffffff);
          this.dirLight.intensity = 1.65;
          this.dirLight.position.set(22, 32, 12);
          this.rimLight.color.setHex(0xd8e0e8);
          this.rimLight.intensity = 0.72;
          this.rimLight.position.set(-22, 16, -20);
          break;
        case 'overcast':
        default:
          bgHex = 0x25303a;
          fogDensity = 0.0062;
          exposure = 1.14;
          contrast = 1.18;
          saturation = 1.26;
          vignette = 0.3;
          shadowTint = 0x8aa2be;
          highlightTint = 0xfff3de;
          this.hemiLight.color.setHex(0xa2bad2);
          this.hemiLight.groundColor.setHex(0x3a3e42);
          this.hemiLight.intensity = 0.92;
          this.dirLight.color.setHex(0xffebd0);
          this.dirLight.intensity = 1.64;
          this.dirLight.position.set(24, 30, 14);
          this.rimLight.color.setHex(0x7eb4e8);
          this.rimLight.intensity = 0.64;
          this.rimLight.position.set(-24, 18, -20);
          break;
      }
    }

    this.quadMat.uniforms.uExposure.value = exposure;
    this.quadMat.uniforms.uContrast.value = contrast;
    this.quadMat.uniforms.uSaturation.value = saturation;
    this.quadMat.uniforms.uVignette.value = vignette;
    (this.quadMat.uniforms.uShadowTint.value as THREE.Color).setHex(shadowTint);
    (this.quadMat.uniforms.uHighlightTint.value as THREE.Color).setHex(highlightTint);

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(bgHex);
    } else {
      this.scene.background = new THREE.Color(bgHex);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(bgHex);
      this.scene.fog.density = fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(bgHex, fogDensity);
    }
    this.renderer.setClearColor(bgHex, 1);
  }

  resize(): void {
    const w = Math.max(1, this.mount.clientWidth || window.innerWidth);
    const h = Math.max(1, this.mount.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const oldRt = this.renderTarget;
    this.renderTarget = this.createTarget(w, h);
    this.quadMat.uniforms.tDiffuse.value = this.renderTarget.texture;
    (this.quadMat.uniforms.uTexelSize.value as THREE.Vector2).set(
      1 / this.renderTarget.width,
      1 / this.renderTarget.height
    );
    oldRt.dispose();
  }

  snapFocus(x: number, z: number): void {
    this.focusX = x;
    this.focusZ = z;
    this.kickX = 0;
    this.kickZ = 0;
    this.kickVelX = 0;
    this.kickVelZ = 0;
    this.initializedFocus = true;
    this.applyCameraTransform();
  }

  /**
   * Adds directional recoil kickback opposite the firing vector (zero random shake).
   */
  addDirectionalKick(dirX: number, dirZ: number, strength: number): void {
    this.kickVelX += dirX * strength * 24.0;
    this.kickVelZ += dirZ * strength * 24.0;
    const maxOffset = 1.15;
    this.kickX = Math.max(-maxOffset, Math.min(maxOffset, this.kickX + dirX * strength * 0.55));
    this.kickZ = Math.max(-maxOffset, Math.min(maxOffset, this.kickZ + dirZ * strength * 0.55));
  }

  updateFollow(
    dt: number,
    playerX: number,
    playerZ: number,
    aimWorldX: number,
    aimWorldZ: number,
    lookAheadUnits: number
  ): void {
    const dx = aimWorldX - playerX;
    const dz = aimWorldZ - playerZ;
    const dist = Math.hypot(dx, dz);
    let offsetX = 0;
    let offsetZ = 0;
    if (dist > 0.25 && lookAheadUnits > 0.01) {
      const lead = Math.min(lookAheadUnits, dist * 0.28);
      offsetX = (dx / dist) * lead;
      offsetZ = (dz / dist) * lead;
    }

    const desiredX = playerX + offsetX;
    const desiredZ = playerZ + offsetZ;

    if (!this.initializedFocus) {
      this.focusX = desiredX;
      this.focusZ = desiredZ;
      this.initializedFocus = true;
    } else {
      const alpha = 1 - Math.exp(-dt * 6.5);
      this.focusX += (desiredX - this.focusX) * alpha;
      this.focusZ += (desiredZ - this.focusZ) * alpha;
    }

    const springK = 220.0;
    const damping = 26.0;
    const ax = -springK * this.kickX - damping * this.kickVelX;
    const az = -springK * this.kickZ - damping * this.kickVelZ;
    this.kickVelX += ax * dt;
    this.kickVelZ += az * dt;
    this.kickX += this.kickVelX * dt;
    this.kickZ += this.kickVelZ * dt;

    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    const fx = this.focusX + this.kickX;
    const fz = this.focusZ + this.kickZ;
    this.camera.position.set(fx + this.camOffsetX, this.camOffsetY, fz + this.camOffsetZ);
    this.camera.lookAt(fx, 0.85, fz);
    this.camera.updateMatrixWorld();
  }

  screenToAimWorld(clientX: number, clientY: number, out: { x: number; z: number }): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.ndc.set(((clientX - rect.left) / w) * 2 - 1, -((clientY - rect.top) / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.aimPlane, this.hitVec)) {
      out.x = this.hitVec.x;
      out.z = this.hitVec.z;
    }
  }

  worldToScreen(wx: number, wy: number, wz: number, out: { x: number; y: number }): void {
    this.hitVec.set(wx, wy, wz).project(this.camera);
    const w = this.mount.clientWidth || window.innerWidth;
    const h = this.mount.clientHeight || window.innerHeight;
    out.x = (this.hitVec.x * 0.5 + 0.5) * w;
    out.y = (-this.hitVec.y * 0.5 + 0.5) * h;
  }

  isWorldPointOnScreen(wx: number, wy: number, wz: number, ndcMargin = 0.96): boolean {
    this.hitVec.set(wx, wy, wz).project(this.camera);
    return (
      this.hitVec.z >= -1 &&
      this.hitVec.z <= 1 &&
      Math.abs(this.hitVec.x) <= ndcMargin &&
      Math.abs(this.hitVec.y) <= ndcMargin
    );
  }

  getCamForwardXZ(): { x: number; z: number } {
    return { x: -0.644, z: 0.765 };
  }

  isContextLost(): boolean {
    return this.contextLost;
  }

  render(): void {
    if (this.contextLost) return;
    this.applyCameraTransform();
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.quadMesh.geometry.dispose();
    this.quadMat.dispose();
    this.renderer.dispose();
  }
}
