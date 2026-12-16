"""Vom Text über die Wortzahl zur Entscheidung."""


def wortzahl(text):
    return len(text.split())


def lang_genug(satz, minimum=3):
    return wortzahl(satz) >= minimum


nachricht = "Heute  scheint die Sonne"
if lang_genug(nachricht):
    print("Satz angenommen")
else:
    print("Bitte schreibe etwas mehr.")
