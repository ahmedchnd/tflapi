"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { ClientError } from "@/lib/client/hooks";
import type { ApiMeta } from "@/lib/domain/types";
import { useNow } from "@/lib/client/hooks";
import { clock, relativeTime } from "@/lib/ui/format";
import { ExternalIcon, RefreshIcon } from "./icons";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function CardSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="card p-4" aria-hidden>
      <Skeleton className="mb-3 h-4 w-1/2" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="mb-2 h-3 w-full last:w-2/3" />
      ))}
    </div>
  );
}

export function LoadingList({ count = 3, label }: { count?: number; label: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-start gap-3 p-6">
      <h3 className="text-base font-bold">{title}</h3>
      {children && <div className="text-sm text-ink-soft">{children}</div>}
      {action}
    </div>
  );
}

const ERROR_TITLES: Partial<Record<ClientError["code"], string>> = {
  TIMEOUT: "TfL is slow to respond",
  UPSTREAM_RATE_LIMITED: "TfL request limit reached",
  RATE_LIMITED: "Too many requests",
  OFFLINE: "You're offline",
  NETWORK: "Connection problem",
  BAD_RESPONSE: "Unexpected data from TfL",
  NOT_FOUND: "Not found",
  INVALID_LOCATION: "Location not recognised",
  DEMO_UNAVAILABLE: "Not available in demo mode",
  CONFIGURATION: "Live data is unavailable",
};

export function ErrorState({
  error,
  onRetry,
  compact,
  context,
}: {
  error: ClientError;
  onRetry?: () => void;
  compact?: boolean;
  context?: string;
}) {
  return (
    <div role="alert" className={`card border-suspended/30 ${compact ? "p-3" : "p-5"}`}>
      <p className="font-semibold text-suspended">{ERROR_TITLES[error.code] ?? "Couldn't load data"}</p>
      <p className="mt-1 text-sm text-ink-soft">
        {context ? `${context} ` : ""}
        {error.message}
      </p>
      <p className="mt-1 text-xs text-muted">This is a problem fetching data, not a report of transport disruption.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {onRetry && (
          <button type="button" className="btn-secondary" onClick={onRetry}>
            <RefreshIcon width={16} height={16} /> Try again
          </button>
        )}
        <a className="btn-ghost" href="https://tfl.gov.uk/status-updates" target="_blank" rel="noreferrer">
          Official TfL updates <ExternalIcon width={14} height={14} />
        </a>
      </div>
    </div>
  );
}

/**
 * "Last updated" line with staleness and a manual refresh action.
 * Stale = server served cached data after a failed refresh, or data older than `staleAfterS`.
 */
export function Freshness({
  meta,
  refreshing,
  onRefresh,
  label = "Updated",
  staleAfterS = 300,
  error,
}: {
  meta?: ApiMeta;
  refreshing?: boolean;
  onRefresh?: () => void;
  label?: string;
  staleAfterS?: number;
  error?: ClientError | null;
}) {
  const now = useNow();
  if (!meta) return null;
  const age = (now - new Date(meta.fetchedAt).getTime()) / 1000;
  const stale = meta.stale || age > staleAfterS || Boolean(error);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" aria-live="polite">
      <span>
        {label} {clock(meta.fetchedAt)} <span className="text-muted">({relativeTime(meta.fetchedAt, now)})</span>
        {meta.source === "demo" && <strong className="ml-1 text-minor">· Demo data</strong>}
      </span>
      {stale && (
        <span className="rounded bg-minor-bg px-1.5 py-0.5 font-semibold text-minor">
          {error ? "Refresh failed — showing earlier data" : "May be out of date"}
        </span>
      )}
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 font-semibold text-brand hover:bg-brand-soft disabled:opacity-60"
        >
          <RefreshIcon width={14} height={14} className={refreshing ? "animate-spin" : ""} />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      )}
    </div>
  );
}

export function Warnings({ warnings }: { warnings?: string[] }) {
  if (!warnings?.length) return null;
  return (
    <div className="rounded-xl border border-minor/30 bg-minor-bg px-3 py-2 text-sm text-minor" role="status">
      {warnings.map((w) => (
        <p key={w}>{w}</p>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <header className="mb-5">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex text-sm font-semibold text-brand hover:underline">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-ink-soft">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
