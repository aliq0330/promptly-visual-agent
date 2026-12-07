const DEFAULT_BASE = "https://xqxybhjcyrvaroknucdq.supabase.co/functions/v1";

export function baseUrl() {
  return (process.env.PROMPTLY_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

function headers() {
  const key = process.env.PROMPTLY_API_KEY;
  if (!key) throw new Error("PROMPTLY_API_KEY is missing");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

export class PromptlyError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type VariableDetail = {
  name: string;
  defaultValue: string;
  type: string;
  options: string[];
};

export type Draft = {
  id: string;
  title: string;
  promptText: string;
  contentType: string;
  status: string;
  tags: string[];
  variableDetails: VariableDetail[];
  undefinedVariables: string[];
  createdAt: string;
  updatedAt: string;
};

export type DraftSummary = { id: string; title: string; contentType: string; createdAt: string };

async function request(path: string, init?: RequestInit): Promise<any> {
  const response = await fetch(`${baseUrl()}${path}`, { ...init, headers: { ...headers(), ...(init?.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new PromptlyError(`Promptly ${init?.method || "GET"} ${path} failed: ${response.status} ${await response.text()}`, response.status);
  return response.json();
}

/** Newest private drafts first. The list carries no tags or text; use getDraft for those. */
export async function listDraftSummaries(limit = 30): Promise<DraftSummary[]> {
  const data = await request(`/api/v1/me/prompts?status=draft&limit=${limit}`);
  return (data.items || []) as DraftSummary[];
}

export async function getDraft(id: string): Promise<Draft> {
  const data = await request(`/api/v1/me/prompts/${id}`);
  return {
    ...data,
    tags: Array.isArray(data.tags) ? data.tags : [],
    variableDetails: Array.isArray(data.variableDetails) ? data.variableDetails : [],
    undefinedVariables: Array.isArray(data.undefinedVariables) ? data.undefinedVariables : []
  } as Draft;
}

/** Replaces the whole tag list. Answers 409 when the draft changed since `expectedUpdatedAt`. */
export async function replaceTags(id: string, tags: string[], expectedUpdatedAt: string): Promise<void> {
  await request(`/api/v1/me/prompts/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ expectedUpdatedAt, changes: { tags } })
  });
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
  if (!response.ok) throw new PromptlyError(`Promptly image attachment failed: ${response.status} ${await response.text()}`, response.status);
  return response.json();
}
