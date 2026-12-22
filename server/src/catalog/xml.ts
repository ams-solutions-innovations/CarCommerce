// Small wrapper around saxes, which knows no external entities. A document with
// its own DOCTYPE is refused, so entity tricks have nowhere to start.
import { SaxesParser } from 'saxes';
import { PageError } from './types.js';

/** Calls onRecord for every `record` element with the texts of its direct children. */
export function readXml(text: string, records: string[], onRecord: (name: string, fields: Record<string, string[]>) => boolean): string {
  const parser = new SaxesParser({ xmlns: false, fragment: false });
  const local = (name: string) => name.slice(name.indexOf(':') + 1).toLowerCase();
  let depth = 0;
  let recordDepth = 0;
  let recordName = '';
  let root = '';
  let field = '';
  let value = '';
  let fields: Record<string, string[]> = {};
  let enough = false;
  const read = (part: string) => { if (field && value.length < 20_000) value += part; };
  parser.on('error', (error) => { throw error; });
  parser.on('doctype', () => { throw new Error('doctype'); });
  parser.on('text', read);
  parser.on('cdata', read);
  parser.on('opentag', (tag) => {
    depth++;
    if (depth > 100) throw new Error('depth');
    const name = local(tag.name);
    root ||= name;
    if (!recordDepth && records.includes(name)) { recordDepth = depth; recordName = name; fields = {}; return; }
    if (recordDepth && depth === recordDepth + 1) {
      field = name; value = '';
      // Atom writes links as an attribute.
      const href = (tag.attributes as Record<string, string>).href;
      if (name === 'link' && href) value = href;
    }
  });
  parser.on('closetag', () => {
    if (recordDepth && depth === recordDepth + 1) { (fields[field] ??= []).push(value.trim()); field = ''; }
    if (depth === recordDepth) { recordDepth = 0; if (!enough && !onRecord(recordName, fields)) enough = true; }
    depth--;
  });
  try {
    for (let i = 0; i < text.length && !enough; i += 65_536) parser.write(text.slice(i, i + 65_536));
    if (!enough) parser.close();
  } catch {
    // Also reached when a download was cut off: the end tags are then missing.
    throw new PageError('Datoteka XML ni veljavna ali ni popolna.');
  }
  return root;
}
