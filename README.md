# 🤠 Bang! Online

Phiên bản web của board game **Bang!** (bản gốc) để chơi cùng bạn bè: đăng nhập, tạo phòng, vào phòng bằng mã/link, chơi theo thời gian thực, có chat.

Chế độ lưu tài khoản bằng file chỉ cần Node.js 18 trở lên. Khi dùng Neon, chạy `npm install` trước; dùng Node.js 22 trở lên để tự đọc `.env` hoặc `.env.local` do Neon CLI tạo.

Giao diện có chân dung nhân vật, bài cùng tên đứng cạnh nhau, vòng đếm ngược quanh avatar, popup General Store/Indians/Gatling, âm thanh với nút chỉnh âm lượng và bố cục riêng cho điện thoại. Màn kết thúc gồm **Kết quả → Danh hiệu → Diễn biến → Đóng góp → Thống kê**. Khi mã trên ổ đĩa mới hơn server đang chạy, phòng hiển thị cảnh báo cần khởi động lại.

## Cách nhanh nhất (Windows): bấm đúp `CHAY-GAME.bat`

Giải nén rồi bấm đúp **`CHAY-GAME.bat`**. Script sẽ tự:
1. Tải Node.js bản portable vào thư mục `node/` (chỉ lần đầu, cần Internet). Không cài gì vào hệ thống.
2. Mở cổng 3000 trên tường lửa (chỉ lần đầu; khi Windows hỏi quyền Administrator thì bấm **Yes**).
3. Tìm IP Radmin VPN (26.x.x.x), copy link cho bạn bè vào clipboard và mở trình duyệt.
4. Tự nạp dữ liệu Dodge City, Valley of Shadows và Gold Rush để chủ phòng chọn bản mở rộng khi tạo phòng.

Giữ cửa sổ đen mở trong lúc chơi; đóng nó là tắt server. Bạn bè chỉ cần mở link bằng trình duyệt, không phải cài gì.

Launcher hiển thị thư mục đang chạy, kiểm tra server đã nạp đúng mã mới nhất trước khi mở trình duyệt và giữ cửa sổ để đọc lỗi. Nếu server cũ vẫn giữ cổng 3000, nhấn **Enter** khi được hỏi để khởi động lại, hoặc nhập **K** để giữ server cũ (các phòng/ván trong bộ nhớ sẽ mất, tài khoản được giữ). Nếu server đã ở bản mới nhất, file BAT chỉ mở lại trình duyệt và báo server đang chạy ở cửa sổ khác. Lỗi khởi động được lưu tại `data/launcher.log`. File BAT trong thư mục con `bangonline/` chuyển về launcher chính để tránh mở bản sao cũ.

Chẩn đoán mà không khởi động/dừng server: `powershell -NoProfile -ExecutionPolicy Bypass -File tools/start.ps1 -CheckOnly`. Có thể truyền `-Port 3001` để dùng cổng khác; `-NoBrowser -SkipFirewall` dành cho kiểm thử cục bộ.

## Chạy thủ công

```bash
cd bang-online
node server.js          # hoặc: npm start
```

Mở http://localhost:3000. Đổi cổng bằng `PORT=8080 node server.js`.

### Chạy bản thử cơ chế trên Windows

Trong một cửa sổ PowerShell riêng tại thư mục dự án, chạy:

```powershell
$env:BANG_RULES_PREVIEW = '1'
$env:PORT = '3001'
node server.js
```

Mở [127.0.0.1:3001](http://127.0.0.1:3001) trên máy này và đăng ký tài khoản thử. Dùng bốn hồ sơ trình duyệt riêng để tạo và vào cùng một phòng. Có thể đặt số lựa chọn nhân vật thành **1** để vào ván ngay. Tài khoản và phiên đăng nhập của bản thử được lưu riêng.

### Bật Dodge City

`CHAY-GAME.bat` và `node server.js` đều tự nạp `dodge-city.json` trong thư mục game. Chủ phòng tích **Bản mở rộng: Dodge City** ở mục **Tạo phòng** để dùng 114 lá và danh sách 32 nhân vật. Phòng mặc định dùng 80 lá và 17 nhân vật. Launcher phát hiện server còn dùng dữ liệu cũ và hỏi khởi động lại.

**Valley of Shadows** được nạp từ `valley-of-shadow.json` và có ô riêng trong sảnh. Bật riêng Valley of Shadows dùng 96 lá và 25 nhân vật. Bật cả hai mở rộng dùng 130 lá và 40 nhân vật. Ghost tham gia với 0 máu, có thể dùng trang bị và bị Jail. Hết lượt, Ghost tự bỏ bài trên tay cùng các lá đặt trước mặt, trừ chính lá Ghost. Dynamite và phép tính khoảng cách đều bỏ qua ghế Ghost. Ghost đứng ngoài các hiệu ứng cả bàn, kể cả khi tự đánh lá đó. Khi Sheriff bị hạ, chỉ người thực sự còn sống được tính khi xét thắng cho Renegade.

**Annie Versary** có mặt trong danh sách nhân vật của mọi phòng. Annie có 4 máu và có thể dùng một lá bất kỳ trên tay như Bang!. Khi dùng để bắn, lá đó tính vào giới hạn Bang! của lượt và có thể nhận thưởng Bounty nếu bắn trúng.

**Gold Rush** được nạp từ `gold-rush.json`. Tích ô **Bản mở rộng: Gold Rush** khi tạo phòng để thêm 24 lá trong bộ riêng. Khi Sheriff bắt đầu lượt đầu, ba lá được lật tại **Gold Rush Shop**. Túi chữ **G** cạnh mỗi avatar hiển thị vàng công khai và trang bị Gold Rush. Mỗi người có một ô trang bị viền đen. Trang bị mới thay lá đang có trong ô. Wanted đặt dấu Truy nã riêng cạnh thanh máu. Lá viền nâu dùng ngay khi mua. Mỗi lượt chọn có một ứng viên Gold Rush và một lượt đổi riêng cho mỗi nhóm nếu còn ứng viên phù hợp.

Người cầm **Saved!** có thể cứu ngay khi mục tiêu đang chờ phản ứng với đòn tấn công. Lá này chặn 1 sát thương và kết thúc bước phản ứng của mục tiêu. Đòn Aim vẫn gây 1 sát thương còn lại.

Để thử dữ liệu riêng, có thể đặt `$env:BANG_DODGE_CITY_FILE` thành đường dẫn tới tệp JSON. Biến `$env:BANG_GREEN_CARDS_FILE` vẫn được hỗ trợ cho dữ liệu cũ.

Tệp JSON là một mảng khai báo từng loại lá. Mỗi loại có `name` và `copies`. Mỗi phần tử trong `copies` có `suit` (`S`, `H`, `D` hoặc `C`) và `rank` (chuỗi từ `2` đến `10`, hoặc `J`, `Q`, `K`, `A`). Với lá đã có trong bộ gốc, chỉ khai báo `name` và `copies`; những bản trùng cả tên, hạng và chất được bỏ qua. Với loại mới, thêm `effect` và `type` nếu viền là `brown` hoặc `blue`. Màu mặc định là `green` và tệp cần giữ đủ 13 loại, 14 lá viền xanh lá. Lá viền nâu cần bỏ thêm bài dùng `discardCost: true`.

| `effect` | Tham số có thể đặt |
| --- | --- |
| `draw` | `draw` từ 1 đến 3, mặc định 1 |
| `dodge` | `draw` từ 0 đến 3, mặc định 0 |
| `attack` | `maxDistance` giới hạn khoảng cách, hoặc `"weapon"` để dùng tầm súng. `draw` từ 0 đến 3, mặc định 0 |
| `attackAll` | Tấn công lần lượt tất cả người khác |
| `take`, `discard` | `maxDistance` giới hạn khoảng cách |
| `discardAll` | Chọn một lá để bỏ từ từng người chơi khác có bài |
| `heal` | `heal` từ 1 đến 2, mặc định 1 |
| `healOther` | Hồi 1 máu cho một người chơi khác |
| `distanceIn`, `distanceOut` | Trang bị viền xanh dương làm mục tiêu gần hơn hoặc khiến người khác thấy bạn xa hơn 1 |

Khi dùng khoảng cách cố định, `maxDistance` nhận giá trị từ 1 đến 7. Bỏ trường này để chọn mục tiêu ở mọi khoảng cách. Lá xanh lá sẵn sàng từ đầu lượt tiếp theo của người đặt, rồi được bỏ sau khi dùng.

## Chế độ khán giả

Trong phòng chờ, chủ phòng bấm **Thêm bot** để thêm một bot mỗi lần (tổng tối đa 7 ghế, hoặc 8 ghế khi bật Dodge City). Bot tự chọn nhân vật và chơi bài; bấm **Mời ra** cạnh bot để kick giống người chơi. Bot tự đồng ý biểu quyết tạm dừng. Nếu chủ phòng rời đi, quyền chủ phòng chỉ chuyển cho người thật; phòng tự đóng khi không còn người thật.

Bot chờ ít nhất 2 giây giữa các hành động. Chủ phòng có thể bật **Faster Bots** khi tạo phòng hoặc trong cài đặt phòng chờ để bot hành động ở nhịp xử lý kế tiếp của máy chủ.

Trong phòng chờ, bấm **Làm khán giả** hoặc **Tham gia chơi** để đổi chỗ. Chỉ người chơi được tính vào giới hạn 4–7 người bắt đầu ván (4–8 khi bật Dodge City). Người vào phòng giữa trận (hoặc khi đủ ghế) tự vào làm khán giả. Khán giả xem diễn biến trực tiếp, chat và kết quả; bài trên tay, vai trò bí mật và lựa chọn riêng vẫn được ẩn. Khán giả không đánh bài hay biểu quyết tạm dừng. Sau ván, chủ phòng có thể về phòng chờ để mọi người đổi chỗ.

### Kiểm thử khán giả trên trình duyệt

```powershell
npm install
npx playwright install chromium
npm run test:spectator:browser
```

Bài test tự mở Chromium với 6 phiên đăng nhập độc lập và server tạm, kiểm tra đổi sang khán giả trong phòng chờ, vào xem giữa trận, ẩn thông tin bí mật, kết nối lại, chat, cập nhật lượt và rời phòng. Tài khoản test nằm trong thư mục tạm và được dọn sau khi chạy. Ảnh chụp lưu ở `test/shot-spectator-lobby.png` và `test/shot-spectator-midgame.png`. Bài test dùng font dự phòng để chạy độc lập với Google Fonts. Playwright chỉ là công cụ phát triển; chạy game vẫn không cần cài thư viện.

## Chơi với bạn bè

### Deploy cả game lên Render Free

Repo có sẵn [`render.yaml`](render.yaml) để chạy cả giao diện và server trên một địa chỉ HTTPS. Máy nhà không cần bật khi chơi.

1. Đẩy mã mới nhất lên GitHub.
2. Đăng nhập [Render](https://dashboard.render.com/), chọn **New → Blueprint**, kết nối repo `meyyosu/bangonline` và chọn nhánh chứa `render.yaml`.
3. Kiểm tra dịch vụ `bang-online` dùng gói **Free**, vùng **Singapore**, rồi triển khai.
4. Khi dịch vụ báo **Live**, mở địa chỉ `https://<tên-dịch-vụ>.onrender.com` trên trang dịch vụ và gửi cho bạn bè. Tên miền thực tế do Render cấp, có thể khác tên dịch vụ nếu đã có người dùng.

Nếu tạo bằng **New → Web Service**, dùng cùng repo, runtime **Node**, build command `npm ci --omit=dev && npm run build`, start command `node server.js`, health check `/api/health`, gói **Free** và biến `NODE_VERSION=22`, `BANG_RULES_PREVIEW=0`. Server tự đọc `PORT` do Render cấp; không đặt cổng thủ công.

**Khi chưa cấu hình Neon:** Render Free dùng ổ đĩa tạm. Tài khoản và phiên đăng nhập mới tạo trong `data/users.json` và `data/sessions.json` mất khi dịch vụ ngủ, restart hoặc deploy lại; dữ liệu tài khoản trên máy nhà không tự chuyển lên. Phòng/ván đang chơi cũng mất khi server restart vì lưu trong RAM.

**Giữ tài khoản miễn phí bằng Neon:** game hỗ trợ biến môi trường `DATABASE_URL` để lưu tài khoản và phiên đăng nhập trong Neon PostgreSQL thay cho file, qua driver `pg`. Game tự tạo bảng; Render cài thư viện bằng `npm ci --omit=dev && npm run build`. Xem [hướng dẫn thiết lập Neon + Render](docs/neon-setup.md). Khi `/api/health` trả `authStorage: "neon"`, tài khoản và phiên đăng nhập tồn tại qua restart/deploy; phòng chơi vẫn mất. Tài khoản trong file cũ không tự chuyển sang Neon.

Gói Free ngủ sau 15 phút không có lưu lượng vào; lần mở tiếp theo có thể chờ khoảng một phút. Render cũng có thể khởi động lại dịch vụ miễn phí. Xem [giới hạn Render Free](https://render.com/docs/free).

Blueprint tắt tự động deploy để tránh ngắt ván khi đẩy mã mới. Sau khi cập nhật mã và khi không còn ván đang chơi, vào dịch vụ chọn **Manual Deploy → Deploy latest commit**. Nếu tạo Web Service thủ công, đặt **Auto-Deploy = Off** tương tự. Không đưa `data/users.json` hay `data/sessions.json` lên GitHub.

### Các cách kết nối khác

- **Cùng mạng Wi-Fi/LAN:** bạn bè mở `http://<IP-máy-bạn>:3000` (xem IP bằng `ipconfig` trên Windows hoặc `ifconfig`/`ip a` trên macOS/Linux).
- **Qua Internet từ máy nhà:** chạy server rồi mở đường hầm, ví dụ `ngrok http 3000` sau khi thiết lập tài khoản ngrok, sau đó gửi link cho bạn bè. Không dùng Cloudflare Quick Tunnel (`trycloudflare.com`) vì [không hỗ trợ SSE](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) mà game cần để cập nhật thời gian thực.
- **Lâu dài:** deploy lên một dịch vụ chạy Node như Render, Railway, Fly.io hoặc một VPS. Lệnh khởi động là `node server.js`; dịch vụ tự đặt biến `PORT`.

Cách chơi: mỗi người tự đăng ký tài khoản → chủ phòng bấm **Tạo phòng** → bấm **Copy link mời** gửi cho bạn bè (hoặc gửi mã 4 ký tự) → đủ 4–7 người (tối đa 8 khi bật Dodge City) thì chủ phòng bấm **Bắt đầu ván**.

## Tính năng

- Biểu tượng loa ở góc trên bên phải mở thanh âm lượng. Mức 0 tắt tiếng. Trình duyệt nhớ mức đã chọn và bắt đầu phát sau khi bạn tương tác với trang. Server lấy âm thanh MP3 và WAV từ `data/sounds`. Các hiệu ứng có nhiều bản thu chọn ngẫu nhiên mỗi lần phát.

- Rút bài đầu lượt bằng cách bấm chồng bài. Sau 5 giây không rút, server tự rút từ bộ bài kể cả khi tắt timer lượt hoặc mất kết nối; riêng Jesse Jones/Pedro Ramirez có 20 giây. Jesse bấm trực tiếp người chơi có bài đang sáng; Pedro bấm trực tiếp bài bỏ để dùng kỹ năng, không cần menu. Kit Carlson xem 3 lá giữa bàn và có 20 giây chọn 2 lá về tay, lá còn lại bay về bộ bài; người khác chỉ thấy 3 lá úp. Black Jack lật công khai lá thứ hai giữa bàn trong 3 giây rồi thu về tay; nếu là Cơ/Rô sẽ rút thêm 1 lá với animation. Timer lượt bắt đầu sau khi hoàn tất bước rút/chọn/lật bài. Animation thể hiện đúng nguồn và đích; bài bí mật chỉ hiện mặt cho người nhận.
- Đăng ký/đăng nhập (mật khẩu được băm bằng scrypt, lưu trong Neon khi có `DATABASE_URL`, hoặc `data/users.json` khi chạy bằng file)
- Sảnh xem các phòng đang mở; vào phòng bằng mã hoặc link; chủ phòng có thể mời người khác ra
- Cài đặt tại lúc tạo phòng hoặc trong phòng chờ: chủ phòng đặt, đổi, xóa mật khẩu; người vào bằng mã/link cũng phải nhập mật khẩu (thành viên quay lại không cần nhập lại).
- Timer mỗi lượt: mặc định 60 giây, có thể tắt (0) hoặc đặt 10–600 giây. Hết giờ tự bỏ các lá đầu tay cho đủ giới hạn máu rồi kết thúc lượt. Khi chờ phản hồi, timer lượt tạm dừng; mỗi bước phản hồi có cùng thời lượng riêng. Hết giờ phản hồi sẽ tự chịu đòn, rút từ bộ bài hoặc chọn các lá đầu tiên. Timer tiếp tục chạy khi mất kết nối.
- Chọn nhân vật đầu game: chủ phòng đặt số lựa chọn từ 1–4 tại lúc tạo phòng hoặc trong phòng chờ. Mặc định có 3 nhân vật để chọn; đặt 1 là chia ngẫu nhiên; từ 2–4, người chơi chọn lần lượt từ các nhân vật còn lại, không trùng nhau. Timer chọn riêng cho mỗi người, mặc định 60 giây, có thể tắt (0) hoặc đặt 10–600 giây. Hết giờ tự chọn ngẫu nhiên; timer lượt chỉ chạy sau khi mọi người chọn xong. Tải lại trang vẫn tiếp tục bước chọn và giữ nguyên giờ còn lại.
- Cập nhật thời gian thực (Server-Sent Events); tải lại trang hay mất mạng thì vẫn vào lại được ván đang chơi
- Tạm dừng qua biểu quyết: bấm **Tạm dừng**, mọi người khác (kể cả người đã bị loại còn trong phòng) nhận cửa sổ “<người chơi> muốn tạm dừng.” và chọn **Nhất trí** / **Từ chối** trong 10 giây. Một người từ chối hoặc hết giờ không chọn là huỷ. Khi tất cả nhất trí, dừng ván và giữ nguyên đồng hồ lượt/phản hồi/chọn nhân vật trong 60 giây; người yêu cầu có thể bấm **Tiếp tục** bất cứ lúc nào. Hết 60 giây sẽ biểu quyết gia hạn, lặp lại cho đến khi bị từ chối hoặc người yêu cầu tiếp tục. Ván vẫn dừng trong khi biểu quyết gia hạn; biểu quyết lần đầu chưa dừng đồng hồ. Rời phòng sẽ huỷ yêu cầu. Tải lại trang vẫn giữ biểu quyết và thời hạn trên server.
- Bấm **Bật thông báo Windows** để cấp quyền thông báo desktop với hai nút **Nhất trí** / **Từ chối** khi trình duyệt hỗ trợ; bấm nội dung thông báo để quay lại game. Tính năng này cần quyền thông báo và HTTPS hoặc localhost; khi chơi qua địa chỉ LAN/Radmin HTTP vẫn có cửa sổ biểu quyết trong game.
- Chat trong phòng, nhật ký diễn biến ván đấu, chấm xanh báo ai đang online
- Bàn chơi tròn với ghế theo thứ tự người chơi, bài và trang bị hiển thị quanh bàn; có thể thu gọn chat và đổi cỡ thẻ trang bị.
- Khi có đội thắng, màn hình kết quả toàn màn hình tự hiện với tiêu đề chiến thắng/thua cuộc theo người chơi, vai trò và nhân vật của đồng đội (kể cả người đã bị loại). Bấm **Tiếp tục** để xem màn **Danh hiệu** (12 danh hiệu, mỗi cái có 🥇 top 1 và 🥈 top 2), bấm tiếp để xem **Thống kê** chi tiết từng người, rồi bấm **Xem bàn chơi** để xem lại bàn; chủ phòng bấm **Về phòng chờ** để chuẩn bị ván mới.
- Tất cả người chơi đều thấy lá vừa đánh/phản hồi bay từ tay người đánh ra bài bỏ; lá trang bị bay tới khu vực trang bị của người nhận. Mục tiêu có thể chọn được đánh dấu bằng viền avatar vàng nhấp nháy.
- Các lá bỏ bớt cuối lượt bay lần lượt từ tay xuống bài bỏ cho cả bàn cùng thấy, kể cả khi server tự bỏ do hết giờ. Lá xanh/súng bị bỏ cũng đi xuống bài bỏ.
- Countdown hiện ở đầu phòng và ngay khu vực chơi/chọn nhân vật. Bấm bắt đầu sẽ lưu luôn cài đặt đang hiển thị trong phòng chờ.
- Có thể rời phòng giữa ván: người còn sống được tính là bỏ cuộc và bị loại, chủ phòng được chuyển cho người còn lại. Nếu rời trong bước chọn nhân vật, phòng trở về trạng thái chờ.
- Đủ luật bản gốc: 80 lá bài, 16 nhân vật gốc cùng Annie Versary, 4 vai trò, khoảng cách và tầm súng, Dynamite, Jail, Barrel, General Store, Duel, Indians, Gatling, phần thưởng khi hạ Outlaw và hình phạt khi Sheriff giết Deputy

### Một số chỗ đơn giản hoá

- Mặc định nhân vật được chia ngẫu nhiên; có thể bật chọn 1 trong 2–4 trong cài đặt phòng.
- Khi sắp chết, Beer được tự động dùng (Sid Ketchum tự bỏ 2 lá nếu không có Beer).
- Lucky Duke tự động chọn lá có lợi khi rút kiểm tra.
- Phòng chơi lưu trong bộ nhớ: khởi động lại server thì mất các ván đang chơi (tài khoản vẫn còn).

## Cấu trúc

```
server.js        HTTP server: đăng nhập, phòng, realtime, chat
auth-store.js    Lưu tài khoản/phiên bằng Neon hoặc file trên máy
game.js          Toàn bộ luật chơi (độc lập, dễ đọc và sửa)
public/          Giao diện: index.html, style.css, app.js
test/sim.js      Mô phỏng hàng trăm ván ngẫu nhiên để kiểm tra luật (npm test)
test/e2e.js      Kiểm thử giao diện bằng Playwright với 4 trình duyệt
data/            Tự tạo khi chạy: users.json, sessions.json
```

## Phát triển tiếp

Một vài ý tưởng: thêm các bản mở rộng khác, lưu phòng vào file để không mất khi khởi động lại.
