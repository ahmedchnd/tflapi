"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { JourneyForm } from "@/components/JourneyForm";
import { EmptyState, LoadingList, PageHeader } from "@/components/states";
import { useHydrated, useSavedJourneys } from "@/lib/client/hooks";

export default function EditJourneyPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const journey = useSavedJourneys().find((j) => j.id === id);

  if (!hydrated) return <LoadingList label="Loading journey" count={2} />;
  if (!journey) {
    return (
      <EmptyState title="Journey not found" action={<Link href="/journeys" className="btn-primary">Back to journeys</Link>}>
        It may have been deleted, or saved on a different device.
      </EmptyState>
    );
  }
  return (
    <div className="max-w-3xl">
      <PageHeader title="Edit journey" back={{ href: `/journeys/${journey.id}`, label: "Journey details" }} />
      <JourneyForm key={journey.id} existing={journey} />
    </div>
  );
}
