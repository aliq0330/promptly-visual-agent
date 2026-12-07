import { baseUrl } from "./promptly.js";
import { researchTrends } from "./trend.js";

/**
 * Inspiration items come from outside sources. They are only used as loose input for the model:
 * - popular:   a community-favorite prompt from the Promptly library (credited when used)
 * - post:      a popular post or article (credited when the model says it used it)
 * - theme:     what people currently talk or search about (topics, not styles)
 * - reference: a visual or prompt-writing reference
 */
export type Inspiration = {
  kind: "popular" | "post" | "theme" | "reference";
  source: string;
  author?: string;
  url?: string;
  text: string;
  score: number;
};

type SourceFn = (topic: string) => Promise<Inspiration[]>;

const UA = "PromptlyVisualAgent/1.0";

async function getText(url: string): Promise<string> {
  const response = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  return response.text();
}

async function getJson<T = any>(url: string): Promise<T> {
  return JSON.parse(await getText(url)) as T;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

function plain(value: string): string {
  return decodeEntities(decodeEntities(value).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];
const shuffle = <T>(items: T[]): T[] => [...items].sort(() => Math.random() - 0.5);

// ---- popular prompts ------------------------------------------------------

/** Minimum engagement for a Promptly prompt to count as popular; filters out the agent's own unrated drafts. */
const MIN_POPULARITY = 3;

const promptlyPopular: SourceFn = async () => {
  // Short windows (week/month) are dominated by the agent's own fresh drafts, so only long windows are used.
  const period = pick(["all", "year"]);
  const data = await getJson(`${baseUrl()}/api/v1/prompts/popular?limit=40&content_type=image&by=likes&period=${period}`);
  return (data.items || [])
    .map((p: any): Inspiration => {
      const stats = p.stats || {};
      return {
        kind: "popular",
        source: "Promptly popular prompts",
        author: p.author?.username,
        url: p.url,
        text: `${p.title}. ${String(p.promptPreview || p.description || "").replace(/\s+/g, " ")}`.slice(0, 320),
        score: (stats.likes || 0) + (stats.saves || 0) * 2 + (stats.copies || 0) * 3
      };
    })
    .filter((p: Inspiration) => p.score >= MIN_POPULARITY && p.text.length > 30);
};

// ---- posts ----------------------------------------------------------------

const devto: SourceFn = async () => {
  const tag = pick(["aiart", "generativeart", "midjourney", "stablediffusion"]);
  const items = await getJson<any[]>(`https://dev.to/api/articles?tag=${tag}&top=30&per_page=15`);
  const visual = /prompt|style|aesthetic|palette|lighting|composition|illustration|photograph|portrait|poster|typograph|character|scene|mood/i;
  const technical = /gpu|vram|rent|pricing|cost|lora|train|install|setup|docker|api\b|benchmark|pipeline|deploy|plugin|cli\b/i;
  return items
    .filter((a) => visual.test(`${a.title} ${a.description || ""}`) && !technical.test(a.title))
    .map((a): Inspiration => ({
    kind: "post",
    source: "dev.to",
    author: a.user?.username,
    url: a.url,
    text: `${a.title}. ${a.description || ""}`.slice(0, 300),
    score: a.public_reactions_count || 0
  }));
};

// ---- themes ---------------------------------------------------------------

const wikipediaTop: SourceFn = async () => {
  const day = new Date(Date.now() - 2 * 86400000);
  const path = `${day.getUTCFullYear()}/${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCDate()).padStart(2, "0")}`;
  const data = await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${path}`);
  const skip = /^(Main_Page|Special:|Wikipedia:|Portal:|File:|Category:|Help:|Template:|Talk:|-$)/;
  return (data.items?.[0]?.articles || [])
    .filter((a: any) => !skip.test(a.article))
    .slice(0, 25)
    .map((a: any): Inspiration => ({
      kind: "theme",
      source: "Wikipedia most read",
      url: `https://en.wikipedia.org/wiki/${a.article}`,
      text: String(a.article).replace(/_/g, " "),
      score: a.views || 0
    }));
};

const googleTrends: SourceFn = async () => {
  const xml = await getText("https://trends.google.com/trending/rss?geo=US");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 20).map((m, i): Inspiration => ({
    kind: "theme",
    source: "Google Trends",
    text: plain(m[1].match(/<title>([\s\S]*?)<\/title>/i)?.[1] || ""),
    score: 20 - i
  })).filter((t) => t.text);
};

const googleNews: SourceFn = async (topic) => {
  const trends = await researchTrends(topic);
  return trends.map((t, i): Inspiration => ({
    kind: "theme",
    source: "Google News",
    url: t.link,
    text: t.title,
    score: trends.length - i
  }));
};

// ---- references -----------------------------------------------------------

const wikimediaPotd: SourceFn = async () => {
  const xml = await getText("https://commons.wikimedia.org/w/api.php?action=featuredfeed&feed=potd&feedformat=atom");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((m, i): Inspiration => {
    const block = m[1];
    const summary = plain(block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] || "");
    const description = summary.replace(/^.*?Picture of the day\s*/i, "").slice(0, 320);
    return {
      kind: "reference",
      source: "Wikimedia Commons picture of the day",
      url: block.match(/<link[^>]*href="([^"]+)"/i)?.[1],
      text: description,
      score: i
    };
  }).filter((r) => r.text.length > 30);
};

const hfPrompts: SourceFn = async () => {
  const offset = Math.floor(Math.random() * 70000);
  const url = `https://datasets-server.huggingface.co/rows?dataset=Gustavosta%2FStable-Diffusion-Prompts&config=default&split=train&offset=${offset}&length=6`;
  const data = await getJson(url);
  return (data.rows || []).map((r: any): Inspiration => ({
    kind: "reference",
    source: "Hugging Face Gustavosta/Stable-Diffusion-Prompts",
    url: "https://huggingface.co/datasets/Gustavosta/Stable-Diffusion-Prompts",
    text: String(r.row?.Prompt || "").slice(0, 280),
    score: 0
  })).filter((r: Inspiration) => r.text);
};

// ---- selection ------------------------------------------------------------

const GROUPS: Array<{ name: string; sources: Array<[string, SourceFn]>; take: number; byScore: boolean }> = [
  { name: "popular", sources: [["promptlyPopular", promptlyPopular]], take: 3, byScore: false },
  { name: "post", sources: [["devto", devto]], take: 4, byScore: true },
  { name: "theme", sources: [["wikipediaTop", wikipediaTop], ["googleTrends", googleTrends], ["googleNews", googleNews]], take: 6, byScore: false },
  { name: "reference", sources: [["wikimediaPotd", wikimediaPotd], ["hfPrompts", hfPrompts]], take: 3, byScore: false }
];

/** One random source per group; if it fails or comes back empty, the next source of the group is tried. */
export async function gatherInspiration(topic: string): Promise<Inspiration[]> {
  const perGroup = await Promise.all(GROUPS.map(async (group) => {
    for (const [name, fn] of shuffle(group.sources)) {
      try {
        const items = await fn(topic);
        if (items.length) {
          const chosen = group.byScore
            ? [...items].sort((a, b) => b.score - a.score).slice(0, group.take)
            : shuffle(items).slice(0, group.take);
          console.log(JSON.stringify({ inspirationSource: name, items: chosen.length }));
          return chosen;
        }
      } catch (error) {
        console.warn(`Inspiration source ${name} failed: ${error instanceof Error ? error.message : error}`);
      }
    }
    return [] as Inspiration[];
  }));
  return perGroup.flat();
}

/** "İlham:" line appended to the description when the model says a post or reference influenced the concept. */
export function creditLine(item: Inspiration | undefined): string {
  if (!item || item.kind === "theme") return "";
  const who = item.author ? ` — @${item.author}` : "";
  const link = item.url ? ` — ${item.url}` : "";
  return `\n\nİlham: ${item.source}${who}${link}`;
}
