import type { EffectDefinition } from '../effects'
import {
  clamp01,
  clampByte,
  getPointParam,
  sampleBilinear,
  seededHash,
  type EffectParamMap,
} from './helpers'

export const OPTICAL_WARP_BANK_ID = 'optical-warp' as const
export const OPTICAL_WARP_CATEGORY_ID = 'Optik & Bozulma'

export const OPTICAL_WARP_EFFECTS: EffectDefinition[] = [
  {
    id: 'warp:swirl',
    name: 'Girdap (Swirl)',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'angle', label: 'Dönüş Açısı (°)', kind: 'int', default: 160, min: -720, max: 720, step: 10 },
      { id: 'radius', label: 'Etki Yarıçapı (%)', kind: 'int', default: 55, min: 10, max: 100, step: 1 },
      { id: 'center', label: 'Merkez Noktası', kind: 'point', defaultX: 50, defaultY: 50 },
    ],
  },
  {
    id: 'warp:bulge-pinch',
    name: 'Şişkinlik / Sıkıştırma',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'strength', label: 'Kuvvet (-Sıkıştır / +Şişir)', kind: 'int', default: 55, min: -100, max: 100, step: 2 },
      { id: 'radius', label: 'Etki Yarıçapı (%)', kind: 'int', default: 55, min: 15, max: 100, step: 1 },
      { id: 'center', label: 'Merkez Noktası', kind: 'point', defaultX: 50, defaultY: 50 },
    ],
  },
  {
    id: 'warp:lens-distortion',
    name: 'Balıkgözü / Lens Bozulması',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'k', label: 'Lens Eğriliği', kind: 'int', default: 45, min: -100, max: 100, step: 2 },
      { id: 'zoom', label: 'Çerçeve Ölçeği (%)', kind: 'int', default: 100, min: 60, max: 160, step: 2 },
    ],
  },
  {
    id: 'warp:wave',
    name: 'Sinüs Dalgalanma',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'ampX', label: 'Yatay Genlik (px)', kind: 'int', default: 10, min: 0, max: 48, step: 1 },
      { id: 'ampY', label: 'Dikey Genlik (px)', kind: 'int', default: 8, min: 0, max: 48, step: 1 },
      { id: 'freq', label: 'Dalga Sıklığı', kind: 'float', default: 3.5, min: 0.5, max: 16, step: 0.5 },
    ],
  },
  {
    id: 'warp:ripple',
    name: 'Su Dalgası (Ripple)',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amplitude', label: 'Dalga Yüksekliği (px)', kind: 'int', default: 12, min: 0, max: 40, step: 1 },
      { id: 'wavelength', label: 'Dalga Boyu (px)', kind: 'int', default: 24, min: 6, max: 80, step: 1 },
      { id: 'center', label: 'Odak Noktası', kind: 'point', defaultX: 50, defaultY: 50 },
    ],
  },
  {
    id: 'warp:motion-blur',
    name: 'Hareket Bulanıklığı',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'distance', label: 'Mesafe (px)', kind: 'int', default: 16, min: 1, max: 48, step: 1 },
      { id: 'angle', label: 'Yön Açısı (°)', kind: 'int', default: 0, min: -180, max: 180, step: 5 },
    ],
  },
  {
    id: 'warp:zoom-blur',
    name: 'Radyal Yakınlaşma Bulanıklığı',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'strength', label: 'Hız Gücü (%)', kind: 'int', default: 35, min: 0, max: 100, step: 2 },
      { id: 'center', label: 'Odak Noktası', kind: 'point', defaultX: 50, defaultY: 50 },
    ],
  },
  {
    id: 'warp:tilt-shift',
    name: 'Tilt-Shift Minyatür Odak',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'focusY', label: 'Net Bant Konumu (%)', kind: 'int', default: 50, min: 10, max: 90, step: 1 },
      { id: 'bandWidth', label: 'Net Bant Genişliği (%)', kind: 'int', default: 26, min: 8, max: 70, step: 1 },
      { id: 'blur', label: 'Dış Bulanıklık (px)', kind: 'int', default: 8, min: 1, max: 20, step: 1 },
    ],
  },
  {
    id: 'warp:kaleidoscope',
    name: 'Kaleydoskop',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'segments', label: 'Ayna Dilimi', kind: 'int', default: 8, min: 3, max: 24, step: 1 },
      { id: 'rotation', label: 'Döndürme (°)', kind: 'int', default: 0, min: -180, max: 180, step: 5 },
      { id: 'center', label: 'Merkez Noktası', kind: 'point', defaultX: 50, defaultY: 50 },
    ],
  },
  {
    id: 'warp:mirror',
    name: 'Ayna Yansıma',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      {
        id: 'mode',
        label: 'Yansıma Eksenleri',
        kind: 'choice',
        default: 0,
        options: ['Yatay (Sol → Sağ)', 'Yatay (Sağ → Sol)', 'Dikey (Üst → Alt)', 'Dörtlü Simetri'],
      },
    ],
  },
  {
    id: 'warp:polar',
    name: 'Kutupsal Koordinat (Küçük Gezegen)',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'direction', label: 'Dönüşüm', kind: 'choice', default: 0, options: ['Dikdörtgenden Kutupsala', 'Kutupsaldan Dikdörtgene'] },
    ],
  },
  {
    id: 'warp:crystallize',
    name: 'Kristalize (Voronoi)',
    categoryId: OPTICAL_WARP_CATEGORY_ID,
    bankId: OPTICAL_WARP_BANK_ID,
    engine: 'local',
    params: [
      { id: 'cellSize', label: 'Kristal Boyutu (px)', kind: 'int', default: 18, min: 6, max: 56, step: 1 },
      { id: 'edgeContrast', label: 'Faset Çizgisi (%)', kind: 'int', default: 18, min: 0, max: 60, step: 2 },
    ],
  },
]

export function runOpticalWarpEffect(
  effectId: string,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: EffectParamMap,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length)
  const diag = Math.sqrt(width * width + height * height) || 1

  switch (effectId) {
    case 'warp:swirl': {
      const maxRad = (Number(params.radius ?? 55) / 100) * Math.min(width, height) * 0.5
      const maxAngle = (Number(params.angle ?? 160) * Math.PI) / 180
      const c = getPointParam(params, 'center', 50, 50)
      const cx = (c.x / 100) * width
      const cy = (c.y / 100) * height
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const dx = x - cx
          const dist = Math.sqrt(dx * dx + dy * dy)
          const off = (y * width + x) * 4
          if (dist < maxRad && maxRad > 0.5) {
            const pct = 1 - dist / maxRad
            const theta = pct * pct * maxAngle
            const cosT = Math.cos(theta)
            const sinT = Math.sin(theta)
            const sx = cx + dx * cosT - dy * sinT
            const sy = cy + dx * sinT + dy * cosT
            sampleBilinear(pixels, width, height, sx, sy, off, out, false)
          } else {
            out[off] = pixels[off]
            out[off + 1] = pixels[off + 1]
            out[off + 2] = pixels[off + 2]
            out[off + 3] = pixels[off + 3]
          }
        }
      }
      return out
    }

    case 'warp:bulge-pinch': {
      const strength = Number(params.strength ?? 55) / 100
      const maxRad = Math.max(1, (Number(params.radius ?? 55) / 100) * Math.min(width, height) * 0.5)
      const c = getPointParam(params, 'center', 50, 50)
      const cx = (c.x / 100) * width
      const cy = (c.y / 100) * height
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const dx = x - cx
          const dist = Math.sqrt(dx * dx + dy * dy)
          const off = (y * width + x) * 4
          if (dist < maxRad && dist > 0.001) {
            const rn = dist / maxRad
            const exponent = strength >= 0 ? 1 + strength * 1.4 : 1 / (1 - strength * 1.2)
            const scale = Math.pow(rn, exponent) / rn
            const sx = cx + dx * scale
            const sy = cy + dy * scale
            sampleBilinear(pixels, width, height, sx, sy, off, out, true)
          } else {
            out[off] = pixels[off]
            out[off + 1] = pixels[off + 1]
            out[off + 2] = pixels[off + 2]
            out[off + 3] = pixels[off + 3]
          }
        }
      }
      return out
    }

    case 'warp:lens-distortion': {
      const k = Number(params.k ?? 45) / 100
      const zoom = Math.max(0.2, Number(params.zoom ?? 100) / 100)
      const cx = width * 0.5
      const cy = height * 0.5
      const norm = Math.min(cx, cy) || 1
      for (let y = 0; y < height; y++) {
        const yn = (y - cy) / norm
        for (let x = 0; x < width; x++) {
          const xn = (x - cx) / norm
          const r2 = xn * xn + yn * yn
          const radial = (1 + k * r2 * 0.45) / zoom
          const sx = cx + xn * radial * norm
          const sy = cy + yn * radial * norm
          sampleBilinear(pixels, width, height, sx, sy, (y * width + x) * 4, out, false)
        }
      }
      return out
    }

    case 'warp:wave': {
      const ampX = Number(params.ampX ?? 10)
      const ampY = Number(params.ampY ?? 8)
      const freq = Number(params.freq ?? 3.5)
      const fx = (freq * Math.PI * 2) / Math.max(1, height)
      const fy = (freq * Math.PI * 2) / Math.max(1, width)
      for (let y = 0; y < height; y++) {
        const shiftX = Math.sin(y * fx) * ampX
        for (let x = 0; x < width; x++) {
          const shiftY = Math.cos(x * fy) * ampY
          sampleBilinear(pixels, width, height, x + shiftX, y + shiftY, (y * width + x) * 4, out, false)
        }
      }
      return out
    }

    case 'warp:ripple': {
      const amp = Number(params.amplitude ?? 12)
      const wl = Math.max(4, Number(params.wavelength ?? 24))
      const c = getPointParam(params, 'center', 50, 50)
      const cx = (c.x / 100) * width
      const cy = (c.y / 100) * height
      const k = (Math.PI * 2) / wl
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const dx = x - cx
          const dist = Math.sqrt(dx * dx + dy * dy)
          const off = (y * width + x) * 4
          if (dist < 0.5) {
            out[off] = pixels[off]
            out[off + 1] = pixels[off + 1]
            out[off + 2] = pixels[off + 2]
            out[off + 3] = pixels[off + 3]
            continue
          }
          const damp = Math.exp(-dist / (diag * 0.55))
          const shift = Math.sin(dist * k) * amp * damp
          const sx = x + (dx / dist) * shift
          const sy = y + (dy / dist) * shift
          sampleBilinear(pixels, width, height, sx, sy, off, out, true)
        }
      }
      return out
    }

    case 'warp:motion-blur': {
      const dist = Math.max(1, Number(params.distance ?? 16))
      const rad = (Number(params.angle ?? 0) * Math.PI) / 180
      const taps = Math.min(25, Math.max(5, Math.round(dist) | 1))
      const half = (taps - 1) * 0.5
      const dirX = Math.cos(rad)
      const dirY = Math.sin(rad)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          for (let t = 0; t < taps; t++) {
            const stepOffset = ((t - half) / Math.max(1, half)) * dist * 0.5
            const sx = Math.max(0, Math.min(width - 1, Math.round(x + dirX * stepOffset)))
            const sy = Math.max(0, Math.min(height - 1, Math.round(y + dirY * stepOffset)))
            const o = (sy * width + sx) * 4
            const a = pixels[o + 3] / 255
            sr += pixels[o] * a
            sg += pixels[o + 1] * a
            sb += pixels[o + 2] * a
            sa += a
          }
          const off = (y * width + x) * 4
          if (sa > 0.01) {
            out[off] = clampByte(sr / sa)
            out[off + 1] = clampByte(sg / sa)
            out[off + 2] = clampByte(sb / sa)
          }
          out[off + 3] = clampByte((sa / taps) * 255)
        }
      }
      return out
    }

    case 'warp:zoom-blur': {
      const strength = clamp01(Number(params.strength ?? 35) / 100) * 0.35
      const c = getPointParam(params, 'center', 50, 50)
      const cx = (c.x / 100) * width
      const cy = (c.y / 100) * height
      const taps = 12
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const dx = x - cx
          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          for (let t = 0; t < taps; t++) {
            const scale = 1 - strength * (t / (taps - 1))
            const sx = Math.max(0, Math.min(width - 1, Math.round(cx + dx * scale)))
            const sy = Math.max(0, Math.min(height - 1, Math.round(cy + dy * scale)))
            const o = (sy * width + sx) * 4
            const a = pixels[o + 3] / 255
            sr += pixels[o] * a
            sg += pixels[o + 1] * a
            sb += pixels[o + 2] * a
            sa += a
          }
          const off = (y * width + x) * 4
          if (sa > 0.01) {
            out[off] = clampByte(sr / sa)
            out[off + 1] = clampByte(sg / sa)
            out[off + 2] = clampByte(sb / sa)
          }
          out[off + 3] = clampByte((sa / taps) * 255)
        }
      }
      return out
    }

    case 'warp:tilt-shift': {
      const focusY = (Number(params.focusY ?? 50) / 100) * height
      const bandHalf = Math.max(4, (Number(params.bandWidth ?? 26) / 100) * height * 0.5)
      const maxBlur = Math.max(1, Number(params.blur ?? 8))
      // Fast progressive blur blend using separable blur at maxBlur
      const soft = new Uint8ClampedArray(pixels.length)
      const temp = new Float32Array(pixels.length)
      const r = Math.min(20, Math.round(maxBlur))
      const diam = r * 2 + 1
      for (let y = 0; y < height; y++) {
        const row = y * width
        for (let x = 0; x < width; x++) {
          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          for (let k = -r; k <= r; k++) {
            const sx = Math.max(0, Math.min(width - 1, x + k))
            const o = (row + sx) * 4
            const a = pixels[o + 3] / 255
            sr += pixels[o] * a
            sg += pixels[o + 1] * a
            sb += pixels[o + 2] * a
            sa += pixels[o + 3]
          }
          const d = (row + x) * 4
          temp[d] = sr / diam
          temp[d + 1] = sg / diam
          temp[d + 2] = sb / diam
          temp[d + 3] = sa / diam
        }
      }
      for (let y = 0; y < height; y++) {
        const distFromBand = Math.max(0, Math.abs(y - focusY) - bandHalf)
        const blurMix = clamp01(distFromBand / Math.max(12, height * 0.28))
        for (let x = 0; x < width; x++) {
          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          for (let k = -r; k <= r; k++) {
            const sy = Math.max(0, Math.min(height - 1, y + k))
            const o = (sy * width + x) * 4
            sr += temp[o]
            sg += temp[o + 1]
            sb += temp[o + 2]
            sa += temp[o + 3]
          }
          const brA = sa / diam
          const dst = (y * width + x) * 4
          const brR = brA > 0.5 ? (sr / diam) * (255 / brA) : 0
          const brG = brA > 0.5 ? (sg / diam) * (255 / brA) : 0
          const brB = brA > 0.5 ? (sb / diam) * (255 / brA) : 0
          soft[dst] = clampByte(pixels[dst] * (1 - blurMix) + brR * blurMix)
          soft[dst + 1] = clampByte(pixels[dst + 1] * (1 - blurMix) + brG * blurMix)
          soft[dst + 2] = clampByte(pixels[dst + 2] * (1 - blurMix) + brB * blurMix)
          soft[dst + 3] = clampByte(pixels[dst + 3] * (1 - blurMix) + brA * blurMix)
        }
      }
      return soft
    }

    case 'warp:kaleidoscope': {
      const segs = Math.max(3, Math.round(Number(params.segments ?? 8)))
      const rot = (Number(params.rotation ?? 0) * Math.PI) / 180
      const c = getPointParam(params, 'center', 50, 50)
      const cx = (c.x / 100) * width
      const cy = (c.y / 100) * height
      const sector = (Math.PI * 2) / segs
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const dx = x - cx
          const radius = Math.sqrt(dx * dx + dy * dy)
          let theta = Math.atan2(dy, dx) - rot
          theta = ((theta % sector) + sector) % sector
          if (theta > sector * 0.5) theta = sector - theta
          theta += rot
          const sx = cx + Math.cos(theta) * radius
          const sy = cy + Math.sin(theta) * radius
          sampleBilinear(pixels, width, height, sx, sy, (y * width + x) * 4, out, true)
        }
      }
      return out
    }

    case 'warp:mirror': {
      const mode = Math.round(Number(params.mode ?? 0))
      const halfW = width * 0.5
      const halfH = height * 0.5
      for (let y = 0; y < height; y++) {
        let sy = y
        if (mode === 2 || mode === 3) {
          sy = y >= halfH ? Math.max(0, Math.min(height - 1, height - 1 - y)) : y
        }
        for (let x = 0; x < width; x++) {
          let sx = x
          if (mode === 0 || mode === 3) {
            sx = x >= halfW ? Math.max(0, Math.min(width - 1, width - 1 - x)) : x
          } else if (mode === 1) {
            sx = x < halfW ? Math.max(0, Math.min(width - 1, width - 1 - x)) : x
          }
          const srcOff = (sy * width + sx) * 4
          const dstOff = (y * width + x) * 4
          out[dstOff] = pixels[srcOff]
          out[dstOff + 1] = pixels[srcOff + 1]
          out[dstOff + 2] = pixels[srcOff + 2]
          out[dstOff + 3] = pixels[srcOff + 3]
        }
      }
      return out
    }

    case 'warp:polar': {
      const dir = Math.round(Number(params.direction ?? 0))
      const cx = width * 0.5
      const cy = height * 0.5
      const maxR = Math.min(cx, cy) || 1
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          let sx = x
          let sy = y
          if (dir === 0) {
            // Rectangular -> Polar (x = angle, y = radius)
            const dx = x - cx
            const dy = y - cy
            const r = Math.sqrt(dx * dx + dy * dy) / maxR
            const angle = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)
            sx = angle * (width - 1)
            sy = clamp01(r) * (height - 1)
          } else {
            // Polar -> Rectangular
            const angle = (x / Math.max(1, width - 1)) * Math.PI * 2 - Math.PI
            const r = (y / Math.max(1, height - 1)) * maxR
            sx = cx + Math.cos(angle) * r
            sy = cy + Math.sin(angle) * r
          }
          sampleBilinear(pixels, width, height, sx, sy, off, out, true)
        }
      }
      return out
    }

    case 'warp:crystallize': {
      const cell = Math.max(6, Math.round(Number(params.cellSize ?? 18)))
      const edgeContrast = clamp01(Number(params.edgeContrast ?? 18) / 100)
      const cols = Math.ceil(width / cell) + 1
      const rows = Math.ceil(height / cell) + 1
      const seedX = new Float32Array(cols * rows)
      const seedY = new Float32Array(cols * rows)
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c
          const jx = seededHash(c, r, 101) * 0.8 + 0.1
          const jy = seededHash(c, r, 211) * 0.8 + 0.1
          seedX[idx] = Math.min(width - 1, Math.max(0, (c + jx) * cell))
          seedY[idx] = Math.min(height - 1, Math.max(0, (r + jy) * cell))
        }
      }

      for (let y = 0; y < height; y++) {
        const gr = Math.floor(y / cell)
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const srcA = pixels[off + 3]
          if (srcA === 0) continue
          const gc = Math.floor(x / cell)

          let d1 = Infinity
          let d2 = Infinity
          let bestX = x
          let bestY = y
          for (let dr = -1; dr <= 1; dr++) {
            const nr = Math.max(0, Math.min(rows - 1, gr + dr))
            for (let dc = -1; dc <= 1; dc++) {
              const nc = Math.max(0, Math.min(cols - 1, gc + dc))
              const sIdx = nr * cols + nc
              const px = seedX[sIdx]
              const py = seedY[sIdx]
              const d = (x - px) * (x - px) + (y - py) * (y - py)
              if (d < d1) {
                d2 = d1
                d1 = d
                bestX = Math.round(px)
                bestY = Math.round(py)
              } else if (d < d2) {
                d2 = d
              }
            }
          }
          const coff = (bestY * width + bestX) * 4
          const borderDist = Math.sqrt(d2) - Math.sqrt(d1)
          const facetDark = borderDist < 1.3 ? 1 - edgeContrast : 1
          out[off] = clampByte(pixels[coff] * facetDark)
          out[off + 1] = clampByte(pixels[coff + 1] * facetDark)
          out[off + 2] = clampByte(pixels[coff + 2] * facetDark)
          out[off + 3] = pixels[coff + 3] || srcA
        }
      }
      return out
    }

    default:
      return new Uint8ClampedArray(pixels)
  }
}
