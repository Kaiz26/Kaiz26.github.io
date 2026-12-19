/**
 * LocalDbEngine — Bộ mô phỏng CSDL chuẩn 3NF (10 bảng + 1 Trigger + 1 View)
 * Đồng bộ 100% schema.sql, seed.sql và toàn bộ Business Rules trong docs/SPEC.md.
 * Tự động kích hoạt khi mở web qua file:// hoặc GitHub Pages (không có Express backend).
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'it3180_community_db_v3';
  const SOLE_ADMIN_USERNAME = 'admin_tuyen';
  const ROLE_RANK = { ADMIN: 2, USER: 1 };
  const VALID_REACTIONS = ['LIKE', 'LOVE', 'HAHA', 'SAD', 'ANGRY'];

  function isoOffset(daysOffset = 0, hoursOffset = 0) {
    const ms = Date.now() + daysOffset * 86400000 + hoursOffset * 3600000;
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function nowUtcIso() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function createSeedState() {
    const posts = [
      {
        id: 1,
        group_id: 1,
        author_id: 1,
        content:
          'Chào mừng mọi người đến với Cộng đồng Lập trình Bách Khoa! Vui lòng đọc kỹ nội quy cộng đồng trước khi đăng bài và bình luận.',
        status: 'PUBLISHED',
        approved_by: null,
        approved_at: null,
        created_at: isoOffset(-25),
        updated_at: isoOffset(-25),
      },
      {
        id: 2,
        group_id: 1,
        author_id: 4,
        content:
          'Mình vừa hoàn thành thiết kế schema SQLite chuẩn 3NF với better-sqlite3 cho đồ án IT3180. Mọi người góp ý giúp mình về chiến lược đánh index nhé!',
        status: 'PUBLISHED',
        approved_by: null,
        approved_at: null,
        created_at: isoOffset(-5),
        updated_at: isoOffset(-5),
      },
      {
        id: 3,
        group_id: 2,
        author_id: 2,
        content:
          'Tổng hợp các nguyên tắc thiết kế RBAC cấp nhóm: luôn kiểm tra vai trò từ database, không tin role phía client gửi lên và bảo vệ chủ sở hữu cuối cùng.',
        status: 'PUBLISHED',
        approved_by: null,
        approved_at: null,
        created_at: isoOffset(-4),
        updated_at: isoOffset(-4),
      },
      {
        id: 4,
        group_id: 3,
        author_id: 1,
        content:
          'Hướng dẫn xây dựng tài liệu SPEC.md rõ ràng, phân định phạm vi hệ thống và thiết kế kịch bản kiểm thử cho buổi bảo vệ đồ án CNPM.',
        status: 'PUBLISHED',
        approved_by: 1,
        approved_at: isoOffset(-3),
        created_at: isoOffset(-3),
        updated_at: isoOffset(-3),
      },
      {
        id: 5,
        group_id: 3,
        author_id: 4,
        content:
          'Xin chia sẻ sơ đồ quan hệ cơ sở dữ liệu và luồng hoạt động của Auto-Approval Rules trong đồ án quản lý cộng đồng. Nhờ admin kiểm duyệt giúp bài viết ạ!',
        status: 'PENDING',
        approved_by: null,
        approved_at: null,
        created_at: isoOffset(0, -8),
        updated_at: isoOffset(0, -8),
      },
      {
        id: 6,
        group_id: 3,
        author_id: 6,
        content: 'Nhận làm thuê đồ án giá rẻ, cam kết qua môn 100%, liên hệ ngay!',
        status: 'REMOVED',
        approved_by: null,
        approved_at: null,
        created_at: isoOffset(-6),
        updated_at: isoOffset(-5),
      },
      {
        id: 7,
        group_id: 3,
        author_id: 6,
        content: 'Bán bộ slide thuyết trình mẫu và mã nguồn cũ không rõ nguồn gốc, ai cần nhắn tin nhé.',
        status: 'PUBLISHED',
        approved_by: 1,
        approved_at: isoOffset(-2),
        created_at: isoOffset(-2),
        updated_at: isoOffset(-2),
      },
    ];

    // Giả lập đúng Trigger trg_posts_after_insert_audit tạo 7 bản ghi POST_CREATED
    let auditId = 1;
    const triggerLogs = posts.map((p) => ({
      id: auditId++,
      actor_id: p.author_id,
      group_id: p.group_id,
      action: 'POST_CREATED',
      target_type: 'POST',
      target_id: p.id,
      details_json: JSON.stringify({ status: p.status, source: 'db_trigger' }),
      created_at: p.created_at,
    }));

    const extraAuditLogs = [
      {
        id: auditId++,
        actor_id: 1,
        group_id: 1,
        action: 'GROUP_CREATED',
        target_type: 'GROUP',
        target_id: 1,
        details_json: JSON.stringify({ name: 'Cộng đồng Lập trình Bách Khoa', privacy: 'PRIVATE' }),
        created_at: isoOffset(-150),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 2,
        action: 'GROUP_CREATED',
        target_type: 'GROUP',
        target_id: 2,
        details_json: JSON.stringify({ name: 'CLB Bảo mật & Hệ thống Riêng tư', privacy: 'PRIVATE' }),
        created_at: isoOffset(-100),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 3,
        action: 'GROUP_CREATED',
        target_type: 'GROUP',
        target_id: 3,
        details_json: JSON.stringify({
          name: 'Diễn đàn Chia sẻ Đồ án CNPM',
          privacy: 'PUBLIC',
          require_post_approval: true,
        }),
        created_at: isoOffset(-80),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 1,
        action: 'AUTO_APPROVE_RULES_UPDATED',
        target_type: 'AUTO_APPROVE_RULE',
        target_id: 1,
        details_json: JSON.stringify({
          is_enabled: true,
          min_account_age_days: 30,
          max_violations: 0,
          required_keyword: 'IT3180',
        }),
        created_at: isoOffset(-30),
      },
      {
        id: auditId++,
        actor_id: null,
        group_id: 1,
        action: 'JOIN_REQUEST_AUTO_APPROVED',
        target_type: 'JOIN_REQUEST',
        target_id: 1,
        details_json: JSON.stringify({ user_id: 4, decision_type: 'AUTO', matched_keyword: 'IT3180' }),
        created_at: isoOffset(-20),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 1,
        action: 'MEMBER_BANNED',
        target_type: 'GROUP_MEMBER',
        target_id: 5,
        details_json: JSON.stringify({
          target_user_id: 6,
          reason: 'Đăng quảng cáo spam nhiều lần vi phạm nội quy nhóm',
        }),
        created_at: isoOffset(-12),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 2,
        action: 'JOIN_REQUEST_REJECTED',
        target_type: 'JOIN_REQUEST',
        target_id: 3,
        details_json: JSON.stringify({ user_id: 6, decision_type: 'MANUAL' }),
        created_at: isoOffset(-10),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 3,
        action: 'REPORT_RESOLVED',
        target_type: 'REPORT',
        target_id: 2,
        details_json: JSON.stringify({
          target_type: 'POST',
          target_id: 6,
          action_taken: 'POST_REMOVED',
          violation_incremented: true,
        }),
        created_at: isoOffset(-5),
      },
      {
        id: auditId++,
        actor_id: 1,
        group_id: 3,
        action: 'REPORT_DISMISSED',
        target_type: 'REPORT',
        target_id: 4,
        details_json: JSON.stringify({
          target_type: 'COMMENT',
          target_id: 7,
          violation_incremented: false,
        }),
        created_at: isoOffset(-1),
      },
    ];

    return {
      currentUserId: 1,
      users: [
        {
          id: 1,
          username: 'admin_tuyen',
          email: 'admin@demo.local',
          password: 'Demo123!',
          full_name: 'Nguyễn Văn Tuyên',
          birth_date: '2004-05-14',
          avatar_url: null,
          bio: 'Quản trị viên duy nhất (ADMIN), phụ trách vận hành cộng đồng, xét duyệt thành viên và kiểm duyệt nội dung.',
          hide_email: false,
          hide_birth_date: false,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: isoOffset(-180),
          updated_at: isoOffset(-180),
        },
        {
          id: 2,
          username: 'lan_tran',
          email: 'lan@demo.local',
          password: 'Demo123!',
          full_name: 'Trần Thị Lan',
          birth_date: '2001-08-22',
          avatar_url: null,
          bio: 'Thành viên cộng đồng, quan tâm đến thiết kế cơ sở dữ liệu và phát triển web.',
          hide_email: true,
          hide_birth_date: false,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: isoOffset(-120),
          updated_at: isoOffset(-120),
        },
        {
          id: 3,
          username: 'hung_le',
          email: 'hung@demo.local',
          password: 'Demo123!',
          full_name: 'Lê Quốc Hùng',
          birth_date: '2002-11-03',
          avatar_url: null,
          bio: 'Thành viên tích cực thảo luận và chia sẻ tài liệu học tập.',
          hide_email: false,
          hide_birth_date: true,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: isoOffset(-90),
          updated_at: isoOffset(-90),
        },
        {
          id: 4,
          username: 'tuan_pham',
          email: 'tuan@demo.local',
          password: 'Demo123!',
          full_name: 'Phạm Anh Tuấn',
          birth_date: '2003-03-19',
          avatar_url: null,
          bio: 'Sinh viên IT3180, thành viên lâu năm tích cực trao đổi kiến thức.',
          hide_email: false,
          hide_birth_date: false,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: isoOffset(-61),
          updated_at: isoOffset(-61),
        },
        {
          id: 5,
          username: 'ha_vu',
          email: 'ha@demo.local',
          password: 'Demo123!',
          full_name: 'Vũ Thu Hà',
          birth_date: '2004-09-10',
          avatar_url: null,
          bio: 'Tài khoản mới đăng ký, muốn tham gia cộng đồng học lập trình.',
          hide_email: true,
          hide_birth_date: true,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: isoOffset(-1),
          updated_at: isoOffset(-1),
        },
        {
          id: 6,
          username: 'nam_hoang',
          email: 'nam@demo.local',
          password: 'Demo123!',
          full_name: 'Hoàng Hải Nam',
          birth_date: '2002-01-27',
          avatar_url: null,
          bio: 'Tài khoản có lịch sử vi phạm dùng để kiểm thử quy tắc kiểm duyệt và auto-approval.',
          hide_email: false,
          hide_birth_date: false,
          violation_count: 3,
          status: 'ACTIVE',
          created_at: isoOffset(-45),
          updated_at: isoOffset(-2),
        },
      ],
      groups: [
        {
          id: 1,
          name: 'Cộng đồng Lập trình Bách Khoa',
          description:
            'Nhóm riêng tư chia sẻ kiến thức lập trình, cấu trúc dữ liệu, SQL và phát triển web — chỉ thành viên đang hoạt động mới được xem và đọc nội dung.',
          privacy: 'PRIVATE',
          require_post_approval: false,
          created_by: 1,
          status: 'ACTIVE',
          created_at: isoOffset(-150),
          updated_at: isoOffset(-10),
        },
        {
          id: 2,
          name: 'CLB Bảo mật & Hệ thống Riêng tư',
          description: 'Nhóm riêng tư chuyên thảo luận bảo mật ứng dụng web, RBAC và quản trị hệ thống.',
          privacy: 'PRIVATE',
          require_post_approval: false,
          created_by: 1,
          status: 'ACTIVE',
          created_at: isoOffset(-100),
          updated_at: isoOffset(-15),
        },
        {
          id: 3,
          name: 'Diễn đàn Chia sẻ Đồ án CNPM',
          description: 'Nhóm công khai có bật kiểm duyệt bài viết trước khi đăng nhằm đảm bảo chất lượng tài liệu IT3180.',
          privacy: 'PUBLIC',
          require_post_approval: true,
          created_by: 1,
          status: 'ACTIVE',
          created_at: isoOffset(-80),
          updated_at: isoOffset(-5),
        },
      ],
      group_members: [
        { id: 1, group_id: 1, user_id: 1, role: 'ADMIN', status: 'ACTIVE', joined_at: isoOffset(-150), banned_at: null, banned_by: null, ban_reason: null },
        { id: 2, group_id: 1, user_id: 2, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-110), banned_at: null, banned_by: null, ban_reason: null },
        { id: 3, group_id: 1, user_id: 3, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-85), banned_at: null, banned_by: null, ban_reason: null },
        { id: 4, group_id: 1, user_id: 4, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-20), banned_at: null, banned_by: null, ban_reason: null },
        {
          id: 5,
          group_id: 1,
          user_id: 6,
          role: 'USER',
          status: 'BANNED',
          joined_at: isoOffset(-40),
          banned_at: isoOffset(-12),
          banned_by: 1,
          ban_reason: 'Đăng quảng cáo spam nhiều lần vi phạm nội quy nhóm',
        },
        { id: 6, group_id: 2, user_id: 1, role: 'ADMIN', status: 'ACTIVE', joined_at: isoOffset(-100), banned_at: null, banned_by: null, ban_reason: null },
        { id: 7, group_id: 2, user_id: 2, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-95), banned_at: null, banned_by: null, ban_reason: null },
        { id: 8, group_id: 2, user_id: 4, role: 'USER', status: 'LEFT', joined_at: isoOffset(-50), banned_at: null, banned_by: null, ban_reason: null },
        { id: 9, group_id: 3, user_id: 1, role: 'ADMIN', status: 'ACTIVE', joined_at: isoOffset(-80), banned_at: null, banned_by: null, ban_reason: null },
        { id: 10, group_id: 3, user_id: 2, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-75), banned_at: null, banned_by: null, ban_reason: null },
        { id: 11, group_id: 3, user_id: 3, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-70), banned_at: null, banned_by: null, ban_reason: null },
        { id: 12, group_id: 3, user_id: 4, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-30), banned_at: null, banned_by: null, ban_reason: null },
        { id: 13, group_id: 3, user_id: 6, role: 'USER', status: 'ACTIVE', joined_at: isoOffset(-25), banned_at: null, banned_by: null, ban_reason: null },
      ],
      auto_approve_rules: [
        { id: 1, group_id: 1, is_enabled: true, min_account_age_days: 30, max_violations: 0, required_keyword: 'IT3180', updated_at: isoOffset(-30), updated_by: 1 },
        { id: 2, group_id: 2, is_enabled: false, min_account_age_days: null, max_violations: null, required_keyword: null, updated_at: isoOffset(-30), updated_by: 1 },
        { id: 3, group_id: 3, is_enabled: true, min_account_age_days: 7, max_violations: 1, required_keyword: null, updated_at: isoOffset(-25), updated_by: 1 },
      ],
      join_requests: [
        {
          id: 1,
          group_id: 1,
          user_id: 4,
          answer_text: 'Em là sinh viên lớp IT3180, mong muốn tham gia học hỏi và trao đổi về SQLite và TypeScript.',
          status: 'APPROVED',
          decision_type: 'AUTO',
          reviewed_by: null,
          reviewed_at: isoOffset(-20),
          created_at: isoOffset(-20),
        },
        {
          id: 2,
          group_id: 1,
          user_id: 5,
          answer_text: 'Mình đang học môn IT3180 và muốn vào nhóm để theo dõi bài viết kỹ thuật.',
          status: 'PENDING',
          decision_type: null,
          reviewed_by: null,
          reviewed_at: null,
          created_at: isoOffset(0, -6),
        },
        {
          id: 3,
          group_id: 2,
          user_id: 6,
          answer_text: 'Cho mình tham gia nhóm để xem tài liệu bảo mật nội bộ.',
          status: 'REJECTED',
          decision_type: 'MANUAL',
          reviewed_by: 1,
          reviewed_at: isoOffset(-10),
          created_at: isoOffset(-11),
        },
        {
          id: 4,
          group_id: 3,
          user_id: 4,
          answer_text: 'Em xin tham gia diễn đàn để chia sẻ tài liệu đặc tả và thiết kế đồ án CNPM.',
          status: 'APPROVED',
          decision_type: 'MANUAL',
          reviewed_by: 1,
          reviewed_at: isoOffset(-30),
          created_at: isoOffset(-31),
        },
      ],
      posts,
      comments: [
        { id: 1, post_id: 2, author_id: 2, parent_id: null, content: 'Thiết kế rất mạch lạc! Bạn nhớ luôn chạy PRAGMA foreign_keys = ON trên mỗi kết nối SQLite nhé.', status: 'PUBLISHED', created_at: isoOffset(-4, 2), updated_at: isoOffset(-4, 2) },
        { id: 2, post_id: 2, author_id: 4, parent_id: 1, content: 'Cảm ơn chị Lan, em đã thêm PRAGMA foreign_keys = ON vào cả schema.sql và script init.ts ạ.', status: 'PUBLISHED', created_at: isoOffset(-4, 3), updated_at: isoOffset(-4, 3) },
        { id: 3, post_id: 2, author_id: 3, parent_id: 2, content: 'Chuẩn luôn! Sau khi seed xong bạn chạy thêm PRAGMA foreign_key_check và PRAGMA integrity_check để chắc chắn không có lỗi dữ liệu.', status: 'PUBLISHED', created_at: isoOffset(-4, 4), updated_at: isoOffset(-4, 4) },
        { id: 4, post_id: 1, author_id: 4, parent_id: null, content: 'Em đã đọc kỹ nội quy nhóm, rất vui được tham gia cùng mọi người!', status: 'PUBLISHED', created_at: isoOffset(-19), updated_at: isoOffset(-19) },
        { id: 5, post_id: 4, author_id: 6, parent_id: null, content: '[Bình luận có nội dung công kích đã bị quản trị viên gỡ bỏ]', status: 'REMOVED', created_at: isoOffset(-2, 1), updated_at: isoOffset(-2, 3) },
        { id: 6, post_id: 4, author_id: 1, parent_id: 5, content: 'Nhắc nhở các thành viên giữ thái độ trao đổi tôn trọng và xây dựng trong diễn đàn.', status: 'PUBLISHED', created_at: isoOffset(-2, 3), updated_at: isoOffset(-2, 3) },
        { id: 7, post_id: 4, author_id: 6, parent_id: null, content: 'Bài viết hơi dài, mong lần sau tóm tắt thêm bảng kiểm tra nhanh ở cuối bài.', status: 'PUBLISHED', created_at: isoOffset(-1, -4), updated_at: isoOffset(-1, -4) },
      ],
      reactions: [
        { id: 1, user_id: 2, post_id: 1, reaction_type: 'LOVE', created_at: isoOffset(-24), updated_at: isoOffset(-24) },
        { id: 2, user_id: 3, post_id: 1, reaction_type: 'LIKE', created_at: isoOffset(-24), updated_at: isoOffset(-24) },
        { id: 3, user_id: 4, post_id: 1, reaction_type: 'LIKE', created_at: isoOffset(-19), updated_at: isoOffset(-19) },
        { id: 4, user_id: 1, post_id: 2, reaction_type: 'LOVE', created_at: isoOffset(-5, 1), updated_at: isoOffset(-5, 1) },
        { id: 5, user_id: 2, post_id: 2, reaction_type: 'LIKE', created_at: isoOffset(-4, 1), updated_at: isoOffset(-4, 1) },
        { id: 6, user_id: 3, post_id: 2, reaction_type: 'HAHA', created_at: isoOffset(-4, 2), updated_at: isoOffset(-4, 2) },
        { id: 7, user_id: 1, post_id: 3, reaction_type: 'LIKE', created_at: isoOffset(-3), updated_at: isoOffset(-3) },
        { id: 8, user_id: 4, post_id: 4, reaction_type: 'LOVE', created_at: isoOffset(-2), updated_at: isoOffset(-2) },
        { id: 9, user_id: 3, post_id: 7, reaction_type: 'ANGRY', created_at: isoOffset(-1), updated_at: isoOffset(-1) },
        { id: 10, user_id: 4, post_id: 7, reaction_type: 'SAD', created_at: isoOffset(-1, 1), updated_at: isoOffset(-1, 1) },
      ],
      reports: [
        {
          id: 1,
          reporter_id: 4,
          group_id: 3,
          post_id: 7,
          comment_id: null,
          reason: 'SPAM_QUANG_CAO',
          description: 'Bài viết có dấu hiệu rao bán tài liệu không đúng mục đích học thuật của diễn đàn.',
          status: 'OPEN',
          resolution: null,
          handled_by: null,
          handled_at: null,
          created_at: isoOffset(0, -12),
        },
        {
          id: 2,
          reporter_id: 4,
          group_id: 3,
          post_id: 6,
          comment_id: null,
          reason: 'VI_PHAM_HOC_THUAT',
          description: 'Quảng cáo dịch vụ làm thuê đồ án vi phạm quy định học thuật.',
          status: 'RESOLVED',
          resolution: 'Đã xác minh vi phạm, chuyển bài viết sang REMOVED và tăng 1 lần vi phạm cho tác giả.',
          handled_by: 1,
          handled_at: isoOffset(-5),
          created_at: isoOffset(-6, 2),
        },
        {
          id: 3,
          reporter_id: 4,
          group_id: 3,
          post_id: null,
          comment_id: 5,
          reason: 'NGON_TU_KHONG_PHU_HOP',
          description: 'Bình luận có lời lẽ công kích cá nhân trong bài hướng dẫn.',
          status: 'RESOLVED',
          resolution: 'Đã chuyển bình luận sang trạng thái REMOVED và tăng 1 lần vi phạm cho tác giả.',
          handled_by: 1,
          handled_at: isoOffset(-2, 3),
          created_at: isoOffset(-2, 2),
        },
        {
          id: 4,
          reporter_id: 4,
          group_id: 3,
          post_id: null,
          comment_id: 7,
          reason: 'SPAM',
          description: 'Nghi ngờ bình luận mang tính gây nhiễu.',
          status: 'DISMISSED',
          resolution: 'Nội dung chỉ là góp ý trình bày bài viết, không vi phạm quy tắc cộng đồng.',
          handled_by: 1,
          handled_at: isoOffset(-1),
          created_at: isoOffset(-1, -2),
        },
      ],
      audit_logs: [...triggerLogs, ...extraAuditLogs],
    };
  }

  class LocalDbEngine {
    constructor() {
      this.state = this._load();
    }

    _load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_err) {
        // ignore storage errors
      }
      const seeded = createSeedState();
      this._save(seeded);
      return seeded;
    }

    _save(state = this.state) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (_err) {
        // ignore quota errors
      }
    }

    resetSeed() {
      this.state = createSeedState();
      this._save();
      return { ok: true };
    }

    _nextId(list) {
      return list.reduce((max, item) => Math.max(max, item.id || 0), 0) + 1;
    }

    _err(message, status = 400) {
      const err = new Error(message);
      err.status = status;
      throw err;
    }

    _userById(id) {
      return this.state.users.find((u) => u.id === Number(id));
    }

    _groupById(id) {
      return this.state.groups.find((g) => g.id === Number(id));
    }

    _serializeUser(u, viewerId) {
      const isSelf = viewerId !== null && viewerId !== undefined && Number(viewerId) === u.id;
      return {
        id: u.id,
        username: u.username,
        email: isSelf || !u.hide_email ? u.email : null,
        full_name: u.full_name,
        birth_date: isSelf || !u.hide_birth_date ? u.birth_date : null,
        avatar_url: u.avatar_url,
        bio: u.bio,
        hide_email: Boolean(u.hide_email),
        hide_birth_date: Boolean(u.hide_birth_date),
        violation_count: u.violation_count,
        status: u.status,
        created_at: u.created_at,
        updated_at: u.updated_at,
      };
    }

    _requireAuth() {
      const u = this._userById(this.state.currentUserId);
      if (!u || u.status !== 'ACTIVE') this._err('Vui lòng đăng nhập để thực hiện thao tác này.', 401);
      return u;
    }

    _getMembership(groupId, userId) {
      return this.state.group_members.find((m) => m.group_id === Number(groupId) && m.user_id === Number(userId));
    }

    _getActiveMembership(groupId, userId) {
      return this.state.group_members.find(
        (m) => m.group_id === Number(groupId) && m.user_id === Number(userId) && m.status === 'ACTIVE'
      );
    }

    _requireActiveGroup(groupId) {
      const g = this._groupById(groupId);
      if (!g) this._err('Không tìm thấy nhóm cộng đồng.', 404);
      if (g.status !== 'ACTIVE') this._err('Nhóm đã lưu trữ (ARCHIVED), không thể thay đổi.', 400);
      return g;
    }

    _requireRole(groupId, userId, roles) {
      const m = this._getActiveMembership(groupId, userId);
      if (!m || !roles.includes(m.role)) {
        this._err(`Không có quyền thực hiện (cần vai trò: ${roles.join(' / ')}).`, 403);
      }
      return m;
    }

    _upsertMemberActive(groupId, userId, role) {
      const existing = this._getMembership(groupId, userId);
      const now = nowUtcIso();
      if (existing) {
        existing.status = 'ACTIVE';
        existing.role = role;
        existing.joined_at = now;
        existing.banned_at = null;
        existing.banned_by = null;
        existing.ban_reason = null;
        return existing;
      }
      const created = {
        id: this._nextId(this.state.group_members),
        group_id: Number(groupId),
        user_id: Number(userId),
        role,
        status: 'ACTIVE',
        joined_at: now,
        banned_at: null,
        banned_by: null,
        ban_reason: null,
      };
      this.state.group_members.push(created);
      return created;
    }

    _addAudit(actorId, groupId, action, targetType, targetId, details) {
      this.state.audit_logs.push({
        id: this._nextId(this.state.audit_logs),
        actor_id: actorId,
        group_id: groupId,
        action,
        target_type: targetType,
        target_id: targetId,
        details_json: JSON.stringify(details || {}),
        created_at: nowUtcIso(),
      });
    }

    _reactionsSummary(postId, viewerId) {
      const counts = { LIKE: 0, LOVE: 0, HAHA: 0, SAD: 0, ANGRY: 0 };
      let total = 0;
      let user_reaction = null;
      for (const r of this.state.reactions) {
        if (r.post_id === Number(postId)) {
          counts[r.reaction_type] = (counts[r.reaction_type] || 0) + 1;
          total++;
          if (viewerId && r.user_id === Number(viewerId)) {
            user_reaction = r.reaction_type;
          }
        }
      }
      return { counts, total, user_reaction };
    }

    _groupStatsView(groupId) {
      const g = this._groupById(groupId);
      if (!g) return null;
      const groupPostIds = new Set(this.state.posts.filter((p) => p.group_id === g.id).map((p) => p.id));
      const active_member_count = this.state.group_members.filter(
        (m) => m.group_id === g.id && m.status === 'ACTIVE'
      ).length;
      const published_post_count = this.state.posts.filter(
        (p) => p.group_id === g.id && p.status === 'PUBLISHED'
      ).length;
      const published_comment_count = this.state.comments.filter(
        (c) => groupPostIds.has(c.post_id) && c.status === 'PUBLISHED'
      ).length;
      const reaction_count = this.state.reactions.filter((r) => groupPostIds.has(r.post_id)).length;
      const open_report_count = this.state.reports.filter(
        (rp) => rp.group_id === g.id && rp.status === 'OPEN'
      ).length;

      const timestamps = [
        ...this.state.posts.filter((p) => p.group_id === g.id).map((p) => p.created_at),
        ...this.state.comments.filter((c) => groupPostIds.has(c.post_id)).map((c) => c.created_at),
        ...this.state.reactions.filter((r) => groupPostIds.has(r.post_id)).map((r) => r.created_at),
        ...this.state.reports.filter((rp) => rp.group_id === g.id).map((rp) => rp.created_at),
        ...this.state.audit_logs.filter((al) => al.group_id === g.id).map((al) => al.created_at),
      ].sort();

      return {
        group_id: g.id,
        group_name: g.name,
        active_member_count,
        published_post_count,
        published_comment_count,
        reaction_count,
        open_report_count,
        last_activity_at: timestamps.length > 0 ? timestamps[timestamps.length - 1] : null,
      };
    }

    // === ROUTER GIẢ LẬP ĐÚNG MỌI ENDPOINT TRONG SPEC.md ===
    handle(method, fullPath, body = {}) {
      const [pathPart, queryString] = fullPath.split('?');
      const params = new URLSearchParams(queryString || '');
      const cleanMethod = method.toUpperCase();
      const p = pathPart.replace(/^\/api/, '');

      // Health & Demo users
      if (cleanMethod === 'GET' && p === '/demo/users') {
        return { users: this.state.users.map((u) => this._serializeUser(u, this.state.currentUserId)) };
      }
      if (cleanMethod === 'GET' && p === '/db/snapshot') {
        return {
          tables: {
            users: this.state.users.length,
            groups: this.state.groups.length,
            group_members: this.state.group_members.length,
            join_requests: this.state.join_requests.length,
            auto_approve_rules: this.state.auto_approve_rules.length,
            posts: this.state.posts.length,
            comments: this.state.comments.length,
            reactions: this.state.reactions.length,
            reports: this.state.reports.length,
            audit_logs: this.state.audit_logs.length,
          },
          views: this.state.groups.map((g) => this._groupStatsView(g.id)),
        };
      }

      // Auth
      if (cleanMethod === 'GET' && p === '/auth/me') {
        const u = this._userById(this.state.currentUserId);
        return { user: u ? this._serializeUser(u, u.id) : null };
      }
      if (cleanMethod === 'POST' && p === '/auth/logout') {
        this.state.currentUserId = null;
        this._save();
        return { ok: true };
      }
      if (cleanMethod === 'POST' && p === '/auth/login') {
        const idf = String(body.identifier || body.email || '').trim().toLowerCase();
        const pwd = String(body.password || '');
        const u = this.state.users.find((x) => x.email.toLowerCase() === idf || x.username.toLowerCase() === idf);
        if (!u || u.password !== pwd) this._err('Email/username hoặc mật khẩu không đúng (mật khẩu demo: Demo123!).', 401);
        if (u.status !== 'ACTIVE') this._err(`Tài khoản đang ở trạng thái ${u.status}.`, 403);
        this.state.currentUserId = u.id;
        this._save();
        return { user: this._serializeUser(u, u.id), token: 'local-session' };
      }
      if (cleanMethod === 'POST' && p === '/auth/register') {
        const username = String(body.username || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const full_name = String(body.full_name || '').trim();
        if (username.length < 3) this._err('Username phải từ 3 ký tự trở lên.');
        if (!email.includes('@')) this._err('Email không hợp lệ.');
        if (password.length < 6) this._err('Mật khẩu phải từ 6 ký tự trở lên.');
        if (!full_name) this._err('Họ và tên không được để trống.');
        if (this.state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
          this._err(`Username "${username}" đã tồn tại.`, 409);
        }
        if (this.state.users.some((u) => u.email.toLowerCase() === email)) {
          this._err(`Email "${email}" đã được đăng ký.`, 409);
        }
        const now = nowUtcIso();
        const created = {
          id: this._nextId(this.state.users),
          username,
          email,
          password,
          full_name,
          birth_date: body.birth_date || null,
          avatar_url: null,
          bio: String(body.bio || '').trim(),
          hide_email: false,
          hide_birth_date: false,
          violation_count: 0,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now,
        };
        this.state.users.push(created);
        this.state.currentUserId = created.id;
        this._save();
        return { user: this._serializeUser(created, created.id), token: 'local-session' };
      }

      // Users
      if (cleanMethod === 'PATCH' && p === '/users/me') {
        const me = this._requireAuth();
        if (body.full_name !== undefined) {
          const fn = String(body.full_name).trim();
          if (!fn) this._err('Họ tên không được trống.');
          me.full_name = fn;
        }
        if (body.birth_date !== undefined) me.birth_date = body.birth_date || null;
        if (body.bio !== undefined) me.bio = String(body.bio).trim();
        me.updated_at = nowUtcIso();
        this._save();
        return { user: this._serializeUser(me, me.id) };
      }
      if (cleanMethod === 'PATCH' && p === '/users/me/privacy') {
        const me = this._requireAuth();
        if (body.hide_email !== undefined) me.hide_email = Boolean(body.hide_email);
        if (body.hide_birth_date !== undefined) me.hide_birth_date = Boolean(body.hide_birth_date);
        me.updated_at = nowUtcIso();
        this._save();
        return { user: this._serializeUser(me, me.id) };
      }
      let m = p.match(/^\/users\/(\d+)$/);
      if (cleanMethod === 'GET' && m) {
        const u = this._userById(Number(m[1]));
        if (!u) this._err('Không tìm thấy người dùng.', 404);
        return { user: this._serializeUser(u, this.state.currentUserId) };
      }

      // Groups list / create
      if (cleanMethod === 'GET' && p === '/groups') {
        const search = (params.get('search') || '').trim().toLowerCase();
        const status = (params.get('status') || 'ALL').toUpperCase();
        const groups = this.state.groups
          .filter((g) => {
            if (status !== 'ALL' && g.status !== status) return false;
            if (search && !g.name.toLowerCase().includes(search) && !g.description.toLowerCase().includes(search)) {
              return false;
            }
            return true;
          })
          .map((g) => {
            const st = this._groupStatsView(g.id);
            const creator = this._userById(g.created_by);
            const mem = this.state.currentUserId ? this._getMembership(g.id, this.state.currentUserId) : null;
            const pending = this.state.currentUserId
              ? this.state.join_requests.find(
                  (jr) => jr.group_id === g.id && jr.user_id === this.state.currentUserId && jr.status === 'PENDING'
                )
              : null;
            return {
              ...g,
              creator_username: creator?.username || '',
              active_member_count: st.active_member_count,
              published_post_count: st.published_post_count,
              open_report_count: st.open_report_count,
              my_membership: mem ? { role: mem.role, status: mem.status, ban_reason: mem.ban_reason } : null,
              has_pending_request: Boolean(pending),
            };
          });
        return { groups };
      }
      if (cleanMethod === 'POST' && p === '/groups') {
        const me = this._requireAuth();
        if (me.username !== SOLE_ADMIN_USERNAME) {
          this._err('Chỉ tài khoản ADMIN (Nguyễn Văn Tuyên) mới có quyền tạo cộng đồng mới.', 403);
        }
        const name = String(body.name || '').trim();
        if (!name) this._err('Tên cộng đồng không được trống.');
        const now = nowUtcIso();
        const g = {
          id: this._nextId(this.state.groups),
          name,
          description: String(body.description || '').trim(),
          privacy: body.privacy === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
          require_post_approval: Boolean(body.require_post_approval),
          created_by: me.id,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now,
        };
        this.state.groups.push(g);
        this._upsertMemberActive(g.id, me.id, 'ADMIN');
        this._addAudit(me.id, g.id, 'GROUP_CREATED', 'GROUP', g.id, {
          name: g.name,
          privacy: g.privacy,
          require_post_approval: g.require_post_approval,
        });
        this._save();
        return this.handle('GET', `/api/groups/${g.id}`);
      }

      // Single Group Detail / Update / Archive
      m = p.match(/^\/groups\/(\d+)$/);
      if (m) {
        const groupId = Number(m[1]);
        if (cleanMethod === 'GET') {
          const g = this._groupById(groupId);
          if (!g) this._err('Không tìm thấy nhóm.', 404);
          const mem = this.state.currentUserId ? this._getMembership(groupId, this.state.currentUserId) : null;
          const pending = this.state.currentUserId
            ? this.state.join_requests.find(
                (jr) => jr.group_id === groupId && jr.user_id === this.state.currentUserId && jr.status === 'PENDING'
              )
            : null;
          const rule = this.state.auto_approve_rules.find((r) => r.group_id === groupId);
          return {
            group: {
              ...g,
              can_view_content: g.privacy === 'PUBLIC' || mem?.status === 'ACTIVE',
              my_membership: mem
                ? { role: mem.role, status: mem.status, joined_at: mem.joined_at, ban_reason: mem.ban_reason }
                : null,
              has_pending_request: Boolean(pending),
              auto_approve_summary: { is_enabled: Boolean(rule?.is_enabled) },
            },
          };
        }
        if (cleanMethod === 'PATCH') {
          const me = this._requireAuth();
          const g = this._requireActiveGroup(groupId);
          this._requireRole(groupId, me.id, ['ADMIN']);
          if (body.name !== undefined) {
            const n = String(body.name).trim();
            if (!n) this._err('Tên nhóm không được trống.');
            g.name = n;
          }
          if (body.description !== undefined) g.description = String(body.description).trim();
          if (body.privacy === 'PUBLIC' || body.privacy === 'PRIVATE') g.privacy = body.privacy;
          if (body.require_post_approval !== undefined) g.require_post_approval = Boolean(body.require_post_approval);
          g.updated_at = nowUtcIso();
          this._addAudit(me.id, groupId, 'GROUP_UPDATED', 'GROUP', groupId, {
            name: g.name,
            privacy: g.privacy,
            require_post_approval: g.require_post_approval,
          });
          this._save();
          return { group: g };
        }
      }

      m = p.match(/^\/groups\/(\d+)\/archive$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        const g = this._requireActiveGroup(groupId);
        this._requireRole(groupId, me.id, ['ADMIN']);
        g.status = 'ARCHIVED';
        g.updated_at = nowUtcIso();
        this._addAudit(me.id, groupId, 'GROUP_ARCHIVED', 'GROUP', groupId, { name: g.name });
        this._save();
        return { group: g };
      }

      // Members & RBAC
      m = p.match(/^\/groups\/(\d+)\/members$/);
      if (cleanMethod === 'GET' && m) {
        const groupId = Number(m[1]);
        const g = this._groupById(groupId);
        if (!g) this._err('Không tìm thấy nhóm.', 404);
        const viewerMem = this.state.currentUserId ? this._getActiveMembership(groupId, this.state.currentUserId) : null;
        if (g.privacy === 'PRIVATE' && !viewerMem) this._err('Nhóm riêng tư.', 403);
        const canSeeAll = viewerMem && viewerMem.role === 'ADMIN';
        const statusFilter = canSeeAll ? (params.get('status') || 'ALL').toUpperCase() : 'ACTIVE';
        const members = this.state.group_members
          .filter((gm) => gm.group_id === groupId && (statusFilter === 'ALL' || gm.status === statusFilter))
          .map((gm) => {
            const u = this._userById(gm.user_id);
            const bu = gm.banned_by ? this._userById(gm.banned_by) : null;
            return {
              ...gm,
              username: u.username,
              full_name: u.full_name,
              email: this.state.currentUserId === u.id || !u.hide_email ? u.email : null,
              violation_count: u.violation_count,
              user_status: u.status,
              banned_by_username: bu?.username || null,
            };
          })
          .sort((a, b) => {
            const stOrd = { ACTIVE: 1, BANNED: 2, LEFT: 3 };
            if (stOrd[a.status] !== stOrd[b.status]) return stOrd[a.status] - stOrd[b.status];
            return (ROLE_RANK[b.role] || 0) - (ROLE_RANK[a.role] || 0);
          });
        return { members };
      }

      m = p.match(/^\/groups\/(\d+)\/leave$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireActiveGroup(groupId);
        const mem = this._getActiveMembership(groupId, me.id);
        if (!mem) this._err('Bạn không phải thành viên hoạt động của nhóm.');
        const adminCount = this.state.group_members.filter(
          (x) => x.group_id === groupId && x.role === 'ADMIN' && x.status === 'ACTIVE'
        ).length;
        if (mem.role === 'ADMIN' && adminCount <= 1) {
          this._err('Quản trị viên (ADMIN) duy nhất của nhóm không thể rời nhóm.');
        }
        const prevRole = mem.role;
        mem.status = 'LEFT';
        mem.role = 'USER';
        this._addAudit(me.id, groupId, 'MEMBER_LEFT', 'GROUP_MEMBER', mem.id, { user_id: me.id, previous_role: prevRole });
        this._save();
        return { membership: mem };
      }

      m = p.match(/^\/groups\/(\d+)\/members\/(\d+)\/role$/);
      if (cleanMethod === 'PATCH' && m) {
        this._err('Hệ thống cố định duy nhất 1 ADMIN (Nguyễn Văn Tuyên); các tài khoản khác luôn có vai trò USER.', 403);
      }

      m = p.match(/^\/groups\/(\d+)\/transfer-ownership$/);
      if (cleanMethod === 'POST' && m) {
        this._err('Hệ thống cố định duy nhất 1 ADMIN (Nguyễn Văn Tuyên).', 403);
      }

      m = p.match(/^\/groups\/(\d+)\/members\/(\d+)\/(kick|ban|unban)$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        const targetId = Number(m[2]);
        const action = m[3];
        this._requireActiveGroup(groupId);
        const actor = this._requireRole(groupId, me.id, ['ADMIN']);
        const target = this._getMembership(groupId, targetId);
        if (!target) this._err('Không tìm thấy bản ghi thành viên.', 404);

        if (action === 'unban') {
          if (target.status !== 'BANNED') this._err('Thành viên này không bị BANNED.');
          target.status = 'LEFT';
          target.role = 'USER';
          target.banned_at = null;
          target.banned_by = null;
          target.ban_reason = null;
          this._addAudit(me.id, groupId, 'MEMBER_UNBANNED', 'GROUP_MEMBER', target.id, {
            target_user_id: targetId,
            new_status: 'LEFT',
          });
        } else {
          if (target.status !== 'ACTIVE') this._err('Chỉ thao tác trên thành viên ACTIVE.');
          if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
            this._err('Không thể thao tác kick/ban lên quản trị viên ADMIN.', 403);
          }
          if (action === 'kick') {
            const prev = target.role;
            target.status = 'LEFT';
            target.role = 'USER';
            this._addAudit(me.id, groupId, 'MEMBER_KICKED', 'GROUP_MEMBER', target.id, {
              target_user_id: targetId,
              previous_role: prev,
            });
          } else {
            const reason = String(body.ban_reason || body.reason || '').trim();
            if (!reason) this._err('Vui lòng nhập lý do cấm (ban_reason).');
            target.status = 'BANNED';
            target.role = 'USER';
            target.banned_at = nowUtcIso();
            target.banned_by = me.id;
            target.ban_reason = reason;
            this._addAudit(me.id, groupId, 'MEMBER_BANNED', 'GROUP_MEMBER', target.id, {
              target_user_id: targetId,
              reason,
            });
          }
        }
        this._save();
        return { membership: target };
      }

      // Auto-Approve Rules
      m = p.match(/^\/groups\/(\d+)\/auto-approve-rules$/);
      if (m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireRole(groupId, me.id, ['ADMIN']);
        if (cleanMethod === 'GET') {
          const rule = this.state.auto_approve_rules.find((r) => r.group_id === groupId) || {
            group_id: groupId,
            is_enabled: false,
            min_account_age_days: null,
            max_violations: null,
            required_keyword: null,
            updated_at: null,
            updated_by: null,
          };
          return { rule };
        }
        if (cleanMethod === 'PUT') {
          this._requireActiveGroup(groupId);
          const parseIntOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
          const minAge = parseIntOrNull(body.min_account_age_days);
          const maxViol = parseIntOrNull(body.max_violations);
          if (minAge !== null && (!Number.isInteger(minAge) || minAge < 0)) this._err('Tuổi tài khoản phải >= 0.');
          if (maxViol !== null && (!Number.isInteger(maxViol) || maxViol < 0)) this._err('Vi phạm tối đa phải >= 0.');
          const kw = body.required_keyword && String(body.required_keyword).trim() ? String(body.required_keyword).trim() : null;

          let rule = this.state.auto_approve_rules.find((r) => r.group_id === groupId);
          if (!rule) {
            rule = { id: this._nextId(this.state.auto_approve_rules), group_id: groupId };
            this.state.auto_approve_rules.push(rule);
          }
          rule.is_enabled = Boolean(body.is_enabled);
          rule.min_account_age_days = minAge;
          rule.max_violations = maxViol;
          rule.required_keyword = kw;
          rule.updated_at = nowUtcIso();
          rule.updated_by = me.id;
          this._addAudit(me.id, groupId, 'AUTO_APPROVE_RULES_UPDATED', 'AUTO_APPROVE_RULE', rule.id, {
            is_enabled: rule.is_enabled,
            min_account_age_days: minAge,
            max_violations: maxViol,
            required_keyword: kw,
          });
          this._save();
          return { rule };
        }
      }

      // Join Requests
      m = p.match(/^\/groups\/(\d+)\/join-requests$/);
      if (m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        if (cleanMethod === 'GET') {
          this._requireRole(groupId, me.id, ['ADMIN']);
          const statusFilter = (params.get('status') || 'ALL').toUpperCase();
          const join_requests = this.state.join_requests
            .filter((jr) => jr.group_id === groupId && (statusFilter === 'ALL' || jr.status === statusFilter))
            .map((jr) => {
              const u = this._userById(jr.user_id);
              const ru = jr.reviewed_by ? this._userById(jr.reviewed_by) : null;
              return {
                ...jr,
                username: u.username,
                full_name: u.full_name,
                violation_count: u.violation_count,
                user_created_at: u.created_at,
                reviewed_by_username: ru?.username || null,
              };
            })
            .sort((a, b) => (a.status === 'PENDING' ? -1 : 1) - (b.status === 'PENDING' ? -1 : 1) || b.created_at.localeCompare(a.created_at));
          return { join_requests };
        }
        if (cleanMethod === 'POST') {
          this._requireActiveGroup(groupId);
          const mem = this._getMembership(groupId, me.id);
          if (mem?.status === 'ACTIVE') this._err('Bạn đã là thành viên nhóm này.');
          if (mem?.status === 'BANNED') this._err(`Bạn đang bị cấm khỏi nhóm (Lý do: ${mem.ban_reason}).`, 403);
          if (this.state.join_requests.some((jr) => jr.group_id === groupId && jr.user_id === me.id && jr.status === 'PENDING')) {
            this._err('Bạn đã có 1 yêu cầu PENDING đang chờ duyệt trong nhóm này.', 409);
          }

          const answerText = String(body.answer_text || '').trim();
          const rule = this.state.auto_approve_rules.find((r) => r.group_id === groupId);
          const ageDays = Math.floor((Date.now() - Date.parse(me.created_at)) / 86400000);
          const evaluation = {
            rule_enabled: Boolean(rule?.is_enabled),
            passed: false,
            failed_reasons: [],
            account_age_days: ageDays,
          };

          if (rule?.is_enabled) {
            if (rule.min_account_age_days !== null && ageDays < rule.min_account_age_days) {
              evaluation.failed_reasons.push(`Tuổi tài khoản (${ageDays} ngày) < tối thiểu ${rule.min_account_age_days} ngày.`);
            }
            if (rule.max_violations !== null && me.violation_count > rule.max_violations) {
              evaluation.failed_reasons.push(`Số vi phạm (${me.violation_count}) > tối đa ${rule.max_violations}.`);
            }
            const kw = (rule.required_keyword || '').trim();
            if (kw && !answerText.toLowerCase().includes(kw.toLowerCase())) {
              evaluation.failed_reasons.push(`Câu trả lời chưa chứa từ khóa "${kw}".`);
            }
            evaluation.passed = evaluation.failed_reasons.length === 0;
          }

          const now = nowUtcIso();
          if (evaluation.rule_enabled && evaluation.passed) {
            const reqRow = {
              id: this._nextId(this.state.join_requests),
              group_id: groupId,
              user_id: me.id,
              answer_text: answerText,
              status: 'APPROVED',
              decision_type: 'AUTO',
              reviewed_by: null,
              reviewed_at: now,
              created_at: now,
            };
            this.state.join_requests.push(reqRow);
            this._upsertMemberActive(groupId, me.id, 'USER');
            this._addAudit(null, groupId, 'JOIN_REQUEST_AUTO_APPROVED', 'JOIN_REQUEST', reqRow.id, {
              user_id: me.id,
              decision_type: 'AUTO',
              account_age_days: ageDays,
              matched_keyword: rule?.required_keyword || null,
            });
            this._save();
            return { request: reqRow, auto_approved: true, evaluation };
          }

          const reqRow = {
            id: this._nextId(this.state.join_requests),
            group_id: groupId,
            user_id: me.id,
            answer_text: answerText,
            status: 'PENDING',
            decision_type: null,
            reviewed_by: null,
            reviewed_at: null,
            created_at: now,
          };
          this.state.join_requests.push(reqRow);
          this._save();
          return { request: reqRow, auto_approved: false, evaluation };
        }
      }

      m = p.match(/^\/groups\/(\d+)\/join-requests\/(\d+)\/(approve|reject)$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        const reqId = Number(m[2]);
        const decision = m[3];
        this._requireActiveGroup(groupId);
        this._requireRole(groupId, me.id, ['ADMIN']);
        const reqRow = this.state.join_requests.find((jr) => jr.id === reqId && jr.group_id === groupId);
        if (!reqRow) this._err('Không tìm thấy yêu cầu gia nhập.', 404);
        if (reqRow.status !== 'PENDING') this._err('Yêu cầu đã được xử lý.');
        reqRow.status = decision === 'approve' ? 'APPROVED' : 'REJECTED';
        reqRow.decision_type = 'MANUAL';
        reqRow.reviewed_by = me.id;
        reqRow.reviewed_at = nowUtcIso();
        if (decision === 'approve') this._upsertMemberActive(groupId, reqRow.user_id, 'USER');
        this._addAudit(
          me.id,
          groupId,
          decision === 'approve' ? 'JOIN_REQUEST_APPROVED' : 'JOIN_REQUEST_REJECTED',
          'JOIN_REQUEST',
          reqId,
          { user_id: reqRow.user_id, decision_type: 'MANUAL' }
        );
        this._save();
        return { join_request: reqRow };
      }

      // Posts
      m = p.match(/^\/groups\/(\d+)\/posts$/);
      if (m) {
        const groupId = Number(m[1]);
        const g = this._groupById(groupId);
        if (!g) this._err('Không tìm thấy nhóm.', 404);
        if (cleanMethod === 'GET') {
          const viewerMem = this.state.currentUserId ? this._getActiveMembership(groupId, this.state.currentUserId) : null;
          if (g.privacy === 'PRIVATE' && !viewerMem) this._err('Nhóm riêng tư.', 403);
          const isAdmin = viewerMem && viewerMem.role === 'ADMIN';
          const statusFilter = (params.get('status') || 'PUBLISHED').toUpperCase();
          const allowed = isAdmin
            ? statusFilter === 'ALL'
              ? ['PUBLISHED', 'PENDING', 'REJECTED', 'REMOVED']
              : [statusFilter]
            : ['PUBLISHED'];
          const posts = this.state.posts
            .filter((post) => post.group_id === groupId && allowed.includes(post.status))
            .map((post) => {
              const author = this._userById(post.author_id);
              const approver = post.approved_by ? this._userById(post.approved_by) : null;
              return {
                ...post,
                author_username: author.username,
                author_full_name: author.full_name,
                approved_by_username: approver?.username || null,
                comment_count: this.state.comments.filter((c) => c.post_id === post.id && c.status === 'PUBLISHED').length,
                reaction_count: this.state.reactions.filter((r) => r.post_id === post.id).length,
                reactions: this._reactionsSummary(post.id, this.state.currentUserId),
              };
            })
            .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
          return { posts };
        }
        if (cleanMethod === 'POST') {
          const me = this._requireAuth();
          this._requireActiveGroup(groupId);
          const mem = this._requireRole(groupId, me.id, ['ADMIN', 'USER']);
          const content = String(body.content || '').trim();
          if (!content) this._err('Nội dung bài viết không được để trống.');
          const status = g.require_post_approval && mem.role === 'USER' ? 'PENDING' : 'PUBLISHED';
          const now = nowUtcIso();
          const post = {
            id: this._nextId(this.state.posts),
            group_id: groupId,
            author_id: me.id,
            content,
            status,
            approved_by: null,
            approved_at: null,
            created_at: now,
            updated_at: now,
          };
          this.state.posts.push(post);
          // Mô phỏng SQLite Trigger trg_posts_after_insert_audit
          this._addAudit(me.id, groupId, 'POST_CREATED', 'POST', post.id, { status, source: 'db_trigger' });
          this._save();
          return { post: { ...post, reactions: this._reactionsSummary(post.id, me.id) } };
        }
      }

      m = p.match(/^\/posts\/(\d+)$/);
      if (m) {
        const me = this._requireAuth();
        const postId = Number(m[1]);
        const post = this.state.posts.find((x) => x.id === postId);
        if (!post) this._err('Không tìm thấy bài viết.', 404);
        this._requireActiveGroup(post.group_id);
        if (cleanMethod === 'PATCH') {
          if (post.author_id !== me.id) this._err('Chỉ sửa bài viết của chính mình.', 403);
          const content = String(body.content || '').trim();
          if (!content) this._err('Nội dung trống.');
          post.content = content;
          post.updated_at = nowUtcIso();
          this._save();
          return { post };
        }
        if (cleanMethod === 'DELETE') {
          const mem = this._requireRole(post.group_id, me.id, ['ADMIN', 'USER']);
          const isAdmin = mem.role === 'ADMIN';
          if (post.author_id !== me.id && !isAdmin) this._err('Không có quyền xóa bài viết này.', 403);
          const prev = post.status;
          post.status = 'REMOVED';
          post.updated_at = nowUtcIso();
          this._addAudit(me.id, post.group_id, 'POST_REMOVED', 'POST', postId, {
            author_id: post.author_id,
            previous_status: prev,
          });
          this._save();
          return { post };
        }
      }

      m = p.match(/^\/posts\/(\d+)\/(approve|reject)$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const postId = Number(m[1]);
        const decision = m[2];
        const post = this.state.posts.find((x) => x.id === postId);
        if (!post) this._err('Không tìm thấy bài viết.', 404);
        this._requireActiveGroup(post.group_id);
        this._requireRole(post.group_id, me.id, ['ADMIN']);
        if (post.status !== 'PENDING') this._err('Bài viết không ở trạng thái PENDING.');
        post.status = decision === 'approve' ? 'PUBLISHED' : 'REJECTED';
        post.approved_by = me.id;
        post.approved_at = nowUtcIso();
        post.updated_at = post.approved_at;
        this._addAudit(me.id, post.group_id, decision === 'approve' ? 'POST_APPROVED' : 'POST_REJECTED', 'POST', postId, {
          author_id: post.author_id,
        });
        this._save();
        return { post };
      }

      // Comments
      m = p.match(/^\/posts\/(\d+)\/comments$/);
      if (m) {
        const postId = Number(m[1]);
        const post = this.state.posts.find((x) => x.id === postId);
        if (!post) this._err('Không tìm thấy bài viết.', 404);
        if (cleanMethod === 'GET') {
          const g = this._groupById(post.group_id);
          if (g && g.privacy === 'PRIVATE') {
            const viewerMem = this.state.currentUserId
              ? this._getActiveMembership(g.id, this.state.currentUserId)
              : null;
            if (!viewerMem) this._err('Nhóm riêng tư — chỉ thành viên ACTIVE mới được xem bình luận.', 403);
          }
          const comments = this.state.comments
            .filter((c) => c.post_id === postId)
            .map((c) => {
              const author = this._userById(c.author_id);
              return { ...c, author_username: author.username, author_full_name: author.full_name };
            })
            .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
          return { comments };
        }
        if (cleanMethod === 'POST') {
          const me = this._requireAuth();
          this._requireActiveGroup(post.group_id);
          this._requireRole(post.group_id, me.id, ['ADMIN', 'USER']);
          if (post.status !== 'PUBLISHED') this._err('Chỉ bình luận trên bài PUBLISHED.');
          const content = String(body.content || '').trim();
          if (!content) this._err('Nội dung bình luận trống.');
          let parentId = body.parent_id ? Number(body.parent_id) : null;
          if (parentId !== null) {
            const parent = this.state.comments.find((c) => c.id === parentId);
            if (!parent || parent.post_id !== postId) this._err('Bình luận cha không hợp lệ.');
          }
          const now = nowUtcIso();
          const comment = {
            id: this._nextId(this.state.comments),
            post_id: postId,
            author_id: me.id,
            parent_id: parentId,
            content,
            status: 'PUBLISHED',
            created_at: now,
            updated_at: now,
          };
          this.state.comments.push(comment);
          this._save();
          return { comment };
        }
      }

      m = p.match(/^\/comments\/(\d+)$/);
      if (cleanMethod === 'DELETE' && m) {
        const me = this._requireAuth();
        const cmtId = Number(m[1]);
        const cmt = this.state.comments.find((c) => c.id === cmtId);
        if (!cmt) this._err('Không tìm thấy bình luận.', 404);
        const post = this.state.posts.find((x) => x.id === cmt.post_id);
        this._requireActiveGroup(post.group_id);
        const mem = this._requireRole(post.group_id, me.id, ['ADMIN', 'USER']);
        const isAdmin = mem.role === 'ADMIN';
        if (cmt.author_id !== me.id && !isAdmin) this._err('Không có quyền gỡ bình luận này.', 403);
        cmt.status = 'REMOVED';
        cmt.updated_at = nowUtcIso();
        this._addAudit(me.id, post.group_id, 'COMMENT_REMOVED', 'COMMENT', cmtId, {
          post_id: cmt.post_id,
          author_id: cmt.author_id,
        });
        this._save();
        return { comment: cmt };
      }

      // Reactions
      m = p.match(/^\/posts\/(\d+)\/reactions$/);
      if (m) {
        const me = this._requireAuth();
        const postId = Number(m[1]);
        const post = this.state.posts.find((x) => x.id === postId);
        if (!post) this._err('Không tìm thấy bài viết.', 404);
        this._requireActiveGroup(post.group_id);
        this._requireRole(post.group_id, me.id, ['ADMIN', 'USER']);
        if (cleanMethod === 'PUT') {
          const rt = String(body.reaction_type || '').toUpperCase();
          if (!VALID_REACTIONS.includes(rt)) this._err('Loại cảm xúc không hợp lệ.');
          const existing = this.state.reactions.find((r) => r.post_id === postId && r.user_id === me.id);
          const now = nowUtcIso();
          if (existing) {
            existing.reaction_type = rt;
            existing.updated_at = now;
          } else {
            this.state.reactions.push({
              id: this._nextId(this.state.reactions),
              user_id: me.id,
              post_id: postId,
              reaction_type: rt,
              created_at: now,
              updated_at: now,
            });
          }
          this._save();
          return { reactions: this._reactionsSummary(postId, me.id) };
        }
        if (cleanMethod === 'DELETE') {
          this.state.reactions = this.state.reactions.filter((r) => !(r.post_id === postId && r.user_id === me.id));
          this._save();
          return { reactions: this._reactionsSummary(postId, me.id) };
        }
      }

      // Reports
      m = p.match(/^\/groups\/(\d+)\/reports$/);
      if (m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        if (cleanMethod === 'GET') {
          this._requireRole(groupId, me.id, ['ADMIN']);
          const statusFilter = (params.get('status') || 'ALL').toUpperCase();
          const reports = this.state.reports
            .filter((rp) => rp.group_id === groupId && (statusFilter === 'ALL' || rp.status === statusFilter))
            .map((rp) => {
              const reporter = this._userById(rp.reporter_id);
              const handler = rp.handled_by ? this._userById(rp.handled_by) : null;
              const post = rp.post_id ? this.state.posts.find((x) => x.id === rp.post_id) : null;
              const cmt = rp.comment_id ? this.state.comments.find((x) => x.id === rp.comment_id) : null;
              const targetAuthor = this._userById(post?.author_id || cmt?.author_id);
              return {
                ...rp,
                reporter_username: reporter?.username || '',
                handled_by_username: handler?.username || null,
                target_content: post?.content || cmt?.content || null,
                target_author_id: targetAuthor?.id || null,
                target_author_username: targetAuthor?.username || null,
              };
            })
            .sort((a, b) => (a.status === 'OPEN' ? -1 : 1) - (b.status === 'OPEN' ? -1 : 1) || b.created_at.localeCompare(a.created_at));
          return { reports };
        }
        if (cleanMethod === 'POST') {
          this._requireActiveGroup(groupId);
          this._requireRole(groupId, me.id, ['ADMIN', 'USER']);
          const postId = body.post_id ? Number(body.post_id) : null;
          const commentId = body.comment_id ? Number(body.comment_id) : null;
          if ((postId === null && commentId === null) || (postId !== null && commentId !== null)) {
            this._err('Mỗi báo cáo chỉ chọn đúng 1 bài viết HOẶC 1 bình luận.');
          }
          const reason = String(body.reason || '').trim();
          if (!reason) this._err('Vui lòng nhập lý do báo cáo.');
          const report = {
            id: this._nextId(this.state.reports),
            reporter_id: me.id,
            group_id: groupId,
            post_id: postId,
            comment_id: commentId,
            reason,
            description: String(body.description || '').trim(),
            status: 'OPEN',
            resolution: null,
            handled_by: null,
            handled_at: null,
            created_at: nowUtcIso(),
          };
          this.state.reports.push(report);
          this._save();
          return { report };
        }
      }

      m = p.match(/^\/groups\/(\d+)\/reports\/(\d+)\/handle$/);
      if (cleanMethod === 'POST' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        const reportId = Number(m[2]);
        this._requireActiveGroup(groupId);
        this._requireRole(groupId, me.id, ['ADMIN']);
        const rp = this.state.reports.find((r) => r.id === reportId && r.group_id === groupId);
        if (!rp) this._err('Không tìm thấy báo cáo.', 404);
        if (rp.status !== 'OPEN') this._err('Báo cáo này đã được xử lý trước đó.');

        const nextStatus = body.status === 'RESOLVED' ? 'RESOLVED' : 'DISMISSED';
        rp.status = nextStatus;
        rp.resolution = String(body.resolution || '').trim() || (nextStatus === 'RESOLVED' ? 'Xác nhận vi phạm.' : 'Bỏ qua báo cáo.');
        rp.handled_by = me.id;
        rp.handled_at = nowUtcIso();

        let targetAuthorId = null;
        let actionTaken = null;
        const removeContent = nextStatus === 'RESOLVED' && body.remove_content !== false;
        const incViolation = nextStatus === 'RESOLVED' && body.increment_violation !== false;

        if (rp.post_id) {
          const post = this.state.posts.find((x) => x.id === rp.post_id);
          if (post) {
            targetAuthorId = post.author_id;
            if (removeContent && post.status !== 'REMOVED') {
              post.status = 'REMOVED';
              actionTaken = 'POST_REMOVED';
            }
          }
        } else if (rp.comment_id) {
          const cmt = this.state.comments.find((x) => x.id === rp.comment_id);
          if (cmt) {
            targetAuthorId = cmt.author_id;
            if (removeContent && cmt.status !== 'REMOVED') {
              cmt.status = 'REMOVED';
              actionTaken = 'COMMENT_REMOVED';
            }
          }
        }
        if (incViolation && targetAuthorId) {
          const targetUser = this._userById(targetAuthorId);
          if (targetUser) targetUser.violation_count += 1;
        }

        this._addAudit(
          me.id,
          groupId,
          nextStatus === 'RESOLVED' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED',
          'REPORT',
          reportId,
          {
            target_type: rp.post_id ? 'POST' : 'COMMENT',
            target_id: rp.post_id || rp.comment_id,
            action_taken: actionTaken,
            violation_incremented: Boolean(incViolation && targetAuthorId),
            resolution: rp.resolution,
          }
        );
        this._save();
        return { report: rp };
      }

      // Audit Logs & Dashboard Stats
      m = p.match(/^\/groups\/(\d+)\/audit-logs$/);
      if (cleanMethod === 'GET' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireRole(groupId, me.id, ['ADMIN']);
        const actionFilter = (params.get('action') || '').trim();
        const audit_logs = this.state.audit_logs
          .filter((al) => al.group_id === groupId && (!actionFilter || al.action === actionFilter))
          .map((al) => {
            const actor = al.actor_id ? this._userById(al.actor_id) : null;
            let details = {};
            try {
              details = JSON.parse(al.details_json);
            } catch (_e) {
              details = {};
            }
            return {
              ...al,
              actor_username: actor?.username || null,
              actor_full_name: actor?.full_name || null,
              details,
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
        return { audit_logs };
      }

      m = p.match(/^\/groups\/(\d+)\/stats$/);
      if (cleanMethod === 'GET' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireRole(groupId, me.id, ['ADMIN']);
        return { stats: this._groupStatsView(groupId) };
      }

      m = p.match(/^\/groups\/(\d+)\/stats\/approvals$/);
      if (cleanMethod === 'GET' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireRole(groupId, me.id, ['ADMIN']);
        const reqs = this.state.join_requests.filter((jr) => jr.group_id === groupId);
        const pending_count = reqs.filter((r) => r.status === 'PENDING').length;
        const auto_approved_count = reqs.filter((r) => r.status === 'APPROVED' && r.decision_type === 'AUTO').length;
        const manual_approved_count = reqs.filter((r) => r.status === 'APPROVED' && r.decision_type === 'MANUAL').length;
        const manual_rejected_count = reqs.filter((r) => r.status === 'REJECTED' && r.decision_type === 'MANUAL').length;
        const totalApproved = auto_approved_count + manual_approved_count;
        return {
          approvals: {
            total_requests: reqs.length,
            pending_count,
            auto_approved_count,
            manual_approved_count,
            manual_rejected_count,
            auto_approval_rate_percent: totalApproved > 0 ? Math.round((auto_approved_count / totalApproved) * 100) : 0,
          },
        };
      }

      m = p.match(/^\/groups\/(\d+)\/stats\/daily$/);
      if (cleanMethod === 'GET' && m) {
        const me = this._requireAuth();
        const groupId = Number(m[1]);
        this._requireRole(groupId, me.id, ['ADMIN']);
        const byDay = {};
        const touch = (iso, key) => {
          const day = String(iso).slice(0, 10);
          if (!byDay[day]) byDay[day] = { day, posts: 0, comments: 0, reactions: 0, reports: 0, audit_events: 0 };
          byDay[day][key] += 1;
        };
        const groupPostIds = new Set(this.state.posts.filter((x) => x.group_id === groupId).map((x) => x.id));
        this.state.posts.filter((x) => x.group_id === groupId).forEach((x) => touch(x.created_at, 'posts'));
        this.state.comments.filter((x) => groupPostIds.has(x.post_id)).forEach((x) => touch(x.created_at, 'comments'));
        this.state.reactions.filter((x) => groupPostIds.has(x.post_id)).forEach((x) => touch(x.created_at, 'reactions'));
        this.state.reports.filter((x) => x.group_id === groupId).forEach((x) => touch(x.created_at, 'reports'));
        this.state.audit_logs.filter((x) => x.group_id === groupId).forEach((x) => touch(x.created_at, 'audit_events'));
        const daily = Object.values(byDay).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14);
        return { daily };
      }

      this._err(`Endpoint không hỗ trợ: ${cleanMethod} ${fullPath}`, 404);
    }
  }

  root.CommunityApp = root.CommunityApp || {};
  root.CommunityApp.LocalDbEngine = LocalDbEngine;
})(window);
