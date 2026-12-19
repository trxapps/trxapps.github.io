import React from 'react';
import { Heart } from 'lucide-react';
import { MappedProduct } from '../../types/store';
import { PriceText, ProductImage } from './StorePrimitives';

interface ProductCardProps {
  product: MappedProduct;
  isWished: boolean;
  onSelect: (groupId: string) => void;
  onToggleWishlist: (
    groupId: string,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => void;
}

export function ProductCard({
  product,
  isWished,
  onSelect,
  onToggleWishlist
}: ProductCardProps) {
  const v = product.Variants[0];
  const groupId = product.Product_Information.item_group_id;
  const price = v?.sale_price ?? v?.price ?? 0;

  return (
    <div
      onClick={() => onSelect(groupId)}
      className="mb-[16px] flex flex-col justify-between active:scale-[0.98] transition-transform cursor-pointer"
    >
      <div className="min-w-0">
        <div className="square-image relative w-full rounded-[20px] bg-[#E5E5EA]/70 border border-black/[0.04] mb-2">
          <ProductImage
            src={v?.image_link}
            alt={product.Product_Information.title}
            className="w-full h-full object-cover object-center"
          />

          {v?.sale_price !== null && v?.sale_price !== undefined && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FF3B30] text-white">
              SALE
            </span>
          )}

          <button
            onClick={(e) => onToggleWishlist(groupId, e)}
            className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center shadow-2xs active:scale-90 transition-transform cursor-pointer"
            aria-label="Save to Wishlist"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                isWished ? 'fill-[#FF3B30] text-[#FF3B30]' : 'text-[#1C1C1E]'
              }`}
            />
          </button>
        </div>

        <div className="px-0.5 space-y-0.5">
          <h4 className="text-[14px] font-semibold text-[#1C1C1E] leading-tight truncate">
            {product.Product_Information.title}
          </h4>

          <div className="flex items-baseline gap-1.5 tabular-nums flex-wrap">
            <span className="text-[15px] font-bold text-[#1C1C1E]">
              <PriceText amount={price} />
            </span>
            {v?.sale_price !== null && v?.sale_price !== undefined && (
              <span className="text-[12px] text-[#8E8E93] line-through">
                <PriceText amount={v.price} />
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
