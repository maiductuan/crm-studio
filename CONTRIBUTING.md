# Đóng góp

1. Mở issue mô tả vấn đề trước khi làm thay đổi lớn.
2. Giữ thay đổi trong một mô-đun khi có thể. Thay đổi hành vi cần kèm kiểm thử và tài liệu.
3. Chạy `npm test`, `npm run typecheck` và `npm run build` trước khi gửi pull request.

Quy tắc của mã nguồn:

- Mọi truy vấn hồ sơ phải dùng điều kiện trong `server/access.ts`. API mới cần kiểm thử truy cập ngoài quyền.
- Thao tác ghi đi qua `mutate` để có giao dịch và chống gửi lặp.
- Không sửa migration đã phát hành, hãy thêm tệp mới. Khóa ngoại khai báo `deferrable` để công cụ phục hồi hoạt động.
- Không viết điều kiện theo tên khách hàng. Dùng cấu hình, mô-đun tùy chọn hoặc bộ kết nối.
- Hình trong `docs/images/` chụp từ dữ liệu demo (`npm run dev -- --seed`). Thay đổi giao diện đáng kể thì chụp lại.
- Không đưa dữ liệu khách hàng thật, khóa hay log vận hành vào issue, mã hoặc kiểm thử.

Đóng góp được nhận theo giấy phép của dự án (Apache-2.0, Điều 5, kèm điều kiện bổ sung trong `LICENSE`). Không gỡ dòng ghi công trong `web/src/credit.tsx`.
