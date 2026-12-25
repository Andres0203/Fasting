/**
 * A plain text PDF written by hand: titles, headings and wrapped paragraphs on A4.
 * It uses the built-in Helvetica, so nothing is downloaded and it works offline.
 */
export type Block = { style: 'title' | 'heading' | 'text' | 'item'; text: string }

const styles = {
  title: { size: 18, font: 'F2', before: 0, indent: 0 },
  heading: { size: 13, font: 'F2', before: 12, indent: 0 },
  text: { size: 10, font: 'F1', before: 4, indent: 0 },
  item: { size: 10, font: 'F1', before: 2, indent: 12 },
} as const
const width = 595
const height = 842
const margin = 50

// The few characters of Spanish typing that sit outside Latin-1 in WinAnsi.
const winAnsi: Record<string, number> = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151 }
const encode = (text: string) => [...text.normalize('NFC').replace(/→/g, '->').replace(/\s+/g, ' ')].map(char => {
  const code = winAnsi[char] ?? char.codePointAt(0)!
  return String.fromCharCode(code >= 32 && code <= 255 ? code : 63)
}).join('')
const escape = (text: string) => text.replace(/[\\()]/g, '\\$&')

/** Breaks on spaces, and inside a word only when it cannot fit a line. */
export function wrap(text: string, limit: number) {
  const lines: string[] = []
  let line = ''
  for (let word of text.split(' ').filter(Boolean)) {
    while (word.length > limit) {
      if (line) { lines.push(line); line = '' }
      lines.push(word.slice(0, limit))
      word = word.slice(limit)
    }
    if (line && line.length + 1 + word.length > limit) { lines.push(line); line = '' }
    line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines
}

export function textPdf(blocks: readonly Block[]): Uint8Array<ArrayBuffer> {
  const pages: string[][] = [[]]
  let y = height - margin
  for (const block of blocks) {
    const { size, font, before, indent } = styles[block.style]
    // 0.55 of the size is wider than the average Helvetica letter, so lines stay inside.
    const lines = wrap(encode(block.text), Math.floor((width - 2 * margin - indent) / (size * 0.55)))
    y -= before
    // A heading is not left alone at the bottom of a page.
    if (block.style === 'heading' && y < margin + 60) { pages.push([]); y = height - margin }
    for (const line of lines) {
      if (y - size < margin) { pages.push([]); y = height - margin }
      y -= size * 1.35
      pages.at(-1)!.push(`BT /${font} ${size} Tf ${margin + indent} ${y.toFixed(1)} Td (${escape(line)}) Tj ET`)
    }
  }

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    ...pages.flatMap((page, index) => {
      const footer = `BT /F1 8 Tf ${margin} 30 Td (${encode(`Página ${index + 1} de ${pages.length}`)}) Tj ET`
      const content = [...page, footer].join('\n')
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ]
    }),
  ]
  let file = '%PDF-1.4\n'
  const offsets = objects.map((body, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`
  // Every character is a single byte, so the offsets above are byte offsets.
  return Uint8Array.from(file, char => char.charCodeAt(0))
}
