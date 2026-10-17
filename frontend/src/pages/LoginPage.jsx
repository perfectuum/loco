import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Eye, EyeOff, CheckCircle2, LockKeyhole, UserRound, Sparkles } from 'lucide-react'
import { Brand } from '../components/Brand'

function validate(values) {
  const errors = {}
  const login = values.login.trim()
  if (!login) errors.login = 'Введите почту или никнейм.'
  else if (login.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) errors.login = 'Проверьте формат электронной почты.'
  else if (!login.includes('@') && !/^[a-zA-Z0-9_]{3,32}$/.test(login)) errors.login = 'Никнейм: 3–32 латинские буквы, цифры или знак _.'
  if (!values.password) errors.password = 'Введите пароль.'
  else if (values.password.length < 6) errors.password = 'Пароль должен содержать не менее 6 символов.'
  return errors
}

export function LoginPage() {
  const [values, setValues] = useState({ login: '', password: '' })
  const [errors, setErrors] = useState({})
  const [visible, setVisible] = useState(false)
  const [checked, setChecked] = useState(false)
  function update(key, value) {
    setValues(previous => ({ ...previous, [key]: value }))
    setErrors(previous => ({ ...previous, [key]: undefined }))
    setChecked(false)
  }
  function submit(event) {
    event.preventDefault()
    const nextErrors = validate(values)
    setErrors(nextErrors)
    setChecked(Object.keys(nextErrors).length === 0)
    if (Object.keys(nextErrors).length > 0) document.getElementById(Object.keys(nextErrors)[0]).focus()
  }
  return (
    <main className="login-page">
      <section className="login-art"><Link to="/messages" aria-label="LOCO — к прототипу"><Brand /></Link><div className="login-orbit orbit-one" /><div className="login-orbit orbit-two" /><img className="login-big-mark" src="/assets/mark.svg" alt="" /><div className="login-art-copy"><span className="eyebrow">ТВОЁ НОВОЕ ПРОСТРАНСТВО</span><h1>Ближе<br />к своим<span>.</span></h1><p>Общайся. Создавай.<br />Будь в движении.</p></div><span className="login-art-bottom">LOCO / MULTIAPP<span>ПРОТОТИП 0.1</span></span></section>
      <section className="login-form-side"><Link to="/messages" className="back-link"><ArrowLeft size={17} />К прототипу</Link><div className="login-form-wrap"><span className="login-label"><Sparkles size={14} />НАЧИНАЕТСЯ С ТЕБЯ</span><h2>С возвращением</h2><p className="login-subtitle">Твоё пространство уже ждёт.</p><form onSubmit={submit} noValidate>
        <div className="form-field"><label htmlFor="login">Почта или никнейм</label><div className={`form-input ${errors.login ? 'input-error' : ''}`}><UserRound size={19} /><input id="login" name="username" autoComplete="username" placeholder="you@example.com" value={values.login} maxLength={254} onChange={e => update('login', e.target.value)} aria-invalid={Boolean(errors.login)} aria-describedby={errors.login ? 'login-error' : undefined} /></div>{errors.login && <span id="login-error" className="field-error" role="alert">{errors.login}</span>}</div>
        <div className="form-field"><label htmlFor="password">Пароль</label><div className={`form-input ${errors.password ? 'input-error' : ''}`}><LockKeyhole size={19} /><input id="password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" placeholder="Не менее 6 символов" value={values.password} maxLength={128} onChange={e => update('password', e.target.value)} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'password-error' : undefined} /><button type="button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>{errors.password && <span id="password-error" className="field-error" role="alert">{errors.password}</span>}</div>
        <button className="primary-button" type="submit">Проверить форму<ArrowRight size={18} /></button>
        {checked && <div className="form-success" role="status"><CheckCircle2 size={20} /><span>Поля заполнены корректно. Серверная авторизация ещё не подключена.</span></div>}
      </form><div className="login-divider"><span />ИЛИ<span /></div><Link to="/messages" className="secondary-button demo-entry">Открыть прототип без входа<ArrowUpRightIcon /></Link><p className="login-disclaimer"><LockKeyhole size={12} />Учебная форма. Данные не отправляются и не сохраняются.</p></div><span className="login-bottom">Производственная практика ПП.01.01 · Этап на 15.10.2026</span></section>
    </main>
  )
}

function ArrowUpRightIcon() {
  return <ArrowRight size={17} className="-rotate-45" />
}
