export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(dispatchWorkflow(env));
  },
};

interface Env {
  GITHUB_TOKEN: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
  WORKFLOW_FILE?: string;
}

async function dispatchWorkflow(env: Env) {
  const owner = env.GITHUB_OWNER || "aliq0330";
  const repo = env.GITHUB_REPO || "promptly-visual-agent";
  const workflow = env.WORKFLOW_FILE || "visual-trend-generator.yml";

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
    },
  );

  if (!response.ok) {
    throw new Error(`GitHub workflow dispatch failed: ${response.status} ${await response.text()}`);
  }

  console.log(`Dispatched ${owner}/${repo}/${workflow}`);
}
