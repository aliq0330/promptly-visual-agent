import { creditLine, gatherInspiration, type Inspiration } from "./inspiration.js";
import { generateImage } from "./image.js";
import { generateCreativeConcept, renderPromptWithDefaults, type CreativeConcept } from "./llm.js";
import { attachImage, createDraft, findDraftIdByTitle, listRecentPrompts } from "./promptly.js";
import { bannedWords, findBannedWord, pickBrief } from "./brief.js";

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
  const previous = await listRecentPrompts();
  const banned = bannedWords(previous);
  console.log(JSON.stringify({ previousCount: previous.length, banned }));

  const rejected: Array<{ title: string; prompt: string; reason: string }> = [];
  let concept: CreativeConcept | null = null;
  let usedInspirations: Inspiration[] = [];

  for (let attempt = 1; attempt <= MAX_CONCEPT_ATTEMPTS; attempt++) {
    // A fresh random brief per attempt keeps every concept in a different corner of the taxonomy.
    const brief = pickBrief(previous);
    const inspirations = await gatherInspiration(brief.subcategory);
    const candidate = await generateCreativeConcept({
      inspirations,
      previous: previous.map((p) => ({ title: p.title, promptText: p.promptText })),
      rejected,
      brief,
      banned
    });

    const similarity = localSimilarity(candidate, previous);
    const titleDuplicate = previous.some(
      (p) => (p.title || "").trim().toLowerCase() === candidate.title.trim().toLowerCase()
    );
    const bannedHit = findBannedWord(`${candidate.title} ${candidate.description} ${candidate.prompt}`, banned);
    const similarityScore = Math.round(similarity * 100);
    const accepted = !titleDuplicate && !bannedHit && candidate.noveltyScore >= NOVELTY_THRESHOLD && similarityScore < 55;

    console.log(JSON.stringify({
      attempt,
      brief: { category: brief.category, subcategory: brief.subcategory, medium: brief.medium, anchor: brief.anchor },
      bannedHit,
      title: candidate.title,
      modelNovelty: candidate.noveltyScore,
      localSimilarity: similarityScore,
      accepted
    }));

    if (accepted) {
      concept = candidate;
      usedInspirations = inspirations;
      break;
    }

    rejected.push({
      title: candidate.title,
      prompt: candidate.prompt.slice(0, 800),
      reason: titleDuplicate
        ? "duplicate title"
        : bannedHit
          ? `contains banned word "${bannedHit}"`
          : `novelty=${candidate.noveltyScore}, localSimilarity=${similarityScore}`
    });
  }

  if (!concept) {
    console.log("No sufficiently novel concept found after retries; skipping image generation.");
    return;
  }

  const report = await createDraft({
    title: concept.title,
    description: (concept.description + creditLine(usedInspirations[(concept.inspirationIndex ?? 0) - 1])).slice(0, 5000),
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

  const imagePrompt = renderPromptWithDefaults(concept.prompt, concept.variables);
  const image = await generateImage(imagePrompt);
  const generationId = `promptly_visual_trend_${new Date().toISOString().replace(/[:.]/g, "-")}`;
  await attachImage(promptId, image, generationId, concept.title);

  console.log(JSON.stringify({
    ok: true,
    title: concept.title,
    promptId,
    noveltyScore: concept.noveltyScore,
    noveltyReason: concept.noveltyReason,
    category: concept.category,
    subcategory: concept.subcategory,
    inspiration: concept.inspirationIndex ? usedInspirations[concept.inspirationIndex - 1]?.source : null
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
