const REQUIRED_COLUMNS = ['sku', 'product_name', 'category', 'pack_size', 'unit', 'cost_price', 'mrp', 'selling_price', 'stock', 'photo', 'availability'];

function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted value.');
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'item';

function normalizeImage(value) {
  const photo = String(value || '').trim();
  if (!photo) return null;
  if (/^https?:\/\//i.test(photo)) {
    const url = new URL(photo);
    const projectUrl = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL) : null;
    if (url.protocol !== 'https:' || !projectUrl || url.hostname !== projectUrl.hostname || !url.pathname.startsWith('/storage/v1/object/public/products/')) {
      throw new Error('Photo must be uploaded to this project’s public Supabase products bucket first.');
    }
    return url.href;
  }
  throw new Error('Photo must be uploaded to Supabase Storage before importing the catalog row.');
}

async function validateCatalogCsv(database, csv, supplierId) {
  if (typeof csv !== 'string' || !csv.trim() || csv.length > 8_000_000) {
    return { rows: [], errors: ['Upload a CSV file smaller than 8 MB.'] };
  }
  const parsed = parseCsv(csv);
  if (parsed.length < 2) return { rows: [], errors: ['CSV must include a header and at least one product row.'] };
  const headers = parsed[0].map((value) => value.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length) return { rows: [], errors: [`Missing CSV columns: ${missing.join(', ')}.`] };
  const index = Object.fromEntries(headers.map((header, i) => [header, i]));
  const seen = new Set();
  const rows = [];
  const errors = [];
  const supplier = await database.get('SELECT supplier_id FROM suppliers WHERE supplier_id = ? AND supplier_status = ?', [supplierId, 'active']);
  if (!supplier) errors.push('Choose an active catalog owner before importing.');

  for (let i = 1; i < parsed.length; i += 1) {
    const values = parsed[i];
    if (values.every((value) => !String(value || '').trim())) continue;
    const line = i + 1;
    const get = (key) => String(values[index[key]] || '').trim();
    const sku = get('sku');
    const productName = get('product_name');
    const category = get('category');
    const packSize = get('pack_size');
    const unit = get('unit');
    const costValue = get('cost_price');
    const mrpValue = get('mrp');
    const sellingValue = get('selling_price');
    const stockValue = get('stock');
    const cost = Number(costValue);
    const mrp = Number(mrpValue);
    const selling = Number(sellingValue);
    const stock = Number(stockValue);
    const availability = get('availability').toLowerCase();
    const rowErrors = [];
    if (!sku || sku.length > 80) rowErrors.push('SKU is required (max 80 characters).');
    if (sku && seen.has(sku.toLowerCase())) rowErrors.push('SKU is repeated in this file.');
    if (sku) seen.add(sku.toLowerCase());
    if (!productName || productName.length > 200) rowErrors.push('Product name is required (max 200 characters).');
    if (!category || category.length > 100) rowErrors.push('Category is required (max 100 characters).');
    if (!packSize || !unit) rowErrors.push('Pack size and unit are required.');
    if (!costValue || !Number.isFinite(cost) || cost < 0) rowErrors.push('Cost price is required and must be zero or greater.');
    if (!mrpValue || !Number.isFinite(mrp) || mrp < 0) rowErrors.push('MRP is required and must be zero or greater.');
    if (!sellingValue || !Number.isFinite(selling) || selling < 0 || (Number.isFinite(mrp) && selling > mrp)) rowErrors.push('Selling price is required, non-negative, and no higher than MRP.');
    if (Number.isFinite(cost) && Number.isFinite(selling) && cost > selling) rowErrors.push('Cost price cannot exceed the selling price.');
    if (!stockValue || !Number.isInteger(stock) || stock < 0) rowErrors.push('Stock is required and must be a whole number of zero or greater.');
    if (!['available', 'unavailable'].includes(availability)) rowErrors.push('Availability must be available or unavailable.');
    let imageUrl = null;
    try { imageUrl = normalizeImage(get('photo')); } catch (err) { rowErrors.push(err.message); }
    let existing = null;
    if (sku) existing = await database.get(`SELECT pv.variant_id, pv.product_id, p.image_url
      FROM product_variants pv JOIN products p ON p.product_id = pv.product_id
      WHERE LOWER(pv.sku) = LOWER(?)`, [sku]);
    if (rowErrors.length) errors.push(`Row ${line}: ${rowErrors.join(' ')}`);
    rows.push({ line, sku, productName, category, packSize, unit, cost, mrp, selling, stock, availability, imageUrl, existing, errors: rowErrors });
  }
  if (!rows.length) errors.push('CSV contains no product rows.');
  return { rows, errors };
}

async function applyCatalogRows(database, rows, supplierId, actorUserId) {
  const applied = [];
  for (const row of rows) {
    let category = await database.get('SELECT category_id FROM categories WHERE LOWER(category_name) = LOWER(?)', [row.category]);
    if (!category) {
      const result = await database.run('INSERT INTO categories (category_name, category_slug, is_active) VALUES (?, ?, 1)', [row.category, slugify(row.category)]);
      category = { category_id: result.lastID };
    }
    const productStatus = row.availability === 'available' ? 'active' : 'inactive';
    let productId;
    let variantId;
    if (row.existing) {
      productId = row.existing.product_id;
      variantId = row.existing.variant_id;
      await database.run(`UPDATE products SET supplier_id = ?, category_id = ?, product_name = ?, cost_price = ?, selling_price = ?, mrp = ?, image_url = ?, size_or_quantity = ?, pack_size = ?, pack_unit = ?, product_status = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?`,
        [supplierId, category.category_id, row.productName, row.cost, row.selling, row.mrp, row.imageUrl || row.existing.image_url || null, `${row.packSize} ${row.unit}`, row.packSize, row.unit, productStatus, productId]);
      await database.run('UPDATE product_variants SET price_override = ?, cost_override = ?, mrp_override = ?, status = ?, updated_at = datetime(\'now\') WHERE variant_id = ?', [row.selling, row.cost, row.mrp, productStatus, variantId]);
    } else {
      const base = slugify(row.sku);
      const product = await database.run(`INSERT INTO products (supplier_id, category_id, product_name, description, cost_price, selling_price, mrp, image_url, size_or_quantity, product_status, slug, pack_size, pack_unit)
        VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [supplierId, category.category_id, row.productName, row.cost, row.selling, row.mrp, row.imageUrl, `${row.packSize} ${row.unit}`, productStatus, `${base}-${Date.now().toString(36)}-${row.line}`, row.packSize, row.unit]);
      productId = product.lastID;
      const variant = await database.run(`INSERT INTO product_variants (product_id, sku, size, price_override, cost_override, is_default, status, mrp_override)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)`, [productId, row.sku, `${row.packSize} ${row.unit}`, row.selling, row.cost, productStatus, row.mrp]);
      variantId = variant.lastID;
      await database.run(`INSERT INTO inventory (variant_id, supplier_id, available_stock, reserved_stock, reorder_level, purchase_price, last_restock_date)
        VALUES (?, ?, 0, 0, 5, ?, CURRENT_TIMESTAMP)`, [variantId, supplierId, row.cost]);
    }

    const inventory = await database.get('SELECT available_stock FROM inventory WHERE variant_id = ?', [variantId]);
    if (!inventory) {
      await database.run(`INSERT INTO inventory (variant_id, supplier_id, available_stock, reserved_stock, reorder_level, purchase_price, last_restock_date)
        VALUES (?, ?, 0, 0, 5, ?, CURRENT_TIMESTAMP)`, [variantId, supplierId, row.cost]);
    }
    const previous = Number(inventory?.available_stock || 0);
    await database.run('UPDATE inventory SET supplier_id = ?, purchase_price = ?, updated_at = datetime(\'now\') WHERE variant_id = ?', [supplierId, row.cost, variantId]);
    if (previous !== row.stock) {
      await database.run('UPDATE inventory SET available_stock = ? WHERE variant_id = ?', [row.stock, variantId]);
      await database.run(`INSERT INTO inventory_movements (variant_id, actor_user_id, movement_type, quantity_change, previous_quantity, new_quantity, notes, created_at)
        VALUES (?, ?, 'MANUAL_CORRECTION', ?, ?, ?, ?, CURRENT_TIMESTAMP)`, [variantId, actorUserId, row.stock - previous, previous, row.stock, `Catalog CSV import (row ${row.line})`]);
    }
    applied.push({ line: row.line, sku: row.sku, product_id: productId, action: row.existing ? 'updated' : 'created' });
  }
  return applied;
}

module.exports = { validateCatalogCsv, applyCatalogRows, normalizeImage };
