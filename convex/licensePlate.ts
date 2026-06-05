/**
 * Normalizes a license plate number by stripping all spaces and symbols,
 * converting it to a uniform uppercase string (e.g. "GP123GP").
 */
export function normalizeLicensePlate(plate: string): string {
  if (!plate) return "";
  return plate.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/**
 * Formats a normalized license plate for clean display (e.g. "GP 123 GP" or "CA 123 456").
 * It preserves readability without enforcing complex broken chunking.
 */
export function formatLicensePlateForDisplay(plate: string): string {
  const normalized = normalizeLicensePlate(plate);
  if (!normalized) return "";
  
  // Basic SA plate heuristics for display formatting
  if (normalized.length === 7) {
    // e.g. GP123GP -> GP 123 GP
    if (/[A-Z]{2}\d{3}[A-Z]{2}/.test(normalized)) {
      return `${normalized.slice(0, 2)} ${normalized.slice(2, 5)} ${normalized.slice(5)}`;
    }
  }
  if (normalized.length === 8) {
    // e.g. CAA12345 -> CAA 12345 or CA123456 -> CA 123 456
    if (/[A-Z]{3}\d{5}/.test(normalized)) {
      return `${normalized.slice(0, 3)} ${normalized.slice(3)}`;
    }
  }
  
  // Fallback: Group characters nicely
  return normalized;
}
