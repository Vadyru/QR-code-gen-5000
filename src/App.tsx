import { useEffect, useState } from 'react'
import { FolderOpen, ScanLine } from 'lucide-react'
import { Home, NewProject, ProjectList } from './Home'
import ProjectPage from './ProjectPage'
import { readAccess, savedProjects } from './model'
import { Empty } from './ui'

export default function App() {
  const [path, setPath] = useState(window.location.hash || '#/')
  const [projects, setProjects] = useState(savedProjects)
  const [newOptions, setNewOptions] = useState({ url: '', initialCode: false })
  const access = readAccess(path)

  useEffect(() => {
    function route() {
      const next = window.location.hash || '#/'
      setPath(next)
      if (next !== '#/new') setNewOptions({ url: '', initialCode: false })
    }
    function refresh() { setProjects(savedProjects()) }
    window.addEventListener('hashchange', route)
    window.addEventListener('storage', refresh)
    window.addEventListener('qr-projects-changed', refresh)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('qr-projects-changed', refresh)
    }
  }, [])

  useEffect(() => { window.scrollTo(0, 0) }, [path])
  const inProjects = path !== '#/'

  return <div className="shell">
    <a className="skip" href="#workspace" onClick={event => { event.preventDefault(); document.getElementById('workspace')?.focus() }}>К содержанию</a>
    <aside className="sidebar">
      <a className="brand" href="#/" aria-label="QR GEN 5000 — генератор">
        <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" width="42" height="42" />
        <span>QR GEN <b>5000</b></span>
      </a>
      <nav aria-label="Основное меню">
        <a href="#/" aria-current={inProjects ? undefined : 'page'}><ScanLine size={20} /> Генератор</a>
        <a href="#/projects" aria-current={inProjects ? 'page' : undefined}><FolderOpen size={20} /> Мои проекты</a>
      </nav>
    </aside>
    <main id="workspace" className="workspace" tabIndex={-1}>
      <div className="workspace-inner">
        {path === '#/' ? <Home onStart={(url, initialCode) => {
          setNewOptions({ url, initialCode })
          window.location.hash = '#/new'
        }} /> : path === '#/projects' ? <ProjectList projects={projects} />
          : path === '#/new' ? <NewProject options={newOptions} />
          : access ? <ProjectPage key={path} access={access} />
          : <section className="card"><Empty title="Страница не найдена" action={<a className="btn secondary" href="#/">К генератору</a>}>Проверьте ссылку и попробуйте ещё раз.</Empty></section>}
      </div>
    </main>
  </div>
}
