import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { Client, collectPaginatedAPI } from "@notionhq/client";
import { NotionToMarkdown } from "notion-to-md";

const entryFolder = "src/content/journal";
const imageFolder = "public/journal-images";
const playableFolder = "public/playables";
const imageExtensions = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
};
const token = process.env.NOTION_TOKEN;
const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;

await rm(entryFolder, { recursive: true, force: true });
await rm(imageFolder, { recursive: true, force: true });
await mkdir(entryFolder, { recursive: true });
await mkdir(imageFolder, { recursive: true });

if (!token || !dataSourceId) {
  if (process.env.CI) {
    console.error("NOTION_TOKEN or NOTION_DATA_SOURCE_ID not set");
    process.exit(1);
  }
  console.log("NOTION_TOKEN or NOTION_DATA_SOURCE_ID not set, skipping Notion sync");
  process.exit(0);
}

const notion = new Client({ auth: token });
const toMarkdown = new NotionToMarkdown({ notionClient: notion });
toMarkdown.setCustomTransformer("image", saveImage);

const pages = await collectPaginatedAPI(notion.dataSources.query, {
  data_source_id: dataSourceId,
  filter: { property: "Status", status: { equals: "Published" } },
});

const usedSlugs = new Set();
for (const page of pages) {
  const title = textOf(page.properties.Name.title);
  const slug = uniqueSlug(slugOf(page, title), page.id);
  const date = page.properties.Date?.date?.start ?? page.created_time;
  const blocks = await toMarkdown.pageToMarkdown(page.id);
  const body = embedPlayables(toMarkdown.toMarkdownString(blocks).parent ?? "");
  const frontmatter = ["---", `title: ${JSON.stringify(title)}`, `date: ${JSON.stringify(date)}`, "---"].join("\n");
  await writeFile(`${entryFolder}/${slug}.md`, `${frontmatter}\n\n${body}\n`);
}

console.log(`Synced ${pages.length} published entries`);

async function saveImage(block) {
  const image = block.image;
  const url = image.type === "file" ? image.file.url : image.external.url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image download failed with status ${response.status}`);
  const contentType = response.headers.get("content-type")?.split(";")[0];
  const extension = imageExtensions[contentType];
  if (!extension) throw new Error(`Unsupported image type: ${contentType}`);
  const fileName = `${block.id}${extension}`;
  await writeFile(`${imageFolder}/${fileName}`, Buffer.from(await response.arrayBuffer()));
  return `![${textOf(image.caption)}](/journal-images/${fileName})`;
}

function embedPlayables(markdown) {
  return markdown.replace(/^\[playable: ([a-z0-9-]+)\]$/gm, (line, name) => {
    if (!existsSync(`${playableFolder}/${name}/index.html`)) {
      throw new Error(`No playable named "${name}" in ${playableFolder}`);
    }
    return `<iframe class="playable" src="/playables/${name}/" title="Playable: ${name}" loading="lazy" sandbox="allow-scripts"></iframe>`;
  });
}

function slugOf(page, title) {
  const chosenSlug = textOf(page.properties.Slug?.rich_text ?? []);
  return slugify(chosenSlug || title) || page.id;
}

function textOf(richText) {
  return richText.map((part) => part.plain_text).join("").trim();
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
