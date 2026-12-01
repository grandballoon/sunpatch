(* Count from one to twenty, saying which numbers are even and which are odd. *)

let () =
  for n = 1 to 20 do
    if n mod 2 = 0 then Printf.printf "%d is even\n" n
    else Printf.printf "%d is odd\n" n
  done;
  print_endline "Done counting."
