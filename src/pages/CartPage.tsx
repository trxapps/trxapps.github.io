import { Minus, Plus, ShoppingBag, Tag, Trash2, Truck } from 'lucide-react';
import { PriceText, ProductImage } from '../components/common/StorePrimitives';
import { useStore } from '../context/StoreContext';

export function CartPage() {
  const {
    cart,
    setCart,
    cartCount,
    cartSubtotal,
    promoDiscount,
    discountedSubtotal,
    shippingFee,
    switchMainTab,
    openProductDetail,
    updateCartQty,
    removeCartItem,
    setActiveDialog,
    setActiveBottomSheet,
    promoCodeInput,
    setPromoCodeInput,
    appliedVoucherCode,
    setAppliedVoucherCode,
    applyVoucherCode,
    showToast
  } = useStore();

  if (cart.length === 0) {
    return (
      <div className="px-6 pt-16 pb-10 text-center space-y-4">
        <div className="w-20 h-20 rounded-full bg-white shadow-xs flex items-center justify-center mx-auto">
          <ShoppingBag className="w-9 h-9 text-[#8E8E93]" />
        </div>
        <h2 className="text-[20px] font-bold text-[#1C1C1E]">
          Your Cart is Empty
        </h2>
        <p className="text-[14px] text-[#8E8E93] max-w-[260px] mx-auto">
          Select products from the catalog to start shopping.
        </p>
        <button
          onClick={() => switchMainTab('shop')}
          className="px-6 py-3 rounded-full bg-[#007AFF] text-white text-[15px] font-semibold shadow-xs active:scale-95 transition-transform cursor-pointer"
        >
          Browse Catalog
        </button>
      </div>
    );
  }

  const freeShippingThreshold = 500;
  const remainingForFreeShipping = Math.max(
    0,
    freeShippingThreshold - cartSubtotal
  );
  const shippingProgress = Math.min(
    100,
    Math.round((cartSubtotal / freeShippingThreshold) * 100)
  );

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      {/* Free Shipping Progress Banner */}
      <div className="bg-white rounded-[20px] p-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2">
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-1.5 font-semibold text-[#1C1C1E]">
            <Truck className="w-4 h-4 text-[#007AFF] shrink-0" />
            {remainingForFreeShipping === 0 ? (
              <span className="text-[#248A3D]">
                Free Express Shipping unlocked!
              </span>
            ) : (
              <span>
                Add <PriceText amount={remainingForFreeShipping} decimals={2} />{' '}
                for Free Shipping
              </span>
            )}
          </div>
          <span className="text-[#8E8E93] font-semibold tabular-nums">
            {shippingProgress}%
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#E5E5EA] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              remainingForFreeShipping === 0 ? 'bg-[#34C759]' : 'bg-[#007AFF]'
            }`}
            style={{ width: `${shippingProgress}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between px-1">
        <span className="text-[13px] font-semibold text-[#8E8E93] tabular-nums">
          Items ({cartCount})
        </span>
        <button
          onClick={() =>
            setActiveDialog({
              title: 'Clear Cart?',
              message: 'All items in your shopping cart will be removed.',
              confirmLabel: 'Clear',
              destructive: true,
              onConfirm: () => {
                setCart([]);
                setAppliedVoucherCode(null);
                setPromoCodeInput('');
                showToast('Cart has been cleared');
              }
            })
          }
          className="text-[13px] font-semibold text-[#FF3B30] flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" /> Clear All
        </button>
      </div>

      {/* Cart Items List */}
      <div className="bg-white rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70">
        {cart.map((item) => (
          <div key={item.key} className="p-3.5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => openProductDetail(item.itemGroupId)}
              className="squareImage w-16 rounded-2xl bg-white border border-black/[0.04] shrink-0 cursor-pointer"
            >
              <ProductImage
                src={item.image_link || item.image}
                alt={item.title}
                className="w-full h-full object-contain object-center"
              />
            </button>
            <div
              onClick={() => openProductDetail(item.itemGroupId)}
              className="flex-1 min-w-0 cursor-pointer"
            >
              <p className="text-[11px] font-semibold text-[#007AFF]">
                {item.brand}
              </p>
              <h4 className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                {item.title}
              </h4>
              <p className="text-[12px] text-[#8E8E93]">
                {item.color} · {item.size}
              </p>
              <p className="text-[14px] font-bold text-[#1C1C1E] mt-0.5 tabular-nums">
                <PriceText
                  amount={item.unitPrice * item.quantity}
                  decimals={2}
                />
              </p>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => removeCartItem(item.key)}
                className="text-[#8E8E93] hover:text-[#FF3B30] p-1 cursor-pointer"
                aria-label="Remove item"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center bg-[#F2F2F7] rounded-full p-1 border border-black/[0.04]">
                <button
                  onClick={() => updateCartQty(item.key, -1)}
                  className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#1C1C1E] shadow-2xs active:scale-90 cursor-pointer"
                  aria-label="Decrease"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-[13px] font-bold text-[#1C1C1E] tabular-nums">
                  {item.quantity}
                </span>
                <button
                  onClick={() => updateCartQty(item.key, 1)}
                  className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#1C1C1E] shadow-2xs active:scale-90 cursor-pointer"
                  aria-label="Increase"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Promo / Voucher Code Card */}
      <div className="bg-white rounded-[22px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-bold text-[#1C1C1E] flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-[#007AFF]" /> Promo Voucher
          </span>
          <button
            type="button"
            onClick={() => setActiveBottomSheet('vouchers')}
            className="text-[12px] font-semibold text-[#007AFF] cursor-pointer"
          >
            View Vouchers
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={promoCodeInput}
            onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
            placeholder="Enter code (e.g. ISTORE10)"
            className="flex-1 h-[38px] px-3 rounded-xl bg-[#F2F2F7] text-[13px] font-semibold text-[#1C1C1E] placeholder-[#8E8E93] focus:outline-none uppercase"
          />
          {appliedVoucherCode ? (
            <button
              type="button"
              onClick={() => {
                setAppliedVoucherCode(null);
                setPromoCodeInput('');
                showToast('Voucher removed');
              }}
              className="h-[38px] px-4 rounded-xl bg-[#FF3B30]/10 text-[#FF3B30] text-[13px] font-bold cursor-pointer"
            >
              Remove
            </button>
          ) : (
            <button
              type="button"
              onClick={() => applyVoucherCode(promoCodeInput)}
              className="h-[38px] px-4 rounded-xl bg-[#1C1C1E] text-white text-[13px] font-bold cursor-pointer"
            >
              Apply
            </button>
          )}
        </div>
      </div>

      {/* Estimated Summary */}
      <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2 tabular-nums">
        <div className="flex justify-between text-[14px] text-[#8E8E93]">
          <span>Subtotal ({cartCount} items)</span>
          <span className="font-semibold text-[#1C1C1E]">
            <PriceText amount={cartSubtotal} decimals={2} />
          </span>
        </div>
        {promoDiscount > 0 && (
          <div className="flex justify-between text-[14px] text-[#248A3D]">
            <span>Voucher ({appliedVoucherCode})</span>
            <span className="font-semibold">
              -<PriceText amount={promoDiscount} decimals={2} />
            </span>
          </div>
        )}
        <div className="flex justify-between text-[14px] text-[#8E8E93]">
          <span>Estimated Shipping</span>
          <span className="font-semibold text-[#34C759]">
            {shippingFee === 0 ? (
              'FREE'
            ) : (
              <PriceText amount={shippingFee} decimals={2} />
            )}
          </span>
        </div>
        <div className="pt-2 border-t border-[#E5E5EA] flex justify-between items-baseline">
          <span className="text-[15px] font-bold text-[#1C1C1E]">
            Estimated Total
          </span>
          <span className="text-[20px] font-extrabold text-[#1C1C1E]">
            <PriceText
              amount={discountedSubtotal + shippingFee}
              decimals={2}
            />
          </span>
        </div>
      </div>
    </div>
  );
}
