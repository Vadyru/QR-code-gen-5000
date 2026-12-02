import QRCode from 'qrcode'

export function qrDrawing(value: string) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' })
  const quietZone = 4
  let path = ''
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) path += 'M' + (column + quietZone) + ' ' + (row + quietZone) + 'h1v1h-1z'
    }
  }
  return { path, size: modules.size + quietZone * 2 }
}

export function qrSvg(value: string) {
  const { path, size } = qrDrawing(value)
  return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 '
    + size + ' ' + size + '" shape-rendering="crispEdges"><path fill="#fff" d="M0 0H'
    + size + 'V' + size + 'H0z"/><path fill="#000" d="' + path + '"/></svg>'
}

export function codeFile(code: { name: string; code: string }) {
  const stem = fileStem(code.name, 'qr').replace(/\.+$/g, '')
  return stem + '-' + code.code + '.svg'
}

export function fileStem(name: string, fallback: string) {
  return name.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '') || fallback
}

export function download(data: BlobPart, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
