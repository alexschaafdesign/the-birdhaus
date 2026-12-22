// The one YouTube iframe on the site: the night pages' players and the
// archive's click-to-play ones. No imports from lib/archive (it reaches the
// database), so client components can use it.
//
// The referrer policy is explicit because YouTube refuses to play without a
// referrer (error 153), and the private pages' `no-referrer` (/producing,
// /rehearsal/book, /rehearsal/review) sticks to the tab after an in-app
// navigation. YouTube only gets the site's origin, never the page's URL.
export function YouTubeFrame({
  youtube,
  title,
  autoplay = false,
}: {
  youtube: string;
  title: string;
  /** For a player that replaces a still the visitor just clicked. */
  autoplay?: boolean;
}) {
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${youtube}${autoplay ? '?autoplay=1' : ''}`}
      title={title}
      loading={autoplay ? 'eager' : 'lazy'}
      allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="aspect-video w-full border-0"
    />
  );
}
