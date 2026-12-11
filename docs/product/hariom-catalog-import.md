# HariOm genuine-item catalog template

Use [hariom-catalog-import-template.csv](./hariom-catalog-import-template.csv) to prepare the launch catalog. It contains only a header row; do not fill it with demo items.

| Column | Meaning |
| --- | --- |
| `sku` | Stable unique item code used to create or match an item during later imports |
| `product_name` | Customer-facing item name |
| `category` | Kirana category, such as staples, snacks, beverages, or household |
| `pack_size` | Quantity or count printed on the pack |
| `unit` | Unit for the pack size, such as g, kg, ml, L, or piece |
| `cost_price` | Store purchase cost in INR; required for correct margin reporting |
| `mrp` | Maximum retail price in INR |
| `selling_price` | Store selling price in INR |
| `stock` | Available units for sale (whole number, zero or greater) |
| `photo` | Image filename or product image URL |
| `availability` | `available` or `unavailable` |

Before import, verify that pack size and unit match the physical item, prices are non-negative and selling price does not exceed MRP, stock is a whole number, and each photo belongs to the correct item. Keep a dated copy of the completed CSV and a catalog backup before retiring demo products. The admin inventory screen previews all rows before applying the import; existing items match by SKU, and stock changes are added to inventory history.

## Store contact configuration

The storefront reads these optional Vite environment variables. Leave phone, WhatsApp, hours, Instagram, and LinkedIn blank until the store confirms the real values. Social links are displayed only when a valid HTTP(S) profile URL is configured.

- `VITE_STORE_PHONE`
- `VITE_STORE_WHATSAPP` (international country code and number, digits only)
- `VITE_STORE_HOURS`
- `VITE_STORE_INSTAGRAM`
- `VITE_STORE_LINKEDIN`
