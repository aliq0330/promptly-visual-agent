export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(dispatchWorkflow(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/test") {
      return new Response("Promptly Visual Agent Scheduler aktif.");
    }

    try {
      const result = await dispatchWorkflow(env);
      return new Response(JSON.stringify(result, null, 2), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }, null, 2),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
  },
};

async function dispatchWorkflow(env) {
  const owner = env.GITHUB_OWNER || "aliq0330";
  const repo = env.GITHUB_REPO || "promptly-visual-agent";
  const workflow = env.WORKFLOW_FILE || "visual-trend-generator.yml";

  if (!env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN secret is missing");
  }

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "promptly-visual-agent-scheduler",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main" }),
    }
  );

  const body = await response.text();

  if (!response.ok) {
    throw new Error(
      `GitHub workflow dispatch failed: ${response.status} ${body}`
    );
  }

  console.log(`Dispatched ${owner}/${repo}/${workflow}`);

  return {
    ok: true,
    status: response.status,
    owner,
    repo,
    workflow,
    message: "GitHub workflow dispatched successfully",
  };
}
