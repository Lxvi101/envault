import { CATEGORIES, findService, isSecret, type Category, type EnvEntry, type Service } from "@/providers";
import type { Environment, Field, Item } from "@/types";

/** The environment whose fields apply everywhere. Mirrors `SHARED_ENVIRONMENT` in the Rust core. */
export const SHARED = "default";

export const isShared = (name: string) => name.trim().toLowerCase() === SHARED;
export const sameEnvironment = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function environmentLabel(name: string): string {
  if (isShared(name)) return "All environments";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const newId = () => crypto.randomUUID();

export const newField = (key = "", value = "", note = ""): Field => ({
  id: newId(),
  key,
  value,
  secret: key ? isSecret(key, value) : true,
  note,
  history: [],
});

export const newEnvironment = (name: string, fields: Field[] = []): Environment => ({ id: newId(), name, fields });

export const fieldFromEntry = ({ key, value, comment }: EnvEntry) => newField(key, value, comment);

export function newItem(vaultId: string, init: Partial<Item> = {}): Item {
  const now = new Date().toISOString();
  return {
    id: "",
    vaultId,
    title: "",
    provider: null,
    customIcon: null,
    category: null,
    website: "",
    notes: "",
    tags: [],
    favorite: false,
    environments: [newEnvironment(SHARED)],
    createdAt: now,
    updatedAt: now,
    trashedAt: null,
    ...init,
  };
}

export function newItemForService(vaultId: string, service: Service, value = ""): Item {
  const fields = service.fields.map((key) => newField(key));
  if (value) {
    const target = fields.find((field) => field.secret) ?? fields[0];
    target.value = value;
  }
  return newItem(vaultId, {
    title: service.name,
    provider: service.id,
    website: service.website ?? "",
    environments: [newEnvironment(SHARED, fields)],
  });
}

export function categoryOf(item: Item): Category {
  if (item.category && item.category in CATEGORIES) return item.category as Category;
  return findService(item.provider)?.category ?? "other";
}

/** The field you most likely want: the first secret that has a value. */
export function primaryField(item: Item): Field | undefined {
  const fields = item.environments.flatMap((env) => env.fields);
  return fields.find((f) => f.secret && f.value !== "") ?? fields.find((f) => f.value !== "");
}

export function subtitleOf(item: Item): string {
  const keys = [...new Set(item.environments.flatMap((env) => env.fields.map((f) => f.key)))];
  if (keys.length === 0) return "No variables";
  return keys.length === 1 ? keys[0] : `${keys[0]} + ${keys.length - 1} more`;
}

/** Matches every word of the query against anything about the item that isn't secret. */
export function matchesQuery(item: Item, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    item.title,
    findService(item.provider)?.name,
    CATEGORIES[categoryOf(item)],
    item.website,
    item.notes,
    ...item.tags,
    ...item.environments.flatMap((env) => [env.name, ...env.fields.flatMap((f) => [f.key, f.note, f.secret ? "" : f.value])]),
  ]
    .join("\n")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** Adds entries to one environment of an item, updating variables that already exist there. */
export function mergeEntries(item: Item, environmentName: string, entries: EnvEntry[]): Item {
  const exists = item.environments.some((env) => sameEnvironment(env.name, environmentName));
  const environments = exists ? item.environments : [...item.environments, newEnvironment(environmentName)];
  return {
    ...item,
    environments: environments.map((env) => {
      if (!sameEnvironment(env.name, environmentName)) return env;
      const fields = env.fields.map((field) => {
        const entry = entries.find((e) => e.key === field.key);
        return entry ? { ...field, value: entry.value, note: entry.comment || field.note } : field;
      });
      const added = entries.filter((e) => !env.fields.some((f) => f.key === e.key));
      return { ...env, fields: [...fields, ...added.map(fieldFromEntry)] };
    }),
  };
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
