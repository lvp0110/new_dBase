# Портал приложений

Локальная оболочка на Vite, React и TypeScript. Вход через общий auth-сервис, как в `ag_co_worker` и `ap_pl_project`. Самостоятельной регистрации нет. После входа видны только те приложения, которые разрешены роли пользователя. Каждое приложение открывается в iframe.

Стартовые роли и адреса лежат в `src/config/catalog.ts`. На production общий каталог читается с `GET /__portal/catalog` и сохраняется на сервере. Администратор может сменить адрес iframe на странице «Адреса». Роль берётся из `role_type` ответа auth. Администратор видит все приложения. Для акустика, кадров и продаж доступ отмечает администратор у каждого пункта. Роли auth вне этого списка (`user`, `manager`, `guest`) смотрят галочку «Остальные пользователи».

## Требования

Node.js `^20.19.0` или `>=22.12.0`.

## Запуск

```bash
npm install
npm run dev
```

Адрес: http://localhost:4721

Vite проксирует `/login` и `/auth` на `http://localhost:3005`. Другой адрес: `AUTH_PROXY_TARGET` или `UPSTREAM_TARGET`.

Production-версия разворачивается контейнером на `prodfront`; внешний TLS и
маршрутизацию выполняет `gateway-01`. Подробная инструкция находится в
[`deploy/README.md`](deploy/README.md).

## Скрипты

- `npm run dev` — режим разработки
- `npm run build` — проверка типов и сборка
- `npm run preview` — просмотр собранной версии
- `npm run lint` — проверка oxlint

## Production-команды

```bash
make deploy-bootstrap  # первый checkout и запуск
make deploy-frontend   # обычное обновление
make deploy-status     # container и публичный health-check
make deploy-logs       # последние production-логи
```
