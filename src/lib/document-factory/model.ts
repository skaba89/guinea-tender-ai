// One description of a document, rendered to Word (docx.ts) and to HTML for the PDF
// engine (html.ts), so that both files always say the same thing.

export type Column = { label: string; width: number; align?: 'left' | 'center' | 'right' };
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; newPage?: boolean }
  | { type: 'paragraph'; text: string; align?: 'left' | 'right'; muted?: boolean }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; columns: Column[]; rows: string[][]; totals?: [string, string][] }
  | { type: 'notice'; text: string }
  | { type: 'space' };

export type FactoryDocument = {
  /** Nature of the document, shown above the title: "Mémoire technique". */
  kicker: string;
  title: string;
  company: string;
  reference: string;
  /** Null once the piece is final; otherwise the sentence printed on every page. */
  draft: string | null;
  landscape?: boolean;
  /** A cover page with these facts and a table of contents; without it the document starts at once. */
  cover?: [string, string][];
  /** A letter carries its own heading: no title block. */
  letter?: boolean;
  blocks: Block[];
};

/** **bold** is the only inline mark. */
export const inlineParts = (text: string) => text.split(/\*\*(.+?)\*\*/gu).map((value, index) => ({ text: value, bold: index % 2 === 1 })).filter(part => part.text);

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());

/**
 * Reads the light formatting people use in the memoir editor: "#" titles, "-" and "1."
 * lists, "|" tables. Anything else stays a paragraph, word for word.
 */
export function readBody(body: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') }); paragraph = []; };
  const lines = body.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim());
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) { flush(); continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line), item = /^(?:([-*•–])|\d{1,3}[.)])\s+(.+)$/.exec(line);
    if (heading) { flush(); blocks.push({ type: 'heading', level: heading[1].length <= 2 ? 2 : 3, text: heading[2] }); continue; }
    if (item) {
      flush();
      const last = blocks[blocks.length - 1], ordered = !item[1];
      if (last?.type === 'list' && last.ordered === ordered && lines[index - 1]) last.items.push(item[2]);
      else blocks.push({ type: 'list', ordered, items: [item[2]] });
      continue;
    }
    if (line.startsWith('|') && /^\|[\s:|-]+\|?$/.test(lines[index + 1] ?? '')) {
      const header = cells(line), rows: string[][] = [];
      let next = index + 2;
      for (; lines[next]?.startsWith('|'); next += 1) rows.push(header.map((_, column) => cells(lines[next])[column] ?? ''));
      if (header.length <= 8 && rows.length) {
        flush();
        blocks.push({ type: 'table', columns: header.map(label => ({ label, width: 100 / header.length })), rows });
        index = next - 1;
        continue;
      }
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
