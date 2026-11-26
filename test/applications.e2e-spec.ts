import request from 'supertest';

import { LetterKind } from '../database-manager/generated/client';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { app, server } from './setup/bootstrap.app';
import { type DataBody, type ErrorBody } from './utils/response.types';

const LOGIN_URL = '/api/v1/auth/login';
const APPLICATIONS_URL = '/api/v1/applications';
const FIXTURE_ID = 'local-fixture';
const USER4_EMAIL = 'user4@example.com';
const USER5_EMAIL = 'user5@example.com';

type AmountBody = { currency: string; minor: number };

type ListBody = DataBody<{
  items: {
    amount: AmountBody;
    applicationId: string;
    invoiceId: string;
    programId: string;
    reservationId: null | string;
    status: string;
  }[];
}>;

type SubmitBody = DataBody<{
  amount: AmountBody;
  applicationId: string;
  invoiceId: string;
  programId: string;
  status: string;
}>;

type TokenBody = DataBody<{ accessToken: string; expiresIn: number }>;

const submitUrl = (programId: string): string => `/api/v1/programs/${programId}/reservations`;

describe('Applications API (e2e)', () => {
  let accessToken: string;
  let otherToken: string;
  let userId: string;
  let otherUserId: string;
  let prisma: PrismaService;
  const createdApplicationIds: string[] = [];
  const createdInvoiceIds: string[] = [];
  const createdIdempotencyKeys: { key: string; userId: string }[] = [];

  const trackSuccess = (body: SubmitBody['data'], key: string, ownerId: string): void => {
    createdApplicationIds.push(body.applicationId);
    createdInvoiceIds.push(body.invoiceId);
    createdIdempotencyKeys.push({ key, userId: ownerId });
  };

  const trackRefusalKey = (key: string, ownerId: string): void => {
    createdIdempotencyKeys.push({ key, userId: ownerId });
  };

  beforeAll(async () => {
    prisma = app.get(PrismaService);

    const login = await request(server).post(LOGIN_URL).send({ email: USER4_EMAIL });
    expect(login.status).toBe(200);
    accessToken = (login.body as TokenBody).data.accessToken;

    const me = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    userId = (me.body as DataBody<{ userId: string }>).data.userId;

    const otherLogin = await request(server).post(LOGIN_URL).send({ email: USER5_EMAIL });
    expect(otherLogin.status).toBe(200);
    otherToken = (otherLogin.body as TokenBody).data.accessToken;

    const otherMe = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${otherToken}`);
    expect(otherMe.status).toBe(200);
    otherUserId = (otherMe.body as DataBody<{ userId: string }>).data.userId;
  });

  afterAll(async () => {
    if (createdApplicationIds.length > 0) {
      await prisma.outboxLetter.deleteMany({
        where: { applicationId: { in: createdApplicationIds } },
      });
    }
    for (const entry of createdIdempotencyKeys) {
      await prisma.applicationIdempotency.deleteMany({
        where: { idempotencyKey: entry.key, userId: entry.userId },
      });
    }
    if (createdInvoiceIds.length > 0) {
      await prisma.invoiceOccupancy.deleteMany({
        where: { invoiceId: { in: createdInvoiceIds } },
      });
    }
    if (createdApplicationIds.length > 0) {
      await prisma.application.deleteMany({
        where: { id: { in: createdApplicationIds } },
      });
    }
  });

  describe('negative cases', () => {
    it('returns 401 without a Bearer token', async () => {
      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Idempotency-Key', 'e2e-unauth')
        .send({ amount: { currency: 'USD', minor: 100 }, invoiceId: 'e2e-unauth-inv' });

      expect(res.status).toBe(401);
      expect((res.body as ErrorBody).code).toBe('USER_IS_NOT_AUTHORIZED');
    });

    it('returns 422 when quote is present on the body', async () => {
      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', 'e2e-quote')
        .send({
          amount: { currency: 'USD', minor: 100 },
          invoiceId: 'e2e-quote-inv',
          quote: { rate: '1.0' },
        });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 422 when userId is present on the body', async () => {
      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', 'e2e-userid')
        .send({
          amount: { currency: 'USD', minor: 100 },
          invoiceId: 'e2e-userid-inv',
          userId: 'forged',
        });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 422 for a missing Idempotency-Key', async () => {
      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'USD', minor: 100 }, invoiceId: 'e2e-missing-key' });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 422 for an unsupported currency and does not store a snapshot', async () => {
      const key = 'e2e-bad-currency';
      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send({ amount: { currency: 'GBP', minor: 100 }, invoiceId: 'e2e-bad-currency-inv' });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('CURRENCY_UNSUPPORTED');

      const snapshot = await prisma.applicationIdempotency.findUnique({
        where: {
          // eslint-disable-next-line camelcase -- Prisma compound unique
          userId_idempotencyKey: { idempotencyKey: key, userId },
        },
      });
      expect(snapshot).toBeNull();
    });

    it('stores PROGRAM_NOT_FOUND and replays it', async () => {
      const key = 'e2e-unknown-program';
      const body = { amount: { currency: 'USD', minor: 100 }, invoiceId: 'e2e-unknown-program-inv' };

      const first = await request(server)
        .post(submitUrl('does-not-exist'))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(first.status).toBe(404);
      expect((first.body as ErrorBody).code).toBe('PROGRAM_NOT_FOUND');
      trackRefusalKey(key, userId);

      const second = await request(server)
        .post(submitUrl('does-not-exist'))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(second.status).toBe(404);
      expect(second.body).toEqual(first.body);
    });

    it('stores AMOUNT_NOT_POSITIVE for zero and replays it', async () => {
      const key = 'e2e-zero-amount';
      const body = { amount: { currency: 'USD', minor: 0 }, invoiceId: 'e2e-zero-amount-inv' };

      const first = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(first.status).toBe(422);
      expect((first.body as ErrorBody).code).toBe('AMOUNT_NOT_POSITIVE');
      trackRefusalKey(key, userId);

      const second = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(second.status).toBe(422);
      expect(second.body).toEqual(first.body);
    });

    it('returns 409 when the invoice is already occupied', async () => {
      const firstKey = 'e2e-occupy-1';
      const secondKey = 'e2e-occupy-2';
      const invoiceId = 'e2e-occupy-inv';
      const body = { amount: { currency: 'USD', minor: 1000 }, invoiceId };

      const first = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', firstKey)
        .send(body);

      expect(first.status).toBe(201);
      trackSuccess((first.body as SubmitBody).data, firstKey, userId);

      const second = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', secondKey)
        .send(body);

      expect(second.status).toBe(409);
      expect((second.body as ErrorBody).code).toBe('INVOICE_ALREADY_RESERVED');
      trackRefusalKey(secondKey, userId);
    });

    it('under concurrency two submits for one invoice leave a single occupancy', async () => {
      const firstKey = 'e2e-occupy-race-1';
      const secondKey = 'e2e-occupy-race-2';
      const invoiceId = 'e2e-occupy-race-inv';
      const body = { amount: { currency: 'USD', minor: 1000 }, invoiceId };

      const [first, second] = await Promise.all([
        request(server)
          .post(submitUrl(FIXTURE_ID))
          .set('Authorization', `Bearer ${accessToken}`)
          .set('Idempotency-Key', firstKey)
          .send(body),
        request(server)
          .post(submitUrl(FIXTURE_ID))
          .set('Authorization', `Bearer ${accessToken}`)
          .set('Idempotency-Key', secondKey)
          .send(body),
      ]);

      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([201, 409]);

      const success = first.status === 201 ? first : second;
      const refused = first.status === 409 ? first : second;
      expect((refused.body as ErrorBody).code).toBe('INVOICE_ALREADY_RESERVED');

      trackSuccess((success.body as SubmitBody).data, first.status === 201 ? firstKey : secondKey, userId);
      trackRefusalKey(first.status === 409 ? firstKey : secondKey, userId);

      const occupancy = await prisma.invoiceOccupancy.findMany({
        where: { invoiceId },
      });
      expect(occupancy).toHaveLength(1);
      expect(occupancy[0]?.applicationId).toBe((success.body as SubmitBody).data.applicationId);
    });

    it('returns 409 when the same key is reused with a different body', async () => {
      const key = 'e2e-reuse-diff';
      const first = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send({ amount: { currency: 'USD', minor: 2000 }, invoiceId: 'e2e-reuse-inv-a' });

      expect(first.status).toBe(201);
      trackSuccess((first.body as SubmitBody).data, key, userId);

      const second = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send({ amount: { currency: 'USD', minor: 2000 }, invoiceId: 'e2e-reuse-inv-b' });

      expect(second.status).toBe(409);
      expect((second.body as ErrorBody).code).toBe('IDEMPOTENCY_KEY_REUSED');
    });
  });

  describe('positive cases', () => {
    it('submits a pending application without moving reserved or available', async () => {
      const key = 'e2e-submit-ok';
      const invoiceId = 'e2e-submit-ok-inv';
      const before = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });

      const res = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send({ amount: { currency: 'USD', minor: 5_000 }, invoiceId });

      expect(res.status).toBe(201);
      const data = (res.body as SubmitBody).data;
      expect(data).toEqual({
        amount: { currency: 'USD', minor: 5_000 },
        applicationId: expect.any(String) as string,
        invoiceId,
        programId: FIXTURE_ID,
        status: 'pending_for_approval',
      });
      expect(data).not.toHaveProperty('available');
      trackSuccess(data, key, userId);

      const after = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      expect(after.reservedMinor).toBe(before.reservedMinor);
      expect(after.availableMinor).toBe(before.availableMinor);

      const letter = await prisma.outboxLetter.findUnique({
        where: { applicationId: data.applicationId },
      });
      expect(letter).toMatchObject({
        causeId: key,
        kind: LetterKind.application,
        publishedAt: null,
        userId,
      });
    });

    it('under concurrency two submits for different invoices stay pending without moving reserved', async () => {
      const firstKey = 'e2e-submit-race-a';
      const secondKey = 'e2e-submit-race-b';
      const invoiceA = 'e2e-submit-race-inv-a';
      const invoiceB = 'e2e-submit-race-inv-b';
      const before = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });

      const [first, second] = await Promise.all([
        request(server)
          .post(submitUrl(FIXTURE_ID))
          .set('Authorization', `Bearer ${accessToken}`)
          .set('Idempotency-Key', firstKey)
          .send({ amount: { currency: 'USD', minor: 1_000 }, invoiceId: invoiceA }),
        request(server)
          .post(submitUrl(FIXTURE_ID))
          .set('Authorization', `Bearer ${accessToken}`)
          .set('Idempotency-Key', secondKey)
          .send({ amount: { currency: 'USD', minor: 1_000 }, invoiceId: invoiceB }),
      ]);

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      trackSuccess((first.body as SubmitBody).data, firstKey, userId);
      trackSuccess((second.body as SubmitBody).data, secondKey, userId);

      expect((first.body as SubmitBody).data.status).toBe('pending_for_approval');
      expect((second.body as SubmitBody).data.status).toBe('pending_for_approval');

      const after = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      expect(after.reservedMinor).toBe(before.reservedMinor);
      expect(after.availableMinor).toBe(before.availableMinor);
    });

    it('replays the original success body and status for the same key and body', async () => {
      const key = 'e2e-replay-ok';
      const body = { amount: { currency: 'USD', minor: 7_000 }, invoiceId: 'e2e-replay-ok-inv' };

      const first = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(first.status).toBe(201);
      trackSuccess((first.body as SubmitBody).data, key, userId);

      const second = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', key)
        .send(body);

      expect(second.status).toBe(201);
      expect(second.body).toEqual(first.body);
    });

    it('lists only the caller applications with reservationId null while pending', async () => {
      const ownKey = 'e2e-list-own';
      const otherKey = 'e2e-list-other';

      const own = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', ownKey)
        .send({ amount: { currency: 'USD', minor: 3000 }, invoiceId: 'e2e-list-own-inv' });
      expect(own.status).toBe(201);
      trackSuccess((own.body as SubmitBody).data, ownKey, userId);

      const other = await request(server)
        .post(submitUrl(FIXTURE_ID))
        .set('Authorization', `Bearer ${otherToken}`)
        .set('Idempotency-Key', otherKey)
        .send({ amount: { currency: 'USD', minor: 3000 }, invoiceId: 'e2e-list-other-inv' });
      expect(other.status).toBe(201);
      trackSuccess((other.body as SubmitBody).data, otherKey, otherUserId);

      const list = await request(server).get(APPLICATIONS_URL).set('Authorization', `Bearer ${accessToken}`);

      expect(list.status).toBe(200);
      const items = (list.body as ListBody).data.items;
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.applicationId !== (other.body as SubmitBody).data.applicationId)).toBe(true);
      expect(items.some((item) => item.applicationId === (own.body as SubmitBody).data.applicationId)).toBe(true);

      const ownItem = items.find((item) => item.applicationId === (own.body as SubmitBody).data.applicationId);
      expect(ownItem?.reservationId).toBeNull();
      expect(ownItem?.status).toBe('pending_for_approval');
    });
  });
});
