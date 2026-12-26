# Bổ sung nâng cao — i18n · PWA/offline · Sentry · SEO

> Bật theo nhu cầu (KHUNG 3 PHẦN A). Phiên bản xác minh 2026-06-29, **xác minh lại** khi khởi tạo.

| Năng lực      | Gói                             | File drop-in                                                 |
| ------------- | ------------------------------- | ------------------------------------------------------------ |
| i18n          | `next-intl` 4.x                 | `i18n/request.ts`, `messages/*.json`                         |
| PWA / offline | `@serwist/next` 9.x + `serwist` | `app/sw.ts`, `app/manifest.ts`                               |
| Theo dõi lỗi  | `@sentry/nextjs` 10.x           | wizard                                                       |
| SEO           | Next có sẵn                     | `app/sitemap.ts`, `app/robots.ts`                            |
| Trang lỗi     | Next có sẵn                     | `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx` |

## 1. Đa ngôn ngữ — next-intl

`npm install next-intl`. `i18n/request.ts` chọn locale theo cookie `locale`, mặc định `vi`, fallback `en`. Nối plugin vào
`next.config` (mục 6; `createNextIntlPlugin()` tự tìm file). Bọc Provider ở `app/layout.tsx`:

```tsx
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale()
  const messages = await getMessages()
  return (
    <html lang={locale} data-theme="dark" suppressHydrationWarning>
      <body>
        <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
      </body>
    </html>
  )
}
```

Dùng: `const t = useTranslations('home')` → `t('title')`. Đổi ngôn ngữ: đặt cookie `locale` (server action) rồi
`router.refresh()`. Định dạng ngày/số/tiền bằng `useFormatter`.

## 2. PWA / offline — Serwist (kế nhiệm next-pwa)

`npm install @serwist/next && npm install --save-dev serwist`. `app/sw.ts` là service worker, nối bằng `withSerwistInit`.

- Tự đăng ký service worker; **tắt ở dev**.
- **Chưa hỗ trợ Turbopack** (mặc định Next 16): thử PWA ở dev bằng `next dev --webpack`; `next build` không ảnh hưởng.
- Icon `public/icon-192.png`, `public/icon-512.png` cho `app/manifest.ts`.

## 3. Theo dõi lỗi — Sentry

`npx @sentry/wizard@latest -i nextjs` (tạo `instrumentation.ts`, `instrumentation-client.ts`, cấu hình server/edge, bọc
`withSentryConfig`).

- [ ] `SENTRY_DSN` qua env (`lib/env.ts` + `.env.example`).
- [ ] `environment: process.env.NODE_ENV`.
- [ ] `beforeSend` lọc token/PII.
- [ ] `app/error.tsx`/`global-error.tsx` gọi `Sentry.captureException(error)` (thay `console.error`).
- [ ] Cảnh báo lỗi mới/tăng đột biến.

## 4. SEO

- `export const metadata` / `generateMetadata`: `title`, `description`, `openGraph`, `twitter`,
  `metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL!)`.
- `app/sitemap.ts` + `app/robots.ts`, thêm route quan trọng.
- JSON-LD `<script type="application/ld+json">` nếu cần.
- `NEXT_PUBLIC_SITE_URL` cho Production và Preview.

## 5. Trang lỗi thân thiện

404, lỗi route, lỗi root layout: không phơi chi tiết kỹ thuật, log để theo dõi, dùng token theme.

## 6. Cấu hình `next.config` tổng hợp

Sửa `next.config.ts` của create-next-app, bỏ lớp không dùng:

```ts
import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import withSerwistInit from '@serwist/next'
import { withSentryConfig } from '@sentry/nextjs'

const withNextIntl = createNextIntlPlugin()
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
})

const nextConfig: NextConfig = {}

// Sentry ngoài cùng
export default withSentryConfig(withSerwist(withNextIntl(nextConfig)), { silent: !process.env.CI })
```

## Phiên bản đã xác minh (2026-06-29 — xác minh lại khi khởi tạo)

`next-intl` 4.x · `@serwist/next` 9.x · `@sentry/nextjs` 10.x · Next 16.x · Node 22 LTS. Cách chọn: `KHUNG-3` PHẦN B.
