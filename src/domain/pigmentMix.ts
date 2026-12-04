function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

function srgbByteToLinear(c: number): number {
  const s = Math.max(0, Math.min(1, c / 255))
  const lin = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  // Floor avoids infinite K/S absorption singularities while preserving low-channel ratios
  return Math.max(0.008, Math.min(0.996, lin))
}

function linearToSrgbByte(lin: number): number {
  const c = Math.max(0, Math.min(1, lin))
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
  return clampByte(s * 255)
}

function reflToKS(r: number): number {
  const d = 1 - r
  return (d * d) / (2 * r)
}

function ksToRefl(ks: number): number {
  return 1 + ks - Math.sqrt(ks * ks + 2 * ks)
}

/**
 * Optical Kubelka-Munk pigment mixing between destination and source sRGB colors.
 * Yellow + Blue mixes naturally into vibrant Green rather than muddy grey.
 * Pure TypeScript (zero DOM/React/Tauri dependencies).
 */
export function mixPigmentRgb(
  dstR: number,
  dstG: number,
  dstB: number,
  srcR: number,
  srcG: number,
  srcB: number,
  t: number,
): [number, number, number] {
  const w = Math.max(0, Math.min(1, t))
  if (w <= 0.001) return [clampByte(dstR), clampByte(dstG), clampByte(dstB)]
  if (w >= 0.999) return [clampByte(srcR), clampByte(srcG), clampByte(srcB)]

  const inv = 1 - w
  const dr = srgbByteToLinear(dstR)
  const dg = srgbByteToLinear(dstG)
  const db = srgbByteToLinear(dstB)
  const sr = srgbByteToLinear(srcR)
  const sg = srgbByteToLinear(srcG)
  const sb = srgbByteToLinear(srcB)

  const ksR = reflToKS(dr) * inv + reflToKS(sr) * w
  const ksG = reflToKS(dg) * inv + reflToKS(sg) * w
  const ksB = reflToKS(db) * inv + reflToKS(sb) * w

  return [
    linearToSrgbByte(ksToRefl(ksR)),
    linearToSrgbByte(ksToRefl(ksG)),
    linearToSrgbByte(ksToRefl(ksB)),
  ]
}

/**
 * Composites source RGBA (`0..255`) over destination RGBA using Porter-Duff alpha
 * combined with Kubelka-Munk optical pigment mixing on overlapping coverage.
 */
export function blendPigmentPixel(
  dstR: number,
  dstG: number,
  dstB: number,
  dstA: number,
  srcR: number,
  srcG: number,
  srcB: number,
  srcA: number,
): [number, number, number, number] {
  if (srcA <= 0) return [dstR, dstG, dstB, dstA]
  if (dstA <= 1) return [srcR, srcG, srcB, srcA]

  const sa = Math.min(1, srcA / 255)
  const da = Math.min(1, dstA / 255)
  const outA = sa + da * (1 - sa)
  if (outA <= 1e-4) return [0, 0, 0, 0]

  // Weight of pigment-mixed overlap vs unoccluded source stroke on transparent fringes
  const overlapW = (da * sa) / outA
  const pureSrcW = (sa * (1 - da)) / outA
  const pureDstW = (da * (1 - sa)) / outA

  // Mix pigment slightly favoring source density at overlap
  const mixRatio = sa / (sa + da * (1 - sa) + 1e-6)
  const [mr, mg, mb] = mixPigmentRgb(dstR, dstG, dstB, srcR, srcG, srcB, mixRatio)

  // Weighted color combination between overlap pigment mix, exposed src, and exposed dst
  const wSum = overlapW + pureSrcW + pureDstW || 1
  const outR = (mr * overlapW + srcR * pureSrcW + dstR * pureDstW) / wSum
  const outG = (mg * overlapW + srcG * pureSrcW + dstG * pureDstW) / wSum
  const outB = (mb * overlapW + srcB * pureSrcW + dstB * pureDstW) / wSum

  return [clampByte(outR), clampByte(outG), clampByte(outB), clampByte(outA * 255)]
}
