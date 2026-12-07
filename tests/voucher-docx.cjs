const fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict');function load(p,imports={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText)(n=>imports[n]||require(n),m,m.exports);return m.exports;}
const details=load('lib/inventario/voucher-details.ts',{'./catalogs':load('lib/inventario/catalogs.ts')});
const {renderVoucher}=load('lib/inventario/voucher-docx.ts',{'./voucher-details':details,'./catalogs':load('lib/inventario/catalogs.ts'),'./storage':load('lib/inventario/storage.ts')});const template=fs.readFileSync('public/templates/vale-material.docx');const v={id:'voucher123456789',site:'B2',kind:'salida',createdAt:'2026-10-10T20:00:00Z',project:'004.Solvein',origin:'aprobado',destination:'externo:produccion',requestedBy:'Inspector',receivedBy:'Producción',actor:'Jahaziel Garza',notes:'Prueba de generación',lines:[{code:'004.308',name:'Connector',unit:'pz',quantity:100,lot:'LOT-01',expiry:'2028-01-01',comments:'Material aprobado'},{code:'004.305',name:'Main Shaft',unit:'pz',quantity:75,lot:'LOT-02',expiry:'',comments:''}]};const result=renderVoucher(template,v);const Zip=require('pizzip');const xml=new Zip(result).file('word/document.xml').asText();assert.equal((xml.match(/<w:checked w:val="1"/g)||[]).length,3);assert(!xml.includes('{articulo}'));assert(xml.indexOf('004.308')<xml.indexOf('004.305'));
for(const kind of ['entrada','traslado']){const x=new Zip(renderVoucher(template,{...v,kind,origin:'externo:recepcion',destination:'pendiente'})).file('word/document.xml').asText();assert.equal((x.match(/<w:checked w:val="1"/g)||[]).length,3);}
console.log('Voucher generation: native checkbox states, row repetition and order passed.');

const unknown=new Zip(renderVoucher(template,{...v,origin:'ssc'})).file('word/document.xml').asText();
assert(unknown.includes('SSC (ubicación anterior)'));
assert.equal((unknown.match(/<w:checked w:val="1"/g)||[]).length,3);
const many={...v,lines:Array.from({length:30},(_,i)=>({...v.lines[0],code:`004.${String(300+i).padStart(3,'0')}`,name:`Artículo ${i+1}`}))};
const multi=renderVoucher(template,many),archive=new Zip(multi);
assert(archive.file('word/document.xml').asText().includes('<w:tblHeader/>'));
assert(/numpages/i.test(archive.file('word/header1.xml').asText()));
if(process.env.VOUCHER_QA_OUTPUT)fs.writeFileSync(process.env.VOUCHER_QA_OUTPUT,multi);

for(const properties of xml.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/g)){
 assert.equal((properties.match(/<w:tblInd\b/g)||[]).length,1);
 assert(properties.indexOf('<w:tblStyle')<properties.indexOf('<w:tblW'));
 assert(properties.indexOf('<w:tblW')<properties.indexOf('<w:jc'));
 assert(properties.indexOf('<w:jc')<properties.indexOf('<w:tblInd'));
 assert(properties.indexOf('<w:tblInd')<properties.indexOf('<w:tblLook'));
}

const separated=new Zip(renderVoucher(template,{...v,origin:'externo:otro',destination:'externo:otro',originOther:'Mesa de recepción',destinationOther:'Área de prueba',requestedBy:'',receivedBy:'',notes:'Nota exclusiva de artículos'})).file('word/document.xml').asText();
const general=separated.slice(0,separated.indexOf('</w:tbl>'));
assert(general.includes('Mesa de recepción'));
assert(general.includes('Área de prueba'));
assert(!general.includes('Nota exclusiva de artículos'));
assert(separated.includes('Nota exclusiva de artículos'));
console.log('Other locations and article comments are rendered separately.');

assert(xml.includes("10/Oct/26"));

assert.equal(details.voucherComments('Bolsa (800pz)', ' Bolsa (800pz) '),'Bolsa (800pz)');
assert.equal(details.voucherComments('Lote', 'Movimiento'),'Lote\nMovimiento');
const entry={...v,kind:'entrada',origin:'externo:recepcion',destination:'pendiente',notes:'Bolsa (800pz)',lines:[{...v.lines[0],comments:'Bolsa (800pz)'}]};
for(const supplier of ['', 'Proveedor de prueba']) {
 const output=new Zip(renderVoucher(template,{...entry,originOther:supplier})).file('word/document.xml').asText();
 assert.equal((output.match(/Bolsa \(800pz\)/g)||[]).length,1);
 assert(output.includes(supplier ? 'Proveedor de prueba' : 'Recepción / proveedor'));
 if(supplier) assert(!output.includes('Recepción / proveedor'));
 assert.equal((output.match(/<w:checked w:val="1"/g)||[]).length,3);
}
console.log('Duplicate lot comments appear once; receipt supplier and blank fallback retain checkbox selection.');

const {validateVoucherTitle}=load('lib/inventario/voucher-title.ts');
assert.equal(validateVoucherTitle('  VM-2026-001  '),'VM-2026-001');assert.equal(validateVoucherTitle(''),'');assert.throws(()=>validateVoucherTitle('x'.repeat(121)));assert.throws(()=>validateVoucherTitle('dos\nlineas'));assert.throws(()=>validateVoucherTitle(null));
console.log('Voucher titles: trimmed ID, blank reset and invalid titles verified.');


// Issue ID belongs only to a confirmed voucher, including in the Word header.
const issueTitle='VL.B2.5026-A';
for(const status of ['confirmed','pending','excluded',undefined]){
 const output=new Zip(renderVoucher(template,{...v,numberingStatus:status,title:issueTitle,suggestedTitle:'VL.B2.5026-B'}));
 const header=output.file('word/header1.xml').asText();
 const text=[...header.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m=>m[1]).join('');
 assert(!text.includes('{issue_id}'));
 assert(!text.includes('VL.B2.5026-B'));
 assert.equal(text.includes(issueTitle),status==='confirmed');
 const issueCell=header.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g).find(cell=>cell.includes(issueTitle));
 if(status==='confirmed')assert(issueCell);
 else assert(/Issue ID\s*Page/.test(text),'Unconfirmed Issue ID must be empty, without N/A or another fallback');
}
const noTitle=new Zip(renderVoucher(template,{...v,numberingStatus:'confirmed',title:''})).file('word/header1.xml').asText();
assert(!noTitle.includes('{issue_id}'));
console.log('Official Word header Issue ID: confirmed only; pending, excluded and missing title remain blank.');
