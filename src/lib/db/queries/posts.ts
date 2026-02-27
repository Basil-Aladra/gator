import { db } from "..";
import { feedFollows, posts } from "../../../schema.js";
import { desc, eq } from "drizzle-orm";

export async function createPost(data: {
  title?: string | null;
  url: string;
  description?: string | null;
  publishedAt?: Date | null;
  feedId: string;
}) {
  const [result] = await db.insert(posts).values(data).onConflictDoNothing().returning();
  return result; // قد يكون undefined لو كان موجود مسبقًا (بسبب unique url)
}

export async function getPostsForUser(userId: string, limit: number) {
  const result = await db
    .select({
      id: posts.id,
      title: posts.title,
      url: posts.url,
      description: posts.description,
      publishedAt: posts.publishedAt,
      feedId: posts.feedId,
      createdAt: posts.createdAt,
      updatedAt: posts.updatedAt,
    })
    .from(posts)
    .innerJoin(feedFollows, eq(posts.feedId, feedFollows.feedId))
    .where(eq(feedFollows.userId, userId))
    .orderBy(desc(posts.publishedAt), desc(posts.createdAt))
    .limit(limit);

  return result;
}
