import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { CFB, read } from 'xlsx'
import { buildArchive } from '../src/archive'
import { draftTags, normalizeUrl, taggedUrl, type Code } from '../src/model'
import { codeFile, qrSvg } from '../src/qr'

const example = { name: 'Плакат №1', location: 'ВДНХ | вход', creative: "Макет А'", placement: 'Стойка' }
const target = 'https://example.com/p/?x=1&x=2&utm_source=old&keep=%20#top'
const redirect = 'https://qr.example.com/r/example-code'

test('UTM flags replace previous values while preserving the original parameters and fragment', () => {
  const tags = draftTags('Выставка + 2026', example)
  const final = new URL(taggedUrl(target, tags))
  assert.deepEqual(final.searchParams.getAll('x'), ['1', '2'])
  assert.deepEqual(final.searchParams.getAll('utm_source'), ['qr'])
  assert.equal(final.searchParams.get('utm_campaign'), 'Выставка + 2026')
  assert.equal(final.searchParams.get('utm_content'), tags.utm_content)
  assert.equal(final.hash, '#top')
  assert.match(final.href, /keep=%20/)
  assert.equal(taggedUrl(target, {}), target)
  assert.equal(normalizeUrl('https://пример.рф/афиша'), 'https://xn--e1afmkfd.xn--p1ai/%D0%B0%D1%84%D0%B8%D1%88%D0%B0')
  assert.equal(normalizeUrl('https://user:password@example.com/'), '')
})

test('ZIP contains real BIFF8 and a matching downloadable SVG with clickable links', () => {
  const utm = draftTags('Выставка + 2026', example)
  const longTarget = target.replace('x=1', 'x=' + 'a'.repeat(3200))
  const code: Code = {
    ...example, code: 'example-code', redirect_url: redirect, final_url: taggedUrl(longTarget, utm),
    target_override: null, utm,
  }
  const files = unzipSync(buildArchive([code]))
  const bytes = files['QR-коды.xls']
  assert.deepEqual(Array.from(bytes.slice(0, 8)), [208, 207, 17, 224, 161, 177, 26, 225])
  const workbookStream = CFB.find(CFB.read(bytes, { type: 'array' }), '/Workbook').content as Uint8Array
  const stream = Buffer.from(workbookStream)
  assert.ok(stream.includes(Buffer.from('d0c9ea79f9bace118c8200aa004ba90b', 'hex')))
  const sheet = read(bytes, { type: 'array' }).Sheets['QR-коды']
  const filename = 'qr/' + codeFile(code)
  assert.equal(sheet.A2.v, filename)
  assert.equal(sheet.C2.v, example.location)
  assert.equal(sheet.J2.v, redirect)
  assert.equal(sheet.J2.l?.Target, redirect)
  assert.equal(sheet.K2.v, code.final_url)
  assert.equal(sheet.K2.l?.Target, code.final_url)
  assert.equal(strFromU8(files[filename]), qrSvg(redirect))
  assert.match(qrSvg(redirect), /viewBox="0 0 [0-9]+ [0-9]+"/)
})
