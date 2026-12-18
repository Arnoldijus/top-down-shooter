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
  uniform float uBlackFloor;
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

    // Crisp micro-sharpen + subtle warm bloom on bright lamps / muzzle flashes
    vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
    vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
    vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
    vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
    vec3 blur = (n + s + e + w) * 0.25;
    if (uSharpen > 0.001) {
      c = clamp(c + (c - blur) * uSharpen, 0.0, 2.0);
    }

    // Soft noir halation on very bright pixels (lamps, gunshots, explosions)
    vec3 bright = max(blur - vec3(0.68), vec3(0.0));
    c += bright * 0.42;

    // Anchor black floor to eliminate flat grey washout
    c = max(c - vec3(uBlackFloor), vec3(0.0));

    // Exposure & filmic tone curve
    c *= uExposure;
    c = acesFilm(c);

    // Punchy noir contrast around mid-tones
    c = clamp((c - 0.46) * uContrast + 0.46, 0.0, 1.0);

    // Split-tone noir grading: deep cold-blue shadows, warm sodium-amber highlights
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(uShadowTint, uHighlightTint, smoothstep(0.10, 0.78, luma));

    // Selective saturation
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, uSaturation);

    // Dramatic noir edge vignette framing the action
    vec2 dist = (vUv - 0.5) * vec2(1.14, 1.0);
    float vig = 1.0 - smoothstep(0.36, 0.88, length(dist)) * uVignette;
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

  // Relative offset of shadow-casting directional light from camera focus
  private readonly dirLightOffset = new THREE.Vector3(18, 28, 12);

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
    this.renderer.setClearColor(0x09101c, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09101c);
    this.scene.fog = new THREE.Fog(0x09101c, 36, 78);

    // Cold Vilnius Noir 3-Point Rig: Deep Navy Fill + Crisp Key Shadow + Cold Blue Back Rim
    const hemi = new THREE.HemisphereLight(0x4b74a8, 0x0b121e, 0.56);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const dir = new THREE.DirectionalLight(0xcbe0ff, 1.55);
    dir.position.set(18, 28, 12);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 4;
    dir.shadow.camera.far = 92;
    dir.shadow.camera.left = -26;
    dir.shadow.camera.right = 26;
    dir.shadow.camera.top = 26;
    dir.shadow.camera.bottom = -26;
    dir.shadow.bias = -0.0008;
    dir.shadow.normalBias = 0.035;
    this.scene.add(dir);
    this.scene.add(dir.target);
    this.dirLight = dir;

    const rim = new THREE.DirectionalLight(0x5ea6ff, 0.85);
    rim.position.set(-24, 15, -22);
    this.scene.add(rim);
    this.rimLight = rim;

    const aspect = Math.max(0.5, mount.clientWidth / Math.max(1, mount.clientHeight));
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 160);

    this.renderTarget = this.createTarget(mount.clientWidth, mount.clientHeight);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uTexelSize: { value: new THREE.Vector2(1 / this.renderTarget.width, 1 / this.renderTarget.height) },
        uExposure: { value: 1.24 },
        uContrast: { value: 1.26 },
        uSaturation: { value: 1.26 },
        uVignette: { value: 0.44 },
        uSharpen: { value: 0.32 },
        uBlackFloor: { value: 0.028 },
        uShadowTint: { value: new THREE.Color(0x6d92c4) },
        uHighlightTint: { value: new THREE.Color(0xffe9c2) }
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
    let bgHex = 0x09101c;
    let fogNear = 36;
    let fogFar = 78;
    let exposure = 1.24;
    let contrast = 1.26;
    let saturation = 1.26;
    let vignette = 0.44;
    let blackFloor = 0.028;
    let shadowTint = 0x6d92c4;
    let highlightTint = 0xffe9c2;

    if (isHub) {
      bgHex = atmosphere === 'monochrome' ? 0x0b0c0e : 0x080d16;
      fogNear = 34;
      fogFar = 74;
      exposure = 1.2;
      contrast = 1.22;
      saturation = atmosphere === 'monochrome' ? 0.0 : 1.22;
      vignette = 0.46;
      blackFloor = 0.022;
      shadowTint = 0x7290b8;
      highlightTint = 0xffe2b0;

      this.hemiLight.color.setHex(0x4b6a92);
      this.hemiLight.groundColor.setHex(0x161210);
      this.hemiLight.intensity = 0.62;
      this.dirLight.color.setHex(0xffd699);
      this.dirLight.intensity = 1.42;
      this.dirLightOffset.set(16, 26, 12);
      this.rimLight.color.setHex(0x5c94d4);
      this.rimLight.intensity = 0.72;
      this.rimLight.position.set(-20, 16, -18);
    } else {
      switch (atmosphere) {
        case 'autumn':
          bgHex = 0x10111a;
          fogNear = 36;
          fogFar = 76;
          exposure = 1.24;
          contrast = 1.26;
          saturation = 1.34;
          vignette = 0.44;
          blackFloor = 0.026;
          shadowTint = 0x6880b4;
          highlightTint = 0xffd79e;
          this.hemiLight.color.setHex(0x5c729c);
          this.hemiLight.groundColor.setHex(0x181316);
          this.hemiLight.intensity = 0.54;
          this.dirLight.color.setHex(0xffb45c);
          this.dirLight.intensity = 1.85;
          this.dirLightOffset.set(24, 20, 12);
          this.rimLight.color.setHex(0x4f88d6);
          this.rimLight.intensity = 0.85;
          this.rimLight.position.set(-24, 15, -20);
          break;
        case 'night_rain':
          bgHex = 0x060c18;
          fogNear = 32;
          fogFar = 68;
          exposure = 1.32;
          contrast = 1.28;
          saturation = 1.28;
          vignette = 0.48;
          blackFloor = 0.018;
          shadowTint = 0x5c88c4;
          highlightTint = 0xffe0a6;
          this.hemiLight.color.setHex(0x4472aa);
          this.hemiLight.groundColor.setHex(0x0b1526);
          this.hemiLight.intensity = 0.62;
          this.dirLight.color.setHex(0x98c8ff);
          this.dirLight.intensity = 1.38;
          this.dirLightOffset.set(-16, 26, 14);
          this.rimLight.color.setHex(0x7ac2ff);
          this.rimLight.intensity = 0.98;
          this.rimLight.position.set(24, 16, -22);
          break;
        case 'snow':
          bgHex = 0x162234;
          fogNear = 34;
          fogFar = 74;
          exposure = 1.2;
          contrast = 1.26;
          saturation = 1.2;
          vignette = 0.4;
          blackFloor = 0.028;
          shadowTint = 0x668ec2;
          highlightTint = 0xfff0d8;
          this.hemiLight.color.setHex(0x6e98c8);
          this.hemiLight.groundColor.setHex(0x162234);
          this.hemiLight.intensity = 0.62;
          this.dirLight.color.setHex(0xe8f2ff);
          this.dirLight.intensity = 1.65;
          this.dirLightOffset.set(18, 28, 12);
          this.rimLight.color.setHex(0x68b8ff);
          this.rimLight.intensity = 0.9;
          this.rimLight.position.set(-22, 16, -20);
          break;
        case 'heatwave':
          bgHex = 0x1c1614;
          fogNear = 38;
          fogFar = 82;
          exposure = 1.22;
          contrast = 1.28;
          saturation = 1.32;
          vignette = 0.42;
          blackFloor = 0.03;
          shadowTint = 0x6c7ea8;
          highlightTint = 0xffe4a8;
          this.hemiLight.color.setHex(0x7882a2);
          this.hemiLight.groundColor.setHex(0x221814);
          this.hemiLight.intensity = 0.56;
          this.dirLight.color.setHex(0xffd284);
          this.dirLight.intensity = 1.9;
          this.dirLightOffset.set(18, 30, 8);
          this.rimLight.color.setHex(0x5c90cc);
          this.rimLight.intensity = 0.72;
          this.rimLight.position.set(-24, 15, -20);
          break;
        case 'heavy_fog':
          bgHex = 0x131d28;
          fogNear = 28;
          fogFar = 64;
          exposure = 1.24;
          contrast = 1.28;
          saturation = 1.22;
          vignette = 0.46;
          blackFloor = 0.025;
          shadowTint = 0x6688b0;
          highlightTint = 0xf4e8d2;
          this.hemiLight.color.setHex(0x5a7c9c);
          this.hemiLight.groundColor.setHex(0x121a24);
          this.hemiLight.intensity = 0.58;
          this.dirLight.color.setHex(0xd4e6f8);
          this.dirLight.intensity = 1.56;
          this.dirLightOffset.set(20, 26, 14);
          this.rimLight.color.setHex(0x68b0e0);
          this.rimLight.intensity = 0.88;
          this.rimLight.position.set(-24, 16, -20);
          break;
        case 'monochrome':
          bgHex = 0x0a0b0d;
          fogNear = 34;
          fogFar = 74;
          exposure = 1.28;
          contrast = 1.38;
          saturation = 0.0;
          vignette = 0.5;
          blackFloor = 0.032;
          shadowTint = 0x8a909a;
          highlightTint = 0xffffff;
          this.hemiLight.color.setHex(0x7c828c);
          this.hemiLight.groundColor.setHex(0x121418);
          this.hemiLight.intensity = 0.52;
          this.dirLight.color.setHex(0xffffff);
          this.dirLight.intensity = 1.85;
          this.dirLightOffset.set(20, 28, 12);
          this.rimLight.color.setHex(0xd0dce8);
          this.rimLight.intensity = 0.92;
          this.rimLight.position.set(-22, 16, -20);
          break;
        case 'overcast':
        default:
          bgHex = 0x0a1220;
          fogNear = 36;
          fogFar = 78;
          exposure = 1.26;
          contrast = 1.28;
          saturation = 1.28;
          vignette = 0.44;
          blackFloor = 0.026;
          shadowTint = 0x648cc2;
          highlightTint = 0xffe6ba;
          this.hemiLight.color.setHex(0x527cb0);
          this.hemiLight.groundColor.setHex(0x0c1422);
          this.hemiLight.intensity = 0.56;
          this.dirLight.color.setHex(0xd8e8ff);
          this.dirLight.intensity = 1.68;
          this.dirLightOffset.set(20, 26, 12);
          this.rimLight.color.setHex(0x64b2ff);
          this.rimLight.intensity = 0.88;
          this.rimLight.position.set(-24, 16, -20);
          break;
      }
    }

    this.quadMat.uniforms.uExposure.value = exposure;
    this.quadMat.uniforms.uContrast.value = contrast;
    this.quadMat.uniforms.uSaturation.value = saturation;
    this.quadMat.uniforms.uVignette.value = vignette;
    this.quadMat.uniforms.uBlackFloor.value = blackFloor;
    (this.quadMat.uniforms.uShadowTint.value as THREE.Color).setHex(shadowTint);
    (this.quadMat.uniforms.uHighlightTint.value as THREE.Color).setHex(highlightTint);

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
