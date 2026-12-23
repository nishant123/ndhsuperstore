import { Minus, Plus, Trash2, X, ArrowRight, MessageCircle } from 'lucide-react';
import type { BagItem } from '../types';
import { formatINR } from '../types';
import { buildBagWhatsAppUrl, STORE_CITY, STORE_PHONE_DISPLAY } from '../utils/whatsapp';
import { ProductVisual } from './ProductVisual';

interface BagDrawerProps {
  open: boolean;
  items: BagItem[];
  freeShippingThreshold: number;
  standardShippingFee: number;
  onClose: () => void;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
  onCheckout: () => void;
}

export function BagDrawer({
  open,
  items,
  freeShippingThreshold,
  standardShippingFee,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
}: BagDrawerProps) {
  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const remaining = Math.max(0, freeShippingThreshold - subtotal);
  const shippingEstimate = items.length === 0 ? 0 : subtotal >= freeShippingThreshold ? 0 : standardShippingFee;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md h-full flex flex-col border-l border-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">
            Shopping Bag ({items.reduce((s, i) => s + i.quantity, 0)})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="w-9 h-9 rounded-md flex items-center justify-center text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="text-base font-medium text-zinc-800 mb-1">Your bag is empty</p>
              <p className="text-sm text-zinc-500 mb-6">Add items from the collection to begin checkout.</p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200">
              {items.map((item) => (
                <li key={item.productId} className="py-4 flex gap-4">
                  <div className="w-20 h-20 rounded-md overflow-hidden bg-[#eeeeea] shrink-0">
                    <ProductVisual src={item.imageUrl} alt={item.name} label={item.name} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-900 truncate">{item.name}</h3>
                      <button
                        type="button"
                        onClick={() => onRemove(item.productId)}
                        aria-label={`Remove ${item.name}`}
                        className="text-zinc-400 hover:text-red-700 cursor-pointer shrink-0 p-0.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5 mb-3">{item.variantLabel}</p>
                    <div className="flex items-center justify-between gap-3">
                      <div className="inline-flex items-center border border-zinc-300 rounded-md">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => onUpdateQty(item.productId, item.quantity - 1)}
                          className="w-7 h-7 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-7 text-center font-mono-num text-xs font-medium">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={item.quantity >= Math.max(1, Math.min(item.stock, 10))}
                          onClick={() => onUpdateQty(item.productId, item.quantity + 1)}
                          className="w-7 h-7 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-zinc-900">
                        {formatINR(item.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 ? (
          <div className="border-t border-zinc-200 px-6 py-5 bg-[#fafaf9]">
            <p className="text-xs text-zinc-600 mb-3">
              {remaining > 0
                ? `Add ${formatINR(remaining)} more for free shipping and waived COD handling fee.`
                : 'Your order qualifies for free shipping and zero COD fee.'}
            </p>
            <div className="space-y-1.5 text-sm mb-4">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Shipping</span>
                <span className="font-mono-num">
                  {shippingEstimate === 0 ? 'Free' : formatINR(shippingEstimate)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-zinc-900 pt-2 border-t border-zinc-200">
                <span>Estimated Total</span>
                <span className="font-mono-num">{formatINR(subtotal + shippingEstimate)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] transition-colors cursor-pointer"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <a
              href={buildBagWhatsAppUrl({
                items,
                subtotal,
                shippingFee: shippingEstimate,
                total: subtotal + shippingEstimate,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Order on WhatsApp ({STORE_PHONE_DISPLAY})</span>
            </a>
            <p className="text-[11px] text-zinc-500 text-center mt-2.5">
              Fast delivery across {STORE_CITY} · Online Payment &amp; Cash on Delivery available.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
