-- =============================================================================
-- IT3180 - Dữ liệu mẫu demo tiếng Việt (database/seed.sql)
-- Lưu ý: password_hash sử dụng placeholder '__DEMO_PASSWORD_PLACEHOLDER__' và
-- sẽ được backend/src/db/init.ts cập nhật bằng bcryptjs (mật khẩu: Demo123!)
-- ngay trong cùng transaction khởi tạo.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. Người dùng mẫu (6 users)
-- -----------------------------------------------------------------------------
INSERT INTO users (
    id, username, email, password_hash, full_name, birth_date, avatar_url, bio,
    hide_email, hide_birth_date, violation_count, status, created_at, updated_at
) VALUES
(
    1, 'owner_minh', 'owner@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Nguyễn Văn Minh', '1999-05-14', 'https://example.local/avatars/owner.png',
    'Chủ sở hữu cộng đồng, phụ trách định hướng và vận hành hệ thống.',
    0, 0, 0, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-180 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-180 days')
),
(
    2, 'admin_lan', 'admin@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Trần Thị Lan', '2001-08-22', 'https://example.local/avatars/admin.png',
    'Quản trị viên nhóm, hỗ trợ quản lý thành viên và cấu hình xét duyệt.',
    1, 0, 0, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-120 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-120 days')
),
(
    3, 'mod_hung', 'moderator@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Lê Quốc Hùng', '2002-11-03', 'https://example.local/avatars/mod.png',
    'Người kiểm duyệt bài viết và xử lý báo cáo vi phạm trong cộng đồng.',
    0, 1, 0, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-90 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-90 days')
),
(
    4, 'olduser_tuan', 'olduser@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Phạm Anh Tuấn', '2003-03-19', 'https://example.local/avatars/olduser.png',
    'Sinh viên IT3180, thành viên lâu năm tích cực trao đổi kiến thức.',
    0, 0, 0, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-61 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-61 days')
),
(
    5, 'newuser_ha', 'newuser@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Vũ Thu Hà', '2004-09-10', 'https://example.local/avatars/newuser.png',
    'Tài khoản mới đăng ký, muốn tham gia cộng đồng học lập trình.',
    1, 1, 0, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')
),
(
    6, 'violator_nam', 'violator@demo.local', '__DEMO_PASSWORD_PLACEHOLDER__',
    'Hoàng Hải Nam', '2002-01-27', 'https://example.local/avatars/violator.png',
    'Tài khoản có lịch sử vi phạm dùng để kiểm thử quy tắc kiểm duyệt và auto-approval.',
    0, 0, 3, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-45 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days')
);

-- -----------------------------------------------------------------------------
-- 2. Nhóm cộng đồng mẫu (3 groups: PUBLIC, PRIVATE, PUBLIC + duyệt bài)
-- -----------------------------------------------------------------------------
INSERT INTO groups (
    id, name, description, privacy, require_post_approval, created_by, status, created_at, updated_at
) VALUES
(
    1,
    'Cộng đồng Lập trình Bách Khoa',
    'Nhóm công khai chia sẻ kiến thức lập trình, cấu trúc dữ liệu, SQL và phát triển web.',
    'PUBLIC', 0, 1, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-150 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 days')
),
(
    2,
    'CLB Bảo mật & Hệ thống Riêng tư',
    'Nhóm riêng tư chuyên thảo luận bảo mật ứng dụng web, RBAC và quản trị hệ thống.',
    'PRIVATE', 0, 1, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-100 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-15 days')
),
(
    3,
    'Diễn đàn Chia sẻ Đồ án CNPM',
    'Nhóm công khai có bật kiểm duyệt bài viết trước khi đăng nhằm đảm bảo chất lượng tài liệu IT3180.',
    'PUBLIC', 1, 1, 'ACTIVE',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-80 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days')
);

-- -----------------------------------------------------------------------------
-- 3. Thành viên nhóm (group_members): đủ OWNER, ADMIN, MODERATOR, MEMBER
--    và đủ trạng thái ACTIVE, LEFT, BANNED để giữ lịch sử membership
-- -----------------------------------------------------------------------------
INSERT INTO group_members (
    id, group_id, user_id, role, status, joined_at, banned_at, banned_by, ban_reason
) VALUES
-- Group 1: Cộng đồng Lập trình Bách Khoa
(1, 1, 1, 'OWNER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-150 days'), NULL, NULL, NULL),
(2, 1, 2, 'ADMIN', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-110 days'), NULL, NULL, NULL),
(3, 1, 3, 'MODERATOR', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-85 days'), NULL, NULL, NULL),
(4, 1, 4, 'MEMBER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 days'), NULL, NULL, NULL),
(5, 1, 6, 'MEMBER', 'BANNED', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-40 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-12 days'), 2, 'Đăng quảng cáo spam nhiều lần vi phạm nội quy nhóm'),

-- Group 2: CLB Bảo mật & Hệ thống Riêng tư
(6, 2, 1, 'OWNER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-100 days'), NULL, NULL, NULL),
(7, 2, 2, 'ADMIN', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-95 days'), NULL, NULL, NULL),
(8, 2, 4, 'MEMBER', 'LEFT', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-50 days'), NULL, NULL, NULL),

-- Group 3: Diễn đàn Chia sẻ Đồ án CNPM
(9, 3, 1, 'OWNER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-80 days'), NULL, NULL, NULL),
(10, 3, 2, 'ADMIN', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-75 days'), NULL, NULL, NULL),
(11, 3, 3, 'MODERATOR', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-70 days'), NULL, NULL, NULL),
(12, 3, 4, 'MEMBER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days'), NULL, NULL, NULL),
(13, 3, 6, 'MEMBER', 'ACTIVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 days'), NULL, NULL, NULL);

-- -----------------------------------------------------------------------------
-- 4. Cấu hình Auto-Approval Rules
-- -----------------------------------------------------------------------------
INSERT INTO auto_approve_rules (
    id, group_id, is_enabled, min_account_age_days, max_violations, required_keyword, updated_at, updated_by
) VALUES
(
    1, 1, 1, 30, 0, 'IT3180',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days'), 1
),
(
    2, 2, 0, NULL, NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days'), 1
),
(
    3, 3, 1, 7, 1, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 days'), 2
);

-- -----------------------------------------------------------------------------
-- 5. Yêu cầu tham gia nhóm (join_requests):
--    - 1 yêu cầu AUTO APPROVED (olduser vào Group 1)
--    - 1 yêu cầu PENDING do không đạt min_account_age_days (newuser vào Group 1)
--    - 1 yêu cầu MANUAL REJECTED (violator vào Group 2)
--    - 1 yêu cầu MANUAL APPROVED (olduser vào Group 3)
-- -----------------------------------------------------------------------------
INSERT INTO join_requests (
    id, group_id, user_id, answer_text, status, decision_type, reviewed_by, reviewed_at, created_at
) VALUES
(
    1, 1, 4,
    'Em là sinh viên lớp IT3180, mong muốn tham gia học hỏi và trao đổi về SQLite và TypeScript.',
    'APPROVED', 'AUTO', NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 days')
),
(
    2, 1, 5,
    'Mình đang học môn IT3180 và muốn vào nhóm để theo dõi bài viết kỹ thuật.',
    'PENDING', NULL, NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-6 hours')
),
(
    3, 2, 6,
    'Cho mình tham gia nhóm để xem tài liệu bảo mật nội bộ.',
    'REJECTED', 'MANUAL', 2,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-11 days')
),
(
    4, 3, 4,
    'Em xin tham gia diễn đàn để chia sẻ tài liệu đặc tả và thiết kế đồ án CNPM.',
    'APPROVED', 'MANUAL', 1,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-31 days')
);

-- -----------------------------------------------------------------------------
-- 6. Bài viết (posts): đủ PUBLISHED, PENDING, REMOVED
--    Ghi chú: Trigger trg_posts_after_insert_audit sẽ TỰ ĐỘNG ghi POST_CREATED
--    vào bảng audit_logs cho mỗi bài viết bên dưới.
-- -----------------------------------------------------------------------------
INSERT INTO posts (
    id, group_id, author_id, content, status, approved_by, approved_at, created_at, updated_at
) VALUES
(
    1, 1, 1,
    'Chào mừng mọi người đến với Cộng đồng Lập trình Bách Khoa! Vui lòng đọc kỹ nội quy cộng đồng trước khi đăng bài và bình luận.',
    'PUBLISHED', NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 days')
),
(
    2, 1, 4,
    'Mình vừa hoàn thành thiết kế schema SQLite chuẩn 3NF với better-sqlite3 cho đồ án IT3180. Mọi người góp ý giúp mình về chiến lược đánh index nhé!',
    'PUBLISHED', NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days')
),
(
    3, 2, 2,
    'Tổng hợp các nguyên tắc thiết kế RBAC cấp nhóm: luôn kiểm tra vai trò từ database, không tin role phía client gửi lên và bảo vệ chủ sở hữu cuối cùng.',
    'PUBLISHED', NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days')
),
(
    4, 3, 3,
    'Hướng dẫn xây dựng tài liệu SPEC.md rõ ràng, phân định IN-SCOPE / OUT-OF-SCOPE và thiết kế kịch bản kiểm thử cho buổi bảo vệ đồ án CNPM.',
    'PUBLISHED', 3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days')
),
(
    5, 3, 4,
    'Xin chia sẻ sơ đồ quan hệ cơ sở dữ liệu và luồng hoạt động của Auto-Approval Rules trong đồ án quản lý cộng đồng. Nhờ anh chị kiểm duyệt giúp bài viết ạ!',
    'PENDING', NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-8 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-8 hours')
),
(
    6, 3, 6,
    'Nhận làm thuê đồ án giá rẻ, cam kết qua môn 100%, liên hệ ngay!',
    'REMOVED', NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-6 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days')
),
(
    7, 3, 6,
    'Bán bộ slide thuyết trình mẫu và mã nguồn cũ không rõ nguồn gốc, ai cần nhắn tin nhé.',
    'PUBLISHED', 2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days')
);

-- -----------------------------------------------------------------------------
-- 7. Bình luận đa cấp (comments): có 3 cấp lồng nhau và 1 bình luận REMOVED
-- -----------------------------------------------------------------------------
INSERT INTO comments (
    id, post_id, author_id, parent_id, content, status, created_at, updated_at
) VALUES
(
    1, 2, 2, NULL,
    'Thiết kế rất mạch lạc! Bạn nhớ luôn chạy PRAGMA foreign_keys = ON trên mỗi kết nối SQLite nhé.',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+2 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+2 hours')
),
(
    2, 2, 4, 1,
    'Cảm ơn chị Lan, em đã thêm PRAGMA foreign_keys = ON vào cả schema.sql và script init.ts ạ.',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+3 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+3 hours')
),
(
    3, 2, 3, 2,
    'Chuẩn luôn! Sau khi seed xong bạn chạy thêm PRAGMA foreign_key_check và PRAGMA integrity_check để chắc chắn không có lỗi dữ liệu.',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+4 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+4 hours')
),
(
    4, 1, 4, NULL,
    'Em đã đọc kỹ nội quy nhóm, rất vui được tham gia cùng mọi người!',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-19 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-19 days')
),
(
    5, 4, 6, NULL,
    '[Bình luận có nội dung công kích đã bị quản trị viên gỡ bỏ]',
    'REMOVED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+1 hour'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+3 hours')
),
(
    6, 4, 3, 5,
    'Nhắc nhở các thành viên giữ thái độ trao đổi tôn trọng và xây dựng trong diễn đàn.',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+3 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+3 hours')
),
(
    7, 4, 6, NULL,
    'Bài viết hơi dài, mong lần sau tóm tắt thêm bảng kiểm tra nhanh ở cuối bài.',
    'PUBLISHED',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day', '-4 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day', '-4 hours')
);

-- -----------------------------------------------------------------------------
-- 8. Cảm xúc (reactions): đủ cả 5 loại LIKE, LOVE, HAHA, SAD, ANGRY
-- -----------------------------------------------------------------------------
INSERT INTO reactions (
    id, user_id, post_id, reaction_type, created_at, updated_at
) VALUES
(1, 2, 1, 'LOVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-24 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-24 days')),
(2, 3, 1, 'LIKE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-24 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-24 days')),
(3, 4, 1, 'LIKE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-19 days')),
(4, 1, 2, 'LOVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days', '+1 hour'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days', '+1 hour')),
(5, 2, 2, 'LIKE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+1 hour'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+1 hour')),
(6, 3, 2, 'HAHA', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+2 hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-4 days', '+2 hours')),
(7, 1, 3, 'LIKE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days')),
(8, 4, 4, 'LOVE', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days')),
(9, 3, 7, 'ANGRY', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')),
(10, 4, 7, 'SAD', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day', '+1 hour'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day', '+1 hour'));

-- -----------------------------------------------------------------------------
-- 9. Báo cáo vi phạm (reports): đủ OPEN, RESOLVED, DISMISSED cho post và comment
-- -----------------------------------------------------------------------------
INSERT INTO reports (
    id, reporter_id, group_id, post_id, comment_id, reason, description,
    status, resolution, handled_by, handled_at, created_at
) VALUES
(
    1, 4, 3, 7, NULL,
    'SPAM_QUANG_CAO',
    'Bài viết có dấu hiệu rao bán tài liệu không đúng mục đích học thuật của diễn đàn.',
    'OPEN', NULL, NULL, NULL,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-12 hours')
),
(
    2, 4, 3, 6, NULL,
    'VI_PHAM_HOC_THUAT',
    'Quảng cáo dịch vụ làm thuê đồ án vi phạm quy định học thuật.',
    'RESOLVED',
    'Đã xác minh vi phạm, chuyển bài viết sang REMOVED và tăng 1 lần vi phạm cho tác giả.',
    3,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-6 days', '+2 hours')
),
(
    3, 4, 3, NULL, 5,
    'NGON_TU_KHONG_PHU_HOP',
    'Bình luận có lời lẽ công kích cá nhân trong bài hướng dẫn.',
    'RESOLVED',
    'Đã chuyển bình luận sang trạng thái REMOVED và tăng 1 lần vi phạm cho tác giả.',
    3,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+3 hours'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+2 hours')
),
(
    4, 4, 3, NULL, 7,
    'SPAM',
    'Nghi ngờ bình luận mang tính gây nhiễu.',
    'DISMISSED',
    'Nội dung chỉ là góp ý trình bày bài viết, không vi phạm quy tắc cộng đồng.',
    2,
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day'),
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day', '-2 hours')
);

-- -----------------------------------------------------------------------------
-- 10. Nhật ký kiểm toán bổ sung (audit_logs)
--     Lưu ý: Không chèn POST_CREATED vì Trigger trg_posts_after_insert_audit
--     đã tự động tạo 7 bản ghi POST_CREATED tương ứng với 7 bài viết ở trên.
-- -----------------------------------------------------------------------------
INSERT INTO audit_logs (
    actor_id, group_id, action, target_type, target_id, details_json, created_at
) VALUES
(
    1, 1, 'GROUP_CREATED', 'GROUP', 1,
    '{"name":"Cộng đồng Lập trình Bách Khoa","privacy":"PUBLIC"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-150 days')
),
(
    1, 2, 'GROUP_CREATED', 'GROUP', 2,
    '{"name":"CLB Bảo mật & Hệ thống Riêng tư","privacy":"PRIVATE"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-100 days')
),
(
    1, 3, 'GROUP_CREATED', 'GROUP', 3,
    '{"name":"Diễn đàn Chia sẻ Đồ án CNPM","privacy":"PUBLIC","require_post_approval":true}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-80 days')
),
(
    1, 1, 'AUTO_APPROVE_RULES_UPDATED', 'AUTO_APPROVE_RULE', 1,
    '{"is_enabled":true,"min_account_age_days":30,"max_violations":0,"required_keyword":"IT3180"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days')
),
(
    NULL, 1, 'JOIN_REQUEST_AUTO_APPROVED', 'JOIN_REQUEST', 1,
    '{"user_id":4,"decision_type":"AUTO","matched_keyword":"IT3180"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 days')
),
(
    2, 1, 'MEMBER_BANNED', 'GROUP_MEMBER', 5,
    '{"target_user_id":6,"reason":"Đăng quảng cáo spam nhiều lần vi phạm nội quy nhóm"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-12 days')
),
(
    2, 2, 'JOIN_REQUEST_REJECTED', 'JOIN_REQUEST', 3,
    '{"user_id":6,"decision_type":"MANUAL"}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 days')
),
(
    3, 3, 'REPORT_RESOLVED', 'REPORT', 2,
    '{"target_type":"POST","target_id":6,"action_taken":"POST_REMOVED","violation_incremented":true}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-5 days')
),
(
    2, 3, 'REPORT_DISMISSED', 'REPORT', 4,
    '{"target_type":"COMMENT","target_id":7,"violation_incremented":false}',
    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')
);
