# Online Shop (made-up example)

A small, invented system for trying out stories. A story comes from a
`C4Dynamic` diagram: its links are steps, played in the order they are written.

```mermaid
C4Context
title Online Shop — System Context
Person(shopper, "Shopper", "Buys things online.")
System(shop, "Online Shop", "Sells and ships products.")
System_Ext(pay, "Payment Provider", "Takes card payments.")
System_Ext(mail, "Email Service", "Sends emails.")
Rel(shopper, shop, "Shops using", "HTTPS")
Rel(shop, pay, "Charges cards", "HTTPS")
Rel(shop, mail, "Sends emails", "HTTPS")
```

```mermaid
C4Container
title Online Shop — Containers
Person(shopper, "Shopper", "Buys things online.")
System_Boundary(shopB, "Online Shop") {
  Container(web, "Web Store", "React", "The pages the shopper sees.")
  Container(api, "Shop API", "Node.js", "Prices, carts and orders.")
  ContainerDb(db, "Orders Database", "PostgreSQL", "Carts and orders.")
  ContainerQueue(queue, "Order Queue", "RabbitMQ", "Paid orders waiting to be packed.")
  Container(warehouse, "Warehouse Worker", "Go", "Packs and ships orders.")
}
System_Ext(pay, "Payment Provider", "Takes card payments.")
System_Ext(mail, "Email Service", "Sends emails.")
Rel(shopper, web, "Shops using", "HTTPS")
Rel(web, api, "Calls", "JSON/HTTPS")
Rel(api, db, "Reads and writes", "SQL")
Rel(api, pay, "Charges cards", "HTTPS")
Rel(api, queue, "Adds paid orders", "AMQP")
Rel(queue, warehouse, "Hands over orders", "AMQP")
Rel(warehouse, db, "Marks orders shipped", "SQL")
Rel(warehouse, mail, "Sends shipping emails", "HTTPS")
```

```mermaid
C4Dynamic
title Checkout
Person(shopper, "Shopper")
Container(web, "Web Store", "React")
Container(api, "Shop API", "Node.js")
ContainerDb(db, "Orders Database", "PostgreSQL")
ContainerQueue(queue, "Order Queue", "RabbitMQ")
Container(warehouse, "Warehouse Worker", "Go")
System_Ext(pay, "Payment Provider")
System_Ext(mail, "Email Service")
RelIndex(1, shopper, web, "Clicks Pay")
RelIndex(2, web, api, "Sends the cart", "JSON/HTTPS")
RelIndex(3, api, pay, "Charges the card", "HTTPS")
RelIndex(4, api, db, "Saves the paid order", "SQL")
RelIndex(5, api, queue, "Adds the order to the queue", "AMQP")
RelIndex(6, queue, warehouse, "Hands over the order", "AMQP")
RelIndex(7, warehouse, db, "Marks the order shipped", "SQL")
RelIndex(8, warehouse, mail, "Asks for a shipping email", "HTTPS")
```
