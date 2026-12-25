import { test, expect } from '@playwright/test'
import jsQR from 'jsqr'

test('the three shop links stay visible from phone to desktop, including the cart and login', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' })
  const labels = ['Home', 'Design Studio', 'Login']
  async function checkHeader(current) {
    await expect(nav.getByRole('link')).toHaveText(labels)
    await expect(nav.locator('[aria-current="page"]')).toHaveText(current)
    await expect(page.locator('header button')).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1440, 861, 640, 521, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(nav).toBeInViewport({ ratio: 1 })
      const brand = await page.locator('header .brand').boundingBox()
      expect(brand.x + brand.width).toBeLessThan((await nav.boundingBox()).x)
    }
  }
  await page.goto('/')
  await checkHeader('Home')
  await nav.getByText('Design Studio').click()
  await checkHeader('Design Studio')
  await page.getByRole('link', { name: 'Cart 0' }).click()
  await expect(page.locator('#page-title')).toHaveText('Design cart')
  await checkHeader('Design Studio')
  await nav.getByText('Design Studio').click()
  await expect(page.locator('#explore .cart-link')).toBeVisible()
  await nav.getByText('Login').click()
  await expect(page.locator('.login')).toBeVisible()
  await expect(page.locator('#inbox')).toBeHidden()
  await checkHeader('Login')
  await nav.getByText('Home').click()
  await expect(page.locator('#hero-title')).toBeVisible()
})

test('filter work, view an original, and ask about that piece', async ({ page }) => {
  await page.goto('/')
  const cards = page.locator('.project:visible')
  await expect(cards).toHaveCount(6)
  for (const filter of ['event', 'memorial', 'gift']) {
    await page.locator(`[data-filter="${filter}"]`).click()
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toHaveAttribute('data-type', filter)
  }
  await cards.first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('img')).toHaveAttribute('src', /originals\/hat.png$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await cards.first().click()
  await dialog.getByRole('link').click()
  await expect(page.locator('#contact')).toBeInViewport()
  await expect(page.locator('#topic')).toHaveValue('gift')
  await expect(page.locator('#details')).toHaveAccessibleName(/Custom Hat Patches/)
  await page.locator('[data-filter="all"]').click()
  await expect(cards).toHaveCount(6)
})

test('sticker landing and separate paths for families, directors and events', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#memorials')
  await expect(page.locator('#memorials-title')).toBeInViewport({ ratio: 1 })
  for (const topic of ['copy', 'director', 'memorial', 'event']) {
    await page.locator(`[data-inquiry="${topic}"]`).click()
    await expect(page.locator('#topic')).toHaveValue(topic)
    await expect(page.locator('#details')).toBeInViewport()
  }
  await page.getByRole('navigation').getByText('Home').click()
  await page.getByRole('link', { name: 'View Our Work' }).click()
  await expect(page.locator('#work-title')).toBeInViewport()
})

test('Get in Touch saves a private message, including the gallery item, and Tyler can mark it read', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Custom Hat Patches' }).click()
  await page.getByRole('dialog').getByText('Ask About This').click()
  const form = page.getByRole('form', { name: 'Get in Touch' })
  await form.getByLabel('Your name').fill('Alex Smith')
  await form.getByLabel('Email address').fill('alex+shop@example.org')
  await page.locator('#details').fill('  ')
  await form.getByRole('button', { name: 'Send message' }).click()
  expect(await page.locator('#details').evaluate(field => field.validity.valid)).toBe(false)
  const details = 'Could we do 3 hats?\nA & B <img src=x> #2'
  await page.locator('#details').fill(details)
  const sent = page.waitForResponse(r => r.url().endsWith('/api/contact'))
  await form.getByRole('button', { name: 'Send message' }).click()
  const response = await sent
  expect(await response.json()).toEqual({ sent: true })
  await expect(form.getByRole('status')).toContainText('Message sent to Tyler')
  await expect(form.getByLabel('Email address')).toHaveValue('')
  await expect(page.locator('#details')).toHaveValue('')
  const payload = response.request().postDataJSON()
  expect(payload.piece).toBe('Custom Hat Patches')
  // Replaying a submission after losing the response must not create a second message.
  expect((await request.post('/api/contact', { data: payload })).status()).toBe(200)
  expect((await request.get('/api/messages')).status()).toBe(401)
  expect((await request.patch('/api/messages', { data: { id: payload.id, reviewed: true } })).status()).toBe(401)

  await page.getByRole('navigation').getByText('Login').click()
  await expect(page.locator('#customer-messages')).toBeHidden()
  await page.getByLabel('Shop key').fill('playwright-private-inbox-key')
  await page.getByRole('button', { name: 'Open inbox' }).click()
  const inbox = page.getByRole('region', { name: 'Customer messages' })
  const card = inbox.getByRole('article').filter({ hasText: 'Alex Smith' })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Custom engraving · Custom Hat Patches')
  await expect(card.locator('.notes')).toHaveText(details)
  await expect(card.locator('img')).toHaveCount(0)
  const reply = new URL(await card.getByRole('link').getAttribute('href'))
  expect(decodeURIComponent(reply.pathname)).toBe(payload.email)
  expect(reply.searchParams.get('subject')).toContain('Custom Hat Patches')
  await expect(card.getByText('New', { exact: true })).toBeVisible()
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/messages') && r.request().method() === 'PATCH'),
    card.getByLabel('Read').check(),
  ])
  await inbox.getByRole('button', { name: 'Refresh messages' }).click()
  await expect(card.getByLabel('Read')).toBeChecked()
  await expect(card.getByText('New', { exact: true })).toBeHidden()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('#messages')).toBeEmpty()
})

test('contact retries retain details and the same message ID, and topic shortcuts still work', async ({ page }) => {
  const payloads = []
  await page.route('**/api/contact', route => {
    payloads.push(route.request().postDataJSON())
    return payloads.length === 1 ? route.abort() : route.fulfill({ json: { sent: true } })
  })
  await page.goto('/')
  await page.locator('[data-inquiry="copy"]').click()
  await page.locator('#contact-name').fill('Chris')
  await page.locator('#contact-email').fill('chris@example.org')
  await page.locator('#details').fill('A second frame for my sister & her family')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.form-help')).toContainText('try again')
  await expect(page.locator('#details')).toHaveValue('A second frame for my sister & her family')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.form-help')).toContainText('Message sent')
  expect(payloads[0].topic).toBe('copy')
  expect(payloads[1]).toEqual(payloads[0])
  await page.locator('#topic').selectOption('event')
  await expect(page.locator('#details')).toHaveAttribute('placeholder', /guest count/)
  await expect(page.locator('address a').last()).toHaveAttribute('href', 'tel:+18012316182')
  await expect(page.locator('address a').first()).toHaveAttribute('href', 'mailto:sasquatchlaser@gmail.com')
})

test('no overflow or missing photos from small phones to wide monitors', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await document.fonts.ready
    const photos = Array.from(document.images).filter(image => image.src)
    await Promise.all(photos.map(image => { image.loading = 'eager'; return image.decode() }))
  })
  for (const width of [320, 375, 390, 430, 640, 680, 768, 960, 980, 1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBe(width)
    await expect(page.locator('#hero-title')).toBeInViewport()
    const title = await page.locator('#hero-title').evaluate(h => h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight))
    expect(Math.round(title), String(width)).toBe(2)
  }
})

async function decodeSticker(page) {
  const data = await page.locator('#label').evaluate(async image => {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 450
    canvas.height = 225
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, 450, 225)
    return Array.from(ctx.getImageData(0, 0, 450, 225).data)
  })
  return jsQR(Uint8ClampedArray.from(data), 450, 225)?.data
}

test('both sticker options decode and the printer skips local URLs', async ({ page }) => {
  await page.goto('/sticker.html')
  await expect(page.locator('#save')).toBeEnabled()
  expect(await decodeSticker(page)).toBe('mailto:sasquatchlaser@gmail.com?subject=Memorial%20keepsake')
  await page.check('input[value="site"]')
  for (const url of ['', 'https://localhost:5173/', 'https://127.0.0.1/', 'https://192.168.1.22/']) {
    await page.locator('#site').fill(url)
    await expect(page.locator('#save')).toBeDisabled()
    await expect(page.locator('.sheet img')).toHaveCount(0)
  }
  await page.locator('#site').fill('https://my-shop.com/site/sticker.html?demo=true')
  expect(await decodeSticker(page)).toBe('https://my-shop.com/site/#memorials')
  await expect(page.locator('.sheet img')).toHaveCount(10)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.sticker-builder')).toBeHidden()
  await expect(page.locator('.sheet img').first()).toHaveCSS('width', '288px')
  await expect(page.locator('.sheet img').first()).toHaveCSS('height', '144px')
})

test('a family can identify a keepsake from the shop photos', async ({ page }) => {
  await page.goto('/#memorials')
  await page.locator('[data-project=coin]').click()
  await expect(page.locator('#project-title')).toHaveText('Memorial Coins')
  await page.getByRole('dialog').getByRole('link').click()
  await expect(page.locator('#topic')).toHaveValue('memorial')
  await expect(page.locator('#details')).toHaveAccessibleName(/Memorial Coins/)
})
