import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout/index.jsx';
import { Club } from '../Club';
import { useLanguage } from '../context/useLanguage';
import './shopping.css';
import './owner.css';
export default function ClubPage() {
  const { language } = useLanguage(),
    go = useNavigate();
  return (
    <PageLayout>
      <section className="shopping-page counter-page">
        <Club
          language={language}
          back={() => go('/')}
          lists={() => go('/shopping')}
          cart={() => go('/cart')}
          promos={() => go('/admin/coupons')}
        />
      </section>
    </PageLayout>
  );
}
