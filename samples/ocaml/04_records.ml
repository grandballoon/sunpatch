(* A bank account that refuses to go below zero. *)

type account = { owner : string; mutable balance : int }

exception Refused of string

let deposit account amount = account.balance <- account.balance + amount

let withdraw account amount =
  if amount > account.balance then
    raise (Refused (Printf.sprintf "%s has only %d" account.owner account.balance));
  account.balance <- account.balance - amount

let to_string { owner; balance } = Printf.sprintf "Account(%S, %d)" owner balance

let () =
  let savings = { owner = "Ada"; balance = 100 } in
  deposit savings 50;
  withdraw savings 30;
  print_endline (to_string savings);
  try withdraw savings 500 with Refused reason -> print_endline ("Refused: " ^ reason)
