import { isProgram } from '@dhcb/core-contracts/offers'
import { readGuides, readReport } from '../../offers/store.js'
export default async function handler(req: Request) {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  try {
    const { rows, status } = await readReport()
    const wanted = new URL(req.url, 'http://localhost').searchParams.get('guide')
    if (wanted === null) {
      return Response.json(rows, {
        headers: { 'Cache-Control': 'no-store', 'X-Offers-Scan': status },
      })
    }
    // Hướng dẫn chỉ phát khi ưu đãi còn đang hiển thị: ưu đãi hết hạn/bị gỡ thì hướng dẫn cũng biến mất.
    if (!isProgram(wanted) || !rows.some((row) => row.id === wanted))
      return new Response(null, { status: 404 })
    const guide = (await readGuides()).find((row) => row.id === wanted)
    if (!guide) return new Response(null, { status: 404 })
    return Response.json(guide, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 503 })
  }
}
