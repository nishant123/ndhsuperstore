import { memo } from 'react';
import { Plus } from 'lucide-react';
import { FOOD_CATEGORIES } from '../data/seedCatalog';
import type { Product } from '../types';
import { formatINR } from '../types';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  priority?: boolean;
}

export const ProductCard = memo(function ProductCard({
  product,
  onSelect,
  onQuickAdd,
  priority = false,
}: ProductCardProps) {
  const outOfStock = product.stock <= 0;
  const stockText = outOfStock ? 'Out of stock' : product.stock <= 6 ? `Low (${product.stock})` : 'In stock';
  const hasDiscount = !!product.compareAtPrice && product.compareAtPrice > product.price;
  const discountPct = hasDiscount
    ? Math.round(((product.compareAtPrice! - product.price) / product.compareAtPrice!) * 100)
    : 0;

  return (
    <article
      className={`group bg-[#fffdfb] border border-[#e6dfd4] rounded-md overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-[#b45309]/60 hover:shadow-sm ${
        priority ? '' : 'card-defer'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-white border-b border-[#efe9df] overflow-hidden block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#9b1c1c]"
      >
        <ProductVisual
          src={product.imageUrl}
          alt={product.name}
          label={product.name}
          category={product.category}
          priority={priority}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </button>

      <div className="p-4 flex flex-col flex-1">
        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-[#5c6861] mb-1">
          {product.brand ? (
            <span className="font-semibold uppercase tracking-wide text-[#0b3d2e]">{product.brand}</span>
          ) : (
            <span>{product.category}</span>
          )}
          {FOOD_CATEGORIES.has(product.category) ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#0b3d2e] font-medium">Pure Veg</span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span className={outOfStock ? 'text-[#9b1c1c] font-medium' : product.stock <= 6 ? 'text-[#b45309]' : ''}>
            {stockText}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="text-left text-[15px] font-semibold text-[#14211b] hover:text-[#9b1c1c] transition-colors cursor-pointer mb-1 leading-snug line-clamp-2"
        >
          {product.name}
        </button>

        <p className="text-xs text-[#647069] mb-4">{product.variantLabel}</p>

        <div className="mt-auto pt-3 border-t border-[#efe9df] flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-num text-[15px] font-bold text-[#14211b]">
                {formatINR(product.price)}
              </span>
              {hasDiscount ? (
                <span className="font-mono-num text-xs text-zinc-400 line-through">
                  {formatINR(product.compareAtPrice!)}
                </span>
              ) : null}
            </div>
            {discountPct > 0 ? (
              <span className="text-[11px] font-semibold text-[#9b1c1c] font-mono-num">
                {discountPct}% Holiday Off
              </span>
            ) : null}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onQuickAdd(product)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-[#0b3d2e] border border-[#0b3d2e] rounded-md hover:bg-[#0b3d2e] hover:text-white disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>
    </article>
  );
});
