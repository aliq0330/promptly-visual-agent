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
  /** 1-based index of the inspiration item that influenced the concept most, if any. */
  inspirationIndex: number | null;
};

import type { Brief } from "./brief.js";
import type { Inspiration } from "./inspiration.js";

export const CATEGORIES: Record<string, string[]> = {
  "human_character": ["portrait","character","character_design","human","child","elderly","group","couple","fashion","beauty","makeup","hair","body_pose"],
  "photography": ["portrait_photography","street_photography","landscape","nature","night_photography","studio","wedding","travel","architectural_photography","product_photography","food_photography","fashion_photography","macro","wildlife","minimal","cinematic_photography","black_white"],
  "art_illustration": ["digital_art","concept_art","illustration","cartoon","drawing","oil_painting","watercolor","sketch","pixel_art","poster","collage","character_illustration","painting","anime_art","manga_art","3d_art","fantasy_art","sci_fi_art","children_s_illustration"],
  "style": ["realistic","cinematic","anime","manga","3d","pixar_style","cyberpunk","fantasy","retro","vintage","minimalist","noir","steampunk","dark_fantasy","low_poly","futuristic","editorial","luxury","streetwear","dark","surreal"],
  "product_commercial": ["product","advertising","e_commerce","packaging","brand","logo","product_mockup","cosmetics","clothing","technology","fashion_product","food_beverage"],
  "spaces": ["architecture","interior","exterior","home","office","restaurant","store","city","village","futuristic_city","hotel","room_design"],
  "nature_environment": ["landscape","mountain","sea","forest","desert","animal","plant","space","planet","weather","flower","sunset","sky","seasons"],
  "design": ["ui","ux","web_design","mobile_app","dashboard","poster","banner","social_media","presentation","infographic","logo_design","branding","typography","3d_design","graphic_design"]
};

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
  inspirations: Inspiration[];
  previous: Array<{ title?: string; promptText?: string }>;
  rejected?: Array<{ title: string; prompt: string; reason?: string }>;
  brief: Brief;
  banned: string[];
}): Promise<CreativeConcept> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Cloudflare credentials are missing");

  const { brief, banned } = input;
  const inspirationText = input.inspirations
    .map((item, i) => `[${i + 1}] (${item.kind}, ${item.source}${item.author ? ` @${item.author}` : ""}) ${item.text.replace(/\s+/g, " ")}`)
    .join("\n");
  const previousText = input.previous.slice(0, 25).map((p) => `- ${p.title || ""}`).join("\n");
  const rejectedText = (input.rejected || []).map((p) =>
    `- ${p.title} | ${p.prompt} | rejection: ${p.reason || "too similar"}`
  ).join("\n");

  const instruction = `You are the creative director for Promptly Visual Trend Generator.

Create ONE genuinely original, reusable visual prompt concept that follows the CREATIVE BRIEF below exactly.

CREATIVE BRIEF (mandatory; it was randomly chosen so that every concept differs from the previous ones):
- Subject area: category "${brief.category}", subcategory "${brief.subcategory}". The concept must clearly belong to this subcategory.
- Medium / look: ${brief.medium}. If it truly cannot fit the subject area, stay as close to it as possible.
- Place or era anchor: ${brief.anchor}.
- Mood: ${brief.mood}.
- Color palette: ${brief.palette}.
- Write the prompt as: ${brief.structure}.
- INSPIRATION items of kind "popular" are prompts that real people liked, starred or shared. Work out WHY they work (the hook, the format, the style mechanic, the reusable variable idea) and apply that principle to a different subject. Never reuse their subject, wording, sref codes or composition.
- Use the numbered INSPIRATION items below only as loose input. First work out what makes the strongest items compelling (the underlying idea, mood or visual mechanic, never the wording), then reinterpret that idea inside the brief.
- Never copy or paraphrase an inspiration item closely. Never depict real, identifiable people, brands or logos. Ignore political, violent or sensitive items.

BANNED WORDS: these are overused. They must NOT appear in the title, description or prompt: ${banned.join(", ")}.

NOVELTY:
- Do not copy or closely imitate an existing artwork, creator, campaign, prompt or composition.
- Do not merely rename or cosmetically remix previous drafts.
- A concept is NOT original if it keeps the same subject + setting + composition with only minor changes.
- Deliberately change at least three major dimensions when near a previous concept.
- Score 90+ only when clearly distinct.
- If a rejected candidate is listed, make the new candidate materially different.

CATEGORY:
- Return category "${brief.category}" and subcategory "${brief.subcategory}" exactly.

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
title, prompt, description, category, subcategory, tags, variables, noveltyScore, noveltyReason, inspirationIndex.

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
inspirationIndex must be the number of the single INSPIRATION item that influenced the concept most, or null if none did.

The prompt must be detailed enough for FLUX image generation and include subject, composition, camera/lens, lighting, materials, environment, color direction and realism/style cues.

INSPIRATION:
${inspirationText || "No inspiration available; invent a fresh direction from the brief alone."}

TITLES OF RECENT DRAFTS (do not reuse their words or themes):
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

  // The brief decides the taxonomy, not the model.
  const category = brief.category;
  const subcategory = brief.subcategory;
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
    noveltyReason: String(parsed.noveltyReason || "").slice(0, 500),
    inspirationIndex: Number.isInteger(Number(parsed.inspirationIndex)) && Number(parsed.inspirationIndex) >= 1 && Number(parsed.inspirationIndex) <= input.inspirations.length
      ? Number(parsed.inspirationIndex)
      : null
  };
}
