import { ANALOG_FILM_BANK_ID, ANALOG_FILM_EFFECTS } from './effectBanks/analogFilmBank'
import { ILLUSTRATION_BANK_ID, ILLUSTRATION_EFFECTS } from './effectBanks/illustrationBank'
import { OPTICAL_WARP_BANK_ID, OPTICAL_WARP_EFFECTS } from './effectBanks/opticalWarpBank'
import { RETRO_PIXEL_BANK_ID, RETRO_PIXEL_EFFECTS } from './effectBanks/retroPixelBank'
import gmicCatalogData from './gmicCatalog.json'
import type { SelectionMask } from './selection'

export type EffectEngine = 'local' | 'gmic'

export type EffectBankId =
  | 'all'
  | 'ave-core'
  | typeof ANALOG_FILM_BANK_ID
  | typeof ILLUSTRATION_BANK_ID
  | typeof RETRO_PIXEL_BANK_ID
  | typeof OPTICAL_WARP_BANK_ID
  | 'gmic'

export type ConcreteEffectBankId = Exclude<EffectBankId, 'all'>

export type EffectBankDef = {
  id: EffectBankId
  label: string
  shortLabel: string
  engine: 'mixed' | EffectEngine
  count: number
}

export type EffectParamDef =
  | {
      id: string
      label: string
      kind: 'int' | 'float'
      default: number
      min: number
      max: number
      step: number
    }
  | {
      id: string
      label: string
      kind: 'bool'
      default: boolean
    }
  | {
      id: string
      label: string
      kind: 'choice'
      default: number
      options: string[]
    }
  | {
      id: string
      label: string
      kind: 'color'
      default: string
      alpha?: number
    }
  | {
      id: string
      label: string
      kind: 'point'
      defaultX: number
      defaultY: number
    }
  | {
      id: string
      label: string
      kind: 'text'
      default: string
    }
  | {
      id: string
      label: string
      kind: 'separator'
    }

export type EffectParamValue =
  | number
  | boolean
  | string
  | { x: number; y: number }

export type EffectParamValues = Record<string, EffectParamValue>

export type EffectDefinition = {
  id: string
  name: string
  categoryId: string
  bankId: ConcreteEffectBankId
  engine: EffectEngine
  command?: string
  params: EffectParamDef[]
}

export type EffectCategory = {
  id: string
  label: string
  count: number
}

export type LastAppliedEffect = {
  effectId: string
  params: EffectParamValues
  mix: number
}

export const ALL_BANK_ID: EffectBankId = 'all'
export const AVE_CORE_BANK_ID: ConcreteEffectBankId = 'ave-core'
export const GMIC_BANK_ID: ConcreteEffectBankId = 'gmic'
export const FEATURED_CATEGORY_ID = 'Öne Çıkanlar'
export const ALL_CATEGORY_ID = 'Tümü'

export const FEATURED_EFFECTS: EffectDefinition[] = [
  {
    id: 'local:gaussian-blur',
    name: 'Gauss Bulanıklığı',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'radius', label: 'Yarıçap (px)', kind: 'int', default: 6, min: 0, max: 40, step: 1 },
    ],
  },
  {
    id: 'local:brightness-contrast',
    name: 'Parlaklık ve Kontrast',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'brightness', label: 'Parlaklık', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
      { id: 'contrast', label: 'Kontrast', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
    ],
  },
  {
    id: 'local:hsv',
    name: 'Ton / Doygunluk (HSV)',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'hue', label: 'Ton (°)', kind: 'int', default: 0, min: -180, max: 180, step: 1 },
      { id: 'saturation', label: 'Doygunluk', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
      { id: 'value', label: 'Değer (Parlaklık)', kind: 'int', default: 0, min: -100, max: 100, step: 1 },
    ],
  },
  {
    id: 'local:invert',
    name: 'Renkleri Ters Çevir',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [],
  },
  {
    id: 'local:grayscale',
    name: 'Gri Tonlama',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      {
        id: 'mode',
        label: 'Yöntem',
        kind: 'choice',
        default: 0,
        options: ['Algısal (Rec.709)', 'Ortalama', 'Açıklık'],
      },
    ],
  },
  {
    id: 'local:sharpen',
    name: 'Keskinleştir',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amount', label: 'Güç (%)', kind: 'int', default: 100, min: 0, max: 300, step: 5 },
      { id: 'radius', label: 'Yarıçap', kind: 'int', default: 1, min: 1, max: 5, step: 1 },
    ],
  },
  {
    id: 'local:sepia',
    name: 'Sepya',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'warmth', label: 'Sıcaklık (%)', kind: 'int', default: 85, min: 0, max: 100, step: 1 },
    ],
  },
  {
    id: 'local:vignette',
    name: 'Vinyet',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'amount', label: 'Koyuluk (%)', kind: 'int', default: 60, min: 0, max: 100, step: 1 },
      { id: 'softness', label: 'Yumuşaklık (%)', kind: 'int', default: 55, min: 10, max: 100, step: 1 },
    ],
  },
  {
    id: 'local:pixelate',
    name: 'Pikselleştir',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'blockSize', label: 'Blok Boyutu (px)', kind: 'int', default: 10, min: 2, max: 64, step: 1 },
    ],
  },
  {
    id: 'local:posterize',
    name: 'Posterize',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'levels', label: 'Ton Seviyesi', kind: 'int', default: 5, min: 2, max: 24, step: 1 },
    ],
  },
  {
    id: 'local:emboss',
    name: 'Kabartma',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'strength', label: 'Derinlik (%)', kind: 'int', default: 140, min: 0, max: 300, step: 5 },
    ],
  },
  {
    id: 'local:edge-detect',
    name: 'Kenar Algılama',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'gain', label: 'Hassasiyet (%)', kind: 'int', default: 140, min: 50, max: 300, step: 5 },
      { id: 'invertBg', label: 'Beyaz Zemin (Çizgi)', kind: 'bool', default: false },
    ],
  },
  {
    id: 'local:chromatic-aberration',
    name: 'Kromatik Sapma',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'shift', label: 'Kayma (px)', kind: 'int', default: 5, min: 0, max: 24, step: 1 },
    ],
  },
  {
    id: 'local:glow',
    name: 'Parıltı (Glow)',
    categoryId: FEATURED_CATEGORY_ID,
    bankId: AVE_CORE_BANK_ID,
    engine: 'local',
    params: [
      { id: 'radius', label: 'Yayılım (px)', kind: 'int', default: 8, min: 1, max: 24, step: 1 },
      { id: 'intensity', label: 'Yoğunluk (%)', kind: 'int', default: 65, min: 0, max: 200, step: 5 },
    ],
  },
]

const parsedGmicFilters: EffectDefinition[] = (
  gmicCatalogData as { version: string; filters: Omit<EffectDefinition, 'engine' | 'bankId'>[] }
).filters.map((item) => ({
  ...item,
  bankId: GMIC_BANK_ID,
  engine: 'gmic',
}))

export const GMIC_BANK_VERSION: string =
  (gmicCatalogData as { version: string }).version || '4.1.0'

export const GMIC_FILTER_COUNT = parsedGmicFilters.length

export const ALL_EFFECTS: EffectDefinition[] = [
  ...FEATURED_EFFECTS,
  ...ANALOG_FILM_EFFECTS,
  ...ILLUSTRATION_EFFECTS,
  ...RETRO_PIXEL_EFFECTS,
  ...OPTICAL_WARP_EFFECTS,
  ...parsedGmicFilters,
]

export const EFFECT_BANKS: EffectBankDef[] = [
  {
    id: ALL_BANK_ID,
    label: 'Tümü',
    shortLabel: 'Tümü',
    engine: 'mixed',
    count: ALL_EFFECTS.length,
  },
  {
    id: AVE_CORE_BANK_ID,
    label: 'Ave Temel',
    shortLabel: 'Anlık',
    engine: 'local',
    count: FEATURED_EFFECTS.length,
  },
  {
    id: ANALOG_FILM_BANK_ID,
    label: 'Film & Renk',
    shortLabel: 'Film',
    engine: 'local',
    count: ANALOG_FILM_EFFECTS.length,
  },
  {
    id: ILLUSTRATION_BANK_ID,
    label: 'İllüstrasyon',
    shortLabel: 'Çizim',
    engine: 'local',
    count: ILLUSTRATION_EFFECTS.length,
  },
  {
    id: RETRO_PIXEL_BANK_ID,
    label: 'Piksel & Retro',
    shortLabel: 'Retro',
    engine: 'local',
    count: RETRO_PIXEL_EFFECTS.length,
  },
  {
    id: OPTICAL_WARP_BANK_ID,
    label: 'Optik & Bozulma',
    shortLabel: 'Optik',
    engine: 'local',
    count: OPTICAL_WARP_EFFECTS.length,
  },
  {
    id: GMIC_BANK_ID,
    label: `G'MIC ${GMIC_BANK_VERSION}`,
    shortLabel: "G'MIC",
    engine: 'gmic',
    count: parsedGmicFilters.length,
  },
]

const BANK_SHORT_LABEL_MAP = new Map<ConcreteEffectBankId, string>(
  EFFECT_BANKS.filter((b): b is EffectBankDef & { id: ConcreteEffectBankId } => b.id !== ALL_BANK_ID).map(
    (b) => [b.id, b.shortLabel],
  ),
)

export function getBankShortLabel(bankId: ConcreteEffectBankId): string {
  return BANK_SHORT_LABEL_MAP.get(bankId) ?? 'Anlık'
}

export function getCategoriesForBank(bankId: EffectBankId): EffectCategory[] {
  const source =
    bankId === ALL_BANK_ID ? ALL_EFFECTS : ALL_EFFECTS.filter((e) => e.bankId === bankId)
  const counts = new Map<string, number>()
  for (const eff of source) {
    counts.set(eff.categoryId, (counts.get(eff.categoryId) ?? 0) + 1)
  }

  const ordered: EffectCategory[] = []
  if (bankId === ALL_BANK_ID || counts.size > 1) {
    ordered.push({ id: ALL_CATEGORY_ID, label: ALL_CATEGORY_ID, count: source.length })
  }

  const preferredLocalOrder = [
    FEATURED_CATEGORY_ID,
    'Film & Renk',
    'İllüstrasyon & Çizgi',
    'Piksel & Retro',
    'Optik & Bozulma',
  ]
  for (const catId of preferredLocalOrder) {
    const cnt = counts.get(catId)
    if (cnt) {
      ordered.push({ id: catId, label: catId, count: cnt })
      counts.delete(catId)
    }
  }

  const remainingCats = Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'tr'))
    .map(([id, count]) => ({ id, label: id, count }))

  return [...ordered, ...remainingCats]
}

export const EFFECT_CATEGORIES: EffectCategory[] = getCategoriesForBank(ALL_BANK_ID)

export function findEffectById(id: string): EffectDefinition | undefined {
  return ALL_EFFECTS.find((e) => e.id === id)
}

export function getDefaultEffectParams(effect: EffectDefinition): EffectParamValues {
  const values: EffectParamValues = {}
  for (const param of effect.params) {
    switch (param.kind) {
      case 'int':
      case 'float':
      case 'bool':
      case 'choice':
      case 'color':
      case 'text':
        values[param.id] = param.default
        break
      case 'point':
        values[param.id] = { x: param.defaultX, y: param.defaultY }
        break
      case 'separator':
        break
    }
  }
  return values
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [128, 128, 128]
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [128, 128, 128]
  }
  return [r, g, b]
}

/** Formats editable effect parameters into G'MIC comma-separated CLI argument syntax. */
export function serializeGmicArgs(
  effect: EffectDefinition,
  values: EffectParamValues,
): string {
  const parts: string[] = []
  for (const param of effect.params) {
    if (param.kind === 'separator') continue
    const val = values[param.id]
    switch (param.kind) {
      case 'int': {
        const n = typeof val === 'number' ? val : param.default
        parts.push(String(Math.round(Math.max(param.min, Math.min(param.max, n)))))
        break
      }
      case 'float': {
        const n = typeof val === 'number' ? val : param.default
        parts.push(String(Number(Math.max(param.min, Math.min(param.max, n)).toFixed(4))))
        break
      }
      case 'bool': {
        const b = typeof val === 'boolean' ? val : param.default
        parts.push(b ? '1' : '0')
        break
      }
      case 'choice': {
        const idx = typeof val === 'number' ? val : param.default
        parts.push(String(Math.max(0, Math.min(param.options.length - 1, Math.round(idx)))))
        break
      }
      case 'color': {
        const hex = typeof val === 'string' ? val : param.default
        const [r, g, b] = hexToRgbTuple(hex)
        if (param.alpha !== undefined) {
          parts.push(`${r},${g},${b},${param.alpha}`)
        } else {
          parts.push(`${r},${g},${b}`)
        }
        break
      }
      case 'point': {
        const pt =
          val && typeof val === 'object'
            ? val
            : { x: param.defaultX, y: param.defaultY }
        parts.push(`${Number(pt.x.toFixed(2))},${Number(pt.y.toFixed(2))}`)
        break
      }
      case 'text': {
        const txt = typeof val === 'string' ? val : param.default
        const escaped = txt.replace(/"/g, '\\"')
        parts.push(`"${escaped}"`)
        break
      }
    }
  }
  return parts.join(',')
}

/** Linearly blends filtered pixels with original pixels according to effect intensity (0..1). */
export function mixRgbaBuffers(
  original: Uint8ClampedArray,
  filtered: Uint8ClampedArray,
  mix: number,
  preserveOriginalAlpha = false,
): Uint8ClampedArray {
  const m = Math.max(0, Math.min(1, mix))
  if (m >= 0.999 && !preserveOriginalAlpha) {
    return new Uint8ClampedArray(filtered)
  }
  const len = Math.min(original.length, filtered.length)
  const out = new Uint8ClampedArray(len)
  if (m <= 0.001) {
    out.set(original.subarray(0, len))
    return out
  }
  const inv = 1 - m
  for (let i = 0; i < len; i += 4) {
    out[i] = Math.round(original[i] * inv + filtered[i] * m)
    out[i + 1] = Math.round(original[i + 1] * inv + filtered[i + 1] * m)
    out[i + 2] = Math.round(original[i + 2] * inv + filtered[i + 2] * m)
    out[i + 3] = preserveOriginalAlpha
      ? original[i + 3]
      : Math.round(original[i + 3] * inv + filtered[i + 3] * m)
  }
  return out
}

/** Composites filtered RGBA over original RGBA strictly inside the active selection mask. */
export function compositeEffectWithSelection(
  original: Uint8ClampedArray,
  filtered: Uint8ClampedArray,
  width: number,
  height: number,
  mask: SelectionMask | null,
): Uint8ClampedArray {
  if (!mask) return new Uint8ClampedArray(filtered)
  const out = new Uint8ClampedArray(original)
  const maxRow = Math.min(mask.height, height - mask.y)
  const maxCol = Math.min(mask.width, width - mask.x)
  const startRow = Math.max(0, -mask.y)
  const startCol = Math.max(0, -mask.x)

  for (let r = startRow; r < maxRow; r++) {
    const gy = mask.y + r
    for (let c = startCol; c < maxCol; c++) {
      const mVal = mask.data[r * mask.width + c]
      if (mVal === 0) continue
      const gx = mask.x + c
      const off = (gy * width + gx) * 4
      if (mVal >= 255) {
        out[off] = filtered[off]
        out[off + 1] = filtered[off + 1]
        out[off + 2] = filtered[off + 2]
        out[off + 3] = filtered[off + 3]
      } else {
        const w = mVal / 255
        const inv = 1 - w
        out[off] = Math.round(original[off] * inv + filtered[off] * w)
        out[off + 1] = Math.round(original[off + 1] * inv + filtered[off + 1] * w)
        out[off + 2] = Math.round(original[off + 2] * inv + filtered[off + 2] * w)
        out[off + 3] = Math.round(original[off + 3] * inv + filtered[off + 3] * w)
      }
    }
  }
  return out
}

/** Filters the effect catalog by bank, category, and search query. */
export function searchEffects(
  effects: readonly EffectDefinition[],
  query: string,
  categoryId: string,
  bankId: EffectBankId = ALL_BANK_ID,
): EffectDefinition[] {
  const q = query.trim().toLocaleLowerCase('tr')
  return effects.filter((effect) => {
    if (bankId !== ALL_BANK_ID && effect.bankId !== bankId) {
      return false
    }
    if (categoryId !== ALL_CATEGORY_ID && effect.categoryId !== categoryId) {
      return false
    }
    if (!q) return true
    return (
      effect.name.toLocaleLowerCase('tr').includes(q) ||
      effect.categoryId.toLocaleLowerCase('tr').includes(q) ||
      (effect.command?.toLowerCase().includes(q) ?? false)
    )
  })
}
