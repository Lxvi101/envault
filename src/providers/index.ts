import brandRows from "./brands.json";
import { PROVIDERS, type Category, type Provider } from "./catalog";

export { CATEGORIES, type Category, type Provider } from "./catalog";

export interface Service {
  id: string;
  name: string;
  category: Category;
  fields: string[];
  website?: string;
  keysUrl?: string;
  logo?: { src: string; onBlack: boolean };
  /** False for services we only know the name and logo of; their fields are guesses. */
  curated: boolean;
}

/** `[slug, title, domain, variant, needsBlackTile]`, as written by `scripts/select-icons.mjs`. */
type BrandRow = [string, string, string, string, 0 | 1];
const brands = new Map((brandRows as BrandRow[]).map((row) => [row[0], row]));

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const logoFor = (slug: string) => ({ src: `/icons/${slug}.svg`, onBlack: brands.get(slug)?.[4] === 1 });

function fromProvider(provider: Provider): Service {
  const { id, name, category, fields, website, keysUrl, icon } = provider;
  return { id, name, category, fields, website, keysUrl, logo: icon === null ? undefined : logoFor(icon ?? id), curated: true };
}

function fromBrand([slug, name, domain]: BrandRow): Service {
  return {
    id: slug,
    name,
    category: "other",
    fields: [guessKeyName(name)],
    website: domain ? `https://${domain}` : undefined,
    logo: logoFor(slug),
    curated: false,
  };
}

/** `Acme Cloud` → `ACME_CLOUD_API_KEY` */
export function guessKeyName(name: string): string {
  const base = name
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!base) return "API_KEY";
  return `${/^\d/.test(base) ? "_" : ""}${base}_API_KEY`;
}

const catalog = PROVIDERS.map((provider) => ({
  service: fromProvider(provider),
  names: [provider.name, provider.id, ...(provider.aliases ?? [])].map(normalize),
}));
const byId = new Map(catalog.map(({ service }) => [service.id, service]));

const byName = new Map<string, Service>();
for (const { service, names } of catalog) {
  for (const name of names) if (!byName.has(name)) byName.set(name, service);
}
const curatedLogos = new Set(catalog.map(({ service }) => service.logo?.src));
const brandList = [...brands.values()]
  // "FishAudio (Bert)" is another drawing of a logo, not another service.
  .filter(([slug, title]) => !byName.has(normalize(title.replace(/\(.*\)/, ""))) && !curatedLogos.has(logoFor(slug).src))
  .map((row) => ({ row, name: normalize(row[1]) }));
const brandByName = new Map(brandList.map(({ row, name }) => [name, row]));

/**
 * Finds a service by the id stored in an item. Also accepts names, because EnVault 1.x let people
 * type whatever they liked as an icon.
 */
export function findService(id: string | null | undefined): Service | undefined {
  if (!id) return undefined;
  const name = normalize(id);
  const brand = brands.get(id) ?? brandByName.get(name);
  return byId.get(id) ?? byName.get(name) ?? (brand && fromBrand(brand));
}

/** Everything to suggest for a search term, best match first. */
export function searchServices(query: string, limit = 24): Service[] {
  const term = normalize(query);
  if (!term) return [];
  const score = (name: string) => (name === term ? 0 : name.startsWith(term) ? 1 : term.length > 2 && name.includes(term) ? 2 : 9);

  const known = catalog
    .map(({ service, names }) => ({ service, rank: Math.min(...names.map(score)) }))
    .filter(({ rank }) => rank < 9)
    .sort((a, b) => a.rank - b.rank);
  const others = brandList
    .map(({ row, name }) => ({ row, name, rank: score(name) }))
    .filter(({ rank }) => rank < 9)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length)
    .slice(0, limit);

  // An exact brand name beats a curated service that merely contains the term.
  const exact = others.filter(({ rank }) => rank === 0);
  const rest = others.filter(({ rank }) => rank > 0);
  const exactKnown = known.filter(({ rank }) => rank === 0);
  const otherKnown = known.filter(({ rank }) => rank > 0);
  return [
    ...exactKnown.map((m) => m.service),
    ...exact.map((m) => fromBrand(m.row)),
    ...otherKnown.map((m) => m.service),
    ...rest.map((m) => fromBrand(m.row)),
  ].slice(0, limit);
}

/** Shown before anything is typed. */
export const POPULAR = [
  "openai", "anthropic", "fal", "fireworks", "elevenlabs", "replicate", "stripe", "supabase", "sendgrid",
  "resend", "cloudflare", "aws", "backblaze", "dokploy", "vercel", "github", "postgresql", "sentry",
].map((id) => byId.get(id)!);

// ── Recognizing variables ───────────────────────────────────────────────────────────────────

/** Prefixes that frameworks require for variables they expose to the browser. */
const PUBLIC_PREFIX = /^(NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_/;

/** Key formats that give the service away, whatever the variable is called. */
const VALUE_PATTERNS: [RegExp, string][] = [
  [/^sk-ant-/, "anthropic"],
  [/^sk-or-/, "openrouter"],
  [/^sk-fish-/, "fish-audio"],
  [/^sk-(proj|svcacct|admin)-/, "openai"],
  [/^SG\.[\w-]{10,}\.[\w-]{10,}$/, "sendgrid"],
  [/^(sk|pk|rk)_(live|test)_5/, "stripe"],
  [/^sk_[0-9a-f]{48}$/, "elevenlabs"],
  [/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f]{32}$/, "fal"],
  [/^fw_\w{20,}$/, "fireworks"],
  [/^gsk_\w{20,}$/, "groq"],
  [/^xai-\w{20,}/, "xai"],
  [/^hf_\w{20,}$/, "huggingface"],
  [/^r8_\w{20,}$/, "replicate"],
  [/^pplx-/, "perplexity"],
  [/^nvapi-/, "nvidia"],
  [/^tvly-/, "tavily"],
  [/^re_\w{16,}$/, "resend"],
  [/^(ghp|gho|ghu|ghs|github_pat)_/, "github"],
  [/^glpat-/, "gitlab"],
  [/^xox[abeprs]-/, "slack"],
  [/^(AKIA|ASIA)[A-Z0-9]{16}$/, "aws"],
  [/^dop_v1_/, "digitalocean"],
  [/^npm_\w{30,}$/, "npm"],
  [/^lin_api_/, "linear"],
  [/^ntn_/, "notion"],
  [/^phc_/, "posthog"],
  [/^sntrys_/, "sentry"],
  [/^tskey-/, "tailscale"],
  [/^postgres(ql)?:\/\/.*\.neon\.tech/, "neon"],
  [/^postgres(ql)?:\/\/.*\.supabase\.(co|com)/, "supabase"],
  [/^mysql:\/\/.*\.psdb\.cloud/, "planetscale"],
  [/^postgres(ql)?:\/\//, "postgresql"],
  [/^mysql:\/\//, "mysql"],
  [/^mongodb(\+srv)?:\/\//, "mongodb"],
  [/^rediss?:\/\/.*\.upstash\.io/, "upstash"],
  [/^rediss?:\/\//, "redis"],
  [/^libsql:\/\//, "turso"],
];

/** First words of variables that belong to the app itself, even if a brand has the same name. */
const GENERIC_WORDS = new Set(
  ("ACCESS ADMIN API APP APPLICATION AUTH BASE BASIC BOT CLIENT COOKIE CRON CSRF CUSTOM DATA DB DEBUG DEFAULT DEV EMAIL " +
    "ENCRYPTION ENV EXTERNAL HASH HMAC HTTP HTTPS INTERNAL JWT KEY LICENSE LOCAL LOG LOGIN MACHINE MAIN MASTER MY NODE " +
    "OAUTH PASSWORD PORT PRIVATE PROD PRODUCTION PUBLIC REFRESH ROOT SECRET SECURITY SERVER SERVICE SESSION SHARED " +
    "SIGNING SITE STAGING STORAGE SUPER SYSTEM TEST TOKEN USER VERIFICATION WEB WEBHOOK").split(" "),
);
const KEY_SUFFIX = /_(API_KEY|API_TOKEN|API_SECRET|ACCESS_TOKEN|AUTH_TOKEN|SECRET_KEY|ACCESS_KEY|CLIENT_SECRET|CLIENT_ID|TOKEN|SECRET|KEY)$/;

// A field several services share, like DATABASE_URL, identifies none of them.
const fieldOwners = new Map<string, string[]>();
for (const { id, fields } of PROVIDERS) {
  for (const field of fields) fieldOwners.set(field, [...(fieldOwners.get(field) ?? []), id]);
}
const exactKeys = new Map([...fieldOwners].filter(([, ids]) => ids.length === 1).map(([key, ids]) => [key, ids[0]]));
const prefixes: [string, string][] = [];
for (const { id, detect = [] } of PROVIDERS) {
  for (const name of detect) {
    if (name.endsWith("_")) prefixes.push([name, id]);
    else exactKeys.set(name, id);
  }
}
prefixes.sort((a, b) => b[0].length - a[0].length); // AZURE_OPENAI_ before AZURE_

export function detectByValue(value: string): Service | undefined {
  const match = VALUE_PATTERNS.find(([pattern]) => pattern.test(value.trim()));
  return match && byId.get(match[1]);
}

/** Works out which service a variable belongs to. */
export function detectService(key: string, value = ""): Service | undefined {
  const name = key.replace(PUBLIC_PREFIX, "").toUpperCase();
  const id = exactKeys.get(name) ?? prefixes.find(([prefix]) => name.startsWith(prefix))?.[1];
  if (id) return byId.get(id);

  const byValue = detectByValue(value);
  if (byValue) return byValue;

  const stem = name.replace(KEY_SUFFIX, "");
  if (stem === name || stem.length < 3 || GENERIC_WORDS.has(stem.split("_")[0])) return undefined;
  const brand = brandByName.get(normalize(stem));
  return byName.get(normalize(stem)) ?? (brand && fromBrand(brand));
}

export interface EnvEntry {
  key: string;
  value: string;
  comment: string;
}

export interface EnvGroup {
  /** Undefined for variables that belong to the app itself. */
  service?: Service;
  entries: EnvEntry[];
}

/** Splits a `.env` file into one group per service, plus one for everything else (last). */
export function groupByService(entries: EnvEntry[]): EnvGroup[] {
  const groups = new Map<string | undefined, EnvGroup>();
  for (const entry of entries) {
    const service = detectService(entry.key, entry.value);
    const group = groups.get(service?.id) ?? { service, entries: [] };
    group.entries.push(entry);
    groups.set(service?.id, group);
  }
  return [...groups.values()].sort((a, b) => Number(!a.service) - Number(!b.service));
}

/** Whether a variable should be hidden by default. Errs on the side of hiding. */
export function isSecret(key: string, value = ""): boolean {
  if (/:\/\/[^/\s:@]*:[^/\s@]+@/.test(value)) return true; // a URL with a password in it
  const name = key.toUpperCase();
  if (PUBLIC_PREFIX.test(name) || /PUBLISHABLE|PUBLIC_KEY|SITE_KEY|ANON_KEY|SEARCH_KEY/.test(name)) return false;
  if (/^(DATABASE|DIRECT|DB|POSTGRES|MYSQL|MONGO|MONGODB|REDIS|AMQP|RABBITMQ|NEO4J)_?.*(URL|URI)$/.test(name)) return true;
  if (/WEBHOOK_URL$|_DSN$|CONNECTION_STRING$/.test(name)) return true;
  if (/_(ID|URL|URI|ENDPOINT|HOST|PORT|REGION|NAME|VERSION|ENABLED|PATH|FILE|TTL|LIMIT|EXPIRY|EXPIRES|EXPIRES_IN|EXPIRATION)$/.test(name)) return false;
  return /SECRET|PASSW|PASS$|CREDENTIAL|PRIVATE|SALT$|(^|_)TOKEN(_|$)|TOKEN$|KEY$/.test(name);
}
