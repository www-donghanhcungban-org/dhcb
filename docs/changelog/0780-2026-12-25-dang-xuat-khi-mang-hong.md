# 0780 · Đăng xuất có hiệu lực ngay cả khi mạng hỏng

Ngày 25/12/2026 · nối tiếp nạp lại phiên từ cookie (`0192`) · nền: `docs/adr/0002-quan-ly-nguoi-dung.md`

Chỉ máy chủ gỡ được cookie phiên. Trước đây yêu cầu đăng xuất không tới được máy chủ thì ứng dụng vẫn báo như
đã xong, và lần hỏi phiên sau có thể đưa trang về tài khoản vừa thoát. Trên máy dùng chung, điều đó sai với ý người bấm.

## Đã làm

- **Bấm là đăng xuất ngay, ở mọi thẻ.** Trình duyệt ghi cờ "đã đăng xuất" trước khi gọi mạng rồi rời trang hồ sơ, không
  chờ máy chủ. Còn cờ thì ứng dụng không nhận lại phiên, kể cả sau khi tải lại trang
  (`packages/core-ui/signOut.ts`).
  - Cờ là một cookie thường, không bí mật, dùng chung cho các tên miền con như cookie phiên. Trình duyệt không cho ghi
    cookie thì dùng localStorage, không được nữa thì giữ trong trang.
  - Cờ sống 30 ngày, bằng hạn phiên. Chỉ gỡ khi máy chủ xác nhận hoặc có người đăng nhập xong; gõ sai mật khẩu không gỡ.
- **Tự gửi lại** khi có mạng, khi quay lại trang, khi mở lại ứng dụng, và theo nhịp 15 giây giãn dần tới 5 phút. Mỗi lượt chờ tối
  đa 8 giây; đóng trang ngay sau khi bấm thì yêu cầu vẫn đi. Mở lại ứng dụng thì gửi nốt trước rồi mới vào trang.
- **Xong là khi máy chủ trả đúng `{ ok: true }` hoặc 401** (phiên vốn không còn). 5xx, 429, 403, hết hạn chờ, trang chào của mạng
  Wi-Fi đều là chưa xong.
- **Người dùng được báo** bằng một dải ở đầu trang, có nút "Gửi lại ngay", tự mất khi xong. Hub cũng có dải này; trang chủ hub
  không hiện tên tài khoản vừa thoát.
- **Đăng nhập lại ngay vẫn an toàn.** Gửi lại và đăng nhập không chạy chồng nhau, kể cả ở hai thẻ (Web Locks), và mỗi lượt
  gửi kiểm lại cờ khi tới lượt, nên phiên mới không bị thu hồi nhầm.
- **Dải "Đang học offline" không còn che nút Đăng xuất** ở cuối trang hồ sơ.
- Đổi mật khẩu và xoá tài khoản không đổi: máy chủ đã thu hồi mọi phiên trong cùng giao dịch, trình duyệt chỉ dọn dấu phiên.

Không đổi máy chủ, không đổi giao thức.

## Còn treo

- Trong lúc máy chủ chưa xác nhận, các lời gọi API khác vẫn mang cookie phiên cũ vì JavaScript không gỡ được cookie đó.
  Giao diện là của khách.
- Hai tên miền con cùng lúc, một bên gửi lại và một bên đăng nhập: khoá chỉ có tác dụng trong một tên miền. Trường hợp xấu nhất là
  phải đăng nhập lại.
- Trình duyệt chặn hẳn localStorage thì ứng dụng không mở được, có từ trước (`apps/dhcb/src/lib/uiLang.ts`).

## Đường lùi

Hoàn tác PR. Cờ còn sót trong trình duyệt không ảnh hưởng gì tới bản cũ.

## Kiểm chứng

- `signOut.test.ts`: máy chủ giả giữ cookie như trình duyệt. Bảy kiểu hỏng, tải lại trang, đăng nhập ngay, đăng nhập dở,
  bấm đăng xuất khi đang hỏi phiên, ba mức chặn bộ nhớ. Phá 19 chỗ trong mã, test đều đỏ.
- `e2e/sign-out-offline.spec.ts`: cookie HttpOnly thật; ngoại tuyến, chậm, 500, hai thẻ, đăng nhập ở thẻ kia, 360px. Trên mã cũ
  ca tải lại trang mở thẳng hồ sơ của tài khoản vừa thoát.
