import {DealShelf} from '../../Deals';
import {useAuth} from '../../hooks/useAuth';
import {useNavigate} from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TicketPercent } from 'lucide-react';
import { useLanguage } from '../../context/useLanguage.js';
import { productPath } from '../../constants/routes.js';
import { formatCurrency } from '../../utils/formatters.js';
import { ImageWithFallback } from '../../components/ui/ImageWithFallback/index.jsx';
import api from '../../lib/axios.js';
import './StoreHighlights.css';

const saving = item => Number(item.mrp || item.compare_at_price || 0) - Number(item.selling_price);

export function StoreHighlights({products}) {
  const {user}=useAuth();
  const navigate=useNavigate();
  const { language } = useLanguage();
  const say = (en,mr,hi) => ({en,mr,hi})[language];
  const [options,setOptions]=useState(null);
  const [offers,setOffers] = useState([]);
  useEffect(() => {
    api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});
    api.get('/store/offers').then(({data})=>{if(Array.isArray(data)) setOffers(data);}).catch(()=>{});
  }, []);
  const available = products.filter(p=>Number(p.total_stock)>0 && !p.sku?.startsWith('DEMO-GROCERY-'));
  const deals = available.filter(p=>saving(p)>0).sort((a,b)=>saving(b)-saving(a));
  const picks = (deals.length ? deals : available.filter(p=>p.selling_price<50)).slice(0,4);
  const aisles = new Set();
  const suggestions = available.filter(p=>!picks.includes(p)).sort((a,b)=>b.average_rating-a.average_rating)
    .filter(p=>!aisles.has(p.category_id) && aisles.add(p.category_id)).slice(0,6);
  const name = p => language==='mr' && p.product_name_mr || language==='hi' && p.product_name_hi || p.product_name;
  const item = p => <Link key={p.product_id} to={productPath(p.product_id,p.slug)}>
    <ImageWithFallback src={p.image_url} alt="" width={84} height={84}/>
    <span>{name(p)}<small style={{display:'block',marginTop:4}}>{p.size_or_quantity || [p.pack_size,p.pack_unit].filter(Boolean).join(' ')}</small><strong>{formatCurrency(p.selling_price)} {saving(p)>0 && <del>{formatCurrency(p.mrp || p.compare_at_price)}</del>}</strong></span>
  </Link>;
  const next=options?.pickups?.find(slot=>slot.remaining>0);
  return <div className="store-highlights">
    <div className="shopping-page promo-area"><DealShelf language={language} user={user} manage={()=>navigate('/admin/coupons')} open={p=>navigate(productPath(p.product),{state:{packId:p.id}})}/></div>
    {options && <aside className="store-service">
      <strong>{options.delivery_enabled && options.areas?.length
        ? say('Delivery areas','वितरण क्षेत्र','डिलीवरी क्षेत्र')+' · '+options.areas.map(a=>a.village_name || a.pincode).join(', ')
        : say('Store pickup only for now','सध्या फक्त दुकानातून पिकअप','अभी केवल दुकान से पिकअप')}</strong>
      {next && <span>{say('Next pickup','पुढील पिकअप','अगला पिकअप')} · {next.pickup_date} · {next.pickup_time} IST</span>}
    </aside>}
    {!!picks.length && <section className="store-feature">
      <div>
        <p>{say('HariOm · Kashele','हरिओम · कशेळे','हरिओम · कशेले')}</p>
        <h2>{deals.length ? say("Today’s deals",'आजच्या सवलती','आज के ऑफ़र') : say('Finds under ₹50','₹५० पेक्षा कमी','₹50 से कम')}</h2>
        <a href="#catalogue">{say('Shop all groceries','सर्व किराणा पहा','सारा किराना देखें')} ↓</a>
      </div>
      <div className="store-picks">{picks.map(item)}</div>
    </section>}
    <aside className="store-coupon"><TicketPercent aria-hidden="true" size={22}/>
      <Link to="/cart">{say('Use coupons in your signed-in basket','प्रवेश केल्यावर टोपलीत कूपन वापरा','साइन इन करके कार्ट में कूपन लगाएँ')}</Link>
      {offers.map(c=><span key={c.coupon_code}><b>{c.coupon_code}</b> · {c.coupon_type==='free_shipping' ? say('Free delivery','मोफत वितरण','मुफ़्त डिलीवरी') : (c.coupon_type==='percentage'?Number(c.discount_value)+'%':formatCurrency(c.discount_value))+' '+say('off','सूट','छूट')}
        {c.coupon_type==='percentage' && c.max_discount_amount!=null && ' '+say('up to','कमाल','अधिकतम')+' '+formatCurrency(c.max_discount_amount)}
        {Number(c.min_order_value)>0 && ' · '+formatCurrency(c.min_order_value)+'+'}</span>)}
    </aside>
    {!!suggestions.length && <section>
      <h2>{say('You might like','तुम्हाला आवडू शकते','आपको पसंद आ सकते हैं')}</h2>
      <div className="store-suggestions">{suggestions.map(item)}</div>
    </section>}
  </div>;
}
