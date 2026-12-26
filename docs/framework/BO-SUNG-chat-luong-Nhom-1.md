# Bổ sung chất lượng — Nhóm 1

> Gắn vào KHUNG 1, KHUNG 2, CLAUDE.md, hướng dẫn pre-commit/CI.

## Các bổ sung gắn vào khung ở đâu

| Bổ sung                                          | Lấp lỗ hổng              | GĐ     |
| ------------------------------------------------ | ------------------------ | ------ |
| Xác thực env (`lib/env.ts`)                      | env thiếu/sai            | 3      |
| PR template (`.github/pull_request_template.md`) | ép hiển thị DoD          | 4      |
| Migration Supabase                               | "migration có phiên bản" | 2 & 6  |
| ADR (`docs/adr/`)                                | ghi "tại sao"            | mọi GĐ |
| `npm audit` trong CI                             | audit bảo mật            | 6      |
| Vercel Preview làm staging                       | staging miễn phí         | 6      |
| Definition of Ready                              | bổ trợ DoD               | 1 & 4  |

## 1. Xác thực biến môi trường (`lib/env.ts`)

`npm install zod`. Import `clientEnv`/`serverEnv` thay vì `process.env.X` rải rác: thiếu/sai biến thì dừng ngay lúc khởi
động. Đổi tên biến cho khớp.

## 2. Quy trình migration Supabase

```bash
npm install --save-dev supabase
npx supabase login
npx supabase init                                   # tạo supabase/ (commit)
npx supabase link --project-ref <mã-project-của-bạn>
npx supabase start                                  # local (cần Docker; không có thì dùng project "dev" riêng)
npx supabase migration new ten_thay_doi             # viết SQL tay
npx supabase db diff -f ten_thay_doi                # hoặc sinh từ Studio local
npx supabase db reset                               # chạy lại toàn bộ migration trên local
npx supabase db push                                # đẩy production sau khi test kỹ
```

Luôn commit `supabase/migrations/`. Rollback = migration bù trừ hoặc khôi phục backup/PITR (Supabase không tự lùi); trước
migration đụng dữ liệu thật phải có backup và đường lùi.

## 3. PR template (`.github/pull_request_template.md`)

GitHub tự điền checklist DoD vào mọi PR.

## 4. ADR (`docs/adr/`)

Mẫu `docs/adr/0000-template.md`; mỗi quyết định quan trọng (thư viện chính, cấu trúc dữ liệu lõi, auth, cache TTS...) một
file đánh số tăng dần. `CLAUDE.md` nên trỏ đọc `docs/adr/` trước khi đề xuất đổi kiến trúc.

## 5. CI: thêm quét bảo mật (`.github/workflows/ci.yml`, sau bước cài)

```yaml
- name: Quét bảo mật phụ thuộc
  run: npm audit --audit-level=high
```

Đỏ liên tục do lỗ hổng chưa có bản vá thì tạm `--audit-level=critical` hoặc `continue-on-error: true` cho riêng bước này.

## 6. Vercel Preview làm staging

Mỗi PR có URL preview: smoke test trước khi merge. Env riêng cho Preview trỏ Supabase staging, không đụng production; chỉ
`main` lên domain production.

## 7. Definition of Ready (DoR)

Task chỉ BẮT ĐẦU khi:

- [ ] Tiêu chí chấp nhận rõ, đo được.
- [ ] Không còn câu hỏi mở quan trọng.
- [ ] Phụ thuộc đã xác định.
- [ ] Thiết kế/luồng đủ rõ (UI có wireframe).
- [ ] Phạm vi gói trong một PR.

Chưa đủ thì AI hỏi trước khi code.

## Tóm tắt: đặt file vào đâu

```
lib/env.ts                          xác thực env
docs/adr/0000-template.md           mẫu ADR
supabase/migrations/                migration (commit)
.github/pull_request_template.md    checklist DoD
.github/workflows/ci.yml            thêm npm audit
```
