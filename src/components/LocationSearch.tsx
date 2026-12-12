"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiGet, type ClientError } from "@/lib/client/hooks";
import { modeLabel } from "@/lib/domain/status";
import type { Location } from "@/lib/domain/types";
import { LocateIcon, SearchIcon } from "./icons";

function describe(l: Location): string {
  if (l.kind === "postcode") return "Postcode";
  if (l.kind === "coordinates") return "Place";
  const parts: string[] = [];
  if (l.modes?.length) parts.push(l.modes.map(modeLabel).join(", "));
  if (l.towards) parts.push(`towards ${l.towards}`);
  if (l.zone) parts.push(`Zone ${l.zone}`);
  return parts.join(" · ");
}

/**
 * Accessible autocomplete (ARIA 1.2 combobox pattern) backed by /api/search,
 * which uses TfL StopPoint search. Users never type stop ids.
 */
export function LocationSearch({
  label,
  value,
  onChange,
  allowCurrentLocation,
  placeholder = "Station, stop, pier or postcode",
  error,
  autoFocus,
}: {
  label: string;
  value: Location | null;
  onChange: (l: Location | null) => void;
  allowCurrentLocation?: boolean;
  placeholder?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Location[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [searchError, setSearchError] = useState<ClientError | null>(null);
  const [locating, setLocating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setStatus("idle");
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setStatus("loading");
      apiGet<Location[]>(`/api/search?q=${encodeURIComponent(q)}`, ctrl.signal)
        .then((r) => {
          setResults(r.data);
          setStatus("done");
          setActive(r.data.length ? 0 : -1);
          setSearchError(null);
        })
        .catch((e) => {
          if ((e as Error)?.name === "AbortError") return;
          setSearchError(e);
          setStatus("error");
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const choose = (l: Location) => {
    onChange(l);
    setOpen(false);
    setQuery("");
    setResults([]);
  };

  const useCurrentLocation = () => {
    if (!("geolocation" in navigator)) {
      setSearchError({ code: "CLIENT", message: "Your browser doesn't support location. Please search instead." });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = pos.coords.latitude.toFixed(5);
        const lon = pos.coords.longitude.toFixed(5);
        choose({ plannerId: `${lat},${lon}`, name: "Current location", kind: "coordinates", lat: Number(lat), lon: Number(lon) });
      },
      () => {
        setLocating(false);
        setSearchError({ code: "CLIENT", message: "Location wasn't available. You can search by name instead." });
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  if (value) {
    return (
      <div>
        <span className="label" id={`${id}-label`}>
          {label}
        </span>
        <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/40 bg-brand-soft px-3 py-2" aria-labelledby={`${id}-label`}>
          <div className="min-w-0">
            <p className="truncate font-semibold">{value.name}</p>
            <p className="truncate text-xs text-ink-soft">{describe(value)}</p>
          </div>
          <button
            type="button"
            className="btn-ghost min-h-9 shrink-0 px-2 text-xs"
            onClick={() => {
              onChange(null);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            aria-label={`Change ${label.toLowerCase()}`}
          >
            Change
          </button>
        </div>
      </div>
    );
  }

  const showList = open && query.trim().length >= 2;

  return (
    <div className="relative">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width={18} height={18} />
        <input
          ref={inputRef}
          id={id}
          className="input pl-9"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              if (showList && active >= 0 && results[active]) {
                e.preventDefault();
                choose(results[active]);
              }
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1 text-sm font-semibold text-suspended">
          {error}
        </p>
      )}

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-line bg-surface p-1 shadow-lg"
        >
          {status === "loading" && results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted" role="presentation">
              Searching…
            </li>
          )}
          {status === "done" && results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted" role="presentation">
              No stations or stops match “{query.trim()}”. Try another name or a full postcode.
            </li>
          )}
          {status === "error" && (
            <li className="px-3 py-2 text-sm text-suspended" role="presentation">
              {searchError?.message ?? "Search failed."}
            </li>
          )}
          {results.map((r, i) => (
            <li
              key={`${r.stopId ?? r.plannerId}-${i}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer rounded-lg px-3 py-2 ${i === active ? "bg-brand-soft" : "hover:bg-canvas"}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(r)}
              onMouseEnter={() => setActive(i)}
            >
              <p className="text-sm font-semibold">{r.name}</p>
              <p className="text-xs text-ink-soft">{describe(r)}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="sr-only" aria-live="polite">
        {status === "done" ? `${results.length} suggestions available` : ""}
      </div>

      {allowCurrentLocation && (
        <button type="button" onClick={useCurrentLocation} className="mt-1.5 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand hover:underline" disabled={locating}>
          <LocateIcon width={16} height={16} /> {locating ? "Finding your location…" : "Use my current location"}
        </button>
      )}
      {allowCurrentLocation && searchError?.code === "CLIENT" && (
        <p className="mt-1 text-sm text-ink-soft">{searchError.message}</p>
      )}
    </div>
  );
}
