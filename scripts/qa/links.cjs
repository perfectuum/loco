const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = 'http://127.0.0.1:8080'

// В демобазе поиск по слову «LOCO» возвращает и публикации, и изображения.
async function verify(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'ru-RU' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  try {
    await page.goto(base + '/search?q=LOCO')
    const post = page.locator('.search-post-row').first()
    const text = await post.locator('span').innerText()
    await post.click()
    await page.waitForURL(/\/home\?open=.+/)
    for (const reload of [false, true]) {
      if (reload) await page.reload()
      assert.equal(await page.locator('.post-card .post-body').innerText(), text)
      assert.equal(await page.locator('.post-card').count(), 1)
    }
    await page.goBack()
    await page.waitForURL('**/search?q=LOCO')
    const pin = page.locator('.search-img-tile').first()
    const name = await pin.locator('span').innerText()
    await pin.click()
    await page.waitForURL(/\/images\?open=.+/)
    for (const reload of [false, true]) {
      if (reload) await page.reload()
      assert.equal(await page.locator('.pin-modal h2').innerText(), name)
    }
    await page.getByRole('button', { name: 'Закрыть изображение' }).click()
    await page.waitForURL('**/images')
    assert.equal(await page.locator('.pin-modal').count(), 0)
    assert.deepEqual(errors, [])
    console.log(`PASS search details, reload, back and close at ${width}px`)
  } finally { await page.close() }
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.LOCO_CHROMIUM_PATH })
  try { for (const width of [1366, 390]) await verify(browser, width) }
  finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
