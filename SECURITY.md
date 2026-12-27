# Bảo mật

Không báo lỗ hổng qua issue công khai. Hãy dùng chức năng "Report a vulnerability" trong mục Security của kho GitHub. Người duy trì cần bật chức năng này trước khi công khai kho.

Mô tả phiên bản, các bước tái hiện và ảnh hưởng. Không đính kèm dữ liệu khách hàng thật.

Phiên bản được hỗ trợ: bản phát hành mới nhất.

## Quét tự động

Quy trình [security.yml](.github/workflows/security.yml) chạy khi có thay đổi mã và mỗi thứ Hai:

| Phần | Công cụ | Chặn khi |
|---|---|---|
| Thư viện | OSV-Scanner, `npm audit` | OSV có lỗ hổng bất kỳ, `npm audit` từ mức cao |
| Giấy phép | license-checker | Giấy phép ngoài danh sách cho phép |
| Lộ khóa | Gitleaks | Có khóa trong mã hoặc lịch sử Git |
| Mã nguồn | Semgrep, CodeQL | Semgrep có phát hiện; CodeQL ghi vào mục Security của kho |
| Image Docker | Trivy | Lỗ hổng cao hoặc nghiêm trọng đã có bản vá, cấu hình Docker sai |
| Quy trình CI | actionlint, zizmor | Có phát hiện |
| Thực hành của dự án | OpenSSF Scorecard | Không chặn, chỉ chấm điểm |

CodeQL, Scorecard và phần kiểm thư viện mới trong pull request chỉ chạy khi kho công khai. Dependabot đề xuất bản cập nhật hằng tuần.

Bỏ qua một phát hiện thì phải ghi lý do ngay tại chỗ bỏ qua.
