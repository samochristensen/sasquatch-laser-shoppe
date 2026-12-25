import { $, api, designCard, download } from './shop.js'
import { createClient } from '@supabase/supabase-js'

const login = $('.login')
const submit = login.querySelector('[type=submit]')
const status = $('#login-status')
const warning = $('#warning')
const password = $('#key')
const change = $('#change-password')
const feedback = $('#feedback')
const feedbackMessage = $('#feedback-message')
const send = feedback.querySelector('[type=submit]')
const help = $('#feedback-help')
const messageStatus = $('#messages-status')
const storageKey = 'sasquatch.inbox'
let messageOffset = 0
let messagePage = 0
let feedbackId
let pageRequest = 0
let auth
let localKey
let offset = 0
let generation = 0
let printerReady = false

function showPrinter(open) {
  document.body.classList.toggle('printing-labels', open)
  $('#qr-maker').hidden = $('#qr-back').hidden = !open
  $('#quotes').hidden = open
  $('h1').textContent = open ? 'Print more QR codes' : 'Shop dashboard'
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
  feedback.reset()
  feedbackMessage.readOnly = false
  resetFeedback()
  $('#requests').replaceChildren()
  $('#messages').replaceChildren()
  messageStatus.textContent = ''
  $('#prev-messages').hidden = $('#next-messages').hidden = true
  messageOffset = 0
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

function resetFeedback() {
  feedbackId = null
  help.textContent = ''
  help.classList.remove('error')
  send.disabled = !feedbackMessage.value.trim()
}

feedbackMessage.oninput = resetFeedback
feedback.onsubmit = async event => {
  event.preventDefault()
  const message = feedbackMessage.value.trim()
  if (!message || send.disabled) return
  // Keep the same ID if the response is lost and Tyler retries the same message.
  const request = generation
  feedbackId ??= crypto.randomUUID()
  send.disabled = feedbackMessage.readOnly = true
  help.classList.remove('error')
  help.textContent = 'Sending…'
  try {
    const result = await inbox('feedback', 'POST', { message, requestId: feedbackId })
    if (request !== generation) return
    if (!result?.sent) throw new Error('Could not confirm delivery. Please try again.')
    feedback.reset()
    feedbackId = null
    help.textContent = 'Request sent to Sam.'
  } catch (error) {
    if (request !== generation) return
    help.classList.add('error')
    help.textContent = error.message
  } finally {
    if (request === generation) {
      feedbackMessage.readOnly = false
      send.disabled = !feedbackMessage.value.trim()
    }
  }
}

const topics = {
  gift: 'Custom engraving', copy: 'Another copy of a memorial gift', memorial: 'New memorial keepsake',
  director: 'Funeral home gifts', event: 'Live event engraving',
}

function inboxCard({ reference, customer, id, contact, date, reviewed, items }) {
  const sender = contact || customer
  const heading = contact ? [topics[contact.topic], contact.piece].filter(Boolean).join(' · ') : reference
  const panel = document.createElement('article')
  panel.className = contact ? 'inbox-entry message' : 'inbox-entry request'
  panel.innerHTML = `<div class="request-head">
    <h3><span class="new-badge">New</span></h3><span class="date"></span>
    <label><input type="checkbox"> ${contact ? 'Read' : 'Reviewed'}</label></div>
    <strong class="customer"></strong><a class="underlink"></a><p class="notes"></p>`
  panel.querySelector('h3').prepend(heading)
  panel.querySelector('.date').textContent = new Date(date).toLocaleString()
  panel.querySelector('.customer').textContent = sender.name
  panel.querySelector('.notes').textContent = contact ? contact.details : customer.notes
  const mail = panel.querySelector('a')
  mail.textContent = sender.email
  const subject = contact ? 'Re: ' + heading : 'Engraving quote ' + reference
  mail.href = 'mailto:' + encodeURIComponent(sender.email).replace('%40', '@') + '?subject=' + encodeURIComponent(subject)
  const checkbox = panel.querySelector('input')
  checkbox.checked = reviewed
  checkbox.onchange = async () => {
    const request = generation
    checkbox.disabled = true
    warning.textContent = ''
    try {
      if (contact) await inbox('messages', 'PATCH', { id, reviewed: checkbox.checked })
      else await inbox('requests', 'PATCH', { reference, reviewed: checkbox.checked })
    } catch (error) {
      checkbox.checked = !checkbox.checked
      if (request === generation) warning.textContent = error.message
    }
    checkbox.disabled = false
  }
  items?.forEach((item, i) => {
    const card = designCard(item)
    card.querySelector('.item-actions').append(download(item, reference + '-' + (i + 1)))
    panel.append(card)
  })
  return panel
}

async function loadMessages(start) {
  const request = generation
  const page = ++messagePage
  messageStatus.classList.remove('error')
  messageStatus.textContent = 'Loading messages…'
  try {
    const data = await inbox('messages?offset=' + start)
    if (request !== generation || page !== messagePage || !data) return
    messageOffset = start
    $('#prev-messages').hidden = start === 0
    $('#next-messages').hidden = !data.hasMore
    $('#messages').replaceChildren(...data.messages.map(inboxCard))
    messageStatus.textContent = data.messages.length ? '' : 'No messages from Get in Touch yet.'
  } catch (error) {
    if (request !== generation || page !== messagePage) return
    messageStatus.classList.add('error')
    messageStatus.textContent = error.message
  }
}

async function load(start) {
  $('#warning').textContent = ''
  const request = generation
  const page = ++pageRequest
  try {
    const rows = await inbox('requests?offset=' + start)
    if (request !== generation || page !== pageRequest || !rows) return
    offset = start
    login.hidden = true
    password.value = ''
    $('#change').hidden = !auth
    if ($('#inbox').hidden) loadMessages(0)
    $('#inbox').hidden = false
    $('#quote-note').hidden = !rows.length
    $('#prev').hidden = start === 0
    $('#next').hidden = rows.length < 10
    $('#requests').replaceChildren(...rows.map(inboxCard))
    if (!rows.length) $('#requests').textContent = start ? 'No older requests.' : 'No quote requests yet.'
    window.scrollTo(0, 0)
  } catch (error) {
    if (page !== pageRequest) return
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
$('#refresh-messages').onclick = () => loadMessages(0)
$('#prev-messages').onclick = () => loadMessages(messageOffset - 10)
$('#next-messages').onclick = () => loadMessages(messageOffset + 10)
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
