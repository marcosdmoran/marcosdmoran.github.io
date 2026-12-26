import { mkdir, rm, writeFile } from "node:fs/promises";
import { Client, collectPaginatedAPI } from "@notionhq/client";
import { NotionToMarkdown } from "notion-to-md";

const outputFolder = "src/content/journal";
const token = process.env.NOTION_TOKEN;
const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;

await rm(outputFolder, { recursive: true, force: true });
await mkdir(outputFolder, { recursive: true });

if (!token || !dataSourceId) {
  console.log("NOTION_TOKEN or NOTION_DATA_SOURCE_ID not set, skipping Notion sync");
  process.exit(0);
}

const notion = new Client({ auth: token });
const toMarkdown = new NotionToMarkdown({ notionClient: notion });

const pages = await collectPaginatedAPI(notion.dataSources.query, {
  data_source_id: dataSourceId,
  filter: { property: "Status", status: { equals: "Published" } },
});

const usedSlugs = new Set();
for (const page of pages) {
  const title = titleOf(page);
  const slug = uniqueSlug(slugify(title) || page.id, page.id);
  const blocks = await toMarkdown.pageToMarkdown(page.id);
  const body = toMarkdown.toMarkdownString(blocks).parent ?? "";
  const frontmatter = [
    "---",
    `title: ${JSON.stringify(title)}`,
    `date: ${JSON.stringify(page.created_time)}`,
    "---",
  ].join("\n");
  await writeFile(`${outputFolder}/${slug}.md`, `${frontmatter}\n\n${body}\n`);
}

console.log(`Synced ${pages.length} published entries`);

function titleOf(page) {
  return page.properties.Name.title.map((part) => part.plain_text).join("").trim();
}

function slugify(text) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function uniqueSlug(slug, pageId) {
  const unique = usedSlugs.has(slug) ? `${slug}-${pageId.slice(0, 8)}` : slug;
  usedSlugs.add(unique);
  return unique;
}
