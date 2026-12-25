import { qrImage, stickerImage } from './label-art.js'
import { $ } from './shop.js'

// Use only stable public pages. No session, preview or private cart URL can become a label.
const shop = 'https://sasquatchlaser.com/'
const pages = [
  ['Home', ''],
  ['Design Studio', 'studio.html'],
  ['Cutting boards', 'studio.html#cutting_board'],
  ['Metal earrings', 'studio.html#earrings'],
  ['Necklaces', 'studio.html#necklace'],
  ['Our work', '#work'],
  ['Memorials', '#memorials'],
  ['Live events', '#events'],
  ['About Tyler', '#about'],
  ['Get in touch', '#contact'],
]

// US Letter in points, measured from the top left. The screen, print and PDF
// all use the same centered grid. Pitch includes the gutter between labels.
const letter = { width: 612, height: 792 }
const wide = { across: 2, width: 288, pitchX: 301.5 }
const twoInch = { across: 3, rows: 4, width: 144, height: 144, pitchX: 189, pitchY: 186 }
const templates = [
  { ...wide, id: '18262', name: '18262 / 5162 / 8162 · 4″ × 1⅓″', height: 96, rows: 7 },
  { id: '5160', name: '5160 / 8160 · 2⅝″ × 1″', width: 189, height: 72, across: 3, rows: 10, pitchX: 198 },
  { ...wide, id: '5163', name: '5163 / 8163 · 4″ × 2″', height: 144, rows: 5 },
  { ...wide, id: '5164', name: '5164 / 8164 · 4″ × 3⅓″', height: 240, rows: 3 },
  { ...twoInch, id: '22806', name: '22806 / 22816 · 2″ square' },
  { ...twoInch, id: '22807', name: '22807 / 22817 · 2″ round', round: true },
]

function positions({ across, rows, width, height, pitchX, pitchY = height }) {
  const left = (letter.width - width - (across - 1) * pitchX) / 2
  const top = (letter.height - height - (rows - 1) * pitchY) / 2
  return Array.from({ length: rows * across }, (_, index) => ({
    x: left + (index % across) * pitchX, y: top + Math.floor(index / across) * pitchY,
    width, height,
  }))
}

function showSheet(grid, start, quantity, source, round) {
  const sheet = $('#qr-sheet')
  sheet.classList.toggle('round', !!round)
  sheet.replaceChildren(...grid.map(({ x, y, width, height }, i) => {
    const included = i >= start && i < start + quantity
    const slot = document.createElement(included ? 'img' : 'span')
    if (included) slot.src = source
    Object.assign(slot.style, {
      left: 100 * x / letter.width + '%', top: 100 * y / letter.height + '%',
      width: 100 * width / letter.width + '%', height: 100 * height / letter.height + '%',
    })
    return slot
  }))
  $('#qr-total').textContent = quantity + ' of ' + grid.length + ' stickers'
}

async function sheetPdf(source, slots, filename) {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const image = await pdf.embedPng(source)
  const page = pdf.addPage([letter.width, letter.height])
  for (const { x, y, width, height } of slots) {
    page.drawImage(image, { x, y: letter.height - y - height, width, height })
  }
  const bytes = await pdf.save()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  link.download = filename + '.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

function range(select, max, value) {
  select.replaceChildren(...Array.from({ length: max }, (_, i) => new Option(i + 1, i + 1)))
  select.value = value
}

export async function initLabels() {
  const mark = new Image()
  mark.src = './images/mark.png'
  await Promise.all([mark.decode(), document.fonts.load('58px Anton'), document.fonts.load('800 40px "DM Sans"')])
  const target = $('#qr-page')
  const template = $('#qr-template')
  const first = $('#qr-first')
  const count = $('#qr-count')
  const preview = $('#qr-sticker')
  const pdf = $('#qr-pdf')
  const error = $('#qr-error')
  target.replaceChildren(...pages.map(([name, path]) => new Option(name, path)))
  template.replaceChildren(...templates.map(t => new Option(t.name + ' · ' + t.across * t.rows + ' per sheet', t.id)))
  let grid, filename

  function renderSheet() {
    error.textContent = ''
    showSheet(grid, first.selectedIndex, Number(count.value), preview.src, templates[template.selectedIndex].round)
  }
  function renderLabel() {
    const [name, path] = pages[target.selectedIndex]
    const url = shop + path
    const stock = templates[template.selectedIndex]
    filename = 'sasquatch-' + name.toLowerCase().replaceAll(' ', '-') + '-avery-' + stock.id
    const link = $('#qr-link')
    link.href = url
    link.replaceChildren(url.split('#')[0])
    if (link.hash) link.append(document.createElement('wbr'), link.hash)
    $('#qr-png').href = qrImage(url)
    $('#qr-png').download = 'sasquatch-' + (path.split('#').at(-1) || 'home').replace('.html', '') + '-qr.png'
    preview.src = stickerImage(stock, url, path ? name : 'sasquatchlaser.com', mark)
    preview.classList.toggle('round', !!stock.round)
    preview.classList.toggle('compact', stock.width < 2 * stock.height)
    $('#sticker-png').href = preview.src
    $('#sticker-png').download = filename + '.png'
    renderSheet()
  }
  function fullSheet() {
    grid = positions(templates[template.selectedIndex])
    range(first, grid.length, 1)
    range(count, grid.length, grid.length)
    renderLabel()
  }
  template.onchange = fullSheet
  $('#qr-fill').onclick = fullSheet
  target.onchange = renderLabel
  count.onchange = renderSheet
  first.onchange = () => {
    const available = grid.length - first.selectedIndex
    const quantity = count.value === count.lastElementChild.value ? available : Math.min(Number(count.value), available)
    range(count, available, quantity)
    renderSheet()
  }
  $('#qr-print').onclick = () => window.print()
  pdf.onclick = async () => {
    pdf.disabled = true
    pdf.textContent = 'Preparing…'
    error.textContent = ''
    try {
      const start = first.selectedIndex
      await sheetPdf(preview.src, grid.slice(start, start + Number(count.value)), filename)
    } catch {
      error.textContent = 'Could not make the PDF. Try Print sheet and choose Save as PDF.'
    } finally {
      pdf.disabled = false
      pdf.textContent = 'Download PDF'
    }
  }
  fullSheet()
}
