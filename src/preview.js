import { products, engraving } from './design.js'

// The studio starts with illustrative engravings. Proofs always use the agent's
// exact geometry at the scale of the center of the blank.
function pine(x, y, height) {
  return `<path transform="translate(${x} ${y}) scale(${height / 40})" fill="currentColor" d="M-1 0v-5l-10 1 5-6-4 1 6-8-4 2 5-9-3 2 4-9-2 1 4-10 4 10-2-1 4 9-3-2 5 9-4-2 6 8-4-1 5 6-10-1v5Z"/>`
}

function ridge() {
  return `<g fill="currentColor">
    <circle cx="10" cy="-33" r="7"/>
    <path d="M-68 0l27-30 6 5 6-4 5 4 19-24 17 22 6-4 10 9 10-11 33 33H54L36-26l3 9-7-3-8 8 4-6-10-8 3 9-10-6-14-19 6 17-8-4-5 10 5-2-15 21h-8l10-16-9 6 6-11-8-4-3 9-9-10 1 9-4-2-15 19Z"/>
    <path d="M-18 0l12-14-1 7 8-6-4 8 10 5Zm24-22 22 22H16L8-11l2 7-8-12 7 4Z"/>
    ${[-69,-61,-53,-46,-37,-28,29,36,45,54,62,69].map((x,i) => pine(x, 2, [24,39,19,14,18,12,13,22,16,26,41,28][i])).join('')}
    <path d="M-84 0Q-56-6-33-2L0-1 38-3 62-5 84 0Q-4 5-84 0Z"/>
  </g>`
}

function sample(id) {
  if (id === 'earrings') return `<g transform="translate(5 9.5)">${pine(-2.65, 0, 5.8)}${pine(0, 0, 9)}${pine(2.6, 0, 5)}</g>`
  if (id === 'necklace') return `<g transform="translate(8 10) scale(.093)">${ridge()}</g>
    <path fill="currentColor" d="M8 11q.15 1.5 1.5 1.7Q8 13 8 14.4q-.2-1.4-1.5-1.7Q7.8 12.5 8 11"/> `
  return `<g transform="translate(130 67)">
    ${ridge()}
    <g text-anchor="middle" fill="currentColor">
      <text y="35" font-family="Georgia, serif" font-size="26" font-weight="bold" letter-spacing="1.6">THE MILLERS</text>
      <text y="56" font-family="Georgia, serif" font-size="10" font-weight="bold" letter-spacing="2.4">EST. 2026</text>
    </g>
    <path fill="currentColor" d="M-87 52l36-1 4-2 5 3-5 3-4-2Zm174 0-36-1-4-2-5 3 5 3 4-2Z"/>
  </g>`
}

function board(id, art, walnut) {
  const colors = walnut ? ['#875637','#b47c51','#895535','#6a412a'] : ['#d99b58','#f1c888','#dfaa66','#b6793d']
  return `<defs>
    <linearGradient id="wood${id}" x2=".35" y2="1">
      ${colors.map((c,i) => `<stop offset="${i / 3}" stop-color="${c}"/>`).join('')}
    </linearGradient>
    <filter id="grain${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".012 .32" numOctaves="4" seed="9"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncR type="linear" slope="1.8" intercept="-.4"/><feFuncG type="linear" slope="1.8" intercept="-.4"/><feFuncB type="linear" slope="1.8" intercept="-.4"/><feFuncA type="linear" slope="1.6"/></feComponentTransfer>
    </filter>
    <clipPath id="edge${id}"><rect width="300" height="200" rx="13"/></clipPath>
  </defs>
  <g transform="translate(30 16)">
    <rect y="6" width="300" height="200" rx="13" fill="${walnut ? '#492d1a' : '#975c30'}"/>
    <g clip-path="url(#edge${id})">
      <rect width="300" height="200" fill="url(#wood${id})"/>
      ${[0, .08, .04, .13, .02, .08, .01, .11].map((opacity, i) => `<rect y="${i * 25}" width="300" height="25" fill="#6a3515" opacity="${opacity}"/>`).join('')}
      <rect class="wood-grain" width="300" height="200" filter="url(#grain${id})" opacity=".36"/>
      <g fill="none">
        <rect x="1" y="1" width="298" height="198" rx="12" stroke="#fff5bc" stroke-opacity=".35" stroke-width="2"/>
        <rect x="11" y="12" width="278" height="178" rx="8" stroke="#ffeabd" stroke-opacity=".42" stroke-width="3"/>
        <rect x="11" y="11" width="278" height="178" rx="8" stroke="#5c2a08" stroke-opacity=".49" stroke-width="3"/>
        <rect x="11" y="10" width="278" height="178" rx="8" stroke="#421700" stroke-opacity=".35"/>
      </g>
    </g>
    <g transform="translate(20 20)" color="${walnut ? '#331803' : '#542b12'}">${art}</g>
  </g>`
}

function metal(id, art, pair, brass) {
  const colors = brass
    ? ['#a27020','#fbe3a1','#dbad51','#f6d48c','#a56d19','#ffeaad']
    : ['#878688','#fbf8ef','#b9bec0','#eeede9','#9b9c9f','#f5f2ea']
  const silver = `url(#metal${id})`
  const radius = pair ? 9 : 14
  function disc(x) {
    return `<g transform="translate(${x} ${pair ? 152 : 138}) scale(${pair ? 7.1 : 6.1})">
      <circle r="${radius}" cy=".36" fill="${colors[0]}"/>
      <circle r="${radius}" fill="${silver}" stroke="${colors[1]}" stroke-width=".17"/>
      <circle r="${radius - .48}" fill="none" stroke="${colors[0]}" stroke-width=".1"/>
      <circle cy="${1.5-radius}" r=".72" fill="#24261f" stroke="${colors[0]}" stroke-width=".22"/>
      <ellipse cy="${-radius}" rx=".85" ry="1.7" stroke="${silver}" fill="none" stroke-width=".57"/>
      <g transform="translate(${pair ? '-5 -5' : '-8 -8'})" color="${brass ? '#52320b' : '#2f302d'}">${art}</g>
    </g>`
  }
  const hook = x => `<g transform="translate(${x} 0)" stroke="${silver}" stroke-width="3.5" fill="none">
    <path d="M15 64q-2-46-21-45c-25 2-8 29 2 37q9 11 3 19" stroke-linecap="round"/>
    <circle cy="65" r="4" fill="${silver}"/><circle cy="75" r="5"/>
  </g>`
  const chain = Array.from({ length: 19 }, (_, i) =>
    `<ellipse cx="${i * 6}" rx="5" ry="${i % 2 ? 1.4 : 2.8}" fill="none" stroke="${silver}" stroke-width="2"/>`).join('')
  return `<defs><linearGradient id="metal${id}" x2=".9" y2=".6">
    ${colors.map((c, i) => `<stop offset="${i / 5}" stop-color="${c}"/>`).join('')}
  </linearGradient></defs>
  ${pair ? [100, 260].map(x => disc(x) + hook(x)).join('') :
    `<g transform="translate(180 44) rotate(-32)">${chain}</g><g transform="translate(180 44) rotate(212)">${chain}</g>` + disc(180)}`
}

let instance = 0
export function mockup(design) {
  const id = ++instance
  const { product, material, artwork } = design
  const { width, height, name } = products[product]
  const art = artwork
    ? engraving(design, true)
    : sample(product)
  const guided = art + `<rect class="guide" width="${width}" height="${height}" fill="none" stroke="#fff" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" stroke-width="2"/>`
  return `<svg class="mockup" role="img" aria-label="${name} in ${material}, ${artwork ? 'your' : 'sample'} engraving" viewBox="0 0 360 236">
    ${product === 'cutting_board' ? board(id, guided, material === 'walnut') : metal(id, guided, product === 'earrings', material === 'brass')}
  </svg>`
}
