import { CATEGORIES, type Category } from "@/types/registry";

const categoryIds = new Set<string>(CATEGORIES.map((category) => category.id));

export function isCategoryHub(category: string): category is Category {
  return categoryIds.has(category);
}

export function categoryHubArtifactPath(category: Category) {
  return `/data/category-hubs/${category}.json`;
}
