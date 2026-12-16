# Suchaufgabe. Gib zuerst 10 und dann 12 ein.
def pruefe(antwort):
    if antwort == 12:
        print("Richtig!")
    else:
        print("Versuche es noch einmal.")
        neue_antwort = int(input("Was ist 3 mal 4? "))


start = int(input("Was ist 3 mal 4? "))
pruefe(start)
