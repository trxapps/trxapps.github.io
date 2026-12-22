import {
  AlertCircle,
  ArrowUpRight,
  Info,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Truck
} from 'lucide-react';
import { ProductCard } from '../components/common/ProductCard';
import { PriceText, ProductImage } from '../components/common/StorePrimitives';
import { useStore } from '../context/StoreContext';
import { formatDisplayLabel } from '../utils/productMapper';

export function HomePage() {
  const {
    mappedProducts,
    isLoadingProducts,
    fetchError,
    fetchProductsFromAPI,
    switchMainTab,
    setActiveBottomSheet,
    openProductDetail,
    setActiveModal,
    categories,
    setSelectedCategory,
    recentProducts,
    setRecentlyViewed,
    wishlist,
    toggleWishlist
  } = useStore();

  const heroProduct = mappedProducts[0];
  const saleProducts = mappedProducts.filter(
    (p) =>
      p.Variants[0]?.sale_price !== null &&
      p.Variants[0]?.sale_price < p.Variants[0]?.price
  );

  if (isLoadingProducts) {
    return (
      <div className="p-4 space-y-4">
        <div className="h-44 rounded-[26px] bg-white animate-pulse" />
        <div className="flex gap-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-9 w-24 rounded-full bg-white animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-48 rounded-[22px] bg-white animate-pulse mb-[12px]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="p-6 text-center space-y-3">
        <div className="w-14 h-14 rounded-full bg-[#FF3B30]/10 text-[#FF3B30] flex items-center justify-center mx-auto">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h3 className="text-[17px] font-bold text-[#1C1C1E]">
          Failed to Load Catalog
        </h3>
        <p className="text-[13px] text-[#8E8E93]">{fetchError}</p>
        <button
          onClick={() => void fetchProductsFromAPI()}
          className="px-5 py-2.5 rounded-full bg-[#007AFF] text-white text-[14px] font-semibold active:scale-95 transition-transform cursor-pointer"
        >
          Reload API
        </button>
      </div>
    );
  }

  return (
    <div className="px-4 pt-3 pb-6 space-y-6">
      {/* Quick Search Bar Trigger */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => switchMainTab('shop')}
          className="flex-1 flex items-center gap-2.5 bg-white rounded-2xl px-3.5 h-[44px] shadow-[0_2px_8px_rgba(0,0,0,0.03)] border border-black/[0.04] text-left active:scale-[0.99] transition-transform cursor-pointer"
        >
          <Search className="w-4 h-4 text-[#8E8E93] shrink-0" />
          <span className="text-[14px] text-[#8E8E93] truncate">
            Search products, brands, categories...
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            switchMainTab('shop');
            setActiveBottomSheet('filters');
          }}
          className="w-[44px] h-[44px] rounded-2xl bg-white shadow-[0_2px_8px_rgba(0,0,0,0.03)] border border-black/[0.04] flex items-center justify-center text-[#1C1C1E] active:scale-95 transition-transform cursor-pointer shrink-0"
          aria-label="Filter Catalog"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Hero Spotlight */}
      {heroProduct && (
        <div
          onClick={() =>
            openProductDetail(heroProduct.Product_Information.item_group_id)
          }
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              openProductDetail(heroProduct.Product_Information.item_group_id);
            }
          }}
          className="relative overflow-hidden rounded-[26px] p-5 text-white shadow-sm active:scale-[0.99] transition-transform cursor-pointer bg-gradient-to-br from-[#1C1C1E] via-[#2C2C2E] to-[#007AFF]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-wide text-white/90">
                <Sparkles className="w-3 h-3 text-[#FFD60A]" />{' '}
                {formatDisplayLabel(heroProduct.Product_Information.brand)}
              </span>
              <h2 className="text-[20px] font-bold leading-tight tracking-tight line-clamp-2 text-balance">
                {heroProduct.Product_Information.title}
              </h2>
              <p className="text-[12px] text-white/75 line-clamp-2">
                {heroProduct.Product_Information.description}
              </p>
              <div className="pt-2 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 bg-white text-[#1C1C1E] text-[13px] font-bold px-4 py-1.5 rounded-full shadow-xs tabular-nums">
                  Buy{' '}
                  <PriceText
                    amount={
                      heroProduct.Variants[0]?.sale_price ??
                      heroProduct.Variants[0]?.price ??
                      0
                    }
                  />
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
            <div className="squareImage w-24 rounded-2xl bg-white shrink-0 border border-white/15">
              <ProductImage
                src={heroProduct.Variants[0]?.image_link}
                alt={heroProduct.Product_Information.title}
                className="w-full h-full object-contain object-center rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* Storefront Service Guarantees */}
      <div className="grid grid-cols-3 gap-2">
        {[
          {
            icon: Truck,
            label: 'Free Shipping',
            sub: 'Orders RM500+',
            color: 'text-[#007AFF]',
            modalTitle: 'Free Express Shipping',
            modalBody:
              'Complimentary standard delivery on all orders RM500 and above, or apply the FREESHIP voucher at checkout.'
          },
          {
            icon: RotateCcw,
            label: '7-Day Returns',
            sub: 'Easy Exchange',
            color: 'text-[#34C759]',
            modalTitle: '7-Day Hassle-Free Returns',
            modalBody:
              'Unused items in original packaging can be returned or exchanged within 7 days of delivery.'
          },
          {
            icon: ShieldCheck,
            label: '100% Authentic',
            sub: 'Official Warranty',
            color: 'text-[#5856D6]',
            modalTitle: 'Authenticity & Warranty',
            modalBody:
              'Every product is sourced directly from authorized distributors with official manufacturer coverage.'
          }
        ].map((perk) => {
          const PerkIcon = perk.icon;
          return (
            <button
              key={perk.label}
              type="button"
              onClick={() =>
                setActiveModal({
                  title: perk.modalTitle,
                  subtitle: 'Store Guarantee',
                  content: perk.modalBody
                })
              }
              className="bg-white rounded-2xl p-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] border border-black/[0.04] flex flex-col items-center text-center gap-1 active:scale-[0.98] transition-transform cursor-pointer"
            >
              <PerkIcon className={`w-4 h-4 ${perk.color}`} />
              <span className="text-[11px] font-bold text-[#1C1C1E] leading-tight">
                {perk.label}
              </span>
              <span className="text-[10px] text-[#8E8E93] leading-tight">
                {perk.sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* Dynamic Categories from API product_type */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[16px] font-bold text-[#1C1C1E] tracking-tight">
            Product Categories
          </h3>
          <button
            onClick={() => switchMainTab('shop')}
            className="text-[13px] font-medium text-[#007AFF] active:opacity-60 cursor-pointer tabular-nums"
          >
            All ({mappedProducts.length})
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 ios-scroll-area">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => {
                setSelectedCategory(cat);
                switchMainTab('shop');
              }}
              className="px-4 py-2 min-h-[38px] rounded-full bg-white text-[#1C1C1E] text-[13px] font-semibold whitespace-nowrap shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-black/[0.04] active:bg-[#E5E5EA] cursor-pointer"
            >
              {formatDisplayLabel(cat)}
            </button>
          ))}
        </div>
      </div>

      {/* Special Offers / Sale Price Items from API */}
      {saleProducts.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-[#FF3B30]" />
              <h3 className="text-[16px] font-bold text-[#1C1C1E] tracking-tight">
                Special Offers
              </h3>
            </div>
            <button
              onClick={() =>
                setActiveModal({
                  title: 'Catalog Promo Info',
                  subtitle: 'Real-Time Price Sync',
                  content:
                    'All promotional prices (sale_price) are fetched directly from the product endpoint and apply while stocks last.'
                })
              }
              className="text-[12px] font-medium text-[#007AFF] flex items-center gap-1 cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" /> Info
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 ios-scroll-area">
            {saleProducts.map((prod) => {
              const v = prod.Variants[0];
              const salePrice = v.sale_price ?? v.price;
              const discount = v.price - salePrice;
              return (
                <div
                  key={prod.Product_Information.item_group_id}
                  onClick={() =>
                    openProductDetail(prod.Product_Information.item_group_id)
                  }
                  className="min-w-[220px] flex items-center gap-3 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <div className="squareImage w-16 rounded-2xl bg-white border border-black/[0.04] shrink-0">
                    <ProductImage
                      src={v.image_link}
                      alt={prod.Product_Information.title}
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block text-[11px] font-bold text-[#FF3B30] tabular-nums">
                      Save <PriceText amount={discount} />
                    </span>
                    <h4 className="text-[14px] font-semibold text-[#1C1C1E] leading-tight truncate">
                      {prod.Product_Information.title}
                    </h4>
                    <div className="flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-[15px] font-bold text-[#1C1C1E]">
                        <PriceText amount={salePrice} />
                      </span>
                      <span className="text-[12px] text-[#8E8E93] line-through">
                        <PriceText amount={v.price} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recently Viewed */}
      {recentProducts.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[16px] font-bold text-[#1C1C1E] tracking-tight">
              Recently Viewed
            </h3>
            <button
              type="button"
              onClick={() => setRecentlyViewed([])}
              className="text-[12px] font-medium text-[#8E8E93] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1 ios-scroll-area">
            {recentProducts.map((prod) => {
              const v = prod.Variants[0];
              const price = v?.sale_price ?? v?.price ?? 0;
              return (
                <div
                  key={prod.Product_Information.item_group_id}
                  onClick={() =>
                    openProductDetail(prod.Product_Information.item_group_id)
                  }
                  className="w-[116px] shrink-0 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <div className="squareImage w-full rounded-[16px] bg-white border border-black/[0.04] mb-1.5">
                    <ProductImage
                      src={v?.image_link}
                      alt={prod.Product_Information.title}
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <div className="px-0.5 space-y-0.5">
                    <h4 className="text-[12px] font-semibold text-[#1C1C1E] leading-tight truncate">
                      {prod.Product_Information.title}
                    </h4>
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <span className="text-[13px] font-bold text-[#1C1C1E]">
                        <PriceText amount={price} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Latest Catalog List */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[16px] font-bold text-[#1C1C1E] tracking-tight">
            Live API Catalog
          </h3>
          <span className="text-[12px] text-[#8E8E93] tabular-nums">
            {mappedProducts.length} Items
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-0">
          {mappedProducts.map((prod) => {
            const groupId = prod.Product_Information.item_group_id;
            return (
              <ProductCard
                key={groupId}
                product={prod}
                isWished={wishlist.includes(groupId)}
                onSelect={openProductDetail}
                onToggleWishlist={toggleWishlist}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
