import request from 'supertest';

import { ApplicationStatus } from '../database-manager/generated/client';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { app, server } from './setup/bootstrap.app';
import { type DataBody, type ErrorBody } from './utils/response.types';

const LOGIN_URL = '/api/v1/auth/login';
const SEEDED_EMAIL = 'user4@example.com';
const FIXTURE_ID = 'local-fixture';
const AVAILABILITY_URL = `/api/v1/programs/${FIXTURE_ID}/availability`;

type AmountBody = { currency: string; minor: number };

type AvailabilityBody = DataBody<{
  available: AmountBody;
  currency: string;
  limit: AmountBody;
  programId: string;
  reserved: AmountBody;
}>;

type TokenBody = DataBody<{ accessToken: string; expiresIn: number }>;

const fixtureAvailability = {
  available: { currency: 'USD', minor: 1_000_000_000 },
  currency: 'USD',
  limit: { currency: 'USD', minor: 1_000_000_000 },
  programId: FIXTURE_ID,
  reserved: { currency: 'USD', minor: 0 },
};

describe('Programs API (e2e)', () => {
  let accessToken: string;
  let prisma: PrismaService;

  beforeAll(async () => {
    prisma = app.get(PrismaService);

    const login = await request(server).post(LOGIN_URL).send({ email: SEEDED_EMAIL });
    expect(login.status).toBe(200);
    accessToken = (login.body as TokenBody).data.accessToken;
  });

  describe('negative cases', () => {
    it('returns 401 without a Bearer token', async () => {
      const res = await request(server).get(AVAILABILITY_URL);

      expect(res.status).toBe(401);
      expect((res.body as ErrorBody).code).toBe('USER_IS_NOT_AUTHORIZED');
    });

    it('returns 401 for a tampered token', async () => {
      const res = await request(server).get(AVAILABILITY_URL).set('Authorization', `Bearer ${accessToken}x`);

      expect(res.status).toBe(401);
      expect((res.body as ErrorBody).code).toBe('USER_IS_NOT_AUTHORIZED');
    });

    it('returns 404 PROGRAM_NOT_FOUND for an unknown program id', async () => {
      const res = await request(server)
        .get('/api/v1/programs/does-not-exist/availability')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(404);
      expect((res.body as ErrorBody).code).toBe('PROGRAM_NOT_FOUND');
      expect((res.body as ErrorBody).details).toEqual({ programId: 'does-not-exist' });
    });

    it('returns 422 for a program id longer than 128 characters', async () => {
      const tooLong = 'a'.repeat(129);
      const res = await request(server)
        .get(`/api/v1/programs/${tooLong}/availability`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 422 for a program id with an ASCII control character', async () => {
      const res = await request(server)
        .get('/api/v1/programs/bad%07id/availability')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 404 for POST, PUT, and PATCH on the program path', async () => {
      const auth = { Authorization: `Bearer ${accessToken}` };

      const post = await request(server).post(`/api/v1/programs/${FIXTURE_ID}`).set(auth).send({});
      const put = await request(server).put(`/api/v1/programs/${FIXTURE_ID}`).set(auth).send({});
      const patch = await request(server).patch(`/api/v1/programs/${FIXTURE_ID}`).set(auth).send({});

      expect(post.status).toBe(404);
      expect(put.status).toBe(404);
      expect(patch.status).toBe(404);
    });
  });

  describe('positive cases', () => {
    it('returns the local-fixture position without appliedRevision', async () => {
      const res = await request(server).get(AVAILABILITY_URL).set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect((res.body as AvailabilityBody).data).toEqual(fixtureAvailability);
      expect((res.body as AvailabilityBody).data).not.toHaveProperty('appliedRevision');
    });

    it('does not change availability when a pending application exists', async () => {
      const application = await prisma.application.create({
        data: {
          amountMinor: 100n,
          invoiceCurrency: 'USD',
          invoiceId: 'e2e-pending-invoice',
          programId: FIXTURE_ID,
          status: ApplicationStatus.pending_for_approval,
          userId: 'e2e-user',
        },
      });

      try {
        const res = await request(server).get(AVAILABILITY_URL).set('Authorization', `Bearer ${accessToken}`);

        expect(res.status).toBe(200);
        expect((res.body as AvailabilityBody).data).toEqual(fixtureAvailability);
      } finally {
        await prisma.application.delete({ where: { id: application.id } });
      }
    });

    it('returns the committed reserved and available after a position update', async () => {
      await prisma.program.update({
        data: {
          availableMinor: 978_400_000n,
          reservedMinor: 21_600_000n,
        },
        where: { id: FIXTURE_ID },
      });

      try {
        const res = await request(server).get(AVAILABILITY_URL).set('Authorization', `Bearer ${accessToken}`);

        expect(res.status).toBe(200);
        expect((res.body as AvailabilityBody).data).toEqual({
          available: { currency: 'USD', minor: 978_400_000 },
          currency: 'USD',
          limit: { currency: 'USD', minor: 1_000_000_000 },
          programId: FIXTURE_ID,
          reserved: { currency: 'USD', minor: 21_600_000 },
        });
      } finally {
        await prisma.program.update({
          data: {
            availableMinor: 1_000_000_000n,
            reservedMinor: 0n,
          },
          where: { id: FIXTURE_ID },
        });
      }
    });
  });
});
