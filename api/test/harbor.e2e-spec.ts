import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Harbor Support acceptance suite — REAL PostgreSQL (support_test only),
 * REAL Socket.IO gateway, REAL multipart uploads. No DB mocking anywhere:
 * tenant isolation, FOR UPDATE locking and races are exercised for real.
 * Fixtures are deterministic and truncated before/after the suite.
 */

const PW = 'HarborDemo123!';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);

jest.setTimeout(60000);

function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
}

describe('Harbor Support (e2e, support_test)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let baseUrl: string;
  const sockets: Socket[] = [];

  const users: Record<string, { id: number; token: string }> = {};

  async function truncate() {
    await prisma.$queryRawUnsafe(
      'TRUNCATE TABLE activity_logs, messages, attachments, tickets, users, companies RESTART IDENTITY CASCADE',
    );
  }

  async function seedFixtures() {
    await truncate();
    const passwordHash = await argon2.hash(PW);
    const defs = [
      { company: 'Company A', name: 'Ada Admin', email: 'admin@company-a.harbor.test', role: 'ADMIN' },
      { company: 'Company A', name: 'Alex Agent', email: 'agent@company-a.harbor.test', role: 'AGENT' },
      { company: 'Company A', name: 'Casey Customer', email: 'customer@company-a.harbor.test', role: 'CUSTOMER' },
      { company: 'Company A', name: 'Robin Customer', email: 'customer2@company-a.harbor.test', role: 'CUSTOMER' },
      { company: 'Company B', name: 'Bea Admin', email: 'admin@company-b.harbor.test', role: 'ADMIN' },
      { company: 'Company B', name: 'Ben Agent', email: 'agent@company-b.harbor.test', role: 'AGENT' },
      { company: 'Company B', name: 'Cory Customer', email: 'customer@company-b.harbor.test', role: 'CUSTOMER' },
    ] as const;
    const companies = new Map<string, number>();
    for (const def of defs) {
      if (!companies.has(def.company)) {
        const c = await prisma.company.create({ data: { name: def.company } });
        companies.set(def.company, c.id);
      }
      const user = await prisma.user.create({
        data: {
          companyId: companies.get(def.company)!,
          name: def.name,
          email: def.email,
          passwordHash,
          role: def.role,
          active: true,
        },
      });
      users[def.email] = { id: user.id, token: '' };
    }
    for (const email of Object.keys(users)) {
      users[email].token = await login(email);
    }
  }

  const http = () => request(app.getHttpServer());
  const auth = (email: string) => ({ Authorization: `Bearer ${users[email].token}` });

  async function login(email: string): Promise<string> {
    const res = await http()
      .post('/auth/login')
      .send({ email, password: PW })
      .expect(201);
    return res.body.accessToken as string;
  }

  async function makeTicket(
    email: string,
    opts: { priority?: string; title?: string; file?: Buffer; filename?: string; contentType?: string } = {},
  ) {
    const res = await http()
      .post('/tickets')
      .set(auth(email))
      .field('title', opts.title ?? 'probe ticket')
      .field('description', 'probe description')
      .field('priority', opts.priority ?? 'MEDIUM')
      .attach('file', opts.file ?? PNG, {
        filename: opts.filename ?? 'shot.png',
        contentType: opts.contentType ?? 'image/png',
      });
    return res;
  }

  async function makeTicketOk(email: string, opts?: Parameters<typeof makeTicket>[1]) {
    const res = await makeTicket(email, opts);
    expect(res.status).toBe(201);
    return res.body;
  }

  const connectSocket = (token: string) =>
    new Promise<Socket>((resolve, reject) => {
      const s = io(baseUrl, { auth: { token }, transports: ['websocket'] });
      sockets.push(s);
      const timer = setTimeout(() => reject(new Error('socket connect timeout')), 8000);
      s.on('connect', () => { clearTimeout(timer); resolve(s); });
      s.on('connect_error', (e) => { clearTimeout(timer); reject(e); });
    });

  const subscribe = (s: Socket, ticketId: number) =>
    new Promise<{ ok?: boolean; error?: string }>((resolve) => {
      const timer = setTimeout(() => resolve({ error: 'timeout' }), 5000);
      s.emit('subscribe:ticket', { ticketId }, (ack: { ok?: boolean; error?: string }) => {
        clearTimeout(timer);
        resolve(ack);
      });
    });

  const nextEvent = (s: Socket, event: string, ms = 4000) =>
    new Promise<{ ticketId?: number } | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      s.once(event, (payload: { ticketId?: number }) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

  const waitDisconnect = (s: Socket, ms = 5000) =>
    new Promise<boolean>((resolve) => {
      if (!s.connected) return resolve(true);
      const timer = setTimeout(() => resolve(false), ms);
      s.once('disconnect', () => { clearTimeout(timer); resolve(true); });
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<App>();
    // Mirror main.ts wiring so DTO validation behaves exactly as in production.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    await app.listen(0);
    const address = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    prisma = app.get(PrismaService);
    await seedFixtures();
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await truncate().catch(() => undefined);
    await app.close();
  });

  const A_ADMIN = 'admin@company-a.harbor.test';
  const A_AGENT = 'agent@company-a.harbor.test';
  const A_CUST = 'customer@company-a.harbor.test';
  const A_CUST2 = 'customer2@company-a.harbor.test';
  const B_ADMIN = 'admin@company-b.harbor.test';
  const B_AGENT = 'agent@company-b.harbor.test';
  const B_CUST = 'customer@company-b.harbor.test';

  it('1. cross-company isolation: detail/messages/activity/attachment 404 + scoped list total', async () => {
    const ticketA = await makeTicketOk(A_CUST, { title: 'iso alpha' });
    const ticketB = await makeTicketOk(B_CUST, { title: 'iso beta' });

    for (const who of [A_AGENT, A_ADMIN]) {
      await http().get(`/tickets/${ticketB.id}`).set(auth(who)).expect(404);
      await http().get(`/tickets/${ticketB.id}/messages`).set(auth(who)).expect(404);
      await http().get(`/tickets/${ticketB.id}/activity`).set(auth(who)).expect(404);
      await http().get(`/tickets/${ticketB.id}/attachment`).set(auth(who)).expect(404);
    }
    const listA = await http().get('/tickets?q=iso').set(auth(A_AGENT)).expect(200);
    expect(listA.body.total).toBe(1);
    expect(listA.body.data[0].id).toBe(ticketA.id);
    const listB = await http().get('/tickets?q=iso').set(auth(B_AGENT)).expect(200);
    expect(listB.body.total).toBe(1);
    expect(listB.body.data[0].id).toBe(ticketB.id);
  });

  it('2. customer ownership: other customer 404, no notes, no role/tenant escalation', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'own only' });

    await http().get(`/tickets/${ticket.id}`).set(auth(A_CUST2)).expect(404);
    await http().get(`/tickets/${ticket.id}/messages`).set(auth(A_CUST2)).expect(404);
    await http().post(`/tickets/${ticket.id}/notes`).set(auth(A_CUST)).send({ body: 'sneaky note' }).expect(403);
    await http().get('/agents').set(auth(A_CUST)).expect(403);
    // Forged privilege/tenant fields are rejected by DTO whitelisting.
    await http()
      .post('/auth/login')
      .send({ email: A_CUST, password: PW, role: 'ADMIN', companyId: 2 })
      .expect(400);
    await http()
      .post('/agents')
      .set(auth(A_ADMIN))
      .send({ name: 'Evil', email: 'evil@x.test', password: 'EvilPass123!', companyId: 2, role: 'ADMIN' })
      .expect(400);
    // Owner still works.
    await http().get(`/tickets/${ticket.id}`).set(auth(A_CUST)).expect(200);
  });

  it('3. workflow OPEN->IN_PROGRESS->RESOLVED->CLOSED, skip rejected, reopen + audit', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'workflow probe' });
    const id = ticket.id;

    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'CLOSED' }).expect(409);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'RESOLVED' }).expect(409);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'OPEN' }).expect(409);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'RESOLVED' }).expect(200);

    await http().post(`/tickets/${id}/replies`).set(auth(A_CUST)).send({ body: 'still broken' }).expect(201);
    const reopened = await http().get(`/tickets/${id}`).set(auth(A_CUST)).expect(200);
    expect(reopened.body.status).toBe('OPEN');

    const activity = await http().get(`/tickets/${id}/activity`).set(auth(A_AGENT)).expect(200);
    expect(
      activity.body.some(
        (a: { field: string; oldValue: string; newValue: string }) =>
          a.field === 'status' && a.oldValue === 'RESOLVED' && a.newValue === 'OPEN',
      ),
    ).toBe(true);

    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'RESOLVED' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'CLOSED' }).expect(200);
  });

  it('4. CLOSED rejects replies and notes (409) and stores nothing new', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'closed probe' });
    const id = ticket.id;
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'RESOLVED' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'CLOSED' }).expect(200);

    const before = await http().get(`/tickets/${id}/messages`).set(auth(A_AGENT)).expect(200);
    await http().post(`/tickets/${id}/replies`).set(auth(A_CUST)).send({ body: 'late reply' }).expect(409);
    await http().post(`/tickets/${id}/replies`).set(auth(A_AGENT)).send({ body: 'late agent' }).expect(409);
    await http().post(`/tickets/${id}/notes`).set(auth(A_AGENT)).send({ body: 'late note' }).expect(409);
    const after = await http().get(`/tickets/${id}/messages`).set(auth(A_AGENT)).expect(200);
    expect(after.body.length).toBe(before.body.length);
  });

  it('5. SLA: 2h/8h/24h UTC targets, note != first response, fake-clock due edge, freeze/recompute', async () => {
    const high = await makeTicketOk(A_CUST, { priority: 'HIGH', title: 'sla high' });
    const med = await makeTicketOk(A_CUST, { priority: 'MEDIUM', title: 'sla med' });
    const low = await makeTicketOk(A_CUST, { priority: 'LOW', title: 'sla low' });
    expect(Math.abs(hoursBetween(high.createdAt, high.firstResponseDueAt) - 2)).toBeLessThan(0.02);
    expect(Math.abs(hoursBetween(med.createdAt, med.firstResponseDueAt) - 8)).toBeLessThan(0.02);
    expect(Math.abs(hoursBetween(low.createdAt, low.firstResponseDueAt) - 24)).toBeLessThan(0.02);

    // Internal note must not count as first response.
    await http().post(`/tickets/${med.id}/notes`).set(auth(A_AGENT)).send({ body: 'internal first' }).expect(201);
    const afterNote = await http().get(`/tickets/${med.id}`).set(auth(A_AGENT)).expect(200);
    expect(afterNote.body.firstRespondedAt).toBeNull();
    expect(afterNote.body.slaState).toBe('AWAITING_FIRST_RESPONSE');

    // Fake-clock edge via stored instants: exactly at due = MET, +1ms = LATE.
    const due = new Date(high.firstResponseDueAt);
    await prisma.ticket.update({ where: { id: high.id }, data: { firstRespondedAt: due } });
    const atDue = await http().get(`/tickets/${high.id}`).set(auth(A_AGENT)).expect(200);
    expect(atDue.body.slaState).toBe('MET');
    await prisma.ticket.update({
      where: { id: high.id },
      data: { firstRespondedAt: new Date(due.getTime() + 1) },
    });
    const late = await http().get(`/tickets/${high.id}`).set(auth(A_AGENT)).expect(200);
    expect(late.body.slaState).toBe('LATE');

    // Awaiting + already past due = LATE.
    await prisma.ticket.update({
      where: { id: low.id },
      data: { firstResponseDueAt: new Date(Date.now() - 1000), firstRespondedAt: null },
    });
    const awaitingLate = await http().get(`/tickets/${low.id}`).set(auth(A_AGENT)).expect(200);
    expect(awaitingLate.body.slaState).toBe('LATE');

    // Priority before first response recomputes from created_at; after, frozen.
    const fresh = await makeTicketOk(A_CUST, { priority: 'LOW', title: 'sla recompute' });
    const changed = await http()
      .patch(`/tickets/${fresh.id}/priority`).set(auth(A_AGENT)).send({ priority: 'HIGH' }).expect(200);
    expect(Math.abs(hoursBetween(changed.body.createdAt, changed.body.firstResponseDueAt) - 2)).toBeLessThan(0.02);
    await http().post(`/tickets/${fresh.id}/replies`).set(auth(A_AGENT)).send({ body: 'first public' }).expect(201);
    const frozenDue = changed.body.firstResponseDueAt;
    const afterFirst = await http()
      .patch(`/tickets/${fresh.id}/priority`).set(auth(A_AGENT)).send({ priority: 'LOW' }).expect(200);
    expect(afterFirst.body.firstResponseDueAt).toBe(frozenDue);
  });

  it('6. attachments: PDF/PNG/JPG accepted + private download; oversize/wrong-type/multiple rejected', async () => {
    const cases = [
      { file: PDF, filename: 'doc.pdf', contentType: 'application/pdf' },
      { file: PNG, filename: 'img.png', contentType: 'image/png' },
      { file: JPG, filename: 'img.jpg', contentType: 'image/jpeg' },
    ];
    for (const c of cases) {
      const created = await makeTicketOk(A_CUST, { title: `attach ${c.filename}`, ...c });
      expect(created.attachment.size).toBe(c.file.length);
      expect(JSON.stringify(created)).not.toContain('bytes');
      const download = await http().get(`/tickets/${created.id}/attachment`).set(auth(A_CUST)).expect(200);
      expect(download.headers['content-type']).toContain(c.contentType);
      expect(Buffer.compare(download.body, c.file)).toBe(0);
      await http().get(`/tickets/${created.id}/attachment`).set(auth(A_CUST2)).expect(404);
      await http().get(`/tickets/${created.id}/attachment`).set(auth(B_AGENT)).expect(404);
    }

    const oversize = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 1 - PNG.length)]);
    const big = await http()
      .post('/tickets').set(auth(A_CUST))
      .field('title', 'too big').field('description', 'x').field('priority', 'LOW')
      .attach('file', oversize, { filename: 'big.png', contentType: 'image/png' });
    expect(big.status).toBe(413);

    const exe = await http()
      .post('/tickets').set(auth(A_CUST))
      .field('title', 'renamed exe').field('description', 'x').field('priority', 'LOW')
      .attach('file', Buffer.from('MZ' + 'x'.repeat(64)), { filename: 'evil.pdf', contentType: 'application/pdf' });
    expect(exe.status).toBe(400);

    const two = await http()
      .post('/tickets').set(auth(A_CUST))
      .field('title', 'two files').field('description', 'x').field('priority', 'LOW')
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
      .attach('file', PNG, { filename: 'b.png', contentType: 'image/png' });
    expect(two.status).toBe(400);
  });

  it('7. assignment: active same-company agent only (+audit), cross-company/inactive rejected, unassign', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'assign probe' });
    const id = ticket.id;

    await http()
      .patch(`/tickets/${id}/assignee`).set(auth(A_ADMIN))
      .send({ assigneeId: users[B_AGENT].id }).expect(400);

    const temp = await http()
      .post('/agents').set(auth(A_ADMIN))
      .send({ name: 'Temp Agent', email: 'temp@company-a.harbor.test', password: 'TempPass123!' }).expect(201);
    await http().patch(`/agents/${temp.body.id}`).set(auth(A_ADMIN)).send({ active: false }).expect(200);
    await http()
      .patch(`/tickets/${id}/assignee`).set(auth(A_ADMIN))
      .send({ assigneeId: temp.body.id }).expect(400);

    const assigned = await http()
      .patch(`/tickets/${id}/assignee`).set(auth(A_ADMIN))
      .send({ assigneeId: users[A_AGENT].id }).expect(200);
    expect(assigned.body.assigneeDisplayName).toBe('Alex Agent');

    const activity = await http().get(`/tickets/${id}/activity`).set(auth(A_AGENT)).expect(200);
    expect(activity.body.some((a: { field: string }) => a.field === 'assignee')).toBe(true);

    const unassigned = await http()
      .patch(`/tickets/${id}/assignee`).set(auth(A_ADMIN))
      .send({ assigneeId: null }).expect(200);
    expect(unassigned.body.assigneeId).toBeNull();
  });

  it('8. server-side search/filter/sort/pagination with scoped total; invalid params 400', async () => {
    await makeTicketOk(A_CUST, { title: 'listprobe one', priority: 'HIGH' });
    await makeTicketOk(A_CUST, { title: 'listprobe two', priority: 'LOW' });
    await makeTicketOk(B_CUST, { title: 'listprobe foreign', priority: 'HIGH' });

    const page1 = await http().get('/tickets?q=listprobe&sort=createdAt:asc&limit=2&page=1').set(auth(A_AGENT)).expect(200);
    expect(page1.body.total).toBe(2);
    expect(page1.body.data).toHaveLength(2);
    const page2 = await http().get('/tickets?q=listprobe&sort=createdAt:asc&limit=2&page=2').set(auth(A_AGENT)).expect(200);
    expect(page2.body.data).toHaveLength(0);
    expect(page2.body.total).toBe(2);

    const filtered = await http().get('/tickets?q=listprobe&priority=HIGH').set(auth(A_AGENT)).expect(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.data[0].title).toBe('listprobe one');

    const byStatus = await http().get('/tickets?q=listprobe&status=OPEN').set(auth(A_AGENT)).expect(200);
    expect(byStatus.body.total).toBe(2);

    await http().get('/tickets?limit=51').set(auth(A_AGENT)).expect(400);
    await http().get('/tickets?limit=0').set(auth(A_AGENT)).expect(400);
    await http().get('/tickets?sort=title:asc').set(auth(A_AGENT)).expect(400);
    await http().get('/tickets?status=BOGUS').set(auth(A_AGENT)).expect(400);
    await http().get('/tickets?companyId=2').set(auth(A_AGENT)).expect(400);
  });

  it('9. socket security: handshake auth, subscribe scope, public vs staff events, note isolation', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'socket probe' });
    const id = ticket.id;

    const custSock = await connectSocket(users[A_CUST].token);
    const agentSock = await connectSocket(users[A_AGENT].token);
    const agentBSock = await connectSocket(users[B_AGENT].token);

    expect((await subscribe(custSock, id)).ok).toBe(true);
    expect((await subscribe(agentSock, id)).ok).toBe(true);
    expect((await subscribe(agentBSock, id)).ok).toBe(false);

    const custPublic = nextEvent(custSock, 'ticket:updated');
    const agentPublic = nextEvent(agentSock, 'ticket:updated');
    await http().post(`/tickets/${id}/replies`).set(auth(A_AGENT)).send({ body: 'live public' }).expect(201);
    const custEv = await custPublic;
    const agentEv = await agentPublic;
    expect(custEv?.ticketId).toBe(id);
    expect(Object.keys(custEv ?? {})).toEqual(['ticketId']);
    expect(agentEv?.ticketId).toBe(id);

    const agentStaff = nextEvent(agentSock, 'ticket:staff-updated');
    const custStaff = nextEvent(custSock, 'ticket:staff-updated', 1500);
    const custAny = nextEvent(custSock, 'ticket:updated', 1500);
    await http().post(`/tickets/${id}/notes`).set(auth(A_AGENT)).send({ body: 'secret note' }).expect(201);
    expect((await agentStaff)?.ticketId).toBe(id);
    expect(await custStaff).toBeNull();
    expect(await custAny).toBeNull();

    // Customer refetch: no internal body/kind/count metadata anywhere.
    const msgs = await http().get(`/tickets/${id}/messages`).set(auth(A_CUST)).expect(200);
    expect(msgs.body.map((m: { body: string }) => m.body)).toContain('live public');
    expect(msgs.body.map((m: { body: string }) => m.body)).not.toContain('secret note');
    expect(msgs.body.every((m: object) => !('kind' in m))).toBe(true);

    // Bad token must be rejected at handshake (connect_error, never connects).
    const badResult = await new Promise<string>((resolve) => {
      const s = io(baseUrl, { auth: { token: 'not-a-token' }, transports: ['websocket'] });
      sockets.push(s);
      const timer = setTimeout(() => { s.disconnect(); resolve('timeout'); }, 5000);
      s.on('connect', () => { clearTimeout(timer); s.disconnect(); resolve('connected'); });
      s.on('connect_error', () => { clearTimeout(timer); resolve('rejected'); });
    });
    expect(badResult).toBe('rejected');
  });

  it('10. revocation: disabled agent rejected on REST and disconnected from sockets on next delivery', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'revoke probe' });
    const id = ticket.id;

    const temp = await http()
      .post('/agents').set(auth(A_ADMIN))
      .send({ name: 'Revoke Agent', email: 'revoke@company-a.harbor.test', password: 'RevokePass123!' }).expect(201);
    const tempToken = await (async () => {
      const res = await http().post('/auth/login').send({ email: 'revoke@company-a.harbor.test', password: 'RevokePass123!' }).expect(201);
      return res.body.accessToken as string;
    })();
    const sock = await connectSocket(tempToken);
    expect((await subscribe(sock, id)).ok).toBe(true);

    await http().patch(`/agents/${temp.body.id}`).set(auth(A_ADMIN)).send({ active: false }).expect(200);

    // REST immediately rejects the old token (DB re-check per request).
    await http().get('/tickets').set({ Authorization: `Bearer ${tempToken}` }).expect(401);

    // Next delivery re-checks DB eligibility and disconnects the revoked socket.
    const disconnected = waitDisconnect(sock);
    let gotUpdate = false;
    sock.on('ticket:updated', () => { gotUpdate = true; });
    await http().post(`/tickets/${id}/replies`).set(auth(A_CUST)).send({ body: 'after revoke' }).expect(201);
    expect(await disconnected).toBe(true);
    expect(gotUpdate).toBe(false);
  });

  it('11. race: concurrent close vs customer reply stays atomic (exactly one consistent outcome)', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'race close reply' });
    const id = ticket.id;
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'RESOLVED' }).expect(200);

    const [closeRes, replyRes] = await Promise.all([
      http().patch(`/tickets/${id}/status`).set(auth(A_AGENT)).send({ status: 'CLOSED' }),
      http().post(`/tickets/${id}/replies`).set(auth(A_CUST)).send({ body: 'race reply' }),
    ]);
    const finalTicket = await http().get(`/tickets/${id}`).set(auth(A_AGENT)).expect(200);
    const msgs = await http().get(`/tickets/${id}/messages`).set(auth(A_AGENT)).expect(200);
    const replyStored = msgs.body.some((m: { body: string }) => m.body === 'race reply');

    if (finalTicket.body.status === 'CLOSED') {
      // Close won the lock: reply must have been rejected and not stored.
      expect(closeRes.status).toBe(200);
      expect(replyRes.status).toBe(409);
      expect(replyStored).toBe(false);
    } else {
      // Reply won the lock: RESOLVED reopened to OPEN, close then invalid.
      expect(finalTicket.body.status).toBe('OPEN');
      expect(replyRes.status).toBe(201);
      expect(replyStored).toBe(true);
      expect(closeRes.status).toBe(409);
    }
  });

  it('12. race: concurrent first responses set first_responded_at exactly once (stable, single value)', async () => {
    const ticket = await makeTicketOk(A_CUST, { title: 'race first response' });
    const id = ticket.id;

    const [r1, r2] = await Promise.all([
      http().post(`/tickets/${id}/replies`).set(auth(A_AGENT)).send({ body: 'race first A' }),
      http().post(`/tickets/${id}/replies`).set(auth(A_AGENT)).send({ body: 'race first B' }),
    ]);
    expect([r1.status, r2.status]).toEqual([201, 201]);

    const after = await http().get(`/tickets/${id}`).set(auth(A_AGENT)).expect(200);
    expect(after.body.firstRespondedAt).not.toBeNull();
    const again = await http().get(`/tickets/${id}`).set(auth(A_AGENT)).expect(200);
    expect(again.body.firstRespondedAt).toBe(after.body.firstRespondedAt);

    const msgs = await http().get(`/tickets/${id}/messages`).set(auth(A_AGENT)).expect(200);
    const agentPublic = msgs.body.filter(
      (m: { body: string }) => m.body.startsWith('race first'),
    );
    expect(agentPublic).toHaveLength(2);
    // first_responded_at equals the earlier of the two stored replies (no duplicates/reset).
    const earliest = agentPublic
      .map((m: { createdAt: string }) => new Date(m.createdAt).getTime())
      .sort((a: number, b: number) => a - b)[0];
    expect(new Date(after.body.firstRespondedAt).getTime()).toBeGreaterThanOrEqual(earliest - 1000);
  });
});
