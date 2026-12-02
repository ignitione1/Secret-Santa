#!/bin/bash
set -euo pipefail

if [[ $EUID -ne 0 || $# -lt 1 || $# -gt 2 ]]; then
  echo 'Запустите от root: bash deploy/setup-actions-vps.sh /путь/к/открытому-ключу.pub [IPv4-адрес или имя хоста]' >&2
  exit 2
fi

source_dir=$(cd -- "$(dirname -- "$0")" && pwd)
host=${2-santa.workhub.su}
if [[ ! $host =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]; then
  echo 'Укажите IPv4-адрес или имя хоста без схемы и порта.' >&2
  exit 2
fi
app_root=/opt/secret-santa
releases=$app_root/releases
site=/etc/nginx/sites-available/secret-santa
enabled_site=/etc/nginx/sites-enabled/zz-secret-santa
previous_link=/etc/nginx/sites-enabled/secret-santa
ssh_home=/var/lib/santa-deploy
config=/etc/secret-santa.env

key_file=$1
ssh-keygen -l -f "$key_file" >/dev/null
read -r key_type key_data _ < "$key_file"
[[ $key_type == ssh-ed25519 && $key_data =~ ^[A-Za-z0-9+/=]+$ ]]
test -x /opt/node24/bin/node
test -r "/etc/letsencrypt/live/$host/fullchain.pem"
test -r "/etc/letsencrypt/live/$host/privkey.pem"
test -r /etc/ssh/ssh_host_ed25519_key.pub
for link in "$enabled_site" "$previous_link"; do
  if [[ -e $link || -L $link ]] && [[ ! -L $link || $(readlink -f "$link") != "$site" ]]; then
    printf 'Проверьте ссылку %s.\n' "$link" >&2
    exit 1
  fi
done
if [[ -e $config ]] && ! grep -Fxq "APP_ORIGIN=https://$host" "$config"; then
  echo 'Проверьте APP_ORIGIN в /etc/secret-santa.env.' >&2
  exit 1
fi

if systemctl is-active --quiet secret-santa.service && [[ ! -L $releases/current ]]; then
  echo 'Служба уже запущена из каталога ручной установки. Сначала перенесите её на новую схему релизов по инструкции.' >&2
  exit 1
fi

id -u secret-santa >/dev/null 2>&1 ||
  useradd --system --user-group --home-dir /var/lib/secret-santa --no-create-home --shell /usr/sbin/nologin secret-santa
id -u santa-deploy >/dev/null 2>&1 ||
  useradd --system --user-group --home-dir "$ssh_home" --no-create-home --shell /bin/bash santa-deploy

install -d -o root -g root -m 0755 "$app_root" "$ssh_home" "$ssh_home/.ssh"
install -d -o santa-deploy -g santa-deploy -m 0755 "$releases"
install -d -o santa-deploy -g santa-deploy -m 0700 /var/cache/secret-santa-npm
install -d -o secret-santa -g secret-santa -m 0700 /var/lib/secret-santa
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
sed "s|^origin=.*|origin=https://$host|" "$source_dir/deploy-release.sh" > "$tmp/deploy-release"
install -m 0755 "$tmp/deploy-release" /usr/local/sbin/secret-santa-deploy
cat > "$tmp/sudoers" <<'SUDOERS'
santa-deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart secret-santa.service, /usr/bin/systemctl stop secret-santa.service, /usr/bin/systemctl start secret-santa-backup.service
SUDOERS
visudo -cf "$tmp/sudoers"
install -m 0440 "$tmp/sudoers" /etc/sudoers.d/secret-santa-deploy

if [[ ! -e $config ]]; then
  sed "s/santa\.example\.org/$host/g" "$source_dir/../.env.example" > "$tmp/env"
  install -m 0600 "$tmp/env" "$config"
fi

sed \
  -e 's|^WorkingDirectory=/opt/secret-santa$|WorkingDirectory=/opt/secret-santa/releases/current|' \
  -e 's|^ExecStart=/usr/bin/node |ExecStart=/opt/node24/bin/node |' \
  "$source_dir/secret-santa.service" > "$tmp/service"
install -m 0644 "$tmp/service" /etc/systemd/system/secret-santa.service
install -m 0644 "$source_dir/secret-santa-backup.service" /etc/systemd/system/secret-santa-backup.service
systemctl daemon-reload
systemctl enable secret-santa.service

sed \
  -e "s/santa\.example\.org/$host/g" \
  -e 's|root /var/www/secret-santa;|root /opt/secret-santa/releases/current/dist;|' \
  "$source_dir/nginx.conf" > "$tmp/nginx"
# Браузеры могут не отправлять SNI при обращении по IP.
if [[ $host =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  sed -i 's|listen 443 ssl;|listen 443 ssl default_server;|' "$tmp/nginx"
fi
if [[ -f $site ]]; then cp -- "$site" "$tmp/previous-nginx"; fi
install -m 0644 "$tmp/nginx" "$site"
added_link=false
removed_link=false
if [[ ! -L $enabled_site ]]; then
  ln -s -- "$site" "$enabled_site"
  added_link=true
fi
if [[ -L $previous_link ]]; then
  rm -- "$previous_link"
  removed_link=true
fi
if ! nginx -t; then
  if [[ -f $tmp/previous-nginx ]]; then
    install -m 0644 "$tmp/previous-nginx" "$site"
  else
    rm -- "$site"
  fi
  if $added_link; then rm -- "$enabled_site"; fi
  if $removed_link; then ln -s -- "$site" "$previous_link"; fi
  exit 1
fi
systemctl reload nginx

install -d -m 0755 /etc/letsencrypt/renewal-hooks/deploy
cat > "$tmp/reload-nginx" <<HOOK
#!/bin/sh
if [ "\${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/$host ]; then
    /usr/sbin/nginx -t && /usr/bin/systemctl reload nginx
fi
HOOK
install -m 0755 "$tmp/reload-nginx" /etc/letsencrypt/renewal-hooks/deploy/reload-secret-santa-nginx

printf 'restrict,command="/usr/local/sbin/secret-santa-deploy" %s %s\n' "$key_type" "$key_data" > "$tmp/authorized_keys"
install -m 0644 "$tmp/authorized_keys" "$ssh_home/.ssh/authorized_keys"

printf 'Строка для GitHub Secret SANTA_DEPLOY_KNOWN_HOSTS\n'
awk -v host="$host" '{print host, $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
