# Sprint 4 — Store Operations

## Order fulfillment

Orders move through `pending → confirmed → packed`, then to `ready_for_pickup` for store pickup or `out_for_delivery` for delivery, followed by `completed`. Orders can be cancelled before handoff; completed orders retain the existing return workflow. The API validates transitions and writes each change to `order_events`. COD and Razorpay payment status remain independent of fulfillment status.

Existing `processing`, `shipped`, and `delivered` order statuses are migrated to `confirmed`, `out_for_delivery`, and `completed`. Their historical event rows remain intact. Orders without a substitution choice use `contact_first`.

Checkout stores one of two order-level choices: `contact_first` (default) or `no_substitutes`. Staff see the choice on the admin order page and contact customers manually.

## Catalog CSV

The admin Inventory page previews the CSV and applies the whole import in one transaction. Existing variants match by case-insensitive SKU; new variants use the selected catalog owner. Each stock change is recorded in `inventory_movements`. Imports create or update items; they do not delete catalog rows.

CSV columns: `sku`, `product_name`, `category`, `pack_size`, `unit`, `cost_price`, `mrp`, `selling_price`, `stock`, `photo`, `availability`. See [the HariOm import template](hariom-catalog-import-template.csv).

## Store policies

Admins save delivery area, returns/missing-item, and support text with the public store profile. Configured policies are displayed in the storefront footer. The store must supply the final wording.
