# Lưu tài khoản và phiên đăng nhập bằng Neon Free

Game chạy trên Render, còn tài khoản và phiên đăng nhập được lưu trong PostgreSQL của Neon. Không cần cài thêm thư viện hay chạy SQL thủ công: game tự tạo hai bảng `bang_users` và `bang_sessions` khi khởi động.

## 1. Tạo database

1. Đăng nhập hoặc đăng ký tại [Neon Console](https://console.neon.tech/).
2. Tạo project `bang-online`, chọn gói **Free**. Chọn vùng gần Singapore nếu được cung cấp để gần server Render.
3. Giữ database và role mặc định, rồi mở **Connect**. Chọn đúng project/branch sẽ dùng lâu dài, database và role.
4. Sao chép **connection string PostgreSQL**. Chuỗi thường bắt đầu bằng `postgresql://` và chứa tên đăng nhập, mật khẩu, host kết thúc bằng `.neon.tech`, tên database và `sslmode=require`. Dùng được cả host thường và host có `-pooler`.

Không bật Neon Auth hoặc tạo API key: game tiếp tục dùng hệ thống đăng nhập của nó. Chuỗi kết nối là bí mật; chỉ dán vào phần Environment của Render, không gửi qua chat hoặc đưa lên GitHub.

[Hướng dẫn lấy connection string của Neon](https://neon.com/docs/get-started/connect-neon).

## 2. Cấu hình Render

1. Mở [Environment của dịch vụ bang-online](https://dashboard.render.com/web/srv-dca5hj6k1f9s738ro3g0/env).
2. Chọn **Edit → Add variable** và thêm:

   | Key | Value |
   | --- | --- |
   | `DATABASE_URL` | Toàn bộ connection string vừa sao chép, không thêm dấu nháy hoặc tiền tố `psql` |

3. Chọn **Save only** để lưu biến trước.
4. Khi mọi người đã chơi xong, chọn **Manual Deploy → Deploy latest commit** để lấy mã mới đã hỗ trợ Neon. Không dùng **Restart service** cho lần thiết lập đầu vì build cũ chưa có phần lưu Neon.
5. Chờ deploy báo **Live**. Log khởi động phải kết thúc bằng `(tài khoản: neon)`.

Không thay đổi `NODE_VERSION`, `NODE_ENV`, `BANG_RULES_PREVIEW` hoặc `PORT`. Không ghi connection string vào `render.yaml`. [Hướng dẫn biến môi trường Render](https://render.com/docs/configure-environment-variables).

## 3. Kiểm tra đã lưu bền

1. Mở [endpoint sức khỏe](https://bang-online-mrz1.onrender.com/api/health). Phải thấy `"authStorage":"neon"`. Nếu là `"file"` thì chưa bật Neon.
2. Mở [game](https://bang-online-mrz1.onrender.com/), đăng ký một tài khoản thử và giữ nguyên tab đã đăng nhập.
3. Khi không có ai đang chơi, khởi động lại dịch vụ từ menu **Manual Deploy → Restart service** trên Render. Chờ dịch vụ chạy lại.
4. Tải lại tab game: vẫn đăng nhập. Thử đăng xuất rồi đăng nhập lại bằng tài khoản vừa tạo: vẫn được. Sau khi đăng xuất, phiên cũ không còn hiệu lực.

Phiên đăng nhập có hạn 30 ngày tính từ lần đăng nhập, không tự gia hạn theo mỗi thao tác. Hết hạn thì đăng nhập lại; tài khoản vẫn còn. Dữ liệu mật khẩu vẫn được băm bằng scrypt; Neon chỉ lưu mã băm của token phiên, không lưu nguyên cookie.

## Tài khoản cũ và ván chơi

- Tài khoản và phiên trong file trước khi bật Neon **không tự chuyển vào database**. Tài khoản tạo trên Render trước lần deploy này có thể mất cùng ổ đĩa tạm; cần đăng ký lại sau khi bật Neon. Nếu cần giữ tài khoản cũ, dừng trước bước deploy và chuẩn bị bản sao dữ liệu cũ để chuyển riêng.
- Tài khoản trên máy nhà vẫn nằm ở `data/users.json` và `data/sessions.json`, không tự đồng bộ lên Neon.
- Chỉ tài khoản và phiên đăng nhập được lưu bền. Phòng và ván đang chơi vẫn lưu trong RAM, nên mất khi server restart.
- Không có `DATABASE_URL`: game tiếp tục dùng file cho cách chạy máy nhà. Có `DATABASE_URL` nhưng sai hoặc không kết nối được: server không khởi động và không tự chuyển sang file. Nếu Neon gặp lỗi khi server đang chạy, API báo lỗi 503 để thử lại sau.
- Bản thử cơ chế (`BANG_RULES_PREVIEW=1`) có tài khoản và phiên riêng với bản chính, kể cả khi dùng chung database.

## Nếu thiết lập lỗi

- `authStorage` vẫn là `file`: kiểm tra tên biến chính xác là `DATABASE_URL`, giá trị không rỗng và đã deploy mã mới.
- Deploy không khởi động: kiểm tra connection string đúng branch/database, host `.neon.tech`, mật khẩu còn hiệu lực và database đang hoạt động. Nếu đã đổi mật khẩu trên Neon, cập nhật lại biến trên Render.
- Thiếu quyền tạo bảng: dùng role của database do Neon cung cấp trong **Connect**, có quyền tạo bảng trong schema mặc định.
- Không thấy tài khoản sau khi đổi connection string: có thể đang trỏ sang project, branch hoặc database khác.

Gói Free có hạn mức sử dụng. Xem [giới hạn Neon hiện tại](https://neon.com/pricing); việc Render khởi động lại không xóa database Neon.
