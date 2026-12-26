# Đồng Hành

**Đồng Hành Cùng Bạn** giúp mọi người học hỏi, hiểu sâu và nâng khả năng **tự học**: bài học, thực hành, ôn tập, Ghi chú và
Bạn Đồng Hành AI. Không khôi phục các trụ Sự nghiệp, Khởi nghiệp, Đời sống đã gỡ.

Ứng dụng: <https://www.donghanhcungban.org>. Khách bắt đầu không cần đăng nhập, dùng AI trong hạn mức kiểm soát ở server. Bài
học miễn phí và đều mở; tài khoản có hạn mức AI/ngày. Không bán gói, nhận đóng góp tự nguyện vì cộng đồng; vẫn giữ xác thực,
chống lạm dụng, thống kê, cầu dao chi phí. Triển khai phải qua CI và xác minh bản deploy.

## Hiện tại: Learning production

- Chat gia sư AI, luyện viết + chấm, luyện nói (STT + giọng nói).
- Từ vựng, SRS, phát âm, CEFR A1 → C2; từ điển 12.000+ mục.
- Tiến độ, streak, thử thách, huy hiệu, referral, thông báo, quản trị.
- Miễn phí toàn bộ; đóng góp tự nguyện qua VietQR. Webhook SePay còn phục vụ đơn cũ.
- Hai chiều Việt ⇄ Anh, giao diện song ngữ, mobile-first, bốn theme đạt WCAG AA.
- PostgreSQL tự host, Express, React/Vite; VPS sau Cloudflare với CI đầy đủ.

AI dùng gateway nhiều provider. Định hướng đã chốt: **Gemini làm engine chính cho hội thoại và voice mới**, provider/STT/TTS
cũ giữ làm adapter/fallback; chuyển provider phải qua benchmark, cost/latency và rollout rollback được, không đổi production chỉ
bằng sửa tài liệu.

## Tài liệu kiến trúc V2 tham khảo (không phải quyền lợi đang cung cấp)

Modular monolith, contract rõ, migration strangler; mục tiêu là companion có continuity và kiểm soát được:

- **Personal World Model:** facts, preferences, constraints có provenance, confidence, sensitivity, expiry, sửa/xoá/xuất.
- **Life Graph:** goal, project, skill, commitment, constraint, decision xuyên domain.
- **Knowledge Fabric + Context Engine:** đúng ngữ cảnh theo purpose, permission, token budget.
- **Companion Runtime:** intent → context → plan → policy → capability → validated result.
- **Capability Registry + Automation:** schema, quyền, risk, budget, audit, revoke.
- **Decision / Outcome Loop:** giả định, bằng chứng, lựa chọn, học từ kết quả.
- **Phạm vi đang làm:** Học tập đa môn và Ghi chú; không tự mở lại domain đã gỡ.

Invariant: planning không phải execution; AI output không sửa trực tiếp billing, permissions, mastery, authoritative state;
external write cần đúng authority; dữ liệu nhạy cảm không tự đi xuyên domain.

Xem [V2 Roadmap](docs/architecture-v2/21-ROADMAP.md), [System Architecture](docs/architecture-v2/02-SYSTEM-ARCHITECTURE.md),
[Migration V1 → V2](docs/architecture-v2/20-MIGRATION-V1-V2.md). Trạng thái có bằng chứng: [PROGRESS.md](PROGRESS.md).

## Trạng thái V2

- V2-00: inventory, ownership map, trace 8 critical flow, risk register có; baseline latency/cost production chờ số liệu thật.
- V2-01: ADR boundary Platform / Learning + lint rule xong.
- V2-02: 13 core contracts V2 thêm additive.
- Kế tiếp: Wave B (Personal World Model) sau khi owner review contract tại lúc dùng thật; không mở phase khi gate chưa đạt.

English Tutor OS 46 phase (v1) đã **frozen**; chỉ làm phần phục vụ stability, migration hoặc Learning của V2.

## Cấu hình Hệ thống & Runtime

- Node.js 24, React 19, Vite 8 (rolldown), Tailwind CSS v4 (`@config`), ESLint 9 flat, Express 5 (2026-09-22). Không tự nâng khi
  chưa đánh giá tương thích.
- VPS khuyến nghị: Ubuntu 24.04 (3–4 vCPU, 4–8 GB RAM, PM2 cluster, PostgreSQL 16+, Redis 7+, Cloudflare R2 cho audio cache).
- Client: Chromium ≥ 113 (WebGPU cho Edge AI), micro cho STT & voice.
- Chi tiết: [System Requirements](docs/system-requirements.md), [Deploy VPS Ubuntu](docs/deploy-vps-ubuntu.md).

## Chạy cục bộ

Node.js 24+ và PostgreSQL local dùng-một-lần; không dùng credentials production.

```bash
git clone https://github.com/www-donghanhcungban-org/dhcb.git
cd dhcb
npm install
cp .env.example .env
npm run dev
```

Cổng chính:

```bash
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
```

Quy ước: [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md). Codex Cloud: [CODEX_CLOUD_SETUP.md](docs/CODEX_CLOUD_SETUP.md).

## Ủng hộ và liên hệ

Dự án miễn phí và mở mã. Nếu hữu ích, bạn có thể ủng hộ để tác giả duy trì:

<img src="docs/assets/donate-vietqr-techcombank.png" alt="Mã VietQR ủng hộ: Techcombank, số tài khoản 890977819110" width="260">

- Quét VietQR hoặc chuyển khoản **Techcombank — số tài khoản `890977819110`**.
- Liên hệ: điện thoại / Zalo **[+84 977 819 110](https://zalo.me/0977819110)** · email **admin@donghanhcungban.org**. Lỗi và
  đề xuất xin mở issue trên GitHub.
- **Hỗ trợ triển khai:** cài đặt và áp dụng dự án, **trực tiếp tại TP. Hồ Chí Minh** hoặc **online**.

Ủng hộ tự nguyện, không kèm quyền lợi riêng; hỗ trợ triển khai thoả thuận riêng.

## Giấy phép

Mã nguồn theo [MIT](LICENSE). Thành phần bên thứ ba giữ giấy phép gốc, xem [NOTICE](NOTICE).
