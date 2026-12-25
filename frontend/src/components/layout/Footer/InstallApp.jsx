import { useId, useRef, useSyncExternalStore } from 'react';
import { Download, X } from 'lucide-react';
import { getInstallState, promptInstall, subscribeInstall } from '../../../install.js';
import { appPlatform } from '../../../lib/appPlatform.js';
import './InstallApp.css';

const apk = import.meta.env.VITE_ANDROID_APK_URL || '/downloads/hariom-kirana.apk';
const copy = {
  en: {
    title: 'Download App', close: 'Close', web: 'Install web app', heading: 'Add HariOm to your Home Screen',
    steps: ['Open this website in Safari.', 'Tap Share, then Add to Home Screen.', 'Turn on Open as Web App if shown, then tap Add.'],
  },
  mr: {
    title: 'अ‍ॅप डाउनलोड करा', close: 'बंद करा', web: 'वेब अ‍ॅप इन्स्टॉल करा', heading: 'होम स्क्रीनवर HariOm जोडा',
    steps: ['ही वेबसाइट Safari मध्ये उघडा.', 'Share वर टॅप करा आणि Add to Home Screen निवडा.', 'Open as Web App दिसल्यास ते सुरू करा आणि Add वर टॅप करा.'],
  },
  hi: {
    title: 'ऐप डाउनलोड करें', close: 'बंद करें', web: 'वेब ऐप इंस्टॉल करें', heading: 'होम स्क्रीन पर HariOm जोड़ें',
    steps: ['यह वेबसाइट Safari में खोलें।', 'Share पर टैप करें और Add to Home Screen चुनें।', 'Open as Web App दिखे तो उसे चालू करें और Add पर टैप करें।'],
  },
};

export function InstallApp({ language, alwaysShow = false }) {
  const state = useSyncExternalStore(subscribeInstall, getInstallState);
  const dialog = useRef(null);
  const titleId = useId();
  const platform = appPlatform(navigator);
  const text = copy[language] || copy.en;
  const label = <><Download size={16} aria-hidden="true" />{text.title}</>;
  if (!alwaysShow && state === 'installed' && platform !== 'android') return null;
  const guidance = {
    en: 'Android may warn about APKs downloaded outside Google Play. Keep Play Protect on. If it flags the file as harmful, stop. To upgrade, open the latest signed APK and choose Update without uninstalling.',
    mr: 'Google Play बाहेरून APK घेताना Android इशारा देऊ शकते. Play Protect चालू ठेवा. फाइल हानिकारक असल्यास थांबा. जुने अ‍ॅप न काढता नवीन APK उघडून अपडेट निवडा.',
    hi: 'Google Play के बाहर से APK डाउनलोड करने पर चेतावनी आ सकती है। Play Protect चालू रखें। फ़ाइल हानिकारक बताई जाए तो रुकें। पुराना ऐप हटाए बिना नया APK खोलकर अपडेट चुनें।',
  }[language];
  const ios = platform === 'ios';
  return (
    <>
      <button type="button" className="download-app" aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}>{label}</button>
      <dialog className="app-guide" ref={dialog} aria-labelledby={titleId}
        onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
        <div className="app-guide__body">
          <button className="app-guide__close" type="button" aria-label={text.close}
            onClick={() => dialog.current.close()}><X size={21} /></button>
          <img src="/hariom-basket.png" width="66" height="70" alt="" />
          <h2 id={titleId}>{ios ? text.heading : 'HariOm Kirana'}</h2>
          {!ios && <p>{guidance}</p>}
          {!ios && <div className="app-guide__options">
            <a href={apk} download className="download-app"><Download size={17} aria-hidden="true" />Android APK</a>
            {state === 'ready' && <button type="button" className="app-guide__web"
              onClick={() => { dialog.current.close(); promptInstall().catch(() => dialog.current?.showModal()); }}>{text.web}</button>}
          </div>}
          {!ios && platform !== 'android' && <h3>iPhone / iPad</h3>}
          {platform !== 'android' && <ol>{text.steps.map(step => <li key={step}>{step}</li>)}</ol>}
        </div>
      </dialog>
    </>
  );
}
