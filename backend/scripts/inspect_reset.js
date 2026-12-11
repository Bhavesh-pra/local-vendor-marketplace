require('dotenv').config({quiet:true});
const {Pool}=require('pg');
const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:require('../securityConfig').postgresTlsOptions()});
(async()=>{
 console.log('roles',(await p.query('SELECT role,count(*) FROM users GROUP BY role')).rows);
 console.log('tables',(await p.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")).rows.map(x=>x.table_name));
 console.log('foreign keys',(await p.query("SELECT conrelid::regclass::text AS child,confrelid::regclass::text AS parent,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace")).rows);
 console.log('suppliers',(await p.query("SELECT column_name,is_nullable,column_default FROM information_schema.columns WHERE table_name='suppliers'")).rows);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());
