# API

Địa chỉ gốc `/api`, dữ liệu JSON. Đây là API của giao diện web, có thể thay đổi trước bản 1.0. Danh sách đầy đủ nằm trong `server/modules/`.

## Quy ước

- Đăng nhập bằng `POST /login` với `{email, password}`, phiên giữ trong cookie HttpOnly.
- Yêu cầu ghi phải có header `x-crm-client: 1`.
- Gửi `Idempotency-Key` cho yêu cầu ghi. Gửi lại cùng khóa và nội dung trong 2 ngày sẽ nhận kết quả cũ, không ghi thêm. Các lệnh tạo người dùng, đặt lại mật khẩu và tải tệp không hỗ trợ khóa này.
- Hồ sơ có `version`. Gửi kèm khi sửa. Nếu người khác đã sửa trước, API trả `409` với mã `conflict`.
- Hồ sơ ngoài quyền trả `404`.
- Lỗi có dạng `{code, message}`. `422` là dữ liệu hoặc quy tắc nghiệp vụ không hợp lệ.
- Thời điểm dùng ISO 8601 có múi giờ, ngày dùng `YYYY-MM-DD`.

## Các lệnh chính

| Lệnh | Việc |
|---|---|
| `GET /today?view=me\|team` | Danh sách việc trong ngày |
| `GET, POST /leads`, `PUT /leads/:id` | Lead |
| `POST /leads/:id/assign`, `/convert`, `/disqualify` | Vòng đời lead |
| `GET, POST /companies`, `PUT /companies/:id` | Khách hàng |
| `POST /companies/:id/contacts`, `/shares`, `/transfer` | Người liên hệ, chia sẻ, bàn giao |
| `GET, POST /deals`, `PUT /deals/:id` | Cơ hội |
| `POST /deals/:id/quotes`, `/move`, `/assign`, `/reopen` | Báo giá và giai đoạn |
| `POST /activities` | Ghi trao đổi, kèm `next` để đặt việc tiếp theo |
| `POST /tasks`, `/tasks/:id/complete`, `/reschedule`, `/cancel` | Công việc |
| `GET /targets?month=YYYY-MM` | Mục tiêu tháng của người trong phạm vi. Chỉ quản lý |
| `PUT /targets` | Đặt mục tiêu: `{ month, items: [{ user_id, amount }] }`. `amount` bằng 0 là bỏ mục tiêu |
| `GET /dashboard?owner=&team=` | Tổng quan hiện tại trong phạm vi của người gọi |
| `GET /risks?owner=&team=&limit=` | Cơ hội cần chú ý, tính tại thời điểm gọi: mức, dấu hiệu và lý do. `limit` tối đa 200 |
| `POST /risks/:id/snooze`, `/risks/:id/feedback` | Để sau 7 ngày, báo cảnh báo không đúng. `422` khi cơ hội không còn trong danh sách |
| `GET /reports?from=&to=&owner=` | Báo cáo |
| `POST /imports`, `/imports/:id/commit` | Nhập CSV |
| `GET /exports/companies\|contacts\|leads\|deals` | Xuất CSV |
| `GET, POST /tags`, `PUT /tags/:id` | Danh mục nhãn |
| `PUT /leads\|companies\|deals/:id/tags` | Đặt danh sách nhãn của một hồ sơ, tối đa 8 |

## Trợ lý AI

| Lệnh | Việc |
|---|---|
| `GET /ai/status` | AI có đang bật với tài khoản này không, số lượt đã dùng |
| `POST /ai/runs` | Tạo lượt chạy `summary`, `next_steps`, `script` hoặc `intake`. Bắt buộc có `Idempotency-Key` |
| `GET /ai/runs/:id` | Trạng thái và kết quả. Hỏi lại mỗi giây tới khi khác `running` |
| `GET /ai/runs?kind=&lead_id=` | Kết quả gần nhất của chính mình trên một hồ sơ |
| `POST /ai/runs/:id/apply` | Áp dụng các đề xuất đã chọn trong một giao dịch |
| `POST /ai/runs/:id/feedback` | Hữu ích hoặc chưa đúng |
| `PUT /leads\|companies/:id/ai-opt-out` | Không dùng AI với khách này |
| `GET, PUT /ai/settings`, `GET /ai/usage` | Cài đặt và chi phí, chỉ quản trị |
| `POST /ai/providers`, `PUT, DELETE /ai/providers/:id` | Nhà cung cấp, chỉ quản trị. Khóa API chỉ ghi vào, không đọc ra được |
| `POST /ai/providers/:id/test`, `POST /ai/models` | Gọi thử và tải danh sách model, chỉ quản trị |
| `POST /ai/price` | Tra giá token của một model. `price` là `null` khi không biết chắc, chỉ quản trị |

Chỉ người tạo xem được kết quả của lượt chạy. Lượt của người khác trả `404`.

## Cổng MCP

`POST /mcp` (không nằm dưới `/api`) nhận JSON-RPC theo chuẩn MCP, xác thực bằng `Authorization: Bearer <mã>`. Không giữ phiên, không mở luồng dài. Mã truy cập không dùng được cho `/api`, cookie đăng nhập không dùng được cho `/mcp`.

| Công cụ | Trả về |
|---|---|
| `viec_hom_nay` | Việc quá hạn, việc hôm nay, báo giá chờ phản hồi |
| `tim_ho_so` | Lead, khách hàng, cơ hội khớp từ khóa |
| `danh_sach_co_hoi` | Cơ hội theo bộ lọc |
| `xem_ho_so` | Chi tiết một hồ sơ và trao đổi gần đây |
| `tong_quan` | Số liệu trang Tổng quan |
| `bao_cao` | Báo cáo theo khoảng ngày |
| `co_hoi_rui_ro` | Cơ hội cần chú ý kèm lý do |

Tham số chi tiết nằm trong `server/tools.ts` và được trả về qua `tools/list`. Mỗi mã gọi tối đa 60 lượt mỗi phút, mỗi người đọc tối đa 500 dòng hồ sơ mỗi ngày (chỉnh được).

| Lệnh dưới `/api` | Việc |
|---|---|
| `GET, POST /me/tokens`, `DELETE /me/tokens/:id` | Mã của chính mình. Tạo mã cần mật khẩu, mã chỉ trả về một lần |
| `GET, PUT /mcp/settings` | Bật tắt và giới hạn, chỉ quản trị. Mỗi lần bật cần `acknowledge: true` |
| `GET /mcp/tokens`, `DELETE /mcp/tokens/:id`, `GET /mcp/calls` | Mã của mọi người và nhật ký, chỉ quản trị |

## Sự kiện gửi ra ngoài

Đặt `WEBHOOK_URL` và `WEBHOOK_SECRET` để nhận `deal.won`:

```json
{ "id": "mã sự kiện", "type": "deal.won", "version": 1, "occurred_at": "…", "data": { "deal_id": "…", "closed_at": "…" } }
```

- `x-crm-signature` là `sha256=` cộng HMAC-SHA256 của thân yêu cầu.
- CRM gửi ít nhất một lần, tối đa 6 lần với khoảng chờ tăng dần. Bên nhận phải loại trùng theo `id`.
- Cơ hội được mở lại rồi thắng lần nữa sẽ tạo sự kiện mới.
- Khi `WEBHOOK_URL` trống, sự kiện được đánh dấu bỏ qua và không gửi bù sau này.
