import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout/index.jsx';
import { Dispatch } from '../Dispatch';
import { useLanguage } from '../context/useLanguage';
import './shopping.css';
import './owner.css';
export default function DispatchPage() {
  const { language } = useLanguage(),
    go = useNavigate();
  return (
    <PageLayout>
      <section className="shopping-page counter-page">
        <Dispatch language={language} back={()=>go("/orders")} />
      </section>
    </PageLayout>
  );
}
