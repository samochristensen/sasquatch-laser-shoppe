import { products, capitalize, laserName, area, engraving } from './design.js'
import { mockup } from './preview.js'

export const $ = selector => document.querySelector(selector)
const service = import.meta.env.VITE_SHOP_SERVICE || '.'

export async function api(path, key, method = 'GET', body) {
  const headers = {}
  if (key) headers.Authorization = 'Bearer ' + key
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(service + '/api/' + path, {
    headers, method, body: JSON.stringify(body), cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
  }).catch(() => null)
  if (!response?.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('The design service is unavailable. Please try again later.')
  }
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status })
  return data
}

export function specs(design) {
  const p = products[design.product]
  return `<dl class="specs">
    <div><dt>Laser</dt><dd>${laserName(p)}</dd></div>
    <div><dt>Engraving area</dt><dd>${area(p)}</dd></div>
  </dl>
  <details class="limits"><summary>Laser limits <span>Provisional</span></summary>
    <p>${p.blank} · ${p.minStroke} mm minimum stroke · ${p.minText} mm minimum font size.</p>
    <p>Front engraving only.${design.product === 'earrings' ? ' Each pair has two matching designs.' : ''} Tyler confirms final fit.</p>
  </details>`
}

export function summary(design) {
  const product = products[design.product]
  return `${product.name} · ${capitalize(design.material)} · ${design.quantity} ${product.unit}${design.quantity === 1 ? '' : 's'}`
}

export function designCard(design) {
  const card = document.createElement('article')
  card.className = 'item'
  card.innerHTML = `<button class="thumbnail">${mockup(design)}</button>
    <div class="description">
      <h3></h3>
      <p>${summary(design)}</p>
      <p class="small">${laserName(products[design.product])} · ${area(products[design.product])}</p>
      <div class="item-actions"></div>
    </div>`
  card.querySelector('h3').textContent = design.title
  card.querySelector('button').setAttribute('aria-label', 'Enlarge ' + design.title)
  card.querySelector('button').onclick = () => enlarge(design)
  return card
}

export function download(design, name) {
  const a = document.createElement('a')
  a.href = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(engraving(design))
  a.download = name + '.svg'
  a.textContent = 'Download SVG'
  a.className = 'underlink'
  return a
}

export function enlarge(design, guide = false) {
  $('#large div').innerHTML = mockup(design)
  $('#large').classList.toggle('guides', guide)
  $('#large').showModal()
}

for (const dialog of document.querySelectorAll('dialog')) {
  const close = document.createElement('button')
  close.className = 'close'
  close.setAttribute('aria-label', 'Close')
  close.innerHTML = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg>'
  close.onclick = () => dialog.close()
  dialog.prepend(close)
  dialog.setAttribute('closedby', 'any')
}
