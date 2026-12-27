# Lịch sử thay đổi

## 0.3.0 (chưa phát hành)

- Cơ hội cần chú ý: phát hiện cơ hội lâu chưa liên hệ, báo giá chưa phản hồi, thiếu hoặc quá hạn việc, quá ngày dự kiến chốt, đứng một giai đoạn quá lâu, dời hẹn nhiều lần. Dùng quy tắc, không cần AI. Có tạo việc ngay, để sau 7 ngày, báo cảnh báo không đúng.
- Mỗi sáng ngày làm việc lúc 07:30, người phụ trách nhận một thông báo gộp nếu có cơ hội cần chú ý. Trưởng nhóm nhận thêm một thông báo của nhóm.
- Ba ngưỡng cảnh báo chỉnh được trong Quản trị > Cấu hình.
- Cổng MCP: hỏi CRM từ Claude Code hoặc công cụ AI hỗ trợ MCP bằng mã truy cập cá nhân. Có 7 công cụ, chỉ đọc, theo đúng quyền của người dùng, che số điện thoại, email và mã số thuế. Mặc định tắt.
- Quản trị > Kết nối AI: bật tắt cổng, giới hạn số dòng đọc mỗi ngày, thu hồi mã, nhật ký 90 ngày.
- API `GET /dashboard` không còn trường `attention`, thay bằng `GET /risks`.
- Nâng cấp: xem mục Từ 0.2.0 lên 0.3.0 trong `docs/VAN-HANH.md`.

## 0.2.0 (chưa phát hành)

- Giấy phép Apache-2.0 thêm điều kiện giữ dòng ghi công. Trang đăng nhập và thanh bên có dòng nguồn dẫn về kho.
- Trợ lý AI: tóm tắt hồ sơ, gợi ý việc tiếp theo, soạn kịch bản, nhập liệu từ văn bản có bước duyệt. Mặc định tắt.
- Nhiều nhà cung cấp AI, khóa API nhập trên giao diện và mã hóa bằng `AI_SECRET`. Có ngân sách tháng, hạn mức mỗi người, che số điện thoại, email và mã số thuế, tùy chọn không dùng AI theo khách.
- Giá token tự điền với Claude, OpenAI, Gemini, DeepSeek và OpenRouter.
- Trang Tổng quan cho quản lý và nhân viên, mỗi người xem trong phạm vi quyền của mình.
- Mục tiêu tháng theo người, tiến độ trên Tổng quan.
- Bảng quyền trung tâm cho mọi API, từ chối mặc định.
- Sửa lỗi bảo mật: người được chia sẻ khách hàng có thể tự nhận khách về mình; trưởng nhóm khác có thể mở lại cơ hội đã đóng.
- Quét bảo mật tự động cho thư viện, mã nguồn, image Docker và quy trình CI. Image chạy thật không còn npm.
- Khóa AI đã lưu: từ chối bản mã có mã xác thực bị cắt ngắn.
- Khung chờ lấp lánh theo đúng bố cục từng trang, biểu trưng hiện ngay khi mở ứng dụng.
- Dữ liệu demo gồm hai nhóm, sáu nhân viên kinh doanh và sáu tháng số liệu.
- Nhãn cho lead, khách hàng, cơ hội: gắn, lọc, xuất CSV.
- Thiết kế lại giao diện chung: thanh bên sáng, thẻ bo tròn có bóng nhẹ, biểu đồ có trục và chú thích khi rê chuột. Nút tự làm đậm màu thương hiệu khi màu quá nhạt để chữ trắng đọc rõ.
- Trên điện thoại, các bảng danh sách chuyển thành thẻ, menu tự cuộn tới mục đang mở, vùng bấm rộng hơn.
- Danh sách việc không còn bị ép chữ ở màn hình rộng trung bình.
- Nâng cấp: xem mục Từ 0.1.0 lên 0.2.0 trong `docs/VAN-HANH.md`.

## 0.1.0 (chưa phát hành)

- Phiên bản thử nghiệm đầu tiên: lead, khách hàng, cơ hội, báo giá, công việc, nhắc hẹn, báo cáo, phân quyền, cấu hình có phiên bản, nhập/xuất CSV, sao lưu và phục hồi, sự kiện `deal.won`.
- Giao diện: icon cho menu và nút, thanh bên thu gọn được, menu Thêm nhanh, Kanban có màu theo giai đoạn, ảnh đại diện theo tên.
