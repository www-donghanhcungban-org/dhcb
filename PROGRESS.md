# PROGRESS.md — Trạng thái dự án

> Mỗi mục MỘT dòng, sửa TẠI CHỖ. Lịch sử: `docs/changelog/`; `Lxxx` = dòng trong
> `docs/legacy/progress-luu-tru-den-2026-11-06.md`.

## Đang làm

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
- [Việc cần làm tay và nợ kỹ thuật còn mở](docs/ops/dhcb-follow-up.md).

## Quyết định

- **[2026-12-26] Miễn phí toàn bộ, không quyền theo gói** — đóng góp tự nguyện ở `/dong-gop`; trần AI 365 lượt/ngày (chưa xác minh email: 30), khách hạn mức thử, Studio/ElevenLabs tắt (`0793`, `0795`).
- **[2026-12-26] Không nhận người dưới 16 tuổi**; email công khai `admin@donghanhcungban.org` (`0803`).
- **[2026-12-26] Chấp nhận tra được đáp án hội thoại CEFR** từ `dialogues.json`; đoán mò vẫn bị chặn (`0559`).
- **[2026-10-09] Claude là AI chính**, model theo nhiệm vụ (Anthropic → Groq → Gemini), chấm bằng structured outputs (`0568`). L722
- **[2026-09-05] Tầng 8b bắt buộc** — chụp 1440/390 trước/sau mọi đợt chạm UI. L736
- **[2026-09-03] Giữ màu Tailwind cố định**; code mới kèm `theme-light:text-*-800/900`. L753
- **[2026-08-04] Tự viết `codemap`**; không cài `obra/superpowers`/GitNexus (license). L778
- **[2026-07-31] Nền tảng đa lĩnh vực** — `docs/adr/0001-nen-tang-da-linh-vuc.md`. L798
- **Bảng xếp hạng tạm tắt** (`leaderboardEnabled`) — bật lại khi đủ đông (~200/tuần). L802

## Bàn giao phiên

- **2026-12-31** · `main` = `d77da20` (#1688) · chưa deploy app · autopilot không bật.
- **Người quyết:** xác định phạm vi đăng ký cũ trên Hub.
- **Số đo 30 ngày** (`pr stats`): 151 PR merge · lead time trung vị 1,06 giờ, P95 153,21 giờ · xanh lần đầu 97/151 (64%) · revert 0.
