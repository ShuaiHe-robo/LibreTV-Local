// This file runs inside the bundled standalone directory.
const { config } = require('./.next/required-server-files.json');
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
require('next');
const { startServer } = require('next/dist/server/lib/start-server');

startServer({
  dir: __dirname,
  isDev: false,
  hostname: '127.0.0.1',
  port: Number(process.env.PORT),
  allowRetry: false,
}).then(() => process.parentPort.postMessage('ready')).catch(error => {
  console.error(error);
  process.exit(1);
});
