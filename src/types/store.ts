export interface ProductVariant {
  id: string;
  color: string;
  size: string;
  price: number;
  sale_price: number | null;
  sale_price_effective_date: string | null;
  image_link: string;
  additional_image_link: string[];
  quantity_to_sell_on_facebook?: number | null;
}

export interface MappedProduct {
  Product_Information: {
    item_group_id: string;
    title: string;
    description: string;
    brand: string;
    product_type: string;
    google_product_category: string | null;
    fb_product_category: string | null;
  };
  Product_Status: {
    availability: string;
    condition: string;
    quantity_to_sell_on_facebook: number | null;
  };
  Product_Link: {
    link: string;
  };
  Product_Labels: {
    custom_label_0: string | null;
    custom_label_1: string | null;
    custom_label_2: string | null;
    custom_label_3: string | null;
    custom_label_4: string | null;
  };
  Variants: ProductVariant[];
}

export interface RawProductVariant {
  id?: string;
  color?: string | null;
  image_link?: string | null;
  additional_image_link?: string[] | null;
  size?: string | null;
  price?: number | string | null;
  sale_price?: number | string | null;
  sale_price_effective_date?: string | null;
  quantity_to_sell_on_facebook?: number | string | null;
}

export interface RawProductItem {
  id?: string;
  item_group_id?: string;
  title?: string | null;
  description?: string | null;
  brand?: string | null;
  product_type?: string | null;
  google_product_category?: string | null;
  fb_product_category?: string | null;
  availability?: string | null;
  condition?: string | null;
  quantity_to_sell_on_facebook?: number | string | null;
  link?: string | null;
  custom_label_0?: string | null;
  custom_label_1?: string | null;
  custom_label_2?: string | null;
  custom_label_3?: string | null;
  custom_label_4?: string | null;
  color?: string | null;
  size?: string | null;
  price?: number | string | null;
  sale_price?: number | string | null;
  sale_price_effective_date?: string | null;
  image_link?: string | null;
  additional_image_link?: string[] | null;
  variants?: RawProductVariant[];
}

export interface ProductQueryParams {
  item_group_id?: string;
  product_type?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CartItem {
  key: string;
  variantId: string;
  itemGroupId: string;
  title: string;
  brand: string;
  color: string;
  size: string;
  unitPrice: number;
  originalPrice: number;
  image: string;
  image_link?: string;
  quantity: number;
}

export interface OrderTimelineStep {
  title: string;
  time: string;
  done: boolean;
}

export interface Order {
  id: string;
  orderNumber?: string;
  paymentStatus?: string;
  date: string;
  status: string;
  subtotal: number;
  discount?: number;
  shipping: number;
  tax: number;
  total: number;
  paymentMethod: string;
  deliveryMethod?: string;
  orderNote?: string;
  shippingAddress: string;
  items: CartItem[];
  timeline: OrderTimelineStep[];
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
}

export interface ModalData {
  title: string;
  subtitle: string;
  content: string;
}

export interface DialogData {
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
  onConfirm: () => void;
}

export interface ToastData {
  message: string;
  type: 'success' | 'error';
}

export type ShellMode = 'app' | 'standalone';
export type MainTab = 'home' | 'shop' | 'profile';
export type StandalonePage = 'productDetail' | 'cart' | 'checkout' | 'orderDetail' | null;
export type BottomSheetType =
  | 'filters'
  | 'notifications'
  | 'productSpecs'
  | 'paymentMethods'
  | 'paymentOptions'
  | 'savedItems'
  | 'vouchers'
  | 'editAddress'
  | null;
export type SortOption = 'featured' | 'price_asc' | 'price_desc';
export type PaymentMethodId = 'cash' | 'online_banking' | 'ewallet' | 'qr';
export type DeliverySpeed = 'standard' | 'express';

export interface VoucherOption {
  code: string;
  title: string;
  description: string;
  type: 'percent' | 'fixed' | 'freeship';
  value: number;
  minSpend: number;
}

export interface PaymentMethodOption {
  id: PaymentMethodId;
  title: string;
  subtitle: string;
  channels: string[];
  icon: 'cash' | 'online_banking' | 'ewallet' | 'qr';
}

export interface ShippingForm {
  fullName: string;
  address: string;
  city: string;
  phone: string;
}
