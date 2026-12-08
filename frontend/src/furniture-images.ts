type ImageRole = "room" | "shop" | "finished" | "detail";

const imageFiles = import.meta.glob<string>(
  "./assets/bookku/decorate/catalog/**/*-{room,shop,finished,detail}.{webp,png}",
  { eager: true, query: "?url", import: "default" },
);
const images = new Map<string, string>();
const storybookItems = new Set<string>();

for (const [path, url] of Object.entries(imageFiles)) {
  const parts = path.split("/");
  const item = parts.at(-2)!;
  const filename = parts.at(-1)!;
  const role = filename.slice(item.length + 1, filename.lastIndexOf("."));
  const key = `${item}/${role}`;
  if (images.has(key)) throw new Error(`Duplicate furniture image: ${key}`);
  images.set(key, url);
  if (path.includes("/catalog/storybook/")) storybookItems.add(item);
}

export function catalogImage(item?: string, role: ImageRole = "room") {
  return item === undefined ? undefined : images.get(`${item}/${role}`);
}

export function shopFurnitureImage(item: string) {
  return catalogImage(item, "shop") ?? catalogImage(item);
}

export function isStorybookFurniture(item?: string) {
  return item !== undefined && storybookItems.has(item);
}
