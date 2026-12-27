# Vận hành

## Các tiến trình

| Tiến trình | Việc | Nếu dừng |
|---|---|---|
| `web` | Giao diện và API | Không truy cập được |
| `worker` | Nhập CSV, tạo nhắc hẹn, gửi sự kiện | Việc nằm chờ, tự chạy tiếp khi bật lại |
| `scheduler` | Tìm lịch đến hạn, dọn phiên hết hạn | Nhắc hẹn đến trễ |
| `db` | PostgreSQL | Không truy cập được |

Màn hình Quản trị > Hệ thống cho biết tiến trình nào đang chạy và việc nào lỗi. `GET /api/health` dùng cho giám sát bên ngoài.

## Cài mới

1. Sao chép `.env.example` thành `.env`. Sinh `POSTGRES_PASSWORD` bằng `openssl rand -hex 24`. Đặt `APP_URL=https://crm.congty.vn` và `APP_DOMAIN=crm.congty.vn`.
2. Trỏ DNS về máy chủ, mở cổng 80 và 443.
3. `docker compose --profile https up -d --build`. Caddy tự xin chứng chỉ. Nếu đã có reverse proxy riêng, bỏ `--profile https` và trỏ proxy vào `127.0.0.1:3000`.
4. Tạo quản trị viên đầu tiên bằng lệnh trong README. Lệnh in mật khẩu tạm một lần và chỉ chạy được khi chưa có quản trị viên. Bỏ `--business` nếu quản trị viên không được xem dữ liệu kinh doanh.
5. Đăng nhập, tạo nhóm và người dùng, chỉnh quy trình trong Quản trị > Cấu hình.

Ứng dụng từ chối khởi động ở chế độ vận hành nếu `APP_URL` không dùng HTTPS, trừ localhost.

Để chạy hai doanh nghiệp trên một máy, dùng hai thư mục, hai tệp `.env` và `docker compose -p <tên>`. Khi đó đổi cổng `127.0.0.1:3000` của bản thứ hai và dùng chung một reverse proxy bên ngoài.

## Sao lưu

```sh
mkdir -p backups
docker compose run --rm tools node server/cli/backup.ts /backups/2027-01-15
```

Thư mục kết quả gồm dữ liệu tại một thời điểm nhất quán, tệp đính kèm và `manifest.json` chứa số dòng cùng mã kiểm tra. Bản sao lưu chứa dữ liệu khách hàng và mã băm mật khẩu: hãy mã hóa và cất ngoài máy chủ. Đặt lệnh này vào cron hằng ngày.

## Phục hồi

Chỉ phục hồi vào cơ sở dữ liệu trống. Lệnh kiểm tra mã, nạp dữ liệu, đối chiếu số dòng từng bảng rồi nâng lược đồ lên bản hiện tại. Nếu có sai lệch, toàn bộ thao tác nạp được hủy.

```sh
docker compose up -d db
docker compose run --rm tools node server/cli/restore.ts /backups/2027-01-15
docker compose --profile https up -d
```

Khi thử phục hồi, để trống `WEBHOOK_URL` để không gửi sự kiện ra ngoài. Khi chuyển hẳn sang máy mới, dừng `worker` và `scheduler` ở máy cũ trước khi sao lưu lần cuối. Mọi người phải đăng nhập lại và tạo lại mã kết nối công cụ AI sau phục hồi.

Không chạy lệnh phục hồi trên bản cài đang dùng. Hãy phục hồi sang máy khác theo định kỳ để chắc chắn bản sao lưu dùng được.

## Nâng cấp

1. Đọc `CHANGELOG.md`, sao lưu và thử trên một bản phục hồi.
2. Lấy mã phiên bản mới, chạy `docker compose --profile https up -d --build`. Migration chạy trước khi web khởi động.
3. Nếu lỗi: dừng dịch vụ, lấy lại mã phiên bản cũ, phục hồi bản sao lưu vào cơ sở dữ liệu trống. Migration không tự quay lui.

### Từ 0.1.0 lên 0.2.0

- Migration 002 chỉ thêm bảng và cột, không sửa hồ sơ cũ. Bản sao lưu 0.1.0 phục hồi được thẳng vào 0.2.0.
- Trợ lý AI tắt sau khi nâng cấp. Không dùng AI thì không cần cấu hình gì thêm.
- Muốn dùng AI thì thêm `AI_SECRET` vào `.env` rồi chạy lại `docker compose --profile https up -d`.

### Từ 0.2.0 lên 0.3.0

- Migration 004 chỉ thêm bảng. Bản sao lưu 0.1.0 và 0.2.0 phục hồi được thẳng vào 0.3.0.
- Cổng MCP tắt sau khi nâng cấp.
- Cảnh báo cơ hội chạy ngay với ngưỡng mặc định: 14 ngày chưa liên hệ, 30 ngày ở một giai đoạn, dời một việc 3 lần. Lần quét đầu có thể báo nhiều cơ hội cũ. Chỉnh ở Quản trị > Cấu hình.
- Dùng reverse proxy riêng thì chuyển cả `/mcp` tới `web`. Cấu hình Caddy kèm theo đã chuyển mọi đường dẫn.

## Cơ hội cần chú ý

Danh sách trên Tổng quan và Hôm nay luôn tính lại khi mở trang, nên cơ hội đã xử lý biến mất ngay. Riêng thông báo do lượt quét 07:30 mỗi ngày làm việc gửi, theo múi giờ doanh nghiệp, mỗi người một thông báo gộp mỗi ngày, trưởng nhóm có thêm một thông báo của nhóm. Cần `scheduler` và `worker` đang chạy; khởi động trễ trong ngày thì vẫn quét bù.

Để sau hoặc báo không đúng đều ẩn cơ hội 7 ngày. Cơ hội hiện lại sớm hơn khi có dấu hiệu mới hoặc đổi người phụ trách.

## Kết nối công cụ AI (MCP)

1. Vào Quản trị > Kết nối AI, đọc phần rủi ro rồi bật.
2. Mỗi nhân viên mở menu tài khoản > Kết nối công cụ AI, tạo mã 30 hoặc 90 ngày, rồi chạy lệnh cài hiện trên màn hình.

Cần biết trước khi bật:

- CRM không kiểm soát công cụ của nhân viên gửi dữ liệu đi đâu. Hãy quy định công cụ nào được dùng.
- Ghi chú của khách có thể chứa câu lệnh cài bẫy AI. CRM chỉ cho đọc, nhưng công cụ của nhân viên có thể còn quyền ở nơi khác như email.
- Tên khách và nội dung trao đổi không được che.
- Dùng HTTPS khi truy cập từ máy khác, vì mã đi kèm từng yêu cầu.

Mã mất hiệu lực khi hết hạn, bị thu hồi, đổi hoặc đặt lại mật khẩu, khóa tài khoản, hoặc phục hồi từ bản sao lưu. Đổi vai trò có hiệu lực ngay ở lượt gọi kế tiếp. Nghi lộ mã thì thu hồi ở Quản trị > Kết nối AI; tắt cổng sẽ chặn mọi mã.

## Trợ lý AI

### Bật lần đầu

1. Sinh khóa mã hóa bằng `openssl rand -hex 32`, đặt vào `AI_SECRET` trong `.env` và khởi động lại. Bản chạy thử `npm run dev` tự sinh khóa này trong `.data/ai-secret`.
2. Người phụ trách pháp lý xem lại điều khoản của nhà cung cấp và nghĩa vụ khi chuyển dữ liệu cá nhân ra nước ngoài.
3. Vào Quản trị > Trợ lý AI > Thêm nhà cung cấp. Chọn mẫu, dán khóa API, chọn model. Giá token tự điền với Claude, OpenAI, Gemini, DeepSeek và OpenRouter; nhà cung cấp khác thì nhập tay. Giá sai thì ngân sách tính sai, nên hãy đối chiếu với trang của nhà cung cấp.
4. Bấm **Kiểm tra**. Lệnh này gọi thật một câu ngắn, không chứa dữ liệu khách hàng, và có thể tốn một khoản rất nhỏ không tính vào ngân sách trong CRM.
5. Đặt ngân sách tháng và số lượt mỗi người, rồi bấm **Bật AI** và xác nhận đã rà soát.

Đặt thêm hạn mức chi tiêu ở trang quản lý của nhà cung cấp. Ngân sách trong CRM dựa trên giá đã lưu, không phải hóa đơn thật.

Giá lấy từ bảng công khai của LiteLLM trên GitHub, riêng OpenRouter lấy từ chính OpenRouter. Máy chủ CRM chỉ tải bảng về, không gửi khóa hay dữ liệu, và nhớ trong 6 giờ. Hãng đổi giá thì giá đã lưu **không tự đổi theo**: mở Sửa và bấm **Lấy giá mới nhất**. DeepSeek tính theo mức giờ cao điểm. Máy chủ không ra được Internet thì nhập tay.

### Nhà cung cấp

| Mẫu | Cách kết nối | Ghi chú |
|---|---|---|
| Claude | SDK chính thức | Opus 5.6 yêu cầu nhà cung cấp lưu dữ liệu 30 ngày |
| OpenAI, Gemini, OpenRouter | API Chat Completions | Dùng kiểu JSON theo khuôn. Với OpenRouter, tùy model |
| DeepSeek | API Chat Completions | Dùng kiểu JSON tự do |
| Ollama hoặc máy chủ nội bộ | API Chat Completions | Không cần khóa, dữ liệu ở lại trong mạng của bạn |
| Khác | API Chat Completions | Cần địa chỉ gốc, ví dụ kết thúc bằng `/v1` |

Các mẫu mới được thử với máy chủ giả lập, chưa thử với dịch vụ thật. Bấm **Kiểm tra** trước khi bật. Nếu báo sai khuôn, đổi kiểu JSON hoặc model.

Báo **không dùng được model này** nghĩa là model đã ngừng, sai tên hoặc tài khoản chưa được mở. Nút **Kiểm tra** hiện kèm lời giải thích của nhà cung cấp. Ví dụ, `gemini-2.5-flash-lite` chỉ còn mở cho tài khoản đã dùng dòng 2.5 từ trước; tài khoản mới dùng `gemini-3.5-flash-lite`. Model có trong danh sách tải về chưa chắc tài khoản của bạn đã gọi được.

Địa chỉ phải dùng `https://`, trừ máy trong mạng nội bộ. Khi CRM chạy trong Compose, `localhost` là chính container của CRM, nên hãy dùng địa chỉ IP nội bộ của máy chạy Ollama.

Có thể lưu nhiều nhà cung cấp, mỗi lúc dùng một. CRM không tự chuyển sang nhà cung cấp khác khi lỗi. Mỗi lần chuyển phải xác nhận rà soát lại vì dữ liệu tới một nơi nhận mới.

### Khóa API và `AI_SECRET`

- Khóa API được mã hóa trước khi lưu. Giao diện và nhật ký chỉ có 4 ký tự cuối.
- Bản sao lưu chứa khóa API đã mã hóa, không chứa `AI_SECRET`. Cất `AI_SECRET` ở nơi khác với bản sao lưu.
- Mất hoặc đổi `AI_SECRET` thì khóa đã lưu không đọc được nữa, AI ngừng hoạt động và phần còn lại của CRM vẫn chạy. Nhập lại khóa API để dùng tiếp.
- Nghi lộ khóa: thu hồi ở trang của nhà cung cấp trước, rồi nhập khóa mới.

### Dữ liệu gửi đi

Số điện thoại, email và mã số thuế được thay bằng ký hiệu trước khi gửi. Tên người, tên công ty và nội dung trao đổi **vẫn được gửi**, số viết bằng chữ có thể lọt qua. Khách không đồng ý thì đánh dấu **Không dùng AI với khách này** trên lead hoặc khách hàng.

Văn bản dán vào không được lưu. Kết quả AI bị xóa sau 90 ngày (chỉnh được), đề xuất chưa duyệt bị xóa sau 7 ngày.

### Đo chất lượng AI

`npm run eval:ai` chạy 60 mẫu tự soạn với một nhà cung cấp thật và ghi báo cáo vào `.data/eval-*.md`. **Lệnh này tốn tiền.** Không có `--yes` thì lệnh chỉ in số yêu cầu và mức trần.

| Biến môi trường | Ý nghĩa |
|---|---|
| `EVAL_KIND` | `anthropic`, hoặc bỏ trống cho API Chat Completions |
| `EVAL_BASE_URL` | Địa chỉ gốc, bắt buộc khi không dùng `anthropic` |
| `EVAL_MODEL`, `EVAL_KEY` | Tên model và khóa API |
| `EVAL_JSON` | `schema` (mặc định) hoặc `object` |
| `EVAL_PRICE_IN`, `EVAL_PRICE_OUT` | USD trên một triệu token |
| `EVAL_MAX_USD` | Trần chi phí, mặc định 5 |

```sh
npm run eval:ai            # xem trước, không gọi AI
npm run eval:ai -- --yes   # chạy thật
```

Phần nhập liệu được chấm tự động. Tóm tắt và kịch bản cần người đọc và đánh dấu trong báo cáo. Ngưỡng đạt ở mục 8 của [KE-HOACH-V0.2.md](KE-HOACH-V0.2.md).

## Phân quyền

| Vai trò | Phạm vi xem | Ghi chú |
|---|---|---|
| Nhân viên kinh doanh | Hồ sơ mình phụ trách hoặc được chia sẻ | Không đổi người phụ trách |
| Trưởng nhóm | Hồ sơ của thành viên nhóm mình dẫn dắt, lead chưa giao | Cần được đánh dấu Trưởng nhóm trong nhóm |
| Giám đốc kinh doanh | Toàn doanh nghiệp | |
| Quản trị | Người dùng, cấu hình | Dữ liệu kinh doanh cần cấp riêng |
| Hỗ trợ kỹ thuật | Toàn doanh nghiệp, chỉ xem | Bắt buộc có hạn, mọi yêu cầu được ghi nhật ký |

Trang Tổng quan theo đúng phạm vi trên: nhân viên thấy số của mình, trưởng nhóm thấy cả nhóm, giám đốc thấy toàn công ty.

| Thao tác | Nhân viên | Trưởng nhóm | Giám đốc | Quản trị | Hỗ trợ |
|---|---|---|---|---|---|
| Xem, sửa hồ sơ | Của mình, được chia sẻ | Thêm hồ sơ của nhóm | Tất cả | Khi được cấp quyền xem kinh doanh | Chỉ xem |
| Đổi người phụ trách, bàn giao khách | Không | Trong nhóm | Có | Bàn giao toàn bộ hồ sơ của một người | Không |
| Mở lại cơ hội đã đóng | Không | Trong nhóm | Có | Khi được cấp quyền xem kinh doanh | Không |
| Đặt mục tiêu tháng | Chỉ xem của mình | Cho thành viên, không cho chính mình | Cho mọi người | Khi được cấp quyền xem kinh doanh | Chỉ xem |
| Nhập CSV | Không | Có | Có | Khi được cấp quyền xem kinh doanh | Không |
| Xuất CSV | Khi được cấp riêng | Khi được cấp riêng | Khi được cấp riêng | Cần cả hai quyền riêng | Không |
| Tạo, sửa nhãn dùng chung | Không | Có | Có | Có | Không |
| Người dùng, nhóm, cấu hình, AI, nhật ký | Không | Không | Không | Có | Không |

- Người được chia sẻ khách hàng xem và sửa được khách đó cùng các cơ hội của khách, nhưng không chuyển khách sang người khác, không chia sẻ tiếp, không mở lại cơ hội đã đóng của nhóm khác.
- Người phụ trách khách hàng xem và sửa được mọi cơ hội của khách đó, kể cả khi cơ hội do người khác phụ trách.
- Quản trị viên có thể tự cấp cho mình quyền xem dữ liệu kinh doanh. Việc này được ghi trong nhật ký. Chỉ giao vai trò Quản trị cho người đáng tin.
- Quyền của từng API khai báo ở `server/policy.ts`. API chưa khai báo thì máy chủ không khởi động.

## Mục tiêu tháng

Mục tiêu tính theo giá trị cơ hội thắng trong tháng, đặt cho từng người ở trang Tổng quan. Mục tiêu nhóm và công ty là tổng của các thành viên. Tháng đã qua không sửa được. Mọi lần sửa đều ghi nhật ký.

## Xử lý lỗi

- **Không thấy nhắc hẹn**: kiểm tra `scheduler` và `worker` trong Quản trị > Hệ thống.
- **Đăng nhập xong quay lại màn hình đăng nhập**: `APP_URL` dùng `https://` nhưng đang truy cập bằng `http://`.
- **Không thấy khối Trợ lý AI**: AI đang tắt, khóa API không đọc được, hoặc tài khoản không có quyền xem dữ liệu kinh doanh.
- **AI báo hết ngân sách dù chi phí thấp**: mỗi lượt giữ trước mức tối đa, trả lại phần thừa khi xong. Lượt không rõ đã bị tính tiền hay chưa thì tính theo mức giữ.
- **Công cụ AI báo mã không hợp lệ**: cổng MCP đang tắt, mã hết hạn hoặc đã bị thu hồi. CRM cố ý trả cùng một câu cho mọi trường hợp.
- **Báo thử quá nhiều lần**: giới hạn tự hết sau 15 phút, hoặc khởi động lại `web`.
