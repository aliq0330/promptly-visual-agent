const MODEL = "@cf/google/gemma-4-26b-a4b-it";

export type PromptVariable = {
  name: string;
  defaultValue: string;
  description: string;
  type: "text" | "select" | "multi_select" | "number" | "slider" | "toggle";
  options: Array<{ label: string; value: string }>;
  config: Record<string, unknown>;
};

export type CreativeConcept = {
  title: string;
  prompt: string;
  description: string;
  category: string;
  subcategory: string;
  tags: string[];
  variables: PromptVariable[];
  noveltyScore: number;
  noveltyReason: string;
};

const CATEGORIES: Record<string, string[]> = {
  "human_character": ["portrait","character","character_design","human","child","elderly","group","couple","fashion","beauty","makeup","hair","body_pose"],
  "photography": ["portrait_photography","street_photography","landscape","nature","night_photography","studio","wedding","travel","architectural_photography","product_photography","food_photography","fashion_photography","macro","wildlife","minimal","cinematic_photography","black_white"],
  "art_illustration": ["digital_art","concept_art","illustration","cartoon","drawing","oil_painting","watercolor","sketch","pixel_art","poster","collage","character_illustration","painting","anime_art","manga_art","3d_art","fantasy_art","sci_fi_art","children_s_illustration"],
  "style": ["realistic","cinematic","anime","manga","3d","pixar_style","cyberpunk","fantasy","retro","vintage","minimalist","noir","steampunk","dark_fantasy","low_poly","futuristic","editorial","luxury","streetwear","dark","surreal"],
  "product_commercial": ["product","advertising","e_commerce","packaging","brand","logo","product_mockup","cosmetics","clothing","technology","fashion_product","food_beverage"],
  "spaces": ["architecture","interior","exterior","home","office","restaurant","store","city","village","futuristic_city","hotel","room_design"],
  "nature_environment": ["landscape","mountain","sea","forest","desert","animal","plant","space","planet","weather","flower","sunset","sky","seasons"],
  "design": ["ui","ux","web_design","mobile_app","dashboard","poster","banner","social_media","presentation","infographic","logo_design","branding","typography","3d_design","graphic_design"]
};

function normalizeCategory(value: unknown): string {
  const category = String(value || "").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CATEGORIES, category)) return category;
  throw new Error(`Invalid taxonomy category: ${String(value)}`);
}

function normalizeSubcategory(category: string, value: unknown): string {
  const options = CATEGORIES[category] || [];
  const subcategory = String(value || "").trim().toLowerCase();
  if (options.includes(subcategory)) return subcategory;

  const owners = Object.entries(CATEGORIES)
    .filter(([, subs]) => subs.includes(subcategory))
    .map(([owner]) => owner);

  if (owners.length === 1) {
    console.warn(JSON.stringify({
      taxonomyRepair: true,
      from: { category, subcategory },
      to: { category: owners[0], subcategory }
    }));
    return subcategory;
  }

  throw new Error(`Invalid taxonomy subcategory: ${String(value)} for ${category}`);
}

function normalizeVariableName(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function normalizeVariables(value: unknown): PromptVariable[] {
  if (!Array.isArray(value)) return [];

  const result: PromptVariable[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const name = normalizeVariableName((item as any).name);
    const defaultValue = String((item as any).defaultValue ?? "").trim();
    if (!name || !defaultValue || seen.has(name)) continue;

    const type = ["text", "select", "multi_select", "number", "slider", "toggle"].includes((item as any).type)
      ? (item as any).type
      : "text";

    const options = Array.isArray((item as any).options)
      ? (item as any).options
          .filter((o: any) => o && o.label != null && o.value != null)
          .map((o: any) => ({ label: String(o.label), value: String(o.value) }))
          .slice(0, 12)
      : [];

    result.push({
      name,
      defaultValue,
      description: String((item as any).description || "").slice(0, 300),
      type,
      options,
      config: typeof (item as any).config === "object" && (item as any).config ? (item as any).config : {}
    });

    if (result.length >= 6) break;
    seen.add(name);
  }

  return result;
}

export function renderPromptWithDefaults(prompt: string, variables: PromptVariable[]): string {
  let rendered = prompt;
  for (const variable of variables) {
    rendered = rendered.replace(new RegExp(`\\{\\{\\s*${variable.name}\\s*\\}\\}`, "gi"), variable.defaultValue);
  }
  return rendered;
}

export async function generateCreativeConcept(input: {
  trends: Array<{ title: string; source: string; link: string }>;
  previous: Array<{ title?: string; promptText?: string }>;
  rejected?: Array<{ title: string; prompt: string; reason?: string }>;
}): Promise<CreativeConcept> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Cloudflare credentials are missing");

  const trendText = input.trends.slice(0, 15).map((t) => `- ${t.title} | ${t.source}`).join("\n");
  const previousText = input.previous.slice(0, 80)
    .map((p) => `- ${p.title || ""} | ${(p.promptText || "").slice(0, 260)}`)
    .join("\n");
  const rejectedText = (input.rejected || []).map((p) =>
    `- ${p.title} | ${p.prompt} | rejection: ${p.reason || "too similar"}`
  ).join("\n");

  const categoryMap = Object.entries(CATEGORIES)
    .map(([category, subs]) => `- ${category}: ${subs.join(", ")}`)
    .join("\n");

  const instruction = `You are the creative director for Promptly Visual Trend Generator.

Create ONE genuinely original, reusable visual prompt concept from the live trend signals.

NOVELTY:
- Do not copy or closely imitate an existing artwork, creator, campaign, prompt or composition.
- Do not merely rename or cosmetically remix previous drafts.
- A concept is NOT original if it keeps the same subject + setting + composition with only minor changes.
- Deliberately change at least three major dimensions when near a previous concept.
- Score 90+ only when clearly distinct.
- If a rejected candidate is listed, make the new candidate materially different.

CATEGORY:
- You MUST choose exactly one category SLUG from the allowed category map below.
- You MUST choose exactly one matching subcategory SLUG.
- Return exact lowercase snake_case slugs, NOT display labels.
- Example: category "photography", subcategory "street_photography".
- Never invent a category or subcategory.

REUSABLE VARIABLES:
- The prompt MUST contain 2-6 meaningful reusable placeholders using exactly this syntax: {{variable_name}}.
- Variables should represent dimensions a Promptly user could realistically change, such as subject, environment, material, color palette, lighting, camera, wardrobe or visual style.
- Do NOT create variables for fixed composition instructions or generic quality words.
- Every placeholder used in the prompt MUST have a matching entry in variables.
- Every variable entry MUST have a defaultValue that produces a complete, coherent image when substituted.
- Prefer type "select" when there are 2-6 sensible alternatives; otherwise use "text".
- For select variables, provide 2-6 useful options.
- The final prompt with all default values substituted must still be a strong FLUX image prompt.

Return ONLY valid JSON with exactly these keys:
title, prompt, description, category, subcategory, tags, variables, noveltyScore, noveltyReason.

Allowed category map:
${categoryMap}

variables must be an array of objects:
{
  "name": "snake_case_name",
  "defaultValue": "default value",
  "description": "what the user can change",
  "type": "text" or "select",
  "options": [{"label":"...","value":"..."}],
  "config": {}
}

tags must be an array of 3-7 short strings.
noveltyScore must be an integer 0-100.
noveltyReason must briefly identify why this concept is distinct.

The prompt must be detailed enough for FLUX image generation and include subject, composition, camera/lens, lighting, materials, environment, color direction and realism/style cues.

CURRENT SIGNALS:
${trendText || "No live signals available; invent a fresh direction."}

PREVIOUS PROMPTLY DRAFTS TO AVOID:
${previousText || "None"}

RECENTLY REJECTED CANDIDATES:
${rejectedText || "None"}`;

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: "You are an expert visual art director. Output strict JSON only." },
        { role: "user", content: instruction }
      ],
      max_completion_tokens: 1400,
      temperature: 1.0,
      response_format: { type: "json_object" },
      chat_template_kwargs: { enable_thinking: false }
    }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error(`Cloudflare concept generation failed: ${response.status} ${await response.text()}`);

  const data = await response.json() as any;
  const raw =
    data?.choices?.[0]?.message?.content ||
    data?.choices?.[0]?.message?.reasoning_content ||
    data?.result?.response ||
    data?.result?.choices?.[0]?.message?.content ||
    data?.result?.choices?.[0]?.message?.reasoning_content ||
    data?.result?.text;
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error(`Cloudflare concept response had no generated text: ${JSON.stringify(data).slice(0, 2000)}`);
  }

  const cleaned = raw.replace(/^\s*\`\`\`json\s*/i, "").replace(/\s*\`\`\`\s*$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Concept model did not return JSON");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));

  if (!parsed.title || !parsed.prompt) throw new Error("Concept JSON is missing required fields");

  let category = normalizeCategory(parsed.category);
  const requestedSubcategory = String(parsed.subcategory || "").trim().toLowerCase();
  const subcategoryOwners = Object.entries(CATEGORIES)
    .filter(([, subs]) => subs.includes(requestedSubcategory))
    .map(([owner]) => owner);
  if (!CATEGORIES[category]?.includes(requestedSubcategory) && subcategoryOwners.length === 1) {
    category = subcategoryOwners[0];
  }
  const subcategory = normalizeSubcategory(category, requestedSubcategory);
  const variables = normalizeVariables(parsed.variables);

  if (variables.length < 2) {
    throw new Error("Concept JSON did not contain at least 2 valid reusable variables");
  }

  const placeholderNames = Array.from(
    new Set(Array.from(String(parsed.prompt).matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g)).map((m) => m[1].toLowerCase()))
  );
  const variableNames = new Set(variables.map((v) => v.name));
  const missing = placeholderNames.filter((name) => !variableNames.has(name));
  if (missing.length) throw new Error(`Prompt contains variables without definitions: ${missing.join(", ")}`);

  return {
    title: String(parsed.title).slice(0, 200),
    prompt: String(parsed.prompt).slice(0, 50000),
    description: String(parsed.description || "Automatically generated by Promptly Visual Agent.").slice(0, 5000),
    category,
    subcategory,
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 7) : ["visual-trend", "promptly-agent"],
    variables,
    noveltyScore: Math.max(0, Math.min(100, Number(parsed.noveltyScore) || 0)),
    noveltyReason: String(parsed.noveltyReason || "").slice(0, 500)
  };
}
