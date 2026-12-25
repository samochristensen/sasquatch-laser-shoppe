// Provisional shop limits. All dimensions, including artwork coordinates, are mm.
export const products = {
  cutting_board: {
    name: 'Cutting board', unit: 'board', laser: 'CO2', materials: ['maple', 'walnut'],
    blank: '300 × 200 mm', width: 260, height: 160, minStroke: 0.4, minText: 5,
    reference: 'originals/board.png', caption: 'Original shop photo · Recipe board',
  },
  earrings: {
    name: 'Earrings', unit: 'pair', laser: 'fiber', materials: ['stainless steel', 'brass'],
    blank: '18 mm round', width: 10, height: 10, minStroke: 0.15, minText: 1.8,
    reference: 'pendants.webp', caption: 'Illustrated metal engraving reference · Team pendants',
  },
  necklace: {
    name: 'Necklace', unit: 'necklace', laser: 'fiber', materials: ['stainless steel', 'brass'],
    blank: '28 mm round', width: 16, height: 16, minStroke: 0.15, minText: 2,
    reference: 'pendants.webp', caption: 'Illustrated design example · Team pendants',
  },
}

export const laserName = product => product.laser === 'CO2' ? 'CO₂' : 'Fiber'
export const area = product => `${product.width} × ${product.height} mm`
export const capitalize = text => text[0].toUpperCase() + text.slice(1)

// Serialize only validated primitives. Agent-supplied markup is never executed.
const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function engraving({ product, artwork }, inline = false) {
  const { width, height } = products[product]
  const unit = inline ? '' : 'mm'
  const marks = artwork.map(mark => {
    if (mark.type === 'text') {
      return `<text x="${mark.x}" y="${mark.y}" text-anchor="middle" dominant-baseline="central" font-family="Georgia, serif" font-weight="bold" font-size="${mark.size}" textLength="${mark.width}" lengthAdjust="spacingAndGlyphs" fill="currentColor">${escapeText(mark.text)}</text>`
    }
    const stroke = `fill="none" stroke="currentColor" stroke-width="${mark.stroke}"`
    if (mark.type === 'circle') return `<circle cx="${mark.x}" cy="${mark.y}" r="${mark.radius}" ${stroke}/>`
    return `<polyline points="${mark.points.join(' ')}" ${stroke} stroke-linecap="round" stroke-linejoin="round"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}${unit}" height="${height}${unit}" viewBox="0 0 ${width} ${height}">${marks.join('')}</svg>`
}
