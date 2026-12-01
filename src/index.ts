import { researchTrends } from "./trend.js";
import { generateImage } from "./image.js";
import { generateCreativeConcept, renderPromptWithDefaults, type CreativeConcept } from "./llm.js";
import { attachImage, createDraft, findDraftIdByTitle, listDrafts } from "./promptly.js";

const NOVELTY_THRESHOLD = 78;
const MAX_CONCEPT_ATTEMPTS = 3;

function normalize(text: string): Set<string> {
  return new Set(
    text.toLowerCase()
      .replace(/[^a-z0-9çğıöşüâîû]+/gi, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4)
  );
}

function lexicalSimilarity(a: string, b: string): number {
  const aa = normalize(a);
  const bb = normalize(b);
  if (!aa.size || !bb.size) return 0;
  let intersection = 0;
  for (const word of aa) if (bb.has(word)) intersection++;
  return intersection / Math.max(1, Math.min(aa.size, bb.size));
}

function localSimilarity(candidate: CreativeConcept, previous: Array<{ title?: string; promptText?: string }>): number {
  const candidateText = `${candidate.title} ${candidate.prompt}`;
  return previous.reduce((max, p) => {
    const previousText = `${p.title || ""} ${p.promptText || ""}`;
    return Math.max(max, lexicalSimilarity(candidateText, previousText));
  }, 0);
}

async function main() {
  const trends = await researchTrends();
  const previous = await listDrafts();

  const rejected: Array<{ title: string; prompt: string; reason: string }> = [];
  let concept: CreativeConcept | null = null;

  for (let attempt = 1; attempt <= MAX_CONCEPT_ATTEMPTS; attempt++) {
    const candidate = await generateCreativeConcept({
      trends,
      previous: previous.map((p) => ({ title: p.title, promptText: p.promptText })),
      rejected
    });

    const similarity = localSimilarity(candidate, previous);
    const titleDuplicate = previous.some(
      (p) => (p.title || "").trim().toLowerCase() === candidate.title.trim().toLowerCase()
    );
    const similarityScore = Math.round(similarity * 100);
    const accepted = !titleDuplicate && candidate.noveltyScore >= NOVELTY_THRESHOLD && similarityScore < 55;

    console.log(JSON.stringify({
      attempt,
      title: candidate.title,
      modelNovelty: candidate.noveltyScore,
      localSimilarity: similarityScore,
      accepted
    }));

    if (accepted) {
      concept = candidate;
      break;
    }

    rejected.push({
      title: candidate.title,
      prompt: candidate.prompt.slice(0, 800),
      reason: titleDuplicate
        ? "duplicate title"
        : `novelty=${candidate.noveltyScore}, localSimilarity=${similarityScore}`
    });
  }

  if (!concept) {
    console.log("No sufficiently novel concept found after retries; skipping image generation.");
    return;
  }

  const report = await createDraft({
    title: concept.title,
    description: concept.description,
    promptText: concept.prompt,
    contentType: "image",
    category: concept.category,
    subcategory: concept.subcategory,
    tools: [],
    tags: concept.tags,
    variables: concept.variables
  });

  const reportId = (report?.items || []).find((item: any) => item?.id)?.id;
  const promptId = reportId || await findDraftIdByTitle(concept.title);

  const imagePrompt = renderPromptWithDefaults(concept.prompt, concept.variables);\n  const image = await generateImage(imagePrompt);
  const generationId = `promptly_visual_trend_${new Date().toISOString().replace(/[:.]/g, "-")}`;
  await attachImage(promptId, image, generationId, concept.title);

  console.log(JSON.stringify({
    ok: true,
    title: concept.title,
    promptId,
    noveltyScore: concept.noveltyScore,
    noveltyReason: concept.noveltyReason,
    trendSignals: trends.length
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
