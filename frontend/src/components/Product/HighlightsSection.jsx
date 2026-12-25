import { Check } from 'lucide-react';
import './HighlightsSection.css';

export default function HighlightsSection({ specifications }) {
  const highlights = specifications?.filter(spec => spec.is_highlight === 1) || [];
  const items = highlights.length > 0 ? highlights : (specifications?.slice(0, 3) || []);

  if (items.length === 0) return null;

  return (
    <div className="highlights-container">
      <ul className="highlights-list">
        {items.map((hl, idx) => (
          <li key={idx} className="highlights-item">
            <span className="highlights-bullet" aria-hidden="true">
              <Check size={14} strokeWidth={2.5} />
            </span>
            <span className="highlights-label">{hl.name}:</span>
            <span className="highlights-val">{hl.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
