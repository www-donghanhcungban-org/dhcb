# Tối Ưu Hóa Hiệu Năng & Quy Chuẩn Bundle (Performance & Build Optimization)

> Quyết định về hiệu năng frontend, ngân sách bundle, nén, caching và chuẩn UI/a11y của **Đồng Hành**.

## 1. Phân tách bundle (`vite.config.ts`)

| Chunk                   | Nội dung                                 | Mục đích                                |
| :---------------------- | :--------------------------------------- | :-------------------------------------- |
| `vendor-core`           | `react`, `react-dom`, `react-router-dom` | ít đổi, cache lâu                       |
| `vendor-ui`             | `lucide-react`                           | icon SVG                                |
| `vendor-sentry`         | `@sentry/*`                              | dynamic import khi có `VITE_SENTRY_DSN` |
| `vendor-misc`           | còn lại                                  | gom để bớt request                      |
| `js/[name]-[hash:8].js` | trang và component                       | `React.lazy()` + `Suspense`             |

Dữ liệu tĩnh (từ điển, mẫu câu, bài học) tiền tố riêng `dict-*`, `pattern-*`, `lesson-*` để lazy-load.

## 2. Nén và cache

1. `vite-plugin-compression` sinh `.gz`/`.br` cho asset > 1KB; Nginx ưu tiên file có sẵn
   (`docs/nginx-cache-headers.conf`).
2. Asset có hash 8 ký tự, `Cache-Control: public, max-age=31536000, immutable`; `index.html` `no-cache`.

## 3. Ngân sách bundle (CI, `@size-limit/file`)

Initial JS (Brotli) ≤ 140 kB; Initial CSS (Brotli) ≤ 11 kB.

```bash
npm run build
npm run size
```

`ANALYZE_BUNDLE=1 npm run build` sinh `node_modules/.cache/dhcb/stats.html`; `BUILD_SOURCEMAPS=1 npm run build` để ánh
xạ lỗi cục bộ. Không phát hành bản có source map.

## 4. Hiệu năng và UX/a11y

1. Core Web Vitals: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.
2. Animation chỉ `transform`, `opacity`; không animate `top`/`left`/`width`/`height`.
3. Self-host Inter (`@fontsource-variable/inter`), không Google Fonts CDN (tốc độ, CSP).
4. Nút chỉ icon bắt buộc `aria-label`.
5. Vùng chạm ≥ 44×44px (`.tap-44` hoặc `h-11 w-11`).
