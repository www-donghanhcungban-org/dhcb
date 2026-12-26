# Hướng dẫn cấu hình: Pre-commit hooks & CI

> Cho stack **Next.js (App Router) + TypeScript + Tailwind + Supabase + Vercel**. Làm theo thứ tự.

## Các lớp hàng rào

1. ESLint + Prettier + TS (khi gõ). 2. Pre-commit (Husky + lint-staged). 3. commit-msg (commitlint). 4. CI mỗi
   push/PR. 5. Branch protection. 6. Dependabot.

## Bước 1 — Cài gói

```bash
npm install --save-dev prettier prettier-plugin-tailwindcss
npm install --save-dev husky lint-staged
npm install --save-dev @commitlint/cli @commitlint/config-conventional
npm install --save-dev vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom
```

`create-next-app` đã kèm ESLint + `eslint.config.mjs`. Next 16 đã bỏ `next lint`, chạy `eslint` trực tiếp.

## Bước 2 — Scripts `package.json`

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint . --max-warnings 0",
    "lint:fix": "eslint . --fix",
    "type-check": "tsc --noEmit",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "test:e2e": "playwright test",
    "prepare": "husky"
  }
}
```

`--max-warnings 0` ép 0 cảnh báo.

## Bước 3 — Prettier

`.prettierrc`:

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "plugins": ["prettier-plugin-tailwindcss"]
}
```

`.prettierignore`: `node_modules`, `.next`, `out`, `build`, `coverage`.

## Bước 4 — ESLint nghiêm (flat config, `eslint.config.mjs` kèm sẵn)

```js
import { dirname } from 'path'
import { fileURLToPath } from 'url'
import { FlatCompat } from '@eslint/eslintrc'

const __dirname = dirname(fileURLToPath(import.meta.url))
const compat = new FlatCompat({ baseDirectory: __dirname })

const eslintConfig = [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-floating-promises': 'error',
      'jsx-a11y/no-autofocus': 'warn',
      'jsx-a11y/label-has-associated-control': 'warn',
    },
  },
  { ignores: ['.next/**', 'coverage/**', 'playwright-report/**', 'public/sw.js', 'next-env.d.ts'] },
]

export default eslintConfig
```

`eslint-config-next` đã gồm React/Hooks và jsx-a11y cốt lõi; `no-floating-promises` cần `projectService`.
**Tailwind v4:** `postcss.config.mjs` với plugin `@tailwindcss/postcss`; `globals.css` chỉ `@import "tailwindcss";`.

## Bước 5 — TypeScript strict tối đa

`tsconfig.json` → `compilerOptions`:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

Quá chặt lúc đầu thì tạm tắt `noUnusedLocals`/`noUnusedParameters` (ESLint đã lo).

## Bước 6 — Husky

`npx husky init`, rồi ghi đè `.husky/pre-commit`:

```sh
npx lint-staged
npm run type-check
```

`type-check` chạy cả dự án vì TS cần ngữ cảnh toàn bộ.

## Bước 7 — lint-staged (`.lintstagedrc.json`)

```json
{
  "*.{ts,tsx}": ["eslint --fix --max-warnings=0", "prettier --write"],
  "*.{js,jsx,json,css,scss,md}": ["prettier --write"]
}
```

## Bước 8 — commitlint

`commitlint.config.js`:

```js
module.exports = {
  extends: ['@commitlint/config-conventional'],
}
```

`.husky/commit-msg`:

```sh
npx --no-install commitlint --edit "$1"
```

Message phải dạng `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`.

## Bước 9 — Vitest

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', globals: true, setupFiles: './vitest.setup.ts' },
  resolve: { alias: { '@': path.resolve(__dirname, './') } },
})
```

`vitest.setup.ts`: `import '@testing-library/jest-dom'`. Viết thử `lib/example.test.ts` và chạy `npm test`.

## Bước 10 — CI (`.github/workflows/ci.yml`)

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run type-check
      - run: npm run format:check
      - run: npm test
      - run: npm run build
```

`ci.yml` kèm theo có step guard: chưa có `package.json` thì bỏ qua để CI xanh; có dự án thật thì xoá được.

## Bước 11 — Branch protection (Settings → Branches, nhánh `main`)

- [ ] Require a pull request before merging.
- [ ] Require status checks to pass: job `quality`.
- [ ] Require branches to be up to date before merging.
- [ ] (Tuỳ chọn) Require conversation resolution.

## Bước 12 — Dependabot (`.github/dependabot.yml`)

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
```

Bật thêm Dependabot alerts + security updates ở Settings → Code security.

## Bước 13 — Bảo vệ bí mật

`.gitignore`: `.env`, `.env*.local`, `node_modules`, `.next`, `out`, `coverage`. Không commit `.env`; đặt env qua dashboard
Vercel/Supabase, tách dev và production.

## Bước 14 — Kiểm chứng hàng rào

```bash
git commit -m "sửa lung tung" --allow-empty          # commitlint phải CHẶN
git add . && git commit -m "test: thử hàng rào"      # thêm code sai kiểu trước: pre-commit phải CHẶN
npm run lint && npm run type-check && npm run format:check && npm test && npm run build   # tất cả xanh
```

Bước 1–2 không bị chặn → kiểm `.husky/` và script `prepare`.

## Làm gọn (một mình)

Tối thiểu 4 lớp: pre-commit (6–7), commit-msg (8), CI (10), branch protection (11). Còn lại thêm dần.
