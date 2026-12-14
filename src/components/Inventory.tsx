"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchCategories, fetchItems, fetchLocations, fetchTags } from "@/lib/data";
import { summariseBoxes } from "@/lib/boxes";
import { errorMessage } from "@/lib/format";
import { archivedIds, childrenByParent, descendantIds, locationPath } from "@/lib/tree";
import type { Category, Household, Item, Location, Selection, Tag } from "@/lib/types";
import BulkEdit from "./BulkEdit";
import ItemDetail from "./ItemDetail";
import ItemForm from "./ItemForm";
import ItemList from "./ItemList";
import LocationForm from "./LocationForm";
import Settings from "./Settings";
import Sidebar, { type SidebarMode } from "./Sidebar";

export type InventoryData = {
  household: Household;
  locations: Location[];
  categories: Category[];
  tags: Tag[];
  items: Item[];
  locationById: Map<string, Location>;
  children: Map<string | null, Location[]>;
  categoryById: Map<string, Category>;
  tagById: Map<string, Tag>;
  // Locations that are archived, directly or because a parent is.
  archived: Set<string>;
  // Items not in an archived location; what "All items", categories, tags and search show.
  activeItems: Item[];
};

type Pane = "sidebar" | "list" | "detail";

type ItemFormState = { id: string | null; preset?: Partial<Item> };
type LocationFormState = { location: Location | null; parentId: string | null };

export default function Inventory({
  household,
  households,
  userId,
  email,
  onSwitchHousehold,
  onHouseholdsChanged,
}: {
  household: Household;
  households: Household[];
  userId: string;
  email: string;
  onSwitchHousehold: (id: string) => void;
  onHouseholdsChanged: () => void;
}) {
  const hid = household.id;
  const [locations, setLocations] = useState<Location[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<SidebarMode>("locations");
  const [selection, setSelection] = useState<Selection>({ kind: "all" });
  const [includeSub, setIncludeSub] = useState(true);
  const [query, setQuery] = useState("");
  const [searchArchived, setSearchArchived] = useState(false);
  const [boxFilterTag, setBoxFilterTag] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("sidebar");

  const [itemForm, setItemForm] = useState<ItemFormState | null>(null);
  const [locationForm, setLocationForm] = useState<LocationFormState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const reload = useCallback(
    async (what: { locations?: boolean; categories?: boolean; tags?: boolean; items?: boolean } = {}) => {
      const all = Object.keys(what).length === 0;
      try {
        await Promise.all([
          (all || what.locations) && fetchLocations(hid).then(setLocations),
          (all || what.categories) && fetchCategories(hid).then(setCategories),
          (all || what.tags) && fetchTags(hid).then(setTags),
          (all || what.items) && fetchItems(hid).then(setItems),
        ]);
        setLoadError(null);
      } catch (e) {
        setLoadError(errorMessage(e));
      } finally {
        setLoaded(true);
      }
    },
    [hid],
  );

  useEffect(() => {
    // Loads asynchronously; state is only set once the requests return.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  // Pick up changes made on other devices when the tab regains focus.
  useEffect(() => {
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [reload]);

  const data: InventoryData = useMemo(() => {
    const locationById = new Map(locations.map((l) => [l.id, l]));
    const archived = archivedIds(locations, locationById);
    return {
      household,
      locations,
      categories,
      tags,
      items,
      locationById,
      children: childrenByParent(locations),
      categoryById: new Map(categories.map((c) => [c.id, c])),
      tagById: new Map(tags.map((t) => [t.id, t])),
      archived,
      activeItems: archived.size ? items.filter((i) => !i.location_id || !archived.has(i.location_id)) : items,
    };
  }, [household, locations, categories, tags, items]);

  const searching = query.trim().length > 0;

  // Items whose text (name, notes, location, category, tags, ...) contains every word of `q`.
  const filterByText = useCallback(
    (list: Item[], q: string) => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return list;
      const hay = (it: Item) =>
        [
          it.name,
          it.description,
          it.notes,
          it.brand,
          it.model,
          it.serial_number,
          it.barcode,
          it.purchased_from,
          locationPath(it.location_id, data.locationById),
          it.category_id ? data.categoryById.get(it.category_id)?.name : "",
          ...it.item_tags.map((t) => data.tagById.get(t.tag_id)?.name),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
      return list.filter((it) => {
        const h = hay(it);
        return words.every((w) => h.includes(w));
      });
    },
    [data],
  );

  const { listItems: viewItems, title } = useMemo(() => {
    if (searching) {
      return {
        listItems: filterByText(searchArchived ? items : data.activeItems, query),
        title: `Search: “${query.trim()}”`,
      };
    }
    switch (selection.kind) {
      case "all":
        return { listItems: data.activeItems, title: "All items" };
      case "location": {
        if (selection.id === null) {
          return { listItems: items.filter((i) => !i.location_id), title: "(unspecified)" };
        }
        const ids = includeSub ? descendantIds(selection.id, data.children) : new Set([selection.id]);
        return {
          listItems: items.filter((i) => i.location_id && ids.has(i.location_id)),
          title: data.locationById.get(selection.id)?.name ?? "Location",
        };
      }
      case "category":
        return {
          listItems: data.activeItems.filter((i) => i.category_id === selection.id),
          title: selection.id ? (data.categoryById.get(selection.id)?.name ?? "Category") : "(no category)",
        };
      case "tag":
        return {
          listItems: data.activeItems.filter((i) => i.item_tags.some((t) => t.tag_id === selection.id)),
          title: data.tagById.get(selection.id)?.name ?? "Tag",
        };
      case "boxes": {
        const summary = summariseBoxes(data.activeItems, data.tags, data.locationById, boxFilterTag);
        let list = selection.view === "missing" ? summary.missing : summary.boxes;
        if (selection.view !== "all" && selection.view !== "missing") {
          list = list.filter((i) => i.item_tags.some((t) => t.tag_id === selection.view));
        }
        if (selection.location !== undefined) list = list.filter((i) => i.location_id === selection.location);
        const base =
          selection.view === "all"
            ? "All boxes"
            : selection.view === "missing"
              ? "Boxes missing a size"
              : (data.tagById.get(selection.view)?.name ?? "Boxes");
        const where =
          selection.location === undefined
            ? ""
            : ` in ${selection.location ? (data.locationById.get(selection.location)?.name ?? "location") : "(unspecified)"}`;
        const filter = boxFilterTag ? ` · ${data.tagById.get(boxFilterTag)?.name ?? ""}` : "";
        return { listItems: list, title: base + where + filter };
      }
    }
  }, [searching, query, searchArchived, selection, includeSub, items, data, boxFilterTag, filterByText]);

  // The search box above the item list narrows whatever the list is showing.
  const [listQuery, setListQuery] = useState("");
  // Multi-select in the item list; the right-hand pane edits the picked items.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // A short confirmation at the bottom of the screen, e.g. "Updated 3 items."
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  const showNotice = useCallback((text: string) => setNotice({ text, at: Date.now() }), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const listItems = useMemo(
    () => (searching ? viewItems : filterByText(viewItems, listQuery)),
    [searching, filterByText, viewItems, listQuery],
  );

  const selectedItem = items.find((i) => i.id === selectedItemId) ?? null;
  const pickedItems = useMemo(() => listItems.filter((i) => picked.has(i.id)), [listItems, picked]);

  function select(sel: Selection) {
    setSelection(sel);
    setQuery("");
    setListQuery("");
    setSelecting(false);
    setPicked(new Set());
    setPane("list");
  }

  function openItem(id: string) {
    setSelectedItemId(id);
    setPane("detail");
  }

  function addItem() {
    const preset: Partial<Item> = { currency: household.default_currency };
    if (!searching) {
      if (selection.kind === "location") preset.location_id = selection.id;
      if (selection.kind === "category") preset.category_id = selection.id;
      if (selection.kind === "tag") preset.item_tags = [{ tag_id: selection.id }];
      if (selection.kind === "boxes") {
        const tagIds = [selection.view, boxFilterTag].filter(
          (id): id is string => !!id && id !== "all" && id !== "missing",
        );
        preset.item_tags = tagIds.map((tag_id) => ({ tag_id }));
        if (selection.location !== undefined) preset.location_id = selection.location;
      }
    }
    setItemForm({ id: null, preset });
  }

  const currentLocation =
    !searching && selection.kind === "location" && selection.id ? data.locationById.get(selection.id) : undefined;

  if (!loaded) {
    return <div className="flex h-full items-center justify-center text-muted">Loading inventory…</div>;
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      <div className={`${pane === "sidebar" ? "flex" : "hidden"} w-full shrink-0 md:flex md:w-72 lg:w-80`}>
        <Sidebar
          data={data}
          mode={mode}
          onModeChange={setMode}
          selection={searching ? null : selection}
          onSelect={select}
          query={query}
          onQuery={(q) => {
            setQuery(q);
            if (q) setPane("list");
          }}
          onAddLocation={(parentId) => setLocationForm({ location: null, parentId })}
          onEditLocation={(loc) => setLocationForm({ location: loc, parentId: loc.parent_id })}
          onSettings={() => setSettingsOpen(true)}
          boxFilterTag={boxFilterTag}
          onBoxFilterTag={setBoxFilterTag}
        />
      </div>

      <div className={`${pane === "list" ? "flex" : "hidden"} w-full shrink-0 md:flex md:w-80 lg:w-96`}>
        <ItemList
          data={data}
          title={title}
          items={listItems}
          totalCount={viewItems.length}
          listQuery={searching ? undefined : listQuery}
          onListQuery={setListQuery}
          showPaths={searching || selection.kind !== "location" || (includeSub && !!currentLocation)}
          selectedId={selectedItemId}
          onOpen={openItem}
          onAdd={addItem}
          onBack={() => setPane("sidebar")}
          location={currentLocation}
          onEditLocation={currentLocation ? () => setLocationForm({ location: currentLocation, parentId: currentLocation.parent_id }) : undefined}
          includeSub={includeSub}
          onIncludeSub={selection.kind === "location" && selection.id && !searching ? setIncludeSub : undefined}
          searchArchived={searchArchived}
          onSearchArchived={searching && data.archived.size > 0 ? setSearchArchived : undefined}
          selecting={selecting}
          onSelecting={setSelecting}
          picked={picked}
          onPicked={setPicked}
          onChanged={() => reload({ items: true, categories: true, tags: true })}
          onNotice={showNotice}
        />
      </div>

      <div className={`${pane === "detail" ? "flex" : "hidden"} min-w-0 flex-1 md:flex`}>
        {selecting ? (
          <div className="flex-1 overflow-y-auto bg-bg p-3 sm:p-4">
            {pickedItems.length > 0 ? (
              <div className="card p-4">
                <BulkEdit
                  data={data}
                  items={pickedItems}
                  onApplied={async (summary) => {
                    showNotice(summary);
                    await reload({ items: true, categories: true, tags: true });
                  }}
                  onDeleted={async (summary) => {
                    showNotice(summary);
                    setSelecting(false);
                    setPicked(new Set());
                    setSelectedItemId(null);
                    await reload({ items: true });
                  }}
                />
              </div>
            ) : (
              <p className="pt-20 text-center text-sm text-muted">Tick items in the list to change them together.</p>
            )}
          </div>
        ) : selectedItem ? (
          <ItemDetail
            key={selectedItem.id}
            data={data}
            item={selectedItem}
            onBack={() => setPane("list")}
            onEdit={() => setItemForm({ id: selectedItem.id })}
            onDuplicate={() =>
              setItemForm({ id: null, preset: { ...selectedItem, name: `${selectedItem.name} (copy)` } })
            }
            onDeleted={() => {
              setSelectedItemId(null);
              setPane("list");
              reload({ items: true });
            }}
            onShowLocation={(id) => {
              setMode("locations");
              select({ kind: "location", id });
            }}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-muted">
            {loadError ? <span className="text-danger">{loadError}</span> : "Select an item"}
          </div>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 md:bottom-6 -translate-x-1/2 rounded-full bg-text px-4 py-2 text-sm text-bg shadow-lg"
        >
          {notice.text}
        </div>
      )}

      {itemForm && (
        <ItemForm
          data={data}
          itemId={itemForm.id}
          initial={itemForm.id ? (items.find((i) => i.id === itemForm.id) ?? itemForm.preset) : itemForm.preset}
          onClose={() => setItemForm(null)}
          onSaved={async (id) => {
            setItemForm(null);
            await reload({ items: true, categories: true, tags: true });
            openItem(id);
          }}
        />
      )}
      {locationForm && (
        <LocationForm
          data={data}
          location={locationForm.location}
          parentId={locationForm.parentId}
          onClose={() => setLocationForm(null)}
          onSaved={async (id) => {
            setLocationForm(null);
            await reload({ locations: true });
            setMode("locations");
            select({ kind: "location", id });
          }}
          onDeleted={async (parentId) => {
            setLocationForm(null);
            await reload({ locations: true, items: true });
            select(parentId ? { kind: "location", id: parentId } : { kind: "all" });
            setPane("sidebar");
          }}
          onArchived={async (id) => {
            setLocationForm(null);
            await reload({ locations: true });
            setMode("locations");
            select({ kind: "location", id });
          }}
        />
      )}
      {settingsOpen && (
        <Settings
          data={data}
          households={households}
          userId={userId}
          email={email}
          onClose={() => setSettingsOpen(false)}
          onReload={reload}
          onSwitchHousehold={(id) => {
            setSettingsOpen(false);
            onSwitchHousehold(id);
          }}
          onHouseholdsChanged={onHouseholdsChanged}
        />
      )}
    </div>
  );
}
