# QR-code-gen-5000

Генератор QR-кодов для тестовых офлайн-размещений. Прямой QR скачивается в SVG сразу. Проекты хранят динамические QR, UTM и счётчики переходов. Для работы с проектами вход не нужен.

## Как пользоваться

- **Быстрый QR**. Вставьте абсолютный адрес HTTP(S) и скачайте SVG. Включите «Динамический QR», если адрес понадобится менять.
- **Проект**. Укажите общую цель, добавьте строки для размещений и скачайте один SVG или ZIP. Архив содержит настоящую таблицу Excel 97–2003 (.xls) с двумя активными ссылками на строку и соответствующие SVG. До 25 строк за сохранение и до 100 QR на проект.
- **Метки**. Размеченные QR получают `utm_source=qr`, `utm_medium=offline` и `utm_campaign` из названия проекта. `utm_content` содержит заполненные поля в виде `location=…|creative=…|placement=…`. Символы `%`, `|` и `=` внутри значений экранируются. Смена цели сохраняет метки и адрес самого QR.
- **Доступ**. Ссылка для коллег даёт просмотр и скачивание. Ссылка автора даёт правки и статистику. Сохраните ссылку автора отдельно от ссылки для коллег. История «Мои проекты» хранится в браузере.
- **Статистика**. Считаются запросы к редиректу, включая повторные переходы. По дням отображаются последние 30 дней по UTC. Счётчик приложения не хранит IP или идентификаторы посетителей.

## Локальный запуск

Нужны Node.js 22.12+ и uv с Python 3.12+.

```sh
npm ci
npm run dev
```

Во втором терминале:

```sh
cd api
uv run --locked --python 3.12 uvicorn local:app --app-dir src --host 127.0.0.1 --port 8787
```

Интерфейс откроется на `http://127.0.0.1:5173`. Локальные данные хранятся в `api/.qr-dev.sqlite3`. Для проверки реального рантайма Workers примените миграции к локальной D1 и запустите Worker:

```sh
cd api
uv run --locked pywrangler d1 migrations apply DB --local
uv run --locked pywrangler dev --ip 127.0.0.1 --port 8787
```

```sh
npm test
npm run build
uv run --locked --python 3.12 --project api pytest api/tests
```

Для полной локальной проверки сборки передайте `VITE_API_ORIGIN=http://127.0.0.1:8787` при `npm run build`, затем запустите `npm run preview`.

## Публикация демо

1. Авторизуйтесь в Cloudflare из `api/` командой `uv run --locked pywrangler login`. Создайте D1 через `uv run --locked pywrangler d1 create qr-code-gen-5000 --binding DB`. Если Wrangler предложит обновить конфиг, сохраните рабочую копию отдельно от шаблона.
2. Скопируйте `api/wrangler.jsonc` в `api/wrangler.deploy.jsonc`. Подставьте реальный ID базы, замените `ALLOWED_ORIGINS` на точный origin Pages (например, `https://vadyru.github.io`, без пути репозитория). В `PUBLIC_API_ORIGIN` укажите стабильный HTTPS-адрес Worker, который попадёт в SVG. Используйте один и тот же адрес при последующих деплоях.
3. Из `api/` выполните `uv run --locked pywrangler d1 migrations apply DB --remote -c wrangler.deploy.jsonc` и `uv run --locked pywrangler deploy -c wrangler.deploy.jsonc`. Проверьте `GET /api/health`.
4. В GitHub откройте **Settings → Pages**, выберите **GitHub Actions**. В **Settings → Secrets and variables → Actions → Variables** добавьте `VITE_API_ORIGIN` со значением HTTPS-адреса API. Запустите **Test and deploy GitHub Pages** для `main`. Пока переменная отсутствует, Pages может показать статический генератор, а создание проектов будет недоступно.
5. Проверьте сайт по URL из деплоя GitHub. Используйте тестовые QR при испытаниях на `workers.dev`: адрес тестового Worker попадёт в напечатанный QR.

## Внутренняя сборка с IC Kit

Публичная сборка использует собственные CSS-токены и элементы интерфейса. Для закрытого прототипа с разрешённым доступом к IC Kit установите `npm i github:icdesign-bt/ic-kit#v0.2.0`, подключите `ic-kit/styles.css` в `src/main.tsx` и задайте `document.documentElement.dataset.brand = 'ic'` и `dataset.theme = 'light'`. Используйте Button, TextField, Switch, Checkbox, Tabs и Dialog из пакета в соответствующих элементах проекта, сохраняя текущие обработчики, подписи и состояния. Эту сборку публикуйте внутри разрешённого контура. [Документация IC Kit](https://github.com/icdesign-bt/ic-kit)
