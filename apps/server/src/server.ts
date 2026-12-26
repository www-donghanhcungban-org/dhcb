// server.ts — Express server chạy trên VPS (thay thế Vercel Edge Runtime)
// Bọc lại các handler trong api/*.ts mà không cần sửa logic bên trong.
//
// Cách chạy:
//   Development : npm run dev  (Vite dev server, không dùng file này)
//   Production  : npm start    (file này, chạy qua PM2)

import express from 'express'
import compression from 'compression'
import path from 'node:path'
import * as dotenv from 'dotenv'

// Nạp biến môi trường từ .env — phải chạy trước khi import các handler
// vì handler đọc process.env ngay lúc module load.
// quiet: dotenv 18 mặc định in một dòng "injected env ..." mỗi lần nạp; trên production
// dòng đó chỉ làm bẩn log PM2 nên tắt ở server (script vận hành vẫn để in cho dễ soát).
dotenv.config({ quiet: true })

import { initSentryServer, captureServerException, flushServerSentry } from './api/_lib/sentry.js'
import { installProcessSafetyNet } from './processSafetyNet.js'
import { registerApiRoutes, applyCommonSecurityHeaders } from './routes.js'
import { parseHubHostnames, resolveDistDir } from './staticApps.js'
import { registerAgentDiscovery } from './agentDiscovery.js'
import { createPageRenderer } from './seoPages.js'
import {
  createRunnerHostMiddleware,
  parseRunnerHostnames,
  runnerOriginsFromEnv,
} from './runnerHost.js'
import {
  buildStrictCsp,
  inlineScriptHashesOfBuild,
  parseCspMode,
  reportingEndpointsHeader,
  sentryCspReportUri,
} from './strictCsp.js'
import {
  allowedOrigins,
  warnIfClusterWithoutRedis,
  reportRedisStatusAtStartup,
  warmUpRedis,
} from '@dhcb/core-auth/security'

// Bật Sentry (error tracking) — no-op nếu chưa cấu hình SENTRY_DSN (xem api/_lib/sentry.ts).
initSentryServer()

// Lưới an toàn cuối cho promise trôi nổi / lỗi không bắt được (changelog 0528).
installProcessSafetyNet({
  logger: (message, error) => console.error(message, error),
  captureException: captureServerException,
  flush: flushServerSentry,
  exit: (code) => process.exit(code),
})

// Cảnh báo ngay ở log khởi động nếu thiếu REDIS_URL khi chạy dưới PM2 — xem chi tiết
// lý do trong warnIfClusterWithoutRedis() (api/_lib/security.ts).
warnIfClusterWithoutRedis()
// Mở kết nối Redis ngay ở MỌI instance (không chỉ instance 0) — nếu không, request có rate limit
// đầu tiên tới instance 1, 2 gặp client còn 'connecting' và bị từ chối 429 (changelog 0583).
warmUpRedis()

import { attachChatWebSocketServer } from '@dhcb/core-chat/wsHandler'
import { attachLocationWebSocketServer } from '@dhcb/core-location/wsLocation'
import { purgeExpiredPositions } from '@dhcb/core-location/locationService'
import { rejectLiveVoiceUpgrades } from './closedLiveVoice.js'
import { sendReminders, isLeakedVapidPublicKey } from './api/core/push.js'
import { downgradeExpiredPlans } from './api/_lib/planExpiry.js'
import { purgeOldSyncReceipts } from './api/_lib/syncReceipt.js'
import { purgeExpiredAuthRows, purgeOldAnalyticsEvents } from './api/_lib/retentionCleanup.js'
import { startOffers } from './offers/job.js'
import { startDailyJob } from './dailyJob.js'
import { startOpsAlertJob, type OpsAlertJob } from './opsAlertJob.js'
import { runOpsAlertCheck } from './api/_lib/opsAlerts.js'
import { flushProviderOutcomes } from '@dhcb/core-ai/providerHealth'
import { backfillMemoryEmbeddings, purgeExpiredMemories } from '@dhcb/core-personal/memoryService'
import { purgeOldDailyCards } from '@dhcb/core-personal/companionDailyCards'
import { getEmbeddingProvider } from '@dhcb/core-ai/embeddings'
import { runReflectionSweep } from '@dhcb/core-personal/memoryReflectionService'
import { REFLECTION_COST_MODE } from '@dhcb/core-personal/memoryReflectionPrompt'
import { generateChatText } from '@dhcb/core-ai/chatFallback'
import { checkAndConsumeUsage, refundUsage } from '@dhcb/core-billing/usage'
import {
  ledgerConfigProblem,
  purgeExpiredErasedBenefits,
} from '@dhcb/core-billing/erasedBenefitLedger'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { sendEmailReminders } from './api/_lib/emailReminders.js'
import { sendWeeklyReports } from './api/_lib/weeklyReportService.js'
import { startSettingsSyncListener } from './api/_lib/settingsSync.js'

const app = express()

// Bỏ header "X-Powered-By: Express" — tránh lộ stack kỹ thuật ra bên ngoài
app.disable('x-powered-by')

// Bật gzip/brotli compression — giảm kích thước response 70% cho Mobile
// threshold: chỉ nén khi response > 1KB (tránh overhead cho response nhỏ)
app.use(compression({ threshold: 1024 }))

// ── Host chạy code học viên (run.…) — đặt TRƯỚC /api để host này không bao giờ chạm API ──
// Host runner chỉ phục vụ danh sách trắng file tĩnh với CSP riêng; host khác bị chặn
// runner.html/preview.html. Đặc tả docs/specs/2026-10-10-tach-runtime-chay-code-ten-mien-con.md.
// Tự tính đường dẫn dist (appDistDir khai báo bên dưới, chưa dùng được ở đây).
app.use(
  createRunnerHostMiddleware({
    runnerHostnames: parseRunnerHostnames(process.env.RUNNER_HOSTNAME),
    frameAncestors: allowedOrigins(),
    serveStatic: express.static(path.join(process.cwd(), 'dist'), {
      maxAge: '1y',
      setHeaders: staticCacheHeaders,
    }),
  }),
)

// Toàn bộ route API (parser đặc biệt + JSON 64kb + ~100 endpoint) — xem routes.ts (PR-S3).
registerApiRoutes(app)

// Dùng process.cwd() thay vì __dirname (đường dẫn của CHÍNH file server.ts): khi chạy qua
// `tsx` (dev/hiện tại) __dirname = gốc repo, nhưng khi chạy bản đã biên dịch
// (dist-server/server.js — xem tsconfig.server.json) __dirname sẽ trỏ SAI vào dist-server/.
// PM2 luôn set cwd = thư mục chứa ecosystem.config.cjs (gốc repo) ở cả 2 cách chạy nên
// process.cwd() ổn định hơn.
const __dirname = process.cwd()

// ── Security headers cho static files và non-API routes ─────────────────────
app.use((req, res, next) => {
  // Chỉ apply cho non-API routes để tránh double headers
  if (!req.path.startsWith('/api/')) {
    applyCommonSecurityHeaders(res)
    applyStrictCspReportOnly(req.hostname, res)
  }
  next()
})

// ── Health check ────────────────────────────────────────────────────────────
// Endpoint nhẹ để PM2 / Nginx / uptime monitor kiểm tra app còn sống không.
// Không gọi AI, không đụng DB → trả lời tức thì, không tốn tiền.
app.get('/api/health', (_req, res) => {
  applyCommonSecurityHeaders(res)
  res.json({ status: 'ok', uptime: process.uptime(), time: new Date().toISOString() })
})

// ── Phục vụ file upload local (audio cache khi STORAGE_DRIVER=local) ────────
// Nginx cũng có thể serve trực tiếp nhưng Express làm backup nếu cần
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads')
app.use(
  '/uploads',
  express.static(uploadsDir, {
    maxAge: '30d',
    setHeaders(res) {
      res.setHeader('Cache-Control', 'public, max-age=2592000')
    },
  }),
)

// ── Phục vụ frontend (React build) — chọn app theo Host header ─────────────
// Một tiến trình Express phục vụ HAI app tĩnh (mức 2 kiến trúc đã chốt, ADR-0001):
//
//   · `dist/` (gốc repo)      — app nền tảng `@dhcb/app`: MẶC ĐỊNH cho mọi host.
//   · `apps/hub/dist/`        — landing giới thiệu nền tảng `@dhcb/hub`: CHỈ cho host trong
//                               HUB_HOSTNAME.
//
// Route /api/* đã xử lý xong ở trên, không đi qua bảng này.
//
// [2026-08-28] Trước đây khối này chỉ có MỘT `express.static(appDistDir)` cho mọi host, trong
// khi comment lại mô tả một cơ chế "chọn app theo Host header" qua biến `EN_VI_HOSTNAME` —
// biến đó KHÔNG hề được đọc ở bất kỳ đâu trong code. Hậu quả: `apps/hub` được build lại mỗi
// lần deploy rồi bỏ đi, không người dùng nào thấy được. Audit toàn diện 2026-08-28 bắt được;
// nay cài đặt THẬT phần định tuyến đó, và chốt bằng test để comment không trôi khỏi code lần
// nữa.
//
// Vì sao mặc định là app nền tảng chứ không phải hub: chọn nhầm phía nào cũng có giá, nhưng
// chọn sai theo hướng "host lạ → app nền tảng" thì người dùng vẫn vào được chỗ họ cần; sai
// theo hướng ngược lại thì domain đang chạy thật mất trắng. Nên hub phải được GỌI TÊN tường
// minh mới nhận, còn lại giữ nguyên hành vi cũ.
const appDistDir = path.join(__dirname, 'dist')
const hubDistDir = path.join(__dirname, 'apps', 'hub', 'dist')

// Host phục vụ landing hub. `req.hostname` của Express đã bỏ cổng sẵn; so khớp không phân biệt
// hoa thường. Logic chọn app + lý do chọn mặc định nằm ở staticApps.ts (có test canh gác).
const HUB_HOSTNAMES = parseHubHostnames(process.env.HUB_HOSTNAME)

function distDirForHost(hostname: string | undefined): string {
  return resolveDistDir({ hostname, hubHostnames: HUB_HOSTNAMES, appDistDir, hubDistDir })
}

// ── CSP CHẶT dạng Report-Only (bước R3, apps/server/src/strictCsp.ts) ──────────────────────
// Chạy SONG SONG CSP cũ đang enforce: trình duyệt chỉ BÁO vi phạm (về Sentry), không chặn gì.
// Băm script inline tính MỘT lần lúc khởi động từ đúng index.html mà host đó được phục vụ (app
// và hub khác nhau). `CSP_MODE=legacy` tắt hẳn header này mà không cần build lại.
const CSP_MODE = parseCspMode(process.env.CSP_MODE)
const cspReportUri = sentryCspReportUri(process.env.SENTRY_DSN)
const cspReportingEndpoints = reportingEndpointsHeader(cspReportUri)
const strictCspByDistDir = new Map(
  [appDistDir, hubDistDir].map((dir) => [
    dir,
    buildStrictCsp({
      scriptHashes: inlineScriptHashesOfBuild(dir),
      runnerOrigins: runnerOriginsFromEnv(),
      reportUri: cspReportUri,
    }),
  ]),
)

function applyStrictCspReportOnly(hostname: string | undefined, res: express.Response): void {
  if (CSP_MODE !== 'report-only') return
  const csp = strictCspByDistDir.get(distDirForHost(hostname))
  if (!csp) return
  res.setHeader('Content-Security-Policy-Report-Only', csp)
  if (cspReportingEndpoints) res.setHeader('Reporting-Endpoints', cspReportingEndpoints)
}

function staticCacheHeaders(res: express.Response, filePath: string) {
  // index.html không được cache (luôn fetch mới)
  if (filePath.endsWith('index.html')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
  }
  // File assets có hash (*.js, *.css, images) — cache mãi mãi (immutable).
  else if (/-[A-Za-z0-9_-]{8}\.(js|css|png|jpg|jpeg|gif|svg|webp|woff2?)$/.test(filePath)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  }
  // File khác (manifest, etc) — cache 1 tuần
  else {
    res.setHeader('Cache-Control', 'public, max-age=604800')
  }
  // Thêm charset cho HTML/JSON
  if (filePath.endsWith('.html')) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
  }
}

// Hai handler static dựng SẴN một lần (đừng tạo mới mỗi request — express.static giữ cache
// nội bộ), rồi chọn theo host.
const serveAppStatic = express.static(appDistDir, { maxAge: '1y', setHeaders: staticCacheHeaders })
const serveHubStatic = express.static(hubDistDir, { maxAge: '1y', setHeaders: staticCacheHeaders })

// Khám phá cho tác tử AI: header Link, Markdown (`Accept: text/markdown`) ở trang chủ, và các tài
// liệu /.well-known/* (api-catalog, mcp/server-card.json, agent-skills, ai-catalog.json) +
// /openapi.json. PHẢI đứng TRƯỚC static (bắt `/` trước index.html) và TRƯỚC handler 404 của
// /.well-known bên dưới. Chỉ áp cho host app chính — hub/runner giữ nguyên (agentDiscovery.ts).
registerAgentDiscovery(app, {
  appliesToHost: (hostname) => distDirForHost(hostname) === appDistDir,
  skillsDirs: [
    path.join(appDistDir, 'agent-skills'),
    path.join(__dirname, 'apps', 'dhcb', 'public', 'agent-skills'),
  ],
})

// Phục vụ toàn bộ ứng dụng học tập và Bạn Đồng Hành AI đầy đủ tính năng (hoặc landing hub)
app.use((req, res, next) => {
  if (distDirForHost(req.hostname) === hubDistDir) serveHubStatic(req, res, next)
  else serveAppStatic(req, res, next)
})

// /api/* không khớp route nào ở trên → JSON 404 rõ ràng. Trước đây rơi xuống catch-all
// SPA bên dưới, trả index.html 200 — client tưởng thành công, khó debug
// (vá 2026-08-23, đề xuất N1 mục B6).
// Express 5 (path-to-regexp mới) KHÔNG còn nhận wildcard '*' trần — phải đặt tên cho nó
// ('/api/*splat'). Tên splat chỉ để path-to-regexp gọi phần khớp được, code không dùng tới.
app.all('/api/*splat', (_req, res) => {
  res.status(404).json({ error: 'API route không tồn tại' })
})

// /.well-known/* không có file thật → 404, KHÔNG rơi xuống catch-all SPA. Lý do: các tác tử AI và
// công cụ kiểm tra (Lighthouse "Agentic Browsing" hỏi `/.well-known/ai-catalog.json`) coi phản
// hồi 200 là một manifest có thật — trả index.html 200 khiến nó bị chấm là "catalog JSON hỏng"
// (đo 2026-10-10, changelog 0584). Từ 2026-12-05 các tài liệu CÓ THẬT (api-catalog, ai-catalog.json,
// mcp/server-card.json, agent-skills/*) do registerAgentDiscovery phục vụ ở trên; đường dẫn còn lại
// KHÔNG có tài nguyên thật thì vẫn 404 — không bao giờ khai khống.
// (express.static mặc định bỏ qua thư mục bắt đầu bằng dấu chấm, nên ở đây không có file nào.)
app.all('/.well-known/*splat', (_req, res) => {
  res.status(404).type('text/plain').send('Not found')
})

// Mọi route client SPA (Lập trình, Tiếng Anh, Lộ trình, Luyện nói, Đồng Hành, Simulators, v.v.) đều trả index.html đầy đủ
// '/{*splat}' = khớp MỌI đường dẫn kể cả '/' (dấu {} làm phần splat thành tùy chọn). Viết
// '/*splat' sẽ KHÔNG khớp trang gốc '/' — trang chủ trả 404, xem changelog đợt nâng Express 5.
// App chính: chèn tiêu đề/canonical theo từng trang (seoPages.ts), trả từ bộ nhớ. Hub và trường
// hợp chưa có bản build rơi xuống catch-all bên dưới.
const renderAppPage = createPageRenderer(appDistDir)
app.use((req, res, next) => {
  const isPage = req.method === 'GET' || req.method === 'HEAD'
  const isApp = distDirForHost(req.hostname) === appDistDir
  const page = isPage && isApp ? renderAppPage(req.path) : undefined
  if (!page) return next()
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  if (page.status === 301) return res.redirect(301, page.location)
  res.status(page.status).type('html').send(page.html)
})

app.get('/{*splat}', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.sendFile(path.join(distDirForHost(req.hostname), 'index.html'))
})

// ── Bộ hẹn giờ nhắc học (web push) ───────────────────────────────────────────
// Mỗi khi sang một GIỜ mới (UTC), gửi nhắc cho những người đã hẹn nhắc vào giờ đó
// mà HÔM NAY CHƯA HỌC (giữ streak). Chạy ngay trong tiến trình server, không cần cron ngoài.
// Lưu ý: nếu chạy PM2 cluster nhiều instance, đặt REMINDER_SCHEDULER=off ở các instance
// phụ để tránh gửi trùng (mặc định bật).
function startReminderScheduler() {
  if (process.env.REMINDER_SCHEDULER === 'off') {
    console.log('   Nhắc học : tắt (REMINDER_SCHEDULER=off)')
    return
  }

  const hasPushConfig = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
  if (!hasPushConfig) {
    console.log('   Nhắc học Web Push : tắt (chưa cấu hình VAPID keys)')
  } else {
    console.log('   Nhắc học Web Push : bật (gửi đúng giờ mỗi người chọn)')
    if (isLeakedVapidPublicKey(process.env.VAPID_PUBLIC_KEY)) {
      console.error(
        '🔴 [security] VAPID key đang dùng là cặp khoá ĐÃ LỘ trong lịch sử git public. ' +
          'Tạo cặp mới và thay VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY trong .env (docs/changelog/0465).',
      )
      captureServerException(new Error('VAPID key đã lộ vẫn đang được dùng'), {
        context: 'vapid-leaked-key',
      })
    }
  }

  // Khởi tạo = giờ hiện tại để BỎ QUA phần giờ dở dang lúc server vừa bật
  // (tránh gửi nhắc trễ giữa giờ); bắt đầu gửi từ đầu giờ kế tiếp.
  let lastHourSent = new Date().getUTCHours()
  setInterval(() => {
    const hour = new Date().getUTCHours()
    if (hour === lastHourSent) return
    lastHourSent = hour

    // 1. Gửi Web Push reminders nếu có cấu hình
    if (hasPushConfig) {
      void sendReminders(hour)
        .then((r) => {
          if (r.sent || r.skipped || r.failed)
            console.log(
              `[reminder:push] ${hour}h UTC → gửi ${r.sent}, bỏ qua ${r.skipped} (đã học), lỗi ${r.failed}`,
            )
        })
        .catch((err) => {
          console.error('[reminder:push] lỗi gửi nhắc:', err)
          captureServerException(err, { context: 'reminder-scheduler-push', hour })
        })
    }

    // 2. Gửi Smart Email Reminders một lần mỗi ngày lúc 13h UTC (20h Việt Nam)
    if (hour === 13) {
      void sendEmailReminders()
        .then((r) => {
          if (r.sent || r.skipped || r.failed)
            console.log(
              `[reminder:email] Gửi xong email nhắc học: ${r.sent} gửi, ${r.skipped} bỏ qua, ${r.failed} lỗi`,
            )
        })
        .catch((err) => {
          console.error('[reminder:email] lỗi gửi email nhắc:', err)
          captureServerException(err, { context: 'reminder-scheduler-email' })
        })
    }
  }, 60_000) // kiểm tra mỗi phút, gửi 1 lần khi sang giờ mới
}

// ── Báo cáo tuần cho "Người thân theo dõi" (chủ nhật 19h giờ VN) ─────────────
// Đặc tả: docs/research/dac-ta-nguoi-dong-hanh-2026-08-26.md (mục 6). Chọn tối chủ nhật vì đó là
// lúc gia đình có mặt ở nhà và tuần mới chưa bắt đầu — báo cáo còn kịp đổi được điều gì đó.
// 19h VN = 12h UTC. Chống gửi trùng KHÔNG dựa vào bộ hẹn giờ này (server restart là chạy lại):
// `claimDueLinks()` giành việc bằng chính câu UPDATE — xem weeklyReportService.ts.
function startWeeklyReportScheduler() {
  let lastRunHour = -1
  setInterval(() => {
    const now = new Date()
    // getUTCDay(): 0 = chủ nhật. 12h UTC chủ nhật = 19h VN chủ nhật (VN không có giờ mùa hè).
    if (now.getUTCDay() !== 0 || now.getUTCHours() !== 12) return
    if (lastRunHour === now.getUTCHours()) return
    lastRunHour = now.getUTCHours()

    void sendWeeklyReports(now)
      .then((r) => {
        if (r.sent || r.skipped) console.log(`[weekly-report] gửi ${r.sent}, bỏ qua ${r.skipped}`)
      })
      .catch((err) => {
        console.error('[weekly-report] lỗi gửi báo cáo tuần:', err)
        captureServerException(err, { context: 'weekly-report-scheduler' })
      })
  }, 60_000)
}

// ── Dọn gói VIP hết hạn (1 lần/ngày) ─────────────────────────────────────
// Chỉ dọn dữ liệu cho ĐÚNG (cột `plan` trong DB) — việc CHẶN quyền hết hạn đã tự áp ngay lúc
// đọc plan (resolvePlan trong api/_lib/plan.ts), không phụ thuộc job này chạy đúng giờ hay không.
// Lịch: `startDailyJob` — chạy một lần lúc khởi động rồi mỗi ngày UTC. `downgradeExpiredPlans`
// lũy đẳng (chỉ hạ gói có `plan_expires_at < now()`) nên chạy thêm một lần mỗi lần khởi động là vô hại.
function startPlanExpiryScheduler() {
  startDailyJob({
    run: async () => {
      const r = await downgradeExpiredPlans()
      if (r.downgraded > 0) console.log(`[plan-expiry] Đã hạ ${r.downgraded} gói hết hạn về free`)
    },
    onError: (err) => {
      console.error('[plan-expiry] lỗi dọn gói hết hạn:', err)
      captureServerException(err, { context: 'plan-expiry-scheduler' })
    },
  })
}

// ── Dọn biên nhận đồng bộ quá 7 ngày (1 lần/ngày) ───────────────────────────
// Mỗi lần gửi tiến độ có `attemptId` ghi 1 dòng `public.sync_receipts`. Biên nhận chỉ cần sống
// đủ lâu để một thiết bị offline vài ngày gửi lại mà không bị tính hai lần — giữ lâu hơn chỉ
// làm bảng phình. Xem apps/server/src/api/_lib/syncReceipt.ts (slice S09-1).
// Lịch: `startDailyJob` — chạy một lần lúc khởi động rồi mỗi ngày UTC (0545: khuôn cũ bỏ lỡ job khi
// không tiến trình nào sống qua nửa đêm).
function startSyncReceiptCleanup() {
  startDailyJob({
    run: async () => {
      const r = await purgeOldSyncReceipts(getPgPool())
      if (r.deleted > 0) console.log(`[sync-receipts] Đã dọn ${r.deleted} biên nhận quá hạn`)
    },
    onError: (err) => {
      console.error('[sync-receipts] lỗi dọn biên nhận:', err)
      captureServerException(err, { context: 'sync-receipt-cleanup' })
    },
  })
}

// ── Dọn sổ chống lạm dụng quá 12 tháng (1 lần/ngày) ─────────────────────────
// Sổ `platform.erased_benefit_ledger` (changelog 0545) chỉ được giữ 12 tháng — cơ sở "lợi ích hợp
// pháp — chống gian lận" không biện minh được việc giữ lâu hơn. Câu tra vốn đã tự lọc hạn giữ; job
// này xoá hẳn dòng quá hạn. Xem packages/core-billing/erasedBenefitLedger.ts.
function startErasedBenefitLedgerCleanup() {
  startDailyJob({
    run: async () => {
      const r = await purgeExpiredErasedBenefits(getPgPool())
      if (r.deleted > 0) console.log(`[erased-benefit-ledger] Đã dọn ${r.deleted} dòng quá hạn`)
    },
    onError: (err) => {
      console.error('[erased-benefit-ledger] lỗi dọn sổ chống lạm dụng:', err)
      captureServerException(err, { context: 'erased-benefit-ledger-cleanup' })
    },
  })
}

// ── Dọn phiên/mã hết hạn + analytics quá 365 ngày (1 lần/ngày) ──────────────
// Audit 2026-10-10 (E3): các bảng này trước đây chỉ ghi, không xoá. Thời hạn giữ analytics do chủ
// dự án chốt. Xem apps/server/src/api/_lib/retentionCleanup.ts.
function startRetentionCleanup() {
  startDailyJob({
    run: async () => {
      const pool = getPgPool()
      const auth = await purgeExpiredAuthRows(pool)
      const analytics = await purgeOldAnalyticsEvents(pool)
      const total =
        auth.sessions + auth.passwordResets + auth.emailVerifications + analytics.deleted
      if (total > 0)
        console.log(
          `[retention] Đã dọn: phiên ${auth.sessions}, đặt lại MK ${auth.passwordResets}, ` +
            `mã email ${auth.emailVerifications}, analytics ${analytics.deleted}`,
        )
    },
    onError: (err) => {
      console.error('[retention] lỗi dọn dữ liệu hết hạn:', err)
      captureServerException(err, { context: 'retention-cleanup' })
    },
  })
}

// ── Ký ức Bạn Đồng Hành: dọn bản hết hạn + bổ sung embedding (1 lần/ngày) ───
// GĐ2a (changelog 0615): `purgeExpiredMemories` có từ V2-06 nhưng CHƯA từng được lên lịch — ký ức
// quá `retain_until` và bản `merged` cũ nằm mãi trong bảng. `backfillMemoryEmbeddings` vá dần
// bản ghi chưa có embedding (ghi lúc Gemini lỗi/không có key); không có key thì bỏ qua êm.
function startCompanionMemoryMaintenance() {
  startDailyJob({
    run: async () => {
      const pool = getPgPool()
      const purged = await purgeExpiredMemories(pool)
      if (purged > 0) console.log(`[companion-memory] Đã dọn ${purged} ký ức hết hạn`)
      const embedded = await backfillMemoryEmbeddings(pool, getEmbeddingProvider())
      if (embedded > 0) console.log(`[companion-memory] Đã bổ sung embedding cho ${embedded} ký ức`)
      // "Thẻ hôm nay" (GĐ4a, changelog 0629): giữ 90 ngày để đo tỉ lệ thẻ làm xong, rồi dọn.
      const cards = await purgeOldDailyCards(pool)
      if (cards > 0) console.log(`[companion-memory] Đã dọn ${cards} thẻ hôm nay cũ`)
    },
    onError: (err) => {
      console.error('[companion-memory] lỗi bảo trì ký ức:', err)
      captureServerException(err, { context: 'companion-memory-maintenance' })
    },
  })
}

// ── Bạn Đồng Hành: phản tỉnh sau buổi trò chuyện (mỗi 10 phút) ──────────────
// GĐ2b (changelog 0617, đặc tả docs/specs/2026-10-12-ban-dong-hanh-gd2b-trich-ky-uc-khoi-loi.md):
// người dùng im ≥ 15 phút thì AI đọc lại buổi vừa xong để ĐỀ XUẤT điều nên nhớ (ProposedAction
// `pending`, người dùng duyệt) và gộp tóm tắt cuộn. Chỉ chạy với người đã bật công tắc; mỗi lần có
// gọi AI trừ một lượt (fail-closed, hoàn khi AI hỏng). Cờ `running` chặn hai lượt quét chồng nhau
// (một lượt có thể dài vì mỗi người một lời gọi AI tuần tự).
const REFLECTION_SWEEP_INTERVAL_MS = 10 * 60_000

function startCompanionReflectionScheduler() {
  let running = false
  const sweep = () => {
    if (running) return
    running = true
    void runReflectionSweep(
      {
        pool: getPgPool(),
        consumeUsage: (userId) => checkAndConsumeUsage(userId, 'chat'),
        refundUsage: (userId, day) => refundUsage(userId, 'chat', day),
        generate: (prompt) =>
          generateChatText({
            system: prompt.system,
            userMessage: prompt.userMessage,
            maxTokens: prompt.maxTokens,
            mode: REFLECTION_COST_MODE,
            task: 'memory_reflect',
            outputSchema: prompt.outputSchema,
          }),
      },
      (err) => {
        console.error('[companion-reflection] lỗi phản tỉnh một người:', err)
        captureServerException(err, { context: 'companion-reflection' })
      },
    )
      .then((r) => {
        if (r.persons > 0)
          console.log(
            `[companion-reflection] ${r.persons} người: đề xuất ${r.proposed}, tóm tắt ${r.summarized}, lỗi ${r.failed} ${JSON.stringify(r.byStatus)}`,
          )
      })
      .catch((err) => {
        console.error('[companion-reflection] lỗi lượt quét:', err)
        captureServerException(err, { context: 'companion-reflection-sweep' })
      })
      .finally(() => {
        running = false
      })
  }
  setInterval(sweep, REFLECTION_SWEEP_INTERVAL_MS)
}

// ── Dọn vị trí của chuyến "Đi chung" đã hết hạn (mỗi 15 phút) ───────────────
// Vị trí là dữ liệu nhạy cảm nhất trong app: chuyến hết hạn/kết thúc thì toạ độ phải biến mất
// mà không cần ai bấm nút. Xem packages/core-location/locationService.ts#purgeExpiredPositions.
function startLocationPurgeScheduler() {
  setInterval(() => {
    void purgeExpiredPositions()
      .then((deleted) => {
        if (deleted > 0) console.log(`[location-purge] Đã xoá ${deleted} vị trí của chuyến hết hạn`)
      })
      .catch((err) => {
        console.error('[location-purge] lỗi dọn vị trí hết hạn:', err)
        captureServerException(err, { context: 'location-purge-scheduler' })
      })
  }, 15 * 60_000)
}

// ── Khởi động ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000
let opsAlertJob: OpsAlertJob | undefined
const server = app.listen(PORT, () => {
  console.log(`✅ Đồng Hành Cùng Bạn (DHCB) đang chạy tại http://localhost:${PORT}`)
  console.log(`   NODE_ENV : ${process.env.NODE_ENV || 'production'}`)
  console.log(`   Node.js  : ${process.version}`)
  // MỌI instance (không chỉ instance 0) nghe tin "admin vừa đổi cấu hình" để xoá cache 30s của
  // mình — cầu dao khẩn cấp có hiệu lực ở cả cụm PM2 ngay (xem api/_lib/settingsSync.ts).
  startSettingsSyncListener()
  // Cảnh báo sự cố (changelog 0782): MỌI instance chạy nhịp này vì mỗi instance giữ số đếm lượt gọi AI
  // riêng; khoá trong CSDL bảo đảm chỉ một instance kiểm và gửi thư. Chỉ bật khi NODE_ENV=production (ecosystem.config.cjs).
  if (process.env.NODE_ENV === 'production')
    opsAlertJob = startOpsAlertJob({
      flush: () => flushProviderOutcomes(getPgPool()),
      check: () => runOpsAlertCheck(getPgPool()),
    })
  // PM2 cluster: chỉ instance 0 chạy scheduler — trước đây CẢ 3 instance cùng chạy nên
  // push/email nhắc học gửi 3 lần/người và downgradeExpiredPlans() chạy 3 lần
  // (vá 2026-08-23, đề xuất N1 mục B5). Chạy ngoài PM2 thì biến không tồn tại → vẫn chạy.
  const pm2Instance = process.env.NODE_APP_INSTANCE
  if (pm2Instance === undefined || pm2Instance === '0') {
    startOffers()
    startReminderScheduler()
    startPlanExpiryScheduler()
    startSyncReceiptCleanup()
    startErasedBenefitLedgerCleanup()
    startRetentionCleanup()
    startCompanionMemoryMaintenance()
    startCompanionReflectionScheduler()
    startLocationPurgeScheduler()
    startWeeklyReportScheduler()
    // Kiểm Redis CHỈ ở instance 0: cấu hình REDIS_URL giống hệt nhau ở mọi instance nên một
    // lần là đủ, in 3 lần chỉ làm rối log. Không await — đo đạc không được làm chậm khởi động.
    void reportRedisStatusAtStartup()
    // Sổ chống lạm dụng thiếu/hỏng khoá ⇒ báo LỖI ngay ở log khởi động (không chặn khởi động:
    // xoá tài khoản vẫn phải chạy được — xem erasedBenefitLedger.ts).
    const ledgerProblem = ledgerConfigProblem()
    if (ledgerProblem) console.error(`❌ [erased-benefit-ledger] ${ledgerProblem}`)
  } else {
    console.log(`   Scheduler: tắt ở instance ${pm2Instance} (chỉ instance 0 chạy)`)
  }
  // Báo PM2 là app ĐÃ nhận request được (đi với wait_ready trong ecosystem.config.cjs).
  // Khi reload, PM2 đợi tín hiệu này từ process MỚI rồi mới tắt process CŨ → không có
  // khoảng chết. Chạy ngoài PM2 (npm start tay) thì process.send không tồn tại → bỏ qua.
  process.send?.('ready')
})

// WebSocket chat gắn vào CHÍNH http.Server này (không mở cổng riêng) — xem
// packages/core-chat/wsHandler.ts.
attachChatWebSocketServer(server)
attachLocationWebSocketServer(server)
rejectLiveVoiceUpgrades(server)

// Tắt êm (graceful shutdown): PM2 gửi SIGINT khi stop/reload. Ngừng nhận kết nối mới,
// đóng ngay kết nối keep-alive đang rảnh, chờ request đang chạy xong rồi thoát.
// Quá 5s chưa xong thì thoát luôn (PM2 còn kill_timeout để SIGKILL nếu process kẹt).
// Trước khi thoát, ghi nốt số đếm lượt gọi AI để cảnh báo sự cố không mất phút cuối mỗi lần triển khai.
function shutdown() {
  void opsAlertJob?.stop()
  const exit = () => process.exit(0)
  const finish = () => void (opsAlertJob?.stop() ?? Promise.resolve()).finally(exit)
  server.close(finish)
  server.closeIdleConnections()
  // Kết nối WebSocket còn mở thì `server.close` không bao giờ xong: tới giây thứ 4 vẫn phải ghi nốt.
  setTimeout(finish, 4000).unref()
  setTimeout(exit, 5000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
