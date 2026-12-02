export type Draft = { name: string; location: string; creative: string; placement: string }
export type Tags = Record<string, string>
export type Code = Draft & {
  code: string
  redirect_url: string
  final_url: string
  target_override: string | null
  utm: Tags
}
export type Project = {
  id: string
  title: string
  target: string
  role: 'owner' | 'viewer'
  codes: Code[]
}
export type Stats = { counts: Record<string, number>; daily: Record<string, number>; today: string }
export type ProjectAccess = { id: string; key: string; share?: string }
export type SavedProject = ProjectAccess & { title: string }

export const fields = [
  ['location', 'Локация', 'Например, Арбат'],
  ['creative', 'Креатив', 'Например, Макет А'],
  ['placement', 'Размещение', 'Например, Плакат'],
] as const

const apiOrigin = (import.meta.env?.VITE_API_ORIGIN || (import.meta.env?.DEV ? 'http://127.0.0.1:8787' : '')).replace(/\/$/, '')
export const apiConfigured = Boolean(apiOrigin)

export function normalizeUrl(raw: string) {
  const value = raw.trim()
  if (!/^https?:\/\//i.test(value) || /[\u0000-\u0020\u007f\\]/.test(value) || value.length > 2048) return ''
  try {
    const url = new URL(value)
    return url.hostname && !url.username && !url.password && url.href.length <= 2048 ? url.href : ''
  } catch {
    return ''
  }
}

const escapeComponent = (value: string) => encodeURIComponent(value)
  .replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase())

export function draftTags(campaign: string, draft: Draft): Tags {
  const content = fields.flatMap(([field]) => {
    const value = draft[field].trim()
    return value ? [field + '=' + value.replace(/[%|=]/g, character => escapeComponent(character))] : []
  }).join('|')
  return content ? { utm_source: 'qr', utm_medium: 'offline', utm_campaign: campaign, utm_content: content } : {}
}

export function taggedUrl(target: string, tags: Tags) {
  if (!Object.keys(tags).length) return target
  const url = new URL(target)
  const keep = url.search.slice(1).split('&').filter(pair => {
    if (!pair) return false
    return !Object.prototype.hasOwnProperty.call(tags, new URLSearchParams(pair).keys().next().value ?? '')
  })
  const appended = Object.entries(tags).map(([key, value]) => key + '=' + escapeComponent(value))
  url.search = [...keep, ...appended].join('&')
  return url.href
}

export function randomToken(size = 24) {
  return Array.from(crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function projectPath(access: ProjectAccess) {
  return '#/p/' + access.id + '/' + access.key + (access.share ? '/' + access.share : '')
}

export function shareUrl(path: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = path.slice(1)
  return url.href
}

export function readAccess(path: string): ProjectAccess | null {
  const [, id, key, share] = /^#\/p\/([\w-]{22,64})\/([\w-]{22,64})(?:\/([\w-]{22,64}))?$/.exec(path) || []
  return id && key ? { id, key, share } : null
}

const storageKey = 'qr5000-projects-v1'

export function savedProjects(): SavedProject[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return Array.isArray(saved) ? saved.filter(project => project && typeof project.title === 'string'
      && readAccess(projectPath(project))) : []
  } catch {
    return []
  }
}

export function rememberProject(project: SavedProject) {
  try {
    const stored = savedProjects()
    const previous = stored.find(entry => entry.id === project.id)
    localStorage.setItem(storageKey, JSON.stringify([
      { ...project, share: project.share || previous?.share },
      ...stored.filter(entry => entry.id !== project.id),
    ]))
    window.dispatchEvent(new Event('qr-projects-changed'))
  } catch {
    // The secret link still works when browser storage is disabled.
  }
}

export async function api<T>(path: string, options: { key?: string; method?: string; body?: unknown; signal?: AbortSignal } = {}) {
  if (!apiOrigin) throw new Error('Для этой сборки ещё не подключён API проектов.')
  const headers: Record<string, string> = {}
  if (options.key) headers.Authorization = 'Bearer ' + options.key
  if (options.body) headers['Content-Type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(apiOrigin + '/api' + path, {
      method: options.method, headers, signal: options.signal,
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new Error('Сервис проектов недоступен. Проверьте подключение и повторите попытку.')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'Не удалось выполнить запрос. Попробуйте ещё раз.')
  }
  return response.json() as Promise<T>
}
