# Puma Product API Discovery

Rebuilt from live requests on 2026-12-05. Everything below was observed against `https://us.puma.com`, not copied from the previous discovery notes.

## Target

- Storefront: `https://us.puma.com` (Next.js, Fastly/Varnish edge)
- GraphQL endpoint: `https://us.puma.com/api/graphql` (served by nginx once the session is accepted)
- No login or API key is required. A guest token is issued by `GuestLogon`.

## Selected API (primary)

- Method: `POST`
- URL: `https://us.puma.com/api/graphql`
- Client: `impit` 0.14.9, browser profile `chrome`, one instance per run, one proxy URL per run
- Operations used:
    - `GuestLogon` - guest token bootstrap
    - `CategoryPLP` - category and country listing pages
    - `searchProducts` - search URLs (primary search path)
    - `ProductSearch` - legacy search fallback
    - `PDP` - price/rating recovery for products whose listing values are missing or zero

## Session bootstrap (required)

A GraphQL POST sent without the storefront session cookie is answered by Fastly with HTTP 503 `first byte timeout` after roughly 30 seconds. The request never reaches the GraphQL server.

Before the first GraphQL call the actor performs a lightweight `GET` on `${origin}/robots.txt` with the same impit client and keeps every `set-cookie` pair as a `cookie` header for later calls. Any edge request sets the same cookie; robots.txt was chosen because it answers in under a second and is a few hundred bytes, while the storefront HTML can take 30+ seconds to render.

```
GET https://us.puma.com/robots.txt
-> set-cookie: qrMkgBTgsQh=<value>
POST https://us.puma.com/api/graphql
   cookie: qrMkgBTgsQh=<value>
-> 200 {"data":{"guestLogon":{"accessToken":"..."}}}
```

The cookie name is deployment-specific and must be read from the response, never hardcoded. On a retryable failure (including 503) the actor drops the cookie, re-runs the bootstrap GET, and retries within the bounded budget.

The bootstrap is attempted once per run. Not every storefront sets a cookie: `eu.puma.com/robots.txt` returned none on 2026-12-05 and the EU GraphQL calls still answered 200, so a missing cookie is not treated as an error.

## Request contract

Headers that were required in live testing:

| Header                                           | Value                                                                           | Required                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| `content-type`                                   | `application/json`                                                              | yes                                            |
| `x-operation-name`                               | operation name (`GuestLogon`, `CategoryPLP`, ...)                               | yes                                            |
| `locale`                                         | derived from URL, e.g. `en-US`                                                  | yes (omitted -> HTTP 500 `Unsupported locale`) |
| `puma-request-source`                            | `web`                                                                           | yes                                            |
| `origin`                                         | storefront origin                                                               | yes                                            |
| `referer`                                        | start URL                                                                       | yes                                            |
| `cookie`                                         | session cookie from bootstrap                                                   | yes (omitted -> HTTP 503)                      |
| `authorization`                                  | `Bearer <guest accessToken>`                                                    | after GuestLogon                               |
| `refresh-token`, `customer-id`, `customer-group` | values from `guestLogon`                                                        | after GuestLogon                               |
| `accept`                                         | `application/graphql-response+json, application/graphql+json, application/json` | yes                                            |

Headers deliberately not set: `user-agent`, `accept-language`, `sec-*`. The impit `chrome` profile supplies a coherent browser fingerprint for both the bootstrap GET and the API calls. `x-graphql-client-name` and `x-graphql-client-version` were tested and are not required.

Request body shape:

```json
{
    "operationName": "CategoryPLP",
    "query": "...",
    "variables": { "url": "/men/shoes", "offset": 0, "limit": 24, "preview": { "global": false } }
}
```

## Response shape

`CategoryPLP` returns `data.categoryByUrl`:

- `id`, `name`, `url`
- `products.totalCount`
- `products.nodes[]`:
    - `id`, `color`, `masterId`
    - `variantProduct`: `id`, `variantId`, `colorValue`, `ean`, `price`, `salePrice`, `productPrice { price, salePrice, promotionPrice, bestPrice, tax, taxRate, isSalePriceElapsed }`, `sizeGroups[]`, `badges[]`, `promotions[]`, `displayOutOfStock`, `orderable`, `isAppExclusive`, `images[]`
    - `masterProduct`: `id`, `name`, `slug`, `header`, `subHeader`, `brand`, `image`, `colors[]`, `amountOfReviews`, `averageRating`, `score`, `orderableColorCount`

Redacted live sample (first node, trimmed):

```json
{
    "id": "197670315807",
    "color": "01",
    "masterId": "398846",
    "variantProduct": {
        "id": "398846_01",
        "variantId": "197670315807",
        "colorValue": "01",
        "price": 100,
        "salePrice": 100,
        "productPrice": { "price": 100, "salePrice": 100, "bestPrice": 0 },
        "sizeGroups": []
    },
    "masterProduct": {
        "id": "398846",
        "name": "Speedcat OG Men's Sneakers",
        "brand": "Speedcat",
        "averageRating": 4.1,
        "amountOfReviews": 34
    }
}
```

`GuestLogon` returns `data.guestLogon { accessToken, refreshToken, customerId, uniqueShopperId, customerContext { hashKey, customerGroups }, user { customerNo, email } }`.

## Pagination

- `CategoryPLP`: `offset` + `limit` variables on `categoryByUrl.products(input: {...})`, stop when a page returns fewer nodes than the limit or `offset >= totalCount`.
- `searchProducts`: `startIndex` + `limit` on `searchProducts.itemsSection`, stop at `results.totalItems` or an empty page.
- `ProductSearch`: `offset` + `limit`, stop at `totalCount` or an empty page.
- The actor caps pages with `max_pages` and records with `results_wanted` from the input schema.

## Field mapping -> dataset fields

| Dataset field                                                                                                          | Source                                        |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `product_id`, `variant_id`, `master_id`, `sku`, `ean`                                                                  | node / variant identifiers                    |
| `name`, `header`, `sub_header`, `brand`, `color_name`, `color_code`                                                    | variant + master product                      |
| `price_regular`, `price_sale`, `price_promotion`, `price_best`, `price_tax`, `price_tax_rate`, `is_sale_price_elapsed` | `variantProduct.productPrice` (PDP fallback)  |
| `rating`, `review_count`, `score_rating`, `score_amount`                                                               | `masterProduct` (PDP fallback)                |
| `badge_labels`, `variant_promotion_messages`, `master_promotion_messages`                                              | badges + promotions                           |
| `image_url`, `image_vertical_url`, `image_alt`, `all_image_urls`                                                       | variant images, master image                  |
| `sizes`, `color_options`, `orderable`, `orderable_color_count`, `app_exclusive`, `app_only_*`                          | variant/master merchandising fields           |
| `product_url`                                                                                                          | built from origin, locale, slug and master id |
| `source`, `source_mode`, `category_*`, `search_term`, `page_offset`, `scraped_at`                                      | request context                               |

Empty values are removed from each record; a field can be absent on individual products.

## Profile matrix (tested 2026-12-05)

| #   | Profile                  | Headers / session                                              | Result                                                 |
| --- | ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | impit `chrome`           | browser profile + bootstrap cookie + endpoint headers          | Winner: HTTP 200, token issued, 20/20 products locally |
| 2   | no client / plain HTTPS  | no cookie, old `full`/`noClientMeta`/`minimal` header profiles | HTTP 503 `first byte timeout` (every profile)          |
| 3   | plain HTTPS + Firefox UA | fake cookie value                                              | HTTP 503 `first byte timeout`                          |
| 4   | plain HTTPS + Firefox UA | real bootstrap cookie, no `x-graphql-client-*`                 | HTTP 200, token issued                                 |
| 5   | impit `chrome`           | EU storefront, no cookie set by the edge, `locale: de-DE`      | Winner for EU: HTTP 200, 2/2 German products           |

Not tested: impit `firefox`, app-style mobile headers. The desktop web endpoint serves this actor, so they were not needed.

## Verified runs (2026-12-05)

- Cloud, build 1.0.3, run `TjvXiVccK3zac55N7` - `SUCCEEDED`, 20/20 products on the default US input.
- Cloud, build 1.0.3, run `YHd03MgJ3Yfac8AHa` - `SUCCEEDED`, 2/2 products on the EU URL `https://eu.puma.com/de/de/herren/schuhe`.
- Cloud, build 1.0.4, run `7PpmDRtzIb1ApymFT` - `SUCCEEDED`, 20/20 products on the default US input after the README update.
- Local, US category - exit 0, 20/20 products in about 8 seconds; local search URL - exit 0, 2/2 products.
- Local failure check, unreachable host - exit 1 with a logged error after bounded retries; no fake success and no empty-dataset success.


## Rejected candidates

- **Direct GraphQL POST without a page visit** - always 503 first byte timeout. This was the previous production failure.
- **`GET /api/graphql`** - returns 204 with no data.
- **`x-graphql-client-name` / `x-graphql-client-version` spoofing** - no effect once the cookie is present; removed.
- **Next.js `urqlState` parsed from the listing HTML** - contains `searchProducts` data and would work as a fallback, but it duplicates the API path and the API now works reliably. Not implemented.
- **PDP for every product** - too many requests. PDP is used only when listing price/rating fields are missing or zero.

## Failure log

| Date       | Symptom                                                                                                                                  | Cause                                                                                                                                                       | Fix                                                                                                                                   | Check that catches it                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-05 | Cloud run failed: `GraphQL call "GuestLogon" failed with header profile "full"/"noClientMeta"` - HTTP 503 `first byte timeout` (Varnish) | GraphQL POSTs were sent without the storefront session cookie; Puma's edge hangs origin requests without it. Header-profile fallbacks could never fix this. | Bootstrap `GET /robots.txt`, carry `set-cookie` into every GraphQL request, re-bootstrap on 503. Replaced got-scraping with impit. | Local run returns 20/20 products with non-zero prices; a cookie-less mock request now fails with an explicit HTTP 503 error instead of silently retrying profiles. |
| 2026-12-05 | First EU category run failed: `category query failed: INTERNAL_SERVER_ERROR` on an HTTP 200 response | Transient GraphQL error from Puma, not a contract change. The same query succeeded on the next call. | Retry a 200 response within the bounded attempts when the GraphQL error code is `INTERNAL_SERVER_ERROR`. | EU category run returns 2/2 products; a retry logs the failed attempt instead of failing the run. |
