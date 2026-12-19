import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DbInstance } from '../src/db/database';

const SCHEMA_PATH = path.resolve(__dirname, '..', '..', 'database', 'schema.sql');
const TEST_JWT_SECRET = 'vitest-jwt-secret-it3180';

describe('IT3180 Community & User Management API (5 Core Business Flows)', () => {
  let tmpDir: string;
  let dbPath: string;
  let db: DbInstance;
  let app: ReturnType<typeof createApp>;
  let schemaSql: string;

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.NODE_ENV = 'test';
    schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'it3180-api-test-'));
  });

  beforeEach(() => {
    if (db) {
      db.close();
    }
    dbPath = path.join(tmpDir, `test-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
    db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
    db.exec(schemaSql);
    app = createApp(db);
  });

  afterAll(() => {
    if (db) {
      db.close();
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  async function seedUser(params: {
    username: string;
    email: string;
    password?: string;
    fullName?: string;
    ageDays?: number;
    violations?: number;
  }) {
    const password = params.password ?? 'Demo123!';
    const hash = bcrypt.hashSync(password, 8);
    const createdAt = new Date(Date.now() - (params.ageDays ?? 0) * 86_400_000)
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z');

    const res = db
      .prepare(`
        INSERT INTO users (
          username, email, password_hash, full_name,
          violation_count, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      `)
      .run(
        params.username,
        params.email,
        hash,
        params.fullName ?? params.username,
        params.violations ?? 0,
        createdAt,
        createdAt
      );

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: params.email, password });

    expect(loginRes.status).toBe(200);
    return {
      id: Number(res.lastInsertRowid),
      token: loginRes.body.data.token as string,
    };
  }

  // ---------------------------------------------------------------------------
  // Test Case 1: AUTHENTICATION
  // ---------------------------------------------------------------------------
  it('1. AUTHENTICATION: Đăng ký và đăng nhập thành công, nhận được JWT hợp lệ', async () => {
    const registerRes = await request(app).post('/api/auth/register').send({
      username: 'sinhvien_it3180',
      email: 'sinhvien@hust.edu.vn',
      password: 'Password123!',
      full_name: 'Nguyễn Sinh Viên',
      birth_date: '2004-05-20',
      bio: 'Sinh viên môn Nhập môn CNPM',
    });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.body.data.token).toBeTruthy();
    expect(registerRes.body.data.user.email).toBe('sinhvien@hust.edu.vn');
    expect(registerRes.body.data.user.status).toBe('ACTIVE');
    expect(registerRes.body.data.user.violation_count).toBe(0);
    expect(registerRes.body.data.user.password_hash).toBeUndefined();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'sinhvien@hust.edu.vn',
      password: 'Password123!',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(typeof loginRes.body.data.token).toBe('string');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.success).toBe(true);
    expect(meRes.body.data.username).toBe('sinhvien_it3180');
    expect(meRes.body.data.password_hash).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // Test Case 2: AUTO-APPROVAL
  // ---------------------------------------------------------------------------
  it('2. AUTO-APPROVAL: User đủ điều kiện xin vào nhóm được tự động APPROVED và thêm vào group_members ACTIVE', async () => {
    const owner = await seedUser({ username: 'owner1', email: 'owner1@test.local', ageDays: 120 });
    const oldUser = await seedUser({
      username: 'olduser1',
      email: 'olduser1@test.local',
      ageDays: 61,
      violations: 0,
    });

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Nhóm Auto Approval',
        description: 'Kiểm thử tự động duyệt thành viên',
        privacy: 'PUBLIC',
      });
    expect(groupRes.status).toBe(201);
    const groupId = groupRes.body.data.id as number;

    const rulesRes = await request(app)
      .patch(`/api/groups/${groupId}/rules`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        is_enabled: true,
        min_account_age_days: 30,
        max_violations: 0,
        required_keyword: 'IT3180',
      });
    expect(rulesRes.status).toBe(200);
    expect(rulesRes.body.data.is_enabled).toBe(true);

    const joinRes = await request(app)
      .post(`/api/groups/${groupId}/join`)
      .set('Authorization', `Bearer ${oldUser.token}`)
      .send({
        answer_text: 'Mình là sinh viên lớp it3180 muốn tham gia học tập.',
      });

    expect(joinRes.status).toBe(201);
    expect(joinRes.body.success).toBe(true);
    expect(joinRes.body.data.join_request.status).toBe('APPROVED');
    expect(joinRes.body.data.join_request.decision_type).toBe('AUTO');
    expect(joinRes.body.data.membership).toBeTruthy();
    expect(joinRes.body.data.membership.status).toBe('ACTIVE');
    expect(joinRes.body.data.membership.role).toBe('MEMBER');

    const dbMember = db
      .prepare('SELECT role, status FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, oldUser.id) as { role: string; status: string } | undefined;
    expect(dbMember).toEqual({ role: 'MEMBER', status: 'ACTIVE' });

    const autoAudit = db
      .prepare(
        `SELECT action, target_type, group_id FROM audit_logs WHERE group_id = ? AND action = 'AUTO_APPROVE_MEMBER'`
      )
      .get(groupId) as { action: string; target_type: string; group_id: number } | undefined;
    expect(autoAudit).toBeTruthy();
    expect(autoAudit?.action).toBe('AUTO_APPROVE_MEMBER');
  });

  // ---------------------------------------------------------------------------
  // Test Case 3: MANUAL APPROVAL
  // ---------------------------------------------------------------------------
  it('3. MANUAL APPROVAL: User không đạt điều kiện tự động duyệt thì yêu cầu chuyển sang PENDING', async () => {
    const owner = await seedUser({ username: 'owner2', email: 'owner2@test.local', ageDays: 120 });
    const newUser = await seedUser({
      username: 'newuser1',
      email: 'newuser1@test.local',
      ageDays: 1,
      violations: 0,
    });

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Nhóm Duyệt Thủ Công',
        privacy: 'PUBLIC',
      });
    const groupId = groupRes.body.data.id as number;

    await request(app)
      .patch(`/api/groups/${groupId}/rules`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        is_enabled: true,
        min_account_age_days: 30,
        max_violations: 0,
        required_keyword: 'IT3180',
      });

    const joinRes = await request(app)
      .post(`/api/groups/${groupId}/join`)
      .set('Authorization', `Bearer ${newUser.token}`)
      .send({
        answer_text: 'Em học IT3180 nhưng tài khoản mới tạo hôm qua.',
      });

    expect(joinRes.status).toBe(201);
    expect(joinRes.body.success).toBe(true);
    expect(joinRes.body.data.join_request.status).toBe('PENDING');
    expect(joinRes.body.data.join_request.decision_type).toBeNull();
    expect(joinRes.body.data.membership).toBeNull();

    const dbMember = db
      .prepare('SELECT id FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, newUser.id);
    expect(dbMember).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // Test Case 4: RBAC
  // ---------------------------------------------------------------------------
  it('4. RBAC: MEMBER gọi API chỉ dành cho ADMIN/OWNER phải nhận HTTP 403 Forbidden', async () => {
    const owner = await seedUser({ username: 'owner3', email: 'owner3@test.local', ageDays: 120 });
    const member = await seedUser({ username: 'member1', email: 'member1@test.local', ageDays: 50 });

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Nhóm Kiểm Thử RBAC',
        privacy: 'PUBLIC',
      });
    const groupId = groupRes.body.data.id as number;

    db.prepare(`
      INSERT INTO group_members (group_id, user_id, role, status)
      VALUES (?, ?, 'MEMBER', 'ACTIVE')
    `).run(groupId, member.id);

    const rulesRes = await request(app)
      .patch(`/api/groups/${groupId}/rules`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ is_enabled: true });
    expect(rulesRes.status).toBe(403);
    expect(rulesRes.body.success).toBe(false);
    expect(rulesRes.body.error).toBe('FORBIDDEN');

    const pendingPostsRes = await request(app)
      .get(`/api/groups/${groupId}/posts?status=PENDING`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(pendingPostsRes.status).toBe(403);
    expect(pendingPostsRes.body.success).toBe(false);
    expect(pendingPostsRes.body.error).toBe('FORBIDDEN');

    const joinReqListRes = await request(app)
      .get(`/api/groups/${groupId}/join-requests`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(joinReqListRes.status).toBe(403);
    expect(joinReqListRes.body.error).toBe('FORBIDDEN');
  });

  // ---------------------------------------------------------------------------
  // Test Case 5: CONTENT & AUDIT LOG
  // ---------------------------------------------------------------------------
  it('5. CONTENT & AUDIT LOG: MEMBER đăng bài và tạo bình luận thành công, lưu đúng DB và Audit Log', async () => {
    const owner = await seedUser({ username: 'owner4', email: 'owner4@test.local', ageDays: 100 });
    const member = await seedUser({ username: 'member2', email: 'member2@test.local', ageDays: 40 });

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Nhóm Nội Dung & Audit',
        privacy: 'PUBLIC',
        require_post_approval: false,
      });
    const groupId = groupRes.body.data.id as number;

    db.prepare(`
      INSERT INTO group_members (group_id, user_id, role, status)
      VALUES (?, ?, 'MEMBER', 'ACTIVE')
    `).run(groupId, member.id);

    const postRes = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        content: 'Bài viết đầu tiên của thành viên để kiểm tra Trigger POST_CREATED.',
      });

    expect(postRes.status).toBe(201);
    expect(postRes.body.success).toBe(true);
    expect(postRes.body.data.status).toBe('PUBLISHED');
    const postId = postRes.body.data.id as number;

    const rootCommentRes = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        content: 'Bình luận cấp 1 trên bài viết.',
      });

    expect(rootCommentRes.status).toBe(201);
    expect(rootCommentRes.body.success).toBe(true);
    const rootCommentId = rootCommentRes.body.data.id as number;

    const replyCommentRes = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        content: 'Phản hồi cấp 2 của chủ nhóm.',
        parent_id: rootCommentId,
      });

    expect(replyCommentRes.status).toBe(201);
    expect(replyCommentRes.body.data.parent_id).toBe(rootCommentId);

    // Xác minh bản ghi trong database
    const dbPost = db
      .prepare('SELECT id, group_id, author_id, status FROM posts WHERE id = ?')
      .get(postId) as { id: number; group_id: number; author_id: number; status: string };
    expect(dbPost).toEqual({
      id: postId,
      group_id: groupId,
      author_id: member.id,
      status: 'PUBLISHED',
    });

    const dbComments = db
      .prepare('SELECT id, post_id, parent_id, status FROM comments WHERE post_id = ? ORDER BY id')
      .all(postId) as Array<{ id: number; post_id: number; parent_id: number | null; status: string }>;
    expect(dbComments).toHaveLength(2);
    expect(dbComments[1].parent_id).toBe(rootCommentId);

    // Xác minh Trigger đã tạo đúng 1 bản ghi POST_CREATED (không bị ghi trùng)
    const auditLogs = db
      .prepare(`
        SELECT actor_id, group_id, action, target_type, target_id
        FROM audit_logs
        WHERE action = 'POST_CREATED' AND target_id = ?
      `)
      .all(postId) as Array<{
      actor_id: number;
      group_id: number;
      action: string;
      target_type: string;
      target_id: number;
    }>;
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]).toEqual({
      actor_id: member.id,
      group_id: groupId,
      action: 'POST_CREATED',
      target_type: 'POST',
      target_id: postId,
    });
  });
});
