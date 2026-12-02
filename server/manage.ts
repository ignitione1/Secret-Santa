import { stdin } from 'node:process';
import { createOrganizer } from './auth.ts';
import { readConfig } from './config.ts';
import { backupDatabase, openDatabase } from './db.ts';
import { input, loginInput, nameInput, passwordInput } from './validation.ts';

const [command, login, name] = process.argv.slice(2);
try {
  process.umask(0o077);
  if (command !== 'admin' && command !== 'backup') throw Error('Укажите admin <логин> <ФИО> или backup.');
  const config = readConfig();
  let credentials;
  if (command === 'admin') {
    const accountLogin = input(loginInput, login);
    const accountName = input(nameInput, name);
    if (stdin.isTTY) throw Error('Передайте пароль организатора через стандартный ввод. Способ ввода без эха описан в инструкции.');
    stdin.setEncoding('utf8');
    let password = '';
    for await (const chunk of stdin) {
      password += chunk;
      if (password.length > 130) throw Error('Пароль должен содержать от 8 до 128 символов.');
    }
    credentials = { login: accountLogin, name: accountName, password: input(passwordInput, password.replace(/\r?\n$/, '')) };
  }
  const db = openDatabase(config.dataDir);
  try {
    if (credentials) {
      await createOrganizer(db, credentials.name, credentials.login, credentials.password);
      console.log('Организатор создан.');
    } else {
      console.log(await backupDatabase(db, config.backupDir, 'manual'));
    }
  } finally {
    db.sqlite.close();
  }
} catch (error) {
  console.error(error instanceof Error && !('code' in error) ? error.message : 'Операция с базой данных не выполнена.');
  process.exitCode = 1;
}
