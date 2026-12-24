# 0771 · Gỡ IP máy chủ khỏi tài liệu vận hành, đóng AUD-SEC-005

Repo công khai nên tài liệu vận hành không ghi IP máy chủ nữa mà dùng chỗ điền `<ip-may-chu>`. IP thật lấy ở console nhà cung cấp. Lệnh SSH mẫu bỏ `root`, vì máy hiện tại không cho đăng nhập `root`.

Lịch sử git vẫn còn IP, nên việc này chỉ bớt lộ; lớp bảo vệ thật là tường lửa và cấu hình SSH. Nhật ký cũ giữ nguyên các IP đã bỏ.

Chủ dự án xác nhận dự án Supabase cũ đã xoá và VAPID đã thay cặp khoá mới, nên AUD-SEC-005 đóng. Đây là lời xác nhận, không có kiểm
trên máy thật.
