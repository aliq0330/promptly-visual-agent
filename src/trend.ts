const NEWS_FEEDS = [
  "https://news.google.com/rss/search?q=visual+design+trend+AI+image&hl=en-US&gl=US&ceid=US:en",
  "https://news.google.com/rss/search?q=Instagram+visual+trend+photography+design&hl=en-US&gl=US&ceid=US:en",
  "https://news.google.com/rss/search?q=AI+image+generation+creative+trend&hl=en-US&gl=US&ceid=US:en"
];

export type TrendSignal = { title: string; source: string; link: string; published?: string };

function stripXml(value: string): string {
  return value.replace(/<![CDATA[(.*?)]]>/gs, "$1").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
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

export async function researchTrends(): Promise<TrendSignal[]> {
  const results = await Promise.all(NEWS_FEEDS.map(async (url) => {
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
