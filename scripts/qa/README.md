# Проверки LOCO

Распакуйте отдельную копию Windows-сборки и запустите `START.cmd`. Проверки обращаются к `127.0.0.1:8080` и записывают тестовые данные в эту копию.

Запустите из корня проекта или распакованной сборки. Нужен Node.js 24.

```sh
cd scripts/qa
npm ci
npx playwright install chromium
npm run test:api
npm run test:browser
npm run test:mobile
```

Для установленного Chrome можно задать путь к нему в `LOCO_CHROMIUM_PATH`. Браузерная проверка выводит путь к снимкам экранов во временной папке.
