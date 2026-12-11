import { useState, useEffect, useCallback } from 'react';
import { PageLayout } from '../../../components/layout/PageLayout/index.jsx';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import { useToast } from '../../../hooks/useToast.js';
import { getWalletBalance, getWalletHistory } from '../../../services/paymentService.js';
import { formatCurrency } from '../../../utils/formatters.js';
import { Wallet, ArrowUpRight, ArrowDownLeft, Receipt, Calendar } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import { ErrorState } from '../../../components/ui/ErrorState/index.jsx';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import './index.css';

export function WalletDashboard() {
  const { t, language } = useLanguage();
  useDocumentTitle(t('walletTitle'));
  const { showToast } = useToast();
  const [balance, setBalance] = useState(0);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const transactionTypeKeys = {
    deposit: 'walletTxDeposit',
    payment: 'walletTxPayment',
    refund: 'walletTxRefund',
    adjustment_credit: 'walletTxCreditAdjustment',
    adjustment_debit: 'walletTxDebitAdjustment',
  };

  const fetchWalletDetails = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [balRes, histRes] = await Promise.all([
        getWalletBalance(),
        getWalletHistory()
      ]);
      const nextBalance = Number(balRes?.balance);
      if (!Number.isFinite(nextBalance)) throw new Error('Wallet balance response was invalid.');
      if (!Array.isArray(histRes) || histRes.some((tx) => !tx
        || typeof tx.type !== 'string'
        || !Number.isFinite(Number(tx.amount))
        || !Number.isFinite(Date.parse(tx.created_at)))) {
        throw new Error('Wallet history response was invalid.');
      }
      setBalance(nextBalance);
      setHistory(histRes);
    } catch {
      setLoadError(true);
      showToast('error', t('walletLoadError'));
    } finally {
      setLoading(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    fetchWalletDetails();
  }, [fetchWalletDetails]);

  if (loading) {
    return (
      <PageLayout>
        <div className="wallet-page__loading">
          <Spinner size="lg" />
          <p>{t('loadingWallet')}</p>
        </div>
      </PageLayout>
    );
  }

  if (loadError) {
    return (
      <PageLayout>
        <div className="wallet-layout">
          <ErrorState message={t('walletLoadError')} onRetry={fetchWalletDetails} />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <div className="wallet-layout">
        <div className="wallet-header-card glassmorphism">
          <div className="wallet-header-left">
            <div className="wallet-icon-wrap">
              <Wallet size={32} className="wallet-icon" />
            </div>
            <div>
              <h2 className="wallet-title">{t('walletTitle')}</h2>
              <p className="wallet-subtitle">{t('walletSubtitle')}</p>
            </div>
          </div>
          <div className="wallet-balance-wrap">
            <span className="balance-label">{t('currentBalance')}</span>
            <span className="balance-val">{formatCurrency(balance)}</span>
          </div>
        </div>

        <div className="wallet-grid">
          {/* Deposit panel */}
          <div className="wallet-card glassmorphism deposit-card">
            <h3 className="card-title">{t('walletTopupsUnavailable')}</h3>
            <p>{t('walletTopupsNotice')}</p>
          </div>

          {/* Ledger History list */}
          <div className="wallet-card glassmorphism history-card">
            <h3 className="card-title">{t('walletHistory')}</h3>
            <div className="ledger-list">
              {history.length === 0 ? (
                <div className="empty-ledger">
                  <Receipt size={48} className="empty-icon" />
                  <p className="empty-text">{t('noTransactions')}</p>
                  <p className="empty-subtext">{t('walletHistoryEmpty')}</p>
                </div>
              ) : (
                history.map((tx) => {
                  const isCredit = ['deposit', 'refund', 'adjustment_credit'].includes(tx.type);
                  return (
                    <div key={tx.id} className="ledger-item">
                      <div className="ledger-item__left">
                        <div className={`tx-indicator ${isCredit ? 'tx-indicator--credit' : 'tx-indicator--debit'}`}>
                          {isCredit ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
                        </div>
                        <div>
                          <p className="tx-type-label">
                            {transactionTypeKeys[tx.type]
                              ? t(transactionTypeKeys[tx.type])
                              : tx.type.replace(/_/g, ' ').toUpperCase()}
                          </p>
                          <p className="tx-ref font-mono text-muted text-xs">
                            {t('walletReference')}: {tx.reference_id || 'N/A'}
                          </p>
                        </div>
                      </div>
                      <div className="ledger-item__right">
                        <span className={`tx-amount-label ${isCredit ? 'tx-amount-credit' : 'tx-amount-debit'}`}>
                          {isCredit ? '+' : '-'}{formatCurrency(tx.amount)}
                        </span>
                        <span className="tx-date-label">
                          <Calendar size={12} className="date-icon" />
                          {new Date(tx.created_at).toLocaleDateString(
                            language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN',
                            {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                            }
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
export default WalletDashboard;
