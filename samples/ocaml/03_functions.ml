(* Functions that convert temperatures, and a table that uses them. *)

(** The Fahrenheit temperature for a Celsius one. *)
let to_fahrenheit celsius = (celsius *. 9. /. 5.) +. 32.

let to_celsius fahrenheit = (fahrenheit -. 32.) *. 5. /. 9.

let () =
  List.iter
    (fun c ->
      let f = to_fahrenheit (float_of_int c) in
      Printf.printf "%4d C = %5.1f F\n" c f)
    [ -10; 0; 10; 20; 30; 40 ];
  (* Converting there and back again gives what we started with. *)
  assert (Float.abs (to_celsius (to_fahrenheit 37.) -. 37.) < 1e-9)
