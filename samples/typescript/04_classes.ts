// A bank account that refuses to go below zero.

class Account {
  readonly owner: string;
  private balance: number;

  constructor(owner: string, balance = 0) {
    this.owner = owner;
    this.balance = balance;
  }

  deposit(amount: number): void {
    this.balance += amount;
  }

  withdraw(amount: number): void {
    if (amount > this.balance) {
      throw new Error(`${this.owner} has only ${this.balance}`);
    }
    this.balance -= amount;
  }

  toString(): string {
    return `Account(${JSON.stringify(this.owner)}, ${this.balance})`;
  }
}

const savings = new Account('Ada', 100);
savings.deposit(50);
savings.withdraw(30);
console.log(String(savings));

try {
  savings.withdraw(500);
} catch (error) {
  console.log('Refused:', (error as Error).message);
}
