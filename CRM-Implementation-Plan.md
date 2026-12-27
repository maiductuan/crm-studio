# Kế hoạch xây dựng CRM mã nguồn mở, tự triển khai cho từng doanh nghiệp

**Bản đề xuất 2.0 · 27/12/2026 · Dùng cho quản lý sản phẩm, đội phát triển và đội triển khai**

## 1. Quyết định sản phẩm

**Định hướng** — Xây mới một CRM mã nguồn mở hoàn chỉnh. Một doanh nghiệp có thể tải mã nguồn, tự dựng trên máy chủ của mình, sử dụng đầy đủ quy trình bán hàng, sao lưu, nâng cấp và chuyển sang nhà cung cấp khác. Bản tiêu chuẩn không yêu cầu tài khoản của nhà phát triển, khóa kích hoạt hay phí trên mỗi người dùng.

Mỗi khách hàng nhận một bản triển khai độc lập. Đội sản phẩm duy trì một mã nguồn chung, một lịch phát hành và một bộ kiểm thử hồi quy. Khác biệt giữa khách hàng được xử lý bằng cấu hình có phiên bản, mô-đun tùy chọn hoặc bộ kết nối riêng.

**Phân khúc nên thử đầu tiên** — Công ty dịch vụ B2B bán theo dự án, ưu tiên công ty phát triển phần mềm hoặc agency có 5–30 người tham gia bán hàng. Tìm đơn vị đang theo dõi khách bằng bảng tính và nhiều kênh liên hệ, thường xuyên phải gửi báo giá rồi hẹn trao đổi lại. Đây là giả thuyết để kiểm chứng với khách hàng, chưa có số liệu để kết luận về nhu cầu thị trường.

**Lời hứa cho khách hàng đầu tiên** — Mỗi sáng nhân viên biết phải liên hệ ai, đã trao đổi gì và cần làm gì tiếp. Trưởng nhóm nhìn thấy báo giá bị bỏ quên và có thể bàn giao khách khi nhân viên nghỉ.

### Phần công khai, phần riêng tư và doanh thu

| Nội dung | Cách phân phối |
|---|---|
| Sản phẩm tiêu chuẩn | Mở toàn bộ mã frontend, backend, worker, báo cáo, phân quyền, API, lược đồ dữ liệu và các tính năng chuẩn phát triển về sau |
| Công cụ tự triển khai | Công khai Dockerfile, Compose, cấu hình mẫu, hướng dẫn nâng cấp, sao lưu, phục hồi, dữ liệu giả lập và bộ kiểm thử |
| Dữ liệu và vận hành của từng khách | Tách khỏi kho công khai. Bao gồm tệp, thông tin người dùng, cấu hình thật, bí mật, log và bản sao lưu |
| Tích hợp đặt riêng | Thống nhất quyền sở hữu, bàn giao, tái sử dụng và công bố bằng hợp đồng. Chỉ đưa phần tổng quát vào dự án khi có quyền và đã loại thông tin riêng |
| Dịch vụ tùy chọn | Thu phí triển khai, chuyển dữ liệu, đào tạo, hạ tầng, trực hỗ trợ, nâng cấp và phát triển theo yêu cầu |

Ví dụ, một agency tự cài bản tiêu chuẩn có thể nhập danh sách khách, chia việc cho 20 nhân viên và xem báo cáo mà không phụ thuộc dịch vụ trả phí của đội dự án. Khi cần chuyển dữ liệu lịch sử hoặc tích hợp phần mềm kế toán nội bộ, agency có thể thuê đội dự án thực hiện. Nếu kết thúc hợp đồng vận hành, bàn giao dữ liệu, cấu hình, tài liệu và quyền quản trị để khách tiếp tục chạy.

### Lựa chọn giấy phép trước lần phát hành đầu tiên

> **Đã chốt ngày 27-12-2026:** Apache-2.0 kèm điều kiện giữ dòng ghi công, xem `LICENSE`.

**Đề xuất Apache-2.0** vì ưu tiên doanh nghiệp dễ tích hợp và giữ riêng phần tùy chỉnh. Giấy phép cho phép sửa đổi, phân phối và khai thác thương mại. Một công ty khác cũng có thể bán dịch vụ hosting hoặc phân phối bản sửa đổi mà không cần công khai mã sửa đổi theo giấy phép này. Khi phân phối lại, cần kèm giấy phép, đánh dấu tệp đã sửa và bảo lưu thông báo liên quan theo Điều 4, bao gồm nội dung ghi công từ NOTICE nếu áp dụng. Giấy phép không tự cấp quyền dùng thương hiệu của dự án để quảng bá dịch vụ bên thứ ba.

Nếu chủ dự án muốn người dùng qua mạng có thể nhận mã nguồn tương ứng của phiên bản đã sửa đổi mà họ sử dụng, hãy cân nhắc AGPL-3.0 trước khi phát hành. Điều 13 đặt nghĩa vụ này cho phiên bản sửa đổi có hỗ trợ tương tác từ xa. Nghĩa vụ hướng tới người dùng tương tác qua mạng, không mặc nhiên yêu cầu đăng lên GitHub hay gửi thay đổi về dự án gốc.

**Trước khi công khai** — Xác nhận chủ sở hữu và quyền phát hành mã, rà giấy phép của thư viện, font, biểu tượng và tài nguyên đi kèm. Chốt giấy phép, đưa nguyên văn vào LICENSE, bổ sung thông báo cần thiết và nêu rõ điều kiện nhận đóng góp. Tách chính sách thương hiệu khỏi giấy phép mã nguồn.

Tham khảo [Apache License 2.0, Điều 2–6](https://www.apache.org/licenses/LICENSE-2.0), [Open Source Initiative về Apache-2.0](https://opensource.org/license/apache-2.0) và [AGPL-3.0, Điều 13](https://opensource.org/license/agpl-3.0).

### So sánh các hướng

| Nhóm | Nghiệp vụ quyết định giá trị | Phần việc phát sinh sớm | Đề xuất |
|---|---|---|---|
| Dịch vụ B2B theo dự án | Bám sát cơ hội, báo giá, lịch hẹn, bàn giao sau chốt | Lịch sử báo giá và nhiều đầu mối tại một công ty | Thử đầu tiên |
| Phân phối B2B | Bán lại cho đại lý, lịch chăm sóc, đơn hàng | Bảng giá, tồn kho, công nợ, đồng bộ ERP | Ưu tiên nếu đã có đối tác và API nghiệp vụ |
| Bán lẻ qua chat | Gom hội thoại, chia khách, lên đơn | Đồng bộ nhiều kênh, vận chuyển, trạng thái đơn | Tách thành hướng sản phẩm riêng khi có khách cam kết |
| Dịch vụ theo lịch | Quản lý lịch hẹn và khách quay lại | Lịch nhân sự, tài nguyên, đổi/hủy và nhắc hẹn | Chọn khi có đối tác cho thử lịch thực |

**Cách kiểm chứng trong hai tuần đầu** — Phỏng vấn 3–5 doanh nghiệp có thể tiếp cận. Ưu tiên bên có người chịu trách nhiệm kinh doanh, cung cấp được mẫu dữ liệu đã ẩn danh và đồng ý dành 2 tuần cho nhóm dùng thử. Chỉ chốt phân khúc khi ít nhất hai doanh nghiệp gặp cùng vấn đề và một bên nhận thử với tiêu chí cụ thể. Nếu khách chỉ sẵn sàng dùng khi có tích hợp, đưa một tích hợp bắt buộc vào kế hoạch và giảm phạm vi tính năng tương ứng.

## 2. Khảo sát trước khi viết code

Chọn 10 trường hợp gần nhất, gồm cả khách mua, khách từ chối và khách bị quên. Nhờ người đang phụ trách mở công cụ họ dùng và thao tác lại một trường hợp từ đầu đến cuối. Dùng dữ liệu đã ẩn danh cho bản mẫu.

| Cần quan sát | Câu hỏi cần trả lời | Đầu ra để phát triển |
|---|---|---|
| Tiếp nhận | Khách đến từ đâu? Ai thấy đầu tiên? | Nguồn dữ liệu và cách nhập ưu tiên |
| Phân công | Khi hai người cùng nhận một khách, ai xử lý? | Quy tắc gán và bàn giao |
| Liên hệ | Sau cuộc gọi, nhân viên ghi gì và đặt lịch ở đâu? | Trường bắt buộc và thao tác nhanh |
| Bỏ sót | Lần gần nhất quên khách là khi nào? Vì sao? | Bộ lọc cần có ở màn hình đầu tiên |
| Kết quả | Dấu hiệu nào xác nhận bán thành công? Ai xác nhận? | Điều kiện đóng và cách tính báo cáo |

Ghi lại số khách chưa có người phụ trách, số lịch hẹn quá hạn và thời gian cập nhật sau một lần liên hệ. Đây là mốc so sánh khi chạy thử. Nếu dữ liệu cũ không đủ, đo thủ công trong 5 ngày làm việc đầu tiên.

**Điều kiện chuyển sang phát triển** — Người trực tiếp sử dụng có thể đi qua một ca thành công và một ca bị bỏ lỡ trên bản phác thảo. Đã xác định ai nhập dữ liệu, ai chịu trách nhiệm tiếp theo và báo cáo nào sẽ thay được bảng tính hiện tại.

## 3. Quy trình bán hàng mẫu

Ví dụ minh họa xuyên suốt là một agency nhận yêu cầu làm website từ công ty An Phú. Các mốc thời gian dưới đây là cấu hình gợi ý để chạy demo.

| Bước | Thao tác của người dùng | Phản hồi của CRM |
|---|---|---|
| 1. Tiếp nhận | Nhập tên, số điện thoại hoặc email, nguồn, nhu cầu | Cảnh báo trùng và đưa yêu cầu chưa giao vào danh sách chờ |
| 2. Phân công | Trưởng nhóm giao cho Lan | Lan nhận việc gọi lần đầu. Quá hạn thì hiện trên màn hình trưởng nhóm |
| 3. Xác minh | Lan ghi nhận nhu cầu, đầu mối, thời gian dự kiến | Khi đủ điều kiện, liên kết hoặc tạo công ty, người liên hệ và cơ hội. Giữ nguyên nguồn và lịch sử |
| 4. Gửi báo giá | Lan nhập giá trị, phiên bản và ngày gửi | Chuyển cơ hội sang Đã báo giá. Đề xuất hẹn lại sau 2 ngày làm việc, cho phép đổi ngày |
| 5. Theo sát | Khách xin lùi một tuần | Ghi lý do, thay ngày hẹn, loại nhắc cũ. Trưởng nhóm vẫn thấy tuổi của báo giá |
| 6. Chốt | Lan ghi nhận hợp đồng đã ký hoặc lý do mất | Thắng thì tạo việc bàn giao. Thua thì đóng các việc bán hàng còn mở và giữ lịch sử |
| 7. Mua tiếp | An Phú hỏi thêm dịch vụ bảo trì | Tạo cơ hội mới, dùng lại công ty và đầu mối. Giữ nguyên kết quả dự án website |

**Tách ba loại trạng thái** để báo cáo không bị đếm trùng.

- Yêu cầu tiềm năng (lead) đi qua Mới → Đang liên hệ → Đủ điều kiện hoặc Loại. Có lý do khi loại. Một lead chỉ chuyển đổi một lần.
- Cơ hội (deal) đi qua Khảo sát → Đề xuất → Đã báo giá → Đàm phán → Thắng hoặc Thua. Có thể bỏ qua bước theo cấu hình. Việc mở lại yêu cầu quyền quản lý và lý do.
- Công việc (task) có trạng thái Mở, Hoàn thành hoặc Hủy. Quá hạn được tính theo thời điểm hiện tại và hạn hoàn thành.

Cơ hội đang mở phải có người phụ trách. Nếu thiếu việc tiếp theo, cơ hội xuất hiện ngay trong bộ lọc “Chưa có lịch”. Việc hoàn thành một cuộc gọi và đặt lịch mới nằm trên cùng một biểu mẫu.

## 4. Phạm vi phiên bản đầu

| Ưu tiên | Mô-đun | Bàn giao cụ thể |
|---|---|---|
| P0 | Việc hôm nay | Quá hạn, đến hạn hôm nay, chưa có lịch, báo giá chờ phản hồi. Có thể gọi, ghi chú và hẹn lại từ danh sách |
| P0 | Khách hàng | Công ty, người liên hệ, nguồn, chủ sở hữu, tra cứu, lịch sử liên hệ, cảnh báo trùng |
| P0 | Tiếp nhận | Tạo nhanh, nhập CSV có xem trước, phân công, chuyển đổi hoặc loại có lý do |
| P0 | Cơ hội và báo giá | Kanban và danh sách, giá trị, ngày dự kiến chốt, lịch sử giai đoạn, số và phiên bản báo giá, liên kết tài liệu, kết quả |
| P0 | Công việc và nhắc hẹn | Giao việc, đổi hẹn, thông báo trong ứng dụng, bàn giao khi đổi người phụ trách |
| P0 | Quản lý | Danh sách ngoại lệ, giá trị cơ hội theo giai đoạn, thắng/thua, lý do mất, lọc theo thời gian và nhân viên |
| P0 | Quản trị triển khai | Người dùng, nhóm, quyền, cấu hình quy trình, nhật ký thay đổi, nhập/xuất có kiểm soát, sao lưu và phục hồi |
| P1 | Tích hợp | Một kênh tạo khách hoặc đồng bộ hệ thống đang dùng theo nhu cầu có xác nhận. Đưa vào P0 nếu cần để chạy thử |
| P1 | Hỗ trợ bán hàng | Mẫu báo giá PDF, duyệt chiết khấu, nhắc gia hạn, email, tóm tắt lịch sử bằng AI có người kiểm tra |
| P2 | Sản phẩm mở rộng | Hộp thư đa kênh, ứng dụng di động riêng, trình thiết kế automation, dự báo doanh số, cổng khách hàng |

**Ranh giới MVP** — Theo dõi báo giá đã gửi và kết quả hợp đồng. Soạn hợp đồng, ký số, xuất hóa đơn, kho, kế toán và điều phối dự án nằm ngoài phạm vi ban đầu. Sau khi thắng, CRM lưu người nhận bàn giao và tham chiếu tới hồ sơ ở hệ thống đích nếu có.

### Phân quyền mặc định

| Vai trò | Phạm vi | Quyền chính |
|---|---|---|
| Nhân viên kinh doanh | Hồ sơ được giao hoặc được chia sẻ | Cập nhật, tạo lịch, ghi kết quả. Không xuất hàng loạt theo mặc định |
| Trưởng nhóm | Nhóm mình phụ trách | Phân công, bàn giao, mở lại cơ hội, xem báo cáo nhóm |
| Giám đốc kinh doanh | Toàn doanh nghiệp | Xem báo cáo và chi tiết. Xuất dữ liệu theo quyền riêng |
| Quản trị khách hàng | Người dùng và cấu hình | Quản lý tài khoản, vai trò, pipeline. Quyền xem dữ liệu nghiệp vụ được cấp riêng |
| Kỹ thuật triển khai | Phiên hỗ trợ được khách cho phép | Giới hạn thời gian, ghi nhật ký thao tác, thu hồi quyền sau phiên |

## 5. Đóng gói và triển khai theo từng doanh nghiệp

### Các phần dùng chung và phần được phép thay đổi

| Lớp | Ví dụ | Cách bảo trì |
|---|---|---|
| Lõi CRM | Khách hàng, cơ hội, lịch, quyền, báo cáo chuẩn | Một kho mã, bộ kiểm thử chung, phiên bản phát hành có ghi chú |
| Cấu hình từng khách | Tên giai đoạn, nguồn, trường bổ sung, thời hạn nhắc, ngày làm việc, thương hiệu | Cấu hình có phiên bản, kiểm tra hợp lệ, cho xem trước và hoàn tác |
| Mô-đun tùy chọn | Duyệt báo giá, chăm sóc định kỳ | Bật theo khách, công bố phiên bản lõi tương thích |
| Bộ kết nối | Đồng bộ website, ERP hoặc tổng đài | Tách ánh xạ dữ liệu và tài khoản kết nối theo khách, có thử lại và đối soát |
| Yêu cầu đặc thù | Quy trình phê duyệt nhiều cấp chỉ một khách dùng | Tách phạm vi, chi phí, người bảo trì và kiểm thử nâng cấp trước khi nhận |

Ví dụ, khách A cần 5 giai đoạn và nhắc sau 2 ngày, khách B cần 7 giai đoạn và nhắc sau 3 ngày. Cả hai dùng cùng bản phát hành. Nếu B yêu cầu phê duyệt trước khi gửi báo giá, triển khai thành mô-đun tùy chọn. Tránh rải điều kiện theo tên khách trong mã nguồn và duy trì nhánh riêng lâu dài.

### Ranh giới mỗi bản cài

Mỗi doanh nghiệp có địa chỉ truy cập, ứng dụng, tiến trình xử lý nền, cơ sở dữ liệu, nơi lưu tệp, thông tin xác thực và bản sao lưu riêng. Hạ tầng vật lý có thể dùng chung nếu thỏa thuận cho phép. Ưu tiên khả năng tự cài đặt. Đội dự án có thể nhận vận hành trên cloud nếu khách chọn dịch vụ này. Với khách yêu cầu cài tại chỗ, xác nhận trước bên phụ trách máy chủ, cập nhật, truy cập hỗ trợ và khôi phục.

Sổ theo dõi triển khai chỉ cần mã khách, môi trường, phiên bản ứng dụng, phiên bản cơ sở dữ liệu, mô-đun bật, lần sao lưu và phục hồi thử gần nhất, đầu mối phụ trách. Không lưu mật khẩu hoặc dữ liệu khách hàng trong sổ này.

### Cài đặt từ kho mã công khai

1. Chọn phiên bản có gắn thẻ, đọc yêu cầu tài nguyên và tải gói phát hành. Có hướng dẫn tự build image từ mã nguồn và cách dùng image dựng sẵn cùng phiên bản.
2. Tạo cấu hình từ `.env.example`, sinh khóa riêng, đặt tên miền và nơi lưu dữ liệu bền vững. Cấu hình phát triển chỉ dùng dữ liệu giả. Cấu hình vận hành tắt debug và yêu cầu kết nối HTTPS.
3. Dùng Docker Compose khởi chạy web, worker, scheduler và PostgreSQL. Cung cấp cách lưu tệp cục bộ mặc định và tùy chọn kho tệp S3. Không cần dịch vụ AI, SMTP hay tài khoản cloud để hoàn thành luồng chuẩn.
4. Chạy migration, tạo quản trị viên đầu tiên bằng thao tác một lần, kiểm tra sức khỏe các tiến trình. Không phát hành tài khoản mặc định có mật khẩu dùng chung.
5. Tạo một lead, giao việc, thử nhắc lịch rồi xuất dữ liệu. Sao lưu cả cơ sở dữ liệu và tệp đính kèm, phục hồi sang máy thứ hai và kiểm tra kết quả.

Bản thử đặt mục tiêu một kỹ sư chưa tham gia dự án có thể cài trên máy sạch đã có Docker và Compose trong 30 phút, sau khi tải image. Đo thời gian thực tế, ghi lại bước bị vướng và sửa hướng dẫn trước khi công bố mốc này.

### Quy trình đưa một khách hàng lên hệ thống

1. **Khảo sát** — Chốt người quyết định, quy trình, báo cáo, số người dùng, khối lượng dữ liệu, cách đăng nhập, nơi cài và tiêu chí nhận bàn giao.
2. **Dựng bản thử** — Cài bản phát hành chuẩn, nhập cấu hình, tạo vai trò, dùng dữ liệu mẫu và vô hiệu hóa thông báo ra bên ngoài.
3. **Chạy thử chuyển dữ liệu** — Gán mã nguồn cho từng dòng, chuẩn hóa, xem trước trùng/lỗi, đối chiếu số khách, số cơ hội và tổng giá trị theo tiền tệ. Không tự gộp bản ghi mơ hồ.
4. **Nghiệm thu nghiệp vụ** — Nhân viên và trưởng nhóm tự thao tác các ca mẫu. Ghi rõ lỗi chặn vận hành, yêu cầu thay đổi và người quyết định.
5. **Chuyển chính thức** — Chụp bản sao dữ liệu gốc, chốt mốc ngừng nhập hệ thống cũ, chuyển phần phát sinh, đối soát và chỉ định một nơi nhập liệu chính. Nếu sai quyền hoặc lệch dữ liệu chưa giải thích được, dừng chuyển và quay về quy trình cũ. Đối chiếu mọi thay đổi phát sinh trước khi mở lại.
6. **Vận hành** — Đào tạo theo vai trò, công bố kênh hỗ trợ, rà soát hằng ngày trong tuần đầu, đo lại sau hai tuần. Bàn giao hướng dẫn xuất dữ liệu và đầu mối xử lý sự cố.

**Bài thử chi phí triển khai khách thứ hai** — Giao tài liệu cho một kỹ sư chưa từng dựng bản cài đầu tiên. Yêu cầu dựng bản B, cấu hình 7 giai đoạn, nhập 100 khách mẫu và đổi thời hạn nhắc. Ghi riêng giờ thao tác, giờ chờ và số lần cần nhờ đội phát triển. Dùng kết quả để ước lượng phí khởi tạo cho khách có cùng quy trình.

**Nâng cấp** — Chạy kiểm thử trên hai bộ cấu hình khác nhau. Thử đổi cấu trúc dữ liệu trên bản sao, xác nhận phương án quay lui và lịch bảo trì. Nâng cấp một bản cài thử trước khi chia đợt cho các khách khác. Nếu thay đổi dữ liệu không tương thích ngược, chuẩn bị phương án phục hồi và đối soát các giao dịch mới trước khi triển khai.

## 6. Kiến trúc cho đội xây mới

**Phương án khởi điểm** — Một ứng dụng nguyên khối chia mô-đun (modular monolith), một quy trình build, cùng gói cài đặt cho mọi khách. Tách tiến trình web, worker và scheduler khi chạy. Mỗi mô-đun có nghiệp vụ và kiểm thử riêng. Chỉ tách thành dịch vụ độc lập khi có yêu cầu đo được về tải, cách ly hoặc vòng đời phát hành.

| Thành phần | Công nghệ đề xuất | Phạm vi |
|---|---|---|
| Web | Vue 3, TypeScript, Inertia | Giao diện responsive, bảng dữ liệu, Kanban, biểu mẫu |
| Backend | Laravel | Nghiệp vụ, kiểm tra quyền, tác vụ nền, lịch chạy, API tích hợp |
| Dữ liệu | PostgreSQL | Quan hệ chính, lịch sử thay đổi, chỉ mục tìm kiếm. Trường tùy chỉnh có định nghĩa kiểu và kiểm tra giá trị |
| Tác vụ nền | Hàng đợi dùng cơ sở dữ liệu lúc đầu | Nhập CSV, nhắc hẹn, đồng bộ. Đo thời gian chờ trước khi thêm Redis |
| Tệp và vận hành | Kho tệp riêng theo khách, Docker, CI/CD | Dựng bản cài lặp lại được, theo dõi lỗi và tình trạng worker |

Lựa chọn trên giả định đội có năng lực PHP/Vue. Nếu đội đã chuẩn hóa .NET, Java hoặc Node.js, giữ công nghệ đội vận hành tốt và áp dụng cùng cách chia mô-đun. Quyết định ở tuần 1 sau khi dựng thử màn hình danh sách, biểu mẫu và một tác vụ nền.

### Kho mã và cơ chế mở rộng

| Vị trí dự kiến | Trách nhiệm |
|---|---|
| `app/Modules/`, `resources/js/` | Quy tắc nghiệp vụ theo mô-đun và màn hình web |
| `database/`, `tests/` | Migration, dữ liệu giả lập và kiểm thử có thể chạy trên máy cá nhân |
| `extensions/examples/` | Một mẫu tích hợp chạy được, không yêu cầu dịch vụ trả phí |
| `deploy/`, `compose.yaml`, `.env.example` | Dựng môi trường phát triển và mẫu triển khai độc lập |
| `docs/`, `README.md` | Cài nhanh, vận hành, API, nâng cấp, xử lý lỗi, hướng dẫn tiếng Việt và tiếng Anh |
| `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` | Giấy phép, đóng góp, kênh báo lỗi bảo mật riêng và lịch sử thay đổi |

**Ví dụ mở rộng đầu tiên** — Khi cơ hội chuyển sang Thắng, CRM ghi sự kiện `deal.won` sau khi kết quả được lưu thành công, dùng cơ chế outbox để gửi lại nếu cần. Bộ kết nối nhận mã sự kiện, mã cơ hội và thời điểm đóng để tạo yêu cầu bàn giao. Xử lý lặp theo mã sự kiện. Khi tắt bộ kết nối, chức năng chốt cơ hội vẫn hoạt động. Công bố lược đồ, phiên bản và ví dụ kiểm thử. Giữ khóa kết nối bên ngoài kho mã.

**Cách quản lý đóng góp** — Chỉ định người duy trì từng mô-đun, yêu cầu thay đổi có kiểm thử và hướng dẫn nếu ảnh hưởng người dùng. CI chạy kiểm thử, kiểm tra migration, rà thông tin bí mật và giấy phép phụ thuộc. Người duy trì duyệt trước khi hợp nhất. Sự cố bảo mật tiếp nhận qua kênh riêng. Không đính kèm thông tin khách hàng thật trong issue hay pull request.

### Mô hình dữ liệu cần thống nhất trước khi chia đội

| Nhóm bảng gợi ý | Quy tắc nghiệp vụ chính |
|---|---|
| users, teams, memberships, roles, permissions | Tách quyền hành động và phạm vi đọc. Tài khoản bị khóa vẫn được tham chiếu trong lịch sử |
| companies, contacts, company_contacts | Một công ty có nhiều đầu mối. Email hoặc số điện thoại trùng là tín hiệu rà soát |
| leads, lead_sources | Lưu nguồn gốc, chủ sở hữu, trạng thái, lý do loại và tham chiếu sau chuyển đổi |
| pipelines, stages, deals, deal_contacts | Một công ty có nhiều cơ hội. Mỗi cơ hội có một giai đoạn hiện tại, một người phụ trách, giá trị và tiền tệ |
| deal_stage_history, quote_versions | Theo dõi thời gian ở từng bước, ai thay đổi và các phiên bản báo giá. Không cộng các phiên bản thành nhiều cơ hội |
| activities, tasks, reminders | Phân biệt tương tác đã xảy ra và việc cần làm. Đổi hạn hoặc đóng việc phải vô hiệu hóa nhắc cũ |
| custom_fields, settings, audit_logs | Quản lý cấu hình và thay đổi có thể truy vết. Không ghi bí mật vào nhật ký |
| import_batches, import_rows, external_refs | Lưu kết quả từng dòng và khóa đối chiếu để nhập lại an toàn |

**Ba nguyên tắc triển khai**

1. Chuyển lead trong một giao dịch. Nếu người dùng bấm hai lần, trả lại cùng kết quả. Khi chọn khách cũ, liên kết đúng hồ sơ và giữ lịch sử trước chuyển đổi.
2. Lưu thay đổi giai đoạn và lịch sử cùng nhau. Chỉ kích hoạt tác vụ nền sau khi giao dịch thành công. Worker kiểm tra lại trạng thái và phiên bản lịch trước khi gửi nhắc.
3. Tính báo cáo theo múi giờ doanh nghiệp. MVP dùng một loại tiền tệ mặc định cho mỗi bản cài. Nếu cho phép nhiều loại tiền, hiển thị riêng từng loại cho đến khi có quy tắc quy đổi.

## 7. Nhân sự và lộ trình 12 tuần

**Giả định để ước lượng** — 1 PO/BA, 1 tech lead kiêm backend, 2 backend, 2 frontend, 1 QA toàn thời gian, UX và DevOps mỗi vai trò nửa thời gian. Tương đương 8 người toàn thời gian, khoảng 96 người-tuần nếu duy trì đủ 12 tuần. Một khách thí điểm, một quy trình bán hàng, dữ liệu CSV, một ngôn ngữ, web responsive. Chưa tính tích hợp ERP hai chiều, cài đặt trong mạng nội bộ phức tạp hoặc chuyển dữ liệu lịch sử lớn.

| Thời gian | Phụ trách chính | Việc bàn giao | Điều kiện qua mốc |
|---|---|---|---|
| Tuần 1–2 | PO/BA, UX, lead | Khảo sát, chốt khách thử, phác thảo 3 màn hình, mẫu dữ liệu, phân quyền. Dựng CI và 2 bản cài thử | Khách đi qua 2 kịch bản mẫu. Đội triển khai được cùng một bản build cho A và B |
| Tuần 3–4 | Nhóm dữ liệu, nhóm bán hàng | Đăng nhập, phân quyền, tiếp nhận, gán người, hồ sơ, lịch sử, việc hôm nay | Demo nhận 1 khách, giao việc, gọi, hẹn lại, quản lý thấy việc quá hạn |
| Tuần 5–6 | Nhóm bán hàng, QA | Chuyển đổi lead, pipeline, lịch sử giai đoạn, báo giá, thắng/thua, bàn giao | Một khách có 2 cơ hội độc lập. Hoàn tất được toàn bộ ca An Phú |
| Tuần 7–8 | Nhóm dữ liệu, nhóm triển khai | Nhập CSV, rà trùng, báo cáo, cấu hình theo khách, nhắc lịch tự động, audit | Đối soát dữ liệu mẫu, đổi cấu hình B mà A không đổi. Không còn lỗi chặn luồng chính |
| Tuần 9–10 | QA, DevOps, đại diện khách | Thử chuyển dữ liệu, nghiệm thu người dùng, kiểm thử tải theo quy mô đã khảo sát, phục hồi, đào tạo | Khách ký xác nhận kết quả thử. Có phương án quay lui đã diễn tập |
| Tuần 11–12 | PO, đội hỗ trợ, trưởng nhóm sales | Chạy thật với một nhóm, xử lý lỗi, đo hiệu quả, dựng lại bản cài thứ hai từ tài liệu | Quyết định mở rộng, sửa và thử lại hoặc thu hẹp phạm vi |

Nếu lịch bị ép, hoãn báo cáo nâng cao, giao diện kéo thả và tùy biến sâu. Giữ kiểm thử quyền, đối soát dữ liệu và phục hồi. Ước lượng lại cuối tuần 2 khi đã biết dữ liệu và yêu cầu riêng. Mốc 12 tuần là mục tiêu hoàn tất thử nghiệm đầu tiên.

### Mốc phát hành mã nguồn mở

Mốc 12 tuần vẫn dành cho chạy thử. Phân công một người duy trì bản phát hành, dành thời gian viết tài liệu và kiểm thử cài đặt ngay trong mỗi sprint. Ước lượng lại cuối tuần 2. Nếu thiếu năng lực, hoãn tính năng tùy chọn.

| Mốc | Bàn giao bổ sung | Điều kiện đạt |
|---|---|---|
| Tuần 1–2 | Cấu trúc kho, quy tắc đóng góp, đề xuất giấy phép, Compose, CI | Có thể dựng bản khung từ bản sao kho sạch, không dùng kho riêng hay khóa của đội |
| Tuần 3–6 | v0.1 thử nghiệm, kịch bản demo, README, tài liệu API | Một người ngoài nhóm phát triển tự chạy ca bán hàng mẫu |
| Tuần 7–10 | v0.2 beta, hướng dẫn nâng cấp, bộ kết nối mẫu, kênh báo lỗi | Nâng cấp từ v0.1 giữ nguyên dữ liệu mẫu. Đã rà quyền phát hành và tài nguyên đi kèm |
| Tuần 11–12 | Bản ứng viên phát hành, nhật ký thay đổi và kết quả nghiệm thu | Chạy thử trên hai cấu hình. Chỉ phát hành công khai khi chủ dự án chốt giấy phép và phạm vi công bố |

Sau thử nghiệm, chỉ gắn v1.0 khi quy trình cài mới, nâng cấp, phục hồi và bàn giao đều được kiểm chứng. Công bố phạm vi hỗ trợ phiên bản, quy trình sửa lỗi và chính sách thay đổi API.

### Backlog có thể đưa vào sprint đầu

| Mã | Người nhận | Việc cần làm | Bằng chứng hoàn thành |
|---|---|---|---|
| CRM-01 | PO/BA | Phỏng vấn và chọn đối tác thí điểm | 10 ca ẩn danh, quy trình hiện tại, người duyệt và chỉ số ban đầu |
| CRM-02 | UX + frontend | Phác thảo Việc hôm nay, Hồ sơ khách, Pipeline | Nhân viên tự hoàn tất ca nhận khách và hẹn lại trên mẫu |
| CRM-03 | Lead + backend | Chốt mô hình dữ liệu, vòng đời và quyền | Sơ đồ dữ liệu, ma trận quyền, ví dụ chuyển trạng thái hợp lệ và bị từ chối |
| CRM-04 | DevOps + lead | Dựng pipeline build và hai môi trường thử | Cùng phiên bản, khác cấu hình và dữ liệu. Có thể dựng lại từ đầu |
| CRM-05 | Backend + QA | Dựng đăng nhập, vai trò và kiểm tra quyền trên hồ sơ mẫu | Nhân viên A không xem được hồ sơ ngoài quyền qua API |
| CRM-06 | Frontend + backend | Làm luồng tạo khách → giao việc → xem lịch ở mức tối giản | Một ca chạy xuyên giao diện, máy chủ và cơ sở dữ liệu thử |
| CRM-07 | QA + BA | Chuẩn bị dữ liệu thử và tiêu chí nghiệm thu | Bộ CSV sạch, trùng, lỗi và danh sách kết quả mong đợi |
| CRM-08 | PO + lead | Chốt phạm vi thử và ước lượng lại | Danh sách P0, phần loại trừ, rủi ro, người phụ trách và lịch demo |

Các đầu việc mã nguồn mở trong sprint đầu bổ sung cho CRM-03, CRM-04 và CRM-07.

- **OSS-01 · PO và lead** — Chốt giấy phép đề xuất, danh mục phụ thuộc và phân định phần mã thuộc khách hàng.
- **OSS-02 · DevOps** — Kiểm thử cài từ bản sao kho sạch trong CI, có cấu hình mẫu và cách tạo quản trị viên.
- **OSS-03 · Người duy trì** — Viết README, hướng dẫn đóng góp, cách báo lỗi riêng tư và điều kiện phát hành.
- **OSS-04 · QA** — Tạo dữ liệu mô phỏng, nhờ một kỹ sư khác tự cài và ghi nhận thời gian, điểm vướng.

Trong tuần đầu, chạy song song khảo sát, phác thảo và dựng môi trường. Sau khi thống nhất mô hình dữ liệu và quyền, hoàn thành CRM-05 và CRM-06. Mỗi tuần demo một quy trình có thể thao tác. Mỗi ticket được giao cho AI coding agent cần có đầu vào mẫu, phạm vi mô-đun, tiêu chí kiểm thử và người review.

## 8. Kịch bản nghiệm thu trước khi đưa dữ liệu thật vào

| Mã | Thao tác kiểm thử | Kết quả mong đợi |
|---|---|---|
| T01 | Nhập một tệp có 10 dòng gồm 7 dòng hợp lệ khác nhau, 2 dòng trùng rõ ràng, 1 dòng lỗi | Xem trước đúng 7/2/1. Sau xác nhận chỉ có 7 hồ sơ mới. Nhập lại cùng tệp không tạo thêm bản sao |
| T02 | Hai khách có cùng tên, khác số và email | Không tự gộp khách chỉ vì trùng tên |
| T03 | Bấm lưu hai lần hoặc gửi lại sau khi mạng chập chờn | Một lần ghi nhận, một lịch hẹn tương ứng |
| T04 | Đặt hẹn 09h hôm sau, dời sang 15h | Không nhắc theo lịch cũ. Hoàn thành việc thì hết cảnh báo |
| T05 | Hai người cùng sửa một bản ghi cũ | Có thông báo xung đột, thay đổi mới hơn không bị ghi đè âm thầm |
| T06 | Bàn giao một khách có lịch hẹn đang mở rồi khóa tài khoản cũ | Người mới thấy đúng lịch, lịch sử giữ tên người thực hiện, tài khoản cũ hết quyền truy cập |
| T07 | Mở hồ sơ ngoài phạm vi qua đường dẫn trực tiếp, tìm kiếm, báo cáo và xuất tệp | Không lộ chi tiết, tên gợi ý hoặc số tổng ngoài quyền |
| T08 | Khôi phục bản sao lưu sang môi trường thử | Đối chiếu số hồ sơ, quan hệ và lịch sử mẫu. Tắt gửi thông báo thật khi thử |
| T09 | Cài A và B cùng phiên bản, khác số giai đoạn và thời hạn nhắc. Tạo cùng mã khách ở hai bản cài | Dữ liệu, tác vụ nền, tệp và báo cáo chỉ xuất hiện đúng nơi. Đổi quy trình B không ảnh hưởng A |
| T10 | Tạo 3 cơ hội, 1 thắng, 1 thua, 1 mở. Cơ hội thắng có 2 phiên bản báo giá | Tỷ lệ thắng là 50%. Tổng giá trị thắng chỉ lấy giá trị chốt của một cơ hội |
| T11 | Nâng cấp bản cài thử có cấu hình đặc thù, sau đó diễn tập phục hồi | Cấu hình, quyền và số liệu khớp trước/sau. Có ghi nhận thời gian phục hồi |
| T12 | Dựng lại từ mã nguồn công khai trên máy sạch | Không cần gói nội bộ, tài khoản của đội hay khóa bản quyền. Một người mới chạy được luồng tiêu chuẩn |
| T13 | Sau khi cài, tắt mọi kết nối đến dịch vụ của đội và AI bên ngoài | Đăng nhập nội bộ, nhận khách, báo giá, nhắc trong ứng dụng và báo cáo vẫn hoạt động |
| T14 | Khách chuyển từ dịch vụ vận hành sang máy chủ tự quản | Khôi phục đúng hồ sơ, tệp đính kèm, quyền và lịch hẹn. Chỉ máy chủ mới gửi nhắc sau chuyển đổi |
| T15 | Kiểm tra mã nguồn phát hành, lịch sử Git và image | Không chứa dữ liệu khách, khóa thật hay log sản xuất. Đã kèm các thông báo giấy phép cần thiết |

## 9. Đo hiệu quả khi chạy thử

Các ngưỡng dưới đây là mục tiêu đề xuất để thống nhất với khách sau khi có số liệu gốc. Báo cáo cả số tuyệt đối và tỷ lệ. Nếu mẫu quá nhỏ, kéo dài thời gian quan sát.

| Chỉ số | Cách tính | Mục tiêu ban đầu |
|---|---|---|
| Độ phủ lịch chăm sóc | Cơ hội mở có việc tiếp theo chưa quá hạn / tổng cơ hội mở, chụp cuối ngày | Ít nhất 90% vào cuối tuần thử thứ hai |
| Tỷ lệ trễ hẹn | Việc liên hệ trễ hoặc chưa làm khi hết hạn / tổng việc liên hệ đến hạn trong kỳ, loại việc đã hủy trước hạn | Giảm ít nhất 20% tương đối so với mốc ban đầu. Nếu ban đầu bằng 0, duy trì 0 |
| Tốc độ cập nhật | Trung vị thời gian ghi kết quả cuộc gọi và đặt hẹn tiếp theo trên cùng kịch bản | Không quá 60 giây |
| Mức sử dụng | Nhân viên có cập nhật nghiệp vụ ít nhất 4 trong 5 ngày làm việc / số nhân viên tham gia đủ 5 ngày | Ít nhất 80% |
| Tỷ lệ thắng | Số cơ hội thắng / số cơ hội thắng và thua theo ngày đóng. Mẫu số 0 thì hiển thị chưa có dữ liệu | Theo dõi dài hạn, chưa dùng để kết luận sau hai tuần |

Để tránh làm đẹp số liệu bằng cách liên tục dời lịch, lưu hạn gốc, lịch sử đổi hẹn và lý do. Tách giá trị cơ hội thắng, doanh thu ghi nhận và tiền đã thu. MVP chỉ báo cáo giá trị cơ hội thắng.

**Quyết định sau thử nghiệm** — Chỉ mở rộng khi không còn lỗi nghiêm trọng về quyền hoặc dữ liệu, đối soát khớp, nhóm sử dụng đạt mục tiêu và lịch chăm sóc được cải thiện hoặc duy trì mức đã tốt. Nếu nhân viên vẫn dùng bảng tính riêng, quan sát từng thao tác bị vướng trước khi bổ sung mô-đun.

## 10. Kinh doanh dịch vụ trên sản phẩm mã nguồn mở

**Mô hình đề xuất** — Miễn phí tải và tự vận hành bản chuẩn. Khách tự chi trả máy chủ và dịch vụ bên thứ ba do họ chọn. Đội dự án bán công triển khai, hạ tầng được quản lý, tùy biến và cam kết thời gian hỗ trợ. Báo giá tách riêng chi phí ban đầu và chi phí định kỳ. Khi hợp đồng dịch vụ hết hạn, bản cài tự quản vẫn hoạt động.

| Hạng mục | Cách tính đề xuất | Cần chốt trong phạm vi |
|---|---|---|
| Khởi tạo | Phí một lần | Khảo sát, cấu hình, số đợt nhập dữ liệu, đào tạo và nghiệm thu |
| Vận hành | Phí theo tháng hoặc năm cho từng bản cài | Máy chủ, sao lưu, giám sát, cập nhật, giờ hỗ trợ và thời gian phản hồi |
| Tùy biến | Báo giá theo gói việc | Quy trình riêng, tích hợp, tiêu chí nhận, chi phí duy trì khi nâng cấp |
| Cài tại chỗ | Tách gói triển khai và bảo trì | Bên quản lý hạ tầng, quyền truy cập, lịch nâng cấp, kiểm tra phục hồi và bàn giao dữ liệu |

- **Chi phí xây lõi** = tổng của các khoản (số người-tuần từng vai trò × chi phí mỗi người-tuần tương ứng), cộng hạ tầng phát triển và kiểm thử. Dùng chi phí thực tế của đội để lập ngân sách.
- **Chi phí trực tiếp mỗi khách/tháng** = hạ tầng riêng + dịch vụ tính theo mức dùng + giờ hỗ trợ và nâng cấp quy đổi + phần bảo trì mô-đun riêng.
- **Đóng góp định kỳ mỗi khách** = phí định kỳ trừ chi phí trực tiếp. Theo dõi riêng lãi/lỗ triển khai và chi phí phát triển lõi.
- **Khả năng lặp lại** — Đo số giờ dựng bản cài thứ hai, số dòng mã phải sửa riêng và thời gian cập nhật cả hai bản. Mục tiêu cho khách cùng phân khúc là triển khai quy trình chuẩn bằng cấu hình mà không sửa lõi.

Bổ sung vào ngân sách chung phần thời gian duyệt đóng góp, bảo trì phiên bản, viết hướng dẫn và xử lý lỗi cộng đồng. Theo dõi số lượt cài thành công trong các buổi thử tự nguyện, thời gian tự cài, số yêu cầu dịch vụ đủ điều kiện và tỷ lệ chuyển thành hợp đồng. Mặc định tắt thu thập dữ liệu sử dụng.

### Bốn việc cần quyết định trong buổi khởi động

1. Ai là PO có quyền chốt phạm vi và doanh nghiệp nào có thể cho quan sát quy trình bán hàng trong tuần này?
2. Ai sở hữu việc vận hành bản cài sau bàn giao và khách đầu tiên có yêu cầu hạ tầng riêng nào?
3. Đội sẽ demo ca bán hàng nào cuối tuần 2, ai xác nhận đạt và báo cáo nào phải khớp với dữ liệu gốc?
4. Ai duyệt quyền phát hành, giấy phép, thương hiệu và ai chịu trách nhiệm duy trì phiên bản công khai?
