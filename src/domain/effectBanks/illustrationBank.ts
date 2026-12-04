import type { EffectDefinition } from '../effects'
import {
  clamp01,
  clampByte,
  computeAlphaDistanceField,
  hexToRgb,
  seededHash,
  separableGaussianBlur,
  type EffectParamMap,
} from './helpers'

export const ILLUSTRATION_BANK_ID = 'illustration' as const
export const ILLUSTRATION_CATEGORY_ID = 'İllüstrasyon & Çizgi'

export const ILLUSTRATION_EFFECTS: EffectDefinition[] = [
  {
    id: 'illus:outline',
    name: 'Kontur (Dış Çizgi)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'thickness', label: 'Kalınlık (px)', kind: 'int', default: 6, min: 1, max: 32, step: 1 },
      { id: 'color', label: 'Kontur Rengi', kind: 'color', default: '#232323' },
      { id: 'softness', label: 'Yumuşak Kenar', kind: 'int', default: 1, min: 0, max: 6, step: 1 },
    ],
  },
  {
    id: 'illus:drop-shadow',
    name: 'Alt Gölge (Drop Shadow)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'offsetX', label: 'X Kaydırma (px)', kind: 'int', default: 8, min: -48, max: 48, step: 1 },
      { id: 'offsetY', label: 'Y Kaydırma (px)', kind: 'int', default: 10, min: -48, max: 48, step: 1 },
      { id: 'blur', label: 'Bulanıklık (px)', kind: 'int', default: 8, min: 0, max: 32, step: 1 },
      { id: 'opacity', label: 'Opaklık (%)', kind: 'int', default: 55, min: 0, max: 100, step: 1 },
      { id: 'color', label: 'Gölge Rengi', kind: 'color', default: '#181818' },
    ],
  },
  {
    id: 'illus:inner-glow',
    name: 'İç Parıltı (Inner Glow)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'radius', label: 'Yayılım (px)', kind: 'int', default: 12, min: 2, max: 40, step: 1 },
      { id: 'strength', label: 'Yoğunluk (%)', kind: 'int', default: 75, min: 0, max: 100, step: 1 },
      { id: 'color', label: 'Parıltı Rengi', kind: 'color', default: '#ffffff' },
    ],
  },
  {
    id: 'illus:screentone',
    name: 'Manga Tarama (Screentone)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'cellSize', label: 'Nokta Aralığı (px)', kind: 'int', default: 7, min: 3, max: 20, step: 1 },
      { id: 'angle', label: 'Açı (°)', kind: 'int', default: 45, min: 0, max: 90, step: 5 },
      { id: 'shape', label: 'Desen', kind: 'choice', default: 0, options: ['Nokta', 'Çizgi', 'Elmas'] },
      { id: 'keepColor', label: 'Renkleri Koru', kind: 'bool', default: false },
    ],
  },
  {
    id: 'illus:crosshatch',
    name: 'Çapraz Tarama (Crosshatch)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'spacing', label: 'Çizgi Aralığı (px)', kind: 'int', default: 6, min: 3, max: 16, step: 1 },
      { id: 'contrast', label: 'Kontrast (%)', kind: 'int', default: 70, min: 10, max: 100, step: 5 },
      { id: 'keepColor', label: 'Renkli Tarama', kind: 'bool', default: false },
    ],
  },
  {
    id: 'illus:lineart-extract',
    name: 'Çizgi Çıkarma (Lineart)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'sensitivity', label: 'Hassasiyet', kind: 'int', default: 120, min: 30, max: 300, step: 5 },
      { id: 'threshold', label: 'Çizgi Eşiği', kind: 'int', default: 36, min: 5, max: 140, step: 1 },
      { id: 'transparentBg', label: 'Şeffaf Arka Plan', kind: 'bool', default: true },
    ],
  },
  {
    id: 'illus:white-to-alpha',
    name: 'Beyazı Şeffaflaştır (Kâğıt Temizleme)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'whiteCutoff', label: 'Beyaz Eşiği', kind: 'int', default: 235, min: 140, max: 254, step: 1 },
      { id: 'softness', label: 'Geçiş Yumuşaklığı', kind: 'int', default: 24, min: 1, max: 80, step: 1 },
      { id: 'decolorInk', label: 'Mürekkebi Koyulaştır', kind: 'bool', default: false },
    ],
  },
  {
    id: 'illus:kuwahara',
    name: 'Kuwahara Yağlı Boya',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'radius', label: 'Fırça Yarıçapı', kind: 'int', default: 3, min: 2, max: 5, step: 1 },
    ],
  },
  {
    id: 'illus:bilateral',
    name: 'Bilateral Yumuşatma (Kenar Korumalı)',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'radius', label: 'Yarıçap (px)', kind: 'int', default: 2, min: 1, max: 4, step: 1 },
      { id: 'rangeSigma', label: 'Renk Eşiği', kind: 'int', default: 34, min: 10, max: 100, step: 2 },
    ],
  },
  {
    id: 'illus:cel-shading',
    name: 'Cel / Çizgi Film Tonlama',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'bands', label: 'Ton Katmanı', kind: 'int', default: 4, min: 2, max: 10, step: 1 },
      { id: 'inkStrength', label: 'Kontur Çizgisi (%)', kind: 'int', default: 65, min: 0, max: 100, step: 5 },
    ],
  },
  {
    id: 'illus:paper-grain',
    name: 'Soğuk Baskı Kağıt Dokusu',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'depth', label: 'Doku Derinliği (%)', kind: 'int', default: 42, min: 0, max: 100, step: 2 },
      { id: 'scale', label: 'Kağıt Tanesi', kind: 'int', default: 2, min: 1, max: 6, step: 1 },
    ],
  },
  {
    id: 'illus:watercolor-edge',
    name: 'Suluboya Kenar Pigmenti',
    categoryId: ILLUSTRATION_CATEGORY_ID,
    bankId: ILLUSTRATION_BANK_ID,
    engine: 'local',
    params: [
      { id: 'bloom', label: 'Kenar Çerçevesi (%)', kind: 'int', default: 70, min: 0, max: 100, step: 5 },
      { id: 'radius', label: 'Yayılım (px)', kind: 'int', default: 4, min: 1, max: 10, step: 1 },
    ],
  },
]

export function runIllustrationEffect(
  effectId: string,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: EffectParamMap,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length)

  switch (effectId) {
    case 'illus:outline': {
      const thickness = Math.max(1, Number(params.thickness ?? 6))
      const [cr, cg, cb] = hexToRgb(String(params.color ?? '#232323'))
      const soft = Math.max(0.5, Number(params.softness ?? 1))
      const dist = computeAlphaDistanceField(pixels, width, height, 40, false)
      for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
        const srcA = pixels[i + 3] / 255
        const d = dist[p]
        let outlineA = 0
        if (d <= thickness + soft) {
          outlineA = d <= thickness ? 1 : clamp01(1 - (d - thickness) / soft)
        }
        // Source over outline color
        const invSrc = 1 - srcA
        const outA = srcA + outlineA * invSrc
        if (outA < 0.002) continue
        out[i] = clampByte((pixels[i] * srcA + cr * outlineA * invSrc) / outA)
        out[i + 1] = clampByte((pixels[i + 1] * srcA + cg * outlineA * invSrc) / outA)
        out[i + 2] = clampByte((pixels[i + 2] * srcA + cb * outlineA * invSrc) / outA)
        out[i + 3] = clampByte(outA * 255)
      }
      return out
    }

    case 'illus:drop-shadow': {
      const ox = Math.round(Number(params.offsetX ?? 8))
      const oy = Math.round(Number(params.offsetY ?? 10))
      const blur = Math.max(0, Math.round(Number(params.blur ?? 8)))
      const opacity = clamp01(Number(params.opacity ?? 55) / 100)
      const [cr, cg, cb] = hexToRgb(String(params.color ?? '#181818'))

      const maskRgba = new Uint8ClampedArray(pixels.length)
      for (let y = 0; y < height; y++) {
        const sy = y - oy
        if (sy < 0 || sy >= height) continue
        for (let x = 0; x < width; x++) {
          const sx = x - ox
          if (sx < 0 || sx >= width) continue
          const srcA = pixels[(sy * width + sx) * 4 + 3]
          if (srcA === 0) continue
          const dst = (y * width + x) * 4
          maskRgba[dst] = cr
          maskRgba[dst + 1] = cg
          maskRgba[dst + 2] = cb
          maskRgba[dst + 3] = clampByte(srcA * opacity)
        }
      }

      const blurredShadow =
        blur >= 1 ? separableGaussianBlur(maskRgba, width, height, blur) : maskRgba

      for (let i = 0; i < pixels.length; i += 4) {
        const srcA = pixels[i + 3] / 255
        const shA = blurredShadow[i + 3] / 255
        const invSrc = 1 - srcA
        const outA = srcA + shA * invSrc
        if (outA < 0.002) continue
        out[i] = clampByte((pixels[i] * srcA + cr * shA * invSrc) / outA)
        out[i + 1] = clampByte((pixels[i + 1] * srcA + cg * shA * invSrc) / outA)
        out[i + 2] = clampByte((pixels[i + 2] * srcA + cb * shA * invSrc) / outA)
        out[i + 3] = clampByte(outA * 255)
      }
      return out
    }

    case 'illus:inner-glow': {
      const radius = Math.max(1, Number(params.radius ?? 12))
      const strength = clamp01(Number(params.strength ?? 75) / 100)
      const [cr, cg, cb] = hexToRgb(String(params.color ?? '#ffffff'))
      const dist = computeAlphaDistanceField(pixels, width, height, 32, true)
      for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const d = dist[p]
        const w = d < radius ? (1 - d / radius) * strength : 0
        out[i] = clampByte(pixels[i] * (1 - w) + cr * w)
        out[i + 1] = clampByte(pixels[i + 1] * (1 - w) + cg * w)
        out[i + 2] = clampByte(pixels[i + 2] * (1 - w) + cb * w)
        out[i + 3] = a
      }
      return out
    }

    case 'illus:screentone': {
      const cell = Math.max(3, Number(params.cellSize ?? 7))
      const rad = (Number(params.angle ?? 45) * Math.PI) / 180
      const shape = Number(params.shape ?? 0)
      const keepColor = Boolean(params.keepColor ?? false)
      const cosA = Math.cos(rad)
      const sinA = Math.sin(rad)

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const lum = (pixels[off] * 0.299 + pixels[off + 1] * 0.587 + pixels[off + 2] * 0.114) / 255
          const darkness = 1 - lum
          const u = (x * cosA - y * sinA) / cell
          const v = (x * sinA + y * cosA) / cell
          const fx = u - Math.floor(u) - 0.5
          const fy = v - Math.floor(v) - 0.5
          let metric = 0
          if (shape === 1) {
            metric = Math.abs(fy) * 2
          } else if (shape === 2) {
            metric = Math.abs(fx) + Math.abs(fy)
          } else {
            metric = Math.sqrt(fx * fx + fy * fy) * 1.414
          }
          const ink = metric < Math.sqrt(darkness) ? 1 : 0
          if (keepColor) {
            const mult = ink ? 0.22 : 1
            out[off] = clampByte(pixels[off] * mult + (ink ? 0 : 255 * 0.12))
            out[off + 1] = clampByte(pixels[off + 1] * mult + (ink ? 0 : 255 * 0.12))
            out[off + 2] = clampByte(pixels[off + 2] * mult + (ink ? 0 : 255 * 0.12))
          } else {
            const val = ink ? 28 : 246
            out[off] = val
            out[off + 1] = val
            out[off + 2] = val
          }
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:crosshatch': {
      const sp = Math.max(3, Number(params.spacing ?? 6))
      const c = clamp01(Number(params.contrast ?? 70) / 100)
      const keepColor = Boolean(params.keepColor ?? false)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const lum = (pixels[off] * 0.299 + pixels[off + 1] * 0.587 + pixels[off + 2] * 0.114) / 255
          const l1 = Math.abs(((x + y) % sp) - sp * 0.5) < 0.9
          const l2 = Math.abs(((x - y + 4096 * sp) % sp) - sp * 0.5) < 0.9
          const l3 = Math.abs((y % sp) - sp * 0.5) < 0.8
          let ink = 0
          if (lum < 0.78 && l1) ink += 0.5
          if (lum < 0.52 && l2) ink += 0.45
          if (lum < 0.28 && l3) ink += 0.45
          ink = clamp01(ink * (0.6 + 0.6 * c))
          if (keepColor) {
            const shade = 1 - ink * 0.82
            out[off] = clampByte(pixels[off] * shade)
            out[off + 1] = clampByte(pixels[off + 1] * shade)
            out[off + 2] = clampByte(pixels[off + 2] * shade)
          } else {
            const val = clampByte(246 - ink * 214)
            out[off] = val
            out[off + 1] = val
            out[off + 2] = val
          }
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:lineart-extract': {
      const sens = Number(params.sensitivity ?? 120) / 100
      const thresh = Number(params.threshold ?? 36)
      const transBg = Boolean(params.transparentBg ?? true)
      const lum = (px: number, py: number) => {
        const cx = Math.max(0, Math.min(width - 1, px))
        const cy = Math.max(0, Math.min(height - 1, py))
        const o = (cy * width + cx) * 4
        return pixels[o] * 0.299 + pixels[o + 1] * 0.587 + pixels[o + 2] * 0.114
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const srcA = pixels[off + 3]
          if (srcA === 0) continue
          const gx =
            -lum(x - 1, y - 1) +
            lum(x + 1, y - 1) -
            2 * lum(x - 1, y) +
            2 * lum(x + 1, y) -
            lum(x - 1, y + 1) +
            lum(x + 1, y + 1)
          const gy =
            -lum(x - 1, y - 1) -
            2 * lum(x, y - 1) -
            lum(x + 1, y - 1) +
            lum(x - 1, y + 1) +
            2 * lum(x, y + 1) +
            lum(x + 1, y + 1)
          const mag = Math.sqrt(gx * gx + gy * gy) * 0.35 * sens
          const lineStrength = clamp01((mag - thresh) / 48)
          if (transBg) {
            out[off] = 28
            out[off + 1] = 28
            out[off + 2] = 28
            out[off + 3] = clampByte((srcA / 255) * lineStrength * 255)
          } else {
            const v = clampByte(255 - lineStrength * 228)
            out[off] = v
            out[off + 1] = v
            out[off + 2] = v
            out[off + 3] = srcA
          }
        }
      }
      return out
    }

    case 'illus:white-to-alpha': {
      const cutoff = Number(params.whiteCutoff ?? 235)
      const soft = Math.max(1, Number(params.softness ?? 24))
      const decolor = Boolean(params.decolorInk ?? false)
      for (let i = 0; i < pixels.length; i += 4) {
        const srcA = pixels[i + 3]
        if (srcA === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const minC = Math.min(r, g, b)
        const maxC = Math.max(r, g, b)
        const chroma = maxC - minC
        // Bright & low-chroma pixels fade smoothly to transparent
        const whiteness = minC - chroma * 0.5
        const t = clamp01((whiteness - (cutoff - soft)) / soft)
        const nextA = Math.round(srcA * (1 - t))
        if (nextA === 0) continue
        if (decolor) {
          const factor = clamp01(1 - t * 0.5)
          out[i] = clampByte(r * factor)
          out[i + 1] = clampByte(g * factor)
          out[i + 2] = clampByte(b * factor)
        } else {
          out[i] = r
          out[i + 1] = g
          out[i + 2] = b
        }
        out[i + 3] = nextA
      }
      return out
    }

    case 'illus:kuwahara': {
      const r = Math.max(2, Math.min(5, Math.round(Number(params.radius ?? 3))))
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue

          let bestVar = Infinity
          let bestR = pixels[off]
          let bestG = pixels[off + 1]
          let bestB = pixels[off + 2]

          // 4 quadrants: (-r..0, -r..0), (0..r, -r..0), (-r..0, 0..r), (0..r, 0..r)
          for (let q = 0; q < 4; q++) {
            const x0 = q & 1 ? 0 : -r
            const x1 = q & 1 ? r : 0
            const y0 = q & 2 ? 0 : -r
            const y1 = q & 2 ? r : 0
            let sr = 0
            let sg = 0
            let sb = 0
            let sl = 0
            let sl2 = 0
            let count = 0
            for (let ky = y0; ky <= y1; ky++) {
              const sy = Math.max(0, Math.min(height - 1, y + ky))
              const rowOff = sy * width
              for (let kx = x0; kx <= x1; kx++) {
                const sx = Math.max(0, Math.min(width - 1, x + kx))
                const o = (rowOff + sx) * 4
                const pr = pixels[o]
                const pg = pixels[o + 1]
                const pb = pixels[o + 2]
                const lum = pr * 0.299 + pg * 0.587 + pb * 0.114
                sr += pr
                sg += pg
                sb += pb
                sl += lum
                sl2 += lum * lum
                count++
              }
            }
            const meanL = sl / count
            const variance = sl2 / count - meanL * meanL
            if (variance < bestVar) {
              bestVar = variance
              bestR = sr / count
              bestG = sg / count
              bestB = sb / count
            }
          }

          out[off] = clampByte(bestR)
          out[off + 1] = clampByte(bestG)
          out[off + 2] = clampByte(bestB)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:bilateral': {
      const r = Math.max(1, Math.min(4, Math.round(Number(params.radius ?? 2))))
      const sigmaR = Math.max(6, Number(params.rangeSigma ?? 34))
      const invTwoSigmaR2 = 1 / (2 * sigmaR * sigmaR)
      const invTwoSigmaS2 = 1 / (2 * (r * 0.9) * (r * 0.9))

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const cr = pixels[off]
          const cg = pixels[off + 1]
          const cb = pixels[off + 2]

          let wr = 0
          let wg = 0
          let wb = 0
          let wSum = 0

          for (let ky = -r; ky <= r; ky++) {
            const sy = Math.max(0, Math.min(height - 1, y + ky))
            const rowOff = sy * width
            const ky2 = ky * ky
            for (let kx = -r; kx <= r; kx++) {
              const sx = Math.max(0, Math.min(width - 1, x + kx))
              const o = (rowOff + sx) * 4
              const nr = pixels[o]
              const ng = pixels[o + 1]
              const nb = pixels[o + 2]
              const dr = nr - cr
              const dg = ng - cg
              const db = nb - cb
              const rangeD2 = (dr * dr + dg * dg + db * db) / 3
              const spatialD2 = kx * kx + ky2
              const w = Math.exp(-spatialD2 * invTwoSigmaS2 - rangeD2 * invTwoSigmaR2)
              wr += nr * w
              wg += ng * w
              wb += nb * w
              wSum += w
            }
          }

          out[off] = clampByte(wr / wSum)
          out[off + 1] = clampByte(wg / wSum)
          out[off + 2] = clampByte(wb / wSum)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:cel-shading': {
      const bands = Math.max(2, Math.round(Number(params.bands ?? 4)))
      const ink = clamp01(Number(params.inkStrength ?? 65) / 100)
      const step = 255 / (bands - 1)
      const lumAt = (px: number, py: number) => {
        const cx = Math.max(0, Math.min(width - 1, px))
        const cy = Math.max(0, Math.min(height - 1, py))
        const o = (cy * width + cx) * 4
        return pixels[o] * 0.299 + pixels[o + 1] * 0.587 + pixels[o + 2] * 0.114
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const r = pixels[off]
          const g = pixels[off + 1]
          const b = pixels[off + 2]
          const l = r * 0.299 + g * 0.587 + b * 0.114
          const ql = Math.round(l / step) * step
          const ratio = l > 1 ? ql / l : 1

          const gx = lumAt(x + 1, y) - lumAt(x - 1, y)
          const gy = lumAt(x, y + 1) - lumAt(x, y - 1)
          const edge = clamp01((Math.sqrt(gx * gx + gy * gy) - 24) / 55) * ink

          out[off] = clampByte(r * ratio * (1 - edge))
          out[off + 1] = clampByte(g * ratio * (1 - edge))
          out[off + 2] = clampByte(b * ratio * (1 - edge))
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:paper-grain': {
      const depth = clamp01(Number(params.depth ?? 42) / 100)
      const scale = Math.max(1, Math.round(Number(params.scale ?? 2)))
      for (let y = 0; y < height; y++) {
        const sy = Math.floor(y / scale)
        const wave = Math.sin(y / (scale * 2.5)) * 0.25
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const sx = Math.floor(x / scale)
          const grain = (seededHash(sx, sy, 31) - 0.5) * 0.8 + (seededHash(x, y, 73) - 0.5) * 0.3 + wave * 0.15
          const mult = 1 + grain * depth * 0.42
          out[off] = clampByte(pixels[off] * mult)
          out[off + 1] = clampByte(pixels[off + 1] * mult)
          out[off + 2] = clampByte(pixels[off + 2] * mult)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'illus:watercolor-edge': {
      const bloom = clamp01(Number(params.bloom ?? 70) / 100)
      const r = Math.max(1, Math.min(10, Math.round(Number(params.radius ?? 4))))
      const blurred = separableGaussianBlur(pixels, width, height, r)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        // Pigment pooling concentrates color wherever gradient between sharp & blurred rises
        const dr = blurred[i] - pixels[i]
        const dg = blurred[i + 1] - pixels[i + 1]
        const db = blurred[i + 2] - pixels[i + 2]
        const edgePool = Math.min(1, (Math.abs(dr) + Math.abs(dg) + Math.abs(db)) / 120) * bloom
        const dark = 1 - edgePool * 0.35
        out[i] = clampByte((pixels[i] * 0.65 + blurred[i] * 0.35) * dark)
        out[i + 1] = clampByte((pixels[i + 1] * 0.65 + blurred[i + 1] * 0.35) * dark)
        out[i + 2] = clampByte((pixels[i + 2] * 0.65 + blurred[i + 2] * 0.35) * dark)
        out[i + 3] = a
      }
      return out
    }

    default:
      return new Uint8ClampedArray(pixels)
  }
}
