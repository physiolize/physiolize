// ملف إكسل حقيقي من غير أي مكتبة: كذا ورقة، من اليمين للشمال لو عربي، والأرقام أرقام تتجمع مش كلام.
// sheets: [{ name, rtl, widths: [عرض كل عمود], freeze: عدد الصفوف الثابتة فوق, repeat: [من، لحد] صفوف تتكرر في كل صفحة مطبوعة, foot: كلام أسفل الورقة, wide, rows: [[خلية]] }]
// الخلية: كلام، أو { v, s, span } والـs اسم الشكل من STYLES، وspan كام عمود تاخده. ارتفاع الصف: rows[i].h. الفلوس بتتبعت بالجنيه.
const enc = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(files) {
  const parts = []; const index = []; let at = 0; const put = (b) => { parts.push(b); at += b.length; };
  const head = (sig, size, f) => { const h = new DataView(new ArrayBuffer(size)); h.setUint32(0, sig, true); f(h); return new Uint8Array(h.buffer); };
  for (const [name, text] of files) {
    const n = enc.encode(name); const body = enc.encode(text); const sum = crc(body); const from = at; const same = (h, o) => { h.setUint16(o, 20, true); h.setUint16(o + 2, 0x0800, true); h.setUint16(o + 4, 0, true); h.setUint16(o + 6, 0, true); h.setUint16(o + 8, 0x5821, true); h.setUint32(o + 10, sum, true); h.setUint32(o + 14, body.length, true); h.setUint32(o + 18, body.length, true); h.setUint16(o + 22, n.length, true); };
    put(head(0x04034b50, 30, (h) => same(h, 4))); put(n); put(body); index.push([n, from, (h) => { h.setUint16(4, 20, true); same(h, 6); h.setUint32(42, from, true); }]);
  }
  const dir = at; for (const [n, , f] of index) { put(head(0x02014b50, 46, f)); put(n); } const size = at - dir;
  put(head(0x06054b50, 22, (h) => { h.setUint16(8, index.length, true); h.setUint16(10, index.length, true); h.setUint32(12, size, true); h.setUint32(16, dir, true); })); return new Blob(parts, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); // eslint-disable-line no-control-regex
const col = (n) => (n < 26 ? '' : String.fromCharCode(64 + Math.floor(n / 26))) + String.fromCharCode(65 + (n % 26));

// اسم الشكل: [الخط، التلوين، الحدود، شكل الرقم، المحاذاة]
const STYLES = { text: [0, 0, 0, 0], bold: [1, 0, 0, 0], title: [2, 0, 0, 0, 'center'], middle: [0, 0, 0, 0, 'center'], middleb: [4, 0, 0, 0, 'center'], muted: [3, 0, 0, 0], mutedc: [3, 0, 0, 0, 'center'], note: [3, 0, 0, 0, 'wrap'], head: [1, 2, 1, 0, 'center'], money: [0, 0, 0, 164], moneyb: [1, 0, 1, 164], moneyt: [1, 0, 2, 164], textb: [1, 0, 1, 0], textt: [1, 0, 2, 0], pct: [0, 0, 0, 165], pctb: [1, 0, 1, 165], pctt: [1, 0, 2, 165], int: [0, 0, 0, 166], intb: [1, 0, 1, 166], intt: [1, 0, 2, 166], one: [0, 0, 0, 167], date: [0, 0, 0, 168], dateb: [1, 0, 0, 168] };
const ID = Object.fromEntries(Object.keys(STYLES).map((k, i) => [k, i]));
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'; const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** rtl: الكلام بيتقرا من اليمين حتى لو بدأ برقم أو علامة. الأرقام بتفضل زي ما هي. */
const styles = (rtl) => `${X}<styleSheet ${NS}><numFmts count="5"><numFmt numFmtId="164" formatCode="#,##0.00;(#,##0.00);&quot;-&quot;"/><numFmt numFmtId="165" formatCode="0.0%;(0.0%);&quot;-&quot;"/><numFmt numFmtId="166" formatCode="#,##0"/><numFmt numFmtId="167" formatCode="#,##0.0"/><numFmt numFmtId="168" formatCode="dd/mm/yyyy"/></numFmts>`
  + '<fonts count="5"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="15"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF5B6B77"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EBF3"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF8FA3B3"/></top><bottom style="thin"><color rgb="FF8FA3B3"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color auto="1"/></top><bottom style="double"><color auto="1"/></bottom><diagonal/></border></borders>'
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${Object.keys(STYLES).length}">${Object.values(STYLES).map(([f, l, b, n, a]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="${a === 'wrap' ? 'top' : 'center'}"${a === 'center' ? ' horizontal="center"' : ''}${a ? ' wrapText="1"' : ''}${rtl && !n ? ' readingOrder="2"' : ''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function page(s) {
  const cell = (c, r, i) => { const x = c !== null && typeof c === 'object' ? c : { v: c }; const at = `${col(i)}${r + 1}`; const id = ID[x.s] ?? (typeof x.v === 'number' ? ID.int : 0); if (x.v === null || x.v === undefined || x.v === '') return x.s ? `<c r="${at}" s="${id}"/>` : ''; return typeof x.v === 'number' && Number.isFinite(x.v) ? `<c r="${at}" s="${id}"><v>${x.v}</v></c>` : `<c r="${at}" t="inlineStr" s="${id}"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`; };
  const joined = s.rows.flatMap((r, n) => r.flatMap((c, i) => (c?.span > 1 ? [`${col(i)}${n + 1}:${col(i + c.span - 1)}${n + 1}`] : [])));
  const pane = s.freeze ? `<pane ySplit="${s.freeze}" topLeftCell="A${s.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  return `${X}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${s.rtl ? ' rightToLeft="1"' : ''} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${s.rows.map((r, n) => `<row r="${n + 1}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}>${r.map((c, i) => cell(c, n, i)).join('')}</row>`).join('')}</sheetData>${joined.length ? `<mergeCells count="${joined.length}">${joined.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<printOptions horizontalCentered="1"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${s.wide ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${s.foot ? `<headerFooter><oddFooter>&amp;C${esc(s.foot)}</oddFooter></headerFooter>` : ''}</worksheet>`;
}

export function makeXlsx(sheets) {
  const used = new Set(); const names = sheets.map((s) => { const base = String(s.name).replace(/[[\]:*?/\\']/g, ' ').slice(0, 31).trim() || 'Sheet'; let n = base; for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 27)} ${i}`; used.add(n.toLowerCase()); return n; });
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'; const P = 'http://schemas.openxmlformats.org/package/2006/'; const M = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${M}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook ${NS} xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.some((s) => s.repeat) ? `<definedNames>${sheets.map((s, i) => (s.repeat ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(names[i])}'!$${s.repeat[0]}:$${s.repeat[1]}</definedName>` : '')).join('')}</definedNames>` : ''}</workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles(sheets[0]?.rtl)], ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, page(s)]),
  ]);
}

/** اليوم كرقم الإكسل، عشان يترتّب ويتفلتر كتاريخ مش ككلام. */
export const dayNumber = (iso) => Math.round((Date.UTC(...iso.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0))) - Date.UTC(1899, 11, 30)) / 86400000);

export function downloadBlob(name, blob) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
