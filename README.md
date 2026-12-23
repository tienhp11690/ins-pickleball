# CLB Pickleball — Bộ phận Giải pháp Bảo hiểm, Techcombank

Ứng dụng web (ưu tiên trải nghiệm di động, giao diện Tiếng Việt) giúp các thành viên Bộ phận Giải pháp Bảo hiểm, Techcombank đăng ký buổi chơi Pickleball hàng tuần, theo dõi quỹ & thu chi minh bạch, đồng thời giúp Admin quản lý sân, lịch cố định, thành viên, lời mời và đối soát quỹ dễ dàng.

---

## 1. Kiến trúc & Lựa chọn kỹ thuật

- **Backend**: **Dart (`shelf` + `shelf_router` + `shelf_static`)** — nhẹ, hiệu năng cao, biên dịch ra binary độc lập (`dart compile exe`), không cần máy chủ ứng dụng phức tạp.
- **Cơ sở dữ liệu**: **SQLite tích hợp** (`package:sqlite3` hỗ trợ Native Assets tự động trên Windows/Linux/macOS), bật chế độ `WAL` và `PRAGMA foreign_keys = ON`. **Không phụ thuộc bất kỳ dịch vụ DB bên ngoài nào.**
  - Có hệ thống **migration có phiên bản** (`lib/db/migrations.dart`, bảng `schema_migrations`).
  - Hỗ trợ **sao lưu nóng an toàn** bằng lệnh SQLite `VACUUM INTO`.
- **Frontend**: **Mobile-first Responsive SPA** bằng HTML5 / CSS3 / ES Modules thuần (`public/`), tải cực nhanh trên trình duyệt điện thoại (Zalo, MS Teams, Safari, Chrome), không cần bước build phức tạp.
- **Bảo mật & Xác thực (Supabase Auth — Email Magic Link)**:
  - Xác thực không mật khẩu (passwordless) qua **Supabase Email Magic Link** (`@supabase/supabase-js` ghim phiên bản, chỉ dùng `sb_publishable_*` trên frontend).
  - Backend Dart xác minh access token trực tiếp qua `GET ${SUPABASE_URL}/auth/v1/user` (hỗ trợ cả JWT Signing Keys bất đối xứng ES256/RS256 lẫn kiểm tra thu hồi phiên trực tiếp), liên kết định danh qua `members.external_auth_provider = 'supabase'` & `external_auth_subject`, sau đó cấp phiên `HttpOnly; SameSite=Lax` (`sessions`).
  - **Bảo vệ toàn bộ tuyến đường (Protected Routes)**: mọi trang và API nội bộ đều yêu cầu đăng nhập Supabase Auth (`401`); riêng liên kết mời công khai (`#/invite/:token` và `/api/invites/:token`) vẫn mở cho khách mời đăng ký; khu vực `#/admin`, `#/settings` và `/api/admin/*` kiểm tra quyền Admin ở cả frontend lẫn backend (`403`).
  - Phân quyền Admin dựa trên cột `members.role` trong SQLite và biến môi trường `ADMIN_EMAILS` — không bao giờ tin cậy `user_metadata` từ JWT.
  - Ảnh QR và ảnh minh chứng thanh toán lưu ngoài thư mục public (`data/uploads/`), kiểm tra magic bytes định dạng PNG/JPG/WEBP, truy cập qua endpoint kiểm soát quyền (`/api/media/:id`).

---

## 2. Cấu trúc thư mục

```text
Pickleball/
├── bin/
│   ├── server.dart           # Khởi chạy máy chủ web + API
│   ├── backup.dart           # Sao lưu nóng SQLite + ảnh uploads
│   ├── restore.dart          # Khôi phục dữ liệu từ bản sao lưu
│   └── reset_admin_pin.dart  # Đặt lại PIN Admin an toàn qua CLI
├── lib/
│   ├── config.dart           # Cấu hình biến môi trường
│   ├── server.dart           # Kết nối API, static files & security headers
│   ├── api/                  # REST router, SQL queries, validation helpers
│   ├── db/                   # SQLite wrapper, migrations, seed dữ liệu mẫu
│   ├── security/             # PBKDF2-HMAC-SHA256 PIN hasher & token generator
│   └── services/             # AuthService, ScheduleService, MediaService
├── public/                   # Frontend SPA (hoạt động cả chế độ Live & Demo)
│   ├── index.html
│   ├── styles.css
│   └── js/
│       ├── app.js            # Router & shell điều hướng mobile/desktop
│       ├── api.js            # HTTP client + tự nhận diện chế độ Demo tĩnh
│       ├── demo_adapter.js   # Chế độ Demo cục bộ trình duyệt cho GitHub Pages
│       ├── avatars.js        # 16 avatar SVG phong cách game/quiz (tự thiết kế)
│       └── views/            # 8 màn hình chính + trang đích lời mời
├── test/
│   └── api_test.dart         # Bộ kiểm thử tự động các luồng chính & bảo mật
├── Dockerfile                # Đóng gói chạy production với persistent volume
├── docker-compose.yml        # Chạy nhanh bằng Docker kèm volume ./data
└── render.yaml               # Cấu hình triển khai Render có Persistent Disk
```

---

## 3. Hướng dẫn chạy Local

### Yêu cầu
- Đã cài đặt **Dart SDK >= 3.10** (hoặc Flutter SDK đi kèm Dart).

### Các bước chạy
1. Cài đặt thư viện:
   ```powershell
   dart pub get
   ```
2. Cấu hình **Supabase Auth (Magic Link)**:
   - Copy `.env.example` thành `.env`:
     ```powershell
     Copy-Item .env.example .env
     ```
   - Điền `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (lấy tại **Supabase Dashboard → Settings → API Keys**, chỉ dùng Publishable key `sb_publishable_...`), và `ADMIN_EMAILS` (ví dụ `quan.nm@techcombank.com.vn`).
   - Trong **Supabase Dashboard → Authentication → URL Configuration**, thêm `http://localhost:8080/` (và domain production của bạn) vào **Redirect URLs**.
   - Khởi chạy máy chủ (tự động đọc file `.env`):
     ```powershell
     dart run bin/server.dart
     ```
3. Mở trình duyệt tại: **http://localhost:8080** — bạn sẽ được chuyển tới màn hình đăng nhập `#/login` bằng Email Magic Link.

### Quên PIN Admin?
Đặt lại nhanh và an toàn trực tiếp từ máy chủ bằng CLI:
```powershell
dart run bin/reset_admin_pin.dart 987654
```

---

## 4. Triển khai cho cả nhóm dùng chung (Không cần dịch vụ DB riêng)

Để dữ liệu lịch chơi, người đăng ký và quỹ được **đồng bộ chung cho toàn bộ đồng nghiệp**, cần chạy ứng dụng trên một môi trường hỗ trợ **backend + ổ đĩa lưu trữ bền vững (persistent volume)** cho thư mục `/data` (chứa `pickleball.db` và `uploads/`).

### Cách A: Chạy bằng Docker / VPS nội bộ (Khuyên dùng)
```bash
# 1. Đặt PIN Admin khởi tạo trong docker-compose.yml hoặc truyền qua biến môi trường
ADMIN_INIT_PIN=135790 docker compose up -d --build
```
Dữ liệu SQLite và ảnh minh chứng được lưu bền vững tại thư mục `./data` trên máy chủ.

### Cách B: Triển khai trên Render (có sẵn file `render.yaml`)
1. Đẩy mã nguồn lên GitHub repository.
2. Trên [Render](https://render.com), chọn **New → Blueprint** và kết nối repo.
3. File `render.yaml` sẽ tự cấu hình Docker service + **Persistent Disk 1GB** gắn vào `/data`.
4. Nhập biến môi trường `ADMIN_INIT_PIN` (4–6 chữ số) trên dashboard Render rồi bấm Deploy.

### Cách C: Triển khai trên Fly.io hoặc Railway
- Sử dụng trực tiếp `Dockerfile` có sẵn.
- Gắn một **Volume** bền vững vào đường dẫn `/data` và đặt biến môi trường `DATA_DIR=/data`, `PORT=8080`, `ADMIN_INIT_PIN=<PIN của bạn>`.

---

## 5. Lưu ý quan trọng về GitHub Pages (Chế độ Demo)

> **Cảnh báo kỹ thuật:** GitHub repository chỉ lưu mã nguồn; **GitHub Pages chỉ phục vụ tệp tĩnh (HTML/CSS/JS), KHÔNG chạy backend và KHÔNG cung cấp cơ sở dữ liệu dùng chung có ghi dữ liệu an toàn.** SQLite hay tệp JSON trong repo không thể hoạt động như database dùng chung trên GitHub Pages.

Nếu bạn vẫn muốn bật GitHub Pages (trỏ vào thư mục `public/`) để đồng nghiệp xem thử giao diện nhanh:
- Ứng dụng sẽ tự động phát hiện không có backend `/api/health` (hoặc khi mở URL với `?demo=1`) và kích hoạt **Chế độ Demo trên trình duyệt**.
- Một thanh cảnh báo màu vàng sẽ luôn hiển thị ở đầu trang ghi rõ: *"Dữ liệu chỉ lưu cục bộ trong `localStorage` của thiết bị này, không đồng bộ giữa các thành viên"*, kèm nút **Khôi phục dữ liệu mẫu**.
- Khi cần vận hành thật cho cả bộ phận, hãy triển khai theo Mục 4 ở trên.

---

## 6. Sao lưu & Khôi phục dữ liệu

### Sao lưu (Backup)
- **Từ giao diện Admin**: Vào **Cài đặt → Sao lưu cơ sở dữ liệu (SQLite)** và bấm **Tải file sao lưu SQLite (.db)**.
- **Từ dòng lệnh (sao lưu cả SQLite lẫn thư mục ảnh QR & minh chứng)**:
  ```powershell
  dart run bin/backup.dart
  ```
  Bản sao lưu được tạo an toàn (không cần tắt server) trong thư mục `data/backups/backup-<thời-gian>/`.

### Khôi phục (Restore)
1. Dừng máy chủ đang chạy.
2. Chạy lệnh khôi phục (tự động tạo bản dự phòng `pre-restore-*.db` trước khi ghi đè):
   ```powershell
   dart run bin/restore.dart data/backups/backup-2026-12-11T08-00-00-000Z
   ```
3. Khởi động lại máy chủ: `dart run bin/server.dart`.

---

## 7. Chạy kiểm thử tự động

```powershell
dart analyze
dart test
```
