import { getCollection } from "astro:content";

export async function journalEntries() {
  const entries = await getCollection("journal");
  return entries.sort((a, b) => b.data.date.localeCompare(a.data.date));
}

export function formatDate(date) {
  return new Date(date).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
}
