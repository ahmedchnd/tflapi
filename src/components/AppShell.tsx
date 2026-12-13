"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { HealthData } from "@/lib/domain/api-types";
import { useApi, useHydrated, useOnline, useStore } from "@/lib/client/hooks";
import { alertState } from "@/lib/storage/prefs";
import { BellIcon, CompassIcon, GearIcon, HomeIcon, PulseIcon, RouteIcon } from "./icons";

const NAV = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/journeys", label: "Journeys", Icon: RouteIcon },
  { href: "/explore", label: "Explore", Icon: CompassIcon },
  { href: "/network", label: "Network", Icon: PulseIcon },
  { href: "/settings", label: "Settings", Icon: GearIcon },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-[11px] font-black tracking-tight text-white">
        LTC
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-extrabold tracking-tight">London Travel</span>
        <span className="block text-xs font-semibold text-muted">Companion</span>
      </span>
    </span>
  );
}

function AlertBell() {
  const state = useStore(alertState);
  const hydrated = useHydrated();
  const unread = hydrated ? state.alerts.filter((a) => !a.read).length : 0;
  return (
    <Link
      href="/alerts"
      className="relative grid h-11 w-11 place-items-center rounded-xl text-ink-soft hover:bg-canvas"
      aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
    >
      <BellIcon />
      {unread > 0 && (
        <span className="absolute right-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-suspended px-1 text-[11px] font-bold text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const online = useOnline();
  const health = useApi<HealthData>("/api/health");

  return (
    <div className="min-h-dvh md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-2">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface p-4 md:flex">
        <Link href="/" className="mb-6 px-2">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${
                  active ? "bg-brand-soft text-brand-strong" : "text-ink-soft hover:bg-canvas"
                }`}
              >
                <Icon /> {label}
              </Link>
            );
          })}
          <Link
            href="/alerts"
            aria-current={isActive(pathname, "/alerts") ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${
              isActive(pathname, "/alerts") ? "bg-brand-soft text-brand-strong" : "text-ink-soft hover:bg-canvas"
            }`}
          >
            <BellIcon /> Alerts
          </Link>
        </nav>
        <p className="mt-auto px-2 text-xs text-muted">Independent app using TfL Open Data. Not affiliated with TfL.</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-2 backdrop-blur md:hidden">
          <Link href="/">
            <Logo />
          </Link>
          <AlertBell />
        </header>

        {health.data?.demoMode && (
          <div className="bg-minor-bg px-4 py-2 text-center text-sm font-semibold text-minor" role="status">
            Demo mode: showing saved sample data from TfL, not live information.
          </div>
        )}
        {!online && (
          <div className="bg-unknown-bg px-4 py-2 text-center text-sm font-semibold text-unknown" role="status">
            You&apos;re offline. Information shown may be out of date.
          </div>
        )}

        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-8 pt-5 sm:px-6 md:pb-10 md:pt-8">
          <div className="hidden justify-end md:flex">
            <AlertBell />
          </div>
          {children}
        </main>

        {/* Mobile: leave room for the fixed bottom nav (56px + safe area) and no more. */}
        <footer className="mx-auto w-full max-w-5xl px-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] text-xs text-muted sm:px-6 md:pb-6">
          Independent app using TfL Open Data. Not affiliated with TfL. Powered by TfL Open Data; contains OS data ©
          Crown copyright and database rights.
        </footer>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                  active ? "text-brand" : "text-muted"
                }`}
              >
                <Icon />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
