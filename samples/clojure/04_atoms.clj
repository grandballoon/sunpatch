;; A bank account that refuses to go below zero.

(defn account [owner balance]
  (atom {:owner owner :balance balance}))

(defn deposit! [account amount]
  (swap! account update :balance + amount))

(defn withdraw! [account amount]
  (let [{:keys [owner balance]} @account]
    (when (> amount balance)
      (throw (ex-info (str owner " has only " balance) {:amount amount})))
    (swap! account update :balance - amount)))

(defn describe [account]
  (let [{:keys [owner balance]} @account]
    (format "Account(%s, %d)" (pr-str owner) balance)))

(def savings (account "Ada" 100))
(deposit! savings 50)
(withdraw! savings 30)
(println (describe savings))

(try
  (withdraw! savings 500)
  (catch clojure.lang.ExceptionInfo error
    (println "Refused:" (ex-message error))))
