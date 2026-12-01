// A bank account that refuses to go below zero.
package main

import "fmt"

type Account struct {
	Owner   string
	Balance int
}

func (a *Account) Deposit(amount int) {
	a.Balance += amount
}

func (a *Account) Withdraw(amount int) error {
	if amount > a.Balance {
		return fmt.Errorf("%s has only %d", a.Owner, a.Balance)
	}
	a.Balance -= amount
	return nil
}

func (a Account) String() string {
	return fmt.Sprintf("Account(%q, %d)", a.Owner, a.Balance)
}

func main() {
	savings := &Account{Owner: "Ada", Balance: 100}
	savings.Deposit(50)
	savings.Withdraw(30)
	fmt.Println(savings)

	if err := savings.Withdraw(500); err != nil {
		fmt.Println("Refused:", err)
	}
}
