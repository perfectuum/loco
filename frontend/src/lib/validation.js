export function validateLogin(values) {
  const errors = {}
  const login = (values.login || '').trim()
  if (!login) {
    errors.login = 'Введите почту, никнейм или номер телефона.'
  } else if (login.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) {
    errors.login = 'Проверьте формат электронной почты.'
  }
  if (!values.password) {
    errors.password = 'Введите пароль.'
  } else if (passwordTooLong(values.password)) {
    errors.password = passwordLimitMessage
  }
  return errors
}

/** Проверяет все семь полей регистрации перед отправкой на сервер. */
export function validateRegister(values, now = new Date()) {
  const errors = {}
  const phoneDigits = (values.phone || '').replace(/[^\d]/g, '')
  if (!phoneDigits || phoneDigits.length < 10 || phoneDigits.length > 15) {
    errors.phone = 'Введите корректный номер телефона (10–15 цифр).'
  }

  const email = (values.email || '').trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Проверьте формат электронной почты.'
  }

  const username = (values.username || '').trim().toLowerCase()
  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    errors.username = 'Никнейм: 3–32 латинские буквы, цифры или _.'
  }

  const displayName = (values.displayName || '').trim()
  if (!displayName || displayName.length > 80) {
    errors.displayName = 'Укажите отображаемое имя (до 80 символов).'
  }

  const birthRaw = (values.birthDate || '').trim()
  if (!birthRaw || !/^\d{4}-\d{2}-\d{2}$/.test(birthRaw)) {
    errors.birthDate = 'Укажите корректную дату рождения.'
  } else {
    const [y, m, d] = birthRaw.split('-').map(Number)
    const parsed = new Date(Date.UTC(y, m - 1, d))
    const validCal =
      parsed.getUTCFullYear() === y &&
      parsed.getUTCMonth() === m - 1 &&
      parsed.getUTCDate() === d
    if (!validCal || parsed > now) {
      errors.birthDate = 'Укажите корректную дату рождения в прошлом.'
    } else {
      let age = now.getUTCFullYear() - y
      if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) {
        age -= 1
      }
      if (age < 13 || age > 120) {
        errors.birthDate = 'Возраст должен быть от 13 до 120 лет.'
      }
    }
  }

  const password = values.password || ''
  if (passwordTooLong(password)) {
    errors.password = passwordLimitMessage
  } else if ([...password].length < 6) {
    errors.password = 'Пароль должен содержать не менее 6 символов.'
  }

  if (!values.confirmPassword || values.confirmPassword !== password) {
    errors.confirmPassword = 'Пароли не совпадают.'
  }

  return errors
}

const passwordLimitMessage = 'Сократите пароль до 72 байт в UTF-8.'
const utf8 = new TextEncoder()

function passwordTooLong(password) {
  return utf8.encode(password).byteLength > 72
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

const russianCount = new Intl.PluralRules('ru')

export function countLabel(count, one, few, many) {
  const form = russianCount.select(count)
  if (form === 'one') return one
  if (form === 'few') return few
  return many
}

export function formatViews(count) {
  const n = Number(count) || 0
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}
