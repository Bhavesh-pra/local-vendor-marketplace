async function up(database) {
  const rows = await database.all(`SELECT conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE conrelid='public.supplier_payouts'::regclass
    AND contype='f' AND conkey=ARRAY[
      (SELECT attnum FROM pg_attribute WHERE attrelid='public.supplier_payouts'::regclass AND attname='supplier_id')
    ]::smallint[]`);
  if (rows.some(row => row.definition.includes('REFERENCES suppliers('))) return;
  for (const row of rows) {
    if (!/^supplier_payouts_[a-z0-9_]+$/.test(row.conname)) throw new Error('Unexpected payout constraint');
    if (!row.definition.includes('REFERENCES suppliers(')) {
      await database.run(`ALTER TABLE public.supplier_payouts DROP CONSTRAINT "${row.conname}"`);
    }
  }
  await database.run(`ALTER TABLE public.supplier_payouts
    ADD CONSTRAINT supplier_payouts_supplier_id_fkey
    FOREIGN KEY (supplier_id) REFERENCES public.suppliers(supplier_id)`);
}
module.exports = { id: '008_supplier_payout_reference', up };
