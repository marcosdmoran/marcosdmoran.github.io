import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

const journal = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/journal" }),
});

export const collections = { journal };
