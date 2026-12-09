import {packageOfficeParts,xmlText} from './office-package';
import {calculateQuotation,type QuoteLine} from './quotation';
export function renderFinancialXlsx(currency:string,lines:readonly QuoteLine[]){
 if(lines.length>1000)throw Error('Too many quote lines');
 const total=calculateQuotation(currency,lines);
 const unit=currency==='GNF'?'GNF':'unités mineures';
 const rows:(string|number)[][]=[['BROUILLON — Validation humaine obligatoire'],['Référence','Devise','Quantité','Prix unitaire HT ('+unit+')','Total HT ('+unit+')'],...lines.map(l=>[l.id,currency,l.quantity,l.unitPriceMinor,l.quantity*l.unitPriceMinor]),['TOTAL HT',currency,'','',total.revenueMinor]];
 // Excel stores only 15 significant decimal digits; reject larger integers rather than silently round.
 const xmlRows=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);if(typeof v==='number'){if(v>999999999999999)throw Error('Excel precision limit');return '<c r="'+ref+'"><v>'+v+'</v></c>'}return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlText(v)+'</t></is></c>'}).join('')+'</row>').join('');
 return packageOfficeParts({
 '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Offre financière" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="38" customWidth="1"/><col min="2" max="3" width="14" customWidth="1"/><col min="4" max="5" width="30" customWidth="1"/></cols><sheetData>'+xmlRows+'</sheetData></worksheet>'
 });
}
