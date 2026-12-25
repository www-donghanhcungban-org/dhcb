// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WS_GEMINI_LIVE_PATH } from '@dhcb/core-ai/wsGeminiLiveHandler'
import { rejectLiveVoiceUpgrades } from './closedLiveVoice'

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')

let server: Server
let other: WebSocketServer
let base: string

beforeEach(async () => {
  server = createServer()
  rejectLiveVoiceUpgrades(server)
  other = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => {
    if (req.url === '/ws/chat') other.handleUpgrade(req, socket, head, () => {})
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  for (const client of other.clients) client.terminate()
  other.close()
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
})

function connect(path: string): Promise<number | 'open'> {
  const ws = new WebSocket(base + path)
  return new Promise((resolve, reject) => {
    ws.once('unexpected-response', (_req, res) => {
      resolve(res.statusCode ?? 0)
      res.destroy()
    })
    ws.once('open', () => {
      resolve('open')
      ws.terminate()
    })
    ws.once('error', reject)
  })
}

describe('kênh thoại trực tiếp đang khoá', () => {
  it.each(['', '?a=1'])('trả 404 ngay cho đường WebSocket%s', async (query) => {
    expect(await connect(WS_GEMINI_LIVE_PATH + query)).toBe(404)
  })

  it('không chạm đường WebSocket khác', async () => {
    expect(await connect('/ws/chat')).toBe('open')
  })

  it('máy chủ nối bản khoá, không nối kênh thật', () => {
    const source = read('./server.ts')
    expect(source).toContain('rejectLiveVoiceUpgrades(server)')
    expect(source).not.toContain('attachGeminiLiveWebSocketServer')
  })

  it('không route nào trỏ tới handler REST', () => {
    const source = read('./routes.ts')
    expect(source).not.toMatch(/from '[^']*gemini-live/)
    expect(source).not.toContain("'/api/gemini-live")
  })
})
