import { useEffect } from 'react';

/**
 * Set the document title for the current page.
 * Format: "Page Name | HariOm Kirana Store"
 * If title is empty, renders the store name alone.
 *
 * @param {string} title  Page-specific title segment
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} | HariOm Kirana Store` : 'HariOm Kirana Store';

    return () => {
      document.title = prev;
    };
  }, [title]);
}
