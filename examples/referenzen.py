class Basket:
    def __init__(self, items):
        self.items = items


basket = Basket(["Apfel"])
shared = basket.items
shared.append("Birne")
print(basket.items)
