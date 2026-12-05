import * as ort from 'onnxruntime-web'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { resampleRgbaLanczos, type UpscaleFactor, type UpscaleResult } from '@/domain'

export type AiUpscaleModel = 'ai-anime' | 'ai-photo'
export type AiUpscaleBackend = 'webgpu' | 'wasm'

export type AiUpscaleOptions = {
  onProgress?: (pct: number) => void
  signal?: AbortSignal
}

const MODEL_PATHS: Record<AiUpscaleModel, string> = {
  'ai-anime': '/models/realesr-animevideov3.onnx',
  'ai-photo': '/models/realesr-general-x4v3.onnx',
}

const TILE_SIZE = 96
const TILE_PAD = 8

let ortConfigured = false
const modelBackends = new Map<AiUpscaleModel, AiUpscaleBackend>()
const forceWasmModels = new Set<AiUpscaleModel>(['ai-anime'])
const sessionCache = new Map<AiUpscaleModel, Promise<ort.InferenceSession>>()

function configureOrtEnv() {
  if (ortConfigured) return
  ortConfigured = true
  // Supplying only `{ wasm }` keeps ort's embedded JSEP JS module active, while Vite resolves the single bundled WASM URL directly from `onnxruntime-web` without duplicating `public/ort/`.
  ort.env.wasm.wasmPaths = {
    wasm: ortWasmUrl,
  }
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
}

async function hasWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }
  if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') return false
  try {
    const adapter = await nav.gpu.requestAdapter()
    return Boolean(adapter)
  } catch {
    return false
  }
}

async function getModelSession(model: AiUpscaleModel): Promise<ort.InferenceSession> {
  const existing = sessionCache.get(model)
  if (existing) return existing

  configureOrtEnv()
  const modelUrl = MODEL_PATHS[model]

  const promise = (async () => {
    const canWebGpu = !forceWasmModels.has(model) && (await hasWebGpuAdapter())
    if (canWebGpu) {
      try {
        const session = await ort.InferenceSession.create(modelUrl, {
          executionProviders: ['webgpu'],
        })
        modelBackends.set(model, 'webgpu')
        return session
      } catch {
        // Fall back to CPU SIMD WASM cleanly.
      }
    }

    const wasmSession = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ['wasm'],
    })
    modelBackends.set(model, 'wasm')
    return wasmSession
  })().catch((err) => {
    sessionCache.delete(model)
    throw err
  })

  sessionCache.set(model, promise)
  return promise
}

export function getAiUpscalerBackend(model?: AiUpscaleModel): AiUpscaleBackend | null {
  if (model) return modelBackends.get(model) ?? null
  return modelBackends.values().next().value ?? null
}

export async function isAiModelAvailable(model: AiUpscaleModel): Promise<boolean> {
  try {
    const res = await fetch(MODEL_PATHS[model], { method: 'HEAD' })
    return res.ok
  } catch {
    return false
  }
}

function dilateTransparentRgb(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  passes = 4,
): Uint8ClampedArray {
  let cur = new Uint8ClampedArray(pixels)
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8ClampedArray(cur)
    let changed = false
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - 1)
      const y1 = Math.min(height - 1, y + 1)
      for (let x = 0; x < width; x++) {
        const off = (y * width + x) * 4
        if (cur[off + 3] > 0) continue

        const x0 = Math.max(0, x - 1)
        const x1 = Math.min(width - 1, x + 1)
        let sumR = 0
        let sumG = 0
        let sumB = 0
        let count = 0
        for (let ny = y0; ny <= y1; ny++) {
          const row = ny * width
          for (let nx = x0; nx <= x1; nx++) {
            const nOff = (row + nx) * 4
            if (cur[nOff + 3] > 0) {
              sumR += cur[nOff]
              sumG += cur[nOff + 1]
              sumB += cur[nOff + 2]
              count++
            }
          }
        }
        if (count > 0) {
          next[off] = Math.round(sumR / count)
          next[off + 1] = Math.round(sumG / count)
          next[off + 2] = Math.round(sumB / count)
          next[off + 3] = 255
          changed = true
        }
      }
    }
    cur = next
    if (!changed) break
  }
  return cur
}

function clampByteFloat(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0
  if (v >= 1) return 255
  return Math.round(v * 255)
}

/**
 * Runs local Real-ESRGAN (x4 base model) via overlap tiling with alpha preservation,
 * supersampling back down via Lanczos-3 when target factor is 2x or 3x.
 */
export async function upscaleRgbaAi(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  factor: UpscaleFactor,
  model: AiUpscaleModel,
  options?: AiUpscaleOptions,
): Promise<UpscaleResult> {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const dstW = w * factor
  const dstH = h * factor

  if (pixels.length < w * h * 4) {
    return { width: dstW, height: dstH, pixels: new Uint8ClampedArray(dstW * dstH * 4) }
  }

  if (options?.signal?.aborted) {
    throw new DOMException('İptal edildi', 'AbortError')
  }

  let hasAlpha = false
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 252) {
      hasAlpha = true
      break
    }
  }

  const rgbSource = hasAlpha ? dilateTransparentRgb(pixels, w, h, 4) : pixels
  let session = await getModelSession(model)
  if (options?.signal?.aborted) {
    throw new DOMException('İptal edildi', 'AbortError')
  }

  let inputName = session.inputNames[0] ?? 'input'
  let outputName = session.outputNames[0] ?? 'output'

  const out4W = w * 4
  const out4H = h * 4
  const out4Pixels = new Uint8ClampedArray(out4W * out4H * 4)

  const cols = Math.ceil(w / TILE_SIZE)
  const rows = Math.ceil(h / TILE_SIZE)
  const totalTiles = cols * rows
  let doneTiles = 0
  options?.onProgress?.(0)

  for (let ty = 0; ty < h; ty += TILE_SIZE) {
    const th = Math.min(TILE_SIZE, h - ty)
    const padTop = Math.min(TILE_PAD, ty)
    const padBottom = Math.min(TILE_PAD, h - (ty + th))
    const inH = padTop + th + padBottom

    for (let tx = 0; tx < w; tx += TILE_SIZE) {
      if (options?.signal?.aborted) {
        throw new DOMException('İptal edildi', 'AbortError')
      }

      const tw = Math.min(TILE_SIZE, w - tx)
      const padLeft = Math.min(TILE_PAD, tx)
      const padRight = Math.min(TILE_PAD, w - (tx + tw))
      const inW = padLeft + tw + padRight
      const planeSize = inW * inH

      const inputData = new Float32Array(3 * planeSize)
      const startX = tx - padLeft
      const startY = ty - padTop

      for (let y = 0; y < inH; y++) {
        const sy = Math.min(h - 1, Math.max(0, startY + y))
        const srcRow = sy * w
        const dstRow = y * inW
        for (let x = 0; x < inW; x++) {
          const sx = Math.min(w - 1, Math.max(0, startX + x))
          const sOff = (srcRow + sx) * 4
          const pIdx = dstRow + x
          inputData[pIdx] = rgbSource[sOff] / 255
          inputData[planeSize + pIdx] = rgbSource[sOff + 1] / 255
          inputData[planeSize * 2 + pIdx] = rgbSource[sOff + 2] / 255
        }
      }

      const inputTensor = new ort.Tensor('float32', inputData, [1, 3, inH, inW])
      let results: ort.InferenceSession.OnnxValueMapType | null = null
      let retryResults: ort.InferenceSession.OnnxValueMapType | null = null
      try {
        let outData: Float32Array
        try {
          results = await session.run({ [inputName]: inputTensor })
          outData = results[outputName].data as Float32Array
        } catch (runErr) {
          if (modelBackends.get(model) !== 'webgpu') {
            throw runErr
          }
          // Runtime JSEP kernel failure on WebGPU -> transparently switch this model to WASM.
          forceWasmModels.add(model)
          sessionCache.delete(model)
          session = await getModelSession(model)
          inputName = session.inputNames[0] ?? 'input'
          outputName = session.outputNames[0] ?? 'output'
          retryResults = await session.run({ [inputName]: inputTensor })
          outData = retryResults[outputName].data as Float32Array
        }

        const outTensorW = inW * 4
        const outTensorH = inH * 4
        const outPlane = outTensorW * outTensorH

        const skipX = padLeft * 4
        const skipY = padTop * 4
        const copyW = tw * 4
        const copyH = th * 4
        const dstBaseX = tx * 4
        const dstBaseY = ty * 4

        for (let y = 0; y < copyH; y++) {
          const sRow = (skipY + y) * outTensorW
          const dRow = (dstBaseY + y) * out4W
          for (let x = 0; x < copyW; x++) {
            const pIdx = sRow + skipX + x
            const dOff = (dRow + dstBaseX + x) * 4
            out4Pixels[dOff] = clampByteFloat(outData[pIdx])
            out4Pixels[dOff + 1] = clampByteFloat(outData[outPlane + pIdx])
            out4Pixels[dOff + 2] = clampByteFloat(outData[outPlane * 2 + pIdx])
            out4Pixels[dOff + 3] = 255
          }
        }
      } finally {
        inputTensor.dispose?.()
        if (results && results[outputName]) {
          results[outputName].dispose?.()
        }
        if (retryResults && retryResults[outputName]) {
          retryResults[outputName].dispose?.()
        }
      }

      doneTiles++
      options?.onProgress?.(Math.min(95, Math.round((doneTiles / totalTiles) * 95)))
      // Yield to keep UI responsive and allow modal cancellation between tiles.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  if (hasAlpha) {
    const alphaSrc = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      const off = i * 4
      const a = pixels[off + 3]
      alphaSrc[off] = a
      alphaSrc[off + 1] = a
      alphaSrc[off + 2] = a
      alphaSrc[off + 3] = 255
    }
    const upAlpha = resampleRgbaLanczos(alphaSrc, w, h, out4W, out4H)
    for (let i = 0; i < out4W * out4H; i++) {
      const off = i * 4
      const a = upAlpha[off]
      out4Pixels[off + 3] = a
      if (a === 0) {
        out4Pixels[off] = 0
        out4Pixels[off + 1] = 0
        out4Pixels[off + 2] = 0
      }
    }
  }

  options?.onProgress?.(100)
  if (factor === 4) {
    return { width: out4W, height: out4H, pixels: out4Pixels }
  }

  const downsampled = resampleRgbaLanczos(out4Pixels, out4W, out4H, dstW, dstH)
  return { width: dstW, height: dstH, pixels: downsampled }
}
