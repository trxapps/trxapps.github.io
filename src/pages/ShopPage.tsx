import { Info, Search, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '../components/common/ProductCard';
import { useStore } from '../context/StoreContext';
import { formatDisplayLabel } from '../utils/productMapper';

export function ShopPage() {
  const {
    searchQuery,
    setSearchQuery,
    setActiveBottomSheet,
    selectedBrand,
    setSelectedBrand,
    sortBy,
    setSortBy,
    inStockOnly,
    setInStockOnly,
    categories,
    selectedCategory,
    setSelectedCategory,
    filteredProducts,
    activeTooltip,
    setActiveTooltip,
    isLoadingProducts,
    isLoadingShopProducts,
    wishlist,
    openProductDetail,
    toggleWishlist
  } = useStore();

  return (
    <div className="px-4 pt-2 pb-6 space-y-4">
      {/* Search Input + Filter BottomSheet Trigger */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 bg-[#E5E5EA]/85 rounded-xl px-3 py-2 min-h-[42px]">
          <Search className="w-4 h-4 text-[#8E8E93] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products, brands, categories..."
            className="w-full bg-transparent text-[15px] text-[#1C1C1E] placeholder-[#8E8E93] focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="p-1 rounded-full bg-[#8E8E93]/30 text-[#1C1C1E] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          onClick={() => setActiveBottomSheet('filters')}
          className={`relative min-w-[42px] min-h-[42px] p-2.5 rounded-xl border transition-colors flex items-center justify-center cursor-pointer ${
            selectedBrand !== 'All' || sortBy !== 'featured' || inStockOnly
              ? 'bg-[#007AFF] text-white border-[#007AFF]'
              : 'bg-white text-[#1C1C1E] border-black/[0.06]'
          }`}
          aria-label="Filter & Sort"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Interactive Category Filter Buttons */}
      <div className="flex gap-2 overflow-x-auto pb-0.5 ios-scroll-area">
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 min-h-[36px] rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                active
                  ? 'bg-[#1C1C1E] text-white shadow-xs'
                  : 'bg-white text-[#3A3A3C] border border-black/[0.05]'
              }`}
            >
              {formatDisplayLabel(cat)}
            </button>
          );
        })}
      </div>

      {/* Active Filters Summary Row */}
      {(selectedBrand !== 'All' || sortBy !== 'featured' || inStockOnly) && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {inStockOnly && (
            <button
              type="button"
              onClick={() => setInStockOnly(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#34C759]/12 text-[#248A3D] text-[11px] font-semibold cursor-pointer"
            >
              <span>In Stock Only</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedBrand !== 'All' && (
            <button
              type="button"
              onClick={() => setSelectedBrand('All')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#007AFF]/12 text-[#007AFF] text-[11px] font-semibold cursor-pointer"
            >
              <span>Brand: {formatDisplayLabel(selectedBrand)}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {sortBy !== 'featured' && (
            <button
              type="button"
              onClick={() => setSortBy('featured')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1C1C1E]/10 text-[#1C1C1E] text-[11px] font-semibold cursor-pointer"
            >
              <span>
                {sortBy === 'price_asc' ? 'Price: Lowest' : 'Price: Highest'}
              </span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Status Bar & Tooltip Trigger */}
      <div className="flex items-center justify-between text-[12px] text-[#8E8E93] px-0.5">
        <span className="tabular-nums">
          Showing {filteredProducts.length} products from API
        </span>
        <button
          onClick={() =>
            setActiveTooltip(
              activeTooltip
                ? null
                : 'Data synced in real time from trx-products endpoint'
            )
          }
          className="inline-flex items-center gap-1 text-[#007AFF] font-medium cursor-pointer"
        >
          <Info className="w-3.5 h-3.5" /> Data Source
        </button>
      </div>

      {/* Product 2-Column Grid */}
      {isLoadingProducts || isLoadingShopProducts ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-56 rounded-[22px] bg-white animate-pulse mb-[12px]"
            />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center space-y-2 border border-black/[0.04]">
          <Search className="w-8 h-8 text-[#8E8E93] mx-auto" />
          <h4 className="text-[16px] font-semibold text-[#1C1C1E]">
            No products found
          </h4>
          <p className="text-[13px] text-[#8E8E93]">
            Try adjusting your search keywords or reset filters.
          </p>
          <button
            onClick={() => {
              setSelectedCategory('All');
              setSelectedBrand('All');
              setSearchQuery('');
              setSortBy('featured');
              setInStockOnly(false);
            }}
            className="mt-2 px-4 py-2 rounded-full bg-[#007AFF] text-white text-[13px] font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0">
          {filteredProducts.map((prod) => {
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
      )}
    </div>
  );
}
