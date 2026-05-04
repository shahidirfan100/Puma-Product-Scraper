import { existsSync, readFileSync } from 'node:fs';

import { Actor, log } from 'apify';
import { load } from 'cheerio';
import { gotScraping } from 'got-scraping';

const DEFAULT_START_URL = 'https://us.puma.com/us/en/men/shoes';
const DEFAULT_RESULTS_WANTED = 20;
const DEFAULT_MAX_PAGES = 1;
const DEFAULT_ORIGIN = 'https://us.puma.com';
const DEFAULT_CATEGORY_PATH = '/men/shoes';
const DEFAULT_SEARCH_SORT = 'default';
const MAX_SEARCH_TERM_LENGTH = 40;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:147.0) Gecko/20100101 Firefox/147.0';
const GRAPHQL_CLIENT_NAME = 'nitro-fe';
const GRAPHQL_CLIENT_VERSION = '5050c04b52ebc1f4eb114509fb33d303b5172b81';
const GRAPHQL_HEADER_PROFILES = ['full', 'noClientMeta', 'minimal'];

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

const toPositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const loadInputJsonFallback = () => {
    if (!existsSync('INPUT.json')) return {};
    try {
        const parsed = JSON.parse(readFileSync('INPUT.json', 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
        log.warning(`Could not parse INPUT.json fallback: ${error.message}`);
        return {};
    }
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
        'x-operation-name': operationName,
        locale: context.locale,
        'puma-request-source': 'web',
        referer: context.startUrl,
        'user-agent': USER_AGENT,
    };

    if (tokenPayload?.accessToken) headers.authorization = `Bearer ${tokenPayload.accessToken}`;
    if (tokenPayload?.refreshToken) headers['refresh-token'] = tokenPayload.refreshToken;
    if (tokenPayload?.customerId) headers['customer-id'] = tokenPayload.customerId;
    if (tokenPayload?.customerContext?.hashKey) headers['customer-group'] = tokenPayload.customerContext.hashKey;

    return headers;
};

const buildHeadersByProfile = (context, operationName, tokenPayload, profile) => {
    const headers = buildHeaders(context, operationName, tokenPayload);

    if (profile === 'full') {
        headers['x-graphql-client-name'] = GRAPHQL_CLIENT_NAME;
        headers['x-graphql-client-version'] = GRAPHQL_CLIENT_VERSION;
        return headers;
    }

    if (profile === 'noClientMeta') {
        return headers;
    }

    return {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: headers.authorization,
        referer: headers.referer,
        'user-agent': headers['user-agent'],
    };
};

const graphqlRequest = async ({ endpoint, headers, payload, proxyConfiguration }) => {
    const proxyUrl = proxyConfiguration ? await proxyConfiguration.newUrl() : undefined;

    const response = await gotScraping.post(endpoint, {
        headers,
        body: JSON.stringify(payload),
        proxyUrl,
        throwHttpErrors: false,
        timeout: { request: 60_000 },
        retry: { limit: 1 },
    });

    const statusCode = response.statusCode ?? response.status ?? 0;
    const body = response.body || '';
    if (statusCode >= 400) {
        throw new Error(`GraphQL HTTP ${statusCode}: ${String(body).slice(0, 300)}`);
    }

    try {
        return JSON.parse(body);
    } catch (error) {
        throw new Error(`GraphQL returned invalid JSON: ${error.message}`);
    }
};

const extractErrorCodes = (errors) =>
    Array.isArray(errors) ? errors.map((error) => error?.extensions?.code || error?.message).filter(Boolean) : [];

const graphqlRequestWithAutoHeaders = async ({
    context,
    operationName,
    tokenPayload,
    payload,
    proxyConfiguration,
}) => {
    let lastError;

    for (const profile of GRAPHQL_HEADER_PROFILES) {
        try {
            return await graphqlRequest({
                endpoint: context.endpoint,
                headers: buildHeadersByProfile(context, operationName, tokenPayload, profile),
                payload,
                proxyConfiguration,
            });
        } catch (error) {
            lastError = error;
            log.warning(`GraphQL call "${operationName}" failed with header profile "${profile}": ${error.message}`);
        }
    }

    throw lastError || new Error(`GraphQL call "${operationName}" failed.`);
};

const fetchGuestToken = ({ context, proxyConfiguration }) =>
    graphqlRequestWithAutoHeaders({
        context,
        operationName: 'GuestLogon',
        payload: {
            operationName: 'GuestLogon',
            query: GUEST_LOGON_QUERY,
            variables: {},
        },
        proxyConfiguration,
    });

const fetchCategoryPage = ({ context, tokenPayload, categoryPath, offset, limit, proxyConfiguration }) =>
    graphqlRequestWithAutoHeaders({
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
        proxyConfiguration,
    });

const fetchSearchPage = ({ context, tokenPayload, searchTerm, offset, limit, proxyConfiguration }) =>
    graphqlRequestWithAutoHeaders({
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
        proxyConfiguration,
    });

const fetchSearchProductsPage = ({
    context,
    tokenPayload,
    searchLocation,
    searchSort,
    startIndex,
    limit,
    proxyConfiguration,
}) =>
    graphqlRequestWithAutoHeaders({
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
        proxyConfiguration,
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

function parsePriceFromJsonLd(html) {
    const $ = load(html);
    const scripts = $('script[type="application/ld+json"]').toArray();

    for (const script of scripts) {
        const jsonText = $(script).text()?.trim();
        if (!jsonText) continue;

        try {
            const parsed = JSON.parse(jsonText);
            const nodes = Array.isArray(parsed) ? parsed : [parsed];
            for (const node of nodes) {
                const offers = node?.offers;
                let offerList = [];
                if (Array.isArray(offers)) {
                    offerList = offers;
                } else if (offers) {
                    offerList = [offers];
                }
                for (const offer of offerList) {
                    const regular = toNumberOrUndefined(
                        offer?.price
                        ?? offer?.priceSpecification?.price
                        ?? offer?.priceSpecification?.value,
                    );
                    const low = toNumberOrUndefined(offer?.lowPrice);
                    const high = toNumberOrUndefined(offer?.highPrice);
                    const sale = toNumberOrUndefined(
                        offer?.salePrice
                        ?? offer?.priceSpecification?.salePrice
                        ?? offer?.priceSpecification?.minPrice,
                    );
                    const currency = offer?.priceCurrency || offer?.priceSpecification?.priceCurrency;
                    const tax = toNumberOrUndefined(
                        offer?.priceSpecification?.valueAddedTaxIncluded
                            ?? offer?.priceSpecification?.tax,
                    );
                    const taxRate = toNumberOrUndefined(offer?.priceSpecification?.taxRate);

                    if (regular !== undefined || low !== undefined || high !== undefined || sale !== undefined) {
                        return {
                            price_regular: regular ?? low ?? high,
                            price_sale: sale,
                            price_best: sale ?? regular ?? low ?? high,
                            price_currency: currency,
                            price_tax: tax,
                            price_tax_rate: taxRate,
                        };
                    }
                }
            }
        } catch {
            // Ignore invalid JSON-LD blocks.
        }
    }

    return undefined;
}

function parsePriceFromMeta(html) {
    const $ = load(html);
    const metaPrice = toNumberOrUndefined(
        $('meta[property="product:price:amount"]').attr('content')
        || $('meta[itemprop="price"]').attr('content')
        || $('[itemprop="price"]').attr('content')
        || $('[itemprop="price"]').text(),
    );
    const currency =
        $('meta[property="product:price:currency"]').attr('content')
        || $('meta[itemprop="priceCurrency"]').attr('content')
        || $('[itemprop="priceCurrency"]').attr('content');

    if (metaPrice === undefined) return undefined;
    return {
        price_regular: metaPrice,
        price_best: metaPrice,
        price_currency: currency,
    };
}

function parseProductStatsFromJsonLd(html) {
    const $ = load(html);
    const scripts = $('script[type="application/ld+json"]').toArray();

    for (const script of scripts) {
        const jsonText = $(script).text()?.trim();
        if (!jsonText) continue;
        try {
            const parsed = JSON.parse(jsonText);
            const nodes = Array.isArray(parsed) ? parsed : [parsed];
            for (const node of nodes) {
                const ratingValue = toNumberOrUndefined(
                    node?.aggregateRating?.ratingValue
                    ?? node?.aggregateRating?.value
                    ?? node?.ratingValue,
                );
                const reviewCount = toNumberOrUndefined(
                    node?.aggregateRating?.reviewCount
                    ?? node?.aggregateRating?.ratingCount
                    ?? node?.reviewCount,
                );
                if (ratingValue !== undefined || reviewCount !== undefined) {
                    return {
                        rating: ratingValue,
                        review_count: reviewCount,
                    };
                }
            }
        } catch {
            // Ignore invalid JSON-LD blocks.
        }
    }

    return undefined;
}

function parseFromEmbeddedProductJson(html) {
    const extractNumber = (pattern) => {
        const match = html.match(pattern);
        if (!match) return undefined;
        return toNumberOrUndefined(match[1]);
    };

    const tax = extractNumber(/"tax"\s*:\s*(-?\d+(?:\.\d+)?)/);
    const taxRate = extractNumber(/"taxRate"\s*:\s*(-?\d+(?:\.\d+)?)/);
    const rating = extractNumber(/"averageRating"\s*:\s*(-?\d+(?:\.\d+)?)/);
    const reviewCount = extractNumber(/"amountOfReviews"\s*:\s*(-?\d+(?:\.\d+)?)/);

    const saleElapsedMatch = html.match(/"isSalePriceElapsed"\s*:\s*(true|false|null)/);
    let isSalePriceElapsed;
    if (saleElapsedMatch?.[1] === 'true') isSalePriceElapsed = true;
    if (saleElapsedMatch?.[1] === 'false') isSalePriceElapsed = false;

    return removeEmptyValues({
        price_tax: tax,
        price_tax_rate: taxRate,
        rating,
        review_count: reviewCount,
        is_sale_price_elapsed: isSalePriceElapsed,
    });
}

const fetchFallbackPriceFromProductPage = async ({ productUrl, proxyConfiguration }) => {
    if (!productUrl) return undefined;

    const proxyUrl = proxyConfiguration ? await proxyConfiguration.newUrl() : undefined;
    const response = await gotScraping.get(productUrl, {
        headers: {
            'user-agent': USER_AGENT,
            accept: 'text/html,application/xhtml+xml',
        },
        proxyUrl,
        throwHttpErrors: false,
        timeout: { request: 60_000 },
        retry: { limit: 1 },
    });

    if ((response.statusCode ?? 0) >= 400 || !response.body) return undefined;
    const priceFields = parsePriceFromJsonLd(response.body) || parsePriceFromMeta(response.body);
    const statsFields = parseProductStatsFromJsonLd(response.body);
    const embeddedFields = parseFromEmbeddedProductJson(response.body);
    return removeEmptyValues({
        ...priceFields,
        ...statsFields,
        ...embeddedFields,
    });
};

await Actor.init();

try {
    const actorInput = (await Actor.getInput()) || {};
    const fallbackInput = loadInputJsonFallback();
    const input = { ...fallbackInput, ...actorInput };
    const startUrlInput = input.start_url || input.startUrl;
    const context = parsePumaContext(startUrlInput);
    const resultsWanted = toPositiveInt(input.results_wanted, DEFAULT_RESULTS_WANTED);
    const pageSize = 24;
    const maxPages = toPositiveInt(input.max_pages, DEFAULT_MAX_PAGES);
    const proxyConfiguration = input.proxyConfiguration
        ? await Actor.createProxyConfiguration(input.proxyConfiguration)
        : undefined;

    let guestLogonResponse = await fetchGuestToken({ context, proxyConfiguration });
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
    const priceFallbackCache = new Map();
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
                    proxyConfiguration,
                });
            } else {
                pageResponse = await fetchSearchPage({
                    context,
                    tokenPayload,
                    searchTerm: activeSearchTerm,
                    offset,
                    limit,
                    proxyConfiguration,
                });
            }
        } else {
            pageResponse = await fetchCategoryPage({
                context,
                tokenPayload,
                categoryPath: activeCategoryPath,
                offset,
                limit,
                proxyConfiguration,
            });
        }

        let errorCodes = extractErrorCodes(pageResponse?.errors);
        if (errorCodes.includes('UNAUTHENTICATED')) {
            log.warning(`${sourceMode} request unauthenticated. Refreshing guest token.`);
            guestLogonResponse = await fetchGuestToken({ context, proxyConfiguration });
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
                        proxyConfiguration,
                    });
                } else {
                    pageResponse = await fetchSearchPage({
                        context,
                        tokenPayload,
                        searchTerm: activeSearchTerm,
                        offset,
                        limit,
                        proxyConfiguration,
                    });
                }
            } else {
                pageResponse = await fetchCategoryPage({
                    context,
                    tokenPayload,
                    categoryPath: activeCategoryPath,
                    offset,
                    limit,
                    proxyConfiguration,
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

        // DEBUG: print response
        log.debug(`API response snippet: ${JSON.stringify(pageResponse).slice(0, 500)}`);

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
            const needsFallbackPrice = mapped
                && isMissingOrZeroPrice(mapped.price_regular)
                && isMissingOrZeroPrice(mapped.price_sale)
                && isMissingOrZeroPrice(mapped.price_best);
            const needsFallbackStats = mapped
                && (
                    isMissingOrZeroPrice(mapped.rating)
                    || isMissingOrZeroPrice(mapped.review_count)
                    || isMissingOrZeroPrice(mapped.price_tax)
                    || isMissingOrZeroPrice(mapped.price_tax_rate)
                );

            if ((needsFallbackPrice || needsFallbackStats) && mapped.product_url) {
                let fallbackPrice = priceFallbackCache.get(mapped.product_url);
                if (!fallbackPrice) {
                    fallbackPrice = await fetchFallbackPriceFromProductPage({
                        productUrl: mapped.product_url,
                        proxyConfiguration,
                    });
                    if (fallbackPrice) priceFallbackCache.set(mapped.product_url, fallbackPrice);
                }

                if (fallbackPrice) {
                    mapped = removeEmptyValues({
                        ...mapped,
                        price_regular: isMissingOrZeroPrice(mapped.price_regular) ? fallbackPrice.price_regular : mapped.price_regular,
                        price_sale: isMissingOrZeroPrice(mapped.price_sale) ? fallbackPrice.price_sale : mapped.price_sale,
                        price_promotion: isMissingOrZeroPrice(mapped.price_promotion) ? fallbackPrice.price_promotion : mapped.price_promotion,
                        price_best: isMissingOrZeroPrice(mapped.price_best) ? fallbackPrice.price_best : mapped.price_best,
                        price_tax: isMissingOrZeroPrice(mapped.price_tax) ? fallbackPrice.price_tax : mapped.price_tax,
                        price_tax_rate: isMissingOrZeroPrice(mapped.price_tax_rate) ? fallbackPrice.price_tax_rate : mapped.price_tax_rate,
                        price_currency: mapped.price_currency || fallbackPrice.price_currency,
                        is_sale_price_elapsed:
                            mapped.is_sale_price_elapsed === false || mapped.is_sale_price_elapsed === true
                                ? mapped.is_sale_price_elapsed
                                : fallbackPrice.is_sale_price_elapsed,
                        rating: isMissingOrZeroPrice(mapped.rating) ? fallbackPrice.rating : mapped.rating,
                        review_count: isMissingOrZeroPrice(mapped.review_count) ? fallbackPrice.review_count : mapped.review_count,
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
} finally {
    await Actor.exit();
}
