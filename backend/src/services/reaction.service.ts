import { DbInstance } from '../db/database';
import { AppError, nowIsoUtc } from '../utils/app-error';

export type ReactionType = 'LIKE' | 'LOVE' | 'HAHA' | 'SAD' | 'ANGRY';

const VALID_REACTIONS: ReadonlySet<string> = new Set([
  'LIKE',
  'LOVE',
  'HAHA',
  'SAD',
  'ANGRY',
]);

export function getReactionCountsForPost(db: DbInstance, postId: number) {
  const rows = db
    .prepare(`
      SELECT reaction_type, COUNT(*) AS count
      FROM reactions
      WHERE post_id = ?
      GROUP BY reaction_type
    `)
    .all(postId) as Array<{ reaction_type: ReactionType; count: number }>;

  const counts: Record<ReactionType, number> & { total: number } = {
    LIKE: 0,
    LOVE: 0,
    HAHA: 0,
    SAD: 0,
    ANGRY: 0,
    total: 0,
  };

  for (const row of rows) {
    if (VALID_REACTIONS.has(row.reaction_type)) {
      counts[row.reaction_type] = row.count;
      counts.total += row.count;
    }
  }

  return counts;
}

export function togglePostReaction(
  db: DbInstance,
  postId: number,
  userId: number,
  reactionTypeRaw: unknown
) {
  const reactionType =
    typeof reactionTypeRaw === 'string' ? reactionTypeRaw.trim().toUpperCase() : '';

  if (!VALID_REACTIONS.has(reactionType)) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      'reaction_type phải thuộc một trong các giá trị: LIKE, LOVE, HAHA, SAD, ANGRY'
    );
  }

  const typedReaction = reactionType as ReactionType;

  const post = db
    .prepare(`
      SELECT p.id, p.status, g.status AS group_status
      FROM posts p
      INNER JOIN groups g ON g.id = p.group_id
      WHERE p.id = ?
    `)
    .get(postId) as
    | { id: number; status: string; group_status: 'ACTIVE' | 'ARCHIVED' }
    | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.group_status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'Không thể thả cảm xúc trong nhóm đã lưu trữ (ARCHIVED)');
  }

  if (post.status !== 'PUBLISHED') {
    throw new AppError(
      409,
      'CONFLICT',
      'Chỉ được thả cảm xúc trên bài viết đang ở trạng thái PUBLISHED'
    );
  }

  const now = nowIsoUtc();

  const toggleTx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, reaction_type FROM reactions WHERE user_id = ? AND post_id = ?')
      .get(userId, postId) as { id: number; reaction_type: ReactionType } | undefined;

    let action: 'ADDED' | 'UPDATED' | 'REMOVED';
    let userReaction: ReactionType | null;

    if (!existing) {
      db.prepare(`
        INSERT INTO reactions (user_id, post_id, reaction_type, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(userId, postId, typedReaction, now, now);
      action = 'ADDED';
      userReaction = typedReaction;
    } else if (existing.reaction_type === typedReaction) {
      db.prepare('DELETE FROM reactions WHERE id = ?').run(existing.id);
      action = 'REMOVED';
      userReaction = null;
    } else {
      db.prepare(`
        UPDATE reactions
        SET reaction_type = ?,
            updated_at = ?
        WHERE id = ?
      `).run(typedReaction, now, existing.id);
      action = 'UPDATED';
      userReaction = typedReaction;
    }

    const counts = getReactionCountsForPost(db, postId);

    return {
      post_id: postId,
      action,
      user_reaction: userReaction,
      counts,
    };
  });

  return toggleTx();
}
