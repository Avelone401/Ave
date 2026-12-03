export type ZipEntryInput = {
  name: string
  data: Uint8Array
}

export type InflateRawFn = (compressed: Uint8Array) => Promise<Uint8Array>

const LOCAL_FILE_HEADER_SIG = 0x04034b50
const CENTRAL_DIR_HEADER_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const UTF8_FLAG = 0x0800
const METHOD_STORED = 0
const METHOD_DEFLATE = 8

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8')

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

/** Computes standard IEEE 802.3 CRC-32 checksum over bytes. */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function getDosDateTime(date = new Date()): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear()) - 1980
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = Math.floor(date.getSeconds() / 2)
  return {
    time: ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f),
    date: ((year & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f),
  }
}

/** Creates an uncompressed (STORED) ZIP archive preserving exact entry order. */
export function createZip(entries: ZipEntryInput[]): Uint8Array {
  const { time: dosTime, date: dosDate } = getDosDateTime()

  const prepared = entries.map((entry) => {
    const nameBytes = textEncoder.encode(entry.name)
    const checksum = crc32(entry.data)
    return {
      nameBytes,
      data: entry.data,
      checksum,
      localHeaderSize: 30 + nameBytes.length,
      centralHeaderSize: 46 + nameBytes.length,
    }
  })

  let localTotal = 0
  let centralTotal = 0
  for (const item of prepared) {
    localTotal += item.localHeaderSize + item.data.length
    centralTotal += item.centralHeaderSize
  }

  const totalSize = localTotal + centralTotal + 22
  const out = new Uint8Array(totalSize)
  const view = new DataView(out.buffer)

  let offset = 0
  const localOffsets: number[] = []

  for (const item of prepared) {
    localOffsets.push(offset)
    view.setUint32(offset, LOCAL_FILE_HEADER_SIG, true)
    view.setUint16(offset + 4, 20, true) // version needed: 2.0
    view.setUint16(offset + 6, UTF8_FLAG, true)
    view.setUint16(offset + 8, METHOD_STORED, true)
    view.setUint16(offset + 10, dosTime, true)
    view.setUint16(offset + 12, dosDate, true)
    view.setUint32(offset + 14, item.checksum, true)
    view.setUint32(offset + 18, item.data.length, true)
    view.setUint32(offset + 22, item.data.length, true)
    view.setUint16(offset + 26, item.nameBytes.length, true)
    view.setUint16(offset + 28, 0, true) // extra length
    out.set(item.nameBytes, offset + 30)
    offset += item.localHeaderSize
    out.set(item.data, offset)
    offset += item.data.length
  }

  const centralDirOffset = offset
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i]
    const localOffset = localOffsets[i]
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIG, true)
    view.setUint16(offset + 4, 20, true) // version made by
    view.setUint16(offset + 6, 20, true) // version needed
    view.setUint16(offset + 8, UTF8_FLAG, true)
    view.setUint16(offset + 10, METHOD_STORED, true)
    view.setUint16(offset + 12, dosTime, true)
    view.setUint16(offset + 14, dosDate, true)
    view.setUint32(offset + 16, item.checksum, true)
    view.setUint32(offset + 20, item.data.length, true)
    view.setUint32(offset + 24, item.data.length, true)
    view.setUint16(offset + 28, item.nameBytes.length, true)
    view.setUint16(offset + 30, 0, true) // extra length
    view.setUint16(offset + 32, 0, true) // comment length
    view.setUint16(offset + 34, 0, true) // disk number start
    view.setUint16(offset + 36, 0, true) // internal attrs
    view.setUint32(offset + 38, 0, true) // external attrs
    view.setUint32(offset + 42, localOffset, true)
    out.set(item.nameBytes, offset + 46)
    offset += item.centralHeaderSize
  }

  view.setUint32(offset, EOCD_SIG, true)
  view.setUint16(offset + 4, 0, true)
  view.setUint16(offset + 6, 0, true)
  view.setUint16(offset + 8, prepared.length, true)
  view.setUint16(offset + 10, prepared.length, true)
  view.setUint32(offset + 12, centralTotal, true)
  view.setUint32(offset + 16, centralDirOffset, true)
  view.setUint16(offset + 20, 0, true)

  return out
}

function findEocdOffset(view: DataView, byteLength: number): number {
  const minOffset = Math.max(0, byteLength - 65557)
  for (let i = byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      const commentLen = view.getUint16(i + 20, true)
      if (i + 22 + commentLen === byteLength) {
        return i
      }
    }
  }
  return -1
}

/** Reads a ZIP archive (supports STORED and DEFLATE via optional inflateRaw callback). */
export async function readZip(
  bytes: Uint8Array,
  inflateRaw?: InflateRawFn,
): Promise<Map<string, Uint8Array>> {
  if (bytes.length < 22) {
    throw new Error('Geçersiz ZIP arşivi: dosya çok kısa.')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocdOffset = findEocdOffset(view, bytes.length)
  if (eocdOffset < 0) {
    throw new Error('Geçersiz ZIP arşivi: merkez dizin sonu bulunamadı.')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const centralDirOffset = view.getUint32(eocdOffset + 16, true)
  if (centralDirOffset >= bytes.length) {
    throw new Error('Geçersiz ZIP arşivi: merkez dizin konumu hatalı.')
  }

  const entries = new Map<string, Uint8Array>()
  let cursor = centralDirOffset

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== CENTRAL_DIR_HEADER_SIG) {
      throw new Error('Geçersiz ZIP arşivi: merkez dizin kaydı bozuk.')
    }

    const compressionMethod = view.getUint16(cursor + 10, true)
    const expectedCrc = view.getUint32(cursor + 16, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const localHeaderOffset = view.getUint32(cursor + 42, true)

    const nameStart = cursor + 46
    const nameEnd = nameStart + nameLen
    if (nameEnd + extraLen + commentLen > bytes.length) {
      throw new Error('Geçersiz ZIP arşivi: dosya adı sınır dışında.')
    }
    const name = textDecoder.decode(bytes.subarray(nameStart, nameEnd))
    cursor = nameEnd + extraLen + commentLen

    if (
      localHeaderOffset + 30 > bytes.length ||
      view.getUint32(localHeaderOffset, true) !== LOCAL_FILE_HEADER_SIG
    ) {
      throw new Error(`Geçersiz ZIP arşivi: "${name}" yerel başlığı bozuk.`)
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > bytes.length) {
      throw new Error(`Geçersiz ZIP arşivi: "${name}" verisi kesik.`)
    }

    const payload = bytes.subarray(dataStart, dataEnd)
    let uncompressed: Uint8Array
    if (compressionMethod === METHOD_STORED) {
      uncompressed = new Uint8Array(payload)
    } else if (compressionMethod === METHOD_DEFLATE) {
      if (!inflateRaw) {
        throw new Error(`Sıkıştırılmış ZIP girdisi ("${name}") için açıcı sağlanmadı.`)
      }
      uncompressed = await inflateRaw(payload)
    } else {
      throw new Error(
        `Desteklenmeyen ZIP sıkıştırma yöntemi (${compressionMethod}) — "${name}".`,
      )
    }

    if (expectedCrc !== 0) {
      const actualCrc = crc32(uncompressed)
      if (actualCrc !== expectedCrc) {
        throw new Error(`ZIP CRC doğrulaması başarısız: "${name}".`)
      }
    }

    entries.set(name, uncompressed)
  }

  return entries
}
