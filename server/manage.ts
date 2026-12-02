import { stdin } from 'node:process';
import { createOrganizer } from './auth.ts';
import { readConfig } from './config.ts';
import { backupDatabase, openDatabase } from './db.ts';
import { input, loginInput, nameInput, passwordInput, passwordMaxLength, passwordMinLength } from './validation.ts';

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
    const invalidLength = 'Пароль должен содержать от ' + passwordMinLength + ' до ' + passwordMaxLength + ' символов.';
    for await (const chunk of stdin) {
      password += chunk;
      if (password.length > passwordMaxLength + 2) throw Error(invalidLength);
    }
    const parsedPassword = passwordInput.safeParse(password.replace(/\r?\n$/, ''));
    if (!parsedPassword.success) throw Error(invalidLength);
    credentials = { login: accountLogin, name: accountName, password: parsedPassword.data };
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
