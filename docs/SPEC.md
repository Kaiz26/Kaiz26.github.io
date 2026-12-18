# ĐẶC TẢ HỆ THỐNG (SYSTEM SPECIFICATION)

**Môn học:** Nhập môn Công nghệ Phần mềm (IT3180)  
**Đề tài:** Thiết kế quản lý cộng đồng và người dùng mạng xã hội  
**Phiên bản:** 1.0 (Giai đoạn 1 — Khởi tạo cấu trúc, Đặc tả và Cơ sở dữ liệu)

---

## 1. Tổng quan & Mục tiêu

Hệ thống là ứng dụng web quản lý cộng đồng trực tuyến cho phép người dùng đăng ký tài khoản, quản lý hồ sơ và quyền riêng tư, tạo và tham gia các nhóm cộng đồng (`PUBLIC` / `PRIVATE`), đăng bài viết, thảo luận qua bình luận đa cấp, thả cảm xúc, báo cáo nội dung vi phạm, xét duyệt thành viên tự động hoặc thủ công, phân quyền theo vai trò cấp nhóm (RBAC), lưu vết kiểm toán (Audit Logs) và xem thống kê hoạt động cộng đồng.

### 1.1. Ràng buộc công nghệ bắt buộc

| Thành phần | Công nghệ / Quy ước |
| --- | --- |
| Backend | Node.js + Express + TypeScript |
| Database | SQLite sử dụng thư viện `better-sqlite3` |
| Truy vấn SQL | SQL thuần thông qua Prepared Statements (tuyệt đối không dùng ORM) |
| Frontend | HTML, CSS và TypeScript/JavaScript thuần (không dùng React, Vue, Angular, Tailwind hay framework khác) |
| Kiến trúc | Monolith đơn giản 3 tầng (`Routes/Controllers -> Services -> Repositories -> SQLite`), không Microservices, không Docker |
| Định dạng thời gian | `TEXT` chuẩn ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`) |
| Mã hóa mật khẩu | `bcryptjs` (tuyệt đối không lưu plaintext) |

### 1.2. Quy ước đặt tên thống nhất

Để tránh sai lệch giữa tầng cơ sở dữ liệu, backend và frontend:

- **Tên bảng:** `snake_case`, số nhiều (`users`, `groups`, `group_members`, `join_requests`, `auto_approve_rules`, `posts`, `comments`, `reactions`, `reports`, `audit_logs`).
- **Tên cột & trường JSON:** thống nhất `snake_case` xuyên suốt database và payload JSON (ví dụ: `group_id`, `author_id`, `parent_id`, `require_post_approval`, `violation_count`, `min_account_age_days`, `created_at`).
- **Giá trị Boolean:** lưu dạng `INTEGER` (`0` = false, `1` = true) trong SQLite; API chuẩn hóa sang `boolean` (`false`/`true`) khi trao đổi JSON.
- **Tên Enum:** viết hoa `UPPER_SNAKE_CASE` (ví dụ: `OWNER`, `ADMIN`, `MODERATOR`, `MEMBER`, `PUBLIC`, `PRIVATE`, `PUBLISHED`, `PENDING`, `REMOVED`).
- **Tên View & Trigger:** tiền tố `v_` cho View (`v_group_activity_stats`), tiền tố `trg_` cho Trigger (`trg_posts_after_insert_audit`).
- **Định dạng REST Endpoint:** danh từ số nhiều, `kebab-case` dưới tiền tố `/api` (ví dụ: `/api/groups/:groupId/join-requests`, `/api/groups/:groupId/auto-approve-rules`).

---

## 2. Phạm vi hệ thống

### 2.1. Trong phạm vi (IN-SCOPE)

#### A. Quản lý người dùng
- Đăng ký tài khoản mới, đăng nhập, đăng xuất.
- Xem và chỉnh sửa hồ sơ cá nhân (`full_name`, `birth_date`, `avatar_url`, `bio`).
- Quản lý thông tin tài khoản và trạng thái tài khoản (`ACTIVE`, `SUSPENDED`, `DELETED`).
- Cài đặt quyền riêng tư: ẩn email (`hide_email`), ẩn ngày sinh (`hide_birth_date`).
- Theo dõi số lần vi phạm (`violation_count`) của từng người dùng.

#### B. Quản lý cộng đồng (Groups)
- Tạo nhóm mới, chỉnh sửa thông tin nhóm, lưu trữ nhóm (`ARCHIVED`), tìm kiếm nhóm theo tên/trạng thái.
- Hai chế độ hiển thị nhóm: `PUBLIC` (công khai) và `PRIVATE` (riêng tư).
- Xem thông tin chi tiết nhóm và danh sách thành viên.
- Gửi yêu cầu tham gia nhóm kèm câu trả lời đăng ký (`answer_text`), rời nhóm.
- Quản lý thành viên (kick, ban, unban, đổi vai trò, chuyển quyền sở hữu) và bảo toàn lịch sử thành viên.

#### C. Phân quyền RBAC cấp nhóm
Bốn vai trò theo thứ tự phân cấp chặt chẽ:

`OWNER` > `ADMIN` > `MODERATOR` > `MEMBER`

- `OWNER`: Chủ sở hữu nhóm, toàn quyền quản lý.
- `ADMIN`: Quản trị viên nhóm, quản lý thành viên cấp thấp hơn và vận hành nhóm.
- `MODERATOR`: Người kiểm duyệt nội dung và xử lý báo cáo vi phạm.
- `MEMBER`: Thành viên thông thường của nhóm.

#### D. Tự động xét duyệt thành viên (Auto-Approval)
- Cấu hình bộ quy tắc `auto_approve_rules` cho từng nhóm (tối đa 1 bộ quy tắc mỗi nhóm).
- Các điều kiện xét duyệt có thể bật/tắt độc lập (để `NULL` nếu không áp dụng):
  - Tuổi tài khoản tối thiểu (`min_account_age_days`).
  - Số lần vi phạm tối đa (`max_violations`).
  - Từ khóa bắt buộc trong câu trả lời đăng ký (`required_keyword`).
- Nếu thỏa mãn tất cả điều kiện được bật: tự động chuyển yêu cầu sang `APPROVED`, thêm/kích hoạt thành viên và ghi Audit Log.
- Nếu không đạt bất kỳ điều kiện nào: chuyển yêu cầu sang `PENDING` để quản trị viên xét duyệt thủ công.

#### E. Quản lý nội dung
- Đăng, chỉnh sửa, xóa bài viết (xóa mềm bằng trạng thái `REMOVED`).
- Cơ chế duyệt bài viết (`require_post_approval`) trước khi hiển thị lên bảng tin nhóm.
- Bình luận đa cấp thông qua khóa ngoại đệ quy `parent_id`.
- Thả, thay đổi và gỡ bỏ cảm xúc trên bài viết với 5 loại: `LIKE`, `LOVE`, `HAHA`, `SAD`, `ANGRY`.
- Báo cáo bài viết hoặc bình luận vi phạm.
- Quản trị viên/kiểm duyệt viên xử lý báo cáo (`RESOLVED` hoặc `DISMISSED`), có thể xóa nội dung vi phạm và tăng `violation_count`.

#### F. Giám sát & Thống kê
- Audit Logs ghi nhận toàn bộ thao tác quản trị quan trọng (cả thao tác người dùng và thao tác tự động của hệ thống).
- Dashboard thống kê theo nhóm: số thành viên đang hoạt động, bài viết đã xuất bản, bình luận đã xuất bản, cảm xúc, báo cáo đang mở.
- Thống kê tỷ lệ xét duyệt thành viên tự động (`AUTO`) so với duyệt thủ công (`MANUAL`).
- Theo dõi hoạt động cộng đồng theo ngày.

### 2.2. Ngoài phạm vi (OUT-OF-SCOPE)

Hệ thống **không** triển khai các tính năng sau:
- Chat realtime (nhắn tin trực tiếp, WebSocket).
- Kết bạn 1-1 / theo dõi cá nhân.
- Story ngắn hạn.
- Thuật toán gợi ý cộng đồng hoặc gợi ý nội dung (Recommendation Engine).
- Livestream.
- Gọi thoại / gọi video.
- Hệ thống thanh toán / ví điện tử.

---

## 3. Tác nhân & Ma trận phân quyền (RBAC Matrix)

### 3.1. Các tác nhân hệ thống

1. **Guest (Khách chưa đăng nhập):** Đăng ký, đăng nhập, xem danh sách/thông tin cơ bản của nhóm `PUBLIC`.
2. **Authenticated User (Người dùng đã đăng nhập):** Quản lý hồ sơ & quyền riêng tư của bản thân, tìm kiếm nhóm, tạo nhóm mới (tự động là `OWNER`), gửi yêu cầu tham gia nhóm.
3. **MEMBER / MODERATOR / ADMIN / OWNER:** Vai trò của một người dùng có trạng thái `ACTIVE` trong một nhóm cụ thể.
4. **SYSTEM:** Tác nhân tự động thực hiện Auto-Approval hoặc Trigger trong SQLite (`actor_id = NULL` hoặc ghi rõ ngữ cảnh hệ thống).

### 3.2. Ma trận phân quyền cấp nhóm

| Chức năng | OWNER | ADMIN | MODERATOR | MEMBER |
| --- | :---: | :---: | :---: | :---: |
| Xem thông tin nhóm & bài viết `PUBLISHED` | Có | Có | Có | Có |
| Đăng bài viết (trực tiếp `PUBLISHED`) | Có | Có | Có | Không (nếu nhóm bật `require_post_approval` -> `PENDING`) |
| Sửa / xóa bài viết của chính mình | Có | Có | Có | Có |
| Duyệt / từ chối bài viết `PENDING` | Có | Có | Có | Không |
| Xóa bài viết / bình luận vi phạm của thành viên khác | Có | Có | Có | Không |
| Bình luận & trả lời bình luận | Có | Có | Có | Có |
| Thả / đổi / bỏ reaction | Có | Có | Có | Có |
| Tạo báo cáo (report) | Có | Có | Có | Có |
| Xem & xử lý báo cáo (`RESOLVED`/`DISMISSED`) | Có | Có | Có | Không |
| Duyệt / từ chối `join_requests` | Có | Có | Không | Không |
| Cấu hình `auto_approve_rules` | Có | Có | Không | Không |
| Kick / Ban / Unban thành viên cấp thấp hơn | Có | Có (chỉ `MODERATOR`, `MEMBER`) | Không | Không |
| Thay đổi vai trò thành viên | Có (trừ tự hạ cấp nếu là `OWNER` duy nhất) | Có (chỉ giữa `MODERATOR` <-> `MEMBER`) | Không | Không |
| Chỉnh sửa thông tin nhóm / bật tắt duyệt bài | Có | Có | Không | Không |
| Lưu trữ nhóm (`ARCHIVED`) | Có | Không | Không | Không |
| Chuyển quyền sở hữu (`OWNER`) | Có | Không | Không | Không |
| Xem Audit Logs & Dashboard thống kê nhóm | Có | Có | Có (xem báo cáo/kiểm duyệt) | Không |

---

## 4. Quy tắc nghiệp vụ bắt buộc (Business Rules)

### 4.1. Phân quyền RBAC (BR-RBAC)
1. **BR-RBAC-01:** `OWNER` có toàn quyền quản lý nhóm.
2. **BR-RBAC-02:** `ADMIN` được quản lý thành viên cấp thấp hơn (`MODERATOR`, `MEMBER`), nhưng không được thay đổi quyền, kick hoặc ban `OWNER` hay `ADMIN` khác.
3. **BR-RBAC-03:** `MODERATOR` được kiểm duyệt bài viết và xử lý báo cáo, nhưng không được thay đổi role của bất kỳ ai.
4. **BR-RBAC-04:** `MEMBER` chỉ được sử dụng các chức năng dành cho thành viên thông thường.
5. **BR-RBAC-05:** Không được gán hoặc thay đổi vai trò `OWNER` thông qua API đổi role thông thường.
6. **BR-RBAC-06:** Không được hạ cấp hoặc cho rời nhóm đối với `OWNER` cuối cùng của nhóm.
7. **BR-RBAC-07:** Chỉ `OWNER` mới được thực hiện thao tác chuyển quyền sở hữu nhóm (sang một thành viên `ACTIVE` khác trong nhóm; sau khi chuyển, chủ cũ chuyển về `ADMIN`).
8. **BR-RBAC-08:** Không bao giờ tin tưởng `role` do client gửi lên; mọi kiểm tra quyền phải truy vấn trực tiếp từ bảng `group_members` trong database (với điều kiện `status = 'ACTIVE'`).

### 4.2. Quản lý thành viên (BR-MEM)
1. **BR-MEM-01:** Một người dùng chỉ có tối đa một bản ghi membership trong một nhóm (`UNIQUE(group_id, user_id)`).
2. **BR-MEM-02:** Trạng thái membership gồm 3 giá trị: `ACTIVE`, `LEFT`, `BANNED`.
3. **BR-MEM-03:** Không được xóa cứng (DELETE) bản ghi `group_members` khi rời nhóm, kick hoặc ban; luôn giữ bản ghi để bảo toàn lịch sử.
4. **BR-MEM-04:** Khi kick một thành viên, cập nhật `status = 'LEFT'` (và reset `role = 'MEMBER'`).
5. **BR-MEM-05:** Khi ban một thành viên, cập nhật `status = 'BANNED'`, đồng thời lưu đầy đủ `banned_at`, `banned_by` và `ban_reason`.
6. **BR-MEM-06:** Người dùng đang ở trạng thái `BANNED` trong nhóm không được phép gửi yêu cầu tham gia nhóm đó.
7. **BR-MEM-07:** Khi unban một thành viên, chuyển trạng thái từ `BANNED` về `LEFT`; người dùng không tự động quay lại nhóm mà phải gửi yêu cầu tham gia mới.

### 4.3. Tự động xét duyệt thành viên (BR-AUTO)
1. **BR-AUTO-01:** Mỗi nhóm có tối đa một bộ `auto_approve_rules` (`UNIQUE(group_id)`).
2. **BR-AUTO-02:** Nếu `is_enabled = 0` (false) hoặc nhóm chưa cấu hình rule, mọi yêu cầu tham gia mới đều có trạng thái `PENDING`.
3. **BR-AUTO-03:** Nếu `is_enabled = 1` (true), hệ thống kiểm tra toàn bộ các điều kiện khác `NULL` được cấu hình.
4. **BR-AUTO-04:** `min_account_age_days`: tuổi tài khoản (tính từ `users.created_at` đến thời điểm hiện tại) phải lớn hơn hoặc bằng giá trị này.
5. **BR-AUTO-05:** `max_violations`: `users.violation_count` phải nhỏ hơn hoặc bằng giá trị này.
6. **BR-AUTO-06:** `required_keyword`: câu trả lời `answer_text` phải chứa từ khóa này, so sánh không phân biệt chữ hoa/chữ thường.
7. **BR-AUTO-07:** Nếu `required_keyword` là `NULL` hoặc chuỗi rỗng (sau khi trim) thì bỏ qua điều kiện từ khóa.
8. **BR-AUTO-08:** Nếu bất kỳ điều kiện nào không đạt, yêu cầu chuyển sang `PENDING` để chờ quản trị viên duyệt thủ công (tuyệt đối không tự động `REJECTED`).
9. **BR-AUTO-09:** Khi auto-approve thành công: cập nhật yêu cầu thành `status = 'APPROVED'`, `decision_type = 'AUTO'`, `reviewed_at = now`, tạo mới hoặc cập nhật bản ghi `group_members` thành `status = 'ACTIVE'`, `role = 'MEMBER'`, `joined_at = now` và ghi Audit Log (`JOIN_REQUEST_AUTO_APPROVED`).
10. **BR-AUTO-10:** Một người dùng không được có nhiều hơn một yêu cầu ở trạng thái `PENDING` trong cùng một nhóm tại cùng một thời điểm (ràng buộc ở cả tầng service và partial unique index trong SQLite).

### 4.4. Quản lý bài viết (BR-POST)
1. **BR-POST-01:** Chỉ thành viên có `status = 'ACTIVE'` trong nhóm (và nhóm đang `ACTIVE`) mới được đăng bài viết.
2. **BR-POST-02:** Nếu nhóm bật `require_post_approval = 1` và người đăng có vai trò `MEMBER`, bài viết mới tạo sẽ ở trạng thái `PENDING`.
3. **BR-POST-03:** Các vai trò `OWNER`, `ADMIN`, `MODERATOR` được đăng bài trực tiếp ở trạng thái `PUBLISHED` (bỏ qua hàng đợi duyệt).
4. **BR-POST-04:** Bài viết ở trạng thái `PENDING` chỉ có thể được duyệt (`PUBLISHED`) hoặc từ chối (`REJECTED`) bởi `OWNER`, `ADMIN` hoặc `MODERATOR` của nhóm đó (lưu `approved_by` và `approved_at`).
5. **BR-POST-05:** Chỉ bài viết ở trạng thái `PUBLISHED` mới hiển thị trên bảng tin (feed) thông thường của nhóm.
6. **BR-POST-06:** Xóa bài viết phải sử dụng xóa mềm bằng cách chuyển sang trạng thái `REMOVED` để bảo toàn lịch sử bình luận, báo cáo và kiểm toán.

### 4.5. Quản lý bình luận (BR-CMT)
1. **BR-CMT-01:** Chỉ thành viên `ACTIVE` của nhóm mới được bình luận (trên bài viết ở trạng thái `PUBLISHED`).
2. **BR-CMT-02:** Bình luận hỗ trợ cấu trúc cây đa cấp thông qua cột `parent_id` tham chiếu `comments(id)`.
3. **BR-CMT-03:** Khi `parent_id` khác `NULL`, service bắt buộc kiểm tra bình luận cha tồn tại và thuộc **cùng một bài viết** (`parent.post_id === current.post_id`).
4. **BR-CMT-04:** Khi xóa bình luận, chuyển trạng thái sang `REMOVED` (không xóa cứng) nhằm giữ nguyên cấu trúc chuỗi hội thoại cho các bình luận con.

### 4.6. Cảm xúc / Reactions (BR-REACT)
1. **BR-REACT-01:** Chỉ thành viên `ACTIVE` mới được thả cảm xúc trên bài viết `PUBLISHED` của nhóm.
2. **BR-REACT-02:** Mỗi người dùng chỉ có tối đa 1 reaction cho mỗi bài viết (`UNIQUE(user_id, post_id)`), thuộc tập `{LIKE, LOVE, HAHA, SAD, ANGRY}`.
3. **BR-REACT-03:** Thay đổi cảm xúc thực hiện bằng câu lệnh `UPDATE`; hủy cảm xúc thực hiện bằng câu lệnh `DELETE`.

### 4.7. Báo cáo vi phạm (BR-RPT)
1. **BR-RPT-01:** Thành viên `ACTIVE` có thể báo cáo bài viết hoặc bình luận vi phạm trong nhóm.
2. **BR-RPT-02:** Mỗi báo cáo chỉ được trỏ đến **đúng một** đối tượng: hoặc `post_id` khác `NULL` và `comment_id` là `NULL`, hoặc `post_id` là `NULL` và `comment_id` khác `NULL` (ràng buộc bằng `CHECK` trong database).
3. **BR-RPT-03:** Trạng thái báo cáo gồm 3 giá trị: `OPEN`, `RESOLVED`, `DISMISSED`.
4. **BR-RPT-04:** Khi xử lý báo cáo (chỉ `OWNER`, `ADMIN`, `MODERATOR` được phép), hệ thống bắt buộc lưu `handled_by`, `handled_at` và `resolution`.
5. **BR-RPT-05:** Nếu kết luận có vi phạm (`RESOLVED`), quản trị viên có thể chuyển nội dung vi phạm sang `REMOVED` và tăng `users.violation_count` của tác giả lên 1.
6. **BR-RPT-06:** Chỉ tăng `violation_count` **đúng một lần** cho mỗi lần xử lý report có kết luận vi phạm (chỉ xử lý các report đang ở trạng thái `OPEN`, không cho xử lý lặp lại).

### 4.8. Quyền riêng tư (BR-PRIV)
1. **BR-PRIV-01:** Người dùng có thể bật/tắt tùy chọn `hide_email` và `hide_birth_date`.
2. **BR-PRIV-02:** Chủ tài khoản luôn xem được đầy đủ `email` và `birth_date` của chính mình.
3. **BR-PRIV-03:** Khi người dùng khác xem hồ sơ, nếu `hide_email = 1` thì không trả về `email` (trả `null` hoặc ẩn); nếu `hide_birth_date = 1` thì không trả về `birth_date`.

### 4.9. Nhật ký kiểm toán (BR-AUDIT)
1. **BR-AUDIT-01:** Ghi nhận toàn bộ thao tác quản trị và kiểm duyệt quan trọng trong nhóm.
2. **BR-AUDIT-02:** Ghi cả thao tác do người dùng thực hiện (`actor_id` khác `NULL`) và thao tác tự động của hệ thống (`actor_id = NULL` hoặc kèm cờ trong `details_json`).
3. **BR-AUDIT-03:** Mỗi bản ghi Audit Log phải lưu đủ: `actor_id`, `group_id`, `action`, `target_type`, `target_id`, `details_json`, `created_at`.
4. **BR-AUDIT-04:** Audit Log là dữ liệu chỉ ghi thêm (append-only): không cung cấp API cho người dùng thông thường chỉnh sửa hoặc xóa Audit Log; không dùng `ON DELETE CASCADE` làm mất lịch sử Audit Log.
5. **BR-AUDIT-05 (Phối hợp Trigger):** Sự kiện `POST_CREATED` được ghi tự động bởi SQLite Trigger `trg_posts_after_insert_audit`. Tầng Backend **tuyệt đối không** ghi trùng sự kiện `POST_CREATED`.

#### Danh mục mã `action` chuẩn hóa trong `audit_logs`

| Nhóm | Mã `action` | `target_type` | Nguồn ghi |
| --- | --- | --- | --- |
| Nhóm | `GROUP_CREATED`, `GROUP_UPDATED`, `GROUP_ARCHIVED` | `GROUP` | Backend Service |
| Thành viên | `MEMBER_ROLE_UPDATED`, `OWNERSHIP_TRANSFERRED`, `MEMBER_KICKED`, `MEMBER_BANNED`, `MEMBER_UNBANNED`, `MEMBER_LEFT` | `GROUP_MEMBER` | Backend Service |
| Xét duyệt | `AUTO_APPROVE_RULES_UPDATED` | `AUTO_APPROVE_RULE` | Backend Service |
| Xét duyệt | `JOIN_REQUEST_AUTO_APPROVED`, `JOIN_REQUEST_APPROVED`, `JOIN_REQUEST_REJECTED` | `JOIN_REQUEST` | Backend Service |
| Bài viết | `POST_CREATED` | `POST` | **SQLite Trigger** |
| Bài viết | `POST_APPROVED`, `POST_REJECTED`, `POST_REMOVED` | `POST` | Backend Service |
| Bình luận | `COMMENT_REMOVED` | `COMMENT` | Backend Service |
| Báo cáo | `REPORT_RESOLVED`, `REPORT_DISMISSED` | `REPORT` | Backend Service |

---

## 5. Thiết kế cơ sở dữ liệu tổng quan

Cơ sở dữ liệu SQLite (`database/app.db`) được thiết kế chuẩn 3NF, bật `PRAGMA foreign_keys = ON`, gồm **10 bảng**, **1 Trigger** và **1 View**:

1. `users`: thông tin tài khoản, hồ sơ, cờ quyền riêng tư, số lần vi phạm, trạng thái.
2. `groups`: thông tin cộng đồng, chế độ `PUBLIC`/`PRIVATE`, cờ duyệt bài, trạng thái `ACTIVE`/`ARCHIVED`.
3. `group_members`: quan hệ thành viên giữa `users` và `groups`, lưu vai trò RBAC và lịch sử `ACTIVE`/`LEFT`/`BANNED`.
4. `join_requests`: lịch sử yêu cầu gia nhập, câu trả lời đăng ký, kết quả duyệt `AUTO`/`MANUAL`.
5. `auto_approve_rules`: quy tắc xét duyệt thành viên tự động (quan hệ 1-1 với `groups`).
6. `posts`: bài viết thuộc nhóm, trạng thái kiểm duyệt và xóa mềm.
7. `comments`: bình luận đa cấp (`parent_id` tự tham chiếu `comments.id`).
8. `reactions`: cảm xúc của người dùng trên bài viết (`UNIQUE(user_id, post_id)`).
9. `reports`: báo cáo vi phạm cho bài viết hoặc bình luận (CHECK loại trừ lẫn nhau).
10. `audit_logs`: nhật ký kiểm toán bất biến.
- **Trigger:** `trg_posts_after_insert_audit` — tự động chèn bản ghi `POST_CREATED` vào `audit_logs` sau khi `INSERT` vào `posts`.
- **View:** `v_group_activity_stats` — tổng hợp số liệu hoạt động của từng nhóm (bao gồm cả nhóm chưa có hoạt động) bằng các truy vấn con tương quan/gom nhóm độc lập nhằm tránh nhân bản số liệu do JOIN nhiều bảng.

Chi tiết DDL xem tại `database/schema.sql` và dữ liệu mẫu xem tại `database/seed.sql`.

---

## 6. Danh mục API dự kiến (Định hướng cho Giai đoạn 2)

> Lưu ý: Phần này chốt chuẩn đường dẫn và tên trường cho các giai đoạn triển khai tiếp theo; không triển khai mã nguồn API ở Giai đoạn 1.

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Users:** `GET /api/users/:userId`, `PATCH /api/users/me`, `PATCH /api/users/me/privacy`
- **Groups:** `GET /api/groups`, `POST /api/groups`, `GET /api/groups/:groupId`, `PATCH /api/groups/:groupId`, `POST /api/groups/:groupId/archive`
- **Members & RBAC:** `GET /api/groups/:groupId/members`, `POST /api/groups/:groupId/leave`, `PATCH /api/groups/:groupId/members/:userId/role`, `POST /api/groups/:groupId/transfer-ownership`, `POST /api/groups/:groupId/members/:userId/kick`, `POST /api/groups/:groupId/members/:userId/ban`, `POST /api/groups/:groupId/members/:userId/unban`
- **Join Requests & Auto-Approval:** `POST /api/groups/:groupId/join-requests`, `GET /api/groups/:groupId/join-requests`, `POST /api/groups/:groupId/join-requests/:requestId/approve`, `POST /api/groups/:groupId/join-requests/:requestId/reject`, `GET /api/groups/:groupId/auto-approve-rules`, `PUT /api/groups/:groupId/auto-approve-rules`
- **Posts:** `GET /api/groups/:groupId/posts`, `POST /api/groups/:groupId/posts`, `PATCH /api/posts/:postId`, `DELETE /api/posts/:postId`, `POST /api/posts/:postId/approve`, `POST /api/posts/:postId/reject`
- **Comments:** `GET /api/posts/:postId/comments`, `POST /api/posts/:postId/comments`, `PATCH /api/comments/:commentId`, `DELETE /api/comments/:commentId`
- **Reactions:** `PUT /api/posts/:postId/reactions`, `DELETE /api/posts/:postId/reactions`
- **Reports:** `POST /api/groups/:groupId/reports`, `GET /api/groups/:groupId/reports`, `POST /api/groups/:groupId/reports/:reportId/handle`
- **Monitoring & Dashboard:** `GET /api/groups/:groupId/audit-logs`, `GET /api/groups/:groupId/stats`, `GET /api/groups/:groupId/stats/daily`, `GET /api/groups/:groupId/stats/approvals`
