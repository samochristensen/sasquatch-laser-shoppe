import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { api, inboxAuth } from '../server/api.js'
import { openStore } from '../server/store.js'

const owner = randomUUID()
const auth = inboxAuth({
  SHOP_OWNER_ID: owner,
  SHOP_AUTH_REF: 'testshoploginexample',
  SHOP_AUTH_PUBLISHABLE_KEY: 'sb_publishable_test',
})
const provider = { provider: 'supabase', url: 'https://testshoploginexample.supabase.co', key: 'sb_publishable_test' }
const account = { id: owner, role: 'sasquatch_inbox', email: 'owner@example.org', email_confirmed_at: new Date().toISOString() }
const token = 'mock.session.token'
const adminKey = 'test-only-legacy-shop-key'

test('only a verified shop owner can read and review requests', async () => {
  const writes = []
  const store = { requests: () => ['private'], review: ref => writes.push(ref) }
  const request = (method, credential = token) => api(store, {
    method, path: '/requests', authorization: 'Bearer ' + credential, adminKey, auth,
    body: { reference: 'SL-1234ABCD', reviewed: true },
  })
  const feedbackEmail = 'sam+shop@example.org'
  const config = await api(store, { method: 'GET', path: '/inbox-auth', auth, adminKey, feedbackEmail })
  expect(config).toEqual(provider)
  await expect(api(store, {
    method: 'GET', path: '/inbox-auth', auth: inboxAuth({ SHOP_OWNER_ID: owner }), adminKey,
  })).rejects.toMatchObject({ status: 503 })
  const realFetch = globalThis.fetch
  let user
  let status = 200
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push([url, init.headers.Authorization, init.headers.apikey])
    return Response.json(user, { status })
  }
  try {
    for (const method of ['GET', 'PATCH']) {
      await expect(request(method, adminKey)).rejects.toMatchObject({ status: 401 })
      user = { ...account, id: randomUUID(), user_metadata: { role: 'admin', owner } }
      await expect(request(method)).rejects.toMatchObject({ status: 403 })
      user = { ...account, role: 'authenticated' }
      await expect(request(method)).rejects.toMatchObject({ status: 403 })
      user = { ...account, email_confirmed_at: null }
      await expect(request(method)).rejects.toMatchObject({ status: 403 })
      user = account
      status = 401
      await expect(request(method)).rejects.toMatchObject({ status: 401 })
      status = 503
      await expect(request(method)).rejects.toMatchObject({ status: 503 })
      status = 200
    }
    expect(writes).toEqual([])
    expect(await request('GET')).toEqual(['private'])
    await request('PATCH')
    expect(writes).toEqual(['SL-1234ABCD'])
    expect(calls).toHaveLength(12)
    for (const call of calls) expect(call).toEqual([provider.url + '/auth/v1/user', 'Bearer ' + token, provider.key])
  } finally {
    globalThis.fetch = realFetch
  }
})

test('customer messages are validated, paginated and retained separately from quote requests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'shop-messages-'))
  const file = join(dir, 'shop.sqlite')
  let store = openStore(file)
  const submit = body => api(store, { method: 'POST', path: '/contact', body })
  const read = offset => api(store, { method: 'GET', path: '/messages', offset, adminKey, authorization: 'Bearer ' + adminKey })
  const message = { id: randomUUID(), name: 'Lee', email: 'lee@example.org', topic: 'gift', details: 'A new sign' }
  try {
    for (const invalid of [{ name: ' ' }, { email: 'not an email' }, { details: ' ' }, { details: 'a'.repeat(601) },
      { topic: 'unknown' }, { reviewed: true }, { id: 'invalid' }]) {
      await expect(submit({ ...message, ...invalid })).rejects.toMatchObject({ name: 'ZodError' })
    }
    await submit(message)
    await api(store, {
      method: 'PATCH', path: '/messages', adminKey, authorization: 'Bearer ' + adminKey,
      body: { id: message.id, reviewed: true },
    })
    for (let i = 0; i < 10; i++) await submit({ ...message, id: randomUUID() })
    store.close()
    store = openStore(file)
    await submit(message)
    const first = await read(0)
    expect(first.hasMore).toBe(true)
    expect(first.messages).toHaveLength(10)
    const last = await read(10)
    expect(last.hasMore).toBe(false)
    expect(last.messages).toHaveLength(1)
    expect(last.messages[0]).toMatchObject({ id: message.id, reviewed: true, contact: { name: 'Lee', details: message.details } })
    expect(store.requests(0)).toEqual([])
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('only the verified owner can send feedback and only to the configured address', async () => {
  const realFetch = globalThis.fetch
  const mail = []
  let user = { ...account, id: randomUUID() }
  let response
  globalThis.fetch = async (url, init) => {
    if (url === provider.url + '/auth/v1/user') return Response.json(user)
    mail.push({ url, ...init })
    return response
  }
  const body = { message: '  Add a filter & a search field.  ', requestId: randomUUID() }
  const send = (overrides = {}) => api({}, {
    method: 'POST', path: '/feedback', auth, authorization: 'Bearer ' + token, body,
    feedbackEmail: 'sam+shop@example.org', resendKey: 'test-sending-key', ...overrides,
  })
  try {
    await expect(send()).rejects.toMatchObject({ status: 403 })
    user = account
    await expect(send({ method: 'GET' })).rejects.toMatchObject({ status: 404 })
    for (const invalid of [{ message: '  ' }, { message: 'x'.repeat(751) }, { to: 'other@example.org' }, { requestId: 'bad' }]) {
      await expect(send({ body: { ...body, ...invalid } })).rejects.toMatchObject({ name: 'ZodError' })
    }
    await expect(send({ resendKey: '' })).rejects.toMatchObject({ status: 503 })
    await expect(send({ feedbackEmail: 'bad address' })).rejects.toMatchObject({ status: 503 })
    expect(mail).toHaveLength(0)
    response = Response.json({ message: 'provider error' }, { status: 401 })
    await expect(send()).rejects.toMatchObject({ status: 502 })
    response = Response.json({})
    await expect(send()).rejects.toMatchObject({ status: 502 })
    response = Response.json({ id: randomUUID() })
    expect(await send()).toEqual({ sent: true })
    expect(mail).toHaveLength(3)
    for (const req of mail) {
      expect(req.url).toBe('https://api.resend.com/emails')
      expect(req.method).toBe('POST')
      expect(req.headers.Authorization).toBe('Bearer test-sending-key')
      expect(req.headers['Idempotency-Key']).toBe('shop-feedback/' + body.requestId)
      expect(JSON.parse(req.body)).toEqual({
        from: 'Sasquatch Laser Shoppe <sasquatch@christensen-solutions.com>',
        to: ['sam+shop@example.org'], reply_to: 'sasquatchlaser@gmail.com',
        subject: 'Sasquatch Laser Shoppe feature or change request',
        text: body.message.trim(),
      })
    }
  } finally {
    globalThis.fetch = realFetch
  }
})

test('the inline request below the mailbox keeps failed messages and safely retries', async ({ page, request }) => {
  expect((await request.post('/api/feedback', { data: {} })).status()).toBe(401)
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/requests.html')
  const mailbox = page.getByRole('region', { name: 'Quote mailbox' })
  const form = page.getByRole('form', { name: 'Feature or change request' })
  const message = form.getByRole('textbox')
  const send = form.getByRole('button', { name: 'Send request' })
  await expect(mailbox).toBeHidden()
  await expect(form).toBeHidden()
  await page.getByLabel('Shop key').fill('playwright-private-inbox-key')
  await page.getByRole('button', { name: 'Open inbox' }).click()
  await expect(mailbox).toBeVisible()
  await expect(form).toBeVisible()
  const box = await mailbox.boundingBox()
  expect((await form.boundingBox()).y).toBeGreaterThan(box.y + box.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(form.locator('a')).toHaveCount(0)
  await message.fill('   ')
  await expect(send).toBeDisabled()
  const text = 'Filter by wood & size?\nAdd #2 + “brass” &cc=other@example.org'
  await message.fill('  ' + text + '  ')
  await mailbox.getByRole('button', { name: 'Refresh' }).click()
  const attempts = []
  let finish
  const waiting = new Promise(resolve => { finish = resolve })
  await page.route('**/api/feedback', async route => {
    attempts.push(route.request().postDataJSON())
    if (attempts.length === 1) return route.fulfill({ status: 502, json: { error: 'Try again.' } })
    await waiting
    await route.fulfill({ json: { sent: true } })
  })
  await send.click()
  await expect(form.getByRole('status')).toHaveText('Try again.')
  await expect(message).toHaveValue('  ' + text + '  ')
  await send.click()
  await expect(send).toBeDisabled()
  await expect(form.getByRole('status')).toHaveText('Sending…')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  finish()
  await expect(form.getByRole('status')).toHaveText('Request sent to Sam.')
  expect(attempts).toEqual([{ message: text, requestId: expect.any(String) }, attempts[0]])
  await expect(message).toHaveValue('')
  await expect(send).toBeDisabled()
  await message.fill('An unsent suggestion')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(form).toBeHidden()
  await expect(page.locator('#feedback-message')).toHaveValue('')
  await expect(page.locator('#feedback-help')).toBeEmpty()
})

test('email login handles mistakes, reloads, password changes and sign-out', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.route('**/api/inbox-auth', route => route.fulfill({ json: provider }))
  let changed = false
  let loggedOut = false
  await page.route(provider.url + '/auth/v1/**', route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path.endsWith('/token')) {
      const { email, password } = req.postDataJSON()
      if (email !== account.email || password !== 'test passphrase') {
        return route.fulfill({ status: 400, json: { message: 'Invalid login credentials' } })
      }
      return route.fulfill({ json: {
        access_token: token, token_type: 'bearer', expires_in: 3600, refresh_token: 'test-refresh', user: account,
      } })
    }
    if (path.endsWith('/user') && req.method() === 'PUT') {
      changed = req.postDataJSON().password === 'different test password'
      return route.fulfill({ json: account })
    }
    if (path.endsWith('/logout')) {
      loggedOut = true
      return route.fulfill({ status: 204 })
    }
    return route.abort()
  })
  await page.route('**/api/requests**', route => {
    if (route.request().headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 401, json: {} })
    return route.fulfill({ json: [] })
  })
  await page.route('**/api/messages**', route => {
    if (route.request().headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 401, json: {} })
    return route.fulfill({ json: { messages: [], hasMore: false } })
  })
  await page.route('**/api/feedback', route => {
    if (route.request().headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 401, json: {} })
    if (route.request().method() !== 'POST') return route.abort()
    return route.fulfill({ json: { sent: true } })
  })
  await page.goto('/requests.html')
  await page.getByLabel('Email', { exact: true }).fill(account.email)
  await page.locator('#key').fill('wrong')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your email')
  await page.locator('#key').fill('test passphrase')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('No quote requests yet.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('No quote requests yet.')).toBeVisible()
  await expect(page.getByText('No messages from Get in Touch yet.')).toBeVisible()
  await page.getByLabel('What would you like Sam to add or change?').fill('More materials')
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByText('Request sent to Sam.')).toBeVisible()
  await page.getByRole('button', { name: 'Change password' }).click()
  await page.getByLabel('New password').fill('different test password')
  await page.getByLabel('Confirm password').fill('not matching')
  await page.getByText('Save password').click()
  await expect(page.getByText('Passwords must match.')).toBeVisible()
  await page.getByLabel('Confirm password').fill('different test password')
  await page.getByText('Save password').click()
  await expect(page.getByText('Password updated.')).toBeVisible()
  expect(changed).toBe(true)
  await page.getByText('Sign out').click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  expect(loggedOut).toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
