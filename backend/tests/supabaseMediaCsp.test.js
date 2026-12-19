const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
process.env.SUPABASE_URL = 'https://project-media.supabase.co';
const { securityHeaders } = require('../middleware/security');

test('CSP allows images and video only from the configured Supabase Storage origin',async()=>{
 const app=express();app.use(securityHeaders);app.get('/',(req,res)=>res.send('ok'));
 const response=await request(app).get('/');const csp=response.headers['content-security-policy'];
 assert.match(csp,/img-src[^;]*https:\/\/project-media\.supabase\.co/);
 assert.match(csp,/media-src[^;]*https:\/\/project-media\.supabase\.co/);
 assert.doesNotMatch(csp,/evil\.example/);
});
