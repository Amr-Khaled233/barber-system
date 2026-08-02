import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/prisma.js';

async function main() {
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(`\n  Barber System API`);
    console.log(`  ---------------------------------------`);
    console.log(`  env    : ${env.nodeEnv}`);
    console.log(`  listen : http://localhost:${env.port}`);
    console.log(`  health : http://localhost:${env.port}/api/health\n`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[${signal}] shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    // Don't hang forever on stuck connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start API:', err);
  process.exit(1);
});
