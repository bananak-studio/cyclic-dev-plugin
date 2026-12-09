import { loadConfig } from './config.js';
import { createServer } from './server.js';

async function main() {
  const config = loadConfig();
  const app = await createServer(config);

  try {
    // [local patch] 사내망에 노출되지 않도록 기본은 이 PC(127.0.0.1)에서만 받음. 원본은 '0.0.0.0'.
    await app.listen({ port: config.port, host: process.env['HOST'] ?? '127.0.0.1' });
    app.log.info(`Telemetry bridge listening on port ${config.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
