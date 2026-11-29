'use strict';
const http = require('node:http');
const { configuration, createApp, appsScriptBackend } = require('../gateway/patient-api.cjs');

const HOST = '127.0.0.1';
const PORT = 48321;

function localConfiguration(env) {
  if (env.LOCAL_PATIENT_ENABLED !== 'true')
    throw new Error('Set LOCAL_PATIENT_ENABLED=true only for the approved test environment.');
  if (env.PATIENT_BACKEND !== 'APPS_SCRIPT')
    throw new Error('The local bridge requires PATIENT_BACKEND=APPS_SCRIPT.');
  if (env.LOCAL_HAH_ENABLED && !['true', 'false'].includes(env.LOCAL_HAH_ENABLED))
    throw new Error('LOCAL_HAH_ENABLED must be true or false.');
  const config = configuration(env);
  config.hahEnabled = env.LOCAL_HAH_ENABLED === 'true';
  return config;
}

function localServer(config, backend = appsScriptBackend(config)) {
  const app = createApp(config, backend);
  return http.createServer((req, res) => {
    if (req.headers.host !== HOST + ':' + PORT) {
      res.writeHead(400, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, error: 'INVALID_HOST' }));
    }
    return app(req, res);
  });
}

if (require.main === module) {
  try {
    const config = localConfiguration(process.env);
    const server = localServer(config);
    server.on('error', () => {
      console.error('Local bridge failed to start; check whether its port is already in use.');
      process.exitCode = 1;
    });
    server.listen(PORT, HOST, () => console.log('Local patient bridge listening on 127.0.0.1:48321.'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { HOST, PORT, localConfiguration, localServer };
