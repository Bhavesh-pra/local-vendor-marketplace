const {authenticateHeader}=require('../middleware/authenticate');
const {requireAdmin}=require('../middleware/requireAdmin');
const {transaction}=require('./club');
const {snapshot,action,closing}=require('../services/care');
const {indiaDateOffset}=require('../services/indiaDate');
async function report(db,day){
 const data=await closing(db,day||indiaDateOffset());
 const book=new(require('exceljs').Workbook)();
 const totals=book.addWorksheet('Closing');
 totals.addRow(['Date',data.day]);totals.addRows(Object.entries(data.summary));
 const drivers=book.addWorksheet('Cash by partner');
 drivers.addRow(['Partner','COD','UPI','Received','Difference','Note','Orders']);
 for(const x of data.settlements)drivers.addRow([x.name,x.cash,x.upi,x.received,x.cash-x.received,x.note,x.orders]);
 for(const sheet of book.worksheets){sheet.columns.forEach(c=>c.width=25);sheet.getRow(1).font={bold:true}}
 return {file:Buffer.from(await book.xlsx.writeBuffer()).toString('base64')};
}
function register(app,db){
 const handle=fn=>async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  try{
   const result=await transaction(db,()=>fn(req));
   res.status(result.error?400:200).json(result)
  }catch(e){
   if(e.code==='INVALID_DELIVERY_AREA')return res.status(400).json({error:e.message});
   if(!e.care)console.error('Care',e.code);
   res.status(e.care?400:['23505','40001','40P01','P0001'].includes(e.code)?409:500).json({error:e.care?e.message:'Refresh and retry|पुन्हा प्रयत्न करा|फिर कोशिश करें'})
  }
 };
 app.get('/care',authenticateHeader,handle(req=>snapshot(db,req.userId,req.role==='admin',req.query.day)));
 app.post('/care',authenticateHeader,handle(req=>action(db,req.userId,req.role==='admin',req.body||{})));
 app.get('/care/report',authenticateHeader,requireAdmin,handle(req=>report(db,req.query.day)));
}
module.exports={register,report};
