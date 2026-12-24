/**
 * Use each JPEG verbatim as a PDF image. Blob composition keeps the compressed
 * bytes out of JS strings, and lets the caller render one canvas at a time.
 */
type Pages = Iterable<HTMLCanvasElement> | AsyncIterable<HTMLCanvasElement>

export async function pdfBlob(canvases: Pages) {
  const parts: BlobPart[] = []
  const offsets: number[] = []
  let length = 0
  function append(part: string | Blob) {
    // The PDF instructions are strictly ASCII. Image data is measured in bytes.
    parts.push(part)
    length += typeof part === 'string' ? part.length : part.size
  }
  function start(id: number, value: string) {
    offsets[id] = length
    append(id + ' 0 obj\n' + value)
  }
  append('%PDF-1.4\n')
  append(new Blob([new Uint8Array([37, 226, 227, 207, 211, 10])]))
  start(1, '<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  const kids: string[] = []
  for await (const canvas of canvases) {
    const { width, height } = canvas
    if (!width || !height) throw new Error('Empty page')
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob?.size && blob.type === 'image/jpeg'
            ? resolve(blob)
            : reject(new Error('Cannot encode page')),
        'image/jpeg',
        0.92,
      ),
    )
    const page = 3 + kids.length * 3
    kids.push(page + ' 0 R')
    // Preserve the full poster, at 192 pixels per inch.
    const w = width * 0.375,
      h = height * 0.375
    start(
      page,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        w +
        ' ' +
        h +
        '] /Resources << /XObject << /Photo ' +
        (page + 2) +
        ' 0 R >> >> /Contents ' +
        (page + 1) +
        ' 0 R >>\nendobj\n',
    )
    const draw = 'q\n' + w + ' 0 0 ' + h + ' 0 0 cm\n/Photo Do\nQ\n'
    start(page + 1, '<< /Length ' + draw.length + ' >>\nstream\n' + draw + 'endstream\nendobj\n')
    start(
      page + 2,
      '<< /Type /XObject /Subtype /Image /Width ' +
        width +
        ' /Height ' +
        height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        jpeg.size +
        ' >>\nstream\n',
    )
    append(jpeg)
    append('\nendstream\nendobj\n')
  }
  if (!kids.length) throw new Error('No PDF pages')
  start(2, '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') + '] >>\nendobj\n')
  const xref = length
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n')
  append(
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n',
  )
  return new Blob(parts, { type: 'application/pdf' })
}

export async function downloadPDF(canvases: Pages, title: string): Promise<void> {
  savePDF(await pdfBlob(canvases), title)
}

export function savePDF(blob: Blob, title: string) {
  const link = document.createElement('a')
  link.download =
    'TasteDNA-' + (title.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Collection') + '.pdf'
  link.href = URL.createObjectURL(blob)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
