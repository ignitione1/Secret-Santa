# Развёртывание на Linux VPS

## Установка и обновление по кнопке

На VPS нужны Nginx, сертификат HTTPS и Node.js 24 в `/opt/node24`. Задача [Deploy Secret Santa](../.github/workflows/deploy.yml) запускается вручную из ветки `main`. GitHub выполняет тесты, собирает frontend и отправляет архив сборки выделенному SSH-пользователю. На VPS служба `secret-santa.service` обслуживает API, а отдельный сайт Nginx отдаёт статику из того же релиза.

### HTTPS на новом VPS с публичным IPv4

Откройте TCP-порты 80 и 443 для сайта и оставьте доступ по SSH. Установите Certbot 5.4 или новее. Let's Encrypt выпускает [сертификаты для IP-адресов](https://letsencrypt.org/2026/03/11/shorter-certs-certbot) примерно на шесть дней, поэтому проверьте автоматическое продление. На новом VPS с Nginx задайте его публичный IPv4 вместо адреса из примера и выполните от root:

```bash
set -e
santa_host=203.0.113.10
install -d -m 0755 /var/lib/letsencrypt
cat > /etc/nginx/sites-available/secret-santa <<NGINX
server {
    listen 80;
    server_name $santa_host;
    location ^~ /.well-known/acme-challenge/ { root /var/lib/letsencrypt; }
    location / { return 404; }
}
NGINX
ln -s /etc/nginx/sites-available/secret-santa /etc/nginx/sites-enabled/secret-santa
nginx -t
systemctl reload nginx
certbot certonly --preferred-profile shortlived --webroot -w /var/lib/letsencrypt \
  --ip-address "$santa_host" --cert-name "$santa_host"
```

### Настройка доступа один раз

Используйте существующий ключ GitHub Actions или создайте отдельный на своём компьютере. Для нового ключа оставьте парольную фразу пустой. В PowerShell:

```powershell
$key = Join-Path $env:USERPROFILE '.ssh/secret-santa-actions'
New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
if (-not (Test-Path -LiteralPath "$key.pub")) {
  ssh-keygen -t ed25519 -f $key -C secret-santa-actions
}
Get-Content "$key.pub"
```

Сохраните строку **открытого** ключа из файла `secret-santa-actions.pub` на VPS в `/root/secret-santa-actions.pub`. Поместите копию исходников в `/opt/secret-santa-src`. Затем выполните от root, указав публичный IPv4 или имя сайта:

```bash
cd /opt/secret-santa-src
git pull --ff-only origin main
: "${santa_host:?Укажите публичный IPv4 или имя сайта в santa_host}"
bash deploy/setup-actions-vps.sh /root/secret-santa-actions.pub "$santa_host"
```

Скрипт настраивает сайт и службы «Тайного Санты». При установке по IP этот сайт становится HTTPS-сайтом по умолчанию в Nginx, поэтому используйте для него новый VPS. SSH-ключ может вызвать только скрипт развёртывания от пользователя `santa-deploy`. Скрипт напечатает строку открытого ключа **сервера**. В GitHub откройте **Settings → Secrets and variables → Actions**. На вкладке **Variables** установите `SANTA_DEPLOY_HOST` равным публичному IPv4 или имени сайта. На вкладке **Secrets** задайте:

| Секрет | Значение |
|---|---|
| `SANTA_DEPLOY_KEY` | Всё содержимое приватного файла `secret-santa-actions` с компьютера, включая строки BEGIN и END |
| `SANTA_DEPLOY_KNOWN_HOSTS` | Строка с адресом и ключом сервера, напечатанная на VPS |

После настройки HTTPS на новом VPS проверьте продление командой `certbot renew --cert-name "$santa_host" --dry-run` и проверьте расписание Certbot через `systemctl list-timers --all | grep certbot`.

Если рядом уже работает экземпляр «Санты», установленный вручную, сначала [создайте резервную копию](#резервное-копирование). Для перехода остановите только `secret-santa.service`, запустите скрипт настройки и сразу выполните первый запуск из Actions. Существующая SQLite в `/var/lib/secret-santa` используется повторно.

### Первый запуск и последующие обновления

В GitHub откройте **Actions → Deploy Secret Santa → Run workflow → main → Run workflow**. При обновлении скрипт делает резервную копию через SQLite, переключает релиз, перезапускает службу и проверяет API и статику по HTTPS. Если проверка не проходит, скрипт возвращает предыдущий релиз и помечает запуск ошибкой. Обратное переключение касается файлов приложения. Если будущая миграция несовместима с предыдущим кодом, проверьте журнал и используйте отдельную процедуру восстановления базы.

При первой установке после успешного запуска создайте организатора на VPS, если он ещё не создан. В переменной `santa_host` укажите адрес сайта:

```bash
(
  set -e
  read -rp 'Логин организатора: ' santa_login </dev/tty
  read -rp 'Имя и фамилия: ' santa_name </dev/tty
  read -rsp 'Пароль организатора: ' santa_password </dev/tty
  printf '\n'
  printf '%s' "$santa_password" | runuser -u secret-santa -- env \
    NODE_ENV=production APP_ORIGIN="https://$santa_host" DATA_DIR=/var/lib/secret-santa \
    /opt/node24/bin/node /opt/secret-santa/releases/current/server/manage.ts admin \
    "$santa_login" "$santa_name"
)
```

Проверьте `https://<адрес>/api/health` и вход организатора в браузере. Журнал API смотрите командой `journalctl -u secret-santa -n 40 --no-pager`, журнал автоматической копии — `journalctl -u secret-santa-backup -n 30 --no-pager`. Релизы хранятся в `/opt/secret-santa/releases`, данные и копии — в постоянном каталоге `/var/lib/secret-santa`. Для ручной копии на VPS используйте `systemctl start secret-santa-backup.service`.

## Ручная установка на другом VPS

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

Введите пароль длиной от 6 до 128 символов без эха в shell Bash. Замените логин, имя и домен. В каталог исходников пароль не записывается.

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

Создайте резервную копию. Соберите новую ревизию, обновите файлы `/opt/secret-santa` и зависимости, скопируйте новые ассеты и статические файлы. Перезапустите `secret-santa` и проверьте `/api/health` и вход. Миграции применяются при запуске. Каталог `/var/lib/secret-santa` сохраняется при обновлениях. При выдаче первого короткого кода в нём автоматически создаётся закрытый файл `invitation.key`. При переносе работающей установки сохраните этот ключ вместе с каталогом данных, чтобы выданные короткие коды остались действительными.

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
