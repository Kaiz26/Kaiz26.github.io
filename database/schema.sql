-- =============================================================================
-- IT3180 - Quản lý cộng đồng và người dùng mạng xã hội
-- Database Schema (SQLite 3, 3NF, Pure SQL)
-- Thời gian lưu dạng TEXT theo chuẩn ISO-8601 UTC: YYYY-MM-DDTHH:MM:SSZ
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. Bảng users: Quản lý tài khoản, hồ sơ, quyền riêng tư và số lần vi phạm
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) >= 3),
    email TEXT NOT NULL UNIQUE CHECK (instr(email, '@') > 1),
    password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
    birth_date TEXT,
    avatar_url TEXT,
    bio TEXT NOT NULL DEFAULT '',
    hide_email INTEGER NOT NULL DEFAULT 0 CHECK (hide_email IN (0, 1)),
    hide_birth_date INTEGER NOT NULL DEFAULT 0 CHECK (hide_birth_date IN (0, 1)),
    violation_count INTEGER NOT NULL DEFAULT 0 CHECK (violation_count >= 0),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DELETED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- -----------------------------------------------------------------------------
-- 2. Bảng groups: Quản lý cộng đồng / nhóm
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    description TEXT NOT NULL DEFAULT '',
    privacy TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (privacy IN ('PUBLIC', 'PRIVATE')),
    require_post_approval INTEGER NOT NULL DEFAULT 0 CHECK (require_post_approval IN (0, 1)),
    created_by INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- -----------------------------------------------------------------------------
-- 3. Bảng group_members: Thành viên nhóm, vai trò RBAC và lịch sử trạng thái
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'ADMIN', 'MODERATOR', 'MEMBER')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT', 'BANNED')),
    joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    banned_at TEXT,
    banned_by INTEGER,
    ban_reason TEXT,
    UNIQUE (group_id, user_id),
    CHECK (
        status <> 'BANNED'
        OR (banned_at IS NOT NULL AND banned_by IS NOT NULL AND length(trim(COALESCE(ban_reason, ''))) > 0)
    ),
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (banned_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 4. Bảng join_requests: Lịch sử yêu cầu tham gia nhóm (AUTO / MANUAL)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS join_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    answer_text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    decision_type TEXT CHECK (decision_type IN ('AUTO', 'MANUAL') OR decision_type IS NULL),
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (
        (status = 'PENDING' AND decision_type IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL)
        OR (status = 'APPROVED' AND decision_type = 'AUTO' AND reviewed_at IS NOT NULL)
        OR (status IN ('APPROVED', 'REJECTED') AND decision_type = 'MANUAL' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    ),
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (reviewed_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- -----------------------------------------------------------------------------
-- 5. Bảng auto_approve_rules: Cấu hình tự động xét duyệt thành viên (1-1 với groups)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auto_approve_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL UNIQUE,
    is_enabled INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0, 1)),
    min_account_age_days INTEGER CHECK (min_account_age_days IS NULL OR min_account_age_days >= 0),
    max_violations INTEGER CHECK (max_violations IS NULL OR max_violations >= 0),
    required_keyword TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_by INTEGER,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 6. Bảng posts: Bài viết trong nhóm, hỗ trợ duyệt bài và xóa mềm (REMOVED)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    content TEXT NOT NULL CHECK (length(trim(content)) > 0),
    status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PENDING', 'PUBLISHED', 'REJECTED', 'REMOVED')),
    approved_by INTEGER,
    approved_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (author_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (approved_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 7. Bảng comments: Bình luận đa cấp bằng parent_id (xóa mềm REMOVED)
--    Lưu ý: Ràng buộc parent_id thuộc cùng post_id được kiểm tra tại tầng Service
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    parent_id INTEGER,
    content TEXT NOT NULL CHECK (length(trim(content)) > 0),
    status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'REMOVED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (parent_id IS NULL OR parent_id <> id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (author_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (parent_id) REFERENCES comments(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- -----------------------------------------------------------------------------
-- 8. Bảng reactions: Cảm xúc trên bài viết (1 reaction / user / post)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    post_id INTEGER NOT NULL,
    reaction_type TEXT NOT NULL CHECK (reaction_type IN ('LIKE', 'LOVE', 'HAHA', 'SAD', 'ANGRY')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- -----------------------------------------------------------------------------
-- 9. Bảng reports: Báo cáo vi phạm cho đúng 1 bài viết HOẶC đúng 1 bình luận
--    Lưu ý: Xác nhận đối tượng thuộc đúng group_id được kiểm tra tại tầng Service
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    group_id INTEGER NOT NULL,
    post_id INTEGER,
    comment_id INTEGER,
    reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
    resolution TEXT,
    handled_by INTEGER,
    handled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (
        (post_id IS NOT NULL AND comment_id IS NULL)
        OR (post_id IS NULL AND comment_id IS NOT NULL)
    ),
    CHECK (
        (status = 'OPEN' AND handled_by IS NULL AND handled_at IS NULL)
        OR (status IN ('RESOLVED', 'DISMISSED') AND handled_by IS NOT NULL AND handled_at IS NOT NULL)
    ),
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (comment_id) REFERENCES comments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (handled_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- -----------------------------------------------------------------------------
-- 10. Bảng audit_logs: Nhật ký kiểm toán bất biến (không CASCADE DELETE)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER,
    group_id INTEGER,
    action TEXT NOT NULL CHECK (length(trim(action)) > 0),
    target_type TEXT NOT NULL CHECK (length(trim(target_type)) > 0),
    target_id INTEGER,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 11. Bảng attachments: Tệp và ảnh đính kèm cho bài viết hoặc bình luận
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER,
    comment_id INTEGER,
    uploader_id INTEGER NOT NULL,
    original_name TEXT NOT NULL CHECK (length(trim(original_name)) > 0),
    stored_name TEXT NOT NULL UNIQUE CHECK (length(trim(stored_name)) > 0),
    mime_type TEXT NOT NULL CHECK (length(trim(mime_type)) > 0),
    file_size INTEGER NOT NULL CHECK (file_size > 0),
    is_image INTEGER NOT NULL DEFAULT 0 CHECK (is_image IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (
        (post_id IS NOT NULL AND comment_id IS NULL)
        OR (post_id IS NULL AND comment_id IS NOT NULL)
    ),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (comment_id) REFERENCES comments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (uploader_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- =============================================================================
-- INDEXES
-- Ghi chú: Các cột/tổ hợp đã có ràng buộc UNIQUE gồm users(username), users(email),
-- group_members(group_id, user_id), auto_approve_rules(group_id), và
-- reactions(user_id, post_id) đã được SQLite tự động đánh unique index nên không
-- tạo thêm index trùng lặp.
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_group_members_group_status
    ON group_members (group_id, status);

CREATE INDEX IF NOT EXISTS idx_group_members_user_id
    ON group_members (user_id);

CREATE INDEX IF NOT EXISTS idx_groups_name_status
    ON groups (name, status);

CREATE INDEX IF NOT EXISTS idx_join_requests_group_status_created
    ON join_requests (group_id, status, created_at);

-- Đảm bảo mỗi user chỉ có tối đa 1 yêu cầu PENDING trong cùng 1 nhóm
CREATE UNIQUE INDEX IF NOT EXISTS uq_join_requests_pending
    ON join_requests (group_id, user_id)
    WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_posts_group_status_created
    ON posts (group_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_comments_post_parent
    ON comments (post_id, parent_id);

CREATE INDEX IF NOT EXISTS idx_reactions_post_id
    ON reactions (post_id);

CREATE INDEX IF NOT EXISTS idx_reports_group_status_created
    ON reports (group_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_audit_logs_group_created
    ON audit_logs (group_id, created_at);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
    ON audit_logs (action, created_at);

CREATE INDEX IF NOT EXISTS idx_attachments_post_id
    ON attachments (post_id);

CREATE INDEX IF NOT EXISTS idx_attachments_comment_id
    ON attachments (comment_id);

-- =============================================================================
-- TRIGGER
-- Tự động ghi Audit Log hành động POST_CREATED ngay sau khi INSERT vào posts.
-- Backend KHÔNG được ghi trùng sự kiện POST_CREATED.
-- =============================================================================

CREATE TRIGGER IF NOT EXISTS trg_posts_after_insert_audit
AFTER INSERT ON posts
BEGIN
    INSERT INTO audit_logs (
        actor_id,
        group_id,
        action,
        target_type,
        target_id,
        details_json,
        created_at
    )
    VALUES (
        NEW.author_id,
        NEW.group_id,
        'POST_CREATED',
        'POST',
        NEW.id,
        json_object('status', NEW.status, 'source', 'db_trigger'),
        NEW.created_at
    );
END;

-- =============================================================================
-- VIEW: v_group_activity_stats
-- Trả về thống kê cho TẤT CẢ các nhóm (bao gồm cả nhóm chưa có hoạt động),
-- sử dụng truy vấn con độc lập để tránh nhân bản số liệu do JOIN nhiều bảng.
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_group_activity_stats AS
SELECT
    g.id AS group_id,
    g.name AS group_name,
    (
        SELECT COUNT(*)
        FROM group_members gm
        WHERE gm.group_id = g.id
          AND gm.status = 'ACTIVE'
    ) AS active_member_count,
    (
        SELECT COUNT(*)
        FROM posts p
        WHERE p.group_id = g.id
          AND p.status = 'PUBLISHED'
    ) AS published_post_count,
    (
        SELECT COUNT(*)
        FROM comments c
        INNER JOIN posts p ON p.id = c.post_id
        WHERE p.group_id = g.id
          AND c.status = 'PUBLISHED'
    ) AS published_comment_count,
    (
        SELECT COUNT(*)
        FROM reactions r
        INNER JOIN posts p ON p.id = r.post_id
        WHERE p.group_id = g.id
    ) AS reaction_count,
    (
        SELECT COUNT(*)
        FROM reports rp
        WHERE rp.group_id = g.id
          AND rp.status = 'OPEN'
    ) AS open_report_count,
    (
        SELECT MAX(activity_ts)
        FROM (
            SELECT p.created_at AS activity_ts
            FROM posts p
            WHERE p.group_id = g.id
            UNION ALL
            SELECT c.created_at AS activity_ts
            FROM comments c
            INNER JOIN posts p ON p.id = c.post_id
            WHERE p.group_id = g.id
            UNION ALL
            SELECT r.created_at AS activity_ts
            FROM reactions r
            INNER JOIN posts p ON p.id = r.post_id
            WHERE p.group_id = g.id
            UNION ALL
            SELECT rp.created_at AS activity_ts
            FROM reports rp
            WHERE rp.group_id = g.id
            UNION ALL
            SELECT al.created_at AS activity_ts
            FROM audit_logs al
            WHERE al.group_id = g.id
        )
    ) AS last_activity_at
FROM groups g;
