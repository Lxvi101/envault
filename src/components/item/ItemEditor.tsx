import { ChevronDown, Eye, EyeOff, ExternalLink, ImagePlus, Lock, LockOpen, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { CATEGORIES, findService, isSecret, type Category, type EnvEntry } from "@/providers";
import { openLink } from "@/lib/actions";
import { api } from "@/lib/api";
import { toIcon } from "@/lib/images";
import { environmentLabel, isShared, mergeEntries, newEnvironment, newField, sameEnvironment, SHARED } from "@/lib/items";
import { hasMod, shortcut } from "@/lib/platform";
import { attempt, dismissToast, toast } from "@/stores/toasts";
import { leaveEditor, reveal, stopEditing, useUi } from "@/stores/ui";
import { saveItem, useVault } from "@/stores/vault";
import type { Environment, Field, Item } from "@/types";
import { ServicePicker } from "../ServicePicker";
import { SEARCH_INPUT_ID } from "../TopBar";
import { Button, IconButton } from "../ui/Button";
import { useMenu } from "../ui/Menu";
import { ItemIcon } from "../ui/ServiceIcon";
import { EnvironmentTabs } from "./EnvironmentTabs";

const SUGGESTED_ENVIRONMENTS = [SHARED, "production", "staging", "development"];
/** The name of a new environment until the user has typed one. */
const CUSTOM = "custom";

/** Text that looks like lines of a `.env` file, as opposed to just a variable name. */
const LOOKS_LIKE_ENV = /^\s*(export\s+)?[\w.-]+\s*=/m;

const withScheme = (url: string) => (!url.trim() || /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);

export function ItemEditor({ original }: { original: Item }) {
  const isNew = original.id === "";
  const vaults = useVault((s) => s.vaults);
  const [draft, setDraft] = useState(original);
  const [environmentId, setEnvironmentId] = useState(original.environments[0]?.id ?? "");
  const [pickingService, setPickingService] = useState(false);
  const [saving, setSaving] = useState(false);
  const iconInput = useRef<HTMLInputElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);

  // Suggested fields that the user leaves empty are dropped when a new item is saved.
  const [suggested] = useState(
    () => new Set(isNew ? original.environments.flatMap((env) => env.fields.filter((f) => !f.value).map((f) => f.id)) : []),
  );
  const [focusField, setFocusField] = useState(() => {
    if (!isNew || !original.title) return null;
    const fields = original.environments[0]?.fields ?? [];
    return (fields.find((f) => !f.value) ?? fields[0])?.id ?? null;
  });

  useEffect(() => {
    if (!original.title) titleInput.current?.focus();
  }, [original.title]);

  const change = (update: Partial<Item> | ((item: Item) => Item)) => {
    useUi.setState({ dirty: true });
    setDraft((item) => (typeof update === "function" ? update(item) : { ...item, ...update }));
  };

  const environment = draft.environments.find((env) => env.id === environmentId) ?? draft.environments[0];
  const changeEnvironment = (update: (env: Environment) => Environment) =>
    change((item) => ({ ...item, environments: item.environments.map((env) => (env.id === environment.id ? update(env) : env)) }));
  const changeField = (id: string, update: Partial<Field>) =>
    changeEnvironment((env) => ({ ...env, fields: env.fields.map((f) => (f.id === id ? { ...f, ...update } : f)) }));

  const addField = (key = "") => {
    const field = newField(key);
    changeEnvironment((env) => ({ ...env, fields: [...env.fields, field] }));
    setFocusField(field.id);
  };

  /** Adds pasted `.env` lines, taking over the empty row they were pasted into. */
  const addEntries = async (text: string, emptyRowId: string) => {
    let entries: EnvEntry[] = [];
    if (!(await attempt(async () => (entries = await api.parseEnv(text))))) return;
    if (entries.length === 0) return toast("That doesn't look like a .env file");
    change((item) => {
      const environments = item.environments.map((env) => ({
        ...env,
        fields: env.fields.filter((f) => f.id !== emptyRowId || f.key || f.value),
      }));
      return mergeEntries({ ...item, environments }, environment.name, entries);
    });
    toast(entries.length === 1 ? "Added 1 variable" : `Added ${entries.length} variables`);
  };

  const addEnvironment = (name: string) => {
    const env = newEnvironment(name);
    change((item) => ({ ...item, environments: [...item.environments, env] }));
    setEnvironmentId(env.id);
  };

  const removeEnvironment = () => {
    const remaining = draft.environments.filter((env) => env.id !== environment.id);
    change({ environments: remaining });
    setEnvironmentId(remaining[0].id);
  };

  const save = async () => {
    if (saving) return;
    const isFilled = (field: Field) => field.key.trim() !== "" || Boolean(field.value);
    const hasValues = draft.environments.some((env) => env.fields.some((f) => f.value));
    const isUnusedSuggestion = (field: Field) => hasValues && suggested.has(field.id) && !field.value;
    setSaving(true);
    const saved = await attempt(async () => {
      const item = await saveItem({
        ...draft,
        website: withScheme(draft.website),
        environments: draft.environments.map((env) => ({
          ...env,
          fields: env.fields.filter((f) => isFilled(f) && !isUnusedSuggestion(f)),
        })),
      });
      dismissToast();
      stopEditing();
      if (isNew) reveal(item);
    });
    if (!saved) setSaving(false);
  };

  // Listens on the window, because removing a row, for example, leaves nothing in the editor focused.
  const onKeyDown = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyDown.current = (e) => {
    if (useUi.getState().dialog) return;
    if (e.key.toLowerCase() === "s" && hasMod(e)) {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape" && (e.target as HTMLElement).id !== SEARCH_INPUT_ID) {
      if (pickingService) setPickingService(false);
      else leaveEditor(() => {});
    }
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown.current(e);
    addEventListener("keydown", listener);
    return () => removeEventListener("keydown", listener);
  }, []);

  const service = findService(draft.provider);
  const missingFields = (service?.fields ?? []).filter((key) => !environment.fields.some((f) => f.key === key));
  const unusedEnvironments = SUGGESTED_ENVIRONMENTS.filter((name) => !draft.environments.some((env) => sameEnvironment(env.name, name)));

  const iconMenu = useMenu(() => [
    { label: "Choose a service…", run: () => setPickingService(true) },
    { label: "Upload an image…", icon: ImagePlus, run: () => iconInput.current?.click() },
    ...(draft.customIcon ? [{ label: "Remove image", icon: Trash2, run: () => change({ customIcon: null }) }] : []),
  ]);
  const environmentMenu = useMenu(() => [
    ...unusedEnvironments.map((name) => ({ label: environmentLabel(name), run: () => addEnvironment(name) })),
    ...(unusedEnvironments.length ? (["separator"] as const) : []),
    { label: "Other…", run: () => addEnvironment(CUSTOM) },
  ]);

  return (
    <section aria-label={isNew ? "New item" : `Edit ${original.title}`} className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <select
          aria-label="Vault"
          value={draft.vaultId}
          onChange={(e) => change({ vaultId: e.target.value })}
          className="input mr-auto h-8 w-auto max-w-[45%] py-0 text-sm"
        >
          {vaults.map((vault) => (
            <option key={vault.id} value={vault.id}>
              {vault.name}
            </option>
          ))}
        </select>
        <Button onClick={() => leaveEditor(() => {})}>Cancel</Button>
        <Button variant="primary" disabled={saving} onClick={() => void save()} title={`Save (${shortcut("S")})`}>
          Save
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-7 py-7">
          <div className="flex items-center gap-4">
            <button type="button" onClick={iconMenu.openBelow} aria-label="Change icon" title="Change icon" className="group relative rounded-[15px]">
              <ItemIcon item={draft} size={60} />
              <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-raised text-muted shadow-popover group-hover:text-ink">
                <ChevronDown size={12} />
              </span>
            </button>
            {iconMenu.menu}
            <input
              ref={iconInput}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) await attempt(async () => change({ customIcon: await toIcon(file) }));
              }}
            />
            <input
              ref={titleInput}
              value={draft.title}
              onChange={(e) => change({ title: e.target.value })}
              placeholder="Title"
              aria-label="Title"
              className="input h-11 text-lg font-semibold"
            />
          </div>

          {pickingService && (
            <div className="appear mt-4 rounded-xl border border-line p-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-medium">Which service is this for?</h2>
                <IconButton label="Cancel" onClick={() => setPickingService(false)}>
                  <X size={15} />
                </IconButton>
              </div>
              <ServicePicker
                onPick={({ service, name }) => {
                  change({
                    provider: service?.id ?? null,
                    customIcon: null,
                    title: draft.title || name,
                    website: draft.website || (service?.website ?? ""),
                  });
                  setPickingService(false);
                }}
              />
            </div>
          )}

          {service?.keysUrl && (
            <button
              type="button"
              onClick={() => void openLink(service.keysUrl!)}
              className="mt-4 flex items-center gap-1.5 text-sm font-medium text-label hover:underline"
            >
              Get a key from {service.name} <ExternalLink size={13} />
            </button>
          )}

          <div className="mt-6">
            <EnvironmentTabs environments={draft.environments} selected={environment.id} onSelect={setEnvironmentId}>
              <IconButton label="Add environment" onClick={environmentMenu.openBelow}>
                <Plus size={15} />
              </IconButton>
              {environmentMenu.menu}
            </EnvironmentTabs>
            {(draft.environments.length > 1 || !isShared(environment.name)) && (
              <div className="mb-2.5 flex items-center gap-2">
                <input
                  key={environment.id}
                  aria-label="Environment name"
                  autoFocus={environment.name === CUSTOM}
                  onFocus={(e) => e.target.select()}
                  value={isShared(environment.name) ? environmentLabel(environment.name) : environment.name}
                  disabled={isShared(environment.name)}
                  onChange={(e) => changeEnvironment((env) => ({ ...env, name: e.target.value }))}
                  className="input h-8 w-48 py-0 text-sm disabled:opacity-60"
                />
                <Button variant="ghost" disabled={draft.environments.length === 1} onClick={removeEnvironment} className="px-2">
                  <Trash2 size={14} /> Remove
                </Button>
                {isShared(environment.name) && <span className="text-xs text-muted">Used unless an environment overrides it</span>}
              </div>
            )}

            <ul className="overflow-hidden rounded-xl border border-line">
              {environment.fields.map((field) => (
                <FieldEditor
                  key={field.id}
                  field={field}
                  autoFocus={field.id === focusField}
                  onChange={(update) => changeField(field.id, update)}
                  onRemove={() => changeEnvironment((env) => ({ ...env, fields: env.fields.filter((f) => f.id !== field.id) }))}
                  onPasteEnv={(text) => void addEntries(text, field.id)}
                />
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => addField()}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-label hover:bg-accent/[0.06] focus-visible:ring-inset"
                >
                  <Plus size={15} /> Add variable
                  <span className="ml-auto text-xs font-normal text-muted">or paste .env lines into a name</span>
                </button>
              </li>
            </ul>
            {!isNew && missingFields.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {missingFields.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => addField(key)}
                    className="flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-1 font-mono text-2xs text-muted hover:border-accent hover:text-label"
                  >
                    <Plus size={11} /> {key}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Website</span>
              <input value={draft.website} onChange={(e) => change({ website: e.target.value })} spellCheck={false} className="input" />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Category</span>
              <select value={draft.category ?? ""} onChange={(e) => change({ category: e.target.value || null })} className="input h-[38px]">
                <option value="">Automatic ({CATEGORIES[service?.category ?? "other"]})</option>
                {(Object.keys(CATEGORIES) as Category[]).map((id) => (
                  <option key={id} value={id}>
                    {CATEGORIES[id]}
                  </option>
                ))}
              </select>
            </label>
            <div className="col-span-2 space-y-1">
              <span className="text-xs font-medium text-muted">Tags</span>
              <TagInput tags={draft.tags} onChange={(tags) => change({ tags })} />
            </div>
            <label className="col-span-2 space-y-1">
              <span className="text-xs font-medium text-muted">Notes</span>
              <textarea value={draft.notes} onChange={(e) => change({ notes: e.target.value })} rows={4} className="input resize-y" />
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}

interface FieldEditorProps {
  field: Field;
  autoFocus: boolean;
  onChange: (update: Partial<Field>) => void;
  onRemove: () => void;
  onPasteEnv: (text: string) => void;
}

function FieldEditor({ field, autoFocus, onChange, onRemove, onPasteEnv }: FieldEditorProps) {
  const value = field.value ?? "";
  const [visible, setVisible] = useState(false);
  const [showNote, setShowNote] = useState(field.note !== "");
  const [touchedSecret, setTouchedSecret] = useState(false);
  const keyInput = useRef<HTMLInputElement>(null);
  const valueInput = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) (field.key ? valueInput : keyInput).current?.focus();
    // Only when the row first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  const onPaste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData("text");
    if (!LOOKS_LIKE_ENV.test(text)) return;
    e.preventDefault();
    onPasteEnv(text);
  };

  const changeKey = (text: string) => {
    const key = text.replace(/\s+/g, "_");
    // Keep guessing whether it's a secret until the user has decided.
    onChange(touchedSecret || value ? { key } : { key, secret: key ? isSecret(key) : true });
  };

  const changeValue = (text: string) => {
    // Copying a key from a terminal usually brings a line break along, which would break the key.
    const isOneLine = /^[^\r\n]*[\r\n]+$/.test(text);
    onChange({ value: isOneLine ? text.replace(/[\r\n]+$/, "") : text });
  };

  const isHidden = field.secret && !visible;

  return (
    <li className="group border-b border-line px-3 py-2.5 focus-within:bg-accent/[0.04]">
      <div className="flex items-center gap-1">
        <input
          ref={keyInput}
          value={field.key}
          onChange={(e) => changeKey(e.target.value)}
          onPaste={onPaste}
          onKeyDown={(e) => e.key === "Enter" && valueInput.current?.focus()}
          placeholder="VARIABLE_NAME"
          aria-label="Variable name"
          spellCheck={false}
          autoCapitalize="off"
          className="min-w-0 flex-1 bg-transparent px-1 font-mono text-xs font-medium text-label outline-none focus-visible:ring-0"
        />
        {!showNote && (
          <button type="button" onClick={() => setShowNote(true)} className="rounded px-1.5 text-2xs text-muted opacity-0 hover:text-ink focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100">
            Add note
          </button>
        )}
        <IconButton
          label={field.secret ? "Secret: hidden in the app. Click to always show it." : "Always shown. Click to make it secret."}
          onClick={() => {
            setTouchedSecret(true);
            onChange({ secret: !field.secret });
          }}
        >
          {field.secret ? <Lock size={13} /> : <LockOpen size={13} />}
        </IconButton>
        <IconButton label={`Remove ${field.key || "variable"}`} onClick={onRemove}>
          <X size={14} />
        </IconButton>
      </div>
      <div className="flex items-start gap-1">
        {/* A textarea, because an input would silently strip the line breaks from a private key. */}
        <textarea
          ref={valueInput}
          value={value}
          onChange={(e) => changeValue(e.target.value)}
          rows={Math.min(8, value.split("\n").length)}
          wrap="off"
          placeholder="Value"
          aria-label={`Value of ${field.key || "variable"}`}
          spellCheck={false}
          autoCapitalize="off"
          style={{ WebkitTextSecurity: isHidden ? "disc" : "none" } as React.CSSProperties}
          className="min-w-0 flex-1 resize-none overflow-x-auto overflow-y-hidden bg-transparent px-1 py-1 font-mono text-sm outline-none focus-visible:ring-0"
        />
        {field.secret && (
          <IconButton label={visible ? "Hide value" : "Show value"} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
        )}
      </div>
      {showNote && (
        <input
          value={field.note}
          onChange={(e) => onChange({ note: e.target.value })}
          placeholder="Note"
          aria-label={`Note for ${field.key || "variable"}`}
          className="w-full bg-transparent px-1 text-xs text-muted outline-none focus-visible:ring-0"
        />
      )}
    </li>
  );
}

function TagInput({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const known = useVault((s) => s.items);
  const suggestions = [...new Set(known.flatMap((item) => item.tags))].filter((tag) => !tags.includes(tag));

  const add = (value: string) => {
    const added = value.split(",").map((tag) => tag.trim()).filter((tag) => tag && !tags.includes(tag));
    if (added.length) onChange([...tags, ...new Set(added)]);
    setText("");
  };

  return (
    <div className="input flex flex-wrap items-center gap-1.5 px-2 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
      {tags.map((tag) => (
        <span key={tag} className="flex items-center gap-1 rounded-full bg-ink/[0.08] py-0.5 pl-2.5 pr-1 text-xs">
          {tag}
          <button type="button" aria-label={`Remove ${tag}`} onClick={() => onChange(tags.filter((t) => t !== tag))} className="rounded-full p-0.5 text-muted hover:text-ink">
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        value={text}
        list="known-tags"
        onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setText(e.target.value))}
        onBlur={() => add(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(text);
          }
          if (e.key === "Backspace" && !text) onChange(tags.slice(0, -1));
        }}
        placeholder={tags.length ? "" : "Add a tag"}
        aria-label="Add a tag"
        className="h-6 min-w-[90px] flex-1 bg-transparent px-1 text-sm outline-none focus-visible:ring-0"
      />
      <datalist id="known-tags">
        {suggestions.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </div>
  );
}
