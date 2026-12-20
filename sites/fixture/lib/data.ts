import { array, literal, loadJson, number, object, slug, string, type Infer } from "@yuweb/framework";

const dataDir = new URL("../data/", import.meta.url).pathname;

const recipeShape = object({
  slug: slug(),
  title: string({ minLength: 1 }),
  kind: literal("veg", "meat", "sweet"),
  minutes: number({ integer: true, min: 1 }),
  summary: string(),
  ingredients: array(string(), { minLength: 1 }),
  steps: array(string(), { minLength: 1 }),
});
const guideShape = object({
  topic: slug(),
  title: string({ minLength: 1 }),
  intro: string(),
  tips: array(string(), { minLength: 1 }),
});

export type Recipe = Infer<typeof recipeShape>;
export type Guide = Infer<typeof guideShape>;

export const loadRecipes = (): Promise<readonly Recipe[]> => loadJson(`${dataDir}recipes.json`, array(recipeShape));
export const loadGuides = (): Promise<readonly Guide[]> => loadJson(`${dataDir}guides.json`, array(guideShape));
