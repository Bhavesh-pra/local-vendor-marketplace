import { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import { Link } from 'react-router-dom';
import { getFinanceMetrics, approveRefund, triggerSupplierPayout } from '../../../services/paymentService.js';
import { formatCurrency } from '../../../utils/formatters.js';
import { Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { DollarSign, Percent, AlertOctagon, HelpCircle, Check, X, CreditCard } from 'lucide-react';
import './index.css';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899'];
const FINANCE_METRIC_KEYS = ['tpv', 'successRate', 'failedCount', 'pendingCount', 'refundsIssued', 'refundRate', 'platformCommissions'];
const hasFiniteFields = (value, keys) => value && typeof value === 'object'
  && keys.every((key) => Number.isFinite(Number(value[key])));

export function FinanceDashboard() {
  useDocumentTitle('Store finance — Admin');
  const { showToast } = useToast();

  const [metrics, setMetrics] = useState(null);
  const [distribution, setDistribution] = useState([]);
  const [refundRequests, setRefundRequests] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Rejection state
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [settlementReferences, setSettlementReferences] = useState({});

  const fetchFinanceData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await getFinanceMetrics();
      const validResponse = data && typeof data === 'object'
        && hasFiniteFields(data.metrics, FINANCE_METRIC_KEYS)
        && Array.isArray(data.distribution)
        && Array.isArray(data.refundRequests)
        && Array.isArray(data.payouts)
        && data.distribution.every((row) => row && typeof row.payment_method === 'string' && Number.isFinite(Number(row.total)))
        && data.refundRequests.every((row) => row && row.refund_id != null && typeof row.status === 'string' && Number.isFinite(Number(row.amount)))
        && data.payouts.every((row) => row && row.payout_id != null && typeof row.status === 'string'
          && Number.isFinite(Number(row.amount)) && Number.isFinite(Number(row.commission_deducted)));
      if (!validResponse) throw new Error('Invalid finance response');

      setMetrics(Object.fromEntries(FINANCE_METRIC_KEYS.map((key) => [key, Number(data.metrics[key])])));
      setDistribution(data.distribution);
      setRefundRequests(data.refundRequests);
      setPayouts(data.payouts);
    } catch {
      setLoadError('Financial data could not be loaded. Check your admin session and try again.');
      showToast('error', 'Failed to retrieve financial metrics.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchFinanceData();
  }, [fetchFinanceData]);

  const handleApproveRefund = async (refundId) => {
    try {
      const result = await approveRefund(refundId, 'approved', undefined, undefined, settlementReferences[refundId]);
      const dest = result.refund_destination;
      if (dest?.requires_manual_action) {
        showToast('info', `Refund approved. ⚠️ Manual ${dest.method} refund required — create disbursement record.`);
      } else {
        showToast('success', 'Refund approved and customer wallet credited automatically.');
      }
      await fetchFinanceData();
    } catch (err) {
      showToast('error', 'Refund approval failed: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleRejectRefundSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!rejectionReason.trim()) {
      showToast('error', 'Please provide a reason for rejection.');
      return;
    }
    try {
      await approveRefund(rejectingId, 'rejected', rejectionReason.trim());
      showToast('info', 'Refund request rejected.');
      setRejectingId(null);
      setRejectionReason('');
      await fetchFinanceData();
    } catch (err) {
      showToast('error', 'Rejection failed: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleTriggerPayout = async (payoutId) => {
    try {
      await triggerSupplierPayout(payoutId);
      showToast('success', 'Payout processed and status set to completed.');
      await fetchFinanceData();
    } catch (err) {
      showToast('error', 'Payout trigger failed: ' + (err.response?.data?.message || err.message));
    }
  };

  if (loading) {
    return (
      <div className="finance-loading">
        <Spinner size="lg" />
        <p>Analyzing marketplace ledger...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="finance-loading" role="alert">
        <p>{loadError}</p>
        <button type="button" className="settings-save-btn" onClick={fetchFinanceData}>Retry</button>
      </div>
    );
  }

  return (
    <div className="finance-dashboard-wrapper">
      <div className="finance-dashboard__header">
        <h1 className="dashboard-title">Store finance</h1>
        <p className="dashboard-subtitle">Payment activity, refunds, and supplier settlements for HariOm Kirana Store.</p>
      </div>

      {/* KPI Stats cards */}
      <div className="finance-kpi-grid">
        <div className="kpi-card glassmorphism">
          <div className="kpi-card__header">
            <DollarSign className="kpi-icon icon-blue" size={20} />
            <span className="kpi-title">Total payments</span>
          </div>
          <span className="kpi-value">{formatCurrency(metrics?.tpv)}</span>
        </div>

        <div className="kpi-card glassmorphism">
          <div className="kpi-card__header">
            <Percent className="kpi-icon icon-green" size={20} />
            <span className="kpi-title">Payment Success Rate</span>
          </div>
          <span className="kpi-value">{metrics?.successRate?.toFixed(2)}%</span>
        </div>

        <div className="kpi-card glassmorphism">
          <div className="kpi-card__header">
            <AlertOctagon className="kpi-icon icon-orange" size={20} />
            <span className="kpi-title">Refunds paid</span>
          </div>
          <span className="kpi-value">{formatCurrency(metrics?.refundsIssued)}</span>
          <span className="kpi-subtext">Refunded share: {metrics?.refundRate?.toFixed(2)}%</span>
        </div>

        <div className="kpi-card glassmorphism">
          <div className="kpi-card__header">
            <HelpCircle className="kpi-icon icon-purple" size={20} />
            <span className="kpi-title">Supplier deductions recorded</span>
          </div>
          <span className="kpi-value">{formatCurrency(metrics?.platformCommissions)}</span>
        </div>
      </div>

      <div className="finance-main-grid">
        {/* Payment summary and settings link */}
        <div className="finance-side-column">
          <div className="finance-card glassmorphism">
            <h2 className="card-title">Checkout payment options</h2>
            <p>Payment methods are managed in Store Settings. This page only reports recorded store activity.</p>
            <Link to="/admin/settings" className="settings-save-btn">Open payment settings</Link>
          </div>

          {/* Payment Method Distribution */}
          <div className="finance-card glassmorphism">
            <h2 className="card-title">Payment methods</h2>
            <div className="chart-wrapper">
              {distribution.length === 0 ? (
                <div className="empty-chart">No payments recorded yet.</div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={distribution}
                      dataKey="total"
                      nameKey="payment_method"
                      cx="50%"
                      cy="50%"
                      outerRadius={65}
                      label={({ payment_method, percent }) => `${payment_method} (${(percent * 100).toFixed(0)}%)`}
                    >
                      {distribution.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Action tables column */}
        <div className="finance-tables-column">
          {/* Refund Approvals Panel */}
          <div className="finance-card glassmorphism">
            <h2 className="card-title">Refund requests</h2>
            <div className="refund-queue-list">
              {refundRequests.filter(r => ['requested', 'approved'].includes(r.status)).length === 0 ? (
                <div className="empty-queue">
                  <p>No refund requests yet.</p>
                </div>
              ) : (
                refundRequests.filter(r => ['requested', 'approved'].includes(r.status)).map(r => (
                  <div key={r.refund_id} className="queue-item">
                    <div className="queue-info">
                      <p className="queue-user">Customer: <strong>{r.customer_name}</strong></p>
                      <p className="queue-meta">Order: {r.order_number} | Ref: {r.transaction_reference}</p>
                      <p className="queue-reason">Reason: "{r.reason}"</p>
                      <p className="queue-amount">Settlement Amount: <span className="highlight-amt">{formatCurrency(r.amount)}</span></p>
                    </div>

                    {r.status === 'approved' && <label>Actual transfer / cash receipt reference<input value={settlementReferences[r.refund_id] || ''} onChange={e => setSettlementReferences(previous => ({ ...previous, [r.refund_id]: e.target.value }))} /></label>}
                    {rejectingId === r.refund_id ? (
                      <form onSubmit={handleRejectRefundSubmit} className="rejection-form">
                        <input
                          type="text"
                          className="rejection-input"
                          placeholder="Rejection reason..."
                          aria-label="Refund rejection reason"
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                        />
                        <div className="rejection-actions">
                          <button type="submit" className="action-btn-circle btn-red" aria-label="Submit refund rejection"><Check size={14} /></button>
                          <button type="button" className="action-btn-circle btn-grey" aria-label="Cancel refund rejection" onClick={() => setRejectingId(null)}><X size={14} /></button>
                        </div>
                      </form>
                    ) : (
                      <div className="queue-actions">
                        <button
                          disabled={r.status === 'approved' && !(settlementReferences[r.refund_id]?.trim().length >= 6)}
                          onClick={() => handleApproveRefund(r.refund_id)}
                          className="queue-btn approve-btn"
                          type="button"
                        >
                          <Check size={14} /> {r.status === 'approved' ? 'Confirm settled' : 'Approve'}
                        </button>
                        <button
                          disabled={r.status !== 'requested'}
                          onClick={() => setRejectingId(r.refund_id)}
                          className="queue-btn reject-btn"
                          type="button"
                        >
                          <X size={14} /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Payout Releases Dashboard */}
          <div className="finance-card glassmorphism">
            <h2 className="card-title">Supplier payouts</h2>
            <div className="table-responsive">
              <table className="payout-table">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Order Ref</th>
                    <th>Payout Amount</th>
                    <th>Deductions</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="text-center text-muted py-4">No payout ledgers calculated.</td>
                    </tr>
                  ) : (
                    payouts.map(p => (
                      <tr key={p.payout_id}>
                        <td>{p.supplier_name}</td>
                        <td className="font-mono text-sm">{p.order_number}</td>
                        <td className="font-semibold text-green">{formatCurrency(p.amount)}</td>
                        <td className="text-muted">{formatCurrency(p.commission_deducted)}</td>
                        <td>
                          <span className={`payout-badge badge-${p.status}`}>
                            {p.status.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          {p.status === 'scheduled' || p.status === 'processing' ? (
                            <button
                              onClick={() => handleTriggerPayout(p.payout_id)}
                              className="payout-action-btn"
                              type="button"
                            >
                              <CreditCard size={12} /> Release Funds
                            </button>
                          ) : p.status === 'pending' ? (
                            <span className="text-muted text-xs">Awaiting Delivery</span>
                          ) : (
                            <span className="text-muted text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
export default FinanceDashboard;
