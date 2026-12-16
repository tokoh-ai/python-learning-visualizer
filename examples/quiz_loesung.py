# Vergleiche mit quiz.py und probiere auch Text oder mehrere falsche Antworten.
def pruefe(antwort):
    if antwort == 12:
        print("Richtig!")
        return True
    print("Versuche es noch einmal.")
    return False


versuche = []
while True:
    try:
        zahl = int(input("Was ist 3 mal 4? "))
    except ValueError:
        print("Gib bitte eine ganze Zahl ein.")
        continue
    versuche.append(zahl)
    if pruefe(zahl):
        break
