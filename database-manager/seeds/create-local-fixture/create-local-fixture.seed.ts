import { prisma } from '../../prisma';

export const localFixtureProgram = {
  availableMinor: 1_000_000_000n,
  currency: 'USD',
  id: 'local-fixture',
  limitMinor: 1_000_000_000n,
  reservedMinor: 0n,
} as const;

export async function createLocalFixture(): Promise<void> {
  try {
    await prisma.program.upsert({
      create: {
        availableMinor: localFixtureProgram.availableMinor,
        currency: localFixtureProgram.currency,
        id: localFixtureProgram.id,
        limitMinor: localFixtureProgram.limitMinor,
        reservedMinor: localFixtureProgram.reservedMinor,
      },
      update: {},
      where: { id: localFixtureProgram.id },
    });

    // eslint-disable-next-line no-console
    console.log(`Seeded program ${localFixtureProgram.id}.`);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Seeding error:', error);
    throw error;
  }
}
