import { useAuth } from './AuthContext';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import {
  AVAILABLE_VOUCHERS,
  INITIAL_NOTIFICATIONS,
  PAYMENT_METHODS,
  PRODUCTS_API_URL
} from '../constants/storeData';
import {
  BottomSheetType,
  CartItem,
  DeliverySpeed,
  DialogData,
  MainTab,
  MappedProduct,
  ModalData,
  NotificationItem,
  Order,
  PaymentMethodId,
  ProductQueryParams,
  ProductVariant,
  RawProductItem,
  ShellMode,
  ShippingForm,
  SortOption,
  StandalonePage,
  ToastData
} from '../types/store';
import {
  buildProductsApiUrl,
  extractShortCategory,
  loadStoredJson,
  mapRawProductsToSchema
} from '../utils/productMapper';

interface StoreContextValue {
  // Catalog
  mappedProducts: MappedProduct[];
  isLoadingProducts: boolean;
  isLoadingShopProducts: boolean;
  isLoadingProductDetail: boolean;
  fetchError: string | null;
  fetchProductsFromAPI: (params?: ProductQueryParams) => Promise<MappedProduct[]>;
  fetchProductByGroupId: (
    itemGroupId: string,
    extraParams?: Omit<ProductQueryParams, 'item_group_id'>
  ) => Promise<MappedProduct | null>;

  // Navigation & Shell
  shellMode: ShellMode;
  activeTab: MainTab;
  standalonePage: StandalonePage;
  selectedGroupId: string | null;
  selectedOrderId: string | null;
  handleBack: () => void;
  switchMainTab: (tab: MainTab) => void;
  openProductDetail: (itemGroupId: string) => void;
  openCartPage: () => void;
  openCheckoutPage: () => void;
  openOrderDetail: (orderId: string) => void;

  // PDP Selection
  selectedVariantIdx: number;
  setSelectedVariantIdx: React.Dispatch<React.SetStateAction<number>>;
  selectedImageIdx: number;
  setSelectedImageIdx: React.Dispatch<React.SetStateAction<number>>;
  pdpQuantity: number;
  setPdpQuantity: React.Dispatch<React.SetStateAction<number>>;
  selectedProduct: MappedProduct | null;
  activeVariant: ProductVariant | undefined;

  // Overlays
  activeModal: ModalData | null;
  setActiveModal: React.Dispatch<React.SetStateAction<ModalData | null>>;
  activeBottomSheet: BottomSheetType;
  setActiveBottomSheet: React.Dispatch<React.SetStateAction<BottomSheetType>>;
  isDrawerOpen: boolean;
  setIsDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeDialog: DialogData | null;
  setActiveDialog: React.Dispatch<React.SetStateAction<DialogData | null>>;
  isPopoverOpen: boolean;
  setIsPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeTooltip: string | null;
  setActiveTooltip: React.Dispatch<React.SetStateAction<string | null>>;
  toast: ToastData | null;
  showToast: (message: string, type?: 'success' | 'error') => void;
  globalLoadingOverlay: boolean;

  // Cart, Orders, Wishlist, Recently Viewed, Notifications
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  orders: Order[];
  selectedOrder: Order | null;
  wishlist: string[];
  recentlyViewed: string[];
  setRecentlyViewed: React.Dispatch<React.SetStateAction<string[]>>;
  notifications: NotificationItem[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationItem[]>>;
  unreadNotifCount: number;

  // Filters
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  selectedCategory: string;
  setSelectedCategory: React.Dispatch<React.SetStateAction<string>>;
  selectedBrand: string;
  setSelectedBrand: React.Dispatch<React.SetStateAction<string>>;
  sortBy: SortOption;
  setSortBy: React.Dispatch<React.SetStateAction<SortOption>>;
  inStockOnly: boolean;
  setInStockOnly: React.Dispatch<React.SetStateAction<boolean>>;

  // Derived Catalog Lists
  categories: string[];
  brands: string[];
  filteredProducts: MappedProduct[];
  recentProducts: MappedProduct[];
  savedProducts: MappedProduct[];

  // Promo & Checkout
  promoCodeInput: string;
  setPromoCodeInput: React.Dispatch<React.SetStateAction<string>>;
  appliedVoucherCode: string | null;
  setAppliedVoucherCode: React.Dispatch<React.SetStateAction<string | null>>;
  shippingForm: ShippingForm;
  setShippingForm: React.Dispatch<React.SetStateAction<ShippingForm>>;
  deliverySpeed: DeliverySpeed;
  setDeliverySpeed: React.Dispatch<React.SetStateAction<DeliverySpeed>>;
  orderNote: string;
  setOrderNote: React.Dispatch<React.SetStateAction<string>>;
  paymentMethod: PaymentMethodId;
  setPaymentMethod: React.Dispatch<React.SetStateAction<PaymentMethodId>>;
  paymentChannel: string;
  setPaymentChannel: React.Dispatch<React.SetStateAction<string>>;

  // Cart Totals
  cartCount: number;
  cartSubtotal: number;
  promoDiscount: number;
  discountedSubtotal: number;
  shippingFee: number;
  taxAmount: number;
  cartTotal: number;

  // Actions
  handleAddToCart: (
    mappedProduct: MappedProduct,
    variant: ProductVariant,
    quantityToAdd?: number
  ) => void;
  updateCartQty: (key: string, delta: number) => void;
  removeCartItem: (key: string) => void;
  applyVoucherCode: (rawCode: string) => void;
  toggleWishlist: (
    itemGroupId: string,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => void;
  handlePlaceOrder: () => void;
  handleReorder: (order: Order) => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { token, orders: accountOrders, refreshOrders } = useAuth();
  // 1. Live API Catalog State
  const [mappedProducts, setMappedProducts] = useState<MappedProduct[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [shopQueryProducts, setShopQueryProducts] = useState<MappedProduct[] | null>(null);
  const [isLoadingShopProducts, setIsLoadingShopProducts] = useState<boolean>(false);
  const [fetchedProductDetail, setFetchedProductDetail] = useState<MappedProduct | null>(null);
  const [isLoadingProductDetail, setIsLoadingProductDetail] = useState<boolean>(false);

  const catalogRequestIdRef = useRef(0);
  const shopRequestIdRef = useRef(0);
  const detailRequestIdRef = useRef(0);
  const lastAttemptedDetailIdRef = useRef<string | null>(null);

  const requestProductsFromAPI = useCallback(
    async (
      params?: ProductQueryParams,
      signal?: AbortSignal
    ): Promise<MappedProduct[]> => {
      const url = buildProductsApiUrl(PRODUCTS_API_URL, params);
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json'
        },
        signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to load product catalog`);
      }

      const json = await response.json();
      const rawArray: RawProductItem[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.products)
        ? json.products
        : json && typeof json === 'object' && json.item_group_id
        ? [json as RawProductItem]
        : [];

      return mapRawProductsToSchema(rawArray);
    },
    []
  );

  const fetchProductsFromAPI = useCallback(
    async (params?: ProductQueryParams): Promise<MappedProduct[]> => {
      const hasFilters = Boolean(
        params &&
          (params.item_group_id?.trim() ||
            (params.product_type?.trim() &&
              params.product_type.trim().toLowerCase() !== 'all') ||
            params.search?.trim() ||
            params.limit !== undefined ||
            params.offset !== undefined)
      );

      if (hasFilters) {
        return requestProductsFromAPI(params);
      }

      const requestId = ++catalogRequestIdRef.current;
      setIsLoadingProducts(true);
      setFetchError(null);
      try {
        const mapped = await requestProductsFromAPI();
        if (requestId === catalogRequestIdRef.current) {
          setMappedProducts(mapped);
        }
        return mapped;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'An error occurred while fetching API data.';
        if (requestId === catalogRequestIdRef.current) {
          setFetchError(message);
        }
        return [];
      } finally {
        if (requestId === catalogRequestIdRef.current) {
          setIsLoadingProducts(false);
        }
      }
    },
    [requestProductsFromAPI]
  );

  const fetchProductByGroupId = useCallback(
    async (
      itemGroupId: string,
      extraParams?: Omit<ProductQueryParams, 'item_group_id'>
    ): Promise<MappedProduct | null> => {
      const trimmedId = itemGroupId.trim();
      if (!trimmedId) return null;

      const requestId = ++detailRequestIdRef.current;
      setIsLoadingProductDetail(true);
      try {
        const mapped = await requestProductsFromAPI({
          ...extraParams,
          item_group_id: trimmedId
        });
        const match =
          mapped.find(
            (p) => p.Product_Information.item_group_id === trimmedId
          ) ||
          mapped[0] ||
          null;

        if (requestId === detailRequestIdRef.current) {
          setFetchedProductDetail(match);
        }
        return match;
      } catch {
        if (requestId === detailRequestIdRef.current) {
          setFetchedProductDetail(null);
        }
        return null;
      } finally {
        if (requestId === detailRequestIdRef.current) {
          setIsLoadingProductDetail(false);
        }
      }
    },
    [requestProductsFromAPI]
  );

  useEffect(() => {
    void fetchProductsFromAPI();
  }, [fetchProductsFromAPI]);

  // 2. React Router Navigation
  const location = useLocation();
  const navigate = useNavigate();

  const productMatch = matchPath('/product/:groupId', location.pathname);
  const orderMatch = matchPath('/order/:orderId', location.pathname);
  const isCartRoute = location.pathname === '/cart';
  const isCheckoutRoute = location.pathname === '/checkout';

  const standalonePage: StandalonePage = productMatch
    ? 'productDetail'
    : isCartRoute
    ? 'cart'
    : isCheckoutRoute
    ? 'checkout'
    : orderMatch
    ? 'orderDetail'
    : null;

  const shellMode: ShellMode = standalonePage ? 'standalone' : 'app';

  const activeTab: MainTab =
    location.pathname === '/shop'
      ? 'shop'
      : location.pathname === '/profile'
      ? 'profile'
      : 'home';

  const selectedGroupId = productMatch?.params.groupId
    ? decodeURIComponent(productMatch.params.groupId)
    : null;
  const selectedOrderId = orderMatch?.params.orderId
    ? decodeURIComponent(orderMatch.params.orderId)
    : null;

  // Active Variant, Image & Quantity Selections
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [selectedImageIdx, setSelectedImageIdx] = useState<number>(0);
  const [pdpQuantity, setPdpQuantity] = useState<number>(1);

  useEffect(() => {
    setSelectedVariantIdx(0);
    setSelectedImageIdx(0);
    setPdpQuantity(1);
  }, [selectedGroupId]);

  // 3. Overlays System State
  const [activeModal, setActiveModal] = useState<ModalData | null>(null);
  const [activeBottomSheet, setActiveBottomSheet] =
    useState<BottomSheetType>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [activeDialog, setActiveDialog] = useState<DialogData | null>(null);
  const [isPopoverOpen, setIsPopoverOpen] = useState<boolean>(false);
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [globalLoadingOverlay, setGlobalLoadingOverlay] =
    useState<boolean>(false);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' = 'success') => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // 4. Cart, Orders, Wishlist & Filter State
  const [cart, setCart] = useState<CartItem[]>(() =>
    loadStoredJson<CartItem[]>('istore_cart_v1', [])
  );
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => { setOrders(accountOrders); }, [accountOrders]);

  const [wishlist, setWishlist] = useState<string[]>(() =>
    loadStoredJson<string[]>('istore_wishlist_v1', [])
  );
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() =>
    loadStoredJson<string[]>('istore_recent_v1', [])
  );

  useEffect(() => {
    try {
      localStorage.setItem('istore_cart_v1', JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);


  useEffect(() => {
    try {
      localStorage.setItem('istore_wishlist_v1', JSON.stringify(wishlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem('istore_recent_v1', JSON.stringify(recentlyViewed));
    } catch {
      // Ignore storage quota errors
    }
  }, [recentlyViewed]);

  const [notifications, setNotifications] = useState<NotificationItem[]>(
    INITIAL_NOTIFICATIONS
  );

  // Filter & Sort State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedBrand, setSelectedBrand] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);

  // Promo Voucher State
  const [promoCodeInput, setPromoCodeInput] = useState<string>('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState<string | null>(
    null
  );

  // Checkout Form State
  const [shippingForm, setShippingForm] = useState<ShippingForm>({
    fullName: 'Alex Rivera',
    address: '123 Jalan Ampang',
    city: 'Kuala Lumpur, 50450',
    phone: '+60 12-889 4412'
  });
  const [deliverySpeed, setDeliverySpeed] = useState<DeliverySpeed>('standard');
  const [orderNote, setOrderNote] = useState<string>('');
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodId>('online_banking');
  const [paymentChannel, setPaymentChannel] = useState<string>('FPX Instant');

  // Sync category & search filters against trx-products query parameters on /shop
  useEffect(() => {
    const hasCategory = selectedCategory !== 'All';
    const trimmedSearch = searchQuery.trim();

    if (activeTab !== 'shop' || (!hasCategory && !trimmedSearch)) {
      shopRequestIdRef.current += 1;
      setShopQueryProducts(null);
      setIsLoadingShopProducts(false);
      return;
    }

    const controller = new AbortController();
    const requestId = ++shopRequestIdRef.current;
    const delayMs = trimmedSearch ? 280 : 0;

    setIsLoadingShopProducts(true);
    const timer = window.setTimeout(async () => {
      try {
        const mapped = await requestProductsFromAPI(
          {
            product_type: hasCategory ? selectedCategory : undefined,
            search: trimmedSearch || undefined,
            limit: trimmedSearch ? 20 : undefined
          },
          controller.signal
        );
        if (requestId === shopRequestIdRef.current) {
          setShopQueryProducts(mapped);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Fallback to local filtering over the loaded catalog if the filtered request fails
        if (requestId === shopRequestIdRef.current) {
          setShopQueryProducts(null);
        }
      } finally {
        if (requestId === shopRequestIdRef.current) {
          setIsLoadingShopProducts(false);
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeTab, selectedCategory, searchQuery, requestProductsFromAPI]);

  // 5. Derived Data
  const categories = useMemo(() => {
    const map = new Map<string, string>();
    map.set('all', 'All');
    mappedProducts.forEach((p) => {
      const cat = extractShortCategory(p.Product_Information.product_type);
      const key = cat.toLowerCase();
      if (!map.has(key)) {
        map.set(key, cat);
      }
    });
    return Array.from(map.values());
  }, [mappedProducts]);

  const brands = useMemo(() => {
    const map = new Map<string, string>();
    map.set('all', 'All');
    mappedProducts.forEach((p) => {
      const brand = p.Product_Information.brand;
      if (brand) {
        const key = brand.toLowerCase();
        if (!map.has(key)) {
          map.set(key, brand);
        }
      }
    });
    return Array.from(map.values());
  }, [mappedProducts]);

  const filteredProducts = useMemo(() => {
    const sourceList = shopQueryProducts ?? mappedProducts;
    const normalizedSelectedCat = selectedCategory.toLowerCase();
    const normalizedSelectedBrand = selectedBrand.toLowerCase();

    const list = sourceList.filter((prod) => {
      const cat = extractShortCategory(prod.Product_Information.product_type);
      const matchesCat =
        selectedCategory === 'All' ||
        cat.toLowerCase() === normalizedSelectedCat ||
        prod.Product_Information.product_type.toLowerCase() === normalizedSelectedCat;
      const matchesBrand =
        selectedBrand === 'All' ||
        prod.Product_Information.brand.toLowerCase() === normalizedSelectedBrand;
      const matchesStock =
        !inStockOnly ||
        prod.Product_Status.availability?.toLowerCase() === 'in stock';
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        prod.Product_Information.title.toLowerCase().includes(q) ||
        prod.Product_Information.brand.toLowerCase().includes(q) ||
        prod.Product_Information.description.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q);
      return matchesCat && matchesBrand && matchesStock && matchesSearch;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => {
        const pa = a.Variants[0]?.sale_price ?? a.Variants[0]?.price ?? 0;
        const pb = b.Variants[0]?.sale_price ?? b.Variants[0]?.price ?? 0;
        return pa - pb;
      });
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => {
        const pa = a.Variants[0]?.sale_price ?? a.Variants[0]?.price ?? 0;
        const pb = b.Variants[0]?.sale_price ?? b.Variants[0]?.price ?? 0;
        return pb - pa;
      });
    }
    return list;
  }, [
    shopQueryProducts,
    mappedProducts,
    selectedCategory,
    selectedBrand,
    inStockOnly,
    searchQuery,
    sortBy
  ]);

  const recentProducts = useMemo(
    () =>
      recentlyViewed
        .map((id) =>
          mappedProducts.find(
            (p) => p.Product_Information.item_group_id === id
          ) ||
          (fetchedProductDetail?.Product_Information.item_group_id === id
            ? fetchedProductDetail
            : undefined)
        )
        .filter((p): p is MappedProduct => Boolean(p)),
    [recentlyViewed, mappedProducts, fetchedProductDetail]
  );

  const savedProducts = useMemo(
    () =>
      wishlist
        .map((id) =>
          mappedProducts.find(
            (p) => p.Product_Information.item_group_id === id
          ) ||
          (fetchedProductDetail?.Product_Information.item_group_id === id
            ? fetchedProductDetail
            : undefined)
        )
        .filter((p): p is MappedProduct => Boolean(p)),
    [wishlist, mappedProducts, fetchedProductDetail]
  );

  const selectedProduct = useMemo(() => {
    if (!selectedGroupId) return null;
    if (
      fetchedProductDetail?.Product_Information.item_group_id === selectedGroupId
    ) {
      return fetchedProductDetail;
    }
    return (
      mappedProducts.find(
        (p) => p.Product_Information.item_group_id === selectedGroupId
      ) ||
      shopQueryProducts?.find(
        (p) => p.Product_Information.item_group_id === selectedGroupId
      ) ||
      null
    );
  }, [fetchedProductDetail, mappedProducts, shopQueryProducts, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId) {
      lastAttemptedDetailIdRef.current = null;
      setFetchedProductDetail(null);
      setIsLoadingProductDetail(false);
      return;
    }

    const existsLocally =
      mappedProducts.some(
        (p) => p.Product_Information.item_group_id === selectedGroupId
      ) ||
      Boolean(
        shopQueryProducts?.some(
          (p) => p.Product_Information.item_group_id === selectedGroupId
        )
      ) ||
      fetchedProductDetail?.Product_Information.item_group_id === selectedGroupId;

    if (existsLocally || isLoadingProducts) {
      lastAttemptedDetailIdRef.current = null;
      return;
    }

    if (lastAttemptedDetailIdRef.current === selectedGroupId) return;
    lastAttemptedDetailIdRef.current = selectedGroupId;

    void fetchProductByGroupId(selectedGroupId);
  }, [
    selectedGroupId,
    mappedProducts,
    shopQueryProducts,
    fetchedProductDetail?.Product_Information.item_group_id,
    isLoadingProducts,
    fetchProductByGroupId
  ]);

  const activeVariant =
    selectedProduct?.Variants[selectedVariantIdx] ||
    selectedProduct?.Variants[0];

  useEffect(() => {
    if (!selectedGroupId || !selectedProduct) return;
    if (selectedProduct.Product_Information.item_group_id !== selectedGroupId) {
      return;
    }
    setRecentlyViewed((prev) =>
      [selectedGroupId, ...prev.filter((id) => id !== selectedGroupId)].slice(
        0,
        10
      )
    );
  }, [selectedGroupId, selectedProduct]);

  const selectedOrder = useMemo(() => {
    return orders.find((o) => o.id === selectedOrderId) || orders[0] || null;
  }, [orders, selectedOrderId]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const promoDiscount = 0;

  const discountedSubtotal = useMemo(
    () => Math.max(0, Number((cartSubtotal - promoDiscount).toFixed(2))),
    [cartSubtotal, promoDiscount]
  );

  const shippingFee = cartSubtotal > 0 ? 52 : 0;
  const taxAmount = 0;
  const cartTotal = Number((cartSubtotal + shippingFee).toFixed(2));

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  // 6. Navigation Helpers
  const handleBack = useCallback(() => {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/');
    }
  }, [location.key, navigate]);

  const switchMainTab = useCallback(
    (tab: MainTab) => {
      const path = tab === 'home' ? '/' : tab === 'shop' ? '/shop' : '/profile';
      navigate(path);
    },
    [navigate]
  );

  const openProductDetail = useCallback(
    (itemGroupId: string) => {
      setSelectedVariantIdx(0);
      setSelectedImageIdx(0);
      setPdpQuantity(1);
      navigate(`/product/${encodeURIComponent(itemGroupId)}`);
    },
    [navigate]
  );

  const openCartPage = useCallback(() => {
    if (location.pathname === '/cart') return;
    navigate('/cart');
  }, [location.pathname, navigate]);

  const openCheckoutPage = useCallback(() => {
    navigate('/checkout');
  }, [navigate]);

  const openOrderDetail = useCallback(
    (orderId: string) => {
      navigate(`/order/${encodeURIComponent(orderId)}`);
    },
    [navigate]
  );

  // 7. Cart & Order Actions
  const handleAddToCart = useCallback(
    (
      mappedProduct: MappedProduct,
      variant: ProductVariant,
      quantityToAdd = 1
    ) => {
      const isAvailable =
        mappedProduct.Product_Status.availability?.toLowerCase() === 'in stock';
      if (!isAvailable) {
        showToast('Product is currently out of stock', 'error');
        return;
      }

      const safeQty = Math.max(1, quantityToAdd);
      const unitPrice = variant.sale_price ?? variant.price;
      const cartKey = `${mappedProduct.Product_Information.item_group_id}::${variant.id}`;

      setCart((prev) => {
        const existing = prev.find((i) => i.key === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.key === cartKey ? { ...i, quantity: i.quantity + safeQty } : i
          );
        }
        return [
          ...prev,
          {
            key: cartKey,
            variantId: variant.id,
            itemGroupId: mappedProduct.Product_Information.item_group_id,
            title: mappedProduct.Product_Information.title,
            brand: mappedProduct.Product_Information.brand,
            color: variant.color,
            size: variant.size,
            unitPrice,
            originalPrice: variant.price,
            image: variant.image_link,
            image_link: variant.image_link,
            quantity: safeQty
          }
        ];
      });

      showToast(
        safeQty > 1
          ? `${safeQty}x ${mappedProduct.Product_Information.title} added to Cart`
          : `${mappedProduct.Product_Information.title} added to Cart`
      );
    },
    [showToast]
  );

  const updateCartQty = useCallback((key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const removeCartItem = useCallback(
    (key: string) => {
      setCart((prev) => prev.filter((item) => item.key !== key));
      showToast('Item removed from Cart');
    },
    [showToast]
  );

  const applyVoucherCode = useCallback(
    (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!normalized) {
        showToast('Enter a voucher code first', 'error');
        return;
      }
      const voucher = AVAILABLE_VOUCHERS.find((v) => v.code === normalized);
      if (!voucher) {
        showToast('Invalid voucher code', 'error');
        return;
      }
      if (cartSubtotal < voucher.minSpend) {
        showToast(
          `Minimum spend RM${voucher.minSpend} required for ${voucher.code}`,
          'error'
        );
        return;
      }
      setAppliedVoucherCode(voucher.code);
      setPromoCodeInput(voucher.code);
      showToast(`Voucher ${voucher.code} applied`);
    },
    [cartSubtotal, showToast]
  );

  const toggleWishlist = useCallback(
    (itemGroupId: string, e?: React.MouseEvent<HTMLButtonElement>) => {
      if (e) e.stopPropagation();
      setWishlist((prev) =>
        prev.includes(itemGroupId)
          ? prev.filter((id) => id !== itemGroupId)
          : [...prev, itemGroupId]
      );
    },
    []
  );

  const handlePlaceOrder = useCallback(async () => {
    if (cart.length === 0) return;
    const normalizePhone = (value: string) => {
      const digits = value.replace(/\D/g, '');
      if (value.trim().startsWith('+')) return '+' + digits;
      if (digits.startsWith('60')) return '+' + digits;
      return digits.startsWith('0') ? '+60' + digits.slice(1) : '+60' + digits;
    };
    const phone = normalizePhone(shippingForm.phone);
    if (!shippingForm.fullName.trim() || !phone || !shippingForm.address.trim() || !shippingForm.city.trim()) {
      showToast('Please complete recipient, phone and shipping address', 'error');
      return;
    }

    setGlobalLoadingOverlay(true);
    try {
      const response = await fetch('https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-idempotency-key': crypto.randomUUID(),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          customer: { name: shippingForm.fullName.trim(), phone },
          shipping: {
            name: shippingForm.fullName.trim(),
            phone,
            address: shippingForm.address.trim(),
            city: shippingForm.city.trim(),
            method: deliverySpeed,
            notes: orderNote.trim() || undefined
          },
          payment_method: paymentMethod,
          items: cart.map(item => ({ product_id: item.variantId, quantity: item.quantity }))
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.order) throw new Error(result.error ?? 'ORDER_CREATION_FAILED');

      const row = result.order;
      const newOrder: Order = {
        id: row.id,
        orderNumber: row.order_number,
        date: new Date(row.created_at ?? Date.now()).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }),
        status: row.status,
        paymentStatus: row.payment_status,
        subtotal: Number(row.subtotal),
        discount: Number(row.discount_amount),
        shipping: Number(row.shipping_cost),
        tax: 0,
        total: Number(row.total_amount),
        paymentMethod: row.payment_method ?? paymentMethod,
        deliveryMethod: row.shipping_method,
        orderNote: orderNote.trim() || undefined,
        shippingAddress: `${shippingForm.fullName} (${phone}) — ${shippingForm.address}, ${shippingForm.city}`,
        items: [...cart],
        timeline: [
          { title: 'Order Received', time: 'Just now', done: true },
          { title: 'Payment', time: 'Unpaid', done: false },
          { title: 'Processing', time: 'Pending', done: false },
          { title: 'Delivery', time: 'Pending', done: false }
        ]
      };

      if (token) {
        try {
          const accountOrders = await refreshOrders();
          setOrders(accountOrders.length ? accountOrders : [newOrder]);
        } catch {
          setOrders(prev => [newOrder, ...prev.filter(item => item.id !== newOrder.id)]);
        }
      } else {
        setOrders(prev => [newOrder, ...prev]);
      }
      setCart([]);
      setAppliedVoucherCode(null);
      setPromoCodeInput('');
      setOrderNote('');
      setDeliverySpeed('standard');
      navigate(`/order/${encodeURIComponent(newOrder.id)}`, { replace: true });
      showToast('Order submitted. Payment is not yet confirmed.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to place order', 'error');
    } finally {
      setGlobalLoadingOverlay(false);
    }
  }, [cart, shippingForm, paymentMethod, deliverySpeed, orderNote, token, refreshOrders, navigate, showToast]);

  const handleReorder = useCallback(
    (order: Order) => {
      setCart(order.items.map((item) => ({ ...item })));
      navigate('/cart');
      showToast('Order items added back to Cart');
    },
    [navigate, showToast]
  );

  const value: StoreContextValue = {
    mappedProducts,
    isLoadingProducts,
    isLoadingShopProducts,
    isLoadingProductDetail,
    fetchError,
    fetchProductsFromAPI,
    fetchProductByGroupId,
    shellMode,
    activeTab,
    standalonePage,
    selectedGroupId,
    selectedOrderId,
    handleBack,
    switchMainTab,
    openProductDetail,
    openCartPage,
    openCheckoutPage,
    openOrderDetail,
    selectedVariantIdx,
    setSelectedVariantIdx,
    selectedImageIdx,
    setSelectedImageIdx,
    pdpQuantity,
    setPdpQuantity,
    selectedProduct,
    activeVariant,
    activeModal,
    setActiveModal,
    activeBottomSheet,
    setActiveBottomSheet,
    isDrawerOpen,
    setIsDrawerOpen,
    activeDialog,
    setActiveDialog,
    isPopoverOpen,
    setIsPopoverOpen,
    activeTooltip,
    setActiveTooltip,
    toast,
    showToast,
    globalLoadingOverlay,
    cart,
    setCart,
    orders,
    selectedOrder,
    wishlist,
    recentlyViewed,
    setRecentlyViewed,
    notifications,
    setNotifications,
    unreadNotifCount,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    selectedBrand,
    setSelectedBrand,
    sortBy,
    setSortBy,
    inStockOnly,
    setInStockOnly,
    categories,
    brands,
    filteredProducts,
    recentProducts,
    savedProducts,
    promoCodeInput,
    setPromoCodeInput,
    appliedVoucherCode,
    setAppliedVoucherCode,
    shippingForm,
    setShippingForm,
    deliverySpeed,
    setDeliverySpeed,
    orderNote,
    setOrderNote,
    paymentMethod,
    setPaymentMethod,
    paymentChannel,
    setPaymentChannel,
    cartCount,
    cartSubtotal,
    promoDiscount,
    discountedSubtotal,
    shippingFee,
    taxAmount,
    cartTotal,
    handleAddToCart,
    updateCartQty,
    removeCartItem,
    applyVoucherCode,
    toggleWishlist,
    handlePlaceOrder,
    handleReorder
  };

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}
