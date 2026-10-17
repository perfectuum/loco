import { ArrowUpRight, Box, Code2, Layers, MousePointer2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand } from './Brand'
import { Avatar } from './Avatar'
import { demoUser } from '../data/mockChats'

export function ContextPanel() {
  return (
    <aside className="context-panel" aria-label="О прототипе">
      <div className="brand-poster"><div className="poster-grid" /><span className="poster-kicker">БОЛЬШЕ, ЧЕМ ОБЩЕНИЕ</span><Brand /><h2>В одном<br /><span>ритме.</span></h2><div className="poster-footer">Твои люди. Твой LOCO.<ArrowUpRight size={19} /></div></div>
      <section className="profile-card"><Avatar avatarKey={demoUser.avatarKey} size="large" /><h3>{demoUser.displayName}</h3><span>@{demoUser.username}</span><span className="demo-badge">Демонстрационный профиль</span><Link to="/profile" className="secondary-button">Открыть профиль<ArrowUpRight size={15} /></Link></section>
      <section className="stage-card"><div className="stage-title"><h3>Начало большого проекта</h3><span>01</span></div><p>Собираем основу единого<br />приложения, шаг за шагом.</p><div className="stage-item"><Layers size={16} /><span>Каркас и навигация</span><i /></div><div className="stage-item"><MousePointer2 size={16} /><span>Интерфейс диалогов</span><i /></div><div className="stage-item"><Code2 size={16} /><span>Пробный сервер</span><i /></div><span className="stage-footer"><Box size={13} />Этап практики на 15.10.2026</span></section>
      <div className="context-bottom">ОБЩАЙСЯ. СОЗДАВАЙ.<br /><span>БУДЬ В ДВИЖЕНИИ.</span></div>
    </aside>
  )
}
