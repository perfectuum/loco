const assert = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const origin = 'http://127.0.0.1:8080'
const project = join(__dirname, '../..')
const suffix = String(Date.now()).slice(-8)
const phrase = 'Проверка LOCO ' + suffix
let passed = 0
let failed = 0

async function request(path, { method = 'GET', body, token, expectStatus } = {}) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const response = await fetch(origin + path, { method, headers, body, signal: AbortSignal.timeout(6000) })
  const value = await response.json()
  if (expectStatus !== undefined) {
    assert.equal(response.status, expectStatus, method + ' ' + path + ' ' + (value.error?.code || ''))
  } else {
    assert.equal(response.ok, true, method + ' ' + path + ' got ' + response.status + ' ' + (value.error?.code || ''))
  }
  return value
}

const read = (path, token) => request('/api' + path, { token })
const post = (path, body, token) => request('/api' + path, { method: 'POST', body, token })
const patch = (path, body, token) => request('/api' + path, { method: 'PATCH', body, token })
const remove = (path, token) => request('/api' + path, { method: 'DELETE', token })

async function upload(file, mime, token) {
  const body = new FormData()
  body.set('file', new Blob([await readFile(join(project, 'media', 'demo', file))], { type: mime }), file.split('/').at(-1))
  const result = await post('/upload', body, token)
  const url = result.data?.url || result.url
  assert.ok(url?.startsWith('/uploads/'))
  const media = await fetch(origin + url)
  assert.equal(media.status, 200)
  assert.ok(media.headers.get('content-type').includes(mime))
  return url
}

async function check(name, run) {
  try {
    await run()
    passed++
    console.log('PASS', name)
  } catch (error) {
    failed++
    console.log('FAIL', name, error.message)
  }
}

async function main() {
  await check('session endpoints reject trailing JSON without changing cookies', async () => {
    for (const route of ['register', 'login', 'refresh', 'logout']) {
      for (const suffix of [' {}', ' null', ' trailing', ' {']) {
        const response = await fetch(origin + '/api/auth/' + route, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}' + suffix,
          signal: AbortSignal.timeout(6000)
        })
        assert.equal(response.status, 400, route + suffix)
        assert.equal((await response.json()).error?.code, 'invalid_json', route + suffix)
        assert.equal(response.headers.get('set-cookie'), null, route + ' changed cookies')
      }
    }
    const response = await fetch(origin + '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: ' \r\n{}\t\n ',
      signal: AbortSignal.timeout(6000)
    })
    assert.equal(response.status, 200, 'whitespace around a single JSON object is valid')
    assert.ok(response.headers.get('set-cookie')?.includes('loco_refresh='))
  })

  const ilyaSession = await post('/auth/login', { login: 'ilya_sushkov', password: 'loco2026' })
  const daniilSession = await post('/auth/login', { login: 'korotaev@example.test', password: 'loco2026' })
  const ilya = ilyaSession.accessToken
  const daniil = daniilSession.accessToken
  const ilyaID = ilyaSession.user.id
  const text = phrase + ' публикация'
  const pin = await upload('images/pin-1.jpg', 'image/jpeg', ilya)
  const video = await upload('video/video-1.webm', 'video/webm', ilya)
  let newToken
  let newID
  const registration = {
    phone: '+790' + suffix,
    email: 'audit' + suffix + '@example.test',
    username: 'audit' + suffix,
    displayName: 'Проверочный профиль',
    birthDate: '2002-03-15',
    password: 'practice-check-2026',
    confirmPassword: 'practice-check-2026'
  }

  await check('registration, duplicate username, phone/email/username login, refresh rotation, logout', async () => {
    await request('/api/auth/register', {
      method: 'POST', body: { ...registration, confirmPassword: 'wrong' }, expectStatus: 400
    })
    const registered = await post('/auth/register', registration)
    newToken = registered.accessToken
    newID = registered.user.id
    assert.equal(registered.user.username, registration.username)
    await request('/api/auth/register', {
      method: 'POST',
      body: { ...registration, email: 'second' + suffix + '@example.test', phone: '+791' + suffix },
      expectStatus: 409
    })
    for (const login of [registration.phone, registration.email, registration.username]) {
      const session = await post('/auth/login', { login, password: registration.password })
      assert.equal(session.user.id, newID)
      const renewed = await post('/auth/refresh', { refreshToken: session.refreshToken })
      assert.notEqual(renewed.refreshToken, session.refreshToken)
      await request('/api/auth/refresh', { method: 'POST', body: { refreshToken: session.refreshToken }, expectStatus: 401 })
      await post('/auth/logout', { refreshToken: renewed.refreshToken })
      await request('/api/auth/refresh', { method: 'POST', body: { refreshToken: renewed.refreshToken }, expectStatus: 401 })
    }
  })

  await check('profile, avatar, follow/unfollow, new follower notification', async () => {
    const avatar = await upload('avatars/alexey.jpg', 'image/jpeg', newToken)
    await patch('/profile', { displayName: 'Проверенный профиль', bio: phrase, avatarUrl: avatar }, newToken)
    const profile = (await read('/profile/' + registration.username, ilya)).data.user
    assert.equal(profile.displayName, 'Проверенный профиль')
    assert.equal(profile.bio, phrase)
    assert.equal(profile.avatarUrl, avatar)
    await post('/users/' + ilyaID + '/follow', undefined, newToken)
    const followers = (await read('/users/' + ilyaID + '/followers', ilya)).data
    assert.ok(followers.some(user => user.id === newID))
    const notices = (await read('/notifications', ilya)).data
    assert.ok(notices.some(note => note.actor?.id === newID || note.actorId === newID || note.message?.includes('Проверенный профиль')))
    await remove('/users/' + ilyaID + '/follow', newToken)
    const after = (await read('/users/' + ilyaID + '/followers', ilya)).data
    assert.ok(!after.some(user => user.id === newID))
  })

  await check('posts with text, image, video and URL; like/unlike, comment, delete own post', async () => {
    const payload = { body: text, imageUrl: pin, videoUrl: video, linkUrl: 'https://example.test/audit', linkTitle: 'LOCO audit' }
    const created = (await post('/posts', payload, ilya)).data
    for (const [key, value] of Object.entries(payload)) assert.equal(created[key], value, key)
    const id = created.id
    const list = async () => (await read('/posts?limit=30', daniil)).data.find(item => item.id === id)
    assert.ok(await list())
    await post('/posts/' + id + '/like', undefined, daniil)
    assert.equal((await list()).likesCount, 1)
    assert.equal((await list()).isLiked, true)
    await post('/posts/' + id + '/comments', { body: phrase + ' комментарий' }, daniil)
    const comments = (await read('/posts/' + id + '/comments', ilya)).data
    assert.ok(comments.some(comment => comment.body === phrase + ' комментарий'))
    const notices = (await read('/notifications', ilya)).data
    const matching = notices.filter(note => note.entityId === id)
    assert.ok(matching.length >= 2, 'missing the like/comment notifications')
    await remove('/posts/' + id + '/like', daniil)
    assert.equal((await list()).likesCount, 0)
    await remove('/posts/' + id, ilya)
    assert.equal(await list(), undefined)
  })

  await check('tracks, playlist creation, listing, add/remove track, history', async () => {
    const tracks = (await read('/tracks', ilya)).data
    assert.ok(tracks.length >= 6)
    assert.ok(tracks.every(track => track.title && track.artist && track.coverUrl && track.durationSeconds > 0))
    const trackID = tracks[0].id
    const listID = (await post('/playlists', { title: phrase }, ilya)).data.id
    await post('/playlists/' + listID + '/tracks', { trackId: trackID }, ilya)
    const ownPlaylist = async () => (await read('/playlists', ilya)).data.find(item => item.id === listID)
    assert.ok((await ownPlaylist()).tracks.some(track => track.id === trackID))
    await remove('/playlists/' + listID + '/tracks/' + trackID, ilya)
    assert.equal((await ownPlaylist()).trackCount, 0)
    assert.equal(((await ownPlaylist()).tracks || []).length, 0)
    await post('/tracks/' + trackID + '/play', undefined, ilya)
    assert.ok((await read('/tracks?history=1', ilya)).data.some(track => track.id === trackID))
    await remove('/playlists/' + listID, ilya)
  })

  await check('video catalog, publish, view, recommendations, likes, comments, history', async () => {
    assert.ok((await read('/videos', ilya)).data.every(item => item.title && item.thumbnailUrl && item.author.displayName && item.createdAt && item.viewsCount >= 0))
    const published = (await post('/videos', {
      title: phrase, description: 'Проверка воспроизведения', videoUrl: video,
      thumbnailUrl: pin, category: 'Технологии', durationSeconds: 8
    }, ilya)).data
    const id = published.id
    const detail = async () => (await read('/videos/' + id, daniil)).data
    assert.equal((await detail()).video.description, 'Проверка воспроизведения')
    const before = (await detail()).video.viewsCount
    await post('/videos/' + id + '/view', undefined, daniil)
    await post('/videos/' + id + '/like', undefined, daniil)
    await post('/videos/' + id + '/comments', { body: phrase }, daniil)
    const after = await detail()
    assert.equal(after.video.viewsCount, before + 1)
    assert.equal(after.video.likesCount, 1)
    assert.ok(after.comments.some(comment => comment.body === phrase))
    assert.ok(after.recommendations?.length || after.recommended?.length)
    assert.ok((await read('/videos?history=1', daniil)).data.some(entry => entry.id === id))
    await post('/videos/' + id + '/view', undefined, daniil)
    assert.equal((await detail()).video.viewsCount, before + 2)
    assert.equal((await read('/videos?history=1', daniil)).data.filter(entry => entry.id === id).length, 1)
    console.log('  repeated video views increase the counter; history has one row per user and video')
    await remove('/videos/' + id, ilya)
  })

  await check('image publish, detail, like, board create/rename/save/remove', async () => {
    const image = (await post('/images', {
      title: phrase, description: 'Проверка галереи', imageUrl: pin, category: 'Дизайн', width: 800, height: 800
    }, ilya)).data
    assert.equal((await read('/images/' + image.id, daniil)).data.title, phrase)
    await post('/images/' + image.id + '/like', undefined, daniil)
    assert.equal((await read('/images/' + image.id, daniil)).data.likesCount, 1)
    const board = (await post('/boards', { title: phrase }, daniil)).data
    const boardPath = '/boards/' + board.id
    await patch(boardPath, { title: phrase + ' изменено' }, daniil)
    assert.equal((await read('/boards', daniil)).data.find(x => x.id === board.id).title, phrase + ' изменено')
    await post(boardPath + '/images', { imageId: image.id }, daniil)
    assert.ok((await read('/images?boardId=' + board.id, daniil)).data.some(x => x.id === image.id))
    await remove(boardPath + '/images/' + image.id, daniil)
    assert.ok(!(await read('/images?boardId=' + board.id, daniil)).data.some(x => x.id === image.id))
    await remove(boardPath, daniil)
    await remove('/images/' + image.id, ilya)
  })

  await check('news fields, category filter, reading; search in multiple data types', async () => {
    const articles = (await read('/news', ilya)).data
    assert.ok(articles.length >= 6)
    assert.ok(articles.every(item => item.title && item.imageUrl && item.category && (item.author || item.source) && (item.publishedAt || item.createdAt) && (item.summary || item.description)))
    const first = articles[0]
    const byCategory = (await read('/news?category=' + encodeURIComponent(first.category), ilya)).data
    assert.ok(byCategory.length && byCategory.every(item => item.category === first.category))
    const article = (await read('/news/' + first.id, ilya)).data
    assert.equal(article.title, first.title)
    const search = (await read('/search?q=LOCO&type=all', ilya)).data
    assert.ok([search.posts, search.videos, search.tracks, search.images, search.news].filter(items => items?.length > 0).length >= 4)
    const people = (await read('/search?q=Сушков&type=users', ilya)).data
    assert.ok(people.users.some(user => user.id === ilyaID))
  })

  console.log('API cases:', passed, 'passed;', failed, 'failed')
  process.exitCode = failed ? 1 : 0
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
