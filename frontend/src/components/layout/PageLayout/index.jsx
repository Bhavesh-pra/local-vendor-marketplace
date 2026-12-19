import { Header } from '../Header/index.jsx';
import { Footer } from '../Footer/index.jsx';
import './index.css';

/**
 * PageLayout — wraps every page with Header, main content area, and Footer.
 *
 * The container is intentionally NOT applied here so that individual pages
 * and sections can choose their own width — full-bleed (Hero, banners) or
 * constrained (.container).
 *
 * @param {import('react').ReactNode} children
 */
const DRIFTING_LEAVES = [
  { id: 1, left: '6%', delay: '0s', duration: '18s', size: 20, color: '#4E8B62', opacity: 0.16 },
  { id: 2, left: '22%', delay: '-6s', duration: '22s', size: 16, color: '#A3D977', opacity: 0.22 },
  { id: 3, left: '44%', delay: '-11s', duration: '20s', size: 18, color: '#4E8B62', opacity: 0.13 },
  { id: 4, left: '68%', delay: '-4s', duration: '24s', size: 15, color: '#A3D977', opacity: 0.20 },
  { id: 5, left: '84%', delay: '-14s', duration: '19s', size: 21, color: '#4E8B62', opacity: 0.15 },
  { id: 6, left: '93%', delay: '-8s', duration: '21s', size: 14, color: '#A3D977', opacity: 0.18 },
];

export function PageLayout({ children }) {
  return (
    <div className="page-layout">
      <div className="page-layout__botanical-sky" aria-hidden="true">
        {DRIFTING_LEAVES.map((leaf) => (
          <svg
            key={leaf.id}
            className="page-layout__drifting-leaf"
            style={{
              left: leaf.left,
              width: `${leaf.size}px`,
              height: `${leaf.size}px`,
              animationDelay: leaf.delay,
              animationDuration: leaf.duration,
              opacity: leaf.opacity,
            }}
            viewBox="0 0 24 24"
            fill="none"
          >
            <path
              d="M19 3C11.5 3.5 6.2 8.2 5 16.5C12.5 16.5 18 11.4 19 3Z"
              fill={leaf.color}
            />
            <path
              d="M5 19.5C5 14.2 8.6 9.8 14.5 7.5"
              stroke="#173F35"
              strokeOpacity="0.25"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        ))}
      </div>
      <div className="page-layout__hills-silhouette" aria-hidden="true">
        <svg viewBox="0 0 1440 120" preserveAspectRatio="none" fill="none">
          <path
            d="M0 95C180 48 340 62 520 82C700 102 890 36 1110 56C1260 70 1360 44 1440 58V120H0V95Z"
            fill="#F0F5E9"
            fillOpacity="0.85"
          />
          <path
            d="M0 106C210 74 410 92 640 72C860 52 1080 98 1440 78V120H0V106Z"
            fill="#4E8B62"
            fillOpacity="0.06"
          />
        </svg>
      </div>
      <div className="page-layout__botanical-corner" aria-hidden="true">
        <svg viewBox="0 0 180 180" fill="none">
          <path
            d="M12 168C24 122 52 94 96 82C84 128 54 156 12 168Z"
            fill="#4E8B62"
            fillOpacity="0.10"
          />
          <path
            d="M6 174C16 142 36 122 64 114C54 146 34 166 6 174Z"
            fill="#A3D977"
            fillOpacity="0.18"
          />
          <path
            d="M38 176C54 154 78 142 108 140C92 164 68 176 38 176Z"
            fill="#4E8B62"
            fillOpacity="0.08"
          />
        </svg>
      </div>
      <Header />
      <main id="main-content" className="page-layout__main" role="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </div>
  );
}
