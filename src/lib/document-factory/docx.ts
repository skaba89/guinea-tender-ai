import { packageOfficeParts, xmlText } from '../office-package';
import { inlineParts, type Block, type FactoryDocument } from './model';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const INK = '1F2A44', MUTED = '52606D', LINE = 'CBD2D9', LIGHT = 'EEF1F6', ALERT = 'B42318';
const A4 = { short: 11906, long: 16838, margin: 1134 };

const run = (text: string, properties = '') => `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ''}${text.split('\n').map(line => `<w:t xml:space="preserve">${xmlText(line)}</w:t>`).join('<w:br/>')}</w:r>`;
const runs = (text: string, properties = '') => inlineParts(text).map(part => run(part.text, (part.bold ? '<w:b/>' : '') + properties)).join('');
const paragraph = (content: string, properties = '') => `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${content}</w:p>`;
const styled = (style: string, text: string, extra = '') => paragraph(runs(text), `<w:pStyle w:val="${style}"/>${extra}`);
const align = (value: string | undefined) => value && value !== 'left' ? `<w:jc w:val="${value}"/>` : '';

function table(block: Extract<Block, { type: 'table' }>, width: number) {
  const total = block.columns.reduce((sum, column) => sum + column.width, 0);
  const widths = block.columns.map(column => Math.round(width * column.width / total));
  const cell = (text: string, cellWidth: number, options: { fill?: string; color?: string; bold?: boolean; align?: string; span?: number; keep?: boolean } = {}) =>
    `<w:tc><w:tcPr><w:tcW w:w="${cellWidth}" w:type="dxa"/>${options.span ? `<w:gridSpan w:val="${options.span}"/>` : ''}${options.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${options.fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${
      text.split('\n').map(line => paragraph(runs(line, (options.bold ? '<w:b/>' : '') + (options.color ? `<w:color w:val="${options.color}"/>` : '')), `<w:pStyle w:val="Cellule"/>${options.keep ? '<w:keepNext/>' : ''}${align(options.align)}`)).join('')}</w:tc>`;
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/>`;
  const head = `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${block.columns.map((column, index) => cell(column.label, widths[index], { fill: INK, color: 'FFFFFF', bold: true, align: 'center', keep: true })).join('')}</w:tr>`;
  // A short table, and the totals of a long one, stay on one page.
  const short = block.rows.length <= 8, count = block.totals?.length ?? 0;
  const body = block.rows.map((row, position) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${row.map((text, index) => cell(text, widths[index], { align: block.columns[index].align, keep: position < block.rows.length - 1 ? short : count > 0 })).join('')}</w:tr>`).join('');
  const last = widths.length - 1, labelWidth = widths.slice(0, last).reduce((sum, value) => sum + value, 0);
  const totals = (block.totals ?? []).map(([label, value], index, list) => {
    const strong = index === list.length - 1, look = { ...(strong ? { fill: INK, color: 'FFFFFF' } : { fill: LIGHT }), keep: !strong };
    return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(label, labelWidth, { ...look, bold: true, align: 'right', span: last })}${cell(value, widths[last], { ...look, bold: true, align: 'right' })}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(value => `<w:gridCol w:w="${value}"/>`).join('')}</w:tblGrid>${head}${body}${totals}</w:tbl>${paragraph('', '<w:spacing w:after="120"/>')}`;
}

function body(blocks: readonly Block[], width: number, afterCover: boolean) {
  let bookmark = 0, list = 0;
  const lists: boolean[] = [];
  const xml = blocks.map(block => {
    switch (block.type) {
      case 'heading': {
        if (block.level > 1) return styled(`Titre${block.level}`, block.text);
        bookmark += 1;
        return paragraph(`<w:bookmarkStart w:id="${bookmark}" w:name="s${bookmark}"/>${runs(block.text)}<w:bookmarkEnd w:id="${bookmark}"/>`, `<w:pStyle w:val="Titre1"/>${block.newPage || afterCover && bookmark === 1 ? '<w:pageBreakBefore/>' : ''}`);
      }
      case 'paragraph': return paragraph(runs(block.text, block.muted ? `<w:color w:val="${MUTED}"/><w:sz w:val="18"/>` : ''), align(block.align));
      case 'notice': return styled('Avertissement', block.text);
      case 'space': return paragraph('', '<w:spacing w:after="360"/>');
      case 'table': return table(block, width);
      case 'list':
        list += 1; lists.push(block.ordered);
        return block.items.map((item, index) => paragraph(runs(item), `<w:pStyle w:val="Liste"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${list}"/></w:numPr>${index === block.items.length - 1 ? '<w:spacing w:after="160"/>' : ''}`)).join('');
    }
  }).join('');
  return { xml, lists };
}

function cover(document: FactoryDocument) {
  const facts = (document.cover ?? []).map(([label, value]) => `<w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${paragraph(run(label, `<w:color w:val="${MUTED}"/>`), '<w:spacing w:before="80" w:after="80"/>')}</w:tc><w:tc><w:tcPr><w:tcW w:w="6600" w:type="dxa"/></w:tcPr>${paragraph(run(value, '<w:b/>'), '<w:spacing w:before="80" w:after="80"/>')}</w:tc></w:tr>`).join('');
  const contents = document.blocks.filter(block => block.type === 'heading' && block.level === 1) as Extract<Block, { type: 'heading' }>[];
  return paragraph(run(document.company, `<w:b/><w:sz w:val="28"/><w:color w:val="${INK}"/>`), '<w:spacing w:before="600" w:after="2400"/>')
    + styled('Surtitre', document.kicker) + styled('Titre', document.title)
    + (document.draft ? styled('Avertissement', document.draft) : '')
    + paragraph('', '<w:spacing w:after="600"/>')
    + `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="${INK}"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="6600"/></w:tblGrid>${facts}</w:tbl>`
    + styled('Sommaire', 'Sommaire', '<w:pageBreakBefore/>')
    + contents.map((heading, index) => paragraph(`<w:hyperlink w:anchor="s${index + 1}" w:history="1">${run(heading.text)}</w:hyperlink>`, `<w:spacing w:before="60" w:after="60"/>`)).join('');
}

function styles() {
  const style = (id: string, name: string, paragraphProperties: string, runProperties: string, base = 'Normal') =>
    `<w:style w:type="paragraph" w:customStyle="${/^(heading|Title)/.test(name) ? 0 : 1}" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${base}"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${paragraphProperties}</w:pPr><w:rPr>${runProperties}</w:rPr></w:style>`;
  const ink = `<w:color w:val="${INK}"/>`;
  return `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + style('Titre1', 'heading 1', `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${LINE}"/></w:pBdr><w:spacing w:before="480" w:after="200"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:sz w:val="32"/>${ink}`)
    + style('Titre2', 'heading 2', '<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/>', `<w:b/><w:sz w:val="26"/>${ink}`)
    + style('Titre3', 'heading 3', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/>', `<w:b/><w:sz w:val="23"/>${ink}`)
    + style('Titre', 'Title', '<w:spacing w:after="240" w:line="240" w:lineRule="auto"/>', `<w:b/><w:sz w:val="48"/>${ink}`)
    + style('Surtitre', 'Surtitre', '<w:spacing w:after="80"/>', `<w:caps/><w:spacing w:val="30"/><w:sz w:val="22"/><w:color w:val="${MUTED}"/>`)
    + style('Sommaire', 'Sommaire', '<w:spacing w:before="240" w:after="240"/>', `<w:b/><w:sz w:val="32"/>${ink}`)
    + style('Liste', 'Liste', '<w:spacing w:after="60"/>', '')
    + style('Cellule', 'Cellule', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="19"/>')
    + style('Avertissement', 'Avertissement', `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${ALERT}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="FEF3F2"/><w:spacing w:before="80" w:after="200"/><w:ind w:left="200"/>`, `<w:color w:val="${ALERT}"/><w:sz w:val="20"/>`)
    + '</w:styles>';
}

function numbering(lists: readonly boolean[]) {
  const abstract = (id: number, format: string, text: string) => `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl></w:abstractNum>`;
  // One instance per list, so that each numbered list starts again at 1.
  return `${XML}<w:numbering xmlns:w="${W}">${abstract(0, 'bullet', '•')}${abstract(1, 'decimal', '%1.')}${lists.map((ordered, index) => `<w:num w:numId="${index + 1}"><w:abstractNumId w:val="${ordered ? 1 : 0}"/>${ordered ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('')}</w:numbering>`;
}

export function renderDocx(document: FactoryDocument): Buffer {
  const pageWidth = document.landscape ? A4.long : A4.short, pageHeight = document.landscape ? A4.short : A4.long, width = pageWidth - 2 * A4.margin;
  const content = body(document.blocks, width, Boolean(document.cover));
  const heading = document.cover ? cover(document) : document.letter ? (document.draft ? styled('Avertissement', document.draft) : '')
    : styled('Surtitre', document.kicker) + styled('Titre', document.title) + (document.draft ? styled('Avertissement', document.draft) : '');
  const section = `<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/><w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"${document.landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="1300" w:right="${A4.margin}" w:bottom="1134" w:left="${A4.margin}" w:header="567" w:footer="500" w:gutter="0"/>${document.cover ? '<w:titlePg/>' : ''}</w:sectPr>`;
  const small = `<w:sz w:val="17"/><w:color w:val="${MUTED}"/>`, tab = `<w:tabs><w:tab w:val="right" w:pos="${width}"/></w:tabs><w:spacing w:after="0"/>`;
  const field = (name: string) => `<w:r><w:rPr>${small}</w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr>${small}</w:rPr><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:rPr>${small}</w:rPr><w:fldChar w:fldCharType="separate"/></w:r>${run('1', small)}<w:r><w:rPr>${small}</w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const tabRun = '<w:r><w:tab/></w:r>';
  const header = `${XML}<w:hdr xmlns:w="${W}">${paragraph(run(`${document.company} — ${document.kicker}`, small) + (document.draft ? tabRun + run('BROUILLON', `<w:b/><w:sz w:val="17"/><w:color w:val="${ALERT}"/>`) : ''), tab)}</w:hdr>`;
  const footer = `${XML}<w:ftr xmlns:w="${W}">${paragraph(run(document.reference, small) + tabRun + run('Page ', small) + field('PAGE') + run(' / ', small) + field('NUMPAGES'), tab)}</w:ftr>`;
  const type = (part: string, kind: string) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
  const relation = (id: number, kind: string, target: string) => `<Relationship Id="rId${id}" Type="${R}/${kind}" Target="${target}"/>`;
  const relations = (list: string) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
  return packageOfficeParts({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('document', 'document.main')}${type('styles', 'styles')}${type('numbering', 'numbering')}${type('header1', 'header')}${type('footer1', 'footer')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': relations(relation(1, 'officeDocument', 'word/document.xml') + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'),
    'docProps/core.xml': `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(`${document.kicker} — ${document.title}`)}</dc:title><dc:creator>${xmlText(document.company)}</dc:creator><dc:language>fr-FR</dc:language></cp:coreProperties>`,
    'word/document.xml': `${XML}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${heading}${content.xml}${section}</w:body></w:document>`,
    'word/_rels/document.xml.rels': relations(relation(1, 'styles', 'styles.xml') + relation(2, 'numbering', 'numbering.xml') + relation(3, 'header', 'header1.xml') + relation(4, 'footer', 'footer1.xml')),
    'word/styles.xml': styles(),
    'word/numbering.xml': numbering(content.lists),
    'word/header1.xml': header,
    'word/footer1.xml': footer,
  });
}
