// @vitest-environment node
// Canh THỨ TỰ middleware thật trong server.ts (AUD-TEST-003). server.ts gọi app.listen() ngay lúc
// import nên không nạp được trong test; agentDiscovery.test.ts thì dựng app riêng nên không bắt
// được việc ai đó chuyển registerAgentDiscovery xuống sau 404 `.well-known` hoặc SPA fallback —
// khi đó thẻ MCP, API catalog và agent-skills đều trả 404/HTML mà test cũ vẫn xanh.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = readFileSync(fileURLToPath(new URL('./server.ts', import.meta.url)), 'utf8')

function indexOfOnce(needle: string): number {
  const first = source.indexOf(needle)
  expect(first, `thiếu "${needle}" trong server.ts`).toBeGreaterThanOrEqual(0)
  expect(source.indexOf(needle, first + 1), `"${needle}" xuất hiện nhiều hơn một lần`).toBe(-1)
  return first
}

describe('thứ tự middleware trong server.ts', () => {
  const discovery = indexOfOnce('registerAgentDiscovery(app, {')
  const apiRoutes = indexOfOnce('registerApiRoutes(app)')
  const apiNotFound = indexOfOnce("app.all('/api/*splat'")
  const wellKnown404 = indexOfOnce("app.all('/.well-known/*splat'")
  const spaFallback = indexOfOnce("app.get('/{*splat}'")
  const staticFiles = indexOfOnce('else serveAppStatic(req, res, next)')

  it('route API thật (gồm /api/mcp) đăng ký TRƯỚC 404 chung của /api/*', () => {
    expect(apiRoutes).toBeLessThan(apiNotFound)
  })

  it('khám phá cho tác tử đăng ký TRƯỚC 404 `.well-known` và SPA fallback', () => {
    expect(discovery).toBeLessThan(wellKnown404)
    expect(discovery).toBeLessThan(spaFallback)
  })

  // AUD-TEST-004: `GET /` + `Accept: text/markdown` phải tới discovery; nếu static đứng trước thì
  // nhận index.html và trang chủ mất header `Link` (server.ts: "PHẢI đứng TRƯỚC static").
  it('khám phá cho tác tử đăng ký TRƯỚC middleware file tĩnh', () => {
    expect(discovery).toBeLessThan(staticFiles)
  })

  it('404 `.well-known` đứng TRƯỚC SPA fallback (không trả HTML cho đường dẫn lạ)', () => {
    expect(wellKnown404).toBeLessThan(spaFallback)
  })
})
