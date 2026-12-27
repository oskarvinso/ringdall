import * as THREE from 'three';
import type { MapTheme } from '../../shared/types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface SurfaceTextureSet {
  primaryMap: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  secondaryMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function buildMapTextures(theme: MapTheme, maxAniso: number): SurfaceTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  const finalize = (canvas: HTMLCanvasElement, isColor: boolean, repeat = 1): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // Floor texture
  const [fCanvas, fCtx] = makeCanvas(512, 512);
  if (theme.surfaceStyle === 'station') {
    fCtx.fillStyle = '#252f3d';
    fCtx.fillRect(0, 0, 512, 512);
    fCtx.strokeStyle = '#364659';
    fCtx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 128) {
      fCtx.beginPath(); fCtx.moveTo(i, 0); fCtx.lineTo(i, 512); fCtx.stroke();
      fCtx.beginPath(); fCtx.moveTo(0, i); fCtx.lineTo(512, i); fCtx.stroke();
    }
    fCtx.strokeStyle = '#18202b';
    fCtx.lineWidth = 2;
    for (let i = 64; i < 512; i += 128) {
      fCtx.beginPath(); fCtx.moveTo(i, 0); fCtx.lineTo(i, 512); fCtx.stroke();
    }
    // Brushed wear & rivets
    for (let i = 0; i < 900; i++) {
      fCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      fCtx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 20, 2);
    }
    fCtx.fillStyle = 'rgba(245,158,11,0.55)';
    fCtx.fillRect(0, 12, 512, 6);
    fCtx.fillRect(0, 494, 512, 6);
  } else if (theme.surfaceStyle === 'monolith') {
    fCtx.fillStyle = '#a89f8d';
    fCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      const offset = (y / 64) % 2 === 0 ? 0 : 64;
      for (let x = -64; x < 576; x += 128) {
        const shade = 148 + Math.floor(Math.random() * 26);
        fCtx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 22})`;
        fCtx.fillRect(x + offset + 3, y + 3, 122, 58);
      }
    }
    // Subtle moss & stone grain
    for (let i = 0; i < 1400; i++) {
      fCtx.fillStyle = i % 5 === 0 ? 'rgba(72,102,68,0.16)' : 'rgba(40,35,28,0.06)';
      fCtx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
    }
    // Ancient cyan seam line
    fCtx.fillStyle = 'rgba(56,189,248,0.35)';
    fCtx.fillRect(252, 0, 6, 512);
  } else {
    fCtx.fillStyle = '#241e33';
    fCtx.fillRect(0, 0, 512, 512);
    fCtx.strokeStyle = '#3d3156';
    fCtx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 64) {
      fCtx.beginPath(); fCtx.moveTo(i, 0); fCtx.lineTo(i, 512); fCtx.stroke();
      fCtx.beginPath(); fCtx.moveTo(0, i); fCtx.lineTo(512, i); fCtx.stroke();
    }
    // Gold & violet diamond inlays
    fCtx.strokeStyle = 'rgba(245,158,11,0.28)';
    fCtx.lineWidth = 2;
    for (let x = 64; x < 512; x += 128) {
      for (let y = 64; y < 512; y += 128) {
        fCtx.beginPath();
        fCtx.moveTo(x, y - 34);
        fCtx.lineTo(x + 34, y);
        fCtx.lineTo(x, y + 34);
        fCtx.lineTo(x - 34, y);
        fCtx.closePath();
        fCtx.stroke();
      }
    }
  }
  const floorMap = finalize(fCanvas, true, 12);

  // Primary panel wall/platform texture
  const [pCanvas, pCtx] = makeCanvas(256, 256);
  pCtx.fillStyle = theme.primaryColor;
  pCtx.fillRect(0, 0, 256, 256);
  pCtx.strokeStyle = 'rgba(0,0,0,0.28)';
  pCtx.lineWidth = 4;
  pCtx.strokeRect(4, 4, 248, 248);
  pCtx.strokeStyle = 'rgba(255,255,255,0.09)';
  pCtx.lineWidth = 2;
  pCtx.strokeRect(10, 10, 236, 236);
  pCtx.fillStyle = 'rgba(0,0,0,0.14)';
  pCtx.fillRect(16, 118, 224, 18);
  for (let i = 0; i < 450; i++) {
    pCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    pCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  if (theme.surfaceStyle === 'monolith') {
    pCtx.fillStyle = 'rgba(6,182,212,0.45)';
    pCtx.fillRect(122, 16, 10, 224);
  } else if (theme.surfaceStyle === 'citadel') {
    pCtx.fillStyle = 'rgba(245,158,11,0.38)';
    pCtx.fillRect(16, 125, 224, 4);
  }
  const primaryMap = finalize(pCanvas, true, 1);

  // Secondary pillar/wall texture
  const [sCanvas, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = theme.secondaryColor;
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    sCtx.fillStyle = y % 64 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.12)';
    sCtx.fillRect(0, y, 256, 3);
  }
  sCtx.strokeStyle = 'rgba(255,255,255,0.06)';
  sCtx.lineWidth = 3;
  sCtx.strokeRect(8, 8, 240, 240);
  const secondaryMap = finalize(sCanvas, true, 1);

  // Bump map
  const [bCanvas, bCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 6;
  bCtx.strokeRect(4, 4, 248, 248);
  bCtx.strokeStyle = '#b4b4b4';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(12, 12, 232, 232);
  for (let i = 0; i < 600; i++) {
    const g = 110 + Math.floor(Math.random() * 40);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(Math.random() * 256, Math.random() * 256, 4, 4);
  }
  const bumpMap = finalize(bCanvas, false, 1);

  // Equirectangular sky dome with colossal glowing Halo ring arc
  const [skyCanvas, skyCtx] = makeCanvas(1024, 512);
  const grad = skyCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, theme.skyTop);
  grad.addColorStop(0.5, theme.skyHorizon);
  grad.addColorStop(1.0, theme.skyBottom);
  skyCtx.fillStyle = grad;
  skyCtx.fillRect(0, 0, 1024, 512);

  // Stars
  const starCount = Math.floor(320 * theme.starDensity);
  for (let i = 0; i < starCount; i++) {
    const sx = Math.random() * 1024;
    const sy = Math.random() * 260;
    const r = 0.6 + Math.random() * 1.4;
    const alpha = 0.35 + Math.random() * 0.65;
    skyCtx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    skyCtx.beginPath();
    skyCtx.arc(sx, sy, r, 0, Math.PI * 2);
    skyCtx.fill();
  }

  // Sweeping atmospheric horizon cloud bands
  for (let i = 0; i < 16; i++) {
    const cy = 185 + Math.random() * 75;
    const cx = Math.random() * 1024;
    const rx = 80 + Math.random() * 160;
    const ry = 10 + Math.random() * 18;
    const cg = skyCtx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, theme.outdoor ? 'rgba(255,255,255,0.12)' : 'rgba(96,165,250,0.08)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    skyCtx.fillStyle = cg;
    skyCtx.beginPath();
    skyCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    skyCtx.fill();
  }

  // Iconic massive orbital ring arc sweeping across the sky dome
  skyCtx.save();
  skyCtx.translate(512, 260);
  skyCtx.rotate(-0.28);
  skyCtx.strokeStyle = theme.ringGlow;
  skyCtx.globalAlpha = 0.28;
  skyCtx.lineWidth = 34;
  skyCtx.beginPath();
  skyCtx.ellipse(0, 0, 390, 210, 0, Math.PI * 1.04, Math.PI * 1.96);
  skyCtx.stroke();
  skyCtx.globalAlpha = 0.9;
  skyCtx.strokeStyle = theme.ringColor;
  skyCtx.lineWidth = 11;
  skyCtx.beginPath();
  skyCtx.ellipse(0, 0, 390, 210, 0, Math.PI * 1.04, Math.PI * 1.96);
  skyCtx.stroke();
  skyCtx.strokeStyle = '#38bdf8';
  skyCtx.globalAlpha = 0.5;
  skyCtx.lineWidth = 2.5;
  skyCtx.beginPath();
  skyCtx.ellipse(0, 0, 386, 206, 0, Math.PI * 1.04, Math.PI * 1.96);
  skyCtx.stroke();
  skyCtx.restore();

  // Planet limb on Station 04 sky
  if (theme.surfaceStyle === 'station') {
    const pg = skyCtx.createRadialGradient(260, 250, 20, 280, 265, 165);
    pg.addColorStop(0, 'rgba(186,230,253,0.9)');
    pg.addColorStop(0.55, 'rgba(37,99,235,0.55)');
    pg.addColorStop(1, 'rgba(15,23,42,0)');
    skyCtx.fillStyle = pg;
    skyCtx.beginPath();
    skyCtx.arc(280, 265, 165, 0, Math.PI * 2);
    skyCtx.fill();
  }

  const skyMap = new THREE.CanvasTexture(skyCanvas);
  skyMap.colorSpace = THREE.SRGBColorSpace;
  skyMap.mapping = THREE.EquirectangularReflectionMapping;
  skyMap.needsUpdate = true;
  textures.push(skyMap);

  return {
    primaryMap,
    floorMap,
    secondaryMap,
    bumpMap,
    skyMap,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
