import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Minus,
  Plus,
  Share2,
  ShieldCheck,
  Truck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PriceText, ProductImage } from '../components/common/StorePrimitives';
import { useStore } from '../context/StoreContext';
import {
  extractShortCategory,
  formatDisplayLabel
} from '../utils/productMapper';

export function ProductDetailPage() {
  const navigate = useNavigate();
  const {
    isLoadingProducts,
    isLoadingProductDetail,
    selectedProduct,
    selectedVariantIdx,
    setSelectedVariantIdx,
    selectedImageIdx,
    setSelectedImageIdx,
    pdpQuantity,
    setPdpQuantity,
    wishlist,
    toggleWishlist,
    mappedProducts,
    openProductDetail,
    setActiveBottomSheet,
    showToast
  } = useStore();

  if (isLoadingProducts || (isLoadingProductDetail && !selectedProduct)) {
    return (
      <div className="pb-8 space-y-5">
        <div className="squareImage w-full bg-white animate-pulse" />
        <div className="px-4 space-y-4">
          <div className="h-8 w-2/3 rounded-xl bg-white animate-pulse" />
          <div className="h-24 w-full rounded-[22px] bg-white animate-pulse" />
        </div>
      </div>
    );
  }

  if (!selectedProduct) {
    return (
      <div className="px-6 pt-16 pb-10 text-center space-y-4">
        <h2 className="text-[20px] font-bold text-[#1C1C1E]">
          Product Not Found
        </h2>
        <p className="text-[14px] text-[#8E8E93]">
          The requested product is unavailable in the catalog.
        </p>
        <button
          onClick={() => navigate('/shop')}
          className="px-6 py-3 rounded-full bg-[#007AFF] text-white text-[15px] font-semibold cursor-pointer"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const info = selectedProduct.Product_Information;
  const status = selectedProduct.Product_Status;
  const linkObj = selectedProduct.Product_Link;
  const labels = selectedProduct.Product_Labels;
  const variants = selectedProduct.Variants;

  const currentVariant = variants[selectedVariantIdx] || variants[0];
  if (!currentVariant) return null;

  const galleryImages = [
    currentVariant.image_link,
    ...(currentVariant.additional_image_link || [])
  ].filter(Boolean);
  const activeImage = galleryImages[selectedImageIdx] || galleryImages[0] || '';
  const isAvailable = status.availability?.toLowerCase() === 'in stock';
  const availableStockQty =
    currentVariant.quantity_to_sell_on_facebook ??
    status.quantity_to_sell_on_facebook;

  const activeCustomLabels = Object.values(labels).filter(
    (val): val is string => Boolean(val)
  );

  const isPdpWished = wishlist.includes(info.item_group_id);
  const relatedProducts = mappedProducts
    .filter((p) => p.Product_Information.item_group_id !== info.item_group_id)
    .slice(0, 6);

  const handleShareProduct = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: info.title,
          text: info.description,
          url: shareUrl
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Product link copied');
      }
    } catch {
      // Ignore user share cancellation
    }
  };

  return (
    <div className="pb-8 space-y-5">
      {/* Product Image Gallery (Flush Left/Right/Top) */}
      <div>
        <div className="squareImage relative w-full bg-white border-b border-black/[0.06]">
          <ProductImage
            src={activeImage}
            alt={info.title}
            className="w-full h-full object-contain object-center"
          />

          <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold backdrop-blur-md ${
                isAvailable
                  ? 'bg-black/65 text-white'
                  : 'bg-[#FF3B30] text-white'
              }`}
            >
              {status.availability}
              {availableStockQty !== null && availableStockQty !== undefined
                ? ` (${availableStockQty})`
                : ''}
            </span>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/90 backdrop-blur-md text-[#1C1C1E] capitalize">
              {status.condition}
            </span>
          </div>

          {/* Wishlist & Share Floating Controls */}
          <div className="absolute top-3.5 right-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => toggleWishlist(info.item_group_id, e)}
              className="w-9 h-9 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center shadow-xs active:scale-90 transition-transform cursor-pointer"
              aria-label="Save to Wishlist"
            >
              <Heart
                className={`w-4 h-4 ${
                  isPdpWished
                    ? 'fill-[#FF3B30] text-[#FF3B30]'
                    : 'text-[#1C1C1E]'
                }`}
              />
            </button>
            <button
              type="button"
              onClick={handleShareProduct}
              className="w-9 h-9 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center shadow-xs text-[#1C1C1E] active:scale-90 transition-transform cursor-pointer"
              aria-label="Share Product"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>

          {galleryImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setSelectedImageIdx((prev) =>
                    prev === 0 ? galleryImages.length - 1 : prev - 1
                  )
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur-md flex items-center justify-center text-[#1C1C1E] shadow-xs active:scale-90 cursor-pointer"
                aria-label="Previous Image"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedImageIdx((prev) =>
                    prev === galleryImages.length - 1 ? 0 : prev + 1
                  )
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur-md flex items-center justify-center text-[#1C1C1E] shadow-xs active:scale-90 cursor-pointer"
                aria-label="Next Image"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full">
                {galleryImages.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedImageIdx(i)}
                    aria-label={`Image ${i + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      selectedImageIdx === i ? 'w-5 bg-white' : 'w-2 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Title, Brand & Price */}
      <div className="px-4 space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-bold text-[#007AFF]">
            {formatDisplayLabel(info.brand)} ·{' '}
            {formatDisplayLabel(extractShortCategory(info.product_type))}
          </span>
          <span className="font-mono text-[11px] text-[#8E8E93]">
            ID: {currentVariant.id}
          </span>
        </div>

        <h1 className="text-[24px] font-bold text-[#1C1C1E] leading-tight tracking-tight text-balance">
          {info.title}
        </h1>

        <div className="flex items-baseline gap-2.5 pt-0.5 tabular-nums">
          <span className="text-[26px] font-extrabold text-[#1C1C1E]">
            <PriceText
              amount={currentVariant.sale_price ?? currentVariant.price}
            />
          </span>
          {currentVariant.sale_price !== null &&
            currentVariant.sale_price !== undefined && (
              <>
                <span className="text-[16px] text-[#8E8E93] line-through">
                  <PriceText amount={currentVariant.price} />
                </span>
                <span className="text-[13px] font-bold text-[#248A3D]">
                  Save{' '}
                  <PriceText
                    amount={currentVariant.price - currentVariant.sale_price}
                  />
                </span>
              </>
            )}
        </div>

        {activeCustomLabels.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[12px] text-[#007AFF] font-medium pt-0.5">
            {activeCustomLabels.map((lbl, idx) => (
              <span key={idx}>
                {idx > 0 && <span className="text-[#C7C7CC] mr-1.5">·</span>}
                {lbl}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Variants Selector + Quantity Stepper */}
      <div className="px-4">
        <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#8E8E93] tabular-nums">
              Available Variants ({variants.length})
            </span>
            <span className="text-[13px] font-semibold text-[#1C1C1E]">
              {currentVariant.color} · {currentVariant.size}
            </span>
          </div>

          <div className="flex flex-nowrap gap-2.5 overflow-x-auto overflow-y-hidden ios-scroll-area">
            {variants.map((v, idx) => {
              const isSelected = idx === selectedVariantIdx;
              return (
                <button
                  key={v.id || idx}
                  onClick={() => {
                    setSelectedVariantIdx(idx);
                    setSelectedImageIdx(0);
                  }}
                  aria-label={v.color}
                  title={v.color}
                  className={`shrink-0 p-1 rounded-2xl border-2 transition-all cursor-pointer active:scale-95 ${
                    isSelected
                      ? 'border-[#007AFF] bg-[#007AFF]/5'
                      : 'border-transparent bg-[#F2F2F7]'
                  }`}
                >
                  <div className="squareImage w-14 rounded-xl bg-white">
                    <ProductImage
                      src={v.image_link}
                      alt={v.color}
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#E5E5EA]/70 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#1C1C1E]">
              Quantity
            </span>
            <div className="flex items-center bg-[#F2F2F7] rounded-full p-1 border border-black/[0.04]">
              <button
                type="button"
                onClick={() => setPdpQuantity((q) => Math.max(1, q - 1))}
                className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#1C1C1E] shadow-2xs active:scale-90 cursor-pointer"
                aria-label="Decrease Quantity"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-8 text-center text-[14px] font-bold text-[#1C1C1E] tabular-nums">
                {pdpQuantity}
              </span>
              <button
                type="button"
                onClick={() => setPdpQuantity((q) => Math.min(99, q + 1))}
                className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#1C1C1E] shadow-2xs active:scale-90 cursor-pointer"
                aria-label="Increase Quantity"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Delivery & Warranty Highlights */}
      <div className="px-4">
        <div className="bg-white rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70 text-[13px]">
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[#1C1C1E] font-medium">
              <Truck className="w-4 h-4 text-[#007AFF] shrink-0" />
              <span>Estimated Delivery</span>
            </div>
            <span className="text-[#8E8E93] font-medium">
              1–3 Business Days
            </span>
          </div>
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[#1C1C1E] font-medium">
              <ShieldCheck className="w-4 h-4 text-[#34C759] shrink-0" />
              <span>Warranty & Returns</span>
            </div>
            <span className="text-[#8E8E93] font-medium">
              Official 1-Yr · 7-Day Return
            </span>
          </div>
        </div>
      </div>

      {/* Description & Mapping Metadata */}
      <div className="px-4 space-y-3">
        <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-[#1C1C1E]">Description</h3>
            <button
              onClick={() => setActiveBottomSheet('productSpecs')}
              className="text-[12px] font-semibold text-[#007AFF] cursor-pointer"
            >
              Attribute Details
            </button>
          </div>
          <p className="text-[14px] text-[#3A3A3C] leading-relaxed">
            {info.description}
          </p>
          {linkObj.link && (
            <a
              href={linkObj.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#007AFF] pt-1"
            >
              Official Product Link <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <div className="px-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[15px] font-bold text-[#1C1C1E]">
              You May Also Like
            </h3>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="text-[12px] font-semibold text-[#007AFF] cursor-pointer"
            >
              See All
            </button>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1 ios-scroll-area">
            {relatedProducts.map((rel) => {
              const rv = rel.Variants[0];
              const relPrice = rv?.sale_price ?? rv?.price ?? 0;
              return (
                <div
                  key={rel.Product_Information.item_group_id}
                  onClick={() =>
                    openProductDetail(rel.Product_Information.item_group_id)
                  }
                  className="w-[126px] shrink-0 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <div className="squareImage w-full rounded-[16px] bg-white border border-black/[0.04] mb-1.5">
                    <ProductImage
                      src={rv?.image_link}
                      alt={rel.Product_Information.title}
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <div className="px-0.5 space-y-0.5">
                    <h4 className="text-[13px] font-semibold text-[#1C1C1E] leading-tight truncate">
                      {rel.Product_Information.title}
                    </h4>
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <span className="text-[14px] font-bold text-[#1C1C1E]">
                        <PriceText amount={relPrice} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
