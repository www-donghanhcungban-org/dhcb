# Bổ sung giao diện — Hệ thống Theme (Dark blue mặc định + Light)

> Cụ thể hoá "design tokens" của KHUNG 1 (GĐ 2). Mặc định **Dark blue**, có **Light**, nhớ lựa chọn. Tokens:
> `styles/theme.css`.

## Nguyên tắc

- Dùng token, không hard-code màu.
- WCAG AA ở cả hai chế độ (kiểm bằng axe).
- Không "nháy" theme: đặt theme trước khi trang vẽ.
- Mặc định Dark blue kể cả khi máy đang Light (trừ khi bật khối tuỳ chọn trong `theme.css`).

## Bước 1 — Nạp tokens

```css
/* app/globals.css */
@import 'tailwindcss';
@import '../styles/theme.css';
```

## Bước 2 — Nối tokens vào Tailwind v4

```css
@theme inline {
  --color-background: var(--background);
  --color-surface: var(--surface);
  --color-surface-elevated: var(--surface-elevated);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-foreground: var(--foreground);
  --color-muted-foreground: var(--muted-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
}
```

Dùng `@theme inline` (không `@theme`) để màu chạy theo `data-theme`. Tailwind v3: `theme.extend.colors` trỏ
`'var(--background)'`. Viết UI bằng token (`bg-background text-foreground`, `bg-primary text-primary-foreground`).

## Bước 3 — Chặn "nháy" theme (script trong `<head>`, trước hydrate)

```tsx
// app/layout.tsx — <html lang="vi" suppressHydrationWarning>
const noFlashTheme = `
  (function () {
    try {
      var t = localStorage.getItem('theme');
      if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    } catch (e) {}
  })();
`
// <head><script dangerouslySetInnerHTML={{ __html: noFlashTheme }} /></head>
```

An toàn vì nội dung là hằng số, không phải dữ liệu người dùng.

## Bước 4 — Nút chuyển theme

```tsx
'use client'
import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('dark')
  useEffect(() => {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark') setTheme(saved)
  }, [])
  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    localStorage.setItem('theme', next)
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
      className="border-border text-foreground rounded-lg border px-3 py-2"
    >
      {theme === 'dark' ? '☀️ Sáng' : '🌙 Tối'}
    </button>
  )
}
```

## Checklist khi làm UI có theme

- [ ] Không hard-code `#fff`, `bg-blue-500`...
- [ ] Thử cả hai chế độ: không chữ "tàng hình", không mất viền, ảnh/biểu đồ đọc được.
- [ ] AA ở cả hai.
- [ ] Viền focus (`--ring`) rõ.
- [ ] Không nháy khi tải lại.
- [ ] Lựa chọn được nhớ (localStorage).
