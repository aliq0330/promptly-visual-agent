const GENERAL_QUERIES = [
  "visual design trend",
  "photography trend",
  "illustration trend",
  "art direction trend",
  "fashion editorial aesthetic",
  "architecture design trend",
  "creative color trend",
  "contemporary art exhibition aesthetic",
  "AI image creative trend"
];

function feedUrl(query: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
}

function randomSample<T>(items: T[], n: number): T[] {
  return [...items].sort(() => Math.random() - 0.5).slice(0, n);
}

export type TrendSignal = { title: string; source: string; link: string; published?: string };

function stripXml(value: string): string {
  return value.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

function extractItems(xml: string): TrendSignal[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 12).map((m) => {
    const block = m[1];
    const pick = (tag: string) => {
      const hit = block.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)<\/" + tag + ">", "i"));
      return hit ? stripXml(hit[1]) : "";
    };
    return { title: pick("title"), source: pick("source"), link: pick("link"), published: pick("pubDate") };
  }).filter((x) => x.title);
}

/** Fetches loose inspiration: one feed about the brief's subcategory plus a couple of random general feeds. */
export async function researchTrends(topic: string): Promise<TrendSignal[]> {
  const queries = [`${topic.replace(/_/g, " ")} trend`, ...randomSample(GENERAL_QUERIES, 2)];
  const results = await Promise.all(queries.map(feedUrl).map(async (url) => {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "PromptlyVisualAgent/1.0" }, signal: AbortSignal.timeout(10000) });
      if (!response.ok) return [];
      return extractItems(await response.text());
    } catch {
      return [];
    }
  }));
  return results.flat().slice(0, 24);
}
