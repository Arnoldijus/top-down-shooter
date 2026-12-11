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
  private readonly muzzleFlashMesh: THREE.Mesh;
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
  private adjacentCoverId = -1;

  cryoCharges = 3;
  maxCryoCharges = 3;
  cryoRechargeTimer = 0;
  cryoThrowCooldown = 0;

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

    const pantsMat = addMat(new THREE.MeshLambertMaterial({ color: 0x353c45 }));
    const jacketMat = addMat(new THREE.MeshLambertMaterial({ color: 0x52604f }));
    const packMat = addMat(new THREE.MeshLambertMaterial({ color: 0x453e33 }));
    const skinMat = addMat(new THREE.MeshLambertMaterial({ color: 0xd0ad94 }));
    const hairMat = addMat(new THREE.MeshLambertMaterial({ color: 0x3a2d24 }));
    const gunMat = addMat(new THREE.MeshLambertMaterial({ color: 0x262a2e }));
    const flashMat = addMat(new THREE.MeshBasicMaterial({ color: 0xffe49e }));

    this.root.add(this.legsGroup);
    const legGeo = addGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    this.leftLeg = new THREE.Mesh(legGeo, pantsMat);
    this.leftLeg.position.set(-0.14, 0.36, 0);
    this.rightLeg = new THREE.Mesh(legGeo, pantsMat);
    this.rightLeg.position.set(0.14, 0.36, 0);
    this.legsGroup.add(this.leftLeg, this.rightLeg);

    this.torsoGroup.position.set(0, 0.72, 0);
    this.root.add(this.torsoGroup);

    const torsoMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.54, 0.68, 0.32)), jacketMat);
    torsoMesh.position.y = 0.34;
    this.torsoGroup.add(torsoMesh);

    // Tactical backpack
    const packMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.42, 0.5, 0.22)), packMat);
    packMesh.position.set(0, 0.36, -0.24);
    this.torsoGroup.add(packMesh);

    const headMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32)), skinMat);
    headMesh.position.y = 0.86;
    this.torsoGroup.add(headMesh);

    const hairMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.34, 0.14, 0.34)), hairMat);
    hairMesh.position.set(0, 0.99, -0.02);
    this.torsoGroup.add(hairMesh);

    const armGeo = addGeo(new THREE.BoxGeometry(0.17, 0.54, 0.17));
    this.leftArmGroup.position.set(-0.35, 0.56, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, jacketMat);
    leftArmMesh.position.set(0.08, -0.18, 0.16);
    leftArmMesh.rotation.set(-1.15, 0, 0.35);
    this.leftArmGroup.add(leftArmMesh);
    this.torsoGroup.add(this.leftArmGroup);

    this.rightArmGroup.position.set(0.34, 0.56, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, jacketMat);
    rightArmMesh.position.set(-0.04, -0.16, 0.18);
    rightArmMesh.rotation.x = -1.3;
    this.rightArmGroup.add(rightArmMesh);

    // Pistol & Rifle meshes
    this.pistolMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.08, 0.13, 0.34)), gunMat);
    this.pistolMesh.position.set(-0.1, -0.06, 0.42);

    this.rifleMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.1, 0.14, 0.78)), gunMat);
    this.rifleMesh.position.set(-0.1, -0.06, 0.52);
    this.rifleMesh.visible = false;

    this.muzzleFlashMesh = new THREE.Mesh(addGeo(new THREE.OctahedronGeometry(0.16, 0)), flashMat);
    this.muzzleFlashMesh.visible = false;

    this.rightArmGroup.add(this.pistolMesh, this.rifleMesh, this.muzzleFlashMesh);
    this.torsoGroup.add(this.rightArmGroup);

    this.root.position.set(this.x, 0, this.z);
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
    this.cryoCharges = this.maxCryoCharges;
    this.cryoRechargeTimer = 0;
    this.root.position.set(this.x, 0, this.z);
  }

  switchWeapon(next: WeaponId): void {
    if (this.weapon === next) return;
    this.weapon = next;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0.35;
    this.pistolMesh.visible = next === 'pistol';
    this.rifleMesh.visible = next === 'rifle';
    this.currentSpread = Math.max(this.currentSpread, WEAPON_SPECS[next].baseSpread * 1.8);
  }

  startReload(settings: GameSettings, fx: FxPoolManager): void {
    const maxMag = this.weapon === 'pistol' ? settings.pistolMagSize : settings.rifleMagSize;
    if (this.reloading || this.ammo[this.weapon] >= maxMag) return;
    this.reloading = true;
    this.reloadDuration = Math.max(0.4, settings.reloadTime);
    this.reloadTimer = this.reloadDuration;
    // Drop persistent empty magazine onto the ground
    const dropX = this.x + Math.sin(this.torsoYaw) * 0.32;
    const dropZ = this.z + Math.cos(this.torsoYaw) * 0.32;
    fx.spawnDroppedMagazine(
      dropX,
      1.05 - this.crouchAmount * 0.3,
      dropZ,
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
    this.adjacentCoverId = coverInfo ? coverInfo.collider.id : -1;

    const wantCrouch = this.manualCrouch || this.inAutoCover;
    const wantPeek = this.inAutoCover && input.firing && !this.reloading;
    this.crouchAmount += ((wantCrouch ? 1 : 0) - this.crouchAmount) * Math.min(1, dt * 11);
    this.peekAmount += ((wantPeek ? 1 : 0) - this.peekAmount) * Math.min(1, dt * 13);

    // 3. Movement with collision sliding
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

    const speed = Math.hypot(this.vx, this.vz);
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

    // Exponential settle (~0.35s to reach tight settle when holding steady)
    const settleTau = 0.115 / Math.max(0.35, settings.aimSettleSpeed);
    const settleAlpha = 1 - Math.exp(-dt / settleTau);
    this.currentSpread += (desiredSpread - this.currentSpread) * settleAlpha;

    // 6. Firing Logic
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.recoilKickArm *= Math.max(0, 1 - dt * 18);

    if (input.firing && !this.reloading && this.fireCooldown <= 0) {
      if (this.ammo[this.weapon] <= 0) {
        // Empty click automatically initiates tactical reload
        this.startReload(settings, fx);
      } else {
        this.fireShot(spec, settings, world, spatialHash, enemies, fx, renderer);
      }
    }

    // 7. Barrel smoke wisps after shots
    if (this.barrelSmokeTimer > 0) {
      this.barrelSmokeTimer = Math.max(0, this.barrelSmokeTimer - dt);
      this.barrelSmokeAccum += dt;
      if (this.barrelSmokeAccum >= 0.09) {
        this.barrelSmokeAccum = 0;
        const mPos = this.getMuzzleWorldPos(spec);
        fx.spawnSmoke(
          mPos.x,
          mPos.y,
          mPos.z,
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

    // 9. Apply articulated 3D pose
    this.applyVisualPose(speed);
  }

  private getMuzzleWorldPos(spec: (typeof WEAPON_SPECS)['pistol']) {
    const fwdX = Math.sin(this.torsoYaw);
    const fwdZ = Math.cos(this.torsoYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    return {
      x: this.x + fwdX * spec.muzzleOffsetForward + rightX * spec.muzzleOffsetRight,
      y: spec.muzzleHeight - effectiveCrouch * 0.32,
      z: this.z + fwdZ * spec.muzzleOffsetForward + rightZ * spec.muzzleOffsetRight
    };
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

    const fireYaw = this.torsoYaw + (Math.random() - 0.5) * 2 * this.currentSpread;
    const dirX = Math.sin(fireYaw);
    const dirZ = Math.cos(fireYaw);
    const rightX = -dirZ;
    const rightZ = dirX;

    const muzzle = this.getMuzzleWorldPos(spec);

    // Directional camera kickback directly opposite firing vector
    renderer.addDirectionalKick(-dirX, -dirZ, spec.kickStrength * settings.cameraKickback);

    // Pooled muzzle light + shell casing + muzzle smoke
    fx.triggerPointLight(muzzle.x, muzzle.y + 0.1, muzzle.z, 0xffd284, 5.4, 0.065);
    fx.spawnShellCasing(
      muzzle.x - dirX * 0.35,
      muzzle.y + 0.05,
      muzzle.z - dirZ * 0.35,
      rightX,
      rightZ,
      dirX,
      dirZ
    );
    fx.spawnSmoke(
      muzzle.x,
      muzzle.y,
      muzzle.z,
      dirX * 1.4,
      0.35,
      dirZ * 1.4,
      0.18,
      0xbfc7cc,
      0.42,
      0.9
    );

    // Widen bloom spread slightly on shot
    this.bloomSpread = Math.min(spec.maxSpread, this.bloomSpread + spec.recoilBloom);

    // Alert nearby enemies on gunfire
    enemies.alertNearby(this.x, this.z, 24);

    // Raycast against world geometry (ignore immediate adjacent low cover while peeking over it)
    const ignoreId = this.peekAmount > 0.25 ? this.adjacentCoverId : -1;
    const worldHit = spatialHash.raycast2D(
      this.x,
      this.z,
      dirX,
      dirZ,
      spec.range,
      ignoreId,
      false
    );
    const maxEnemyDist = worldHit ? worldHit.dist : spec.range;
    const enemyHit = enemies.raycastEnemies(this.x, this.z, dirX, dirZ, maxEnemyDist);

    if (enemyHit) {
      fx.spawnTracer(muzzle.x, muzzle.y, muzzle.z, enemyHit.hitX, enemyHit.hitY, enemyHit.hitZ);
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

    if (worldHit) {
      const hy = worldHit.collider.heightType === 'low' ? 0.78 : muzzle.y;
      fx.spawnTracer(muzzle.x, muzzle.y, muzzle.z, worldHit.x, hy, worldHit.z);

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
      } else {
        // Concrete/crates/barriers
        fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 6, 0xa8adaf, 0.9);
      }
    } else {
      fx.spawnTracer(
        muzzle.x,
        muzzle.y,
        muzzle.z,
        muzzle.x + dirX * spec.range,
        muzzle.y,
        muzzle.z + dirZ * spec.range
      );
    }
  }

  private applyVisualPose(speed: number): void {
    this.root.position.set(this.x, 0, this.z);
    this.legsGroup.rotation.y = this.legYaw;
    this.torsoGroup.rotation.y = this.torsoYaw;

    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    const stride = speed > 0.15 ? Math.sin(this.walkPhase) * 0.48 : 0;
    this.leftLeg.rotation.x = stride - effectiveCrouch * 0.42;
    this.rightLeg.rotation.x = -stride - effectiveCrouch * 0.42;

    this.torsoGroup.position.y = 0.72 - effectiveCrouch * 0.3;
    this.torsoGroup.rotation.x = effectiveCrouch * 0.24 + this.reloadLower * 0.16;

    // Right arm gun recoil + reload lowering
    this.rightArmGroup.rotation.x =
      this.reloadLower * 0.72 - this.recoilKickArm * (this.weapon === 'rifle' ? 0.22 : 0.32);
    this.leftArmGroup.rotation.x = this.reloadLower * 0.65;

    const flashPosZ = this.weapon === 'rifle' ? 0.94 : 0.62;
    this.muzzleFlashMesh.position.set(-0.1, -0.05, flashPosZ);
    this.muzzleFlashMesh.visible = this.muzzleFlashTimer > 0;
    if (this.muzzleFlashTimer > 0) {
      const s = 0.75 + Math.random() * 0.55;
      this.muzzleFlashMesh.scale.set(s, s, s * 1.4);
      this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
    }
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
