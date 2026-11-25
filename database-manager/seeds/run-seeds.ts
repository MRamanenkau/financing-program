import { prisma } from '../prisma';
import { createLocalFixture } from './create-local-fixture/create-local-fixture.seed';
import { creteUsers } from './create-users/create-users.seed';

async function main(): Promise<void> {
  // eslint-disable-next-line no-console
  console.log(`Seeding in env: ${process.env.NODE_ENV}...`);

  if ((process.env.NODE_ENV ?? 'development') === 'production') {
    return;
  }

  await createLocalFixture();
  await creteUsers();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e: unknown) => {
    // eslint-disable-next-line no-console
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
