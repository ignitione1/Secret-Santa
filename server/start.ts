import { makeApp } from './app.ts';
import { readConfig } from './config.ts';

try {
  process.umask(0o077);
  const config = readConfig();
  const app = await makeApp(config);
  try {
    await app.listen({ host: '127.0.0.1', port: config.port });
    console.log(`API слушает 127.0.0.1:${config.port}`);
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
    }
  } catch (error) {
    await app.close();
    throw error;
  }
} catch (error) {
  const code = error instanceof Error && 'code' in error ? String(error.code) : 'CONFIG_OR_DATABASE';
  console.error(`Не удалось запустить API (${code}). Проверьте конфигурацию, права каталога и доступность порта.`);
  process.exitCode = 1;
}
