-- A bank account that refuses to go below zero.

local Account = {}
Account.__index = Account

function Account.new(owner, balance)
  return setmetatable({ owner = owner, balance = balance or 0 }, Account)
end

function Account:deposit(amount)
  self.balance = self.balance + amount
end

function Account:withdraw(amount)
  if amount > self.balance then
    error(("%s has only %d"):format(self.owner, self.balance), 2)
  end
  self.balance = self.balance - amount
end

function Account:__tostring()
  return ("Account(%q, %d)"):format(self.owner, self.balance)
end

local savings = Account.new("Ada", 100)
savings:deposit(50)
savings:withdraw(30)
print(savings)

local ok, err = pcall(savings.withdraw, savings, 500)
if not ok then
  print("Refused: " .. err)
end
