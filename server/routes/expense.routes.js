const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { logAudit } = require('../utils/audit');

const router = express.Router();
router.use(requireAdmin);

router.get('/', async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM expenses ORDER BY id DESC LIMIT 100');
    const expSum = await db.get('SELECT COALESCE(SUM(amount_inr), 0) AS total FROM expenses');
    const salesSum = await db.get("SELECT COALESCE(SUM(total_inr), 0) AS total, COALESCE(SUM(CASE WHEN payment_method = 'COUNTER' THEN total_inr ELSE 0 END), 0) AS cash_sales FROM orders WHERE status != 'cancelled'");
    const cashExp = await db.get("SELECT COALESCE(SUM(amount_inr), 0) AS total FROM expenses WHERE payment_mode = 'Cash'");
    return res.json({
      expenses: rows,
      summary: {
        totalSales: Number(salesSum?.total || 0),
        totalExpenses: Number(expSum?.total || 0),
        netProfit: Number(salesSum?.total || 0) - Number(expSum?.total || 0),
        cashInDrawer: Number(salesSum?.cash_sales || 0) - Number(cashExp?.total || 0),
      },
    });
  } catch (err) { return next(err); }
});

router.post('/', validate(z.object({
  title: z.string().trim().min(2).max(100),
  category: z.enum(['Ingredients', 'Dairy & Mithai', 'Gas & Utilities', 'Staff Advance', 'Packaging', 'Other']),
  amount: z.coerce.number().int().min(1).max(500000),
  paymentMode: z.enum(['Cash', 'UPI', 'Card']),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})), async (req, res, next) => {
  try {
    const d = req.body;
    const dt = d.expenseDate || new Date().toISOString().split('T')[0];
    await db.run(
      'INSERT INTO expenses (title, category, amount_inr, payment_mode, expense_date, created_by_email) VALUES (?, ?, ?, ?, ?, ?)',
      [d.title, d.category, d.amount, d.paymentMode, dt, req.user.email]
    );
    await logAudit({ req, action: 'LOG_EXPENSE', entity: 'expense', metadata: { title: d.title, amount: d.amount } });
    return res.status(201).json({ ok: true });
  } catch (err) { return next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await db.run('DELETE FROM expenses WHERE id = ?', [Number(req.params.id)]);
    return res.json({ ok: true });
  } catch (err) { return next(err); }
});

module.exports = router;
