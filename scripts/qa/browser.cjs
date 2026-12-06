const assert = require('node:assert/strict')
const { mkdtemp } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { chromium } = require('playwright')
const project = join(__dirname, '../..')
const origin = 'http://127.0.0.1:8080'
const suffix = String(Date.now()).slice(-8)
const account = 'auditui' + suffix
const password = 'practice-check-2026'
let passed = 0
let failed = 0
const jsErrors = []

async function test(name, scenario) {
  try {
    await scenario()
    passed++
    console.log('PASS', name)
  } catch (error) {
    failed++
    console.log('FAIL', name, error.message)
  }
}

async function newPage(browser, viewport) {
  const page = await browser.newPage({ viewport, locale: 'ru-RU' })
  page.on('pageerror', error => jsErrors.push(error.message))
  page.setDefaultTimeout(4500)
  return page
}

async function login(page, username, secret = 'loco2026') {
  await page.goto(origin + '/login')
  await page.locator('#login').fill(username)
  await page.locator('#password').fill(secret)
  await page.getByRole('button', { name: 'Войти в LOCO' }).click()
  await page.waitForURL('**/home')
  await page.locator('.sidebar-profile').waitFor({ state: 'attached' })
}

function nav(page, title) {
  return page.locator('nav.main-nav').locator('a').filter({ hasText: title }).first()
}

async function usingNav(page, title, pathname) {
  await nav(page, title).click()
  await page.waitForURL(url => url.pathname.startsWith(pathname))
  await page.locator('main').waitFor()
}

function demo(file) {
  return join(project, 'media', 'demo', file)
}

async function main() {
  const screenshotDir = await mkdtemp(join(tmpdir(), 'loco-qa-'))
  console.log('Screenshots:', screenshotDir)
  const browser = await chromium.launch({
    executablePath: process.env.LOCO_CHROMIUM_PATH,
    headless: true
  })
  const viewport = { width: 1366, height: 768 }
  try {
    const page = await newPage(browser, viewport)
    const partner = await newPage(browser, viewport)
    await login(page, 'ilya_sushkov')
    await login(partner, 'daniil_korotaev')
    const messages = []
    partner.on('websocket', socket => {
      socket.on('framereceived', ({ payload }) => {
        try {
          const event = JSON.parse(String(payload))
          if (event.type === 'message:new') messages.push(event.data?.body)
        } catch { }
      })
    })

    await test('seven-field registration, validation, auto profile, reload and logout', async () => {
      const guest = await newPage(browser, viewport)
      try {
        await guest.goto(origin + '/login')
        await guest.getByRole('tab', { name: 'Регистрация' }).click()
        const entries = {
          phone: '+798' + suffix,
          email: account + '@example.test',
          username: account,
          displayName: 'Пользователь проверки',
          birthDate: '2002-03-15',
          password,
          confirm: 'wrong'
        }
        for (const [id, value] of Object.entries(entries)) {
          await guest.locator('#reg-' + id).fill(value)
        }
        const submit = guest.getByRole('button', { name: 'Зарегистрироваться' })
        await submit.click()
        await guest.locator('.field-error').filter({ hasText: /парол/i }).first().waitFor()
        await guest.locator('#reg-confirm').fill(password)
        await submit.click()
        await guest.waitForURL('**/home')
        await usingNav(guest, 'Профиль', '/profile')
        await guest.getByRole('heading', { name: entries.displayName }).waitFor()
        await guest.reload()
        await guest.getByRole('heading', { name: entries.displayName }).waitFor()
        await guest.locator('main').getByRole('button', { name: 'Выйти', exact: true }).click()
        await guest.waitForURL('**/login')
      } finally {
        await guest.close()
      }
    })

    await test('feed: publish through UI, another user sees it, delete own post', async () => {
      await page.goto(origin + '/home')
      const body = 'Проверочная запись ' + suffix
      await page.getByPlaceholder('Напишите пост', { exact: false }).fill(body)
      await page.getByRole('button', { name: 'Опубликовать' }).click()
      const article = page.locator('.post-card').filter({ hasText: body })
      await article.waitFor()
      await partner.goto(origin + '/home')
      await partner.locator('.post-card').filter({ hasText: body }).waitFor()
      await article.getByRole('button', { name: 'Удалить публикацию' }).click()
      await article.waitFor({ state: 'detached' })
    })

    await test('private chat in two browser profiles, two directions and WebSocket without reload', async () => {
      const token = (await page.evaluate(() => localStorage.getItem('loco_refresh_token'))) !== null
      assert.equal(token, true)
      await usingNav(page, 'Сообщения', '/messages')
      await usingNav(partner, 'Сообщения', '/messages')
      await page.locator('[aria-label="Список диалогов"]').getByText('Даниил Коротаев', { exact: true }).click()
      await partner.locator('[aria-label="Список диалогов"]').getByText('Илья Сушков', { exact: true }).click()
      await page.locator('.ws-pill.is-online').waitFor()
      await partner.locator('.ws-pill.is-online').waitFor()
      const receivingURL = partner.url()
      const text = 'Сообщение без перезагрузки ' + suffix
      await partner.evaluate(() => { window.auditBrowserDocument = true })
      await page.getByPlaceholder('Написать сообщение...').fill(text)
      await page.getByRole('button', { name: 'Отправить сообщение' }).click()
      await partner.locator('[aria-label="Чат"]').getByText(text, { exact: true }).waitFor()
      assert.equal(partner.url(), receivingURL)
      assert.ok(await partner.evaluate(() => window.auditBrowserDocument))
      assert.ok(messages.includes(text), 'browser did not receive the message:new frame')
      const response = 'Ответ без перезагрузки ' + suffix
      await partner.getByPlaceholder('Написать сообщение...').fill(response)
      await partner.getByRole('button', { name: 'Отправить сообщение' }).click()
      await page.locator('[aria-label="Чат"]').getByText(response, { exact: true }).waitFor()
      await page.screenshot({ path: join(screenshotDir, 'chat-realtime.png') })
    })

    await test('one SPA document; audio passes video, images and news; chat state and music controls', async () => {
      await usingNav(page, 'Музыка', '/music')
      await page.getByRole('button', { name: 'Воспроизвести Boss Arena' }).click()
      await page.waitForFunction(() => {
        const audio = document.querySelector('audio')
        return !!audio && audio.currentTime > 0.1 && !audio.paused
      })
      const before = await page.evaluate(() => {
        const audio = document.querySelector('audio')
        window.auditAudio = audio
        return { time: audio.currentTime, src: audio.currentSrc }
      })
      for (const [title, path] of [['Видео', '/video'], ['Изображения', '/images'], ['Новости', '/news'], ['Сообщения', '/messages']]) {
        await usingNav(page, title, path)
      }
      await page.waitForFunction(time => document.querySelector('audio') === window.auditAudio && document.querySelector('audio').currentTime > time + 0.2, before.time)
      const after = await page.evaluate(() => ({ src: window.auditAudio.currentSrc, paused: window.auditAudio.paused }))
      assert.equal(after.src, before.src)
      assert.equal(after.paused, false)
      await page.locator('[aria-label="Чат"]').getByRole('heading', { name: 'Даниил Коротаев' }).waitFor()
      const player = page.locator('.global-player')
      await player.getByRole('button', { name: 'Пауза' }).click()
      assert.equal(await page.locator('audio').evaluate(audio => audio.paused), true)
      await player.getByLabel('Позиция трека').press('Home')
      assert.equal(await page.locator('audio').evaluate(audio => audio.currentTime), 0)
      await player.getByLabel('Громкость', { exact: true }).press('Home')
      assert.equal(await page.locator('audio').evaluate(audio => audio.volume), 0)
      await player.getByRole('button', { name: 'Следующий трек' }).click()
      await page.waitForFunction(src => document.querySelector('audio').currentSrc !== src, before.src)
      await player.getByRole('button', { name: 'Предыдущий трек' }).click()
      await page.waitForFunction(src => document.querySelector('audio').currentSrc === src, before.src)
    })

    await test('playlist creation and display in music UI', async () => {
      await page.goto(origin + '/music')
      await page.getByRole('button', { name: 'Новый плейлист' }).click()
      await page.getByPlaceholder('Название плейлиста').fill('Плейлист ' + suffix)
      await page.getByRole('button', { name: 'Создать плейлист' }).click()
      await page.getByRole('tab', { name: /^Плейлисты/ }).click()
      await page.getByRole('heading', { name: 'Плейлист ' + suffix, exact: true }).waitFor()
    })

    await test('publish video with cover, play/pause, seek, volume, fullscreen, comment', async () => {
      await page.goto(origin + '/video')
      await page.getByRole('button', { name: 'Опубликовать видео' }).click()
      const modal = page.locator('.modal-form')
      const title = 'Проверочное видео ' + suffix
      await modal.getByPlaceholder('Название видео').fill(title)
      await modal.getByPlaceholder('Описание видео').fill('Описание ' + suffix)
      await modal.locator('input[type="file"]').nth(0).setInputFiles(demo('video/video-1.webm'))
      await modal.locator('input[type="file"]').nth(1).setInputFiles(demo('thumbs/video-1.jpg'))
      await modal.getByRole('button', { name: 'Опубликовать', exact: true }).click()
      await page.waitForURL(url => /^\/video\/[^/]+$/.test(url.pathname))
      await page.getByRole('heading', { name: title }).waitFor()
      const video = page.locator('main video').first()
      const videoPlayer = page.locator('.vp-controls')
      await videoPlayer.getByRole('button', { name: 'Воспроизвести' }).click()
      await page.waitForFunction(() => document.querySelector('main video')?.currentTime > 0.1)
      await videoPlayer.getByRole('button', { name: 'Пауза' }).click()
      await page.getByLabel('Перемотка видео').press('End')
      assert.ok(await video.evaluate(player => player.currentTime >= player.duration - 0.2))
      await page.getByLabel('Громкость видео').press('Home')
      assert.equal(await video.evaluate(player => player.volume), 0)
      await page.getByRole('button', { name: 'Полный экран' }).click()
      await page.waitForFunction(() => !!document.fullscreenElement)
      await page.evaluate(() => document.exitFullscreen())
      await page.getByPlaceholder('Оставьте комментарий к видео...').fill('Видео работает ' + suffix)
      await page.locator('.comment-form').getByRole('button', { name: 'Отправить' }).click()
      await page.getByText('Видео работает ' + suffix, { exact: true }).waitFor()
    })

    await test('image upload and gallery; create a board in UI', async () => {
      await page.goto(origin + '/images')
      await page.getByRole('button', { name: 'Загрузить фото' }).click()
      const modal = page.locator('.modal-form')
      const title = 'Проверочная картинка ' + suffix
      await modal.getByPlaceholder('Название', { exact: true }).fill(title)
      await modal.locator('input[type="file"]').setInputFiles(demo('images/pin-1.jpg'))
      await modal.getByRole('button', { name: 'Опубликовать', exact: true }).click()
      await page.locator('.masonry-item').filter({ hasText: title }).waitFor()
      await page.getByRole('button', { name: 'Новая доска' }).click()
      await page.getByPlaceholder('Название доски', { exact: false }).fill('Доска ' + suffix)
      await page.getByRole('button', { name: 'Создать доску' }).click()
      await page.getByRole('button', { name: /^Мои доски/ }).click()
      await page.getByText('Доска ' + suffix, { exact: true }).waitFor()
    })

    await test('separate news, article overlay, search types, light/dark theme and notifications', async () => {
      await page.goto(origin + '/news')
      const news = page.locator('.news-hero')
      await news.waitFor()
      await news.click()
      await page.locator('.news-modal .news-content').waitFor()
      await page.getByRole('button', { name: 'Закрыть статью' }).click()
      await page.getByRole('button', { name: 'Технологии', exact: true }).click()
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.news-hero .news-cat, .news-card .news-cat')].length > 0 &&
        [...document.querySelectorAll('.news-hero .news-cat, .news-card .news-cat')].every(node => node.textContent === 'Технологии')
      )
      await page.getByLabel('Глобальный поиск по LOCO').fill('LOCO')
      await page.getByLabel('Глобальный поиск по LOCO').press('Enter')
      await page.waitForURL(url => url.pathname === '/search')
      await page.getByText(/Посты \([1-9]/).waitFor()
      await page.getByText(/Видео \([1-9]/).waitFor()
      await page.getByRole('button', { name: 'Видео', exact: true }).click()
      await page.getByText(/Видео \([1-9]/).waitFor()
      const themeButton = page.getByRole('button', { name: /Включить .* тему/ })
      const before = await themeButton.getAttribute('aria-label')
      await themeButton.click()
      const after = await themeButton.getAttribute('aria-label')
      assert.notEqual(before, after)
      await page.reload()
      assert.equal(await themeButton.getAttribute('aria-label'), after)
      await page.getByRole('button', { name: 'Уведомления', exact: true }).click()
      await page.getByRole('dialog', { name: 'Уведомления' }).waitFor()
    })

    await test('responsive routes at 1920×1080, 1366×768, 390×844, 320×650', async () => {
      for (const [width, height] of [[1920,1080], [1366,768], [390,844], [320,650]]) {
        const candidate = await newPage(browser, { width, height })
        try {
          await login(candidate, 'ilya_sushkov')
          for (const [title, path] of [['Главная','/home'], ['Сообщения','/messages'], ['Музыка','/music'], ['Видео','/video'], ['Изображения','/images'], ['Новости','/news']]) {
            await usingNav(candidate, title, path)
            await candidate.locator('main h1').first().waitFor()
            const data = await candidate.evaluate(() => ({
              viewport: document.documentElement.clientWidth,
              scrollWidth: document.documentElement.scrollWidth,
              mainWidth: document.querySelector('main').clientWidth
            }))
            assert.equal(data.viewport, width)
            assert.ok(data.scrollWidth <= data.viewport + 1, path + ' overflows')
            assert.ok(data.mainWidth >= Math.min(width - 10, 530), path + ' content unexpectedly narrow')
          }
          await candidate.goto(origin + '/profile')
          await candidate.getByRole('heading', { name: 'Илья Сушков' }).waitFor()
          await candidate.goto(origin + '/home')
          await candidate.locator('.post-card').first().waitFor()
          await candidate.screenshot({ path: join(screenshotDir, 'feed-' + width + '.png') })
          console.log('  viewport verified:', width, 'x', height)
        } finally {
          await candidate.close()
        }
      }
    })
  } finally {
    await browser.close()
  }
  console.log('Browser:', passed, 'passed;', failed, 'failed; page errors:', jsErrors.length)
  if (jsErrors.length) console.log([...new Set(jsErrors)].join('\n'))
  process.exitCode = failed || jsErrors.length ? 1 : 0
}

main().catch(error => { console.error(error); process.exitCode = 1 })
