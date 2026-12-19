const express = require('express');
const { authenticateHeader } = require('../middleware/authenticate');

const FIELDS = ['phone','address_line_1','address_line_2','city','state','postal_code'];
function createProfileRoutes(database) {
  const router = express.Router();
  router.get('/me/profile', authenticateHeader, async (req,res)=>{
    try {
      const row=await database.get('SELECT username,email,role,phone,address_line_1,address_line_2,city,state,postal_code FROM users WHERE user_id=?',[req.userId]);
      return row ? res.json(row) : res.sendStatus(404);
    } catch { return res.status(503).json({message:'Profile unavailable.'}); }
  });
  router.put('/me/profile', authenticateHeader, async (req,res)=>{
    const values=[];
    for(const key of FIELDS){
      const value=req.body?.[key];
      if(value!==null && typeof value!=='string') return res.status(400).json({message:'Check profile fields.'});
      const clean=value?.trim()||null;
      if(clean && clean.length>(key==='postal_code'?12:160)) return res.status(400).json({message:'Profile field is too long.'});
      values.push(clean);
    }
    if(values[0] && !/^\+?[0-9]{10,15}$/.test(values[0])) return res.status(400).json({message:'Enter a valid phone number.'});
    if(values[5] && !/^[A-Za-z0-9 -]{3,12}$/.test(values[5])) return res.status(400).json({message:'Enter a valid postal code.'});
    try {
      await database.run(`UPDATE users SET ${FIELDS.map(key=>key+'=?').join(',')},updated_at=CURRENT_TIMESTAMP WHERE user_id=?`,[...values,req.userId]);
      return res.json(await database.get('SELECT username,email,role,phone,address_line_1,address_line_2,city,state,postal_code FROM users WHERE user_id=?',[req.userId]));
    } catch { return res.status(503).json({message:'Could not save profile.'}); }
  });
  return router;
}
module.exports = { createProfileRoutes };
