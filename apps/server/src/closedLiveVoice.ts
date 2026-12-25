// Kênh thoại trực tiếp với AI (Gemini Live) đang KHOÁ — changelog 0785.
//
// Âm thanh đi thẳng tới nhà cung cấp nên máy chủ không có chữ để nhận biết khủng hoảng, và chưa
// màn nào dùng kênh này. Mã xử lý cùng test của nó giữ nguyên (packages/core-ai/wsGeminiLiveHandler.ts,
// api/platform/gemini-live.ts); chỉ không nối vào máy chủ.
//
// Chỉ mở lại khi đủ: (1) lớp an toàn cho lời nói, (2) màn hình dùng nó, (3) đã chạy thử với khoá thật.
// Khi mở: thay lời gọi hàm này trong server.ts bằng attachGeminiLiveWebSocketServer và gắn lại route REST.
import type { Server } from 'node:http'
import { WS_GEMINI_LIVE_PATH } from '@dhcb/core-ai/wsGeminiLiveHandler'

/** Trả 404 và đóng ngay; không có bước này thì kết nối nâng cấp bị treo vì không ai nhận. */
export function rejectLiveVoiceUpgrades(server: Server): void {
  server.on('upgrade', (req, socket) => {
    if (req.url?.split('?')[0] !== WS_GEMINI_LIVE_PATH) return
    socket.on('error', () => socket.destroy())
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
}
