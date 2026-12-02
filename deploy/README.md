# Развёртывание на Linux VPS

Ниже приведён пример для Debian или Ubuntu. Понадобятся домен с DNS-записью на VPS, Node.js 24+, Nginx, Certbot и утилита `sqlite3`. В примерах замените `santa.example.org` на домен мероприятия. На VPS открыт HTTP(S). Fastify слушает только `127.0.0.1:3000`.

## Код, frontend и каталог данных

Соберите проверенную ревизию от имени пользователя, который обслуживает развёртывание:

```bash
npm ci
npm test
npm run build
```

Создайте системного пользователя, каталог приложения, отдельный каталог SQLite и публичный каталог для статики:

```bash
sudo useradd --system --user-group --home-dir /var/lib/secret-santa --no-create-home --shell /usr/sbin/nologin secret-santa
sudo install -d -o root -g root -m 0755 /opt/secret-santa /var/www/secret-santa /var/lib/letsencrypt
sudo install -d -o secret-santa -g secret-santa -m 0700 /var/lib/secret-santa
```

Из корня проекта опубликуйте файлы:

```bash
sudo cp -R server package.json package-lock.json /opt/secret-santa/
(cd /opt/secret-santa && sudo npm ci --omit=dev)
sudo cp -a dist/assets dist/apple-touch-icon.png dist/favicon.png /var/www/secret-santa/
sudo install -m 0644 dist/index.html /var/www/secret-santa/index.html
sudo install -m 0644 deploy/secret-santa.service /etc/systemd/system/secret-santa.service
sudo install -m 0600 .env.example /etc/secret-santa.env
sudoedit /etc/secret-santa.env
```

Укажите точный `APP_ORIGIN=https://ваш-домен`, без завершающего слеша. Оставьте `NODE_ENV=production` и `DATA_DIR=/var/lib/secret-santa`. Шаблон использует `/usr/bin/node`. Если `command -v node` показывает иной системный путь к Node.js, укажите его в unit и командах ниже. У пользователя службы должен быть доступ на чтение к приложению и зависимостям. Запись разрешена в `/var/lib/secret-santa`. Если задан отдельный `BACKUP_DIR` вне него, создайте закрытый каталог от имени `secret-santa` и добавьте его в unit через `ReadWritePaths=`.

## Первый организатор и systemd

Введите пароль без эха в shell Bash. Замените логин, имя и домен. В каталог исходников пароль не записывается.

```bash
read -rs -p 'Пароль организатора: ' santa_password; printf '\n'
printf '%s' "$santa_password" | sudo -u secret-santa env \
  NODE_ENV=production APP_ORIGIN=https://santa.example.org DATA_DIR=/var/lib/secret-santa \
  /usr/bin/node /opt/secret-santa/server/manage.ts admin coordinator 'Имя Фамилия'
unset santa_password
sudo systemctl daemon-reload
sudo systemctl enable --now secret-santa
curl -fsS http://127.0.0.1:3000/api/health
```

Ожидаемый ответ `{"status":"ok"}`. Системные сообщения доступны через `sudo journalctl -u secret-santa`.

## Nginx и HTTPS

Сначала включите временный HTTP-виртуальный хост для получения сертификата. В `/etc/nginx/sites-available/secret-santa` достаточно этого блока с вашим доменом:

```nginx
server {
    listen 80;
    server_name santa.example.org;
    location ^~ /.well-known/acme-challenge/ { root /var/lib/letsencrypt; }
    location / { return 404; }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/secret-santa /etc/nginx/sites-enabled/secret-santa
sudo nginx -t
sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/lib/letsencrypt -d santa.example.org
```

Замените временный блок на [nginx.conf](nginx.conf), включая все вхождения домена и пути к сертификату. Затем выполните:

```bash
sudo nginx -t
sudo systemctl reload nginx
curl -fsS https://santa.example.org/api/health
sudo certbot renew --dry-run
```

Установите hook обновления сертификата `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx` с командами `#!/bin/sh` и `systemctl reload nginx`, выдайте ему права `0755`. Проверьте расписание Certbot на VPS. API и статика работают с одного origin. В публичном каталоге размещаются файлы из `dist`. Каталог `/var/lib/secret-santa` и конфигурация службы остаются вне корня Nginx.

## Обновление

Создайте резервную копию. Соберите новую ревизию, обновите файлы `/opt/secret-santa` и зависимости, скопируйте новые ассеты и статические файлы. Перезапустите `secret-santa` и проверьте `/api/health` и вход. Миграции применяются при запуске. Каталог `/var/lib/secret-santa` сохраняется при обновлениях.

## Резервное копирование

После успешной жеребьёвки API сразу создаёт резервную копию. Если запись копии завершилась ошибкой, результат жеребьёвки остаётся в базе, а организатор видит сообщение. В этом случае запустите ручную копию. Та же команда подходит для бэкапа перед обновлением:

```bash
sudo -u secret-santa env NODE_ENV=production APP_ORIGIN=https://santa.example.org DATA_DIR=/var/lib/secret-santa \
  /usr/bin/node /opt/secret-santa/server/manage.ts backup
```

Если служба использует `BACKUP_DIR`, передайте то же значение команде. SQLite Online Backup API снимает согласованный снимок работающей базы в WAL-режиме. Копии сохраняются с правами `0600`. Сохраните копию после жеребьёвки и актуальные ручные копии до завершения мероприятия. Для восстановления после отказа VPS храните защищённый экземпляр отдельно от него.

## Восстановление

Понадобится проверенная резервная копия. Процедура отзывает сессии и активные одноразовые коды из снимка, чтобы старые токены не возобновили действие. Сотрудники повторно входят, а организатор перевыпускает нужные коды. Если восстанавливается снимок до смены пароля сотрудника, организатору следует выдать новый код сброса.

Запустите команды из Bash с правами root. Замените имя файла. Оригинальные файлы сохраняются в отдельном закрытом каталоге.

```bash
set -e
data=/var/lib/secret-santa
snapshot="$data/backups/santa-draw-ВЫБРАННАЯ-КОПИЯ.sqlite"
test "$(sqlite3 -readonly "$snapshot" 'PRAGMA integrity_check;')" = ok
test -z "$(sqlite3 -readonly "$snapshot" 'PRAGMA foreign_key_check;')"
systemctl stop secret-santa
umask 077
staged="$(mktemp "$data/restore.XXXXXXXX")"
cp -- "$snapshot" "$staged"
sqlite3 -bail "$staged" <<'SQL'
BEGIN IMMEDIATE;
DELETE FROM sessions;
UPDATE invitations SET revoked_at = unixepoch('now') * 1000
 WHERE used_at IS NULL AND revoked_at IS NULL;
COMMIT;
SQL
test "$(sqlite3 -readonly "$staged" 'PRAGMA integrity_check;')" = ok
test -z "$(sqlite3 -readonly "$staged" 'PRAGMA foreign_key_check;')"
previous="$(mktemp -d "$data/before-restore.XXXXXXXX")"
for file in santa.sqlite santa.sqlite-wal santa.sqlite-shm; do
  if [ -e "$data/$file" ]; then mv -- "$data/$file" "$previous/$file"; fi
done
install -o secret-santa -g secret-santa -m 0600 "$staged" "$data/santa.sqlite"
rm -- "$staged"
systemctl start secret-santa
curl -fsS http://127.0.0.1:3000/api/health
```

Проверьте сводку и один личный кабинет. Если всё верно, сделайте новую резервную копию текущей базы.
