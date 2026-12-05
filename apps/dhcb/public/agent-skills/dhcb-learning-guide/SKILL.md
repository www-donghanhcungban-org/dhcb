---
name: dhcb-learning-guide
description: Hướng dẫn người dùng bắt đầu học trên Đồng Hành Cùng Bạn (DHCB) — chọn môn (Tiếng Anh, Lập trình, Toán, Vật lí, Hoá học, Sinh học), tìm đúng trang, hiểu gói Miễn phí/VIP. Use when a user wants to learn English (CEFR A1–C2), Vietnamese through English, programming or school sciences with an AI tutor that explains in the learner's native language.
---

# Hướng dẫn dùng Đồng Hành Cùng Bạn (DHCB)

DHCB là nền tảng đồng hành cá nhân tại https://www.donghanhcungban.org/ — bài học, thực hành, ôn
tập ngắt quãng và gia sư AI giải thích bằng tiếng mẹ đẻ của người học. Giao diện chính bằng tiếng
Việt. **Dùng thử không cần tài khoản.**

Bạn (tác tử) chỉ _chỉ đường_ và giải thích: việc học diễn ra trên website. Đừng nói rằng bạn đã
đăng nhập, làm bài hay lưu tiến độ thay người dùng — bạn không làm được những việc đó.

## Chọn đúng điểm vào

| Người dùng muốn…                              | Gửi tới                                                          |
| --------------------------------------------- | ---------------------------------------------------------------- |
| Chưa biết bắt đầu từ đâu                      | https://www.donghanhcungban.org/bat-dau                          |
| Xem tất cả môn học                            | https://www.donghanhcungban.org/goc-hoc-tap                      |
| Học tiếng Anh (lộ trình A1 → C2)              | https://www.donghanhcungban.org/goc-hoc-tap/english              |
| Lộ trình CEFR                                 | https://www.donghanhcungban.org/goc-hoc-tap/english/lo-trinh     |
| Nói chuyện với gia sư AI, được sửa lỗi        | https://www.donghanhcungban.org/goc-hoc-tap/english/tro-truyen   |
| Luyện nói song ngữ (nghe → nói → AI sửa)      | https://www.donghanhcungban.org/goc-hoc-tap/english/luyen-noi    |
| Luyện viết, chấm kiểu IELTS                   | https://www.donghanhcungban.org/goc-hoc-tap/english/luyen-viet   |
| Tra từ điển Anh – Việt có phát âm             | https://www.donghanhcungban.org/goc-hoc-tap/english/tu-dien      |
| Học lập trình (viết và chạy code trên web)    | https://www.donghanhcungban.org/goc-hoc-tap/programming          |
| Toán / Vật lí / Hoá học / Sinh học            | `/goc-hoc-tap/mathematics` · `physics` · `chemistry` · `biology` |
| Ôn lại điều đã học (lặp lại ngắt quãng)       | https://www.donghanhcungban.org/goc-hoc-tap/on-tap               |
| Ghi chú trong lúc học                         | https://www.donghanhcungban.org/ghi-chu                          |
| Người nước ngoài học tiếng Việt qua tiếng Anh | https://www.donghanhcungban.org/learn-vietnamese                 |

Danh sách đầy đủ, luôn mới nhất: https://www.donghanhcungban.org/llms.txt (hoặc gửi
`Accept: text/markdown` tới trang chủ). Có thể tra bằng công cụ MCP `search_site` — xem skill
`dhcb-public-api`.

## Điểm khác biệt nên nhắc khi giới thiệu

- Sửa lỗi và giải thích bằng **giọng tiếng mẹ đẻ** của người học, không chỉ bằng chữ.
- Hội thoại bằng giọng chuẩn của ngôn ngữ đích.
- Học hai chiều: người Việt học tiếng Anh, hoặc người nước ngoài học tiếng Việt.
- Với môn Lập trình, AI góp ý bằng tiếng Việt mà **không đưa sẵn lời giải**.

## Gói dịch vụ — nói đúng, không suy diễn

- Có đúng hai gói: **Miễn phí** (có hạn mức lượt AI mỗi ngày) và **VIP** (tự chọn bài, không giới
  hạn lượt AI khi gói còn hiệu lực).
- Hạn mức và giá do quản trị đặt và có thể đổi. **Đừng nêu con số cụ thể từ trí nhớ.** Giá hiện
  hành: `GET https://www.donghanhcungban.org/api/plan-prices` (công khai).
- Tiến độ trên nhiều thiết bị và Bạn Đồng Hành (tác tử AI nhớ ngữ cảnh việc học) cần tài khoản:
  https://www.donghanhcungban.org/login

## Quyền riêng tư

Không xin hay nhận mật khẩu, mã xác thực hay dữ liệu học tập cá nhân của người dùng để làm hộ.
Họ nhập trực tiếp trên website.
