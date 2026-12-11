# Production deploy new_dBase

Схема размещения:

```text
Интернет :443 → gateway-01 → prodfront.mcs.local:3012 → new_dBase:3000
                                                        ↓
                                      prodbackend.mcs.local:3005 (auth)
```

TLS завершается на gateway-01. Контейнер слушает только приватный IP prodfront.

## Первый запуск

1. Создайте на prodfront отдельный read-only Deploy Key репозитория и SSH alias
   `github-new-dbase`.
2. Локально выполните:

   ```bash
   cp deploy/.env.deploy.example deploy/.env.deploy
   make deploy-bootstrap
   ```

3. Первый запуск создаст `/home/altair/work/new_dBase/.env.prod` и остановится.
   Проверьте адрес backend и свободный порт, затем повторите `make deploy-bootstrap`.

Для временного развёртывания ветки:

```bash
REV=origin/branch-name make deploy-bootstrap
```

Обычное обновление и диагностика:

```bash
make deploy-frontend
make deploy-status
make deploy-logs
FOLLOW=1 make deploy-logs
```

После запуска добавьте на gateway отдельный server-блок, который проксирует
выбранный домен в `http://prodfront.mcs.local:3012`.

## Каталог приложений

Запись непосредственно в `src/config/catalog.ts` является возможностью dev-сервера
Vite. Production-образ неизменяемый, поэтому маршрут `/__portal/catalog` явно
возвращает `501`. Текущие пользовательские настройки продолжают храниться в
`localStorage`. Для общего каталога между браузерами потребуется отдельный API.
