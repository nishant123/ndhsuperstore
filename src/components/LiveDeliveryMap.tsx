/// <reference types="google.maps" />
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Bike, Crosshair, Home, MapPin, Store } from 'lucide-react';
import type { DeliveryTracking } from '../types';
import { DELIVERY_STATUS_LABELS, formatRelativeTime } from '../types';
import {
  DEFAULT_SONIPAT_CENTER,
  estimateEtaMinutes,
  formatDistance,
  haversineKm,
  isValidLatLng,
} from '../utils/geo';

interface FleetMarkerItem {
  id: string;
  orderNumber: string;
  driverName: string;
  lat: number;
  lng: number;
  statusLabel: string;
  isSharing: boolean;
  updatedMs?: number;
}

interface LiveDeliveryMapProps {
  storePoint?: { lat: number; lng: number } | null;
  riderPoint?: {
    lat: number;
    lng: number;
    heading?: number;
    accuracy?: number;
    speed?: number;
    isSharing?: boolean;
    label?: string;
    subtitle?: string;
  } | null;
  destPoint?: { lat: number; lng: number; label?: string } | null;
  fleetDeliveries?: DeliveryTracking[];
  heightClass?: string;
  showMetrics?: boolean;
  caption?: string;
}

const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function RouteAndBoundsController({
  storeLat,
  storeLng,
  riderLat,
  riderLng,
  destLat,
  destLng,
  fleetKey,
  fleetPoints,
  recenterTick,
}: {
  storeLat: number | null;
  storeLng: number | null;
  riderLat: number | null;
  riderLng: number | null;
  destLat: number | null;
  destLng: number | null;
  fleetKey: string;
  fleetPoints: Array<{ lat: number; lng: number }>;
  recenterTick: number;
}) {
  const map = useMap();
  const polylineRef = useRef<google.maps.Polyline | null>(null);
  const initialFitDoneRef = useRef(false);

  // Draw dashed straight-line route indicator between rider and destination (or store -> rider)
  useEffect(() => {
    if (!map) return;

    const path: google.maps.LatLngLiteral[] = [];
    if (storeLat !== null && storeLng !== null) path.push({ lat: storeLat, lng: storeLng });
    if (riderLat !== null && riderLng !== null) path.push({ lat: riderLat, lng: riderLng });
    if (destLat !== null && destLng !== null) path.push({ lat: destLat, lng: destLng });

    if (path.length < 2) {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
      return;
    }

    if (!polylineRef.current) {
      polylineRef.current = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#9b1c1c',
        strokeOpacity: 0.75,
        strokeWeight: 3,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 1,
              scale: 2.5,
            },
            offset: '0',
            repeat: '14px',
          },
        ],
        map,
      });
    } else {
      polylineRef.current.setPath(path);
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
  }, [map, storeLat, storeLng, riderLat, riderLng, destLat, destLng]);

  // Fit bounds once on load and whenever user clicks Recenter
  useEffect(() => {
    if (!map) return;
    if (initialFitDoneRef.current && recenterTick === 0) return;

    const pts: Array<{ lat: number; lng: number }> = [];
    if (storeLat !== null && storeLng !== null) pts.push({ lat: storeLat, lng: storeLng });
    if (riderLat !== null && riderLng !== null) pts.push({ lat: riderLat, lng: riderLng });
    if (destLat !== null && destLng !== null) pts.push({ lat: destLat, lng: destLng });
    for (const fp of fleetPoints) pts.push(fp);

    if (pts.length === 0) {
      map.setCenter(DEFAULT_SONIPAT_CENTER);
      map.setZoom(13);
      initialFitDoneRef.current = true;
      return;
    }

    if (pts.length === 1) {
      map.setCenter(pts[0]);
      map.setZoom(15);
      initialFitDoneRef.current = true;
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    for (const p of pts) bounds.extend(p);
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
    initialFitDoneRef.current = true;
  }, [map, storeLat, storeLng, riderLat, riderLng, destLat, destLng, fleetKey, recenterTick]);

  return null;
}

export function LiveDeliveryMap({
  storePoint,
  riderPoint,
  destPoint,
  fleetDeliveries,
  heightClass = 'h-[360px]',
  showMetrics = true,
  caption,
}: LiveDeliveryMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [selectedMarker, setSelectedMarker] = useState<'store' | 'rider' | 'dest' | string | null>(
    null
  );
  const [recenterTick, setRecenterTick] = useState(0);

  const validStore =
    storePoint && isValidLatLng(storePoint.lat, storePoint.lng) ? storePoint : null;
  const validRider =
    riderPoint && isValidLatLng(riderPoint.lat, riderPoint.lng) ? riderPoint : null;
  const validDest = destPoint && isValidLatLng(destPoint.lat, destPoint.lng) ? destPoint : null;

  const fleetMarkers = useMemo<FleetMarkerItem[]>(() => {
    if (!fleetDeliveries) return [];
    return fleetDeliveries
      .filter((d) => isValidLatLng(d.lat, d.lng))
      .map((d) => ({
        id: d.id,
        orderNumber: d.orderNumber,
        driverName: d.driverName,
        lat: d.lat,
        lng: d.lng,
        statusLabel: DELIVERY_STATUS_LABELS[d.status] ?? d.status,
        isSharing: d.isSharing,
        updatedMs: d.updatedAt?.toMillis?.(),
      }));
  }, [fleetDeliveries]);

  const fleetKey = useMemo(
    () => fleetMarkers.map((m) => `${m.id}:${m.lat.toFixed(4)}:${m.lng.toFixed(4)}`).join('|'),
    [fleetMarkers]
  );

  const distanceInfo = useMemo(() => {
    if (!validRider) return null;
    const target = validDest ?? validStore;
    if (!target) return null;
    const km = haversineKm(validRider, target);
    const eta = validDest ? estimateEtaMinutes(km, validRider.speed ?? 0) : null;
    return { km, eta, toDest: !!validDest };
  }, [validRider, validDest, validStore]);

  const initialCenter =
    validRider ??
    validDest ??
    validStore ??
    (fleetMarkers[0]
      ? { lat: fleetMarkers[0].lat, lng: fleetMarkers[0].lng }
      : DEFAULT_SONIPAT_CENTER);

  const selectedFleet =
    selectedMarker && selectedMarker !== 'store' && selectedMarker !== 'rider' && selectedMarker !== 'dest'
      ? fleetMarkers.find((m) => m.id === selectedMarker) ?? null
      : null;

  if (!apiKey) {
    return (
      <div
        className={`${heightClass} min-h-[280px] w-full rounded-lg border border-[#e6dfd4] bg-[#efe9df] flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-8 h-8 text-[#9b1c1c] mb-2" aria-hidden="true" />
        <p className="text-sm font-semibold text-[#0b3d2e]">Google Maps key not configured</p>
        <p className="text-xs text-[#526058] mt-1 max-w-sm">
          Enable Google Maps in project settings to display the live delivery GPS map.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div
        className={`relative w-full ${heightClass} min-h-[300px] rounded-lg overflow-hidden border border-[#d6ccbc] bg-[#efe9df]`}
      >
        <APIProvider apiKey={apiKey} language="en" region="IN">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
            defaultCenter={initialCenter}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={true}
            className="w-full h-full"
          >
            <RouteAndBoundsController
              storeLat={validStore?.lat ?? null}
              storeLng={validStore?.lng ?? null}
              riderLat={validRider?.lat ?? null}
              riderLng={validRider?.lng ?? null}
              destLat={validDest?.lat ?? null}
              destLng={validDest?.lng ?? null}
              fleetKey={fleetKey}
              fleetPoints={fleetMarkers}
              recenterTick={recenterTick}
            />

            {validStore ? (
              <AdvancedMarker
                position={validStore}
                title="ndhsuperstore Sonipat Hub"
                onClick={() => setSelectedMarker('store')}
              >
                <div className="flex flex-col items-center -translate-y-1 cursor-pointer">
                  <div className="w-9 h-9 rounded-full bg-[#0b3d2e] text-white border-2 border-[#fef3c7] shadow-md flex items-center justify-center">
                    <Store className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#0b3d2e] text-[10px] font-semibold text-white shadow whitespace-nowrap">
                    Store
                  </span>
                </div>
              </AdvancedMarker>
            ) : null}

            {validDest ? (
              <AdvancedMarker
                position={validDest}
                title={validDest.label || 'Customer Drop-off'}
                onClick={() => setSelectedMarker('dest')}
              >
                <div className="flex flex-col items-center -translate-y-1 cursor-pointer">
                  <div className="w-9 h-9 rounded-full bg-[#b45309] text-white border-2 border-white shadow-md flex items-center justify-center">
                    <Home className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#b45309] text-[10px] font-semibold text-white shadow whitespace-nowrap">
                    Drop-off
                  </span>
                </div>
              </AdvancedMarker>
            ) : null}

            {validRider ? (
              <AdvancedMarker
                position={{ lat: validRider.lat, lng: validRider.lng }}
                title={validRider.label || 'Delivery Rider'}
                onClick={() => setSelectedMarker('rider')}
              >
                <div className="relative flex flex-col items-center -translate-y-1 cursor-pointer">
                  {validRider.isSharing ? (
                    <span
                      className="absolute -top-1 w-12 h-12 rounded-full bg-[#9b1c1c]/25 animate-ping"
                      aria-hidden="true"
                    />
                  ) : null}
                  <div className="relative w-10 h-10 rounded-full bg-[#9b1c1c] text-white border-2 border-white shadow-lg flex items-center justify-center">
                    <Bike className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <span className="relative mt-0.5 px-1.5 py-0.5 rounded bg-[#9b1c1c] text-[10px] font-semibold text-white shadow whitespace-nowrap">
                    {validRider.label || 'Rider'}
                  </span>
                </div>
              </AdvancedMarker>
            ) : null}

            {fleetMarkers.map((m) => (
              <AdvancedMarker
                key={m.id}
                position={{ lat: m.lat, lng: m.lng }}
                title={`${m.driverName} · ${m.orderNumber}`}
                onClick={() => setSelectedMarker(m.id)}
              >
                <div className="relative flex flex-col items-center -translate-y-1 cursor-pointer">
                  {m.isSharing ? (
                    <span
                      className="absolute -top-0.5 w-10 h-10 rounded-full bg-[#9b1c1c]/25 animate-ping"
                      aria-hidden="true"
                    />
                  ) : null}
                  <div
                    className={`relative w-9 h-9 rounded-full text-white border-2 border-white shadow-md flex items-center justify-center ${
                      m.isSharing ? 'bg-[#9b1c1c]' : 'bg-zinc-600'
                    }`}
                  >
                    <Bike className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="relative mt-0.5 px-1.5 py-0.5 rounded bg-[#14211b] text-[10px] font-medium text-white shadow whitespace-nowrap">
                    {m.driverName.split(' ')[0]}
                  </span>
                </div>
              </AdvancedMarker>
            ))}

            {selectedMarker === 'store' && validStore ? (
              <InfoWindow position={validStore} onCloseClick={() => setSelectedMarker(null)}>
                <div className="text-xs text-[#14211b] p-0.5">
                  <p className="font-semibold text-[#0b3d2e]">ndhsuperstore Hub</p>
                  <p className="text-zinc-600">Sonipat, Haryana (approx. center)</p>
                </div>
              </InfoWindow>
            ) : null}

            {selectedMarker === 'dest' && validDest ? (
              <InfoWindow position={validDest} onCloseClick={() => setSelectedMarker(null)}>
                <div className="text-xs text-[#14211b] p-0.5">
                  <p className="font-semibold text-[#b45309]">Customer Drop-off</p>
                  <p className="text-zinc-600">{validDest.label || 'Pinned delivery location'}</p>
                </div>
              </InfoWindow>
            ) : null}

            {selectedMarker === 'rider' && validRider ? (
              <InfoWindow
                position={{ lat: validRider.lat, lng: validRider.lng }}
                onCloseClick={() => setSelectedMarker(null)}
              >
                <div className="text-xs text-[#14211b] p-0.5 space-y-0.5">
                  <p className="font-semibold text-[#9b1c1c]">
                    {validRider.label || 'Delivery Rider'}
                  </p>
                  <p className="text-zinc-600">
                    {validRider.subtitle ||
                      (validRider.isSharing ? 'Live GPS broadcasting' : 'Last known location')}
                  </p>
                  {typeof validRider.accuracy === 'number' && validRider.accuracy > 0 ? (
                    <p className="text-zinc-500">Accuracy: ±{Math.round(validRider.accuracy)} m</p>
                  ) : null}
                </div>
              </InfoWindow>
            ) : null}

            {selectedFleet ? (
              <InfoWindow
                position={{ lat: selectedFleet.lat, lng: selectedFleet.lng }}
                onCloseClick={() => setSelectedMarker(null)}
              >
                <div className="text-xs text-[#14211b] p-0.5 space-y-0.5">
                  <p className="font-semibold text-[#0b3d2e]">{selectedFleet.orderNumber}</p>
                  <p>Rider: {selectedFleet.driverName}</p>
                  <p className="text-zinc-600">
                    {selectedFleet.statusLabel} ·{' '}
                    {selectedFleet.isSharing ? 'Live GPS' : 'GPS Paused'}
                  </p>
                  <p className="text-zinc-500">
                    Updated: {formatRelativeTime(selectedFleet.updatedMs)}
                  </p>
                </div>
              </InfoWindow>
            ) : null}
          </GoogleMap>
        </APIProvider>

        <button
          type="button"
          onClick={() => setRecenterTick((t) => t + 1)}
          aria-label="Recenter map"
          className="absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/95 text-[#0b3d2e] border border-[#d6ccbc] rounded-md shadow-sm hover:bg-white cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Recenter</span>
        </button>

        {showMetrics && distanceInfo ? (
          <div className="absolute top-3 left-3 z-10 bg-white/95 backdrop-blur border border-[#d6ccbc] rounded-md px-3 py-2 shadow-sm text-xs">
            <div className="flex items-center gap-3 font-mono-num">
              <span className="font-semibold text-[#0b3d2e]">
                {formatDistance(distanceInfo.km)}{' '}
                <span className="font-sans font-normal text-[#526058]">
                  {distanceInfo.toDest ? 'away' : 'from hub'}
                </span>
              </span>
              {distanceInfo.eta !== null ? (
                <>
                  <span className="text-zinc-300">|</span>
                  <span className="font-semibold text-[#9b1c1c]">
                    ~{distanceInfo.eta} min <span className="font-sans font-normal text-[#526058]">est.</span>
                  </span>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {caption ? <p className="text-[11px] text-[#526058]">{caption}</p> : null}
    </div>
  );
}
