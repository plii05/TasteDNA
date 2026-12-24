"""Precompute TasteDNA style features on CPU. No API key, GPU or model server required.

Python 3.12, from the project root:
    python -m pip install -r scripts/clip-requirements.txt
    python scripts/clip_features.py --download
Then the same script without --download runs entirely offline.

The download flag fetches ~156 MB of model assets to ~/.cache/tastedna/clip.
For an existing copy pass --weights DIR pointing to the three basenames below.
Reference: https://huggingface.co/Xenova/clip-vit-base-patch32 (MIT)
"""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import urllib.request

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
REVISION = '6b7c523703ae26e39be4b03774966f8571c7f523'
SOURCE = f'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/{REVISION}/'
SHA256 = {
    'tokenizer.json': 'f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd',
    'onnx/text_model_quantized.onnx': '73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a',
    'onnx/vision_model_quantized.onnx': '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299',
}

# Three descriptions per label help avoid treating an ambiguous word as a literal object.
STYLES = {
    'minimal': ('minimalist simplicity', 'a clean composition with lots of negative space', 'a sparse, uncluttered scene'),
    'ornate': ('ornate decoration', 'elaborate detailed patterns', 'rich embellishment and intricate detail'),
    'vintage': ('a vintage, old fashioned aesthetic', 'a nostalgic retro style', 'the classic style of a bygone era'),
    'modern': ('a sleek modern aesthetic', 'contemporary style', 'clean modern design'),
    'organic': ('an organic, natural aesthetic', 'natural materials and earthy textures', 'organic forms in nature'),
    'industrial': ('a raw industrial aesthetic', 'industrial materials like concrete and metal', 'a mechanical, man-made style'),
    'serene': ('a serene, restful atmosphere', 'a peaceful and tranquil mood', 'quiet stillness and calm'),
    'dynamic': ('a dynamic, energetic atmosphere', 'a lively and active mood', 'a feeling of excitement and movement'),
    'cinematic': ('cinematic lighting', 'the atmosphere of a film still', 'dramatic movie-like cinematography'),
    'monochrome': ('a black and white image', 'greyscale photography', 'a monochromatic palette'),
    'pastel': ('delicate pastel shades', 'soft pale colors', 'a light pastel palette'),
    'saturated': ('highly saturated colors', 'bold vibrant hues', 'intense colorful tones'),
    'natural-light': ('sunlight and shadow', 'natural daylight', 'gentle light from the sun'),
    'neon': ('glowing neon lights at night', 'bright neon signs', 'colored artificial light in the dark'),
    'high-contrast': ('strong contrast between light and dark', 'deep shadows and bright highlights', 'hard light and sharp shadows'),
    'soft-focus': ('dreamy soft focus', 'blur and bokeh', 'a hazy diffused glow'),
    'geometric': ('striking geometric shapes', 'straight lines and angles', 'a graphic arrangement of shapes'),
    'textured': ('strong visible texture', 'tactile surface details', 'rough grainy materials'),
    'coastal': ('a coastal aesthetic', 'the seashore', 'a breezy seaside atmosphere'),
    'urban': ('an urban city scene', 'street life in a city', 'a metropolitan atmosphere'),
    'rural': ('a rural countryside setting', 'a rustic country style', 'nature far from the city'),
    'futuristic': ('a futuristic aesthetic', 'a high tech style', 'a science fiction vision of the future'),
    'classical': ('a classical aesthetic', 'timeless traditional elegance', 'classical European design'),
    'bohemian': ('a bohemian aesthetic', 'an eclectic free-spirited style', 'boho details and decor'),
}
# Additional search prototypes. They are never used as style labels or to calibrate scores.
SEARCH = {
    'sea': ('the sea', 'an ocean horizon', 'ocean waves'),
    'sunset': ('a sunset', 'the setting sun', 'a glowing sky at dusk'),
    'forest': ('a forest', 'woods full of trees', 'a woodland landscape'),
    'flower': ('flowers', 'blossoms', 'a flower in bloom'),
    'night': ('a night scene', 'a scene after dark', 'the sky at night'),
    'city': ('a city', 'a city skyline', 'a cityscape'),
    'sunlight': ('sunshine', 'sun beams', 'warm sunlight'),
    'mountain': ('mountains', 'a mountain peak', 'a mountain landscape'),
    'dress': ('a dress', 'a flowing dress', 'a long gown'),
    'wood': ('wood', 'a wooden surface', 'natural wood grain'),
    'chair': ('a chair', 'a seat', 'an armchair'),
    'rain': ('rain', 'wet reflections after rainfall', 'a rainy day'),
    'tokyo': ('Tokyo', 'Tokyo in Japan', 'a street in Tokyo'),
    'street': ('a street', 'a view of a road', 'a sidewalk'),
    'film': ('a film camera aesthetic', 'analog film grain', 'a 35mm film look'),
    'bedroom': ('a bedroom', 'a bed', 'a bedroom interior'),
    'autumn': ('autumn leaves', 'an autumn scene', 'fall colors'),
    'minimal-outfit': ('a minimal outfit', 'simple, neutral clothing', 'minimalist fashion'),
    'beach': ('a beach', 'sand on the shore', 'a sandy coastline'),
    'sky': ('the sky', 'clouds in the sky', 'the open sky'),
    'garden': ('a garden', 'an outdoor garden', 'a garden with plants'),
    'glass': ('glass', 'a glass facade', 'reflective windows'),
    'stairs': ('a staircase', 'stairs', 'a flight of steps'),
    'concrete': ('concrete', 'a raw concrete wall', 'poured concrete'),
    'linen': ('linen fabric', 'natural linen', 'the texture of linen'),
    **{c: (f'{c} colors', f'a dominant {c} hue', f'{c} tones')
       for c in ['red', 'white', 'green', 'blue', 'yellow', 'black', 'brown', 'pink']},
}
PROMPTS = {**STYLES, **SEARCH}
AXES = {'modern': ('modern', 'vintage'), 'industrial': ('industrial', 'organic'), 'vivid': ('dynamic', 'serene')}
EXCLUSIVE = [
    {'vintage', 'modern', 'futuristic'}, {'organic', 'industrial'}, {'dynamic', 'serene'},
    {'monochrome', 'pastel', 'saturated'}, {'rural', 'urban'}, {'ornate', 'minimal'},
    {'natural-light', 'neon'},
]


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def prepare(weights, allow_download):
    for resource, sha in SHA256.items():
        path = weights / Path(resource).name
        if not path.exists() and allow_download:
            weights.mkdir(exist_ok=True, parents=True)
            with tempfile.TemporaryDirectory(dir=weights) as temp:
                target = Path(temp) / path.name
                urllib.request.urlretrieve(SOURCE + resource, target)
                if digest(target) != sha:
                    raise ValueError(f'Download failed checksum for {resource}')
                target.replace(path)
        if not path.exists():
            raise FileNotFoundError(f'Cannot find {path}. Supply --download to fetch the model.')
        if digest(path) != sha:
            raise ValueError(f'Invalid SHA256 for {path}')


def unit(arr):
    return arr / np.maximum(np.linalg.norm(arr, axis=-1, keepdims=True), 1e-8)


def quantize(vec):
    # Each vector has a separate scale. L2-normalize again before cosine search.
    return np.rint(vec * (127 / np.max(np.abs(vec)))).astype('int8').tolist()


def session(weights, encoder):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(str(weights / f'{encoder}_model_quantized.onnx'), opts,
                                providers=['CPUExecutionProvider'])


def text_features(weights):
    tokenizer = Tokenizer.from_file(str(weights / 'tokenizer.json'))
    tokenizer.enable_padding(length=77, pad_id=49407, pad_token='<|endoftext|>')
    model = session(weights, 'text')
    bank = []
    for phrases in PROMPTS.values():
        tokens = tokenizer.encode_batch([f'a photograph with {phrase}.' for phrase in phrases])
        ids = np.array([x.ids for x in tokens], dtype=np.int64)
        vectors = model.run(['text_embeds'], {'input_ids': ids})[0]
        bank.append(unit(vectors).mean(axis=0))
    return unit(np.stack(bank))


def preprocess(path):
    with Image.open(path) as image:
        rgb = ImageOps.exif_transpose(image).convert('RGB')
        w, h = rgb.size
        size = (int(224 * w / min(w, h)), int(224 * h / min(w, h)))
        rgb = rgb.resize(size, Image.Resampling.BICUBIC)
        x, y = (size[0] - 224) // 2, (size[1] - 224) // 2
        pixels = np.asarray(rgb.crop((x, y, x + 224, y + 224)), dtype=np.float32) / 255.
    pixels = (pixels - [0.48145466, 0.4578275, 0.40821073]) / [0.26862954, 0.26130258, 0.27577711]
    return np.ascontiguousarray(pixels.transpose(2, 0, 1)[None], dtype=np.float32)


def image_features(weights, manifest):
    model = session(weights, 'vision')
    features = []
    for row in manifest:
        path = ROOT / 'public' / 'art' / (row['id'] + '.webp')
        pixels = preprocess(path)
        vector = model.run(['image_embeds'], {'pixel_values': pixels})[0][0]
        features.append(vector)
    return unit(np.stack(features))


def standard(x):
    return (x - x.mean(axis=0)) / np.maximum(x.std(axis=0), 0.005)


def eligible_tags(path, scores):
    # Broad guards for measurable color cues. CLIP may call a red-on-red shot
    # monochrome even when the interface means grayscale.
    with Image.open(path) as image:
        preview = image.convert('RGB').resize((80, 80), Image.Resampling.BOX)
    chroma = np.ptp(np.asarray(preview, dtype=float), axis=2).mean() / 255.
    light = np.asarray(preview.convert('L'), dtype=float) / 255.
    if chroma <= 0.02:
        scores['monochrome'] += 4
    if chroma > 0.05:
        scores.pop('monochrome')
    if chroma < 0.115:
        scores.pop('saturated')
        scores.pop('neon')
    elif chroma > 0.30:
        scores['saturated'] += 2
    if chroma > 0.23 or light.mean() < 0.4:
        scores.pop('pastel')
    if light.std() < 0.16:
        scores.pop('high-contrast')
    return sorted(scores, key=scores.get, reverse=True)


def features(manifest, embeddings, prompts):
    # Relative to this gallery. These scores are descriptive indices, not probabilities.
    names = list(STYLES)
    logits = embeddings @ prompts.T
    axis_scores = {}
    for axis, (positive, negative) in AXES.items():
        delta = logits[:, names.index(positive)] - logits[:, names.index(negative)]
        axis_scores[axis] = 1.0 / (1.0 + np.exp(-standard(delta)))
    # Remove shared image and prompt biases when ranking the three most salient labels.
    centered = logits - logits.mean(axis=1, keepdims=True)
    rank = 0.75 * standard(centered) + 0.25 * standard(centered.T).T
    output = {}
    for i, row in enumerate(manifest):
        tags = []
        path = ROOT / 'public' / 'art' / (row['id'] + '.webp')
        for tag in eligible_tags(path, dict(zip(names, rank[i]))):
            if any((axis_scores[axis][i] - 0.5) * (1 if tag == a else -1) < -0.10
                   for axis, (a, b) in AXES.items() if tag in (a, b)):
                continue
            if not any(tag in group and group.intersection(tags) for group in EXCLUSIVE):
                tags.append(tag)
            if len(tags) == 3:
                break
        output[row['id']] = {
            **{axis: round(float(scores[i]), 4) for axis, scores in axis_scores.items()},
            'tags': tags, 'emb': quantize(embeddings[i]),
        }
    return output


def write(path, data):
    path.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False, allow_nan=False) + '\n',
                    encoding='utf-8')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--download', action='store_true')
    cli.add_argument('--weights', type=Path, default=Path.home() / '.cache' / 'tastedna' / 'clip')
    cli.add_argument('--manifest', type=Path, default=ROOT / 'lib' / 'art.json')
    cli.add_argument('--output', type=Path, default=ROOT / 'lib' / 'semantic.json')
    cli.add_argument('--prototypes', type=Path, default=ROOT / 'lib' / 'prototypes.json')
    args = cli.parse_args()
    prepare(args.weights, args.download)
    rows = json.loads(args.manifest.read_text(encoding='utf-8'))
    if not rows or len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Gallery IDs must be nonempty and unique')
    prototypes = text_features(args.weights)
    embeddings = image_features(args.weights, rows)
    if embeddings.shape != (len(rows), 512) or not np.isfinite(embeddings).all():
        raise ValueError('Invalid CLIP image embedding batch')
    output = features(rows, embeddings, prototypes[:len(STYLES)])
    write(args.output, output)
    write(args.prototypes, {name: quantize(v) for name, v in zip(PROMPTS, prototypes)})
    restored = unit(np.array([row['emb'] for row in output.values()]))
    min_cosine = np.min((embeddings * restored).sum(axis=1))
    print(f'{len(rows)} images, {len(prototypes)} prompts, min cosine after int8 {min_cosine:.6f}')


if __name__ == '__main__':
    main()
