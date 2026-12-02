import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { AlertCircle, Check, Copy, QrCode, X } from 'lucide-react'
import { qrDrawing } from './qr'

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const Icon = error ? AlertCircle : Check
  return <div className={'notice ' + (error ? 'notice-error' : '')} role={error ? 'alert' : 'status'}>
    <Icon size={17} aria-hidden="true" /><span>{children}</span>
  </div>
}

export function QRImage({ value, sample = false }: { value: string; sample?: boolean }) {
  const drawing = useMemo(() => qrDrawing(value), [value])
  return <svg className={sample ? 'qr-image sample' : 'qr-image'} viewBox={'0 0 ' + drawing.size + ' ' + drawing.size}
    shapeRendering="crispEdges" role={sample ? undefined : 'img'} aria-label={sample ? undefined : 'Предпросмотр QR-кода'}
    aria-hidden={sample || undefined}>
    <rect width={drawing.size} height={drawing.size} fill="white" />
    <path d={drawing.path} fill={sample ? '#3d2c75' : '#171429'} />
  </svg>
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty">
    <span className="empty-icon"><QrCode size={25} aria-hidden="true" /></span>
    <h3>{title}</h3>
    <p>{children}</p>
    {action}
  </div>
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => { if (node?.open) node.close() }
  }, [])

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose() }} aria-labelledby="modal-heading">
    <div className="dialog-heading">
      <h2 id="modal-heading">{title}</h2>
      <button className="icon-btn" type="button" aria-label="Закрыть" onClick={onClose}><X size={20} /></button>
    </div>
    {children}
  </dialog>
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    // Older Safari and restricted browsers can still copy a selected input.
    const element = document.createElement('textarea')
    element.value = value
    element.style.cssText = 'position:fixed;left:0;top:0;opacity:0'
    element.readOnly = true
    ;(document.querySelector('dialog[open]') || document.body).append(element)
    const previous = document.activeElement
    element.select()
    try {
      return document.execCommand('copy')
    } finally {
      element.remove()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }
}

export function CopyField({ label, value, onCopy }: { label: string; value: string; onCopy: (text: string) => void }) {
  return <label className="field">{label}
    <span className="input-group">
      <input value={value} readOnly onFocus={event => event.currentTarget.select()} />
      <button className="icon-btn" type="button" aria-label={'Скопировать: ' + label} onClick={() => onCopy(value)}>
        <Copy size={17} />
      </button>
    </span>
  </label>
}
