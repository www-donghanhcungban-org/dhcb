import { createLogger } from '@dhcb/core-db/logger'
import { withConcurrencyLimit } from '@dhcb/core-db/concurrencyLimiter'

const log = createLogger('stt-perf')
const bounds = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2000, 3000, 5000, 10000, 20000, 45000]

// Histogram cố định, không giữ mẫu của từng người. P95 là cận trên của nhóm.
function latency() {
  const bins = Array<number>(bounds.length + 1).fill(0)
  let count = 0
  let sum = 0
  let max = 0
  return {
    add(ms: number) {
      const i = bounds.findIndex((limit) => ms <= limit)
      const bucket = i < 0 ? bounds.length : i
      bins[bucket] = bins[bucket]! + 1
      count++
      sum += ms
      max = Math.max(max, ms)
    },
    summary() {
      if (!count) return null
      let rank = Math.ceil(count * 0.95)
      const i = bins.findIndex((n) => (rank -= n) <= 0)
      return {
        count,
        avgMs: Math.round(sum / count),
        p95UpperMs: bounds[i] ?? Math.ceil(max),
        maxMs: Math.ceil(max),
      }
    },
  }
}

let active = 0
let running = 0
let waiting = 0
function windowStats() {
  return {
    started: performance.now(),
    cpu: process.cpuUsage(),
    peakActive: active,
    peakRunning: running,
    ok: 0,
    rejected: 0,
    app429: 0,
    errors: 0,
    provider429: 0,
    total: latency(),
    queue: latency(),
    provider: latency(),
  }
}
let stats: ReturnType<typeof windowStats> | undefined

function openWindow() {
  stats = windowStats()
  setTimeout(flush, 60_000).unref?.()
}

function flush() {
  if (!stats) return
  const { started, cpu, total, queue, provider, ...counts } = stats
  stats = undefined
  if (active) openWindow()
  try {
    const elapsedMs = Math.max(1, Math.round(performance.now() - started))
    const usage = process.cpuUsage(cpu)
    log.info(
      JSON.stringify({
        v: 1,
        at: new Date().toISOString(),
        pid: process.pid,
        elapsedMs,
        ...counts,
        active,
        running,
        waiting,
        rssMiB: Math.round(process.memoryUsage.rss() / 1048576),
        cpuPct: Math.round((usage.user + usage.system) / (elapsedMs * 10)),
        total: total.summary(),
        queue: queue.summary(),
        provider: provider.summary(),
      }),
    )
  } catch {
    // Lỗi xuất log không được làm sập tiến trình hoặc lộ dữ liệu lỗi.
  }
}

export async function observeStt(run: () => Promise<Response>): Promise<Response> {
  const enabled = process.env.STT_PERF_LOG ?? (process.env.NODE_ENV === 'production' ? '1' : '0')
  if (enabled !== '1') return run()
  if (!stats) openWindow()
  active++
  const start = performance.now()
  if (stats) stats.peakActive = Math.max(stats.peakActive, active)
  let status = 500
  try {
    const response = await run()
    status = response.status
    return response
  } finally {
    active--
    if (stats) {
      stats.total.add(performance.now() - start)
      if (status === 429) stats.app429++
      else if (status >= 500) stats.errors++
      else if (status >= 400) stats.rejected++
      else stats.ok++
    }
  }
}

export function recordSttThrottle() {
  if (stats) stats.provider429++
}

export function runSttProvider(run: () => Promise<string>) {
  if (!stats) return withConcurrencyLimit('stt', run)
  const queued = performance.now()
  waiting++
  return withConcurrencyLimit('stt', async () => {
    const start = performance.now()
    waiting--
    running++
    if (stats) {
      stats.queue.add(start - queued)
      stats.peakRunning = Math.max(stats.peakRunning, running)
    }
    try {
      return await run()
    } finally {
      running--
      stats?.provider.add(performance.now() - start)
    }
  })
}
