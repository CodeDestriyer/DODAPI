"""
Сборщик карты для «Линии фронта».

Берёт реальные границы районов (geoBoundaries ADM2, Украина и Россия) и
областей / стран (Natural Earth), объединяет районы в игровые провинции
и сохраняет всё в js/mapdata.js.

Запуск (нужен Python 3 и shapely):  python tools/build_map.py <папка_с_данными>

В папке должны лежать:
  UKR.json, RUS.json  — geoBoundaries-*-ADM2_simplified.geojson
  ne1.json            — Natural Earth ne_10m_admin_1_states_provinces.geojson
  places.json         — Natural Earth ne_10m_populated_places.geojson
  rivers.json         — Natural Earth ne_10m_rivers_lake_centerlines.geojson

Источники данных: geoBoundaries (CC BY 4.0, www.geoboundaries.org),
Natural Earth (public domain, naturalearthdata.com).
"""
import json
import math
import os
import random
import sys

from shapely.geometry import shape, box, Point, LineString, Polygon, MultiPolygon, mapping
from shapely.ops import unary_union, polylabel
from shapely.validation import make_valid
from shapely.prepared import prep
import time
T0 = time.time()


def step(msg):
    print(f'[{time.time() - T0:6.1f}s] {msg}', flush=True)

DATA = sys.argv[1] if len(sys.argv) > 1 else 'geo'
OUT = os.path.join(os.path.dirname(__file__), '..', 'js', 'mapdata.js')

LON_MIN, LON_MAX, LAT_MIN, LAT_MAX = 21.8, 47.0, 43.4, 56.4
BBOX = box(LON_MIN, LAT_MIN, LON_MAX, LAT_MAX)
SCALE = 100                                   # пикселей на градус широты
LON_K = math.cos(math.radians(50))
W = (LON_MAX - LON_MIN) * LON_K * SCALE
H = (LAT_MAX - LAT_MIN) * SCALE

random.seed(7)


def load(name):
    with open(os.path.join(DATA, name), encoding='utf-8') as f:
        return json.load(f)['features']


def fix(g):
    if not g.is_valid:
        g = make_valid(g)
    if g.geom_type == 'GeometryCollection':
        g = unary_union([p for p in g.geoms if p.geom_type in ('Polygon', 'MultiPolygon')])
    return g


def proj(lon, lat):
    return ((lon - LON_MIN) * LON_K * SCALE, (LAT_MAX - lat) * SCALE)


def ring_d(coords):
    pts = [proj(x, y) for x, y in coords]
    out, last = [], None
    for x, y in pts:
        s = (round(x, 1), round(y, 1))
        if s != last:
            out.append(s)
            last = s
    if len(out) < 3:
        return ''
    return 'M' + 'L'.join(f'{x:g},{y:g}' for x, y in out) + 'Z'


def geom_d(g, min_area=0.0):
    polys = [g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))
    parts = []
    for p in polys:
        if p.geom_type != 'Polygon' or p.area < min_area:
            continue
        parts.append(ring_d(p.exterior.coords))
        for hole in p.interiors:
            parts.append(ring_d(hole.coords))
    return ''.join(parts)


def line_d(g):
    lines = [g] if g.geom_type == 'LineString' else list(getattr(g, 'geoms', []))
    parts = []
    for ln in lines:
        if ln.geom_type != 'LineString' or len(ln.coords) < 2:
            continue
        pts = [proj(x, y) for x, y in ln.coords]
        parts.append('M' + 'L'.join(f'{round(x, 1):g},{round(y, 1):g}' for x, y in pts))
    return ''.join(parts)


# ------------------------------------------------------------------
# 1. Области (Natural Earth admin-1)
# ------------------------------------------------------------------
ne = load('ne1.json')
regions = {}      # iso -> {name, country, geom}
neutral = {}      # страна -> [geom]
NEUTRAL_RU = {'BLR': 'Беларусь', 'POL': 'Польша', 'ROU': 'Румыния', 'MDA': 'Молдова',
              'SVK': 'Словакия', 'HUN': 'Венгрия', 'LTU': 'Литва', 'LVA': 'Латвия',
              'BGR': 'Болгария', 'GEO': 'Грузия', 'KAZ': 'Казахстан', 'EST': 'Эстония',
              'SRB': 'Сербия', 'TUR': 'Турция', 'AZE': 'Азербайджан'}
for f in ne:
    p = f['properties']
    g = fix(shape(f['geometry']))
    if not g.intersects(BBOX):
        continue
    iso = p.get('iso_3166_2') or ''
    a3 = p['adm0_a3']
    if iso.startswith('UA-'):
        country = 'UA'
    elif a3 == 'RUS':
        country = 'RU'
    elif a3 in NEUTRAL_RU:
        neutral.setdefault(NEUTRAL_RU[a3], []).append(g)
        continue
    else:
        continue
    if iso == 'RU-KGD':
        continue  # Калининград — отдельно, в игре не участвует
    name = p['name_ru']
    # Склеиваем города-регионы с областями
    merge = {'RU-AD': 'RU-KDA'}
    key = merge.get(iso, iso)
    r = regions.setdefault(key, {'country': country, 'geoms': [], 'name': name})
    r['geoms'].append(g)
    if key == iso:
        r['name'] = name
for r in regions.values():
    r['geom'] = fix(unary_union(r['geoms']))
    r['prep'] = prep(r['geom'])
step('области: %d' % len(regions))
regions['UA-30']['name'] = 'Киев'
regions['UA-32']['name'] = 'Киевская область'
regions['UA-43']['name'] = 'Крым'
regions['UA-40']['name'] = 'Севастополь'
# В Natural Earth коды Москвы и области перепутаны: RU-MOS — город, RU-MOW — область
regions['RU-MOS']['name'] = 'Москва'
regions['RU-MOW']['name'] = 'Московская область'
regions['RU-KDA']['name'] = 'Краснодарский край'
CITY_REGIONS = {'UA-30', 'UA-40', 'RU-MOS'}

# ------------------------------------------------------------------
# 2. Районы (geoBoundaries ADM2) → в какую область попадают
# ------------------------------------------------------------------
raions = []
for fname, country in (('UKR.json', 'UA'), ('RUS.json', 'RU')):
    for f in load(fname):
        g = fix(shape(f['geometry']))
        if not g.intersects(BBOX):
            continue
        g = fix(g.intersection(BBOX))
        if g.is_empty or g.area < 1e-5:
            continue
        c = g.representative_point()
        best = None
        for iso, r in regions.items():
            if r['prep'].contains(c):
                best = iso
                break
        if best is None:
            # ближайшая область той же страны
            cands = [(r['geom'].distance(c), iso) for iso, r in regions.items() if r['country'] == country]
            d, best = min(cands)
            if d > 0.3:
                continue
        # Российский датасет может содержать Крым — берём Крым только из украинского
        if regions[best]['country'] == 'UA' and country == 'RU':
            continue
        if regions[best]['country'] == 'RU' and country == 'UA':
            continue
        raions.append({'name': f['properties']['shapeName'], 'geom': g, 'region': best,
                       'c': (c.x, c.y), 'area': g.area})
# Заполняем дыры: части области, не покрытые районами (например, сама Москва)
by_region = {}
for r in raions:
    by_region.setdefault(r['region'], []).append(r['geom'])
for iso, reg in regions.items():
    # водохранилища — не дыры; заполняем только города и Подмосковье
    if iso not in CITY_REGIONS and iso != 'RU-MOW':
        continue
    covered = unary_union(by_region.get(iso, [])).buffer(0.005) if by_region.get(iso) else None
    area = fix(reg['geom'].intersection(BBOX))
    gap = fix(area.difference(covered)) if covered is not None else area
    pieces = [gap] if gap.geom_type == 'Polygon' else list(getattr(gap, 'geoms', []))
    for g in pieces:
        if g.geom_type != 'Polygon' or g.area < 0.01 or g.area / max(g.length, 1e-9) < 0.012:
            continue
        c = g.representative_point()
        raions.append({'name': reg['name'], 'geom': g, 'region': iso, 'c': (c.x, c.y), 'area': g.area})
        print('  дыра заполнена:', reg['name'], round(g.area, 3))
step('районов: %d' % len(raions))

# ------------------------------------------------------------------
# 3. Кто контролирует на 24.02.2022 (линия соприкосновения 2015–2022)
# ------------------------------------------------------------------
CONTACT = [(39.85, 48.80), (39.2, 48.72), (38.6, 48.66), (38.3, 48.50), (38.2, 48.33),
           (37.95, 48.25), (37.82, 48.08), (37.62, 47.95), (37.62, 47.75), (37.85, 47.45),
           (37.75, 47.0)]
ORDLO = Polygon(CONTACT + [(42, 46.5), (42, 48.8)])


def start_side(rg, c):
    if rg.startswith('RU-'):
        return 'RU'
    if rg in ('UA-43', 'UA-40'):
        return 'RU'
    if rg in ('UA-14', 'UA-09') and ORDLO.contains(Point(c)):
        return 'RU'
    return 'UA'


for r in raions:
    r['side'] = start_side(r['region'], r['c'])

# ------------------------------------------------------------------
# 4. Сколько провинций в каждой области
# ------------------------------------------------------------------
FRONT_RU = {'RU-BRY', 'RU-KRS', 'RU-BEL', 'RU-VOR', 'RU-ROS', 'RU-KDA'}
MID_RU = {'RU-SMO', 'RU-ORL', 'RU-LIP', 'RU-VGG', 'RU-STA', 'RU-KLU', 'RU-TUL', 'RU-MOW', 'RU-TAM', 'RU-RYA'}


def km2(g):
    return g.area * 111 * 111 * LON_K


def cluster_count(iso, area_km2):
    if iso in CITY_REGIONS:
        return 1
    if iso.startswith('UA-'):
        return max(3, min(8, round(area_km2 / 4500)))
    if iso in FRONT_RU:
        return max(3, min(6, round(area_km2 / 7000)))
    if iso in MID_RU:
        return max(1, min(3, round(area_km2 / 14000)))
    return 1


# ------------------------------------------------------------------
# 5. Кластеризация районов в провинции (k-means + проверка связности)
# ------------------------------------------------------------------
def kmeans(items, k, iters=40):
    pts = [it['c'] for it in items]
    wts = [it['area'] for it in items]
    if k >= len(items):
        return list(range(len(items)))
    # стартовые центры: самые далёкие друг от друга точки
    centers = [pts[random.randrange(len(pts))]]
    while len(centers) < k:
        far = max(pts, key=lambda p: min((p[0] - c[0]) ** 2 * LON_K ** 2 + (p[1] - c[1]) ** 2 for c in centers))
        centers.append(far)
    assign = [0] * len(pts)
    for _ in range(iters):
        for i, p in enumerate(pts):
            assign[i] = min(range(k), key=lambda j: (p[0] - centers[j][0]) ** 2 * LON_K ** 2 + (p[1] - centers[j][1]) ** 2)
        for j in range(k):
            mem = [i for i in range(len(pts)) if assign[i] == j]
            if not mem:
                continue
            sw = sum(wts[i] for i in mem)
            centers[j] = (sum(pts[i][0] * wts[i] for i in mem) / sw, sum(pts[i][1] * wts[i] for i in mem) / sw)
    return assign


provinces = []
groups = {}
for r in raions:
    groups.setdefault((r['region'], r['side']), []).append(r)

for (iso, side), items in sorted(groups.items()):
    reg = regions[iso]
    total_area = sum(km2(it['geom']) for it in items)
    full_area = km2(reg['geom'].intersection(BBOX))
    k = cluster_count(iso, full_area)
    k = max(1, round(k * total_area / max(full_area, 1)))
    k = min(k, len(items))
    assign = kmeans(items, k)
    for j in range(k):
        mem = [items[i] for i in range(len(items)) if assign[i] == j]
        if not mem:
            continue
        g = fix(unary_union([m['geom'] for m in mem]).buffer(0.002).buffer(-0.002))
        provinces.append({'region': iso, 'side': side, 'members': mem, 'geom': g})

# Отрываем «островки»: если провинция распалась на куски, мелкие куски
# отдаём соседней провинции той же области и стороны
for _ in range(3):
    for p in provinces:
        if p['geom'].geom_type != 'MultiPolygon':
            continue
        parts = sorted(p['geom'].geoms, key=lambda x: -x.area)
        main = prep(parts[0].buffer(0.01))
        keep, move = [], []
        for m in p['members']:
            (keep if main.contains(m['geom'].representative_point()) else move).append(m)
        for m in move:
            cands = [q for q in provinces if q is not p and q['region'] == p['region'] and q['side'] == p['side']
                     and q['geom'].buffer(0.01).intersects(m['geom'])]
            if cands:
                q = max(cands, key=lambda q: q['geom'].buffer(0.01).intersection(m['geom']).area)
                q['members'].append(m)
            else:
                keep.append(m)
        p['members'] = keep
    for p in provinces:
        if p['members']:
            p['geom'] = fix(unary_union([m['geom'] for m in p['members']]).buffer(0.002).buffer(-0.002))
    provinces = [p for p in provinces if p['members']]

# Отдельные провинции-столицы: Киев и Москва (город)
step('провинций: %d' % len(provinces))

# ------------------------------------------------------------------
# 6. Города: имена, победные очки, заводы
# ------------------------------------------------------------------
places = []
for f in load('places.json'):
    p = f['properties']
    if p['ADM0NAME'] not in ('Ukraine', 'Russia'):
        continue
    pt = Point(p['LONGITUDE'], p['LATITUDE'])
    if not BBOX.contains(pt):
        continue
    places.append({'n': p.get('NAME_RU') or p['NAME'], 'pt': pt, 'pop': p['POP_MAX'] or 0})

NAME_FIX = {
    'Kyiv': 'Киев', 'Kharkiv': 'Харьков', 'Zaporizhia': 'Запорожье', 'Zaporizhzhia': 'Запорожье',
    'Vinnytsia': 'Винница', 'Holo Prystan': 'Голая Пристань', 'Dnipro': 'Днепр', 'Mykolaiv': 'Николаев',
    'Kryvyi Rih': 'Кривой Рог', 'Kropyvnytskyi': 'Кропивницкий', 'Starokostiantyniv': 'Староконстантинов',
    'Bila Tserkva': 'Белая Церковь', 'Bakhmut': 'Бахмут', 'Izium': 'Изюм', 'Kupiansk': 'Купянск',
    'Chernihiv': 'Чернигов', 'Zhytomyr': 'Житомир', 'Rivne': 'Ровно', 'Lviv': 'Львов', 'Ternopil': 'Тернополь',
    'Khmelnytskyi': 'Хмельницкий', 'Ivano-Frankivsk': 'Ивано-Франковск', 'Uzhhorod': 'Ужгород',
    'Chernivtsi': 'Черновцы', 'Odesa': 'Одесса', 'Kherson': 'Херсон', 'Poltava': 'Полтава', 'Sumy': 'Сумы',
    'Cherkasy': 'Черкассы', 'Lutsk': 'Луцк', 'Kremenchuk': 'Кременчуг', 'Melitopol': 'Мелитополь',
    'Berdiansk': 'Бердянск', 'Mariupol': 'Мариуполь', 'Sloviansk': 'Славянск', 'Kramatorsk': 'Краматорск',
    'Starobilsk': 'Старобельск', 'Stanytsia-Luhanska': 'Станица Луганская', 'Milove': 'Меловое',
    'Dzhankoy': 'Джанкой', 'Chaplynka': 'Чаплинка', 'Konotop': 'Конотоп', 'Lebedyn': 'Лебедин',
    'Pryluky': 'Прилуки', 'Korosten': 'Коростень', 'Uman': 'Умань', 'Pavlohrad': 'Павлоград',
    'Zolotonosha': 'Золотоноша', 'Kaniv': 'Канев', 'Zvenyhorodka': 'Звенигородка', 'Zhashkiv': 'Жашков',
    'Novhorod-Siverskyi': 'Новгород-Северский', 'Horodnia': 'Городня', 'Kozelets': 'Козелец',
    'Bakhmach': 'Бахмач', 'Vyzhnytsia': 'Вижница', 'Kelmentsi': 'Кельменцы', 'Novoselytsia': 'Новоселица',
    'Iziaslav': 'Изяслав', 'Nyzhni Sirohozy': 'Нижние Серогозы', 'Novotroitske': 'Новотроицкое',
    'Beryslav': 'Берислав', 'Pervomaiskyi': 'Первомайский', 'Nova Vodolaha': 'Новая Водолага',
    'Barvinkove': 'Барвенково', 'Terebovlia': 'Теребовля', 'Lubny': 'Лубны', 'Hlobyne': 'Глобино',
    'Hadiach': 'Гадяч', 'Semenivka': 'Семёновка', 'Kobeliaky': 'Кобеляки', 'Dubrovytsia': 'Дубровица',
    'Dubno': 'Дубно', 'Rokytne': 'Рокитное', 'Kostopil': 'Костополь', 'Tatarbunary': 'Татарбунары',
    'Velyka Mykhailivka': 'Великая Михайловка', 'Velyks Mykhailivka': 'Великая Михайловка',
    'Mykolaivka': 'Николаевка', 'Okny': 'Окны', 'Domanivka': 'Доманёвка', 'Kazanka': 'Казанка',
    'Stryi': 'Стрый', 'Yavoriv': 'Яворов', 'Brody': 'Броды', 'Holovanivsk': 'Голованевск',
    'Novoukrainka': 'Новоукраинка', 'Ivankiv': 'Иванков', 'Skvyra': 'Сквира', 'Dolyna': 'Долина',
    'Tysmenytsia': 'Тысменица', 'Orikhiv': 'Орехов', 'Mykhailivka': 'Михайловка', 'Bilmak': 'Бильмак',
    'Khust': 'Хуст', 'Rakhiv': 'Рахов', 'Ovruch': 'Овруч', 'Radomyshl': 'Радомышль', 'Baranivka': 'Барановка',
    'Piatykhatky': 'Пятихатки', 'Petropavlivka': 'Петропавловка', 'Horokhiv': 'Горохов',
    'Kamin-Kashyrskyi': 'Камень-Каширский', 'Tulchyn': 'Тульчин', 'Nemyriv': 'Немиров',
    'Sharhorod': 'Шаргород', 'Izmail': 'Измаил', 'Izmali': 'Измаил', 'Kovel': 'Ковель', 'Sarny': 'Сарны',
    'Shostka': 'Шостка', 'Okhtyrka': 'Ахтырка', 'Romny': 'Ромны', 'Nizhyn': 'Нежин', 'Berdychiv': 'Бердичев',
    'Nikopol': 'Никополь', 'Kakhovka': 'Каховка', 'Henichesk': 'Геническ', 'Skadovsk': 'Скадовск',
    'Lysychansk': 'Лисичанск', 'Svatove': 'Сватово', 'Bilovodsk': 'Беловодск', 'Chuhuiv': 'Чугуев',
    'Balakliia': 'Балаклея', 'Lozova': 'Лозовая', 'Krasnohrad': 'Красноград', 'Bohodukhiv': 'Богодухов',
    'Vovchansk': 'Волчанск', 'Brovary': 'Бровары', 'Boryspil': 'Борисполь', 'Fastiv': 'Фастов',
    'Smila': 'Смела', 'Haisyn': 'Гайсин', 'Mohyliv-Podilskyi': 'Могилёв-Подольский',
    'Kamianets-Podilskyi': 'Каменец-Подольский', 'Shepetivka': 'Шепетовка', 'Drohobych': 'Дрогобыч',
    'Sambir': 'Самбор', 'Kolomyia': 'Коломыя', 'Kalush': 'Калуш', 'Mukachevo': 'Мукачево',
    'Balta': 'Балта', 'Bolhrad': 'Болград', 'Kiliia': 'Килия', 'Berezivka': 'Березовка',
    'Bashtanka': 'Баштанка', 'Ochakiv': 'Очаков', 'Tokmak': 'Токмак', 'Polohy': 'Пологи',
    'Huliaipole': 'Гуляйполе', 'Pokrovsk': 'Покровск', 'Volnovakha': 'Волноваха',
    'Kostiantynivka': 'Константиновка', 'Novoazovsk': 'Новоазовск', 'Horlivka': 'Горловка',
    'Yenakiieve': 'Енакиево', 'Debaltseve': 'Дебальцево', 'Alchevsk': 'Алчевск', 'Antratsyt': 'Антрацит',
    'Rovenky': 'Ровеньки', 'Bakhchysarai': 'Бахчисарай', 'Yalta': 'Ялта', 'Feodosiia': 'Феодосия',
    'Kerch': 'Керчь', 'Yevpatoriia': 'Евпатория', 'Krasnoperekopsk': 'Красноперекопск',
    'Shelkovskoy': 'Шелковская', 'Nogaysky': 'Ногайский', 'Mozdoksky': 'Моздок',
}

MULTI = [('shch', 'щ'), ('zh', 'ж'), ('kh', 'х'), ('ts', 'ц'), ('ch', 'ч'), ('sh', 'ш'),
         ('iia', 'ия'), ('ia', 'я'), ('iu', 'ю'), ('ie', 'е'), ('yi', 'и'), ('ya', 'я'), ('yu', 'ю'),
         ('ye', 'е'), ('yy', 'ый'), ('iy', 'ий'), ('skyi', 'ский'), ('sky', 'ский'), ('skoy', 'ской')]
SINGLE = dict(zip('abvhgdeziklmnoprstufy', 'абвггдезиклмнопрстуфы'))
VOWELS = set('aeiouy')


def translit(word):
    """Грубая транслитерация латиницы в кириллицу (для мелких городов)."""
    if word in NAME_FIX:
        return NAME_FIX[word]
    w = word
    for suf in (' District', ' Rayon', ' rayon', ' raion'):
        w = w.replace(suf, '')
    w = w.strip()
    if w in NAME_FIX:
        return NAME_FIX[w]
    low = w.lower()
    out = ''
    i = 0
    while i < len(low):
        for a, b in sorted(MULTI, key=lambda x: -len(x[0])):
            if low.startswith(a, i):
                out += b
                i += len(a)
                break
        else:
            ch = low[i]
            if ch == 'y':
                prev = low[i - 1] if i else ''
                out += 'й' if (prev in VOWELS or i == len(low) - 1) else 'ы'
            elif ch in SINGLE:
                out += SINGLE[ch]
            elif ch == "'":
                out += 'ь'
            else:
                out += ch
            i += 1
    return ' '.join(x[:1].upper() + x[1:] for x in out.split(' ')).replace('Ыйй', 'ый')


# Ручные исправления неудачных названий
RENAME = {
    'Сорокыне': 'Сорокино', 'Боикивске': 'Тельманово', 'Билогирск': 'Белогорск', 'Сакй': 'Саки',
    'Иллинци': 'Ильинцы', 'Магдалынивка': 'Магдалиновка', 'Звягел': 'Звягель', 'Андрушивка': 'Андрушёвка',
    'Васыливка': 'Васильевка', 'Надвирна': 'Надворная', 'Макарив': 'Макаров',
    'Переяслав-хмелныцки': 'Переяслав', 'Бобрынец': 'Бобринец', 'Олександрия': 'Александрия',
    'Ленинский': 'Ленино', 'Первомаиск': 'Первомайск', 'Креминна': 'Кременная', 'Волочыск': 'Волочиск',
    'Борсчив': 'Борщёв', 'Змиив': 'Змиёв', 'Суземский': 'Суземка', 'Почепский': 'Почеп',
    'Шелковская': 'Шелковская', 'Ногайский': 'Терекли-Мектеб', 'Малгобекский': 'Малгобек',
    'Горшеченский': 'Горшечное', 'Медвенский': 'Медвенка', 'Сараевский': 'Сараи',
    'Зимовниковский район': 'Зимовники', 'Верхнедонской': 'Казанская', 'Новохопёрский район': 'Новохопёрск',
    'Россошанский': 'Россошь', 'Аннинский': 'Анна', 'Бобровский': 'Бобров', 'Инзенский': 'Инза',
    'Горномарийский': 'Козьмодемьянск', 'Южский': 'Южа',
}

used_names = set()
for p in provinces:
    pg = prep(p['geom'])
    inside = [pl for pl in places if pg.contains(pl['pt'])]
    inside.sort(key=lambda pl: -pl['pop'])
    p['inside'] = inside
    p['pop'] = sum(pl['pop'] for pl in inside)
    p['big'] = inside[0]['pop'] if inside else 0

for p in sorted(provinces, key=lambda p: -p['big']):
    name, city = None, None
    for pl in p['inside']:
        n = translit(pl['n']) if pl['n'].isascii() else pl['n']
        if n not in used_names:
            name, city = n, pl
            break
    if not name:
        for m in sorted(p['members'], key=lambda m: -m['area']):
            n = translit(m['name']) if m['name'].isascii() else m['name']
            if n not in used_names:
                name = n
                break
    if not name:
        name = translit(p['members'][0]['name']) + ' ' + str(len(used_names))
    name = RENAME.get(name, name)
    used_names.add(name)
    p['name'] = name
    p['city'] = city

# ------------------------------------------------------------------
# 7. Местность
# ------------------------------------------------------------------
def terrain(p):
    c = p['geom'].representative_point()
    lon, lat = c.x, c.y
    if p['big'] >= 450000:
        return 'urban'
    if lat < 44.3 or (lat < 44.85 and 33.5 < lon < 35.2):
        return 'mountain'
    if lat < 49.2 and 22.7 < lon < 25.3 and p['region'] != 'UA-77':
        return 'mountain'
    if lat > 51.0 and lon < 30.3:
        return 'marsh'
    if (lat > 50.8 and 30.3 <= lon < 35.0) or (lat > 52.8 and lon < 37.5):
        return 'forest'
    if 47.7 < lat < 48.7 and 37.4 < lon < 40.2:
        return 'hills'
    if p['region'] == 'UA-77':
        return 'hills'
    return 'plain'


# ------------------------------------------------------------------
# 8. Соседство и общие границы
# ------------------------------------------------------------------
for i, p in enumerate(provinces):
    p['id'] = i
    p['simple'] = fix(p['geom'].simplify(0.006, preserve_topology=True))
    p['buf'] = p['geom'].buffer(0.02)

step('имена готовы')
rivers = []
for f in load('rivers.json'):
    nm = f['properties']['name']
    if nm in ('Dnipro', 'Dnepre', 'Don', 'Donets', 'Desna', 'Dniester', 'Southern Bug', 'Volga', 'Oka', 'Prut', 'Pripyat', 'Seym', 'Khopr', 'Kuban', 'Danube'):
        g = shape(f['geometry'])
        if g.intersects(BBOX):
            rivers.append({'n': nm, 'g': g.intersection(BBOX)})
BIG_RIVERS = {'Dnipro', 'Dnepre', 'Don', 'Donets', 'Desna', 'Dniester', 'Southern Bug', 'Volga', 'Oka'}
river_union = unary_union([r['g'] for r in rivers if r['n'] in BIG_RIVERS])

adj = {p['id']: set() for p in provinces}
edges = {}
river_links = []
for i, a in enumerate(provinces):
    for b in provinces[i + 1:]:
        if not a['buf'].intersects(b['geom']):
            continue
        shared = a['geom'].boundary.intersection(b['buf'])
        if shared.length < 0.04:
            continue
        adj[a['id']].add(b['id'])
        adj[b['id']].add(a['id'])
        key = f"{a['id']}|{b['id']}"
        try:
            sh = shared.simplify(0.006)
        except Exception:
            sh = shared
        edges[key] = line_d(sh if sh.geom_type in ('LineString', 'MultiLineString') else
                            unary_union([x for x in getattr(sh, 'geoms', []) if x.geom_type == 'LineString']))
        # переправа: линия между центрами пересекает крупную реку рядом с границей
        ca, cb = a['geom'].representative_point(), b['geom'].representative_point()
        if LineString([ca, cb]).intersects(river_union) and shared.buffer(0.05).intersects(river_union):
            river_links.append([a['id'], b['id']])

step('соседство готово')
# Мосты/перешейки, которые нужно связать вручную
def by_name(n):
    for p in provinces:
        if p['name'] == n:
            return p['id']
    return None


# Крымский мост: Керчь ↔ ближайшая провинция Таманского полуострова
kerch_pt, taman_pt = Point(36.47, 45.36), Point(36.9, 45.25)
ka = min((p for p in provinces if p['region'] == 'UA-43'), key=lambda p: p['geom'].distance(kerch_pt))
kb = min((p for p in provinces if p['region'].startswith('RU-')), key=lambda p: p['geom'].distance(taman_pt))
adj[ka['id']].add(kb['id'])
adj[kb['id']].add(ka['id'])
print('мост:', ka['name'], '-', kb['name'])

# ------------------------------------------------------------------
# 9. Нейтральные страны (для фона)
# ------------------------------------------------------------------
neutral_out = []
for name, gs in neutral.items():
    g = fix(unary_union(gs)).intersection(BBOX).simplify(0.01)
    if g.is_empty:
        continue
    lp = g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda x: x.area)
    try:
        lp = polylabel(lp, 0.05)
    except Exception:
        lp = lp.representative_point()
    x, y = proj(lp.x, lp.y)
    neutral_out.append({'n': name, 'd': geom_d(g, 0.002), 'x': round(x), 'y': round(y), 'area': round(g.area, 2)})

# Калининград — просто серый фон
kgd = [fix(shape(f['geometry'])) for f in ne if f['properties'].get('iso_3166_2') == 'RU-KGD']
for g in kgd:
    g = g.intersection(BBOX).simplify(0.01)
    if not g.is_empty:
        neutral_out.append({'n': '', 'd': geom_d(g), 'x': 0, 'y': 0, 'area': 0})

# ------------------------------------------------------------------
# 10. Вывод
# ------------------------------------------------------------------
out_prov = []
for p in provinces:
    lp_poly = p['geom'] if p['geom'].geom_type == 'Polygon' else max(p['geom'].geoms, key=lambda x: x.area)
    try:
        lp = polylabel(lp_poly, 0.01)
    except Exception:
        lp = lp_poly.representative_point()
    if p['city'] and p['geom'].contains(p['city']['pt']):
        cx, cy = proj(p['city']['pt'].x, p['city']['pt'].y)
    else:
        cx, cy = proj(lp.x, lp.y)
    lx, ly = proj(lp.x, lp.y)
    reg = regions[p['region']]
    out_prov.append({
        'id': 'p' + str(p['id']),
        'n': p['name'],
        'reg': reg['name'],
        'side': p['side'],
        'core': reg['country'],
        'pop': int(p['pop']),
        'big': int(p['big']),
        't': terrain(p),
        'x': round(cx, 1), 'y': round(cy, 1),
        'lx': round(lx, 1), 'ly': round(ly, 1),
        'km2': round(km2(p['geom'])),
        'd': geom_d(p['simple'], 0.0005),
        'adj': ['p' + str(j) for j in sorted(adj[p['id']])],
    })

river_out = []
for r in rivers:
    g = r['g'].simplify(0.01)
    river_out.append({'n': r['n'], 'big': r['n'] in BIG_RIVERS, 'd': line_d(g)})

data = {
    'W': round(W, 1), 'H': round(H, 1),
    'bounds': [LON_MIN, LON_MAX, LAT_MIN, LAT_MAX], 'scale': SCALE,
    'provinces': out_prov,
    'neutral': neutral_out,
    'rivers': river_out,
    'edges': {'p' + k.split('|')[0] + '|p' + k.split('|')[1]: v for k, v in edges.items()},
    'riverLinks': [['p' + str(a), 'p' + str(b)] for a, b in river_links],
}
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('// СГЕНЕРИРОВАНО tools/build_map.py — руками не править.\n')
    f.write('// Данные: geoBoundaries (CC BY 4.0), Natural Earth (public domain).\n')
    f.write('const MAPDATA = ')
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')
print('готово:', OUT, os.path.getsize(OUT) // 1024, 'КБ')
print('UA', sum(1 for p in out_prov if p['core'] == 'UA'), 'RU', sum(1 for p in out_prov if p['core'] == 'RU'),
      'RU-контроль на UA', sum(1 for p in out_prov if p['core'] == 'UA' and p['side'] == 'RU'))
