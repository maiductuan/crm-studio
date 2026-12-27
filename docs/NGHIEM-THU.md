# Đối chiếu kịch bản nghiệm thu

Đối chiếu với mục 8 của `CRM-Implementation-Plan.md`, phiên bản 0.1.0.

| Mã | Trạng thái | Bằng chứng |
|---|---|---|
| T01 | Tự động | `tests/data.test.ts`, tệp `tests/fixtures/leads-7-2-1.csv` |
| T02 | Tự động | `tests/data.test.ts` |
| T03 | Tự động | `tests/sales.test.ts`, gồm 5 yêu cầu đồng thời |
| T04 | Tự động | `tests/sales.test.ts`, gồm trường hợp dời hẹn khi việc nhắc đã vào hàng đợi |
| T05 | Tự động | `tests/sales.test.ts` |
| T06 | Tự động | `tests/access.test.ts` |
| T07 | Tự động | `tests/access.test.ts`, gồm đường dẫn, tìm kiếm, báo cáo, cảnh báo trùng, xuất tệp và các lệnh ghi |
| T08 | Tự động | `tests/data.test.ts`, so nội dung từng bảng |
| T09 | Một phần | Đổi số giai đoạn, thời hạn nhắc và hoàn tác đã kiểm tra trên một bản cài. Chưa dựng hai bản cài song song |
| T10 | Tự động | `tests/sales.test.ts` |
| T11 | Một phần | Nâng cấp 0.1.0 lên 0.2.0 đã kiểm tra tự động (T32). Chưa diễn tập và ghi thời gian phục hồi |
| T12 | Tự động | CI cài từ bản sao kho sạch bằng Docker Compose, tạo quản trị viên, sao lưu và phục hồi (đạt lần đầu 27-12-2026) |
| T13 | Một phần | Mã không gọi dịch vụ ngoài, phông chữ nằm trong gói cài. Chưa thử trên máy ngắt mạng |
| T14 | Một phần | Phục hồi hồ sơ, tệp, quyền và lịch hẹn đã kiểm tra tự động. Chưa diễn tập chuyển máy |
| T15 | Chưa làm | Cần chạy khi có kho Git và image phát hành |

## Phiên bản 0.2.0

Đối chiếu với mục 8 của [KE-HOACH-V0.2.md](KE-HOACH-V0.2.md). Các bài về AI dùng máy chủ giả lập.

| Mã | Trạng thái | Bằng chứng |
|---|---|---|
| T16, T17 | Tự động | `tests/tags.test.ts` |
| T18 đến T29 | Tự động | `tests/ai.test.ts`, phần che dữ liệu thêm ở `tests/lib.test.ts` |
| T30 | Tự động và trình duyệt | `tests/ai.test.ts`. Trên trình duyệt, thẻ HTML hiện dạng chữ ở màn hình duyệt và trong lịch sử |
| T31 | Chưa làm | Chưa gọi nhà cung cấp AI thật nào. Bộ mẫu và lệnh `npm run eval:ai` đã sẵn sàng |
| T32 | Tự động | `tests/upgrade.test.ts`. Chưa diễn tập thủ công |

Chưa đo được chất lượng câu trả lời, thời gian chờ và chi phí thật. Không bật với dữ liệu khách thật trước khi T31 đạt.

Kiểm thử tải và đo thời gian cài đặt 30 phút chưa thực hiện.

## Phiên bản 0.3.0

Đối chiếu với mục 10 của [KE-HOACH-V0.3.md](KE-HOACH-V0.3.md). T42 đến T45 thuộc các phần chưa làm.

| Mã | Trạng thái | Bằng chứng |
|---|---|---|
| T33 | Tự động và so sánh một lần | `tests/mcp.test.ts`. So 148 cặp trả lời API trước và sau khi tách truy vấn trên dữ liệu demo, không khác biệt (27-12-2026) |
| T34 | Tự động | `tests/mcp.test.ts` |
| T35 đến T37 | Tự động | `tests/risks.test.ts` |
| T38 đến T41 | Tự động | `tests/mcp.test.ts` |
| T46 | Một phần | Phục hồi bản sao lưu demo 0.2.0 vào 0.3.0 và dùng thử đạt. Nâng cấp từ 0.1.0 tự động ở `tests/upgrade.test.ts` |

Claude Code 2.1.358 kết nối được tới cổng (`claude mcp list` báo Connected). Các công cụ mới được gọi bằng yêu cầu MCP trực tiếp, chưa thử một cuộc hỏi đáp thật qua Claude Code hay công cụ AI khác.
