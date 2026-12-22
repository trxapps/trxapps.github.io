import { Check, Clock, Copy, MessageCircle, Truck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PriceText, ProductImage } from '../components/common/StorePrimitives';
import { useStore } from '../context/StoreContext';

export function OrderDetailPage() {
  const navigate = useNavigate();
  const { selectedOrder, openProductDetail, showToast } = useStore();

  if (!selectedOrder) {
    return (
      <div className="px-6 pt-16 pb-10 text-center space-y-4">
        <h2 className="text-[20px] font-bold text-[#1C1C1E]">
          Order Not Found
        </h2>
        <p className="text-[14px] text-[#8E8E93]">
          Order history is unavailable or the order ID could not be found.
        </p>
        <button
          onClick={() => navigate('/profile')}
          className="px-6 py-3 rounded-full bg-[#007AFF] text-white text-[15px] font-semibold cursor-pointer"
        >
          View Profile & Orders
        </button>
      </div>
    );
  }

  const whatsappNumber = '15554861783';
  const whatsappMessage = [
    'Payment confirmation request',
    'Order: ' + selectedOrder.id,
    'Payment method: ' + selectedOrder.paymentMethod,
    'Total: RM ' + selectedOrder.total.toFixed(2)
  ].join('\\n');
  const whatsappUrl = 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent(whatsappMessage);

  return (
    <div className="px-4 pt-3 pb-8 space-y-5">
      {/* Status Banner */}
      <div className="bg-white rounded-[24px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[12px] text-[#8E8E93]">
              Date: {selectedOrder.date}
            </span>
            <div className="flex items-center gap-2">
              <h2 className="text-[20px] font-bold text-[#1C1C1E] tabular-nums">
                {selectedOrder.id}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(selectedOrder.id);
                  }
                  showToast('Order ID copied');
                }}
                className="p-1 rounded-lg bg-[#F2F2F7] text-[#8E8E93] active:text-[#1C1C1E] cursor-pointer"
                aria-label="Copy Order ID"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <span className="text-[13px] font-bold text-[#007AFF]">
            {selectedOrder.status}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[12px] text-[#3A3A3C] bg-[#F2F2F7] px-3 py-2 rounded-xl">
          <Truck className="w-4 h-4 text-[#007AFF] shrink-0" />
          <span className="truncate">{selectedOrder.shippingAddress}</span>
        </div>
      </div>

      {/* Manual Payment Confirmation */}
      <div className="rounded-[22px] p-4 bg-[#E8F7EE] border border-[#34C759]/20 space-y-3">
        <div className="flex items-start gap-3">
          <MessageCircle className="w-5 h-5 text-[#248A3D] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[14px] font-bold text-[#1C1C1E]">Payment confirmation pending</h3>
            <p className="text-[13px] text-[#3A3A3C] mt-1">Send your order details to the admin on WhatsApp. Payment will be confirmed manually.</p>
          </div>
        </div>
        <a href={whatsappUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 w-full rounded-full bg-[#25D366] text-white py-3 text-[14px] font-bold">
          <MessageCircle className="w-4 h-4" /> Contact admin on WhatsApp
        </a>
      </div>

      {/* Timeline */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2">
          Delivery Status
        </h3>
        <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-4">
          {selectedOrder.timeline.map((step, idx) => {
            const isLast = idx === selectedOrder.timeline.length - 1;
            return (
              <div key={step.title} className="relative flex gap-3.5">
                {!isLast && (
                  <div
                    className={`absolute left-[11px] top-6 bottom-[-16px] w-[2px] ${
                      step.done ? 'bg-[#34C759]' : 'bg-[#E5E5EA]'
                    }`}
                  />
                )}
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 ${
                    step.done
                      ? 'bg-[#34C759] text-white'
                      : 'bg-[#F2F2F7] border-2 border-[#C7C7CC] text-[#8E8E93]'
                  }`}
                >
                  {step.done ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                </div>
                <div>
                  <p
                    className={`text-[14px] font-semibold ${
                      step.done ? 'text-[#1C1C1E]' : 'text-[#8E8E93]'
                    }`}
                  >
                    {step.title}
                  </p>
                  <p className="text-[12px] text-[#8E8E93]">{step.time}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Items Purchased */}
      <div>
        <h3 className="text-[13px] font-semibold text-[#8E8E93] px-1 mb-2">
          Items Purchased
        </h3>
        <div className="bg-white rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] divide-y divide-[#E5E5EA]/70">
          {selectedOrder.items.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => openProductDetail(item.itemGroupId)}
              className="w-full p-3.5 flex items-center gap-3 text-left active:bg-[#F2F2F7] cursor-pointer"
            >
              <div className="squareImage w-14 rounded-2xl bg-white border border-black/[0.04] shrink-0">
                <ProductImage
                  src={item.image_link || item.image}
                  alt={item.title}
                  className="w-full h-full object-contain object-center"
                />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                  {item.title}
                </h4>
                <p className="text-[12px] text-[#8E8E93] tabular-nums">
                  {item.color} · {item.size} · Qty {item.quantity}
                </p>
              </div>
              <span className="text-[14px] font-bold text-[#1C1C1E] tabular-nums">
                <PriceText
                  amount={item.unitPrice * item.quantity}
                  decimals={2}
                />
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Digital Receipt */}
      <div className="bg-white rounded-[22px] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] space-y-2 text-[13px] tabular-nums">
        <div className="flex justify-between gap-3">
          <span className="text-[#8E8E93]">Payment</span>
          <span className="font-semibold text-[#1C1C1E] text-right">
            {selectedOrder.paymentMethod}
          </span>
        </div>
        {selectedOrder.deliveryMethod && (
          <div className="flex justify-between gap-3">
            <span className="text-[#8E8E93]">Delivery</span>
            <span className="text-[#1C1C1E] text-right">
              {selectedOrder.deliveryMethod}
            </span>
          </div>
        )}
        {selectedOrder.orderNote && (
          <div className="flex justify-between gap-3">
            <span className="text-[#8E8E93]">Note</span>
            <span className="text-[#1C1C1E] text-right">
              {selectedOrder.orderNote}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-[#8E8E93]">Subtotal</span>
          <span className="text-[#1C1C1E]">
            <PriceText amount={selectedOrder.subtotal} decimals={2} />
          </span>
        </div>
        {selectedOrder.discount && selectedOrder.discount > 0 ? (
          <div className="flex justify-between text-[#248A3D]">
            <span>Voucher Discount</span>
            <span>
              -<PriceText amount={selectedOrder.discount} decimals={2} />
            </span>
          </div>
        ) : null}
        <div className="flex justify-between">
          <span className="text-[#8E8E93]">Shipping</span>
          <span className="text-[#1C1C1E]">
            {selectedOrder.shipping === 0 ? (
              'FREE'
            ) : (
              <PriceText amount={selectedOrder.shipping} decimals={2} />
            )}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#8E8E93]">Tax</span>
          <span className="text-[#1C1C1E]">
            <PriceText amount={selectedOrder.tax} decimals={2} />
          </span>
        </div>
        <div className="pt-2 border-t border-[#E5E5EA] flex justify-between items-baseline">
          <span className="text-[15px] font-bold text-[#1C1C1E]">
            Total Paid
          </span>
          <span className="text-[18px] font-extrabold text-[#1C1C1E]">
            <PriceText amount={selectedOrder.total} decimals={2} />
          </span>
        </div>
      </div>
    </div>
  );
}
