"""Die beiden Regeln werden in bericht.py verwendet."""


def zaehle(text):
    return len(text.strip().split())


def hat_genug_woerter(satz, minimum=3):
    return zaehle(satz) >= minimum
