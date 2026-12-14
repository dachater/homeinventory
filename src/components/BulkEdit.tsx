"use client";

import { useMemo, useState } from "react";
import { createCategory, createTag, deleteItems, updateItems, type BulkChange } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import { flattenTree } from "@/lib/tree";
import type { Item } from "@/lib/types";
import type { InventoryData } from "./Inventory";

const KEEP = "__keep__";
const NEW = "__new__";

// Changes several selected items at once: location, category, tags, delete.
// Shown in the right-hand pane on larger screens and in a dialog on phones.
export default function BulkEdit({
  data,
  items,
  onApplied,
  onDeleted,
}: {
  data: InventoryData;
  items: Item[];
  // Gets a summary such as "Updated 3 items." to show even if the items
  // leave the current list (and this form closes).
  onApplied: (summary: string) => Promise<void> | void;
  onDeleted: (summary: string) => Promise<void> | void;
}) {
  const hid = data.household.id;
  const [location, setLocation] = useState(KEEP);
  const [category, setCategory] = useState(KEEP);
  const [newCategory, setNewCategory] = useState("");
  const [addTags, setAddTags] = useState<Set<string>>(new Set());
  const [newTag, setNewTag] = useState("");
  const [removeTags, setRemoveTags] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const n = items.length;
  const noun = n === 1 ? "item" : "items";

  // How many of the selected items carry each tag.
  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) for (const t of it.item_tags) counts.set(t.tag_id, (counts.get(t.tag_id) ?? 0) + 1);
    return counts;
  }, [items]);
  const tagsOnSelection = data.tags.filter((t) => tagCounts.has(t.id));

  const changed =
    location !== KEEP ||
    (category !== KEEP && (category !== NEW || newCategory.trim() !== "")) ||
    addTags.size > 0 ||
    newTag.trim() !== "" ||
    removeTags.size > 0;

  function toggle(set: Set<string>, id: string, update: (s: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  }

  async function apply() {
    setBusy(true);
    setMessage(null);
    try {
      const change: BulkChange = {};
      if (location !== KEEP) change.locationId = location || null;
      if (category === NEW) {
        const name = newCategory.trim();
        const existing = data.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
        change.categoryId = (existing ?? (await createCategory(hid, name))).id;
      } else if (category !== KEEP) {
        change.categoryId = category || null;
      }
      const add = [...addTags];
      const tagName = newTag.trim();
      if (tagName) {
        const existing = data.tags.find((t) => t.name.toLowerCase() === tagName.toLowerCase());
        const id = (existing ?? (await createTag(hid, tagName))).id;
        if (!add.includes(id)) add.push(id);
      }
      change.addTagIds = add;
      change.removeTagIds = [...removeTags].filter((id) => !add.includes(id));
      await updateItems(
        items.map((i) => i.id),
        change,
      );
      const summary = `Updated ${n} ${noun}.`;
      await onApplied(summary);
      setLocation(KEEP);
      setCategory(KEEP);
      setNewCategory("");
      setAddTags(new Set());
      setNewTag("");
      setRemoveTags(new Set());
      setMessage({ text: summary });
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete ${n} ${noun} and their photos and files? This can't be undone.`)) return;
    setBusy(true);
    try {
      await deleteItems(items.map((i) => i.id));
      await onDeleted(`Deleted ${n} ${noun}.`);
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true });
      setBusy(false);
    }
  }

  const names = items.slice(0, 4).map((i) => i.name).join(", ") + (n > 4 ? ` and ${n - 4} more` : "");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">
          Change {n} selected {noun}
        </h2>
        <p className="text-sm text-muted">{names}</p>
      </div>

      <div>
        <label className="label" htmlFor="b-loc">Move to location</label>
        <select id="b-loc" className="input" value={location} onChange={(e) => setLocation(e.target.value)}>
          <option value={KEEP}>— Keep current locations —</option>
          <option value="">(unspecified)</option>
          {flattenTree(data.children, data.archived).map(({ loc, depth }) => (
            <option key={loc.id} value={loc.id}>
              {"   ".repeat(depth)}
              {loc.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="b-cat">Category</label>
        <select id="b-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value={KEEP}>— Keep current categories —</option>
          <option value="">(none)</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          <option value={NEW}>+ New category…</option>
        </select>
        {category === NEW && (
          <input className="input mt-2" placeholder="New category name" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
        )}
      </div>

      <div>
        <span className="label">Add tags</span>
        <div className="flex flex-wrap gap-1.5">
          {data.tags.map((t) => {
            const on = addTags.has(t.id);
            const onAll = tagCounts.get(t.id) === n;
            return (
              <button
                key={t.id}
                type="button"
                disabled={onAll}
                title={onAll ? "Already on every selected item" : undefined}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-40 ${on ? "border-transparent text-black" : "border-line text-muted"}`}
                style={on ? { background: t.color } : undefined}
                onClick={() => toggle(addTags, t.id, setAddTags)}
                aria-pressed={on}
              >
                {on ? "+ " : ""}
                {t.name}
              </button>
            );
          })}
          <input
            className="min-w-32 flex-1 rounded-full border border-dashed border-line bg-transparent px-2.5 py-1 text-xs outline-none focus:border-accent"
            placeholder="+ New tag"
            aria-label="New tag"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
          />
        </div>
      </div>

      <div>
        <span className="label">Remove tags</span>
        {tagsOnSelection.length === 0 ? (
          <p className="text-sm text-muted">The selected {noun} have no tags.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {tagsOnSelection.map((t) => {
              const on = removeTags.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-danger bg-danger text-white line-through" : "border-line text-muted"}`}
                  onClick={() => toggle(removeTags, t.id, setRemoveTags)}
                  aria-pressed={on}
                  aria-label={`Remove ${t.name}`}
                >
                  {t.name} <span className="opacity-70">({tagCounts.get(t.id)} of {n})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {message && <p className={`text-sm ${message.error ? "text-danger" : "text-muted"}`}>{message.text}</p>}

      <div className="flex flex-wrap gap-2 pt-1">
        <button className="btn-primary" disabled={!changed || busy} onClick={apply}>
          {busy ? "Saving…" : `Apply to ${n} ${noun}`}
        </button>
        <span className="flex-1" />
        <button className="btn-danger" disabled={busy} onClick={remove}>
          Delete {n} {noun}
        </button>
      </div>
    </div>
  );
}
