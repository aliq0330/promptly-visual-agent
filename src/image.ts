const MODEL = "@cf/black-forest-labs/flux-1-schnell";

function decodeBase64(base64: string): Uint8Array {
  const binary = Buffer.from(base64, "base64");
  return new Uint8Array(binary);
}

export async function generateImage(prompt: string): Promise<Uint8Array> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Cloudflare credentials are missing");

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ prompt, steps: 4 }),
    signal: AbortSignal.timeout(120000)
  });

  if (!response.ok) {
    throw new Error(
      `Cloudflare image generation failed: ${response.status} ${await response.text()}`
    );
  }

  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("image/")) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 100) {
      throw new Error("Cloudflare returned an unexpectedly small image");
    }
    return bytes;
  }

  const data = await response.json() as {
    result?: { image?: string };
    image?: string;
  };

  const base64 = data?.result?.image || data?.image;
  if (!base64) {
    throw new Error(`Cloudflare image response did not contain result.image: ${JSON.stringify(data).slice(0, 2000)}`);
  }

  const bytes = decodeBase64(base64);
  if (bytes.length < 100) {
    throw new Error("Cloudflare returned an unexpectedly small decoded image");
  }

  return bytes;
}
