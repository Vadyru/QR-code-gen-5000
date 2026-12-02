import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDownToLine, BarChart3, Copy, ExternalLink, Link2, Pencil, Plus, QrCode, RefreshCw, Share2, Trash2 } from 'lucide-react'
import {
  api, draftTags, fields, normalizeUrl, projectPath, randomToken, rememberProject, savedProjects, shareUrl, taggedUrl,
  type Code, type Draft, type Project, type ProjectAccess, type Stats,
} from './model'
import { codeFile, download, fileStem, qrSvg } from './qr'
import { CopyField, Empty, Modal, Notice, QRImage, copyText } from './ui'

type Dialog = 'share' | 'batch' | 'target' | { mode: 'code' | 'edit'; code: Code }
const errorMessage = (error: unknown) => (error as Error).message

export default function ProjectPage({ access }: { access: ProjectAccess }) {
  const [project, setProject] = useState<Project>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [screen, setScreen] = useState<'codes' | 'stats'>('codes')
  const [dialog, setDialog] = useState<Dialog>()
  const [notice, setNotice] = useState('')
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const noProject = !project

  useEffect(() => {
    const controller = new AbortController()
    setError('')
    api<Project>('/projects/' + access.id, { key: access.key, signal: controller.signal }).then(next => {
      setProject(next)
      if (next.role === 'owner') rememberProject({ ...access, title: next.title })
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorMessage(reason))
    })
    return () => controller.abort()
  }, [access.id, access.key, access.share, reload])

  async function copy(value: string) {
    try {
      setNotice(await copyText(value) ? 'Ссылка скопирована.' : 'Скопируйте ссылку из выделяемого поля.')
    } catch {
      setNotice('Скопируйте ссылку из выделяемого поля.')
    }
  }

  async function archive(codes: Code[]) {
    if (!codes.length || !project || archiveBusy) return
    setArchiveBusy(true)
    setError('')
    try {
      const { buildArchive } = await import('./archive')
      const bytes = buildArchive(codes)
      download(bytes, 'application/zip', fileStem(project.title, 'qr-codes') + '.zip')
    } catch {
      setError('Не удалось собрать архив. Попробуйте ещё раз.')
    } finally {
      setArchiveBusy(false)
    }
  }

  function svg(code: Code) {
    download(qrSvg(code.redirect_url), 'image/svg+xml', codeFile(code))
  }

  if (noProject) return <>
    <a className="back-link" href="#/projects">‹ Мои проекты</a>
    <div className="page-intro"><h1>Проект</h1></div>
    <section className="card loading-card" aria-busy={!error}>
      {error ? <><Notice error>{error}</Notice><button className="btn secondary" onClick={() => setReload(value => value + 1)}>Повторить</button></>
        : <p role="status">Загружаем проект…</p>}
    </section>
  </>

  const current = project
  const owner = current.role === 'owner'
  const projectEndpoint = '/projects/' + current.id
  const included = current.codes.filter(code => selected.includes(code.code))
  const share = access.share || savedProjects().find(item => item.id === access.id)?.share

  function saved(next: Project) {
    setProject(next)
    setDialog(undefined)
  }

  return <>
    <a className="back-link" href={owner ? '#/projects' : '#/'}>{owner ? '‹ Мои проекты' : '‹ Генератор'}</a>
    <div className="page-intro page-heading-row project-heading">
      <div>
        <h1>{current.title}</h1>
        <div className="target-line"><Link2 size={16} aria-hidden="true" />
          <a href={current.target} target="_blank" rel="noopener noreferrer">{current.target} <ExternalLink size={13} /></a>
          {owner && <button className="icon-btn" type="button" aria-label="Изменить ссылку проекта" onClick={() => setDialog('target')}><Pencil size={15} /></button>}
        </div>
      </div>
      {owner && <button className="btn secondary" type="button" onClick={() => { setNotice(''); setDialog('share') }}><Share2 size={17} /> Поделиться</button>}
    </div>

    {owner && <div className="view-tabs" role="group" aria-label="Раздел проекта">
      <button type="button" aria-pressed={screen === 'codes'} onClick={() => setScreen('codes')}><QrCode size={17} /> QR-коды</button>
      <button type="button" aria-pressed={screen === 'stats'} onClick={() => setScreen('stats')}><BarChart3 size={17} /> Статистика</button>
    </div>}
    {error && <Notice error>{error}</Notice>}

    {screen === 'stats' && owner ? <Statistics project={current} access={access} /> : <section className="card codes-card" aria-label="QR-коды проекта">
      <div className="section-toolbar">
        <h2>QR-коды <span className="count">{current.codes.length}</span></h2>
        <div className="actions">
          {current.codes.length > 0 && <button className="btn secondary" type="button" onClick={() => archive(included.length ? included : current.codes)} disabled={archiveBusy}>
            <ArrowDownToLine size={17} /> {archiveBusy ? 'Собираем архив…' : included.length ? 'Скачать выбранные (' + included.length + ')' : 'Скачать все ZIP'}
          </button>}
          {owner && <button className="btn primary" type="button" disabled={current.codes.length >= 100} onClick={() => setDialog('batch')}><Plus size={18} /> Добавить QR</button>}
        </div>
      </div>
      {current.codes.length >= 100 && owner && <p className="limit-note">В проекте достигнут лимит в 100 QR-кодов.</p>}
      {current.codes.length === 0 ? <Empty title="В проекте пока нет QR-кодов">
        {owner ? 'Добавьте строки для размещений и скачайте готовые коды.' : 'Коды появятся здесь после сохранения автором проекта.'}
      </Empty> : <div className="code-grid">
        {current.codes.map(code => <article className="code-card" key={code.code}>
          <div className="code-top">
            <label className="check"><input type="checkbox" checked={selected.includes(code.code)}
              aria-label={'Выбрать ' + code.name}
              onChange={event => {
                const checked = event.target.checked
                setSelected(values => checked ? [...values, code.code] : values.filter(item => item !== code.code))
              }} /><span>Выбрать</span></label>
            {owner && <button className="icon-btn" type="button" aria-label={'Изменить ссылку: ' + code.name} onClick={() => setDialog({ mode: 'edit', code })}><Pencil size={16} /></button>}
          </div>
          <button className="qr-button" type="button" aria-label={'Открыть QR: ' + code.name} onClick={() => { setNotice(''); setDialog({ mode: 'code', code }) }}>
            <QRImage value={code.redirect_url} />
          </button>
          <h3>{code.name}</h3>
          <div className="tags">{fields.filter(([field]) => code[field]).map(([field, label]) => <span className="tag" key={field} title={label}>{label} · {code[field]}</span>)}
            {!Object.keys(code.utm).length && <span className="text-muted">Без меток</span>}</div>
          <button className="btn secondary" type="button" onClick={() => svg(code)}><ArrowDownToLine size={16} /> Скачать SVG</button>
        </article>)}
      </div>}
    </section>}

    {dialog === 'share' && <Modal title="Поделиться проектом" onClose={() => setDialog(undefined)}>
      <div className="dialog-body">
        {share ? <CopyField label="Ссылка для просмотра и скачивания" value={shareUrl(projectPath({ id: current.id, key: share }))} onCopy={copy} />
          : <p>Откройте исходную ссылку автора на проект, чтобы скопировать ссылку для коллег.</p>}
        <CopyField label="Секретная ссылка автора" value={shareUrl(projectPath({ ...access, share }))} onCopy={copy} />
        <p className="help-text">Сохраните ссылку автора для доступа с другого устройства. Тот, у кого она есть, может менять адреса и смотреть статистику.</p>
        {notice && <Notice>{notice}</Notice>}
      </div>
    </Modal>}
    {dialog === 'batch' && <Modal title="Добавить QR-коды" onClose={() => setDialog(undefined)}>
      <BatchForm project={current} save={body => api(projectEndpoint + '/codes', { key: access.key, method: 'POST', body })}
        onSave={saved} onCancel={() => setDialog(undefined)} />
    </Modal>}
    {dialog === 'target' && <Modal title="Ссылка проекта" onClose={() => setDialog(undefined)}>
      <TargetForm initial={current.target} save={target => api(projectEndpoint, { key: access.key, method: 'PATCH', body: { target } })}
        onSave={saved} onCancel={() => setDialog(undefined)} />
    </Modal>}
    {typeof dialog === 'object' && dialog.mode === 'edit' && <Modal title={'Ссылка QR · ' + dialog.code.name} onClose={() => setDialog(undefined)}>
      <TargetForm initial={dialog.code.target_override || ''} inherited={current.target}
        save={target => api(projectEndpoint + '/codes/' + dialog.code.code, { key: access.key, method: 'PATCH', body: { target } })}
        onSave={saved} onCancel={() => setDialog(undefined)} />
    </Modal>}
    {typeof dialog === 'object' && dialog.mode === 'code' && <Modal title={dialog.code.name} onClose={() => setDialog(undefined)}>
      <div className="dialog-body">
        <QRImage value={dialog.code.redirect_url} />
        <CopyField label="Ссылка из QR" value={dialog.code.redirect_url} onCopy={copy} />
        <CopyField label="Итоговая ссылка" value={dialog.code.final_url} onCopy={copy} />
        {notice && <Notice>{notice}</Notice>}
        <div className="form-actions"><button className="btn primary" type="button" onClick={() => svg(dialog.code)}><ArrowDownToLine size={18} /> Скачать SVG</button></div>
      </div>
    </Modal>}
  </>
}

type SaveProps = { onSave: (project: Project) => void; onCancel: () => void }

function TargetForm({ initial, inherited, save, onSave, onCancel }: SaveProps & {
  initial: string; inherited?: string; save: (target: string | null) => Promise<Project>
}) {
  const [url, setUrl] = useState(initial)
  const [useProject, setUseProject] = useState(Boolean(inherited && !initial))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const target = useProject ? null : normalizeUrl(url)
    if (target === '') { setError('Введите корректную ссылку.'); return }
    setPending(true)
    setError('')
    try { onSave(await save(target)) }
    catch (reason) { setError(errorMessage(reason)) }
    finally { setPending(false) }
  }

  return <form className="dialog-body" onSubmit={submit}>
    {inherited && <label className="check"><input type="checkbox" checked={useProject} onChange={event => setUseProject(event.target.checked)} /> Использовать ссылку проекта</label>}
    <label className="field">Целевая ссылка
      <input type="url" required={!useProject} maxLength={2048} value={useProject ? inherited : url} disabled={useProject}
        onChange={event => setUrl(event.target.value)} placeholder="https://example.com" spellCheck={false} />
    </label>
    <p className="help-text">{inherited ? 'Сохранённый SVG останется рабочим после смены адреса.'
      : 'Новый адрес получат все QR-коды, которые используют ссылку проекта. Сохранённые SVG останутся рабочими.'}</p>
    {error && <Notice error>{error}</Notice>}
    <div className="form-actions"><button className="btn secondary" type="button" onClick={onCancel} disabled={pending}>Отмена</button>
      <button className="btn primary" type="submit" disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить ссылку'}</button></div>
  </form>
}

function emptyDraft(): Draft {
  return { name: '', location: '', creative: '', placement: '' }
}

function BatchForm({ project, save, onSave, onCancel }: SaveProps & {
  project: Project; save: (body: { id: string; codes: Draft[] }) => Promise<Project>
}) {
  const nextRow = useRef(1)
  const [rows, setRows] = useState([{ id: 0, draft: emptyDraft() }])
  const [last, setLast] = useState<{ fingerprint: string; id: string }>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const limit = Math.min(25, 100 - project.codes.length)

  function add(at: number, draft: Draft) {
    const id = nextRow.current++
    setRows(values => [...values.slice(0, at), { id, draft }, ...values.slice(at)])
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const codes = rows.map(({ draft }) => ({
      name: draft.name.trim(), location: draft.location.trim(), creative: draft.creative.trim(), placement: draft.placement.trim(),
    }))
    if (codes.some(code => !code.name)) { setError('Укажите название для каждого QR.'); return }
    const fingerprint = JSON.stringify(codes)
    const id = last?.fingerprint === fingerprint ? last.id : randomToken()
    setLast({ id, fingerprint })
    setPending(true)
    setError('')
    try { onSave(await save({ id, codes })) }
    catch (reason) { setError(errorMessage(reason)) }
    finally { setPending(false) }
  }

  return <form className="dialog-body" onSubmit={submit}>
    <p className="help-text">Одна строка — один QR. Заполните метки, чтобы сравнить размещения. Пустые метки сохранят QR без UTM.</p>
    <div className="drafts">
      {rows.map(({ id, draft }, index) => {
        const update = (key: keyof Draft, value: string) => {
          setRows(values => values.map(row => row.id === id ? { id, draft: { ...row.draft, [key]: value } } : row))
        }
        const preview = taggedUrl(project.target, draftTags(project.title, draft))
        return <fieldset className="draft" key={id} disabled={pending}>
          <legend>QR {index + 1}</legend>
          <div className="draft-fields">
            <label className="field">Название QR<input required maxLength={80} value={draft.name} onChange={event => update('name', event.target.value)}
              placeholder="Например, Афиша у входа" /></label>
            {fields.map(([field, label, placeholder]) => <label className="field" key={field}>{label}
              <input maxLength={60} value={draft[field]} onChange={event => update(field, event.target.value)} placeholder={placeholder} />
            </label>)}
          </div>
          <details className="url-preview"><summary>Итоговая ссылка</summary><p>{preview}</p></details>
          <div className="draft-actions">
            <button type="button" className="btn compact" disabled={rows.length >= limit}
              onClick={() => add(index + 1, { ...draft, name: draft.name ? (draft.name.slice(0, 71) + ' (копия)') : '' })}>
              <Copy size={15} /> Дублировать
            </button>
            {rows.length > 1 && <button className="icon-btn" type="button" aria-label={'Убрать строку ' + (index + 1)}
              onClick={() => setRows(values => values.filter(row => row.id !== id))}><Trash2 size={16} /></button>}
          </div>
        </fieldset>
      })}
    </div>
    <button className="btn secondary add-row" type="button" disabled={pending || rows.length >= limit} onClick={() => add(rows.length, emptyDraft())}><Plus size={16} /> Добавить строку</button>
    {error && <Notice error>{error}</Notice>}
    <div className="form-actions"><button className="btn secondary" type="button" onClick={onCancel} disabled={pending}>Отмена</button>
      <button className="btn primary" type="submit" disabled={pending}>{pending ? 'Создаём…' : 'Создать QR (' + rows.length + ')'}</button></div>
  </form>
}

const formatter = new Intl.NumberFormat('ru')
const dateFormatter = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Statistics({ project, access }: { project: Project; access: ProjectAccess }) {
  const [stats, setStats] = useState<Stats>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [part, setPart] = useState<'name' | 'location' | 'creative' | 'placement'>('name')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    api<Stats>('/projects/' + project.id + '/stats', { key: access.key, signal: controller.signal }).then(setStats)
      .catch(reason => { if (!controller.signal.aborted) setError(errorMessage(reason)) })
    return () => controller.abort()
  }, [project.id, access.key, reload])

  const total = Object.values(stats?.counts || {}).reduce((sum, count) => sum + count, 0)
  const breakdown = new Map<string, number>()
  for (const code of project.codes) {
    const label = code[part] || 'Без метки'
    const key = part === 'name' ? code.code : label
    breakdown.set(key, (breakdown.get(key) || 0) + (stats?.counts[code.code] || 0))
  }
  const days = stats ? Array.from({ length: 30 }, (_, index) => {
    const date = new Date(stats.today + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() - 29 + index)
    return { date, count: stats.daily[date.toISOString().slice(0, 10)] || 0 }
  }) : []
  const max = Math.max(1, ...days.map(day => day.count))

  return <div className="statistics">
    <section className="card stats-card">
      <div className="section-toolbar">
        <h2>Переходы по QR-ссылке</h2>
        <button className="btn secondary" type="button" onClick={() => setReload(value => value + 1)}><RefreshCw size={17} /> Обновить</button>
      </div>
      {error && <Notice error>{error}</Notice>}
      {!stats ? <p role="status">{error ? 'Статистика недоступна.' : 'Загружаем статистику…'}</p> : <>
        <p className="stat-total">{formatter.format(total)} <small>за всё время</small></p>
        <h3 className="chart-heading">Последние 30 дней · UTC</h3>
        <div className="chart" aria-hidden="true">
          {days.map(({ date, count }) => <div key={date.toISOString()} title={dateFormatter.format(date) + ' · ' + formatter.format(count)}>
            <span style={{ height: Math.max(2, 100 * count / max) + '%' }}></span>
          </div>)}
        </div>
        <div className="chart-axis" aria-hidden="true"><span>{dateFormatter.format(days[0].date)}</span><span>{dateFormatter.format(days[29].date)}</span></div>
        <details className="chart-details"><summary>Данные по дням</summary>
          <ul>{days.map(({ date, count }) => <li key={date.toISOString()}>{dateFormatter.format(date)} <strong>{formatter.format(count)}</strong></li>)}</ul>
        </details>
      </>}
    </section>
    {stats && <section className="card stats-card">
      <div className="section-toolbar">
        <h2>Разбивка переходов</h2>
        <label className="sr-only" htmlFor="stats-group">Группировка</label>
        <select id="stats-group" value={part} onChange={event => setPart(event.target.value as typeof part)}>
          <option value="name">По QR-кодам</option><option value="location">По локациям</option>
          <option value="creative">По креативам</option><option value="placement">По размещениям</option>
        </select>
      </div>
      {breakdown.size === 0 ? <p>Создайте первый QR-код, чтобы начать собирать статистику.</p> :
        <table className="breakdown"><thead><tr><th scope="col">Значение</th><th scope="col">Переходы</th></tr></thead>
          <tbody>{Array.from(breakdown).sort((a, b) => b[1] - a[1]).map(([key, count]) => <tr key={key}>
            <th scope="row">{part === 'name' ? project.codes.find(code => code.code === key)?.name : key}</th><td>{formatter.format(count)}</td>
          </tr>)}</tbody></table>}
    </section>}
  </div>
}
