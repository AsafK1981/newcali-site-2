"""
Smaller photos for phones: give gallery images a srcset so the browser can pick
a 600px or 1200px copy instead of always downloading the 1600px original.

    python tools/responsive-images.py               # every .html page in the repo
    python tools/responsive-images.py kitchen.html  # just these pages

What it does, and only this:
  1. For every <img> that already carries a `sizes="..."` attribute and points at
     a photo in images/{kitchen,bathroom,adu,home-remodel,portfolio}/, it makes
     the missing smaller copies next to the original (photo-600w.jpg,
     photo-1200w.jpg; only widths at least 10% smaller than the original).
  2. It adds `srcset="photo-600w.jpg 600w, photo-1200w.jpg 1200w, photo.jpg
     1600w"` right after the `sizes` attribute, using the same path style as the
     tag's own src. `src` stays the original, so the lightbox and anything else
     that reads img.src still gets the full-size photo.

`sizes` is written by hand (it describes how wide the image is drawn at each
screen width), so a tag without one is left alone. A photo that the page
preloads with <link rel="preload" as="image"> is also left alone: with a srcset
the browser would ignore the preloaded file and download a second copy.

The script is idempotent: a tag that already has srcset is skipped, an existing
copy is not regenerated. The page builders in tools/ call it on what they write,
so rebuilding a page keeps its srcset.

Copies are JPEG quality 70, which matches how the originals were exported.
"""
import io, os, re, sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WIDTHS = (600, 1200)
QUALITY = 70
PHOTO_DIRS = re.compile(r'^/?images/(kitchen|bathroom|adu|home-remodel|portfolio)/[^/"]+\.jpg$')
IMG_TAG = re.compile(r'<img\b[^>]*>')
VARIANT = re.compile(r'-\d+w\.jpg$')


def _attr(tag, name):
    m = re.search(r'\s%s="([^"]*)"' % name, tag)
    return m.group(1) if m else None


def _preloaded(html):
    out = set()
    for link in re.findall(r'<link\b[^>]*>', html):
        if _attr(link, 'rel') == 'preload' and _attr(link, 'as') == 'image':
            href = _attr(link, 'href')
            if href:
                out.add(href.lstrip('/'))
    return out


def variants_for(src):
    """[(width, src-style path)] for the copies of this photo, smallest first,
    making any that are missing. Empty if the photo is not one we resize."""
    rel = src.lstrip('/')
    if not PHOTO_DIRS.match(src) or VARIANT.search(rel):
        return [], None
    path = os.path.join(ROOT, *rel.split('/'))
    if not os.path.exists(path):
        return [], None
    with Image.open(path) as im:
        width, height = im.size
        out = []
        for w in WIDTHS:
            if width < w * 1.1:
                continue
            vsrc = src[:-4] + '-%dw.jpg' % w
            vpath = path[:-4] + '-%dw.jpg' % w
            if not os.path.exists(vpath):
                small = im.convert('RGB').resize((w, round(height * w / width)), Image.LANCZOS)
                small.save(vpath, 'JPEG', quality=QUALITY, optimize=True, progressive=True)
            out.append((w, vsrc))
    return out, width


def add_srcset(html):
    preloaded = _preloaded(html)

    def fix(m):
        tag = m.group(0)
        src, sizes = _attr(tag, 'src'), _attr(tag, 'sizes')
        if not src or sizes is None or _attr(tag, 'srcset') is not None:
            return tag
        if src.lstrip('/') in preloaded:
            return tag
        copies, width = variants_for(src)
        if not copies:
            return tag
        srcset = ', '.join('%s %dw' % (s, w) for w, s in copies) + ', %s %dw' % (src, width)
        return tag.replace(' sizes="%s"' % sizes, ' sizes="%s" srcset="%s"' % (sizes, srcset), 1)

    return IMG_TAG.sub(fix, html)


def all_pages():
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if not d.startswith('.') and d not in ('node_modules', 'tools')]
        for f in files:
            if f.endswith('.html'):
                yield os.path.join(base, f)


def main(args):
    pages = [os.path.abspath(a) for a in args] or sorted(all_pages())
    changed = 0
    for page in pages:
        with io.open(page, encoding='utf-8', newline='') as fh:
            html = fh.read()
        new = add_srcset(html)
        if new != html:
            with io.open(page, 'w', encoding='utf-8', newline='') as fh:
                fh.write(new)
            changed += 1
    print('responsive-images: %d page(s) updated' % changed)


if __name__ == '__main__':
    main(sys.argv[1:])
