"""Earliest arrival, including waiting, transfers, cycles and unreachable stops."""
from heapq import heappop, heappush


def route(netz, start, ziel, zeit):
    ankunft = {start: zeit}
    vorgaenger = {}
    offen = [(zeit, start)]
    while offen:
        hier_um, ort = heappop(offen)
        if hier_um != ankunft[ort]:
            continue
        if ort == ziel:
            break
        for fahrt in netz.get(ort, ()):
            if fahrt.start < hier_um:
                continue
            if fahrt.ankunft >= ankunft.get(fahrt.ziel, float("inf")):
                continue
            ankunft[fahrt.ziel] = fahrt.ankunft
            vorgaenger[fahrt.ziel] = ort
            heappush(offen, (fahrt.ankunft, fahrt.ziel))
    if ziel not in ankunft:
        return None
    weg = [ziel]
    while weg[-1] != start:
        weg.append(vorgaenger[weg[-1]])
    return tuple(reversed(weg)), ankunft[ziel]
