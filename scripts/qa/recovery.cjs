const assert = require('node:assert/strict')
const { chromium } = require('playwright')

// Тест работает с локальной копией. Ответы сервера подменяются только в браузере.
const base = 'http://127.0.0.1:8080'
const failure = { status: 503, json: { error: { message: 'Контрольный отказ' } } }
const retryButton = { name: 'Повторить' }

async function checkRetry(page, kind, selector, modal) {
  await page.goto(base + '/search?q=LOCO')
  const link = page.locator(selector).first()
  const href = new URL(await link.getAttribute('href'), base)
  const id = href.searchParams.get('open')
  assert.ok(id)
  const label = await link.innerText()
  const path = `${base}/api/${kind}/${id}`
  await page.route(path, route => route.fulfill(failure), { times: 1 })
  await link.click()
  await page.getByText(failure.json.error.message).waitFor()
  const [response] = await Promise.all([
    page.waitForResponse(path),
    page.getByRole('button', retryButton).click(),
  ])
  assert.ok(response.ok())
  const { data } = await response.json()
  assert.equal(data.id, id)
  assert.ok(label.includes(data.title))
  assert.equal(await page.locator(modal).innerText(), data.title)
  assert.equal(page.url(), href.href)
  console.log('PASS retry loads the requested ' + kind + ' item')
}

async function checkSwitch(page) {
  // После ошибки при загрузке новости по прямой ссылке открываем другую статью.
  const old = new URL(page.url()).searchParams.get('open')
  await page.route(`${base}/api/news/${old}`, route => route.fulfill(failure), { times: 1 })
  await page.reload()
  await page.getByText(failure.json.error.message).waitFor()
  const card = page.locator('.news-card').first()
  const title = await card.locator('h3').innerText()
  await card.click()
  const modal = page.locator('.news-modal h2')
  assert.equal(await modal.innerText(), title)
  const id = new URL(page.url()).searchParams.get('open')
  assert.ok(id && id !== old)
  await page.reload()
  assert.equal(await modal.innerText(), title)
  console.log('PASS choosing another article after a failed link survives reload')
}

async function checkClose(page) {
  await page.goto(base + '/news')
  const path = /\/api\/news\/[0-9a-f-]{36}$/
  const gate = Promise.withResolvers()
  await page.route(path, async route => {
    await gate.promise
    await route.continue()
  }, { times: 1 })
  try {
    await Promise.all([page.waitForRequest(path), page.locator('.news-hero').click()])
    await page.getByLabel('Закрыть статью').click()
    const received = page.waitForResponse(path)
    gate.resolve()
    const response = await received
    await response.finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.locator('.news-modal').count(), 0)
    console.log('PASS late response does not reopen a closed article')
  } finally { gate.resolve() }
}

async function checkBoards(page) {
  await page.goto(base + '/login')
  await page.locator('#login').fill('ilya_sushkov')
  await page.locator('#password').fill('loco2026')
  await page.getByRole('button', { name: 'Войти в LOCO' }).click()
  await page.waitForURL('**/home')
  await page.goto(base + '/images')
  const pins = page.locator('.masonry-item')
  await pins.first().waitFor()
  const filtered = key => page.waitForResponse(res => {
    const url = new URL(res.url())
    return url.pathname === '/api/images' && url.searchParams.get(key)
  })
  await Promise.all([filtered('category'), page.getByRole('button', { name: 'Дизайн', exact: true }).click()])
  await page.getByRole('button', { name: /Мои доски/ }).click()
  const board = page.locator('.board-card').filter({ hasText: 'Архитектура' })
  const expected = parseInt(await board.locator('small').innerText(), 10)
  assert.ok(expected > 0)
  const [list] = await Promise.all([filtered('boardId'), board.locator('.board-cover-btn').click()])
  assert.equal((await list.json()).data.length, expected)
  await pins.nth(expected - 1).waitFor()
  assert.equal(await pins.count(), expected)
  console.log('PASS personal board ignores hidden feed filters')

  await page.route('**/api/boards/*/images/*', route => route.fulfill(failure), { times: 1 })
  await page.locator('.pin-media').first().hover()
  await page.getByText('Убрать', { exact: true }).first().click()
  await page.getByText(failure.json.error.message).waitFor()
  assert.equal(await pins.count(), expected)
  console.log('PASS failed removal preserves the board')

  await page.goto(base + '/search?q=LOCO')
  await page.locator('.search-img-tile').first().click()
  const modal = page.locator('.pin-modal')
  const like = modal.locator('.pin-modal-actions .action-pill')
  const count = await like.innerText()
  await page.route('**/api/images/*/like', route => route.fulfill(failure), { times: 1 })
  await like.click()
  await modal.getByText(failure.json.error.message).waitFor()
  assert.equal(await like.innerText(), count)
  console.log('PASS failed like keeps the correct count in the preview')
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.LOCO_CHROMIUM_PATH })
  try {
    const page = await browser.newPage({ locale: 'ru-RU', viewport: { width: 1366, height: 844 } })
    page.setDefaultTimeout(7500)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    await checkRetry(page, 'images', '.search-img-tile', '.pin-modal h2')
    await checkRetry(page, 'news', 'a[href^="/news?open="]', '.news-modal h2')
    await checkSwitch(page)
    await checkClose(page)
    await checkBoards(page)
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
