# Hướng dẫn đăng ký ưu đãi công nghệ bằng tiếng Việt

**Approved for implementation** · Chủ dự án DHCB duyệt trong phiên 14/12/2026 ("cho nó dùng Sonnet medium
mới nhất làm trang hướng dẫn đăng ký bằng tiếng Việt", "mỗi một ưu đãi làm hướng dẫn một lần, nghiên cứu
thật kỹ"). Bổ sung cho [đặc tả ưu đãi](2026-12-14-uu-dai.md).

## Nhu cầu và quyết định

Danh sách `/uu-dai` cho biết ưu đãi nào đang mở nhưng người đọc vẫn phải tự đọc trang tiếng Anh dài để biết
làm gì tiếp. Mỗi ưu đãi đã xác minh có thêm một trang `/uu-dai/<id>` bằng tiếng Việt: tóm tắt, ai đủ điều
kiện, các bước đăng ký, cần chuẩn bị gì, lưu ý, và những điều trang chính thức chưa nói rõ. Có nút mở trang
chính thức và nhắc lại cảnh báo phí.

Quyết định thay đổi một giới hạn của đặc tả gốc: đặc tả gốc cấm model "viết trực tiếp nội dung công khai".
Chủ dự án chủ động cho phép riêng cho hướng dẫn này. Giữ an toàn bằng các lớp ở dưới thay vì cấm hẳn.

## Cách làm

1. **Model:** `claude-sonnet-5-5` (Sonnet mới nhất) ở `effort: medium`, qua client Anthropic của DHCB
   (`packages/core-ai/anthropicClient.ts`), đầu ra ràng buộc bằng JSON Schema, có ghi token (`mode: offers`).
2. **MỖI ưu đãi một lượt gọi riêng** (không gộp), tuần tự, ghi `guides.json` nguyên tử sau từng bản.
3. **Nghiên cứu kỹ:** đọc trang chính thức (14.000 ký tự) cộng tối đa 3 trang con CÙNG tên miền mà trang đó
   dẫn tới (ưu tiên đăng ký, điều kiện, hỏi đáp; 7.000 ký tự mỗi trang). Vẫn tôn trọng `robots.txt`,
   chặn chuyển hướng, HTTPS, danh mục cố định; không nhận URL từ khách hay từ model.
4. **Chỉ viết cho ưu đãi đang hiển thị** (đã qua xác minh Haiku). Ưu đãi hết hạn/bị gỡ thì API ngừng phát
   hướng dẫn của nó (`GET /api/offers?guide=<id>` trả 404).
5. **Chống bịa:** lời nhắc cấm suy diễn và đòi ghi điều chưa rõ vào mục riêng; schema chặn liên kết, email,
   HTML trong văn bản AI; số tiền/năm/ngày (≥ 3 chữ số hoặc có dấu phân cách) phải xuất hiện trong văn
   bản nguồn, nếu không bản đó bị bỏ. Liên kết ra ngoài chỉ lấy từ danh mục chương trình.
6. **Tiết kiệm:** nội dung nguồn y hệt thì giữ bản cũ 14 ngày; nguồn đổi chỉ viết lại khi bản cũ ≥ 3 ngày.
   Ước tính tối đa vài chục xu Mỹ mỗi ngày cho 16 chương trình.
7. **Cô lập lỗi:** viết hướng dẫn chạy sau lượt quét, lỗi một ưu đãi chỉ bỏ ưu đãi đó, không bao giờ làm hỏng
   danh sách ưu đãi. Khóa riêng theo cửa sổ 45 phút (`guides-<n>.lock`, tạo nguyên tử bằng cờ `wx`, không
   có bước kiểm tra rồi ghi đè) nên khởi động lại giữa chừng thì viết tiếp phần còn thiếu, không cần đợi ngày mai.
8. **Giao diện:** route lazy `/uu-dai/:id` (công khai), nút "Hướng dẫn đăng ký" trên từng thẻ; trạng thái
   tải, lỗi kèm thử lại, "đang chuẩn bị", "ưu đãi không còn". Ghi rõ do AI tóm tắt ngày nào và phải đối chiếu
   trang chính thức. Vùng chạm ≥ 44 px, `lang="vi"` cho nội dung, tương phản theo token DHCB.

Không đổi: quyền, PII, thanh toán, dữ liệu học viên; không gọi AI theo lượt xem (chỉ đọc tệp đã tạo).

## Kiểm chứng và phát hành

Kiểm thử bằng phản hồi mô phỏng: chọn liên kết con, robots chặn trang con, một lượt/ưu đãi, tham số gọi
(model, effort), từ chối câu trả lời cụt/không bám nguồn/có liên kết, dùng lại bản còn mới, cô lập lỗi,
khóa mồ côi, endpoint (404 khi ưu đãi không hiển thị, 503 khi tệp hỏng), trang giao diện đủ trạng thái,
e2e hai kích thước màn hình kèm a11y. Triển khai: sau merge và deploy, giai đoạn viết hướng dẫn tự chạy
sau khi PM2 khởi động. Hoàn tác: revert PR; `guides.json` bị bỏ qua, danh sách ưu đãi không đổi.
