<div align="center">

<img src="web/public/icon.svg" alt="" width="72" height="72">

# CRM Studio

**CRM mã nguồn mở tích hợp trợ lý AI, tự triển khai, cho công ty dịch vụ B2B bán theo dự án.**

Mỗi sáng nhân viên biết phải liên hệ ai, đã trao đổi gì và cần làm gì tiếp.<br>
AI tóm tắt hồ sơ, gợi ý bước tiếp theo và biến đoạn chat với khách thành dữ liệu CRM.<br>
Quản lý thấy ngay tháng này đạt bao nhiêu, cơ hội nào đang bị bỏ quên.

[![CI](https://github.com/maiductuan/crm-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/maiductuan/crm-studio/actions/workflows/ci.yml)
[![Giấy phép Apache-2.0 kèm điều kiện ghi công](https://img.shields.io/badge/license-Apache--2.0%20%2B%20ghi%20c%C3%B4ng-0f6b5c)](LICENSE)
[![MCP: kết nối Claude Code](https://img.shields.io/badge/MCP-Claude%20Code-6b4fbb)](#hỏi-crm-từ-công-cụ-ai-của-bạn-mcp)
[![AI: Claude, OpenAI, Gemini, DeepSeek, Ollama](https://img.shields.io/badge/AI-Claude%20%7C%20OpenAI%20%7C%20Gemini%20%7C%20DeepSeek%20%7C%20Ollama-6b4fbb)](#trợ-lý-ai)
![Node.js 24+](https://img.shields.io/badge/node-%E2%89%A5%2024-0f6b5c)
![PostgreSQL 17](https://img.shields.io/badge/postgresql-17-0f6b5c)
![React 19](https://img.shields.io/badge/react-19-0f6b5c)

**Tiếng Việt** · [English](README.en.md)

[Trợ lý AI](#trợ-lý-ai) · [Chạy thử](#chạy-thử) · [Tính năng](#tính-năng) · [Cài đặt vận hành](#cài-đặt-vận-hành) · [Tài liệu](#tài-liệu) · [Đóng góp](#đóng-góp)

</div>

![Trang Tổng quan: tiến độ mục tiêu tháng, giá trị chốt 6 tháng và cơ hội cần chú ý](docs/images/tong-quan.webp)

> [!NOTE]
> Phiên bản 0.3.0 chưa phát hành chính thức. Hãy chạy thử và kiểm tra việc phục hồi từ bản sao lưu trước khi đưa dữ liệu thật vào. Phần đã và chưa kiểm chứng được ghi ở [docs/NGHIEM-THU.md](docs/NGHIEM-THU.md).

## Vì sao chọn CRM Studio

- **Dữ liệu nằm trên máy chủ của bạn.** Không cần tài khoản của nhà phát triển, khóa kích hoạt hay dịch vụ cloud. Phần mềm không thu thập dữ liệu sử dụng.
- **Làm cho cách bán hàng ở Việt Nam.** Giao diện tiếng Việt, tiền đồng, nhận diện khách trùng theo số điện thoại.
- **Phân quyền chặt.** Mỗi người chỉ thấy hồ sơ của mình hoặc của nhóm. Mọi API đều phải khai báo quyền, thiếu thì máy chủ không khởi động.
- **AI do bạn kiểm soát.** Tự chọn nhà cung cấp, dùng khóa API của mình hoặc chạy mô hình ngay trên máy nội bộ. AI chỉ đề xuất, người dùng duyệt thì mới ghi vào hồ sơ.

## Trợ lý AI

| Bạn cần | AI làm |
|---|---|
| Nắm nhanh một khách trước khi gọi | **Tóm tắt hồ sơ**, mỗi ý dẫn về đúng ghi chú, báo giá hoặc công việc gốc |
| Biết nên làm gì tiếp | **Gợi ý việc tiếp theo** kèm lý do và thời điểm, để bạn xem rồi tạo việc |
| Chuẩn bị gọi điện hoặc nhắn tin | **Soạn kịch bản** theo mục đích và kênh liên hệ |
| Khỏi gõ lại đoạn chat, email, ghi chú họp | **Nhập liệu từ văn bản**: đọc ra khách hàng, nhu cầu, lịch hẹn để bạn duyệt từng mục |

![Chi tiết cơ hội với phần tóm tắt của trợ lý AI](docs/images/chi-tiet.webp)

**Dùng nhà cung cấp nào cũng được:** Claude, OpenAI, Gemini, DeepSeek, OpenRouter, Ollama chạy nội bộ, hoặc máy chủ tương thích OpenAI. Quản trị viên nhập khóa ngay trên giao diện, giá token tự điền với các hãng lớn.

**An toàn cho dữ liệu khách hàng:**

- Mặc định tắt. Chỉ gửi phần dữ liệu mà người bấm có quyền xem.
- Che số điện thoại, email và mã số thuế trước khi gửi. Tên khách và nội dung trao đổi vẫn được gửi.
- Đánh dấu từng khách không dùng AI, máy chủ sẽ chặn ở mọi tính năng.
- Ngân sách tháng, hạn mức mỗi người, nhật ký chi phí từng lượt.
- Khóa API được mã hóa, giao diện chỉ hiện 4 ký tự cuối.

> [!IMPORTANT]
> Phần AI đã kiểm thử tự động với máy chủ giả lập, chưa kiểm chứng với từng nhà cung cấp thật. Sau khi nhập khóa, hãy bấm **Kiểm tra** trong cài đặt. Cách bật: [docs/VAN-HANH.md](docs/VAN-HANH.md).

### Hỏi CRM từ công cụ AI của bạn (MCP)

Nối Claude Code hoặc công cụ hỗ trợ MCP vào CRM rồi hỏi bằng tiếng Việt: "Tuần này cơ hội nào sắp mất?", "Khách Mộc Việt đang tới đâu?". Mỗi người tự tạo mã ở menu tài khoản, mục **Kết nối công cụ AI**, rồi dán lệnh hiện ra:

```sh
claude mcp add --transport http crm-studio https://crm.congty.vn/mcp --header "Authorization: Bearer <mã của bạn>"
```

- Chỉ đọc, trong đúng quyền của người tạo mã. Khách đánh dấu không dùng AI bị ẩn hoàn toàn.
- Số điện thoại, email và mã số thuế được che. Tên khách và nội dung trao đổi vẫn đi tới công cụ AI mà nhân viên dùng.
- Mặc định tắt. Quản trị viên bật, giới hạn số dòng đọc mỗi ngày, xem nhật ký và thu hồi mã.

## Tính năng

### Biết hôm nay phải làm gì

Việc quá hạn, đến hạn, báo giá chờ phản hồi và khách chưa có lịch nằm chung một trang. Ghi kết quả và hẹn lần sau trên cùng một biểu mẫu.

![Trang Việc hôm nay](docs/images/viec-hom-nay.webp)

### Không bỏ quên cơ hội

CRM tự tìm cơ hội có nguy cơ mất: lâu chưa liên hệ, báo giá chưa phản hồi, quá ngày dự kiến chốt, đứng một giai đoạn quá lâu, dời hẹn nhiều lần. Mỗi cơ hội ghi rõ lý do và có nút tạo việc ngay. Phần này dùng quy tắc nên không cần AI.

### Theo dõi cơ hội trên bảng Kanban

Kéo thả giữa các giai đoạn, lọc theo người hoặc nhãn. Thẻ cho biết giá trị, lần liên hệ gần nhất và lịch hẹn tiếp theo.

![Bảng cơ hội](docs/images/co-hoi.webp)

### Mọi trao đổi ở một nơi

Hồ sơ gồm người liên hệ, phiên bản báo giá, công việc và lịch sử, cạnh phần [trợ lý AI](#trợ-lý-ai).

### Đặt mục tiêu và xem báo cáo

| Mục tiêu tháng cho từng người | Tỷ lệ thắng, lý do mất, trễ hẹn |
|---|---|
| ![Đặt mục tiêu tháng](docs/images/muc-tieu.webp) | ![Báo cáo](docs/images/bao-cao.webp) |

### Dùng tốt trên điện thoại

<p align="center">
  <img src="docs/images/dien-thoai-tong-quan.webp" alt="Tổng quan trên điện thoại" width="30%">
  <img src="docs/images/dien-thoai-viec.webp" alt="Việc hôm nay trên điện thoại" width="30%">
  <img src="docs/images/dien-thoai-co-hoi.webp" alt="Cơ hội trên điện thoại" width="30%">
</p>

<sub>Hình chụp từ dữ liệu demo, mọi tên và số đều là giả. Nội dung trợ lý AI trong hình là câu trả lời mẫu, không phải của một mô hình thật.</sub>

### Và còn

- **Lead**: cảnh báo trùng, phân công, chuyển thành cơ hội, loại có lý do.
- **Khách hàng**: nhiều người liên hệ, tệp đính kèm, chia sẻ, bàn giao khi nhân viên nghỉ.
- **Quản trị**: người dùng, nhóm, giai đoạn bán hàng, trường bổ sung, cấu hình có phiên bản và hoàn tác, nhật ký thao tác.
- **Dữ liệu**: nhập CSV có xem trước, xuất CSV theo quyền, sao lưu và phục hồi có đối chiếu.
- **Tích hợp**: sự kiện `deal.won` có chữ ký, tự gửi lại khi lỗi, kèm [bộ kết nối mẫu](extensions/examples/handover-webhook/server.ts).

**Chưa có**: gửi email, mẫu báo giá PDF, duyệt chiết khấu, kho tệp S3, đăng nhập SSO, nhiều quy trình bán hàng song song.

## Chạy thử

Cần Node.js 24 trở lên. Không cần cài PostgreSQL hay Docker.

```sh
git clone https://github.com/maiductuan/crm-studio.git
cd crm-studio
npm ci
npm run dev -- --seed
```

Mở http://localhost:5173 và đăng nhập bằng tài khoản trong `.data/demo-accounts.txt`. Mật khẩu được sinh ngẫu nhiên. Nên thử `giamdoc@demo.example` để thấy toàn công ty, rồi `lan@demo.example` để thấy góc nhìn của nhân viên.

- Làm lại từ đầu: dừng lệnh dev, xóa thư mục `.data`, chạy lại. Toàn bộ dữ liệu đã nhập sẽ mất.
- Dùng PostgreSQL có sẵn: đặt `DATABASE_URL` trong `.env`.

## Cài đặt vận hành

Cần Docker Compose và một tên miền trỏ về máy chủ. Caddy tự cấp chứng chỉ HTTPS.

```sh
cp .env.example .env      # điền POSTGRES_PASSWORD, APP_URL, APP_DOMAIN
docker compose --profile https up -d --build
docker compose run --rm tools node server/cli/create-admin.ts --email ban@congty.vn --name "Họ tên" --business
```

| Biến | Bắt buộc | Ý nghĩa |
|---|---|---|
| `POSTGRES_PASSWORD` | Có | Mật khẩu PostgreSQL |
| `APP_URL` | Có | Địa chỉ người dùng mở, phải là `https://` |
| `APP_DOMAIN` | Có, khi dùng HTTPS của Caddy | Tên miền để cấp chứng chỉ |
| `AI_SECRET` | Khi dùng AI | Khóa mã hóa API key, cất riêng với bản sao lưu |
| `WEBHOOK_URL`, `WEBHOOK_SECRET` | Không | Nơi nhận sự kiện `deal.won` |

Sao lưu, phục hồi và nâng cấp: [docs/VAN-HANH.md](docs/VAN-HANH.md).

## Kiến trúc

Node.js chạy TypeScript trực tiếp, Fastify, PostgreSQL, React và Vite. Hàng đợi công việc nằm ngay trong PostgreSQL nên không cần Redis.

```mermaid
flowchart LR
  B[Trình duyệt] -->|HTTPS| C[Caddy] --> W[web<br>API và giao diện]
  W --> P[(PostgreSQL)]
  S[scheduler<br>nhắc hẹn] --> P
  K[worker<br>hàng đợi] --> P
  K -.->|deal.won| H[Webhook của bạn]
  W -.->|khi bật| A[Nhà cung cấp AI]
```

| Vị trí | Nội dung |
|---|---|
| `server/modules/` | Nghiệp vụ và API theo mô-đun |
| `server/policy.ts`, `server/access.ts` | Ai được gọi API nào, ai thấy hồ sơ nào |
| `server/ai/` | Kết nối nhà cung cấp AI, che dữ liệu, ngân sách |
| `server/migrations/` | Lược đồ dữ liệu |
| `web/src/` | Giao diện React |
| `tests/`, `eval/` | Kiểm thử trên PostgreSQL thật, bộ mẫu đo chất lượng AI |

## Phát triển

```sh
npm test            # tự mở PostgreSQL tạm, chạy các tệp song song
npm run typecheck
npm run build
```

Thử giao diện AI mà không tốn tiền: chạy `node scripts/fake-ai.ts` rồi khai báo địa chỉ lệnh này in ra trong Quản trị.

## Tài liệu

- [Vận hành](docs/VAN-HANH.md): cài đặt, sao lưu, nâng cấp, AI, phân quyền
- [API](docs/API.md)
- [Đối chiếu nghiệm thu](docs/NGHIEM-THU.md)
- [Lịch sử thay đổi](CHANGELOG.md)

## Đóng góp

Rất hoan nghênh báo lỗi, góp ý và pull request. Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi. Lỗ hổng bảo mật xin báo riêng theo [SECURITY.md](SECURITY.md), không mở issue công khai.

## Giấy phép

[Apache-2.0 kèm điều kiện bổ sung](LICENSE). Bạn được dùng, sửa, bán và chạy thành dịch vụ, không bắt buộc công khai mã đã sửa, miễn là:

- Giữ dòng **Xây dựng từ CRM Studio** dẫn về kho này, ở trang đăng nhập và trong ứng dụng.
- Kèm tệp `LICENSE` và `NOTICE` khi phân phối lại.

Vì có điều kiện ghi công trên giao diện, đây không phải Apache-2.0 thuần và chưa được OSI công nhận là giấy phép mã nguồn mở. Muốn bỏ dòng ghi công, hãy liên hệ chủ dự án.

Giấy phép không cấp quyền dùng tên và biểu trưng của dự án để quảng bá dịch vụ của bên thứ ba.
