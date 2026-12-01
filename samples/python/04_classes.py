# A bank account that refuses to go below zero.


class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        self.balance += amount

    def withdraw(self, amount):
        if amount > self.balance:
            raise ValueError(f"{self.owner} has only {self.balance}")
        self.balance -= amount

    def __repr__(self):
        return f"Account({self.owner!r}, {self.balance})"


savings = Account("Ada", 100)
savings.deposit(50)
savings.withdraw(30)
print(savings)

try:
    savings.withdraw(500)
except ValueError as error:
    print("Refused:", error)
