;; Functions that convert temperatures, and a table that uses them.

(defn to-fahrenheit
  "The Fahrenheit temperature for a Celsius one."
  [celsius]
  (+ (/ (* celsius 9) 5.0) 32))

(defn to-celsius [fahrenheit]
  (/ (* (- fahrenheit 32) 5) 9.0))

(doseq [c (range -10 41 10)]
  (let [f (to-fahrenheit c)]
    (println (format "%4d C = %5.1f F" c f))))

;; Converting there and back again gives what we started with.
(assert (< (abs (- (to-celsius (to-fahrenheit 37)) 37)) 1e-9))
