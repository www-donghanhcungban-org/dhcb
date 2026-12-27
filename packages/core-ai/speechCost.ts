// Ước tính chi phí giọng nói để cảnh báo ngân sách (AI_DAILY_BUDGET_USD) nhìn thấy cả TTS/STT.
// Đơn giá công bố tra 2026-12-26, chỉ dùng để cảnh báo — KHÔNG phải hoá đơn:
// Google TTS Chirp 3 HD $30, WaveNet $4 / 1 triệu ký tự; Gemini TTS tính theo token, quy xấp xỉ $30;
// Groq whisper-large-v3-turbo $0,04/giờ (tối thiểu 10 giây/lượt).
import { getPgPool } from '@dhcb/core-db/pgPool'
import { createLogger } from '@dhcb/core-db/logger'
import { vnDateStr } from '@dhcb/core-db/date'

const log = createLogger('speech-cost')

export type TtsTier = 'chirp3-hd' | 'wavenet' | 'gemini'

const TTS_USD_PER_MILLION_CHARS: Record<TtsTier, number> = {
  'chirp3-hd': 30,
  wavenet: 4,
  gemini: 30,
}
const STT_USD_PER_HOUR = 0.04
// Không đo được độ dài từ byte nén, lấy ước lượng cao cho một câu nói.
const STT_ASSUMED_SECONDS = 30

export function ttsCostUsd(tier: TtsTier, chars: number): number {
  return (chars * TTS_USD_PER_MILLION_CHARS[tier]) / 1_000_000
}

type SttProvider = 'groq' | 'openai'

export function sttCostUsd(provider: SttProvider, model: string): number {
  // cost_usd NOT NULL. Vẫn đếm lượt khi chưa biết giá, không cộng ước tính sai vào ngân sách.
  if (provider !== 'groq' || model !== 'whisper-large-v3-turbo') return 0
  return (STT_ASSUMED_SECONDS * STT_USD_PER_HOUR) / 3600
}

/** Cộng vào cùng bảng chi phí với AI hội thoại (token để 0). Nuốt lỗi: đo đạc không được làm hỏng lượt. */
export async function recordSpeechCost(
  provider: 'google' | SttProvider,
  mode: 'tts' | 'stt',
  model: string,
  costUsd: number,
): Promise<void> {
  try {
    await getPgPool().query(
      `insert into platform.ai_token_usage_daily
         (day, provider, model, mode, calls, prompt_tokens, completion_tokens,
          cache_read_tokens, cache_write_tokens, cost_usd, updated_at)
       values ($1, $2, $3, $4, 1, 0, 0, 0, 0, $5, now())
       on conflict (day, provider, model, mode) do update set
         calls      = platform.ai_token_usage_daily.calls + 1,
         cost_usd   = platform.ai_token_usage_daily.cost_usd + excluded.cost_usd,
         updated_at = now()`,
      [vnDateStr(), provider, model, mode, costUsd],
    )
  } catch (err) {
    log.warn(`không ghi được chi phí giọng nói (${provider}/${mode}): ${String(err)}`)
  }
}
