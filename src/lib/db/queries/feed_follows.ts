import { db } from "..";
import { feedFollows, feeds, users } from "../../../schema.js";
import { and, eq } from "drizzle-orm";

export async function createFeedFollow(userId: string, feedId: string) {
  const now = new Date();

  const [newFollow] = await db
    .insert(feedFollows)
    .values({ userId, feedId, createdAt: now, updatedAt: now })
    .returning();

  const [result] = await db
    .select({
      id: feedFollows.id,
      createdAt: feedFollows.createdAt,
      updatedAt: feedFollows.updatedAt,
      userId: feedFollows.userId,
      feedId: feedFollows.feedId,
      userName: users.name,
      feedName: feeds.name,
      feedUrl: feeds.url,
    })
    .from(feedFollows)
    .innerJoin(users, eq(feedFollows.userId, users.id))
    .innerJoin(feeds, eq(feedFollows.feedId, feeds.id))
    .where(eq(feedFollows.id, newFollow.id));

  return result;
}

export async function getFeedFollowsForUser(userId: string) {
  return await db
    .select({
      id: feedFollows.id,
      createdAt: feedFollows.createdAt,
      updatedAt: feedFollows.updatedAt,
      userId: feedFollows.userId,
      feedId: feedFollows.feedId,
      userName: users.name,
      feedName: feeds.name,
      feedUrl: feeds.url,
    })
    .from(feedFollows)
    .innerJoin(users, eq(feedFollows.userId, users.id))
    .innerJoin(feeds, eq(feedFollows.feedId, feeds.id))
    .where(eq(feedFollows.userId, userId));
}

export async function deleteFeedFollowByUserAndUrl(userId: string, feedUrl: string) {
  // أولًا: نجيب feedId من الـURL
  const [feed] = await db.select({ id: feeds.id, name: feeds.name }).from(feeds).where(eq(feeds.url, feedUrl));
  if (!feed) {
    throw new Error("feed not found");
  }

  // ثم نحذف سجل المتابعة
  const deleted = await db
    .delete(feedFollows)
    .where(and(eq(feedFollows.userId, userId), eq(feedFollows.feedId, feed.id)))
    .returning();

  if (deleted.length === 0) {
    throw new Error("not following this feed");
  }

  return { feedName: feed.name };
}
