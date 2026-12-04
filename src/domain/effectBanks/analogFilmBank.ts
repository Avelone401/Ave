import type { EffectDefinition } from '../effects'
import { clamp01, clampByte, hexToRgb, type EffectParamMap } from './helpers'

export const ANALOG_FILM_BANK_ID = 'analog-film' as const
export const ANALOG_FILM_CATEGORY_ID = 'Film & Renk'

export const ANALOG_FILM_EFFECTS: EffectDefinition[] = [
  {
    id: 'film:levels',
    name: 'Düzeyler (Levels)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'blackPoint', label: 'Siyah Nokta', kind: 'int', default: 12, min: 0, max: 160, step: 1 },
      { id: 'gamma', label: 'Orta Ton (Gamma)', kind: 'float', default: 1.0, min: 0.3, max: 2.5, step: 0.05 },
      { id: 'whitePoint', label: 'Beyaz Nokta', kind: 'int', default: 245, min: 100, max: 255, step: 1 },
    ],
  },
  {
    id: 'film:tone-curve',
    name: 'Ton Eğrisi (S-Eğrisi)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shadows', label: 'Gölgeler', kind: 'int', default: -15, min: -100, max: 100, step: 1 },
      { id: 'midtones', label: 'Orta Tonlar', kind: 'int', default: 10, min: -100, max: 100, step: 1 },
      { id: 'highlights', label: 'Parlak Alanlar', kind: 'int', default: 20, min: -100, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:color-balance',
    name: 'Renk Dengesi (RGB)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'redShift', label: 'Camgöbeği / Kırmızı', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
      { id: 'greenShift', label: 'Eflatun / Yeşil', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
      { id: 'blueShift', label: 'Sarı / Mavi', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
      { id: 'preserveLuma', label: 'Parlaklığı Koru', kind: 'bool', default: true },
    ],
  },
  {
    id: 'film:temp-tint',
    name: 'Sıcaklık ve Renk Tonu',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'temperature', label: 'Sıcaklık (Soğuk / Sıcak)', kind: 'int', default: 25, min: -100, max: 100, step: 1 },
      { id: 'tint', label: 'Ton (Yeşil / Eflatun)', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:vibrance',
    name: 'Canlılık (Vibrance)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amount', label: 'Canlılık', kind: 'int', default: 45, min: -100, max: 100, step: 1 },
      { id: 'protectSkin', label: 'Doğal Ton Koruması', kind: 'bool', default: true },
    ],
  },
  {
    id: 'film:duotone',
    name: 'Çift Ton (Duotone)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shadowColor', label: 'Gölge Rengi', kind: 'color', default: '#1f232a' },
      { id: 'highlightColor', label: 'Işık Rengi', kind: 'color', default: '#f4e6d2' },
      { id: 'contrast', label: 'Kontrast', kind: 'int', default: 20, min: -50, max: 80, step: 1 },
    ],
  },
  {
    id: 'film:tritone',
    name: 'Üç Ton (Tritone)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shadowColor', label: 'Gölge Rengi', kind: 'color', default: '#191a24' },
      { id: 'midColor', label: 'Orta Ton Rengi', kind: 'color', default: '#7d6b5d' },
      { id: 'highlightColor', label: 'Işık Rengi', kind: 'color', default: '#f7f1e5' },
    ],
  },
  {
    id: 'film:split-toning',
    name: 'Ayrık Tonlama (Split Tone)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shadowColor', label: 'Gölge Tonu', kind: 'color', default: '#224466' },
      { id: 'shadowAmt', label: 'Gölge Gücü (%)', kind: 'int', default: 35, min: 0, max: 100, step: 1 },
      { id: 'highlightColor', label: 'Işık Tonu', kind: 'color', default: '#e6b87c' },
      { id: 'highlightAmt', label: 'Işık Gücü (%)', kind: 'int', default: 35, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:channel-mixer',
    name: 'Kanal Karıştırıcı',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'redGain', label: 'Kırmızı (%)', kind: 'int', default: 110, min: 0, max: 200, step: 2 },
      { id: 'greenGain', label: 'Yeşil (%)', kind: 'int', default: 100, min: 0, max: 200, step: 2 },
      { id: 'blueGain', label: 'Mavi (%)', kind: 'int', default: 90, min: 0, max: 200, step: 2 },
      { id: 'monochrome', label: 'Siyah-Beyaz Karışım', kind: 'bool', default: false },
    ],
  },
  {
    id: 'film:threshold',
    name: 'Eşikleme (Threshold)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'cutoff', label: 'Eşik Seviyesi', kind: 'int', default: 128, min: 1, max: 254, step: 1 },
      { id: 'softness', label: 'Yumuşak Geçiş', kind: 'int', default: 4, min: 0, max: 40, step: 1 },
    ],
  },
  {
    id: 'film:solarize',
    name: 'Solarizasyon (Sabattier)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'threshold', label: 'Kırılma Eşiği', kind: 'int', default: 128, min: 20, max: 235, step: 1 },
      { id: 'intensity', label: 'Güç (%)', kind: 'int', default: 85, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:kodachrome',
    name: 'Kodachrome 64 Film',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'strength', label: 'Film Karakteri (%)', kind: 'int', default: 85, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:fuji-velvia',
    name: 'Fuji Velvia 50 Film',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'strength', label: 'Doygunluk Gücü (%)', kind: 'int', default: 80, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:portra-400',
    name: 'Portra 400 Pastel Film',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'warmth', label: 'Pastel Sıcaklık (%)', kind: 'int', default: 80, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:cinestill-800t',
    name: 'CineStill 800T Gece Filmi',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'coolShadows', label: 'Sinematik Ton (%)', kind: 'int', default: 85, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:bleach-bypass',
    name: 'Bleach Bypass (Gümüş Tutma)',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'severity', label: 'Sertlik (%)', kind: 'int', default: 75, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:teal-orange',
    name: 'Sinematik Teal & Orange',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amount', label: 'Ayrım Gücü (%)', kind: 'int', default: 75, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'film:matte-fade',
    name: 'Mat Analog Solma',
    categoryId: ANALOG_FILM_CATEGORY_ID,
    bankId: ANALOG_FILM_BANK_ID,
    engine: 'local',
    params: [
      { id: 'lift', label: 'Siyah Yükseltme (%)', kind: 'int', default: 40, min: 0, max: 100, step: 1 },
      { id: 'warmFade', label: 'Işık Yumuşatma (%)', kind: 'int', default: 30, min: 0, max: 100, step: 1 },
    ],
  },
]

function buildLut256(fn: (v: number) => number): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256)
  for (let i = 0; i < 256; i++) {
    lut[i] = clampByte(fn(i))
  }
  return lut
}

export function runAnalogFilmEffect(
  effectId: string,
  pixels: Uint8ClampedArray,
  _width: number,
  _height: number,
  params: EffectParamMap,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length)

  switch (effectId) {
    case 'film:levels': {
      const bp = Number(params.blackPoint ?? 12)
      const wp = Math.max(bp + 1, Number(params.whitePoint ?? 245))
      const gamma = Math.max(0.1, Number(params.gamma ?? 1.0))
      const invGamma = 1 / gamma
      const lut = buildLut256((i) => {
        const t = clamp01((i - bp) / (wp - bp))
        return Math.pow(t, invGamma) * 255
      })
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = lut[pixels[i]]
        out[i + 1] = lut[pixels[i + 1]]
        out[i + 2] = lut[pixels[i + 2]]
        out[i + 3] = a
      }
      return out
    }

    case 'film:tone-curve': {
      const sh = Number(params.shadows ?? -15) / 100
      const mid = Number(params.midtones ?? 10) / 100
      const hi = Number(params.highlights ?? 20) / 100
      const lut = buildLut256((i) => {
        const x = i / 255
        const wSh = (1 - x) * (1 - x)
        const wMid = 2 * x * (1 - x)
        const wHi = x * x
        const y = x + wSh * sh * 0.45 + wMid * mid * 0.45 + wHi * hi * 0.45
        return clamp01(y) * 255
      })
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = lut[pixels[i]]
        out[i + 1] = lut[pixels[i + 1]]
        out[i + 2] = lut[pixels[i + 2]]
        out[i + 3] = a
      }
      return out
    }

    case 'film:color-balance': {
      const rs = Number(params.redShift ?? 0) * 1.25
      const gs = Number(params.greenShift ?? 0) * 1.25
      const bs = Number(params.blueShift ?? 0) * 1.25
      const preserve = Boolean(params.preserveLuma ?? true)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r0 = pixels[i]
        const g0 = pixels[i + 1]
        const b0 = pixels[i + 2]
        let r = r0 + rs
        let g = g0 + gs
        let b = b0 + bs
        if (preserve) {
          const l0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0
          const l1 = 0.2126 * clampByte(r) + 0.7152 * clampByte(g) + 0.0722 * clampByte(b)
          const diff = l0 - l1
          r += diff
          g += diff
          b += diff
        }
        out[i] = clampByte(r)
        out[i + 1] = clampByte(g)
        out[i + 2] = clampByte(b)
        out[i + 3] = a
      }
      return out
    }

    case 'film:temp-tint': {
      const temp = Number(params.temperature ?? 25) * 0.9
      const tint = Number(params.tint ?? 0) * 0.9
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = clampByte(pixels[i] + temp + tint * 0.4)
        out[i + 1] = clampByte(pixels[i + 1] - tint * 0.7 + temp * 0.12)
        out[i + 2] = clampByte(pixels[i + 2] - temp + tint * 0.4)
        out[i + 3] = a
      }
      return out
    }

    case 'film:vibrance': {
      const amt = Number(params.amount ?? 45) / 100
      const protect = Boolean(params.protectSkin ?? true)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const avg = (r + g + b) / 3
        const sat = max === 0 ? 0 : (max - min) / max
        // Less saturated pixels receive higher boost
        let boost = amt * (1 - sat)
        if (protect && r > g && g > b) {
          boost *= 0.55
        }
        const scale = 1 + boost
        out[i] = clampByte(avg + (r - avg) * scale)
        out[i + 1] = clampByte(avg + (g - avg) * scale)
        out[i + 2] = clampByte(avg + (b - avg) * scale)
        out[i + 3] = a
      }
      return out
    }

    case 'film:duotone': {
      const [sr, sg, sb] = hexToRgb(String(params.shadowColor ?? '#1f232a'))
      const [hr, hg, hb] = hexToRgb(String(params.highlightColor ?? '#f4e6d2'))
      const c = Number(params.contrast ?? 20) / 100
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const lum = (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) / 255
        const t = clamp01(0.5 + (lum - 0.5) * (1 + c))
        out[i] = clampByte(sr + (hr - sr) * t)
        out[i + 1] = clampByte(sg + (hg - sg) * t)
        out[i + 2] = clampByte(sb + (hb - sb) * t)
        out[i + 3] = a
      }
      return out
    }

    case 'film:tritone': {
      const [sr, sg, sb] = hexToRgb(String(params.shadowColor ?? '#191a24'))
      const [mr, mg, mb] = hexToRgb(String(params.midColor ?? '#7d6b5d'))
      const [hr, hg, hb] = hexToRgb(String(params.highlightColor ?? '#f7f1e5'))
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const lum = (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) / 255
        if (lum < 0.5) {
          const t = lum * 2
          out[i] = clampByte(sr + (mr - sr) * t)
          out[i + 1] = clampByte(sg + (mg - sg) * t)
          out[i + 2] = clampByte(sb + (mb - sb) * t)
        } else {
          const t = (lum - 0.5) * 2
          out[i] = clampByte(mr + (hr - mr) * t)
          out[i + 1] = clampByte(mg + (hg - mg) * t)
          out[i + 2] = clampByte(mb + (hb - mb) * t)
        }
        out[i + 3] = a
      }
      return out
    }

    case 'film:split-toning': {
      const [sr, sg, sb] = hexToRgb(String(params.shadowColor ?? '#224466'))
      const sAmt = clamp01(Number(params.shadowAmt ?? 35) / 100) * 0.65
      const [hr, hg, hb] = hexToRgb(String(params.highlightColor ?? '#e6b87c'))
      const hAmt = clamp01(Number(params.highlightAmt ?? 35) / 100) * 0.65
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255
        const ws = (1 - lum) * (1 - lum) * sAmt
        const wh = lum * lum * hAmt
        const tr = r * (1 - ws - wh) + sr * ws + hr * wh
        const tg = g * (1 - ws - wh) + sg * ws + hg * wh
        const tb = b * (1 - ws - wh) + sb * ws + hb * wh
        out[i] = clampByte(tr)
        out[i + 1] = clampByte(tg)
        out[i + 2] = clampByte(tb)
        out[i + 3] = a
      }
      return out
    }

    case 'film:channel-mixer': {
      const rg = Number(params.redGain ?? 110) / 100
      const gg = Number(params.greenGain ?? 100) / 100
      const bg = Number(params.blueGain ?? 90) / 100
      const mono = Boolean(params.monochrome ?? false)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i] * rg
        const g = pixels[i + 1] * gg
        const b = pixels[i + 2] * bg
        if (mono) {
          const sumW = rg * 0.2126 + gg * 0.7152 + bg * 0.0722 || 1
          const v = clampByte((r * 0.2126 + g * 0.7152 + b * 0.0722) / sumW)
          out[i] = v
          out[i + 1] = v
          out[i + 2] = v
        } else {
          out[i] = clampByte(r)
          out[i + 1] = clampByte(g)
          out[i + 2] = clampByte(b)
        }
        out[i + 3] = a
      }
      return out
    }

    case 'film:threshold': {
      const cutoff = Number(params.cutoff ?? 128)
      const soft = Math.max(0, Number(params.softness ?? 4))
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const lum = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114
        let v = 0
        if (soft <= 0.5) {
          v = lum >= cutoff ? 255 : 0
        } else {
          const t = clamp01((lum - (cutoff - soft)) / (soft * 2))
          v = t * 255
        }
        const byte = clampByte(v)
        out[i] = byte
        out[i + 1] = byte
        out[i + 2] = byte
        out[i + 3] = a
      }
      return out
    }

    case 'film:solarize': {
      const thresh = Number(params.threshold ?? 128)
      const k = clamp01(Number(params.intensity ?? 85) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        for (let c = 0; c < 3; c++) {
          const v = pixels[i + c]
          const sol = v > thresh ? 255 - v : v
          out[i + c] = clampByte(v + (sol - v) * k)
        }
        out[i + 3] = a
      }
      return out
    }

    case 'film:kodachrome': {
      const k = clamp01(Number(params.strength ?? 85) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i] / 255
        const g = pixels[i + 1] / 255
        const b = pixels[i + 2] / 255
        // Rich reds & deep contrasty shadows, slight cool blue
        const rr = clamp01(Math.pow(r, 0.92) * 1.07 - 0.02 * g)
        const gg = clamp01(Math.pow(g, 1.02) * 0.99 + 0.02 * r)
        const bb = clamp01(Math.pow(b, 1.08) * 0.95 + 0.03 * (1 - r))
        const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb
        const sCurve = lum * lum * (3 - 2 * lum)
        const scale = lum > 0.001 ? (lum + (sCurve - lum) * 0.35) / lum : 1
        out[i] = clampByte((r + (rr * scale - r) * k) * 255)
        out[i + 1] = clampByte((g + (gg * scale - g) * k) * 255)
        out[i + 2] = clampByte((b + (bb * scale - b) * k) * 255)
        out[i + 3] = a
      }
      return out
    }

    case 'film:fuji-velvia': {
      const k = clamp01(Number(params.strength ?? 80) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const avg = (r + g + b) / 3
        const satBoost = 1 + 0.45 * k
        const vr = clampByte(avg + (r - avg) * satBoost + 6 * k)
        const vg = clampByte(avg + (g - avg) * satBoost + 2 * k)
        const vb = clampByte(avg + (b - avg) * (satBoost + 0.08 * k))
        // Subtle contrast snap
        out[i] = clampByte(128 + (vr - 128) * (1 + 0.14 * k))
        out[i + 1] = clampByte(128 + (vg - 128) * (1 + 0.14 * k))
        out[i + 2] = clampByte(128 + (vb - 128) * (1 + 0.14 * k))
        out[i + 3] = a
      }
      return out
    }

    case 'film:portra-400': {
      const k = clamp01(Number(params.warmth ?? 80) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const lift = 10 * k
        const avg = (r + g + b) / 3
        const softR = avg + (r - avg) * (1 - 0.1 * k) + 9 * k + lift * 0.5
        const softG = avg + (g - avg) * (1 - 0.08 * k) + 5 * k + lift * 0.5
        const softB = avg + (b - avg) * (1 - 0.14 * k) - 4 * k + lift * 0.6
        out[i] = clampByte(softR)
        out[i + 1] = clampByte(softG)
        out[i + 2] = clampByte(softB)
        out[i + 3] = a
      }
      return out
    }

    case 'film:cinestill-800t': {
      const k = clamp01(Number(params.coolShadows ?? 85) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255
        const sh = (1 - lum) * k
        const hi = lum * lum * k
        // Tungsten cool-teal shadows with warm halation-like highlights
        out[i] = clampByte(r - 12 * sh + 22 * hi)
        out[i + 1] = clampByte(g + 6 * sh + 6 * hi)
        out[i + 2] = clampByte(b + 24 * sh - 6 * hi)
        out[i + 3] = a
      }
      return out
    }

    case 'film:bleach-bypass': {
      const k = clamp01(Number(params.severity ?? 75) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const lum = r * 0.2126 + g * 0.7152 + b * 0.0722
        // Hard-light / overlay blend of luminance with desaturated image
        const l01 = lum / 255
        const hard = l01 < 0.5 ? 2 * l01 * l01 : 1 - 2 * (1 - l01) * (1 - l01)
        const targetL = hard * 255
        const desat = 0.58 * k
        const br = r * (1 - desat) + targetL * desat
        const bg = g * (1 - desat) + targetL * desat
        const bb = b * (1 - desat) + targetL * desat
        out[i] = clampByte(r + (br - r) * k)
        out[i + 1] = clampByte(g + (bg - g) * k)
        out[i + 2] = clampByte(b + (bb - b) * k)
        out[i + 3] = a
      }
      return out
    }

    case 'film:teal-orange': {
      const k = clamp01(Number(params.amount ?? 75) / 100)
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        const r = pixels[i]
        const g = pixels[i + 1]
        const b = pixels[i + 2]
        const lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255
        const sh = Math.max(0, 1 - lum * 1.7) * k
        const hi = Math.max(0, (lum - 0.35) / 0.65) * k
        out[i] = clampByte(r - 28 * sh + 34 * hi)
        out[i + 1] = clampByte(g + 10 * sh + 10 * hi)
        out[i + 2] = clampByte(b + 26 * sh - 32 * hi)
        out[i + 3] = a
      }
      return out
    }

    case 'film:matte-fade': {
      const lift = clamp01(Number(params.lift ?? 40) / 100) * 48
      const warm = clamp01(Number(params.warmFade ?? 30) / 100)
      const cap = 255 - warm * 22
      const range = (cap - lift) / 255
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3]
        if (a === 0) continue
        out[i] = clampByte(lift + pixels[i] * range + warm * 6)
        out[i + 1] = clampByte(lift + pixels[i + 1] * range + warm * 3)
        out[i + 2] = clampByte(lift + pixels[i + 2] * range)
        out[i + 3] = a
      }
      return out
    }

    default:
      return new Uint8ClampedArray(pixels)
  }
}
