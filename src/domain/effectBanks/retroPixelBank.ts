import type { EffectDefinition } from '../effects'
import { clamp01, clampByte, hexToRgb, seededHash, type EffectParamMap } from './helpers'

export const RETRO_PIXEL_BANK_ID = 'retro-pixel' as const
export const RETRO_PIXEL_CATEGORY_ID = 'Piksel & Retro'

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

const BAYER_8X8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
]

const PALETTES: Array<Array<[number, number, number]>> = [
  // 0: Game Boy DMG
  [
    [15, 56, 15],
    [48, 98, 48],
    [139, 172, 15],
    [155, 188, 15],
  ],
  // 1: PICO-8 (16)
  [
    [0, 0, 0], [29, 43, 83], [126, 37, 83], [0, 135, 81],
    [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232],
    [255, 0, 77], [255, 163, 0], [255, 236, 39], [0, 228, 54],
    [41, 173, 255], [131, 118, 156], [255, 119, 168], [255, 204, 170],
  ],
  // 2: CGA (16)
  [
    [0, 0, 0], [0, 0, 170], [0, 170, 0], [0, 170, 170],
    [170, 0, 0], [170, 0, 170], [170, 85, 0], [170, 170, 170],
    [85, 85, 85], [85, 85, 255], [85, 255, 85], [85, 255, 255],
    [255, 85, 85], [255, 85, 255], [255, 255, 85], [255, 255, 255],
  ],
  // 3: Vaporwave
  [
    [22, 12, 44], [58, 22, 92], [132, 39, 148], [244, 71, 153],
    [255, 154, 162], [87, 232, 238], [164, 249, 239], [255, 245, 225],
  ],
  // 4: Gazete Monokrom
  [
    [24, 24, 24], [82, 82, 82], [156, 156, 156], [220, 220, 220], [248, 248, 246],
  ],
  // 5: Sepya Gravür
  [
    [34, 22, 14], [92, 64, 42], [164, 126, 88], [218, 192, 156], [248, 236, 214],
  ],
]

export const RETRO_PIXEL_EFFECTS: EffectDefinition[] = [
  {
    id: 'retro:bayer-dither',
    name: 'Bayer Dither (Düzenli Noktalama)',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'matrix', label: 'Matris', kind: 'choice', default: 1, options: ['2x2', '4x4', '8x8'] },
      { id: 'levels', label: 'Renk Seviyesi', kind: 'int', default: 4, min: 2, max: 16, step: 1 },
      { id: 'monochrome', label: 'Monokrom Baskı', kind: 'bool', default: false },
    ],
  },
  {
    id: 'retro:floyd-steinberg',
    name: 'Floyd-Steinberg Hata Yayılımı',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'levels', label: 'Kanal Seviyesi', kind: 'int', default: 3, min: 2, max: 12, step: 1 },
      { id: 'serpentine', label: 'Çift Yönlü Tarama', kind: 'bool', default: true },
      { id: 'monochrome', label: 'Siyah & Beyaz', kind: 'bool', default: false },
    ],
  },
  {
    id: 'retro:atkinson-dither',
    name: 'Atkinson 1-Bit Baskı',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'threshold', label: 'Orta Eşik', kind: 'int', default: 128, min: 40, max: 215, step: 1 },
      { id: 'darkColor', label: 'Mürekkep Rengi', kind: 'color', default: '#1e1e1e' },
      { id: 'lightColor', label: 'Kağıt Rengi', kind: 'color', default: '#f2f0ea' },
    ],
  },
  {
    id: 'retro:palette-map',
    name: 'Retro Palet Eşleme',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      {
        id: 'palette',
        label: 'Palet',
        kind: 'choice',
        default: 0,
        options: ['Game Boy', 'PICO-8', 'CGA', 'Vaporwave', 'Gazete Monokrom', 'Sepya Gravür'],
      },
      { id: 'dither', label: 'Bayer Dither', kind: 'int', default: 28, min: 0, max: 80, step: 2 },
    ],
  },
  {
    id: 'retro:crt-scanlines',
    name: 'CRT Tarama Çizgileri',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'spacing', label: 'Çizgi Aralığı (px)', kind: 'int', default: 3, min: 2, max: 12, step: 1 },
      { id: 'darkness', label: 'Çizgi Koyuluğu (%)', kind: 'int', default: 55, min: 0, max: 95, step: 1 },
      { id: 'phosphor', label: 'RGB Fosfor Izgarası (%)', kind: 'int', default: 30, min: 0, max: 80, step: 2 },
    ],
  },
  {
    id: 'retro:vhs-glitch',
    name: 'VHS Kaset Bozulması',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shift', label: 'Kroma Kayması (px)', kind: 'int', default: 6, min: 0, max: 28, step: 1 },
      { id: 'jitter', label: 'Yatay Titreme (%)', kind: 'int', default: 45, min: 0, max: 100, step: 1 },
      { id: 'seed', label: 'Kaset Tohumu', kind: 'int', default: 17, min: 1, max: 99, step: 1 },
    ],
  },
  {
    id: 'retro:film-grain',
    name: '35mm Film Greni',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amount', label: 'Gren Yoğunluğu (%)', kind: 'int', default: 28, min: 0, max: 100, step: 1 },
      { id: 'colorNoise', label: 'Renkli Gren', kind: 'bool', default: false },
      { id: 'grainSize', label: 'Gren Boyutu (px)', kind: 'int', default: 1, min: 1, max: 3, step: 1 },
    ],
  },
  {
    id: 'retro:diamond-mosaic',
    name: 'Elmas Mozaik',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'cellSize', label: 'Hücre Boyutu (px)', kind: 'int', default: 10, min: 4, max: 36, step: 1 },
      { id: 'grout', label: 'Derz Çizgisi (%)', kind: 'int', default: 25, min: 0, max: 80, step: 2 },
    ],
  },
  {
    id: 'retro:dot-matrix',
    name: 'LED / Nokta Matrisi',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'pitch', label: 'Nokta Aralığı (px)', kind: 'int', default: 8, min: 4, max: 24, step: 1 },
      { id: 'dotFill', label: 'Dolgu Oranı (%)', kind: 'int', default: 76, min: 30, max: 98, step: 2 },
    ],
  },
  {
    id: 'retro:cmyk-halftone',
    name: 'CMYK Tram Baskı',
    categoryId: RETRO_PIXEL_CATEGORY_ID,
    bankId: RETRO_PIXEL_BANK_ID,
    engine: 'local',
    params: [
      { id: 'cellSize', label: 'Tram Sıklığı (px)', kind: 'int', default: 6, min: 3, max: 18, step: 1 },
      { id: 'strength', label: 'Mürekkep Doygunluğu (%)', kind: 'int', default: 90, min: 20, max: 100, step: 2 },
    ],
  },
]

function bayerThreshold01(x: number, y: number, mode: number): number {
  if (mode === 0) {
    const idx = ((y & 1) << 1) | (x & 1)
    const m = [0, 2, 3, 1]
    return (m[idx] + 0.5) / 4 - 0.5
  }
  if (mode === 2) {
    const idx = ((y & 7) << 3) | (x & 7)
    return (BAYER_8X8[idx] + 0.5) / 64 - 0.5
  }
  const idx = ((y & 3) << 2) | (x & 3)
  return (BAYER_4X4[idx] + 0.5) / 16 - 0.5
}

export function runRetroPixelEffect(
  effectId: string,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: EffectParamMap,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length)

  switch (effectId) {
    case 'retro:bayer-dither': {
      const mode = Number(params.matrix ?? 1)
      const levels = Math.max(2, Math.min(16, Math.round(Number(params.levels ?? 4))))
      const mono = Boolean(params.monochrome ?? false)
      const step = 255 / (levels - 1)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const t = bayerThreshold01(x, y, mode) * step
          if (mono) {
            const lum = pixels[off] * 0.299 + pixels[off + 1] * 0.587 + pixels[off + 2] * 0.114
            const q = clampByte(Math.round((lum + t) / step) * step)
            out[off] = q
            out[off + 1] = q
            out[off + 2] = q
          } else {
            out[off] = clampByte(Math.round((pixels[off] + t) / step) * step)
            out[off + 1] = clampByte(Math.round((pixels[off + 1] + t) / step) * step)
            out[off + 2] = clampByte(Math.round((pixels[off + 2] + t) / step) * step)
          }
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:floyd-steinberg': {
      const levels = Math.max(2, Math.min(12, Math.round(Number(params.levels ?? 3))))
      const serp = Boolean(params.serpentine ?? true)
      const mono = Boolean(params.monochrome ?? false)
      const step = 255 / (levels - 1)
      const n = width * height
      const work = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const s = i * 4
        if (mono) {
          const lum = pixels[s] * 0.299 + pixels[s + 1] * 0.587 + pixels[s + 2] * 0.114
          work[i * 3] = lum
          work[i * 3 + 1] = lum
          work[i * 3 + 2] = lum
        } else {
          work[i * 3] = pixels[s]
          work[i * 3 + 1] = pixels[s + 1]
          work[i * 3 + 2] = pixels[s + 2]
        }
      }
      for (let y = 0; y < height; y++) {
        const rtl = serp && (y & 1) === 1
        const startX = rtl ? width - 1 : 0
        const endX = rtl ? -1 : width
        const dx = rtl ? -1 : 1
        for (let x = startX; x !== endX; x += dx) {
          const idx = y * width + x
          const off = idx * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const wOff = idx * 3
          for (let c = 0; c < 3; c++) {
            const oldVal = work[wOff + c]
            const newVal = clampByte(Math.round(oldVal / step) * step)
            out[off + c] = newVal
            const err = oldVal - newVal
            const nx = x + dx
            if (nx >= 0 && nx < width) {
              work[(y * width + nx) * 3 + c] += err * (7 / 16)
            }
            if (y + 1 < height) {
              const rowBelow = (y + 1) * width
              work[(rowBelow + x) * 3 + c] += err * (5 / 16)
              if (x - dx >= 0 && x - dx < width) {
                work[(rowBelow + (x - dx)) * 3 + c] += err * (3 / 16)
              }
              if (nx >= 0 && nx < width) {
                work[(rowBelow + nx) * 3 + c] += err * (1 / 16)
              }
            }
          }
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:atkinson-dither': {
      const thresh = Number(params.threshold ?? 128)
      const [dr, dg, db] = hexToRgb(String(params.darkColor ?? '#1e1e1e'))
      const [lr, lg, lb] = hexToRgb(String(params.lightColor ?? '#f2f0ea'))
      const n = width * height
      const lum = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const s = i * 4
        lum[i] = pixels[s] * 0.299 + pixels[s + 1] * 0.587 + pixels[s + 2] * 0.114
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x
          const off = idx * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const old = lum[idx]
          const white = old >= thresh
          const q = white ? 255 : 0
          out[off] = white ? lr : dr
          out[off + 1] = white ? lg : dg
          out[off + 2] = white ? lb : db
          out[off + 3] = a
          // Atkinson diffuses 6/8 of quantization error to 6 neighbors (each gets 1/8)
          const err = (old - q) / 8
          if (x + 1 < width) lum[idx + 1] += err
          if (x + 2 < width) lum[idx + 2] += err
          if (y + 1 < height) {
            const r1 = (y + 1) * width
            if (x > 0) lum[r1 + x - 1] += err
            lum[r1 + x] += err
            if (x + 1 < width) lum[r1 + x + 1] += err
          }
          if (y + 2 < height) {
            lum[(y + 2) * width + x] += err
          }
        }
      }
      return out
    }

    case 'retro:palette-map': {
      const idx = Math.max(0, Math.min(PALETTES.length - 1, Math.round(Number(params.palette ?? 0))))
      const pal = PALETTES[idx]
      const ditherAmp = Number(params.dither ?? 28)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const d = bayerThreshold01(x, y, 1) * ditherAmp
          const r = pixels[off] + d
          const g = pixels[off + 1] + d
          const b = pixels[off + 2] + d
          let best = pal[0]
          let bestDist = Infinity
          for (let p = 0; p < pal.length; p++) {
            const c = pal[p]
            const dist =
              (r - c[0]) * (r - c[0]) * 0.3 +
              (g - c[1]) * (g - c[1]) * 0.59 +
              (b - c[2]) * (b - c[2]) * 0.11
            if (dist < bestDist) {
              bestDist = dist
              best = c
            }
          }
          out[off] = best[0]
          out[off + 1] = best[1]
          out[off + 2] = best[2]
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:crt-scanlines': {
      const spacing = Math.max(2, Math.round(Number(params.spacing ?? 3)))
      const dark = clamp01(Number(params.darkness ?? 55) / 100)
      const phos = clamp01(Number(params.phosphor ?? 30) / 100)
      for (let y = 0; y < height; y++) {
        const isScan = y % spacing === 0
        const rowGain = isScan ? 1 - dark : 1.06
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const sub = x % 3
          const mr = 1 + (sub === 0 ? phos : -phos * 0.4)
          const mg = 1 + (sub === 1 ? phos : -phos * 0.4)
          const mb = 1 + (sub === 2 ? phos : -phos * 0.4)
          out[off] = clampByte(pixels[off] * rowGain * mr)
          out[off + 1] = clampByte(pixels[off + 1] * rowGain * mg)
          out[off + 2] = clampByte(pixels[off + 2] * rowGain * mb)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:vhs-glitch': {
      const shift = Math.round(Number(params.shift ?? 6))
      const jitter = clamp01(Number(params.jitter ?? 45) / 100)
      const seed = Math.round(Number(params.seed ?? 17))
      for (let y = 0; y < height; y++) {
        const bandNoise = seededHash(Math.floor(y / 6), seed, 99)
        const trigger = bandNoise > 0.82 ? (seededHash(y, seed, 7) - 0.5) * 2 * jitter * 22 : 0
        const lineJitter = Math.round((seededHash(y, seed, 3) - 0.5) * jitter * 4 + trigger)
        const row = y * width
        for (let x = 0; x < width; x++) {
          const off = (row + x) * 4
          const xr = Math.max(0, Math.min(width - 1, x + lineJitter - shift))
          const xg = Math.max(0, Math.min(width - 1, x + lineJitter))
          const xb = Math.max(0, Math.min(width - 1, x + lineJitter + shift))
          const a = pixels[(row + xg) * 4 + 3]
          if (a === 0) continue
          const snow = (y % 4 === 0 && bandNoise > 0.94) ? 28 * jitter : 0
          out[off] = clampByte(pixels[(row + xr) * 4] + snow)
          out[off + 1] = clampByte(pixels[(row + xg) * 4 + 1] + snow)
          out[off + 2] = clampByte(pixels[(row + xb) * 4 + 2] + snow)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:film-grain': {
      const amp = Number(params.amount ?? 28) * 1.15
      const colored = Boolean(params.colorNoise ?? false)
      const gSize = Math.max(1, Math.min(3, Math.round(Number(params.grainSize ?? 1))))
      for (let y = 0; y < height; y++) {
        const gy = Math.floor(y / gSize)
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const gx = Math.floor(x / gSize)
          if (colored) {
            const nr = (seededHash(gx, gy, 11) - 0.5) * amp
            const ng = (seededHash(gx, gy, 29) - 0.5) * amp
            const nb = (seededHash(gx, gy, 47) - 0.5) * amp
            out[off] = clampByte(pixels[off] + nr)
            out[off + 1] = clampByte(pixels[off + 1] + ng)
            out[off + 2] = clampByte(pixels[off + 2] + nb)
          } else {
            const n = (seededHash(gx, gy, 11) - 0.5) * amp
            out[off] = clampByte(pixels[off] + n)
            out[off + 1] = clampByte(pixels[off + 1] + n)
            out[off + 2] = clampByte(pixels[off + 2] + n)
          }
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:diamond-mosaic': {
      const cell = Math.max(4, Math.round(Number(params.cellSize ?? 10)))
      const groutAmt = clamp01(Number(params.grout ?? 25) / 100)
      const half = cell * 0.5
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          // Transform to rotated diamond lattice
          const u = (x + y) / cell
          const v = (x - y) / cell
          const iu = Math.floor(u)
          const iv = Math.floor(v)
          const fu = u - iu - 0.5
          const fv = v - iv - 0.5
          const cx = Math.max(0, Math.min(width - 1, Math.round(((iu + 0.5) + (iv + 0.5)) * half)))
          const cy = Math.max(0, Math.min(height - 1, Math.round(((iu + 0.5) - (iv + 0.5)) * half)))
          const coff = (cy * width + cx) * 4
          const edgeDist = Math.max(Math.abs(fu), Math.abs(fv))
          const lineShade = edgeDist > 0.43 ? 1 - groutAmt * 0.65 : 1
          out[off] = clampByte(pixels[coff] * lineShade)
          out[off + 1] = clampByte(pixels[coff + 1] * lineShade)
          out[off + 2] = clampByte(pixels[coff + 2] * lineShade)
          out[off + 3] = pixels[coff + 3] || a
        }
      }
      return out
    }

    case 'retro:dot-matrix': {
      const pitch = Math.max(4, Math.round(Number(params.pitch ?? 8)))
      const fill = clamp01(Number(params.dotFill ?? 76) / 100)
      const maxR = pitch * 0.5 * fill
      const half = pitch * 0.5
      for (let y = 0; y < height; y++) {
        const cy = Math.min(height - 1, Math.floor(y / pitch) * pitch + Math.floor(half))
        const dy = (y % pitch) + 0.5 - half
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const cx = Math.min(width - 1, Math.floor(x / pitch) * pitch + Math.floor(half))
          const dx = (x % pitch) + 0.5 - half
          const coff = (cy * width + cx) * 4
          const d = Math.sqrt(dx * dx + dy * dy)
          const edge = clamp01((maxR - d + 0.7) / 1.4)
          const bgFactor = 0.14
          const mult = bgFactor + (1 - bgFactor) * edge
          out[off] = clampByte(pixels[coff] * mult)
          out[off + 1] = clampByte(pixels[coff + 1] * mult)
          out[off + 2] = clampByte(pixels[coff + 2] * mult)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'retro:cmyk-halftone': {
      const cell = Math.max(3, Math.round(Number(params.cellSize ?? 6)))
      const strength = clamp01(Number(params.strength ?? 90) / 100)
      // Rotated halftone dot screen for Cyan (15°), Magenta (75°), Yellow (0°), Black (45°)
      const dotCoverage = (x: number, y: number, cosA: number, sinA: number, amt: number) => {
        const u = (x * cosA - y * sinA) / cell
        const v = (x * sinA + y * cosA) / cell
        const fx = u - Math.floor(u) - 0.5
        const fy = v - Math.floor(v) - 0.5
        const dist = Math.sqrt(fx * fx + fy * fy)
        const rad = Math.sqrt(clamp01(amt)) * 0.68
        return dist <= rad ? 1 : 0
      }
      const cCos = Math.cos((15 * Math.PI) / 180)
      const cSin = Math.sin((15 * Math.PI) / 180)
      const mCos = Math.cos((75 * Math.PI) / 180)
      const mSin = Math.sin((75 * Math.PI) / 180)
      const kCos = Math.cos((45 * Math.PI) / 180)
      const kSin = Math.sin((45 * Math.PI) / 180)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const r = pixels[off] / 255
          const g = pixels[off + 1] / 255
          const b = pixels[off + 2] / 255
          const kVal = 1 - Math.max(r, g, b)
          const denom = Math.max(0.001, 1 - kVal)
          const cVal = (1 - r - kVal) / denom
          const mVal = (1 - g - kVal) / denom
          const yVal = (1 - b - kVal) / denom

          const hc = dotCoverage(x, y, cCos, cSin, cVal * 0.85)
          const hm = dotCoverage(x, y, mCos, mSin, mVal * 0.85)
          const hy = dotCoverage(x, y, 1, 0, yVal * 0.85)
          const hk = dotCoverage(x, y, kCos, kSin, kVal * 0.85)

          const hr = clampByte((1 - hc * 0.9) * (1 - hk * 0.85) * 255)
          const hg = clampByte((1 - hm * 0.9) * (1 - hk * 0.85) * 255)
          const hb = clampByte((1 - hy * 0.9) * (1 - hk * 0.85) * 255)
          out[off] = clampByte(pixels[off] + (hr - pixels[off]) * strength)
          out[off + 1] = clampByte(pixels[off + 1] + (hg - pixels[off + 1]) * strength)
          out[off + 2] = clampByte(pixels[off + 2] + (hb - pixels[off + 2]) * strength)
          out[off + 3] = a
        }
      }
      return out
    }

    default:
      return new Uint8ClampedArray(pixels)
  }
}
