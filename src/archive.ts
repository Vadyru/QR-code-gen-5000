import { strToU8, zipSync } from 'fflate'
import { utils, write } from 'xlsx'
import type { Code } from './model'
import { codeFile, qrSvg } from './qr'
import { addWorkbookLinks } from './biff-links'

export function buildArchive(codes: Code[]) {
  const headings = [
    'SVG-файл', 'Название QR', 'Локация', 'Креатив', 'Размещение',
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'Ссылка из QR', 'Целевой URL',
  ]
  const rows = codes.map(code => [
    'qr/' + codeFile(code), code.name, code.location, code.creative, code.placement,
    ...['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].map(key => code.utm[key] || ''),
    code.redirect_url, code.final_url,
  ])
  const sheet = utils.aoa_to_sheet([headings, ...rows])
  sheet['!cols'] = [40, 24, 20, 20, 20, 15, 15, 25, 50, 50, 80].map(wch => ({ wch }))
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, sheet, 'QR-коды')
  const workbookBytes = addWorkbookLinks(
    write(workbook, { bookType: 'biff8', type: 'array', bookSST: true }),
    rows.flatMap((row, index) => [{ row: index + 1, column: 9, url: row[9] }, { row: index + 1, column: 10, url: row[10] }]),
  )
  return zipSync({
    'QR-коды.xls': workbookBytes,
    ...Object.fromEntries(codes.map(code => ['qr/' + codeFile(code), strToU8(qrSvg(code.redirect_url))])),
  }, { level: 3 })
}
