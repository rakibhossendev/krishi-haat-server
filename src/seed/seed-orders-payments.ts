import { ObjectId } from "mongodb"

import {
  batchesCollection,
  client,
  connectDB,
  ordersCollection,
  paymentsCollection,
  users,
} from "../lib/db.ts"

async function seedOrdersAndPayments(): Promise<void> {
  await connectDB()

  const buyers = await users.find({ role: "user" }).limit(3).toArray()
  const batches = await batchesCollection.find({}).limit(4).toArray()

  if (buyers.length === 0 || batches.length === 0) {
    console.log(
      "Skipping demo orders/payments seed: need at least 1 buyer user and 1 batch."
    )
    return
  }

  const now = new Date()
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

  const samples = [
    {
      tranId: "KH-DEMO-1001",
      valId: "VAL-DEMO-1001",
      batch: batches[0],
      buyer: buyers[0],
      qty: Math.max(batches[0].minOrderKg ?? 5, 10),
      orderStatus: "confirmed" as const,
      paymentStatus: "paid" as const,
      recordStatus: "VALID" as const,
      cardType: "bKash",
      createdAt: daysAgo(2),
    },
    {
      tranId: "KH-DEMO-1002",
      valId: "VAL-DEMO-1002",
      batch: batches[1 % batches.length],
      buyer: buyers[1 % buyers.length],
      qty: Math.max(batches[1 % batches.length].minOrderKg ?? 5, 15),
      orderStatus: "delivered" as const,
      paymentStatus: "paid" as const,
      recordStatus: "VALID" as const,
      cardType: "VISA",
      createdAt: daysAgo(35),
    },
    {
      tranId: "KH-DEMO-1003",
      valId: "VAL-DEMO-1003",
      batch: batches[2 % batches.length],
      buyer: buyers[2 % buyers.length],
      qty: Math.max(batches[2 % batches.length].minOrderKg ?? 5, 8),
      orderStatus: "dispatched" as const,
      paymentStatus: "paid" as const,
      recordStatus: "VALID" as const,
      cardType: "Nagad",
      createdAt: daysAgo(65),
    },
    {
      tranId: "KH-DEMO-1004",
      batch: batches[0],
      buyer: buyers[1 % buyers.length],
      qty: Math.max(batches[0].minOrderKg ?? 5, 6),
      orderStatus: "failed" as const,
      paymentStatus: "unpaid" as const,
      recordStatus: "FAILED" as const,
      cardType: "MasterCard",
      createdAt: daysAgo(5),
    },
    {
      tranId: "KH-DEMO-1005",
      batch: batches[3 % batches.length],
      buyer: buyers[0],
      qty: Math.max(batches[3 % batches.length].minOrderKg ?? 5, 12),
      orderStatus: "failed" as const,
      paymentStatus: "unpaid" as const,
      recordStatus: "CANCELLED" as const,
      cardType: "Rocket",
      createdAt: daysAgo(12),
    },
  ]

  let insertedOrders = 0
  let insertedPayments = 0

  for (const item of samples) {
    const existingOrder = await ordersCollection.findOne({
      tranId: item.tranId,
    })

    const subtotal = item.qty * item.batch.pricePerKg
    const totalAmount = subtotal + (item.batch.deliveryCharge ?? 0)
    const orderId = existingOrder?._id ?? new ObjectId()

    if (!existingOrder) {
      await ordersCollection.insertOne({
        _id: orderId,
        batchId: item.batch._id,
        batchTitle: item.batch.title,
        cropName: item.batch.cropName,
        image: item.batch.image,
        harvestDate: item.batch.harvestDate,
        operatorEmail: item.batch.operatorEmail,
        farmName: item.batch.farmName,
        buyerName: item.buyer.name,
        buyerEmail: item.buyer.email,
        buyerPhone: item.buyer.phone ?? "01711000000",
        deliveryAddress: item.buyer.address ?? "Mirpur 10, Dhaka",
        deliveryDistrict: item.buyer.district ?? "Dhaka",
        quantityKg: item.qty,
        pricePerKg: item.batch.pricePerKg,
        subtotal,
        deliveryCharge: item.batch.deliveryCharge ?? 0,
        totalAmount,
        status: item.orderStatus,
        paymentStatus: item.paymentStatus,
        tranId: item.tranId,
        createdAt: item.createdAt,
        updatedAt: item.createdAt,
      })
      insertedOrders += 1
    }

    const existingPayment = await paymentsCollection.findOne({
      tranId: item.tranId,
    })
    if (!existingPayment) {
      await paymentsCollection.insertOne({
        _id: new ObjectId(),
        orderId,
        batchId: item.batch._id,
        tranId: item.tranId,
        ...(item.valId ? { valId: item.valId } : {}),
        amount: totalAmount,
        currency: "BDT",
        status: item.recordStatus,
        cardType: item.cardType,
        buyerEmail: item.buyer.email,
        operatorEmail: item.batch.operatorEmail,
        cropName: item.batch.cropName,
        createdAt: item.createdAt,
      })
      insertedPayments += 1
    }
  }

  console.log(
    `Demo orders/payments seed complete: ${insertedOrders} order(s) and ${insertedPayments} payment(s) inserted.`
  )
}

seedOrdersAndPayments()
  .catch((error) => {
    console.error("Failed to seed orders/payments:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await client.close()
  })
