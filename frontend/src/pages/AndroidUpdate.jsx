import './Policy.css';
import { PageLayout } from '../components/layout/PageLayout/index.jsx';
import { useLanguage } from '../context/useLanguage.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { InstallApp } from '../components/layout/Footer/InstallApp.jsx';

export default function AndroidUpdate() {
  const {language}=useLanguage();
  const title={en:'Update HariOm Kirana',mr:'हरिओम किराणा अपडेट करा',hi:'हरिओम किराना अपडेट करें'}[language];
  useDocumentTitle(title);
  return <PageLayout><article className="policy container">
    <h1>{title}</h1>
    <p>{{en:'Use Download App to see installation instructions and the latest signed Android package.',mr:'सूचना आणि नवीन Android आवृत्तीसाठी अ‍ॅप डाउनलोड करा निवडा.',hi:'निर्देश और नया Android संस्करण देखने के लिए ऐप डाउनलोड करें चुनें।'}[language]}</p>
    <InstallApp language={language} alwaysShow />
  </article></PageLayout>;
}
