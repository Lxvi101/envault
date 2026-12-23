/**
 * Writes the logos listed in `src/providers/brands.json` to `public/icons/`, so that the app never
 * has to ask the internet for one (which would also tell the internet which services you use).
 * Files in `assets/icons/` fill gaps in the icon set, and win over it.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = dirname(createRequire(import.meta.url).resolve("@thesvg/icons"));
const assets = join(root, "assets/icons");
const target = join(root, "public/icons");
const stampFile = join(target, ".stamp");

const hash = createHash("sha256");
hash.update(readFileSync(fileURLToPath(import.meta.url)));
hash.update(readFileSync(join(root, "src/providers/brands.json")));
hash.update(readFileSync(join(source, "../package.json")));
for (const file of readdirSync(assets).sort()) hash.update(file).update(readFileSync(join(assets, file)));
const stamp = hash.digest("hex");

if (existsSync(stampFile) && readFileSync(stampFile, "utf8") === stamp) process.exit();

const brands = JSON.parse(readFileSync(join(root, "src/providers/brands.json"), "utf8"));
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
await Promise.all(
  brands.map(async ([slug, , , variant]) => {
    const { default: icon } = await import(join(source, `${slug}.js`));
    writeFileSync(join(target, `${slug}.svg`), icon.variants[variant]);
  }),
);
cpSync(assets, target, { recursive: true });
writeFileSync(stampFile, stamp);
console.log(`Wrote ${brands.length} logos to public/icons`);
