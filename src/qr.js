import QRCode from 'qrcode'

// Whole pixels per module and a quiet zone of at least four modules on every side.
export function drawCode(ctx, value, centerX, centerY, size) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' })
  const unit = Math.floor(size / (modules.size + 8))
  const x = Math.floor(centerX - modules.size * unit / 2)
  const y = Math.floor(centerY - modules.size * unit / 2)
  ctx.fillStyle = 'white'
  ctx.fillRect(x - 4 * unit, y - 4 * unit, (modules.size + 8) * unit, (modules.size + 8) * unit)
  ctx.fillStyle = '#111'
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(x + col * unit, y + row * unit, unit, unit)
    }
  }
}
