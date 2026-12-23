// Delimited text with quotes (RFC 4180), the delimiter taken from the header.
export function* readCsv(text: string): Generator<Record<string, string>> {
  const body = text.replace(/^\uFEFF/, '');
  const header = body.slice(0, body.search(/[\r\n]|$/));
  const delimiter = ['\t', ';', '|', ','].map((d) => ({ d, n: header.split(d).length })).sort((a, b) => b.n - a.n)[0]!.d;
  let names: string[] | null = null;
  for (const row of rows(body, delimiter)) {
    if (!names) { names = row.map((name) => name.trim().toLowerCase().replace(/^g:/, '').replace(/[\s-]+/g, '_')); continue; }
    if (row.length === 1 && !row[0]!.trim()) continue;
    // A row with missing columns could put a price in the wrong place.
    if (row.length !== names.length) { yield {}; continue; }
    yield Object.fromEntries(names.map((name, i) => [name, row[i]!.trim()]));
  }
}

function* rows(text: string, delimiter: string): Generator<string[]> {
  let row: string[] = [];
  let i = 0;
  while (i < text.length) {
    let value = '';
    if (text[i] === '"') {
      i++;
      for (;;) {
        const end = text.indexOf('"', i);
        if (end < 0) { value += text.slice(i); i = text.length; break; }
        value += text.slice(i, end);
        i = end + 1;
        if (text[i] !== '"') break;
        value += '"';
        i++;
      }
    }
    const start = i;
    while (i < text.length && text[i] !== delimiter && text[i] !== '\n' && text[i] !== '\r') i++;
    row.push(value + text.slice(start, i));
    if (text[i] === delimiter) { i++; if (i === text.length) row.push(''); else continue; }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    yield row;
    row = [];
  }
  if (row.length) yield row;
}
