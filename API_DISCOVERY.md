## Selected API

- Endpoint: `https://us.puma.com/api/graphql`
- Method: `POST`
- Auth: Guest token required (obtained via `GuestLogon` mutation on the same endpoint)
- Pagination: `offset` + `limit` variables in `CategoryPLP` operation
- Category path input: `url` variable (example: `/men/shoes`)
- Selected operation: `CategoryPLP`

## Discovery Notes

Public Puma scans on URLScan showed category listing traffic calling `POST https://us.puma.com/api/graphql` with operation `CategoryPLP`, returning product listing data and metadata.  
This was the richest and most stable source compared with HTML extraction patterns.

Related operation used for auth bootstrapping:

- `GuestLogon` mutation (same endpoint)
- Returns `accessToken`, `refreshToken`, `customerId`, and customer context hash

## Field Coverage

The selected endpoint returns significantly richer data than the old actor:

- Product identifiers: `id`, `masterId`, `variantId`, `sku`, `ean`
- Product identity: `name`, `header`, `subHeader`, `brand`
- Pricing: `price`, `salePrice`, `promotionPrice`, `bestPrice`, `tax`, `taxRate`
- Merchandising: badges, promotions, app-exclusive flags
- Inventory hints: orderable flags, size groups, max orderable quantities
- Reviews: amount, average rating, score object
- Media: primary and variant image URLs, alt text
- Category metadata: category identifiers, names, filters, sorting options, totals

Estimated useful non-null output fields per record: 20+ (depending on product availability).

## Scoring (Apify Updater Criteria)

- Returns JSON directly: +30
- >15 unique fields: +25
- No separate API key required for guest access: +20
- Pagination support (`offset`/`limit`): +15
- Extends previous actor field coverage: +10

Total score: **100**

## Decision

Use `GuestLogon` + `CategoryPLP` on `https://us.puma.com/api/graphql` as the production extraction path.  
No browser rendering or HTML selector parsing is required for the listing workflow.

## Update: Rich Field Recovery Endpoint (Phase 1 Follow-up)

- Endpoint: `https://us.puma.com/api/graphql`
- Method: `POST`
- Operation: `PDP` (product detail query)
- Variables: `{"id":"<master_id>"}`
- Auth: same guest token/header flow as listing operations

### Why this endpoint was added

For some listing/search operations (`CategoryPLP`, `searchProducts`, `ProductSearch`), Puma can return placeholder zeros for some price/review fields on specific products.  
The `PDP` operation returns richer per-variant commerce data for the same master product:

- `variations[].price`
- `variations[].salePrice`
- `variations[].productPrice.{price,salePrice,promotionPrice,bestPrice,tax,taxRate,isSalePriceElapsed}`
- `product.amountOfReviews`
- `product.averageRating`

### Implementation choice

The actor remains API-only and fast:

1. Primary extraction from listing/search GraphQL (paginated).
2. Auto-heal enrichment from `PDP` only for master IDs whose mapped values are missing/zero.
3. Merge by stable keys (`variantId`, `sku`, `product+color`, `product`).

This avoids HTML parsing while improving non-zero price/rating coverage.
