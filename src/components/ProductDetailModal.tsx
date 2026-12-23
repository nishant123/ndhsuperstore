import { useEffect, useState } from 'react';
import { Minus, Plus, X, ShieldCheck, Truck, Banknote, MessageCircle } from 'lucide-react';
import { FOOD_CATEGORIES } from '../data/seedCatalog';
import type { Product } from '../types';
import { formatINR } from '../types';
import { buildSingleProductWhatsAppUrl, STORE_CITY, STORE_PHONE_DISPLAY } from '../utils/whatsapp';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToBag: (product: Product, qty: number) => void;
  onBuyNow: (product: Product, qty: number) => void;
}

export function ProductDetailModal({
  product,
  onClose,
  onAddToBag,
  onBuyNow,
}: ProductDetailModalProps) {
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const outOfStock = product.stock <= 0;
  const maxQty = Math.max(1, Math.min(product.stock, 10));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onClose}
    >
      <div
        className="relative bg-white border border-zinc-200 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 w-9 h-9 rounded-md bg-white/90 border border-zinc-200 flex items-center justify-center text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="aspect-[4/3] md:aspect-auto md:min-h-[420px] bg-[#eeeeea]">
          <ProductVisual
            src={product.imageUrl}
            alt={product.name}
            label={product.name}
            category={product.category}
          />
        </div>

        <div className="p-6 sm:p-8 flex flex-col">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-zinc-500 mb-2">
            <span>{product.category}</span>
            {FOOD_CATEGORIES.has(product.category) ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-800 font-medium">Pure Veg</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{product.sku}</span>
            <span aria-hidden="true">·</span>
            <span className={outOfStock ? 'text-red-700 font-medium' : ''}>
              {outOfStock ? 'Out of stock' : `${product.stock} available`}
            </span>
          </div>

          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight mb-2">{product.name}</h2>

          <div className="flex items-baseline gap-3 mb-4">
            <span className="font-mono-num text-xl font-semibold text-zinc-900">
              {formatINR(product.price)}
            </span>
            {product.compareAtPrice && product.compareAtPrice > product.price ? (
              <span className="font-mono-num text-sm text-zinc-400 line-through">
                {formatINR(product.compareAtPrice)}
              </span>
            ) : null}
            <span className="text-xs text-zinc-500">Inclusive of taxes</span>
          </div>

          <p className="text-sm text-zinc-600 leading-relaxed mb-6">{product.description}</p>

          <dl className="grid grid-cols-1 gap-2.5 text-sm border-y border-zinc-200 py-4 mb-6">
            {product.brand ? (
              <div className="flex justify-between gap-4">
                <dt className="text-zinc-500">Brand</dt>
                <dd className="text-zinc-900 font-semibold text-right">{product.brand}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Pack Size / Packaging</dt>
              <dd className="text-zinc-900 font-medium text-right">{product.variantLabel}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Ingredients / Source</dt>
              <dd className="text-zinc-900 text-right">{product.material}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Net Qty / Weight</dt>
              <dd className="text-zinc-900 font-mono-num text-right text-xs sm:text-sm">{product.dimensions}</dd>
            </div>
          </dl>

          <div className="flex items-center gap-4 mb-5">
            <span className="text-sm font-medium text-zinc-700">Quantity</span>
            <div className="inline-flex items-center border border-zinc-300 rounded-md">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={quantity <= 1 || outOfStock}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-10 text-center font-mono-num text-sm font-medium">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={quantity >= maxQty || outOfStock}
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mb-3">
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                onAddToBag(product, quantity);
                onClose();
              }}
              className="flex-1 px-5 py-3 text-sm font-medium text-[#0b3d2e] border border-[#0b3d2e] rounded-md hover:bg-[#faf6f1] disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              Add to Bag
            </button>
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                onBuyNow(product, quantity);
                onClose();
              }}
              className="flex-1 px-5 py-3 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              Buy Now
            </button>
          </div>

          {!outOfStock ? (
            <a
              href={buildSingleProductWhatsAppUrl(product, quantity)}
              target="_blank"
              rel="noopener noreferrer"
              className="mb-6 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Order on WhatsApp ({STORE_PHONE_DISPLAY})</span>
            </a>
          ) : null}

          <div className="mt-auto grid grid-cols-1 gap-2 text-xs text-zinc-600">
            <div className="flex items-center gap-2">
              <Truck className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>Serving {STORE_CITY} · ₹20 delivery below ₹300 · Free delivery on ₹300+</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>Online payment via UPI, Card, or NetBanking</span>
            </div>
            <div className="flex items-center gap-2">
              <Banknote className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>Cash on Delivery available with instant PIN verification</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
