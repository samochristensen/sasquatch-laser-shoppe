import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import jsQR from 'jsqr'

const paths = ['', 'studio.html', 'studio.html#cutting_board', 'studio.html#earrings', 'studio.html#necklace',
  '#work', '#memorials', '#events', '#about', '#contact']

async function decode(page, selector) {
  const { pixels, width, height } = await page.locator(selector).evaluate(async el => {
    const img = new Image()
    img.src = el.src || el.href
    await img.decode()
    const canvas = document.createElement('canvas')
    const width = canvas.width = Math.round(img.naturalWidth / 4)
    const height = canvas.height = Math.round(img.naturalHeight / 4)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, width, height)
    const data = ctx.getImageData(0, 0, width, height).data
    let pixels = ''
    for (let i = 0; i < data.length; i += 4096) pixels += String.fromCharCode(...data.subarray(i, i + 4096))
    return { pixels: btoa(pixels), width, height }
  })
  return jsQR(new Uint8ClampedArray(Buffer.from(pixels, 'base64')), width, height)?.data
}

async function openLabels(page) {
  await page.goto('/requests.html')
  await expect(page.locator('#qr-open')).toBeHidden()
  await page.locator('#key').fill('playwright-private-inbox-key')
  await page.getByText('Open inbox').click()
  await page.getByRole('button', { name: 'Print more QR codes' }).click()
  await expect(page.locator('#qr-maker')).toBeVisible()
  await expect(page.locator('#quotes')).toBeHidden()
}

test('the owner can print a real public QR for each section and product, then return to the inbox', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openLabels(page)
  await expect(page.locator('#qr-page option')).toHaveCount(paths.length)
  for (const path of paths) {
    await page.selectOption('#qr-page', { value: path })
    const url = 'https://sasquatchlaser.com/' + path
    await expect(page.locator('#qr-link')).toHaveAttribute('href', url)
    expect(await decode(page, '#qr-sticker'), path).toBe(url)
    expect(await decode(page, '#qr-png'), path).toBe(url)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }
  await page.getByRole('button', { name: '← Quote requests' }).click()
  await expect(page.locator('#qr-maker')).toBeHidden()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('#qr-open')).toBeHidden()
  await expect(page.locator('#qr-sheet')).toBeHidden()
})

test('Avery sheets fit US Letter and export only the selected slots', async ({ page }) => {
  await openLabels(page)
  await expect(page.locator('#qr-template')).toHaveValue('18262')
  await page.selectOption('#qr-page', 'studio.html#cutting_board')
  // First slot offsets and dimensions in CSS pixels at 96 dpi, then slot count.
  for (const [id, left, top, width, height, total] of [
    ['18262', 15, 80, 384, 128, 14], ['5160', 18, 48, 252, 96, 30],
    ['5163', 15, 48, 384, 192, 10], ['5164', 15, 48, 384, 320, 6],
    ['22806', 60, 60, 192, 192, 12], ['22807', 60, 60, 192, 192, 12],
  ]) {
    await page.selectOption('#qr-template', id)
    expect(await decode(page, '#qr-sticker'), id).toBe('https://sasquatchlaser.com/studio.html#cutting_board')
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('header')).toBeHidden()
    await expect(page.locator('.qr-controls')).toBeHidden()
    await expect(page.locator('#requests')).toBeHidden()
    const stickers = page.locator('#qr-sheet img')
    await expect(stickers).toHaveCount(total)
    expect(await stickers.first().boundingBox()).toEqual({
      x: expect.closeTo(left, 1), y: expect.closeTo(top, 1),
      width: expect.closeTo(width, 1), height: expect.closeTo(height, 1),
    })
    const last = await stickers.last().boundingBox()
    expect(last.x + last.width).toBeCloseTo(816 - left, 1)
    expect(last.y + last.height).toBeCloseTo(1056 - top, 1)
    await page.emulateMedia({ media: 'screen' })
  }
  await page.selectOption('#qr-first', '9')
  await expect(page.locator('#qr-count')).toHaveValue('4')
  await page.selectOption('#qr-count', '2')
  await page.selectOption('#qr-page', '#memorials')
  await expect(page.locator('#qr-sheet img')).toHaveCount(2)
  await expect(page.locator('#qr-sheet img:nth-child(9)')).toBeVisible()
  await expect(page.locator('#qr-sheet img:nth-child(10)')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#qr-pdf').click()])
  expect(file.suggestedFilename()).toBe('sasquatch-memorials-avery-22807.pdf')
  const doc = await PDFDocument.load(await readFile(await file.path()))
  expect(doc.getPageCount()).toBe(1)
  expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
  await page.locator('#qr-fill').click()
  await expect(page.locator('#qr-sheet img')).toHaveCount(12)
  await page.evaluate(() => { window.print = () => { window.printed = true } })
  await page.locator('#qr-print').click()
  expect(await page.evaluate(() => window.printed)).toBe(true)
})
