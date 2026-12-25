import {useCallback} from 'react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {PageLayout} from '../components/layout/PageLayout/index.jsx';
import {Shopping} from '../Shopping.jsx';
import {useLanguage} from '../context/useLanguage.js';
import './shopping.css';
export default function ShoppingPage(){
 const {language}=useLanguage();
 const [params]=useSearchParams();
 const navigate=useNavigate();
 const cart=useCallback(()=>navigate('/cart'),[navigate]);
 return <PageLayout><section className="shopping-page">
 <Shopping key={params.toString()} language={language} order={params.get('order')} pack={params.get('pack')} back={()=>navigate(params.has('order')?'/orders':'/')} openCart={cart} onAdded={cart}/>
 </section></PageLayout>;
}
