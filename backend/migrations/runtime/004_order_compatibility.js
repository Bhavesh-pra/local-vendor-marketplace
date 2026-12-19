const { ensureSprint4Schema } = require('../../services/sprint4Schema');
module.exports = { id: '004_order_compatibility', checksumFiles: ['../../services/sprint4Schema.js'], up: ensureSprint4Schema };
