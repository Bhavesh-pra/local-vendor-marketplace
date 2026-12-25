import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import { PageLayout } from '../components/layout/PageLayout/index.jsx';
import { useLanguage } from '../context/useLanguage.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { STORE } from '../config/store.js';
import { pages, phone, email } from '../policies.json';
import './Policy.css';

export default function Policy({ slug }) {
  const { language, setLanguage } = useLanguage();
  const [title, ...content] = pages[slug][language];
  const deletion = slug === 'account-deletion';
  useDocumentTitle(title);
  useEffect(() => { window.scrollTo(0, 0); }, [slug]);
  return <PageLayout>
    <article className="policy container" lang={language}>
      <div className="policy-languages">{Object.entries({en:'English',mr:'मराठी',hi:'हिन्दी'}).map(([id,name]) =>
        <button key={id} aria-pressed={id === language} onClick={() => setLanguage(id)}>{name}</button>)}</div>
      <h1>{title}</h1>
      {content.map((line,i) => i%2 ? <p key={i}>{line}</p> : <h2 key={i}>{line}</h2>)}
      <address>
        <a href={'tel:'+phone}>+91 72761 86976</a>
        <a href={'mailto:'+email+(deletion?'?subject=HariOm%20account%20deletion%20request':'')}>{email}</a>
        {slug==='contact-us' && <a target="_blank" rel="noreferrer" href={STORE.directionsUrl}>Google Maps</a>}
      </address>
      {slug==='privacy-policy' && <Link to="/account-deletion">{pages['account-deletion'][language][0]}</Link>}
    </article>
  </PageLayout>;
}
