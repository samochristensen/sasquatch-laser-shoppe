import { z } from 'zod'
import { products, area } from '../src/design.js'

export const productId = z.enum(Object.keys(products))
export const quantity = z.int().min(1).max(25)
// Keep Unicode property escapes in server validation. Some MCP clients compile
// advertised JSON Schema patterns with a regex engine that rejects \p{C}.
const label = z.string().trim().min(1).max(64)
  .refine(value => /^[^\p{C}]+$/u.test(value), 'Use a single line of printable text')
  .describe('A single line of printable text.')
const coordinate = z.number().min(0).max(300)
const length = coordinate.positive()
const center = { x: coordinate, y: coordinate }
// The literal types keep the shapes exclusive while publishing a portable anyOf.
const mark = z.union([
  z.strictObject({ type: z.literal('text'), ...center, text: label, width: length, size: length }),
  z.strictObject({ type: z.literal('circle'), ...center, radius: length, stroke: length }),
  z.strictObject({ type: z.literal('line'), points: z.array(z.array(coordinate).length(2)).min(2).max(100), stroke: length }),
])

export const designSchema = z.strictObject({
  product: productId,
  material: z.enum([...new Set(Object.values(products).flatMap(p => p.materials))]),
  title: label,
  quantity,
  artwork: z.array(mark).min(1).max(80).describe('Your original engraving in mm. See get_constraints for placement and examples.'),
})

export function designIssue({ product, material, artwork }) {
  const spec = products[product]
  if (!spec.materials.includes(material)) return `Choose ${spec.materials.join(' or ')} for ${spec.name}.`
  const inside = (x, y, dx, dy = dx) =>
    x >= dx && y >= dy && x + dx <= spec.width && y + dy <= spec.height
  for (const [i, mark] of artwork.entries()) {
    const { type, x, y, stroke, points } = mark
    const prefix = `Mark ${i + 1} (${type}): `
    if (type === 'text') {
      if (mark.size < spec.minText) return prefix + `Use a font size of at least ${spec.minText} mm.`
      if (mark.width < [...mark.text].length * mark.size * 0.3) return prefix + 'Allow at least 0.3 × font size per character.'
      if (inside(x, y, mark.width / 2, mark.size / 2)) continue
    } else {
      if (stroke < spec.minStroke) return prefix + `Minimum stroke is ${spec.minStroke} mm.`
      if (type === 'circle' && inside(x, y, mark.radius + stroke / 2)) continue
      if (type === 'line') {
        if (points.every(([a, b]) => a === points[0][0] && b === points[0][1])) return prefix + 'Use at least two distinct points.'
        if (points.every(([a, b]) => inside(a, b, stroke / 2))) continue
      }
    }
    return prefix + `Keep the entire mark, including strokes, within ${area(spec)}.`
  }
}

export function constraints(origin, product) {
  return {
    provisional: true,
    instructions: 'Design the artwork yourself. These are provisional engraving limits on existing blanks, no cuts. Tyler checks feasibility and price. No payment here.',
    units: 'mm',
    placement: 'The engraving area is centered on the front. Origin at its top left, +x right, +y down. Keep whole marks in bounds. Earrings repeat the same design on both pieces.',
    quantities: '1–25 per design, in pairs for earrings.',
    marks: '1–80 marks, 64 KB total request limit. Text x,y is center, size is font size, width is total rendered length (at least 0.3 × size per character). Circle x,y is center. Lines join 2–100 [x,y] points. Repeat the first point at the end to close a line. Include half the stroke on every side.',
    outlines: 'Lines and circles draw outlines only. Use a single clean outline for small shapes. Avoid stacking strokes to simulate a solid fill because it can leave tiny gaps.',
    examples: [
      { type: 'text', x: 5, y: 5, text: 'A', width: 3, size: 5 },
      { type: 'circle', x: 5, y: 5, radius: 4, stroke: 0.4 },
      { type: 'line', points: [[1, 1], [5, 2], [9, 1]], stroke: 0.4 },
    ],
    products: Object.entries(products).filter(([id]) => !product || product === id).map(([id, spec]) => ({
      id, ...spec, reference: origin + '/images/' + spec.reference,
    })),
    next: 'Call preview_design, show the preview link and details, then wait for the user to explicitly approve that exact version before submit_design.',
  }
}
