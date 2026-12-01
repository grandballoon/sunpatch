// A bank account that refuses to go below zero.

use std::fmt;

struct Account {
    owner: String,
    balance: u32,
}

impl Account {
    fn new(owner: &str, balance: u32) -> Self {
        Account { owner: owner.to_string(), balance }
    }

    fn deposit(&mut self, amount: u32) {
        self.balance += amount;
    }

    fn withdraw(&mut self, amount: u32) -> Result<(), String> {
        if amount > self.balance {
            return Err(format!("{} has only {}", self.owner, self.balance));
        }
        self.balance -= amount;
        Ok(())
    }
}

impl fmt::Display for Account {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "Account({:?}, {})", self.owner, self.balance)
    }
}

fn main() {
    let mut savings = Account::new("Ada", 100);
    savings.deposit(50);
    savings.withdraw(30).unwrap();
    println!("{savings}");

    if let Err(error) = savings.withdraw(500) {
        println!("Refused: {error}");
    }
}
