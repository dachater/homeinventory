"use client";

import { useRef, useState } from "react";
import { SearchIcon } from "./icons";

// A search box that only searches when asked: the Search button, Enter, or
// the phone keyboard's Search key. Typing alone does nothing, except that
// emptying the box (or its × button) clears the search straight away.
export default function SearchBox({
  value,
  onSearch,
  placeholder,
  compact,
  className = "",
}: {
  value: string; // the search currently applied
  onSearch: (q: string) => void;
  placeholder: string;
  compact?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const input = useRef<HTMLInputElement>(null);

  // Follow the applied search when it changes from outside (e.g. cleared
  // because another location was picked).
  const [applied, setApplied] = useState(value);
  if (value !== applied) {
    setApplied(value);
    setDraft(value);
  }

  const dirty = draft.trim() !== value.trim();

  return (
    <form
      role="search"
      className={`flex gap-2 ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(draft.trim());
        input.current?.blur(); // closes the phone keyboard
      }}
    >
      <label className="relative block min-w-0 flex-1">
        <span className={`pointer-events-none absolute inset-y-0 flex items-center text-muted ${compact ? "left-2.5" : "left-3"}`}>
          <SearchIcon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
        </span>
        <input
          ref={input}
          className={`input ${compact ? "py-1.5 pl-8" : "pl-9"}`}
          type="search"
          enterKeyHint="search"
          placeholder={placeholder}
          aria-label={placeholder}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value === "" && value !== "") onSearch("");
          }}
        />
      </label>
      <button
        type="submit"
        className={`shrink-0 ${dirty ? "btn-primary" : "btn"} ${compact ? "min-h-0 py-1.5" : ""}`}
        disabled={!dirty && !draft.trim()}
      >
        Search
      </button>
    </form>
  );
}
