import { CATEGORIES } from "./llm.js";

export type PreviousItem = { title?: string; promptText?: string; category?: string; subcategory?: string };

export type Brief = {
  category: string;
  subcategory: string;
  medium: string;
  anchor: string;
  mood: string;
  palette: string;
  structure: string;
};

const PHOTO_MEDIUMS = [
  "35mm analog film photograph with visible grain",
  "large-format studio photograph, razor sharp",
  "medium-format documentary photograph, natural light",
  "macro photograph with extreme shallow depth of field",
  "tilt-shift miniature-style photograph",
  "long-exposure photograph with light trails",
  "disposable camera flash snapshot",
  "drone aerial photograph, top-down",
  "polaroid instant photo with soft color shift",
  "high-speed flash photograph freezing motion"
];

const ART_MEDIUMS = [
  "oil painting on canvas with visible brushwork",
  "gouache illustration with flat matte shapes",
  "risograph print with two spot colors and misregistration",
  "ink and watercolor wash",
  "cut-paper collage with layered shadows",
  "pencil and charcoal drawing on toned paper",
  "flat vector illustration with bold geometric shapes",
  "woodblock print with carved texture",
  "airbrushed retro poster",
  "isometric technical diagram",
  "3D clay render, soft studio light",
  "low-poly 3D render",
  "pixel art, limited 16-color palette",
  "stained glass design",
  "embroidered textile artwork",
  "Japanese ukiyo-e inspired print",
  "chalk pastel illustration",
  "paper-cut shadow box diorama"
];

const ANCHORS = [
  "coastal Japan", "Lagos street life", "Istanbul old bazaar", "Scandinavian midwinter", "Mexico City murals",
  "Andean highlands", "Seoul at night", "Moroccan desert town", "Pacific Northwest rain forest", "Kerala backwaters",
  "1920s Paris", "1970s Detroit", "1990s American suburbia", "Soviet-era modernism", "ancient Mediterranean ruins",
  "Arctic research station", "Brazilian rooftop neighborhood", "Rajasthan courtyard", "Icelandic highlands", "Venetian canals",
  "Hong Kong high-rise density", "Appalachian farmland", "Ethiopian highlands market", "Baltic fishing village",
  "Cappadocia valleys", "Nordic sauna culture", "Havana street corner", "Swiss alpine meadow"
];

const MOODS = [
  "serene", "playful", "melancholic", "triumphant", "eerie", "nostalgic", "chaotic joy",
  "austere", "tender", "mischievous", "monumental", "dreamlike", "tense", "contemplative"
];

const PALETTES = [
  "muted earth tones", "saturated primary colors", "pastel dusk", "monochrome blue",
  "black and white with a single red accent", "warm sodium-vapor orange against teal",
  "acid green and violet", "cream and terracotta", "iridescent chrome", "faded Kodachrome",
  "deep forest green and gold", "candy pink and cyan", "ochre, rust and ink black", "bone white with soft grey shadows"
];

const STRUCTURES = [
  "one dense descriptive paragraph",
  "a flowing cinematic scene description in 4-5 sentences",
  "three short sentences: subject, setting, then camera or medium",
  "a vivid art-director brief, starting with the medium and then the subject"
];

const PHOTO_CATEGORIES = new Set(["photography", "product_commercial", "spaces", "nature_environment"]);
const ART_CATEGORIES = new Set(["art_illustration", "design"]);

const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

function weightedPick<T>(items: T[], weight: (item: T) => number): T {
  const weights = items.map(weight);
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

function count(previous: PreviousItem[], key: "category" | "subcategory", value: string): number {
  return previous.filter((p) => p[key] === value).length;
}

/** Picks a random creative brief, favoring categories and subcategories used least in recent drafts. */
export function pickBrief(previous: PreviousItem[]): Brief {
  const recent = previous.slice(0, 60);
  const category = weightedPick(Object.keys(CATEGORIES), (c) => 1 / (1 + count(recent, "category", c)) ** 2);
  const subcategory = weightedPick(CATEGORIES[category], (s) => 1 / (1 + count(recent, "subcategory", s)) ** 2);

  const mediums = PHOTO_CATEGORIES.has(category)
    ? PHOTO_MEDIUMS
    : ART_CATEGORIES.has(category)
      ? ART_MEDIUMS
      : [...PHOTO_MEDIUMS, ...ART_MEDIUMS];

  return {
    category,
    subcategory,
    medium: pick(mediums),
    anchor: pick(ANCHORS),
    mood: pick(MOODS),
    palette: pick(PALETTES),
    structure: pick(STRUCTURES)
  };
}

// Words that were already overused in earlier drafts; new concepts must avoid them.
const SEED_BANNED = ["tactile", "kinetic", "brutalist", "hyper-tactile", "glassmorphism", "bioluminescent", "haptic", "fluidity", "sculpture", "sculptures", "imperfect"];
const STOPWORDS = new Set(["with", "from", "that", "this", "into", "their", "through", "image", "photo", "prompt", "style", "scene", "design", "concept"]);

/** Seed list plus words that recur across many previous titles. */
export function bannedWords(previous: PreviousItem[]): string[] {
  const docs = previous.slice(0, 60).map((p) =>
    new Set((p.title || "").toLowerCase().split(/[^a-zçğıöşü-]+/).filter((w) => w.length >= 5 && !STOPWORDS.has(w)))
  );
  const freq = new Map<string, number>();
  for (const doc of docs) for (const w of doc) freq.set(w, (freq.get(w) || 0) + 1);
  const frequent = [...freq.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
  return [...new Set([...SEED_BANNED, ...frequent])];
}

export function findBannedWord(text: string, banned: string[]): string | null {
  const lower = text.toLowerCase();
  return banned.find((w) => lower.includes(w)) || null;
}
