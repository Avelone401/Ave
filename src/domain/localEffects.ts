import { runAnalogFilmEffect } from './effectBanks/analogFilmBank'
import { type EffectParamMap } from './effectBanks/helpers'
import { runIllustrationEffect } from './effectBanks/illustrationBank'
import { runOpticalWarpEffect } from './effectBanks/opticalWarpBank'
import { runRetroPixelEffect } from './effectBanks/retroPixelBank'

export type LocalParamMap = EffectParamMap

function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

function buildGaussianKernel(radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius))
  const sigma = Math.max(0.5, r / 2.2)
  const size = r * 2 + 1
  const kernel = new Float32Array(size)
  const twoSigmaSq = 2 * sigma * sigma
  let sum = 0
  for (let i = -r; i <= r; i++) {
    const val = Math.exp(-(i * i) / twoSigmaSq)
    kernel[i + r] = val
    sum += val
  }
  for (let i = 0; i < size; i++) {
    kernel[i] /= sum
  }
  return kernel
}

function separableGaussianBlur(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  if (radius < 1 || width <= 0 || height <= 0) {
    return new Uint8ClampedArray(pixels)
  }
  const r = Math.min(48, Math.max(1, Math.round(radius)))
  const kernel = buildGaussianKernel(r)
  const total = width * height
  const temp = new Float32Array(total * 4)
  const out = new Uint8ClampedArray(total * 4)

  // Horizontal pass on premultiplied RGBA to avoid dark fringes around transparency
  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      for (let k = -r; k <= r; k++) {
        const sx = Math.max(0, Math.min(width - 1, x + k))
        const off = (rowOff + sx) * 4
        const w = kernel[k + r]
        const a = pixels[off + 3] / 255
        sr += pixels[off] * a * w
        sg += pixels[off + 1] * a * w
        sb += pixels[off + 2] * a * w
        sa += pixels[off + 3] * w
      }
      const dst = (rowOff + x) * 4
      temp[dst] = sr
      temp[dst + 1] = sg
      temp[dst + 2] = sb
      temp[dst + 3] = sa
    }
  }

  // Vertical pass + unpremultiply
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      for (let k = -r; k <= r; k++) {
        const sy = Math.max(0, Math.min(height - 1, y + k))
        const off = (sy * width + x) * 4
        const w = kernel[k + r]
        sr += temp[off] * w
        sg += temp[off + 1] * w
        sb += temp[off + 2] * w
        sa += temp[off + 3] * w
      }
      const dst = (y * width + x) * 4
      const alpha = Math.max(0, Math.min(255, sa))
      if (alpha > 0.5) {
        const invA = 255 / alpha
        out[dst] = clampByte(sr * invA)
        out[dst + 1] = clampByte(sg * invA)
        out[dst + 2] = clampByte(sb * invA)
      } else {
        out[dst] = 0
        out[dst + 1] = 0
        out[dst + 2] = 0
      }
      out[dst + 3] = clampByte(alpha)
    }
  }

  return out
}

function rgbToHsv01(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h /= 6
    if (h < 0) h += 1
  }
  const s = max === 0 ? 0 : d / max
  return [h, s, max]
}

function hsv01ToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 1) + 1) % 1
  const c = v * s
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1))
  const m = v - c
  let rn = 0
  let gn = 0
  let bn = 0
  const sector = Math.floor(hh * 6)
  if (sector === 0) [rn, gn, bn] = [c, x, 0]
  else if (sector === 1) [rn, gn, bn] = [x, c, 0]
  else if (sector === 2) [rn, gn, bn] = [0, c, x]
  else if (sector === 3) [rn, gn, bn] = [0, x, c]
  else if (sector === 4) [rn, gn, bn] = [x, 0, c]
  else [rn, gn, bn] = [c, 0, x]
  return [clampByte((rn + m) * 255), clampByte((gn + m) * 255), clampByte((bn + m) * 255)]
}

/**
 * Executes one of Ave's pure TypeScript built-in pixel effects on RGBA data.
 * Zero DOM/React/Tauri dependencies.
 */
export function runLocalEffect(
  effectId: string,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: LocalParamMap,
): Uint8ClampedArray {
  const totalPixels = width * height
  if (totalPixels <= 0) return new Uint8ClampedArray(pixels)

  if (effectId.startsWith('film:')) {
    return runAnalogFilmEffect(effectId, pixels, width, height, params)
  }
  if (effectId.startsWith('illus:')) {
    return runIllustrationEffect(effectId, pixels, width, height, params)
  }
  if (effectId.startsWith('retro:')) {
    return runRetroPixelEffect(effectId, pixels, width, height, params)
  }
  if (effectId.startsWith('warp:')) {
    return runOpticalWarpEffect(effectId, pixels, width, height, params)
  }

  switch (effectId) {
    case 'local:gaussian-blur': {
      const radius = Number(params.radius ?? 6)
      return separableGaussianBlur(pixels, width, height, radius)
    }

    case 'local:brightness-contrast': {
      const brightness = (Number(params.brightness ?? 0) / 100) * 255
      const contrastVal = Number(params.contrast ?? 0) * 2.55
      const factor = (259 * (contrastVal + 255)) / (255 * (259 - contrastVal))
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = clampByte(factor * (pixels[i] - 128) + 128 + brightness)
        out[i + 1] = clampByte(factor * (pixels[i + 1] - 128) + 128 + brightness)
        out[i + 2] = clampByte(factor * (pixels[i + 2] - 128) + 128 + brightness)
        out[i + 3] = a
      }
      return out
    }

    case 'local:hsv': {
      const hShift = Number(params.hue ?? 0) / 360
      const sShift = Number(params.saturation ?? 0) / 100
      const vShift = Number(params.value ?? 0) / 100
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const [h, s, v] = rgbToHsv01(pixels[i], pixels[i + 1], pixels[i + 2])
        const nh = h + hShift
        const ns = Math.max(0, Math.min(1, sShift >= 0 ? s + (1 - s) * sShift : s * (1 + sShift)))
        const nv = Math.max(0, Math.min(1, vShift >= 0 ? v + (1 - v) * vShift : v * (1 + vShift)))
        const [r, g, b] = hsv01ToRgb(nh, ns, nv)
        out[i] = r
        out[i + 1] = g
        out[i + 2] = b
        out[i + 3] = a
      }
      return out
    }

    case 'local:invert': {
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = 255 - pixels[i]
        out[i + 1] = 255 - pixels[i + 1]
        out[i + 2] = 255 - pixels[i + 2]
        out[i + 3] = a
      }
      return out
    }

    case 'local:grayscale': {
      const mode = Number(params.mode ?? 0)
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const gray =
          mode === 1
            ? Math.round((r + g + b) / 3)
            : mode === 2
              ? Math.round((Math.max(r, g, b) + Math.min(r, g, b)) / 2)
              : Math.round(r * 0.2126 + g * 0.7152 + b * 0.0722)
        out[i] = gray
        out[i + 1] = gray
        out[i + 2] = gray
        out[i + 3] = a
      }
      return out
    }

    case 'local:sharpen': {
      const amount = Number(params.amount ?? 100) / 100
      const radius = Number(params.radius ?? 1)
      const blurred = separableGaussianBlur(pixels, width, height, radius)
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = clampByte(pixels[i] + (pixels[i] - blurred[i]) * amount)
        out[i + 1] = clampByte(pixels[i + 1] + (pixels[i + 1] - blurred[i + 1]) * amount)
        out[i + 2] = clampByte(pixels[i + 2] + (pixels[i + 2] - blurred[i + 2]) * amount)
        out[i + 3] = a
      }
      return out
    }

    case 'local:sepia': {
      const t = Math.max(0, Math.min(1, Number(params.warmth ?? 85) / 100))
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const sr = r * 0.393 + g * 0.769 + b * 0.189
        const sg = r * 0.349 + g * 0.686 + b * 0.168
        const sb = r * 0.272 + g * 0.534 + b * 0.131
        out[i] = clampByte(r + (sr - r) * t)
        out[i + 1] = clampByte(g + (sg - g) * t)
        out[i + 2] = clampByte(b + (sb - b) * t)
        out[i + 3] = a
      }
      return out
    }

    case 'local:vignette': {
      const amount = Math.max(0, Math.min(1, Number(params.amount ?? 60) / 100))
      const softness = Math.max(0.1, Math.min(1, Number(params.softness ?? 55) / 100))
      const cx = width * 0.5
      const cy = height * 0.5
      const maxDist = Math.sqrt(cx * cx + cy * cy) || 1
      const innerStart = Math.max(0.15, 0.75 - softness * 0.5)
      const out = new Uint8ClampedArray(pixels.length)
      for (let y = 0; y < height; y++) {
        const dy = y - cy
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const dx = x - cx
          const distNorm = Math.sqrt(dx * dx + dy * dy) / maxDist
          const falloff = Math.max(0, Math.min(1, (distNorm - innerStart) / (1 - innerStart + 1e-4)))
          const mult = 1 - amount * falloff * falloff
          out[off] = clampByte(pixels[off] * mult)
          out[off + 1] = clampByte(pixels[off + 1] * mult)
          out[off + 2] = clampByte(pixels[off + 2] * mult)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'local:pixelate': {
      const block = Math.max(2, Math.round(Number(params.blockSize ?? 10)))
      const out = new Uint8ClampedArray(pixels.length)
      for (let by = 0; by < height; by += block) {
        const bh = Math.min(block, height - by)
        for (let bx = 0; bx < width; bx += block) {
          const bw = Math.min(block, width - bx)
          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          let weight = 0
          for (let py = by; py < by + bh; py++) {
            for (let px = bx; px < bx + bw; px++) {
              const off = (py * width + px) * 4
              const a = pixels[off + 3]
              sr += pixels[off] * a
              sg += pixels[off + 1] * a
              sb += pixels[off + 2] * a
              sa += a
              weight += a
            }
          }
          const avgA = Math.round(sa / (bw * bh))
          const avgR = weight > 0 ? Math.round(sr / weight) : 0
          const avgG = weight > 0 ? Math.round(sg / weight) : 0
          const avgB = weight > 0 ? Math.round(sb / weight) : 0
          for (let py = by; py < by + bh; py++) {
            for (let px = bx; px < bx + bw; px++) {
              const off = (py * width + px) * 4
              out[off] = avgR
              out[off + 1] = avgG
              out[off + 2] = avgB
              out[off + 3] = avgA
            }
          }
        }
      }
      return out
    }

    case 'local:posterize': {
      const levels = Math.max(2, Math.min(64, Math.round(Number(params.levels ?? 5))))
      const step = 255 / (levels - 1)
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = clampByte(Math.round(pixels[i] / step) * step)
        out[i + 1] = clampByte(Math.round(pixels[i + 1] / step) * step)
        out[i + 2] = clampByte(Math.round(pixels[i + 2] / step) * step)
        out[i + 3] = a
      }
      return out
    }

    case 'local:emboss': {
      const strength = Number(params.strength ?? 140) / 100
      const out = new Uint8ClampedArray(pixels.length)
      for (let y = 0; y < height; y++) {
        const yPrev = Math.max(0, y - 1)
        const yNext = Math.min(height - 1, y + 1)
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const xPrev = Math.max(0, x - 1)
          const xNext = Math.min(width - 1, x + 1)
          const tl = (yPrev * width + xPrev) * 4
          const br = (yNext * width + xNext) * 4
          const dr = (pixels[br] - pixels[tl]) * strength
          const dg = (pixels[br + 1] - pixels[tl + 1]) * strength
          const db = (pixels[br + 2] - pixels[tl + 2]) * strength
          const diff = (dr + dg + db) / 3
          out[off] = clampByte(128 + diff)
          out[off + 1] = clampByte(128 + diff)
          out[off + 2] = clampByte(128 + diff)
          out[off + 3] = a
        }
      }
      return out
    }

    case 'local:edge-detect': {
      const gain = Number(params.gain ?? 140) / 100
      const invertBg = Boolean(params.invertBg)
      const out = new Uint8ClampedArray(pixels.length)
      const lum = (px: number, py: number) => {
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
          let edge = Math.sqrt(gx * gx + gy * gy) * 0.45 * gain
          if (invertBg) edge = 255 - edge
          const val = clampByte(edge)
          out[off] = val
          out[off + 1] = val
          out[off + 2] = val
          out[off + 3] = a
        }
      }
      return out
    }

    case 'local:chromatic-aberration': {
      const shift = Math.max(0, Math.round(Number(params.shift ?? 5)))
      const out = new Uint8ClampedArray(pixels.length)
      for (let y = 0; y < height; y++) {
        const row = y * width
        for (let x = 0; x < width; x++) {
          const off = (row + x) * 4
          const a = pixels[off + 3]
          if (a === 0) continue
          const rx = Math.max(0, Math.min(width - 1, x - shift))
          const bx = Math.max(0, Math.min(width - 1, x + shift))
          out[off] = pixels[(row + rx) * 4]
          out[off + 1] = pixels[off + 1]
          out[off + 2] = pixels[(row + bx) * 4 + 2]
          out[off + 3] = a
        }
      }
      return out
    }

    case 'local:glow': {
      const radius = Number(params.radius ?? 8)
      const intensity = Math.max(0, Number(params.intensity ?? 65) / 100)
      const blurred = separableGaussianBlur(pixels, width, height, radius)
      const out = new Uint8ClampedArray(pixels.length)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        const ba = blurred[i + 3]
        if (a === 0 && ba === 0) continue
        const r1 = pixels[i] / 255
        const g1 = pixels[i + 1] / 255
        const b1 = pixels[i + 2] / 255
        const r2 = (blurred[i] / 255) * intensity
        const g2 = (blurred[i + 1] / 255) * intensity
        const b2 = (blurred[i + 2] / 255) * intensity
        // Screen blend glow
        out[i] = clampByte((1 - (1 - r1) * (1 - Math.min(1, r2))) * 255)
        out[i + 1] = clampByte((1 - (1 - g1) * (1 - Math.min(1, g2))) * 255)
        out[i + 2] = clampByte((1 - (1 - b1) * (1 - Math.min(1, b2))) * 255)
        out[i + 3] = Math.max(a, Math.round(ba * Math.min(1, intensity)))
      }
      return out
    }

    default:
      return new Uint8ClampedArray(pixels)
  }
}
