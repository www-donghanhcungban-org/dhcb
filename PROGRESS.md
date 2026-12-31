# PROGRESS.md — Trạng thái dự án

> Mỗi mục MỘT dòng, sửa TẠI CHỖ. Lịch sử: `docs/changelog/`; `Lxxx` = dòng trong
> `docs/legacy/progress-luu-tru-den-2026-11-06.md`.

## Giai đoạn hiện tại

App chạy thật (`donghanhcungban.org`). **Đóng băng mở rộng phạm vi** tới khi có số đo người học thật (L239); phần lớn việc
dưới **chờ chủ dự án**. Nhật ký: `docs/changelog/` (`npm run changelog`); nợ đã đóng: `docs/legacy/no-ky-thuat-da-dong.md`.

[Audit 27/12](docs/goals/GOAL-2026-1227.md) ghi nhận 52 mục mở ở thời điểm đo. Theo dõi 11 PR từ #1655 đến #1665.

## Tiếp theo

- **Giọng nói** (`0827`) — dùng máy chủ X-STT-TTS thay `dhcb-voice`, cờ `X_SPEECH_*` tắt. Chờ cài lên VPS, đo giọng thật rồi mới bật. [TinyASR](docs/goals/GOAL-2026-1230.md): bản thử, cờ tắt, chưa mở.
- **Đăng ký (0804)** — Hub và app yêu cầu xác nhận trước khi đăng ký. Kiểm tra các xác nhận cũ với chủ dự án.
- **Sau #1654** — thử trang chính sách, đăng ký, huỷ thư; nhờ người hiểu luật xem (`docs/legal/`).
- **0806** — Phân biệt giới hạn phút, giới hạn ngày và lỗi dịch vụ. Giữ dữ liệu nhập và cho phép nhãn nút xuống dòng.
- **Người đóng góp** (`0794`) — sau deploy: bộ lọc webhook SePay phải gửi cả giao dịch không mã đơn; chuyển thử một khoản có tên.
- **0814** — Hiển thị 30 và 365 lượt theo chính các hằng số hạn mức. Không thay đổi cách trừ lượt.
- **Miễn phí + đóng góp** (`0792`, `0793`) — chờ chủ dự án: hoàn tiền người đã mua VIP? Cột/bảng gói trong CSDL giữ nguyên.
- **Rà giao diện** (`0790`, `0791`) — còn chọn giữ lối vào Đồng Hành nào ở trang chủ.
- **0808** — Đặt tiêu đề trong HTML và cập nhật khi điều hướng. Thêm hai URL công khai vào sitemap theo sổ trang.
- **SEO/GEO** (`0787`–`0789`) — sơ đồ đã gửi Search Console; còn làm hằng tháng theo `docs/ops/seo-geo-hang-thang.md`.
- **X-gaming** (`0768`) — xác minh sau phát hành theo `docs/goals/GOAL-2026-1222.md`.
- **0805** — Kiểm tra cấu trúc phản hồi và cache cục bộ bằng cùng schema. Giữ dữ liệu hợp lệ khi phản hồi mới sai.
- **Sau gỡ bốn môn** (`0763`, `docs/ops/go-bon-mon-s5-runbook.md`) — thiết bị không mở lại app, origin `hoc-tap.` cũ, bản sao
  ngoài hệ thống; thưởng giới thiệu cho Lập trình cần đặc tả.
- **0807** — Tải trước đúng nhóm từ của phiên học. Dừng khi gặp 429 hoặc đổi phiên. Tab ôn kiểm tra số tệp đã lưu trước khi báo sẵn sàng.
- **Trợ giúp 3D trong bài** (`0749`) — kiểm thiết bị thật.
- **Khám phá tác tử AI** (`0709`) — việc tay: quét lại isitagentready.com, DNS-AID (rủi ro DNSSEC, `docs/ops/dns-aid.md`).
- **Pha HARDEN** (`0712`–`0719`) — NO-GO chờ chủ dự án: `BLUEPRINT.md`, gỡ ask `gh pr merge`.
- **0813** — Ghi một lượt sau khi phản hồi hợp lệ, kể cả sau khi đổi khoá hoặc nhà cung cấp. Không gán giá Groq cho model khác.
- **Nâng cấp từ stored** S01–S06 đã deploy; chờ chủ dự án: nhãn tay + floor S05, benchmark vector thật, đo acoustic S06
  (`docs/goals/2026-10-16-stored-upgrades.md`). L107
- **0812** — Dùng khoá chờ có thời hạn trên bảng tts_cache_pending. Kiểm lại cache trước khi trừ lượt tạo âm cho cùng từ và giọng.
- **Rà soát chéo** — mục 1 (`opusplan`) chờ chủ dự án quyết chi phí (`0630`). L128
- **Bạn Đồng Hành 4 GĐ** — việc tay sau deploy: `migrate:pg`, key Gemini, bật 3 công tắc, eval companion/routing, theo dõi chi
  phí. L134
- **0811** — Giữ suất trước khi gửi để hai yêu cầu đồng thời không cùng dùng suất cuối. Hoàn suất khi kênh chính gặp lỗi.
- **Lập trình trục T2/T3** — P1→P5 xong, nội dung `draft` chưa duyệt sư phạm (`0571`). L173
- **20 khoá AI Engineering** — B2 hoạt hoạ Git chờ chuyên gia chốt storyboard; 3 hoạt hoạ chờ reviewer; gói chấm #1239 chờ
  quyết kiến trúc. L183–L185
- **UI/UX + sư phạm** — S05/S10 chờ chuyên gia, S12 chờ pilot; thiếu bằng chứng a11y thiết bị thật
  (`docs/goals/2026-09-23-uiux-su-pham.md`). L198
- **0810** — Kiểm lại trạng thái huỷ thư, địa chỉ và điều kiện nhận khi cấp mã. Tăng tương phản chữ và nút trong thư.
- **Mời 5 người học thật, quan sát 2 tuần** — việc tay; sau đó đọc phễu + DAU/returning quyết bước tiếp. L243
- **Góc học tập/trang chủ** — UX-R4 chưa làm; việc tay: 301 nginx + Search Console (`0377`). L294
- **Nội dung** — `vsl-b1` cần bộ từ Việt phân bậc (cần đặc tả); Swift PR-M4–M6 chờ `swift:conformance`. L339
- **0809** — Chỉ gửi đường dẫn không có query. Lọc sự kiện chứa tuyến huỷ trước khi gửi đến Sentry.
- **Kỹ thuật** — ECC đợt 2 mục (6) chờ quyết (`0468`); đọc lại `pm2 logs dhcb --err` (Redis) sau khi VPS có swap. L522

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

## Quyết định quan trọng

- **[2026-12-26] Miễn phí toàn bộ, không quyền theo gói** — đóng góp tự nguyện ở `/dong-gop`; trần AI 365 lượt/ngày (chưa xác minh email: 30), khách hạn mức thử, Studio/ElevenLabs tắt (`0793`, `0795`).
- **[2026-12-26] Không nhận người dưới 16 tuổi**; email công khai `admin@donghanhcungban.org` (`0803`).
- **[2026-12-26] Chấp nhận tra được đáp án hội thoại CEFR** từ `dialogues.json`; đoán mò vẫn bị chặn (`0559`).
- **[2026-10-09] Claude là AI chính**, model theo nhiệm vụ (Anthropic → Groq → Gemini), chấm bằng structured outputs (`0568`). L722
- **[2026-09-05] Tầng 8b bắt buộc** — chụp 1440/390 trước/sau mọi đợt chạm UI. L736
- **[2026-09-03] Giữ màu Tailwind cố định**; code mới kèm `theme-light:text-*-800/900`. L753
- **[2026-08-04] Tự viết `codemap`**; không cài `obra/superpowers`/GitNexus (license). L778
- **[2026-07-31] Nền tảng đa lĩnh vực** — `docs/adr/0001-nen-tang-da-linh-vuc.md`. L798
- **Bảng xếp hạng tạm tắt** (`leaderboardEnabled`) — bật lại khi đủ đông (~200/tuần). L802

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

## Bàn giao phiên

- **2026-12-31** · `main` = `d7ba497` (#1684) · #1685 chờ merge · chưa deploy app · autopilot không bật.
- **Người quyết:** xác định phạm vi đăng ký cũ trên Hub.
- **Số đo 30 ngày** (`pr stats`): 151 PR merge · lead time trung vị 1,06 giờ, P95 153,21 giờ · xanh lần đầu 97/151 (64%) · revert 0.
