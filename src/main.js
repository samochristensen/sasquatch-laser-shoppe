import { api } from './api.js'
import { projects, keepsakes } from './projects.js'

const $ = selector => document.querySelector(selector)
const studio = import.meta.env.VITE_STUDIO_URL || './studio.html'
for (const link of document.querySelectorAll('a[href="./studio.html"]')) link.href = studio
const gallery = $('.projects')
const filters = [...document.querySelectorAll('[data-filter]')]
const dialog = $('#project')
const form = $('#contact')
const topic = $('#topic')
const details = $('#details')
const help = $('.form-help')
const helpText = help.textContent
const sender = $('#contact-name')
const email = $('#contact-email')
const send = form.querySelector('[type=submit]')
let messageId
$('#year').textContent = new Date().getFullYear()

const category = type => filters.find(button => button.dataset.filter === type).textContent
for (const project of projects) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'project'
  button.dataset.type = project.type
  button.setAttribute('aria-haspopup', 'dialog')
  button.innerHTML = `
    <span class="project-image"><img src="./images/${project.id}.webp" width="980" height="735" loading="lazy" alt="Illustration of ${project.alt}"></span>
    <span class="project-caption">${project.title}<svg class="icon" aria-hidden="true"><use href="#diagonal"/></svg></span>`
  button.addEventListener('click', () => openProject(project))
  gallery.append(button)
}

for (const button of document.querySelectorAll('.snapshots button')) {
  const item = [...projects, ...keepsakes].find(project => project.id === button.dataset.project)
  button.addEventListener('click', () => openProject(item))
}

filters.forEach(button => button.addEventListener('click', () => {
  const filter = button.dataset.filter
  filters.forEach(option => option.setAttribute('aria-pressed', option === button))
  for (const card of gallery.children) {
    card.hidden = filter !== 'all' && card.dataset.type !== filter
  }
  $('#filter-summary').textContent = `${gallery.querySelectorAll('.project:not([hidden])').length} projects shown`
}))

function openProject(project) {
  const image = $('#project img')
  image.src = project.original ? `./images/originals/${project.id}.png` : `./images/${project.id}.webp`
  image.alt = project.original || project.alt
  $('#project figcaption').textContent = project.original ? 'Original shop photo' : 'Illustrated design example'
  $('#project .eyebrow').textContent = category(project.type)
  $('#project-title').textContent = project.title
  $('#project p').textContent = project.description
  const link = $('#project a')
  link.dataset.inquiry = project.type
  link.dataset.piece = project.title
  const custom = $('#project .design-project')
  custom.hidden = !['board', 'pendants'].includes(project.id)
  custom.href = studio + (project.id === 'pendants' ? '#necklace' : '')
  dialog.showModal()
}
$('.close').addEventListener('click', () => dialog.close())
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const box = dialog.getBoundingClientRect()
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close()
})

const prompts = {
  gift: details.placeholder,
  memorial: 'What would you like to preserve? This could be a name, a signature, or an idea for a piece.',
  copy: 'Describe the gift you received and how many more you’d like.',
  director: 'Tell me about your funeral home and the gifts you have in mind for families.',
  event: 'Share the date, location, estimated guest count, and any ideas for what to engrave.',
}
let piece = ''
function updateForm(project = '') {
  piece = project
  details.placeholder = prompts[topic.value]
  $('label[for="details"]').textContent = piece ? 'Details for ' + piece : 'Project details'
  resetStatus()
}
document.querySelectorAll('a[href="#contact"]').forEach(link => {
  link.addEventListener('click', () => {
    if (dialog.open) dialog.close()
    if (send.disabled) return
    if (link.dataset.inquiry) {
      topic.value = link.dataset.inquiry
      updateForm(link.dataset.piece)
    } else if (!details.value.trim()) {
      topic.value = 'gift'
      updateForm()
    }
  })
})
topic.addEventListener('change', () => updateForm())

function resetStatus() {
  messageId = null
  if (help.textContent !== helpText) help.textContent = helpText
  delete help.dataset.state
}
form.addEventListener('input', event => {
  event.target.setCustomValidity('')
  resetStatus()
})

send.disabled = false
form.addEventListener('submit', async event => {
  event.preventDefault()
  if (send.disabled) return
  sender.setCustomValidity(sender.value.trim() ? '' : 'Enter your name.')
  details.setCustomValidity(details.value.trim() ? '' : 'Add a few words about your project.')
  if (!form.reportValidity()) return

  // An unchanged retry uses the same ID, even if the first response was lost.
  messageId ??= crypto.randomUUID()
  const message = {
    id: messageId, name: sender.value.trim(), email: email.value.trim(),
    topic: topic.value, piece, details: details.value.trim(),
  }
  for (const field of form.elements) field.disabled = true
  help.textContent = 'Sending…'
  delete help.dataset.state
  try {
    const result = await api('contact', null, 'POST', message)
    if (!result.sent) throw new Error()
    form.reset()
    updateForm()
    help.dataset.state = 'sent'
    help.textContent = 'Message sent to Tyler. Thanks for getting in touch!'
  } catch (error) {
    help.dataset.state = 'error'
    help.textContent = error.status === 429 ? error.message
      : error.status === 400 ? 'Check your name, email address and project details, then try again.'
        : 'We couldn’t confirm your message reached Tyler. Please try again.'
  } finally {
    for (const field of form.elements) field.disabled = false
  }
})
