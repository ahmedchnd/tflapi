import { googleMapsUrl } from "@/lib/ui/maps";
import { MapPinIcon } from "./icons";

/** Opens a stop's location in Google Maps (new tab, or the Maps app on phones). */
export function MapsLink({ lat, lon, name, label }: { lat?: number; lon?: number; name: string; label?: string }) {
  const href = googleMapsUrl(lat, lon);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${name} in Google Maps (opens in a new tab)`}
      title="Open in Google Maps"
      className={
        label
          ? "btn-secondary"
          : "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-brand hover:border-brand"
      }
    >
      <MapPinIcon width={18} height={18} />
      {label && <span>{label}</span>}
    </a>
  );
}
