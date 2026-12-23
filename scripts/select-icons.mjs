/**
 * Chooses which logos to ship, and which variant of each. Run it after updating `@thesvg/icons`;
 * its result, `src/providers/brands.json`, is committed.
 *
 * EnVault shows logos on a white tile, or on a black one for brands whose only logo is white. The
 * variants' names don't say which is which, so every candidate is rendered and measured.
 */
import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = dirname(createRequire(import.meta.url).resolve("@thesvg/icons"));
const SIZE = 48;
const MAX_BYTES = 30_000;

const VARIANTS = ["default", "color", "light", "icon", "mono", "dark"];
/** Logos that aren't for services anyone has an API key for. */
const SKIPPED_CATEGORIES = new Set(["Automotive", "Aviation", "Food", "Flags", "Flag", "Compiler", "Intune", "Country"]);
const SKIPPED_LICENSES = /no express redistribution|unknown/i;

/** How legible a logo is on white or black: how much of the tile it visibly marks, and its proportions. */
function measure(svg, onBlack) {
  let image;
  try {
    // Loading the system fonts would take far longer than rendering, and logos are outlines.
    const options = { fitTo: { mode: "width", value: SIZE }, font: { loadSystemFonts: false } };
    image = new Resvg(svg, options).render();
  } catch {
    return null;
  }
  const { pixels, width, height } = image;
  let marked = 0;
  let lost = 0;
  let [left, right, top, bottom] = [width, 0, height, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // Pixels are premultiplied, so this composites them onto the background.
      const color = [0, 1, 2].map((c) => pixels[i + c] + (onBlack ? 0 : 255 - pixels[i + 3]));
      const luminance = (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]) / 255;
      const saturation = (Math.max(...color) - Math.min(...color)) / 255;
      const blendsIn = onBlack ? luminance < 0.2 : luminance > 0.88 && saturation < 0.25;
      if (blendsIn) {
        if (pixels[i + 3] > 128) lost++;
        continue;
      }
      marked++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (!marked) return null;
  const [w, h] = [right - left + 1, bottom - top + 1];
  return {
    coverage: marked / (width * height),
    aspect: Math.max(w / h, h / w),
    lost: lost / (lost + marked),
  };
}

/**
 * What to settle for, in order. A logo mustn't lose much of itself to the tile's color, and wide
 * wordmarks are a last resort because they become illegible at list size.
 */
const PREFERENCES = [
  { onBlack: false, maxAspect: 3, maxLost: 0.45 },
  { onBlack: true, maxAspect: 3, maxLost: 0.45 },
  { onBlack: false, maxAspect: 8, maxLost: 0.45 },
  { onBlack: true, maxAspect: 8, maxLost: 0.45 },
  { onBlack: false, maxAspect: 8, maxLost: 1 },
];

function choose(icon) {
  for (const { onBlack, maxAspect, maxLost } of PREFERENCES) {
    for (const variant of VARIANTS) {
      const svg = icon.variants[variant];
      if (!svg || svg.length > MAX_BYTES) continue;
      const result = measure(svg, onBlack);
      if (result && result.coverage > 0.03 && result.aspect < maxAspect && result.lost < maxLost) {
        return { variant, onBlack };
      }
    }
  }
  return null;
}

const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Picks a variant for every logo in `files`. Those without a legible one get `choice: null`. */
async function select(files) {
  const selected = [];
  for (const file of files) {
    const { default: icon } = await import(join(source, file));
    if (!icon || icon.slug.endsWith("-badge")) continue;
    if (icon.categories.some((c) => SKIPPED_CATEGORIES.has(c)) || SKIPPED_LICENSES.test(icon.license)) continue;

    let domain = "";
    try {
      domain = new URL(icon.url).hostname.replace(/^www\./, "");
    } catch {
      // Some entries have no usable URL.
    }
    selected.push({ slug: icon.slug, title: icon.title, domain, choice: choose(icon) });
  }
  return selected;
}

async function main() {
  const files = readdirSync(source).filter((f) => f.endsWith(".js") && !["index.js", "types.js"].includes(f));
  const workers = Math.max(1, availableParallelism() - 1);
  const results = await Promise.all(
    Array.from({ length: workers }, (_, n) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: files.filter((_, i) => i % workers === n),
      });
      return new Promise((resolve, reject) => worker.once("message", resolve).once("error", reject));
    }),
  );
  const all = results.flat();

  // The set has some brands twice. Keep the shorter slug: it is the main entry.
  const brands = new Map();
  for (const brand of all.filter((b) => b.choice)) {
    const key = normalize(brand.title);
    const existing = brands.get(key);
    if (!existing || brand.slug.length < existing.slug.length) brands.set(key, brand);
  }

  const rows = [...brands.values()]
    .sort((a, b) => (a.slug < b.slug ? -1 : 1))
    .map((b) => JSON.stringify([b.slug, b.title, b.domain, b.choice.variant, b.choice.onBlack ? 1 : 0]));
  writeFileSync(join(root, "src/providers/brands.json"), `[\n${rows.join(",\n")}\n]\n`);
  const illegible = all.filter((b) => !b.choice).map((b) => b.slug);
  console.log(`Selected ${rows.length} logos. Not legible: ${illegible.length} (${illegible.slice(0, 20).join(", ")}, …)`);
}

if (isMainThread) await main();
else parentPort.postMessage(await select(workerData));
