# Goal GOAL-2026-DHCB-FRONTEND — Vào bài học nhanh hơn

Chủ dự án DHCB · 18/12/2026 · WAITING · Được phép tạo nhánh và draft PR. Merge và deploy do chủ dự án quyết định.

## Kết quả và phạm vi

Từ trang môn Tiếng Anh, người học chọn đúng bài đang được giới thiệu trong một lần bấm (hiện tại hai lần). Kiểm tra cả thẻ Hôm nay khi nguồn là bài kế tiếp. Đo bằng kiểm thử hành trình trước khi merge và kiểm tra lại trên main sau merge. Không thay quyền học, số lượt AI, dữ liệu tiến độ, Design First hay X-Templates. Giữ ngân sách JS/CSS và kiểm tra truy cập hiện có.

## Các lát cắt

- S1 · DONE · [S06, AC-10 và AC-18](../specs/2026-09-15-learning-ux-s06-hom-nay-hoc-tiep.md). Mở thẳng từ vựng hoặc ngữ pháp. Giữ tab SRS độc lập. Kiểm tra bằng englishNext, EnglishHome.srsButton và e2e/today-plan.
- S2 · DONE · Trang chủ khách và thành viên. Thống nhất cách hiện đủ lời chào, đồng bộ HTML dựng trước, kiểm tra 320/390/768/1440 px và các theme.
- S3 · DONE · Phân biệt bỏ qua từng câu với kết thúc chọn mục tiêu. Đo tỷ lệ vào bài, giữ khả năng bỏ qua.
- S4 · DONE · Giảm điều hướng cạnh tranh trong phiên học và trên trang Lập trình. Kiểm tra bàn phím, đường quay về và ảnh đối chiếu ổn định.
- S5a · DONE · Dựng nhân vật bằng Three.js theo yêu cầu của chủ dự án. Chỉ nạp thư viện khi chọn chân dung GLB.
- S5a.1 · VERIFYING · Dựng lại đủ 27 mẫu đơn, bỏ ảnh đôi và bốn chân dung bán thân. Khung 1:1 dùng chung tỷ lệ hai trục.
- S5b · BACKLOG · Rà soát typography, thành phần dùng chung và kích thước bundle.

## Rủi ro và khôi phục

Chủ dự án kiểm tra cấp bị khoá, liên kết ôn tập và thao tác quay lại. Nếu sai đích, hoàn tác commit S1. Không có migration. Phiên học dở vẫn theo resumeTarget vì một vòng có thể thuộc nhiều cấp. Các thay đổi hành vi mới cần duyệt đặc tả trước khi triển khai.

## Nhật ký và bước tiếp theo

18/12/2026 · main 0066c3068125a97b57ad14a46c77d53e3cd86a86 · S1 6bf53e76c9ba0f6717ed229ca5323ff7b4388bea. Đã xác nhận đường vòng trên desktop trước sửa. 17 kiểm thử trong hai tệp đạt trong môi trường cô lập có mô phỏng phụ thuộc. Prettier và git diff --check đạt. Chờ CI, kiểm tra giao diện thật và review. Đối chiếu lại main sau merge rồi xử lý S2.

18/12/2026 · [S1 đã merge](https://github.com/www-donghanhcungban-org/dhcb/pull/1593) vào main tại 9550b3c. S2 dùng chung quy tắc hiển thị đủ lời chào, đặt môn học trước phần giới thiệu và đồng bộ HTML dựng sẵn. Giữ một đường bắt đầu chính và nguyên thứ tự danh mục môn. Kiểm tra bằng GuestHome, HomeAiBriefingCard, CompanionBubble, guestHomePrerender và e2e/guest-home. Nếu giao diện bị cắt chữ hoặc lệch khi tải, hoàn tác toàn bộ S2 cùng HTML dựng sẵn. Chờ CI và review. Bước tiếp theo sau merge là đối chiếu S3 với đặc tả chọn mục tiêu.

18/12/2026 · [S2 đã merge](https://github.com/www-donghanhcungban-org/dhcb/pull/1594) tại f6aaa93. S3 làm rõ đường tắt hiện có theo [S05](../specs/2026-09-15-learning-ux-s05-bat-dau-theo-y-dinh.md). Sau khi chọn môn, một lần bấm để xem gợi ý hoặc tiếp tục với ba câu tuỳ chọn. Giữ đường danh mục khi bỏ hết. Kiểm tra StartByIntent và e2e/start-by-intent, đặc biệt thứ tự môn, lưu lỗi và khách không gọi API riêng. Chưa có số liệu tỷ lệ chuyển đổi sau phát hành. Hoàn tác commit S3 nếu sai luồng. Đối chiếu main và đặc tả S4 sau khi duyệt và merge.

18/12/2026 · [S3 đã merge](https://github.com/www-donghanhcungban-org/dhcb/pull/1595) tại 13f1ca5. S4 dùng lại chế độ tập trung của Layout cho bốn màn con CEFR. Kiểm tra thanh đáy và vị trí cuộn khi quay về. Trang Lập trình đặt các lối tắt trong khung nhìn ngang, không cho mở bài tạm khi tiến độ chưa tải xong. Kiểm tra bàn phím và vùng chạm trong e2e/programming-home, kiểm tra vòng mở và đóng trong e2e/cefr-level-subview-scroll. Hoàn tác commit nếu bị mất điều hướng. Chờ CI, duyệt và merge trước khi đối chiếu main cho S5.

18/12/2026 · [S4 đã merge](https://github.com/www-donghanhcungban-org/dhcb/pull/1596) tại 0a4ffb8 sau khi [CI đạt](https://github.com/www-donghanhcungban-org/dhcb/actions/runs/50204975569). S5a thay bộ vẽ WebGL thủ công bằng Three.js, giữ dữ liệu khớp và khẩu hình, tách gói tải theo lựa chọn. Thiết bị thiếu WebGL 2 chuyển sang Robot. Kiểm tra e2e/companion-portrait, phục hồi GPU khi giảm chuyển động và ngân sách khởi động. Nếu lỗi hiển thị, hoàn tác cả commit gồm cấu hình build và lockfile. Chờ kiểm tra thiết bị thật và duyệt trước khi merge.

18/12/2026 · [S5a đã merge](https://github.com/www-donghanhcungban-org/dhcb/pull/1597) tại b9f271d. S5a.1 dựng lại GLB từ ảnh 01–28 trừ 23, thêm Dung Nham từ ảnh 13. Mô hình toàn thân lắp bằng Three.js khi chạy, dùng ảnh đơn làm vật liệu. Bỏ mặt phẳng ảnh gốc và lớp nền ảnh mờ. Dùng chung khớp cho cả hai khung, căn riêng chân trái và phải cho bốn mẫu. Không suy ra kích thước thật hay mặt khuất từ ảnh đơn. Kiểm tra bằng body, collection, gestures, portraitPreference và e2e/companion-portrait. Hoàn tác cả commit nếu lỗi khớp, ánh xạ hoặc lựa chọn cũ.

## Nghiệm thu cuối

- [ ] Các hành trình đạt mục tiêu trên main và có bằng chứng trực quan.
- [ ] CI, accessibility và ngân sách đạt. Chủ dự án xác nhận kết quả.

NOT COMPLETE
