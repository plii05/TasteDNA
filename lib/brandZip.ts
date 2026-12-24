// PNG files are already compressed. ZIP method 0 keeps the original blobs
// intact and avoids a second in-memory copy of all full-resolution images.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let code = i
  for (let bit = 0; bit < 8; bit++) code = (code >>> 1) ^ (code & 1 ? 0xedb88320 : 0)
  return code >>> 0
})
async function checksum(data: Blob) {
  let crc = 0xffffffff
  const reader = data.stream().getReader()
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      for (const byte of chunk.value) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
    }
  } finally {
    reader.releaseLock()
  }
  return (crc ^ 0xffffffff) >>> 0
}

function header(name: Uint8Array, size: number, crc: number, offset?: number) {
  const central = offset !== undefined
  const fixed = central ? 46 : 30
  const bytes = new Uint8Array(fixed + name.length)
  const fields = new DataView(bytes.buffer)
  fields.setUint32(0, central ? 0x02014b50 : 0x04034b50, true)
  if (central) {
    fields.setUint16(4, 20, true)
    fields.setUint32(42, offset, true)
  }
  const base = central ? 6 : 4
  fields.setUint16(base, 20, true)
  fields.setUint16(base + 2, 0x800, true) // UTF-8 filename
  fields.setUint16(base + 8, 0x21, true) // 1980-01-01, first representable DOS date
  fields.setUint32(base + 10, crc, true)
  fields.setUint32(base + 14, size, true)
  fields.setUint32(base + 18, size, true)
  fields.setUint16(base + 22, name.length, true)
  bytes.set(name, fixed)
  return bytes
}

export async function brandZip(entries: { name: string; data: Blob }[]): Promise<Blob> {
  if (!entries.length || entries.length >= 65535) throw new RangeError('Unsupported file count')
  const names = new Set<string>()
  let length = 22
  const files = entries.map(({ name, data }) => {
    if (
      !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/u.test(name) ||
      name.endsWith('.') ||
      names.has(name.toLowerCase())
    )
      throw new Error('Invalid or duplicate archive filename')
    names.add(name.toLowerCase())
    length += 30 + 46 + name.length * 2 + data.size
    if (length >= 0xffffffff) throw new RangeError('Archive exceeds ZIP32 limits')
    return { name: new TextEncoder().encode(name), data }
  })
  const parts: BlobPart[] = [],
    directory: BlobPart[] = []
  let offset = 0,
    directorySize = 0
  for (const { name, data } of files) {
    const crc = await checksum(data)
    const local = header(name, data.size, crc)
    const central = header(name, data.size, crc, offset)
    parts.push(local, data)
    directory.push(central)
    offset += local.byteLength + data.size
    directorySize += central.byteLength
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end], { type: 'application/zip' })
}
