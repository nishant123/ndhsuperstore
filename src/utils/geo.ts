export interface LatLngPoint {
  lat: number;
  lng: number;
}

// Approximate center of Sonipat, Haryana used strictly as the default map viewport
// when no live device GPS coordinates have been captured yet.
export const DEFAULT_SONIPAT_CENTER: LatLngPoint = {
  lat: 28.9931,
  lng: 77.0151,
};

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Great-circle (Haversine) distance in kilometers between two GPS points.
 * Used for lightweight client-side estimates without incurring Routes API quota.
 */
export function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  return haversineKm(a, b) * 1000;
}

/**
 * Straight-line ETA estimate in minutes for local bike delivery (~20 km/h city average).
 */
export function estimateEtaMinutes(distanceKm: number, speedMps = 0): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.08) return 1;
  const kmh = speedMps > 2 ? Math.min(45, Math.max(12, speedMps * 3.6)) : 20;
  const rawMinutes = (distanceKm / kmh) * 60 + 2;
  return Math.max(2, Math.round(rawMinutes));
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '—';
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  return `${km.toFixed(km < 10 ? 2 : 1)} km`;
}

export function formatCoords(lat: number, lng: number): string {
  if (!isValidLatLng(lat, lng)) return '—';
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/**
 * Builds an external Google Maps turn-by-turn navigation link for delivery riders.
 */
export function buildGoogleMapsDirectionsUrl(dest: LatLngPoint, origin?: LatLngPoint): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${dest.lat},${dest.lng}`,
    travelmode: 'two-wheeler',
  });
  if (origin && isValidLatLng(origin.lat, origin.lng)) {
    params.set('origin', `${origin.lat},${origin.lng}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsAddressUrl(address: string): string {
  const params = new URLSearchParams({
    api: '1',
    query: address,
  });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

export function buildLiveTrackingWhatsAppUrl(params: {
  phone?: string;
  orderNumber: string;
  driverName: string;
  lat: number;
  lng: number;
}): string {
  const digits = (params.phone || '').replace(/\D/g, '');
  const normalizedPhone =
    digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
  const mapLink = `https://www.google.com/maps/search/?api=1&query=${params.lat},${params.lng}`;
  const text = [
    `Hello from ndhsuperstore Sonipat!`,
    `Order: ${params.orderNumber}`,
    `Delivery Rider: ${params.driverName}`,
    `Live GPS Pin: ${mapLink}`,
  ].join('\n');
  const query = `text=${encodeURIComponent(text)}`;
  return normalizedPhone ? `https://wa.me/${normalizedPhone}?${query}` : `https://wa.me/?${query}`;
}
