import { generateImage } from "./image.js";
import { toImagePrompt } from "./llm.js";
import { attachImage, getDraft, listDraftSummaries, PromptlyError, replaceTags, type Draft } from "./promptly.js";
import { renderPrompt } from "./render.js";

/** ChatGPT marks a draft with this tag when its prompt is ready and still needs an image. */
const PENDING_TAG = "gorsel-bekliyor";
/** Drafts that need the user's own reference photo cannot be painted automatically. */
const SKIP_TAG = "referans-gerekli";
/** Images generated per run. Pending drafts beyond this wait for the next run. */
const MAX_PER_RUN = 3;
/** How many of the newest drafts are inspected per run (one request each). */
const SCAN_LIMIT = 20;

async function findPending(): Promise<Draft[]> {
  const summaries = (await listDraftSummaries(SCAN_LIMIT)).filter((s) => s.contentType === "image");
  const pending: Draft[] = [];
  for (const summary of summaries) {
    const draft = await getDraft(summary.id);
    if (draft.tags.includes(PENDING_TAG) && !draft.tags.includes(SKIP_TAG)) pending.push(draft);
  }
  // Oldest first so nothing waits forever.
  return pending.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

/** Removes the pending tag. The draft may have changed since it was read (attaching an image touches it), so retry on 409. */
async function markPainted(id: string): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const draft = await getDraft(id);
    try {
      await replaceTags(id, draft.tags.filter((t) => t !== PENDING_TAG), draft.updatedAt);
      return;
    } catch (error) {
      if (!(error instanceof PromptlyError) || error.status !== 409 || attempt === 3) throw error;
    }
  }
}

async function paint(draft: Draft): Promise<void> {
  const { text, undefinedTokens } = renderPrompt(draft.promptText, draft.variableDetails);
  if (undefinedTokens.length) console.warn(`Draft ${draft.id} has undefined variables: ${undefinedTokens.join(", ")}`);
  if (text.length < 20) throw new Error("Prompt is too short to paint");

  const imagePrompt = await toImagePrompt(text);
  const image = await generateImage(imagePrompt);
  await attachImage(draft.id, image, `promptly_painter_${draft.id}`, draft.title);
  await markPainted(draft.id);

  console.log(JSON.stringify({ painted: true, id: draft.id, title: draft.title, imagePrompt: imagePrompt.slice(0, 300) }));
}

async function main() {
  const pending = await findPending();
  const batch = pending.slice(0, MAX_PER_RUN);
  console.log(JSON.stringify({ pending: pending.length, thisRun: batch.length }));

  let failed = 0;
  for (const draft of batch) {
    try {
      await paint(draft);
    } catch (error) {
      failed++;
      console.error(`Could not paint "${draft.title}" (${draft.id}): ${error instanceof Error ? error.message : error}`);
    }
  }

  console.log(JSON.stringify({ ok: failed === 0, painted: batch.length - failed, failed, waiting: pending.length - batch.length }));
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
