import { xmlText } from '../office-package';
import { inlineParts, type Block, type FactoryDocument } from './model';

const inline = (text: string) => inlineParts(text).map(part => part.bold ? `<strong>${xmlText(part.text)}</strong>` : xmlText(part.text)).join('');
const lines = (text: string) => text.split('\n').map(inline).join('<br>');
/** CSS string literal, for the text printed in the page margins. */
const cssText = (text: string) => `"${text.replace(/[\\"<>&\u0000-\u001f]/g, character => `\\${character.charCodeAt(0).toString(16)} `)}"`;

const css = (document: FactoryDocument) => `
@page { size: A4${document.landscape ? ' landscape' : ''}; margin: 23mm 20mm 20mm;
  @top-left { content: ${cssText(`${document.company} — ${document.kicker}`)}; font-size: 8.5pt; color: #52606d; }
  @top-right { content: ${cssText(document.draft ? 'BROUILLON' : '')}; font-size: 8.5pt; font-weight: 700; color: #b42318; }
  @bottom-left { content: ${cssText(document.reference)}; font-size: 8.5pt; color: #52606d; }
  @bottom-right { content: "Page " counter(page) " / " counter(pages); font-size: 8.5pt; color: #52606d; } }
@page cover { @top-left { content: none } @top-right { content: none } @bottom-left { content: none } @bottom-right { content: none } }
html { font: 10.5pt/1.5 Carlito, Calibri, "Liberation Sans", "DejaVu Sans", sans-serif; color: #1f2933; }
body { margin: 0 } p { margin: 0 0 3mm; orphans: 3; widows: 3 } .right { text-align: right } .muted { color: #52606d; font-size: 9pt }
h1, h2, h3, h4 { color: #1f2a44; line-height: 1.25; break-after: avoid }
h2 { font-size: 16pt; margin: 10mm 0 4mm; padding-bottom: 1.5mm; border-bottom: .75pt solid #cbd2d9 } h3 { font-size: 13pt; margin: 6mm 0 2mm } h4 { font-size: 11.5pt; margin: 4mm 0 1.5mm }
ul, ol { margin: 0 0 3mm; padding-left: 6mm } li { margin-bottom: 1mm }
.kicker { text-transform: uppercase; letter-spacing: .08em; color: #52606d; margin: 0 0 1mm } h1 { font-size: 22pt; margin: 0 0 5mm }
.notice { border-left: 3pt solid #b42318; background: #fef3f2; color: #b42318; padding: 2mm 3mm; font-size: 9.5pt }
.space { height: 12mm }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0 0 5mm; font-size: 9pt; line-height: 1.35 } thead { display: table-header-group } tr { break-inside: avoid } .together { break-inside: avoid } .total { break-before: avoid }
.new-page { break-before: page; margin-top: 0 } .toc + h2 { margin-top: 0 }
th, td { border: .5pt solid #cbd2d9; padding: 1.5mm 2mm; text-align: left; vertical-align: middle; overflow-wrap: break-word } th { background: #1f2a44; color: #fff; text-align: center }
td.right { text-align: right } td.center { text-align: center } .total td { background: #eef1f6; font-weight: 700; text-align: right } .total:last-child td { background: #1f2a44; color: #fff }
.cover { page: cover; break-after: page; padding-top: 8mm } .cover .company { font-size: 14pt; font-weight: 700; color: #1f2a44; margin-bottom: 48mm } .cover h1 { font-size: 27pt } .cover table { margin-top: 14mm; font-size: 11pt; border-top: 1.5pt solid #1f2a44 } .cover td { border-width: 0 0 .5pt; padding: 3mm 0 } .cover td:first-child { width: 32%; color: #52606d } .cover td + td { font-weight: 700 }
.toc { break-after: page } .toc h2 { margin-top: 0 } .toc a { display: block; color: inherit; text-decoration: none; margin: 2.5mm 0 } .toc a::after { content: leader(".") target-counter(attr(href), page) }
.watermark { position: fixed; top: 42%; left: 0; right: 0; text-align: center; font-size: 84pt; font-weight: 700; color: #b42318; opacity: .06; transform: rotate(-30deg) }`;

export function renderHtml(document: FactoryDocument): string {
  let anchor = 0;
  const block = (item: Block): string => {
    switch (item.type) {
      case 'heading': { const tag = `h${item.level + 1}`; return item.level === 1 ? `<h2 id="s${anchor += 1}"${item.newPage ? ' class="new-page"' : ''}>${inline(item.text)}</h2>` : `<${tag}>${inline(item.text)}</${tag}>`; }
      case 'paragraph': return `<p class="${[item.align === 'right' ? 'right' : '', item.muted ? 'muted' : ''].join(' ').trim()}">${lines(item.text)}</p>`;
      case 'notice': return `<p class="notice">${inline(item.text)}</p>`;
      case 'space': return '<div class="space"></div>';
      case 'list': { const tag = item.ordered ? 'ol' : 'ul'; return `<${tag}>${item.items.map(entry => `<li>${inline(entry)}</li>`).join('')}</${tag}>`; }
      case 'table': {
        const sum = item.columns.reduce((value, column) => value + column.width, 0);
        return `<table${item.rows.length <= 8 ? ' class="together"' : ''}><colgroup>${item.columns.map(column => `<col style="width:${(column.width * 100 / sum).toFixed(2)}%">`).join('')}</colgroup><thead><tr>${item.columns.map(column => `<th>${inline(column.label)}</th>`).join('')}</tr></thead><tbody>${
          item.rows.map(row => `<tr>${row.map((text, index) => `<td class="${item.columns[index].align ?? ''}">${lines(text)}</td>`).join('')}</tr>`).join('')}${
          (item.totals ?? []).map(([label, value]) => `<tr class="total"><td colspan="${item.columns.length - 1}">${inline(label)}</td><td>${inline(value)}</td></tr>`).join('')}</tbody></table>`;
      }
    }
  };
  const draft = document.draft ? `<p class="notice">${inline(document.draft)}</p>` : '';
  const title = `<p class="kicker">${inline(document.kicker)}</p><h1>${inline(document.title)}</h1>${draft}`;
  const content = document.blocks.map(block).join('\n');
  const contents = document.blocks.filter(item => item.type === 'heading' && item.level === 1) as Extract<Block, { type: 'heading' }>[];
  const opening = document.letter ? draft : !document.cover ? title
    : `<section class="cover"><p class="company">${inline(document.company)}</p>${title}<table>${document.cover.map(([label, value]) => `<tr><td>${inline(label)}</td><td>${inline(value)}</td></tr>`).join('')}</table></section><nav class="toc"><h2>Sommaire</h2>${contents.map((heading, index) => `<a href="#s${index + 1}">${inline(heading.text)}</a>`).join('')}</nav>`;
  return `<!doctype html><html lang="fr" data-document-status="${document.draft ? 'brouillon' : 'definitif'}"><head><meta charset="utf-8"><title>${xmlText(`${document.kicker} — ${document.title}`)}</title><meta name="author" content="${xmlText(document.company)}"><style>${css(document)}</style></head><body>${document.draft ? '<div class="watermark">BROUILLON</div>' : ''}${opening}${content}</body></html>`;
}
