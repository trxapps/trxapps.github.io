import {
  Banknote,
  Check,
  ChevronLeft,
  Heart,
  Landmark,
  QrCode,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import { AVAILABLE_VOUCHERS, PAYMENT_METHODS } from '../../constants/storeData';
import { useStore } from '../../context/StoreContext';
import { SortOption } from '../../types/store';
import { formatDisplayLabel } from '../../utils/productMapper';
import { PriceText, ProductImage } from '../common/StorePrimitives';

export function BottomSheetContent() {
  const {
    activeBottomSheet,
    setActiveBottomSheet,
    selectedBrand,
    setSelectedBrand,
    sortBy,
    setSortBy,
    inStockOnly,
    setInStockOnly,
    brands,
    notifications,
    setNotifications,
    selectedProduct,
    activeVariant,
    paymentMethod,
    setPaymentMethod,
    paymentChannel,
    setPaymentChannel,
    savedProducts,
    openProductDetail,
    toggleWishlist,
    appliedVoucherCode,
    cart,
    setPromoCodeInput,
    showToast,
    applyVoucherCode,
    shippingForm,
    setShippingForm
  } = useStore();

  if (activeBottomSheet === 'filters') {
    return (
      <>
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#1C1C1E]">
            Filter & Sort
          </h3>
          <button
            onClick={() => {
              setSelectedBrand('All');
              setSortBy('featured');
              setInStockOnly(false);
            }}
            className="text-[14px] font-semibold text-[#007AFF] cursor-pointer"
          >
            Reset
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-[12px] font-semibold text-[#8E8E93]">
            Sort by Price
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'featured' as SortOption, label: 'Default' },
              { id: 'price_asc' as SortOption, label: 'Lowest' },
              { id: 'price_desc' as SortOption, label: 'Highest' }
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setSortBy(opt.id)}
                className={`py-2.5 rounded-xl text-[13px] font-semibold border cursor-pointer ${
                  sortBy === opt.id
                    ? 'bg-[#007AFF] text-white border-[#007AFF]'
                    : 'bg-white text-[#1C1C1E] border-black/[0.05]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setInStockOnly((v) => !v)}
          className="w-full bg-white rounded-2xl p-3.5 border border-black/[0.05] flex items-center justify-between cursor-pointer"
        >
          <span className="text-[14px] font-semibold text-[#1C1C1E]">
            In Stock Items Only
          </span>
          <div
            className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              inStockOnly
                ? 'bg-[#34C759] justify-end'
                : 'bg-[#E5E5EA] justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
          </div>
        </button>

        <div className="space-y-2">
          <p className="text-[12px] font-semibold text-[#8E8E93]">
            Filter by Brand
          </p>
          <div className="flex flex-wrap gap-2">
            {brands.map((b) => (
              <button
                key={b}
                onClick={() => setSelectedBrand(b)}
                className={`px-3.5 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
                  selectedBrand === b
                    ? 'bg-[#1C1C1E] text-white'
                    : 'bg-white text-[#1C1C1E]'
                }`}
              >
                {formatDisplayLabel(b)}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => setActiveBottomSheet(null)}
          className="w-full py-3.5 rounded-full bg-[#007AFF] text-white text-[15px] font-bold mt-2 cursor-pointer"
        >
          Apply Filters
        </button>
      </>
    );
  }

  if (activeBottomSheet === 'notifications') {
    return (
      <>
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#1C1C1E]">
            Notifications
          </h3>
          <button
            onClick={() =>
              setNotifications((prev) =>
                prev.map((n) => ({ ...n, unread: false }))
              )
            }
            className="text-[13px] font-semibold text-[#007AFF] cursor-pointer"
          >
            Mark as Read
          </button>
        </div>
        <div className="bg-white rounded-2xl overflow-hidden divide-y divide-[#E5E5EA]/70">
          {notifications.map((n) => (
            <div key={n.id} className="p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-bold text-[#1C1C1E]">
                  {n.title}
                </span>
                <span className="text-[11px] text-[#8E8E93]">{n.time}</span>
              </div>
              <p className="text-[13px] text-[#3A3A3C]">{n.body}</p>
            </div>
          ))}
        </div>
      </>
    );
  }

  if (activeBottomSheet === 'productSpecs' && selectedProduct) {
    return (
      <>
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#1C1C1E]">
            Product Schema Attributes
          </h3>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-white rounded-2xl overflow-hidden divide-y divide-[#E5E5EA]/70 text-[13px]">
          <div className="p-3.5 flex justify-between gap-2">
            <span className="text-[#8E8E93]">Group ID</span>
            <span className="font-semibold text-[#1C1C1E] truncate">
              {selectedProduct.Product_Information.item_group_id}
            </span>
          </div>
          <div className="p-3.5 flex justify-between gap-2">
            <span className="text-[#8E8E93]">Brand</span>
            <span className="font-semibold text-[#1C1C1E]">
              {formatDisplayLabel(selectedProduct.Product_Information.brand)}
            </span>
          </div>
          <div className="p-3.5 flex justify-between gap-2">
            <span className="text-[#8E8E93]">Product Type</span>
            <span className="font-semibold text-[#1C1C1E] text-right">
              {formatDisplayLabel(
                selectedProduct.Product_Information.product_type
              )}
            </span>
          </div>
          {selectedProduct.Product_Information.google_product_category && (
            <div className="p-3.5 flex justify-between gap-2">
              <span className="text-[#8E8E93] shrink-0">Category</span>
              <span className="font-semibold text-[#1C1C1E] text-right">
                {selectedProduct.Product_Information.google_product_category}
              </span>
            </div>
          )}
          <div className="p-3.5 flex justify-between gap-2">
            <span className="text-[#8E8E93]">Availability</span>
            <span className="font-semibold text-[#34C759]">
              {selectedProduct.Product_Status.availability}
            </span>
          </div>
          <div className="p-3.5 flex justify-between gap-2">
            <span className="text-[#8E8E93]">Stock Qty</span>
            <span className="font-semibold text-[#1C1C1E] tabular-nums">
              {(() => {
                const qty =
                  activeVariant?.quantity_to_sell_on_facebook ??
                  selectedProduct.Product_Status.quantity_to_sell_on_facebook;
                return qty !== null && qty !== undefined
                  ? `${qty} units`
                  : 'Not specified';
              })()}
            </span>
          </div>
        </div>
      </>
    );
  }

  if (activeBottomSheet === 'paymentMethods') {
    return (
      <>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[18px] font-bold text-[#1C1C1E]">
              Payment Method
            </h3>
            <p className="text-[12px] text-[#8E8E93]">
              Choose a payment method for your order
            </p>
          </div>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {PAYMENT_METHODS.map((m) => {
            const selected = paymentMethod === m.id;
            const MethodIcon =
              m.icon === 'cash'
                ? Banknote
                : m.icon === 'online_banking'
                ? Landmark
                : m.icon === 'ewallet'
                ? Wallet
                : QrCode;

            return (
              <div
                key={m.id}
                className={`bg-white rounded-2xl border transition-all overflow-hidden ${
                  selected
                    ? 'border-[#007AFF] ring-1 ring-[#007AFF]/20'
                    : 'border-black/[0.05]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (paymentMethod !== m.id || !m.channels.includes(paymentChannel)) {
                      setPaymentChannel(m.channels[0] || '');
                    }
                    setPaymentMethod(m.id);
                    setActiveBottomSheet('paymentOptions');
                  }}
                  className="w-full p-3.5 flex items-center justify-between gap-3 text-left active:bg-[#F2F2F7] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[#F2F2F7] text-[#1C1C1E]'
                      }`}
                    >
                      <MethodIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#1C1C1E] leading-snug">
                        {m.title}
                      </p>
                      <p className="text-[12px] text-[#8E8E93] truncate">
                        {m.subtitle}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 ${
                      selected
                        ? 'bg-[#007AFF] border-[#007AFF] text-white'
                        : 'border-[#C7C7CC]'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                </button>

              </div>
            );
          })}
        </div>

      </>
    );
  }

  if (activeBottomSheet === 'paymentOptions') {
    const activeMethod = PAYMENT_METHODS.find((method) => method.id === paymentMethod) || PAYMENT_METHODS[0];

    return (
      <>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveBottomSheet('paymentMethods')}
              className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Back to payment methods"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h3 className="text-[18px] font-bold text-[#1C1C1E] truncate">
                {activeMethod.title}
              </h3>
              <p className="text-[12px] text-[#8E8E93]">
                Choose a payment option
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {activeMethod.channels.map((option) => {
            const selected = paymentChannel === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setPaymentChannel(option);
                  setActiveBottomSheet(null);
                }}
                className={`w-full bg-white rounded-2xl p-3.5 border flex items-center justify-between gap-3 text-left transition-all ${
                  selected
                    ? 'border-[#007AFF] ring-1 ring-[#007AFF]/20'
                    : 'border-black/[0.05]'
                }`}
              >
                <span className="text-[14px] font-semibold text-[#1C1C1E]">
                  {option}
                </span>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 ${
                    selected
                      ? 'bg-[#007AFF] border-[#007AFF] text-white'
                      : 'border-[#C7C7CC]'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  if (activeBottomSheet === 'savedItems') {
    return (
      <>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[18px] font-bold text-[#1C1C1E]">
              Saved Items ({savedProducts.length})
            </h3>
            <p className="text-[12px] text-[#8E8E93]">
              Products saved to your wishlist
            </p>
          </div>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {savedProducts.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center space-y-2">
            <Heart className="w-7 h-7 text-[#8E8E93] mx-auto" />
            <p className="text-[14px] font-semibold text-[#1C1C1E]">
              No saved items yet
            </p>
            <p className="text-[12px] text-[#8E8E93]">
              Tap the heart icon on any product to save it here.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl overflow-hidden divide-y divide-[#E5E5EA]/70">
            {savedProducts.map((prod) => {
              const v = prod.Variants[0];
              const gid = prod.Product_Information.item_group_id;
              const price = v?.sale_price ?? v?.price ?? 0;
              return (
                <div key={gid} className="p-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBottomSheet(null);
                      openProductDetail(gid);
                    }}
                    className="squareImage w-14 rounded-xl bg-white border border-black/[0.04] shrink-0 cursor-pointer"
                  >
                    <ProductImage
                      src={v?.image_link}
                      alt={prod.Product_Information.title}
                      className="w-full h-full object-contain object-center"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBottomSheet(null);
                      openProductDetail(gid);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                      {prod.Product_Information.title}
                    </p>
                    <p className="text-[13px] font-bold text-[#007AFF] tabular-nums">
                      <PriceText amount={price} />
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => toggleWishlist(gid, e)}
                    className="w-8 h-8 rounded-full bg-[#F2F2F7] flex items-center justify-center text-[#FF3B30] cursor-pointer shrink-0"
                    aria-label="Remove from Wishlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  }

  if (activeBottomSheet === 'vouchers') {
    return (
      <>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[18px] font-bold text-[#1C1C1E]">
              Available Vouchers
            </h3>
            <p className="text-[12px] text-[#8E8E93]">
              Tap a voucher to apply it to your cart
            </p>
          </div>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {AVAILABLE_VOUCHERS.map((voucher) => {
            const isApplied = appliedVoucherCode === voucher.code;
            return (
              <div
                key={voucher.code}
                className={`bg-white rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
                  isApplied
                    ? 'border-[#007AFF] ring-1 ring-[#007AFF]/20'
                    : 'border-black/[0.05]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] font-bold text-[#007AFF]">
                      {voucher.code}
                    </span>
                    <span className="text-[14px] font-bold text-[#1C1C1E] truncate">
                      {voucher.title}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#8E8E93]">
                    {voucher.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (cart.length === 0) {
                      if (navigator.clipboard) {
                        navigator.clipboard.writeText(voucher.code);
                      }
                      setPromoCodeInput(voucher.code);
                      showToast(`Code ${voucher.code} copied`);
                      setActiveBottomSheet(null);
                    } else {
                      applyVoucherCode(voucher.code);
                      setActiveBottomSheet(null);
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-bold shrink-0 cursor-pointer ${
                    isApplied
                      ? 'bg-[#34C759]/15 text-[#248A3D]'
                      : 'bg-[#007AFF] text-white'
                  }`}
                >
                  {isApplied
                    ? 'Applied'
                    : cart.length === 0
                    ? 'Copy'
                    : 'Apply'}
                </button>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  if (activeBottomSheet === 'editAddress') {
    return (
      <>
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#1C1C1E]">
            Edit Shipping Address
          </h3>
          <button
            onClick={() => setActiveBottomSheet(null)}
            className="w-8 h-8 rounded-full bg-[#E5E5EA] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white rounded-2xl overflow-hidden divide-y divide-[#E5E5EA]/70 border border-black/[0.04]">
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label className="text-[13px] font-medium text-[#8E8E93] w-20">
              Recipient
            </label>
            <input
              type="text"
              value={shippingForm.fullName}
              onChange={(e) =>
                setShippingForm({
                  ...shippingForm,
                  fullName: e.target.value
                })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label className="text-[13px] font-medium text-[#8E8E93] w-20">
              Phone
            </label>
            <input
              type="tel"
              value={shippingForm.phone}
              onChange={(e) =>
                setShippingForm({
                  ...shippingForm,
                  phone: e.target.value
                })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label className="text-[13px] font-medium text-[#8E8E93] w-20">
              Address
            </label>
            <input
              type="text"
              value={shippingForm.address}
              onChange={(e) =>
                setShippingForm({
                  ...shippingForm,
                  address: e.target.value
                })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label className="text-[13px] font-medium text-[#8E8E93] w-20">
              City / ZIP
            </label>
            <input
              type="text"
              value={shippingForm.city}
              onChange={(e) =>
                setShippingForm({
                  ...shippingForm,
                  city: e.target.value
                })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveBottomSheet(null);
            showToast('Shipping address saved');
          }}
          className="w-full py-3.5 rounded-full bg-[#007AFF] text-white text-[15px] font-bold mt-1 cursor-pointer"
        >
          Save Address
        </button>
      </>
    );
  }

  return null;
}
