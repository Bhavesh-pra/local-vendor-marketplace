import { useEffect } from 'react';
import { seoHead } from '../lib/seoHead.js';

function updateHead(markup) {
  document.head.querySelectorAll('[data-seo]').forEach(node => node.remove());
  document.head.insertAdjacentHTML('beforeend', markup);
}

// Leave the server's metadata in place while the initial request is loading.
export function useStoreSeo(page) {
  const title = page?.title;
  const markup = page === undefined ? undefined : seoHead(page);
  useEffect(() => {
    if (!markup) return;
    const previous = document.title;
    if (title) document.title = title;
    updateHead(markup);
    return () => {
      document.title = previous;
      updateHead(seoHead(null));
    };
  }, [title, markup]);
}
