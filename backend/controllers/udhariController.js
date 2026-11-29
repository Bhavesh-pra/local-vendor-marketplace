const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const withDbContext = (database, callback) => database.withContext ? database.withContext(callback) : callback();
const storeDate = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const outstandingByDueDate = (entries, today = storeDate()) => {
  const debits = [];
  for (const entry of [...entries].sort((a,b) => a.entry_date.localeCompare(b.entry_date) || Number(a.entry_id)-Number(b.entry_id))) {
    if (['debit','adjustment_debit'].includes(entry.entry_type)) debits.push({ amount:Number(entry.amount), due_date:entry.due_date });
    else {
      let credit = Number(entry.amount);
      for (const debit of debits) { const used=Math.min(debit.amount,credit); debit.amount-=used; credit-=used; if (credit<=0) break; }
    }
  }
  const due = debits.filter(x=>x.due_date && x.due_date<=today).reduce((s,x)=>s+x.amount,0);
  const overdue = debits.filter(x=>x.due_date && x.due_date<today).reduce((s,x)=>s+x.amount,0);
  return { due_balance:Math.round(due*100)/100, overdue_balance:Math.round(overdue*100)/100 };
};

const createUdhariController = (database) => ({
  getCustomers: async (req, res) => {
    try {
      const query = String(req.query.q || '').trim().slice(0, 100);
      const pattern = `%${query}%`;
      const rows = await database.all(`SELECT c.*, u.username AS account_name, u.email,
        COALESCE(SUM(CASE WHEN e.entry_type IN ('debit','adjustment_debit') THEN e.amount ELSE -e.amount END),0) AS balance
        FROM store_customers c LEFT JOIN users u ON u.user_id=c.user_id
        LEFT JOIN udhari_entries e ON e.store_customer_id=c.store_customer_id
        WHERE (? = '' OR LOWER(c.customer_name) LIKE LOWER(?) OR LOWER(c.phone) LIKE LOWER(?) OR LOWER(c.village) LIKE LOWER(?) OR EXISTS
          (SELECT 1 FROM udhari_entries x WHERE x.store_customer_id=c.store_customer_id AND (LOWER(x.reference) LIKE LOWER(?) OR LOWER(x.note) LIKE LOWER(?))))
        GROUP BY c.store_customer_id, u.username, u.email ORDER BY c.customer_name`, [query,pattern,pattern,pattern,pattern,pattern]);
      const ledgerRows = await database.all('SELECT store_customer_id,entry_id,entry_type,amount,entry_date,due_date FROM udhari_entries ORDER BY entry_date,entry_id');
      const byCustomer = new Map();
      for (const entry of ledgerRows) { const list=byCustomer.get(entry.store_customer_id)||[]; list.push(entry); byCustomer.set(entry.store_customer_id,list); }
      res.json(rows.map(row=>({ ...row, ...outstandingByDueDate(byCustomer.get(row.store_customer_id)||[]) })));
    } catch (err) { console.error('[udhari] getCustomers:', err.message); res.status(500).json({ message: 'Unable to load Udhari customers.' }); }
  },

  getAccounts: async (_req, res) => {
    try { res.json(await database.all("SELECT user_id, username, email, phone FROM users WHERE role='customer' AND status='active' ORDER BY username")); }
    catch { res.status(500).json({ message: 'Unable to load website customer accounts.' }); }
  },

  createCustomer: async (req, res) => {
    const { customer_name, phone, village, user_id, due_cycle = 'month_end', notes } = req.body || {};
    if (typeof customer_name !== 'string' || !customer_name.trim() || typeof phone !== 'string' || !phone.trim() || typeof village !== 'string' || !village.trim()) return res.status(400).json({ message: 'Name, phone, and village are required.' });
    if (!['month_start','month_end'].includes(due_cycle)) return res.status(400).json({ message: 'Choose a valid monthly due cycle.' });
    try {
      if (user_id) {
        const user = await database.get("SELECT user_id FROM users WHERE user_id=? AND role='customer'", [user_id]);
        if (!user) return res.status(400).json({ message: 'Select a valid website customer account.' });
      }
      const result = await database.run(`INSERT INTO store_customers (user_id, customer_name, phone, village, notes, due_cycle, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [user_id || null, customer_name.trim().slice(0,120), phone.trim().slice(0,30), village.trim().slice(0,120), String(notes || '').trim().slice(0,500) || null, due_cycle, req.userId]);
      res.status(201).json(await database.get('SELECT * FROM store_customers WHERE store_customer_id=?', [result.lastID]));
    } catch (err) {
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'That website account is already linked to a store customer.' });
      res.status(500).json({ message: 'Unable to create the customer record.' });
    }
  },

  getCustomer: async (req, res) => {
    try {
      const id = Number(req.params.id);
      const customer = await database.get(`SELECT c.*, u.username AS account_name, u.email,
        COALESCE(SUM(CASE WHEN e.entry_type IN ('debit','adjustment_debit') THEN e.amount ELSE -e.amount END),0) AS balance
        FROM store_customers c LEFT JOIN users u ON u.user_id=c.user_id LEFT JOIN udhari_entries e ON e.store_customer_id=c.store_customer_id
        WHERE c.store_customer_id=? GROUP BY c.store_customer_id, u.username, u.email`, [id]);
      if (!customer) return res.status(404).json({ message: 'Customer record not found.' });
      const entries = await database.all(`SELECT e.*, u.username AS entered_by FROM udhari_entries e JOIN users u ON u.user_id=e.created_by
        WHERE e.store_customer_id=? ORDER BY e.entry_date DESC, e.entry_id DESC`, [id]);
      const balances = outstandingByDueDate(entries);
      const audit = await database.all('SELECT a.*, u.username AS actor_name FROM udhari_audit_log a JOIN users u ON u.user_id=a.actor_user_id WHERE a.store_customer_id=? ORDER BY a.audit_id DESC', [id]);
      const orders = customer.user_id ? await database.all('SELECT order_id,order_number,total_amount,status,placed_at FROM orders WHERE user_id=? ORDER BY placed_at DESC LIMIT 50', [customer.user_id]) : [];
      res.json({ customer: { ...customer, ...balances }, entries, audit, orders });
    } catch (err) { console.error('[udhari] getCustomer:', err.message); res.status(500).json({ message: 'Unable to load the customer ledger.' }); }
  },

  addEntry: async (req, res) => {
    const { entry_type, amount, entry_date, due_date, note, reference, reason, reverses_entry_id } = req.body || {};
    const id = Number(req.params.id);
    const value = Number(amount);
    if (!['debit','credit'].includes(entry_type) || !Number.isFinite(value) || value <= 0 || value > 10000000 || !validDate(entry_date) || (due_date && !validDate(due_date)) || typeof note !== 'string' || !note.trim()) return res.status(400).json({ message: 'Enter a valid debit or credit amount, date, and note.' });
    if (entry_type === 'debit' && !validDate(due_date)) return res.status(400).json({ message: 'Choose a due date for each purchase.' });
    if (entry_type === 'debit' && due_date < entry_date) return res.status(400).json({ message: 'Due date cannot be earlier than the purchase date.' });
    if (entry_type.startsWith('adjustment') && (typeof reason !== 'string' || !reason.trim())) return res.status(400).json({ message: 'A reason is required for corrections.' });
    try {
      return await withDbContext(database, async () => {
        await database.run('BEGIN TRANSACTION');
        try {
          const customer = await database.get('SELECT store_customer_id FROM store_customers WHERE store_customer_id=?', [id]);
          if (!customer) { await database.run('ROLLBACK'); return res.status(404).json({ message: 'Customer record not found.' }); }
          if (entry_type === 'credit') {
            const balance = await database.get(`SELECT COALESCE(SUM(CASE WHEN entry_type IN ('debit','adjustment_debit') THEN amount ELSE -amount END),0) AS balance FROM udhari_entries WHERE store_customer_id=?`, [id]);
            if (value > Number(balance.balance) + 0.0001) { await database.run('ROLLBACK'); return res.status(409).json({ message: 'Repayment cannot exceed the outstanding balance.' }); }
          }
          const inserted = await database.run(`INSERT INTO udhari_entries (store_customer_id,entry_type,amount,entry_date,due_date,note,reference,reverses_entry_id,created_by)
            VALUES (?,?,?,?,?,?,?,?,?)`, [id,entry_type,Math.round(value*100)/100,entry_date,due_date || null,note.trim().slice(0,500),String(reference || '').trim().slice(0,100) || null,reverses_entry_id || null,req.userId]);
          if (entry_type.startsWith('adjustment')) await database.run('INSERT INTO udhari_audit_log (store_customer_id,entry_id,action,reason,actor_user_id) VALUES (?,?,?,?,?)', [id,inserted.lastID,entry_type,reason.trim().slice(0,500),req.userId]);
          await database.run('COMMIT');
          return res.status(201).json(await database.get('SELECT * FROM udhari_entries WHERE entry_id=?', [inserted.lastID]));
        } catch (err) { await database.run('ROLLBACK'); throw err; }
      });
    } catch { return res.status(500).json({ message: 'Unable to save the ledger entry.' }); }
  },

  setDueCycle: async (req, res) => {
    const { due_cycle } = req.body || {};
    if (!['month_start','month_end'].includes(due_cycle)) return res.status(400).json({ message: 'Choose month start or month end.' });
    const result = await database.run('UPDATE store_customers SET due_cycle=?,updated_at=CURRENT_TIMESTAMP WHERE store_customer_id=?', [due_cycle,req.params.id]);
    if (!result.changes) return res.status(404).json({ message: 'Customer record not found.' });
    res.json({ due_cycle });
  },

  correctEntry: async (req, res) => {
    const { reason, entry_date } = req.body || {};
    const entryId = Number(req.params.entryId);
    if (typeof reason !== 'string' || !reason.trim() || !validDate(entry_date)) return res.status(400).json({ message: 'A correction reason and date are required.' });
    try {
      return await withDbContext(database, async () => {
        await database.run('BEGIN TRANSACTION');
        try {
          const original = await database.get('SELECT * FROM udhari_entries WHERE entry_id=?', [entryId]);
          if (!original) { await database.run('ROLLBACK'); return res.status(404).json({ message: 'Entry not found.' }); }
          const alreadyReversed = await database.get('SELECT entry_id FROM udhari_entries WHERE reverses_entry_id=?', [entryId]);
          if (original.entry_type.startsWith('adjustment') || original.reverses_entry_id || alreadyReversed) { await database.run('ROLLBACK'); return res.status(409).json({ message: 'This entry has already been corrected.' }); }
          const correctionType = original.entry_type === 'debit' ? 'adjustment_credit' : 'adjustment_debit';
          const inserted = await database.run(`INSERT INTO udhari_entries (store_customer_id,entry_type,amount,entry_date,due_date,note,reference,reverses_entry_id,created_by)
            VALUES (?,?,?,?,?,?,?,?,?)`, [original.store_customer_id,correctionType,original.amount,entry_date,null,`Correction: ${reason.trim().slice(0,450)}`,original.reference,entryId,req.userId]);
          await database.run('INSERT INTO udhari_audit_log (store_customer_id,entry_id,action,reason,actor_user_id) VALUES (?,?,?,?,?)', [original.store_customer_id,inserted.lastID,'correction',reason.trim().slice(0,500),req.userId]);
          await database.run('COMMIT');
          return res.status(201).json(await database.get('SELECT * FROM udhari_entries WHERE entry_id=?', [inserted.lastID]));
        } catch (err) { await database.run('ROLLBACK'); throw err; }
      });
    } catch { return res.status(500).json({ message: 'Unable to correct the ledger entry.' }); }
  },
});

module.exports = { createUdhariController };
