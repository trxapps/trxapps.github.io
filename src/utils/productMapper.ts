import {
  MappedProduct,
  ProductQueryParams,
  ProductVariant,
  RawProductItem,
  RawProductVariant
} from '../types/store';

function parseNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Safely converts API HTML descriptions (e.g. "<p>...</p>") into plain text
 * without using dangerouslySetInnerHTML or injecting markup into the DOM.
 */
export function stripHtmlToText(html?: string | null): string {
  if (!html) return '';
  const withSpacing = html
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, ' ');

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(withSpacing, 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  return withSpacing.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function mapVariantEntry(
  variant: RawProductVariant,
  fallbackSaleEffectiveDate: string | null
): ProductVariant {
  return {
    id: String(variant.id || ''),
    color: variant.color || 'Default',
    size: variant.size || 'Standard',
    price: parseNullableNumber(variant.price) ?? 0,
    sale_price: parseNullableNumber(variant.sale_price),
    sale_price_effective_date:
      variant.sale_price_effective_date || fallbackSaleEffectiveDate || null,
    image_link: variant.image_link || '',
    additional_image_link: Array.isArray(variant.additional_image_link)
      ? variant.additional_image_link.filter(
          (url): url is string => typeof url === 'string' && url.length > 0
        )
      : [],
    quantity_to_sell_on_facebook: parseNullableNumber(
      variant.quantity_to_sell_on_facebook
    )
  };
}

function computeTotalQuantity(
  variants: ProductVariant[],
  topLevelQty?: number | string | null
): number | null {
  const variantQuantities = variants
    .map((v) => v.quantity_to_sell_on_facebook)
    .filter((qty): qty is number => qty !== null && qty !== undefined);

  if (variantQuantities.length > 0) {
    return variantQuantities.reduce((sum, qty) => sum + qty, 0);
  }

  return parseNullableNumber(topLevelQty);
}

/**
 * Builds the trx-products request URL with optional query parameters:
 * item_group_id, product_type, search, limit, offset.
 */
export function buildProductsApiUrl(
  baseUrl: string,
  params?: ProductQueryParams
): string {
  if (!params) return baseUrl;

  const url = new URL(baseUrl);
  const itemGroupId = params.item_group_id?.trim();
  const productType = params.product_type?.trim();
  const search = params.search?.trim();

  if (itemGroupId) {
    url.searchParams.set('item_group_id', itemGroupId);
  }
  if (productType && productType.toLowerCase() !== 'all') {
    url.searchParams.set('product_type', productType);
  }
  if (search) {
    url.searchParams.set('search', search);
  }
  if (typeof params.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0) {
    url.searchParams.set('limit', String(Math.floor(params.limit)));
  }
  if (typeof params.offset === 'number' && Number.isFinite(params.offset) && params.offset >= 0) {
    url.searchParams.set('offset', String(Math.floor(params.offset)));
  }

  return url.toString();
}

/**
 * Memetakan raw JSON dari API trx-products ke skema internal.
 * Mendukung respons baru yang sudah dikelompokkan (dengan array `variants`)
 * serta tetap mendukung format flat lama sebagai fallback.
 */
export function mapRawProductsToSchema(rawItems: RawProductItem[]): MappedProduct[] {
  if (!Array.isArray(rawItems)) return [];

  const groupedMap = new Map<string, MappedProduct>();

  rawItems.forEach((raw) => {
    const groupKey = String(raw.item_group_id || raw.id || '');
    if (!groupKey) return;

    const topLevelSaleEffectiveDate = raw.sale_price_effective_date || null;
    const isGroupedResponse = Array.isArray(raw.variants);

    const incomingVariants: ProductVariant[] = isGroupedResponse
      ? (raw.variants || []).map((v) =>
          mapVariantEntry(v, topLevelSaleEffectiveDate)
        )
      : [mapVariantEntry(raw, topLevelSaleEffectiveDate)];

    const existing = groupedMap.get(groupKey);
    if (!existing) {
      const cleanedDescription =
        stripHtmlToText(raw.description) || 'No description available.';

      groupedMap.set(groupKey, {
        Product_Information: {
          item_group_id: groupKey,
          title: raw.title || 'Untitled Product',
          description: cleanedDescription,
          brand: raw.brand || 'Unbranded',
          product_type: raw.product_type || 'General',
          google_product_category: raw.google_product_category || null,
          fb_product_category: raw.fb_product_category || null
        },
        Product_Status: {
          availability: raw.availability || 'in stock',
          condition: raw.condition || 'new',
          quantity_to_sell_on_facebook: computeTotalQuantity(
            incomingVariants,
            raw.quantity_to_sell_on_facebook
          )
        },
        Product_Link: {
          link: raw.link || ''
        },
        Product_Labels: {
          custom_label_0: raw.custom_label_0 || null,
          custom_label_1: raw.custom_label_1 || null,
          custom_label_2: raw.custom_label_2 || null,
          custom_label_3: raw.custom_label_3 || null,
          custom_label_4: raw.custom_label_4 || null
        },
        Variants: incomingVariants
      });
    } else {
      const existingVariantIds = new Set(existing.Variants.map((v) => v.id));
      incomingVariants.forEach((v) => {
        if (!v.id || !existingVariantIds.has(v.id)) {
          existing.Variants.push(v);
          if (v.id) existingVariantIds.add(v.id);
        }
      });
      existing.Product_Status.quantity_to_sell_on_facebook = computeTotalQuantity(
        existing.Variants,
        raw.quantity_to_sell_on_facebook ??
          existing.Product_Status.quantity_to_sell_on_facebook
      );
    }
  });

  return Array.from(groupedMap.values());
}

export function extractShortCategory(productType: string): string {
  if (!productType) return 'General';
  const parts = productType.split('>').map((s) => s.trim());
  return parts[parts.length - 1] || 'General';
}

export function formatDisplayLabel(rawLabel: string): string {
  if (!rawLabel) return '';
  if (rawLabel === 'All') return 'All';

  const specialLabels: Record<string, string> = {
    mac: 'Mac',
    iphone: 'iPhone',
    ipad: 'iPad',
    airpods: 'AirPods',
    tv: 'TV',
    apple: 'Apple',
    watch: 'Watch',
    accessories: 'Accessories'
  };

  return rawLabel
    .split(/[\s_-]+/)
    .map((word) => {
      const lower = word.toLowerCase();
      if (specialLabels[lower]) return specialLabels[lower];
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export function resolveColorHex(colorName: string): string {
  const normalized = (colorName || '').toLowerCase();
  const palette: Record<string, string> = {
    white: '#F5F5F7',
    black: '#1C1C1E',
    silver: '#D1D1D6',
    grey: '#8E8E93',
    gray: '#8E8E93',
    space: '#48484A',
    midnight: '#191923',
    starlight: '#F0ECE1',
    gold: '#D4AF37',
    rose: '#E0BFB8',
    pink: '#FF2D55',
    red: '#FF3B30',
    blue: '#007AFF',
    navy: '#1D3557',
    green: '#34C759',
    yellow: '#FFCC00',
    orange: '#FF9500',
    purple: '#AF52DE',
    titanium: '#8A8A8E',
    brown: '#8E6240',
    tan: '#C19A6B'
  };
  for (const [key, hex] of Object.entries(palette)) {
    if (normalized.includes(key)) return hex;
  }
  return '#636366';
}

export function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
