import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Banknote, MessageCircle, Search, Snowflake, Truck } from 'lucide-react';
import { auth, db, googleProvider } from './firebase';
import { HERO_IMAGE } from './data/seedCatalog';
import { FULL_CATALOG } from './data/catalog600';
import { FEATURED_BRANDS } from './data/brandDirectory';
import {
  buildGeneralWhatsAppUrl,
  STORE_CITY,
  STORE_PHONE_DISPLAY,
  STORE_STATE,
} from './utils/whatsapp';
import type { AppView, BagItem, PaymentConfig, Product, ProductCategory } from './types';
import { CATEGORIES } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { ProductCard } from './components/ProductCard';

const ProductDetailModal = lazy(() =>
  import('./components/ProductDetailModal').then((m) => ({ default: m.ProductDetailModal }))
);
const BagDrawer = lazy(() => import('./components/BagDrawer').then((m) => ({ default: m.BagDrawer })));
const CheckoutView = lazy(() => import('./components/CheckoutView').then((m) => ({ default: m.CheckoutView })));
const OrdersView = lazy(() => import('./components/OrdersView').then((m) => ({ default: m.OrdersView })));
const DeliveryRiderView = lazy(() =>
  import('./components/DeliveryRiderView').then((m) => ({ default: m.DeliveryRiderView }))
);
const AdminView = lazy(() => import('./components/AdminView').then((m) => ({ default: m.AdminView })));

const VIEW_FALLBACK = (
  <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-zinc-500">
    Loading...
  </div>
);

const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  mode: 'sandbox',
  onlineEnabled: true,
  codEnabled: true,
  codFee: 19,
  standardShippingFee: 20,
  freeShippingThreshold: 300,
  currency: 'INR',
  currencySymbol: '₹',
  channels: ['UPI', 'Card', 'NetBanking'],
};

const BAG_STORAGE_KEY = 'ndhsupermarket_bag_v2';

const PAGE_SIZE = 24;

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'name-asc';

function mergeCatalogWithFirestore(remoteDocs: Product[]): Product[] {
  const remoteBySku = new Map<string, Product>();
  const extras: Product[] = [];
  const bundledSkus = new Set(FULL_CATALOG.map((p) => p.sku.toUpperCase()));

  for (const item of remoteDocs) {
    const key = item.sku.toUpperCase();
    remoteBySku.set(key, item);
    if (!bundledSkus.has(key) && item.active) {
      extras.push(item);
    }
  }

  const mergedBase: Product[] = [];
  for (const baseItem of FULL_CATALOG) {
    const override = remoteBySku.get(baseItem.sku.toUpperCase());
    if (override) {
      if (override.active) {
        mergedBase.push(override);
      }
    } else {
      mergedBase.push(baseItem);
    }
  }

  return [...extras, ...mergedBase];
}

function loadSavedBag(): BagItem[] {
  try {
    const raw = window.localStorage.getItem(BAG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function StoreApp() {
  const [activeView, setActiveView] = useState<AppView>('shop');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [products, setProducts] = useState<Product[]>(FULL_CATALOG);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>(DEFAULT_PAYMENT_CONFIG);

  const [category, setCategory] = useState<'All' | ProductCategory>('All');
  const [selectedBrand, setSelectedBrand] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const [bag, setBag] = useState<BagItem[]>(() => loadSavedBag());
  const [bagOpen, setBagOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const catalogRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const bagHydratedRef = useRef(false);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!bagHydratedRef.current) {
      bagHydratedRef.current = true;
      return;
    }
    try {
      window.localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(bag));
    } catch {
      // Ignore storage errors in private browsing.
    }
  }, [bag]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/payments/config', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.codFee === 'number') {
          setPaymentConfig(data as PaymentConfig);
        }
      })
      .catch(() => {
        // Use defaults if config request fails or aborts.
      });
    return () => controller.abort();
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const q = query(collection(db, 'products'), where('active', '==', true), limit(100));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const list: Product[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setProducts(mergeCatalogWithFirestore(list));
      } else {
        setProducts((prev) => (prev === FULL_CATALOG ? prev : FULL_CATALOG));
      }
    } catch {
      setProducts((prev) => (prev === FULL_CATALOG ? prev : FULL_CATALOG));
    } finally {
      setCatalogLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const showNotice = useCallback((text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(text);
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign-in cancelled or failed:', err);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      showNotice('Signed out.');
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  }, [showNotice]);

  const handleNavigate = useCallback((view: AppView, scrollToCatalog = false) => {
    setActiveView(view);
    if (scrollToCatalog) {
      window.setTimeout(() => {
        catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenBag = useCallback(() => setBagOpen(true), []);

  const addItemToBag = useCallback(
    (product: Product, qty: number, openDrawer = false) => {
      setBag((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      const maxAllowed = Math.max(1, Math.min(product.stock, 10));
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: Math.min(maxAllowed, item.quantity + qty) }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: product.price,
          quantity: Math.min(maxAllowed, qty),
          variantLabel: product.variantLabel,
          imageUrl: product.imageUrl,
          stock: product.stock,
        },
      ];
    });
      if (openDrawer) {
        setBagOpen(true);
      } else {
        showNotice(`Added ${product.name} to bag`);
      }
    },
    [showNotice]
  );

  const handleQuickAdd = useCallback(
    (product: Product) => {
      addItemToBag(product, 1, false);
    },
    [addItemToBag]
  );

  function updateBagQty(productId: string, qty: number) {
    if (qty <= 0) {
      setBag((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    setBag((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, quantity: Math.min(Math.max(1, Math.min(item.stock, 10)), qty) }
          : item
      )
    );
  }

  function removeBagItem(productId: string) {
    setBag((prev) => prev.filter((item) => item.productId !== productId));
  }

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [category, selectedBrand, deferredSearchQuery, sortBy]);

  const { allBrands, brandSet, categoryCounts, searchIndex } = useMemo(() => {
    const brands = new Set<string>();
    const counts: Record<string, number> = { All: products.length };
    for (const c of CATEGORIES) counts[c] = 0;
    const index = new Map<string, string>();

    for (const p of products) {
      if (p.brand) brands.add(p.brand);
      counts[p.category] = (counts[p.category] ?? 0) + 1;
      index.set(
        p.id,
        `${p.name}\0${p.brand ?? ''}\0${p.sku}\0${p.category}\0${p.variantLabel}\0${p.material}`.toLowerCase()
      );
    }

    return {
      allBrands: [...brands].sort((a, b) => a.localeCompare(b)),
      brandSet: brands,
      categoryCounts: counts,
      searchIndex: index,
    };
  }, [products]);

  const featuredBrandList = useMemo(
    () => FEATURED_BRANDS.filter((b) => brandSet.has(b)),
    [brandSet]
  );

  const filteredProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (selectedBrand !== 'All' && (p.brand ?? '') !== selectedBrand) return false;
      if (q) {
        const hay = searchIndex.get(p.id);
        if (!hay || !hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      return list.sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return list.sort((a, b) => b.price - a.price);
    }
    if (sortBy === 'name-asc') {
      return list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return list.sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [products, category, selectedBrand, deferredSearchQuery, sortBy, searchIndex]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const bagCount = useMemo(() => bag.reduce((sum, item) => sum + item.quantity, 0), [bag]);

  return (
    <div className="min-h-screen flex flex-col bg-[#faf6f1] text-[#14211b]">
      {mapsQuotaExceeded ? (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      ) : null}

      <Header
        activeView={activeView}
        bagCount={bagCount}
        onNavigate={handleNavigate}
        onOpenBag={handleOpenBag}
      />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-[#0b3d2e] text-white text-sm px-4 py-2.5 rounded-md border border-[#b45309]/50 shadow-md"
        >
          {toast}
        </div>
      ) : null}

      <main className="flex-1">
        {activeView === 'shop' ? (
          <>
            {/* Section 1: Storefront Hero */}
            <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-center py-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9b1c1c] mb-3">
                    <Snowflake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Merry Christmas · Serving {STORE_CITY}, {STORE_STATE}</span>
                  </p>
                  <h1 className="balance-text text-[clamp(2.25rem,4vw,3.4rem)] font-bold leading-[1.08] tracking-tight text-[#0b3d2e] mb-5">
                    Holiday pure veg essentials delivered in {STORE_CITY}
                  </h1>
                  <p className="text-base text-[#495750] leading-relaxed max-w-[44ch] mb-7">
                    Shop {products.length} single 100% pure veg items at ndhsuperstore across produce, dairy, pantry, snacks, drinks, stationery, clothing, personal care, and daily uses. Order instantly on WhatsApp at {STORE_PHONE_DISPLAY} or pay online / COD.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="px-6 py-3 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] transition-colors cursor-pointer"
                    >
                      Shop Holiday Aisles
                    </button>
                    <a
                      href={buildGeneralWhatsAppUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      <span>WhatsApp {STORE_PHONE_DISPLAY}</span>
                    </a>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <div className="relative aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[420px] rounded-lg overflow-hidden bg-[#0b3d2e] border-2 border-[#b45309]/40">
                    <img
                      src={HERO_IMAGE}
                      alt="Fresh supermarket produce aisle with wooden crates of tomatoes, leafy greens, citrus, avocados, and apples"
                      width={1280}
                      height={714}
                      fetchPriority="high"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="snow-overlay" aria-hidden="true" />
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0b3d2e]/70 to-transparent pointer-events-none" aria-hidden="true" />
                    <p className="absolute bottom-3.5 left-4 text-xs font-medium tracking-wide text-[#fef3c7] pointer-events-none">
                      Season&apos;s Greetings from ndhsuperstore · {STORE_CITY} Daily Delivery
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Featured Collection Grid */}
            <section
              ref={catalogRef}
              id="collection"
              className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 border-t border-[#e6dfd4]"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0b3d2e]">
                    Holiday Aisles
                  </h2>
                  <p className="text-sm text-[#526058] mt-1 font-mono-num">
                    {catalogLoaded
                      ? `Showing ${visibleProducts.length} of ${filteredProducts.length} single items`
                      : `Loading ${products.length} single items...`}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
                  <div className="relative w-full sm:w-56">
                    <Search
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search product or brand..."
                      aria-label="Search store catalog"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-[#fffdfb] border border-[#d6ccbc] rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c]"
                    />
                  </div>
                  <select
                    aria-label="Filter by brand"
                    value={selectedBrand}
                    onChange={(e) => setSelectedBrand(e.target.value)}
                    className="px-3 py-2 text-sm bg-[#fffdfb] border border-[#d6ccbc] rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c] whitespace-nowrap"
                  >
                    <option value="All">All Brands ({allBrands.length})</option>
                    {allBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort products"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="px-3 py-2 text-sm bg-[#fffdfb] border border-[#d6ccbc] rounded-md focus:outline-none focus:ring-2 focus:ring-[#9b1c1c] whitespace-nowrap"
                  >
                    <option value="featured">Sort: Featured</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A–Z</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#efe9df] rounded-md overflow-x-auto w-fit max-w-full mb-4">
                {(['All', ...CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      category === cat
                        ? 'bg-[#0b3d2e] text-white shadow-xs'
                        : 'text-[#3f4f47] hover:text-[#0b3d2e]'
                    }`}
                  >
                    {cat} ({categoryCounts[cat] ?? 0})
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-8">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#9b1c1c] whitespace-nowrap shrink-0 mr-1">
                  Top Brands
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBrand('All')}
                  className={`px-2.5 py-1 text-xs font-medium border rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedBrand === 'All'
                      ? 'bg-[#9b1c1c] text-white border-[#9b1c1c]'
                      : 'bg-[#fffdfb] text-[#2f3d36] border-[#d6ccbc] hover:border-[#9b1c1c]'
                  }`}
                >
                  All
                </button>
                {featuredBrandList.map((brand) => (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => {
                      setSelectedBrand(brand);
                      setCategory('All');
                    }}
                    className={`px-2.5 py-1 text-xs font-medium border rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selectedBrand === brand
                        ? 'bg-[#9b1c1c] text-white border-[#9b1c1c]'
                        : 'bg-[#fffdfb] text-[#2f3d36] border-[#d6ccbc] hover:border-[#9b1c1c]'
                    }`}
                  >
                    {brand}
                  </button>
                ))}
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-[#fffdfb] border border-[#e6dfd4] rounded-md p-12 text-center">
                  <p className="text-sm text-[#526058] mb-4">No products matched your filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('All');
                      setSelectedBrand('All');
                      setSearchQuery('');
                      setSortBy('featured');
                    }}
                    className="px-4 py-2 text-xs font-medium text-[#0b3d2e] border border-[#d6ccbc] rounded-md hover:bg-[#faf6f1] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
                    {visibleProducts.map((product, index) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        priority={index < 3}
                        onSelect={setSelectedProduct}
                        onQuickAdd={handleQuickAdd}
                      />
                    ))}
                  </div>

                  {filteredProducts.length > visibleProducts.length ? (
                    <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="px-6 py-2.5 text-sm font-medium text-white bg-[#0b3d2e] rounded-md hover:bg-[#11523f] transition-colors cursor-pointer"
                      >
                        Load {Math.min(PAGE_SIZE, filteredProducts.length - visibleProducts.length)} More Items
                      </button>
                      <span className="text-xs text-[#526058] font-mono-num">
                        {filteredProducts.length - visibleProducts.length} remaining
                      </span>
                    </div>
                  ) : filteredProducts.length > PAGE_SIZE ? (
                    <div className="mt-10 text-center">
                      <button
                        type="button"
                        onClick={() => catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        className="text-xs font-medium text-[#9b1c1c] underline underline-offset-4 cursor-pointer"
                      >
                        Back to top of aisles
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </section>

            {/* Section 3: Order & Payment Trust Strip */}
            <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 border-t border-[#e6dfd4]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div>
                  <MessageCircle className="w-5 h-5 text-[#15803d] mb-3" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#0b3d2e] mb-1.5">Order on WhatsApp</h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    Send your bag or item directly to{' '}
                    <a
                      href={buildGeneralWhatsAppUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#0b3d2e] underline underline-offset-2"
                    >
                      {STORE_PHONE_DISPLAY}
                    </a>{' '}
                    for fast confirmation and delivery in {STORE_CITY}.
                  </p>
                </div>
                <div>
                  <Banknote className="w-5 h-5 text-[#b45309] mb-3" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#0b3d2e] mb-1.5">Cash on Delivery &amp; Online</h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    Pay with UPI, Card, NetBanking, or Cash on Delivery across {STORE_CITY}. Free COD handling on orders ₹300+.
                  </p>
                </div>
                <div>
                  <Truck className="w-5 h-5 text-[#9b1c1c] mb-3" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#0b3d2e] mb-1.5">Fast {STORE_CITY} Delivery</h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    ₹20 delivery below ₹300 and free doorstep delivery on orders ₹300+ across {STORE_CITY}, {STORE_STATE}.
                  </p>
                </div>
              </div>
            </section>
          </>
        ) : activeView === 'checkout' ? (
          <Suspense fallback={VIEW_FALLBACK}>
            <CheckoutView
              user={user}
              items={bag}
              paymentConfig={paymentConfig}
              onSignIn={handleSignIn}
              onBackToShop={() => handleNavigate('shop')}
              onOrderPlaced={() => setBag([])}
              onViewOrders={() => handleNavigate('orders')}
            />
          </Suspense>
        ) : activeView === 'orders' ? (
          <Suspense fallback={VIEW_FALLBACK}>
            <OrdersView
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onBrowseShop={() => handleNavigate('shop', true)}
            />
          </Suspense>
        ) : activeView === 'delivery' ? (
          <Suspense fallback={VIEW_FALLBACK}>
            <DeliveryRiderView
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onOpenAdmin={() => handleNavigate('admin')}
            />
          </Suspense>
        ) : (
          <Suspense fallback={VIEW_FALLBACK}>
            <AdminView
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onCatalogChanged={loadCatalog}
              onOpenDelivery={() => handleNavigate('delivery')}
            />
          </Suspense>
        )}
      </main>

      <footer className="border-t border-[#e6dfd4] bg-[#0b3d2e] text-[#f3efe8] mt-auto">
        <div className="festive-ribbon" aria-hidden="true" />
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <span>
            © {new Date().getFullYear()} ndhsuperstore · {STORE_CITY}, {STORE_STATE} · WhatsApp{' '}
            <a
              href={buildGeneralWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-[#fef3c7]"
            >
              {STORE_PHONE_DISPLAY}
            </a>
          </span>
          <div className="flex items-center gap-5 text-[#e6dfd4]">
            <button type="button" onClick={() => handleNavigate('shop')} className="hover:text-[#fef3c7] cursor-pointer">
              Shop
            </button>
            <button type="button" onClick={() => handleNavigate('orders')} className="hover:text-[#fef3c7] cursor-pointer">
              Orders
            </button>
            <button type="button" onClick={() => handleNavigate('delivery')} className="hover:text-[#fef3c7] cursor-pointer">
              Delivery GPS
            </button>
            <button type="button" onClick={() => handleNavigate('admin')} className="hover:text-[#fef3c7] cursor-pointer">
              Admin
            </button>
            <a href="/legacy-assets" className="hover:text-[#fef3c7]">
              Legacy Assets
            </a>
          </div>
        </div>
      </footer>

      {selectedProduct ? (
        <Suspense fallback={null}>
          <ProductDetailModal
            product={selectedProduct}
            onClose={() => setSelectedProduct(null)}
            onAddToBag={(p, qty) => addItemToBag(p, qty, false)}
            onBuyNow={(p, qty) => {
              addItemToBag(p, qty, false);
              handleNavigate('checkout');
            }}
          />
        </Suspense>
      ) : null}

      {bagOpen ? (
        <Suspense fallback={null}>
          <BagDrawer
            open={bagOpen}
            items={bag}
            freeShippingThreshold={paymentConfig.freeShippingThreshold}
            standardShippingFee={paymentConfig.standardShippingFee}
            onClose={() => setBagOpen(false)}
            onUpdateQty={updateBagQty}
            onRemove={removeBagItem}
            onCheckout={() => {
              setBagOpen(false);
              handleNavigate('checkout');
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreApp />
    </ErrorBoundary>
  );
}
