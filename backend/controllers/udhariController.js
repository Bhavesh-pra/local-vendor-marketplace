const { safeErrorMetadata } = require('../middleware/logger');
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const withDbContext = (database, callback) => database.withContext ? database.withContext(callback) : callback();
const storeDate = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const allocateOutstandingDebits = (entries) => {
  const debits = [];
  for (const entry of [...entries].sort((a,b) => a.entry_date.localeCompare(b.entry_date) || Number(a.entry_id)-Number(b.entry_id))) {
    const amountCents = Math.round(Number(entry.amount) * 100);
    if (['debit','adjustment_debit'].includes(entry.entry_type)) {
      debits.push({ entry_id:entry.entry_id, amount_cents:amountCents, remaining_cents:amountCents, due_date:entry.due_date });
    } else {
      let creditCents = amountCents;
      for (const debit of debits) {
        const used = Math.min(debit.remaining_cents, creditCents);
        debit.remaining_cents -= used;
        creditCents -= used;
        if (creditCents <= 0) break;
      }
    }
  }
  return debits;
};
const outstandingByDueDate = (entries, today = storeDate()) => {
  const debits = allocateOutstandingDebits(entries).map((debit) => ({ ...debit, amount:debit.remaining_cents / 100 }));
  const due = debits.filter(x=>x.due_date && x.due_date<=today).reduce((s,x)=>s+x.amount,0);
  const overdue = debits.filter(x=>x.due_date && x.due_date<today).reduce((s,x)=>s+x.amount,0);
  const cutoff = new Date(`${today}T00:00:00Z`); cutoff.setUTCDate(cutoff.getUTCDate()-7);
  const cutoffText = cutoff.toISOString().slice(0,10);
  const overdue7 = debits.filter(x=>x.due_date && x.due_date<=cutoffText).reduce((s,x)=>s+x.amount,0);
  const dueToday = debits.filter(x=>x.due_date===today).reduce((s,x)=>s+x.amount,0);
  return { due_balance:Math.round(due*100)/100, overdue_balance:Math.round(overdue*100)/100, overdue_7_balance:Math.round(overdue7*100)/100, today_due_balance:Math.round(dueToday*100)/100 };
};

const createUdhariController = (database) => ({
  getMine: async (req, res) => {
    try {
      const customer = await database.get('SELECT * FROM store_customers WHERE user_id=?', [req.userId]);
      const latestRequest = await database.get('SELECT request_id,status,created_at FROM udhari_requests WHERE user_id=? ORDER BY request_id DESC LIMIT 1', [req.userId]);
      if (!customer) return res.json({ enabled: false, request: latestRequest || null, balance: 0, entries: [] });
      const entries = await database.all('SELECT entry_id,entry_type,amount,entry_date,due_date,note,reference FROM udhari_entries WHERE store_customer_id=? ORDER BY entry_date DESC,entry_id DESC', [customer.store_customer_id]);
      const balance = Math.round(entries.reduce((sum, entry) => sum + (['debit','adjustment_debit'].includes(entry.entry_type) ? 1 : -1) * Number(entry.amount), 0) * 100) / 100;
      const due = outstandingByDueDate(entries);
      const openDebits = new Map(allocateOutstandingDebits(entries).map((entry) => [Number(entry.entry_id), entry]));
      const customerEntries = entries.map((entry) => {
        if (!['debit','adjustment_debit'].includes(entry.entry_type)) return { ...entry, entry_status:'paid' };
        const allocated = openDebits.get(Number(entry.entry_id));
        const remainingCents = allocated?.remaining_cents || 0;
        const remainingAmount = remainingCents / 100;
        const entryStatus = remainingCents === 0 ? 'paid'
          : remainingCents < Math.round(Number(entry.amount) * 100) ? 'partial'
            : entry.due_date && entry.due_date < storeDate() ? 'overdue'
              : entry.due_date === storeDate() ? 'due' : 'pending';
        return { ...entry, remaining_amount:remainingAmount, entry_status:entryStatus };
      });
      const orders = customer.user_id ? await database.all('SELECT order_id,order_number,total_amount,status,payment_mode,placed_at FROM orders WHERE user_id=? AND payment_mode=\'udhari\' ORDER BY placed_at DESC LIMIT 50', [req.userId]) : [];
      res.json({ enabled: Number(customer.udhari_enabled) === 1, customer: { customer_name: customer.customer_name, phone: customer.phone, village: customer.village }, request: latestRequest || null, balance, ...due, entries:customerEntries, orders });
    } catch (err) { console.error('[udhari] getMine:', safeErrorMetadata(err)); res.status(500).json({ message: 'Unable to load your Udhari account.' }); }
  },

  requestCredit: async (req, res) => {
    const customer_name = typeof req.body?.customer_name === 'string' ? req.body.customer_name.trim() : '';
    const phone = String(req.body?.phone || '').replace(/[^0-9+]/g, '').slice(0, 16);
    const village = typeof req.body?.village === 'string' ? req.body.village.trim() : '';
    const landmark = typeof req.body?.landmark === 'string' ? req.body.landmark.trim().slice(0, 160) : '';
    if (!customer_name || customer_name.length > 120 || !/^\+?[0-9]{10,15}$/.test(phone) || !village || village.length > 120) return res.status(400).json({ message: 'Enter your name, a valid phone number, and village.' });
    try {
      const customer = await database.get('SELECT udhari_enabled FROM store_customers WHERE user_id=?', [req.userId]);
      if (Number(customer?.udhari_enabled) === 1) return res.status(409).json({ message: 'Your Udhari account is already active.' });
      const pending = await database.get("SELECT request_id FROM udhari_requests WHERE user_id=? AND status='pending'", [req.userId]);
      if (pending) return res.status(409).json({ message: 'Your request is already waiting for the shop owner.' });
      const result = await database.run('INSERT INTO udhari_requests (user_id,customer_name,phone,village,landmark) VALUES (?,?,?,?,?)', [req.userId, customer_name, phone, village, landmark || null]);
      res.status(201).json({ request_id: result.lastID, status: 'pending' });
    } catch (err) {
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'Your request is already waiting for the shop owner.' });
      console.error('[udhari] requestCredit:', safeErrorMetadata(err)); res.status(500).json({ message: 'Unable to send your Udhari request.' });
    }
  },

  getRequests: async (_req, res) => {
    try { res.json(await database.all(`SELECT r.*,u.email FROM udhari_requests r JOIN users u ON u.user_id=r.user_id WHERE r.status='pending' ORDER BY r.created_at ASC`)); }
    catch (err) { console.error('[udhari] getRequests:', safeErrorMetadata(err)); res.status(500).json({ message: 'Unable to load Udhari requests.' }); }
  },

  reviewRequest: async (req, res) => {
    const status = req.body?.status;
    if (!['approved','rejected'].includes(status)) return res.status(400).json({ message: 'Choose approve or reject.' });
    try {
      return await withDbContext(database, async () => {
        await database.run('BEGIN TRANSACTION');
        try {
          const request = await database.get("SELECT * FROM udhari_requests WHERE request_id=? AND status='pending'", [req.params.id]);
          if (!request) { await database.run('ROLLBACK'); return res.status(404).json({ message: 'Pending request not found.' }); }
          if (status === 'approved') {
            const linked = await database.get('SELECT store_customer_id FROM store_customers WHERE user_id=?', [request.user_id]);
            if (linked) {
              await database.run('UPDATE store_customers SET customer_name=?,phone=?,village=?,udhari_enabled=1,updated_at=CURRENT_TIMESTAMP WHERE user_id=?', [request.customer_name,request.phone,request.village,request.user_id]);
            } else {
              await database.run('INSERT INTO store_customers (user_id,customer_name,phone,village,notes,due_cycle,created_by,udhari_enabled) VALUES (?,?,?,?,NULL,\'month_end\',?,1)', [request.user_id,request.customer_name,request.phone,request.village,req.userId]);
            }
          }
          await database.run('UPDATE udhari_requests SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE request_id=?', [status,req.userId,request.request_id]);
          await database.run('COMMIT');
          return res.json({ request_id: Number(request.request_id), status });
        } catch (err) { await database.run('ROLLBACK'); throw err; }
      });
    } catch (err) { console.error('[udhari] reviewRequest:', safeErrorMetadata(err)); return res.status(500).json({ message: 'Unable to update the Udhari request.' }); }
  },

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
    } catch (err) { console.error('[udhari] getCustomers:', safeErrorMetadata(err)); res.status(500).json({ message: 'Unable to load Udhari customers.' }); }
  },

  getAccounts: async (_req, res) => {
    try { res.json(await database.all("SELECT user_id, username, email, phone FROM users WHERE role='customer' AND status='active' ORDER BY username")); }
    catch { res.status(500).json({ message: 'Unable to load website customer accounts.' }); }
  },

  createCustomer: async (req, res) => {
    const { customer_name, phone, village, user_id, due_cycle = 'month_end', notes, udhari_enabled = false } = req.body || {};
    const name = typeof customer_name === 'string' ? customer_name.trim() : '';
    const phoneNumber = typeof phone === 'string' ? phone.trim().replace(/[\s().-]/g, '') : '';
    const customerVillage = typeof village === 'string' ? village.trim() : '';
    if (!name || name.length > 120 || !customerVillage || customerVillage.length > 120) return res.status(400).json({ message: 'Enter a customer name and village (up to 120 characters each).' });
    if (!/^\+?[0-9]{10,15}$/.test(phoneNumber)) return res.status(400).json({ message: 'Enter a valid phone number with 10 to 15 digits.' });
    if (!['month_start','month_end'].includes(due_cycle)) return res.status(400).json({ message: 'Choose a valid monthly due cycle.' });
    try {
      if (user_id) {
        const user = await database.get("SELECT user_id FROM users WHERE user_id=? AND role='customer'", [user_id]);
        if (!user) return res.status(400).json({ message: 'Select a valid website customer account.' });
      }
      const result = await database.run(`INSERT INTO store_customers (user_id, customer_name, phone, village, notes, due_cycle, created_by, udhari_enabled)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [user_id || null, name, phoneNumber, customerVillage, String(notes || '').trim().slice(0,500) || null, due_cycle, req.userId, user_id && udhari_enabled === true ? 1 : 0]);
      res.status(201).json(await database.get('SELECT * FROM store_customers WHERE store_customer_id=?', [result.lastID]));
    } catch (err) {
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'That website account is already linked to a store customer.' });
      res.status(500).json({ message: 'Unable to create the customer record.' });
    }
  },

  setAllowance: async (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ message: 'Choose whether Udhari is allowed.' });
    try {
      const result = await database.run('UPDATE store_customers SET udhari_enabled=?,updated_at=CURRENT_TIMESTAMP WHERE store_customer_id=? AND user_id IS NOT NULL', [req.body.enabled ? 1 : 0, req.params.id]);
      if (!result.changes) return res.status(404).json({ message: 'Linked customer account not found.' });
      return res.json({ enabled: req.body.enabled });
    } catch { return res.status(500).json({ message: 'Unable to update Udhari allowance.' }); }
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
    } catch (err) { console.error('[udhari] getCustomer:', safeErrorMetadata(err)); res.status(500).json({ message: 'Unable to load the customer ledger.' }); }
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
