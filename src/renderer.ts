import * as THREE from 'three';
import { AtmosphereId } from './types';

export interface RendererStatusCallback {
  onStatusChange: (ok: boolean, message: string) => void;
}

export interface VisualOverrides {
  brightness: number; // 0.5 .. 2.4 (default 1.22)
  ambient: number;    // 0.4 .. 2.4 (default 1.15)
  contrast: number;   // 0.75 .. 1.6 (default 1.08)
  saturation: number; // 0.0 .. 1.8 (default 1.16)
  shadows: boolean;   // default true
}

export const DEFAULT_VISUAL_OVERRIDES: VisualOverrides = {
  brightness: 1.22,
  ambient: 1.15,
  contrast: 1.08,
  saturation: 1.16,
  shadows: true
};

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
    // 1. Sample linear render target
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
    vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
    vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
    vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
    vec3 blur = (n + s + e + w) * 0.25;

    // 2. Subtle crispness + warm halation on lamps/gunshots
    if (uSharpen > 0.001) {
      c = max(c + (c - blur) * uSharpen, vec3(0.0));
    }
    vec3 bright = max(blur - vec3(0.78), vec3(0.0));
    c += bright * 0.30;

    // 3. Exposure + ACES filmic tone-mapping in LINEAR space
    c *= uExposure;
    c = acesFilm(c);

    // 4. Convert LINEAR -> sRGB
    c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));

    // 5. Luminance-preserving noir split-toning (cool blue shadows, warm amber highlights, ZERO darkening)
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 shNorm = uShadowTint / max(0.001, dot(uShadowTint, vec3(0.2126, 0.7152, 0.0722)));
    vec3 hiNorm = uHighlightTint / max(0.001, dot(uHighlightTint, vec3(0.2126, 0.7152, 0.0722)));
    vec3 grade = mix(shNorm, hiNorm, smoothstep(0.18, 0.78, luma));
    c *= mix(vec3(1.0), grade, 0.42);

    // 6. Clean contrast around mid-grey
    c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);

    // 7. Saturation
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, uSaturation);

    // 8. Soft edge vignette
    vec2 dist = (vUv - 0.5) * vec2(1.10, 1.0);
    float vig = 1.0 - smoothstep(0.46, 0.98, length(dist)) * uVignette;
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
  readonly playerLanternLight: THREE.PointLight;
  private baseFogNear = 40;
  private baseFogFar = 88;
  private baseVignette = 0.24;

  private renderTarget: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMat: THREE.ShaderMaterial;
  private readonly quadMesh: THREE.Mesh;

  private targetHeight = 360;
  private focusX = 0;
  private focusZ = 0;
  private initializedFocus = false;

  // High-angle shadow offset so perimeter buildings never cast giant black shadows over the plaza
  private readonly dirLightOffset = new THREE.Vector3(14, 46, 12);

  // Base atmosphere values (multiplied by user VisualOverrides sliders)
  private baseExposure = 1.28;
  private baseContrast = 1.08;
  private baseSaturation = 1.14;
  private baseHemiIntensity = 1.12;
  private baseDirIntensity = 1.85;
  private baseRimIntensity = 0.82;
  private isMonoAtmosphere = false;

  private visualOverrides: VisualOverrides = { ...DEFAULT_VISUAL_OVERRIDES };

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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.setClearColor(0x162234, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x162234);
    this.scene.fog = new THREE.Fog(0x162234, 40, 88);

    // Cold Vilnius Noir 3-Point Rig: Readable Cool Fill + High-Angle Crisp Shadow Key + Back Rim
    const hemi = new THREE.HemisphereLight(0x8cb4e0, 0x384658, 1.12);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const dir = new THREE.DirectionalLight(0xe6f0ff, 1.85);
    dir.position.set(14, 46, 12);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 6;
    dir.shadow.camera.far = 110;
    dir.shadow.camera.left = -26;
    dir.shadow.camera.right = 26;
    dir.shadow.camera.top = 26;
    dir.shadow.camera.bottom = -26;
    dir.shadow.bias = -0.0006;
    dir.shadow.normalBias = 0.03;
    this.scene.add(dir);
    this.scene.add(dir.target);
    this.dirLight = dir;

    const rim = new THREE.DirectionalLight(0x7cc0ff, 0.82);
    rim.position.set(-22, 18, -20);
    this.scene.add(rim);
    this.rimLight = rim;

    const lantern = new THREE.PointLight(0xffcf88, 0.0, 18, 1.6);
    lantern.position.set(0, 2.55, 0);
    this.scene.add(lantern);
    this.playerLanternLight = lantern;

    const aspect = Math.max(0.5, mount.clientWidth / Math.max(1, mount.clientHeight));
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 160);

    this.renderTarget = this.createTarget(mount.clientWidth, mount.clientHeight);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uTexelSize: { value: new THREE.Vector2(1 / this.renderTarget.width, 1 / this.renderTarget.height) },
        uExposure: { value: 1.56 },
        uContrast: { value: 1.12 },
        uSaturation: { value: 1.2 },
        uVignette: { value: 0.24 },
        uSharpen: { value: 0.22 },
        uShadowTint: { value: new THREE.Color(0x7ca6dc) },
        uHighlightTint: { value: new THREE.Color(0xfff0d0) }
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
    this.syncVisualUniforms();
  }

  setExpeditionAtmosphere(depth: number, extraFog = 0, tintHex?: number): void {
    const d = Math.max(1, Math.min(4, depth));
    const fogPull = (d - 1) * 4.2 + extraFog * 8.5;
    const near = Math.max(11, Math.min(26, this.baseFogNear * 0.62 - fogPull * 0.45));
    const far = Math.max(24, Math.min(50, this.baseFogFar * 0.54 - fogPull));
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = near;
      this.scene.fog.far = far;
      if (tintHex !== undefined) {
        this.scene.fog.color.setHex(tintHex);
        if (this.scene.background instanceof THREE.Color) {
          this.scene.background.setHex(tintHex);
        }
      }
    }
    this.quadMat.uniforms.uVignette.value = Math.min(0.46, this.baseVignette + 0.06 + (d - 1) * 0.035 + extraFog * 0.06);
    this.playerLanternLight.intensity = 1.55 + (d - 1) * 0.3 + extraFog * 0.35;
    this.playerLanternLight.distance = Math.max(14, 19.5 - extraFog * 2.5);
  }

  setVisualOverrides(overrides: Partial<VisualOverrides>): void {
    this.visualOverrides = { ...this.visualOverrides, ...overrides };
    this.syncVisualUniforms();
  }

  getVisualOverrides(): VisualOverrides {
    return { ...this.visualOverrides };
  }

  private syncVisualUniforms(): void {
    const ov = this.visualOverrides;
    this.quadMat.uniforms.uExposure.value = this.baseExposure * ov.brightness;
    this.quadMat.uniforms.uContrast.value = this.baseContrast * (ov.contrast / 1.08);
    this.quadMat.uniforms.uSaturation.value = this.isMonoAtmosphere ? 0.0 : this.baseSaturation * (ov.saturation / 1.16);
    this.hemiLight.intensity = this.baseHemiIntensity * ov.ambient;
    this.dirLight.intensity = this.baseDirIntensity * (0.85 + 0.15 * ov.ambient);
    this.rimLight.intensity = this.baseRimIntensity * (0.8 + 0.2 * ov.ambient);
    this.renderer.shadowMap.enabled = ov.shadows;
    this.dirLight.castShadow = ov.shadows;
    this.renderer.shadowMap.needsUpdate = true;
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
    rt.texture.colorSpace = THREE.NoColorSpace;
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
    let bgHex = 0x162234;
    let fogNear = 40;
    let fogFar = 88;
    let vignette = 0.24;
    let shadowTint = 0x7ca6dc;
    let highlightTint = 0xfff0d0;

    this.isMonoAtmosphere = atmosphere === 'monochrome';

    if (isHub) {
      bgHex = this.isMonoAtmosphere ? 0x14161a : 0x121926;
      fogNear = 38;
      fogFar = 84;
      this.baseExposure = 1.32;
      this.baseContrast = 1.06;
      this.baseSaturation = 1.12;
      vignette = 0.24;
      shadowTint = 0x86a4cc;
      highlightTint = 0xffe8c2;

      this.hemiLight.color.setHex(0x88a8cc);
      this.hemiLight.groundColor.setHex(0x423830);
      this.baseHemiIntensity = 1.18;
      this.dirLight.color.setHex(0xffe2b0);
      this.baseDirIntensity = 1.65;
      this.dirLightOffset.set(12, 44, 10);
      this.rimLight.color.setHex(0x7cb0e8);
      this.baseRimIntensity = 0.72;
      this.rimLight.position.set(-20, 18, -18);
    } else {
      switch (atmosphere) {
        case 'autumn':
          bgHex = 0x221d26;
          fogNear = 42;
          fogFar = 90;
          this.baseExposure = 1.32;
          this.baseContrast = 1.08;
          this.baseSaturation = 1.24;
          vignette = 0.24;
          shadowTint = 0x7d92c8;
          highlightTint = 0xffe2b0;
          this.hemiLight.color.setHex(0x98a8cc);
          this.hemiLight.groundColor.setHex(0x4a3a36);
          this.baseHemiIntensity = 1.14;
          this.dirLight.color.setHex(0xffc982);
          this.baseDirIntensity = 1.92;
          this.dirLightOffset.set(15, 44, 10);
          this.rimLight.color.setHex(0x74a8e8);
          this.baseRimIntensity = 0.82;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'night_rain':
          bgHex = 0x101c30;
          fogNear = 38;
          fogFar = 82;
          this.baseExposure = 1.28;
          this.baseContrast = 1.10;
          this.baseSaturation = 1.16;
          vignette = 0.28;
          shadowTint = 0x729cd6;
          highlightTint = 0xffe8ba;
          this.hemiLight.color.setHex(0x78a4d8);
          this.hemiLight.groundColor.setHex(0x283a52);
          this.baseHemiIntensity = 1.02;
          this.dirLight.color.setHex(0xb8dcff);
          this.baseDirIntensity = 1.52;
          this.dirLightOffset.set(-12, 46, 12);
          this.rimLight.color.setHex(0x8cd0ff);
          this.baseRimIntensity = 0.92;
          this.rimLight.position.set(22, 18, -20);
          break;
        case 'snow':
          bgHex = 0x26384e;
          fogNear = 40;
          fogFar = 86;
          this.baseExposure = 1.26;
          this.baseContrast = 1.08;
          this.baseSaturation = 1.12;
          vignette = 0.20;
          shadowTint = 0x7ea6d8;
          highlightTint = 0xfff8ea;
          this.hemiLight.color.setHex(0xa8c8ec);
          this.hemiLight.groundColor.setHex(0x42546a);
          this.baseHemiIntensity = 1.22;
          this.dirLight.color.setHex(0xf2f8ff);
          this.baseDirIntensity = 1.78;
          this.dirLightOffset.set(14, 46, 10);
          this.rimLight.color.setHex(0x88ccff);
          this.baseRimIntensity = 0.84;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'heatwave':
          bgHex = 0x2e251e;
          fogNear = 44;
          fogFar = 92;
          this.baseExposure = 1.28;
          this.baseContrast = 1.10;
          this.baseSaturation = 1.22;
          vignette = 0.22;
          shadowTint = 0x8694be;
          highlightTint = 0xffebb8;
          this.hemiLight.color.setHex(0xb8b8cc);
          this.hemiLight.groundColor.setHex(0x524032);
          this.baseHemiIntensity = 1.16;
          this.dirLight.color.setHex(0xffe0a2);
          this.baseDirIntensity = 1.98;
          this.dirLightOffset.set(14, 48, 8);
          this.rimLight.color.setHex(0x7caee0);
          this.baseRimIntensity = 0.72;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'heavy_fog':
          bgHex = 0x243444;
          fogNear = 32;
          fogFar = 74;
          this.baseExposure = 1.28;
          this.baseContrast = 1.08;
          this.baseSaturation = 1.12;
          vignette = 0.24;
          shadowTint = 0x7ea0c4;
          highlightTint = 0xf8f0dc;
          this.hemiLight.color.setHex(0x96b4ce);
          this.hemiLight.groundColor.setHex(0x3a4858);
          this.baseHemiIntensity = 1.18;
          this.dirLight.color.setHex(0xe4f0fc);
          this.baseDirIntensity = 1.68;
          this.dirLightOffset.set(14, 44, 12);
          this.rimLight.color.setHex(0x82c2ea);
          this.baseRimIntensity = 0.82;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'monochrome':
          bgHex = 0x16191e;
          fogNear = 40;
          fogFar = 86;
          this.baseExposure = 1.34;
          this.baseContrast = 1.18;
          this.baseSaturation = 0.0;
          vignette = 0.28;
          shadowTint = 0xa0a6ae;
          highlightTint = 0xffffff;
          this.hemiLight.color.setHex(0xb4bcc6);
          this.hemiLight.groundColor.setHex(0x3a3e44);
          this.baseHemiIntensity = 1.14;
          this.dirLight.color.setHex(0xffffff);
          this.baseDirIntensity = 1.92;
          this.dirLightOffset.set(14, 46, 10);
          this.rimLight.color.setHex(0xdce6f0);
          this.baseRimIntensity = 0.85;
          this.rimLight.position.set(-22, 18, -20);
          break;
        case 'overcast':
        default:
          bgHex = 0x162234;
          fogNear = 40;
          fogFar = 88;
          this.baseExposure = 1.28;
          this.baseContrast = 1.08;
          this.baseSaturation = 1.16;
          vignette = 0.24;
          shadowTint = 0x7ca6dc;
          highlightTint = 0xfff0d0;
          this.hemiLight.color.setHex(0x8cb4e0);
          this.hemiLight.groundColor.setHex(0x384658);
          this.baseHemiIntensity = 1.14;
          this.dirLight.color.setHex(0xe6f0ff);
          this.baseDirIntensity = 1.85;
          this.dirLightOffset.set(14, 46, 12);
          this.rimLight.color.setHex(0x7cc0ff);
          this.baseRimIntensity = 0.82;
          this.rimLight.position.set(-22, 18, -20);
          break;
      }
    }

    this.baseFogNear = fogNear;
    this.baseFogFar = fogFar;
    this.baseVignette = vignette;
    this.playerLanternLight.intensity = isHub ? 0.0 : 1.4;
    this.quadMat.uniforms.uVignette.value = vignette;
    (this.quadMat.uniforms.uShadowTint.value as THREE.Color).setHex(shadowTint);
    (this.quadMat.uniforms.uHighlightTint.value as THREE.Color).setHex(highlightTint);
    this.syncVisualUniforms();

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(bgHex);
    } else {
      this.scene.background = new THREE.Color(bgHex);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(bgHex);
      this.scene.fog.near = fogNear;
      this.scene.fog.far = fogFar;
    } else {
      this.scene.fog = new THREE.Fog(bgHex, fogNear, fogFar);
    }
    this.renderer.setClearColor(bgHex, 1);
    this.applyCameraTransform();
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
    this.playerLanternLight.position.set(x, 2.55, z);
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

    this.playerLanternLight.position.set(playerX, 2.55, playerZ);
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

    // Texel-snap shadow frustum around focus so crisp 1024px shadows never shimmer
    const texelStep = 52.0 / 1024.0;
    const sx = Math.round(this.focusX / texelStep) * texelStep;
    const sz = Math.round(this.focusZ / texelStep) * texelStep;
    this.dirLight.position.set(
      sx + this.dirLightOffset.x,
      this.dirLightOffset.y,
      sz + this.dirLightOffset.z
    );
    this.dirLight.target.position.set(sx, 0, sz);
    this.dirLight.target.updateMatrixWorld();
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
