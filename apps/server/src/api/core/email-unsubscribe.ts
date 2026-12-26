// Huỷ nhận thư nhắc học từ liên kết trong thư. GET chỉ hỏi lại (trình quét thư tự mở liên kết),
// POST mới huỷ — cũng là đích của List-Unsubscribe một chạm. Mã ngẫu nhiên là quyền duy nhất cần.
import { z } from 'zod'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { checkRateLimit } from '@dhcb/core-auth/security'
import { getClientIp } from '@dhcb/core-http/http'

const TokenSchema = z.string().uuid()

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#111;background:#fff"><h1 style="font-size:1.4rem">${title}</h1>${body}</body></html>`
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}

export default async function handler(req: Request): Promise<Response> {
  if (!(await checkRateLimit(getClientIp(req), 30, 'unsubscribe'))) {
    return page('Bạn thao tác quá nhanh', '<p>Thử lại sau một phút.</p>', 429)
  }
  const token = TokenSchema.safeParse(new URL(req.url).searchParams.get('token'))
  if (!token.success)
    return page('Liên kết không hợp lệ', '<p>Hãy mở lại từ thư mới nhất.</p>', 400)

  if (req.method === 'GET') {
    return page(
      'Huỷ nhận thư nhắc học?',
      `<form method="post" action="?token=${token.data}"><button type="submit" style="min-height:44px;padding:0 1.25rem;font-size:1rem">Huỷ nhận thư</button></form>`,
    )
  }
  if (req.method !== 'POST') return page('Không hỗ trợ', '', 405)

  await getPgPool().query(
    `update public.email_reminders set unsubscribed_at = coalesce(unsubscribed_at, now())
     where unsubscribe_token = $1`,
    [token.data],
  )
  // Trả lời giống nhau dù mã có tồn tại hay không.
  return page('Đã huỷ', '<p>Bạn sẽ không nhận thư nhắc học nữa.</p>')
}
