import { isAbsolute, join, resolve } from 'node:path';

export type Config = {
  origin: string;
  secure: boolean;
  dataDir: string;
  backupDir: string;
  port: number;
};

export function readConfig(): Config {
  const secure = process.env.NODE_ENV === 'production';
  const origin = process.env.APP_ORIGIN || (secure ? '' : 'http://localhost:5173');
  if (!origin || new URL(origin).origin !== origin || !/^https?:\/\//.test(origin) || (secure && !origin.startsWith('https://'))) {
    throw Error('Укажите APP_ORIGIN без завершающего слеша. В production требуется HTTPS.');
  }
  const dir = process.env.DATA_DIR || (secure ? '' : '.data');
  if (!dir || (secure && !isAbsolute(dir))) throw Error('В production укажите абсолютный DATA_DIR.');
  const dataDir = resolve(dir);
  const backupDir = process.env.BACKUP_DIR ? resolve(process.env.BACKUP_DIR) : join(dataDir, 'backups');
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Некорректный PORT.');
  return { origin, secure, dataDir, backupDir, port };
}
