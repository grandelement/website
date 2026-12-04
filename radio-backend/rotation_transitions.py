"""Canonical automation transition policy for both playlist writers."""
import math
import re
from urllib.parse import quote

DEFAULT_CROSSFADE = 8.0
MAX_CROSSFADE = 30.0
STATION_ID_CROSSFADE = 1.0


def normalize_crossfade(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return DEFAULT_CROSSFADE
    if not math.isfinite(value):
        return DEFAULT_CROSSFADE
    return max(0.0, min(MAX_CROSSFADE, value))


def transition_seconds(outgoing, incoming, ordinary):
    ordinary = normalize_crossfade(ordinary)
    if outgoing.get('kind') == 'station_id' or incoming.get('kind') == 'station_id':
        return min(STATION_ID_CROSSFADE, ordinary)
    return ordinary


def q(value):
    return str(value).replace('\\', '\\\\').replace('"', '\\"')


def raw_url(commit_sha, path):
    return f'https://raw.githubusercontent.com/grandelement/website/{commit_sha}/{quote(path, safe="/")}'


def render_playlist(entries, commit_sha, ordinary):
    if not commit_sha or not entries:
        raise RuntimeError('Rotation is not ready.')
    lines = ['#EXTM3U']
    for i, entry in enumerate(entries):
        incoming = transition_seconds(entries[(i - 1) % len(entries)], entry, ordinary)
        outgoing = transition_seconds(entry, entries[(i + 1) % len(entries)], ordinary)
        fields = ['artist="Grand Element"']
        for name, key in [('title','title'), ('album','album'), ('ge_kind','kind'), ('ge_slot','slot'), ('ge_path','path')]:
            fields.append(f'{name}="{q(entry.get(key, ""))}"')
        for key in ('ascap_work_id', 'ascap_title', 'ascap_status'):
            if entry.get(key):
                fields.append(f'{key}="{q(entry[key])}"')
        fields.extend([f'liq_cross_duration="{outgoing:.1f}"', f'liq_fade_in="{incoming:.1f}"', f'liq_fade_out="{outgoing:.1f}"', 'liq_fade_in_type="sin"', 'liq_fade_out_type="sin"'])
        path = entry.get('path', '')
        source = path if entry.get('kind') == 'temp_upload' or path.startswith('/app/runtime/uploads/') else raw_url(commit_sha, path)
        lines.append('annotate:' + ','.join(fields) + ':' + source)
    return '\n'.join(lines) + '\n'


# Album order matches the published Grand Element catalog.
ALBUM_ORDER = ('fundamental groove', 'trio', 'live', 'sessions i', 'sessions ii',
               'intergy', 'love', 'soul', 'spirit', 'fire', 'aether', 'singles')


def playback_mode(value):
    return 'album' if value == 'album' else 'shuffle'


def album_sort_key(song):
    album = str(song.get('album', '')).strip().lower()
    rank = ALBUM_ORDER.index(album) if album in ALBUM_ORDER else len(ALBUM_ORDER)
    path = str(song.get('path', ''))
    name = path.rsplit('/', 1)[-1]
    match = re.search(r'(?:^|[_ -])(\d{1,3})(?:[_ -])', name)
    track = int(match.group(1)) if match else 0
    return (rank, album, track, path.casefold())


def station_id_gaps(total, rng):
    """Partition a complete cyclic rotation into 4–6-song intervals."""
    remaining = int(total)
    while remaining:
        choices = [n for n in (4, 5, 6) if remaining >= n and
                   (remaining - n in (0, 4, 5, 6) or remaining - n >= 8)]
        if not choices:
            raise ValueError("Station ID rotation cannot be divided into 4–6-song intervals.")
        size = rng.choice(choices)
        yield size
        remaining -= size
