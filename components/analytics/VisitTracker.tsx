'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { publicPath } from '@/lib/visits/classify';

// Reports each public page view to /api/visit (shown at /admin/visitors). Sets
// no cookie and stores nothing. The query string stays here: it can carry a
// signed RSVP reference, so only utm_source is read from it.

// Where they came from belongs to the first page of a visit only;
// document.referrer doesn't change as they click around.
let landed = false;

function report(path: string) {
  // A 404 on a public-looking path (app/not-found.tsx).
  if (navigator.webdriver || document.querySelector('[data-not-found]')) return;
  const landing = landed
    ? {}
    : { referrer: document.referrer, utm: new URLSearchParams(window.location.search).get('utm_source') };
  landed = true;
  fetch('/api/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, ...landing }),
    keepalive: true,
  }).catch(() => {});
}

export function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    const path = publicPath(pathname);
    if (!path) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The short wait lets a redirect or a 404 settle first.
    const start = () => {
      timer = setTimeout(() => report(path), 400);
    };
    // Chrome may load a page before it's opened: count it once it is.
    const prerendering = (document as Document & { prerendering?: boolean }).prerendering;
    if (prerendering) document.addEventListener('prerenderingchange', start, { once: true });
    else start();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('prerenderingchange', start);
    };
  }, [pathname]);

  return null;
}
