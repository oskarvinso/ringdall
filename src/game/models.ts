import * as THREE from 'three';
import type { WeaponId } from '../../shared/types';
import type { EnemyArchetype } from './campaign';

const darkSteel = () =>
  new THREE.MeshStandardMaterial({ color: 0x2a3340, metalness: 0.78, roughness: 0.34 });
const brushedTitanium = () =>
  new THREE.MeshStandardMaterial({ color: 0x7b8794, metalness: 0.85, roughness: 0.24 });
const mattePolymer = () =>
  new THREE.MeshStandardMaterial({ color: 0x1a2028, metalness: 0.12, roughness: 0.78 });
const visorGold = () =>
  new THREE.MeshPhysicalMaterial({
    color: 0xf5a623,
    metalness: 0.92,
    roughness: 0.12,
    clearcoat: 1.0,
    emissive: 0x4a2800,
    emissiveIntensity: 0.55,
  });

export function buildViewmodel(weapon: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const steel = darkSteel();
  const metal = brushedTitanium();
  const poly = mattePolymer();

  if (weapon === 'br') {
    // BR-55 Pulse Rifle: bullpup silhouette + carry handle + cyan ammo display
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.74), steel);
    body.position.set(0, -0.02, -0.18);
    g.add(body);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.42), metal);
    shroud.position.set(0, 0.03, -0.34);
    g.add(shroud);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.32, 10), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.62);
    g.add(barrel);

    // Carry handle bridge & sight rail
    const handleTop = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.42), poly);
    handleTop.position.set(0, 0.11, -0.2);
    g.add(handleTop);
    const strutF = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.05), poly);
    strutF.position.set(0, 0.07, -0.36);
    g.add(strutF);
    const strutB = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.06), poly);
    strutB.position.set(0, 0.07, -0.04);
    g.add(strutB);

    // Rear bullpup magazine + stock
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.12), poly);
    mag.position.set(0, -0.12, 0.08);
    mag.rotation.x = 0.22;
    g.add(mag);

    // Glowing ammo readout plate
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.032, 0.01),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    screen.position.set(0, 0.108, 0.015);
    g.add(screen);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, 0.02, -0.8);
    g.add(muzzle);
  } else if (weapon === 'magnum') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.095, 0.36), metal);
    slide.position.set(0, 0.02, -0.24);
    g.add(slide);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.31), steel);
    lower.position.set(0, -0.035, -0.21);
    g.add(lower);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.09), poly);
    grip.position.set(0, -0.11, -0.09);
    grip.rotation.x = -0.2;
    g.add(grip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.03, 0.06), poly);
    guard.position.set(0, 0.075, -0.18);
    g.add(guard);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 10), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.44);
    g.add(barrel);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    dot.position.set(0, 0.085, -0.35);
    g.add(dot);
    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, 0.02, -0.52);
    g.add(muzzle);
  } else if (weapon === 'plasma') {
    const covMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b42a8,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), covMat);
    body.position.set(0, -0.01, -0.18);
    g.add(body);
    const topProng = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.34), covMat);
    topProng.position.set(0, 0.065, -0.42);
    topProng.rotation.x = -0.14;
    g.add(topProng);
    const botProng = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.34), covMat);
    botProng.position.set(0, -0.075, -0.42);
    botProng.rotation.x = 0.14;
    g.add(botProng);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), glowMat);
    core.position.set(0, -0.005, -0.38);
    g.add(core);
    const ventL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.22), glowMat);
    ventL.position.set(-0.082, 0.01, -0.2);
    g.add(ventL);
    const ventR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.22), glowMat);
    ventR.position.set(0.082, 0.01, -0.2);
    g.add(ventR);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.005, -0.6);
    g.add(muzzle);
  } else if (weapon === 'rail') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.68), steel);
    body.position.set(0, -0.02, -0.22);
    g.add(body);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.92), metal);
    railTop.position.set(0, 0.045, -0.58);
    g.add(railTop);
    const railBot = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.92), metal);
    railBot.position.set(0, -0.015, -0.58);
    g.add(railBot);
    const coilGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.02, 0.78),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
    );
    coilGlow.position.set(0, 0.015, -0.58);
    g.add(coilGlow);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.34, 12), poly);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, -0.24);
    g.add(scope);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    lens.position.set(0, 0.11, -0.068);
    g.add(lens);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, 0.015, -1.06);
    g.add(muzzle);
  } else {
    // Plasma Blade (twin curved glowing edges)
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.11), metal);
    hilt.position.set(0.06, -0.06, -0.18);
    g.add(hilt);
    const bladeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.quadraticCurveTo(0.08, 0.35, 0.02, 0.72);
    bladeShape.quadraticCurveTo(-0.02, 0.36, -0.03, 0);
    bladeShape.closePath();
    const bladeGeo = new THREE.ShapeGeometry(bladeShape);

    const bL = new THREE.Mesh(bladeGeo, bladeMat);
    bL.rotation.x = -Math.PI * 0.42;
    bL.rotation.z = 0.08;
    bL.position.set(0.0, -0.04, -0.2);
    g.add(bL);

    const bR = new THREE.Mesh(bladeGeo, edgeMat);
    bR.rotation.x = -Math.PI * 0.42;
    bR.rotation.z = -0.12;
    bR.scale.x = -1;
    bR.position.set(0.12, -0.04, -0.2);
    g.add(bR);

    const glow = new THREE.PointLight(0x38bdf8, 1.5, 4);
    glow.position.set(0.06, 0.02, -0.45);
    g.add(glow);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.06, 0, -0.65);
    g.add(muzzle);
  }

  return g;
}

export interface CharacterModelRefs {
  group: THREE.Group;
  shieldShell: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  head: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
}

/** Composite Spartan-inspired soldier grounded at bottom-center (y = 0) */
export function buildSpartanModel(hexColor: string): CharacterModelRefs {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hexColor),
    metalness: 0.58,
    roughness: 0.32,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    metalness: 0.25,
    roughness: 0.82,
  });
  const vMat = visorGold();

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.26), bodyMat);
  leftLeg.position.set(-0.16, 0.41, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.26), bodyMat);
  rightLeg.position.set(0.16, 0.41, 0);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.32), underMat);
  pelvis.position.set(0, 0.86, 0);
  group.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.38), bodyMat);
  torso.position.set(0, 1.24, 0);
  torso.castShadow = true;
  group.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.14), bodyMat);
  chestPlate.position.set(0, 1.31, -0.22);
  group.add(chestPlate);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.2), underMat);
  pack.position.set(0, 1.28, 0.24);
  group.add(pack);

  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), bodyMat);
  pauldronL.scale.set(1, 0.88, 1.15);
  pauldronL.position.set(-0.42, 1.44, 0);
  group.add(pauldronL);

  const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), bodyMat);
  pauldronR.scale.set(1, 0.88, 1.15);
  pauldronR.position.set(0.42, 1.44, 0);
  group.add(pauldronR);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.18), underMat);
  armR.position.set(0.42, 1.18, -0.24);
  armR.rotation.x = Math.PI * 0.4;
  group.add(armR);

  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.68), darkSteel());
  rifle.position.set(0.32, 1.26, -0.52);
  group.add(rifle);

  // Head group (for headshot alignment)
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.38), bodyMat);
  helmet.castShadow = true;
  head.add(helmet);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.3), bodyMat);
  crest.position.set(0, 0.18, 0.02);
  head.add(crest);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.09), vMat);
  visor.position.set(0, 0.01, -0.18);
  head.add(visor);
  group.add(head);

  // Energy shield shimmer shell
  const shieldShell = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.62, 1.1, 6, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      wireframe: true,
      depthWrite: false,
    })
  );
  shieldShell.position.set(0, 1.05, 0);
  group.add(shieldShell);

  return { group, shieldShell, leftLeg, rightLeg, head, bodyMat };
}

/** Composite Covenant-inspired alien enemy archetypes grounded at y = 0 */
export function buildEnemyModel(type: EnemyArchetype): CharacterModelRefs {
  const group = new THREE.Group();
  const palette: Record<EnemyArchetype, { main: number; accent: number; visor: number; scale: number }> = {
    skirmisher: { main: 0xd97706, accent: 0x334155, visor: 0x38bdf8, scale: 0.78 },
    vanguard: { main: 0x0d9488, accent: 0x78350f, visor: 0xfef08a, scale: 0.96 },
    commander: { main: 0x6d28d9, accent: 0x1e1b4b, visor: 0x38bdf8, scale: 1.18 },
    sentinel: { main: 0x94a3b8, accent: 0x334155, visor: 0xf59e0b, scale: 0.85 },
    warden: { main: 0x1e1b2e, accent: 0xf59e0b, visor: 0xfb7185, scale: 1.55 },
  };
  const cfg = palette[type];
  const bodyMat = new THREE.MeshStandardMaterial({
    color: cfg.main,
    metalness: 0.68,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    metalness: 0.55,
    roughness: 0.45,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: cfg.visor });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.2), accentMat);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.2), accentMat);
  const head = new THREE.Group();

  if (type === 'sentinel') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), bodyMat);
    core.position.set(0, 0.65, 0);
    group.add(core);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.26), accentMat);
    wingL.position.set(-0.62, 0.65, 0);
    group.add(wingL);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.26), accentMat);
    wingR.position.set(0.62, 0.65, 0);
    group.add(wingR);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), glowMat);
    eye.position.set(0, 0.65, -0.36);
    head.add(eye);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 24), glowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.65, 0);
    group.add(ring);
    group.add(head);
    leftLeg.visible = false;
    rightLeg.visible = false;
    group.add(leftLeg, rightLeg);
  } else {
    leftLeg.position.set(-0.17, 0.35, 0);
    leftLeg.scale.set(1, 1.35, 1);
    rightLeg.position.set(0.17, 0.35, 0);
    rightLeg.scale.set(1, 1.35, 1);
    group.add(leftLeg, rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.42), bodyMat);
    torso.position.set(0, 1.05, 0);
    torso.castShadow = true;
    group.add(torso);

    const pack = new THREE.Mesh(
      type === 'skirmisher'
        ? new THREE.ConeGeometry(0.28, 0.56, 6)
        : new THREE.BoxGeometry(0.46, 0.52, 0.26),
      accentMat
    );
    pack.position.set(0, 1.12, 0.3);
    group.add(pack);

    // Vanguard forearm energy deflector
    if (type === 'vanguard') {
      const deflector = new THREE.Mesh(
        new THREE.CircleGeometry(0.42, 6),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
        })
      );
      deflector.position.set(-0.46, 1.1, -0.32);
      group.add(deflector);
    }

    // Commander / Warden shoulder blades
    if (type === 'commander' || type === 'warden') {
      const shL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.4), bodyMat);
      shL.position.set(-0.46, 1.32, 0);
      shL.rotation.z = 0.28;
      group.add(shL);
      const shR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.4), bodyMat);
      shR.position.set(0.46, 1.32, 0);
      shR.rotation.z = -0.28;
      group.add(shR);
    }

    if (type === 'warden') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), glowMat);
      halo.position.set(0, 2.08, 0.08);
      group.add(halo);
    }

    // Head
    head.position.set(0, 1.56, -0.05);
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.46), bodyMat);
    helm.castShadow = true;
    head.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.1), glowMat);
    visor.position.set(0, 0.02, -0.22);
    head.add(visor);
    group.add(head);

    // Weapon
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.56), accentMat);
    gun.position.set(0.38, 1.08, -0.44);
    group.add(gun);
    group.scale.setScalar(cfg.scale);
  }

  const shieldShell = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.58 * cfg.scale, 0.9 * cfg.scale, 6, 12),
    new THREE.MeshBasicMaterial({
      color: type === 'warden' ? 0xf59e0b : 0x38bdf8,
      transparent: true,
      opacity: 0,
      wireframe: true,
      depthWrite: false,
    })
  );
  shieldShell.position.set(0, 1.0 * cfg.scale, 0);
  group.add(shieldShell);

  return { group, shieldShell, leftLeg, rightLeg, head, bodyMat };
}

export function buildBeaconModel(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.35, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.32 })
  );
  base.position.y = 0.25;
  g.add(base);

  const spire = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.68, 0),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  spire.position.y = 1.95;
  spire.name = 'core';
  g.add(spire);

  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.055, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  ring1.position.y = 1.95;
  ring1.name = 'ring1';
  g.add(ring1);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(1.32, 0.04, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  ring2.position.y = 1.95;
  ring2.rotation.x = Math.PI / 2;
  ring2.name = 'ring2';
  g.add(ring2);

  return g;
}

export function buildJumpPadModel(radius: number): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.1, 0.16, 20),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 })
  );
  base.position.y = 0.08;
  g.add(base);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.72, 0.06, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  ring.name = 'ring';
  g.add(ring);

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, 2.2, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  disc.position.y = 1.2;
  disc.name = 'beam';
  g.add(disc);
  return g;
}
