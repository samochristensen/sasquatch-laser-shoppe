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
const contact = z.strictObject({
  id: z.uuid(),
  name: quote.shape.name,
  email: quote.shape.email,
  topic: z.enum(['gift', 'copy', 'memorial', 'director', 'event']),
  piece: z.string().trim().max(100).regex(/^[^\p{C}]*$/u).default(''),
  details: z.string().trim().min(1).max(600),
})
const messageReview = z.strictObject({ id: z.uuid(), reviewed: z.boolean() })
const pageOffset = z.coerce.number().int().nonnegative()
const feedback = z.strictObject({
  requestId: z.uuid(),
  message: z.string().trim().min(1).max(750),
})

async function sendFeedback({ requestId, message }, feedbackEmail, resendKey) {
  if (!z.email().safeParse(feedbackEmail).success || !resendKey) {
    throw new ShopError('Website request delivery is not configured.', 503)
  }
  const unavailable = new ShopError('Could not confirm the email was sent. Please try again.', 502)
  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + resendKey,
        'Content-Type': 'application/json',
        'User-Agent': 'sasquatch-laser-shoppe/1.0',
        'Idempotency-Key': 'shop-feedback/' + requestId,
      },
      body: JSON.stringify({
        from: 'Sasquatch Laser Shoppe <sasquatch@christensen-solutions.com>',
        to: [feedbackEmail],
        reply_to: 'sasquatchlaser@gmail.com',
        subject: 'Sasquatch Laser Shoppe feature or change request',
        text: message,
      }),
    })
  } catch { throw unavailable }
  if (response.status === 429) throw new ShopError('Too many email requests. Please try again later.', 429)
  if (!response.ok || !(await response.json().catch(() => null))?.id) throw unavailable
  return { sent: true }
}

// These settings come from the host, never the sign-in form or token payload.
export function inboxAuth(env) {
  const { SHOP_AUTH_REF: ref, SHOP_AUTH_PUBLISHABLE_KEY: key, SHOP_OWNER_ID: owner } = env
  if (!ref && !key && !owner) return null
  if (!/^[a-z0-9]{20}$/.test(ref) || !key?.startsWith('sb_publishable_') || !z.uuid().safeParse(owner).success) {
    return { invalid: true }
  }
  return { url: 'https://' + ref + '.supabase.co', key, owner }
}

function publicLogin(auth, adminKey) {
  if (auth?.invalid) throw new ShopError('Shop sign-in is not configured.', 503)
  if (auth) return { provider: 'supabase', url: auth.url, key: auth.key }
  if (adminKey?.length >= 24) return { provider: 'local' }
  throw new ShopError('The shop inbox is not configured.', 503)
}

async function verifyAdmin(token, auth, adminKey) {
  const login = publicLogin(auth, adminKey)
  if (login.provider === 'supabase') {
    if (!token || token.length > 8192 || token.split('.').length !== 3) {
      throw new ShopError('Sign in to open the shop inbox.', 401)
    }
    // Ask the configured Auth server to authenticate this session on every
    // read and write. Never authorize based on an email or editable metadata.
    const unavailable = new ShopError('Sign-in is temporarily unavailable. Try again shortly.', 503)
    let response
    try {
      response = await fetch(auth.url + '/auth/v1/user', {
        headers: { apikey: auth.key, Authorization: 'Bearer ' + token },
        redirect: 'error', signal: AbortSignal.timeout(8000),
      })
    } catch { throw unavailable }
    if ([401, 403].includes(response.status)) throw new ShopError('Your session expired. Sign in again.', 401)
    if (!response.ok) throw unavailable
    const user = await response.json().catch(() => null)
    // This Auth-only role has no corresponding Postgres role or project data grants.
    if (user?.id !== auth.owner || user.role !== 'sasquatch_inbox' ||
        !user.email_confirmed_at || user.is_anonymous) {
      throw new ShopError('This account does not have access to the shop inbox.', 403)
    }
    return
  }
  const encoder = new TextEncoder()
  const provided = encoder.encode(token)
  const expected = encoder.encode(adminKey)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw new ShopError('Check your shop key and try again.', 401)
  }
}

export async function api(store, { method, path, offset, authorization, body, auth, adminKey, feedbackEmail, resendKey, mcp }) {
  const token = authorization?.match(/^Bearer (\S+)$/)?.[1] ?? ''
  function linkKey() {
    if (!z.uuid().safeParse(token).success) throw new ShopError('Check the private link from your agent.', 401)
    return token
  }
  if (['/requests', '/messages', '/feedback'].includes(path)) await verifyAdmin(token, auth, adminKey)
  switch (method + ' ' + path) {
    case 'GET /inbox-auth': return publicLogin(auth, adminKey)
    case 'GET /studio': return { mcp }
    case 'GET /proof': return store.proof(linkKey())
    case 'GET /cart': return store.cart(linkKey())
    case 'PATCH /cart': return store.update(linkKey(), edit.parse(body))
    case 'POST /quote': return store.request(linkKey(), quote.parse(body))
    case 'POST /contact': {
      await store.addMessage(contact.parse(body))
      return { sent: true }
    }
    case 'GET /messages': {
      const rows = await store.messages(pageOffset.parse(offset || 0))
      return { messages: rows.slice(0, 10), hasMore: rows.length > 10 }
    }
    case 'PATCH /messages': {
      const { id, reviewed } = messageReview.parse(body)
      await store.reviewMessage(id, reviewed)
      return { reviewed }
    }
    case 'POST /feedback': return sendFeedback(feedback.parse(body), feedbackEmail, resendKey)
    case 'GET /requests': return store.requests(pageOffset.parse(offset || 0))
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
