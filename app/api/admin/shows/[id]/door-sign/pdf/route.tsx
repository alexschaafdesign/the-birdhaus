import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import DoorSignPdfDocument from '@/components/admin/DoorSignPdfDocument';
import { requireAdmin } from '@/lib/admin-session';
import { doorSignFilename } from '@/lib/door-sign';
import { getDoorSign } from '@/lib/door-sign-data';

// The show's printable door sign, made fresh on every download.
export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const showId = Number((await params).id);
  if (!Number.isInteger(showId)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }
  const sign = await getDoorSign(showId);
  if (!sign) {
    return NextResponse.json({ error: 'Show not found' }, { status: 404 });
  }

  const buffer = await renderToBuffer(<DoorSignPdfDocument sign={sign} />);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${doorSignFilename(sign.catalogueId)}"`,
      'Cache-Control': 'no-store',
    },
  });
}
