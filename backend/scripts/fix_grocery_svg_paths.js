require('dotenv').config({quiet:true});
const {Pool}=require('pg');
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:require('../securityConfig').postgresTlsOptions()});
(async()=>{for(const id of [10004,10006])await pool.query('UPDATE products SET image_url=$1 WHERE product_id=$2',[`/uploads/products/grocery-demo/${id}.svg`,id]);})().then(()=>console.log('Updated 2 illustrated assets')).finally(()=>pool.end());
