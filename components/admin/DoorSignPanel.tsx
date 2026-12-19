import Link from 'next/link';
import type { DoorSign } from '@/lib/door-sign-data';
import { ADMIN_TYPE, Panel, buttonClassName } from './ui';

// Day of tab: this show's printable door sign. What it will say, and the PDF.
export default function DoorSignPanel({ showId, sign }: { showId: number; sign: DoorSign }) {
  return (
    <Panel
      id="door-sign"
      title="Door sign"
      action={
        <a href={`/api/admin/shows/${showId}/door-sign/pdf`} className={buttonClassName('secondary', 's')}>
          Download PDF
        </a>
      }
    >
      <div className="max-w-2xl space-y-3">
        <p className={ADMIN_TYPE.body}>{sign.dealSentence}.</p>
        <ul className={`${ADMIN_TYPE.body} list-disc space-y-1 pl-5`}>
          <li>
            Venmo code:{' '}
            <a href={sign.venmoUrl} target="_blank" rel="noreferrer" className={ADMIN_TYPE.link}>
              pays @thebirdhaus, note filled in
            </a>
          </li>
          {sign.ticketsUrl ? (
            <li>
              Card code:{' '}
              <a href={sign.ticketsUrl} target="_blank" rel="noreferrer" className={ADMIN_TYPE.link}>
                this show&apos;s door page
              </a>{' '}
              (the door version shows from midnight on the show date until 6am)
            </li>
          ) : (
            <li>
              No card code: this show has no Square tickets yet.{' '}
              <Link href={`/admin/shows/${showId}#tickets`} className={ADMIN_TYPE.link}>
                Turn tickets on
              </Link>
              , then download again.
            </li>
          )}
        </ul>
        <p className={ADMIN_TYPE.meta}>
          US Letter, made from the show as it is now. Print it again if the title, date or deal changes.
        </p>
      </div>
    </Panel>
  );
}
