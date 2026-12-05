## What does Puma Product Scraper do?

Puma Product Scraper collects [Puma](https://us.puma.com/us/en) product data from a public category, search, or country listing URL. Give it one Puma listing URL and it returns one record per listing variant with identifiers, names, colors, prices, ratings, review counts, badges, promotions, images, size availability when Puma provides it, and a direct product link. Use it for price tracking, catalog monitoring, assortment checks, and repeatable product snapshots.

## Why use Puma Product Scraper?

A Puma listing page mixes product cards, color swatches, sizes, and promo labels. This Actor turns one listing URL into a flat dataset you can filter, diff, and export, without writing a scraper or walking pagination by hand.

- Variant-level rows keep identifiers, prices, ratings, review counts, badges, promotions, images, and color options in separate fields instead of one description block.
- The URL you already use is the input. Category, search, and country pages need no separate keyword, filter, or page-size configuration.
- The URL sets the storefront context, so US and EU runs return local product names and prices. Both storefronts are verified.
- `results_wanted` caps records and `max_pages` caps pages, so a small test run and a scheduled run use the same input shape.
- `product_id`, `variant_id`, `master_id`, and `sku` stay stable between runs, which makes price and assortment comparisons straightforward.

## How do you run it?

1. Open Puma Product Scraper on Apify.
2. Paste a public Puma category, search, or country listing URL into `start_url`.
3. Set `results_wanted` and `max_pages` for the size of the collection.
4. Start the run and check the dataset preview.
5. Export the dataset or connect it to your own workflow.

The smallest useful input:

```json
{
  "start_url": "https://us.puma.com/us/en/men/shoes",
  "results_wanted": 20
}
```

With those values the run saves up to 20 records from the first listing page. `max_pages` defaults to `1`, so a larger `results_wanted` needs a higher page limit to be reached.

## What data does it return?

Each dataset item is one product variant returned by the listing. Puma exposes variants separately, so the same product in another color can appear as its own record. Null, blank, and nested empty values are removed, which means optional fields can be absent from individual items. Numeric zero is kept because Puma uses it as a real value, for example on a product with no reviews yet.

| Field | Type | Description |
|-------|------|-------------|
| `source` | String | Source label, normally `puma`. |
| `source_mode` | String | Collection mode, `category` or `search`. |
| `category_url` | String | Puma URL supplied in `start_url`. |
| `category_path` | String | Listing path used for the record. |
| `category_id` | String | Puma category identifier when available. |
| `category_name` | String | Puma category name when available. |
| `search_term` | String | Search term detected from a search URL, when applicable. |
| `page_offset` | Number | Listing offset from which the record was collected. |
| `product_id` | String | Product or variant identifier from the listing. |
| `variant_id` | String | Puma variant identifier. |
| `master_id` | String | Parent product identifier shared by variants. |
| `sku` | String | Variant SKU returned in the listing. |
| `ean` | String | EAN identifier when available. |
| `product_url` | String | Direct Puma product page URL. |
| `name` | String | Product name. |
| `header` | String | Product header text when available. |
| `sub_header` | String | Product sub-header text when available. |
| `brand` | String | Label Puma returns in the brand field, often a product family such as `Speedcat` rather than the PUMA name. |
| `color_name` | String | Variant color name. |
| `color_code` | String | Puma color value or code. |
| `orderable` | Boolean | Whether the variant is marked orderable. |
| `orderable_color_count` | Number | Number of orderable colors when available. |
| `app_exclusive` | Boolean | App-exclusive indicator when supplied by Puma. |
| `app_only_from` | String | App-only start timestamp when available. |
| `app_only_to` | String | App-only end timestamp when available. |
| `price_regular` | Number | Regular price in the storefront currency. |
| `price_sale` | Number | Sale price when available. |
| `price_promotion` | Number | Promotion price when available. |
| `price_best` | Number | Best price value when available. |
| `price_tax` | Number | Tax amount when available. |
| `price_tax_rate` | Number | Tax rate when available. |
| `is_sale_price_elapsed` | Boolean | Whether Puma marks the sale price as elapsed. |
| `rating` | Number | Average product rating. |
| `review_count` | Number | Number of product reviews. |
| `score_rating` | Number | Additional score rating when available. |
| `score_amount` | Number | Additional score amount when available. |
| `badge_labels` | Array | Product badge labels such as `Best Seller`. |
| `variant_promotion_messages` | Array | Promotion messages attached to the variant. |
| `master_promotion_messages` | Array | Promotion messages attached to the parent product. |
| `image_url` | String | Primary product image URL. |
| `image_vertical_url` | String | Vertical version of the primary image when available. |
| `image_alt` | String | Alternative text for the primary image. |
| `all_image_urls` | Array | Available image URLs for the variant. |
| `sizes` | Array | Size groups with labels, size IDs, orderability, and maximum orderable quantities when Puma returns them. |
| `color_options` | Array | Other colors with names, values, and image URLs. |
| `scraped_at` | String | ISO timestamp for when the record was collected. |

## What inputs does it accept?

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `start_url` | String | No | `https://us.puma.com/us/en/men/shoes` | Puma category, search, or country listing URL. The URL also sets the country and language context when it contains them. |
| `results_wanted` | Integer | No | `20` | Maximum number of product records to save. Minimum `1`. |
| `max_pages` | Integer | No | `1` | Maximum number of listing pages to process. Minimum `1`. |
| `proxyConfiguration` | Object | No | `{"useApifyProxy": false}` | Optional Apify Proxy configuration if repeated runs need different connections. |

The input accepts one starting URL per run. There is no multiple-URL array, keyword field, price filter, brand filter, or configurable page size. Use the Puma listing URL to express the category, search term, or storefront you want.

## Example runs

### Scrape a Puma category page

Collect up to 20 products from the men's shoes category:

```json
{
  "start_url": "https://us.puma.com/us/en/men/shoes",
  "results_wanted": 20
}
```

### Scrape Puma search results

Search terms live in the URL. This run collects up to 50 products across three pages:

```json
{
  "start_url": "https://us.puma.com/us/en/search?q=running",
  "results_wanted": 50,
  "max_pages": 3
}
```

### Use a different Puma storefront

The URL sets the locale, so prices and product names come from that storefront. This German example returns prices in euros:

```json
{
  "start_url": "https://eu.puma.com/de/de/herren/schuhe",
  "results_wanted": 100,
  "max_pages": 5
}
```

Use the country domain and language path that the Puma site itself uses. US and EU storefronts are verified with this Actor. UK, Canada, and Australia use the same URL pattern, so start with a small batch when you switch storefronts.

## Sample output

A real record from the default men's shoes run, with two of the returned color options shown to keep the example short:

```json
{
  "source": "puma",
  "source_mode": "category",
  "category_url": "https://us.puma.com/us/en/men/shoes",
  "category_path": "/men/shoes",
  "category_id": "mens-shoes",
  "category_name": "Men's Shoes and Sneakers",
  "page_offset": 0,
  "product_id": "197670315807",
  "variant_id": "197670315807",
  "master_id": "398846",
  "sku": "398846_01",
  "ean": "4067979315715",
  "product_url": "https://us.puma.com/us/en/pd/speedcat-og-men-s-sneakers/398846?swatch=01",
  "name": "Speedcat OG Men's Sneakers",
  "header": "Speedcat OG",
  "sub_header": "Men's Sneakers",
  "brand": "Speedcat",
  "color_name": "PUMA Black-PUMA White",
  "color_code": "01",
  "orderable": true,
  "orderable_color_count": 10,
  "app_exclusive": false,
  "price_regular": 100,
  "price_sale": 100,
  "price_best": 0,
  "price_tax": 0,
  "price_tax_rate": 0,
  "rating": 4.1,
  "review_count": 34,
  "badge_labels": [
    "Best Seller"
  ],
  "image_url": "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_2000,h_2000/global/398846/01/sv01/fnd/PNA/fmt/png/Speedcat-OG-Men's-Sneakers",
  "image_vertical_url": "https://images.puma.com/image/upload/f_auto,q_auto,t_vertical_product/global/398846/01/sv01/fnd/PNA/fmt/png/Speedcat-OG-Men's-Sneakers",
  "image_alt": "Speedcat OG Men's Sneakers, PUMA Black-PUMA White, 01",
  "all_image_urls": [
    "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_2000,h_2000/global/398846/01/sv01/fnd/PNA/fmt/png/Speedcat-OG-Men's-Sneakers"
  ],
  "color_options": [
    {
      "name": "PUMA Black-PUMA White",
      "value": "01",
      "image_url": "https://images.puma.net/images/398846/01/sv01/fnd/PNA/w/80/h/80/"
    },
    {
      "name": "For All Time Red-PUMA White",
      "value": "02",
      "image_url": "https://images.puma.net/images/398846/02/sv01/fnd/PNA/w/80/h/80/"
    }
  ],
  "scraped_at": "2026-12-05T09:42:15.404Z"
}
```

## What affects the results?

- Missing fields mean Puma did not return that value for the product. Compare a few records before treating an absent field as a run problem.
- `results_wanted` is a cap, not a guarantee. The dataset can be smaller if the listing has fewer products, pagination ends, or `max_pages` is reached first.
- Prices are numeric amounts in the storefront currency. The currency itself is not a field, so label it yourself when you mix storefronts.
- Size groups are included only when the listing returns them. Some category listings return no size data even though the product page has sizes.
- On search runs, missing or zero price and review values are filled from product-level data when Puma makes it available. Recovery is best effort.
- Records are deduplicated by variant or product identifier within a run.
- Puma can change listing URLs, availability, and fields. Re-check a small run after changing the URL pattern.

## How do you export or connect the data?

[Apify datasets](https://docs.apify.com/storage/dataset) can be downloaded as JSON, CSV, Excel, XML, and other formats supported by the platform. The dataset also works with Apify integrations such as Google Sheets, Airtable, Make, Zapier, webhooks, and the Apify API for scheduled catalog or price monitoring.

## Frequently asked questions

### Which Puma URLs work?

Public category, search, and country listing URLs. Verified examples are `https://us.puma.com/us/en/men/shoes`, `https://us.puma.com/us/en/search?q=running`, and `https://eu.puma.com/de/de/herren/schuhe`.

### Can I pass more than one Puma URL?

No. The input takes one `start_url` per run. Start separate runs or schedules for other URLs.

### Can I collect Puma search results?

Yes. Paste a Puma search URL with its query string, for example `https://us.puma.com/us/en/search?q=running`.

### Why is a field missing from one product?

Puma does not publish every field for every listing, and empty values are removed. Check the source product page and compare several records before treating it as a run problem.

### Does the Actor return a fixed number of products?

No. `results_wanted` is the maximum. The final count depends on the listing, the page limit, deduplication, and what Puma returns.

### Are prices converted to one currency?

No. Prices are returned as numbers in the currency of the storefront in the URL. A US URL and an EU URL produce amounts in different currencies.

### Can I run it on a schedule?

Yes. Use [Apify Schedules](https://docs.apify.com/actors/running/schedules) for recurring catalog, price, or assortment snapshots, and compare runs with `product_id`, `variant_id`, `master_id`, and `sku`.

## Related Actors

- [Namshi Product Scraper](https://apify.com/shahidirfan/namshi-product-scraper) collects product listings, prices, discounts, ratings, and stock signals from Namshi.
- [AliExpress Scraper](https://apify.com/shahidirfan/aliexpress-scraper) extracts product, pricing, review, seller, and shipping data from AliExpress.
- [Farfetch Pricing Scraper](https://apify.com/shahidirfan/farfetch-pricing-scraper) collects fashion pricing, availability, brand, and variation data from Farfetch.
- [Trendyol Product Scraper](https://apify.com/shahidirfan/trendyol-product-scraper) gathers product, seller, pricing, rating, category, and image data from Trendyol search pages.

## Support

Report issues or request features through the Issues tab on the Actor page in Apify Console. Include the input URL, the run details, and an example of the missing or unexpected output.

## Legal notice

This Actor is intended for legitimate collection and analysis of publicly available Puma listing data. You are responsible for complying with Puma's terms of service, applicable laws, privacy rules, and your organization's data governance requirements.
