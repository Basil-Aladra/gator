import { readConfig, setUser } from "./config.js";
import { createUser, getUserByName, getUsers, resetUsers } from "./lib/db/queries/users.js";
import { createFeed, getFeedByUrl, getFeeds, getNextFeedToFetch, markFeedFetched } from "./lib/db/queries/feeds.js";
import {
  createFeedFollow,
  deleteFeedFollowByUserAndUrl,
  getFeedFollowsForUser,
} from "./lib/db/queries/feed_follows.js";
import { createPost, getPostsForUser } from "./lib/db/queries/posts.js";
import { fetchFeed } from "./rss.js";
import { feeds, users } from "./schema.js";

export type CommandHandler = (cmdName: string, ...args: string[]) => Promise<void>;
export type CommandsRegistry = Record<string, CommandHandler>;

export type User = typeof users.$inferSelect;
export type Feed = typeof feeds.$inferSelect;

export type UserCommandHandler = (cmdName: string, user: User, ...args: string[]) => Promise<void>;
export type MiddlewareLoggedIn = (handler: UserCommandHandler) => CommandHandler;

export const middlewareLoggedIn: MiddlewareLoggedIn =
  (handler) =>
  async (cmdName: string, ...args: string[]): Promise<void> => {
    const cfg = readConfig();
    const userName = cfg.currentUserName;
    if (!userName) throw new Error("no current user (please login)");

    const user = await getUserByName(userName);
    if (!user) throw new Error(`User ${userName} not found`);

    await handler(cmdName, user, ...args);
  };

export function registerCommand(registry: CommandsRegistry, cmdName: string, handler: CommandHandler): void {
  registry[cmdName] = handler;
}

export async function runCommand(registry: CommandsRegistry, cmdName: string, ...args: string[]): Promise<void> {
  const handler = registry[cmdName];
  if (!handler) throw new Error(`unknown command: ${cmdName}`);
  await handler(cmdName, ...args);
}

export function printFeed(feed: Feed, user: User): void {
  console.log(`Feed: ${feed.name}`);
  console.log(`URL: ${feed.url}`);
  console.log(`Added by: ${user.name}`);
  console.log(`ID: ${feed.id}`);
  console.log(`Created: ${feed.createdAt}`);
  console.log(`Updated: ${feed.updatedAt}`);
}

// ---------- agg helpers ----------

export function parseDuration(durationStr: string): number {
  const regex = /^(\d+)(ms|s|m|h)$/;
  const match = durationStr.match(regex);
  if (!match) throw new Error("invalid duration (use like 500ms, 10s, 5m, 1h)");

  const amount = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("invalid duration amount");

  switch (unit) {
    case "ms":
      return amount;
    case "s":
      return amount * 1000;
    case "m":
      return amount * 60 * 1000;
    case "h":
      return amount * 60 * 60 * 1000;
    default:
      throw new Error("invalid duration unit");
  }
}

function formatDuration(ms: number): string {
  let remaining = ms;

  const hours = Math.floor(remaining / 3600000);
  remaining -= hours * 3600000;

  const minutes = Math.floor(remaining / 60000);
  remaining -= minutes * 60000;

  const seconds = Math.floor(remaining / 1000);
  remaining -= seconds * 1000;

  const parts: string[] = [];
  if (hours) parts.push(`${hours}h`);
  if (minutes || hours) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join("");
}

function handleError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(msg);
}

function parsePublishedAt(s: string | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d;

  // fallback: بعض feeds تكون أحيانًا بنص غير قياسي
  return null;
}

export async function scrapeFeeds(): Promise<void> {
  const next = await getNextFeedToFetch();
  if (!next) {
    console.log("No feeds found. Add a feed first.");
    return;
  }

  console.log(`Fetching: ${next.name} (${next.url})`);
  await markFeedFetched(next.id);

  const rss = await fetchFeed(next.url);

  let saved = 0;
  for (const item of rss.channel.item) {
    if (!item.link || item.link.trim().length === 0) continue;

    const created = await createPost({
      title: item.title ?? null,
      url: item.link,
      description: item.description ?? null,
      publishedAt: parsePublishedAt(item.pubDate),
      feedId: next.id,
    });

    if (created) saved += 1;
  }

  console.log(`Saved ${saved} new posts.`);
}

// ---------- handlers ----------

export async function handlerLogin(_cmdName: string, ...args: string[]): Promise<void> {
  if (args.length === 0) throw new Error("username is required");
  const username = args[0];

  const existing = await getUserByName(username);
  if (!existing) throw new Error("user does not exist");

  setUser(username);
  console.log(`current user set to ${username}`);
}

export async function handlerRegister(_cmdName: string, ...args: string[]): Promise<void> {
  if (args.length === 0) throw new Error("username is required");
  const username = args[0];

  const existing = await getUserByName(username);
  if (existing) throw new Error("user already exists");

  const user = await createUser(username);

  setUser(username);
  console.log(`user created: ${username}`);
  console.log(user);
}

export async function handlerReset(_cmdName: string, ..._args: string[]): Promise<void> {
  await resetUsers();
  console.log("database reset successfully");
}

export async function handlerUsers(_cmdName: string, ..._args: string[]): Promise<void> {
  const cfg = readConfig();
  const current = cfg.currentUserName;

  const all = await getUsers();
  for (const u of all) {
    const suffix = current && u.name === current ? " (current)" : "";
    console.log(`* ${u.name}${suffix}`);
  }
}

export async function handlerFeeds(_cmdName: string, ..._args: string[]): Promise<void> {
  const all = await getFeeds();
  for (const row of all) {
    console.log(`* ${row.feedName}`);
    console.log(`  ${row.feedUrl}`);
    console.log(`  added by ${row.userName}`);
  }
}

export async function handlerAddFeed(_cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length < 2) throw new Error("addfeed requires a name and url");
  const [name, url] = args;

  const feed = await createFeed(name, url, user.id);

  const follow = await createFeedFollow(user.id, feed.id);
  console.log(`${follow.userName} now follows ${follow.feedName}`);

  printFeed(feed, user);
}

export async function handlerFollow(_cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length < 1) throw new Error("follow requires a url");
  const url = args[0];

  const feed = await getFeedByUrl(url);
  if (!feed) throw new Error("feed not found");

  const follow = await createFeedFollow(user.id, feed.id);
  console.log(`${follow.userName} now follows ${follow.feedName}`);
}

export async function handlerUnfollow(_cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length < 1) throw new Error("unfollow requires a url");
  const url = args[0];

  const res = await deleteFeedFollowByUserAndUrl(user.id, url);
  console.log(`${user.name} unfollowed ${res.feedName}`);
}

export async function handlerFollowing(_cmdName: string, user: User, ..._args: string[]): Promise<void> {
  const follows = await getFeedFollowsForUser(user.id);
  for (const f of follows) {
    console.log(`* ${f.feedName}`);
  }
}

export async function handlerBrowse(_cmdName: string, user: User, ...args: string[]): Promise<void> {
  const limitStr = args[0];
  const limit = limitStr ? Number(limitStr) : 2;
  if (!Number.isFinite(limit) || limit <= 0) throw new Error("limit must be a positive number");

  const posts = await getPostsForUser(user.id, limit);

  for (const p of posts) {
    console.log(`* ${p.title ?? "(no title)"}`);
    console.log(`  ${p.url}`);
    if (p.publishedAt) console.log(`  published: ${p.publishedAt.toISOString()}`);
    console.log("");
  }
}

export async function handlerAgg(_cmdName: string, ...args: string[]): Promise<void> {
  if (args.length < 1) throw new Error("agg requires time_between_reqs (e.g. 10s, 1m, 500ms)");
  const timeBetweenRequests = parseDuration(args[0]);
  console.log(`Collecting feeds every ${formatDuration(timeBetweenRequests)}`);

  scrapeFeeds().catch(handleError);

  const interval = setInterval(() => {
    scrapeFeeds().catch(handleError);
  }, timeBetweenRequests);

  await new Promise<void>((resolve) => {
    process.on("SIGINT", () => {
      console.log("Shutting down feed aggregator...");
      clearInterval(interval);
      resolve();
    });
  });
}
