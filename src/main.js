import { Actor, log } from 'apify';
import { Impit } from 'impit';

const DEFAULT_START_URL = 'https://us.puma.com/us/en/men/shoes';
const DEFAULT_RESULTS_WANTED = 20;
const DEFAULT_MAX_PAGES = 1;
const DEFAULT_ORIGIN = 'https://us.puma.com';
const DEFAULT_CATEGORY_PATH = '/men/shoes';
const DEFAULT_SEARCH_SORT = 'default';
const MAX_SEARCH_TERM_LENGTH = 40;
const MAX_REQUEST_ATTEMPTS = 3;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

const GUEST_LOGON_QUERY = `
mutation GuestLogon {
  guestLogon {
    ...tokenPayload
  }
}

fragment tokenPayload on TokenPayload {
  __typename
  accessToken
  refreshToken
  customerId
  uniqueShopperId
  customerContext {
    __typename
    hashKey
    customerGroups
  }
  user {
    customerNo
    email
  }
}
`;

const PRODUCT_FRAGMENTS = `
fragment mandatoryMasterFields on Product {
  name
  id
  slug
  header
  subHeader
  orderableColorCount
  displayOutOfStock {
    soldout
    soldoutWithRecommender
    comingsoon
    backsoon
    presale
    displayValue
    __typename
  }
  colors {
    name
    value
    image {
      href
      verticalImageHref
      alt
      __typename
    }
    __typename
  }
  image {
    href
    verticalImageHref
    alt
    __typename
  }
  showExploreCollectionCTA
  __typename
}

fragment mandatoryVariantFields on Variant {
  id
  masterId
  variantId
  slug
  name
  header
  subHeader
  price
  colorValue
  colorName
  ean
  sizeGroups {
    label
    description
    sizes {
      id
      label
      value
      productId
      orderable
      maxOrderableQuantity
      __typename
    }
    __typename
  }
  preview
  images {
    alt
    href
    verticalImageHref
    __typename
  }
  __typename
}
`;

const CATEGORY_PLP_QUERY = `
query CategoryPLP($url: String!, $offset: Int!, $limit: Int!, $preview: PreviewInput) {
  categoryByUrl(url: $url, preview: $preview) {
    id
    name
    url
    products(
      input: {
        filters: []
        limit: $limit
        offset: $offset
        expansions: []
        includeCategoryMetadata: true
        isDraft: "false"
        useScapiSearch: true
      }
    ) {
      totalCount
      nodes {
        __typename
        id
        color
        masterId
        variantProduct {
          ...mandatoryVariantFields
          badges {
            id
            label
            __typename
          }
          percentageDiscountBadge
          salePrice
          productPrice {
            price
            salePrice
            promotionPrice
            isSalePriceElapsed
            tax
            taxRate
            bestPrice
            __typename
          }
          displayOutOfStock {
            soldout
            comingsoon
            backsoon
            presale
            displayValue
            __typename
          }
          orderable
          promotions(page: ProductListingPage) {
            id
            calloutMessage
            __typename
          }
          isAppExclusive
          appOnlyDateTimeFrom
          appOnlyDateTimeTo
          __typename
        }
        masterProduct {
          ...mandatoryMasterFields
          brand
          promotions(page: ProductListingPage) {
            id
            calloutMessage
            __typename
          }
          amountOfReviews
          averageRating
          disableRatings
          disableReviews
          score {
            rating
            amount
            __typename
          }
          __typename
        }
      }
      __typename
    }
    __typename
  }
}
${PRODUCT_FRAGMENTS}
`;

const PRODUCT_SEARCH_QUERY = `
query ProductSearch($q: String, $offset: Int!, $limit: Int!) {
  search(input: { q: $q, filters: [], limit: $limit, offset: $offset }) {
    __typename
    totalCount
    nodes {
      __typename
      id
      color
      masterId
      variantProduct {
        ...mandatoryVariantFields
        badges {
          id
          label
          __typename
        }
        percentageDiscountBadge
        salePrice
        productPrice {
          price
          salePrice
          promotionPrice
          isSalePriceElapsed
          tax
          taxRate
          bestPrice
          __typename
        }
        displayOutOfStock {
          soldout
          comingsoon
          backsoon
          presale
          displayValue
          __typename
        }
        orderable
        promotions(page: ProductListingPage) {
          id
          calloutMessage
          __typename
        }
        isAppExclusive
        appOnlyDateTimeFrom
        appOnlyDateTimeTo
        __typename
      }
      masterProduct {
        ...mandatoryMasterFields
        brand
        promotions(page: ProductListingPage) {
          id
          calloutMessage
          __typename
        }
        amountOfReviews
        averageRating
        disableRatings
        disableReviews
        score {
          rating
          amount
          __typename
        }
        __typename
      }
    }
  }
}
${PRODUCT_FRAGMENTS}
`;

const SEARCH_PRODUCTS_QUERY = `
query searchProducts(
  $location: String!
  $limit: Int!
  $startIndex: Int!
  $sort: String!
  $customAttributes: [ProductSearchInputCustom!]
  $context: ProductSearchInputContext!
) {
  searchProducts(
    input: {
      location: $location
      startIndex: $startIndex
      limit: $limit
      sort: $sort
      customAttributes: $customAttributes
      context: $context
    }
  ) {
    itemsSection {
      results {
        totalItems
        viewSize
        startIndex
      }
      items {
        id
        productSearchHit {
          __typename
          color
          id
          masterId
          masterProduct {
            ...fhMandatoryMasterFields
          }
          variantProduct {
            ...fhMandatoryVariantFields
          }
        }
      }
    }
  }
}

fragment fhMandatoryVariantFields on VariantProductV2 {
  appOnlyDateTimeFrom
  appOnlyDateTimeTo
  badges {
    id
    label
  }
  colorName
  colorValue
  ean
  header
  id
  images {
    alt
    href
    verticalImageHref
  }
  isAppExclusive
  masterId
  name
  orderable
  percentageDiscountBadge
  preview
  productPrice {
    isSalePriceElapsed
    price
    salePrice
    tax
    taxRate
  }
  subHeader
  variantId
}

fragment fhMandatoryMasterFields on ProductV2 {
  name
  id
  header
  brand
  amountOfReviews
  averageRating
  subHeader
  orderableColorCount
  colors {
    name
    value
    image {
      href
      verticalImageHref
      alt
    }
  }
  image {
    alt
    href
    verticalImageHref
  }
  showExploreCollectionCTA
  disableRatings
  disableReviews
}
`;

const PDP_RECOVERY_QUERY = `
query PDP($id: ID!) {
  product(id: $id) {
    id
    amountOfReviews
    averageRating
    variations {
      id
      variantId
      colorValue
      price
      salePrice
      productPrice {
        price
        salePrice
        promotionPrice
        bestPrice
        tax
        taxRate
        isSalePriceElapsed
      }
    }
  }
}
`;

const toPositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const toPumaUrl = (startUrlInput) => {
    const provided = typeof startUrlInput === 'string' ? startUrlInput.trim() : '';
    const raw = provided || DEFAULT_START_URL;

    try {
        if (/^https?:\/\//i.test(raw)) return new URL(raw);
        return new URL(raw, DEFAULT_ORIGIN);
    } catch (error) {
        throw new Error(`Invalid start_url value: "${raw}". ${error.message}`);
    }
};

const normalizeSearchTerm = (value) =>
    String(value || '')
        .trim()
        .slice(0, MAX_SEARCH_TERM_LENGTH);

const encodeSearchLocationValue = (value) =>
    value.replace(/[^\w]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);

const toSearchLocation = (searchTerm) => {
    const normalized = normalizeSearchTerm(searchTerm);
    if (!normalized) return undefined;
    return `$s=${encodeSearchLocationValue(normalized)}`;
};

const parsePumaContext = (startUrlInput) => {
    const urlObject = toPumaUrl(startUrlInput);
    const pathSegments = urlObject.pathname.split('/').filter(Boolean);

    let country = 'us';
    let language = 'en';
    let listingSegments = pathSegments;

    if (
        pathSegments.length >= 2
        && /^[a-z]{2}$/i.test(pathSegments[0])
        && /^[a-z]{2}$/i.test(pathSegments[1])
    ) {
        country = pathSegments[0].toLowerCase();
        language = pathSegments[1].toLowerCase();
        listingSegments = pathSegments.slice(2);
    } else {
        const hostPrefix = urlObject.hostname.split('.')[0];
        if (/^[a-z]{2}$/i.test(hostPrefix)) country = hostPrefix.toLowerCase();
    }

    const categoryPath = listingSegments.length ? `/${listingSegments.join('/')}` : '/';
    const searchTermFromQuery =
        urlObject.searchParams.get('q')
        || urlObject.searchParams.get('query')
        || urlObject.searchParams.get('search')
        || urlObject.searchParams.get('keyword')
        || '';
    const isSearchPath = listingSegments[0]?.toLowerCase() === 'search';
    const pathSearchTerm = isSearchPath && listingSegments.length > 1
        ? decodeURIComponent(listingSegments.slice(1).join(' '))
        : '';
    const searchTerm = (searchTermFromQuery || pathSearchTerm || '').trim();
    const searchLocationFromQuery = (urlObject.searchParams.get('location') || '').trim();
    const searchSort = (urlObject.searchParams.get('sort') || '').trim();
    const searchLocation = searchLocationFromQuery || toSearchLocation(searchTerm);
    const derivedPathSearchTerm = normalizeSearchTerm(listingSegments.join(' '));

    return {
        origin: urlObject.origin,
        startUrl: urlObject.href,
        country,
        language,
        locale: `${language}-${country.toUpperCase()}`,
        endpoint: `${urlObject.origin}/api/graphql`,
        categoryPath,
        searchTerm: searchTerm || undefined,
        derivedPathSearchTerm: derivedPathSearchTerm || undefined,
        searchLocation,
        searchSort: searchSort || DEFAULT_SEARCH_SORT,
        prefersSearchMode: Boolean(searchTerm) || isSearchPath,
    };
};

const removeEmptyValues = (value) => {
    if (value === null || value === undefined) return undefined;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length ? trimmed : undefined;
    }
    if (Array.isArray(value)) {
        const cleaned = value.map(removeEmptyValues).filter((item) => item !== undefined);
        return cleaned.length ? cleaned : undefined;
    }
    if (typeof value === 'object') {
        const cleanedObject = {};
        for (const [key, nestedValue] of Object.entries(value)) {
            const cleanedValue = removeEmptyValues(nestedValue);
            if (cleanedValue !== undefined) cleanedObject[key] = cleanedValue;
        }
        return Object.keys(cleanedObject).length ? cleanedObject : undefined;
    }
    return value;
};

const slugify = (value) =>
    String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'product';

const buildProductUrl = (context, masterId, slugValue, colorCode) => {
    if (!masterId) return undefined;
    const slug = slugify(slugValue || masterId);
    const swatchQuery = colorCode ? `?swatch=${encodeURIComponent(String(colorCode))}` : '';
    return `${context.origin}/${context.country}/${context.language}/pd/${slug}/${masterId}${swatchQuery}`;
};

const buildHeaders = (context, operationName, tokenPayload) => {
    const headers = {
        accept: 'application/graphql-response+json, application/graphql+json, application/json',
        'content-type': 'application/json',
        origin: context.origin,
        referer: context.startUrl,
        'x-operation-name': operationName,
        locale: context.locale,
        'puma-request-source': 'web',
    };

    if (tokenPayload?.accessToken) headers.authorization = `Bearer ${tokenPayload.accessToken}`;
    if (tokenPayload?.refreshToken) headers['refresh-token'] = tokenPayload.refreshToken;
    if (tokenPayload?.customerId) headers['customer-id'] = tokenPayload.customerId;
    if (tokenPayload?.customerContext?.hashKey) headers['customer-group'] = tokenPayload.customerContext.hashKey;

    return headers;
};

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

let client;
const session = { cookie: undefined, checked: false };

const captureCookies = (headers) => {
    const list = typeof headers?.getSetCookie === 'function' ? headers.getSetCookie() : [headers?.get('set-cookie')];
    const pairs = (list || [])
        .filter(Boolean)
        .map((value) => value.split(';')[0].trim())
        .filter(Boolean);
    return pairs.length ? pairs.join('; ') : undefined;
};

// Puma's edge answers GraphQL POSTs without a session cookie with a 503 first-byte timeout.
const refreshSessionCookie = async (context) => {
    session.checked = true;
    try {
        const response = await client.fetch(`${context.origin}/robots.txt`);
        if (!response.ok) {
            log.warning(`Session bootstrap returned HTTP ${response.status}.`);
            return;
        }
        session.cookie = captureCookies(response.headers);
    } catch (error) {
        session.checked = false;
        log.warning(`Session bootstrap failed: ${error.message}`);
    }
};

const extractErrorCodes = (errors) =>
    Array.isArray(errors) ? errors.map((error) => error?.extensions?.code || error?.message).filter(Boolean) : [];

const graphqlRequest = async ({ context, operationName, tokenPayload, payload }) => {
    let lastError;

    for (let attempt = 1; attempt <= MAX_REQUEST_ATTEMPTS; attempt++) {
        if (!session.cookie && !session.checked) await refreshSessionCookie(context);

        const headers = buildHeaders(context, operationName, tokenPayload);
        if (session.cookie) headers.cookie = session.cookie;

        let response;
        try {
            response = await client.fetch(context.endpoint, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload),
            });
        } catch (error) {
            lastError = error;
        }

        if (response) {
            const body = await response.text();
            if (response.ok) {
                let parsed;
                try {
                    parsed = JSON.parse(body);
                } catch (error) {
                    throw new Error(`GraphQL returned invalid JSON: ${error.message}`);
                }

                const errorCodes = extractErrorCodes(parsed?.errors);
                if (errorCodes.includes('INTERNAL_SERVER_ERROR') && attempt < MAX_REQUEST_ATTEMPTS) {
                    lastError = new Error(`GraphQL error: ${errorCodes.join(', ')}`);
                    log.warning(`GraphQL call "${operationName}" attempt ${attempt}/${MAX_REQUEST_ATTEMPTS} failed: ${lastError.message}`);
                    await sleep(1000 * attempt + Math.random() * 500);
                    continue;
                }

                return parsed;
            }

            lastError = new Error(`GraphQL HTTP ${response.status}: ${body.slice(0, 300)}`);
            if (!RETRYABLE_STATUS.has(response.status)) throw lastError;

            if (response.status === 503) {
                session.cookie = undefined;
                session.checked = false;
            }
            if (attempt < MAX_REQUEST_ATTEMPTS) {
                const retryAfter = Number.parseInt(response.headers.get('retry-after') || '', 10);
                const delay = Number.isFinite(retryAfter) && retryAfter > 0
                    ? Math.min(retryAfter, 30) * 1000
                    : 1000 * attempt + Math.random() * 500;
                log.warning(`GraphQL call "${operationName}" attempt ${attempt}/${MAX_REQUEST_ATTEMPTS} failed: ${lastError.message}`);
                await sleep(delay);
            }
        } else if (attempt < MAX_REQUEST_ATTEMPTS) {
            log.warning(`GraphQL call "${operationName}" attempt ${attempt}/${MAX_REQUEST_ATTEMPTS} failed: ${lastError.message}`);
            await sleep(1000 * attempt + Math.random() * 500);
        }
    }

    throw lastError || new Error(`GraphQL call "${operationName}" failed.`);
};

const fetchGuestToken = ({ context }) =>
    graphqlRequest({
        context,
        operationName: 'GuestLogon',
        payload: {
            operationName: 'GuestLogon',
            query: GUEST_LOGON_QUERY,
            variables: {},
        },
    });

const fetchCategoryPage = ({ context, tokenPayload, categoryPath, offset, limit }) =>
    graphqlRequest({
        context,
        operationName: 'CategoryPLP',
        tokenPayload,
        payload: {
            operationName: 'CategoryPLP',
            query: CATEGORY_PLP_QUERY,
            variables: {
                url: categoryPath,
                offset,
                limit,
                preview: { global: false },
            },
        },
    });

const fetchSearchPage = ({ context, tokenPayload, searchTerm, offset, limit }) =>
    graphqlRequest({
        context,
        operationName: 'ProductSearch',
        tokenPayload,
        payload: {
            operationName: 'ProductSearch',
            query: PRODUCT_SEARCH_QUERY,
            variables: {
                q: searchTerm || undefined,
                offset,
                limit,
            },
        },
    });

const fetchSearchProductsPage = ({
    context,
    tokenPayload,
    searchLocation,
    searchSort,
    startIndex,
    limit,
}) =>
    graphqlRequest({
        context,
        operationName: 'searchProducts',
        tokenPayload,
        payload: {
            operationName: 'searchProducts',
            query: SEARCH_PRODUCTS_QUERY,
            variables: {
                location: searchLocation,
                limit,
                startIndex,
                sort: searchSort || DEFAULT_SEARCH_SORT,
                customAttributes: [],
                context: {
                    view: 'search',
                    platform: 'web',
                },
            },
        },
    });

const fetchPdpRecovery = ({ context, tokenPayload, masterId }) =>
    graphqlRequest({
        context,
        operationName: 'PDP',
        tokenPayload,
        payload: {
            operationName: 'PDP',
            query: PDP_RECOVERY_QUERY,
            variables: { id: String(masterId) },
        },
    });

const pickFirstValue = (...values) => {
    for (const value of values) {
        if (value !== null && value !== undefined && value !== '') return value;
    }
    return undefined;
};

const getProductContainers = (node) => {
    const master =
        node?.masterProduct
        || node?.productMaster
        || node?.master
        || node?.product?.masterProduct
        || {};
    const variant =
        node?.variantProduct
        || node?.variant
        || node?.productVariant
        || node?.product?.variantProduct
        || {};
    return { master, variant };
};

const mapProductRecord = ({ node, category, context, offset, sourceMode, activePath, searchTerm }) => {
    const { master, variant } = getProductContainers(node);
    const productPrice = variant?.productPrice || {};
    const primaryImage = (Array.isArray(variant.images) && variant.images[0]) || master?.image || {};
    const colorCode = pickFirstValue(variant?.colorValue, variant?.color, node?.color, master?.color);
    const masterId = pickFirstValue(node?.masterId, variant?.masterId, master?.masterId, master?.id);
    const slugValue = pickFirstValue(variant?.slug, master?.slug, variant?.name, master?.name, master?.title);

    const record = {
        source: 'puma',
        source_mode: sourceMode,
        category_url: context.startUrl,
        category_path: activePath,
        category_id: category?.id,
        category_name: category?.name,
        search_term: searchTerm,
        page_offset: offset,

        product_id: pickFirstValue(node?.id, variant?.id, variant?.productId),
        variant_id: pickFirstValue(variant?.variantId, variant?.id, node?.variantId),
        master_id: masterId,
        sku: pickFirstValue(variant?.id, variant?.sku, variant?.productId),
        ean: variant?.ean,
        product_url: buildProductUrl(context, masterId, slugValue, colorCode),

        name: pickFirstValue(variant?.name, master?.name, master?.title, variant?.title),
        header: pickFirstValue(variant?.header, master?.header, variant?.title, master?.title),
        sub_header: pickFirstValue(variant?.subHeader, master?.subHeader, variant?.subtitle, master?.subtitle),
        brand: master?.brand,
        color_name: pickFirstValue(variant?.colorName, variant?.color, master?.colorName),
        color_code: colorCode,
        orderable: variant?.orderable,
        orderable_color_count: master?.orderableColorCount,

        app_exclusive: variant?.isAppExclusive,
        app_only_from: variant?.appOnlyDateTimeFrom,
        app_only_to: variant?.appOnlyDateTimeTo,

        price_regular: toNumberOrUndefined(
            pickFirstValue(
                productPrice?.price,
                variant?.price,
                variant?.pricing?.price,
                variant?.pricing?.regularPrice,
                variant?.priceData?.price,
                variant?.priceData?.regular,
            ),
        ),
        price_sale: toNumberOrUndefined(
            pickFirstValue(
                productPrice?.salePrice,
                variant?.salePrice,
                variant?.pricing?.salePrice,
                variant?.priceData?.sale,
            ),
        ),
        price_promotion: toNumberOrUndefined(
            pickFirstValue(
                productPrice?.promotionPrice,
                variant?.promotionPrice,
                variant?.pricing?.promotionPrice,
            ),
        ),
        price_best: toNumberOrUndefined(
            pickFirstValue(
                productPrice?.bestPrice,
                variant?.bestPrice,
                variant?.pricing?.bestPrice,
                variant?.priceData?.best,
            ),
        ),
        price_tax: toNumberOrUndefined(productPrice?.tax),
        price_tax_rate: toNumberOrUndefined(productPrice?.taxRate),
        is_sale_price_elapsed: productPrice?.isSalePriceElapsed,

        rating: master?.averageRating,
        review_count: master?.amountOfReviews,
        score_rating: master?.score?.rating,
        score_amount: master?.score?.amount,

        badge_labels: Array.isArray(variant?.badges)
            ? variant.badges.map((badge) => badge?.label).filter(Boolean)
            : undefined,
        variant_promotion_messages: Array.isArray(variant?.promotions)
            ? variant.promotions.map((promotion) => promotion?.calloutMessage).filter(Boolean)
            : undefined,
        master_promotion_messages: Array.isArray(master?.promotions)
            ? master.promotions.map((promotion) => promotion?.calloutMessage).filter(Boolean)
            : undefined,

        image_url: primaryImage?.href,
        image_vertical_url: primaryImage?.verticalImageHref,
        image_alt: primaryImage?.alt,
        all_image_urls: Array.isArray(variant?.images)
            ? variant.images.map((image) => image?.href).filter(Boolean)
            : undefined,

        sizes: Array.isArray(variant?.sizeGroups)
            ? variant.sizeGroups.map((group) => ({
                label: group?.label,
                description: group?.description,
                sizes: Array.isArray(group?.sizes)
                    ? group.sizes.map((size) => ({
                        id: size?.id,
                        label: size?.label,
                        value: size?.value,
                        product_id: size?.productId,
                        orderable: size?.orderable,
                        max_orderable_quantity: size?.maxOrderableQuantity,
                    }))
                    : undefined,
            }))
            : undefined,

        color_options: Array.isArray(master?.colors)
            ? master.colors.map((color) => ({
                name: color?.name,
                value: color?.value,
                image_url: color?.image?.href,
            }))
            : undefined,

        scraped_at: new Date().toISOString(),
    };

    return removeEmptyValues(record);
};

function toNumberOrUndefined(value) {
    if (value === null || value === undefined || value === '') return undefined;
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'string') {
        const normalized = value.replace(/[^0-9.-]/g, '');
        if (!normalized) return undefined;
        const parsed = Number.parseFloat(normalized);
        return Number.isFinite(parsed) ? parsed : undefined;
    }
    if (typeof value === 'object') {
        return toNumberOrUndefined(
            value?.amount
            ?? value?.value
            ?? value?.current
            ?? value?.raw
            ?? value?.price,
        );
    }
    return undefined;
}

function isMissingOrZeroPrice(value) {
    const num = toNumberOrUndefined(value);
    return num === undefined || num === 0;
}

const getRecoveryKeysFromRecord = (record) => [
    record?.variant_id ? `variant:${record.variant_id}` : undefined,
    record?.sku ? `sku:${record.sku}` : undefined,
    record?.product_id && record?.color_code ? `productColor:${record.product_id}:${record.color_code}` : undefined,
    record?.product_id ? `product:${record.product_id}` : undefined,
].filter(Boolean);

const getRecoveryKeysFromNode = (node) => {
    const { master, variant } = getProductContainers(node);
    const productId = pickFirstValue(node?.id, master?.id, variant?.masterId, node?.masterId);
    const variantId = pickFirstValue(variant?.variantId, variant?.id, node?.variantId);
    const sku = variant?.id;
    const colorCode = pickFirstValue(variant?.colorValue, node?.color, variant?.color);

    return [
        variantId ? `variant:${variantId}` : undefined,
        sku ? `sku:${sku}` : undefined,
        productId && colorCode ? `productColor:${productId}:${colorCode}` : undefined,
        productId ? `product:${productId}` : undefined,
    ].filter(Boolean);
};

const extractRecoveryFieldsFromNode = (node) => {
    const { master, variant } = getProductContainers(node);
    const productPrice = variant?.productPrice || {};

    return removeEmptyValues({
        price_regular: toNumberOrUndefined(pickFirstValue(productPrice?.price, variant?.price)),
        price_sale: toNumberOrUndefined(pickFirstValue(productPrice?.salePrice, variant?.salePrice)),
        price_promotion: toNumberOrUndefined(productPrice?.promotionPrice),
        price_best: toNumberOrUndefined(productPrice?.bestPrice),
        price_tax: toNumberOrUndefined(productPrice?.tax),
        price_tax_rate: toNumberOrUndefined(productPrice?.taxRate),
        is_sale_price_elapsed: productPrice?.isSalePriceElapsed,
        rating: toNumberOrUndefined(master?.averageRating),
        review_count: toNumberOrUndefined(master?.amountOfReviews),
    });
};

const extractRecoveryFieldsFromPdpVariant = (variant, product) =>
    removeEmptyValues({
        price_regular: toNumberOrUndefined(pickFirstValue(variant?.productPrice?.price, variant?.price)),
        price_sale: toNumberOrUndefined(pickFirstValue(variant?.productPrice?.salePrice, variant?.salePrice)),
        price_promotion: toNumberOrUndefined(variant?.productPrice?.promotionPrice),
        price_best: toNumberOrUndefined(variant?.productPrice?.bestPrice),
        price_tax: toNumberOrUndefined(variant?.productPrice?.tax),
        price_tax_rate: toNumberOrUndefined(variant?.productPrice?.taxRate),
        is_sale_price_elapsed: variant?.productPrice?.isSalePriceElapsed,
        rating: toNumberOrUndefined(product?.averageRating),
        review_count: toNumberOrUndefined(product?.amountOfReviews),
    });

await Actor.init();

try {
    const input = (await Actor.getInput()) || {};
    const startUrlInput = input.start_url || input.startUrl;
    const context = parsePumaContext(startUrlInput);
    const resultsWanted = toPositiveInt(input.results_wanted, DEFAULT_RESULTS_WANTED);
    const pageSize = 24;
    const maxPages = toPositiveInt(input.max_pages, DEFAULT_MAX_PAGES);
    const proxyConfiguration = input.proxyConfiguration?.useApifyProxy || input.proxyConfiguration?.proxyUrls?.length
        ? await Actor.createProxyConfiguration(input.proxyConfiguration)
        : undefined;
    const proxyUrl = proxyConfiguration ? await proxyConfiguration.newUrl() : undefined;
    client = new Impit({ browser: 'chrome', ...(proxyUrl && { proxyUrl }) });

    let guestLogonResponse = await fetchGuestToken({ context });
    const guestErrorCodes = extractErrorCodes(guestLogonResponse?.errors);
    if (guestErrorCodes.length) throw new Error(`GuestLogon failed: ${guestErrorCodes.join(', ')}`);

    let tokenPayload = guestLogonResponse?.data?.guestLogon;
    if (!tokenPayload?.accessToken) throw new Error('GuestLogon did not return a valid access token.');

    let sourceMode = context.prefersSearchMode ? 'search' : 'category';
    let activeCategoryPath = context.categoryPath;
    let activeSearchTerm = context.searchTerm;
    let activeSearchLocation = context.searchLocation;
    const activeSearchSort = context.searchSort || DEFAULT_SEARCH_SORT;
    let searchApiMode = activeSearchLocation ? 'searchProducts' : 'legacySearch';
    let switchedToLegacySearch = searchApiMode === 'legacySearch';
    let switchedToSearch = sourceMode === 'search';
    let triedRootFallback = activeCategoryPath === '/';
    let triedDefaultFallback = activeCategoryPath === DEFAULT_CATEGORY_PATH;
    let triedDerivedSearchLocationFallback = !context.searchTerm;
    let triedPathSearchFallback = false;

    const seenIds = new Set();
    let totalSaved = 0;
    let offset = 0;
    let totalCount = Number.MAX_SAFE_INTEGER;
    let pagesScraped = 0;

    log.info(
        `Starting Puma extraction (${sourceMode}) from ${context.startUrl} with target ${resultsWanted} products, max pages ${maxPages}.`,
    );

    while (totalSaved < resultsWanted && offset < totalCount && pagesScraped < maxPages) {
        const limit = pageSize;
        let pageResponse;

        if (sourceMode === 'search') {
            if (searchApiMode === 'searchProducts') {
                pageResponse = await fetchSearchProductsPage({
                    context,
                    tokenPayload,
                    searchLocation: activeSearchLocation,
                    searchSort: activeSearchSort,
                    startIndex: offset,
                    limit,
                });
            } else {
                pageResponse = await fetchSearchPage({
                    context,
                    tokenPayload,
                    searchTerm: activeSearchTerm,
                    offset,
                    limit,
                });
            }
        } else {
            pageResponse = await fetchCategoryPage({
                context,
                tokenPayload,
                categoryPath: activeCategoryPath,
                offset,
                limit,
            });
        }

        let errorCodes = extractErrorCodes(pageResponse?.errors);
        if (errorCodes.includes('UNAUTHENTICATED')) {
            log.warning(`${sourceMode} request unauthenticated. Refreshing guest token.`);
            guestLogonResponse = await fetchGuestToken({ context });
            tokenPayload = guestLogonResponse?.data?.guestLogon;

            if (sourceMode === 'search') {
                if (searchApiMode === 'searchProducts') {
                    pageResponse = await fetchSearchProductsPage({
                        context,
                        tokenPayload,
                        searchLocation: activeSearchLocation,
                        searchSort: activeSearchSort,
                        startIndex: offset,
                        limit,
                    });
                } else {
                    pageResponse = await fetchSearchPage({
                        context,
                        tokenPayload,
                        searchTerm: activeSearchTerm,
                        offset,
                        limit,
                    });
                }
            } else {
                pageResponse = await fetchCategoryPage({
                    context,
                    tokenPayload,
                    categoryPath: activeCategoryPath,
                    offset,
                    limit,
                });
            }
            errorCodes = extractErrorCodes(pageResponse?.errors);
        }

        if (errorCodes.length) {
            if (sourceMode === 'search' && searchApiMode === 'searchProducts' && !switchedToLegacySearch) {
                switchedToLegacySearch = true;
                searchApiMode = 'legacySearch';
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                log.warning(`searchProducts query failed (${errorCodes.join(', ')}). Falling back to ProductSearch.`);
                continue;
            }
            throw new Error(`${sourceMode} query failed: ${errorCodes.join(', ')}`);
        }


        const category = sourceMode === 'category' ? pageResponse?.data?.categoryByUrl : undefined;
        let nodes = [];

        if (sourceMode === 'category') {
            const products = category?.products;
            nodes = Array.isArray(products?.nodes) ? products.nodes : [];
            totalCount = Number.isFinite(products?.totalCount) ? products.totalCount : totalCount;
        } else if (searchApiMode === 'searchProducts') {
            const itemsSection = pageResponse?.data?.searchProducts?.itemsSection;
            const items = Array.isArray(itemsSection?.items) ? itemsSection.items : [];
            nodes = items.map((item) => item?.productSearchHit).filter(Boolean);
            totalCount = Number.isFinite(itemsSection?.results?.totalItems)
                ? itemsSection.results.totalItems
                : totalCount;
        } else {
            const products = pageResponse?.data?.search;
            nodes = Array.isArray(products?.nodes) ? products.nodes : [];
            totalCount = Number.isFinite(products?.totalCount) ? products.totalCount : totalCount;
        }

        if (!nodes.length) {
            if (sourceMode === 'search' && searchApiMode === 'searchProducts') {
                const derivedLocation = toSearchLocation(activeSearchTerm);
                if (
                    derivedLocation
                    && activeSearchLocation
                    && derivedLocation !== activeSearchLocation
                    && !triedDerivedSearchLocationFallback
                ) {
                    triedDerivedSearchLocationFallback = true;
                    activeSearchLocation = derivedLocation;
                    offset = 0;
                    totalCount = Number.MAX_SAFE_INTEGER;
                    log.warning('searchProducts returned no products for provided location. Retrying with derived search location.');
                    continue;
                }

                if (!switchedToLegacySearch) {
                    switchedToLegacySearch = true;
                    searchApiMode = 'legacySearch';
                    offset = 0;
                    totalCount = Number.MAX_SAFE_INTEGER;
                    log.warning('searchProducts returned no products. Falling back to ProductSearch.');
                    continue;
                }
            }

            if (sourceMode === 'category' && context.prefersSearchMode && !switchedToSearch) {
                switchedToSearch = true;
                sourceMode = 'search';
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                searchApiMode = activeSearchLocation ? 'searchProducts' : 'legacySearch';
                log.warning('Category query returned no products for a search-style URL. Switching to ProductSearch.');
                continue;
            }

            if (sourceMode === 'category' && !triedPathSearchFallback && context.derivedPathSearchTerm) {
                triedPathSearchFallback = true;
                sourceMode = 'search';
                switchedToSearch = true;
                activeSearchTerm = context.derivedPathSearchTerm;
                activeSearchLocation = toSearchLocation(activeSearchTerm);
                searchApiMode = activeSearchLocation ? 'searchProducts' : 'legacySearch';
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                log.warning(`Category returned no products. Falling back to search term "${activeSearchTerm}".`);
                continue;
            }

            if (sourceMode === 'category' && !triedRootFallback) {
                triedRootFallback = true;
                activeCategoryPath = '/';
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                log.warning('Category path returned no products. Retrying with country root path "/".');
                continue;
            }

            if (sourceMode === 'category' && !triedDefaultFallback) {
                triedDefaultFallback = true;
                activeCategoryPath = DEFAULT_CATEGORY_PATH;
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                log.warning(`Country root returned no products. Retrying default category "${DEFAULT_CATEGORY_PATH}".`);
                continue;
            }

            if (sourceMode === 'search' && !triedDefaultFallback) {
                triedDefaultFallback = true;
                sourceMode = 'category';
                activeCategoryPath = DEFAULT_CATEGORY_PATH;
                offset = 0;
                totalCount = Number.MAX_SAFE_INTEGER;
                log.warning(`Search returned no products. Retrying fallback category "${DEFAULT_CATEGORY_PATH}".`);
                continue;
            }

            log.info('No more products returned by API. Stopping.');
            break;
        }

        const apiRecoveryByKey = new Map();
        if (sourceMode === 'search' && searchApiMode === 'searchProducts') {
            const needsPdpMasterIds = new Set();
            for (const node of nodes) {
                const preMapped = mapProductRecord({
                    node,
                    category,
                    context,
                    offset,
                    sourceMode,
                    activePath: '/search',
                    searchTerm: activeSearchTerm,
                });
                if (!preMapped) continue;
                const needsRecoveryPrice = isMissingOrZeroPrice(preMapped.price_regular)
                    && isMissingOrZeroPrice(preMapped.price_sale)
                    && isMissingOrZeroPrice(preMapped.price_best);
                const needsRecoveryStats = isMissingOrZeroPrice(preMapped.rating)
                    || isMissingOrZeroPrice(preMapped.review_count);
                if ((needsRecoveryPrice || needsRecoveryStats) && preMapped.master_id) {
                    needsPdpMasterIds.add(preMapped.master_id);
                }
            }

            if (needsPdpMasterIds.size) {
                const masterIds = [...needsPdpMasterIds];
                const chunkSize = 4;
                const tokenSnapshot = tokenPayload;
                for (let i = 0; i < masterIds.length; i += chunkSize) {
                    const chunk = masterIds.slice(i, i + chunkSize);
                    const results = await Promise.all(chunk.map(async (masterId) => {
                        try {
                            const pdpResponse = await fetchPdpRecovery({
                                context,
                                tokenPayload: tokenSnapshot,
                                masterId,
                            });
                            if (extractErrorCodes(pdpResponse?.errors).length) return null;
                            return pdpResponse?.data?.product;
                        } catch {
                            return null;
                        }
                    }));

                    for (const product of results) {
                        if (!product) continue;
                        const productLevel = removeEmptyValues({
                            rating: toNumberOrUndefined(product?.averageRating),
                            review_count: toNumberOrUndefined(product?.amountOfReviews),
                        });
                        const variants = Array.isArray(product?.variations) ? product.variations : [];
                        for (const variant of variants) {
                            const fields = removeEmptyValues({
                                ...extractRecoveryFieldsFromPdpVariant(variant, product),
                                ...productLevel,
                            });
                            if (!fields) continue;
                            const recoveryNode = {
                                id: product?.id,
                                color: variant?.colorValue,
                                masterId: product?.id,
                                masterProduct: {
                                    id: product?.id,
                                    averageRating: product?.averageRating,
                                    amountOfReviews: product?.amountOfReviews,
                                },
                                variantProduct: {
                                    id: variant?.id,
                                    variantId: variant?.variantId,
                                    colorValue: variant?.colorValue,
                                    price: variant?.price,
                                    salePrice: variant?.salePrice,
                                    productPrice: variant?.productPrice,
                                },
                            };
                            const keys = getRecoveryKeysFromNode(recoveryNode);
                            for (const key of keys) apiRecoveryByKey.set(key, fields);
                        }
                    }
                }
            }

            if (!apiRecoveryByKey.size && activeSearchTerm) {
                try {
                    const legacyRecoveryResponse = await fetchSearchPage({
                        context,
                        tokenPayload,
                        searchTerm: activeSearchTerm,
                        offset,
                        limit,
                    });
                    const legacyErrors = extractErrorCodes(legacyRecoveryResponse?.errors);
                    if (!legacyErrors.length) {
                        const legacyNodes = legacyRecoveryResponse?.data?.search?.nodes;
                        if (Array.isArray(legacyNodes) && legacyNodes.length) {
                            for (const legacyNode of legacyNodes) {
                                const fields = extractRecoveryFieldsFromNode(legacyNode);
                                if (!fields) continue;
                                const keys = getRecoveryKeysFromNode(legacyNode);
                                for (const key of keys) apiRecoveryByKey.set(key, fields);
                            }
                        }
                    }
                } catch (error) {
                    log.warning(`ProductSearch recovery skipped for page offset ${offset}: ${error.message}`);
                }
            }
        }

        const batch = [];
        for (const node of nodes) {
            if (totalSaved + batch.length >= resultsWanted) break;
            let mapped = mapProductRecord({
                node,
                category,
                context,
                offset,
                sourceMode,
                activePath: sourceMode === 'search' ? '/search' : activeCategoryPath,
                searchTerm: sourceMode === 'search' ? activeSearchTerm : undefined,
            });
            const needsRecoveryPrice = mapped
                && isMissingOrZeroPrice(mapped.price_regular)
                && isMissingOrZeroPrice(mapped.price_sale)
                && isMissingOrZeroPrice(mapped.price_best);
            const needsRecoveryStats = mapped
                && (
                    isMissingOrZeroPrice(mapped.rating)
                    || isMissingOrZeroPrice(mapped.review_count)
                    || isMissingOrZeroPrice(mapped.price_tax)
                    || isMissingOrZeroPrice(mapped.price_tax_rate)
                );

            if ((needsRecoveryPrice || needsRecoveryStats) && apiRecoveryByKey.size) {
                const recoveryKeys = getRecoveryKeysFromRecord(mapped);
                let recovered;
                for (const key of recoveryKeys) {
                    recovered = apiRecoveryByKey.get(key);
                    if (recovered) break;
                }

                if (recovered) {
                    mapped = removeEmptyValues({
                        ...mapped,
                        price_regular: isMissingOrZeroPrice(mapped.price_regular) ? recovered.price_regular : mapped.price_regular,
                        price_sale: isMissingOrZeroPrice(mapped.price_sale) ? recovered.price_sale : mapped.price_sale,
                        price_promotion: isMissingOrZeroPrice(mapped.price_promotion) ? recovered.price_promotion : mapped.price_promotion,
                        price_best: isMissingOrZeroPrice(mapped.price_best) ? recovered.price_best : mapped.price_best,
                        price_tax: isMissingOrZeroPrice(mapped.price_tax) ? recovered.price_tax : mapped.price_tax,
                        price_tax_rate: isMissingOrZeroPrice(mapped.price_tax_rate) ? recovered.price_tax_rate : mapped.price_tax_rate,
                        is_sale_price_elapsed:
                            mapped.is_sale_price_elapsed === false || mapped.is_sale_price_elapsed === true
                                ? mapped.is_sale_price_elapsed
                                : recovered.is_sale_price_elapsed,
                        rating: isMissingOrZeroPrice(mapped.rating) ? recovered.rating : mapped.rating,
                        review_count: isMissingOrZeroPrice(mapped.review_count) ? recovered.review_count : mapped.review_count,
                    });
                }
            }

            const dedupeKey = mapped?.variant_id || mapped?.product_id;
            if (!mapped || !dedupeKey || seenIds.has(dedupeKey)) continue;
            seenIds.add(dedupeKey);
            batch.push(mapped);
        }

        if (batch.length) {
            await Actor.pushData(batch);
            totalSaved += batch.length;
        }

        const offsetLabel = sourceMode === 'search' && searchApiMode === 'searchProducts' ? 'startIndex' : 'offset';
        log.info(`Saved ${batch.length} products from ${sourceMode} ${offsetLabel} ${offset}. Total: ${totalSaved}/${resultsWanted}.`);

        offset += nodes.length;
        pagesScraped++;
        if (nodes.length < limit) break;
    }

    log.info(`Finished Puma extraction. Saved ${totalSaved} products.`);
    await Actor.exit();
} catch (error) {
    log.error(`Puma extraction failed: ${error.message}`);
    await Actor.exit({ exitCode: 1 });
}
