import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Deterministic PRNG for procedural textures. */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Tileable bump/roughness micro-grain texture for terrain & rock. */
export function createTerrainDetailTexture(maxAnisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [bumpCanvas, bCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const rng = seededRandom(10701);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.8 + rng() * 2.8;
    const v = Math.floor(85 + rng() * 90);
    bCtx.fillStyle = `rgba(${v},${v},${v},0.32)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    const rv = Math.floor(175 + rng() * 70);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(22, 22);
  roughnessMap.anisotropy = maxAnisotropy;

  return { bumpMap, roughnessMap };
}

/** Concrete pad texture with subtle panel joints and hazard stripes. */
export function createHelipadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  const rng = seededRandom(4242);

  ctx.fillStyle = '#2d3339';
  ctx.fillRect(0, 0, size, size);

  // Concrete aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = Math.floor(38 + rng() * 26);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.45)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion joints
  ctx.strokeStyle = 'rgba(12, 16, 20, 0.55)';
  ctx.lineWidth = 3;
  for (let p = 64; p < size; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Outer perimeter amber ring
  ctx.strokeStyle = '#d99b43';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.4, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed ring
  ctx.strokeStyle = 'rgba(230, 237, 243, 0.72)';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tactical "H"
  ctx.fillStyle = '#e6edf3';
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillRect(cx - 72, cy - 92, 28, 184);
  ctx.fillRect(cx + 44, cy - 92, 28, 184);
  ctx.fillRect(cx - 48, cy - 16, 96, 32);

  // Corner ticks
  ctx.fillStyle = '#d99b43';
  ctx.fillRect(28, 28, 42, 8);
  ctx.fillRect(28, 28, 8, 42);
  ctx.fillRect(size - 70, 28, 42, 8);
  ctx.fillRect(size - 36, 28, 8, 42);
  ctx.fillRect(28, size - 36, 42, 8);
  ctx.fillRect(28, size - 70, 8, 42);
  ctx.fillRect(size - 70, size - 36, 42, 8);
  ctx.fillRect(size - 36, size - 70, 8, 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Brushed concrete/steel paneling for FOB bunkers and command plaza. */
export function createIndustrialPanelTexture(maxAnisotropy: number, baseHex = '#3b424a'): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  const [bumpCanvas, bCtx] = createCanvas(size);
  const rng = seededRandom(8891);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const a = 0.08 + rng() * 0.1;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${a * 0.4})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 2 + rng() * 14, 1);
  }

  // Seams and rivets
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(2, 2, size - 4, size - 4);
  bCtx.beginPath();
  bCtx.moveTo(0, size / 2);
  bCtx.lineTo(size, size / 2);
  bCtx.stroke();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/** Soft radial contact shadow decal texture for grounded props, vehicles, and actors. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(6, 9, 12, 0.65)');
  grad.addColorStop(0.55, 'rgba(6, 9, 12, 0.28)');
  grad.addColorStop(1, 'rgba(6, 9, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tactical plaza ground pad texture with faint 65x65 alignment markings. */
export function createPlazaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  const rng = seededRandom(107);

  ctx.fillStyle = '#32383e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 5000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = Math.floor(42 + rng() * 24);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Bay lane markings
  ctx.strokeStyle = 'rgba(217, 155, 67, 0.65)';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, size - 48, size - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
