import { test, expect } from '@playwright/test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Client as CurrentClient, StreamableHTTPClientTransport as CurrentTransport } from '@modelcontextprotocol/client'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../server/store.js'

const adminKey = 'playwright-private-inbox-key'
const auth = key => ({ Authorization: 'Bearer ' + key })
const sample = {
  title: 'K & T <pine>', product: 'cutting_board', material: 'maple', quantity: 1,
  artwork: [
    { type: 'text', text: 'K & T <pine>', x: 130, y: 110, width: 160, size: 20 },
    { type: 'line', points: [[60, 80], [110, 30], [140, 65], [160, 50], [200, 80]], stroke: 3 },
  ],
}

async function connect(baseURL) {
  const client = new Client({ name: 'test-shopper', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL)))
  return client
}

async function tool(client, name, args, error = false) {
  const result = await client.callTool({ name, arguments: args })
  expect(!!result.isError, result.content[0].text).toBe(error)
  return error ? result.content[0].text : result.structuredContent
}

test('studio setup retains material and offers the running endpoint on mobile', async ({ page, baseURL }) => {
  const errors = []
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
  })
  await page.goto('/')
  await page.getByRole('navigation').getByText('Design Studio').click()
  await expect(page.locator('#connect')).toBeEnabled()
  for (const width of [320, 390, 768, 960, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.setViewportSize({ width: 320, height: 720 })
  const necklace = page.getByRole('button', { name: 'Necklace' })
  await necklace.click()
  await page.getByRole('button', { name: 'Brass' }).click()
  await necklace.click()
  await page.reload()
  await expect(page.locator('#materials [aria-pressed=true]')).toHaveText('Brass')
  await page.locator('#guide').check()
  await expect(page.locator('#model .guide')).toBeVisible()
  await page.locator('#connect').click()
  await page.getByText('Copy URL').click()
  expect(await page.evaluate(() => window.copied)).toBe(baseURL + '/mcp')
  await page.getByText('Copy prompt').click()
  expect(await page.evaluate(() => window.copied)).toContain('brass necklace')
  expect(await page.evaluate(() => window.copied)).toContain('explicit approval')
  expect(errors).toEqual([])
})

const providers = [
  ['Claude', 'https://claude.ai/customize/connectors', '/new', 'q'],
  ['ChatGPT', 'https://chatgpt.com/plugins', '/', 'prompt'],
  ['Grok', 'https://grok.com/connectors', '/', 'q'],
]
for (const [name, setupUrl, chatPath, parameter] of providers) {
  test(name + ' setup and returning design links preserve the selected piece', async ({ page, context }) => {
    // Don't send a message or create any live connections during tests.
    await context.route('https://**', route => route.fulfill({ contentType: 'text/html', body: 'test' }))
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/studio.html#earrings')
    await page.getByRole('button', { name: 'Brass' }).click()
    const open = async label => {
      const popup = page.waitForEvent('popup')
      await page.getByRole('link', { name: label, exact: true }).click()
      const tab = await popup
      await tab.waitForLoadState()
      const url = new URL(tab.url())
      expect(url.origin).toBe(new URL(setupUrl).origin)
      expect(await tab.evaluate(() => window.opener)).toBeNull()
      await tab.close()
      await page.bringToFront()
      return url
    }
    const setup = await open('Set up ' + name)
    expect(setup.origin + setup.pathname).toBe(setupUrl)
    if (name === 'Claude') {
      expect(Object.fromEntries(setup.searchParams)).toEqual({
        modal: 'add-custom-connector', connectorName: 'Sasquatch Laser Shoppe', connectorUrl: 'https://sasquatchlaser.com/mcp',
      })
      expect(await page.evaluate(() => window.copied)).toBeUndefined()
    } else {
      expect(setup.search).toBe('')
      expect(await page.evaluate(() => window.copied)).toBe('https://sasquatchlaser.com/mcp')
      await expect(page.locator('#agent-hint')).toContainText('Server URL copied')
      await expect(page.locator('#agent-hint')).toContainText(name === 'Grok' ? 'Add a custom connector' : 'No authentication')
    }
    const startLabel = 'Start design in ' + name
    await expect(page.locator('#agents .gold')).toHaveAccessibleName(startLabel)
    const chat = await open(startLabel)
    expect(chat.pathname).toBe(chatPath)
    const prompt = chat.searchParams.get(parameter)
    expect(prompt).toBe(await page.locator('#prompt').inputValue())
    expect(prompt).toContain('matching brass earrings')
    expect(prompt).toContain('https://sasquatchlaser.com/mcp')
    expect(prompt).toContain('without web search')
    if (name === 'ChatGPT') expect(prompt).toMatch(/^@Sasquatch Laser Shoppe /)
    if (name === 'Grok') {
      expect(prompt).toContain('+ → Connectors → Sasquatch Laser Shoppe')
      await expect(page.locator('#agent-hint')).toContainText('+ → Connectors → Sasquatch Laser Shoppe')
    }
    for (const phrase of ['get_constraints', 'preview_design', 'explicit approval', 'submit_design']) expect(prompt).toContain(phrase)
    await page.getByRole('button', { name: 'Copy starter' }).click()
    expect(await page.evaluate(() => window.copied)).toBe(prompt)
    await page.reload()
    await expect(page.locator('#agents .gold')).toHaveAccessibleName(startLabel)
    await page.getByRole('button', { name: 'Cutting board' }).click()
    const link = page.getByRole('link', { name: startLabel })
    expect(new URL(await link.getAttribute('href')).searchParams.get(parameter)).toContain('maple cutting board')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  })
}

test('blocked clipboard offers the public URL and a recovery link for either connector', async ({ page, context }) => {
  await context.route('https://**', route => route.abort())
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.setViewportSize({ width: 320, height: 744 })
  await page.goto('/studio.html')
  for (const [name, target] of providers.slice(1)) {
    await page.getByRole('link', { name: 'Set up ' + name }).click()
    await expect(page.locator('#public-endpoint')).toBeVisible()
    await expect(page.locator('#public-endpoint')).toHaveValue('https://sasquatchlaser.com/mcp')
    await expect(page.locator('#continue-setup')).toHaveAttribute('href', target)
    await expect(page.locator('#agent-hint')).toContainText('manually')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(context.pages()).toHaveLength(1)
  }
})

test('starter stays selectable when clipboard access is blocked', async ({ page, context }) => {
  await context.route('https://**', route => route.fulfill({ body: 'existing draft' }))
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/studio.html#necklace')
  const tab = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Start design in ChatGPT' }).click()
  await (await tab).close()
  await page.getByRole('button', { name: 'Brass' }).click()
  await page.getByRole('button', { name: 'Copy starter' }).click()
  const prompt = page.getByRole('textbox', { name: 'Starter prompt' })
  await expect(prompt).toBeFocused()
  await expect(prompt).toHaveValue(/^@Sasquatch Laser Shoppe .*brass necklace/)
  expect(await prompt.evaluate(el => el.selectionEnd - el.selectionStart)).toBe((await prompt.inputValue()).length)
})

test('current MCP discovery leads to working tools, private preview and approved cart', async ({ baseURL, request }) => {
  const client = new CurrentClient({ name: 'modern-client', version: '1' }, {
    versionNegotiation: { mode: { pin: '2026-07-28' } },
  })
  try {
    await client.connect(new CurrentTransport(new URL('/mcp', baseURL)))
    expect(client.getProtocolEra()).toBe('modern')
    expect((await client.listTools()).tools.map(t => t.name)).toEqual(['get_constraints', 'preview_design', 'submit_design'])
    expect((await tool(client, 'get_constraints', {})).products).toHaveLength(3)
    const { draftId } = await tool(client, 'preview_design', sample)
    await tool(client, 'submit_design', { draftId, confirmed: false }, true)
    const { cartKey } = await tool(client, 'submit_design', { draftId, confirmed: true })
    expect((await (await request.get('/api/cart', { headers: auth(cartKey) })).json()).items).toHaveLength(1)
  } finally {
    await client.close()
  }
})

test('MCP discovery and example artwork for each product; reject unapproved, changed and invalid designs', async ({ baseURL, request }) => {
  const client = await connect(baseURL)
  try {
    const { tools } = await client.listTools()
    expect(tools.map(t => t.name)).toEqual(['get_constraints', 'preview_design', 'submit_design'])
    const preview = tools.find(t => t.name === 'preview_design').inputSchema
    expect(JSON.stringify(preview)).not.toContain('\\\\p{C}')
    expect(preview.properties.artwork.items.anyOf).toHaveLength(3)
    const catalog = await tool(client, 'get_constraints', {})
    expect(catalog.products.map(p => p.laser)).toEqual(['CO2', 'fiber', 'fiber'])
    for (const p of catalog.products) {
      const spec = await tool(client, 'get_constraints', { product: p.id })
      expect(spec.products).toEqual([p])
      expect((await request.get(p.reference)).ok()).toBe(true)
      await tool(client, 'preview_design', { ...sample, product: p.id, material: p.materials[0], artwork: spec.examples })
    }
    for (const changes of [
      { product: 'hat' }, { material: 'brass' }, { quantity: 0 }, { artwork: [] },
      { title: 'Line\nbreak' }, { artwork: [{ ...sample.artwork[0], text: 'a\u200Bb' }] },
      { artwork: [{ ...sample.artwork[0], size: 4 }] },
      { artwork: [{ ...sample.artwork[1], stroke: 0.39 }] },
      { artwork: [{ type: 'circle', x: 10, y: 10, radius: 10, stroke: 1 }] },
      { artwork: [{ type: 'line', points: [[0, 1], [5, 5]], stroke: 1 }] },
      { artwork: [{ type: 'svg', content: '<svg/>' }] },
    ]) await tool(client, 'preview_design', { ...sample, ...changes }, true)
    const { draftId, previewUrl } = await tool(client, 'preview_design', sample)
    expect(previewUrl).not.toContain(draftId)
    for (const args of [{ draftId }, { draftId, confirmed: false }, { draftId, confirmed: true, quantity: 2 },
      { draftId: previewUrl.split('=')[1], confirmed: true }]) {
      await tool(client, 'submit_design', args, true)
    }
    const submit = { draftId, confirmed: true }
    const result = await tool(client, 'submit_design', submit)
    expect(await tool(client, 'submit_design', submit)).toEqual(result)
    const conflict = await tool(client, 'submit_design', { ...submit, cartKey: randomUUID() }, true)
    expect(conflict).not.toContain(result.cartKey)
    const cart = await request.get('/api/cart', { headers: auth(result.cartKey) })
    expect((await cart.json()).items).toHaveLength(1)
    expect((await request.get('/api/cart')).status()).toBe(401)
    expect((await request.get('/api/cart', { headers: auth(randomUUID()) })).status()).toBe(404)
    expect((await request.get('/mcp')).status()).toBe(405)
    expect((await request.post('/mcp', { headers: { Origin: 'https://other.example' }, data: {} })).status()).toBe(403)
  } finally {
    await client.close()
  }
})

test('only the approved earring revision appears on both pieces of one saved pair', async ({ page, baseURL }) => {
  const client = await connect(baseURL)
  try {
    const limits = await tool(client, 'get_constraints', { product: 'earrings' })
    expect(limits.outlines).toContain('outlines only')
    const pair = { product: 'earrings', material: 'stainless steel', title: 'North Star', quantity: 1 }
    const first = await tool(client, 'preview_design', { ...pair, artwork: limits.examples })
    const star = [[5, 1], [6, 4], [8, 5], [6, 6], [5, 9], [4, 6], [2, 5], [4, 4], [5, 1]]
    const revision = await tool(client, 'preview_design', {
      ...pair, artwork: [{ type: 'line', points: star, stroke: 0.4 }],
    })
    expect(revision.draftId).not.toBe(first.draftId)
    await page.goto(revision.previewUrl)
    await expect(page.getByText('Ready for review')).toBeVisible()
    const approved = await page.locator('.proof .mockup svg polyline').evaluateAll(lines => lines.map(l => l.outerHTML))
    expect(approved).toHaveLength(2)
    expect(approved[0]).toBe(approved[1])
    const { cartUrl } = await tool(client, 'submit_design', { draftId: revision.draftId, confirmed: true })
    await page.goto(cartUrl)
    await expect(page.locator('.item')).toHaveCount(1)
    await expect(page.locator('.item')).toContainText('Earrings · Stainless steel · 1 pair')
    const saved = await page.locator('.item .mockup svg polyline').evaluateAll(lines => lines.map(l => l.outerHTML))
    expect(saved).toEqual(approved)
    await page.goto(first.previewUrl)
    await expect(page.getByText('Ready for review')).toBeVisible()
    await page.goto(revision.previewUrl)
    await expect(page.getByText('Added to cart')).toBeVisible()
  } finally {
    await client.close()
  }
})

test('opening an agent cart updates studio and proof tabs without switching another open cart', async ({ page, context, baseURL }) => {
  const client = await connect(baseURL)
  try {
    await page.goto('/studio.html')
    const proof = await context.newPage()
    const first = await tool(client, 'preview_design', sample)
    await proof.goto(first.previewUrl)
    await expect(proof.getByText('Ready for review')).toBeVisible()
    const cart = await context.newPage()
    const a = await tool(client, 'submit_design', { draftId: first.draftId, confirmed: true })
    await cart.goto(a.cartUrl)
    await expect(proof.getByText('Added to cart')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Cart 1' })).toHaveJSProperty('href', a.cartUrl)
    await cart.locator('#notes').fill('Keep this note with the first design')
    const second = await tool(client, 'preview_design', { ...sample, title: 'Second design' })
    const b = await tool(client, 'submit_design', { draftId: second.draftId, confirmed: true })
    const other = await context.newPage()
    await other.goto(b.cartUrl)
    await expect(page.getByRole('link', { name: 'Cart 1' })).toHaveJSProperty('href', b.cartUrl)
    await cart.bringToFront()
    await expect(cart.locator('.cart-link')).toHaveJSProperty('href', a.cartUrl)
    await expect(cart.locator('#notes')).toHaveValue('Keep this note with the first design')
    await expect(cart.locator('.item h3')).toHaveText(sample.title)
  } finally {
    await client.close()
  }
})

test('customer approves a preview, edits a shared cart, recovers a stale form and sends Tyler a locked request', async ({ page, baseURL, request }) => {
  const client = await connect(baseURL)
  const first = await tool(client, 'preview_design', sample)
  await page.goto('/studio.html')
  await page.locator('#connect').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goto(first.previewUrl)
  await expect(page.getByText('Ready for review')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.proof text')).toHaveText('K & T <pine>')
  const { cartKey, cartUrl } = await tool(client, 'submit_design', { draftId: first.draftId, confirmed: true })
  const second = await tool(client, 'preview_design', {
    ...sample, product: 'earrings', title: 'Rings', material: 'brass', artwork: [{ type: 'circle', x: 5, y: 5, radius: 4, stroke: 0.2 }],
  })
  await tool(client, 'submit_design', { draftId: second.draftId, confirmed: true, cartKey })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(cartUrl)
  await expect(page.locator('.item')).toHaveCount(2)
  await page.getByRole('button', { name: 'Remove Rings' }).click()
  await expect(page.locator('.item')).toHaveCount(1)
  await page.locator('#name').fill('Kai')
  await page.locator('#email').fill('kai@example.org')
  await page.locator('#notes').fill('By June if possible')
  await page.locator('.cart-link').click()
  await expect(page).toHaveURL(cartUrl)
  const another = await page.context().newPage()
  await another.goto(cartUrl)
  await another.locator('.item select').selectOption('3')
  await expect(another.locator('.item .description p').first()).toContainText('3 boards')
  await another.close()
  await page.getByRole('button', { name: 'Send quote request' }).click()
  await expect(page.locator('#warning')).toContainText('cart changed')
  await expect(page.locator('#notes')).toHaveValue('By June if possible')
  await expect(page.locator('.item select')).toHaveValue('3')
  await page.getByRole('button', { name: 'Send quote request' }).click()
  await expect(page.locator('#page-title')).toHaveText('Quote requested')
  await expect(page.locator('#warning')).toBeEmpty()
  const reference = (await page.locator('.receipt h2').textContent()).match(/SL-[0-9A-F]+/)[0]
  await page.reload()
  await expect(page.locator('.receipt')).toContainText(reference)
  await expect(page.locator('form')).toHaveCount(0)
  const state = await (await request.get('/api/cart', { headers: auth(cartKey) })).json()
  expect(state).not.toHaveProperty('customer')
  expect((await request.patch('/api/cart', {
    headers: auth(cartKey), data: { revision: state.revision, proof: state.items[0].proof, quantity: 0 },
  })).status()).toBe(409)
  const last = await tool(client, 'preview_design', sample)
  await tool(client, 'submit_design', { draftId: last.draftId, confirmed: true, cartKey }, true)
  await client.close()
  expect((await request.get('/api/requests', { headers: auth(cartKey) })).status()).toBe(401)
  await page.getByRole('navigation').getByText('Login').click()
  await page.locator('#key').fill(adminKey)
  await page.getByText('Open inbox').click()
  await expect(page.locator('.request')).toContainText(reference)
  await expect(page.locator('#mailbox').getByText('New', { exact: true })).toBeVisible()
  await expect(page.locator('.request')).toContainText('kai@example.org')
  await expect(page.locator('.request')).toContainText('3 boards')
  const download = await page.getByText('Download SVG').getAttribute('href')
  expect(decodeURIComponent(download)).toContain('K &amp; T &lt;pine&gt;')
  await Promise.all([page.waitForResponse(r => r.request().method() === 'PATCH'), page.getByLabel('Reviewed').check()])
  await page.locator('#refresh').click()
  await expect(page.getByLabel('Reviewed')).toBeChecked()
  await expect(page.locator('#mailbox').getByText('New', { exact: true })).toBeHidden()
  await page.getByText('Sign out').click()
  await expect(page.locator('.request')).toHaveCount(0)
})

test('draft, cart and submitted artwork survive SQLite restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shop-test-'))
  const file = join(dir, 'shop.sqlite')
  let store = openStore(file)
  try {
    const { id, proof } = store.preview(sample)
    store.close()
    store = openStore(file)
    expect(store.proof(proof).design).toEqual(sample)
    const key = store.submit(id)
    store.close()
    store = openStore(file)
    const { revision } = store.cart(key)
    const { reference } = store.request(key, { revision, name: 'Ty', email: 'ty@example.org', notes: '' })
    store.close()
    store = openStore(file)
    expect(store.requests(0)[0]).toMatchObject({ reference, items: [{ ...sample, proof }] })
  } finally {
    store.close()
    rmSync(dir, { recursive: true })
  }
})
