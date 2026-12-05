// siteOrigin.ts — Origin chuẩn (canonical) mà MỌI tài liệu "dành cho tác tử AI" dùng để dựng URL
// tuyệt đối: danh mục API, thẻ MCP, danh mục ARD, chỉ mục skill, kết quả công cụ MCP.
//
// Cố định thay vì suy ra từ header `Host`: quy tắc tên miền đã chốt (nginx/en-vi.conf, 2026-08-24)
// là `www.donghanhcungban.org` phục vụ thật; mọi domain khác 301 về đó hoặc là app con. Tài liệu
// khám phá phải trỏ về MỘT nơi duy nhất để registry không lập chỉ mục trùng nhiều host.
export const SITE_ORIGIN = 'https://www.donghanhcungban.org'

/** Tên miền đứng tên trong định danh `urn:air:<publisher>:…` (ARD) — miền đăng ký, không `www`. */
export const SITE_PUBLISHER_DOMAIN = 'donghanhcungban.org'

/** Ghép origin chuẩn với một đường dẫn tuyệt đối (bắt đầu bằng `/`). */
export function siteUrl(pathname: string, origin: string = SITE_ORIGIN): string {
  if (!pathname.startsWith('/'))
    throw new Error(`siteUrl cần đường dẫn bắt đầu bằng "/": ${pathname}`)
  return `${origin}${pathname}`
}
