import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_DOCUMENT_DPI,
  MAX_CANVAS_DIMENSION,
} from './document'
import type { BlendMode, Layer } from './layer'
import { DEFAULT_BRUSH_PRESETS, type BrushKind } from './stroke'
import { createZip, readZip, type InflateRawFn, type ZipEntryInput } from './zip'

export const ORA_MIMETYPE = 'image/openraster'

export type OraLayerInput = {
  layer: Layer
  pngBytes: Uint8Array
  offsetX?: number
  offsetY?: number
}

export type OraDocumentInput = {
  width: number
  height: number
  dpi: number
  layers: OraLayerInput[]
  activeLayerId: string
  activeBrushId: BrushKind
  mergedPng: Uint8Array
  thumbnailPng: Uint8Array
  appVersion?: string
}

export type OraParsedLayer = {
  layer: Layer
  pngBytes: Uint8Array
  offsetX: number
  offsetY: number
}

export type OraParsedDocument = {
  width: number
  height: number
  dpi: number
  layers: OraParsedLayer[]
  activeLayerId: string
  activeBrushId?: BrushKind
}

type AveOraLayerMeta = {
  id: string
  src: string
  locked?: boolean
  alphaLock?: boolean
  clippingMask?: boolean
}

type AveOraMeta = {
  formatVersion: 1
  appVersion?: string
  dpi?: number
  activeLayerId?: string
  activeBrushId?: BrushKind
  layers?: AveOraLayerMeta[]
}

type ParsedStackLayer = {
  name: string
  src: string
  x: number
  y: number
  opacity: number
  visible: boolean
  locked: boolean
  blendMode: BlendMode
}

export type ParsedStackXml = {
  width: number
  height: number
  dpi: number
  /** Stored bottom-to-top to match Ave's internal layer stack ordering. */
  layers: ParsedStackLayer[]
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8')

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function unescapeXml(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (full, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&'
        case 'lt':
          return '<'
        case 'gt':
          return '>'
        case 'quot':
          return '"'
        case 'apos':
          return "'"
        default:
          if (entity.startsWith('#x')) {
            const code = Number.parseInt(entity.slice(2), 16)
            return Number.isFinite(code) ? String.fromCodePoint(code) : full
          }
          if (entity.startsWith('#')) {
            const code = Number.parseInt(entity.slice(1), 10)
            return Number.isFinite(code) ? String.fromCodePoint(code) : full
          }
          return full
      }
    },
  )
}

function formatOpacity(opacity: number): string {
  const clamped = clamp(opacity, 0, 1)
  return Number(clamped.toFixed(4)).toString()
}

function layerFilePath(index: number): string {
  const padded = String(index + 1).padStart(3, '0')
  return `data/layer-${padded}.png`
}

function blendModeToCompositeOp(blendMode: BlendMode): string {
  return blendMode === 'multiply' ? 'svg:multiply' : 'svg:src-over'
}

function compositeOpToBlendMode(compositeOp: string | undefined): BlendMode {
  return compositeOp === 'svg:multiply' ? 'multiply' : 'normal'
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const regex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(attrText)) !== null) {
    const key = match[1]
    const rawVal = match[2] ?? match[3] ?? ''
    attrs[key] = unescapeXml(rawVal)
  }
  return attrs
}

function parseOptionalNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

function parsePositiveDimension(raw: string | undefined, label: string): number {
  if (!raw) {
    throw new Error(`OpenRaster stack.xml içinde "${label}" boyutu eksik.`)
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`OpenRaster stack.xml içinde geçersiz "${label}" boyutu: ${raw}.`)
  }
  return clamp(Math.round(n), 1, MAX_CANVAS_DIMENSION)
}

function isValidBrushKind(value: unknown): value is BrushKind {
  return (
    typeof value === 'string' &&
    DEFAULT_BRUSH_PRESETS.some((preset) => preset.id === value)
  )
}

/** Builds OpenRaster 0.0.5 stack.xml (layer order written top-to-bottom per spec). */
export function buildStackXml(
  width: number,
  height: number,
  dpi: number,
  layersBottomToTop: Array<{ layer: Layer; src: string; offsetX?: number; offsetY?: number }>,
): string {
  const w = clamp(Math.round(width) || DEFAULT_CANVAS_WIDTH, 1, MAX_CANVAS_DIMENSION)
  const h = clamp(Math.round(height) || DEFAULT_CANVAS_HEIGHT, 1, MAX_CANVAS_DIMENSION)
  const resolvedDpi = Number.isFinite(dpi) && dpi > 0 ? Math.round(dpi) : DEFAULT_DOCUMENT_DPI

  // OpenRaster <stack> stores top layer first; Ave stores bottom layer first.
  const topToBottom = [...layersBottomToTop].reverse()
  const layerLines = topToBottom.map(({ layer, src, offsetX, offsetY }) => {
    const visibility = layer.visible ? 'visible' : 'hidden'
    const compositeOp = blendModeToCompositeOp(layer.blendMode)
    const lockAttr = layer.locked ? ' edit-locked="true"' : ''
    const ox = Math.round(offsetX ?? 0)
    const oy = Math.round(offsetY ?? 0)
    return `    <layer name="${escapeXml(layer.name)}" src="${escapeXml(src)}" x="${ox}" y="${oy}" opacity="${formatOpacity(layer.opacity)}" visibility="${visibility}" composite-op="${compositeOp}"${lockAttr} />`
  })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<image version="0.0.5" w="${w}" h="${h}" xres="${resolvedDpi}" yres="${resolvedDpi}">`,
    '  <stack>',
    ...layerLines,
    '  </stack>',
    '</image>',
    '',
  ].join('\n')
}

/** Parses OpenRaster stack.xml into bottom-to-top layers and document metrics. */
export function parseStackXml(xml: string): ParsedStackXml {
  const cleaned = xml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')

  const tagRegex = /<\s*(\/?)\s*([A-Za-z_][\w:.-]*)([^>]*?)(\/?)\s*>/g
  let imageFound = false
  let width = 0
  let height = 0
  let dpi = DEFAULT_DOCUMENT_DPI

  const stackStates: Array<{ opacity: number; visible: boolean }> = []
  const topToBottom: ParsedStackLayer[] = []

  let match: RegExpExecArray | null
  while ((match = tagRegex.exec(cleaned)) !== null) {
    const isClosing = match[1] === '/'
    const tagName = match[2]
    const attrText = match[3] ?? ''
    const isSelfClosing = match[4] === '/'

    if (tagName === 'image' && !isClosing) {
      const attrs = parseAttributes(attrText)
      width = parsePositiveDimension(attrs.w, 'w')
      height = parsePositiveDimension(attrs.h, 'h')
      const xres = parseOptionalNumber(attrs.xres ?? attrs.yres, DEFAULT_DOCUMENT_DPI)
      dpi = xres > 0 ? Math.round(xres) : DEFAULT_DOCUMENT_DPI
      imageFound = true
      continue
    }

    if (tagName === 'stack') {
      if (isClosing) {
        stackStates.pop()
      } else if (!isSelfClosing) {
        const attrs = parseAttributes(attrText)
        const parent = stackStates[stackStates.length - 1]
        const groupOpacity = clamp(parseOptionalNumber(attrs.opacity, 1), 0, 1)
        const groupVisible = attrs.visibility !== 'hidden'
        stackStates.push({
          opacity: (parent ? parent.opacity : 1) * groupOpacity,
          visible: (parent ? parent.visible : true) && groupVisible,
        })
      }
      continue
    }

    if (tagName === 'layer' && !isClosing) {
      const attrs = parseAttributes(attrText)
      if (!attrs.src) continue
      const parent = stackStates[stackStates.length - 1]
      const layerOpacity = clamp(parseOptionalNumber(attrs.opacity, 1), 0, 1)
      const layerVisible = attrs.visibility !== 'hidden'
      topToBottom.push({
        name: attrs.name?.trim() || `Katman ${topToBottom.length + 1}`,
        src: attrs.src.replace(/^\.\//, ''),
        x: Math.round(parseOptionalNumber(attrs.x, 0)),
        y: Math.round(parseOptionalNumber(attrs.y, 0)),
        opacity: clamp((parent ? parent.opacity : 1) * layerOpacity, 0, 1),
        visible: (parent ? parent.visible : true) && layerVisible,
        locked: attrs['edit-locked'] === 'true',
        blendMode: compositeOpToBlendMode(attrs['composite-op']),
      })
    }
  }

  if (!imageFound) {
    throw new Error('OpenRaster stack.xml içinde <image> etiketi bulunamadı.')
  }

  // Convert OpenRaster top-to-bottom order back into Ave's bottom-to-top array.
  return {
    width,
    height,
    dpi,
    layers: topToBottom.reverse(),
  }
}

/** Encodes document layers, thumbnails, XML manifest, and Ave metadata into an `.ora` ZIP. */
export function encodeOra(doc: OraDocumentInput): Uint8Array {
  const layerEntries = doc.layers.map((item, idx) => ({
    layer: item.layer,
    pngBytes: item.pngBytes,
    src: layerFilePath(idx),
    offsetX: item.offsetX,
    offsetY: item.offsetY,
  }))

  const stackXml = buildStackXml(
    doc.width,
    doc.height,
    doc.dpi,
    layerEntries.map(({ layer, src, offsetX, offsetY }) => ({ layer, src, offsetX, offsetY })),
  )

  const aveMeta: AveOraMeta = {
    formatVersion: 1,
    appVersion: doc.appVersion ?? '0.8.0',
    dpi: doc.dpi,
    activeLayerId: doc.activeLayerId,
    activeBrushId: doc.activeBrushId,
    layers: layerEntries.map(({ layer, src }) => ({
      id: layer.id,
      src,
      locked: layer.locked,
      alphaLock: Boolean(layer.alphaLock),
      clippingMask: Boolean(layer.clippingMask),
    })),
  }

  const zipEntries: ZipEntryInput[] = [
    // OpenRaster specification requires `mimetype` first and uncompressed (STORED).
    { name: 'mimetype', data: textEncoder.encode(ORA_MIMETYPE) },
    { name: 'stack.xml', data: textEncoder.encode(stackXml) },
    ...layerEntries.map(({ src, pngBytes }) => ({ name: src, data: pngBytes })),
    { name: 'mergedimage.png', data: doc.mergedPng },
    { name: 'Thumbnails/thumbnail.png', data: doc.thumbnailPng },
    { name: 'ave-meta.json', data: textEncoder.encode(JSON.stringify(aveMeta, null, 2)) },
  ]

  return createZip(zipEntries)
}

/** Decodes an `.ora` archive into canvas dimensions, ordered layers, and optional Ave metadata. */
export async function decodeOra(
  bytes: Uint8Array,
  inflateRaw?: InflateRawFn,
): Promise<OraParsedDocument> {
  const archive = await readZip(bytes, inflateRaw)
  const stackBytes = archive.get('stack.xml')
  if (!stackBytes) {
    throw new Error('Geçersiz OpenRaster (.ora) dosyası: stack.xml bulunamadı.')
  }

  const parsedStack = parseStackXml(textDecoder.decode(stackBytes))

  let aveMeta: AveOraMeta | null = null
  const metaBytes = archive.get('ave-meta.json')
  if (metaBytes) {
    try {
      aveMeta = JSON.parse(textDecoder.decode(metaBytes)) as AveOraMeta
    } catch {
      aveMeta = null
    }
  }

  const metaBySrc = new Map<string, AveOraLayerMeta>()
  const usedIds = new Set<string>()
  if (aveMeta?.layers) {
    for (const entry of aveMeta.layers) {
      if (entry && typeof entry.src === 'string' && typeof entry.id === 'string') {
        metaBySrc.set(entry.src.replace(/^\.\//, ''), entry)
      }
    }
  }

  const parsedLayers: OraParsedLayer[] = []
  for (let i = 0; i < parsedStack.layers.length; i++) {
    const stackLayer = parsedStack.layers[i]
    const pngBytes = archive.get(stackLayer.src)
    if (!pngBytes || pngBytes.length === 0) {
      continue
    }

    const metaMatch = metaBySrc.get(stackLayer.src)
    let id =
      metaMatch?.id && !usedIds.has(metaMatch.id)
        ? metaMatch.id
        : `layer-${i + 1}`
    while (usedIds.has(id)) {
      id = `${id}-${i + 1}`
    }
    usedIds.add(id)

    parsedLayers.push({
      layer: {
        id,
        name: stackLayer.name,
        visible: stackLayer.visible,
        locked: stackLayer.locked || Boolean(metaMatch?.locked),
        alphaLock: Boolean(metaMatch?.alphaLock),
        clippingMask: i > 0 && Boolean(metaMatch?.clippingMask),
        opacity: stackLayer.opacity,
        blendMode: stackLayer.blendMode,
      },
      pngBytes,
      offsetX: stackLayer.x,
      offsetY: stackLayer.y,
    })
  }

  if (parsedLayers.length === 0) {
    const fallbackPng = archive.get('mergedimage.png')
    if (!fallbackPng || fallbackPng.length === 0) {
      throw new Error('OpenRaster (.ora) dosyasında okunabilir katman bulunamadı.')
    }
    parsedLayers.push({
      layer: {
        id: 'layer-1',
        name: 'Katman 1',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
      },
      pngBytes: fallbackPng,
      offsetX: 0,
      offsetY: 0,
    })
  }

  const candidateActiveId = aveMeta?.activeLayerId
  const activeLayerId =
    candidateActiveId && parsedLayers.some((item) => item.layer.id === candidateActiveId)
      ? candidateActiveId
      : parsedLayers[parsedLayers.length - 1].layer.id

  const dpi =
    typeof aveMeta?.dpi === 'number' && Number.isFinite(aveMeta.dpi) && aveMeta.dpi > 0
      ? Math.round(aveMeta.dpi)
      : parsedStack.dpi

  return {
    width: parsedStack.width,
    height: parsedStack.height,
    dpi,
    layers: parsedLayers,
    activeLayerId,
    activeBrushId: isValidBrushKind(aveMeta?.activeBrushId)
      ? aveMeta.activeBrushId
      : undefined,
  }
}
