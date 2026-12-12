"use client";

import { JourneyForm } from "@/components/JourneyForm";
import { PageHeader } from "@/components/states";

export default function NewJourneyPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add a journey" subtitle="Search for where you start and finish. We'll show TfL's current route options." back={{ href: "/journeys", label: "Journeys" }} />
      <JourneyForm />
    </div>
  );
}
