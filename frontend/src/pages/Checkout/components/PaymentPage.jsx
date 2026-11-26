import { Link } from 'react-router-dom';
import { PageLayout } from '../../../components/layout/PageLayout/index.jsx';
import './PaymentPage.css';
export function PaymentPage() {
  return <PageLayout><div className="payment-container"><h1>Online payments are unavailable</h1><p>Cash on delivery is available at checkout. For an existing unpaid order, contact the store before placing another order.</p><Link to="/orders">View your orders</Link></div></PageLayout>;
}
export default PaymentPage;
