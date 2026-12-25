import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { api, inboxAuth } from '../server/api.js'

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
  const feedback = email => api(store, {
    method: 'GET', path: '/feedback', authorization: 'Bearer ' + token, auth, adminKey, feedbackEmail: email,
  })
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
    user = { ...account, id: randomUUID() }
    await expect(feedback(feedbackEmail)).rejects.toMatchObject({ status: 403 })
    user = account
    await expect(feedback(undefined)).rejects.toMatchObject({ status: 503 })
    await expect(feedback('bad address')).rejects.toMatchObject({ status: 503 })
    expect(await feedback(feedbackEmail)).toEqual({ email: feedbackEmail })
    expect(calls).toHaveLength(16)
    for (const call of calls) expect(call).toEqual([provider.url + '/auth/v1/user', 'Bearer ' + token, provider.key])
  } finally {
    globalThis.fetch = realFetch
  }
})

test('website requests open a private email draft with only the owner’s message', async ({ page, request }) => {
  expect((await request.get('/api/feedback')).status()).toBe(401)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/requests.html')
  const open = page.getByRole('button', { name: 'Request a feature or change' })
  await expect(open).toBeHidden()
  await page.getByLabel('Shop key').fill('playwright-private-inbox-key')
  await page.getByRole('button', { name: 'Open inbox' }).click()
  await open.click()
  const message = page.getByLabel('What would you like to add or change?')
  const draft = page.locator('#feedback-draft')
  const copy = page.getByRole('button', { name: 'Copy message' })
  await expect(message).toBeFocused()
  await message.fill('   ')
  await expect(draft).not.toHaveAttribute('href')
  await expect(copy).toBeDisabled()
  const body = 'Filter by wood & size?\nAdd #2 + “brass” &cc=other@example.org'
  await message.fill('  ' + body + '  ')
  const url = new URL(await draft.getAttribute('href'))
  expect(url.protocol).toBe('mailto:')
  expect(url.pathname).toBe('feedback@example.org')
  expect([...url.searchParams]).toEqual([
    ['subject', 'Sasquatch Laser Shoppe feature request'], ['body', body.replace('\n', '\r\n')],
  ])
  await draft.evaluate(link => link.addEventListener('click', event => event.preventDefault()))
  await draft.click()
  await expect(page.locator('#feedback-help')).toContainText('feedback@example.org')
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  await copy.click()
  expect(await page.evaluate(() => window.copied)).toBe(body)
  await expect(page.locator('#feedback-help')).toContainText('Message copied')
  await expect(copy).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('Denied') } })
  await copy.click()
  await expect(page.locator('#feedback-help')).toContainText('Copy the selected message')
  expect(await message.evaluate(el => el.selectionEnd - el.selectionStart)).toBe(body.length + 4)
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await open.click()
  await expect(message).toBeVisible()
  await expect(message).toHaveValue('  ' + body + '  ')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(open).toBeHidden()
  await expect(message).toHaveValue('')
  await expect(draft).not.toHaveAttribute('href')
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
  await page.route('**/api/feedback', route => {
    if (route.request().headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 401, json: {} })
    return route.fulfill({ json: { email: 'feedback@example.org' } })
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
  await page.getByRole('button', { name: 'Request a feature or change' }).click()
  await expect(page.getByRole('dialog', { name: 'Website feedback' })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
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
