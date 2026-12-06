const assert = require('node:assert/strict')
const { chromium, devices } = require('playwright')
const origin = 'http://127.0.0.1:8080'
const note = 'Проверка с эмуляцией Pixel 7 ' + Date.now()

async function login(target, username) {
  await target.goto(origin + '/login')
  await target.locator('#login').fill(username)
  await target.locator('#password').fill('loco2026')
  await target.getByRole('button', { name: 'Войти в LOCO' }).click()
  await target.waitForURL('**/home')
  await target.locator('.sidebar-profile').waitFor({ state: 'attached' })
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.LOCO_CHROMIUM_PATH,
    headless: true
  })
  try {
    const mobile = await browser.newPage({ ...devices['Pixel 7'], locale: 'ru-RU' })
    const recipient = await browser.newPage({ viewport: { width: 1366, height: 768 }, locale: 'ru-RU' })
    mobile.setDefaultTimeout(5000)
    recipient.setDefaultTimeout(5000)
    const received = []
    const errors = []
    const api = new Set()
    mobile.on('pageerror', err => errors.push(err.message))
    mobile.on('response', response => {
      const url = new URL(response.url())
      if (url.pathname.startsWith('/api/') && response.ok()) api.add(url.pathname)
    })
    recipient.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
      try {
        const event = JSON.parse(String(payload))
        if (event.type === 'message:new') received.push(event.data?.body)
      } catch {}
    }))
    await Promise.all([login(mobile, 'ilya_sushkov'), login(recipient, 'daniil_korotaev')])
    const device = await mobile.evaluate(() => ({
      userAgent: navigator.userAgent,
      touch: navigator.maxTouchPoints,
      width: document.documentElement.clientWidth
    }))
    assert.match(device.userAgent, /Android.*Pixel 7.*Mobile/)
    assert.ok(device.touch > 0)
    assert.equal(device.width, devices['Pixel 7'].viewport.width)
    for (const [label, path] of [['Музыка', '/music'], ['Видео', '/video'], ['Изображения', '/images'], ['Новости', '/news'], ['Сообщения','/messages']]) {
      await mobile.locator('nav.main-nav a').filter({ hasText: label }).tap()
      await mobile.waitForURL(url => url.pathname.startsWith(path))
      await mobile.locator('main h1').first().waitFor()
    }
    await recipient.goto(origin + '/messages')
    await recipient.locator('[aria-label="Список диалогов"]').getByText('Илья Сушков', { exact: true }).click()
    await mobile.locator('[aria-label="Список диалогов"]').getByText('Даниил Коротаев', { exact: true }).tap()
    await mobile.locator('.ws-pill.is-online').waitFor({ state: 'attached' })
    await recipient.locator('.ws-pill.is-online').waitFor()
    await mobile.getByPlaceholder('Написать сообщение...').fill(note)
    await mobile.getByRole('button', { name: 'Отправить сообщение' }).tap()
    await recipient.locator('[aria-label="Чат"]').getByText(note, { exact: true }).waitFor()
    assert.ok(received.includes(note))
    for (const path of ['/api/auth/login', '/api/tracks', '/api/videos', '/api/images', '/api/news', '/api/chats']) {
      assert.ok(api.has(path), path + ' did not respond successfully')
    }
    assert.deepEqual(errors, [])
    console.log('PASS Pixel 7 emulation in Chromium:', device.width + ' CSS px, Android mobile user agent, touch input, login, navigation, HTTP API and real-time chat')
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
