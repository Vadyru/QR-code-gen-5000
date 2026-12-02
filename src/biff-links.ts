import { CFB } from 'xlsx'

type Link = { row: number; column: number; url: string }

const hrefRecord = 0x01b8
const hyperlinkGuid = [0xd0, 0xc9, 0xea, 0x79, 0xf9, 0xba, 0xce, 0x11, 0x8c, 0x82, 0, 0xaa, 0, 0x4b, 0xa9, 0x0b]
const urlMonikerGuid = [0xe0, 0xc9, 0xea, 0x79, 0xf9, 0xba, 0xce, 0x11, 0x8c, 0x82, 0, 0xaa, 0, 0x4b, 0xa9, 0x0b]

function hyperlinkRecord({ row, column, url }: Link) {
  // MS-XLS HLink with a URL moniker and an optional location for the fragment.
  const hash = url.indexOf('#')
  const target = hash === -1 ? url : url.slice(0, hash)
  const fragment = hash === -1 ? '' : url.slice(hash + 1)
  const targetBytes = 2 * (target.length + 1)
  const size = 8 + 16 + 8 + 16 + 4 + targetBytes + (fragment ? 4 + 2 * (fragment.length + 1) : 0)
  if (size > 8224) throw new RangeError('URL is too long for a BIFF8 hyperlink')
  const bytes = new Uint8Array(size + 4)
  const view = new DataView(bytes.buffer)
  view.setUint16(0, hrefRecord, true)
  view.setUint16(2, size, true)
  view.setUint16(4, row, true)
  view.setUint16(6, row, true)
  view.setUint16(8, column, true)
  view.setUint16(10, column, true)
  bytes.set(hyperlinkGuid, 12)
  view.setUint32(28, 2, true)
  view.setUint32(32, fragment ? 0x0b : 0x03, true)
  bytes.set(urlMonikerGuid, 36)
  view.setUint32(52, targetBytes, true)
  for (let index = 0; index < target.length; index++) {
    view.setUint16(56 + 2 * index, target.charCodeAt(index), true)
  }
  if (fragment) {
    const start = 56 + targetBytes
    view.setUint32(start, fragment.length + 1, true)
    for (let index = 0; index < fragment.length; index++) {
      view.setUint16(start + 4 + 2 * index, fragment.charCodeAt(index), true)
    }
  }
  return bytes
}

// The pinned SheetJS BIFF8 writer allocates 512 bytes per hyperlink. Append
// correctly sized records to its single-sheet workbook before the sheet EOF.
export function addWorkbookLinks(workbook: ArrayBuffer, links: Link[]) {
  const file = CFB.read(new Uint8Array(workbook), { type: 'array' })
  const stream = CFB.find(file, '/Workbook')
  const original = Uint8Array.from(stream.content as Uint8Array)
  const view = new DataView(original.buffer)
  let sheetStart = 0
  for (let offset = 0; offset + 4 <= original.length;) {
    const id = view.getUint16(offset, true)
    if (id === 0x0085) { sheetStart = view.getUint32(offset + 4, true); break }
    offset += 4 + view.getUint16(offset + 2, true)
  }
  if (!sheetStart) throw new Error('BIFF8 sheet is missing')
  let eof = sheetStart
  while (eof + 4 <= original.length && view.getUint16(eof, true) !== 0x000a) {
    eof += 4 + view.getUint16(eof + 2, true)
  }
  if (eof + 4 > original.length) throw new Error('BIFF8 sheet EOF is missing')
  const records = links.map(hyperlinkRecord)
  const joined = new Uint8Array(original.length + records.reduce((sum, record) => sum + record.length, 0))
  joined.set(original.subarray(0, eof))
  let offset = eof
  for (const record of records) {
    joined.set(record, offset)
    offset += record.length
  }
  joined.set(original.subarray(eof), offset)
  CFB.utils.cfb_add(file, 'Workbook', joined)
  return Uint8Array.from(CFB.write(file, { type: 'array' }))
}
