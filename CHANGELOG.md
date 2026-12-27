# Lịch sử thay đổi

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
