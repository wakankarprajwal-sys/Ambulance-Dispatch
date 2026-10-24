/**
 * formatters.ts — Consistent display formatting for distance and ETA telemetry.
 *
 * Requirements:
 * - Round values for display only. Preserve full-precision distances and durations internally.
 * - Distance:
 *     - If >= 1.0 km: round to one decimal place (e.g. 18.289 km -> "18.3 km", 4.067 km -> "4.1 km").
 *     - If < 1.0 km: display in metres with sensible rounding (e.g. 0.438 km -> "440 m", 0.05 km -> "50 m").
 * - ETA / Travel Duration:
 *     - Display approximate whole minutes (e.g. 12.58 min -> "~13 min", 7.2 min -> "~7 min").
 *     - If < 1 min: "~1 min" or "Less than 1 min".
 *     - If >= 60 min: "~1 hr 10 min".
 * - Handle null, undefined, negative, NaN, Infinity safely:
 *     - "Distance unavailable", "ETA unavailable".
 */

/**
 * Formats a distance in kilometres for clean human display.
 * @param km Distance in kilometres (can be null, undefined, or number)
 * @param fallback Fallback string if value is missing/invalid (default: 'Distance unavailable')
 */
export function formatDistance(km: number | null | undefined, fallback = 'Distance unavailable'): string {
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) {
    return fallback;
  }

  // Under 1 kilometre: format as metres rounded to nearest 10m (or exact if < 10m)
  if (km < 0.9995) {
    const metres = Math.round(km * 1000);
    if (metres < 10) return `${metres} m`;
    // Round to nearest 10m for clean appearance e.g. 438m -> 440m
    const rounded10 = Math.round(metres / 10) * 10;
    return `${rounded10} m`;
  }

  // 1 km and above: round to 1 decimal place
  return `${km.toFixed(1)} km`;
}

/**
 * Formats an ETA / duration in minutes for clean human display.
 * @param minutes Duration in minutes (can be null, undefined, or number)
 * @param fallback Fallback string if value is missing/invalid (default: 'ETA unavailable')
 */
export function formatEta(minutes: number | null | undefined, fallback = 'ETA unavailable'): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    return fallback;
  }

  const roundedMin = Math.round(minutes);

  if (roundedMin < 1) {
    return 'Less than 1 min';
  }

  if (roundedMin < 60) {
    return `~${roundedMin} min`;
  }

  const hrs = Math.floor(roundedMin / 60);
  const remainingMins = roundedMin % 60;
  if (remainingMins === 0) {
    return `~${hrs} hr`;
  }
  return `~${hrs} hr ${remainingMins} min`;
}

/**
 * Compact ETA format (e.g. "~13m", "<1m", "~1h 10m")
 */
export function formatEtaCompact(minutes: number | null | undefined, fallback = '—'): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    return fallback;
  }

  const roundedMin = Math.round(minutes);

  if (roundedMin < 1) {
    return '<1 min';
  }

  if (roundedMin < 60) {
    return `~${roundedMin} min`;
  }

  const hrs = Math.floor(roundedMin / 60);
  const remainingMins = roundedMin % 60;
  return remainingMins === 0 ? `~${hrs}h` : `~${hrs}h ${remainingMins}m`;
}
