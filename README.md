# Quản lý Cộng đồng và Người dùng Mạng Xã hội (IT3180)

Ứng dụng web quản lý cộng đồng trực tuyến xây dựng bằng **Node.js + Express + TypeScript**, **SQLite (`better-sqlite3`, SQL thuần)** và **Vite + Vanilla TypeScript (HTML/CSS thuần)**.

---

## 1. Tính năng chính

- **Người dùng & Quyền riêng tư:** Đăng ký, đăng nhập (JWT), đăng xuất, sửa hồ sơ cá nhân, ẩn/hiện email và ngày sinh với người khác, theo dõi số lần vi phạm (`violation_count`).
- **Cộng đồng (Groups):** Tìm kiếm, tạo nhóm (`PUBLIC` / `PRIVATE`), bật/tắt duyệt bài (`require_post_approval`), xem thành viên, gửi yêu cầu tham gia, rời nhóm, lưu trữ nhóm (`ARCHIVED`).
- **Phân quyền RBAC cấp nhóm:** 4 cấp bậc `OWNER > ADMIN > MODERATOR > MEMBER` kiểm tra trực tiếp từ SQLite; đổi role, chuyển quyền `OWNER`, kick (`LEFT`), ban (`BANNED` kèm lý do) và unban (`LEFT`).
- **Tự động xét duyệt thành viên (Auto-Approval):** Lọc tự động theo tuổi tài khoản tối thiểu, số vi phạm tối đa và từ khóa trong câu trả lời; đạt điều kiện → tự động `APPROVED`, không đạt → chuyển `PENDING` chờ duyệt thủ công.
- **Nội dung & Kiểm duyệt:** Đăng/sửa/xóa mềm bài viết (`REMOVED`), hàng đợi duyệt bài `PENDING`, bình luận đa cấp (`parent_id`), 5 cảm xúc (`LIKE`, `LOVE`, `HAHA`, `SAD`, `ANGRY`), báo cáo vi phạm và xử lý `Resolve` / `Dismiss`.
- **Dashboard & Audit Logs:** KPI và 4 biểu đồ thống kê theo ngày + tỷ lệ Auto/Manual Approval; bảng nhật ký kiểm toán chỉ đọc có lọc theo hành động và phân trang.

---

## 2. Yêu cầu môi trường

- **Node.js** LTS (v20+) và **npm**

---

## 3. Cách cài đặt và chạy

### Bước 1: Tạo file cấu hình Backend
```powershell
cd backend
Copy-Item .env.example .env
```
*(macOS/Linux: `cp .env.example .env`)*

### Bước 2: Cài thư viện
```powershell
# Backend
cd backend
npm install
# Nếu Windows báo lỗi node-gyp/Python ở better-sqlite3, chạy:
# npm install --ignore-scripts

# Frontend
cd ../frontend
npm install
```

### Bước 3: Khởi tạo database mẫu (`database/app.db`)
```powershell
cd ../backend
npm run db:init
```
*(Muốn xóa và nạp lại dữ liệu mẫu sạch từ đầu: `npm run db:reset`)*

### Bước 4: Khởi chạy ứng dụng (mở 2 terminal)

**Terminal 1 — Backend (cổng `3000`):**
```powershell
cd backend
npm run dev
```

**Terminal 2 — Frontend (cổng `5173`):**
```powershell
cd frontend
npm run dev
```

### Bước 5: Mở trình duyệt
Truy cập: **http://localhost:5173**  
*(Cổng `3000` chỉ chạy API `/api/*`, luôn mở web ở cổng `5173`.)*

---

## 4. Tài khoản Demo

Mật khẩu chung: **`Demo123!`**

| Vai trò | Email | Ghi chú |
| --- | --- | --- |
| **Owner** | `owner@demo.local` | Toàn quyền quản trị & Dashboard |
| **Admin** | `admin@demo.local` | Quản trị viên (ẩn email mặc định) |
| **Moderator** | `moderator@demo.local` | Kiểm duyệt bài viết & báo cáo |
| **User cũ** | `olduser@demo.local` | Tạo 61 ngày, 0 vi phạm (đạt Auto-Approval) |
| **User mới** | `newuser@demo.local` | Tạo 1 ngày (chuyển `PENDING` chờ duyệt tay) |
| **Violator** | `violator@demo.local` | Có 3 vi phạm, bị `BANNED` ở Nhóm 1 |

---

## 5. Lệnh kiểm tra nhanh

```powershell
# Chạy 5 test case Backend (Vitest + Supertest, dùng DB tạm)
cd backend
npm test

# Build kiểm tra Frontend
cd frontend
npm run build
```

Tài liệu chi tiết: [docs/SPEC.md](docs/SPEC.md) · [docs/API.md](docs/API.md)
