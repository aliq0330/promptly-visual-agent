import type { VariableDetail } from "./promptly.js";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Value used for a variable: its default, else its first option, else the name itself. */
function valueFor(variable: VariableDetail): string {
  const fallback = variable.options?.[0] || variable.name.replace(/_/g, " ");
  return (variable.defaultValue || "").trim() || fallback;
}

/**
 * Fills a prompt template with the default value of every defined variable.
 * Both {name} and {{name}} tokens are supported, Turkish letters included.
 * Tokens without a definition are replaced by their own name so no raw braces reach the image model.
 */
export function renderPrompt(template: string, variables: VariableDetail[]): { text: string; undefinedTokens: string[] } {
  let text = template;
  const defined = new Set<string>();
  for (const variable of variables) {
    defined.add(variable.name.toLowerCase());
    const pattern = new RegExp(`\\{\\{?\\s*${escapeRegExp(variable.name)}\\s*\\}?\\}`, "giu");
    const value = valueFor(variable);
    text = text.replace(pattern, () => value);
  }

  const undefinedTokens: string[] = [];
  text = text.replace(/\{\{?\s*([\p{L}\p{N}_]+)\s*\}?\}/gu, (_match, name: string) => {
    if (!defined.has(name.toLowerCase())) undefinedTokens.push(name);
    return name.replace(/_/g, " ");
  });

  return { text: text.replace(/\s+/g, " ").trim(), undefinedTokens };
}
