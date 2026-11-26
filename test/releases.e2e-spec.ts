import request from 'supertest';

import { ApplicationStatus, LetterKind, ReservationStatus } from '../database-manager/generated/client';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { app, server } from './setup/bootstrap.app';
import { type DataBody, type ErrorBody } from './utils/response.types';

const LOGIN_URL = '/api/v1/auth/login';
const FIXTURE_ID = 'local-fixture';
const USER1_EMAIL = 'user1@example.com';
const USER2_EMAIL = 'user2@example.com';

type AmountBody = { currency: string; minor: number };

type SubmitBody = DataBody<{
  amount: AmountBody;
  intent: string;
  invoiceId: string;
  programId: string;
  releaseId: string;
  repaymentId: string;
  reservationId: string;
  status: string;
}>;

type TokenBody = DataBody<{ accessToken: string; expiresIn: number }>;

const releaseUrl = (reservationId: string): string => `/api/v1/reservations/${reservationId}/releases`;

describe('Releases API (e2e)', () => {
  let accessToken: string;
  let otherToken: string;
  let userId: string;
  let prisma: PrismaService;

  const createdReleaseIds: string[] = [];
  const createdRepaymentIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdApplicationIds: string[] = [];

  const trackRelease = (releaseId: string, repaymentId: string): void => {
    createdReleaseIds.push(releaseId);
    createdRepaymentIds.push(repaymentId);
  };

  const trackRefusal = (repaymentId: string): void => {
    createdRepaymentIds.push(repaymentId);
  };

  const seedOpenReservation = async (opts: {
    invoiceCurrency?: string;
    invoiceId: string;
    outstandingInvoiceMinor?: bigint;
    status?: 'closed' | 'open';
  }): Promise<{ applicationId: string; reservationId: string }> => {
    const invoiceCurrency = opts.invoiceCurrency ?? 'EUR';
    const outstandingInvoiceMinor = opts.outstandingInvoiceMinor ?? 20_000_000n;
    const status = opts.status === 'closed' ? ReservationStatus.closed : ReservationStatus.open;

    const application = await prisma.application.create({
      data: {
        amountMinor: 20_000_000n,
        invoiceCurrency,
        invoiceId: opts.invoiceId,
        occurredAt: new Date(),
        programId: FIXTURE_ID,
        status: ApplicationStatus.approved,
        userId,
      },
    });
    createdApplicationIds.push(application.id);

    const reservation = await prisma.reservation.create({
      data: {
        applicationId: application.id,
        causeId: `cause-${opts.invoiceId}`,
        invoiceAmountMinor: 20_000_000n,
        invoiceCurrency,
        invoiceId: opts.invoiceId,
        occurredAt: new Date(),
        outstandingInvoiceMinor,
        outstandingProgramMinor: 20_000_000n,
        programAmountMinor: 20_000_000n,
        programCurrency: 'USD',
        programId: FIXTURE_ID,
        status,
      },
    });
    createdReservationIds.push(reservation.id);

    await prisma.application.update({
      data: { reservationId: reservation.id },
      where: { id: application.id },
    });

    return { applicationId: application.id, reservationId: reservation.id };
  };

  beforeAll(async () => {
    prisma = app.get(PrismaService);

    const login = await request(server).post(LOGIN_URL).send({ email: USER1_EMAIL });
    expect(login.status).toBe(200);
    accessToken = (login.body as TokenBody).data.accessToken;

    const me = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    userId = (me.body as DataBody<{ userId: string }>).data.userId;

    const otherLogin = await request(server).post(LOGIN_URL).send({ email: USER2_EMAIL });
    expect(otherLogin.status).toBe(200);
    otherToken = (otherLogin.body as TokenBody).data.accessToken;
  });

  afterAll(async () => {
    if (createdRepaymentIds.length > 0) {
      await prisma.repaymentAttempt.deleteMany({
        where: { repaymentId: { in: createdRepaymentIds } },
      });
    }
    if (createdReleaseIds.length > 0) {
      await prisma.outboxLetter.deleteMany({
        where: { releaseId: { in: createdReleaseIds } },
      });
      await prisma.release.deleteMany({
        where: { id: { in: createdReleaseIds } },
      });
    }
    if (createdReservationIds.length > 0) {
      await prisma.application.updateMany({
        data: { reservationId: null },
        where: { reservationId: { in: createdReservationIds } },
      });
      await prisma.reservation.deleteMany({
        where: { id: { in: createdReservationIds } },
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
        .post(releaseUrl('550e8400-e29b-41d4-a716-446655440000'))
        .send({ amount: { currency: 'EUR', minor: 100 }, intent: 'repayment', repaymentId: 'e2e-unauth' });

      expect(res.status).toBe(401);
      expect((res.body as ErrorBody).code).toBe('USER_IS_NOT_AUTHORIZED');
    });

    it('returns 422 when rate is present on the body', async () => {
      const res = await request(server)
        .post(releaseUrl('550e8400-e29b-41d4-a716-446655440000'))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          amount: { currency: 'EUR', minor: 100 },
          intent: 'repayment',
          rate: '1.1',
          repaymentId: 'e2e-rate',
        });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns 422 for a non-uuid reservationId', async () => {
      const res = await request(server)
        .post(releaseUrl('not-a-uuid'))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 100 }, intent: 'repayment', repaymentId: 'e2e-bad-uuid' });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('DTO_VALIDATION_ERROR');
    });

    it('returns RESERVATION_NOT_FOUND without storing a snapshot', async () => {
      const repaymentId = 'e2e-unknown-reservation';
      const res = await request(server)
        .post(releaseUrl('550e8400-e29b-41d4-a716-446655440099'))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 100 }, intent: 'repayment', repaymentId });

      expect(res.status).toBe(404);
      expect((res.body as ErrorBody).code).toBe('RESERVATION_NOT_FOUND');

      const snapshot = await prisma.repaymentAttempt.findUnique({ where: { repaymentId } });
      expect(snapshot).toBeNull();
    });

    it('stores AMOUNT_NOT_POSITIVE for a zero cancellation', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-zero-inv' });
      const repaymentId = 'e2e-rel-zero';

      const res = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 0 }, intent: 'cancellation', repaymentId });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('AMOUNT_NOT_POSITIVE');
      trackRefusal(repaymentId);

      const replay = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 0 }, intent: 'cancellation', repaymentId });

      expect(replay.status).toBe(422);
      expect(replay.body).toEqual(res.body);
    });

    it('stores PARTIAL_CANCELLATION when cancellation is below outstanding', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-partial-inv' });
      const repaymentId = 'e2e-rel-partial';

      const res = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 1_000_000 }, intent: 'cancellation', repaymentId });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('PARTIAL_CANCELLATION');
      trackRefusal(repaymentId);
    });

    it('refuses an amount above outstanding without clamping', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-exceeds-inv' });
      const repaymentId = 'e2e-rel-exceeds';

      const res = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 30_000_000 }, intent: 'repayment', repaymentId });

      expect(res.status).toBe(422);
      expect((res.body as ErrorBody).code).toBe('RELEASE_EXCEEDS_OUTSTANDING');
      trackRefusal(repaymentId);

      const reservation = await prisma.reservation.findUniqueOrThrow({
        where: { id: seeded.reservationId },
      });
      expect(reservation.outstandingInvoiceMinor).toBe(20_000_000n);
    });

    it('returns RELEASE_PENDING for a second release while one is pending', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-pending-inv' });
      const firstId = 'e2e-rel-pending-1';
      const secondId = 'e2e-rel-pending-2';

      const first = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 5_000_000 }, intent: 'repayment', repaymentId: firstId });

      expect(first.status).toBe(200);
      trackRelease((first.body as SubmitBody).data.releaseId, firstId);

      const second = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 5_000_000 }, intent: 'repayment', repaymentId: secondId });

      expect(second.status).toBe(409);
      expect((second.body as ErrorBody).code).toBe('RELEASE_PENDING');
      trackRefusal(secondId);
    });

    it('under concurrency one release submit succeeds and the other is RELEASE_PENDING', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-concurrent-inv' });
      const firstId = 'e2e-rel-concurrent-1';
      const secondId = 'e2e-rel-concurrent-2';
      const beforeProgram = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      const beforeReservation = await prisma.reservation.findUniqueOrThrow({
        where: { id: seeded.reservationId },
      });

      const [first, second] = await Promise.all([
        request(server)
          .post(releaseUrl(seeded.reservationId))
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            amount: { currency: 'EUR', minor: 5_000_000 },
            intent: 'repayment',
            repaymentId: firstId,
          }),
        request(server)
          .post(releaseUrl(seeded.reservationId))
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            amount: { currency: 'EUR', minor: 5_000_000 },
            intent: 'repayment',
            repaymentId: secondId,
          }),
      ]);

      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([200, 409]);

      const success = first.status === 200 ? first : second;
      const refused = first.status === 409 ? first : second;
      expect((refused.body as ErrorBody).code).toBe('RELEASE_PENDING');

      const successBody = (success.body as SubmitBody).data;
      trackRelease(successBody.releaseId, successBody.repaymentId);
      trackRefusal(successBody.repaymentId === firstId ? secondId : firstId);

      const pending = await prisma.release.findMany({
        where: { pendingReservationId: seeded.reservationId },
      });
      expect(pending).toHaveLength(1);

      const afterProgram = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      expect(afterProgram.reservedMinor).toBe(beforeProgram.reservedMinor);
      expect(afterProgram.availableMinor).toBe(beforeProgram.availableMinor);

      const afterReservation = await prisma.reservation.findUniqueOrThrow({
        where: { id: seeded.reservationId },
      });
      expect(afterReservation.outstandingInvoiceMinor).toBe(beforeReservation.outstandingInvoiceMinor);
      expect(afterReservation.outstandingProgramMinor).toBe(beforeReservation.outstandingProgramMinor);
    });

    it('returns REPAYMENT_CONFLICT when the same repayment id has a different body', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-conflict-inv' });
      const repaymentId = 'e2e-rel-conflict';

      const first = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 5_000_000 }, intent: 'repayment', repaymentId });

      expect(first.status).toBe(200);
      trackRelease((first.body as SubmitBody).data.releaseId, repaymentId);

      const second = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 6_000_000 }, intent: 'repayment', repaymentId });

      expect(second.status).toBe(409);
      expect((second.body as ErrorBody).code).toBe('REPAYMENT_CONFLICT');
    });
  });

  describe('positive cases', () => {
    it('submits a pending release without moving reserved, available, or outstanding', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-ok-inv' });
      const repaymentId = 'e2e-rel-ok';
      const beforeProgram = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      const beforeReservation = await prisma.reservation.findUniqueOrThrow({
        where: { id: seeded.reservationId },
      });

      const res = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ amount: { currency: 'EUR', minor: 10_000_000 }, intent: 'repayment', repaymentId });

      expect(res.status).toBe(200);
      const body = (res.body as SubmitBody).data;
      expect(body).toEqual({
        amount: { currency: 'EUR', minor: 10_000_000 },
        intent: 'repayment',
        invoiceId: 'e2e-rel-ok-inv',
        programId: FIXTURE_ID,
        releaseId: body.releaseId,
        repaymentId,
        reservationId: seeded.reservationId,
        status: 'pending_for_approval',
      });
      trackRelease(body.releaseId, repaymentId);

      const afterProgram = await prisma.program.findUniqueOrThrow({ where: { id: FIXTURE_ID } });
      expect(afterProgram.reservedMinor).toBe(beforeProgram.reservedMinor);
      expect(afterProgram.availableMinor).toBe(beforeProgram.availableMinor);

      const afterReservation = await prisma.reservation.findUniqueOrThrow({
        where: { id: seeded.reservationId },
      });
      expect(afterReservation.outstandingInvoiceMinor).toBe(beforeReservation.outstandingInvoiceMinor);
      expect(afterReservation.outstandingProgramMinor).toBe(beforeReservation.outstandingProgramMinor);

      const letter = await prisma.outboxLetter.findUniqueOrThrow({
        where: { releaseId: body.releaseId },
      });
      expect(letter.kind).toBe(LetterKind.release);
      expect(letter.causeId).toBe(repaymentId);
      expect(letter.publishedAt).toBeNull();
      expect(letter.userId).toBe(userId);
    });

    it('replays a matching success snapshot at 200', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-replay-inv' });
      const repaymentId = 'e2e-rel-replay';
      const payload = {
        amount: { currency: 'EUR', minor: 4_000_000 },
        intent: 'repayment' as const,
        repaymentId,
      };

      const first = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send(payload);

      expect(first.status).toBe(200);
      trackRelease((first.body as SubmitBody).data.releaseId, repaymentId);

      const second = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${otherToken}`)
        .send(payload);

      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
    });

    it('accepts a full cancellation equal to outstanding', async () => {
      const seeded = await seedOpenReservation({ invoiceId: 'e2e-rel-cancel-inv' });
      const repaymentId = 'e2e-rel-cancel';

      const res = await request(server)
        .post(releaseUrl(seeded.reservationId))
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          amount: { currency: 'EUR', minor: 20_000_000 },
          intent: 'cancellation',
          repaymentId,
        });

      expect(res.status).toBe(200);
      expect((res.body as SubmitBody).data.intent).toBe('cancellation');
      expect((res.body as SubmitBody).data.status).toBe('pending_for_approval');
      trackRelease((res.body as SubmitBody).data.releaseId, repaymentId);
    });
  });
});
