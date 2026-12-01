const MODEL = "@cf/google/gemma-4-26b-a4b-it";

export type PromptVariable = {
  name: string;
  defaultValue: string;
  description: string;
  type: "text" | "select" | "multi_select" | "number" | "slider" | "toggle";
  options: Array<{ label: string; value: string }>;
  config: Record<string, unknown>;
};

export type CreativeConcept = {
  title: string;
  prompt: string;
  description: string;
  category: string;
  subcategory: string;
  tags: string[];
  variables: PromptVariable[];
  noveltyScore: number;
  noveltyReason: string;
};

const CATEGORIES: Record<string, string[]> = {
  "human_character": ["portrait", "character", "character_design", "human", "child", "elderly", "group", "couple", "fashion", "beauty", "makeup", "hair", "body_pose"],
  "photography": ["portrait_photography", "street_photography", "landscape", "nature", "night_photography", "studio", "wedding", "travel", "architectural_photography", "product_photography", "food_photography", "fashion_photography", "macro", "wildlife", "minimal", "cinematic_photography", "black_white"],
  "art_illustration": ["digital_art", "concept_art", "illustration", "cartoon", "drawing", "oil_painting", "watercolor", "sketch", "pixel_art", "poster", "collage", "character_illustration", "painting", "anime_art", "manga_art", "3d_art", "fantasy_art", "sci_fi_art", "children_s_illustration"],
  "style": ["realistic", "cinematic", "anime", "manga", "3d", "pixar_style", "cyberpunk", "fantasy", "retro", "vintage", "minimalist", "noir", "steampunk", "dark_fantasy", "low_poly", "futuristic", "editorial", "luxury", "streetwear", "dark", "surreal"],
  "product_commercial": ["product", "advertising", "e_commerce", "packaging", "brand", "logo", "product_mockup", "cosmetics", "clothing", "technology", "fashion_product", "food_beverage"],
  "spaces": ["architecture", "interior", "exterior", "home", "office", "restaurant", "store", "city", "village", "futuristic_city", "hotel", "room_design"],
  "nature_environment": ["landscape", "mountain", "sea", "forest", "desert", "animal", "plant", "space", "planet", "weather", "flower", "sunset", "sky", "seasons"],
  "design": ["ui", "ux", "web_design", "mobile_app", "dashboard", "poster", "banner", "social_media", "presentation", "infographic", "logo_design", "branding", "typography", "3d_design", "graphic_design"]
};
