// Production-safe demo data: realistic fictional tickets/conversations/notes/activity
// for the already-seeded demo users (run `prisma db seed` first for users/companies).
//
// Safety contract:
// - INSERT-only for tickets it owns. A ticket is identified by (companyId, title)
//   with a deterministic "[Demo] " title prefix; if it already exists the whole
//   subtree (messages/activity) is skipped, so re-runs never duplicate.
// - Never updates/deletes unrelated records, never touches users/companies/passwords.
// - All rows are created in one transaction per ticket with explicit timestamps
//   consistent with TicketsService rules (status chain, agent-only internal notes,
//   first-response = first agent public reply, SLA from sla.ts).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';
import type { Priority, TicketStatus } from '../src/generated/prisma/enums';
import { buildPgPoolConfig } from '../src/prisma/database-pool';
import { computeFirstResponseDue } from '../src/tickets/sla';

type ActorKey = 'customer' | 'agent' | 'admin';
type CompanyKey = 'A' | 'B';

interface DemoMessage {
  author: ActorKey;
  kind: 'PUBLIC' | 'INTERNAL';
  body: string;
  hoursAfterCreate: number;
}

interface DemoActivity {
  actor: ActorKey;
  field: 'status' | 'priority' | 'assignee';
  oldValue: string | null;
  newValue: string | null;
  hoursAfterCreate: number;
}

interface DemoTicket {
  company: CompanyKey;
  customerEmail: string;
  assigneeEmail: string | null; // null = unassigned (only valid while OPEN)
  title: string;
  description: string;
  priority: Priority;
  status: TicketStatus;
  createdHoursAgo: number;
  messages: DemoMessage[];
  activities: DemoActivity[];
}

const COMPANY_A = {
  admin: 'admin@company-a.harbor.test',
  agent: 'agent@company-a.harbor.test',
  customer: 'customer@company-a.harbor.test',
  customer2: 'customer2@company-a.harbor.test',
};
const COMPANY_B = {
  admin: 'admin@company-b.harbor.test',
  agent: 'agent@company-b.harbor.test',
  customer: 'customer@company-b.harbor.test',
};
const COMPANIES: Record<CompanyKey, typeof COMPANY_A | typeof COMPANY_B> = {
  A: COMPANY_A,
  B: COMPANY_B,
};

const DEMO_TICKETS: DemoTicket[] = [
  // ---------------- Company A (8) ----------------
  {
    company: 'A',
    customerEmail: COMPANY_A.customer,
    assigneeEmail: null,
    title: '[Demo] Password reset link expires before I can use it',
    description:
      'Hi, every time I request a password reset the email arrives but the link is already expired by the time I open it. I have tried three times this morning on Chrome. My account email is the one I am writing from. Can you check how long reset links are valid for?',
    priority: 'HIGH',
    status: 'OPEN',
    createdHoursAgo: 2.5,
    messages: [],
    activities: [],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer2,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Question about verifying our company domain',
    description:
      'We are connecting a custom domain for our workspace and the verification TXT record shows as pending after 24 hours. The DNS panel says the record is published. Could you confirm what you are seeing on your side and whether propagation normally takes this long?',
    priority: 'MEDIUM',
    status: 'OPEN',
    createdHoursAgo: 5,
    messages: [
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: customer2 published the TXT record 6h ago per their DNS screenshot. Checking whether our verification job only runs hourly. Not customer-visible yet — waiting to confirm with infra before replying.',
        hoursAfterCreate: 2,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.5 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] API integration returns 500 errors since last deploy',
    description:
      'Our nightly sync started failing right after your deploy yesterday evening. POST /sync returns HTTP 500 and the job aborts, so records in our CRM are now two days out of date. This is blocking month-end reporting. Logs attached in our last message thread from the previous incident for reference.',
    priority: 'HIGH',
    status: 'IN_PROGRESS',
    createdHoursAgo: 30,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Thanks for flagging this, and sorry for the disruption. We can see elevated 500s on the sync endpoint since the deploy and have identified the likely cause in a changed validation rule. A fix is in review now; I will update you within the hour.',
        hoursAfterCreate: 1.5,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Thanks for the quick reply. To help: failures started on records with a null reference field, not on every record. Happy to share a sample payload if that speeds things up.',
        hoursAfterCreate: 3,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'That detail matches what we found — thank you. The validation now rejects the null reference instead of skipping it. The fix is being deployed and we will ask you to re-run the sync once it lands.',
        hoursAfterCreate: 6,
      },
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: root cause is the new non-null validator on referenceId. Rollback was considered but the fix is a one-line guard; deploy window booked. Customer offered a sample payload — not needed unless deploy slips.',
        hoursAfterCreate: 6.5,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.5 },
      { actor: 'admin', field: 'priority', oldValue: 'MEDIUM', newValue: 'HIGH', hoursAfterCreate: 0.75 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 1 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer2,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Dashboard takes over a minute to load on Firefox',
    description:
      'Since Monday the main dashboard spins for over a minute before rendering anything, only in Firefox. Chrome loads in a few seconds. Our team of twelve is all on Firefox, so this is slowing everyone down. No error message, just a blank loading screen.',
    priority: 'MEDIUM',
    status: 'IN_PROGRESS',
    createdHoursAgo: 72,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Sorry you are hitting this. Could you confirm whether the page eventually loads fully, and whether the delay happens on every visit or only the first one of the day? That will help us separate a caching issue from a Firefox-specific rendering problem.',
        hoursAfterCreate: 4,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'It eventually loads, roughly 60–90 seconds, and it happens on every visit and every machine we tried. Console shows a long-running script from your bundle.',
        hoursAfterCreate: 7,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Thank you — that narrows it down. We reproduced a Firefox-only layout loop in one dashboard widget and a fix is being tested. I will post an update here as soon as it reaches production.',
        hoursAfterCreate: 26,
      },
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: likely the resize observer loop in the chart widget under Firefox. Perf ticket PF-418 tracks the fix; ETA next sprint unless it regresses further.',
        hoursAfterCreate: 27,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 1 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 3 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Unable to log in with SSO after Okta certificate rotation',
    description:
      'Since our IT team rotated the Okta signing certificate this morning, our users can no longer sign in via SSO. We get an invalid signature error during login. Existing sessions still work, but anyone who logs out is locked out. This is urgent for our whole team.',
    priority: 'HIGH',
    status: 'RESOLVED',
    createdHoursAgo: 144,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'We are sorry for the lockout. We can confirm the rotated certificate is not yet trusted on our side, which explains the signature errors while existing sessions remain valid. Our team is updating the trusted certificate now.',
        hoursAfterCreate: 1,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Thanks. Our IdP team confirms the new certificate was published yesterday. Roughly 40 users are affected, so please let us know the moment logins work again so they can retry.',
        hoursAfterCreate: 2.5,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Good news: the new certificate is now trusted and we have verified SSO logins end-to-end with a test account. Please ask your team to sign in again and reply here if anyone still sees errors.',
        hoursAfterCreate: 5,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.25 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 0.5 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 5.5 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer2,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Billing question: seats added mid-cycle',
    description:
      'We added five seats in the middle of our billing cycle and the prorated charge on the invoice looks higher than expected. Could you explain how the proration is calculated and confirm the total we will be charged next month at the new seat count?',
    priority: 'LOW',
    status: 'RESOLVED',
    createdHoursAgo: 192,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Happy to explain. Seats added mid-cycle are prorated from the day they are added until the end of the current period. Your invoice covers five seats for the remaining 11 days of the cycle, and next month renews at the full 25-seat price. I have attached a line-by-line breakdown in my previous email as well.',
        hoursAfterCreate: 20,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Thanks, that matches the invoice now that you explain the dates. No further questions.',
        hoursAfterCreate: 26,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 1 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 3 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 30 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Invoice PDF upload fails with a generic error',
    description:
      'When I try to upload an invoice PDF to a ticket I get a generic error and the file never attaches. I tried two different PDFs exported from our accounting tool, both under 1 MB. PNG screenshots upload fine, so it seems specific to PDF files.',
    priority: 'MEDIUM',
    status: 'CLOSED',
    createdHoursAgo: 288,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Thanks for reporting this. We reproduced the failure with PDFs that contain embedded fonts from your accounting export and traced it to our file-validation step. A fix is on its way to production.',
        hoursAfterCreate: 8,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Good to hear it is identified. The same invoice uploaded successfully just now, so the fix seems to be live from my side.',
        hoursAfterCreate: 30,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Great — thanks for confirming. I will mark this resolved; it will auto-close shortly if we do not hear otherwise.',
        hoursAfterCreate: 31,
      },
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: validation regex rejected PDFs with subsetted fonts. Fixed in release 2.14.2; customer confirmed upload works. Closing per confirmation.',
        hoursAfterCreate: 32,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 1 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 2 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 31.5 },
      { actor: 'agent', field: 'status', oldValue: 'RESOLVED', newValue: 'CLOSED', hoursAfterCreate: 80 },
    ],
  },
  {
    company: 'A',
    customerEmail: COMPANY_A.customer2,
    assigneeEmail: COMPANY_A.agent,
    title: '[Demo] Notification emails stopped arriving for ticket updates',
    description:
      'Since updating our mail filters last week, nobody on our side receives the notification emails when a ticket is updated. The tickets themselves update fine in the app. Could you check whether messages are being sent, and from which address so we can whitelist it?',
    priority: 'LOW',
    status: 'CLOSED',
    createdHoursAgo: 360,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'We can see notification emails are being sent successfully from our side, most recently this morning. They originate from notifications@harbor.example — please ask your mail admin to whitelist that sender and check the spam folder for older messages.',
        hoursAfterCreate: 30,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'That was it — the new filter was quarantining them. Notifications are arriving again now. Thanks for pointing us to the sender address.',
        hoursAfterCreate: 50,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 2 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 5 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 55 },
      { actor: 'agent', field: 'status', oldValue: 'RESOLVED', newValue: 'CLOSED', hoursAfterCreate: 120 },
    ],
  },

  // ---------------- Company B (6) ----------------
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: null,
    title: '[Demo] Payment taken twice for this month subscription',
    description:
      'Our card statement shows two identical subscription charges this month, a few minutes apart. We only have one workspace and did not change the plan. Please check whether the duplicate charge will be refunded automatically or whether I need to do something.',
    priority: 'HIGH',
    status: 'OPEN',
    createdHoursAgo: 1,
    messages: [],
    activities: [],
  },
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: COMPANY_B.agent,
    title: '[Demo] Where do I find the account verification link?',
    description:
      'I created an account last week but cannot find the verification email to confirm the address. I checked spam already. Is there a way to resend the verification link from the account settings, or can support trigger it?',
    priority: 'LOW',
    status: 'OPEN',
    createdHoursAgo: 20,
    messages: [
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: verification email was sent but bounced (mailbox full at the time). Will resend once customer replies; also flagged for a resend option in settings (feature request FR-77).',
        hoursAfterCreate: 6,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 1 },
    ],
  },
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: COMPANY_B.agent,
    title: '[Demo] Dashboard blank after login on Safari',
    description:
      'After logging in on Safari the dashboard stays completely blank — no error, no spinner. It works in Chrome. Clearing cache did not help. This started yesterday for everyone on my team who uses Safari.',
    priority: 'MEDIUM',
    status: 'IN_PROGRESS',
    createdHoursAgo: 48,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Sorry about the blank page. We have reports of a Safari-specific rendering issue with a newer dashboard component and are testing a fix. As a workaround, Chrome works normally in the meantime.',
        hoursAfterCreate: 3,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Chrome workaround works for now, but most of my team is on Safari. Any rough ETA for the fix?',
        hoursAfterCreate: 5,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Understood. The fix is in QA today; if it passes we will ship it tonight and I will confirm here immediately after.',
        hoursAfterCreate: 9,
      },
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: Safari 17 drops a CSS cascade layer used by the new shell. Safari team has a polyfill PR; QA ETA today. Do not promise exact time to customer.',
        hoursAfterCreate: 9.5,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.5 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 2 },
    ],
  },
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: COMPANY_B.agent,
    title: '[Demo] Reports page times out during month-end exports',
    description:
      'Exporting our month-end reports now times out after about a minute and downloads nothing. This worked fine last month with the same date range. The export is urgent for closing our books this week.',
    priority: 'HIGH',
    status: 'IN_PROGRESS',
    createdHoursAgo: 96,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'We are investigating the export timeouts now. Early signs point to a slow query introduced in the last release when the date range spans a quarter boundary. I will update you today with a workaround or fix timeline.',
        hoursAfterCreate: 2,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Thanks. Splitting the export into weekly chunks worked as a temporary workaround, but we really need the full-month export for closing.',
        hoursAfterCreate: 6,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Good workaround for now. We have an optimized query in staging that completes your export in under ten seconds; it goes live after tonight’s deploy and I will verify with your date range first thing.',
        hoursAfterCreate: 20,
      },
    ],
    activities: [
      { actor: 'admin', field: 'priority', oldValue: 'LOW', newValue: 'HIGH', hoursAfterCreate: 1 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 1.5 },
    ],
  },
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: COMPANY_B.agent,
    title: '[Demo] Password reset email never arrives',
    description:
      'I requested a password reset twice yesterday and the email never arrived, including in spam. I am locked out of the workspace I administer and have a deadline today. My email address is correct — I still receive other mail at that address.',
    priority: 'MEDIUM',
    status: 'RESOLVED',
    createdHoursAgo: 168,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'We found your reset requests and the outgoing messages were queued but delayed on our mail provider’s side. I have triggered a fresh reset email now; please check your inbox (and spam) in the next few minutes.',
        hoursAfterCreate: 1.5,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'The new email arrived within a minute and I am back in. Thanks for sorting it quickly.',
        hoursAfterCreate: 2,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Glad you are back in. I will mark this resolved — reply here anytime if the reset email issue comes back.',
        hoursAfterCreate: 3,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.5 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 0.75 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 3.5 },
    ],
  },
  {
    company: 'B',
    customerEmail: COMPANY_B.customer,
    assigneeEmail: COMPANY_B.agent,
    title: '[Demo] How do I downgrade our plan at renewal?',
    description:
      'Our team shrank from 15 to 9 people and I would like to downgrade our plan before the next renewal so we stop paying for unused seats. Will the downgrade take effect immediately or from the next cycle, and is a prorated credit applied?',
    priority: 'HIGH',
    status: 'CLOSED',
    createdHoursAgo: 240,
    messages: [
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'You can downgrade from the Billing page at any time. The change takes effect at the next renewal date, and unused prepaid seats are credited against the following invoice. I have also applied the downgrade for you now to save you the steps — please confirm the seat count looks right.',
        hoursAfterCreate: 5,
      },
      {
        author: 'customer',
        kind: 'PUBLIC',
        body: 'Confirmed — 9 seats active and the credit is visible. Thank you.',
        hoursAfterCreate: 8,
      },
      {
        author: 'agent',
        kind: 'PUBLIC',
        body: 'Perfect, thanks for confirming. Closing this one out; reach out if the renewal invoice does not match the credited amount.',
        hoursAfterCreate: 9,
      },
      {
        author: 'agent',
        kind: 'INTERNAL',
        body: 'Internal: downgrade applied manually because self-serve downgrade was still in beta at the time. Credit memo CM-2214 issued. Nothing further pending.',
        hoursAfterCreate: 9.5,
      },
    ],
    activities: [
      { actor: 'admin', field: 'assignee', oldValue: null, newValue: '__AGENT_ID__', hoursAfterCreate: 0.5 },
      { actor: 'agent', field: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS', hoursAfterCreate: 1 },
      { actor: 'agent', field: 'status', oldValue: 'IN_PROGRESS', newValue: 'RESOLVED', hoursAfterCreate: 9.5 },
      { actor: 'agent', field: 'status', oldValue: 'RESOLVED', newValue: 'CLOSED', hoursAfterCreate: 48 },
    ],
  },
];

const HOUR_MS = 60 * 60 * 1000;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const pool = new Pool(buildPgPoolConfig(connectionString));
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const now = new Date();
  const at = (base: Date, hoursAfter: number) => new Date(base.getTime() + hoursAfter * HOUR_MS);

  try {
    // Resolve existing seeded users; fail closed if the base seed has not run.
    const allEmails = new Set<string>();
    for (const spec of DEMO_TICKETS) {
      const c = COMPANIES[spec.company];
      for (const e of Object.values(c)) allEmails.add(e);
    }
    const users = await prisma.user.findMany({
      where: { email: { in: [...allEmails] } },
      select: { id: true, email: true, companyId: true, role: true, active: true },
    });
    const byEmail = new Map(users.map((u) => [u.email, u]));
    const missing = [...allEmails].filter((e) => !byEmail.has(e));
    if (missing.length) {
      throw new Error(
        `Demo users not found (${missing.join(', ')}). Run the base seed first: npx prisma db seed`,
      );
    }
    const actorOf = (spec: DemoTicket, key: ActorKey) => {
      const c = COMPANIES[spec.company];
      const email = key === 'customer' ? spec.customerEmail : key === 'agent' ? c.agent : c.admin;
      const user = byEmail.get(email)!;
      return user;
    };

    let inserted = 0;
    let skipped = 0;
    let messageCount = 0;
    let noteCount = 0;
    let activityCount = 0;

    for (const spec of DEMO_TICKETS) {
      const customer = byEmail.get(spec.customerEmail)!;
      const assignee = spec.assigneeEmail ? byEmail.get(spec.assigneeEmail)! : null;

      // Business-rule assertions before any insert for this ticket.
      if (customer.role !== 'CUSTOMER') throw new Error(`Ticket owner is not a customer: ${spec.customerEmail}`);
      if (assignee && (assignee.role !== 'AGENT' || assignee.companyId !== customer.companyId)) {
        throw new Error(`Assignee must be an active-role agent in the same company: ${spec.assigneeEmail}`);
      }
      if (spec.status !== 'OPEN' && !assignee) {
        throw new Error(`Non-OPEN demo ticket must have an assignee: ${spec.title}`);
      }
      const statusChain = spec.activities.filter((a) => a.field === 'status').map((a) => a.newValue);
      const finalStatus = statusChain.length ? statusChain[statusChain.length - 1] : 'OPEN';
      if (finalStatus !== spec.status) {
        throw new Error(`Status/activity mismatch for "${spec.title}": spec=${spec.status} chain=${finalStatus}`);
      }

      const existing = await prisma.ticket.findFirst({
        where: { companyId: customer.companyId, title: spec.title },
        select: { id: true },
      });
      if (existing) {
        skipped++;
        console.log(`skip (already exists): [Company ${spec.company}] ${spec.title}`);
        continue;
      }

      const createdAt = new Date(now.getTime() - spec.createdHoursAgo * HOUR_MS);
      const sortedMessages = [...spec.messages].sort((a, b) => a.hoursAfterCreate - b.hoursAfterCreate);
      const sortedActivities = [...spec.activities].sort((a, b) => a.hoursAfterCreate - b.hoursAfterCreate);
      const firstAgentPublic = sortedMessages.find((m) => m.author === 'agent' && m.kind === 'PUBLIC');
      const lastEventAt = [
        createdAt,
        ...sortedMessages.map((m) => at(createdAt, m.hoursAfterCreate)),
        ...sortedActivities.map((a) => at(createdAt, a.hoursAfterCreate)),
      ].reduce((a, b) => (a > b ? a : b));

      await actorOf(spec, 'agent'); // resolves/validates actors exist for this company
      await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            companyId: customer.companyId,
            customerId: customer.id,
            assigneeId: assignee?.id ?? null,
            title: spec.title,
            description: spec.description,
            priority: spec.priority,
            status: spec.status,
            firstResponseDueAt: computeFirstResponseDue(createdAt, spec.priority),
            firstRespondedAt: firstAgentPublic ? at(createdAt, firstAgentPublic.hoursAfterCreate) : null,
            createdAt,
            updatedAt: lastEventAt,
          },
        });
        for (const msg of sortedMessages) {
          const author = actorOf(spec, msg.author);
          if (author.companyId !== customer.companyId) {
            throw new Error(`Message author from another company on "${spec.title}"`);
          }
          if (msg.kind === 'INTERNAL' && msg.author !== 'agent') {
            throw new Error(`Internal notes are agent-only per API rules: "${spec.title}"`);
          }
          await tx.message.create({
            data: {
              companyId: customer.companyId,
              ticketId: ticket.id,
              authorId: author.id,
              body: msg.body,
              kind: msg.kind,
              createdAt: at(createdAt, msg.hoursAfterCreate),
            },
          });
        }
        for (const act of sortedActivities) {
          const actor = actorOf(spec, act.actor);
          if (actor.companyId !== customer.companyId) {
            throw new Error(`Activity actor from another company on "${spec.title}"`);
          }
          const newValue =
            act.newValue === '__AGENT_ID__' ? String(assignee!.id) : act.newValue;
          await tx.activityLog.create({
            data: {
              companyId: customer.companyId,
              ticketId: ticket.id,
              actorId: actor.id,
              field: act.field,
              oldValue: act.oldValue,
              newValue,
              createdAt: at(createdAt, act.hoursAfterCreate),
            },
          });
        }
      });

      inserted++;
      messageCount += sortedMessages.filter((m) => m.kind === 'PUBLIC').length;
      noteCount += sortedMessages.filter((m) => m.kind === 'INTERNAL').length;
      activityCount += sortedActivities.length;
      console.log(`insert: [Company ${spec.company}] ${spec.title}`);
    }

    console.log(
      `Demo data complete: ${inserted} tickets inserted, ${skipped} skipped (already existed). ` +
        `Inserted ${messageCount} public messages, ${noteCount} internal notes, ${activityCount} activity logs.`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
