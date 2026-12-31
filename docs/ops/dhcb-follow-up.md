# Việc cần theo dõi của DHCB

## ⚠️ Cần làm tay (không cần PR)

- **Siết TLS Cloudflare + DNS/cert `run.`**, đặt `VITE_CODE_RUNNER_ORIGIN`, 7 ngày Report-Only rồi R4 (`0588`). L558
- **Claude AI chính** — kiểm key/credit, `AI_DAILY_BUDGET_USD`, chấm thử 5 màn, `eval:action-canvas` (`0568`). L577
- **Cảnh báo sự cố qua thư** — đặt `OPS_ALERT_EMAIL`, `npm run alert:test`, xem `/admin-s` (`0782`).
- **Đặt `ERASED_BENEFIT_LEDGER_KEY` trên VPS** trước deploy, kiểm log khởi động (`0545`). L601
- **ElevenLabs** — điền key, nghe tone-sample, `--check`, seed theo hạn mức (`0517`). L609
- **Kiểm production** — hub trong `ALLOWED_ORIGINS`, câu Free cũ, `cwv:prod` (`0466`). L618
- **VPS sau audit bảo mật 2** — áp `nginx/en-vi.conf` mới, ufw chỉ cho Cloudflare (`0465`). L632
- **Sales-Hunter** — bật lối vào chỉ sau khi Sales nghiệm thu (`0460`). L646
- **`npm run swift:conformance`** trên máy có Swift — gỡ chặn PR-M4–M6. L677
- **Scale 50k** — mua VPS, `verify-pg-backup`, k6 (`docs/research/kien-truc-va-ha-tang.md` mục [4]). L693
- **Biến VPS chưa kiểm** — `GROQ_API_KEY`, `ADMIN_USER_IDS`, `AZURE_SPEECH_*`. L708
- **SePay** — đăng ký, biến VPS, webhook, chuyển khoản thử (`docs/research/marketing-va-thanh-toan.md` mục [3]). L834
- **seed-all** — thử `--sync-r2 --dry-run` trên VPS (`docs/seed-guide.md`). L902

## Nợ kỹ thuật còn mở

- 🟡 **[2026-10-12] Red-team AI: còn eval injection với key thật** (`0622`). L970
- 🟡 **[2026-10-08] Xuất/xoá dữ liệu cá nhân: mã xong** — còn việc tay `ERASED_BENEFIT_LEDGER_KEY` (`0527`). L996
- 🟡 **[2026-09-30] Audit UI/UX: còn rail mục lục trước h1 + thử trình đọc màn hình thật** (`0512`). L1046
- 🟡 **[2026-09-27] Audit bảo mật 2: thử tay gọi IP gốc với `CF-Connecting-IP` giả** (`0465`). L1062
- 🟡 **[2026-09-22] Node 26 chờ VPS; TS 7, ESLint 10 chờ upstream** (`0415`). L1080
- 🟡 **[2026-09-22] UI/UX sâu: theme `kid` chỉ đổi màu; nhiều lối vào cùng đích** (`docs/audit/2026-09-22-danh-gia-sau-ui-ux.md`). L1097
- 🟡 **[2026-09-22] Câu chữ: 58 câu mẫu chưa gán vòng; chưa có người chuyên môn đọc** (`0406`). L1128
- 🟡 **[2026-09-21] Hoạt ảnh: môn Anh chưa có cấu trúc animation** (`docs/specs/2026-09-21-hoat-anh-mo-phong-bai-hoc.md`). L1147
- 🟡 **[2026-09-17] S13-2 AC-8 ma trận thị giác CHƯA CHẤM** — chủ dự án chấm 30 ô (`npm run shots:learning-ux`). L1174
- 🟡 **[2026-09-15] Dữ liệu ở origin `hoc-tap.` không migrate** — đóng sau 60 ngày (`0326`, `0383`). L1176
- 🟡 **[2026-08-26] Chiều B: còn bộ từ Việt phân bậc `vsl-b1`** — cần đặc tả. L1190
- 🟡 **[2026-08-26] Redis rớt ~7 lần/ngày dưới 1 giây** — chờ đọc log (`0583`). L1227
- 🟡 **[2026-10-28] Đệm bundle: CSS 23,76/26 kB** — xem lại khi CSS > 25 kB hoặc branches < 91 % (`0685`). L1267
- 🟡 **[2026-08-25] LCP mobile Từ điển/CEFR > 2,5 s; Tầng 9 vận hành là việc tay** (`0601`). L1285
- 🟡 **[2026-08-26] Nhiễu eval: chạy `eval:tutor --runs 3 --write-baseline`** (`docs/research/eval-tutor-baseline.md`). L1337
- 🟡 **[2026-08-23] Mã hoá dữ liệu CŨ chưa backfill** — chờ chốt nơi cất `USER_DATA_MASTER_KEY` (`docs/van-hanh-khoa-ma-hoa.md`). L1362
- 🟡 **[2026-08-21] Gemini Live chưa test key thật, chưa có client** — đã KHOÁ hai đường vào, giữ mã; mở lại khi có lớp an toàn (`0785`). L1398
