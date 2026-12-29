const VERSION = '0.3';
// Новости собирает GitHub (tools/fetch.mjs) и кладёт в ветку data
const DATA_URL = 'https://raw.githubusercontent.com/CodeDestriyer/DODAPI/data/news.json';
const REFRESH_MIN = 5;       // как часто страница проверяет свежие новости
const PAGE = 30;             // сколько строк ленты показывать за раз
const TOPIC_NAMES = { all: 'Все', ai: 'ИИ', media: 'Медийка' };
const DAYS = ['Без даты', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
