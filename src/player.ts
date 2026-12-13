import * as THREE from 'three';
import { EnemyManager } from './enemies';
import { FxPoolManager } from './particles';
import { PixelRenderer } from './renderer';
import { SpatialHash } from './spatialHash';
import { GameSettings, WEAPON_SPECS, WeaponId } from './types';
import { BuiltWorld } from './worldBuilder';

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class PlayerController {
  readonly root = new THREE.Group();
  private readonly legsGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly rightArmGroup = new THREE.Group();
  private readonly leftArmGroup = new THREE.Group();
  private readonly pistolMesh: THREE.Mesh;
  private readonly rifleMesh: THREE.Mesh;
  private readonly pistolMuzzleAnchor = new THREE.Object3D();
  private readonly pistolEjectAnchor = new THREE.Object3D();
  private readonly rifleMuzzleAnchor = new THREE.Object3D();
  private readonly rifleEjectAnchor = new THREE.Object3D();
  private readonly pistolFlashMesh: THREE.Mesh;
  private readonly rifleFlashMesh: THREE.Mesh;
  private readonly shadowMesh: THREE.Mesh;

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  hp = 100;
  maxHp = 100;

  legYaw = 0;
  torsoYaw = 0;
  aimYaw = 0;
  weapon: WeaponId = 'pistol';

  ammo: Record<WeaponId, number> = { pistol: 8, rifle: 20 };
  reloading = false;
  reloadTimer = 0;
  reloadDuration = 1.4;
  reloadLower = 0;

  fireCooldown = 0;
  muzzleFlashTimer = 0;
  barrelSmokeTimer = 0;
  barrelSmokeAccum = 0;
  breathTimer = 1.4;
  recoilKickArm = 0;

  currentSpread = WEAPON_SPECS.pistol.baseSpread;
  private bloomSpread = 0;
  private walkPhase = 0;

  manualCrouch = false;
  inAutoCover = false;
  crouchAmount = 0;
  peekAmount = 0;
  readonly ownLowCoverIds = new Set<number>();

  readonly lastMuzzleWorld = { x: 0, y: 0, z: 0 };
  readonly lastEjectWorld = { x: 0, y: 0, z: 0 };

  cryoCharges = 3;
  maxCryoCharges = 3;
  cryoRechargeTimer = 0;
  cryoThrowCooldown = 0;

  // Crisp directional Dash (replaces combat roll; zero bullet time / hitstop)
  dashTimer = 0;
  dashDuration = 0.22;
  dashCooldownTimer = 0;
  dashIframeTimer = 0;
  private dashDirX = 0;
  private dashDirZ = 1;
  private dashDustAccum = 0;

  private readonly tmpMuzzlePos = new THREE.Vector3();
  private readonly tmpEjectPos = new THREE.Vector3();
  private readonly tmpBarrelFwd = new THREE.Vector3();
  private readonly tmpEjectDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor(spawnX: number, spawnZ: number, spawnYaw: number, settings: GameSettings) {
    this.x = spawnX;
    this.z = spawnZ;
    this.legYaw = spawnYaw;
    this.torsoYaw = spawnYaw;
    this.aimYaw = spawnYaw;
    this.ammo.pistol = settings.pistolMagSize;
    this.ammo.rifle = settings.rifleMagSize;

    const addGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geos.push(g);
      return g;
    };
    const addMat = <T extends THREE.Material>(m: T): T => {
      this.mats.push(m);
      return m;
    };

    const shadowGeo = addGeo(new THREE.CircleGeometry(0.56, 12));
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = addMat(
      new THREE.MeshBasicMaterial({
        color: 0x0b0e10,
        transparent: true,
        opacity: 0.45,
        depthWrite: false
      })
    );
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.025;
    this.root.add(this.shadowMesh);

    const pantsMat = addMat(new THREE.MeshLambertMaterial({ color: 0x38414b }));
    // Lighter muted slate-blue upper-body jacket + shoulder highlight for clear readability on dark tiles/asphalt
    const jacketMat = addMat(new THREE.MeshLambertMaterial({ color: 0x6f8ba3 }));
    const shoulderMat = addMat(new THREE.MeshLambertMaterial({ color: 0x8da9bf }));
    const packMat = addMat(new THREE.MeshLambertMaterial({ color: 0x564e41 }));
    const skinMat = addMat(new THREE.MeshLambertMaterial({ color: 0xd8b69d }));
    const hairMat = addMat(new THREE.MeshLambertMaterial({ color: 0x3a2d24 }));
    const gunMat = addMat(new THREE.MeshLambertMaterial({ color: 0x262a2e }));
    const flashMat = addMat(new THREE.MeshBasicMaterial({ color: 0xffe49e }));

    this.root.add(this.legsGroup);
    const legGeo = addGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    this.leftLeg = new THREE.Mesh(legGeo, pantsMat);
    this.leftLeg.position.set(0.14, 0.36, 0);
    this.rightLeg = new THREE.Mesh(legGeo, pantsMat);
    this.rightLeg.position.set(-0.14, 0.36, 0);
    this.legsGroup.add(this.leftLeg, this.rightLeg);

    this.torsoGroup.position.set(0, 0.72, 0);
    this.root.add(this.torsoGroup);

    const torsoMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.54, 0.68, 0.32)), jacketMat);
    torsoMesh.position.y = 0.34;
    this.torsoGroup.add(torsoMesh);

    // Subtle high-contrast shoulder yoke / pads so silhouette reads cleanly from 2.5D camera
    const shoulderYoke = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.64, 0.16, 0.35)), shoulderMat);
    shoulderYoke.position.set(0, 0.61, 0);
    this.torsoGroup.add(shoulderYoke);

    // Tactical backpack on back (-Z; character faces +Z)
    const packMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.42, 0.5, 0.22)), packMat);
    packMesh.position.set(0, 0.36, -0.24);
    this.torsoGroup.add(packMesh);

    const headMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32)), skinMat);
    headMesh.position.y = 0.86;
    this.torsoGroup.add(headMesh);

    const hairMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.34, 0.14, 0.34)), hairMat);
    hairMesh.position.set(0, 0.99, -0.02);
    this.torsoGroup.add(hairMesh);

    // Character faces +Z; anatomical LEFT is +X, anatomical RIGHT is -X
    const armGeo = addGeo(new THREE.BoxGeometry(0.17, 0.54, 0.17));
    this.leftArmGroup.position.set(0.35, 0.56, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, jacketMat);
    leftArmMesh.position.set(-0.08, -0.18, 0.16);
    leftArmMesh.rotation.set(-1.15, 0, -0.35);
    this.leftArmGroup.add(leftArmMesh);
    this.torsoGroup.add(this.leftArmGroup);

    this.rightArmGroup.position.set(-0.34, 0.56, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, jacketMat);
    rightArmMesh.position.set(0.04, -0.16, 0.18);
    rightArmMesh.rotation.x = -1.3;
    this.rightArmGroup.add(rightArmMesh);

    // Pistol & Rifle meshes held in the anatomical right hand
    this.pistolMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.08, 0.13, 0.34)), gunMat);
    this.pistolMesh.position.set(0.1, -0.06, 0.42);
    this.pistolMuzzleAnchor.name = 'muzzleAnchor';
    this.pistolMuzzleAnchor.position.set(0, 0.02, 0.18);
    this.pistolEjectAnchor.name = 'ejectAnchor';
    this.pistolEjectAnchor.position.set(-0.055, 0.04, 0.02);
    this.pistolMesh.add(this.pistolMuzzleAnchor, this.pistolEjectAnchor);

    this.rifleMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.1, 0.14, 0.78)), gunMat);
    this.rifleMesh.position.set(0.1, -0.06, 0.52);
    this.rifleMesh.visible = false;
    this.rifleMuzzleAnchor.name = 'muzzleAnchor';
    this.rifleMuzzleAnchor.position.set(0, 0.02, 0.4);
    this.rifleEjectAnchor.name = 'ejectAnchor';
    this.rifleEjectAnchor.position.set(-0.065, 0.04, -0.02);
    this.rifleMesh.add(this.rifleMuzzleAnchor, this.rifleEjectAnchor);

    const flashGeo = addGeo(new THREE.OctahedronGeometry(0.15, 0));
    this.pistolFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.pistolFlashMesh.position.set(0, 0, 0.06);
    this.pistolFlashMesh.visible = false;
    this.pistolMuzzleAnchor.add(this.pistolFlashMesh);

    this.rifleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.rifleFlashMesh.position.set(0, 0, 0.07);
    this.rifleFlashMesh.visible = false;
    this.rifleMuzzleAnchor.add(this.rifleFlashMesh);

    this.rightArmGroup.add(this.pistolMesh, this.rifleMesh);
    this.torsoGroup.add(this.rightArmGroup);

    this.root.position.set(this.x, 0, this.z);
    this.applyVisualPose(0);
    this.readActiveWeaponAnchors();
  }

  resetForNewMap(spawnX: number, spawnZ: number, spawnYaw: number, settings: GameSettings): void {
    this.x = spawnX;
    this.z = spawnZ;
    this.vx = 0;
    this.vz = 0;
    this.hp = this.maxHp;
    this.legYaw = spawnYaw;
    this.torsoYaw = spawnYaw;
    this.aimYaw = spawnYaw;
    this.ammo.pistol = settings.pistolMagSize;
    this.ammo.rifle = settings.rifleMagSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0;
    this.muzzleFlashTimer = 0;
    this.barrelSmokeTimer = 0;
    this.recoilKickArm = 0;
    this.cryoCharges = this.maxCryoCharges;
    this.cryoRechargeTimer = 0;
    this.dashTimer = 0;
    this.dashCooldownTimer = 0;
    this.dashIframeTimer = 0;
    this.ownLowCoverIds.clear();
    this.root.position.set(this.x, 0, this.z);
    this.applyVisualPose(0);
    this.readActiveWeaponAnchors();
  }

  isInvulnerable(): boolean {
    return this.dashIframeTimer > 0;
  }

  /**
   * Sharp, grounded directional Dash in current WASD direction (or aim direction if standing still).
   * Brief ~0.25s i-frame window, crisp foot dust puff, zero bullet time or hitstop.
   */
  triggerDash(moveX: number, moveZ: number, settings: GameSettings, fx: FxPoolManager): boolean {
    if (this.dashCooldownTimer > 0 || this.dashTimer > 0) return false;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.01) {
      this.dashDirX = moveX / len;
      this.dashDirZ = moveZ / len;
    } else {
      this.dashDirX = Math.sin(this.aimYaw);
      this.dashDirZ = Math.cos(this.aimYaw);
    }
    this.dashTimer = this.dashDuration;
    this.dashIframeTimer = 0.25;
    this.dashCooldownTimer = Math.max(4, Math.min(30, settings.dashCooldown));
    this.dashDustAccum = 0;
    this.legYaw = Math.atan2(this.dashDirX, this.dashDirZ);

    for (let i = 0; i < 4; i++) {
      fx.spawnSmoke(
        this.x + (Math.random() - 0.5) * 0.35,
        0.16,
        this.z + (Math.random() - 0.5) * 0.35,
        -this.dashDirX * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.9,
        0.45 + Math.random() * 0.35,
        -this.dashDirZ * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.9,
        0.24 + Math.random() * 0.12,
        0xc4c9cd,
        0.38,
        1.15
      );
    }
    fx.spawnChipBurst(this.x, 0.12, this.z, -this.dashDirX, -this.dashDirZ, 6, 0xbec4c8, 0.75);
    return true;
  }

  switchWeapon(next: WeaponId): void {
    if (this.weapon === next) return;
    this.weapon = next;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0.35;
    this.pistolMesh.visible = next === 'pistol';
    this.rifleMesh.visible = next === 'rifle';
    this.pistolFlashMesh.visible = false;
    this.rifleFlashMesh.visible = false;
    this.currentSpread = Math.max(this.currentSpread, WEAPON_SPECS[next].baseSpread * 1.8);
  }

  startReload(settings: GameSettings, fx: FxPoolManager): void {
    const maxMag = this.weapon === 'pistol' ? settings.pistolMagSize : settings.rifleMagSize;
    if (this.reloading || this.ammo[this.weapon] >= maxMag) return;
    this.reloading = true;
    this.reloadDuration = Math.max(0.4, settings.reloadTime);
    this.reloadTimer = this.reloadDuration;
    this.readActiveWeaponAnchors();
    fx.spawnDroppedMagazine(
      this.tmpEjectPos.x,
      this.tmpEjectPos.y - 0.08,
      this.tmpEjectPos.z,
      this.weapon,
      this.torsoYaw
    );
  }

  throwCryoGrenade(targetX: number, targetZ: number, fx: FxPoolManager): void {
    if (this.cryoCharges <= 0 || this.cryoThrowCooldown > 0) return;
    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);
    const maxRange = 20.0;
    let tx = targetX;
    let tz = targetZ;
    if (dist > maxRange) {
      tx = this.x + (dx / dist) * maxRange;
      tz = this.z + (dz / dist) * maxRange;
    }
    this.cryoCharges--;
    this.cryoThrowCooldown = 0.65;
    fx.launchCryoGrenade(this.x, 1.35, this.z, tx, tz);
  }

  update(
    dt: number,
    input: {
      moveX: number;
      moveZ: number;
      firing: boolean;
      aimWorldX: number;
      aimWorldZ: number;
    },
    settings: GameSettings,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    enemies: EnemyManager,
    fx: FxPoolManager,
    renderer: PixelRenderer
  ): void {
    const spec = WEAPON_SPECS[this.weapon];
    const maxMag = this.weapon === 'pistol' ? settings.pistolMagSize : settings.rifleMagSize;

    // Clamp ammo if slider lowered mag size
    if (this.ammo[this.weapon] > maxMag) {
      this.ammo[this.weapon] = maxMag;
    }

    // Regenerate cryo charges slowly
    if (this.cryoCharges < this.maxCryoCharges) {
      this.cryoRechargeTimer += dt;
      if (this.cryoRechargeTimer >= 6.5) {
        this.cryoRechargeTimer = 0;
        this.cryoCharges++;
      }
    }
    this.cryoThrowCooldown = Math.max(0, this.cryoThrowCooldown - dt);
    this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - dt);
    this.dashIframeTimer = Math.max(0, this.dashIframeTimer - dt);

    // 1. Instant mouse aim angle vs weighted weapon turn lag
    const toAimX = input.aimWorldX - this.x;
    const toAimZ = input.aimWorldZ - this.z;
    if (toAimX * toAimX + toAimZ * toAimZ > 0.02) {
      this.aimYaw = Math.atan2(toAimX, toAimZ);
    }

    const turnSpeed =
      this.weapon === 'pistol' ? settings.pistolTurnSpeed : settings.rifleTurnSpeed;
    const yawErr = wrapAngle(this.aimYaw - this.torsoYaw);
    const maxTurnStep = turnSpeed * dt;
    let actualTurnRate = 0;
    if (Math.abs(yawErr) <= maxTurnStep) {
      actualTurnRate = Math.abs(yawErr) / Math.max(dt, 0.001);
      this.torsoYaw = this.aimYaw;
    } else {
      actualTurnRate = turnSpeed;
      this.torsoYaw = wrapAngle(this.torsoYaw + Math.sign(yawErr) * maxTurnStep);
    }

    // 2. Auto-Cover check & Crouch / Peek state
    const coverInfo = spatialHash.queryCoverNear(this.x, this.z, 1.38);
    this.inAutoCover = coverInfo !== null;

    const wantCrouch = this.dashTimer <= 0 && (this.manualCrouch || this.inAutoCover);
    const wantPeek = this.inAutoCover && input.firing && !this.reloading && this.dashTimer <= 0;
    this.crouchAmount += ((wantCrouch ? 1 : 0) - this.crouchAmount) * Math.min(1, dt * 11);
    this.peekAmount += ((wantPeek ? 1 : 0) - this.peekAmount) * Math.min(1, dt * 13);

    if (this.inAutoCover || this.crouchAmount < 0.5) {
      spatialHash.collectAdjacentLowCoverIds(this.x, this.z, 1.65, this.ownLowCoverIds);
    } else {
      this.ownLowCoverIds.clear();
    }

    // 3. Movement with collision sliding (or crisp directional Dash burst)
    let speed = 0;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const frac = this.dashTimer / this.dashDuration;
      const dashSpd = 12.5 + frac * 6.5; // crisp burst decaying smoothly into normal stride
      this.vx = this.dashDirX * dashSpd;
      this.vz = this.dashDirZ * dashSpd;
      speed = dashSpd;

      const moved = { x: this.x, z: this.z };
      spatialHash.resolveCircleMove(
        this.x,
        this.z,
        this.x + this.vx * dt,
        this.z + this.vz * dt,
        0.46,
        moved
      );
      this.x = moved.x;
      this.z = moved.z;
      this.walkPhase += dt * speed * 2.2;
      this.legYaw = Math.atan2(this.dashDirX, this.dashDirZ);

      this.dashDustAccum += dt;
      if (this.dashDustAccum >= 0.055) {
        this.dashDustAccum = 0;
        fx.spawnSmoke(
          this.x,
          0.14,
          this.z,
          -this.dashDirX * 1.2 + (Math.random() - 0.5) * 0.5,
          0.32,
          -this.dashDirZ * 1.2 + (Math.random() - 0.5) * 0.5,
          0.22,
          0xc8cdd1,
          0.32,
          1.1
        );
      }
    } else {
      const inLen = Math.hypot(input.moveX, input.moveZ);
      const nx = inLen > 0.01 ? input.moveX / inLen : 0;
      const nz = inLen > 0.01 ? input.moveZ / inLen : 0;
      const crouchMul = this.crouchAmount > 0.5 ? 0.68 : 1.0;
      const weaponMul = this.weapon === 'rifle' ? 0.91 : 1.0;
      const maxSpd = 5.9 * crouchMul * weaponMul;

      const targetVx = nx * maxSpd;
      const targetVz = nz * maxSpd;
      const accel = inLen > 0.01 ? 16.0 : 14.0;
      this.vx += (targetVx - this.vx) * Math.min(1, dt * accel);
      this.vz += (targetVz - this.vz) * Math.min(1, dt * accel);

      speed = Math.hypot(this.vx, this.vz);
      if (speed > 0.02) {
        const moved = { x: this.x, z: this.z };
        spatialHash.resolveCircleMove(
          this.x,
          this.z,
          this.x + this.vx * dt,
          this.z + this.vz * dt,
          0.46,
          moved
        );
        this.x = moved.x;
        this.z = moved.z;
        this.walkPhase += dt * speed * 2.8;

        const moveYaw = Math.atan2(this.vx, this.vz);
        const legErr = wrapAngle(moveYaw - this.legYaw);
        this.legYaw = wrapAngle(this.legYaw + legErr * Math.min(1, dt * 10));
      } else {
        const legErr = wrapAngle(this.torsoYaw - this.legYaw);
        this.legYaw = wrapAngle(this.legYaw + legErr * Math.min(1, dt * 6));
      }
    }

    // 4. Reload handling (R or auto-trigger on empty click)
    if (this.reloading) {
      this.reloadTimer -= dt;
      this.reloadLower += (1 - this.reloadLower) * Math.min(1, dt * 14);
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo[this.weapon] = maxMag;
      }
    } else {
      this.reloadLower += (0 - this.reloadLower) * Math.min(1, dt * 12);
    }

    // 5. Aim Settle (~0.35s baseline when steady/crouching; widens on move/turn/fire)
    this.bloomSpread = Math.max(0, this.bloomSpread - dt * 0.14 * settings.aimSettleSpeed);
    const crouchTighten = 1.0 - this.crouchAmount * 0.34;
    const moveBloom = (speed / 5.9) * spec.moveSpreadFactor;
    const turnLagBloom =
      Math.min(1.0, Math.abs(yawErr) * 1.4 + actualTurnRate * 0.06) * spec.turnSpreadFactor;
    const desiredSpread = Math.min(
      spec.maxSpread,
      spec.baseSpread * crouchTighten + moveBloom + turnLagBloom + this.bloomSpread
    );

    const settleTau = 0.115 / Math.max(0.35, settings.aimSettleSpeed);
    const settleAlpha = 1 - Math.exp(-dt / settleTau);
    this.currentSpread += (desiredSpread - this.currentSpread) * settleAlpha;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.recoilKickArm *= Math.max(0, 1 - dt * 18);

    // Apply articulated 3D pose BEFORE reading weapon anchor world matrices
    this.applyVisualPose(speed);

    // 6. Firing Logic
    if (input.firing && !this.reloading && this.fireCooldown <= 0) {
      if (this.ammo[this.weapon] <= 0) {
        this.startReload(settings, fx);
      } else {
        this.fireShot(spec, settings, world, spatialHash, enemies, fx, renderer);
      }
    }

    // 7. Barrel smoke wisps after shots (spawned directly from muzzleAnchor)
    if (this.barrelSmokeTimer > 0) {
      this.barrelSmokeTimer = Math.max(0, this.barrelSmokeTimer - dt);
      this.barrelSmokeAccum += dt;
      if (this.barrelSmokeAccum >= 0.09) {
        this.barrelSmokeAccum = 0;
        this.readActiveWeaponAnchors();
        fx.spawnSmoke(
          this.tmpMuzzlePos.x,
          this.tmpMuzzlePos.y,
          this.tmpMuzzlePos.z,
          (Math.random() - 0.5) * 0.28,
          0.55 + Math.random() * 0.25,
          (Math.random() - 0.5) * 0.28,
          0.14,
          0xb4bec4,
          0.72,
          0.8
        );
      }
    }

    // 8. Cold breath puffs
    this.breathTimer -= dt;
    if (this.breathTimer <= 0) {
      this.breathTimer = 2.4 + Math.random() * 1.4;
      const fxDir = Math.sin(this.torsoYaw);
      const fzDir = Math.cos(this.torsoYaw);
      fx.spawnSmoke(
        this.x + fxDir * 0.26,
        1.52 - this.crouchAmount * 0.34,
        this.z + fzDir * 0.26,
        fxDir * 0.5,
        0.38,
        fzDir * 0.5,
        0.16,
        0xcbe0ea,
        0.68,
        0.85
      );
    }
  }

  private readActiveWeaponAnchors(): void {
    const weaponMesh = this.weapon === 'rifle' ? this.rifleMesh : this.pistolMesh;
    const muzzleAnchor = this.weapon === 'rifle' ? this.rifleMuzzleAnchor : this.pistolMuzzleAnchor;
    const ejectAnchor = this.weapon === 'rifle' ? this.rifleEjectAnchor : this.pistolEjectAnchor;

    weaponMesh.updateWorldMatrix(true, true);

    muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
    muzzleAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.set(0, 0, 1).applyQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.y = 0;
    if (this.tmpBarrelFwd.lengthSq() > 1e-6) {
      this.tmpBarrelFwd.normalize();
    } else {
      this.tmpBarrelFwd.set(Math.sin(this.torsoYaw), 0, Math.cos(this.torsoYaw));
    }

    ejectAnchor.getWorldPosition(this.tmpEjectPos);
    ejectAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpEjectDir.set(-1, 0, 0).applyQuaternion(this.tmpQuat);
    this.tmpEjectDir.y = 0;
    if (this.tmpEjectDir.lengthSq() > 1e-6) {
      this.tmpEjectDir.normalize();
    } else {
      this.tmpEjectDir.set(-Math.cos(this.torsoYaw), 0, Math.sin(this.torsoYaw));
    }

    this.lastMuzzleWorld.x = this.tmpMuzzlePos.x;
    this.lastMuzzleWorld.y = this.tmpMuzzlePos.y;
    this.lastMuzzleWorld.z = this.tmpMuzzlePos.z;
    this.lastEjectWorld.x = this.tmpEjectPos.x;
    this.lastEjectWorld.y = this.tmpEjectPos.y;
    this.lastEjectWorld.z = this.tmpEjectPos.z;
  }

  private updateWeaponArmAndFlash(): void {
    this.rightArmGroup.rotation.x =
      this.reloadLower * 0.72 - this.recoilKickArm * (this.weapon === 'rifle' ? 0.22 : 0.32);
    this.leftArmGroup.rotation.x = this.reloadLower * 0.65;

    const showFlash = this.muzzleFlashTimer > 0;
    this.pistolFlashMesh.visible = showFlash && this.weapon === 'pistol';
    this.rifleFlashMesh.visible = showFlash && this.weapon === 'rifle';
    if (showFlash) {
      const flashMesh = this.weapon === 'rifle' ? this.rifleFlashMesh : this.pistolFlashMesh;
      const s = 0.75 + Math.random() * 0.55;
      flashMesh.scale.set(s, s, s * 1.4);
      flashMesh.rotation.z = Math.random() * Math.PI;
    }
  }

  private fireShot(
    spec: (typeof WEAPON_SPECS)['pistol'],
    settings: GameSettings,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    enemies: EnemyManager,
    fx: FxPoolManager,
    renderer: PixelRenderer
  ): void {
    this.ammo[this.weapon]--;
    this.fireCooldown = spec.fireInterval;
    this.muzzleFlashTimer = 0.055;
    this.barrelSmokeTimer = 1.45;
    this.recoilKickArm = 1.0;

    // Sync arm recoil & flash transforms, then compute world matrices directly from gun-hand anchors
    this.updateWeaponArmAndFlash();
    this.readActiveWeaponAnchors();

    const fireYaw = this.torsoYaw + (Math.random() - 0.5) * 2 * this.currentSpread;
    const dirX = Math.sin(fireYaw);
    const dirZ = Math.cos(fireYaw);

    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;
    const ex = this.tmpEjectPos.x;
    const ey = this.tmpEjectPos.y;
    const ez = this.tmpEjectPos.z;
    const ejectDirX = this.tmpEjectDir.x;
    const ejectDirZ = this.tmpEjectDir.z;
    const barrelFwdX = this.tmpBarrelFwd.x;
    const barrelFwdZ = this.tmpBarrelFwd.z;

    // Directional camera kickback directly opposite firing vector
    renderer.addDirectionalKick(-dirX, -dirZ, spec.kickStrength * settings.cameraKickback);

    // Pooled muzzle light + brass shell casing from ejectAnchor + muzzle smoke from muzzleAnchor
    fx.triggerPointLight(mx, my + 0.06, mz, 0xffd284, 5.4, 0.065);
    fx.spawnShellCasing(ex, ey, ez, ejectDirX, ejectDirZ, barrelFwdX, barrelFwdZ);
    fx.spawnSmoke(
      mx,
      my,
      mz,
      barrelFwdX * 1.4,
      0.35,
      barrelFwdZ * 1.4,
      0.18,
      0xbfc7cc,
      0.42,
      0.9
    );

    // Widen bloom spread slightly on shot
    this.bloomSpread = Math.min(spec.maxSpread, this.bloomSpread + spec.recoilBloom);

    // Alert nearby enemies on gunfire
    enemies.alertNearby(this.x, this.z, 24, this.x, this.z);

    // Height-aware raycasts:
    // 1) High cover (walls, tree trunks, car cabins, tall stacked crates)
    const highHit = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, spec.range, -1, true);
    const maxHighDist = highHit ? highHit.dist : spec.range;

    // 2) Low cover, ignoring all adjacent low cover when standing or peeking over own cover
    const ignoreSet =
      this.inAutoCover || this.crouchAmount < 0.5 ? this.ownLowCoverIds : null;
    const lowHit = spatialHash.raycast2D(
      this.x,
      this.z,
      dirX,
      dirZ,
      maxHighDist,
      -1,
      false,
      ignoreSet
    );

    // 3) Enemies: standing enemies behind low cover are exposed; crouched enemies behind low cover are shielded
    const enemyHit = enemies.raycastEnemiesHeightAware(
      this.x,
      this.z,
      dirX,
      dirZ,
      maxHighDist,
      lowHit
    );

    const resolvedEndDist = enemyHit
      ? enemyHit.dist
      : lowHit
        ? lowHit.dist
        : highHit
          ? highHit.dist
          : spec.range;
    enemies.notifyShotNearMiss(
      this.x,
      this.z,
      dirX,
      dirZ,
      resolvedEndDist,
      enemyHit ? enemyHit.enemy.id : -1,
      settings
    );

    if (enemyHit) {
      const dot = (enemyHit.hitX - mx) * dirX + (enemyHit.hitZ - mz) * dirZ;
      const sx = dot > 0.15 ? mx : this.x + dirX * 0.25;
      const sz = dot > 0.15 ? mz : this.z + dirZ * 0.25;
      fx.spawnTracer(sx, my, sz, enemyHit.hitX, enemyHit.hitY, enemyHit.hitZ);
      enemies.applyHit(
        enemyHit.enemy,
        enemyHit.hitX,
        enemyHit.hitY,
        enemyHit.hitZ,
        dirX,
        dirZ,
        spec.damage,
        spec.armorDamage,
        spec.knockback,
        settings,
        spatialHash,
        fx
      );
      return;
    }

    const worldHit = lowHit ?? highHit;
    if (worldHit) {
      const hy =
        worldHit.collider.heightType === 'low'
          ? Math.min(worldHit.collider.topY * 0.82, my)
          : my;
      const dot = (worldHit.x - mx) * dirX + (worldHit.z - mz) * dirZ;
      if (dot > 0.15) {
        fx.spawnTracer(mx, my, mz, worldHit.x, hy, worldHit.z);
      } else {
        fx.spawnTracer(this.x + dirX * 0.25, my, this.z + dirZ * 0.25, worldHit.x, hy, worldHit.z);
      }

      const kind = worldHit.collider.kind;
      if (kind === 'car') {
        const res = world.hitCar(worldHit.collider.refIndex, worldHit.x, worldHit.z, dirX, dirZ);
        fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 7, 0xffd27a, 1.15);
        if (res.brokeHeadlights) {
          fx.spawnShardBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 8, 0xe8f3f7, 0.8);
        }
      } else if (kind === 'tree') {
        world.hitTree(worldHit.collider.refIndex, dirX, dirZ);
        fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 5, 0x8f7252, 0.85);
        fx.spawnChipBurst(worldHit.x, hy + 2.4, worldHit.z, dirX * 0.4, dirZ * 0.4, 7, 0x4b5c3e, 0.9);
      } else if (kind === 'prop') {
        const propRes = world.hitProp(worldHit.collider.refIndex, spec.damage);
        if (propRes.kind === 'wood') {
          fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 6, 0x9e7c54, 0.9);
          fx.spawnSmoke(worldHit.x, hy, worldHit.z, -dirX * 0.6, 0.4, -dirZ * 0.6, 0.22, 0xc9b89e, 0.36, 0.95);
          if (propRes.destroyed) {
            fx.spawnShardBurst(worldHit.x, hy, worldHit.z, dirX, dirZ, 18, 0x9a7850, 1.2);
            fx.spawnSmoke(worldHit.x, hy, worldHit.z, 0, 0.7, 0, 0.65, 0xc4b59d, 0.65, 1.15);
          }
        } else if (propRes.kind === 'plastic') {
          fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 6, 0x7c97a8, 0.9);
          if (propRes.destroyed) {
            fx.spawnShardBurst(worldHit.x, hy, worldHit.z, dirX, dirZ, 16, 0x6f8b9c, 1.15);
            fx.spawnSmoke(worldHit.x, hy, worldHit.z, 0, 0.6, 0, 0.55, 0xc2ccd2, 0.55, 1.05);
          }
        } else if (propRes.kind === 'metal') {
          fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 7, 0xffd27a, 1.1);
        } else {
          // Clean concrete Jersey barrier: light-grey concrete dust puff + tiny pale debris chips (NO darkening)
          fx.spawnSmoke(worldHit.x, hy, worldHit.z, -dirX * 0.85, 0.48, -dirZ * 0.85, 0.30, 0xcfd4d8, 0.48, 1.1);
          fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 6, 0xd8dcdf, 0.78);
        }
      } else {
        // Concrete/stone walls & columns: light-grey concrete dust puff + tiny pale debris chips (NO darkening)
        fx.spawnSmoke(worldHit.x, hy, worldHit.z, -dirX * 0.85, 0.48, -dirZ * 0.85, 0.30, 0xcfd4d8, 0.48, 1.1);
        fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 6, 0xd8dcdf, 0.78);
      }
    } else {
      fx.spawnTracer(mx, my, mz, mx + dirX * spec.range, my, mz + dirZ * spec.range);
    }
  }

  private applyVisualPose(speed: number): void {
    this.root.position.set(this.x, 0, this.z);
    this.legsGroup.rotation.y = this.legYaw;
    this.torsoGroup.rotation.y = this.torsoYaw;

    const dashFrac = this.dashTimer > 0 ? this.dashTimer / this.dashDuration : 0;
    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    const stride = speed > 0.15 ? Math.sin(this.walkPhase) * 0.48 : 0;
    this.leftLeg.rotation.x = stride - effectiveCrouch * 0.42;
    this.rightLeg.rotation.x = -stride - effectiveCrouch * 0.42;

    // Grounded slight body lean during Dash (zero tumbling/somersault)
    const relDashAngle = wrapAngle(Math.atan2(this.dashDirX, this.dashDirZ) - this.torsoYaw);
    const dashLeanFwd = dashFrac > 0 ? Math.cos(relDashAngle) * 0.28 * dashFrac : 0;
    const dashLeanSide = dashFrac > 0 ? -Math.sin(relDashAngle) * 0.24 * dashFrac : 0;

    this.torsoGroup.position.y = 0.72 - effectiveCrouch * 0.3 - dashFrac * 0.08;
    this.torsoGroup.rotation.x = effectiveCrouch * 0.24 + this.reloadLower * 0.16 + dashLeanFwd;
    this.torsoGroup.rotation.z = dashLeanSide;

    this.updateWeaponArmAndFlash();
  }

  getBarrelPointAtDistance(dist: number): { x: number; y: number; z: number } {
    const spec = WEAPON_SPECS[this.weapon];
    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    const d = Math.max(3, Math.min(35, dist));
    return {
      x: this.x + Math.sin(this.torsoYaw) * d,
      y: spec.muzzleHeight - effectiveCrouch * 0.32,
      z: this.z + Math.cos(this.torsoYaw) * d
    };
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
