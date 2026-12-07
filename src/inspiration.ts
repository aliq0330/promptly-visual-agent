import { researchTrends } from "./trend.js";

/**
 * Inspiration items come from outside sources. They are only used as loose input for the model:
 * - popular:   a community-favorite prompt from outside Promptly (Civitai, GitHub prompt libraries, X; credited when used)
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

async function getText(url: string, timeoutMs = 12000): Promise<string> {
  const response = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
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

// ---- popular prompts (outside Promptly) ------------------------------------

/** Sexual, violent or political material is dropped before it can reach the model. */
const UNSAFE = /\b(nude|naked|nsfw|porn\w*|erotic\w*|sexy|sexual\w*|lingerie|underwear|topless|nipples?|breasts?|boobs?|cleavage|thong|seductive|fetish|hentai|loli\w*|shota|undress\w*|bdsm|genital\w*|orgasm|bikini|barely dressed|gore|bloody|corpse|suicide|rape|terroris\w*|nazi|swastika|trump|biden|putin|election)\b/i;

function isSafe(text: string): boolean {
  return !UNSAFE.test(text);
}

/** Keeps mostly-English prompt text of a useful length; strips LoRA tags and Raycast placeholders. */
function cleanPrompt(raw: string): string {
  const text = raw
    .replace(/<lora:[^>]*>/gi, " ")
    .replace(/\{argument name="[^"]*" default="([^"]*)"\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const ascii = text.replace(/[^\x00-\x7F]/g, "").length;
  return text.length >= 40 && ascii / text.length > 0.8 ? text.slice(0, 300) : "";
}

// Civitai: most-reacted images of the week/month that expose their generation prompt.
const civitaiPrompts: SourceFn = async () => {
  const period = pick(["Week", "Month"]);
  const data = await getJson(`https://civitai.com/api/v1/images?limit=100&sort=Most%20Reactions&period=${period}&withMeta=true&nsfw=None`);
  return (data.items || [])
    .filter((i: any) => i.nsfwLevel === "None" && typeof i.meta?.prompt === "string")
    .map((i: any): Inspiration => {
      const st = i.stats || {};
      return {
        kind: "popular",
        source: "Civitai",
        author: i.username,
        url: `https://civitai.com/images/${i.id}`,
        text: cleanPrompt(i.meta.prompt),
        score: (st.likeCount || 0) + (st.heartCount || 0) + (st.laughCount || 0)
      };
    })
    .filter((i: Inspiration) => i.text && isSafe(i.text))
    .sort((a: Inspiration, b: Inspiration) => b.score - a.score)
    .slice(0, 25);
};

// GitHub: star-ranked prompt libraries. Both READMEs put each prompt in a fenced block after a "Prompt" label.
const PROMPT_REPOS = [
  "YouMind-OpenLab/awesome-nano-banana-pro-prompts",
  "Evolink-AI/awesome-gpt-image-2-API-Prompts"
];
const readmeCache = new Map<string, string>();

export function parsePromptReadme(markdown: string, repo: string): Inspiration[] {
  const out: Inspiration[] = [];
  let title = "";
  let author: string | undefined;
  let link: string | undefined;
  let labelled = false;
  let block: string[] | null = null;

  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    if (block) {
      if (trimmed.startsWith("```")) {
        const text = cleanPrompt(block.join(" "));
        if (labelled && text && isSafe(`${title} ${text}`)) {
          out.push({ kind: "popular", source: `GitHub ${repo}`, author, url: link || `https://github.com/${repo}`, text: `${title}. ${text}`.slice(0, 320), score: 0 });
        }
        block = null;
        labelled = false;
      } else {
        block.push(trimmed);
      }
      continue;
    }
    const heading = trimmed.match(/^###\s+(.*)$/);
    if (heading) {
      const raw = heading[1];
      author = raw.match(/by \[@([\w.]+)\]/)?.[1];
      link = raw.match(/\]\((https?:[^)\s]+)\)/)?.[1];
      title = raw.replace(/\(by .*\)\s*$/i, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^(No\.|Case)\s*\d+:\s*/i, "").trim();
      labelled = false;
      continue;
    }
    if (/^(#{3,5}\s.*prompt|\*\*prompt:?\*\*)/i.test(trimmed)) { labelled = true; continue; }
    if (trimmed.startsWith("```")) block = [];
  }
  return out;
}

const githubPrompts: SourceFn = async () => {
  const repo = pick(PROMPT_REPOS);
  let markdown = readmeCache.get(repo);
  if (!markdown) {
    markdown = await getText(`https://raw.githubusercontent.com/${repo}/HEAD/README.md`, 30000);
    readmeCache.set(repo, markdown);
  }
  return parsePromptReadme(markdown, repo);
};

// X: Google News indexes public posts; `site:x.com` plus Midjourney-style flags finds posts that contain a prompt.
const X_QUERIES = [
  "site:x.com midjourney prompt when:7d",
  'site:x.com ("sref" OR "--ar") prompt when:14d',
  'site:x.com "prompt:" image when:7d',
  "site:x.com nano banana prompt when:14d",
  "site:x.com gpt image prompt when:14d"
];
const PROMPT_LIKE = /\bprompt\b\s*[:：]|--ar\b|--sref|--v \d|--stylize|\bsref\b|promptshare|\[prompt\]/i;

const xPrompts: SourceFn = async () => {
  const query = pick(X_QUERIES);
  const xml = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .map((m): Inspiration => ({
      kind: "popular",
      source: "X (via Google News)",
      url: plain(m[1].match(/<link>([\s\S]*?)<\/link>/i)?.[1] || ""),
      text: cleanPrompt(plain(m[1].match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+-\s+X$/, "")),
      score: 0
    }))
    // Posts that are mostly links, hashtags or @mentions carry no usable prompt text.
    .filter((i) => i.text.replace(/https?:\/\/\S+|#\w+|@\w+/g, "").trim().length >= 70)
    .filter((i) => PROMPT_LIKE.test(i.text) && isSafe(i.text));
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
  { name: "popular", sources: [["civitai", civitaiPrompts], ["githubPrompts", githubPrompts], ["xPrompts", xPrompts]], take: 4, byScore: false },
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
