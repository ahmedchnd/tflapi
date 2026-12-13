/**
 * Google Maps link for a stop's published coordinates (never the user's own location).
 * Uses the documented cross-platform Maps URL, which opens the app on phones.
 */
export function googleMapsUrl(lat?: number, lon?: number): string | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;
}
