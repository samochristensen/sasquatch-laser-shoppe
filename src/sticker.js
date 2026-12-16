import QRCode from 'qrcode'

const site = document.querySelector('#site')
const preview = document.querySelector('#label')
const destination = document.querySelector('#destination')
const save = document.querySelector('#save')
const print = document.querySelector('#print')
const sheet = document.querySelector('.sheet')
const logo = new Image()
logo.src = './images/mark.png'

function memorialUrl(value) {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    if (url.protocol !== 'https:' || url.username || url.password ||
        !host.includes('.') || /(^|\.)(local|localhost|test|invalid|example|example\.com|example\.org|example\.net)$/.test(host) ||
        /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return
    if (url.pathname.endsWith('sticker.html')) url.pathname = url.pathname.slice(0, -'sticker.html'.length)
    url.search = ''
    url.hash = 'memorials'
    return url.href
  } catch {
    return
  }
}

// Draw whole QR modules on integer pixels and leave the surrounding four modules blank.
function labelImage(value) {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 450
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 900, 450)
  ctx.fillStyle = '#111'
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' })
  const unit = Math.floor(408 / (modules.size + 8))
  const offset = Math.floor((450 - modules.size * unit) / 2)
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(455 + offset + col * unit, offset + row * unit, unit, unit)
    }
  }
  ctx.drawImage(logo, 49, 48, 121, 121)
  ctx.textAlign = 'center'
  ctx.font = '58px Anton'
  ctx.fillText('SASQUATCH', 320, 120)
  ctx.font = 'bold 25px "DM Sans"'
  ctx.letterSpacing = '4.6px'
  ctx.fillText('LASER SHOPPE', 322, 160)
  ctx.letterSpacing = '0px'
  ctx.fillRect(48, 198, 405, 3)
  ctx.font = '600 36px "DM Sans"'
  ctx.fillText('For another keepsake,', 250, 263)
  ctx.fillText('scan to reach Tyler.', 250, 309)
  ctx.font = 'bold 40px "DM Sans"'
  ctx.fillText('801-231-6182', 250, 387)
  return canvas.toDataURL()
}

function render() {
  const useSite = document.querySelector('[value=site]').checked
  site.parentElement.hidden = !useSite
  const url = useSite ? memorialUrl(site.value.trim()) : 'mailto:sasquatchlaser@gmail.com?subject=Memorial%20keepsake'
  const valid = !!url && url.length <= 200
  preview.hidden = print.disabled = save.disabled = !valid
  sheet.replaceChildren()
  if (!valid) {
    preview.removeAttribute('src')
    destination.textContent = 'Enter the public HTTPS address of the published site, up to 200 characters. The link will go straight to the memorial section.'
    return
  }
  destination.textContent = useSite ? url : 'Opens an email to sasquatchlaser@gmail.com'
  preview.src = labelImage(url)
  for (let i = 0; i < 10; i++) {
    const copy = new Image()
    copy.src = preview.src
    sheet.append(copy)
  }
}

async function init() {
  const currentSite = memorialUrl(location.href)
  if (currentSite) {
    site.value = new URL('./', location.href).href
    document.querySelector('[value=site]').checked = true
  }
  await Promise.all([logo.decode(), document.fonts.load('58px Anton'), document.fonts.load('bold 40px "DM Sans"'), document.fonts.load('600 36px "DM Sans"')])
  document.querySelector('main').addEventListener('input', render)
  save.addEventListener('click', () => {
    const link = document.createElement('a')
    link.download = 'sasquatch-memorial-sticker.png'
    link.href = preview.src
    link.click()
  })
  print.addEventListener('click', () => window.print())
  render()
}
init()
