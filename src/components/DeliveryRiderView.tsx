import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bike,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Navigation,
  Phone,
  Radio,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DeliveryStatus, DeliveryTracking, DriverRecord } from '../types';
import {
  ADMIN_EMAIL,
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_STEPS,
  formatRelativeTime,
} from '../types';
import {
  buildGoogleMapsAddressUrl,
  buildGoogleMapsDirectionsUrl,
  buildLiveTrackingWhatsAppUrl,
  formatCoords,
  haversineMeters,
  isValidLatLng,
} from '../utils/geo';
import { STORE_CITY, STORE_PHONE_DISPLAY } from '../utils/whatsapp';
import { LiveDeliveryMap } from './LiveDeliveryMap';

interface DeliveryRiderViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onOpenAdmin: () => void;
}

const MIN_WRITE_INTERVAL_MS = 5000;
const MIN_MOVE_METERS = 10;

export function DeliveryRiderView({
  user,
  authReady,
  onSignIn,
  onOpenAdmin,
}: DeliveryRiderViewProps) {
  const [driverRecord, setDriverRecord] = useState<DriverRecord | null>(null);
  const [checkingRole, setCheckingRole] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryTracking[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);

  const [isSharingGps, setIsSharingGps] = useState(false);
  const [localSensorActive, setLocalSensorActive] = useState(false);
  const [liveFix, setLiveFix] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    heading: number;
    speed: number;
    timestamp: number;
  } | null>(null);
  const [gpsError, setGpsError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);
  const [riderNote, setRiderNote] = useState('');

  const watchIdRef = useRef<number | null>(null);
  const localWatchIdRef = useRef<number | null>(null);
  const lastWriteAtRef = useRef(0);
  const lastWrittenPointRef = useRef<{ lat: number; lng: number } | null>(null);
  const activeDeliveryIdRef = useRef<string | null>(null);

  const isAdmin =
    !!user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const isAuthorizedDriver = isAdmin || (driverRecord !== null && driverRecord.active);

  const selectedDelivery = deliveries.find((d) => d.id === selectedId) ?? deliveries[0] ?? null;

  useEffect(() => {
    activeDeliveryIdRef.current = selectedDelivery?.id ?? null;
  }, [selectedDelivery?.id]);

  // Check whether current user is authorized in /drivers/{uid}
  useEffect(() => {
    if (!authReady || !user) {
      setDriverRecord(null);
      return;
    }
    if (isAdmin) {
      setDriverRecord(null);
      return;
    }
    let cancelled = false;
    setCheckingRole(true);
    getDoc(doc(db, 'drivers', user.uid))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setDriverRecord(snap.data() as DriverRecord);
        } else {
          setDriverRecord(null);
        }
      })
      .catch(() => {
        if (!cancelled) setDriverRecord(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingRole(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, isAdmin]);

  // Subscribe to deliveries assigned to this rider (or all deliveries for admin)
  useEffect(() => {
    if (!authReady || !user || !isAuthorizedDriver) {
      setDeliveries([]);
      return;
    }
    setLoadingDeliveries(true);
    const q = isAdmin
      ? query(collection(db, 'deliveries'), limit(50))
      : query(collection(db, 'deliveries'), where('driverUid', '==', user.uid), limit(50));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: DeliveryTracking[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliveryTracking, 'id'>),
        }));
        list.sort((a, b) => {
          const aDone = a.status === 'delivered' ? 1 : 0;
          const bDone = b.status === 'delivered' ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
        });
        setDeliveries(list);
        setSelectedId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id ?? null));
        setLoadingDeliveries(false);
      },
      (err) => {
        setLoadingDeliveries(false);
        setGpsError('Could not load assigned deliveries.');
        handleFirestoreError(err, OperationType.LIST, 'deliveries');
      }
    );

    return () => unsub();
  }, [authReady, user?.uid, isAdmin, isAuthorizedDriver]);

  const stopGpsSharing = useCallback(
    async (deliveryId?: string | null) => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setIsSharingGps(false);
      const targetId = deliveryId ?? activeDeliveryIdRef.current;
      if (targetId && user) {
        try {
          await updateDoc(doc(db, 'deliveries', targetId), {
            isSharing: false,
            updatedAt: serverTimestamp(),
          });
          setStatusNotice('Live GPS sharing stopped.');
        } catch {
          // Ignore if already delivered or read-only
        }
      }
    },
    [user]
  );

  // Stop watchers on unmount to save battery and prevent leaks
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (localWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(localWatchIdRef.current);
        localWatchIdRef.current = null;
      }
    };
  }, []);

  function startGpsSharing() {
    if (!selectedDelivery) return;
    if (selectedDelivery.status === 'delivered') {
      setGpsError('This order is already marked Delivered.');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('GPS is not supported on this device or browser.');
      return;
    }

    setGpsError('');
    setStatusNotice('Requesting phone GPS permission...');
    setIsSharingGps(true);
    lastWriteAtRef.current = 0;
    lastWrittenPointRef.current = null;

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    const targetId = selectedDelivery.id;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isValidLatLng(lat, lng)) return;

        const accuracy = Math.min(50000, Math.max(0, Math.round(pos.coords.accuracy || 0)));
        const heading =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? Math.max(-1, Math.min(360, pos.coords.heading))
            : -1;
        const speed =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
            ? Math.max(0, Math.min(200, pos.coords.speed))
            : 0;

        setLiveFix({
          lat,
          lng,
          accuracy,
          heading,
          speed,
          timestamp: Date.now(),
        });

        const now = Date.now();
        const elapsed = now - lastWriteAtRef.current;
        const movedMeters = lastWrittenPointRef.current
          ? haversineMeters(lastWrittenPointRef.current, { lat, lng })
          : Infinity;

        if (elapsed >= MIN_WRITE_INTERVAL_MS || movedMeters >= MIN_MOVE_METERS) {
          lastWriteAtRef.current = now;
          lastWrittenPointRef.current = { lat, lng };
          void updateDoc(doc(db, 'deliveries', targetId), {
            lat,
            lng,
            accuracy,
            heading,
            speed,
            isSharing: true,
            updatedAt: serverTimestamp(),
          })
            .then(() => {
              setStatusNotice(`Live GPS synced (±${accuracy} m).`);
              setGpsError('');
            })
            .catch(() => {
              setGpsError('Could not save GPS update. Check connection and rider assignment.');
            });
        }
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Enable GPS access in browser settings.'
            : err.code === err.POSITION_UNAVAILABLE
              ? 'GPS signal unavailable. Move outdoors or turn on High Accuracy mode.'
              : 'GPS timed out. Retrying...';
        setGpsError(msg);
        if (err.code === err.PERMISSION_DENIED) {
          void stopGpsSharing(targetId);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );
  }

  function toggleLocalSensorPreview() {
    if (localSensorActive) {
      if (localWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(localWatchIdRef.current);
        localWatchIdRef.current = null;
      }
      setLocalSensorActive(false);
      setStatusNotice('Local GPS preview stopped.');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('GPS is not supported on this browser.');
      return;
    }
    setGpsError('');
    setLocalSensorActive(true);
    setStatusNotice('Reading live device GPS...');
    localWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isValidLatLng(lat, lng)) return;
        setLiveFix({
          lat,
          lng,
          accuracy: Math.max(0, Math.round(pos.coords.accuracy || 0)),
          heading:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : -1,
          speed:
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
              ? pos.coords.speed
              : 0,
          timestamp: Date.now(),
        });
        setStatusNotice('Local GPS preview active (not broadcast to orders).');
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Enable GPS access in browser settings.'
            : 'Unable to read device GPS signal.'
        );
        setLocalSensorActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
  }

  async function handleStatusUpdate(nextStatus: DeliveryStatus) {
    if (!selectedDelivery) return;
    setUpdatingStatus(true);
    setGpsError('');
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        note: riderNote.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'delivered') {
        payload.isSharing = false;
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        setIsSharingGps(false);
      }
      await updateDoc(doc(db, 'deliveries', selectedDelivery.id), payload);
      setStatusNotice(`Status updated to "${DELIVERY_STATUS_LABELS[nextStatus]}".`);
    } catch (err) {
      setGpsError('Could not update delivery status.');
      handleFirestoreError(err, OperationType.UPDATE, `deliveries/${selectedDelivery.id}`);
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleCopyUid() {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      setGpsError('Could not copy Rider ID automatically.');
    }
  }

  if (!authReady || checkingRole) {
    return (
      <section className="max-w-[1000px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-[#526058]">
        Loading Delivery GPS Portal...
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="bg-[#fffdfb] border border-[#e6dfd4] rounded-lg p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-[#0b3d2e] text-white flex items-center justify-center mx-auto mb-4">
            <Bike className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[#0b3d2e] mb-2">Delivery Boy GPS Portal</h1>
          <p className="text-sm text-[#526058] mb-6 leading-relaxed">
            Sign in with Google to view your assigned {STORE_CITY} deliveries and broadcast live GPS tracking to customers.
          </p>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-6 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </section>
    );
  }

  const effectiveRiderPoint =
    liveFix && (isSharingGps || localSensorActive)
      ? {
          lat: liveFix.lat,
          lng: liveFix.lng,
          accuracy: liveFix.accuracy,
          heading: liveFix.heading,
          speed: liveFix.speed,
          isSharing: true,
          label: selectedDelivery?.driverName || user.displayName || 'You',
          subtitle: isSharingGps ? 'Broadcasting live to customer' : 'Local device GPS preview',
        }
      : selectedDelivery
        ? {
            lat: selectedDelivery.lat,
            lng: selectedDelivery.lng,
            accuracy: selectedDelivery.accuracy,
            heading: selectedDelivery.heading,
            speed: selectedDelivery.speed,
            isSharing: selectedDelivery.isSharing,
            label: selectedDelivery.driverName,
            subtitle: selectedDelivery.isSharing
              ? 'Live GPS active'
              : `Last update: ${formatRelativeTime(selectedDelivery.updatedAt)}`,
          }
        : null;

  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#e6dfd4] pb-5">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9b1c1c] mb-1">
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ndhsuperstore Rider Dispatch · {STORE_CITY}</span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0b3d2e] tracking-tight">
            Delivery Boy GPS
          </h1>
          <p className="text-sm text-[#526058] mt-1">
            Share your live location only while delivering. You can stop broadcasting anytime.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin ? (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-3.5 py-2 text-xs font-medium text-[#0b3d2e] bg-[#fffdfb] border border-[#d6ccbc] rounded-md hover:bg-[#efe9df] cursor-pointer"
            >
              Manage Fleet in Admin
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleLocalSensorPreview}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border cursor-pointer ${
              localSensorActive
                ? 'bg-[#9b1c1c] text-white border-[#9b1c1c]'
                : 'bg-[#fffdfb] text-[#0b3d2e] border-[#d6ccbc] hover:bg-[#efe9df]'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{localSensorActive ? 'Stop GPS Preview' : 'Test My Phone GPS'}</span>
          </button>
        </div>
      </div>

      {gpsError ? (
        <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-900 text-sm rounded-md px-4 py-3">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{gpsError}</span>
        </div>
      ) : null}

      {statusNotice ? (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-md px-4 py-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      ) : null}

      {!isAuthorizedDriver ? (
        <div className="bg-[#fffdfb] border border-[#d6ccbc] rounded-lg p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#0b3d2e]">Rider Authorization Required</h2>
          <p className="text-sm text-[#526058] leading-relaxed">
            Your account (<strong>{user.email}</strong>) is signed in, but the store admin has not added you as an active delivery boy yet. Share your Rider ID below with the store manager ({STORE_PHONE_DISPLAY}) to activate your GPS console.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <code className="flex-1 px-3 py-2 text-xs font-mono-num bg-[#efe9df] border border-[#d6ccbc] rounded-md text-[#14211b] break-all">
              {user.uid}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyUid()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer whitespace-nowrap"
            >
              {copiedUid ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied ID</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Rider ID</span>
                </>
              )}
            </button>
          </div>

          {localSensorActive && effectiveRiderPoint ? (
            <div className="pt-4 border-t border-[#e6dfd4]">
              <LiveDeliveryMap
                riderPoint={effectiveRiderPoint}
                heightClass="h-[340px]"
                caption={`Live device GPS: ${formatCoords(effectiveRiderPoint.lat, effectiveRiderPoint.lng)}`}
              />
            </div>
          ) : null}
        </div>
      ) : loadingDeliveries ? (
        <div className="bg-[#fffdfb] border border-[#e6dfd4] rounded-lg p-12 text-center text-sm text-[#526058]">
          Loading assigned deliveries...
        </div>
      ) : deliveries.length === 0 ? (
        <div className="bg-[#fffdfb] border border-[#e6dfd4] rounded-lg p-6 sm:p-8 space-y-5">
          <div className="text-center max-w-md mx-auto">
            <Bike className="w-8 h-8 text-[#0b3d2e] mx-auto mb-2" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#0b3d2e]">No Active Deliveries Assigned</h2>
            <p className="text-sm text-[#526058] mt-1">
              Once an order is dispatched to you from the Admin Console → Delivery GPS tab, it will appear here with 1-tap live GPS sharing.
            </p>
          </div>
          {effectiveRiderPoint ? (
            <LiveDeliveryMap
              riderPoint={effectiveRiderPoint}
              heightClass="h-[340px]"
              caption={`Live device GPS preview: ${formatCoords(effectiveRiderPoint.lat, effectiveRiderPoint.lng)}`}
            />
          ) : (
            <div className="text-center">
              <button
                type="button"
                onClick={toggleLocalSensorPreview}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>Preview My Live Phone GPS</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Assigned order selector */}
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#526058]">
              Assigned Deliveries ({deliveries.length})
            </p>
            {deliveries.map((d) => {
              const isSelected = selectedDelivery?.id === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    if (isSharingGps && d.id !== selectedDelivery?.id) {
                      void stopGpsSharing(selectedDelivery?.id);
                    }
                    setSelectedId(d.id);
                    setRiderNote(d.note || '');
                  }}
                  className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#fffdfb] border-[#0b3d2e] ring-1 ring-[#0b3d2e]'
                      : 'bg-[#fffdfb] border-[#e6dfd4] hover:border-[#b45309]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono-num text-sm font-bold text-[#0b3d2e]">
                      {d.orderNumber}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-sm ${
                        d.status === 'delivered'
                          ? 'bg-emerald-100 text-emerald-900'
                          : d.isSharing
                            ? 'bg-red-100 text-[#9b1c1c]'
                            : 'bg-[#efe9df] text-[#3f4f47]'
                      }`}
                    >
                      {d.isSharing && d.status !== 'delivered'
                        ? 'LIVE'
                        : DELIVERY_STATUS_LABELS[d.status]}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#14211b] truncate">{d.customerName}</p>
                  <p className="text-xs text-[#526058] line-clamp-2 mt-0.5">{d.shippingAddress}</p>
                  <p className="text-[11px] text-[#526058] mt-1.5">
                    Rider: {d.driverName} · {formatRelativeTime(d.updatedAt)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right column: Active delivery GPS controls & map */}
          {selectedDelivery ? (
            <div className="lg:col-span-8 bg-[#fffdfb] border border-[#e6dfd4] rounded-lg p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e6dfd4] pb-4">
                <div>
                  <h2 className="text-xl font-bold text-[#0b3d2e] font-mono-num">
                    {selectedDelivery.orderNumber}
                  </h2>
                  <p className="text-sm text-[#14211b] font-medium mt-0.5">
                    {selectedDelivery.customerName}
                  </p>
                  <p className="text-xs text-[#526058] mt-0.5">{selectedDelivery.shippingAddress}</p>
                </div>

                {selectedDelivery.status !== 'delivered' ? (
                  isSharingGps ? (
                    <button
                      type="button"
                      onClick={() => void stopGpsSharing(selectedDelivery.id)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#9b1c1c] rounded-md hover:bg-[#7f1d1d] cursor-pointer shadow-sm"
                    >
                      <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                      <span>Stop Sharing GPS</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startGpsSharing}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer shadow-sm"
                    >
                      <Radio className="w-4 h-4" aria-hidden="true" />
                      <span>Start Sharing GPS</span>
                    </button>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-100 text-emerald-900 rounded-md">
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Delivered</span>
                  </span>
                )}
              </div>

              <LiveDeliveryMap
                storePoint={{ lat: selectedDelivery.storeLat, lng: selectedDelivery.storeLng }}
                riderPoint={effectiveRiderPoint}
                destPoint={
                  isValidLatLng(selectedDelivery.destLat, selectedDelivery.destLng)
                    ? {
                        lat: selectedDelivery.destLat as number,
                        lng: selectedDelivery.destLng as number,
                        label: selectedDelivery.shippingAddress,
                      }
                    : null
                }
                heightClass="h-[360px]"
                caption={
                  effectiveRiderPoint
                    ? `Current pin: ${formatCoords(effectiveRiderPoint.lat, effectiveRiderPoint.lng)} · Accuracy ±${Math.round(effectiveRiderPoint.accuracy ?? 0)} m · Speed ${((effectiveRiderPoint.speed ?? 0) * 3.6).toFixed(0)} km/h`
                    : 'Tap Start Sharing GPS to begin broadcasting your live coordinates.'
                }
              />

              {/* Quick rider actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                {selectedDelivery.customerPhone ? (
                  <a
                    href={`tel:${selectedDelivery.customerPhone.replace(/[^0-9+]/g, '')}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0b3d2e] bg-[#efe9df] rounded-md hover:bg-[#e4dcd0]"
                  >
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Call {selectedDelivery.customerPhone}</span>
                  </a>
                ) : null}

                <a
                  href={
                    isValidLatLng(selectedDelivery.destLat, selectedDelivery.destLng)
                      ? buildGoogleMapsDirectionsUrl(
                          {
                            lat: selectedDelivery.destLat as number,
                            lng: selectedDelivery.destLng as number,
                          },
                          effectiveRiderPoint
                            ? { lat: effectiveRiderPoint.lat, lng: effectiveRiderPoint.lng }
                            : undefined
                        )
                      : buildGoogleMapsAddressUrl(
                          `${selectedDelivery.shippingAddress}, ${STORE_CITY}`
                        )
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f]"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Navigation</span>
                </a>

                {effectiveRiderPoint ? (
                  <a
                    href={buildLiveTrackingWhatsAppUrl({
                      phone: selectedDelivery.customerPhone,
                      orderNumber: selectedDelivery.orderNumber,
                      driverName: selectedDelivery.driverName,
                      lat: effectiveRiderPoint.lat,
                      lng: effectiveRiderPoint.lng,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#15803d] rounded-md hover:bg-[#166534]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send Pin on WhatsApp</span>
                  </a>
                ) : null}
              </div>

              {/* Delivery status step controls */}
              <div className="pt-4 border-t border-[#e6dfd4] space-y-3">
                <div>
                  <label
                    htmlFor="rider-note"
                    className="block text-xs font-medium text-[#3f4f47] mb-1"
                  >
                    Quick Update Note (optional)
                  </label>
                  <input
                    id="rider-note"
                    type="text"
                    maxLength={200}
                    value={riderNote}
                    onChange={(e) => setRiderNote(e.target.value)}
                    placeholder="e.g. Leaving store now, 5 mins away from gate"
                    disabled={selectedDelivery.status === 'delivered'}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#d6ccbc] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0b3d2e] disabled:bg-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {DELIVERY_STATUS_STEPS.map((st) => {
                    const current = selectedDelivery.status === st;
                    const disabled =
                      updatingStatus ||
                      (selectedDelivery.status === 'delivered' && !isAdmin);
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={disabled}
                        onClick={() => void handleStatusUpdate(st)}
                        className={`px-2.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                          current
                            ? st === 'delivered'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-[#9b1c1c] text-white border-[#9b1c1c]'
                            : 'bg-white text-[#3f4f47] border-[#d6ccbc] hover:border-[#0b3d2e]'
                        }`}
                      >
                        {DELIVERY_STATUS_LABELS[st]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
