import React, { createContext, useCallback, useContext, useState } from 'react';
import type { CartItem, Order } from '../types/store';
import { supabase } from '../lib/supabase';

const AUTH_URL = 'https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-custom-auth';
function normalizePhone(value: string) {
  const digits = value.replace(/\\D/g, '');
  if (value.trim().startsWith('+')) return '+' + digits;
  if (digits.startsWith('60')) return '+' + digits;
  if (digits.startsWith('0')) return '+60' + digits.slice(1);
  return '+60' + digits;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}
interface ApiOrderItem {
  id: string;
  product_id: string | null;
  product_name: string;
  product_color: string | null;
  product_size: string | null;
  product_image: string | null;
  quantity: number;
  unit_price: number;
}
interface ApiOrder {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  shipping_method: string;
  subtotal: number;
  shipping_cost: number;
  discount_amount: number;
  total_amount: number;
  customer_name: string;
  customer_phone: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  notes: string | null;
  created_at: string;
  items: ApiOrderItem[];
}
function mapOrder(row: ApiOrder): Order {
  const items: CartItem[] = (row.items ?? []).map((item) => ({
    key: item.id,
    variantId: item.product_id ?? '',
    itemGroupId: item.product_id ?? '',
    title: item.product_name,
    brand: 'Apple',
    color: item.product_color ?? '',
    size: item.product_size ?? '',
    unitPrice: Number(item.unit_price),
    originalPrice: Number(item.unit_price),
    image: item.product_image ?? '',
    image_link: item.product_image ?? '',
    quantity: Number(item.quantity)
  }));
  const date = new Date(row.created_at);
  return {
    id: row.id,
    orderNumber: row.order_number,
    date: date.toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }),
    status: row.status,
    paymentStatus: row.payment_status,
    subtotal: Number(row.subtotal),
    discount: Number(row.discount_amount),
    shipping: Number(row.shipping_cost),
    tax: 0,
    total: Number(row.total_amount),
    paymentMethod: row.payment_method ?? 'Not specified',
    deliveryMethod: row.shipping_method,
    orderNote: row.notes ?? undefined,
    shippingAddress: `${row.shipping_name} (${row.shipping_phone}) — ${row.shipping_address}`,
    items,
    timeline: [
      { title: 'Order Received', time: date.toLocaleString('en-MY'), done: true },
      { title: 'Payment', time: row.payment_status, done: row.payment_status === 'paid' },
      { title: 'Processing', time: row.status, done: ['processing', 'shipped', 'delivered', 'completed'].includes(row.status) },
      { title: 'Delivery', time: row.status, done: ['delivered', 'completed'].includes(row.status) }
    ]
  };
}
interface WhatsAppRegistrationResult {
  phone: string;
  messageId: string;
}
interface AuthContextValue {
  token: string | null;
  customer: CustomerProfile | null;
  orders: Order[];
  loading: boolean;
  login: (phone: string, password: string) => Promise<void>;
  startWhatsAppRegistration: (phone: string) => Promise<WhatsAppRegistrationResult>;
  logout: () => void;
  refreshOrders: () => Promise<Order[]>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

async function parseResponse(response: Response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? 'AUTH_OPERATION_FAILED');
  return body;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('trx_auth_token'));
  const [customer, setCustomer] = useState<CustomerProfile | null>(() => { try { const raw = sessionStorage.getItem('trx_auth_customer'); return raw ? JSON.parse(raw) as CustomerProfile : null; } catch { return null; } });
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  const refreshOrders = useCallback(async () => {
    if (!token) { setOrders([]); return []; }
    const response = await fetch(`${AUTH_URL}/orders`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    const body = await parseResponse(response);
    const mapped = (body.orders ?? []).map(mapOrder) as Order[];
    setOrders(mapped);
    return mapped;
  }, [token]);

  const acceptSession = useCallback(async (body: { token: string; customer: CustomerProfile }) => {
    setToken(body.token);
    setCustomer(body.customer);
    const response = await fetch(`${AUTH_URL}/orders`, {
      headers: { Authorization: `Bearer ${body.token}`, Accept: 'application/json' }
    });
    const data = await parseResponse(response);
    const mapped = (data.orders ?? []).map(mapOrder) as Order[];
    setOrders(mapped);
  }, []);

  const login = useCallback(async (phone: string, password: string) => {
    setLoading(true);
    try {
      const response = await fetch(`${AUTH_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.replace(/[\\s()-]/g, ''), password })
      });
      await acceptSession(await parseResponse(response));
    } finally { setLoading(false); }
  }, [acceptSession]);

  const startWhatsAppRegistration = useCallback(async (phone: string): Promise<WhatsAppRegistrationResult> => {
    const normalizedPhone = normalizePhone(phone);
    if (!/^\\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
      throw new Error('INVALID_PHONE');
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke<{
        success: boolean;
        status: string;
        message_id: string;
      }>('trx-whatsapp-register-start', {
        body: { phone: normalizedPhone }
      });
      if (error) throw new Error(error.message || 'WHATSAPP_SEND_FAILED');
      if (!data?.success || data.status !== 'sent' || !data.message_id) {
        throw new Error('WHATSAPP_SEND_FAILED');
      }
      return { phone: normalizedPhone, messageId: data.message_id };
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem('trx_auth_token');
    sessionStorage.removeItem('trx_auth_customer');
    setToken(null);
    setCustomer(null);
    setOrders([]);
  }, []);

  return <AuthContext.Provider value={{ token, customer, orders, loading, login, startWhatsAppRegistration, logout, refreshOrders }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
