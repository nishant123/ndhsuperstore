import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { MapPin, MessageCircle, Navigation, Phone, Radio, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DeliveryTracking, Order } from '../types';
import {
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_STEPS,
  formatINR,
  formatRelativeTime,
  formatTimestamp,
  ORDER_STATUS_STEPS,
} from '../types';
import { isValidLatLng } from '../utils/geo';
import { buildGeneralWhatsAppUrl, STORE_PHONE_DISPLAY } from '../utils/whatsapp';
import { LiveDeliveryMap } from './LiveDeliveryMap';

interface OrdersViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onBrowseShop: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'Confirmed',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const PAYMENT_LABELS: Record<string, string> = {
  paid: 'Paid',
  cod_pending: 'Cash on Delivery Due',
  refunded: 'Refunded',
};

function OrderLiveTracker({ order }: { order: Order }) {
  const [tracking, setTracking] = useState<DeliveryTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [pinNotice, setPinNotice] = useState('');
  const [pinning, setPinning] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      doc(db, 'deliveries', order.id),
      (snap) => {
        if (snap.exists()) {
          setTracking({
            id: snap.id,
            ...(snap.data() as Omit<DeliveryTracking, 'id'>),
          });
        } else {
          setTracking(null);
        }
        setLoading(false);
      },
      () => {
        setTracking(null);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [order.id]);

  function handleShareDropPin() {
    if (!tracking || tracking.status === 'delivered') return;
    if (!('geolocation' in navigator)) {
      setPinNotice('Location is not supported on this browser.');
      return;
    }
    setPinning(true);
    setPinNotice('Fetching your doorstep pin...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const destLat = pos.coords.latitude;
        const destLng = pos.coords.longitude;
        if (!isValidLatLng(destLat, destLng)) {
          setPinNotice('Invalid GPS reading received.');
          setPinning(false);
          return;
        }
        void updateDoc(doc(db, 'deliveries', order.id), {
          destLat,
          destLng,
          updatedAt: serverTimestamp(),
        })
          .then(() => {
            setPinNotice('Drop-off pin shared with your delivery boy.');
          })
          .catch(() => {
            setPinNotice('Could not save drop-off pin.');
          })
          .finally(() => setPinning(false));
      },
      () => {
        setPinNotice('Location permission denied. Allow GPS to drop your pin.');
        setPinning(false);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  if (loading) {
    return (
      <div className="mt-4 pt-4 border-t border-zinc-200 text-xs text-zinc-500">
        Connecting to live GPS feed...
      </div>
    );
  }

  if (!tracking) {
    return (
      <div className="mt-4 pt-4 border-t border-zinc-200 bg-[#faf6f1] rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#0b3d2e]">Rider not assigned yet</p>
          <p className="text-xs text-[#526058] mt-0.5">
            Live GPS tracking will appear here as soon as ndhsuperstore dispatches your order.
          </p>
        </div>
        <a
          href={buildGeneralWhatsAppUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#15803d] rounded-md hover:bg-[#166534] w-fit whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>WhatsApp {STORE_PHONE_DISPLAY}</span>
        </a>
      </div>
    );
  }

  const deliveryStepIdx = DELIVERY_STATUS_STEPS.indexOf(tracking.status);

  return (
    <div className="mt-4 pt-4 border-t border-[#e6dfd4] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-sm ${
              tracking.status === 'delivered'
                ? 'bg-emerald-100 text-emerald-900'
                : tracking.isSharing
                  ? 'bg-red-100 text-[#9b1c1c]'
                  : 'bg-[#efe9df] text-[#3f4f47]'
            }`}
          >
            <Radio className="w-3 h-3" aria-hidden="true" />
            <span>
              {tracking.status === 'delivered'
                ? 'Delivered'
                : tracking.isSharing
                  ? 'Live GPS Active'
                  : 'GPS Paused'}
            </span>
          </span>
          <span className="text-xs text-[#526058]">
            {DELIVERY_STATUS_LABELS[tracking.status]} · Updated{' '}
            {formatRelativeTime(tracking.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tracking.driverPhone ? (
            <a
              href={`tel:${tracking.driverPhone.replace(/[^0-9+]/g, '')}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0b3d2e] bg-[#efe9df] rounded-md hover:bg-[#e4dcd0]"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Call {tracking.driverName}</span>
            </a>
          ) : (
            <span className="text-xs font-medium text-[#0b3d2e]">Rider: {tracking.driverName}</span>
          )}

          {tracking.status !== 'delivered' ? (
            <button
              type="button"
              disabled={pinning}
              onClick={handleShareDropPin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#b45309] rounded-md hover:bg-[#92400e] cursor-pointer disabled:opacity-50"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {pinning
                  ? 'Pinning...'
                  : isValidLatLng(tracking.destLat, tracking.destLng)
                    ? 'Update My Pin'
                    : 'Share Drop-off Pin'}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {pinNotice ? <p className="text-xs text-[#0b3d2e] font-medium">{pinNotice}</p> : null}

      <div className="grid grid-cols-5 gap-1.5" aria-label="Delivery progress">
        {DELIVERY_STATUS_STEPS.map((step, idx) => (
          <div key={step}>
            <div
              className={`h-1.5 rounded-full mb-1 ${
                idx <= deliveryStepIdx ? 'bg-[#9b1c1c]' : 'bg-[#e6dfd4]'
              }`}
            />
            <p
              className={`text-[10px] leading-tight ${
                idx <= deliveryStepIdx ? 'text-[#0b3d2e] font-semibold' : 'text-zinc-400'
              }`}
            >
              {DELIVERY_STATUS_LABELS[step]}
            </p>
          </div>
        ))}
      </div>

      {tracking.note ? (
        <p className="text-xs bg-[#faf6f1] border border-[#e6dfd4] rounded-md px-3 py-2 text-[#3f4f47]">
          <strong className="text-[#0b3d2e]">Rider note:</strong> {tracking.note}
        </p>
      ) : null}

      <LiveDeliveryMap
        storePoint={{ lat: tracking.storeLat, lng: tracking.storeLng }}
        riderPoint={{
          lat: tracking.lat,
          lng: tracking.lng,
          accuracy: tracking.accuracy,
          heading: tracking.heading,
          speed: tracking.speed,
          isSharing: tracking.isSharing,
          label: tracking.driverName,
          subtitle: tracking.isSharing
            ? 'Live GPS broadcasting'
            : `Last update: ${formatRelativeTime(tracking.updatedAt)}`,
        }}
        destPoint={
          isValidLatLng(tracking.destLat, tracking.destLng)
            ? {
                lat: tracking.destLat as number,
                lng: tracking.destLng as number,
                label: order.shippingAddress,
              }
            : null
        }
        heightClass="h-[340px]"
        caption="Distance and ETA are straight-line estimates from the rider's live GPS pin."
      />
    </div>
  );
}

export function OrdersView({ user, authReady, onSignIn, onBrowseShop }: OrdersViewProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);

  async function loadMyOrders(uid: string) {
    setLoading(true);
    setError('');
    try {
      const q = query(collection(db, 'orders'), where('userId', '==', uid), limit(50));
      const snap = await getDocs(q);
      const list: Order[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setOrders(list);
    } catch (err) {
      setError('Unable to load your orders right now.');
      handleFirestoreError(err, OperationType.LIST, 'orders');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setOrders([]);
      return;
    }
    void loadMyOrders(user.uid);
  }, [authReady, user?.uid]);

  async function handleCancelOrder(order: Order) {
    if (!user) return;
    setCancellingId(order.id);
    setError('');
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        orderStatus: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, orderStatus: 'cancelled' } : o))
      );
    } catch (err) {
      setError('Could not cancel order. Only newly confirmed orders can be cancelled.');
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setCancellingId(null);
    }
  }

  if (!authReady) {
    return (
      <section className="max-w-[1000px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-zinc-500">
        Loading account...
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-zinc-200 rounded-lg p-8 text-center">
          <h1 className="text-xl font-bold text-zinc-900 mb-2">Track Your Orders</h1>
          <p className="text-sm text-zinc-600 mb-6">
            Sign in with your Google account to view receipts, live rider GPS tracking, and Cash on Delivery statuses.
          </p>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1000px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0b3d2e] tracking-tight">My Orders</h1>
          <p className="text-sm text-zinc-600 mt-1">Signed in as {user.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadMyOrders(user.uid)}
          className="px-4 py-2 text-xs font-medium text-[#0b3d2e] border border-[#d6ccbc] bg-white rounded-md hover:bg-[#faf6f1] w-fit cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {error ? (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-md px-4 py-3 mb-6">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center text-sm text-zinc-500">
          Loading your orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center">
          <p className="text-base font-medium text-zinc-900 mb-2">No orders yet</p>
          <p className="text-sm text-zinc-500 mb-6">
            Once you place an order, it will appear here with live GPS tracking.
          </p>
          <button
            type="button"
            onClick={onBrowseShop}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer"
          >
            Browse Collection
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const stepIndex = ORDER_STATUS_STEPS.indexOf(order.orderStatus);
            const isCancelled = order.orderStatus === 'cancelled';
            const isTrackingOpen = trackingOrderId === order.id;

            return (
              <article key={order.id} className="bg-white border border-[#e6dfd4] rounded-lg overflow-hidden">
                <div className="px-6 py-4 bg-[#faf6f1] border-b border-[#e6dfd4] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="font-mono-num font-semibold text-[#0b3d2e]">{order.orderNumber}</span>
                    <span className="text-zinc-400" aria-hidden="true">·</span>
                    <span className="text-zinc-600">{formatTimestamp(order.createdAt)}</span>
                    <span className="text-zinc-400" aria-hidden="true">·</span>
                    <span className="font-medium text-zinc-800">
                      {STATUS_LABELS[order.orderStatus] || order.orderStatus}
                    </span>
                  </div>
                  <div className="font-mono-num text-sm font-bold text-[#0b3d2e]">{formatINR(order.total)}</div>
                </div>

                <div className="p-6">
                  {!isCancelled ? (
                    <div className="grid grid-cols-4 gap-2 mb-6" aria-label="Order progress">
                      {ORDER_STATUS_STEPS.map((step, idx) => (
                        <div key={step}>
                          <div
                            className={`h-1.5 rounded-full mb-1.5 ${
                              idx <= stepIndex ? 'bg-[#0b3d2e]' : 'bg-zinc-200'
                            }`}
                          />
                          <p
                            className={`text-[11px] ${
                              idx <= stepIndex ? 'text-[#0b3d2e] font-medium' : 'text-zinc-400'
                            }`}
                          >
                            {STATUS_LABELS[step]}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <ul className="divide-y divide-zinc-100 text-sm mb-4">
                    {order.items.map((item) => (
                      <li key={item.productId} className="py-2 flex justify-between gap-4">
                        <span className="text-zinc-700">
                          {item.name} × <span className="font-mono-num">{item.quantity}</span>
                        </span>
                        <span className="font-mono-num text-zinc-900">
                          {formatINR(item.price * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-600">
                    <div>
                      <span className="font-medium text-zinc-800">
                        {order.paymentMethod === 'cod' ? 'Cash on Delivery' : order.paymentChannel}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{PAYMENT_LABELS[order.paymentStatus] || order.paymentStatus}</span>
                      {order.paymentRef ? (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono-num">{order.paymentRef}</span>
                        </>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-4">
                      {!isCancelled ? (
                        <button
                          type="button"
                          onClick={() =>
                            setTrackingOrderId((prev) => (prev === order.id ? null : order.id))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer"
                        >
                          {isTrackingOpen ? (
                            <>
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Hide GPS Map</span>
                            </>
                          ) : (
                            <>
                              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Track Live GPS</span>
                            </>
                          )}
                        </button>
                      ) : null}

                      {order.orderStatus === 'confirmed' ? (
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => void handleCancelOrder(order)}
                          className="text-xs font-medium text-red-700 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {cancellingId === order.id ? 'Cancelling...' : 'Cancel Order'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isTrackingOpen && !isCancelled ? <OrderLiveTracker order={order} /> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
