"use client";

import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ChevronDown, ChevronUp, EditIcon, PinIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { JourneyCard } from "@/components/JourneyCard";
import { EmptyState, Freshness, LoadingList, PageHeader } from "@/components/states";
import { useHydrated, useSavedJourneys } from "@/lib/client/hooks";
import { useSavedJourneyStatuses } from "@/lib/client/journeyStatus";
import { journeys, journeyTitle } from "@/lib/storage/journeys";

export default function JourneysPage() {
  const hydrated = useHydrated();
  const list = useSavedJourneys();
  const { byJourney, status } = useSavedJourneyStatuses(list);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const deleting = list.find((j) => j.id === toDelete);

  const iconBtn = "grid h-10 w-10 place-items-center rounded-lg text-ink-soft hover:bg-canvas disabled:opacity-30";

  return (
    <div>
      <PageHeader
        title="Your journeys"
        subtitle="Saved on this device. Pin favourites or reorder them to change how they appear on your dashboard."
        actions={
          <Link href="/journeys/new" className="btn-primary">
            <PlusIcon width={18} height={18} /> Add journey
          </Link>
        }
      />
      {!hydrated ? (
        <LoadingList label="Loading your journeys" />
      ) : list.length === 0 ? (
        <EmptyState
          title="No saved journeys yet"
          action={
            <Link href="/journeys/new" className="btn-primary">
              <PlusIcon width={18} height={18} /> Add a journey
            </Link>
          }
        >
          Save the trips you make regularly to see at a glance whether they&apos;re affected by disruption.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3">
            <Freshness meta={status.meta} refreshing={status.refreshing} onRefresh={status.refresh} label="Status checked" error={status.error} />
          </div>
          <ul className="space-y-3">
            {list.map((j, i) => {
              const title = journeyTitle(j);
              const prev = list[i - 1];
              const next = list[i + 1];
              return (
                <li key={j.id}>
                  <JourneyCard
                    journey={j}
                    status={byJourney[j.id]}
                    loading={status.loading}
                    controls={
                      <>
                        <button type="button" className={iconBtn} aria-label={`Move ${title} up`} disabled={!prev || prev.pinned !== j.pinned} onClick={() => journeys.move(j.id, -1)}>
                          <ChevronUp />
                        </button>
                        <button type="button" className={iconBtn} aria-label={`Move ${title} down`} disabled={!next || next.pinned !== j.pinned} onClick={() => journeys.move(j.id, 1)}>
                          <ChevronDown />
                        </button>
                        <button
                          type="button"
                          className={`${iconBtn} ${j.pinned ? "text-brand" : ""}`}
                          aria-pressed={j.pinned}
                          aria-label={j.pinned ? `Unpin ${title}` : `Pin ${title}`}
                          onClick={() => journeys.togglePin(j.id)}
                        >
                          <PinIcon />
                        </button>
                        <Link href={`/journeys/${j.id}/edit`} className={iconBtn} aria-label={`Edit ${title}`}>
                          <EditIcon />
                        </Link>
                        <button type="button" className={`${iconBtn} hover:text-suspended`} aria-label={`Delete ${title}`} onClick={() => setToDelete(j.id)}>
                          <TrashIcon />
                        </button>
                      </>
                    }
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this journey?"
        body={deleting ? `“${journeyTitle(deleting)}” will be removed from this device. This can't be undone.` : ""}
        confirmLabel="Delete"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) journeys.remove(toDelete);
          setToDelete(null);
        }}
      />
    </div>
  );
}
