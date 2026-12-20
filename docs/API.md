# TÀI LIỆU HỢP ĐỒNG API (API CONTRACT)

**Dự án:** Thiết kế quản lý cộng đồng và người dùng mạng xã hội (IT3180)  
**Base URL mặc định:** `http://localhost:3000/api`  
**Định dạng dữ liệu:** `application/json`, trường JSON thống nhất `snake_case`, thời gian ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`).

---

## 1. Quy ước chung

### 1.1. Xác thực (Authentication)
- Truyền JWT trong HTTP Header: `Authorization: Bearer <token>`
- Server luôn trích xuất `user_id` từ JWT và kiểm tra trạng thái `ACTIVE` trong bảng `users`. Không bao giờ tin `user_id` hay `role` từ client.

### 1.2. Cấu trúc Response chuẩn

**Thành công:**
```json
{
  "success": true,
  "data": {}
}
```

**Thất bại:**
```json
{
  "success": false,
  "error": "FORBIDDEN",
  "message": "Bạn không có quyền thực hiện thao tác này"
}
```

### 1.3. Mã HTTP & Mã lỗi chuẩn

| HTTP | `error` | Ý nghĩa |
| :---: | --- | --- |
| `200` | — | Thành công |
| `201` | — | Tạo mới thành công |
| `400` | `BAD_REQUEST` | Tham số URL / query / JSON không hợp lệ |
| `401` | `UNAUTHORIZED` | Chưa đăng nhập hoặc JWT không hợp lệ / hết hạn |
| `403` | `FORBIDDEN` | Đã đăng nhập nhưng không đủ quyền RBAC hoặc bị cấm |
| `404` | `NOT_FOUND` | Không tìm thấy tài nguyên |
| `409` | `CONFLICT` | Xung đột dữ liệu / trạng thái (trùng email, đã xử lý, nhóm ARCHIVED...) |
| `422` | `UNPROCESSABLE_ENTITY` | Dữ liệu đầu vào vi phạm quy tắc nghiệp vụ |
| `500` | `INTERNAL_SERVER_ERROR` | Lỗi hệ thống (không lộ stack trace) |

### 1.4. Thứ tự phân quyền RBAC cấp nhóm
`OWNER` (4) > `ADMIN` (3) > `MODERATOR` (2) > `MEMBER` (1)

---

## 2. Health Check

### `GET /api/health`
- **Auth:** Không
- **Response `200`:**
```json
{
  "success": true,
  "data": { "status": "ok" }
}
```

---

## 3. Authentication (`/api/auth`)

### 3.1. Đăng ký tài khoản — `POST /api/auth/register`
- **Auth:** Không
- **Request Body:**
```json
{
  "username": "sinhvien_a",
  "email": "a@demo.local",
  "password": "Demo123!",
  "full_name": "Nguyễn Văn A",
  "birth_date": "2003-05-15",
  "avatar_url": "https://example.local/a.png",
  "bio": "Giới thiệu ngắn"
}
```
  (`username`, `email`, `password` >= 6 ký tự, `full_name` là bắt buộc; `birth_date`, `avatar_url`, `bio` tùy chọn).
- **Response `201`:**
```json
{
  "success": true,
  "data": {
    "token": "<jwt>",
    "user": {
      "id": 7,
      "username": "sinhvien_a",
      "email": "a@demo.local",
      "full_name": "Nguyễn Văn A",
      "birth_date": "2003-05-15",
      "avatar_url": "https://example.local/a.png",
      "bio": "Giới thiệu ngắn",
      "hide_email": false,
      "hide_birth_date": false,
      "violation_count": 0,
      "status": "ACTIVE",
      "created_at": "2026-12-19T04:00:00Z",
      "updated_at": "2026-12-19T04:00:00Z"
    }
  }
}
```
- **Lỗi:** `409 CONFLICT` (trùng `username`/`email`), `422 UNPROCESSABLE_ENTITY` (dữ liệu không hợp lệ).

### 3.2. Đăng nhập — `POST /api/auth/login`
- **Auth:** Không
- **Request Body:** (hỗ trợ đăng nhập bằng cả `email` lẫn `username` qua trường `email` hoặc `identifier`)
```json
{
  "email": "owner@demo.local",
  "password": "Demo123!"
}
```
  hoặc `{ "identifier": "owner_minh", "password": "Demo123!" }`
- **Response `200`:** `{ "success": true, "data": { "token": "<jwt>", "user": { ... } } }`
- **Lỗi:** `400 BAD_REQUEST`, `401 UNAUTHORIZED` (sai email/mật khẩu), `403 FORBIDDEN` (tài khoản bị khóa).

### 3.3. Đăng xuất — `POST /api/auth/logout`
- **Auth:** Bearer Token
- **Response `200`:** `{ "success": true, "data": { "message": "Đăng xuất thành công" } }`
- **Lỗi:** `401 UNAUTHORIZED`.

### 3.4. Lấy thông tin người dùng hiện tại — `GET /api/auth/me`
- **Auth:** Bearer Token
- **Response `200`:** `{ "success": true, "data": { ...SafeUserProfile } }`
- **Lỗi:** `401 UNAUTHORIZED`.

---

## 4. Users (`/api/users`)

### 4.1. Xem hồ sơ cá nhân — `GET /api/users/me`
- **Auth:** Bearer Token
- **Response `200`:** Trả đầy đủ hồ sơ của chính mình (luôn hiển thị `email`, `birth_date`, `violation_count`, không bao giờ có `password_hash`).
- **Lỗi:** `401 UNAUTHORIZED`.

### 4.2. Cập nhật hồ sơ & quyền riêng tư — `PATCH /api/users/me`
- **Auth:** Bearer Token
- **Request Body** (các trường đều tùy chọn):
```json
{
  "full_name": "Nguyễn Văn Minh",
  "bio": "Software Engineer",
  "avatar_url": "https://example.local/avatar.png",
  "birth_date": "1999-05-14",
  "hide_email": true,
  "hide_birth_date": false
}
```
- **Response `200`:** `{ "success": true, "data": { ...updatedProfile } }`
- **Lỗi:** `401 UNAUTHORIZED`, `403 FORBIDDEN` (nếu cố tình gửi `violation_count`, `status`, `role`, `id`), `422 UNPROCESSABLE_ENTITY`.

### 4.3. Xem hồ sơ người dùng khác — `GET /api/users/:id`
- **Auth:** Tùy chọn (`optionalAuth`)
- **Quyền riêng tư:** Nếu không phải chủ tài khoản: `email` trả `null` khi `hide_email = true`, `birth_date` trả `null` khi `hide_birth_date = true`.
- **Response `200`:** `{ "success": true, "data": { ...SafeUserProfile } }`
- **Lỗi:** `400 BAD_REQUEST`, `404 NOT_FOUND`.

---

## 5. Groups & RBAC (`/api/groups`)

### 5.1. Danh sách & tìm kiếm nhóm — `GET /api/groups`
- **Auth:** Tùy chọn
- **Query Parameters:**
  - `search` (string): tìm theo `name` hoặc `description`
  - `privacy`: `PUBLIC` | `PRIVATE`
  - `status`: `ACTIVE` (mặc định) | `ARCHIVED` | `ALL`
  - `page` (mặc định `1`), `limit` (mặc định `20`, tối đa `100`)
- **Response `200`:**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 1,
        "name": "Cộng đồng Lập trình Bách Khoa",
        "description": "...",
        "privacy": "PUBLIC",
        "require_post_approval": false,
        "created_by": 1,
        "status": "ACTIVE",
        "active_member_count": 4,
        "my_membership": { "role": "OWNER", "status": "ACTIVE" },
        "created_at": "...",
        "updated_at": "..."
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 3, "total_pages": 1 }
  }
}
```
- **Lỗi:** `400 BAD_REQUEST`.

### 5.2. Tạo nhóm mới — `POST /api/groups`
- **Auth:** Bearer Token
- **Request Body:**
```json
{
  "name": "Nhóm Công nghệ Phần mềm",
  "description": "Trao đổi môn IT3180",
  "privacy": "PUBLIC",
  "require_post_approval": true
}
```
- **Nghiệp vụ:** Tạo `groups` + tự thêm người tạo vào `group_members` (`OWNER`, `ACTIVE`) + ghi Audit Log `GROUP_CREATED` trong cùng 1 transaction.
- **Response `201`:** `{ "success": true, "data": { ...groupDetail } }`
- **Lỗi:** `401 UNAUTHORIZED`, `422 UNPROCESSABLE_ENTITY`.

### 5.3. Chi tiết nhóm — `GET /api/groups/:id`
- **Auth:** Tùy chọn
- **Response `200`:** Trả thông tin nhóm kèm `active_member_count`, `my_membership` và cờ `can_view_content` (`false` nếu nhóm `PRIVATE` và người xem chưa là thành viên `ACTIVE`).
- **Lỗi:** `400 BAD_REQUEST`, `404 NOT_FOUND`.

### 5.4. Chỉnh sửa thông tin nhóm — `PATCH /api/groups/:id`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên (`OWNER`, `ADMIN`)
- **Request Body:** `{ "name"?, "description"?, "privacy"?, "require_post_approval"? }`
- **Response `200`:** `{ "success": true, "data": { ...updatedGroup } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (nhóm đã `ARCHIVED`), `422`.

### 5.5. Lưu trữ nhóm (Soft Archive) — `DELETE /api/groups/:id`
- **Auth:** Bearer Token | **Quyền:** `OWNER`
- **Nghiệp vụ:** Cập nhật `status = 'ARCHIVED'` (không xóa lịch sử), ghi Audit Log `GROUP_ARCHIVED`.
- **Response `200`:** `{ "success": true, "data": { ...archivedGroup } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (đã `ARCHIVED`).

### 5.6. Danh sách thành viên nhóm — `GET /api/groups/:id/members`
- **Auth:** Tùy chọn (Bắt buộc + phải là thành viên `ACTIVE` nếu nhóm `PRIVATE`)
- **Query Parameters:** `status` = `ACTIVE` (mặc định) | `LEFT` | `BANNED` | `ALL` (chỉ `OWNER`/`ADMIN`/`MODERATOR` được xem `LEFT`/`BANNED`/`ALL`).
- **Response `200`:** Mảng các bản ghi `group_members` kèm object `user` (đã áp dụng ẩn `email`/`birth_date`).
- **Lỗi:** `400`, `401`, `403`, `404`.

### 5.7. Rời nhóm — `POST /api/groups/:id/leave`
- **Auth:** Bearer Token (chỉ thành viên `ACTIVE`)
- **Request Body:** `{}` (cấm gửi `role`, `status`, `ban_*`)
- **Quy tắc:** Chuyển `status = 'LEFT'`, không xóa bản ghi; chặn nếu là `OWNER` cuối cùng (`409 CONFLICT`); ghi Audit Log `MEMBER_LEFT`.
- **Response `200`:** `{ "success": true, "data": { ...membershipRow } }`
- **Lỗi:** `400`, `401`, `404`, `409`.

### 5.8. Thay đổi vai trò thành viên — `PATCH /api/groups/:id/members/:userId/role`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Request Body:** `{ "role": "ADMIN" | "MODERATOR" | "MEMBER" }`
- **Quy tắc RBAC:**
  - Không được gán hoặc sửa `OWNER` qua API này (`403`).
  - Không được tự đổi vai trò của bản thân (`403`).
  - `ADMIN` chỉ được sửa `MODERATOR`/`MEMBER` và chỉ được gán `MODERATOR`/`MEMBER`.
  - Ghi Audit Log `MEMBER_ROLE_UPDATED`.
- **Response `200`:** `{ "success": true, "data": { ...membershipRow } }`
- **Lỗi:** `400`, `401`, `403`, `404`, `422`.

### 5.9. Chuyển quyền sở hữu nhóm — `POST /api/groups/:id/transfer-ownership`
- **Auth:** Bearer Token | **Quyền:** `OWNER`
- **Request Body:** `{ "new_owner_id": 2 }`
- **Nghiệp vụ:** Chuyển thành viên `ACTIVE` được chọn thành `OWNER`, hạ `OWNER` cũ xuống `ADMIN`, ghi Audit Log `OWNERSHIP_TRANSFERRED`.
- **Response `200`:** `{ "success": true, "data": { "previous_owner_id": 1, "new_owner_id": 2, "group_id": 1 } }`
- **Lỗi:** `400`, `401`, `403`, `404`.

### 5.10. Kick thành viên — `POST /api/groups/:id/members/:userId/kick`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên (`ROLE_RANK[actor] > ROLE_RANK[target]`)
- **Request Body:** `{ "reason"?: "Vi phạm nội quy" }`
- **Nghiệp vụ:** Cập nhật `status = 'LEFT'`, `role = 'MEMBER'`, ghi Audit Log `MEMBER_KICKED`.
- **Response `200`:** `{ "success": true, "data": { ...membershipRow } }`
- **Lỗi:** `400`, `401`, `403`, `404`.

### 5.11. Ban thành viên — `POST /api/groups/:id/members/:userId/ban`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên (`ROLE_RANK[actor] > ROLE_RANK[target]`)
- **Request Body:** `{ "ban_reason": "Spam quảng cáo nhiều lần" }` (chấp nhận cả key `reason`)
- **Nghiệp vụ:** Cập nhật `status = 'BANNED'`, lưu `banned_at`, `banned_by`, `ban_reason`, ghi Audit Log `MEMBER_BANNED`.
- **Response `200`:** `{ "success": true, "data": { ...membershipRow } }`
- **Lỗi:** `400`, `401`, `403`, `404`, `409`, `422`.

### 5.12. Unban thành viên — `POST /api/groups/:id/members/:userId/unban`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Nghiệp vụ:** Chuyển `BANNED -> LEFT` (người dùng phải tự gửi yêu cầu tham gia mới), ghi Audit Log `MEMBER_UNBANNED`.
- **Response `200`:** `{ "success": true, "data": { ...membershipRow } }`
- **Lỗi:** `400`, `401`, `403`, `404`.

---

## 6. Auto-Approval & Join Requests (`/api/groups/:id`)

### 6.1. Xem cấu hình Auto-Approval — `GET /api/groups/:id/rules`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Response `200`:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "group_id": 1,
    "is_enabled": true,
    "min_account_age_days": 30,
    "max_violations": 0,
    "required_keyword": "IT3180",
    "updated_at": "...",
    "updated_by": 1
  }
}
```
- **Lỗi:** `401`, `403`, `404`.

### 6.2. Cập nhật cấu hình Auto-Approval — `PATCH /api/groups/:id/rules`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Request Body:**
```json
{
  "is_enabled": true,
  "min_account_age_days": 30,
  "max_violations": 0,
  "required_keyword": "IT3180"
}
```
  (Các điều kiện có thể truyền `null` để tắt riêng từng điều kiện; `min_account_age_days` và `max_violations` không âm).
- **Response `200`:** `{ "success": true, "data": { ...rule } }`
- **Lỗi:** `401`, `403`, `404`, `409`, `422`.

### 6.3. Gửi yêu cầu tham gia nhóm — `POST /api/groups/:id/join`
- **Auth:** Bearer Token
- **Request Body:** `{ "answer_text": "Em là sinh viên lớp IT3180..." }`
- **Nghiệp vụ:**
  - Kiểm tra nhóm `ACTIVE`, user chưa `ACTIVE`, không `BANNED`, chưa có yêu cầu `PENDING`.
  - Nếu `auto_approve_rules.is_enabled = true` và thỏa mọi điều kiện khác `null`: `status = 'APPROVED'`, `decision_type = 'AUTO'`, kích hoạt `group_members` (`ACTIVE`, `MEMBER`), ghi Audit Log `AUTO_APPROVE_MEMBER`.
  - Nếu không đạt hoặc rule tắt: `status = 'PENDING'`, `decision_type = null`, `membership = null`.
- **Response `201`:**
```json
{
  "success": true,
  "data": {
    "join_request": {
      "id": 5,
      "group_id": 1,
      "user_id": 4,
      "answer_text": "...",
      "status": "APPROVED",
      "decision_type": "AUTO",
      "reviewed_by": null,
      "reviewed_at": "...",
      "created_at": "..."
    },
    "membership": { "id": 14, "group_id": 1, "user_id": 4, "role": "MEMBER", "status": "ACTIVE", "joined_at": "..." },
    "evaluation": {
      "rule_enabled": true,
      "passed": true,
      "failed_reasons": [],
      "account_age_days": 61
    }
  }
}
```
  (Nếu chuyển `PENDING`, `evaluation.failed_reasons` chứa danh sách lý do cụ thể không đạt Auto-Approval.)
- **Lỗi:** `401`, `403 FORBIDDEN` (bị `BANNED`), `404`, `409 CONFLICT` (đã là thành viên, đã có `PENDING`, hoặc nhóm `ARCHIVED`).

### 6.4. Danh sách yêu cầu tham gia — `GET /api/groups/:id/join-requests`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Query Parameters:** `status` (`ALL` mặc định | `PENDING` | `APPROVED` | `REJECTED`), `page`, `limit`.
- **Response `200`:** `{ "success": true, "data": { "items": [...], "pagination": {...} } }`
- **Lỗi:** `400`, `401`, `403`, `404`.

### 6.5. Duyệt thủ công yêu cầu — `POST /api/groups/:id/join-requests/:requestId/approve`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Response `200`:** `{ "success": true, "data": { "join_request": {...}, "membership": {...} } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (request không ở trạng thái `PENDING`).

### 6.6. Từ chối thủ công yêu cầu — `POST /api/groups/:id/join-requests/:requestId/reject`
- **Auth:** Bearer Token | **Quyền:** `ADMIN` trở lên
- **Response `200`:** `{ "success": true, "data": { ...joinRequest } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (request không ở trạng thái `PENDING`).

---

## 7. Posts, Comments & Reactions

### 7.1. Danh sách bài viết trong nhóm — `GET /api/groups/:id/posts`
- **Auth:** Tùy chọn (Bắt buộc + `ACTIVE` member nếu nhóm `PRIVATE`; bắt buộc `MODERATOR+` nếu `status=PENDING`)
- **Query Parameters:**
  - `status`: `PUBLISHED` (mặc định) | `PENDING` (chỉ `OWNER`, `ADMIN`, `MODERATOR`; `MEMBER` gọi sẽ nhận `403`)
  - `page`, `limit`
- **Response `200`:**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 1,
        "group_id": 1,
        "author_id": 1,
        "content": "...",
        "status": "PUBLISHED",
        "approved_by": null,
        "approved_at": null,
        "created_at": "...",
        "updated_at": "...",
        "author": { "id": 1, "username": "owner_minh", "full_name": "Nguyễn Văn Minh", "avatar_url": "..." },
        "comment_count": 1,
        "reactions": { "LIKE": 2, "LOVE": 1, "HAHA": 0, "SAD": 0, "ANGRY": 0, "total": 3 },
        "my_reaction": "LOVE"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 2, "total_pages": 1 }
  }
}
```
- **Lỗi:** `400`, `401`, `403`, `404`.

### 7.2. Đăng bài viết — `POST /api/groups/:id/posts`
- **Auth:** Bearer Token | **Quyền:** `MEMBER` trở lên (`ACTIVE`)
- **Request Body:** `{ "content": "Nội dung bài viết...", "attachments"?: [{ "filename": "anh.png", "mime_type": "image/png", "data_base64": "data:image/png;base64,..." }] }` (tối đa 4 tệp, mỗi tệp tối đa 5MB; hỗ trợ ảnh PNG/JPG/WEBP/GIF và tài liệu PDF/DOCX/XLSX/PPTX/TXT/CSV/ZIP).
- **Nghiệp vụ:** `MEMBER` đăng trong nhóm bật `require_post_approval` → `PENDING`; ngược lại → `PUBLISHED`. Trigger DB `trg_posts_after_insert_audit` tự ghi Audit Log `POST_CREATED`.
- **Response `201`:** `{ "success": true, "data": { ...post, "attachments": [...] } }`
- **Lỗi:** `401`, `403`, `404`, `409`, `422`.

### 7.3. Chỉnh sửa bài viết — `PATCH /api/posts/:id`
- **Auth:** Bearer Token | **Quyền:** Thành viên `ACTIVE` của nhóm và là tác giả bài viết
- **Request Body:** `{ "content": "Nội dung đã cập nhật" }`
- **Response `200`:** `{ "success": true, "data": { ...post } }`
- **Lỗi:** `401`, `403`, `404`, `409`, `422`.

### 7.4. Xóa bài viết (Soft Delete) — `DELETE /api/posts/:id`
- **Auth:** Bearer Token | **Quyền:** Tác giả bài viết hoặc `MODERATOR` trở lên trong nhóm
- **Nghiệp vụ:** Chuyển `status = 'REMOVED'`, ghi Audit Log `POST_REMOVED`.
- **Response `200`:** `{ "success": true, "data": { ...post } }`
- **Lỗi:** `401`, `403`, `404`, `409`.

### 7.5. Duyệt bài viết PENDING — `POST /api/posts/:id/approve`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên trong nhóm của bài viết
- **Response `200`:** `{ "success": true, "data": { ...post } }` (`status = 'PUBLISHED'`, ghi Audit Log `POST_APPROVED`).
- **Lỗi:** `401`, `403`, `404`, `409`.

### 7.6. Từ chối bài viết PENDING — `POST /api/posts/:id/reject`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên trong nhóm của bài viết
- **Response `200`:** `{ "success": true, "data": { ...post } }` (`status = 'REJECTED'`, ghi Audit Log `POST_REJECTED`).
- **Lỗi:** `401`, `403`, `404`, `409`.

### 7.7. Danh sách bình luận bài viết — `GET /api/posts/:id/comments`
- **Auth:** Tùy chọn (Bắt buộc + `ACTIVE` member nếu nhóm `PRIVATE`)
- **Response `200`:** Trả đồng thời danh sách phẳng `items` và cây lồng nhau `tree` (bình luận `REMOVED` giữ nguyên vị trí với nội dung `[Bình luận đã bị xóa]` để không đứt cây hội thoại).
- **Lỗi:** `401`, `403`, `404`.

### 7.8. Tạo bình luận / phản hồi — `POST /api/posts/:id/comments`
- **Auth:** Bearer Token | **Quyền:** `MEMBER` trở lên (`ACTIVE`) trên bài viết `PUBLISHED`
- **Request Body:** `{ "content": "Nội dung bình luận", "parent_id": null, "attachments"?: [{ "filename": "tai-lieu.pdf", "mime_type": "application/pdf", "data_base64": "..." }] }` (`parent_id` tùy chọn; nếu có phải thuộc cùng `post_id`; tối đa 4 tệp ≤ 5MB).
- **Response `201`:** `{ "success": true, "data": { ...comment, "attachments": [...] } }`
- **Lỗi:** `401`, `403`, `404`, `409`, `422`.

### 7.9. Chỉnh sửa bình luận — `PATCH /api/comments/:id`
- **Auth:** Bearer Token | **Quyền:** Tác giả bình luận (đang là thành viên `ACTIVE` của nhóm)
- **Request Body:** `{ "content": "Nội dung bình luận đã chỉnh sửa" }`
- **Response `200`:** `{ "success": true, "data": { ...comment } }`
- **Lỗi:** `401`, `403`, `404`, `409` (bình luận đã `REMOVED`), `422`.

### 7.10. Xóa bình luận (Soft Delete) — `DELETE /api/comments/:id`
- **Auth:** Bearer Token | **Quyền:** Tác giả bình luận hoặc `MODERATOR` trở lên trong nhóm
- **Nghiệp vụ:** Chuyển `status = 'REMOVED'` (không xóa bình luận con), ghi Audit Log `COMMENT_REMOVED`.
- **Response `200`:** `{ "success": true, "data": { ...comment } }`
- **Lỗi:** `401`, `403`, `404`, `409`.

### 7.11. Tải / xem tệp đính kèm — `GET /api/attachments/:id`
- **Auth:** Tùy chọn (Bắt buộc Bearer Token + thành viên `ACTIVE` nếu thuộc nhóm `PRIVATE`; bắt buộc `MODERATOR+` nếu thuộc bài viết `PENDING`)
- **Response `200`:** Trả dữ liệu nhị phân tệp với `X-Content-Type-Options: nosniff` (`inline` cho ảnh, `attachment` cho tài liệu).
- **Lỗi:** `401`, `403`, `404`.

### 7.12. Thả / đổi / hủy cảm xúc — `POST /api/posts/:id/reactions/toggle`
- **Auth:** Bearer Token | **Quyền:** `MEMBER` trở lên (`ACTIVE`) trên bài viết `PUBLISHED`
- **Request Body:** `{ "reaction_type": "LIKE" | "LOVE" | "HAHA" | "SAD" | "ANGRY" }`
- **Response `200`:**
```json
{
  "success": true,
  "data": {
    "post_id": 1,
    "action": "ADDED",
    "user_reaction": "LIKE",
    "counts": { "LIKE": 3, "LOVE": 1, "HAHA": 0, "SAD": 0, "ANGRY": 0, "total": 4 }
  }
}
```
  (`action`: `ADDED` | `UPDATED` | `REMOVED`; khi `REMOVED`, `user_reaction` là `null`).
- **Lỗi:** `401`, `403`, `404`, `409`, `422`.

---

## 8. Reports (`/api/reports`, `/api/groups/:id/reports`)

### 8.1. Tạo báo cáo vi phạm — `POST /api/reports`
- **Auth:** Bearer Token (phải là thành viên `ACTIVE` của nhóm chứa đối tượng bị báo cáo)
- **Request Body:** (chỉ định **đúng một** trong `post_id` hoặc `comment_id`; `group_id` tùy chọn nhưng nếu truyền phải khớp nhóm của đối tượng)
```json
{
  "post_id": 7,
  "reason": "SPAM_QUANG_CAO",
  "description": "Bài viết quảng cáo trái phép"
}
```
- **Response `201`:** `{ "success": true, "data": { ...reportRow } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (nội dung đã `REMOVED` hoặc bạn đã có báo cáo `OPEN` cho cùng nội dung này), `422`.

### 8.2. Danh sách báo cáo trong nhóm — `GET /api/groups/:id/reports`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên
- **Query Parameters:** `status` (`ALL` mặc định | `OPEN` | `RESOLVED` | `DISMISSED`), `page`, `limit`.
- **Response `200`:** `{ "success": true, "data": { "items": [...], "pagination": {...} } }`
- **Lỗi:** `400`, `401`, `403`, `404`.

### 8.3. Xử lý xác nhận vi phạm — `PATCH /api/reports/:id/resolve`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên trong nhóm của báo cáo
- **Request Body:**
```json
{
  "resolution": "Xác nhận spam, đã gỡ bài viết và tăng 1 vi phạm.",
  "remove_content": true,
  "increment_violation": true
}
```
  (`remove_content` và `increment_violation` mặc định `true`).
- **Nghiệp vụ:** Chạy trong 1 transaction; chỉ xử lý report đang `OPEN`; cập nhật `RESOLVED`, tùy chọn xóa mềm nội dung (`REMOVED`), tăng `violation_count` của tác giả **tối đa 1 lần cho mỗi bài viết/bình luận** (nếu đối tượng đã có report `RESOLVED` trước đó thì không cộng thêm), ghi Audit Log `REPORT_RESOLVED`.
- **Response `200`:** `{ "success": true, "data": { "report": {...}, "content_removed": true, "violation_incremented": true } }`
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT` (report đã đóng), `422`.

### 8.4. Bác bỏ báo cáo — `PATCH /api/reports/:id/dismiss`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên trong nhóm của báo cáo
- **Request Body:** `{ "resolution"?: "Không phát hiện vi phạm" }`
- **Response `200`:** `{ "success": true, "data": { ...reportRow } }` (`status = 'DISMISSED'`, ghi Audit Log `REPORT_DISMISSED`).
- **Lỗi:** `401`, `403`, `404`, `409 CONFLICT`.

---

## 9. Analytics & Audit Logs (`/api/groups/:id`)

### 9.1. Thống kê hoạt động nhóm — `GET /api/groups/:id/analytics`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên
- **Query Parameters:** `days` (mặc định `30`, tối đa `365`)
- **Response `200`:**
```json
{
  "success": true,
  "data": {
    "group_id": 1,
    "group_name": "Cộng đồng Lập trình Bách Khoa",
    "range_days": 30,
    "summary": {
      "active_member_count": 4,
      "total_posts": 2,
      "published_post_count": 2,
      "pending_post_count": 0,
      "total_comments": 4,
      "published_comment_count": 4,
      "total_reactions": 6,
      "open_report_count": 0,
      "handled_report_count": 0,
      "last_activity_at": "..."
    },
    "posts_breakdown": { "PUBLISHED": 2, "PENDING": 0, "REJECTED": 0, "REMOVED": 0 },
    "reactions_breakdown": { "LIKE": 3, "LOVE": 2, "HAHA": 1, "SAD": 0, "ANGRY": 0 },
    "reports_summary": { "open": 0, "resolved": 0, "dismissed": 0, "handled": 0, "total": 0 },
    "join_approvals": {
      "auto_approved": 1,
      "manual_approved": 0,
      "manual_rejected": 0,
      "pending": 1,
      "total_approved": 1,
      "auto_approval_rate": 100,
      "manual_approval_rate": 0
    },
    "daily": {
      "new_members": [{ "date": "2026-11-29", "count": 1 }],
      "posts": [{ "date": "2026-12-14", "count": 1 }],
      "comments": [{ "date": "2026-12-15", "count": 3 }],
      "reactions": [{ "date": "2026-12-14", "count": 1 }]
    }
  }
}
```
- **Lỗi:** `400`, `401`, `403`, `404`.

### 9.2. Nhật ký kiểm toán nhóm — `GET /api/groups/:id/audit-logs`
- **Auth:** Bearer Token | **Quyền:** `MODERATOR` trở lên
- **Query Parameters:** `action` (lọc theo mã hành động, ví dụ `POST_CREATED`, `AUTO_APPROVE_MEMBER`, `MEMBER_BANNED`), `page` (mặc định `1`), `limit` (mặc định `20`, tối đa `100`).
- **Sắp xếp:** Thời gian giảm dần (`created_at DESC, id DESC`). Không hỗ trợ sửa/xóa Audit Logs.
- **Response `200`:** `{ "success": true, "data": { "items": [...], "pagination": {...} } }`
- **Lỗi:** `400`, `401`, `403`, `404`.
