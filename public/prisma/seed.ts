import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Clear existing data
  await prisma.reservation.deleteMany();
  await prisma.warehouseStock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  // Create warehouses
  const [mumbai, delhi, bangalore] = await Promise.all([
    prisma.warehouse.create({
      data: {
        name: "Mumbai Central",
        location: "Mumbai, Maharashtra",
      },
    }),
    prisma.warehouse.create({
      data: {
        name: "Delhi North",
        location: "New Delhi, Delhi",
      },
    }),
    prisma.warehouse.create({
      data: {
        name: "Bangalore Hub",
        location: "Bengaluru, Karnataka",
      },
    }),
  ]);

  console.log("✅ Warehouses created");

  // Create products
  const [shirt, shoes, headphones, watch, bag] = await Promise.all([
    prisma.product.create({
      data: {
        name: "Classic Oxford Shirt",
        description:
          "Premium 100% cotton Oxford shirt with a tailored fit. Available in multiple colors.",
        sku: "SHIRT-001",
        price: 1299.0,
        imageUrl: null,
      },
    }),
    prisma.product.create({
      data: {
        name: "Urban Runner Sneakers",
        description:
          "Lightweight running shoes with memory foam insole and breathable mesh upper.",
        sku: "SHOES-002",
        price: 3499.0,
        imageUrl: null,
      },
    }),
    prisma.product.create({
      data: {
        name: "Wireless Noise-Cancelling Headphones",
        description:
          "40-hour battery, active noise cancellation, foldable design with premium carry case.",
        sku: "AUDIO-003",
        price: 8999.0,
        imageUrl: null,
      },
    }),
    prisma.product.create({
      data: {
        name: "Minimalist Steel Watch",
        description:
          "Swiss movement, sapphire crystal glass, water resistant to 50m. Comes with two straps.",
        sku: "WATCH-004",
        price: 12499.0,
        imageUrl: null,
      },
    }),
    prisma.product.create({
      data: {
        name: "Canvas Tote Bag",
        description:
          "Heavy-duty 12oz canvas, internal zip pocket, reinforced handles. Holds up to 20kg.",
        sku: "BAG-005",
        price: 799.0,
        imageUrl: null,
      },
    }),
  ]);

  console.log("✅ Products created");

  // Create warehouse stock — deliberately low on some to demo 409s
  await prisma.warehouseStock.createMany({
    data: [
      // Classic Oxford Shirt
      { productId: shirt.id, warehouseId: mumbai.id, totalUnits: 15, reservedUnits: 0 },
      { productId: shirt.id, warehouseId: delhi.id, totalUnits: 8, reservedUnits: 0 },
      { productId: shirt.id, warehouseId: bangalore.id, totalUnits: 2, reservedUnits: 0 }, // ← scarce

      // Urban Runner Sneakers
      { productId: shoes.id, warehouseId: mumbai.id, totalUnits: 0, reservedUnits: 0 }, // ← out of stock
      { productId: shoes.id, warehouseId: delhi.id, totalUnits: 5, reservedUnits: 0 },
      { productId: shoes.id, warehouseId: bangalore.id, totalUnits: 12, reservedUnits: 0 },

      // Headphones
      { productId: headphones.id, warehouseId: mumbai.id, totalUnits: 3, reservedUnits: 0 },
      { productId: headphones.id, warehouseId: delhi.id, totalUnits: 1, reservedUnits: 0 }, // ← very scarce
      { productId: headphones.id, warehouseId: bangalore.id, totalUnits: 7, reservedUnits: 0 },

      // Watch
      { productId: watch.id, warehouseId: mumbai.id, totalUnits: 4, reservedUnits: 0 },
      { productId: watch.id, warehouseId: delhi.id, totalUnits: 4, reservedUnits: 0 },
      { productId: watch.id, warehouseId: bangalore.id, totalUnits: 4, reservedUnits: 0 },

      // Tote Bag
      { productId: bag.id, warehouseId: mumbai.id, totalUnits: 25, reservedUnits: 0 },
      { productId: bag.id, warehouseId: delhi.id, totalUnits: 20, reservedUnits: 0 },
      { productId: bag.id, warehouseId: bangalore.id, totalUnits: 1, reservedUnits: 0 }, // ← scarce
    ],
  });

  console.log("✅ Warehouse stock created");
  console.log(`
📦 Seed complete! Here's what's in the database:
  - 3 warehouses (Mumbai, Delhi, Bangalore)
  - 5 products (shirt, shoes, headphones, watch, bag)
  - 15 stock records with varied quantities
  - Some intentionally scarce/zero stock to demo edge cases
  `);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
