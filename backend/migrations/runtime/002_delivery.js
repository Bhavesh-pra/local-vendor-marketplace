const { ensureSprint2Schema } = require('../../services/sprint2Schema');
module.exports = { id: '002_delivery', checksumFiles: ['../../services/sprint2Schema.js'], up: ensureSprint2Schema };
