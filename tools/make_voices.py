# ============================================================
# make_voices.py — ОЗВУЧКА РЕПЛИК ТОРГОВЦЕВ (v0.41)
# Берёт все фразы из js/config.js (TRADER_LINES и TRADER_LINES_MAT), озвучивает их
# бесплатным нейро-голосом Piper (работает без интернета, на своём компьютере) и
# кладёт mp3 в папку voice/0 (Савва) и voice/1 (Фома). Список готовых файлов
# пишет в js/voices.js — игра по нему понимает, у какой фразы есть запись.
# Фразы без записи игра всё равно скажет голосом браузера (роботным).
#
# Запускать заново после того, как поменял/добавил реплики в config.js:
#   pip install piper-tts
#   python tools/make_voices.py --models ПАПКА_С_ГОЛОСАМИ
# Голоса (файлы .onnx + .onnx.json) — с huggingface.co/rhasspy/piper-voices, папка ru/ru_RU.
# Нужны ещё node (чтобы прочитать config.js) и ffmpeg (чтобы сделать mp3).
# Уже озвученные фразы пропускаются; файлы удалённых фраз удаляются.
# ============================================================
import argparse, json, os, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Кто каким голосом говорит. length — скорость (больше 1 — медленнее),
# pitch — высота (меньше 1 — ниже, басом), noise — «живость» интонации.
VOICES = [
    {'model': 'ru_RU-ruslan-medium', 'length': 0.95, 'pitch': 1.0,  'noise': 0.6},  # 0 — Савва, строгий старшина
    {'model': 'ru_RU-denis-medium',  'length': 1.05, 'pitch': 1.0,  'noise': 0.6},  # 1 — Фома, седой наставник (владельцу зашёл denis)
]


def fnv1a(text):
    """Короткое имя файла по тексту фразы. Такую же функцию считает игра (voiceHash в sound.js)."""
    h = 0x811c9dc5
    for b in text.encode('utf-8'):
        h ^= b
        h = (h * 0x01000193) & 0xffffffff
    return format(h, '08x')


def read_lines():
    """Все фразы из config.js — запускаем его в node и забираем списки реплик."""
    js = r"""
const vm = require('vm'), fs = require('fs'); const c = {}; vm.createContext(c);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8') + ';this.L = TRADER_LINES; this.M = TRADER_LINES_MAT;', c);
const all = new Set(); for (const o of [c.L, c.M]) for (const k in o) o[k].forEach((s) => all.add(s));
console.log(JSON.stringify([...all]));
"""
    out = subprocess.check_output(['node', '-e', js, os.path.join(ROOT, 'js', 'config.js')])
    return json.loads(out)


def for_speech(text):
    """Подготовить текст для синтеза: сокращения — словами, тире — паузой, смайлики — прочь."""
    t = re.sub(r'\bРПГ\b', 'эр-пэ-гэ', text)
    t = re.sub(r'\bАК\b', 'а-ка', t)
    t = t.replace('—', ',').replace('–', ',').replace('…', '.').replace('«', '').replace('»', '')
    t = re.sub(r'[^\w\s.,!?:;\-ёЁ]', '', t)
    return t.strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--models', required=True, help='папка с файлами голосов .onnx')
    args = ap.parse_args()
    lines = read_lines()
    manifest = []
    for who, v in enumerate(VOICES):
        folder = os.path.join(ROOT, 'voice', str(who))
        os.makedirs(folder, exist_ok=True)
        model = os.path.join(args.models, v['model'] + '.onnx')
        need = {fnv1a(s): s for s in lines}
        made = 0
        for h, text in need.items():
            mp3 = os.path.join(folder, h + '.mp3')
            if os.path.exists(mp3):
                continue
            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
                wav = tmp.name
            subprocess.run([sys.executable, '-m', 'piper', '-m', model, '-f', wav,
                            '--length-scale', str(v['length']), '--noise-scale', str(v['noise'])],
                           input=for_speech(text).encode('utf-8'), check=True, capture_output=True)
            # высота голоса (без изменения скорости) + одинаковая громкость всех фраз (громко, но без хрипа)
            sr = 22050
            af = f"asetrate={int(sr * v['pitch'])},aresample={sr},atempo={1 / v['pitch']:.4f}," if v['pitch'] != 1 else ''
            af += 'loudnorm=I=-13:TP=-1:LRA=7,silenceremove=start_periods=1:start_threshold=-50dB'
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af,
                            '-ac', '1', '-ar', '22050', '-b:a', '40k', mp3], check=True)
            os.remove(wav)
            made += 1
        # файлы фраз, которых больше нет в config.js, — удаляем
        for f in os.listdir(folder):
            if f.endswith('.mp3') and f[:-4] not in need:
                os.remove(os.path.join(folder, f))
        manifest.append(sorted(need))
        print(f'голос {who} ({v["model"]}): новых {made}, всего {len(need)}')
    with open(os.path.join(ROOT, 'js', 'voices.js'), 'w', encoding='utf-8') as f:
        f.write('// voices.js — СОЗДАН АВТОМАТИЧЕСКИ скриптом tools/make_voices.py, руками не править.\n')
        f.write('// Для каких фраз торговцев есть запись голоса: VOICE_FILES[номер торговца] — имена файлов в voice/<номер>/.\n')
        f.write('const VOICE_FILES = ' + json.dumps(manifest) + ';\n')


if __name__ == '__main__':
    main()
