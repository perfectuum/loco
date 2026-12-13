import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Phone,
  Sparkles,
  UserRound,
  AtSign,
  Zap,
} from 'lucide-react'
import { Brand } from '../components/Brand'
import { useAuth } from '../context/AuthContext'
import { validateLogin, validateRegister } from '../lib/validation'

const DEMO_ACCOUNTS = [
  { label: 'Илья Сушков', login: 'ilya_sushkov', role: 'Frontend · React и UI' },
  { label: 'Даниил Коротаев', login: 'daniil_korotaev', role: 'Backend · Go и PostgreSQL' },
]

export function LoginPage() {
  const { login, register } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState('login')
  const [loginValues, setLoginValues] = useState({ login: '', password: '' })
  const [regValues, setRegValues] = useState({
    phone: '',
    email: '',
    username: '',
    displayName: '',
    birthDate: '',
    password: '',
    confirmPassword: '',
  })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  function switchMode(nextMode) {
    setMode(nextMode)
    setErrors({})
    setServerError('')
  }

  function updateLogin(key, val) {
    setLoginValues(p => ({ ...p, [key]: val }))
    setErrors(p => ({ ...p, [key]: undefined }))
    setServerError('')
  }

  function updateReg(key, val) {
    setRegValues(p => ({ ...p, [key]: val }))
    setErrors(p => ({ ...p, [key]: undefined }))
    setServerError('')
  }

  async function submitLogin(e) {
    e.preventDefault()
    const nextErr = validateLogin(loginValues)
    setErrors(nextErr)
    setServerError('')
    if (Object.keys(nextErr).length > 0) return

    setSubmitting(true)
    try {
      await login(loginValues.login.trim(), loginValues.password)
      navigate('/home')
    } catch (err) {
      setServerError(err.message || 'Не удалось войти.')
    } finally {
      setSubmitting(false)
    }
  }

  /** Проверяет форму регистрации и показывает ошибки сервера у соответствующих полей. */
  async function submitRegister(e) {
    e.preventDefault()
    const nextErr = validateRegister(regValues)
    setErrors(nextErr)
    setServerError('')
    if (Object.keys(nextErr).length > 0) return

    setSubmitting(true)
    try {
      await register({
        ...regValues,
        username: regValues.username.trim().toLowerCase(),
        email: regValues.email.trim(),
        displayName: regValues.displayName.trim(),
      })
      navigate('/home')
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length > 0) {
        setErrors(err.fields)
      }
      setServerError(err.message || 'Ошибка регистрации.')
    } finally {
      setSubmitting(false)
    }
  }

  async function demoSignIn(accountLogin) {
    setSubmitting(true)
    setServerError('')
    try {
      await login(accountLogin, 'loco2026')
      navigate('/home')
    } catch (err) {
      setServerError(err.message || 'Не удалось выполнить демо-вход.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-art">
        <Link to="/home" aria-label="LOCO — на главную"><Brand /></Link>
        <div className="login-orbit orbit-one" />
        <div className="login-orbit orbit-two" />
        <img className="login-big-mark" src="/assets/mark.svg" alt="" />
        <div className="login-art-copy">
          <span className="eyebrow">ПЛАТФОРМА LOCO</span>
          <h1>Общайся.<br />Создавай<span>.</span></h1>
          <p>Лента постов, чаты, музыка, видео, подборки картинок и новости под одним аккаунтом.</p>
        </div>
        <span className="login-art-bottom">LOCO MULTIAPP<span>JWT · WEBSOCKET · POSTGRESQL</span></span>
      </section>

      <section className="login-form-side">
        <Link to="/home" className="back-link"><ArrowLeft size={17} />Открыть ленту без входа</Link>

        <div className="login-form-wrap">
          <span className="login-label"><Sparkles size={14} />АККАУНТ LOCO</span>
          <h2>{mode === 'login' ? 'Вход' : 'Регистрация'}</h2>
          <p className="login-subtitle">
            {mode === 'login'
              ? 'Войдите, чтобы писать в чаты, публиковать посты и сохранять подборки.'
              : 'Заполните все поля ниже, чтобы создать профиль.'}
          </p>

          <div className="auth-switcher" role="tablist" aria-label="Режим авторизации">
            <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => switchMode('login')}>
              Вход
            </button>
            <button type="button" role="tab" aria-selected={mode === 'register'} onClick={() => switchMode('register')}>
              Регистрация
            </button>
          </div>

          {serverError && (
            <div className="auth-alert" role="alert">{serverError}</div>
          )}

          {mode === 'login' ? (
            <form onSubmit={submitLogin} noValidate>
              <div className="form-field">
                <label htmlFor="login">Почта, никнейм или телефон</label>
                <div className={`form-input ${errors.login ? 'input-error' : ''}`}>
                  <UserRound size={18} />
                  <input
                    id="login"
                    name="username"
                    autoComplete="username"
                    placeholder="ilya_sushkov или sushkov@example.test"
                    value={loginValues.login}
                    onChange={e => updateLogin('login', e.target.value)}
                  />
                </div>
                {errors.login && <span className="field-error" role="alert">{errors.login}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="password">Пароль</label>
                <div className={`form-input ${errors.password ? 'input-error' : ''}`}>
                  <LockKeyhole size={18} />
                  <input
                    id="password"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Введите пароль"
                    value={loginValues.password}
                    onChange={e => updateLogin('password', e.target.value)}
                  />
                  <button type="button" onClick={() => setShowPass(v => !v)} aria-label={showPass ? 'Скрыть пароль' : 'Показать пароль'}>
                    {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors.password && <span className="field-error" role="alert">{errors.password}</span>}
              </div>

              <button className="primary-button auth-submit" type="submit" disabled={submitting}>
                <span>{submitting ? 'Выполняется вход...' : 'Войти в LOCO'}</span>
                <ArrowRight size={18} />
              </button>
            </form>
          ) : (
            <form onSubmit={submitRegister} noValidate className="register-grid">
              <div className="form-field">
                <label htmlFor="reg-phone">Номер телефона</label>
                <div className={`form-input ${errors.phone ? 'input-error' : ''}`}>
                  <Phone size={17} />
                  <input id="reg-phone" type="tel" placeholder="+7 900 123-45-67" value={regValues.phone} onChange={e => updateReg('phone', e.target.value)} />
                </div>
                {errors.phone && <span className="field-error">{errors.phone}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="reg-email">Электронная почта</label>
                <div className={`form-input ${errors.email ? 'input-error' : ''}`}>
                  <Mail size={17} />
                  <input id="reg-email" type="email" placeholder="you@example.com" value={regValues.email} onChange={e => updateReg('email', e.target.value)} />
                </div>
                {errors.email && <span className="field-error">{errors.email}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="reg-username">Никнейм (username)</label>
                <div className={`form-input ${errors.username ? 'input-error' : ''}`}>
                  <AtSign size={17} />
                  <input id="reg-username" placeholder="ivan_dev" value={regValues.username} onChange={e => updateReg('username', e.target.value)} />
                </div>
                {errors.username && <span className="field-error">{errors.username}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="reg-displayName">Отображаемое имя</label>
                <div className={`form-input ${errors.displayName ? 'input-error' : ''}`}>
                  <UserRound size={17} />
                  <input id="reg-displayName" placeholder="Иван Петров" value={regValues.displayName} onChange={e => updateReg('displayName', e.target.value)} />
                </div>
                {errors.displayName && <span className="field-error">{errors.displayName}</span>}
              </div>

              <div className="form-field span-2">
                <label htmlFor="reg-birthDate">Дата рождения</label>
                <div className={`form-input ${errors.birthDate ? 'input-error' : ''}`}>
                  <Calendar size={17} />
                  <input id="reg-birthDate" type="date" value={regValues.birthDate} onChange={e => updateReg('birthDate', e.target.value)} />
                </div>
                {errors.birthDate && <span className="field-error">{errors.birthDate}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="reg-password">Пароль</label>
                <div className={`form-input ${errors.password ? 'input-error' : ''}`}>
                  <LockKeyhole size={17} />
                  <input id="reg-password" type={showPass ? 'text' : 'password'} placeholder="От 6 символов, до 72 байт" value={regValues.password} onChange={e => updateReg('password', e.target.value)} />
                </div>
                {errors.password && <span className="field-error">{errors.password}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="reg-confirm">Повтор пароля</label>
                <div className={`form-input ${errors.confirmPassword ? 'input-error' : ''}`}>
                  <LockKeyhole size={17} />
                  <input id="reg-confirm" type={showPass ? 'text' : 'password'} placeholder="Повторите пароль" value={regValues.confirmPassword} onChange={e => updateReg('confirmPassword', e.target.value)} />
                </div>
                {errors.confirmPassword && <span className="field-error">{errors.confirmPassword}</span>}
              </div>

              <div className="span-2">
                <button className="primary-button auth-submit" type="submit" disabled={submitting}>
                  <span>{submitting ? 'Регистрация...' : 'Зарегистрироваться'}</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </form>
          )}

          <div className="login-divider"><span />БЫСТРЫЙ ВХОД<span /></div>

          <div className="demo-accounts-grid">
            {DEMO_ACCOUNTS.map(acc => (
              <button
                key={acc.login}
                type="button"
                className="demo-account-btn"
                disabled={submitting}
                onClick={() => demoSignIn(acc.login)}
              >
                <Zap size={15} />
                <div>
                  <strong>{acc.label}</strong>
                  <small>@{acc.login} · {acc.role}</small>
                </div>
              </button>
            ))}
          </div>
          <p className="login-disclaimer"><LockKeyhole size={12} />Пароль профилей команды: <code>loco2026</code> · JWT Access + Refresh + bcrypt</p>
        </div>
      </section>
    </main>
  )
}
