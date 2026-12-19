import { NextFunction, Request, Response } from 'express';
import { DbInstance } from '../db/database';
import { AppError, parsePositiveInt } from '../utils/app-error';
import { authenticateRequest, GroupRole } from './auth.middleware';

export const ROLE_RANK: Record<GroupRole, number> = {
  MEMBER: 1,
  MODERATOR: 2,
  ADMIN: 3,
  OWNER: 4,
};

export type GroupIdResolver = (req: Request) => number;

export function resolveGroupIdFromParam(paramName = 'id'): GroupIdResolver {
  return (req: Request): number => parsePositiveInt(req.params[paramName], paramName);
}

export function resolveGroupIdFromPost(db: DbInstance, paramName = 'id'): GroupIdResolver {
  return (req: Request): number => {
    const postId = parsePositiveInt(req.params[paramName], 'post_id');
    const row = db
      .prepare('SELECT id, group_id FROM posts WHERE id = ?')
      .get(postId) as { id: number; group_id: number } | undefined;

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
    }

    return row.group_id;
  };
}

export function resolveGroupIdFromComment(db: DbInstance, paramName = 'id'): GroupIdResolver {
  return (req: Request): number => {
    const commentId = parsePositiveInt(req.params[paramName], 'comment_id');
    const row = db
      .prepare(`
        SELECT c.id, p.group_id
        FROM comments c
        INNER JOIN posts p ON p.id = c.post_id
        WHERE c.id = ?
      `)
      .get(commentId) as { id: number; group_id: number } | undefined;

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận');
    }

    return row.group_id;
  };
}

export function resolveGroupIdFromReport(db: DbInstance, paramName = 'id'): GroupIdResolver {
  return (req: Request): number => {
    const reportId = parsePositiveInt(req.params[paramName], 'report_id');
    const row = db
      .prepare('SELECT id, group_id FROM reports WHERE id = ?')
      .get(reportId) as { id: number; group_id: number } | undefined;

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo');
    }

    return row.group_id;
  };
}

/**
 * Helper kiểm tra vai trò ACTIVE của user trong group trực tiếp từ DB.
 */
export function getActiveMembership(
  db: DbInstance,
  groupId: number,
  userId: number
): { id: number; role: GroupRole; status: 'ACTIVE' } | null {
  const membership = db
    .prepare(`
      SELECT id, role, status
      FROM group_members
      WHERE group_id = ? AND user_id = ? AND status = 'ACTIVE'
    `)
    .get(groupId, userId) as { id: number; role: GroupRole; status: 'ACTIVE' } | undefined;

  return membership ?? null;
}

export function createGroupRoleMiddleware(db: DbInstance) {
  function requireGroupRole(
    minRole: GroupRole,
    resolveGroupId: GroupIdResolver = resolveGroupIdFromParam('id')
  ) {
    return (req: Request, _res: Response, next: NextFunction): void => {
      try {
        // 1. Xác thực JWT (nếu chưa xác thực ở middleware trước đó)
        const user = req.user ?? authenticateRequest(db, req);

        // 2. Xác định group_id (từ params hoặc truy vấn theo loại đối tượng)
        const groupId = resolveGroupId(req);

        // 3. Kiểm tra group tồn tại (trả 404 nếu không tồn tại)
        const group = db
          .prepare('SELECT id FROM groups WHERE id = ?')
          .get(groupId) as { id: number } | undefined;

        if (!group) {
          throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
        }

        // 4. Truy vấn group_members theo group_id và user_id, kiểm tra ACTIVE
        const membership = getActiveMembership(db, groupId, user.id);
        if (!membership) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Bạn không phải là thành viên đang hoạt động của nhóm này'
          );
        }

        // 5. So sánh role với minRole (OWNER > ADMIN > MODERATOR > MEMBER)
        if (ROLE_RANK[membership.role] < ROLE_RANK[minRole]) {
          throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');
        }

        req.groupContext = {
          groupId,
          role: membership.role,
          status: 'ACTIVE',
        };

        next();
      } catch (err) {
        next(err);
      }
    };
  }

  return { requireGroupRole };
}
