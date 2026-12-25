import { drawCode } from './qr.js'

function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#111'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  return ctx
}

export function qrImage(url) {
  const ctx = surface(1200, 1200)
  drawCode(ctx, url, 600, 600, 1200)
  return ctx.canvas.toDataURL()
}

// Keep the mark and type inside the die line, even on the smallest address labels.
function wordmark(ctx, logo, center, y, width) {
  const side = width * .29
  ctx.drawImage(logo, center - width / 2, y - side / 2, side, side)
  const textX = center + width * .16
  ctx.font = (width * .165) + 'px Anton'
  ctx.fillText('SASQUATCH', textX, y - width * .05, width * .66)
  ctx.font = '800 ' + (width * .067) + 'px "DM Sans"'
  ctx.letterSpacing = (width * .014) + 'px'
  ctx.fillText('LASER SHOPPE', textX, y + width * .092, width * .68)
  ctx.letterSpacing = '0px'
}

function caption(ctx, label, center, y, width) {
  ctx.font = '800 ' + (width * .089) + 'px "DM Sans"'
  ctx.fillText(label, center, y, width * .81)
  ctx.fillStyle = '#db7c1c'
  for (const side of [-1, 1]) {
    const x = center + side * width * .47
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const r = width * (i % 2 ? .012 : .032)
      ctx.lineTo(x + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r)
    }
    ctx.fill()
  }
}

export function stickerImage({ width, height, round }, url, label, logo) {
  // Geometry is in PDF points. A 600 dpi raster keeps the QR modules crisp.
  const ctx = surface(width * 600 / 72, height * 600 / 72)
  const { width: w, height: h } = ctx.canvas
  if (w >= h * 2) {
    const brand = w - h * .92
    const size = Math.min(brand * .83, h * 1.73)
    wordmark(ctx, logo, brand / 2, h / 2 - size * .068, size)
    caption(ctx, label, brand / 2, h / 2 + size * .166, size)
    drawCode(ctx, url, w - h * .49, h / 2, h * .94)
  } else {
    // Shorter lines keep the round sticker inside the circle at top and bottom.
    ctx.font = (h * (round ? .056 : .08)) + 'px Anton'
    ctx.fillText('SASQUATCH LASER SHOPPE', w / 2, h * .15, w * (round ? .565 : .84))
    caption(ctx, label, w / 2, h * .855, w * (round ? .575 : .74))
    drawCode(ctx, url, w / 2, h / 2, h * .606)
  }
  return ctx.canvas.toDataURL()
}
