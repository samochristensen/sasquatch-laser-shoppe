import { $, api, designCard, download } from './shop.js'
import { createClient } from '@supabase/supabase-js'

const login = $('.login')
const submit = login.querySelector('[type=submit]')
const status = $('#login-status')
const warning = $('#warning')
const password = $('#key')
const change = $('#change-password')
const openFeedback = $('#open-feedback')
const feedback = $('#feedback')
const feedbackMessage = $('#feedback-message')
const draft = $('#feedback-draft')
const copy = $('#feedback-copy')
const help = $('#feedback-help')
const storageKey = 'sasquatch.inbox'
let feedbackEmail
let auth
let localKey
let offset = 0
let generation = 0
let printerReady = false

function showPrinter(open) {
  document.body.classList.toggle('printing-labels', open)
  $('#qr-maker').hidden = $('#qr-back').hidden = !open
  $('#quotes').hidden = open
  $('h1').textContent = open ? 'Print more QR codes' : 'Quote requests'
}

$('#qr-open').onclick = async () => {
  const request = generation
  warning.textContent = ''
  $('#qr-open').disabled = true
  try {
    if (!printerReady) {
      const { initLabels } = await import('./labels.js')
      await initLabels()
      printerReady = true
    }
    if (request !== generation || $('#inbox').hidden) return
    showPrinter(true)
    $('h1').focus({ preventScroll: true })
    window.scrollTo(0, 0)
  } catch {
    warning.textContent = 'Could not load the QR generator. Check your connection and try again.'
  } finally {
    $('#qr-open').disabled = false
  }
}
$('#qr-back').onclick = () => {
  showPrinter(false)
  $('#qr-open').focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function hideInbox() {
  generation++
  showPrinter(false)
  localKey = null
  $('#large').close()
  $('#large div').replaceChildren()
  change.close()
  feedback.close()
  feedbackEmail = ''
  feedbackMessage.value = ''
  updateDraft()
  $('#requests').replaceChildren()
  $('#inbox').hidden = true
  login.hidden = false
  password.value = ''
  password.type = 'password'
  $('#show-password').textContent = 'Show'
  status.textContent = ''
}

async function signOut() {
  hideInbox()
  if (!auth) return
  submit.disabled = true
  try {
    const { error } = await auth.signOut({ scope: 'local' })
    if (error) throw error
  } catch {
    warning.textContent = 'Signed out of this tab. Could not reach the sign-in service.'
  } finally {
    // Also clear this tab on a network failure.
    try { sessionStorage.removeItem(storageKey) } catch { /* memory-only session */ }
    submit.disabled = false
  }
}

async function inbox(path, method, body) {
  const request = generation
  const key = auth ? (await auth.getSession()).data.session?.access_token : localKey
  if (request !== generation) return
  if (!key) {
    hideInbox()
    throw new Error('Sign in again to open the inbox.')
  }
  try {
    return await api(path, key, method, body)
  } catch (error) {
    if (request !== generation) return
    if (error.status === 401 || error.status === 403) await signOut()
    throw error
  }
}

function updateDraft() {
  const body = feedbackMessage.value.trim()
  const ready = !!(body && feedbackEmail)
  copy.disabled = !ready
  draft.setAttribute('aria-disabled', !ready)
  const hint = feedbackEmail ? 'Review the draft and send it to Sam in your email app.' : ''
  if (help.textContent !== hint) help.textContent = hint
  if (!ready) return draft.removeAttribute('href')
  const to = encodeURIComponent(feedbackEmail).replace('%40', '@')
  const subject = encodeURIComponent('Sasquatch Laser Shoppe feature request')
  draft.href = `mailto:${to}?subject=${subject}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}`
}

openFeedback.onclick = async () => {
  const request = generation
  warning.textContent = ''
  openFeedback.disabled = true
  try {
    const recipient = await inbox('feedback')
    if (request !== generation || !recipient || $('#quotes').hidden || $('dialog[open]')) return
    feedbackEmail = recipient.email
    updateDraft()
    feedback.showModal()
  } catch (error) {
    warning.textContent = error.message
  } finally {
    openFeedback.disabled = false
  }
}
feedback.onclose = () => openFeedback.focus({ preventScroll: true })
feedbackMessage.oninput = updateDraft
draft.onclick = () => {
  help.textContent = `Send the draft in your email app. If it didn’t open, copy your message and email ${feedbackEmail}.`
}
copy.onclick = async () => {
  const request = generation
  try {
    await navigator.clipboard.writeText(feedbackMessage.value.trim())
    if (request === generation) help.textContent = `Message copied. Email it to ${feedbackEmail}.`
  } catch {
    if (request !== generation) return
    feedbackMessage.select()
    help.textContent = `Copy the selected message and email it to ${feedbackEmail}.`
  }
}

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
      await inbox('requests', 'PATCH', { reference, reviewed: checkbox.checked })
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
  const request = ++generation
  try {
    const rows = await inbox('requests?offset=' + start)
    if (request !== generation || !rows) return
    offset = start
    login.hidden = true
    password.value = ''
    $('#change').hidden = !auth
    $('#inbox').hidden = false
    $('#prev').hidden = start === 0
    $('#next').hidden = rows.length < 10
    $('#requests').replaceChildren(...rows.map(requestCard))
    if (!rows.length) $('#requests').textContent = start ? 'No older requests.' : 'No quote requests yet.'
    window.scrollTo(0, 0)
  } catch (error) {
    $('#warning').textContent = error.message
    if ($('#inbox').hidden) login.hidden = false
  }
}

async function setup() {
  $('#retry-login').hidden = true
  warning.textContent = ''
  status.textContent = 'Checking sign-in…'
  try {
    const config = await api('inbox-auth')
    if (config.provider === 'supabase') {
      let storage
      try { storage = window.sessionStorage } catch { /* use memory */ }
      auth = createClient(config.url, config.key, {
        auth: { storage, storageKey, persistSession: !!storage, detectSessionInUrl: false },
      }).auth
      auth.onAuthStateChange(event => {
        if (event === 'SIGNED_OUT') hideInbox()
      })
      if ((await auth.getSession()).data.session) {
        await load(0)
        return
      }
    } else if (config.provider === 'local') {
      $('#account-fields').hidden = $('#email').disabled = true
      $('#password-label').textContent = 'Shop key'
      submit.textContent = 'Open inbox'
    } else throw new Error('Sign-in is unavailable.')
    login.hidden = false
  } catch {
    warning.textContent = 'Could not load sign-in. Check your connection and try again.'
    $('#retry-login').hidden = false
  } finally {
    status.textContent = ''
  }
}

$('#retry-login').onclick = setup
$('#show-password').onclick = () => {
  const show = password.type === 'password'
  password.type = show ? 'text' : 'password'
  $('#show-password').textContent = show ? 'Hide' : 'Show'
}
login.onsubmit = async event => {
  event.preventDefault()
  submit.disabled = true
  warning.textContent = ''
  status.textContent = 'Signing in…'
  try {
    if (auth) {
      const { error } = await auth.signInWithPassword({ email: $('#email').value.trim(), password: password.value })
      if (error) {
        warning.textContent = error.status === 429 ? 'Too many attempts. Try again later.'
          : error.status === 400 ? 'Check your email and password and try again.' : 'Could not sign in. Try again shortly.'
        return
      }
    } else localKey = password.value.trim()
    await load(0)
  } catch {
    warning.textContent = 'Sign-in is temporarily unavailable. Try again shortly.'
  } finally {
    password.value = ''
    status.textContent = ''
    submit.disabled = false
  }
}
$('#refresh').onclick = () => load(offset)
$('#prev').onclick = () => load(offset - 10)
$('#next').onclick = () => load(offset + 10)
$('#signout').onclick = async () => {
  warning.textContent = ''
  await signOut()
  password.focus()
}
$('#change').onclick = () => change.showModal()
change.onclose = () => {
  change.querySelector('form').reset()
  change.querySelector('.error').textContent = ''
}
change.querySelector('form').onsubmit = async event => {
  event.preventDefault()
  const message = change.querySelector('.error')
  const next = $('#new-password').value
  if (next !== $('#confirm-password').value) {
    message.textContent = 'Passwords must match.'
    return
  }
  const save = change.querySelector('[type=submit]')
  save.disabled = true
  try {
    const { error } = await auth.updateUser({ password: next })
    if (error) {
      message.textContent = error.code === 'same_password' ? 'Choose a different password.'
        : 'Could not update your password. Sign in again and try a strong new password.'
      return
    }
    change.close()
    status.textContent = 'Password updated.'
  } catch {
    message.textContent = 'Could not update your password. Check your connection and try again.'
  } finally {
    save.disabled = false
  }
}
setup()
