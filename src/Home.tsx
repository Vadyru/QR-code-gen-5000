import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDownToLine, ArrowRight, BarChart3, FolderOpen, Layers3, Link2, Plus, ScanLine } from 'lucide-react'
import { api, apiConfigured, normalizeUrl, projectPath, randomToken, rememberProject, type Project, type SavedProject } from './model'
import { download, qrDrawing, qrSvg } from './qr'
import { Empty, Notice, QRImage } from './ui'

const example = 'https://example.com/qr-code-gen-5000'
const svgType = 'image/svg+xml'

export function Home({ onStart }: { onStart: (url: string, initialCode: boolean) => void }) {
  const [input, setInput] = useState('')
  const [dynamic, setDynamic] = useState(false)
  const [showError, setShowError] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const url = normalizeUrl(input)
  const validQR = useMemo(() => {
    if (!url) return false
    try { qrDrawing(url); return true } catch { return false }
  }, [url])
  const error = showError && !url ? 'Введите корректную ссылку, начиная с https:// или http://.'
    : showError && !dynamic && !validQR ? 'Ссылка слишком длинная для одного QR-кода.' : ''

  function submit(event: FormEvent) {
    event.preventDefault()
    setShowError(true)
    if (!url) return
    if (dynamic) {
      onStart(url, true)
    } else if (validQR) {
      download(qrSvg(url), svgType, 'qr-code.svg')
      setDownloaded(true)
    }
  }

  return <>
    <div className="page-intro home-intro">
      <h1>Генератор QR-кодов</h1>
      <p>Создавайте QR-коды для ссылок, печати и офлайн-размещений.</p>
    </div>

    <section className="home-workbench" aria-label="Быстрый генератор">
      <form className="generator-form" onSubmit={submit} noValidate>
        <div className="form-heading">
          <span className="tile-icon"><Link2 size={21} /></span>
          <div><h2>Быстрый QR-код</h2><p>Один код для одной ссылки</p></div>
        </div>
        <div className="field-stack">
          <label className="field" htmlFor="quick-url">Целевая ссылка</label>
          <div className={'input-group url-input' + (error ? ' invalid' : '')}>
            <Link2 size={18} />
            <input id="quick-url" type="url" inputMode="url" placeholder="https://example.com" spellCheck={false}
              autoComplete="url" value={input} maxLength={2048} aria-invalid={Boolean(error)} aria-describedby={error ? 'quick-error' : undefined}
              onChange={event => { setInput(event.target.value); setDownloaded(false) }} />
          </div>
          {error && <span className="field-error" id="quick-error">{error}</span>}
        </div>
        <label className="switch-row">
          <span><strong>Динамический QR</strong><small>Меняйте адрес и считайте переходы</small></span>
          <input type="checkbox" role="switch" checked={dynamic} onChange={event => { setDynamic(event.target.checked); setDownloaded(false) }} />
          <span className="switch-track" aria-hidden="true" />
        </label>
        <button className="btn primary" type="submit">
          {dynamic ? <Plus size={19} /> : <ArrowDownToLine size={19} />}{dynamic ? 'Создать динамический QR' : 'Скачать SVG'}
        </button>
        {downloaded && <span className="download-note" role="status">SVG скачан</span>}
      </form>

      <div className="preview-panel">
        <div className="preview-heading"><ScanLine size={17} /><span>Предпросмотр</span></div>
        <div className="preview-grid">
          <div className="scan-frame"><i /><i /><i /><i />
            <QRImage value={!dynamic && validQR ? url : example} sample={dynamic || !validQR} />
          </div>
        </div>
        <span className="preview-note">{dynamic ? 'Появится после создания проекта' : validQR ? 'Готов к скачиванию' : 'Введите ссылку, чтобы увидеть свой QR'}</span>
      </div>
    </section>

    <section className="project-promo" aria-label="QR-коды для размещений">
      <div className="promo-main">
        <span className="tile-icon"><Layers3 size={22} /></span>
        <div><h2>Несколько размещений?</h2>
          <p>Соберите QR-коды с метками в проект, чтобы сравнить переходы и скачать их одним архивом.</p></div>
      </div>
      <a className="btn secondary" href="#/new"><Plus size={18} /> Новый проект</a>
    </section>
  </>
}

export function ProjectList({ projects }: { projects: SavedProject[] }) {
  return <>
    <div className="page-intro page-heading-row">
      <div><h1>Мои проекты</h1><p>Проекты, которые вы создавали или редактировали на этом устройстве.</p></div>
      <a className="btn primary" href="#/new"><Plus size={18} /> Новый проект</a>
    </div>
    <section className="card">
      {projects.length === 0 ? <Empty title="Здесь будут ваши проекты" action={<a className="btn primary" href="#/new"><Plus size={18} /> Создать проект</a>}>
        Добавьте ссылку и соберите QR-коды для разных размещений.
      </Empty> : <ul className="project-list">
        {projects.map(project => <li key={project.id}>
          <a href={projectPath(project)}><span className="tile-icon"><FolderOpen size={20} /></span>
            <strong>{project.title}</strong><ArrowRight size={19} /></a>
        </li>)}
      </ul>}
    </section>
  </>
}

type CreateOptions = { url: string; initialCode: boolean }

export function NewProject({ options }: { options: CreateOptions }) {
  const [title, setTitle] = useState(options.initialCode ? 'Динамический QR' : '')
  const [url, setUrl] = useState(options.url)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [last, setLast] = useState<{ fingerprint: string; id: string; key: string; share: string }>()
  const fromQuick = options.initialCode

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const name = title.trim()
    const target = normalizeUrl(url)
    if (!name || !target) { setError('Введите название проекта и корректную ссылку.'); return }
    const fingerprint = JSON.stringify([name, target, fromQuick])
    const access = last?.fingerprint === fingerprint ? last : {
      fingerprint, id: randomToken(16), key: randomToken(), share: randomToken(),
    }
    setLast(access)
    setPending(true)
    setError('')
    try {
      const project = await api<Project>('/projects', { method: 'POST', body: {
        id: access.id, owner_key: access.key, share_key: access.share, title: name, target, initial_code: fromQuick,
      } })
      rememberProject({ id: access.id, key: access.key, share: access.share, title: project.title })
      if (window.location.hash === '#/new') window.location.hash = projectPath(access)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setPending(false)
    }
  }

  return <>
    <a className="back-link" href="#/projects">‹ Мои проекты</a>
    <div className="page-intro">
      <h1>{fromQuick ? 'Динамический QR' : 'Новый проект'}</h1>
      <p>{fromQuick ? 'Сохраните код в проекте, чтобы менять адрес и видеть переходы.' : 'Объедините QR-коды для одной ссылки и разных размещений.'}</p>
    </div>
    <form className="card new-form" onSubmit={submit}>
      <label className="field">Название проекта
        <input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, Городская выставка" />
      </label>
      <label className="field">Целевая ссылка
        <input type="url" required maxLength={2048} value={url} onChange={event => setUrl(event.target.value)}
          placeholder="https://example.com" spellCheck={false} />
      </label>
      {(!apiConfigured || error) && <Notice error>{error || 'Для этой сборки ещё не подключён API проектов.'}</Notice>}
      <div className="form-actions"><a className="btn secondary" href={fromQuick ? '#/' : '#/projects'}>Отмена</a>
        <button className="btn primary" type="submit" disabled={pending || !apiConfigured}>
          {fromQuick ? <BarChart3 size={17} /> : <Plus size={18} />}{pending ? 'Создаём…' : fromQuick ? 'Создать QR' : 'Создать проект'}
        </button>
      </div>
    </form>
  </>
}
