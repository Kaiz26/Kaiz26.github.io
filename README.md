# Hệ thống Quản lý Cộng đồng và Người dùng Mạng Xã hội

**Đồ án môn học:** Nhập môn Công nghệ Phần mềm (IT3180)  
**Đề tài:** Thiết kế quản lý cộng đồng và người dùng mạng xã hội

Ứng dụng web full-stack phục vụ quản lý người dùng, cộng đồng trực tuyến (`PUBLIC` / `PRIVATE`), phân quyền theo vai trò cấp nhóm (**RBAC**), tự động xét duyệt thành viên (**Auto-Approval Rules**), kiểm duyệt nội dung (bài viết, bình luận đa cấp, cảm xúc, báo cáo vi phạm), thống kê **Dashboard** và nhật ký kiểm toán (**Audit Logs**).

---

## 1. Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| **Backend** | Node.js, Express, TypeScript, JWT (`jsonwebtoken`), `bcryptjs`, `dotenv` |
| **Database** | SQLite 3 (`better-sqlite3`), SQL thuần với Prepared Statements & Transactions (không ORM) |
| **Frontend** | Vite, Vanilla TypeScript, HTML, CSS thuần, Fetch API, DOM API, Chart.js (CDN + fallback CSS) |
| **Kiểm thử** | Vitest + Supertest (dùng SQLite tạm riêng, không ảnh hưởng dữ liệu thật) |
| **Kiến trúc** | Monolith đơn giản, không Docker, không Microservices, không Framework Frontend |

---

## 2. Chức năng chính

- **Quản lý người dùng & Quyền riêng tư:** Đăng ký, đăng nhập (JWT), đăng xuất, xem/cập nhật hồ sơ, bật/tắt ẩn email (`hide_email`) và ngày sinh (`hide_birth_date`), theo dõi số lần vi phạm (`violation_count`).
- **Quản lý cộng đồng:** Tạo nhóm (`PUBLIC` / `PRIVATE`), bật/tắt duyệt bài (`require_post_approval`), tìm kiếm nhóm, xem thành viên, rời nhóm, lưu trữ nhóm (`ARCHIVED`).
- **Phân quyền RBAC cấp nhóm:** 4 cấp bậc chặt chẽ `OWNER > ADMIN > MODERATOR > MEMBER`, luôn kiểm tra trực tiếp từ SQLite (không tin role từ client); hỗ trợ đổi role, chuyển quyền `OWNER`, kick (`LEFT`), ban (`BANNED` kèm lý do) và unban (`LEFT`), bảo toàn lịch sử membership.
- **Tự động xét duyệt thành viên (Auto-Approval):** Cấu hình điều kiện theo tuổi tài khoản tối thiểu (`min_account_age_days`), số vi phạm tối đa (`max_violations`) và từ khóa trong câu trả lời (`required_keyword`); đạt hết → tự động `APPROVED`, không đạt → chuyển `PENDING` để quản trị viên duyệt thủ công.
- **Quản lý nội dung & Tương tác:** Đăng/sửa/xóa mềm bài viết (`REMOVED`), hàng đợi duyệt bài (`PENDING` → `PUBLISHED`/`REJECTED`), bình luận đa cấp (`parent_id`), 5 loại cảm xúc (`LIKE`, `LOVE`, `HAHA`, `SAD`, `ANGRY`), báo cáo bài viết/bình luận và xử lý báo cáo (`RESOLVED`/`DISMISSED`).
- **Giám sát & Thống kê:** Dashboard KPI + 4 biểu đồ theo ngày & tỷ lệ Auto/Manual Approval (tận dụng View `v_group_activity_stats`), bảng Audit Logs chỉ đọc (phối hợp Trigger `trg_posts_after_insert_audit` tự ghi `POST_CREATED`).

---

## 3. Cấu trúc thư mục

```text
PROJECT/
├── backend/                  # Express + TypeScript REST API (port 3000)
│   ├── src/
│   │   ├── db/               # Kết nối SQLite (database.ts) & script khởi tạo (init.ts)
│   │   ├── middleware/       # JWT auth, RBAC group-role, centralized error handler
│   │   ├── routes/           # 9 file định tuyến /api/*
│   │   ├── services/         # 9 file xử lý nghiệp vụ & SQL prepared statements
│   │   ├── utils/            # AppError, helpers phân trang & format phản hồi
│   │   ├── app.ts            # Export createApp(db) (Dependency Injection)
│   │   └── server.ts         # Điểm khởi chạy server thật kết nối database/app.db
│   ├── tests/
│   │   └── api.test.ts       # 5 test case cốt lõi (Vitest + Supertest)
│   ├── .env.example          # Mẫu biến môi trường
│   ├── package.json
│   └── tsconfig.json
├── frontend/                 # Vite + Vanilla TypeScript SPA (port 5173)
│   ├── src/
│   │   ├── components/       # sidebar, header, modal, toast, loading
│   │   ├── pages/            # auth, profile, groups, group-detail, group-admin, dashboard
│   │   ├── api.ts            # Fetch client tập trung (/api -> proxy :3000)
│   │   ├── state.ts          # Quản lý phiên đăng nhập & ngữ cảnh nhóm
│   │   ├── router.ts         # Hash-based router bảo vệ trang cần đăng nhập
│   │   ├── styles.css        # CSS thuần theo phong cách SaaS dashboard
│   │   └── main.ts           # Khởi động ứng dụng & khôi phục phiên
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts        # Cấu hình proxy /api -> http://localhost:3000
├── database/
│   ├── schema.sql            # 10 bảng 3NF, index, Trigger và View
│   ├── seed.sql              # Dữ liệu mẫu demo tiếng Việt
│   └── app.db                # Sinh tự động khi chạy db:init (được .gitignore bỏ qua)
├── docs/
│   ├── SPEC.md               # Đặc tả phạm vi, tác nhân & quy tắc nghiệp vụ
│   └── API.md                # Hợp đồng API chi tiết cho Frontend
└── README.md
```

---

## 4. Yêu cầu môi trường

- **Node.js** phiên bản LTS (khuyến nghị v20+ hoặc v22+/v26+)
- **npm** đi kèm Node.js
- Trình duyệt web hiện đại (Chrome, Edge, Firefox)

Kiểm tra nhanh trong terminal:
```powershell
node -v
npm -v
```

---

## 5. Hướng dẫn cài đặt và chạy phần mềm

### Bước 1: Tải mã nguồn
```powershell
git clone https://github.com/Kaiz26/Kaiz26.github.io.git
cd Kaiz26.github.io
```

### Bước 2: Cấu hình biến môi trường cho Backend
Tạo file `backend/.env` từ file mẫu:
```powershell
cd backend
Copy-Item .env.example .env
```
*(Trên macOS/Linux dùng `cp .env.example .env`.)*

Nội dung mặc định trong `backend/.env`:
```env
PORT=3000
JWT_SECRET=it3180-community-management-dev-secret-change-me
JWT_EXPIRES_IN=7d
CORS_ORIGIN=*
```

### Bước 3: Cài đặt thư viện (Backend & Frontend)

**Backend:**
```powershell
cd backend
npm install
```
> **Mẹo trên Windows:** Nếu máy chưa cài Python / Visual Studio Build Tools và `npm install` báo lỗi `node-gyp` ở gói `better-sqlite3`, hãy chạy:
> ```powershell
> npm install --ignore-scripts
> ```
> (`better-sqlite3` đã đóng gói sẵn binary `prebuilds/win32-x64.node`, không cần biên dịch lại.)

**Frontend:**
```powershell
cd ../frontend
npm install
```

### Bước 4: Khởi tạo cơ sở dữ liệu mẫu (`database/app.db`)
Chạy tại thư mục `backend`:
```powershell
cd ../backend
npm run db:init
```
Lệnh này sẽ tạo `database/app.db`, áp dụng `database/schema.sql`, nạp `database/seed.sql`, mã hóa mật khẩu demo bằng `bcryptjs` và kiểm tra `PRAGMA foreign_key_check` + `PRAGMA integrity_check`.

Nếu muốn xóa sạch dữ liệu cũ và nạp lại dữ liệu demo từ đầu:
```powershell
npm run db:reset
```

### Bước 5: Khởi chạy ứng dụng (mở 2 cửa sổ Terminal)

**Terminal 1 — Khởi chạy Backend (cổng `3000`):**
```powershell
cd backend
npm run dev
```
Khi thành công sẽ thấy:
```text
[SERVER] Backend đang chạy tại http://localhost:3000
[SERVER] SQLite database: ...\database\app.db
```

**Terminal 2 — Khởi chạy Frontend (cổng `5173`):**
```powershell
cd frontend
npm run dev
```
Khi thành công sẽ thấy:
```text
➜  Local:   http://localhost:5173/
```

### Bước 6: Truy cập phần mềm
Mở trình duyệt tại: **http://localhost:5173**

> **Lưu ý:** Luôn mở **`http://localhost:5173`** (Frontend Vite). Cổng `3000` chỉ phục vụ REST API (`/api/*`), nên truy cập trực tiếp `http://localhost:3000/` sẽ trả về `NOT_FOUND` — điều này là bình thường.

---

## 6. Tài khoản Demo & Kịch bản chạy thử

Toàn bộ 6 tài khoản mẫu dùng chung mật khẩu: **`Demo123!`**

| Vai trò mẫu | Email | Username | Đặc điểm phục vụ Demo |
| --- | --- | --- | --- |
| **Owner** | `owner@demo.local` | `owner_minh` | Chủ sở hữu cả 3 nhóm mẫu, toàn quyền quản trị & Dashboard |
| **Admin** | `admin@demo.local` | `admin_lan` | Quản trị viên nhóm, ẩn email mặc định (`hide_email = true`) |
| **Moderator** | `moderator@demo.local` | `mod_hung` | Kiểm duyệt bài viết & báo cáo (không thấy tab đổi role/Auto-Approval) |
| **Old User** | `olduser@demo.local` | `olduser_tuan` | Tài khoản tạo **61 ngày**, 0 vi phạm → đạt điều kiện Auto-Approval |
| **New User** | `newuser@demo.local` | `newuser_ha` | Tài khoản mới tạo **1 ngày** → không đạt tuổi tài khoản, chuyển `PENDING` |
| **Violator** | `violator@demo.local` | `violator_nam` | Có sẵn **3 lần vi phạm**, đang bị `BANNED` ở Nhóm 1 |

Trên màn hình đăng nhập có sẵn **3 nút điền nhanh** (*Owner*, *User cũ*, *User mới*) để thuận tiện thuyết trình.

### 3 cộng đồng mẫu sẵn có
1. **Cộng đồng Lập trình Bách Khoa** (`PUBLIC`, tắt duyệt bài, bật Auto-Approval: tuổi ≥ 30 ngày, vi phạm ≤ 0, từ khóa `IT3180`).
2. **CLB Bảo mật & Hệ thống Riêng tư** (`PRIVATE`, tắt Auto-Approval → duyệt thủ công).
3. **Diễn đàn Chia sẻ Đồ án CNPM** (`PUBLIC`, **bật duyệt bài** `require_post_approval`, có sẵn bài `PENDING` và report `OPEN`).

### Gợi ý luồng demo nhanh
1. Đăng nhập **Owner** (`owner@demo.local`) → vào **Quản trị nhóm** xem 4 tab (*Thành viên & RBAC*, *Auto-Approval & Join Requests*, *Duyệt bài*, *Báo cáo*) và mở **Tổng quan (Dashboard & Audit Logs)**.
2. Đăng nhập **User cũ** (`olduser@demo.local`) → xin tham gia nhóm bật Auto-Approval kèm từ khóa `IT3180` → thấy thông báo **"Đã duyệt tự động"**; đăng bài vào Nhóm 3 → bài chuyển **`PENDING`**.
3. Đăng nhập **User mới** (`newuser@demo.local`) → xin tham gia nhóm yêu cầu ≥ 30 ngày → thấy **"Đang chờ quản trị viên xét duyệt"** (`PENDING`).
4. Quay lại **Owner** → duyệt yêu cầu thủ công, duyệt bài viết `PENDING`, xử lý báo cáo `OPEN` (`Resolve`), rồi mở **Dashboard & Audit Logs** kiểm tra KPI và nhật ký tự động cập nhật.

---

## 7. Danh sách lệnh hữu ích

### Trong thư mục `backend/`
| Lệnh | Mô tả |
| --- | --- |
| `npm run db:init` | Tạo `database/app.db`, áp dụng schema và seed dữ liệu mẫu (không ghi đè nếu đã có dữ liệu) |
| `npm run db:reset` | Xóa database cũ và khởi tạo lại sạch từ `schema.sql` + `seed.sql` |
| `npm run dev` | Chạy Backend ở chế độ phát triển (tự động reload khi sửa code) |
| `npm start` | Chạy Backend trực tiếp bằng `tsx` |
| `npm run typecheck` | Kiểm tra lỗi TypeScript (`tsc --noEmit`) |
| `npm run build` | Biên dịch TypeScript ra thư mục `backend/dist` |
| `npm test` | Chạy 5 test case API bằng Vitest + Supertest (dùng DB tạm độc lập) |

### Trong thư mục `frontend/`
| Lệnh | Mô tả |
| --- | --- |
| `npm run dev` | Khởi chạy Vite dev server tại `http://localhost:5173` (proxy `/api` → `:3000`) |
| `npm run typecheck` | Kiểm tra lỗi TypeScript (`tsc --noEmit`) |
| `npm run build` | Kiểm tra TypeScript và đóng gói production ra `frontend/dist` |
| `npm run preview` | Xem trước bản build production |

---

## 8. Kiểm thử tự động (Backend)

Chạy bộ 5 test case cốt lõi (Authentication, Auto-Approval, Manual Approval, RBAC 403, Content & Trigger Audit Log):
```powershell
cd backend
npm test
```
Bộ test tự tạo file SQLite tạm trong thư mục hệ thống từ `database/schema.sql` và tự dọn dẹp sau khi chạy, không làm thay đổi `database/app.db`.

---

## 9. Xử lý sự cố thường gặp

- **Mở `http://localhost:3000` thấy `{"success":false,"error":"NOT_FOUND",...}`:** Đây là cổng Backend API. Hãy chạy thêm `npm run dev` trong `frontend/` và truy cập `http://localhost:5173`.
- **Lỗi `Biến môi trường JWT_SECRET chưa được cấu hình`:** Chưa tạo file `backend/.env`. Chạy `Copy-Item .env.example .env` trong thư mục `backend/`.
- **Lỗi `Không tìm thấy file database tại .../database/app.db`:** Chưa khởi tạo DB. Chạy `npm run db:init` trong thư mục `backend/`.
- **Lỗi `EADDRINUSE` trên cổng `3000` hoặc `5173`:** Đang có tiến trình khác chiếm cổng. Tắt terminal server cũ hoặc đổi `PORT` trong `backend/.env`.
- **Lỗi `node-gyp` / thiếu Python khi `npm install` ở `backend/`:** Dùng `npm install --ignore-scripts` để sử dụng binary prebuilt sẵn có của `better-sqlite3`.

---

## 10. Tài liệu tham khảo trong dự án

- [docs/SPEC.md](docs/SPEC.md) — Đặc tả hệ thống, ma trận phân quyền RBAC và toàn bộ quy tắc nghiệp vụ.
- [docs/API.md](docs/API.md) — Tài liệu chi tiết các REST API endpoints, request/response JSON và mã lỗi.
- [database/schema.sql](database/schema.sql) — Thiết kế CSDL 10 bảng chuẩn 3NF, index, Trigger và View.
- [database/seed.sql](database/seed.sql) — Dữ liệu mẫu tiếng Việt phục vụ demo.
