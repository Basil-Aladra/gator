import { XMLParser } from "fast-xml-parser";

export type RSSFeed = {
  channel: {
    title: string;
    link: string;
    description: string;
    item: RSSItem[];
  };
};

export type RSSItem = {
  title: string;
  link: string;
  description: string;
  pubDate: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export async function fetchFeed(feedURL: string): Promise<RSSFeed> {
  const res = await fetch(feedURL, {
    headers: {
      "User-Agent": "gator",
    },
  });

  if (!res.ok) {
    throw new Error(`failed to fetch feed: ${res.status} ${res.statusText}`);
  }

  const xml = await res.text();

  const parser = new XMLParser({
    ignoreAttributes: false,
  });

  const parsed: unknown = parser.parse(xml);

  if (parsed === null || typeof parsed !== "object") {
    throw new Error("invalid xml: parsed result not an object");
  }

  const root = parsed as Record<string, unknown>;
  const rss = root["rss"];
  if (rss === null || typeof rss !== "object") {
    throw new Error("invalid rss: missing rss root");
  }

  const rssObj = rss as Record<string, unknown>;
  const channel = rssObj["channel"];
  if (channel === null || typeof channel !== "object") {
    throw new Error("invalid rss: missing channel");
  }

  const ch = channel as Record<string, unknown>;

  const title = ch["title"];
  const link = ch["link"];
  const description = ch["description"];

  if (!isNonEmptyString(title) || !isNonEmptyString(link) || !isNonEmptyString(description)) {
    throw new Error("invalid rss: channel metadata missing/invalid");
  }

  // item can be missing, object, or array
  let rawItems: unknown[] = [];
  const itemField = ch["item"];

  if (Array.isArray(itemField)) {
    rawItems = itemField;
  } else if (itemField && typeof itemField === "object") {
    rawItems = [itemField];
  } else {
    rawItems = [];
  }

  const items: RSSItem[] = [];

  for (const it of rawItems) {
    if (it === null || typeof it !== "object") continue;
    const obj = it as Record<string, unknown>;

    const itTitle = obj["title"];
    const itLink = obj["link"];
    const itDescription = obj["description"];
    const itPubDate = obj["pubDate"];

    if (
      !isNonEmptyString(itTitle) ||
      !isNonEmptyString(itLink) ||
      !isNonEmptyString(itDescription) ||
      !isNonEmptyString(itPubDate)
    ) {
      continue; // skip invalid items
    }

    items.push({
      title: itTitle,
      link: itLink,
      description: itDescription,
      pubDate: itPubDate,
    });
  }

  return {
    channel: {
      title,
      link,
      description,
      item: items,
    },
  };
}
