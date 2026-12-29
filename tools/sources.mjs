// Источники новостей. Добавить свой: одна строка. home — где рисовать точку, если страна в новости не найдена.
export const SOURCES = [
  { id: 'bbc-ru', name: 'BBC Русская служба', lang: 'ru', url: 'https://feeds.bbci.co.uk/russian/rss.xml', home: [51.5, -0.1] },
  { id: 'euronews', name: 'Euronews', lang: 'ru', url: 'https://ru.euronews.com/rss', home: [45.8, 4.8] },
  { id: 'rbc', name: 'РБК', lang: 'ru', url: 'https://rssexport.rbc.ru/rbcnews/news/30/full.rss', home: [55.75, 37.6] },
  { id: 'kommersant', name: 'Коммерсантъ', lang: 'ru', url: 'https://www.kommersant.ru/RSS/news.xml', home: [55.75, 37.6] },
  { id: 'tass', name: 'ТАСС', lang: 'ru', url: 'https://tass.ru/rss/v2.xml', home: [55.75, 37.6] },
  { id: 'elpais', name: 'El País', lang: 'es', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada', home: [40.4, -3.7] },
  { id: 'elmundo', name: 'El Mundo', lang: 'es', url: 'https://e00-elmundo.uecdn.es/elmundo/rss/internacional.xml', home: [40.4, -3.7] },
  { id: 'bbc-es', name: 'BBC Mundo', lang: 'es', url: 'https://feeds.bbci.co.uk/mundo/rss.xml', home: [51.5, -0.1] },
  { id: 'france24', name: 'France 24', lang: 'es', url: 'https://www.france24.com/es/rss', home: [48.9, 2.35] },
  { id: 'infobae', name: 'Infobae', lang: 'es', url: 'https://www.infobae.com/arc/outboundfeeds/rss/', home: [-34.6, -58.4] }
];
export const PER_SOURCE = 15;   // сколько свежих берём с каждого
export const KEEP_HOURS = 48;   // старше не показываем
export const MAX_ITEMS = 250;

// Страны: [по-русски, по-испански, широта, долгота, начала слов на обоих языках]
export const PLACES = [
  ['Испания', 'España', 40, -4, 'испани|испанск|мадрид|барселон|валенси|каталон|españa|español|madrid|barcelona|valencia|cataluñ|sevilla|andaluc'],
  ['Аргентина', 'Argentina', -35, -63, 'аргентин|буэнос-айрес|argentin|buenos aires|milei'],
  ['Мексика', 'México', 23, -102, 'мексик|мехико|méxico|mexican|sheinbaum'],
  ['Колумбия', 'Colombia', 4, -73, 'колумби|богот|colombia|bogotá'],
  ['Чили', 'Chile', -33, -71, 'чили(?!к)|чилийск|chile'],
  ['Перу', 'Perú', -10, -76, 'перу(?!н)|перуанск|perú|peruan'],
  ['Венесуэла', 'Venezuela', 8, -66, 'венесуэл|каракас|venezuel|caracas|maduro(?!\\p{L})'],
  ['Эквадор', 'Ecuador', -1.5, -78.5, 'эквадор|ecuador|ecuatorian'],
  ['Боливия', 'Bolivia', -17, -65, 'боливи|bolivia'],
  ['Куба', 'Cuba', 22, -79, 'куб[аеуы](?!\\p{L})|кубинск|гаван|cuba|la habana'],
  ['Бразилия', 'Brasil', -12, -51, 'бразил|brasil'],
  ['США', 'Estados Unidos', 39, -98, 'сша(?!\\p{L})|америк|вашингтон|нью-йорк|трамп|белый дом|ee\\.? ?uu|estados unidos|estadounidens|washington|nueva york|trump|casa blanca'],
  ['Канада', 'Canadá', 56, -106, 'канад|canad'],
  ['Великобритания', 'Reino Unido', 53, -1.5, 'британ|лондон|англи|reino unido|británic|londres|inglaterra'],
  ['Франция', 'Francia', 47, 2, 'франци|француз|париж|макрон|francia|francés|frances|parís|macron'],
  ['Германия', 'Alemania', 51, 10, 'германи|берлин|мерц|alemania|alemán|aleman|berlín|merz'],
  ['Италия', 'Italia', 43, 12, 'итали|рим(?!\\p{L}|л)|милан|italia|roma(?!\\p{L})|milán'],
  ['Ватикан', 'Vaticano', 41.9, 12.4, 'ватикан|папа римск|vatican|papa león'],
  ['Португалия', 'Portugal', 39.5, -8, 'португал|лиссабон|portug|lisboa'],
  ['Польша', 'Polonia', 52, 19, 'польш|польск|варшав|polonia|polac|varsovia'],
  ['Швейцария', 'Suiza', 47, 8, 'швейцар|женев|suiza|ginebra'],
  ['Украина', 'Ucrania', 49, 32, 'украин|киев|зеленск|харьков|одесс|ucrani|kiev|kyiv|zelensk'],
  ['Россия', 'Rusia', 56, 38, 'росси|москв|путин|кремл|петербург|rusia|rusos?(?!\\p{L})|rusas?(?!\\p{L})|moscú|putin|kremlin'],
  ['Беларусь', 'Bielorrusia', 53.5, 28, 'белорус|беларус|минск|bielorrus|minsk'],
  ['Грузия', 'Georgia', 42, 43.5, 'грузи[ияю]|тбилиси'],
  ['Армения', 'Armenia', 40, 45, 'армени|ереван|armenia'],
  ['Азербайджан', 'Azerbaiyán', 40.3, 47.7, 'азербайджан|azerbaiy'],
  ['Казахстан', 'Kazajistán', 48, 67, 'казахстан|астан|kazaj'],
  ['Турция', 'Turquía', 39, 35, 'турци|турецк|эрдоган|стамбул|turquía|turc|erdogan|estambul'],
  ['Израиль', 'Israel', 31.5, 35, 'израил|нетаньяху|israel|netanyahu|jerusal'],
  ['Газа', 'Gaza', 31.4, 34.4, 'газ[аеуы] |сектор газ|палестин|хамас|gaza|palestin|hamás'],
  ['Ливан', 'Líbano', 33.9, 35.8, 'ливан|бейрут|хезболл|líbano|beirut|hezbol'],
  ['Сирия', 'Siria', 35, 38, 'сири[ияюй]|дамаск|siria|damasco'],
  ['Иран', 'Irán', 32, 53, 'иран|тегеран|irán|iraní|teherán'],
  ['Ирак', 'Irak', 33, 44, 'ирак|irak'],
  ['Саудовская Аравия', 'Arabia Saudí', 24, 45, 'саудов|эр-рияд|arabia saud|saudí'],
  ['Афганистан', 'Afganistán', 34, 66, 'афган|талиб|afgan|talib'],
  ['Пакистан', 'Pakistán', 30, 70, 'пакистан|pakist|paquist'],
  ['Индия', 'India', 21, 78, 'инди[ияюй](?!\\p{L})|индийск|дели(?!\\p{L})|india(?!\\p{L})|nueva delhi'],
  ['Китай', 'China', 35, 104, 'кита[йяеюи]|пекин|си цзиньпин|china(?!\\p{L})|chin[oa]s?(?!\\p{L})|pekín|xi jinping'],
  ['Тайвань', 'Taiwán', 23.7, 121, 'тайван|taiw'],
  ['Япония', 'Japón', 36, 138, 'япони|японск|токио|japón|japones|tokio'],
  ['Южная Корея', 'Corea del Sur', 36.5, 128, 'южн\\S+ коре|сеул|corea del sur|seúl'],
  ['КНДР', 'Corea del Norte', 40, 127, 'кндр|северн\\S+ коре|пхеньян|corea del norte'],
  ['Австралия', 'Australia', -25, 134, 'австрали|сидне|australia|sídney'],
  ['Индонезия', 'Indonesia', -3, 117, 'индонези|indonesia'],
  ['Филиппины', 'Filipinas', 12, 122, 'филиппин|filipin'],
  ['Египет', 'Egipto', 27, 30, 'егип|каир|egip'],
  ['Марокко', 'Marruecos', 32, -6, 'марокк|marruec|marroqu'],
  ['Судан', 'Sudán', 15, 30, 'судан|sudán'],
  ['Нигерия', 'Nigeria', 9, 8, 'нигери[ияю]|nigeria'],
  ['ЮАР', 'Sudáfrica', -30, 25, 'юар(?!\\p{L})|sudáfrica'],
  ['Гренландия', 'Groenlandia', 72, -40, 'гренланди|groenland'],
  ['Дания', 'Dinamarca', 56, 9, 'дани[ияюей](?!\\p{L})|датск|копенгаг|dinamarca|danés'],
  ['Евросоюз', 'Unión Europea', 50.8, 4.4, 'евросоюз|ес(?!\\p{L})|брюссел|unión europea|ue(?!\\p{L})|bruselas']
];
// Темы по словам. Просто и честно: никакой ИИ настроение не угадывает.
export const TOPICS = {
  psy: 'психолог|психик|психиатр|психическ|депресс|тревожн|выгоран|стресс|одиночеств|эмоци|травл|буллинг|подростк|суицид|самоубийств|сон(?!\\p{L})|бессонниц|семь[яиюе]|родител|ребен|ребён|детей|детям|развод|отношени[ея] в|счасть|зависимост|соцсет|psicolog|psicólog|psiqui|salud mental|depresi|ansiedad|estrés|soledad|emocion|acoso|adolescen|suicid|insomni|sueño|dormir|familia|padres|madres|hij[oa]s?(?!\\p{L})|niñ[oa]s|divorci|pareja|felicidad|adicci|redes sociales|autoestima|duelo|trauma',
  health: 'здоров|врач|больниц|вирус|вакцин|болезн|лекарств|медицин|рак(?!\\p{L})|salud|médic|hospital|virus|vacuna|enfermedad|cáncer|sanidad',
  war: 'войн|удар[аыу]? по|ракет|дрон|беспилотн|обстрел|военн|армия|перемири|guerra|ataque|misil|drones|bombarde|militar|ejército|alto el fuego|tregua',
  money: 'эконом|рынок|рынк|акци[ийяю](?!\\p{L})|нефт|курс (доллар|евро|валют)|рубл|инфляц|ставк|банк|тариф|пошлин|бизнес|econom|mercado|bolsa|petróleo|inflaci|banco|arancel|empresa|vivienda|alquiler',
  tech: 'технолог|нейросет|искусственн\\S+ интеллект|ии(?!\\p{L})|учен[ыо]|учён|космос|косми|исследован|робот|tecnolog|inteligencia artificial|ia(?!\\p{L})|científic|ciencia|espacial|estudio revela|investigador|robot'
};
