import { Ellipsis, ExternalLink, KeyRound, Pencil, RotateCcw, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { CATEGORIES, findService } from "@/providers";
import { confirmDelete, exportItem, openLink, startEditing } from "@/lib/actions";
import { categoryOf, environmentLabel, formatDate, isShared } from "@/lib/items";
import { shortcut } from "@/lib/platform";
import { attempt } from "@/stores/toasts";
import { setScope } from "@/stores/ui";
import { setFavorite, setTrashed, useVault } from "@/stores/vault";
import type { Item } from "@/types";
import { itemMenu } from "../ItemList";
import { Button, IconButton } from "../ui/Button";
import { useMenu } from "../ui/Menu";
import { ItemIcon } from "../ui/ServiceIcon";
import { VaultBadge } from "../ui/VaultBadge";
import { EnvironmentTabs } from "./EnvironmentTabs";
import { FieldRow } from "./FieldRow";

const hostOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function ItemDetail({ item }: { item: Item }) {
  const vault = useVault((s) => s.vaults.find((v) => v.id === item.vaultId));
  const [environmentId, setEnvironmentId] = useState(item.environments[0]?.id);
  const { menu, openBelow } = useMenu(() => itemMenu(item));

  const service = findService(item.provider);
  const environment = item.environments.find((env) => env.id === environmentId) ?? item.environments[0];
  const showTabs = item.environments.length > 1 || (environment && !isShared(environment.name));

  return (
    <article className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-line px-4">
        {vault && (
          <button
            type="button"
            onClick={() => setScope({ kind: "vault", id: vault.id })}
            className="mr-auto flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-sm text-muted hover:bg-ink/5"
          >
            <VaultBadge name={vault.name} color={vault.color} size={16} />
            <span className="truncate">{vault.name}</span>
          </button>
        )}
        {item.trashedAt ? (
          <>
            <Button onClick={() => void attempt(() => setTrashed(item.id, false))}>
              <RotateCcw size={14} /> Restore
            </Button>
            <Button variant="ghost" className="!text-danger" onClick={() => confirmDelete(item)}>
              <Trash2 size={14} /> Delete forever
            </Button>
          </>
        ) : (
          <>
            <IconButton
              label={item.favorite ? "Remove from Favorites" : "Add to Favorites"}
              aria-pressed={item.favorite}
              onClick={() => void attempt(() => setFavorite(item.id, !item.favorite))}
            >
              <Star size={16} className={item.favorite ? "fill-[#f0a92b] text-[#f0a92b]" : ""} />
            </IconButton>
            <Button onClick={() => void startEditing(item)} title={`Edit (${shortcut("E")})`}>
              <Pencil size={13} /> Edit
            </Button>
            <IconButton label="More actions" onClick={openBelow}>
              <Ellipsis size={17} />
            </IconButton>
            {menu}
          </>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-7 py-7">
          <div className="flex items-center gap-4">
            <ItemIcon item={item} size={60} />
            <div className="min-w-0">
              <h1 className="selectable break-words text-2xl font-semibold leading-tight">{item.title}</h1>
              <p className="mt-0.5 text-sm text-muted">
                {[service?.name !== item.title && service?.name, CATEGORIES[categoryOf(item)]].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="mt-6">
            {showTabs && <EnvironmentTabs environments={item.environments} selected={environment.id} onSelect={setEnvironmentId} />}
            {environment?.fields.length ? (
              <ul className="overflow-hidden rounded-xl border border-line">
                {environment.fields.map((field) => (
                  // A saved change must also reset what has been revealed.
                  <FieldRow key={`${field.id}:${item.updatedAt}`} item={item} field={field} />
                ))}
              </ul>
            ) : (
              <div className="rounded-xl border border-dashed border-line px-4 py-7 text-center text-sm text-muted">
                No variables{showTabs ? ` in ${environmentLabel(environment.name)}` : ""}
                {!item.trashedAt && (
                  <Button className="mx-auto mt-3 flex" onClick={() => void startEditing(item)}>
                    Add variables
                  </Button>
                )}
              </div>
            )}
            {environment?.fields.length > 0 && !item.trashedAt && (
              <Button variant="ghost" className="mt-2 px-2" onClick={() => exportItem(item, environment.name)}>
                Copy or export as .env…
              </Button>
            )}
          </div>

          {(item.website || service?.keysUrl) && (
            <ul className="mt-4 overflow-hidden rounded-xl border border-line text-sm">
              {service?.keysUrl && (
                <LinkRow icon={<KeyRound size={14} />} label="Manage API keys" url={service.keysUrl} />
              )}
              {item.website && <LinkRow icon={<ExternalLink size={14} />} label="Website" url={item.website} />}
            </ul>
          )}

          {item.notes && (
            <section className="mt-4 rounded-xl border border-line px-4 py-3">
              <h2 className="text-2xs font-medium text-label">notes</h2>
              <p className="selectable mt-1 whitespace-pre-wrap break-words text-sm">{item.notes}</p>
            </section>
          )}

          {item.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {item.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setScope({ kind: "tag", tag })}
                  className="rounded-full bg-ink/[0.07] px-2.5 py-0.5 text-xs hover:bg-ink/15"
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          <p className="mt-6 text-center text-2xs text-muted">
            Last edited {formatDate(item.updatedAt)} · Created {formatDate(item.createdAt)}
          </p>
        </div>
      </div>
    </article>
  );
}

function LinkRow({ icon, label, url }: { icon: React.ReactNode; label: string; url: string }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" onClick={() => void openLink(url)} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-accent/[0.06] focus-visible:ring-inset">
        <span className="text-muted">{icon}</span>
        <span>{label}</span>
        <span className="ml-auto truncate text-label">{hostOf(url)}</span>
      </button>
    </li>
  );
}
