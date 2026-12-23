import type { BagItem, Order, Product } from '../types';
import { formatINR } from '../types';

export const STORE_WHATSAPP_NUMBER = '919050401928';
export const STORE_PHONE_DISPLAY = '+91 9050401928';
export const STORE_CITY = 'Sonipat';
export const STORE_STATE = 'Haryana';

function toWhatsAppHref(message: string): string {
  return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

interface BagWhatsAppOptions {
  items: BagItem[];
  subtotal: number;
  shippingFee: number;
  codFee?: number;
  total: number;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  notes?: string;
  paymentLabel?: string;
}

export function buildBagWhatsAppUrl({
  items,
  subtotal,
  shippingFee,
  codFee = 0,
  total,
  customerName,
  customerPhone,
  address,
  city = STORE_CITY,
  state = STORE_STATE,
  postalCode,
  notes,
  paymentLabel,
}: BagWhatsAppOptions): string {
  const lines: string[] = [
    `Hello ndhsuperstore (${STORE_CITY})!`,
    `I would like to place an order:`,
    '',
    ...items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.variantLabel}) x ${item.quantity} = ${formatINR(item.price * item.quantity)}`
    ),
    '',
    `Subtotal: ${formatINR(subtotal)}`,
    `Delivery: ${shippingFee === 0 ? 'Free' : formatINR(shippingFee)}`,
  ];

  if (codFee > 0) {
    lines.push(`COD Fee: ${formatINR(codFee)}`);
  }
  lines.push(`Total: ${formatINR(total)}`);

  if (paymentLabel) {
    lines.push(`Payment: ${paymentLabel}`);
  }

  const cleanName = customerName?.trim();
  const cleanPhone = customerPhone?.trim();
  const cleanAddress = address?.trim();
  const cleanPin = postalCode?.trim();
  const cleanNotes = notes?.trim();

  if (cleanName || cleanPhone || cleanAddress) {
    lines.push('');
    lines.push('Delivery Details:');
    if (cleanName) lines.push(`Name: ${cleanName}`);
    if (cleanPhone) lines.push(`Phone: ${cleanPhone}`);
    if (cleanAddress) {
      lines.push(`Address: ${cleanAddress}, ${city}, ${state}${cleanPin ? ` - ${cleanPin}` : ''}`);
    } else {
      lines.push(`Location: ${city}, ${state}${cleanPin ? ` - ${cleanPin}` : ''}`);
    }
    if (cleanNotes) lines.push(`Note: ${cleanNotes}`);
  }

  return toWhatsAppHref(lines.join('\n'));
}

export function buildConfirmedOrderWhatsAppUrl(order: Order): string {
  const lines: string[] = [
    `Hello ndhsuperstore (${STORE_CITY})!`,
    `Order Confirmation: ${order.orderNumber}`,
    '',
    ...order.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.variantLabel}) x ${item.quantity} = ${formatINR(item.price * item.quantity)}`
    ),
    '',
    `Subtotal: ${formatINR(order.subtotal)}`,
    `Delivery: ${order.shippingFee === 0 ? 'Free' : formatINR(order.shippingFee)}`,
  ];

  if (order.codFee > 0) {
    lines.push(`COD Fee: ${formatINR(order.codFee)}`);
  }
  lines.push(`Total: ${formatINR(order.total)}`);
  lines.push(
    `Payment: ${
      order.paymentMethod === 'cod'
        ? 'Cash on Delivery (Pending)'
        : `${order.paymentChannel}${order.paymentRef ? ` (Ref: ${order.paymentRef})` : ''}`
    }`
  );
  lines.push('');
  lines.push('Delivery Details:');
  lines.push(`Name: ${order.customerName}`);
  lines.push(`Phone: ${order.customerPhone}`);
  lines.push(`Address: ${order.shippingAddress}, ${order.city}, ${order.state} - ${order.postalCode}`);
  if (order.deliveryNotes) {
    lines.push(`Note: ${order.deliveryNotes}`);
  }

  return toWhatsAppHref(lines.join('\n'));
}

export function buildSingleProductWhatsAppUrl(product: Product, quantity: number): string {
  const qty = Math.max(1, quantity);
  const lines = [
    `Hello ndhsuperstore (${STORE_CITY})!`,
    `I would like to order:`,
    `1. ${product.name} (${product.variantLabel}) x ${qty} = ${formatINR(product.price * qty)}`,
    `SKU: ${product.sku}`,
    '',
    `Please confirm availability for delivery in ${STORE_CITY}, ${STORE_STATE}.`,
  ];
  return toWhatsAppHref(lines.join('\n'));
}

export function buildGeneralWhatsAppUrl(): string {
  return toWhatsAppHref(`Hello ndhsuperstore (${STORE_CITY})! I would like to place an order.`);
}
