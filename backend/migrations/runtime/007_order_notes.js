async function up(database) {
  await database.run('ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS notes TEXT');
}

module.exports = { id: '007_order_notes', up };
