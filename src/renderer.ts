import * as THREE from 'three';
import { AtmosphereId } from './types';

export interface RendererStatusCallback {
  onStatusChange: (ok: boolean, message: string) => void;
}

export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly hemiLight: THREE.HemisphereLight;
  readonly dirLight: THREE.DirectionalLight;

  private renderTarget: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMat: THREE.MeshBasicMaterial;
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
    this.renderer.setClearColor(0x232b31, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x242c32);
    this.scene.fog = new THREE.FogExp2(0x242c32, 0.0105);

    // Overcast Vilnius lighting baseline
    const hemi = new THREE.HemisphereLight(0xb2c5d1, 0x454d44, 1.32);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const dir = new THREE.DirectionalLight(0xdce6ec, 1.12);
    dir.position.set(18, 36, 14);
    this.scene.add(dir);
    this.dirLight = dir;

    const aspect = Math.max(0.5, mount.clientWidth / Math.max(1, mount.clientHeight));
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 160);

    this.renderTarget = this.createTarget(mount.clientWidth, mount.clientHeight);
    this.quadMat = new THREE.MeshBasicMaterial({
      map: this.renderTarget.texture,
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
    let bgHex = 0x242c32;
    let fogDensity = 0.0105;

    if (isHub) {
      bgHex = atmosphere === 'monochrome' ? 0x131314 : 0x121519;
      fogDensity = 0.0075;
      let skyHex = 0x6c7482;
      let groundHex = 0x2d241c;
      let dirHex = 0x9fb8d2;

      switch (atmosphere) {
        case 'autumn':
          skyHex = 0x847668;
          groundHex = 0x33261d;
          dirHex = 0xc8a47c;
          break;
        case 'night_rain':
          skyHex = 0x4c5d75;
          groundHex = 0x22201d;
          dirHex = 0x6d92be;
          break;
        case 'snow':
          skyHex = 0x8493a3;
          groundHex = 0x35322e;
          dirHex = 0xc2d8ee;
          break;
        case 'heatwave':
          skyHex = 0x8b7e6b;
          groundHex = 0x382a1e;
          dirHex = 0xd9b88c;
          break;
        case 'heavy_fog':
          skyHex = 0x6c7276;
          groundHex = 0x2c2824;
          dirHex = 0x9ca6aa;
          break;
        case 'monochrome':
          skyHex = 0x767676;
          groundHex = 0x262626;
          dirHex = 0xb8b8b8;
          break;
        case 'overcast':
        default:
          break;
      }

      this.hemiLight.color.setHex(skyHex);
      this.hemiLight.groundColor.setHex(groundHex);
      this.hemiLight.intensity = 1.24;
      this.dirLight.color.setHex(dirHex);
      this.dirLight.intensity = 1.02;
      this.dirLight.position.set(18, 36, 14);
    } else {
      switch (atmosphere) {
        case 'autumn':
          bgHex = 0x2d241e;
          fogDensity = 0.011;
          this.hemiLight.color.setHex(0xdcb88e);
          this.hemiLight.groundColor.setHex(0x523f30);
          this.hemiLight.intensity = 1.28;
          this.dirLight.color.setHex(0xffcf94);
          this.dirLight.intensity = 1.24;
          this.dirLight.position.set(28, 22, 18);
          break;
        case 'night_rain':
          bgHex = 0x080e16;
          fogDensity = 0.0155;
          this.hemiLight.color.setHex(0x3b587d);
          this.hemiLight.groundColor.setHex(0x111822);
          this.hemiLight.intensity = 0.42;
          this.dirLight.color.setHex(0x7ca4d4);
          this.dirLight.intensity = 0.58;
          this.dirLight.position.set(-18, 28, 16);
          break;
        case 'snow':
          bgHex = 0x8c9aa6;
          fogDensity = 0.0165;
          this.hemiLight.color.setHex(0xdbe8f5);
          this.hemiLight.groundColor.setHex(0x7b8894);
          this.hemiLight.intensity = 1.48;
          this.dirLight.color.setHex(0xf0f7ff);
          this.dirLight.intensity = 1.22;
          this.dirLight.position.set(16, 34, 14);
          break;
        case 'heatwave':
          bgHex = 0x826f55;
          fogDensity = 0.012;
          this.hemiLight.color.setHex(0xffe8c2);
          this.hemiLight.groundColor.setHex(0x755f44);
          this.hemiLight.intensity = 1.5;
          this.dirLight.color.setHex(0xfff0cc);
          this.dirLight.intensity = 1.38;
          this.dirLight.position.set(14, 42, 10);
          break;
        case 'heavy_fog':
          bgHex = 0x6a7276;
          fogDensity = 0.017;
          this.hemiLight.color.setHex(0xb8c2c6);
          this.hemiLight.groundColor.setHex(0x5e625e);
          this.hemiLight.intensity = 1.38;
          this.dirLight.color.setHex(0xdfe6ea);
          this.dirLight.intensity = 1.05;
          this.dirLight.position.set(22, 30, 16);
          break;
        case 'monochrome':
          bgHex = 0x1e1f21;
          fogDensity = 0.0125;
          this.hemiLight.color.setHex(0xd8d8d8);
          this.hemiLight.groundColor.setHex(0x383838);
          this.hemiLight.intensity = 1.36;
          this.dirLight.color.setHex(0xf4f4f4);
          this.dirLight.intensity = 1.32;
          this.dirLight.position.set(22, 34, 12);
          break;
        case 'overcast':
        default:
          bgHex = 0x33393d;
          fogDensity = 0.0085;
          this.hemiLight.color.setHex(0xd6dce0);
          this.hemiLight.groundColor.setHex(0x69645a);
          this.hemiLight.intensity = 1.48;
          this.dirLight.color.setHex(0xfff1dc);
          this.dirLight.intensity = 1.38;
          this.dirLight.position.set(26, 30, 18);
          break;
      }
    }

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
    this.quadMat.map = this.renderTarget.texture;
    this.quadMat.needsUpdate = true;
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
    // Clamp max kick offset so view remains crisp, punchy and readable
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

    // Tight, snappy damped spring return (hard jolt, zero float)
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
