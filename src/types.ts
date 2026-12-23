import type { Timestamp } from 'firebase/firestore';

export type ProductCategory = 'Fresh Produce' | 'Dairy' | 'Pantry' | 'Snacks & Drinks' | 'Stationery' | 'Clothing' | 'Personal Care' | 'Daily Uses';

export interface Product {
  id: string;
  sku: string;
  brand?: string;
  name: string;
  category: ProductCategory;
  price: number;
  compareAtPrice?: number;
  stock: number;
  imageUrl: string;
  description: string;
  material: string;
  dimensions: string;
  variantLabel: string;
  active: boolean;
  featured: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BagItem {
  productId: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
  variantLabel: string;
  imageUrl: string;
  stock: number;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
  variantLabel: string;
  imageUrl: string;
}

export type PaymentMethod = 'online' | 'cod';
export type PaymentStatus = 'paid' | 'cod_pending' | 'refunded';
export type OrderStatus = 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  state: string;
  postalCode: string;
  deliveryNotes: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  codFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentChannel: string;
  paymentRef: string;
  orderStatus: OrderStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentConfig {
  mode: 'stripe' | 'sandbox';
  onlineEnabled: boolean;
  codEnabled: boolean;
  codFee: number;
  standardShippingFee: number;
  freeShippingThreshold: number;
  currency: string;
  currencySymbol: string;
  channels: Array<'UPI' | 'Card' | 'NetBanking'>;
}

export type DeliveryStatus = 'assigned' | 'picked_up' | 'on_the_way' | 'arriving' | 'delivered';

export interface DriverRecord {
  uid: string;
  name: string;
  phone: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryTracking {
  id: string;
  orderId: string;
  orderNumber: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  driverUid: string;
  driverName: string;
  driverPhone: string;
  storeLat: number;
  storeLng: number;
  lat: number;
  lng: number;
  destLat?: number;
  destLng?: number;
  accuracy: number;
  heading: number;
  speed: number;
  isSharing: boolean;
  status: DeliveryStatus;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppView = 'shop' | 'checkout' | 'orders' | 'delivery' | 'admin';

export const ADMIN_EMAIL = 'shwrchwl@gmail.com';
export const CATEGORIES: ProductCategory[] = [
  'Fresh Produce',
  'Dairy',
  'Pantry',
  'Snacks & Drinks',
  'Stationery',
  'Clothing',
  'Personal Care',
  'Daily Uses',
];
export const ORDER_STATUS_STEPS: OrderStatus[] = ['confirmed', 'processing', 'shipped', 'delivered'];
export const DELIVERY_STATUS_STEPS: DeliveryStatus[] = [
  'assigned',
  'picked_up',
  'on_the_way',
  'arriving',
  'delivered',
];
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  assigned: 'Rider Assigned',
  picked_up: 'Picked Up',
  on_the_way: 'On the Way',
  arriving: 'Arriving Soon',
  delivered: 'Delivered',
};

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatTimestamp(ts?: Timestamp): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeTime(ts?: Timestamp | number | null): string {
  if (!ts) return 'Waiting for GPS';
  const ms = typeof ts === 'number' ? ts : typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  if (!ms) return 'Waiting for GPS';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr} hr ago`;
}
