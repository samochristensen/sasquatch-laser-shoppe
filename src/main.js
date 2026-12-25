import { projects, keepsakes } from './projects.js'

const $ = selector => document.querySelector(selector)
const menu = $('.menu')
const navigation = $('#navigation')
const navLinks = [...navigation.querySelectorAll('a[href^="#"]')]
const studio = import.meta.env.VITE_STUDIO_URL || './studio.html'
for (const link of document.querySelectorAll('a[href="./studio.html"]')) link.href = studio
const gallery = $('.projects')
const filters = [...document.querySelectorAll('[data-filter]')]
const dialog = $('#project')
const form = $('#contact')
const topic = $('#topic')
const details = $('#details')
const help = $('.form-help')
const helpText = help.innerHTML
const email = $('address a').textContent.trim()
$('#year').textContent = new Date().getFullYear()

function showMenu(open) {
  menu.setAttribute('aria-expanded', open)
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation')
  navigation.classList.toggle('open', open)
  if (open) navLinks[0].focus({ preventScroll: true })
}
menu.addEventListener('click', () => showMenu(!navigation.classList.contains('open')))
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) showMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    showMenu(false)
    menu.focus()
  }
})
document.addEventListener('focusin', event => {
  if (!event.target.closest('.site-header')) showMenu(false)
})

const sections = navLinks.map(link => $(link.hash))
function markLocation() {
  const active = sections.findLastIndex(section => section.getBoundingClientRect().top < innerHeight * .35)
  navLinks.forEach((link, index) => {
    if (index === active) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  })
}
window.addEventListener('scroll', markLocation, { passive: true })
markLocation()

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
  copy: 'Describe the gift you received and how many more you’d like. You can attach a photo in your email app.',
  director: 'Tell me about your funeral home and the gifts you have in mind for families.',
  event: 'Share the date, location, estimated guest count, and any ideas for what to engrave.',
}
let piece = ''
function updateForm(project = '') {
  piece = project
  details.placeholder = prompts[topic.value]
  $('label[for="details"]').textContent = piece ? 'Details for ' + piece : 'Project details'
  help.innerHTML = helpText
}
document.querySelectorAll('a[href="#contact"]').forEach(link => {
  link.addEventListener('click', () => {
    if (dialog.open) dialog.close()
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
details.addEventListener('input', () => {
  details.setCustomValidity('')
  help.innerHTML = helpText
})

function compose() {
  details.setCustomValidity(details.value.trim() ? '' : 'Add a few words about your project.')
  if (!form.reportValidity()) return
  const subject = topic.selectedOptions[0].textContent + (piece ? ' – ' + piece : '')
  const intro = piece ? `I’m interested in a project like the one on your site (${piece}).` : {
    gift: 'I have a question about a custom engraving.',
    copy: 'I received a memorial gift and would like another copy.',
    memorial: 'I’d like to ask about a memorial keepsake.',
    director: 'I’d like to discuss memorial gifts for the families we serve.',
    event: 'Could you bring live engraving to my event?',
  }[topic.value]
  const body = `Hi Tyler,\r\n\r\n${intro}\r\n\r\n${details.value.trim().replaceAll('\n', '\r\n')}`
  return { subject, body }
}
form.addEventListener('submit', event => {
  event.preventDefault()
  const draft = compose()
  if (!draft) return
  const encode = encodeURIComponent
  location.href = `mailto:${email}?subject=${encode(draft.subject)}&body=${encode(draft.body)}`
  help.textContent = `Send the draft in your email app. If it didn’t open, copy your message and email ${email}.`
})
$('#copy-message').addEventListener('click', async () => {
  const draft = compose()
  if (!draft) return
  try {
    await navigator.clipboard.writeText(draft.body)
    help.textContent = `Message copied. Paste it into an email to ${email}.`
  } catch {
    details.select()
    help.textContent = `Copy the selected details and email them to ${email}.`
  }
})
