const DEFAULT_BASE = "https://xqxybhjcyrvaroknucdq.supabase.co/functions/v1";

export function baseUrl() {
  return (process.env.PROMPTLY_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

function headers() {
  const key = process.env.PROMPTLY_API_KEY;
  if (!key) throw new Error("PROMPTLY_API_KEY is missing");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

type PromptDraft = {
  title: string;
  description: string;
  promptText: string;
  contentType: "image";
  category: string;
  subcategory: string;
  tools: string[];
  tags: string[];
  variables: Array<{
    name: string;
    defaultValue: string;
    description: string | null;
    type: "text" | "select" | "multi_select" | "number" | "slider" | "toggle";
    options: Array<{ label: string; value: string }>;
    config: Record<string, unknown>;
  }>;
};

export async function listDrafts(limit = 50, status: "draft" | "published" = "draft"): Promise<any[]> {
  const response = await fetch(`${baseUrl()}/api/v1/me/prompts?status=${status}&limit=${limit}`, { headers: headers(), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Promptly list ${status} prompts failed: ${response.status} ${await response.text()}`);
  const data = await response.json() as { items?: any[] };
  return data.items || [];
}

/** Drafts and published prompts, newest first. Created items can show up as "published" (private), so both are needed. */
export async function listRecentPrompts(limit = 50): Promise<any[]> {
  const all: any[] = [];
  for (const status of ["draft", "published"] as const) {
    try {
      all.push(...await listDrafts(limit, status));
    } catch (error) {
      console.warn(`Could not list ${status} prompts: ${error instanceof Error ? error.message : error}`);
    }
  }
  const seen = new Set<string>();
  return all
    .filter((p) => !p?.id || (!seen.has(p.id) && seen.add(p.id)))
    .sort((a, b) => String(b?.createdAt || "").localeCompare(String(a?.createdAt || "")));
}

export async function createDraft(draft: PromptDraft): Promise<any> {
  const body = {
    format: "promptly.prompts",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    items: [draft]
  };
  const response = await fetch(`${baseUrl()}/api/v1/me/prompts`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`Promptly draft creation failed: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function attachImage(promptId: string, imageBytes: Uint8Array, generationId: string, alt: string): Promise<any> {
  const url = new URL(`${baseUrl()}/media-upload`);
  url.searchParams.set("prompt_id", promptId);
  url.searchParams.set("generation_id", generationId);
  url.searchParams.set("alt", alt);
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.PROMPTLY_API_KEY}`, "Content-Type": "image/png" },
    body: imageBytes,
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error(`Promptly image attachment failed: ${response.status} ${await response.text()}`);
  return response.json();
}

export function extractCreatedId(report: any): string | null {
  const seen = new Set<any>();
  const walk = (value: any): string | null => {
    if (!value || typeof value !== "object" || seen.has(value)) return null;
    seen.add(value);
    if (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)) return value;
    if (Array.isArray(value)) for (const item of value) {
      const found = walk(item);
      if (found) return found;
    }
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string" && (key === "id" || key === "promptId" || key === "prompt_id") && /^[0-9a-f-]{36}$/i.test(item)) return item;
      const found = walk(item);
      if (found) return found;
    }
    return null;
  };
  return walk(report);
}

export async function findDraftIdByTitle(title: string): Promise<string> {
  const drafts = await listRecentPrompts();
  const exact = drafts.find((item) => item?.title === title && typeof item?.id === "string");
  if (!exact) throw new Error(`Created draft not found by title: ${title}`);
  return exact.id;
}
