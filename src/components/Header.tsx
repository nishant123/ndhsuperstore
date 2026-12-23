import { memo } from 'react';
import type { AppView } from '../types';
import { ShoppingBag, Snowflake } from 'lucide-react';

interface HeaderProps {
  activeView: AppView;
  bagCount: number;
  onNavigate: (view: AppView, scrollToCatalog?: boolean) => void;
  onOpenBag: () => void;
}

export const Header = memo(function Header({ activeView, bagCount, onNavigate, onOpenBag }: HeaderProps) {
  const navBtnClass = (isActive: boolean) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
      isActive
        ? 'text-[#9b1c1c] border-b-2 border-[#9b1c1c]'
        : 'text-[#3f4f47] hover:text-[#9b1c1c] border-b-2 border-transparent'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-[#faf6f1]/95 backdrop-blur border-b border-[#e6dfd4]">
      <div className="festive-ribbon" aria-hidden="true" />
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark with subtle snowflake mark */}
        <button
          type="button"
          onClick={() => onNavigate('shop')}
          className="inline-flex items-center gap-2 text-xl font-bold tracking-tight text-[#0b3d2e] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b1c1c] rounded-sm"
        >
          <Snowflake className="w-5 h-5 text-[#9b1c1c] shrink-0" aria-hidden="true" />
          <span>ndhsuperstore</span>
        </button>

        {/* Zone 2: 4 clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className={navBtnClass(activeView === 'shop')}
          >
            Shop
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shop', true)}
            className={navBtnClass(false)}
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className={navBtnClass(activeView === 'orders')}
          >
            Orders
          </button>
          <button
            type="button"
            onClick={() => onNavigate('delivery')}
            className={navBtnClass(activeView === 'delivery')}
          >
            Delivery
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={navBtnClass(activeView === 'admin')}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenBag}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#9b1c1c] rounded-md hover:bg-[#7f1d1d] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b45309] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span>Bag ({bagCount})</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <nav
        aria-label="Mobile"
        className="md:hidden border-t border-[#e6dfd4] bg-[#faf6f1] px-4 py-2 flex items-center gap-5 overflow-x-auto"
      >
        <button
          type="button"
          onClick={() => onNavigate('shop')}
          className={navBtnClass(activeView === 'shop')}
        >
          Shop
        </button>
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={navBtnClass(activeView === 'orders')}
        >
          Orders
        </button>
        <button
          type="button"
          onClick={() => onNavigate('delivery')}
          className={navBtnClass(activeView === 'delivery')}
        >
          Delivery GPS
        </button>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={navBtnClass(activeView === 'admin')}
        >
          Admin
        </button>
      </nav>
    </header>
  );
});
