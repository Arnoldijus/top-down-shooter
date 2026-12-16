import * as THREE from 'three';
import { SurfaceType, WorldGrid } from './types';

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function toPixelTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltPatternCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const r = hash2D(x, y, 101);
      let lum = 68;
      if (r < 0.18) lum = 60;
      else if (r > 0.85) lum = 78;
      else if (r > 0.65) lum = 73;
      // Warm weathered dark-stone street tint
      ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum + 2})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Procedural weathered asphalt cracks
  ctx.fillStyle = 'rgb(28, 30, 34)';
  for (let i = 0; i < 16; i++) {
    const px = 4 + Math.floor(Math.sin(i * 0.45) * 3 + i * 0.6) % 28;
    const py = (3 + i) % 32;
    ctx.fillRect(px, py, 1, 1);
    if (i % 4 === 0) ctx.fillRect((px + 1) % 32, py, 1, 1);
  }
  ctx.fillStyle = 'rgb(30, 32, 35)';
  for (let i = 0; i < 12; i++) {
    const px = (18 + i) % 32;
    const py = (12 + Math.floor(Math.cos(i * 0.6) * 2 + i * 0.5)) % 32;
    ctx.fillRect(px, py, 1, 1);
  }
  return c;
}

function createTilePatternCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const row = y >> 3;
      const offsetX = (x + (row % 2) * 4) & 31;
      const joint = offsetX % 8 === 0 || y % 8 === 0;
      const r = hash2D(x, y, 202);
      if (joint) {
        const moss = r > 0.82;
        ctx.fillStyle = moss ? 'rgb(76, 82, 66)' : 'rgb(84, 80, 74)';
      } else {
        const slabShift = ((offsetX >> 3) * 3 + row * 5) % 4;
        let base = 108 + slabShift * 4;
        if (r < 0.18) base -= 7;
        else if (r > 0.86) base += 7;
        if ((offsetX % 8 === 1 || offsetX % 8 === 7) && (y % 8 === 1 || y % 8 === 7) && r < 0.32) {
          base -= 8;
        }
        // Warm Vilnius sandstone / cobblestone tone so characters & shadows pop
        ctx.fillStyle = `rgb(${base + 5}, ${base + 1}, ${base - 6})`;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

function createDirtPatternCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const r = hash2D(x, y, 303);
      const clod = hash2D(x >> 1, y >> 1, 309);
      let cr = 92;
      let cg = 80;
      let cb = 64;
      if (clod < 0.3) {
        cr -= 8;
        cg -= 7;
        cb -= 6;
      } else if (clod > 0.75) {
        cr += 9;
        cg += 7;
        cb += 4;
      }
      if (r < 0.14) {
        // Dark humus speck
        cr -= 11;
        cg -= 10;
        cb -= 9;
      } else if (r > 0.91) {
        // Mossy damp fleck
        cr -= 4;
        cg += 8;
        cb -= 4;
      } else if (r > 0.84) {
        // Tiny pebble
        cr += 16;
        cg += 14;
        cb += 12;
      }
      ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

function createWoodCrateTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const border = x === 0 || x === 15 || y === 0 || y === 15;
      const seam = y === 5 || y === 10;
      const r = hash2D(x, y, 404);
      let base = 136;
      if (border) base = 108;
      else if (seam) base = 86;
      else if (r < 0.25) base -= 12;
      else if (r > 0.8) base += 10;
      // Weathering darken toward bottom
      if (y > 12) base -= 10;
      ctx.fillStyle = `rgb(${base}, ${Math.round(base * 0.83)}, ${Math.round(base * 0.62)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Corner nails
  ctx.fillStyle = 'rgb(64, 62, 60)';
  ctx.fillRect(2, 2, 1, 1);
  ctx.fillRect(13, 2, 1, 1);
  ctx.fillRect(2, 13, 1, 1);
  ctx.fillRect(13, 13, 1, 1);
  return toPixelTexture(c);
}

function createMetalCaseTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const rib = y === 3 || y === 12 || x === 2 || x === 13;
      const r = hash2D(x, y, 505);
      let base = rib ? 92 : 122;
      if (r < 0.16) base -= 14;
      else if (r > 0.88) base += 12;
      // Subtle rust chip
      if (r > 0.94) {
        ctx.fillStyle = 'rgb(122, 82, 62)';
      } else {
        ctx.fillStyle = `rgb(${base}, ${base + 5}, ${base - 4})`;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Stencil latch bar
  ctx.fillStyle = 'rgb(168, 152, 92)';
  ctx.fillRect(5, 7, 6, 2);
  return toPixelTexture(c);
}

function createPlasticBinTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const lid = y <= 2;
      const rib = x === 3 || x === 7 || x === 12;
      const r = hash2D(x, y, 606);
      let lum = lid ? 148 : 126;
      if (rib && !lid) lum -= 16;
      if (r < 0.15) lum -= 8;
      ctx.fillStyle = `rgb(${lum}, ${lum + 3}, ${lum + 4})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toPixelTexture(c);
}

function createConcreteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const r = hash2D(x, y, 707);
      let base = 114;
      if (r < 0.22) base -= 14;
      else if (r > 0.84) base += 10;
      if (y > 11) base -= (y - 11) * 6; // Ground damp grime
      ctx.fillStyle = `rgb(${base - 2}, ${base}, ${base + 1})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Hairline crack
  ctx.fillStyle = 'rgb(64, 66, 68)';
  ctx.fillRect(6, 2, 1, 4);
  ctx.fillRect(7, 6, 1, 4);
  return toPixelTexture(c);
}

function createBarkTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ridge = x % 3 === 0 ? -16 : x % 3 === 1 ? 8 : 0;
      const r = hash2D(x, y, 808);
      let lum = 92 + ridge + (r < 0.2 ? -10 : r > 0.85 ? 10 : 0);
      if (r > 0.92) {
        // Pale lichen fleck
        ctx.fillStyle = 'rgb(112, 120, 102)';
      } else {
        ctx.fillStyle = `rgb(${lum + 6}, ${lum - 2}, ${lum - 10})`;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toPixelTexture(c);
}

function createFoliageTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const cluster = hash2D(x >> 1, y >> 1, 909);
      const r = hash2D(x, y, 911);
      let lum = 122;
      if (cluster < 0.35) lum -= 24;
      else if (cluster > 0.72) lum += 16;
      if (r < 0.2) lum -= 12;
      ctx.fillStyle = `rgb(${lum - 6}, ${lum + 6}, ${lum - 8})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toPixelTexture(c);
}

function createCarPaintTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const r = hash2D(x, y, 1010);
      let lum = 152;
      if (y === 0 || y === 15) lum -= 24;
      else if (y >= 12) lum -= 14; // Road grime along lower sill
      if (r < 0.14) lum -= 10;
      else if (r > 0.9) lum += 8;
      ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toPixelTexture(c);
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const img = ctx.createImageData(64, 64);
  const d = img.data;
  for (let y = 0; y < 64; y++) {
    const v = (y + 0.5) / 64; // 0..1 across width (0.5 is centerline)
    const edgeDist = Math.abs(v - 0.5) * 2; // 0 at center, 1 at side edges
    const sideFalloff = Math.pow(Math.max(0, 1 - edgeDist), 2.1);
    for (let x = 0; x < 64; x++) {
      const u = (x + 0.5) / 64; // 0 at lamp, 1 at far tip
      const lenFalloff = Math.pow(Math.max(0, 1 - u), 1.85);
      // Slight soft ramp right at u=0 so no hard edge at bumper
      const nearRamp = Math.min(1, u * 6.0);
      const alpha = Math.max(0, Math.min(1, sideFalloff * lenFalloff * nearRamp));
      const idx = (y * 64 + x) * 4;
      d[idx] = 248;
      d[idx + 1] = 236;
      d[idx + 2] = 192;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface MaterialTextureSet {
  woodCrate: THREE.CanvasTexture;
  metalCase: THREE.CanvasTexture;
  plasticBin: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  foliage: THREE.CanvasTexture;
  carPaint: THREE.CanvasTexture;
  headlightBeam: THREE.CanvasTexture;
  asphaltPattern: HTMLCanvasElement;
  tilePattern: HTMLCanvasElement;
  dirtPattern: HTMLCanvasElement;
}

let cachedSet: MaterialTextureSet | null = null;

export function getMaterialTextureSet(): MaterialTextureSet {
  if (cachedSet) return cachedSet;
  cachedSet = {
    woodCrate: createWoodCrateTexture(),
    metalCase: createMetalCaseTexture(),
    plasticBin: createPlasticBinTexture(),
    concrete: createConcreteTexture(),
    bark: createBarkTexture(),
    foliage: createFoliageTexture(),
    carPaint: createCarPaintTexture(),
    headlightBeam: createHeadlightBeamTexture(),
    asphaltPattern: createAsphaltPatternCanvas(),
    tilePattern: createTilePatternCanvas(),
    dirtPattern: createDirtPatternCanvas()
  };
  return cachedSet;
}

/**
 * Bakes the entire world grid into a crisp NearestFilter pixelated world ground texture
 * with faded road markings, parking lines, dirt tree-pit borders, and organic void transitions.
 */
export function bakeGroundTexture(grid: WorldGrid): THREE.CanvasTexture {
  const texSet = getMaterialTextureSet();
  const N = grid.gridSize;
  const pxPerCell = Math.max(6, Math.min(8, Math.floor(1024 / N)));
  const texSize = N * pxPerCell;
  const [canvas, ctx] = makeCanvas(texSize, texSize);

  const atmo = grid.atmosphere;
  const isHub = Boolean(grid.hubMeta);
  const isMono = atmo === 'monochrome';

  const asphaltData = texSet.asphaltPattern.getContext('2d')!.getImageData(0, 0, 32, 32).data;
  const tileData = texSet.tilePattern.getContext('2d')!.getImageData(0, 0, 32, 32).data;
  const dirtData = texSet.dirtPattern.getContext('2d')!.getImageData(0, 0, 32, 32).data;

  const img = ctx.createImageData(texSize, texSize);
  const out = img.data;

  for (let gz = 0; gz < N; gz++) {
    for (let gx = 0; gx < N; gx++) {
      const idx = gz * N + gx;
      const surf = grid.surfaces[idx] as SurfaceType;
      const up = gz > 0 ? (grid.surfaces[(gz - 1) * N + gx] as SurfaceType) : SurfaceType.VOID;
      const dn = gz < N - 1 ? (grid.surfaces[(gz + 1) * N + gx] as SurfaceType) : SurfaceType.VOID;
      const lf = gx > 0 ? (grid.surfaces[gz * N + (gx - 1)] as SurfaceType) : SurfaceType.VOID;
      const rt = gx < N - 1 ? (grid.surfaces[gz * N + (gx + 1)] as SurfaceType) : SurfaceType.VOID;

      const srcData =
        surf === SurfaceType.ASPHALT
          ? asphaltData
          : surf === SurfaceType.TILE
            ? tileData
            : dirtData;

      const cellNoise = hash2D(gx, gz, grid.seed);
      const regionNoise = hash2D(gx >> 1, gz >> 1, grid.seed + 41);
      const puddle =
        !isHub && atmo === 'night_rain'
          ? (surf === SurfaceType.ASPHALT || surf === SurfaceType.TILE) &&
            (cellNoise > 0.72 || regionNoise > 0.76)
            ? 0.76
            : 0.92
          : surf === SurfaceType.ASPHALT && cellNoise > 0.91
            ? 0.88
            : 1.0;
      // Subtle organic ground variation (worn sunlit dust patches vs damp stone)
      const organicPatch = 0.92 + regionNoise * 0.16;

      for (let py = 0; py < pxPerCell; py++) {
        const wy = gz * pxPerCell + py;
        const sy = (gz * 8 + Math.floor((py * 8) / pxPerCell)) & 31;
        for (let px = 0; px < pxPerCell; px++) {
          const wx = gx * pxPerCell + px;
          const sx = (gx * 8 + Math.floor((px * 8) / pxPerCell)) & 31;
          const outIdx = (wy * texSize + wx) * 4;

          if (surf === SurfaceType.VOID) {
            const vNoise = hash2D(wx, wy, 42);
            const v = vNoise > 0.7 ? 24 : 20;
            if (isMono) {
              out[outIdx] = v;
              out[outIdx + 1] = v;
              out[outIdx + 2] = v;
            } else {
              out[outIdx] = v;
              out[outIdx + 1] = v + 3;
              out[outIdx + 2] = v + 5;
            }
            out[outIdx + 3] = 255;
            continue;
          }

          const srcIdx = (sy * 32 + sx) * 4;
          let r = srcData[srcIdx] * puddle * organicPatch;
          let g = srcData[srcIdx + 1] * puddle * organicPatch;
          let b = srcData[srcIdx + 2] * puddle * organicPatch;

          // Curb / shoulder edge shading between different surface zones
          const nearTop = py === 0;
          const nearBot = py === pxPerCell - 1;
          const nearLeft = px === 0;
          const nearRight = px === pxPerCell - 1;

          if (surf === SurfaceType.TILE) {
            if ((nearTop && up !== SurfaceType.TILE) || (nearLeft && lf !== SurfaceType.TILE)) {
              r += 14;
              g += 14;
              b += 13;
            } else if ((nearBot && dn !== SurfaceType.TILE) || (nearRight && rt !== SurfaceType.TILE)) {
              r -= 18;
              g -= 18;
              b -= 17;
            }
          } else if (surf === SurfaceType.ASPHALT) {
            // Slight soil dust creep where dirt meets asphalt
            const edgeCreep =
              (py <= 1 && up === SurfaceType.DIRT) ||
              (py >= pxPerCell - 2 && dn === SurfaceType.DIRT) ||
              (px <= 1 && lf === SurfaceType.DIRT) ||
              (px >= pxPerCell - 2 && rt === SurfaceType.DIRT);
            if (edgeCreep && hash2D(wx, wy, 77) > 0.45) {
              r = 62;
              g = 56;
              b = 45;
            }
          }

          // Seasonal & Weather Ground Baking (zero per-frame overhead)
          if (!isHub) {
            if (atmo === 'autumn') {
              r *= 1.07;
              g *= 0.99;
              b *= 0.88;
              const leafCluster = hash2D(wx >> 1, wy >> 1, grid.seed + 19);
              const leafPix = hash2D(wx, wy, grid.seed + 37);
              if (
                (surf === SurfaceType.TILE || surf === SurfaceType.DIRT || (surf === SurfaceType.ASPHALT && cellNoise > 0.65)) &&
                leafCluster > 0.91 &&
                leafPix > 0.35
              ) {
                if (leafPix > 0.78) {
                  r = 178;
                  g = 96;
                  b = 42;
                } else if (leafPix > 0.54) {
                  r = 162;
                  g = 122;
                  b = 48;
                } else {
                  r = 132;
                  g = 62;
                  b = 36;
                }
              }
            } else if (atmo === 'night_rain') {
              r *= 0.84;
              g *= 0.91;
              b *= 1.04;
            } else if (atmo === 'snow') {
              r *= 1.06;
              g *= 1.11;
              b *= 1.18;
              const snowPatch =
                regionNoise * 0.58 + hash2D(wx >> 1, wy >> 1, grid.seed + 61) * 0.42;
              const snowThreshold =
                surf === SurfaceType.DIRT ? 0.46 : surf === SurfaceType.TILE ? 0.58 : 0.72;
              if (snowPatch > snowThreshold) {
                const drift = Math.min(1, (snowPatch - snowThreshold) / 0.28);
                const speck = hash2D(wx, wy, grid.seed + 71) > 0.65 ? 12 : 0;
                const sr = 186 + speck;
                const sg = 196 + speck;
                const sb = 208 + speck;
                r = r + (sr - r) * (0.48 + drift * 0.44);
                g = g + (sg - g) * (0.48 + drift * 0.44);
                b = b + (sb - b) * (0.48 + drift * 0.44);
              }
            } else if (atmo === 'heatwave') {
              r = (r - 52) * 1.14 + 78;
              g = (g - 52) * 1.1 + 68;
              b = (b - 52) * 1.02 + 50;
              if (surf === SurfaceType.TILE && hash2D(wx >> 1, wy >> 1, grid.seed + 83) > 0.86) {
                r += 10;
                g += 7;
                b -= 2;
              }
            } else if (atmo === 'heavy_fog') {
              const mid = 76;
              r = r * 0.74 + mid * 0.26;
              g = g * 0.74 + mid * 0.26;
              b = b * 0.76 + (mid + 3) * 0.24;
            }
          }

          // Boundary darkening near VOID edge
          if (
            (py <= 1 && up === SurfaceType.VOID) ||
            (py >= pxPerCell - 2 && dn === SurfaceType.VOID) ||
            (px <= 1 && lf === SurfaceType.VOID) ||
            (px >= pxPerCell - 2 && rt === SurfaceType.VOID)
          ) {
            r *= 0.65;
            g *= 0.68;
            b *= 0.72;
          }

          if (isMono) {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const c = Math.max(12, Math.min(238, (lum - 56) * 1.2 + 58));
            r = c;
            g = c;
            b = c;
          }

          out[outIdx] = Math.max(0, Math.min(255, r | 0));
          out[outIdx + 1] = Math.max(0, Math.min(255, g | 0));
          out[outIdx + 2] = Math.max(0, Math.min(255, b | 0));
          out[outIdx + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint weathered road markings (faded yellow dashes, white stop lines, crosswalks, parking stalls)
  const worldToPx = texSize / grid.worldSize;
  const toPxX = (wx: number) => (wx + grid.halfWorld) * worldToPx;
  const toPxZ = (wz: number) => (wz + grid.halfWorld) * worldToPx;

  for (const m of grid.roadMarkings) {
    ctx.save();
    ctx.translate(toPxX(m.x), toPxZ(m.z));
    ctx.rotate(-m.yaw);
    const pw = Math.max(1.5, m.len * worldToPx);
    const ph = Math.max(1.2, m.wid * worldToPx);
    if (m.kind === 'skid') {
      ctx.fillStyle = 'rgba(18, 20, 22, 0.68)';
      const trackGap = Math.max(2.5, ph * 2.6);
      const trackH = Math.max(1.2, ph * 0.72);
      ctx.fillRect(-pw * 0.5, -trackGap * 0.5 - trackH * 0.5, pw, trackH);
      ctx.fillRect(-pw * 0.5, trackGap * 0.5 - trackH * 0.5, pw, trackH);
    } else {
      if (isMono) {
        ctx.fillStyle = m.kind === 'dash' ? 'rgba(154, 154, 154, 0.56)' : 'rgba(190, 190, 190, 0.5)';
      } else if (m.kind === 'dash') {
        ctx.fillStyle = 'rgba(164, 138, 74, 0.56)';
      } else if (m.kind === 'stall') {
        ctx.fillStyle = 'rgba(176, 182, 178, 0.42)';
      } else {
        ctx.fillStyle = 'rgba(182, 186, 182, 0.52)';
      }
      ctx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
      // Pixel wear cutouts so markings look aged
      ctx.fillStyle = 'rgba(46, 50, 55, 0.45)';
      ctx.fillRect(-pw * 0.25, -ph * 0.5, Math.max(1, pw * 0.14), ph);
    }
    ctx.restore();
  }

  // Paint Roadwork Excavated Pit Decals (dark earth/gravel trench + hazard rim)
  for (const zone of grid.roadworkZones) {
    if (zone.pitW <= 0 || zone.pitD <= 0) continue;
    ctx.save();
    ctx.translate(toPxX(zone.x), toPxZ(zone.z));
    ctx.rotate(-zone.yaw);
    const pw = zone.pitW * worldToPx;
    const ph = zone.pitD * worldToPx;
    ctx.fillStyle = isMono ? '#545454' : '#4d4c46';
    ctx.fillRect(-pw * 0.5 - 2, -ph * 0.5 - 2, pw + 4, ph + 4);
    ctx.fillStyle = isMono ? '#1b1b1b' : '#26201a';
    ctx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
    ctx.fillStyle = isMono ? '#101010' : '#18130f';
    ctx.fillRect(-pw * 0.36, -ph * 0.34, pw * 0.72, ph * 0.68);
    ctx.fillStyle = isMono ? '#a4a4a4' : '#cca43a';
    const stripeCount = Math.max(4, Math.floor(pw / 3));
    const sw = pw / stripeCount;
    for (let s = 0; s < stripeCount; s += 2) {
      const sx = -pw * 0.5 + s * sw;
      ctx.fillRect(sx, -ph * 0.5 - 2, Math.max(1.2, sw), 2);
      ctx.fillRect(sx, ph * 0.5, Math.max(1.2, sw), 2);
    }
    ctx.restore();
  }

  // Paint concrete curb outlines around square dirt tree-pits
  for (const pit of grid.treePits) {
    const px = toPxX(pit.x);
    const pz = toPxZ(pit.z);
    const s = pit.halfSize * 2 * worldToPx;
    ctx.strokeStyle = isMono ? 'rgba(128, 128, 128, 0.86)' : 'rgba(118, 124, 124, 0.85)';
    ctx.lineWidth = Math.max(2, worldToPx * 0.28);
    ctx.strokeRect(px - s * 0.5, pz - s * 0.5, s, s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
