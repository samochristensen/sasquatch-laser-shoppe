import { products, capitalize } from './design.js'
import { mockup } from './preview.js'
import { $, api, specs, summary, designCard, enlarge } from './shop.js'

const content = $('#content')
const explore = $('#explore')
const saved = 'sasquatch.cart'
let cartKey
try { cartKey = localStorage.getItem(saved) } catch { /* Private links still work without storage. */ }
let currentCart
let selected = { product: 'cutting_board', material: 'maple' }
let routeId = 0

// Hosted agents need the public endpoint. Never include a local URL, cart or proof token.
const publicMcp = 'https://sasquatchlaser.com/mcp'
const claudeSetup = new URL('https://claude.ai/customize/connectors')
claudeSetup.search = new URLSearchParams({
  modal: 'add-custom-connector', connectorName: 'Sasquatch Laser Shoppe', connectorUrl: publicMcp,
})
const agents = [
  {
    id: 'claude', name: 'Claude', setup: claudeSetup.href, chat: 'https://claude.ai/new?q=',
    steps: 'In Claude, choose Continue → Confirm and add → Connect. Then return here to start.',
  },
  {
    id: 'chatgpt', name: 'ChatGPT', setup: 'https://chatgpt.com/plugins', chat: 'https://chatgpt.com/?prompt=',
    steps: 'In ChatGPT, choose Add → Add custom MCP server. Name it Sasquatch Laser Shoppe, paste the URL and select No authentication.',
  },
  {
    id: 'grok', name: 'Grok', setup: 'https://grok.com/connectors', chat: 'https://grok.com/?q=',
    steps: 'In Grok, choose New Connector → Custom. Paste the URL, name it Sasquatch Laser Shoppe and choose no authentication if asked.',
  },
]
$('#manual-claude').href = claudeSetup.href
$('#public-endpoint').value = publicMcp
$('#public-endpoint').onclick = event => event.target.select()
const hint = $('#agent-hint')
let lastAction = 0

function suggestStart(id) {
  // A click is a preference, never evidence that the provider finished connecting.
  for (const link of document.querySelectorAll('#agent-list .start')) {
    link.classList.toggle('gold', link.id === id + '-start')
  }
}

async function setupAgent(agent, event) {
  const action = ++lastAction
  suggestStart(agent.id)
  $('#agent-recovery').hidden = true
  hint.textContent = agent.steps
  if (agent.id === 'claude') return
  // Start the clipboard write during the original click, before the new tab gets focus.
  if (!navigator.clipboard?.writeText) event.preventDefault()
  try {
    await navigator.clipboard.writeText(publicMcp)
    if (action === lastAction) hint.textContent = 'Server URL copied. ' + agent.steps
  } catch {
    if (action !== lastAction) return
    hint.textContent = 'Copy the URL below manually. ' + agent.steps
    $('#continue-setup').href = agent.setup
    $('#continue-setup').textContent = 'Open ' + agent.name + ' setup ↗'
    $('#agent-recovery').hidden = false
    $('#public-endpoint').select()
  }
}

for (const agent of agents) {
  const row = document.createElement('div')
  row.className = 'agent-row'
  row.innerHTML = `<strong>${agent.name}</strong>
    <a class="button setup" id="${agent.id}-add" target="_blank" rel="noopener noreferrer"
       aria-label="Set up ${agent.name}" aria-describedby="agent-hint">Set up <span aria-hidden="true">↗</span></a>
    <a class="button start" id="${agent.id}-start" target="_blank" rel="noopener noreferrer"
       aria-label="Start design in ${agent.name}">Start design <svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></a>`
  const setup = row.querySelector('.setup')
  setup.href = agent.setup
  setup.title = agent.id === 'claude' ? agent.steps : 'Copy the server URL and open setup. ' + agent.steps
  setup.onclick = event => setupAgent(agent, event)
  row.querySelector('.start').onclick = () => {
    ++lastAction
    suggestStart(agent.id)
    $('#agent-recovery').hidden = true
    hint.textContent = 'Add your idea in ' + agent.name + '. If your message is blank, open Manual setup and copy the starter prompt.'
    try { localStorage.setItem('sasquatch.agent', agent.id) } catch { /* Optional preference. */ }
  }
  $('#agent-list').append(row)
}
try {
  suggestStart(localStorage.getItem('sasquatch.agent') || (localStorage.getItem('sasquatch.preferClaude') && 'claude'))
} catch { /* Private browsing. */ }

function select(product, material) {
  const p = products[product]
  const preference = 'sasquatch.material.' + product
  if (!material) {
    try { material = sessionStorage.getItem(preference) } catch { /* Use the default. */ }
    if (!p.materials.includes(material)) material = p.materials[0]
  } else {
    try { sessionStorage.setItem(preference, material) } catch { /* Selection still works. */ }
  }
  selected = { product, material }
  for (const button of $('#pieces').children) button.setAttribute('aria-pressed', button.dataset.piece === product)
  $('#materials').replaceChildren(...p.materials.map(value => {
    const button = document.createElement('button')
    button.innerHTML = `<span class="swatch ${value.split(' ')[0]}"></span>${capitalize(value)}`
    button.setAttribute('aria-pressed', material === value)
    button.onclick = () => {
      select(product, value)
      $('#materials [aria-pressed=true]').focus({ preventScroll: true })
    }
    return button
  }))
  $('#model').innerHTML = mockup(selected)
  $('#specs').innerHTML = specs(selected)
  $('#reference img').src = './images/' + p.reference
  $('#reference img').alt = p.caption
  $('#reference p').textContent = p.caption
  const piece = `${product === 'earrings' ? 'a pair of matching' : 'a'} ${material} ${p.name.toLowerCase()}`
  const prompt = `Help me design ${piece} with Sasquatch Laser Shoppe. Use get_constraints for ${product} and ask about my idea. Draw the artwork yourself and show me the private preview_design link. Make any revisions I request. Wait for my explicit approval of the exact preview before submit_design, then share my private cart link. If the tools are unavailable, first help me connect to ${publicMcp} with no authentication.`
  $('#prompt').value = prompt
  for (const agent of agents) $('#' + agent.id + '-start').href = agent.chat + encodeURIComponent(prompt)
}

for (const [id, p] of Object.entries(products)) {
  const button = document.createElement('button')
  button.dataset.piece = id
  button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#${id}"/></svg>${p.name}`
  button.onclick = () => {
    if (id === selected.product) return
    history.replaceState(null, '', '#' + id)
    select(id)
  }
  $('#pieces').append(button)
}
$('#guide').onchange = event => $('#model').classList.toggle('guides', event.target.checked)
$('.zoom').onclick = () => enlarge(selected, $('#guide').checked)
for (const button of document.querySelectorAll('[data-dialog]')) {
  button.onclick = () => {
    $('.copy-status').textContent = ''
    for (const copy of document.querySelectorAll('[data-copy]')) {
      copy.textContent = copy.dataset.copy === 'prompt' ? 'Copy prompt' : 'Copy URL'
    }
    $('#' + button.dataset.dialog).showModal()
  }
}
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const field = $('#' + button.dataset.copy)
    try {
      await navigator.clipboard.writeText(field.value)
      $('.copy-status').textContent = button.dataset.copy === 'prompt' ? 'Prompt copied.' : 'Server URL copied.'
      button.textContent = 'Copied ✓'
      setTimeout(() => { button.textContent = field.id === 'prompt' ? 'Copy prompt' : 'Copy URL' }, 1800)
    } catch {
      field.select()
      $('.copy-status').textContent = 'Copy the selected text manually.'
    }
  }
}

async function agentEndpoint() {
  // Hosted builds advertise the public connector even when their cart API is elsewhere.
  const endpoint = import.meta.env.VITE_MCP_URL
  if (endpoint) return new URL(endpoint, location.origin).href
  return (await api('studio')).mcp
}

agentEndpoint().then(mcp => {
  $('#endpoint').value = mcp
  $('#local').hidden = !mcp.startsWith('http://')
  $('#connect').disabled = false
}).catch(() => {
  $('#connect').textContent = 'Manual setup unavailable'
  $('#availability').innerHTML = 'You can still explore samples or <a href="./#contact">ask Tyler about a design</a>.'
})

function remember(key, cart) {
  cartKey = key
  currentCart = cart
  try {
    if (key) localStorage.setItem(saved, key)
    else localStorage.removeItem(saved)
  } catch { /* Keep the link in the address bar. */ }
  $('#count').textContent = cart?.reference ? 0 : cart?.items.length || 0
  $('.header-cta').href = key ? '#cart=' + key : '#cart'
}

function proofView({ design, submitted }) {
  content.className = 'workbench proof'
  content.innerHTML = `<button class="stage" aria-label="Enlarge design preview">${mockup(design)}</button>
    <div class="config">
      <h2></h2>
      <p>${summary(design)}</p>
      ${specs(design)}
      <h3>${submitted ? 'Added to cart' : 'Ready for review'}</h3>
      <p>${submitted ? 'Open the private cart link from your agent to review the request.' :
        'Check the spelling, layout and material. Tell your agent to revise the design or confirm this preview in chat to add it to your cart.'}</p>
      <p class="small">Illustrative preview. Tyler checks the final artwork and arranges payment separately.</p>
    </div>`
  content.querySelector('h2').textContent = design.title
  content.querySelector('button').onclick = () => enlarge(design)
}

function cartItem(design) {
  const card = designCard(design)
  if (currentCart.reference) return card
  const actions = card.querySelector('.item-actions')
  actions.innerHTML = '<label>Qty <select></select></label><button class="underlink">Remove</button>'
  const select = actions.querySelector('select')
  select.setAttribute('aria-label', 'Quantity for ' + design.title)
  for (let i = 1; i <= 25; i++) select.add(new Option(i, i))
  select.value = design.quantity
  select.onchange = () => mutate('cart', { proof: design.proof, quantity: Number(select.value) }, select)
  const remove = actions.querySelector('button')
  remove.setAttribute('aria-label', 'Remove ' + design.title)
  remove.onclick = () => mutate('cart', { proof: design.proof, quantity: 0 }, remove)
  return card
}

function cartView() {
  const cart = currentCart
  content.className = ''
  if (!cart?.items.length) {
    content.innerHTML = `<div class="panel empty">
      <h2>Your cart is empty</h2>
      <p>Approve a preview in chat, then open your agent’s private cart link to see the design here.</p>
      <a class="button gold" href="#studio">Explore designs →</a></div>`
    return
  }
  if (cart.reference) {
    $('#page-title').textContent = 'Quote requested'
    content.innerHTML = `<div class="panel receipt">
      <h2>Thank you! · ${cart.reference}</h2>
      <p>Tyler has your request. He’ll follow up by email about price, timing and payment. You haven’t been charged.</p>
      <a class="underlink" href="./#contact">Contact Tyler</a>
      <a class="underlink" href="#studio">Start another design →</a></div><div class="items"></div>`
  } else {
    content.className = 'workbench cart'
    content.innerHTML = `<div>
      <div class="items"></div>
      <p class="small">Keep your link private. Anyone with it can change this cart. Unsent carts expire after 30 days of inactivity.</p>
      <a class="underlink" href="#studio">+ Design another piece</a>
      <p class="small">Ask your agent to reuse this cart in the same conversation.</p>
    </div>`
    content.append($('#quote-form').content.cloneNode(true))
    const form = content.querySelector('form')
    form.onsubmit = event => {
      event.preventDefault()
      mutate('quote', Object.fromEntries(new FormData(form)), form.querySelector('button'))
    }
  }
  $('.items').replaceChildren(...cart.items.map(cartItem))
}

async function mutate(path, body, trigger) {
  const id = routeId
  const isQuote = path === 'quote'
  const alert = isQuote ? $('.error') : $('#warning')
  $('.error').textContent = $('#warning').textContent = ''
  const details = new FormData(content.querySelector('form'))
  const fields = content.querySelectorAll('button, input, select, textarea')
  fields.forEach(field => { field.disabled = true })
  try {
    const next = await api(path, cartKey, isQuote ? 'POST' : 'PATCH', { ...body, revision: currentCart.revision })
    if (id !== routeId) return
    remember(cartKey, next)
    if (isQuote || !next.items.length) {
      cartView()
      $('#page-title').focus()
    } else {
      $('.items').replaceChildren(...next.items.map(cartItem))
      const index = next.items.findIndex(item => item.proof === body.proof)
      $('.items').children[Math.max(0, index)].querySelector('select').focus({ preventScroll: true })
    }
  } catch (error) {
    if (id !== routeId) return
    if (trigger.tagName === 'SELECT') trigger.value = currentCart.items.find(i => i.proof === body.proof).quantity
    if (error.status === 409) {
      await route()
      const form = content.querySelector('form')
      if (routeId === id + 1 && form) {
        for (const [field, value] of details) form.elements.namedItem(field).value = value
        $('#warning').textContent = error.message
      }
    } else alert.textContent = error.message
  } finally {
    fields.forEach(field => { field.disabled = false })
  }
}

async function route() {
  const id = ++routeId
  // Agent links may replace only the fragment while a setup or zoom dialog is open.
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  const [page, token] = location.hash.slice(1).split('=')
  const privatePage = page === 'proof' || page === 'cart'
  const key = page === 'cart' && token !== undefined ? token : cartKey
  explore.hidden = privatePage
  $('#private').hidden = !privatePage
  $('#warning').textContent = ''
  content.replaceChildren()
  if (privatePage) {
    $('#page-title').textContent = page === 'proof' ? 'Design preview' : 'Design cart'
    content.textContent = 'Loading…'
    if (id > 1) $('#page-title').focus({ preventScroll: true })
  } else {
    select(Object.hasOwn(products, page) ? page : selected.product)
  }
  window.scrollTo({ top: 0, behavior: 'instant' })
  try {
    if (page === 'proof') {
      if (cartKey) {
        api('cart', cartKey).then(cart => {
          if (id === routeId) remember(cartKey, cart)
        }).catch(() => { /* A missing cart doesn't invalidate a proof. */ })
      }
      const data = await api('proof', token)
      if (id === routeId) proofView(data)
      return
    }
    if (key || token !== undefined) {
      const cart = await api('cart', key)
      if (id !== routeId) return
      remember(key, cart)
      if (page === 'cart' && !token) history.replaceState(null, '', '#cart=' + key)
    }
    if (page === 'cart') cartView()
  } catch (error) {
    if (id !== routeId) return
    if (page !== 'proof' && key === cartKey && error.status === 404) remember(null, null)
    $('#warning').textContent = error.message
    content.innerHTML = '<button class="underlink" id="reload">Try again</button>'
    $('#reload').onclick = route
  }
}
$('.skip').onclick = event => {
  event.preventDefault()
  $('#main').focus()
}
window.addEventListener('hashchange', route)
route()
