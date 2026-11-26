const getSupplierScope = async (database, req) => {
  if (req.role === 'admin') return null;
  if (req.role !== 'supplier') return -1;
  const supplier = await database.get(
    "SELECT supplier_id FROM suppliers WHERE user_id = ? AND supplier_status = 'active'",
    [req.userId],
  );
  return supplier ? supplier.supplier_id : -1;
};

const canManageProduct = async (database, req, productId) => {
  const supplierId = await getSupplierScope(database, req);
  if (supplierId === null) return true;
  if (supplierId === -1) return false;
  return !!await database.get('SELECT product_id FROM products WHERE product_id = ? AND supplier_id = ?', [productId, supplierId]);
};

module.exports = { getSupplierScope, canManageProduct };
