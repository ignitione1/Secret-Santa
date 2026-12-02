#!/bin/bash
set -euo pipefail
umask 022
export PATH=/opt/node24/bin:/usr/sbin:/usr/bin:/sbin:/bin
export npm_config_cache=/var/cache/secret-santa-npm

if [[ ! ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  echo 'Ожидается команда deploy с полным хешем коммита.' >&2
  exit 2
fi

sha=${BASH_REMATCH[1]}
releases=/opt/secret-santa/releases
current=$releases/current
origin=https://santa.workhub.su
service=secret-santa.service

exec 9>"$releases/.deploy.lock"
flock -n 9 || { echo 'Развёртывание уже выполняется.' >&2; exit 1; }

stage=$(mktemp -d "$releases/.incoming.XXXXXXXX")
next_link=$stage/current
trap 'rm -rf -- "$stage"' EXIT
mkdir -- "$stage/release"
tar -xzf - -C "$stage/release" --no-same-owner --no-same-permissions

for file in dist/index.html server/start.ts server/manage.ts package.json package-lock.json; do
  test -s "$stage/release/$file"
done

if [[ -n $(find "$stage/release" ! -type d ! -type f -print -quit) ]]; then
  echo 'Архив содержит ссылки или специальные файлы.' >&2
  exit 1
fi

(
  cd "$stage/release"
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund --fetch-retries=1 --fetch-timeout=30000
)

previous=''
if [[ -L $current ]]; then
  previous=$(readlink "$current")
  sudo -n /usr/bin/systemctl start secret-santa-backup.service
fi

release=$releases/$sha-${stage##*.}
mv -T -- "$stage/release" "$release"

activate() {
  ln -s -- "$1" "$next_link"
  mv -Tf -- "$next_link" "$current"
}

verify() {
  /usr/bin/systemctl is-active --quiet "$service" &&
    curl -fsS --max-time 5 http://127.0.0.1:3000/api/health | grep -Fxq '{"status":"ok"}' &&
    curl -fsS --max-time 10 "$origin/api/health" | grep -Fxq '{"status":"ok"}' &&
    curl -fsS --max-time 10 "$origin/" | cmp -s - "$current/dist/index.html"
}

restart_and_verify() {
  sudo -n /usr/bin/systemctl restart "$service" || return 1
  for attempt in {1..15}; do
    if verify; then return 0; fi
    sleep 2
  done
  return 1
}

activate "$release"
if restart_and_verify; then
  printf 'Развёрнут коммит %s на %s\n' "$sha" "$origin"
  exit 0
fi

echo 'Новая версия не прошла проверку доступности.' >&2
if [[ -n $previous ]]; then
  activate "$previous"
  if restart_and_verify; then
    echo 'Предыдущая версия снова доступна.' >&2
  else
    echo 'Предыдущая версия требует проверки на VPS.' >&2
  fi
else
  rm -- "$current"
  sudo -n /usr/bin/systemctl stop "$service"
fi
exit 1
