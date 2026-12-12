import { packageOfficeParts, xmlText } from './office-package';

export type CellStyle = {
  bold?: boolean; italic?: boolean; size?: number; color?: string; fill?: string; border?: boolean;
  align?: 'left' | 'center' | 'right'; wrap?: boolean; format?: string;
};
/** `number` is a decimal string, written as is so that no digit goes through a float. */
export type Cell = { text: string; style?: CellStyle } | { number: string; formula?: string; style?: CellStyle } | { style?: CellStyle } | null;
export type Sheet = { name: string; widths: number[]; rows: { cells: Cell[]; height?: number }[]; merges?: string[]; headerRow?: number; landscape?: boolean };

const columnName = (index: number) => String.fromCharCode(65 + index);
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Deduplicates styles and writes the four tables a workbook needs. */
class Styles {
  private cells = ['{}'];
  private fonts = [this.font({})];
  private fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private formats: string[] = [];

  private font(style: CellStyle) {
    return `<font>${style.bold ? '<b/>' : ''}${style.italic ? '<i/>' : ''}<sz val="${style.size ?? 10}"/><color rgb="FF${style.color ?? '1F2933'}"/><name val="Calibri"/><family val="2"/></font>`;
  }
  private static position(list: string[], value: string) {
    if (!list.includes(value)) list.push(value);
    return list.indexOf(value);
  }
  index(style: CellStyle = {}) { return Styles.position(this.cells, JSON.stringify(style)); }

  xml() {
    const xfs = this.cells.map(json => {
      const style = JSON.parse(json) as CellStyle;
      const font = Styles.position(this.fonts, this.font(style));
      const fill = style.fill ? Styles.position(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${style.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      const format = style.format ? 164 + Styles.position(this.formats, style.format) : 0;
      return `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${style.border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${style.align ? ` horizontal="${style.align}"` : ''}${style.border && style.align === 'left' ? ' indent="1"' : ''}${style.wrap ? ' wrapText="1"' : ''}/></xf>`;
    });
    const side = (name: string) => `<${name} style="thin"><color rgb="FFCBD2D9"/></${name}>`;
    const formats = this.formats.length ? `<numFmts count="${this.formats.length}">${this.formats.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${xmlText(code)}"/>`).join('')}</numFmts>` : '';
    return `${XML}<styleSheet xmlns="${MAIN}">${formats}<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts><fills count="${this.fills.length}">${this.fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

function sheetXml(sheet: Sheet, styles: Styles) {
  const rows = sheet.rows.map((row, rowIndex) => {
    const cells = row.cells.map((cell, columnIndex) => {
      if (!cell) return '';
      const start = `<c r="${columnName(columnIndex)}${rowIndex + 1}" s="${styles.index(cell.style)}"`;
      // Text is always an inline string: "=1+1" typed by a user never becomes a formula.
      if ('text' in cell) return `${start} t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.text)}</t></is></c>`;
      if (!('number' in cell)) return `${start}/>`;
      if (!/^-?\d+(\.\d+)?$/.test(cell.number)) throw Error('Invalid spreadsheet number');
      return `${start}>${cell.formula ? `<f>${xmlText(cell.formula)}</f>` : ''}<v>${cell.number}</v></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}"${row.height ? ` ht="${row.height}" customHeight="1"` : ''}>${cells}</row>`;
  }).join('');
  const pane = sheet.headerRow ? `<pane ySplit="${sheet.headerRow}" topLeftCell="A${sheet.headerRow + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(range => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>` : '';
  return `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${merges}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8${xmlText(sheet.name)}&amp;R&amp;8Page &amp;P / &amp;N</oddFooter></headerFooter></worksheet>`;
}

export function renderWorkbook(sheet: Sheet): Buffer {
  if (sheet.widths.length > 26 || !/^[^\\/?*[\]:]{1,31}$/.test(sheet.name)) throw Error('Invalid sheet');
  const styles = new Styles(), worksheet = sheetXml(sheet, styles);
  const titles = sheet.headerRow ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${xmlText(sheet.name.replace(/'/g, "''"))}'!$${sheet.headerRow}:$${sheet.headerRow}</definedName></definedNames>` : '';
  const type = (part: string, kind: string) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind}+xml"/>`;
  const relation = (id: number, kind: string, target: string) => `<Relationship Id="rId${id}" Type="${RELATIONS}/${kind}" Target="${target}"/>`;
  const relations = (list: string) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
  return packageOfficeParts({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('/xl/workbook.xml', 'sheet.main')}${type('/xl/worksheets/sheet1.xml', 'worksheet')}${type('/xl/styles.xml', 'styles')}</Types>`,
    '_rels/.rels': relations(relation(1, 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets><sheet name="${xmlText(sheet.name)}" sheetId="1" r:id="rId1"/></sheets>${titles}</workbook>`,
    'xl/_rels/workbook.xml.rels': relations(relation(1, 'worksheet', 'worksheets/sheet1.xml') + relation(2, 'styles', 'styles.xml')),
    'xl/worksheets/sheet1.xml': worksheet,
    'xl/styles.xml': styles.xml(),
  });
}
