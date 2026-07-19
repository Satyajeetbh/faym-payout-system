import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const username = 'john_doe';

  let user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    user = await prisma.user.create({ data: { username } });
    console.log(`Created user ${user.id}`);
    // create three sales
    const sales = [1, 2, 3].map(() =>
      prisma.sale.create({ data: { brand: 'brand_1', earning: '40.00', user: { connect: { id: user!.id } } } }),
    );
    await Promise.all(sales);
  } else {
    console.log(`User already exists: ${user.id}`);
  }
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
