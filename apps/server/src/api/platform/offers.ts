import { readReport } from '../../offers/store.js'
export default async function handler(req: Request) {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  try {
    const { rows, status } = await readReport()
    return Response.json(rows, {
      headers: { 'Cache-Control': 'no-store', 'X-Offers-Scan': status },
    })
  } catch {
    return new Response(null, { status: 503 })
  }
}
