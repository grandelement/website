"""Resolve Radio cue identities to one master source and exact boundaries."""
CUE_FIELDS = ("master_path", "cue_start_ms", "cue_end_ms", "duration_ms")


def radio_cue_index(manifest, durations):
    files = set(manifest.get("files", []))
    measured = {row["path"]: row.get("duration_ms") for row in durations.get("tracks", [])
                if isinstance(row, dict) and "path" in row}
    result = {}
    for master, cues in manifest.get("cueTracks", {}).items():
        if master not in files or not isinstance(cues, list) or not cues:
            raise ValueError("Invalid master cue definition")
        if not any(row.get("store_path") for row in cues if isinstance(row, dict)):
            continue
        duration = measured.get(master)
        if not isinstance(duration, int) or duration <= 0:
            raise ValueError("Cue master has no measured duration: " + master)
        previous = -1
        for row in cues:
            if (not isinstance(row, dict) or type(row.get("start_ms")) is not int
                    or row["start_ms"] <= previous or not isinstance(row.get("title"), str)
                    or not row["title"].strip()):
                raise ValueError("Invalid cue marker: " + master)
            previous = row["start_ms"]
        if cues[0]["start_ms"] != 0 or previous >= duration:
            raise ValueError("Cue markers must span the measured master")
        for index, row in enumerate(cues):
            identity = row.get("store_path")
            if not identity:
                continue
            if identity == master or identity not in files or identity in result:
                raise ValueError("Invalid or duplicate cue identity")
            start = row["start_ms"]
            end = cues[index + 1]["start_ms"] if index + 1 < len(cues) else duration
            result[identity] = dict(master_path=master, title=row["title"],
                                    cue_start_ms=start, cue_end_ms=end,
                                    duration_ms=end - start)
    return result


def cue_fields(entry):
    return {key: entry[key] for key in CUE_FIELDS if key in entry}


def cue_source(entry, fields):
    """Add Liquidsoap 2.1 cue metadata; never serve a Store recording on air."""
    path = entry.get("path", "")
    if not entry.get("master_path"):
        return path
    start, end = entry["cue_start_ms"], entry["cue_end_ms"]
    if type(start) is not int or type(end) is not int or not 0 <= start < end:
        raise ValueError("Invalid on-air cue bounds")
    fields.extend((f'liq_cue_in="{start/1000:.3f}"', f'liq_cue_out="{end/1000:.3f}"'))
    fields.append(f'ge_cue_start_ms="{start}"')
    fields.append(f'ge_cue_end_ms="{end}"')
    return entry["master_path"]
