;; Ask for a name, and greet whoever answers.

(print "What is your name? ")
(flush)

(let [name (clojure.string/trim (or (read-line) ""))]
  (println (str "Hello, " name "!"))
  (println (format "Your name has %d letters." (count name))))
