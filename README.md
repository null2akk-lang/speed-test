# Speed

Минималистичный тест скорости интернета в стиле Apple. Пинг, джиттер, загрузка и отдача прямо в браузере, без своего сервера.

## Структура

```
index.html          страница
src/main.js         логика теста, история, переключатель RU/EN
src/styles.css      стили
public/favicon.svg  файлы, которые копируются в корень сайта как есть
vite.config.js      настройки сборки
package.json        команды dev / build / preview
```

## Запуск локально

```bash
npm install
npm run dev
```

Сайт откроется на http://localhost:3000

## Публикация на Cloudflare Pages

1. Загрузите проект в репозиторий GitHub (без `node_modules` и `dist`, они в `.gitignore`).
2. Cloudflare: Workers & Pages, Create, Pages, Connect to Git, выберите репозиторий.
3. Build command: `npm run build`
4. Build output directory: `dist`
5. Нажмите Save and Deploy. Каждый push в репозиторий обновляет сайт автоматически.

## Как это работает

- Пинг и загрузка: запросы к `speed.cloudflare.com/__down`
- Отдача: POST-запросы на `speed.cloudflare.com/__up`
- IP и провайдер: `speed.cloudflare.com/meta`
- История замеров хранится в `localStorage`
