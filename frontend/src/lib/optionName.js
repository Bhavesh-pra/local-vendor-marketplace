export function optionName(variant) {
  return [...new Set([variant.size, variant.weight, variant.storage, variant.model, variant.color]
    .filter(value => value && value !== 'Default'))].join(' · ') || variant.sku || '#' + variant.variant_id;
}
