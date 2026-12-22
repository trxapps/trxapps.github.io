import {
  Banknote,
  Check,
  ChevronRight,
  Landmark,
  QrCode,
  ShieldCheck,
  Truck,
  Wallet,
  Zap
} from 'lucide-react';
import { PriceText, ProductImage } from '../components/common/StorePrimitives';
import { PAYMENT_METHODS } from '../constants/storeData';
import { useStore } from '../context/StoreContext';
import { DeliverySpeed } from '../types/store';

export function CheckoutPage() {
  const {
    cartCount,
    cart,
    shippingForm,
    setShippingForm,
    deliverySpeed,
    setDeliverySpeed,
    cartSubtotal,
    appliedVoucherCode,
    paymentMethod,
    paymentChannel,
    setActiveBottomSheet,
    orderNote,
    setOrderNote,
    promoDiscount,
    shippingFee,
    taxAmount,
    cartTotal
  } = useStore();

  const activeMethod =
    PAYMENT_METHODS.find((m) => m.id === paymentMethod) || PAYMENT_METHODS[0];
  const MethodIcon =
    activeMethod.icon === 'cash'
      ? Banknote
      : activeMethod.icon === 'online_banking'
      ? Landmark
      : activeMethod.icon === 'ewallet'
      ? Wallet
      : QrCode;

  return (
    <div className="px-4 pt-3 pb-8 space-y-5">
      {/* Brief Order Summary */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2 tabular-nums">
          Order Summary ({cartCount} Items)
        </h3>
        <div className="bg-white rounded-[22px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70">
          {cart.map((item) => (
            <div
              key={item.key}
              className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-[13px]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="squareImage w-12 rounded-xl bg-white border border-black/[0.04] shrink-0">
                  <ProductImage
                    src={item.image_link || item.image}
                    alt={item.title}
                    className="w-full h-full object-contain object-center"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[#1C1C1E] font-medium truncate">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[#8E8E93] truncate tabular-nums">
                    {item.color} · {item.size} · Qty {item.quantity}
                  </p>
                </div>
              </div>
              <span className="font-bold text-[#1C1C1E] shrink-0 tabular-nums">
                <PriceText
                  amount={item.unitPrice * item.quantity}
                  decimals={2}
                />
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Shipping Address Form */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2">
          Shipping Address
        </h3>
        <div className="bg-white rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70">
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label
              htmlFor="checkout-fullname"
              className="text-[13px] font-medium text-[#8E8E93] w-20"
            >
              Recipient
            </label>
            <input
              id="checkout-fullname"
              type="text"
              value={shippingForm.fullName}
              onChange={(e) =>
                setShippingForm({ ...shippingForm, fullName: e.target.value })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label
              htmlFor="checkout-phone"
              className="text-[13px] font-medium text-[#8E8E93] w-20"
            >
              Phone
            </label>
            <input
              id="checkout-phone"
              type="tel"
              value={shippingForm.phone}
              onChange={(e) =>
                setShippingForm({ ...shippingForm, phone: e.target.value })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label
              htmlFor="checkout-address"
              className="text-[13px] font-medium text-[#8E8E93] w-20"
            >
              Address
            </label>
            <input
              id="checkout-address"
              type="text"
              value={shippingForm.address}
              onChange={(e) =>
                setShippingForm({ ...shippingForm, address: e.target.value })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <label
              htmlFor="checkout-city"
              className="text-[13px] font-medium text-[#8E8E93] w-20"
            >
              City / ZIP
            </label>
            <input
              id="checkout-city"
              type="text"
              value={shippingForm.city}
              onChange={(e) =>
                setShippingForm({ ...shippingForm, city: e.target.value })
              }
              className="flex-1 text-right text-[14px] font-medium text-[#1C1C1E] focus:outline-none bg-transparent"
            />
          </div>
        </div>
      </div>

      {/* Delivery Method */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2">
          Delivery Method
        </h3>
        <div className="bg-white rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70">
          {[
            {
              id: 'standard' as DeliverySpeed,
              title: 'Standard Delivery',
              sub: '1–3 business days',
              fee: 52,
              icon: Truck
            },
            {
              id: 'express' as DeliverySpeed,
              title: 'Express Same-Day Courier',
              sub: 'Delivered within 4 hours',
              fee: 52,
              icon: Zap
            }
          ].map((opt) => {
            const selected = deliverySpeed === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDeliverySpeed(opt.id)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#F2F2F7] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-[#007AFF] text-white'
                        : 'bg-[#F2F2F7] text-[#1C1C1E]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#1C1C1E]">
                      {opt.title}
                    </p>
                    <p className="text-[12px] text-[#8E8E93]">{opt.sub}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[13px] font-bold text-[#1C1C1E] tabular-nums">
                    {opt.fee === 0 ? (
                      <span className="text-[#34C759]">FREE</span>
                    ) : (
                      <PriceText amount={opt.fee} decimals={2} />
                    )}
                  </span>
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                      selected
                        ? 'bg-[#007AFF] border-[#007AFF] text-white'
                        : 'border-[#C7C7CC]'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 stroke-[3]" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Payment Method (Triggers BottomSheet) */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2">
          Payment Method
        </h3>
        <button
          type="button"
          onClick={() => setActiveBottomSheet('paymentMethods')}
          className="w-full bg-white rounded-[22px] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] flex items-center justify-between gap-3 text-left active:bg-[#F2F2F7] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0">
              <MethodIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#1C1C1E] truncate">
                {activeMethod.title}
              </p>
              <p className="text-[12px] text-[#8E8E93] truncate">
                {paymentChannel || activeMethod.subtitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[#007AFF] text-[13px] font-semibold shrink-0">
            <span>Select</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Order Note */}
      <div className="bg-white rounded-[22px] px-4 py-3 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04]">
        <label
          htmlFor="checkout-note"
          className="block text-[12px] font-semibold text-[#8E8E93] mb-1"
        >
          Delivery Note (Optional)
        </label>
        <input
          id="checkout-note"
          type="text"
          value={orderNote}
          onChange={(e) => setOrderNote(e.target.value)}
          placeholder="Leave at lobby, call upon arrival..."
          className="w-full text-[14px] text-[#1C1C1E] placeholder-[#C7C7CC] focus:outline-none bg-transparent"
        />
      </div>

      {/* Billing Summary */}
      <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2 tabular-nums">
        <div className="flex justify-between text-[14px] text-[#8E8E93]">
          <span>Subtotal</span>
          <span className="text-[#1C1C1E] font-medium">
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
          <span>Shipping</span>
          <span className="text-[#34C759] font-semibold">
            {shippingFee === 0 ? (
              'FREE'
            ) : (
              <PriceText amount={shippingFee} decimals={2} />
            )}
          </span>
        </div>
        <div className="pt-2.5 border-t border-[#E5E5EA] flex justify-between items-baseline">
          <span className="text-[16px] font-bold text-[#1C1C1E]">
            Total Due
          </span>
          <span className="text-[20px] font-extrabold text-[#1C1C1E]">
            <PriceText amount={cartTotal} decimals={2} />
          </span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#8E8E93]">
        <ShieldCheck className="w-4 h-4 text-[#34C759]" />
        <span>End-to-end encrypted transaction</span>
      </div>
    </div>
  );
}
