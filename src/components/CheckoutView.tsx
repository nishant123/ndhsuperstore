import { useState } from 'react';
import type { User } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ArrowLeft, Banknote, CheckCircle2, CreditCard, Lock, MessageCircle, ShieldCheck } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { BagItem, Order, PaymentConfig, PaymentMethod } from '../types';
import { formatINR } from '../types';
import {
  buildBagWhatsAppUrl,
  buildConfirmedOrderWhatsAppUrl,
  STORE_CITY,
  STORE_PHONE_DISPLAY,
  STORE_STATE,
} from '../utils/whatsapp';
import { ProductVisual } from './ProductVisual';

interface CheckoutViewProps {
  user: User | null;
  items: BagItem[];
  paymentConfig: PaymentConfig;
  onSignIn: () => Promise<void>;
  onBackToShop: () => void;
  onOrderPlaced: (order: Order) => void;
  onViewOrders: () => void;
}

function generateOrderNumber(): string {
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `NDH-${Date.now().toString(36).slice(-4).toUpperCase()}${suffix}`;
}

export function CheckoutView({
  user,
  items,
  paymentConfig,
  onSignIn,
  onBackToShop,
  onOrderPlaced,
  onViewOrders,
}: CheckoutViewProps) {
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState(STORE_CITY);
  const [stateName, setStateName] = useState(STORE_STATE);
  const [postalCode, setPostalCode] = useState('131001');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('online');
  const [onlineChannel, setOnlineChannel] = useState<'UPI' | 'Card' | 'NetBanking'>('UPI');
  const [upiId, setUpiId] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [bankName, setBankName] = useState('HDFC Bank');

  const [codCheckResult, setCodCheckResult] = useState<{ eligible: boolean; message: string; estimatedDelivery?: string } | null>(null);
  const [checkingCod, setCheckingCod] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = items.length === 0 ? 0 : subtotal >= paymentConfig.freeShippingThreshold ? 0 : paymentConfig.standardShippingFee;
  const codFee = paymentMethod === 'cod' && subtotal < paymentConfig.freeShippingThreshold ? paymentConfig.codFee : 0;
  const total = subtotal + shippingFee + codFee;

  async function handleCheckCod() {
    setError('');
    setCheckingCod(true);
    setCodCheckResult(null);
    try {
      const res = await fetch('/api/payments/cod-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postalCode: postalCode.trim(),
          phone: customerPhone.trim(),
          subtotal,
        }),
      });
      const data = (await res.json()) as { eligible?: boolean; message?: string; error?: string; estimatedDelivery?: string };
      if (!res.ok || !data.eligible) {
        setCodCheckResult({ eligible: false, message: data.error || 'Cash on Delivery is unavailable for these details.' });
      } else {
        setCodCheckResult({
          eligible: true,
          message: data.message || 'Cash on Delivery is available.',
          estimatedDelivery: data.estimatedDelivery,
        });
      }
    } catch {
      setCodCheckResult({ eligible: false, message: 'Could not verify COD eligibility. Please try again.' });
    } finally {
      setCheckingCod(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!user) {
      setError('Please sign in with Google to confirm and save your order.');
      return;
    }
    if (!user.emailVerified) {
      setError('Your email must be verified to place an order.');
      return;
    }
    if (items.length === 0) {
      setError('Your shopping bag is empty.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddress = shippingAddress.trim();
    const cleanCity = city.trim();
    const cleanState = stateName.trim();
    const cleanPostal = postalCode.trim();
    const cleanNotes = deliveryNotes.trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      setError('Enter your full name (2–100 characters).');
      return;
    }
    if (!/^[0-9+\-\s]{10,20}$/.test(cleanPhone)) {
      setError('Enter a valid phone number (at least 10 digits).');
      return;
    }
    if (cleanAddress.length < 5 || cleanAddress.length > 300) {
      setError('Enter a complete street address.');
      return;
    }
    if (cleanCity.length < 2 || cleanState.length < 2) {
      setError('Enter both city and state.');
      return;
    }
    if (!/^[0-9]{5,10}$/.test(cleanPostal)) {
      setError('Enter a valid 5–10 digit postal code.');
      return;
    }

    setSubmitting(true);
    try {
      const orderNumber = generateOrderNumber();
      let paymentStatus: 'paid' | 'cod_pending' = 'cod_pending';
      let paymentChannel = 'Cash on Delivery';
      let paymentRef = '';
      let verifiedShippingFee = shippingFee;
      let verifiedCodFee = codFee;
      let verifiedTotal = total;

      if (paymentMethod === 'cod') {
        const codRes = await fetch('/api/payments/cod-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            postalCode: cleanPostal,
            phone: cleanPhone,
            subtotal,
          }),
        });
        const codData = (await codRes.json()) as {
          eligible?: boolean;
          error?: string;
          shippingFee?: number;
          codFee?: number;
          total?: number;
        };
        if (!codRes.ok || !codData.eligible) {
          setError(codData.error || 'Cash on Delivery is unavailable for these order details.');
          setSubmitting(false);
          return;
        }
        verifiedShippingFee = codData.shippingFee ?? shippingFee;
        verifiedCodFee = codData.codFee ?? codFee;
        verifiedTotal = codData.total ?? subtotal + verifiedShippingFee + verifiedCodFee;
        paymentStatus = 'cod_pending';
        paymentChannel = 'Cash on Delivery';
        paymentRef = '';
      } else {
        const accountLabel =
          onlineChannel === 'UPI'
            ? upiId.trim()
            : onlineChannel === 'Card'
              ? cardLast4.trim()
              : bankName;

        const payRes = await fetch('/api/payments/verify-online', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber,
            channel: onlineChannel,
            accountLabel,
            subtotal,
          }),
        });
        const payData = (await payRes.json()) as {
          status?: string;
          error?: string;
          paymentRef?: string;
          channel?: string;
          shippingFee?: number;
          codFee?: number;
          total?: number;
        };
        if (!payRes.ok || payData.status !== 'paid' || !payData.paymentRef) {
          setError(payData.error || 'Online payment could not be completed. Please review your details.');
          setSubmitting(false);
          return;
        }
        paymentStatus = 'paid';
        paymentChannel = (payData.channel || onlineChannel).slice(0, 80);
        paymentRef = payData.paymentRef;
        verifiedShippingFee = payData.shippingFee ?? shippingFee;
        verifiedCodFee = payData.codFee ?? 0;
        verifiedTotal = payData.total ?? subtotal + verifiedShippingFee + verifiedCodFee;
      }

      const orderItems = items.slice(0, 20).map((item) => ({
        productId: item.productId.slice(0, 128),
        sku: item.sku.slice(0, 40),
        name: item.name.slice(0, 120),
        price: Math.round(item.price),
        quantity: Math.max(1, Math.min(100, Math.round(item.quantity))),
        variantLabel: item.variantLabel.slice(0, 120),
        imageUrl: item.imageUrl.slice(0, 500),
      }));

      const docPayload = {
        orderNumber,
        userId: user.uid,
        customerName: cleanName,
        customerEmail: (user.email || '').slice(0, 160),
        customerPhone: cleanPhone,
        shippingAddress: cleanAddress,
        city: cleanCity,
        state: cleanState,
        postalCode: cleanPostal,
        deliveryNotes: cleanNotes.slice(0, 300),
        items: orderItems,
        subtotal: Math.round(subtotal),
        shippingFee: Math.round(verifiedShippingFee),
        codFee: Math.round(verifiedCodFee),
        total: Math.round(verifiedTotal),
        paymentMethod,
        paymentStatus,
        paymentChannel,
        paymentRef,
        orderStatus: 'confirmed' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const ordersCol = collection(db, 'orders');
      let docRefId = '';
      try {
        const ref = await addDoc(ordersCol, docPayload);
        docRefId = ref.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'orders');
      }

      const createdOrder: Order = {
        id: docRefId,
        orderNumber,
        userId: user.uid,
        customerName: cleanName,
        customerEmail: user.email || '',
        customerPhone: cleanPhone,
        shippingAddress: cleanAddress,
        city: cleanCity,
        state: cleanState,
        postalCode: cleanPostal,
        deliveryNotes: cleanNotes,
        items: orderItems,
        subtotal: Math.round(subtotal),
        shippingFee: Math.round(verifiedShippingFee),
        codFee: Math.round(verifiedCodFee),
        total: Math.round(verifiedTotal),
        paymentMethod,
        paymentStatus,
        paymentChannel,
        paymentRef,
        orderStatus: 'confirmed',
      };

      setConfirmedOrder(createdOrder);
      onOrderPlaced(createdOrder);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to place order.';
      setError(msg.startsWith('{') ? 'Could not save order due to permissions. Please ensure you are signed in with a verified email.' : msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmedOrder) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-zinc-200 rounded-lg p-6 sm:p-8">
          <div className="flex items-start gap-3 mb-6">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-zinc-500 mb-1">Order Confirmation</p>
              <h1 className="text-2xl font-bold text-zinc-900">
                Order <span className="font-mono-num">{confirmedOrder.orderNumber}</span> Confirmed
              </h1>
              <p className="text-sm text-zinc-600 mt-1">
                {confirmedOrder.paymentMethod === 'cod'
                  ? `Please keep ${formatINR(confirmedOrder.total)} ready for Cash on Delivery when your shipment arrives.`
                  : `Payment verified via ${confirmedOrder.paymentChannel} (Ref: ${confirmedOrder.paymentRef}).`}
              </p>
            </div>
          </div>

          <div className="border-t border-zinc-200 pt-5 mb-6">
            <h2 className="text-sm font-semibold text-zinc-900 mb-3">Items</h2>
            <ul className="divide-y divide-zinc-100">
              {confirmedOrder.items.map((item) => (
                <li key={item.productId} className="py-2.5 flex justify-between gap-4 text-sm">
                  <span className="text-zinc-700">
                    {item.name} × <span className="font-mono-num">{item.quantity}</span>
                  </span>
                  <span className="font-mono-num font-medium text-zinc-900">
                    {formatINR(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 pt-3 border-t border-zinc-200 space-y-1.5 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatINR(confirmedOrder.subtotal)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Shipping</span>
                <span className="font-mono-num">
                  {confirmedOrder.shippingFee === 0 ? 'Free' : formatINR(confirmedOrder.shippingFee)}
                </span>
              </div>
              {confirmedOrder.codFee > 0 ? (
                <div className="flex justify-between text-zinc-600">
                  <span>COD Handling Fee</span>
                  <span className="font-mono-num">{formatINR(confirmedOrder.codFee)}</span>
                </div>
              ) : null}
              <div className="flex justify-between font-semibold text-zinc-900 pt-2 border-t border-zinc-200">
                <span>{confirmedOrder.paymentMethod === 'cod' ? 'Amount Due on Delivery' : 'Total Paid'}</span>
                <span className="font-mono-num">{formatINR(confirmedOrder.total)}</span>
              </div>
            </div>
          </div>

          <div className="text-sm text-zinc-600 border-t border-zinc-200 pt-5 mb-6">
            <p className="font-semibold text-zinc-900 mb-1">Shipping Address</p>
            <p>{confirmedOrder.customerName} · {confirmedOrder.customerPhone}</p>
            <p>
              {confirmedOrder.shippingAddress}, {confirmedOrder.city}, {confirmedOrder.state} — {confirmedOrder.postalCode}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <a
              href={buildConfirmedOrderWhatsAppUrl(confirmedOrder)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Send Order to WhatsApp ({STORE_PHONE_DISPLAY})</span>
            </a>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={onViewOrders}
                className="flex-1 px-5 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] transition-colors cursor-pointer"
              >
                View My Orders
              </button>
              <button
                type="button"
                onClick={onBackToShop}
                className="flex-1 px-5 py-2.5 text-sm font-medium text-[#0b3d2e] border border-[#d6ccbc] rounded-md hover:bg-[#faf6f1] transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
      <button
        type="button"
        onClick={onBackToShop}
        className="inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to collection</span>
      </button>

      <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 tracking-tight mb-8">Checkout</h1>

      {items.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center">
          <p className="text-base font-medium text-zinc-800 mb-2">Your bag is currently empty.</p>
          <p className="text-sm text-zinc-500 mb-6">Select products from the storefront before checking out.</p>
          <button
            type="button"
            onClick={onBackToShop}
            className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Browse Collection
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            {!user ? (
              <div className="bg-white border border-zinc-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-zinc-900">Sign in to place your order</h2>
                  <p className="text-sm text-zinc-600 mt-0.5">
                    Your order receipt, payment status, and tracking history are saved securely to your account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in with Google
                </button>
              </div>
            ) : (
              <div className="bg-white border border-zinc-200 rounded-lg px-5 py-3.5 text-sm text-zinc-700 flex items-center justify-between gap-4">
                <span>
                  Ordering as <strong className="text-zinc-900">{user.email}</strong>
                </span>
                <span className="text-xs text-emerald-700 font-medium">Verified</span>
              </div>
            )}

            <div className="bg-white border border-zinc-200 rounded-lg p-6">
              <h2 className="text-lg font-semibold text-zinc-900 mb-4">Delivery Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-name">
                    Full Name
                  </label>
                  <input
                    id="chk-name"
                    required
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-phone">
                    Phone Number
                  </label>
                  <input
                    id="chk-phone"
                    required
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-address">
                    Street Address &amp; Landmark
                  </label>
                  <input
                    id="chk-address"
                    required
                    type="text"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Sector 14, Model Town, Near Subhash Chowk"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-city">
                    City
                  </label>
                  <input
                    id="chk-city"
                    required
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Sonipat"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-state">
                    State
                  </label>
                  <input
                    id="chk-state"
                    required
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="Haryana"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-postal">
                    Postal / PIN Code
                  </label>
                  <input
                    id="chk-postal"
                    required
                    type="text"
                    inputMode="numeric"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="131001"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num focus:outline-none focus:ring-2 focus:ring-[#9b1c1c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="chk-notes">
                    Delivery Notes (optional)
                  </label>
                  <input
                    id="chk-notes"
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="Leave with security desk"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-lg p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-zinc-900">Payment Method</h2>
                <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{paymentConfig.mode === 'stripe' ? 'Live Stripe Gateway' : 'Test Payment Mode'}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('online');
                    setError('');
                  }}
                  className={`p-4 text-left border rounded-md transition-colors cursor-pointer ${
                    paymentMethod === 'online'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 mb-1">
                    <CreditCard className="w-4 h-4" />
                    <span>Online Payment</span>
                  </div>
                  <p className="text-xs text-zinc-600">UPI, Card, or NetBanking · Instant confirmation</p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('cod');
                    setError('');
                  }}
                  className={`p-4 text-left border rounded-md transition-colors cursor-pointer ${
                    paymentMethod === 'cod'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 mb-1">
                    <Banknote className="w-4 h-4" />
                    <span>Cash on Delivery</span>
                  </div>
                  <p className="text-xs text-zinc-600">
                    {subtotal >= paymentConfig.freeShippingThreshold
                      ? 'Pay on delivery · No extra fee'
                      : `Pay on delivery · +₹${paymentConfig.codFee} fee`}
                  </p>
                </button>
              </div>

              {paymentMethod === 'online' ? (
                <div className="space-y-4 pt-4 border-t border-zinc-200">
                  <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-md w-fit">
                    {paymentConfig.channels.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setOnlineChannel(ch)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                          onlineChannel === ch
                            ? 'bg-white text-zinc-900 shadow-xs'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>

                  {onlineChannel === 'UPI' ? (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="pay-upi">
                        UPI ID
                      </label>
                      <input
                        id="pay-upi"
                        type="text"
                        required
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="yourname@okaxis"
                        className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  ) : onlineChannel === 'Card' ? (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="pay-card">
                        Test Card — Last 4 Digits Only
                      </label>
                      <input
                        id="pay-card"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={cardLast4}
                        onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="4242"
                        className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Do not enter a real card number or CVV. Only the last 4 digits are recorded for receipt reference.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="pay-bank">
                        Select Bank
                      </label>
                      <select
                        id="pay-bank"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
                      >
                        <option value="HDFC Bank">HDFC Bank</option>
                        <option value="ICICI Bank">ICICI Bank</option>
                        <option value="State Bank of India">State Bank of India</option>
                        <option value="Axis Bank">Axis Bank</option>
                        <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
                      </select>
                    </div>
                  )}

                  {paymentConfig.mode === 'sandbox' ? (
                    <p className="text-xs text-zinc-500">
                      Running in server-verified test mode. No real money is charged; configure{' '}
                      <code className="font-mono-num">STRIPE_SECRET_KEY</code> to switch to live Stripe payments.
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-3 pt-4 border-t border-zinc-200">
                  <p className="text-sm text-zinc-600">
                    Pay <strong className="font-mono-num text-zinc-900">{formatINR(total)}</strong> in cash or UPI to the
                    courier at your doorstep. Orders of{' '}
                    <span className="font-mono-num">{formatINR(paymentConfig.freeShippingThreshold)}</span> or more qualify
                    for zero COD handling fee.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={checkingCod}
                      onClick={() => void handleCheckCod()}
                      className="px-4 py-2 text-xs font-medium text-slate-900 border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-50"
                    >
                      {checkingCod ? 'Checking...' : 'Verify PIN & Phone for COD'}
                    </button>
                    {codCheckResult ? (
                      <span
                        className={`text-xs font-medium ${
                          codCheckResult.eligible ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {codCheckResult.message}
                        {codCheckResult.estimatedDelivery ? ` (ETA: ${codCheckResult.estimatedDelivery})` : ''}
                      </span>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {error ? (
              <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-md px-4 py-3">
                {error}
              </div>
            ) : null}

            <div className="space-y-2.5">
              <a
                href={buildBagWhatsAppUrl({
                  items,
                  subtotal,
                  shippingFee,
                  codFee,
                  total,
                  customerName,
                  customerPhone,
                  address: shippingAddress,
                  city: city || STORE_CITY,
                  state: stateName || STORE_STATE,
                  postalCode,
                  notes: deliveryNotes,
                  paymentLabel: paymentMethod === 'cod' ? 'Cash on Delivery' : `Online (${onlineChannel})`,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Order on WhatsApp · {STORE_PHONE_DISPLAY} ({formatINR(total)})</span>
              </a>
              <button
                type="submit"
                disabled={submitting || !user}
                className="w-full py-3 px-6 text-sm font-semibold text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Processing...'
                  : paymentMethod === 'online'
                    ? `Or Pay ${formatINR(total)} Online`
                    : `Or Place COD Order · ${formatINR(total)}`}
              </button>
              <p className="text-xs text-zinc-500 text-center">
                No sign-in required for WhatsApp orders · Delivering across {STORE_CITY}, {STORE_STATE}.
              </p>
            </div>
          </div>

          <aside className="lg:col-span-5 bg-white border border-zinc-200 rounded-lg p-6 lg:sticky lg:top-24">
            <h2 className="text-base font-semibold text-zinc-900 mb-4">Order Summary</h2>
            <ul className="divide-y divide-zinc-100 mb-4">
              {items.map((item) => (
                <li key={item.productId} className="py-3 flex items-center gap-3">
                  <div className="w-14 h-14 rounded-md overflow-hidden bg-[#eeeeea] shrink-0">
                    <ProductVisual src={item.imageUrl} alt={item.name} label={item.name} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-zinc-900 truncate">{item.name}</p>
                    <p className="text-xs text-zinc-500">
                      Qty <span className="font-mono-num">{item.quantity}</span> · {item.variantLabel}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-medium text-zinc-900">
                    {formatINR(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="border-t border-zinc-200 pt-4 space-y-2 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Shipping</span>
                <span className="font-mono-num">{shippingFee === 0 ? 'Free' : formatINR(shippingFee)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>COD Handling Fee</span>
                <span className="font-mono-num">{codFee === 0 ? 'Free' : formatINR(codFee)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-zinc-900 pt-3 border-t border-zinc-200">
                <span>Total</span>
                <span className="font-mono-num">{formatINR(total)}</span>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-zinc-100 flex items-start gap-2 text-xs text-zinc-500">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-zinc-400" />
              <span>
                All orders are stored securely with verified payment references. Sensitive card numbers are never stored.
              </span>
            </div>
          </aside>
        </form>
      )}
    </section>
  );
}
