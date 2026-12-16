// TACTICAL OPERATOR MATERIALS (Exact match to turnaround model sheet)
    const pantsMat = addMat(new THREE.MeshLambertMaterial({ color: 0x24282c }));
    const bootMat = addMat(new THREE.MeshLambertMaterial({ color: 0x16181b }));
    const beltMat = addMat(new THREE.MeshLambertMaterial({ color: 0x1f2226 }));
    const beltBuckleMat = addMat(new THREE.MeshLambertMaterial({ color: 0xa89368 }));
    const pouchMat = addMat(new THREE.MeshLambertMaterial({ color: 0x3d443a }));
    const jacketMat = addMat(new THREE.MeshLambertMaterial({ color: 0x343a40 }));
    const armorOliveMat = addMat(new THREE.MeshLambertMaterial({ color: 0x53614d }));
    const shoulderMat = addMat(new THREE.MeshLambertMaterial({ color: 0x616d5a }));
    const kneePadMat = addMat(new THREE.MeshLambertMaterial({ color: 0x1c1e22 }));
    const collarMat = addMat(new THREE.MeshLambertMaterial({ color: 0x212529 }));
    const gloveMat = addMat(new THREE.MeshLambertMaterial({ color: 0x181a1d }));
    const packMat = addMat(new THREE.MeshLambertMaterial({ color: 0x785c3e }));
    const packStrapMat = addMat(new THREE.MeshLambertMaterial({ color: 0x4a3825 }));
    const skinMat = addMat(new THREE.MeshLambertMaterial({ color: 0xcda98f }));
    const strapMat = addMat(new THREE.MeshLambertMaterial({ color: 0x2e261e }));
    const gogglesMat = addMat(new THREE.MeshLambertMaterial({ color: 0x1a1c20 }));
    const nvgMountMat = addMat(new THREE.MeshLambertMaterial({ color: 0xb59965 }));
    const gunMat = addMat(new THREE.MeshLambertMaterial({ color: 0x212529 }));
    const gunMetalMat = addMat(new THREE.MeshLambertMaterial({ color: 0x343a40 }));
    const gunWoodMat = addMat(new THREE.MeshLambertMaterial({ color: 0x4f3928 }));

    // Pelvis & Heavy Articulated Legs (Hip -> Knee -> Boot)
    this.pelvisGroup.rotation.order = 'YXZ';
    this.pelvisGroup.position.set(0, 0.74, 0);
    this.root.add(this.pelvisGroup);

    const pelvisMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.42, 0.16, 0.28)), pantsMat);
    pelvisMesh.position.set(0, -0.02, 0);
    const beltMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.45, 0.075, 0.31)), beltMat);
    beltMesh.position.set(0, 0.055, 0);
    const buckleMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.09, 0.065, 0.04)), beltBuckleMat);
    buckleMesh.position.set(0, 0.055, 0.15);
    
    // Ammo & utility pouches on belt sides
    const leftPouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.09, 0.11, 0.07)), pouchMat);
    leftPouch.position.set(0.18, 0.01, 0.04);
    leftPouch.rotation.y = -0.15;
    const rightPouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.09, 0.11, 0.07)), pouchMat);
    rightPouch.position.set(-0.18, 0.01, 0.04);
    rightPouch.rotation.y = 0.15;
    
    this.pelvisGroup.add(pelvisMesh, beltMesh, buckleMesh, leftPouch, rightPouch);

    // Sturdy chunky legs with knee armor pads
    const thighGeo = addGeo(new THREE.CylinderGeometry(0.11, 0.095, 0.38, 8));
    const shinGeo = addGeo(new THREE.CylinderGeometry(0.088, 0.075, 0.35, 8));
    const bootGeo = addGeo(new THREE.BoxGeometry(0.165, 0.115, 0.265));
    const kneePadGeo = addGeo(new THREE.BoxGeometry(0.115, 0.105, 0.05));

    this.leftHipPivot.position.set(0.13, -0.04, 0);
    const leftThigh = new THREE.Mesh(thighGeo, pantsMat);
    leftThigh.position.set(0, -0.18, 0);
    this.leftKneePivot.position.set(0, -0.36, 0);
    const leftShin = new THREE.Mesh(shinGeo, pantsMat);
    leftShin.position.set(0, -0.16, 0);
    const leftKneePad = new THREE.Mesh(kneePadGeo, kneePadMat);
    leftKneePad.position.set(0, -0.01, 0.08);
    const leftBoot = new THREE.Mesh(bootGeo, bootMat);
    leftBoot.position.set(0, -0.31, 0.05);
    this.leftKneePivot.add(leftShin, leftKneePad, leftBoot);
    this.leftHipPivot.add(leftThigh, this.leftKneePivot);

    this.rightHipPivot.position.set(-0.13, -0.04, 0);
    const rightThigh = new THREE.Mesh(thighGeo, pantsMat);
    rightThigh.position.set(0, -0.18, 0);
    this.rightKneePivot.position.set(0, -0.36, 0);
    const rightShin = new THREE.Mesh(shinGeo, pantsMat);
    rightShin.position.set(0, -0.16, 0);
    const rightKneePad = new THREE.Mesh(kneePadGeo, kneePadMat);
    rightKneePad.position.set(0, -0.01, 0.08);
    const rightBoot = new THREE.Mesh(bootGeo, bootMat);
    rightBoot.position.set(0, -0.31, 0.05);
    this.rightKneePivot.add(rightShin, rightKneePad, rightBoot);
    this.rightHipPivot.add(rightThigh, this.rightKneePivot);

    this.pelvisGroup.add(this.leftHipPivot, this.rightHipPivot);

    // Substantial Tapered Torso with Plate Carrier & Backpack
    this.torsoGroup.rotation.order = 'YXZ';
    this.torsoGroup.position.set(0, 0.78, 0);
    this.root.add(this.torsoGroup);

    const waistMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.42, 0.22, 0.27)), jacketMat);
    waistMesh.position.set(0, 0.11, 0);
    this.torsoGroup.add(waistMesh);

    // Thick Tactical Plate Carrier (Armor Vest)
    this.chestMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.53, 0.38, 0.34)), armorOliveMat);
    this.chestMesh.position.set(0, 0.38, 0.01);
    
    // Front Mag Pouches on vest
    const magPouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.26, 0.14, 0.065)), pouchMat);
    magPouch.position.set(0, -0.06, 0.18);
    this.chestMesh.add(magPouch);
    this.torsoGroup.add(this.chestMesh);

    // Layered Shoulder Yoke & Pauldrons
    const shoulderYoke = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.61, 0.15, 0.35)), shoulderMat);
    shoulderYoke.position.set(0, 0.53, 0);
    
    // Left & Right shoulder armor flap details
    const leftPauldron = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.12, 0.11, 0.28)), armorOliveMat);
    leftPauldron.position.set(0.31, -0.01, 0);
    leftPauldron.rotation.z = -0.15;
    const rightPauldron = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.12, 0.11, 0.28)), armorOliveMat);
    rightPauldron.position.set(-0.31, -0.01, 0);
    rightPauldron.rotation.z = 0.15;
    shoulderYoke.add(leftPauldron, rightPauldron);
    this.torsoGroup.add(shoulderYoke);

    const collarMesh = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(0.13, 0.155, 0.1, 8)),
      collarMat
    );
    collarMesh.position.set(0, 0.60, 0);
    this.torsoGroup.add(collarMesh);

    // Chunky Tactical Backpack with Flap, Side Pouches & Straps
    const packMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.38, 0.44, 0.22)), packMat);
    packMesh.position.set(0, 0.35, -0.24);
    const packFlap = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.39, 0.15, 0.235)), packStrapMat);
    packFlap.position.set(0, 0.17, 0.01);
    const leftPackPouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.065, 0.26, 0.13)), packStrapMat);
    leftPackPouch.position.set(0.2, -0.04, 0);
    const rightPackPouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.065, 0.26, 0.13)), packStrapMat);
    rightPackPouch.position.set(-0.2, -0.04, 0);
    packMesh.add(packFlap, leftPackPouch, rightPackPouch);
    this.torsoGroup.add(packMesh);

    // Head, Ballistic Helmet with Rim, Chinstrap, Goggles & NVG Mount
    this.headGroup.position.set(0, 0.62, 0);
    const neckMesh = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8)),
      skinMat
    );
    neckMesh.position.set(0, 0.05, 0);
    
    const headGeo = addGeo(new THREE.SphereGeometry(0.155, 8, 6));
    headGeo.scale(0.95, 1.1, 1.0);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.set(0, 0.2, 0.01);

    // Flared low-poly ballistic helmet
    const helmetDome = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(0.165, 0.185, 0.16, 8)),
      armorOliveMat
    );
    helmetDome.position.set(0, 0.27, -0.01);
    const helmetRim = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.32, 0.065, 0.32)), armorOliveMat);
    helmetRim.position.set(0, 0.22, -0.02);
    
    // Goggles (wide tactical face mask/goggles)
    const gogglesMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.24, 0.075, 0.085)), gogglesMat);
    gogglesMesh.position.set(0, 0.21, 0.13);
    
    // Chinstrap details on sides
    const leftStrap = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.03, 0.14, 0.05)), strapMat);
    leftStrap.position.set(0.16, 0.14, 0.02);
    leftStrap.rotation.z = 0.18;
    const rightStrap = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.03, 0.14, 0.05)), strapMat);
    rightStrap.position.set(-0.16, 0.14, 0.02);
    rightStrap.rotation.z = -0.18;

    // NVG Mount on front
    const nvgMount = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.075, 0.06, 0.055)), nvgMountMat);
    nvgMount.position.set(0, 0.28, 0.15);

    this.headGroup.add(neckMesh, headMesh, helmetDome, helmetRim, gogglesMesh, leftStrap, rightStrap, nvgMount);
    this.torsoGroup.add(this.headGroup);

    // Heavy Articulated Arms (Upper Arm -> Forearm -> Glove)
    const upperArmGeo = addGeo(new THREE.CylinderGeometry(0.082, 0.07, 0.31, 8));
    const forearmGeo = addGeo(new THREE.CylinderGeometry(0.068, 0.058, 0.29, 8));
    const handGeo = addGeo(new THREE.BoxGeometry(0.1, 0.1, 0.105));
    const elbowPadGeo = addGeo(new THREE.BoxGeometry(0.085, 0.075, 0.04));

    this.leftShoulderPivot.rotation.order = 'YXZ';
    this.leftShoulderPivot.position.set(0.28, 0.51, 0.04);
    const leftUpperArm = new THREE.Mesh(upperArmGeo, jacketMat);
    leftUpperArm.position.set(0, -0.15, 0);
    this.leftElbowPivot.position.set(0, -0.29, 0);
    const leftForearm = new THREE.Mesh(forearmGeo, jacketMat);
    leftForearm.position.set(0, -0.14, 0);
    const leftElbowPad = new THREE.Mesh(elbowPadGeo, kneePadMat);
    leftElbowPad.position.set(0, -0.01, -0.06);
    const leftHand = new THREE.Mesh(handGeo, gloveMat);
    leftHand.position.set(0, -0.27, 0.01);
    this.leftElbowPivot.add(leftForearm, leftElbowPad, leftHand);
    this.leftShoulderPivot.add(leftUpperArm, this.leftElbowPivot);
    this.torsoGroup.add(this.leftShoulderPivot);

    this.rightShoulderPivot.position.set(-0.29, 0.51, 0.01);
    const rightUpperArm = new THREE.Mesh(upperArmGeo, jacketMat);
    rightUpperArm.position.set(0.03, -0.15, 0);
    rightUpperArm.rotation.z = 0.16;
    this.rightElbowPivot.position.set(0.07, -0.27, 0);
    const rightForearm = new THREE.Mesh(forearmGeo, jacketMat);
    rightForearm.position.set(0.025, -0.14, 0);
    rightForearm.rotation.z = 0.1;
    const rightElbowPad = new THREE.Mesh(elbowPadGeo, kneePadMat);
    rightElbowPad.position.set(0.02, -0.01, -0.06);
    const rightHand = new THREE.Mesh(handGeo, gloveMat);
    rightHand.position.set(0.045, -0.27, 0.02);
    this.rightElbowPivot.add(rightForearm, rightElbowPad, rightHand);
    this.rightShoulderPivot.add(rightUpperArm, this.rightElbowPivot);
    this.torsoGroup.add(this.rightShoulderPivot);