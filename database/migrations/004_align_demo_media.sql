UPDATE videos AS v
SET title = demo.title,
    category = demo.category,
    description = 'Демонстрационная заставка для видеокаталога LOCO.'
FROM (VALUES
    ('50000000-0000-4000-8000-000000000002'::uuid, '/media/demo/video/video-2.webm',
     'Архитектура REST API и миграции PostgreSQL', 'Elden Ring: разбор боевой механики', 'Игры'),
    ('50000000-0000-4000-8000-000000000004'::uuid, '/media/demo/video/video-4.webm',
     'Адаптивная сетка Masonry и доски картинок', 'Неоновая архитектура Сеула в 4K', 'Путешествия'),
    ('50000000-0000-4000-8000-000000000006'::uuid, '/media/demo/video/video-6.webm',
     'Сборка в Docker и сквозное тестирование', 'Синтез звука и биты для инди-игр', 'Музыка')
) AS demo(id, video_url, old_title, title, category)
WHERE v.id = demo.id AND v.video_url = demo.video_url AND v.title = demo.old_title;

UPDATE news
SET image_url = '/media/demo/images/pin-9.jpg'
WHERE id = '70000000-0000-4000-8000-000000000001'::uuid
  AND image_url = '/media/demo/news/news-1.jpg';
