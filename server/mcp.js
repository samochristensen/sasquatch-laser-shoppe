import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { constraints, designIssue, designSchema, productId } from './design.js'
import { ShopError } from './api.js'

function result(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
}

function execute(action) {
  return async args => {
    try {
      return result(await action(args))
    } catch (error) {
      const text = error instanceof ShopError ? error.message : 'Shop temporarily unavailable. Try again later.'
      return { isError: true, content: [{ type: 'text', text }] }
    }
  }
}

// Let one SDK negotiate discovery and dispatch tools for both protocol generations.
export function shopHandler(store, origin) {
  return createMcpHandler(() => shopServer(store, origin), {
    legacy: 'stateless', maxRequestBodySize: 64 * 1024,
  })
}

function shopServer(store, origin) {
  const server = new McpServer({ name: 'sasquatch-laser-shoppe', title: 'Sasquatch Laser Shoppe', version: '1.1.0' }, {
    instructions: 'Start with get_constraints. You create the artwork. Show the customer their preview and ask for approval before adding it to their private cart. Never collect payment. The customer sends the quote request on the site.',
    maxToolInputElements: 30000,
  })
  const studio = origin + '/studio.html'
  server.registerTool('get_constraints', {
    title: 'Get laser and product limits',
    description: 'Get preliminary CO2 and fiber engraving limits, reference images and artwork instructions. Omit product for all three.',
    inputSchema: z.strictObject({ product: productId.optional() }),
    annotations: { readOnlyHint: true },
  }, execute(({ product }) => constraints(origin, product)))

  server.registerTool('preview_design', {
    title: 'Check and preview a design',
    description: 'Validate and save your original design as a private draft for 24 hours. Revisions require a fresh preview. Does not add to cart.',
    inputSchema: designSchema,
    annotations: { destructiveHint: false, openWorldHint: false },
  }, execute(async design => {
    const issue = designIssue(design)
    if (issue) throw new ShopError(issue)
    const { id, proof } = await store.preview(design)
    return {
      draftId: id, previewUrl: studio + '#proof=' + proof,
      title: design.title, product: design.product, material: design.material, quantity: design.quantity,
      next: 'Show this preview link and details. Wait for explicit approval of this exact draft before submit_design. A change requires another preview and approval.',
    }
  }))

  server.registerTool('submit_design', {
    title: 'Add approved design to cart',
    description: 'Only after the customer explicitly approves this preview, add it once to a private cart. Reuse cartKey for additional designs for the same customer. No order or charge.',
    inputSchema: z.strictObject({
      draftId: z.uuid(),
      confirmed: z.literal(true).describe('Set only after explicit customer approval of this draft.'),
      cartKey: z.uuid().optional().describe('Private key from an earlier submission. Omit for a new cart.'),
    }),
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, execute(async ({ draftId, cartKey }) => {
    const key = await store.submit(draftId, cartKey)
    return {
      cartKey: key, cartUrl: studio + '#cart=' + key,
      next: 'Give the customer this private cart link. They can review and request a quote there. Tyler handles payment separately.',
    }
  }))
  return server
}
