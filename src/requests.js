import { $, api, designCard, download } from './shop.js'

let key
let offset = 0

function requestCard({ reference, customer, date, reviewed, items }) {
  const panel = document.createElement('article')
  panel.className = 'panel request'
  panel.innerHTML = `<div class="request-head">
    <h2>${reference}</h2><span>${new Date(date).toLocaleString()}</span>
    <label><input type="checkbox"> Reviewed</label></div>
    <h3></h3><a class="underlink"></a><p class="notes"></p>`
  panel.querySelector('h3').textContent = customer.name
  panel.querySelector('.notes').textContent = customer.notes
  const mail = panel.querySelector('a')
  mail.textContent = customer.email
  mail.href = 'mailto:' + encodeURIComponent(customer.email).replace('%40', '@') + '?subject=Engraving%20quote%20' + reference
  const checkbox = panel.querySelector('input')
  checkbox.checked = reviewed
  checkbox.onchange = async () => {
    checkbox.disabled = true
    $('#warning').textContent = ''
    try {
      await api('requests', key, 'PATCH', { reference, reviewed: checkbox.checked })
    } catch (error) {
      checkbox.checked = !checkbox.checked
      $('#warning').textContent = error.message
    }
    checkbox.disabled = false
  }
  items.forEach((item, i) => {
    const card = designCard(item)
    card.querySelector('.item-actions').append(download(item, reference + '-' + (i + 1)))
    panel.append(card)
  })
  return panel
}

async function load(start) {
  $('#warning').textContent = ''
  const login = key
  try {
    const rows = await api('requests?offset=' + start, key)
    if (login !== key) return
    offset = start
    $('.login').hidden = true
    $('#key').value = ''
    $('#inbox').hidden = $('#signout').hidden = false
    $('#prev').hidden = start === 0
    $('#next').hidden = rows.length < 10
    $('#requests').replaceChildren(...rows.map(requestCard))
    if (!rows.length) $('#requests').textContent = start ? 'No older requests.' : 'No quote requests yet.'
    window.scrollTo(0, 0)
  } catch (error) {
    $('#warning').textContent = error.message
  }
}

$('.login').onsubmit = event => {
  event.preventDefault()
  key = $('#key').value.trim()
  load(0)
}
$('#refresh').onclick = () => load(offset)
$('#prev').onclick = () => load(offset - 10)
$('#next').onclick = () => load(offset + 10)
$('#signout').onclick = () => {
  key = null
  $('#requests').replaceChildren()
  $('#inbox').hidden = $('#signout').hidden = true
  $('.login').hidden = false
  $('#warning').textContent = ''
  $('#key').focus()
}
