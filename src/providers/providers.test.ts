import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROVIDERS } from "./catalog";
import { detectByValue, detectService, findService, groupByService, guessKeyName, isSecret, POPULAR, searchServices } from ".";

const entry = (key: string, value = "") => ({ key, value, comment: "" });

describe("catalog", () => {
  it("has unique ids and valid variable names", () => {
    expect(new Set(PROVIDERS.map((p) => p.id)).size).toBe(PROVIDERS.length);
    for (const { id, fields } of PROVIDERS) {
      expect(fields.length, id).toBeGreaterThan(0);
      for (const field of fields) expect(field, id).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    }
  });

  it("has a logo file for every service that claims one", () => {
    const missing = PROVIDERS.map((p) => findService(p.id)!).filter((s) => s.logo && !existsSync(`public${s.logo.src}`));
    expect(missing.map((s) => s.id)).toEqual([]);
  });

  it("detects each service from the variables it suggests", () => {
    const owners = new Map<string, string[]>();
    for (const { id, fields } of PROVIDERS) for (const f of fields) owners.set(f, [...(owners.get(f) ?? []), id]);
    for (const [field, ids] of owners) {
      if (ids.length === 1) expect(detectService(field)?.id, field).toBe(ids[0]);
    }
  });

  it("only links to https pages", () => {
    for (const p of PROVIDERS) for (const url of [p.website, p.keysUrl]) if (url) expect(url).toMatch(/^https:\/\/[^/]+/);
  });

  it("knows its popular services", () => expect(POPULAR.every(Boolean)).toBe(true));
});

describe("the services from the original request", () => {
  it.each([
    ["Dokploy", "DOKPLOY_API_KEY", true],
    ["Backblaze", "B2_APPLICATION_KEY", true],
    ["Fireworks AI", "FIREWORKS_API_KEY", true],
    ["Runware", "RUNWARE_API_KEY", false],
    ["Deepgram", "DEEPGRAM_API_KEY", true],
    ["Fal AI", "FAL_KEY", true],
    ["Serpent", "SERPENT_API_KEY", false],
    ["sendgrid", "SENDGRID_API_KEY", true],
    ["Pika Labs", "PIKA_API_KEY", true],
    ["Elevenlabs", "ELEVENLABS_API_KEY", true],
    ["Fish Audio", "FISH_API_KEY", true],
  ])("%s is the first hit, fills in %s", (query, field, hasLogo) => {
    const [first] = searchServices(query);
    expect(first.curated).toBe(true);
    expect(first.fields).toContain(field);
    expect(Boolean(first.logo)).toBe(hasLogo);
    expect(detectService(field)?.id).toBe(first.id);
  });
});

describe("search", () => {
  it("covers brands outside the catalog, with a guessed variable", () => {
    const [first] = searchServices("bitwarden");
    expect(first).toMatchObject({ name: "Bitwarden", curated: false, fields: ["BITWARDEN_API_KEY"] });
    expect(existsSync(`public${first.logo!.src}`)).toBe(true);
  });
  it("finds services by alias", () => expect(searchServices("claude")[0].id).toBe("anthropic"));
  it("returns nothing for nothing", () => expect(searchServices(" - ")).toEqual([]));
  it("resolves the free-text icons of EnVault 1.x", () => {
    expect(findService("aws")?.id).toBe("aws");
    expect(findService("Fal AI")?.id).toBe("fal");
    expect(findService("no such service")).toBeUndefined();
  });
});

describe("detection", () => {
  it.each([
    ["NEXT_PUBLIC_SUPABASE_URL", "", "supabase"],
    ["AZURE_OPENAI_API_KEY", "", "azure-openai"],
    ["AZURE_CLIENT_ID", "", "azure"],
    ["CLOUDFLARE_R2_BUCKET", "", "cloudflare-r2"],
    ["DATABASE_URL", "postgres://u:p@ep-x.eu.aws.neon.tech/db", "neon"],
    ["DATABASE_URL", "postgresql://u:p@localhost/db", "postgresql"],
    ["MY_LLM", "sk-ant-api03-xxxx", "anthropic"],
    ["BITWARDEN_API_KEY", "", "bitwarden"],
  ])("%s=%s → %s", (key, value, id) => expect(detectService(key, value)?.id).toBe(id));

  it.each(["JWT_SECRET", "APP_KEY", "NODE_ENV", "PORT", "SESSION_SECRET", "API_KEY", "ENCRYPTION_KEY", "DATABASE_URL", "CRON_SECRET", "ADMIN_TOKEN"])(
    "%s belongs to the app",
    (key) => expect(detectService(key)).toBeUndefined(),
  );

  it("recognizes a pasted key", () => {
    expect(detectByValue(` SG.${"a".repeat(22)}.${"b".repeat(43)}\n`)?.id).toBe("sendgrid");
    expect(detectByValue("hello")).toBeUndefined();
  });

  it("groups a file by service, with the app's own variables last", () => {
    const groups = groupByService([entry("NODE_ENV"), entry("FAL_KEY"), entry("STRIPE_SECRET_KEY"), entry("PORT"), entry("STRIPE_WEBHOOK_SECRET")]);
    expect(groups.map((g) => [g.service?.id, g.entries.length])).toEqual([["fal", 1], ["stripe", 2], [undefined, 2]]);
  });
});

describe("isSecret", () => {
  it.each(["FAL_KEY", "OPENAI_API_KEY", "SMTP_PASSWORD", "DATABASE_URL", "REDIS_URL", "SUPABASE_SERVICE_ROLE_KEY", "TF_TOKEN_app_terraform_io", "NGROK_AUTHTOKEN", "SLACK_WEBHOOK_URL", "PLAID_SECRET", "B2_APPLICATION_KEY"])(
    "hides %s", (key) => expect(isSecret(key)).toBe(true));
  it.each(["NODE_ENV", "AWS_ACCESS_KEY_ID", "AWS_REGION", "DOKPLOY_URL", "NEXT_PUBLIC_KEY", "STRIPE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY", "MAX_TOKENS", "JWT_SECRET_EXPIRES_IN", "SENDGRID_FROM_EMAIL"])(
    "shows %s", (key) => expect(isSecret(key)).toBe(false));
  it("hides any URL with a password in it", () => expect(isSecret("SERVICE_URL", "https://me:pw@host/")).toBe(true));
});

it("guesses valid variable names", () => {
  expect(guessKeyName("Acme Cloud")).toBe("ACME_CLOUD_API_KEY");
  expect(guessKeyName("1Password")).toBe("_1PASSWORD_API_KEY");
  expect(guessKeyName("日本")).toBe("API_KEY");
});
