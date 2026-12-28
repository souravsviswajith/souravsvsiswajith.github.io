import * as THREE from 'three';

export interface MaterialPalette {
  hullOlive: THREE.MeshStandardMaterial;
  hullSlate: THREE.MeshStandardMaterial;
  armorDark: THREE.MeshStandardMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glassVisor: THREE.MeshPhysicalMaterial;
  amberEmissive: THREE.MeshStandardMaterial;
  cyanActive: THREE.MeshStandardMaterial;
  beaconIdle: THREE.MeshStandardMaterial;
  alertRed: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
}

export function createContactShadowDisc(
  radius: number,
  mat: THREE.MeshBasicMaterial,
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 24);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.03;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * 1) Tactical Operator (Third-person character) — 9-part composite Group pivoted at bottom-center.
 * Varies roughness (matte fabric 0.82 vs armor 0.52 vs visor 0.14 vs brushed steel 0.28).
 */
export function buildOperatorModel(pal: MaterialPalette): {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  torso: THREE.Object3D;
} {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(0.75, pal.contactShadow));

  const torso = new THREE.Group();
  torso.position.y = 1.05;
  group.add(torso);

  // Legs (pivoted at hip)
  const legGeo = new THREE.BoxGeometry(0.19, 0.72, 0.21);
  const bootGeo = new THREE.BoxGeometry(0.21, 0.18, 0.31);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.15, 0.82, 0);
  const llMesh = new THREE.Mesh(legGeo, pal.hullSlate);
  llMesh.position.y = -0.36;
  llMesh.castShadow = true;
  const lbMesh = new THREE.Mesh(bootGeo, pal.rubber);
  lbMesh.position.set(0, -0.73, -0.04);
  leftLeg.add(llMesh, lbMesh);
  group.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.15, 0.82, 0);
  const rlMesh = new THREE.Mesh(legGeo, pal.hullSlate);
  rlMesh.position.y = -0.36;
  rlMesh.castShadow = true;
  const rbMesh = new THREE.Mesh(bootGeo, pal.rubber);
  rbMesh.position.set(0, -0.73, -0.04);
  rightLeg.add(rlMesh, rbMesh);
  group.add(rightLeg);

  // Torso jacket + tactical plate carrier
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.31), pal.hullOlive);
  bodyMesh.castShadow = true;
  torso.add(bodyMesh);

  const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.36), pal.armorDark);
  vestMesh.position.y = 0.04;
  vestMesh.castShadow = true;
  torso.add(vestMesh);

  // Backpack & comms antenna
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.19), pal.armorDark);
  pack.position.set(0, 0.04, 0.26);
  pack.castShadow = true;
  torso.add(pack);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.65, 6), pal.brushedSteel);
  antenna.position.set(0.14, 0.52, 0.31);
  torso.add(antenna);

  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), pal.amberEmissive);
  antennaTip.position.set(0.14, 0.85, 0.31);
  torso.add(antennaTip);

  // Arms
  const armGeo = new THREE.BoxGeometry(0.15, 0.52, 0.16);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 0.2, 0);
  const laMesh = new THREE.Mesh(armGeo, pal.hullOlive);
  laMesh.position.y = -0.2;
  laMesh.castShadow = true;
  leftArm.add(laMesh);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 0.2, 0);
  const raMesh = new THREE.Mesh(armGeo, pal.hullOlive);
  raMesh.position.y = -0.2;
  raMesh.castShadow = true;
  rightArm.add(raMesh);
  torso.add(rightArm);

  // Helmet + glossy tactical visor (facing -Z)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), pal.armorDark);
  head.position.set(0, 0.5, 0);
  head.scale.set(1, 0.96, 1.08);
  head.castShadow = true;
  torso.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.1, 0.12), pal.glassVisor);
  visor.position.set(0, 0.5, -0.15);
  torso.add(visor);

  const helmetLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.06), pal.amberEmissive);
  helmetLamp.position.set(0, 0.61, -0.17);
  torso.add(helmetLamp);

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso };
}

/**
 * 2) Armored Recon Vehicle (JLTV-inspired 4x4) — 11-part composite Group pivoted at bottom-center.
 */
export function buildReconVehicle(pal: MaterialPalette): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
} {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(3.2, pal.contactShadow));

  // Beveled main lower chassis via ExtrudeGeometry
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.3, 0.55);
  hullShape.lineTo(2.1, 0.55);
  hullShape.lineTo(2.35, 1.05);
  hullShape.lineTo(1.1, 1.32);
  hullShape.lineTo(-1.85, 1.32);
  hullShape.lineTo(-2.35, 0.95);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 2.0,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.center();
  hullGeo.rotateY(Math.PI / 2); // Align forward toward -Z
  const hullMesh = new THREE.Mesh(hullGeo, pal.hullOlive);
  hullMesh.position.y = 0.96;
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  // Armored cabin greenhouse
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.72, 2.25), pal.armorDark);
  cab.position.set(0, 1.66, 0.2);
  cab.castShadow = true;
  group.add(cab);

  // Slanted ballistic windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.44, 0.08), pal.glassVisor);
  windshield.position.set(0, 1.69, -0.94);
  windshield.rotation.x = 0.28;
  group.add(windshield);

  // Side windows
  const sideWinGeo = new THREE.BoxGeometry(0.06, 0.34, 1.6);
  const winL = new THREE.Mesh(sideWinGeo, pal.glassVisor);
  winL.position.set(-0.97, 1.72, 0.2);
  const winR = new THREE.Mesh(sideWinGeo, pal.glassVisor);
  winR.position.set(0.97, 1.72, 0.2);
  group.add(winL, winR);

  // Roof rack + Remote Sensor Turret
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.8), pal.brushedSteel);
  rack.position.set(0, 2.06, 0.25);
  group.add(rack);

  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 12), pal.armorDark);
  turretBase.position.set(0, 2.2, 0.15);
  group.add(turretBase);

  const sensorPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.56), pal.brushedSteel);
  sensorPod.position.set(0, 2.38, 0.08);
  group.add(sensorPod);

  const sensorLens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), pal.cyanActive);
  sensorLens.rotation.x = Math.PI / 2;
  sensorLens.position.set(0, 2.38, -0.22);
  group.add(sensorLens);

  // Heavy bumper & LED headlights
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.24), pal.brushedSteel);
  bumper.position.set(0, 0.72, -2.35);
  group.add(bumper);

  const headGeo = new THREE.BoxGeometry(0.28, 0.12, 0.06);
  const hlL = new THREE.Mesh(headGeo, pal.amberEmissive);
  hlL.position.set(-0.7, 1.02, -2.34);
  const hlR = new THREE.Mesh(headGeo, pal.amberEmissive);
  hlR.position.set(0.7, 1.02, -2.34);
  group.add(hlL, hlR);

  // Four rugged wheels (tire + alloy hub)
  const tireGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.38, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.42, 8);
  hubGeo.rotateZ(Math.PI / 2);

  const wheelPositions: [number, number, number][] = [
    [-1.12, 0.56, -1.42],
    [1.12, 0.56, -1.42],
    [-1.12, 0.56, 1.38],
    [1.12, 0.56, 1.38],
  ];
  const wheels: THREE.Object3D[] = [];
  for (const [wx, wy, wz] of wheelPositions) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, pal.rubber);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, pal.brushedSteel);
    wGroup.add(tire, hub);
    group.add(wGroup);
    wheels.push(wGroup);
  }

  return { group, wheels };
}

/**
 * 3) Radar Command Tower — Tall iconic spawn vista landmark (10+ parts).
 */
export function buildRadarTower(pal: MaterialPalette): {
  group: THREE.Group;
  dishPivot: THREE.Object3D;
} {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(6.8, pal.contactShadow));

  // Reinforced hexagonal concrete foundation
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.9, 2.2, 6), pal.concrete);
  base.position.y = 1.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Blast door recess
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.9, 0.5), pal.armorDark);
  door.position.set(0, 1.0, 4.1);
  group.add(door);

  // Upper trim ring
  const trimRing = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.35, 0.35, 6), pal.brushedSteel);
  trimRing.position.y = 2.25;
  group.add(trimRing);

  // Four angled steel lattice legs
  const legGeo = new THREE.BoxGeometry(0.42, 13.8, 0.42);
  const legAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  for (const ang of legAngles) {
    const leg = new THREE.Mesh(legGeo, pal.hullSlate);
    leg.position.set(Math.cos(ang) * 2.1, 8.8, Math.sin(ang) * 2.1);
    leg.rotation.z = Math.cos(ang) * 0.14;
    leg.rotation.x = -Math.sin(ang) * 0.14;
    leg.castShadow = true;
    group.add(leg);
  }

  // Horizontal cross braces
  for (const y of [5.5, 9.5, 13.2]) {
    const s = y < 6 ? 3.2 : y < 10 ? 2.4 : 1.7;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, 0.25, s * 1.4), pal.armorDark);
    deck.position.y = y;
    deck.castShadow = true;
    group.add(deck);
  }

  // Observation control cab
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 2.6, 8), pal.concrete);
  cab.position.y = 15.6;
  cab.castShadow = true;
  group.add(cab);

  const cabGlass = new THREE.Mesh(new THREE.CylinderGeometry(2.64, 2.48, 0.9, 8), pal.glassVisor);
  cabGlass.position.y = 15.8;
  group.add(cabGlass);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 0.35, 8), pal.armorDark);
  roof.position.y = 17.05;
  group.add(roof);

  // Rotating Radar Array Mast
  const dishPivot = new THREE.Group();
  dishPivot.position.set(0, 17.3, 0);
  group.add(dishPivot);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.2, 8), pal.brushedSteel);
  mast.position.y = 1.1;
  dishPivot.add(mast);

  // Parabolic radar reflector built via curved Lathe/Arc
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 0.32), pal.brushedSteel);
  radarBar.position.set(0, 2.25, 0);
  radarBar.castShadow = true;
  dishPivot.add(radarBar);

  const radarRibL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.6, 0.7), pal.amberEmissive);
  radarRibL.position.set(-3.3, 2.25, 0.1);
  const radarRibR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.6, 0.7), pal.amberEmissive);
  radarRibR.position.set(3.3, 2.25, 0.1);
  dishPivot.add(radarRibL, radarRibR);

  // Aircraft warning spire
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 2.6, 6), pal.brushedSteel);
  spire.position.set(0, 3.8, 0);
  dishPivot.add(spire);

  const warningLamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), pal.alertRed);
  warningLamp.position.set(0, 5.15, 0);
  dishPivot.add(warningLamp);

  return { group, dishPivot };
}

/**
 * 4) Forward Operating Bunker — 7-part hardened military shelter.
 */
export function buildFobBunker(pal: MaterialPalette): THREE.Group {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(5.6, pal.contactShadow));

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.1, 5.2), pal.concrete);
  mainBody.position.y = 1.55;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // Sloped armor parapet roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 5.8), pal.armorDark);
  roof.position.y = 3.25;
  roof.castShadow = true;
  group.add(roof);

  // Entrance frame + recessed steel door
  const porch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 1.1), pal.concrete);
  porch.position.set(2.1, 1.3, 2.8);
  porch.castShadow = true;
  group.add(porch);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.2), pal.brushedSteel);
  door.position.set(2.1, 1.05, 3.3);
  group.add(door);

  // Armored observation slit
  const slit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.14), pal.glassVisor);
  slit.position.set(-1.3, 2.15, 2.62);
  group.add(slit);

  // HVAC rooftop unit + exhaust stack
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 1.4), pal.brushedSteel);
  hvac.position.set(-1.9, 3.95, -0.6);
  group.add(hvac);

  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.12), pal.amberEmissive);
  beacon.position.set(2.1, 2.45, 3.4);
  group.add(beacon);

  return group;
}

/**
 * 5) Comms Outpost Hut — 5-part modular container relay station.
 */
export function buildCommsHut(pal: MaterialPalette): THREE.Group {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(3.8, pal.contactShadow));

  const container = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.6, 2.6), pal.hullOlive);
  container.position.y = 1.3;
  container.castShadow = true;
  container.receiveShadow = true;
  group.add(container);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.25, 2.8), pal.armorDark);
  frame.position.y = 2.65;
  group.add(frame);

  const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.1, 6), pal.brushedSteel);
  dishMast.position.set(-1.4, 4.1, 0);
  group.add(dishMast);

  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.42, 12), pal.brushedSteel);
  dish.position.set(-1.4, 5.5, -0.2);
  dish.rotation.x = Math.PI * 0.62;
  group.add(dish);

  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.1), pal.cyanActive);
  lamp.position.set(1.2, 2.2, 1.32);
  group.add(lamp);

  return group;
}

/**
 * 6) Interactive Recon Beacon Pylon — 7-part telemetry node with emissive state ring.
 */
export function buildBeaconPylon(pal: MaterialPalette): {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.add(createContactShadowDisc(1.8, pal.contactShadow));

  // Octagonal plinth
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.55, 8), pal.concrete);
  base.position.y = 0.275;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Three stabilizer struts
  const strutGeo = new THREE.BoxGeometry(0.22, 1.8, 0.34);
  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const strut = new THREE.Mesh(strutGeo, pal.armorDark);
    strut.position.set(Math.cos(ang) * 0.62, 1.2, Math.sin(ang) * 0.62);
    strut.rotation.y = -ang;
    strut.rotation.z = 0.22;
    strut.castShadow = true;
    group.add(strut);
  }

  // Central brushed mast
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 4.4, 10), pal.brushedSteel);
  column.position.y = 2.6;
  column.castShadow = true;
  group.add(column);

  // Rotating state halo ring
  const ringMat = pal.beaconIdle.clone();
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 10, 24), ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 3.2;
  group.add(ringMesh);

  // Emitter core
  const coreMat = pal.beaconIdle.clone();
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), coreMat);
  coreMesh.position.y = 5.1;
  group.add(coreMesh);

  // Vertical faint telemetry sky-beam (helps landmark navigation across terrain)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd99b43,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.45, 26, 8, 1, true), beamMat);
  beamMesh.position.y = 18;
  group.add(beamMesh);

  return { group, ringMesh, coreMesh, beamMesh };
}

/**
 * 7) Autonomous Recon Drone — 6-part quadrotor actor.
 */
export function buildPatrolDrone(pal: MaterialPalette, alertColor: number): {
  group: THREE.Group;
  rotors: THREE.Object3D[];
  eyeMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 1), pal.armorDark);
  body.scale.set(1.25, 0.52, 1.45);
  body.castShadow = true;
  group.add(body);

  const carapace = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.92), pal.brushedSteel);
  carapace.position.y = 0.22;
  group.add(carapace);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: alertColor,
    emissive: alertColor,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.4,
  });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), eyeMat);
  eye.position.set(0, -0.05, -0.72);
  group.add(eye);

  const rotors: THREE.Object3D[] = [];
  const armOffsets: [number, number][] = [
    [-0.78, -0.72],
    [0.78, -0.72],
    [-0.78, 0.72],
    [0.78, 0.72],
  ];
  const rotorGeo = new THREE.BoxGeometry(0.75, 0.03, 0.1);
  const shroudGeo = new THREE.TorusGeometry(0.42, 0.04, 6, 14);
  shroudGeo.rotateX(Math.PI / 2);

  for (const [ax, az] of armOffsets) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.9), pal.hullSlate);
    arm.position.set(ax * 0.55, 0.05, az * 0.55);
    arm.rotation.y = Math.atan2(ax, az);
    group.add(arm);

    const shroud = new THREE.Mesh(shroudGeo, pal.armorDark);
    shroud.position.set(ax, 0.1, az);
    group.add(shroud);

    const blade = new THREE.Mesh(rotorGeo, pal.brushedSteel);
    blade.position.set(ax, 0.14, az);
    group.add(blade);
    rotors.push(blade);
  }

  return { group, rotors, eyeMat };
}
