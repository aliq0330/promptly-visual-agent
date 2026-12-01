import { researchTrends } from "./trend.js";
import { generateImage } from "./image.js";
import { generateCreativeConcept } from "./llm.js";
import { attachImage, createDraft, findDraftIdByTitle, listDrafts } from "./promptly.js";

async function main() {
  const trends = await researchTrends();
  const previous = await listDrafts();
  const concept = await generateCreativeConcept({
    trends,
    previous: previous.map((p) => ({ title: p.title, promptText: p.promptText }))
  });

  if (previous.some((p) => p.title === concept.title)) {
    console.log("Duplicate concept detected; skipping:", concept.title);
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
    variables: []
  });

  const reportId = (report?.items || []).find((item: any) => item?.id)?.id;
  const promptId = reportId || await findDraftIdByTitle(concept.title);

  const image = await generateImage(concept.prompt);
  const generationId = `promptly_visual_trend_${new Date().toISOString().replace(/[:.]/g, "-")}`;
  await attachImage(promptId, image, generationId, concept.title);

  console.log(JSON.stringify({
    ok: true,
    title: concept.title,
    promptId,
    trendSignals: trends.length
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
