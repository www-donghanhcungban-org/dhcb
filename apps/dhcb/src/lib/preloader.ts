// ──────────────────────────────────────────────────────────────────────────
// PRELOADER trang HỌC — nạp TOÀN BỘ từ điển (~560KB, cho lộ trình) + preload audio
// nhóm từ "hôm nay". CHỈ trang cấp CEFR (/learning-path/a1…b2 — nơi có tab "Hôm nay")
// import file này → curriculum + dữ liệu FOUNDATION (~100KB) KHÔNG lọt vào bundle
// khởi động (chỉ nằm trong chunk của trang đó).
// Việc nạp trước chunk Bài học/Cụm từ (nhẹ) tách sang preloadBrowse.ts.
//
// Audio lưu IndexedDB (bền qua lần đóng/mở tab) nên lần sau khỏi tải lại.
// ──────────────────────────────────────────────────────────────────────────

import type { DictEntry } from '../types'
import { loadCurriculum, getTodayBatchFrom, getDailySpeed, getSkippedToday } from './curriculum'
import { getLearnedWords } from './vocab'
import { getStoredToken, getAuthHeader } from '@core/authHeader'
import { getVoicePref } from './tts'
import { audioCacheKey, getAudioBuffer, setAudioBuffer } from './audioCache'
import { preloadFlags } from './preloadState'

// ── Tải + giải mã 1 audio rồi lưu vào IndexedDB ──────────────────────────────
// Nếu đã có trong IndexedDB thì bỏ qua (không tải lại).
async function prefetchAudio(
  text: string,
  lang: string,
  voice: string,
  active: () => boolean,
): Promise<'stop' | void> {
  if (!text.trim()) return
  const key = audioCacheKey(text, lang, voice)

  try {
    if (await getAudioBuffer(key)) return
    if (!active()) return 'stop'
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ text, lang, voice }),
    })
    if (!res.ok || !active()) return 'stop'

    const { audio_url, key_b64, iv_b64 } = (await res.json()) as {
      audio_url: string
      key_b64: string
      iv_b64: string
    }

    // Tải file audio mã hoá
    if (!active()) return 'stop'
    const cipherRes = await fetch(audio_url)
    if (!cipherRes.ok) return
    const cipherBuffer = await cipherRes.arrayBuffer()

    // Giải mã AES-256-GCM
    const toBytes = (b64: string) => {
      const bin = atob(b64)
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
      return out
    }
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      toBytes(key_b64) as BufferSource,
      'AES-GCM',
      false,
      ['decrypt'],
    )
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBytes(iv_b64) as BufferSource },
      cryptoKey,
      cipherBuffer,
    )

    // Lưu ArrayBuffer (đã giải mã) vào IndexedDB
    if (active()) await setAudioBuffer(key, plain)
  } catch {
    return 'stop'
  }
}

// Ngủ để nhường main thread
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

// ── Trang Học: từ điển đầy đủ + audio của nhóm từ hôm nay ──────────────────────────
// GỌI KHI VÀO /learn (idle), KHÔNG gọi lúc đăng nhập.
export async function preloadLearnData(
  userId: string,
  pool: DictEntry[] = [],
  sessionCap?: number,
  token = getStoredToken(),
): Promise<void> {
  if (preloadFlags.learn) return
  preloadFlags.learn = true

  // Tải toàn bộ từ điển (data, không audio) — cần cho lộ trình học. Nạp trước chỉ là "cố gắng":
  // lỗi thì để màn đang hiện tự báo lỗi + Thử lại (useAsyncLoad), ở đây chỉ mở khoá để lần sau
  // nạp lại. [changelog 0525] Bản cũ để lỗi lọt ra thành unhandled rejection (caller gọi `void`)
  // và giữ cờ `learn = true` — mạng chập một lần là cả phiên không nạp trước nữa.
  try {
    await loadCurriculum()
  } catch {
    preloadFlags.learn = false
    return
  }

  // Chỉ nạp trước audio khi giao diện đã xác nhận phiên cookie.
  const active = () => !!token && getStoredToken() === token
  if (!active()) {
    preloadFlags.learn = false
    return
  }

  // Cùng danh sách, tốc độ và từ đã bỏ qua với TodayLesson.
  const learned = getLearnedWords(userId)
  const todayWords = getTodayBatchFrom(
    pool,
    learned,
    sessionCap ?? getDailySpeed(userId),
    getSkippedToday(userId),
  )
  const voice = getVoicePref()
  for (const entry of todayWords) {
    if (!active()) return
    const pair = await Promise.all([
      prefetchAudio(entry.word, 'en-US', voice, active),
      prefetchAudio(entry.ex_en || '', 'en-US', voice, active),
    ])
    if (pair.includes('stop') || !active()) return
    await sleep(80)
  }
}
