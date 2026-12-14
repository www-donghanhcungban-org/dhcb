import { readOffers } from '../../offers/store.js'
export default async function handler(req: Request) {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  try {
    return Response.json(await readOffers(), { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 503 })
  }
}
