import { NotificationItem, PaymentMethodOption, VoucherOption } from '../types/store';

export const PRODUCTS_API_URL =
  'https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-products';

export const APP_LOGO_URL =
  'https://axednjikcambzbkxyqpp.supabase.co/storage/v1/object/public/images/logo.png';

export const AVAILABLE_VOUCHERS: VoucherOption[] = [
  {
    code: 'ISTORE10',
    title: '10% Off Storewide',
    description: '10% off orders RM200+ (max RM150 discount)',
    type: 'percent',
    value: 10,
    minSpend: 200
  },
  {
    code: 'SAVE25',
    title: 'RM25 Instant Off',
    description: 'Flat RM25 off on orders RM150+',
    type: 'fixed',
    value: 25,
    minSpend: 150
  },
  {
    code: 'FREESHIP',
    title: 'Free Standard Shipping',
    description: 'Waives standard shipping fee on any order',
    type: 'freeship',
    value: 15,
    minSpend: 0
  }
];

export const PAYMENT_METHODS: PaymentMethodOption[] = [
  {
    id: 'cash',
    title: 'Cash Payments',
    subtitle: 'Cash payment for your order',
    channels: ['Cash on Delivery (COD)', 'Pay in Store'],
    icon: 'cash'
  },
  {
    id: 'online_banking',
    title: 'Online Banking / Bank Transfers',
    subtitle: 'Pay via online banking or bank transfer',
    channels: ['FPX Instant', 'Maybank2u', 'CIMB Clicks', 'Public Bank'],
    icon: 'online_banking'
  },
  {
    id: 'ewallet',
    title: 'E-Wallets (Digital Wallets)',
    subtitle: 'Pay using a digital wallet',
    channels: ["Touch 'n Go eWallet", 'GrabPay', 'Boost', 'ShopeePay'],
    icon: 'ewallet'
  },
  {
    id: 'qr',
    title: 'QR Code Payments',
    subtitle: 'Scan a QR code to pay',
    channels: ['DuitNow QR', 'Instant QR'],
    icon: 'qr'
  }
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Live Catalog Synced',
    body: 'Latest products loaded directly from the transaction server.',
    time: 'Just now',
    unread: true
  },
  {
    id: 'notif-2',
    title: 'Free Express Shipping',
    body: 'Enjoy priority shipping on orders RM500 and above.',
    time: '2 hours ago',
    unread: false
  }
];
