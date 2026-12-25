import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Box, CircleDollarSign, Clock3, PackagePlus, RefreshCw, ShoppingBasket, Truck } from 'lucide-react';
import { adminService } from '../../../services/adminService.js';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { ROUTES } from '../../../constants/routes.js';
import './sprint5.css';

const money=(value)=>`₹${Number(value||0).toLocaleString('en-IN',{maximumFractionDigits:0})}`;
const terminal=new Set(['completed','delivered','cancelled','returned']);
const orderLabel={pending:'New',confirmed:'Confirmed',packed:'Packing',ready_for_pickup:'Ready for pickup',out_for_delivery:'Out for delivery',completed:'Delivered',delivered:'Delivered'};

export default function Dashboard(){
  useDocumentTitle('Store operations — HariOm Kirana');
  const [data,setData]=useState({orders:[],inventory:[],customers:[],products:[]});
  const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [refreshing,setRefreshing]=useState(false);
  const [unavailable,setUnavailable]=useState([]);
  const load=useCallback(async()=>{
    setError('');setRefreshing(true);
    const results=await Promise.allSettled([adminService.getAllOrders(),adminService.getInventory(),adminService.getUdhariCustomers(),adminService.getAllProducts()]);
    const failed=results.find(result=>result.status==='rejected');
    setData((current)=>({orders:results[0].status==='fulfilled'?results[0].value:current.orders,inventory:results[1].status==='fulfilled'?results[1].value:current.inventory,customers:results[2].status==='fulfilled'?results[2].value:current.customers,products:results[3].status==='fulfilled'?results[3].value:current.products}));
    setUnavailable(results.flatMap((result,index)=>result.status==='rejected'?[['orders','inventory','customers','products'][index]]:[]));
    if(failed)setError('Some shop data could not be loaded. Retry to refresh all sections.');
    setLoading(false);setRefreshing(false);
  },[]);
  useEffect(()=>{load();},[load]);
  const orders=useMemo(()=>Array.isArray(data.orders)?data.orders:[],[data.orders]);
  const inventory=useMemo(()=>Array.isArray(data.inventory)?data.inventory:[],[data.inventory]);
  const customers=useMemo(()=>Array.isArray(data.customers)?data.customers:[],[data.customers]);
  const products=useMemo(()=>Array.isArray(data.products)?data.products:[],[data.products]);
  const queue=orders.filter(order=>!terminal.has(order.status));
  const lowStock=inventory.filter(item=>Number(item.available_stock||0)<=Number(item.reorder_level||0));
  const openUdhari=customers.reduce((sum,customer)=>sum+Math.max(0,Number(customer.balance||0)),0);
  const activeProducts=products.filter(product=>product.product_status==='active').length;
  if(loading)return <div className="s5-loading"><Spinner size="md"/><span>Loading store operations…</span></div>;
  return <section className="s5-dashboard">
    <header className="s5-heading"><div><h1>Store operations</h1><p>Today at HariOm Kirana Store · Kashele</p></div><div className="s5-heading__actions"><Link className="s5-add" to="/owner">Owner dashboard · POS</Link><button type="button" className="s5-refresh" onClick={load} disabled={refreshing}><RefreshCw size={16} className={refreshing?'s5-spin':''}/><span>Refresh</span></button><Link className="s5-add" to={ROUTES.ADMIN_PRODUCTS_CREATE}><PackagePlus size={17}/><span>Add product</span></Link></div></header>
    {error&&<div className="s5-alert" role="alert"><AlertTriangle size={18}/><span>{error}</span><button onClick={load}>Retry</button></div>}
    <div className="s5-metrics">
      <Link to={ROUTES.ADMIN_ORDERS} className="s5-metric"><span className="s5-metric__icon s5-metric__icon--paprika"><ShoppingBasket size={19}/></span><span className="s5-metric__label">Orders to prepare</span><strong>{unavailable.includes('orders')?'—':queue.length}</strong><span className="s5-metric__hint">{unavailable.includes('orders')?'Order data unavailable':<>Open order queue <ArrowRight size={13}/></>}</span></Link>
      <Link to={ROUTES.ADMIN_INVENTORY} className="s5-metric"><span className="s5-metric__icon s5-metric__icon--mint"><Box size={19}/></span><span className="s5-metric__label">Items to restock</span><strong>{unavailable.includes('inventory')?'—':lowStock.length}</strong><span className="s5-metric__hint">{unavailable.includes('inventory')?'Stock data unavailable':<>Check stock <ArrowRight size={13}/></>}</span></Link>
      <Link to={ROUTES.ADMIN_UDHARI} className="s5-metric"><span className="s5-metric__icon s5-metric__icon--yellow"><CircleDollarSign size={19}/></span><span className="s5-metric__label">Customer Udhari</span><strong>{unavailable.includes('customers')?'—':money(openUdhari)}</strong><span className="s5-metric__hint">{unavailable.includes('customers')?'Udhari data unavailable':<>{customers.length} customer accounts <ArrowRight size={13}/></>}</span></Link>
      <Link to={ROUTES.ADMIN_PRODUCTS} className="s5-metric"><span className="s5-metric__icon s5-metric__icon--pine"><PackagePlus size={19}/></span><span className="s5-metric__label">Active items</span><strong>{unavailable.includes('products')?'—':activeProducts}</strong><span className="s5-metric__hint">{unavailable.includes('products')?'Catalog data unavailable':<>Manage catalog <ArrowRight size={13}/></>}</span></Link>
    </div>
    <div className="s5-columns">
      <section className="s5-panel"><div className="s5-panel__head"><div><h2>Fulfilment queue</h2><p>Orders waiting for the next shop action.</p></div><Link to={ROUTES.ADMIN_ORDERS}>All orders <ArrowRight size={14}/></Link></div>
        {unavailable.includes('orders')?<div className="s5-empty"><ShoppingBasket size={22}/><div><strong>Orders unavailable</strong><span>Refresh to reload the fulfilment queue.</span></div></div>:queue.length?queue.slice(0,7).map(order=><article className="s5-order" key={order.order_id}><div className="s5-order__icon"><Truck size={18}/></div><div className="s5-order__main"><strong>{order.order_number}</strong><span>{order.customer_name} · {order.customer_phone||'No phone'}</span><small>{order.fulfillment_method==='pickup'?'Store pickup':`${order.delivery_village||'Delivery'}${order.delivery_run_time?` · ${order.delivery_run_time}`:''}`}</small></div><div className="s5-order__right"><strong>{money(order.total_amount)}</strong><span className={`s5-status s5-status--${order.status}`}>{orderLabel[order.status]||order.status}</span></div><Link aria-label={`Open order ${order.order_number}`} className="s5-order__open" to={`/admin/orders/${order.order_id}`}><ArrowRight size={18}/></Link></article>):<div className="s5-empty"><ShoppingBasket size={22}/><div><strong>No open orders</strong><span>New customer orders will appear here.</span></div></div>}
      </section>
      <section className="s5-panel"><div className="s5-panel__head"><div><h2>Stock to check</h2><p>Items at or below their restock point.</p></div><Link to={ROUTES.ADMIN_INVENTORY}>Inventory <ArrowRight size={14}/></Link></div>
        {unavailable.includes('inventory')?<div className="s5-empty"><Box size={22}/><div><strong>Stock data unavailable</strong><span>Refresh to check current stock.</span></div></div>:lowStock.length?lowStock.slice(0,6).map(item=><article className="s5-stock" key={item.variant_id}><div className="s5-stock__icon"><Box size={17}/></div><div className="s5-stock__main"><strong>{item.product_name}</strong><span>{item.sku||item.size||'Default pack'}{item.category_name?` · ${item.category_name}`:''}</span></div><span className={`s5-stock__qty${Number(item.available_stock)===0?' is-out':''}`}>{Number(item.available_stock||0)} left</span></article>):<div className="s5-empty"><Box size={22}/><div><strong>Stock looks good</strong><span>No products are below their restock point.</span></div></div>}
      </section>
    </div>
    <footer className="s5-footnote"><Clock3 size={15}/><span>Order status, stock and Udhari update from the shared store database.</span></footer>
  </section>;
}
