import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { quantity } from './design.js'

export class ShopError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const revision = z.int().nonnegative()
const edit = z.strictObject({ revision, proof: z.uuid(), quantity: quantity.or(z.literal(0)) })
const quote = z.strictObject({
  revision,
  name: z.string().trim().min(1).max(100).regex(/^[^\p{C}]+$/u),
  email: z.string().trim().max(254).pipe(z.email()),
  notes: z.string().trim().max(1000),
})
const review = z.strictObject({ reference: z.string().regex(/^SL-[A-F0-9]{8}$/), reviewed: z.boolean() })

function verifyAdmin(token, adminKey) {
  if (!adminKey || adminKey.length < 24) throw new ShopError('The shop inbox is not configured.', 503)
  const encoder = new TextEncoder()
  const provided = encoder.encode(token)
  const expected = encoder.encode(adminKey)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw new ShopError('Check your shop key and try again.', 401)
  }
}

export async function api(store, { method, path, offset, authorization, body, adminKey, mcp }) {
  const token = authorization?.match(/^Bearer (\S+)$/)?.[1] ?? ''
  function linkKey() {
    if (!z.uuid().safeParse(token).success) throw new ShopError('Check the private link from your agent.', 401)
    return token
  }
  if (path === '/requests') verifyAdmin(token, adminKey)
  switch (method + ' ' + path) {
    case 'GET /studio': return { mcp }
    case 'GET /proof': return store.proof(linkKey())
    case 'GET /cart': return store.cart(linkKey())
    case 'PATCH /cart': return store.update(linkKey(), edit.parse(body))
    case 'POST /quote': return store.request(linkKey(), quote.parse(body))
    case 'GET /requests': return store.requests(z.coerce.number().int().nonnegative().parse(offset || 0))
    case 'PATCH /requests': {
      const { reference, reviewed } = review.parse(body)
      await store.review(reference, reviewed)
      return { reviewed }
    }
    default: throw new ShopError('Unknown shop endpoint.', 404)
  }
}

export function apiError(error) {
  if (error instanceof ShopError) return error
  if (error instanceof z.ZodError) {
    const issue = error.issues[0]
    return new ShopError(`Check ${issue.path.join('.') || 'your details'}. ${issue.message}`)
  }
  if (error.status === 413) return new ShopError('Keep the design under 64 KB.', 413)
  if (error.status === 400) return new ShopError('Invalid request.')
  console.error('Shop request failed:', error.code || error.name)
  return new ShopError('The shop is temporarily unavailable. Try again later.', 500)
}
