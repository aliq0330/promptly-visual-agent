const MODEL = "@cf/google/gemma-4-26b-a4b-it";

const INSTRUCTION = `You convert an image-generation prompt into one polished English prompt for the FLUX text-to-image model.

Rules:
- Keep EVERY concrete detail of the original: subject, setting, composition, lighting, mood, camera/lens, materials, colors, style.
- Do not add new subjects, objects, text or styles. Do not remove details.
- Keep technical terms as they are (35mm, bokeh, f/1.8, 8K, ray tracing, etc.).
- If the prompt is already English, only fix its flow.
- Never include real people's names, brand names or logos; describe them generically instead.
- Output ONLY the final prompt as plain text: no quotes, no markdown, no explanation.`;

/**
 * Turns a (usually Turkish) filled prompt into an English FLUX prompt.
 * FLUX follows English far better than Turkish. On any failure the original text is returned.
 */
export async function toImagePrompt(text: string): Promise<string> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Cloudflare credentials are missing");

  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: INSTRUCTION },
          { role: "user", content: text }
        ],
        max_completion_tokens: 900,
        temperature: 0.2,
        chat_template_kwargs: { enable_thinking: false }
      }),
      signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);

    const data = await response.json() as any;
    const raw: unknown =
      data?.choices?.[0]?.message?.content ||
      data?.result?.response ||
      data?.result?.choices?.[0]?.message?.content;
    const cleaned = typeof raw === "string"
      ? raw.replace(/^\s*```[a-z]*\s*/i, "").replace(/\s*```\s*$/i, "").replace(/^["“]|["”]$/g, "").trim()
      : "";
    if (cleaned.length < 20) throw new Error("translation came back empty");
    return cleaned.slice(0, 2000);
  } catch (error) {
    console.warn(`Prompt translation failed, using the original text: ${error instanceof Error ? error.message : error}`);
    return text;
  }
}
