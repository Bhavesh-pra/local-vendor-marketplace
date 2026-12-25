export function choosePack(item, id) {
  const packs = item.packs || [];
  const pack = packs.find(p => p.variant_id === id) || packs.find(p => Number(p.available_stock)>0) || packs[0];
  if (!pack) return item;
  const price = Number(pack.price_override ?? item.selling_price);
  return { ...item, variant_id:pack.variant_id, selling_price:price, available_stock:pack.available_stock,
    total_stock:pack.available_stock, size_or_quantity:pack.size || item.size_or_quantity,
    pack_size:null, pack_unit:null, mrp:pack.is_default ? item.mrp : null,
    compare_at_price:pack.is_default ? item.compare_at_price : null };
}

export function unitPrice(label, price) {
  const match = /^([0-9]+(?:\.[0-9]+)?)\s*(kg|g|ml|l)$/i.exec(String(label || '').trim());
  if (!match || !Number(match[1]) || !Number(price)) return '';
  const unit = match[2].toLowerCase();
  const value = Number(price) * (unit==='g'||unit==='ml'?1000:1) / Number(match[1]);
  return '₹' + Number(value.toFixed(2)) + (unit.endsWith('l') ? '/L' : '/kg');
}
