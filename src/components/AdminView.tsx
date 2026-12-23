import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Bike, Check, Copy, Download, Edit2, ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SEED_PRODUCTS } from '../data/seedCatalog';
import { FULL_CATALOG } from '../data/catalog600';
import type {
  DeliveryTracking,
  DriverRecord,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
} from '../types';
import {
  ADMIN_EMAIL,
  CATEGORIES,
  DELIVERY_STATUS_LABELS,
  formatINR,
  formatRelativeTime,
  formatTimestamp,
} from '../types';
import { DEFAULT_SONIPAT_CENTER, formatCoords, isValidLatLng } from '../utils/geo';
import { LiveDeliveryMap } from './LiveDeliveryMap';

interface AdminViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCatalogChanged: () => Promise<void>;
  onOpenDelivery: () => void;
}

const EMPTY_PRODUCT_FORM = {
  sku: 'NDH-GRC-01',
  name: '',
  category: 'Pantry' as ProductCategory,
  price: '199',
  compareAtPrice: '',
  stock: '40',
  imageUrl: '',
  description: '',
  material: '',
  dimensions: '',
  variantLabel: '',
  active: true,
  featured: false,
};

export function AdminView({
  user,
  authReady,
  onSignIn,
  onSignOut,
  onCatalogChanged,
  onOpenDelivery,
}: AdminViewProps) {
  const [tab, setTab] = useState<'orders' | 'products' | 'delivery'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryTracking[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [newOrderNotice, setNewOrderNotice] = useState('');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const [storeHub, setStoreHub] = useState(DEFAULT_SONIPAT_CENTER);
  const [driverForm, setDriverForm] = useState({ uid: '', name: '', phone: '' });
  const [dispatchOrderId, setDispatchOrderId] = useState('');
  const [dispatchDriverUid, setDispatchDriverUid] = useState('');
  const [savingDriver, setSavingDriver] = useState(false);
  const [dispatching, setDispatching] = useState(false);

  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'online' | 'cod'>('all');

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);

  const initialOrdersLoadedRef = useRef(false);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());

  const isAdmin = !!user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const loading = tab === 'orders' ? loadingOrders : tab === 'products' ? loadingProducts : false;

  const loadProducts = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingProducts(true);
    try {
      const productsSnap = await getDocs(query(collection(db, 'products'), limit(100)));
      const loadedProducts: Product[] = productsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      loadedProducts.sort((a, b) => a.name.localeCompare(b.name));
      setProducts(loadedProducts);
    } catch (err) {
      setError('Unable to load products.');
      handleFirestoreError(err, OperationType.LIST, 'products');
    } finally {
      setLoadingProducts(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!authReady || !isAdmin) {
      initialOrdersLoadedRef.current = false;
      seenOrderIdsRef.current.clear();
      return;
    }

    setLoadingOrders(true);
    setError('');
    const ordersQuery = query(collection(db, 'orders'), limit(100));
    const unsubscribe = onSnapshot(
      ordersQuery,
      (ordersSnap) => {
        const loadedOrders: Order[] = ordersSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        loadedOrders.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

        if (!initialOrdersLoadedRef.current) {
          seenOrderIdsRef.current = new Set(loadedOrders.map((o) => o.id));
          initialOrdersLoadedRef.current = true;
        } else {
          const incoming = loadedOrders.filter((o) => !seenOrderIdsRef.current.has(o.id));
          if (incoming.length > 0) {
            incoming.forEach((o) => seenOrderIdsRef.current.add(o.id));
            setNewOrderNotice(
              incoming.length === 1
                ? `New order received: ${incoming[0].orderNumber} (${formatINR(incoming[0].total)})`
                : `${incoming.length} new orders received.`
            );
          }
        }

        setOrders(loadedOrders);
        setLoadingOrders(false);
      },
      (err) => {
        setLoadingOrders(false);
        setError('Unable to sync live orders.');
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    return () => unsubscribe();
  }, [authReady, isAdmin]);

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadProducts();
    }
  }, [authReady, isAdmin, loadProducts]);

  // Subscribe to authorized drivers & live deliveries when Delivery GPS tab is active
  useEffect(() => {
    if (!authReady || !isAdmin || tab !== 'delivery') return;

    const unsubDrivers = onSnapshot(
      query(collection(db, 'drivers'), limit(50)),
      (snap) => {
        const list: DriverRecord[] = snap.docs.map((d) => d.data() as DriverRecord);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setDrivers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'drivers');
      }
    );

    const unsubDeliveries = onSnapshot(
      query(collection(db, 'deliveries'), limit(50)),
      (snap) => {
        const list: DeliveryTracking[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliveryTracking, 'id'>),
        }));
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setDeliveries(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'deliveries');
      }
    );

    return () => {
      unsubDrivers();
      unsubDeliveries();
    };
  }, [authReady, isAdmin, tab]);

  async function handleAddDriver(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setError('');
    const uid = driverForm.uid.trim();
    const name = driverForm.name.trim().slice(0, 80);
    const phone = driverForm.phone.trim().slice(0, 20);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      setError('Enter a valid Firebase Rider UID (letters, numbers, hyphen, underscore).');
      return;
    }
    if (name.length < 2) {
      setError('Enter the delivery boy name.');
      return;
    }
    setSavingDriver(true);
    try {
      const existingDriver = drivers.find((d) => d.uid === uid);
      if (existingDriver) {
        await updateDoc(doc(db, 'drivers', uid), {
          name,
          phone,
          active: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'drivers', uid), {
          uid,
          name,
          phone,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setDriverForm({ uid: '', name: '', phone: '' });
      setMessage(`Authorized delivery boy: ${name}`);
    } catch (err) {
      setError('Could not save delivery boy record.');
      handleFirestoreError(err, OperationType.WRITE, `drivers/${uid}`);
    } finally {
      setSavingDriver(false);
    }
  }

  async function handleToggleDriver(driver: DriverRecord) {
    setError('');
    try {
      await updateDoc(doc(db, 'drivers', driver.uid), {
        active: !driver.active,
        updatedAt: serverTimestamp(),
      });
      setMessage(`${driver.name} marked ${!driver.active ? 'active' : 'paused'}.`);
    } catch (err) {
      setError('Could not update driver status.');
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driver.uid}`);
    }
  }

  async function handleDeleteDriver(uid: string) {
    setError('');
    try {
      await deleteDoc(doc(db, 'drivers', uid));
      setMessage('Delivery boy removed.');
    } catch (err) {
      setError('Could not remove delivery boy.');
      handleFirestoreError(err, OperationType.DELETE, `drivers/${uid}`);
    }
  }

  function handleSetStoreHubFromGps() {
    if (!('geolocation' in navigator)) {
      setError('GPS is unavailable on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (isValidLatLng(pos.coords.latitude, pos.coords.longitude)) {
          setStoreHub({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setMessage('Store hub pin updated from your live GPS.');
        }
      },
      () => setError('Could not read your GPS position.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleDispatchDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setMessage('');
    setError('');
    const order = orders.find((o) => o.id === dispatchOrderId);
    if (!order) {
      setError('Select an order to dispatch.');
      return;
    }
    const chosenDriverUid = dispatchDriverUid || user.uid;
    const matchedDriver = drivers.find((d) => d.uid === chosenDriverUid);
    const driverName = matchedDriver
      ? matchedDriver.name
      : chosenDriverUid === user.uid
        ? user.displayName || 'Store Admin'
        : 'Delivery Rider';
    const driverPhone = matchedDriver ? matchedDriver.phone : '';

    setDispatching(true);
    try {
      const existingDelivery = deliveries.find((d) => d.id === order.id);
      if (existingDelivery) {
        await updateDoc(doc(db, 'deliveries', order.id), {
          driverUid: chosenDriverUid,
          driverName: driverName.slice(0, 80),
          driverPhone: driverPhone.slice(0, 20),
          storeLat: storeHub.lat,
          storeLng: storeHub.lng,
          lat: storeHub.lat,
          lng: storeHub.lng,
          accuracy: 0,
          heading: -1,
          speed: 0,
          isSharing: false,
          status: 'assigned',
          note: '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'deliveries', order.id), {
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerUid: order.userId,
          customerName: order.customerName.slice(0, 100),
          customerPhone: order.customerPhone.slice(0, 20),
          shippingAddress: `${order.shippingAddress}, ${order.city}`.slice(0, 300),
          driverUid: chosenDriverUid,
          driverName: driverName.slice(0, 80),
          driverPhone: driverPhone.slice(0, 20),
          storeLat: storeHub.lat,
          storeLng: storeHub.lng,
          lat: storeHub.lat,
          lng: storeHub.lng,
          accuracy: 0,
          heading: -1,
          speed: 0,
          isSharing: false,
          status: 'assigned',
          note: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (order.orderStatus === 'confirmed' || order.orderStatus === 'processing') {
        await updateDoc(doc(db, 'orders', order.id), {
          orderStatus: 'shipped',
          paymentStatus: order.paymentStatus,
          updatedAt: serverTimestamp(),
        });
      }
      setMessage(`Dispatched ${order.orderNumber} to ${driverName}. Open Delivery GPS to broadcast.`);
      setDispatchOrderId('');
    } catch (err) {
      setError('Could not dispatch delivery GPS session.');
      handleFirestoreError(err, OperationType.WRITE, `deliveries/${order.id}`);
    } finally {
      setDispatching(false);
    }
  }

  async function handleCopyOrderSlip(order: Order) {
    const itemsBlock = order.items
      .map(
        (item) =>
          `- ${item.quantity} x ${item.name}${item.variantLabel ? ` (${item.variantLabel})` : ''} — ${formatINR(item.price * item.quantity)}`
      )
      .join('\n');
    const slipLines = [
      `ndhsuperstore Order Slip`,
      `Order: ${order.orderNumber}`,
      `Date: ${formatTimestamp(order.createdAt)}`,
      `Customer: ${order.customerName}`,
      `Phone: ${order.customerPhone}`,
      `Address: ${order.shippingAddress}, ${order.city}, ${order.state} - ${order.postalCode}`,
      order.deliveryNotes ? `Notes: ${order.deliveryNotes}` : '',
      ``,
      `Items:`,
      itemsBlock,
      ``,
      `Subtotal: ${formatINR(order.subtotal)}`,
      `Delivery Fee: ${order.shippingFee === 0 ? 'Free' : formatINR(order.shippingFee)}`,
      order.codFee > 0 ? `COD Fee: ${formatINR(order.codFee)}` : '',
      `Total: ${formatINR(order.total)}`,
      `Payment: ${order.paymentMethod === 'cod' ? 'Cash on Delivery (COD)' : `Online (${order.paymentChannel})`} — ${order.paymentStatus}`,
      order.paymentRef ? `Ref: ${order.paymentRef}` : '',
    ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

    try {
      await navigator.clipboard.writeText(slipLines.join('\n'));
      setCopiedOrderId(order.id);
      setMessage(`Order slip copied for ${order.orderNumber}.`);
      window.setTimeout(() => {
        setCopiedOrderId((prev) => (prev === order.id ? null : prev));
      }, 2000);
    } catch {
      setError('Could not access clipboard. Please allow clipboard permission.');
    }
  }

  function handleExportOrdersCsv(rows: Order[]) {
    const safeCsvCell = (value: string | number) => {
      let str = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = [
      'Order Number',
      'Date',
      'Customer Name',
      'Phone',
      'Email',
      'Address',
      'City',
      'State',
      'PIN',
      'Items',
      'Subtotal (INR)',
      'Delivery Fee (INR)',
      'COD Fee (INR)',
      'Total (INR)',
      'Payment Method',
      'Payment Channel',
      'Payment Status',
      'Payment Ref',
      'Order Status',
      'Notes',
    ];

    const csvLines = [
      headers.map(safeCsvCell).join(','),
      ...rows.map((o) =>
        [
          o.orderNumber,
          formatTimestamp(o.createdAt),
          o.customerName,
          o.customerPhone,
          o.customerEmail,
          o.shippingAddress,
          o.city,
          o.state,
          o.postalCode,
          o.items.map((it) => `${it.quantity}x ${it.name}`).join('; '),
          o.subtotal,
          o.shippingFee,
          o.codFee,
          o.total,
          o.paymentMethod,
          o.paymentChannel,
          o.paymentStatus,
          o.paymentRef,
          o.orderStatus,
          o.deliveryNotes,
        ]
          .map(safeCsvCell)
          .join(',')
      ),
    ];

    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ndhsuperstore-orders.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setMessage(`Exported ${rows.length} order${rows.length === 1 ? '' : 's'} to CSV.`);
  }

  function handleExportCatalogCsv() {
    const safeCsvCell = (value: string | number | boolean | undefined) => {
      let str = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = ['SKU', 'Brand', 'Name', 'Category', 'Pack Size / Packaging', 'Price (INR)', 'Compare At (INR)', 'Stock', 'Active'];
    const csvLines = [
      headers.map(safeCsvCell).join(','),
      ...FULL_CATALOG.map((p) =>
        [p.sku, p.brand ?? '', p.name, p.category, p.variantLabel, p.price, p.compareAtPrice ?? '', p.stock, p.active]
          .map(safeCsvCell)
          .join(',')
      ),
    ];

    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ndhsuperstore-catalog-1000.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setMessage(`Exported ${FULL_CATALOG.length} single items to CSV.`);
  }

  async function handleSeedCatalog() {
    setSeeding(true);
    setMessage('');
    setError('');
    try {
      for (const item of SEED_PRODUCTS) {
        await addDoc(collection(db, 'products'), {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'config', 'storefront'), {
        seeded: true,
        updatedAt: serverTimestamp(),
      });
      setMessage(`Starter catalog added to Firestore (${SEED_PRODUCTS.length} single items).`);
      await loadProducts();
      await onCatalogChanged();
    } catch (err) {
      setError('Could not seed starter catalog.');
      handleFirestoreError(err, OperationType.WRITE, 'products');
    } finally {
      setSeeding(false);
    }
  }

  async function handleUpdateOrder(orderId: string, orderStatus: OrderStatus, paymentStatus: PaymentStatus) {
    setMessage('');
    setError('');
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        orderStatus,
        paymentStatus,
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, orderStatus, paymentStatus } : o))
      );
      setMessage('Order updated.');
    } catch (err) {
      setError('Failed to update order status.');
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setError('');

    const price = Number(productForm.price);
    const stock = Number(productForm.stock);
    const compareAtRaw = productForm.compareAtPrice.trim();
    const compareAtPrice = compareAtRaw ? Number(compareAtRaw) : undefined;

    if (!/^[A-Z0-9-]+$/.test(productForm.sku.trim().toUpperCase())) {
      setError('SKU must contain only uppercase letters, numbers, and hyphens.');
      return;
    }
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
      setError('Price and stock must be valid non-negative numbers.');
      return;
    }

    const payload: Record<string, unknown> = {
      sku: productForm.sku.trim().toUpperCase().slice(0, 40),
      name: productForm.name.trim().slice(0, 120),
      category: productForm.category,
      price: Math.round(price),
      stock: Math.round(stock),
      imageUrl: productForm.imageUrl.trim().slice(0, 500),
      description: productForm.description.trim().slice(0, 1200),
      material: productForm.material.trim().slice(0, 160),
      dimensions: productForm.dimensions.trim().slice(0, 160),
      variantLabel: productForm.variantLabel.trim().slice(0, 120),
      active: productForm.active,
      featured: productForm.featured,
      updatedAt: serverTimestamp(),
    };
    if (compareAtPrice !== undefined && Number.isFinite(compareAtPrice) && compareAtPrice > 0) {
      payload.compareAtPrice = Math.round(compareAtPrice);
    }

    try {
      if (editingProductId) {
        await updateDoc(doc(db, 'products', editingProductId), payload);
        setMessage('Product updated.');
      } else {
        await addDoc(collection(db, 'products'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        setMessage('Product created.');
      }
      setShowProductForm(false);
      setEditingProductId(null);
      setProductForm(EMPTY_PRODUCT_FORM);
      await loadProducts();
      await onCatalogChanged();
    } catch (err) {
      setError('Could not save product. Check required fields and URL format.');
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  }

  async function handleDeleteProduct(productId: string) {
    setMessage('');
    setError('');
    try {
      await deleteDoc(doc(db, 'products', productId));
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setMessage('Product deleted.');
      await onCatalogChanged();
    } catch (err) {
      setError('Could not delete product.');
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  }

  function startEditProduct(p: Product) {
    setEditingProductId(p.id);
    setProductForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      price: String(p.price),
      compareAtPrice: p.compareAtPrice ? String(p.compareAtPrice) : '',
      stock: String(p.stock),
      imageUrl: p.imageUrl,
      description: p.description,
      material: p.material,
      dimensions: p.dimensions,
      variantLabel: p.variantLabel,
      active: p.active,
      featured: p.featured,
    });
    setShowProductForm(true);
  }

  if (!authReady) {
    return (
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-zinc-500">
        Checking permissions...
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-zinc-200 rounded-lg p-8 text-center">
          <h1 className="text-xl font-bold text-zinc-900 mb-2">Store Admin Console</h1>
          <p className="text-sm text-zinc-600 mb-6">
            Sign in with the store administrator Google account to manage live orders, copy rider slips, verify Cash on Delivery collections, and update stock.
          </p>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-zinc-200 rounded-lg p-8 text-center">
          <h1 className="text-xl font-bold text-zinc-900 mb-2">Admin Access Restricted</h1>
          <p className="text-sm text-zinc-600 mb-6">
            Signed in as <strong>{user.email}</strong>. This account does not have administrator permissions for ndhsuperstore.
          </p>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-5 py-2.5 text-sm font-medium text-slate-900 border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </section>
    );
  }

  const totalRevenue = orders
    .filter((o) => o.orderStatus !== 'cancelled' && o.paymentStatus === 'paid')
    .reduce((sum, o) => sum + o.total, 0);
  const codPendingTotal = orders
    .filter((o) => o.orderStatus !== 'cancelled' && o.paymentStatus === 'cod_pending')
    .reduce((sum, o) => sum + o.total, 0);
  const onlineOrderCount = orders.filter((o) => o.paymentMethod === 'online').length;
  const lowStockCount = products.filter((p) => p.stock <= 6).length;

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'all' && o.orderStatus !== orderStatusFilter) return false;
    if (paymentFilter !== 'all' && o.paymentMethod !== paymentFilter) return false;
    return true;
  });

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 tracking-tight">Admin Console</h1>
          <p className="text-sm text-zinc-600 mt-1">{user.email}</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <a
            href="/legacy-assets"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 border border-zinc-300 rounded-md hover:bg-zinc-50 whitespace-nowrap"
          >
            <span>Imported Clip-One Assets</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-3.5 py-2 text-xs font-medium text-zinc-700 border border-zinc-300 rounded-md hover:bg-zinc-50 whitespace-nowrap cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-zinc-200 rounded-md p-4">
          <p className="text-xs text-zinc-500 mb-1">Collected Revenue</p>
          <p className="font-mono-num text-xl font-bold text-zinc-900">{formatINR(totalRevenue)}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-md p-4">
          <p className="text-xs text-zinc-500 mb-1">COD Pending Collection</p>
          <p className="font-mono-num text-xl font-bold text-zinc-900">{formatINR(codPendingTotal)}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-md p-4">
          <p className="text-xs text-zinc-500 mb-1">Orders (Online / Total)</p>
          <p className="font-mono-num text-xl font-bold text-zinc-900">
            {onlineOrderCount} / {orders.length}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-md p-4">
          <p className="text-xs text-zinc-500 mb-1">Low Stock SKUs</p>
          <p className="font-mono-num text-xl font-bold text-zinc-900">{lowStockCount}</p>
        </div>
      </div>

      {newOrderNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-4 bg-emerald-900 text-white text-sm rounded-md px-4 py-3 mb-5"
        >
          <span>{newOrderNotice}</span>
          <button
            type="button"
            onClick={() => {
              setTab('orders');
              setNewOrderNotice('');
            }}
            className="text-xs font-medium underline underline-offset-4 whitespace-nowrap cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {message ? (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-md px-4 py-3 mb-5">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-md px-4 py-3 mb-5">
          {error}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
        <div className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-md overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-4 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'orders' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`px-4 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'products' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Products ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('delivery')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'delivery' ? 'bg-white text-[#0b3d2e] shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Bike className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Delivery GPS</span>
          </button>
        </div>

        {tab === 'delivery' ? (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleSetStoreHubFromGps}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0b3d2e] border border-[#d6ccbc] rounded-md bg-white hover:bg-[#faf6f1] whitespace-nowrap cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Set Hub from My GPS</span>
            </button>
            <button
              type="button"
              onClick={onOpenDelivery}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] whitespace-nowrap cursor-pointer"
            >
              <Bike className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Rider GPS Screen</span>
            </button>
          </div>
        ) : tab === 'products' ? (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportCatalogCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 border border-zinc-300 rounded-md bg-white hover:bg-zinc-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export {FULL_CATALOG.length} CSV</span>
            </button>
            {products.length === 0 ? (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedCatalog()}
                className="px-4 py-2 text-xs font-medium text-slate-900 border border-zinc-300 rounded-md hover:bg-zinc-50 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {seeding ? 'Seeding...' : 'Load Starter Catalog'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setEditingProductId(null);
                setProductForm(EMPTY_PRODUCT_FORM);
                setShowProductForm((s) => !s);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter by payment method"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | 'online' | 'cod')}
              className="px-3 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
            >
              <option value="all">All Payments</option>
              <option value="online">Online Only</option>
              <option value="cod">COD Only</option>
            </select>
            <select
              aria-label="Filter by order status"
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="px-3 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              type="button"
              disabled={filteredOrders.length === 0}
              onClick={() => handleExportOrdersCsv(filteredOrders)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 border border-zinc-300 rounded-md bg-white hover:bg-zinc-50 disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center text-sm text-zinc-500">
          Loading records...
        </div>
      ) : tab === 'orders' ? (
        <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#fafaf9] border-b border-zinc-200 text-xs text-zinc-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Order Status</th>
                  <th className="px-4 py-3 font-medium">Payment Status</th>
                  <th className="px-4 py-3 font-medium text-right">Slip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                      No matching orders.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono-num font-medium text-zinc-900">{order.orderNumber}</div>
                        <div className="text-xs text-zinc-500">{formatTimestamp(order.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-900">{order.customerName}</div>
                        <div className="text-xs text-zinc-500">
                          {order.city} · {order.customerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-zinc-800">{order.paymentMethod === 'cod' ? 'COD' : order.paymentChannel}</div>
                        {order.paymentRef ? (
                          <div className="font-mono-num text-[11px] text-zinc-500">{order.paymentRef}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono-num font-semibold text-zinc-900 whitespace-nowrap">
                        {formatINR(order.total)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`Order status for ${order.orderNumber}`}
                          value={order.orderStatus}
                          onChange={(e) =>
                            void handleUpdateOrder(order.id, e.target.value as OrderStatus, order.paymentStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="processing">Processing</option>
                          <option value="shipped">Shipped</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`Payment status for ${order.orderNumber}`}
                          value={order.paymentStatus}
                          onChange={(e) =>
                            void handleUpdateOrder(order.id, order.orderStatus, e.target.value as PaymentStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                        >
                          <option value="cod_pending">COD Pending</option>
                          <option value="paid">Paid / Collected</option>
                          <option value="refunded">Refunded</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleCopyOrderSlip(order)}
                          aria-label={`Copy order slip for ${order.orderNumber}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-900 border border-zinc-300 rounded-md bg-white hover:bg-zinc-50 whitespace-nowrap cursor-pointer"
                        >
                          {copiedOrderId === order.id ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy Slip</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'delivery' ? (
        <div className="space-y-6">
          {/* Live Fleet Google Map */}
          <div className="bg-white border border-zinc-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#0b3d2e]">Live Delivery Fleet Map</h2>
                <p className="text-xs text-zinc-500">
                  Hub: {formatCoords(storeHub.lat, storeHub.lng)} (Sonipat approx. center until updated from GPS)
                </p>
              </div>
              <span className="text-xs font-mono-num text-zinc-600">
                {deliveries.filter((d) => d.isSharing && d.status !== 'delivered').length} live /{' '}
                {deliveries.length} tracked
              </span>
            </div>
            <LiveDeliveryMap
              storePoint={storeHub}
              fleetDeliveries={deliveries.filter((d) => d.status !== 'delivered')}
              heightClass="h-[380px]"
              showMetrics={false}
              caption="Tap any rider pin to inspect order number, status, and last GPS sync time."
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dispatch order to rider */}
            <form
              onSubmit={handleDispatchDelivery}
              className="bg-white border border-zinc-200 rounded-lg p-5 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#0b3d2e]">Dispatch Rider to Order</h2>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Select Order</label>
                <select
                  required
                  value={dispatchOrderId}
                  onChange={(e) => setDispatchOrderId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white"
                >
                  <option value="">Choose an active order...</option>
                  {orders
                    .filter((o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'delivered')
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} — {o.customerName} ({formatINR(o.total)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Assign Delivery Boy</label>
                <select
                  value={dispatchDriverUid}
                  onChange={(e) => setDispatchDriverUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white"
                >
                  <option value={user.uid}>Myself ({user.email}) — Test Rider GPS</option>
                  {drivers
                    .filter((d) => d.active)
                    .map((d) => (
                      <option key={d.uid} value={d.uid}>
                        {d.name} {d.phone ? `(${d.phone})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={dispatching}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] cursor-pointer disabled:opacity-50"
              >
                {dispatching ? 'Dispatching...' : 'Dispatch & Enable Live GPS'}
              </button>
            </form>

            {/* Authorize delivery boy */}
            <form
              onSubmit={handleAddDriver}
              className="bg-white border border-zinc-200 rounded-lg p-5 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#0b3d2e]">Authorize Delivery Boy</h2>
              <p className="text-xs text-zinc-500">
                Ask the delivery boy to open the <strong>Delivery GPS</strong> tab, sign in with Google, and send you their Rider ID.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Rider Firebase UID</label>
                  <input
                    required
                    value={driverForm.uid}
                    onChange={(e) => setDriverForm({ ...driverForm, uid: e.target.value })}
                    placeholder="Paste Rider ID from Delivery GPS screen"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Rider Name</label>
                  <input
                    required
                    value={driverForm.name}
                    onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
                    placeholder="e.g. Rahul Kumar"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Phone (optional)</label>
                  <input
                    value={driverForm.phone}
                    onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
                    placeholder="9050401928"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingDriver}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#9b1c1c] rounded-md hover:bg-[#7f1d1d] cursor-pointer disabled:opacity-50"
              >
                {savingDriver ? 'Saving...' : 'Add Authorized Rider'}
              </button>
            </form>
          </div>

          {/* Authorized Riders List */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#fafaf9] border-b border-zinc-200 text-xs font-semibold text-zinc-700">
              Authorized Delivery Boys ({drivers.length})
            </div>
            {drivers.length === 0 ? (
              <p className="p-6 text-sm text-zinc-500 text-center">
                No external riders added yet. You can still dispatch orders to yourself to test live GPS tracking immediately.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100">
                {drivers.map((d) => (
                  <div key={d.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-zinc-900">
                        {d.name}{' '}
                        <span className="text-xs font-normal text-zinc-500">
                          {d.phone ? `· ${d.phone}` : ''}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono-num text-zinc-500">{d.uid}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleDriver(d)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-sm border cursor-pointer ${
                          d.active
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                            : 'bg-zinc-100 text-zinc-600 border-zinc-300'
                        }`}
                      >
                        {d.active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove rider ${d.name}`}
                        onClick={() => void handleDeleteDriver(d.uid)}
                        className="p-1.5 text-zinc-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Tracked Deliveries Table */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#fafaf9] border-b border-zinc-200 text-xs font-semibold text-zinc-700">
              Tracked Deliveries ({deliveries.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-zinc-200 text-xs text-zinc-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Order</th>
                    <th className="px-4 py-2.5 font-medium">Rider</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">GPS Signal</th>
                    <th className="px-4 py-2.5 font-medium">Last Sync</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {deliveries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                        No dispatched deliveries yet.
                      </td>
                    </tr>
                  ) : (
                    deliveries.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-2.5 font-mono-num font-medium text-[#0b3d2e]">
                          {d.orderNumber}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-800">{d.driverName}</td>
                        <td className="px-4 py-2.5 text-zinc-700">
                          {DELIVERY_STATUS_LABELS[d.status]}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded-sm ${
                              d.isSharing && d.status !== 'delivered'
                                ? 'bg-red-100 text-[#9b1c1c]'
                                : 'bg-zinc-100 text-zinc-600'
                            }`}
                          >
                            {d.isSharing && d.status !== 'delivered' ? 'Live' : 'Offline'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-zinc-500">
                          {formatRelativeTime(d.updatedAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {showProductForm ? (
            <form
              onSubmit={handleSaveProduct}
              className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-zinc-900">
                {editingProductId ? 'Edit Product' : 'New Product'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">SKU</label>
                  <input
                    required
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Name</label>
                  <input
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Category</label>
                  <select
                    value={productForm.category}
                    onChange={(e) =>
                      setProductForm({ ...productForm, category: e.target.value as ProductCategory })
                    }
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Price (INR)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Compare-at Price</label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.compareAtPrice}
                    onChange={(e) => setProductForm({ ...productForm, compareAtPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Stock</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={productForm.stock}
                    onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Pack Size</label>
                  <input
                    required
                    value={productForm.variantLabel}
                    onChange={(e) => setProductForm({ ...productForm, variantLabel: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Ingredients / Source</label>
                  <input
                    required
                    value={productForm.material}
                    onChange={(e) => setProductForm({ ...productForm, material: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Net Qty / Weight</label>
                  <input
                    required
                    value={productForm.dimensions}
                    onChange={(e) => setProductForm({ ...productForm, dimensions: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Image URL (optional)</label>
                  <input
                    value={productForm.imageUrl}
                    onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })}
                    placeholder="https://... or /assets/..."
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Description</label>
                  <textarea
                    required
                    rows={2}
                    value={productForm.description}
                    onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
                  />
                </div>
              </div>
              <div className="flex items-center gap-6 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.active}
                    onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })}
                  />
                  <span>Active on storefront</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) => setProductForm({ ...productForm, featured: e.target.checked })}
                  />
                  <span>Featured</span>
                </label>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  Save Product
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProductForm(false);
                    setEditingProductId(null);
                  }}
                  className="px-5 py-2 text-sm font-medium text-zinc-700 border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#fafaf9] border-b border-zinc-200 text-xs text-zinc-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">SKU</th>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Price</th>
                    <th className="px-4 py-3 font-medium">Stock</th>
                    <th className="px-4 py-3 font-medium">State</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {products.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                        The live storefront already serves all {FULL_CATALOG.length} single pure veg items. Add a product here with a matching SKU (e.g. <span className="font-mono-num">NDH-PRD-001</span>) to override its price, stock, or image, or add brand-new items.
                      </td>
                    </tr>
                  ) : (
                    products.map((p) => (
                      <tr key={p.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3 font-mono-num text-xs text-zinc-600 whitespace-nowrap">{p.sku}</td>
                        <td className="px-4 py-3 font-medium text-zinc-900">{p.name}</td>
                        <td className="px-4 py-3 text-zinc-600 whitespace-nowrap">{p.category}</td>
                        <td className="px-4 py-3 font-mono-num text-zinc-900 whitespace-nowrap">
                          {formatINR(p.price)}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-zinc-800 whitespace-nowrap">{p.stock}</td>
                        <td className="px-4 py-3 text-xs text-zinc-600 whitespace-nowrap">
                          {p.active ? 'Active' : 'Hidden'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Edit ${p.name}`}
                            onClick={() => startEditProduct(p)}
                            className="p-1.5 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => void handleDeleteProduct(p.id)}
                            className="p-1.5 text-zinc-600 hover:text-red-700 cursor-pointer ml-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
