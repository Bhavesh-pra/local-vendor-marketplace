import {useNavigate} from 'react-router-dom';
import {useAuth} from '../hooks/useAuth';
import {useLanguage} from '../context/useLanguage';
import {Owner} from '../Owner';
import './shopping.css';
import './owner.css';
export default function OwnerPage(){
 const {user}=useAuth(),navigate=useNavigate();
 const {language}=useLanguage();
 const id=user?.userId??user?.user_id;
 return <main className="shopping-page counter-page">
 {id?<Owner care={()=>navigate('/care')} language={language} club={()=>navigate('/club')} key={id} userId={id} back={()=>navigate('/admin')} promos={()=>navigate('/admin/coupons')}/>:<p>Sign in again to manage the store.</p>}
 </main>
}
