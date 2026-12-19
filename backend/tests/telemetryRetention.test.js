const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pruneTelemetry, scheduleTelemetryRetention } = require('../services/telemetryRetention');
test('retention queries use PostgreSQL intervals and aggregates',async()=>{const sql=[];await pruneTelemetry({run:async q=>{sql.push(q);return {changes:0}}});assert.match(sql[1],/CURRENT_TIMESTAMP - INTERVAL '30 days'/);assert.match(sql[3],/CURRENT_TIMESTAMP - INTERVAL '90 days'/);assert.match(sql[0],/TO_CHAR\(created_at, 'YYYY-MM-DD'\)/)});
test('retention scheduler stops when the database closes',async()=>{let writes=0;const db={run:async()=>{writes++;return {changes:0}},close:async()=>'closed'};scheduleTelemetryRetention(db,{intervalMs:5,logError(){}});await new Promise(r=>setTimeout(r,15));assert.ok(writes>0);const before=writes;assert.equal(await db.close(),'closed');await new Promise(r=>setTimeout(r,15));assert.equal(writes,before)});

