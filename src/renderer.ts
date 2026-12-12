import * as THREE from 'three';

export interface RendererStatusCallback {
  onStatusChange: (ok: boolean, message: string) => void;
}

export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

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

  // Base camera offset from focus point (2.5D tactical elevation)
  private readonly camOffsetY = 24.5;
  private readonly camOffsetZ = 18.8;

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

    // Overcast Pacific Northwest TLOU2 lighting
    const hemi = new THREE.HemisphereLight(0xb2c5d1, 0x454d44, 1.32);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xdce6ec, 1.12);
    dir.position.set(18, 36, 14);
    this.scene.add(dir);

    const aspect = Math.max(0.5, mount.clientWidth / Math.max(1, mount.clientHeight));
    this.camera = new THREE.PerspectiveCamera(36, aspect, 0.5, 160);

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
    this.kickVelX += dirX * strength * 18.0;
    this.kickVelZ += dirZ * strength * 18.0;
    // Clamp max kick offset so view remains tactical and readable
    const maxOffset = 1.65;
    this.kickX = Math.max(-maxOffset, Math.min(maxOffset, this.kickX + dirX * strength * 0.42));
    this.kickZ = Math.max(-maxOffset, Math.min(maxOffset, this.kickZ + dirZ * strength * 0.42));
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
      const alpha = 1 - Math.exp(-dt * 7.5);
      this.focusX += (desiredX - this.focusX) * alpha;
      this.focusZ += (desiredZ - this.focusZ) * alpha;
    }

    // Damped spring return for directional kickback
    const springK = 145.0;
    const damping = 19.0;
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
    this.camera.position.set(fx, this.camOffsetY, fz + this.camOffsetZ);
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
    return { x: 0, z: 1 };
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
