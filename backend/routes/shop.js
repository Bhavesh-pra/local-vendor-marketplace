const {authenticateHeader}=require('../middleware/authenticate');
const {requireAdmin}=require('../middleware/requireAdmin');
const {packs,validateEdits,dashboard,record,check}=require('../services/shop');
const columns=['ID','Product','Pack','Price','Cost','Barcode','Reorder','Version'];
async function workbook(db,query){
 const Excel=require('exceljs'),book=new Excel.Workbook();
 function sheet(name,head,rows){
   const page=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
   page.addRow(head);page.addRows(rows);page.columns.forEach((col,i)=>{col.width=i===1?32:20});
   page.getRow(1).eachCell(cell=>{cell.font={color:{argb:'FFFFFFFF'},bold:true};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF173F35'}}});
   return page;
 }
 if(query.template){
  const rows=await packs(db);
  sheet('Packs',columns,rows.map(p=>[p.id,p.name,p.size,p.price,p.cost,p.barcode,p.level,p.version])).getColumn(6).numFmt='@';
 }else{
   const d=await dashboard(db,query.days);
   sheet('Overview',['Metric','INR · '+query.days+' days to '+d.date],Object.entries(d.stats));
   sheet('Products',['ID','Name','Pack','Stock','Available','Cost','Price','Units sold','Sales','Gross profit','Margin %','Days left','Restock'],d.packs.map(p=>[p.id,p.name,p.size,p.stock,p.available,p.cost,p.price,p.sold,p.sales,p.profit,p.margin,p.days,p.restock]));
   sheet('Expiry',['Batch','Pack','Expires','Quantity'],d.lots.map(x=>[x.batch,x.name,x.expiry,x.qty]));
   sheet('Suppliers',['ID','Supplier','Balance'],d.suppliers.map(x=>[x.id,x.name,Number(x.due)]));
   sheet('Purchases',['Date','Supplier','Invoice','Pack','Batch','Unit cost','Qty'],d.purchases.flatMap(x=>x.lines.map(l=>[x.date,x.name,x.invoice,l.name+' '+l.size,l.batch,l.cost,l.qty])));
   sheet('Expenses',['Date','Description','Amount'],d.expenses.map(x=>[x.date,x.note,Number(x.amount)]));
   sheet('Counter bills',['Date','Bill','Payment','Amount'],d.bills.map(x=>[x.date,x.number,x.method,Number(x.amount)]));
 }
 return {file:Buffer.from(await book.xlsx.writeBuffer()).toString('base64')}
}
async function preview(db,file){
 check(typeof file==='string'&&file.length<670000,'Use an Excel template under 500 KB.');
 const Excel=require('exceljs'),book=new Excel.Workbook(),bytes=Buffer.from(file,'base64');
 const e=bytes.lastIndexOf(Buffer.from([80,75,5,6]));
 check(e>0&&e+22<=bytes.length,'Choose an .xlsx file.');
 let i=bytes.readUInt32LE(e+16),total=0;
 const count=bytes.readUInt16LE(e+10);
 check(count<=120);
 for(let n=0;n<count;n++){
  check(i+46<=e&&bytes.readUInt32LE(i)===0x02014b50);
  total+=bytes.readUInt32LE(i+24);check(total<=6000000,'Workbook too large.');
  i+=46+bytes.readUInt16LE(i+28)+bytes.readUInt16LE(i+30)+bytes.readUInt16LE(i+32);
 }
 try{await book.xlsx.load(bytes)}catch{check(false,'Invalid Excel file.')}
 const page=book.getWorksheet('Packs');
 check(page&&page.rowCount<=501&&page.columnCount===8&&columns.every((c,j)=>page.getCell(1,j+1).value===c),'Use the downloaded Packs sheet.');
 const all=await packs(db),rows=[];
 page.eachRow((r,n)=>{
  if(n===1)return;
  const cells=columns.map((_,i)=>r.getCell(i+1).value);
  check(cells.every(v=>v==null||typeof v==='string'||typeof v==='number'),'Only plain values allowed.');
  const [id,name,size,price,cost,barcode,level,version]=cells;
  const p=all.find(p=>p.id===id);
  check(p&&p.size===(size||''),'Do not edit ID or pack size.');
  rows.push({id,name,price,cost,barcode:String(barcode??''),level,version});
 });
 return {items:validateEdits(rows,all).filter(x=>{const p=all.find(y=>y.id===x.id);return ['name','price','cost','barcode','level'].some(k=>p[k]!==x[k])})}
}
function register(app,db){
 const guard=[authenticateHeader,requireAdmin];
 const handle=fn=>async(req,res)=>{
   res.set('Cache-Control','private, no-store');
   try{res.json(await db.withContext(()=>fn(req)))}catch(e){
    const duplicate=e.code==='23505', conflict=['40P01','40001','P0001'].includes(e.code);
    if(!e.shop)console.error('Owner operations',e.code);
    res.status(e.shop?400:duplicate||conflict?409:500).json({message:e.shop?e.message:duplicate?'Duplicate invoice, barcode or payment reference.':conflict?'Review batch stock and refresh before retrying.':'Could not confirm. Refresh before retrying.'});
   }
 };
 app.get('/admin/shop',...guard,handle(req=>dashboard(db,req.query.days)));
 app.get('/admin/shop/sheet',...guard,handle(req=>workbook(db,req.query)));
 app.post('/admin/shop/sheet',...guard,handle(req=>preview(db,req.body?.file)));
 app.post('/admin/shop',...guard,handle(async req=>{
   await db.exec('BEGIN');
   try{const result=await record(db,req.userId,req.body||{});await db.exec('COMMIT');return result}
   catch(e){await db.exec('ROLLBACK').catch(()=>{});throw e}
 }));
}
module.exports={register,workbook,preview};

