import path from 'node:path';
import { Circle, Document, Font, G, Page, Path, Rect, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
import qrcode from 'qrcode-generator';
import { ART } from '@/components/ui/BirdhausWordmark';
import { DOOR_VENMO_HANDLE, whichShowLine } from '@/lib/door-sign';
import type { DoorSign } from '@/lib/door-sign-data';

// The printed door sign: US Letter, one page, black on white, laid out like the
// sign Alex used to edit by hand. Units are points (72 to the inch).

// TTF, not the site's .woff2: react-pdf takes a .woff2 without complaint and
// then draws no text at all. Same outlines (converted from the site's files).
// next.config.ts puts them in the function bundle.
const FONTS = path.join(process.cwd(), 'assets/fonts/commit-mono');
Font.register({
  family: 'CommitMono',
  fonts: [
    { src: path.join(FONTS, 'CommitMono-Regular.ttf'), fontWeight: 400 },
    { src: path.join(FONTS, 'CommitMono-Bold.ttf'), fontWeight: 700 },
  ],
});

// The code itself; the quiet zone is extra. 1.6in.
const QR_SIZE = 115;
const QUIET = 4;

const styles = StyleSheet.create({
  page: { paddingTop: 27, paddingHorizontal: 45, fontFamily: 'CommitMono', color: 'black', backgroundColor: 'white' },
  wordmark: { position: 'absolute', left: 117, bottom: 37, width: 378, height: 56.8 },
  title: { fontSize: 62, lineHeight: 1, textAlign: 'center', marginBottom: 18 },
  // width: breaks lines where the old sign did.
  p: { fontSize: 18.9, lineHeight: 1.12, marginBottom: 17, width: 500 },
  bold: { fontWeight: 700 },
  box: {
    position: 'absolute',
    left: 45,
    right: 45,
    bottom: 101,
    height: 204,
    border: '1pt solid gray',
    borderRadius: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  way: { width: 152, alignItems: 'center' },
  wayArt: { height: 144, justifyContent: 'center', alignItems: 'center' },
  wayName: { fontSize: 17, lineHeight: 1.15 },
  waySmall: { fontSize: 13.5, lineHeight: 1.15 },
  which: { position: 'absolute', left: 45, right: 45, bottom: 20, textAlign: 'center', fontSize: 9 },
});

// Whole words only. (On each Text: the global setting would change our other PDFs.)
const wholeWords = (word: string) => [word];

// Plain black modules as one vector path, error correction M, with the
// four-module quiet zone inside the drawing.
function Qr({ url }: { url: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const side = n + QUIET * 2;
  let d = '';
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!qr.isDark(row, col)) continue;
      // Runs, so no hairlines show between neighbours.
      let end = col;
      while (end + 1 < n && qr.isDark(row, end + 1)) end += 1;
      d += `M${col + QUIET} ${row + QUIET}h${end - col + 1}v1h-${end - col + 1}z`;
      col = end;
    }
  }
  const size = (QR_SIZE * side) / n;
  return (
    <Svg width={size} height={size} style={{ flexShrink: 0 }} viewBox={`0 0 ${side} ${side}`}>
      <Rect x={0} y={0} width={side} height={side} fill="white" />
      <Path d={d} fill="black" />
    </Svg>
  );
}

// A banded stack of bills.
function Cash() {
  return (
    <Svg width={108} height={78} viewBox="0 0 108 78" style={{ transform: 'rotate(14deg)' }}>
      <G>
        {[15, 10, 5].map((o) => (
          <Rect key={o} x={10 + o * 0.5} y={14 + o} width={84} height={42} fill="black" stroke="white" strokeWidth={1.6} />
        ))}
        <Rect x={10} y={14} width={84} height={42} fill="black" stroke="white" strokeWidth={1.6} />
        <Path d="M14 18h9a9 9 0 0 1-9 9zM90 18v9a9 9 0 0 1-9-9zM14 52v-9a9 9 0 0 1 9 9zM90 52h-9a9 9 0 0 1 9-9z" fill="white" />
        <Circle cx={52} cy={35} r={12} fill="white" />
        <Path d="M45 13h14v44h-14z" fill="black" stroke="white" strokeWidth={2} />
        <Path d="M45 57h14v15h-14z" fill="black" stroke="white" strokeWidth={2} />
      </G>
    </Svg>
  );
}

function P({ bold = false, children }: { bold?: boolean; children: string }) {
  return (
    <Text style={bold ? [styles.p, styles.bold] : styles.p} hyphenationCallback={wholeWords}>
      {children}
    </Text>
  );
}

export default function DoorSignPdfDocument({ sign }: { sign: DoorSign }) {
  const mark = ART.horizontal;
  return (
    <Document title={`Door sign: ${sign.catalogueId} ${sign.title}`}>
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.title}>ENTRY FEE</Text>
        <P bold>transparency! woohoo!</P>
        <P>As a DIY space, we can’t technically require tickets to get in, so we accept “donations” instead</P>
        <P bold>Pay what you can - suggested donation is $20</P>
        <P>{sign.dealSentence}</P>
        <P>Playing + hosting shows is NOT typically a lucrative gig -</P>
        <P bold>Please help support both the artists and the venue so that we can all keep doing this!</P>

        <View style={sign.ticketsUrl ? styles.box : [styles.box, { justifyContent: 'space-evenly' }]}>
          <View style={styles.way}>
            <View style={styles.wayArt}>
              <Qr url={sign.venmoUrl} />
            </View>
            <Text style={styles.wayName}>VENMO</Text>
            <Text style={[styles.waySmall, styles.bold]}>{DOOR_VENMO_HANDLE}</Text>
          </View>
          <View style={styles.way}>
            <View style={styles.wayArt}>
              <Cash />
            </View>
            <Text style={styles.wayName}>CASH</Text>
            <Text style={styles.waySmall}>(leave in jar)</Text>
          </View>
          {sign.ticketsUrl && (
            <View style={styles.way}>
              <View style={styles.wayArt}>
                <Qr url={sign.ticketsUrl} />
              </View>
              <Text style={styles.waySmall}>CREDIT CARD</Text>
              <Text style={styles.waySmall}>APPLE PAY</Text>
              <Text style={styles.waySmall}>CASH APP</Text>
            </View>
          )}
        </View>

        <Svg viewBox={mark.viewBox} style={styles.wordmark}>
          {mark.paths.map((p, i) => (
            <Path key={i} d={p.d} fill="black" fillRule={p.evenOdd ? 'evenodd' : 'nonzero'} />
          ))}
        </Svg>
        <Text style={styles.which}>{whichShowLine(sign)}</Text>
      </Page>
    </Document>
  );
}
