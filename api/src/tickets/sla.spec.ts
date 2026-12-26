import { computeFirstResponseDue, computeSlaState } from './sla';

describe('SLA helpers', () => {
  const created = new Date('2026-01-01T00:00:00.000Z');

  it('computes 2h/8h/24h calendar deadlines', () => {
    expect(computeFirstResponseDue(created, 'HIGH').toISOString()).toBe(
      '2026-01-01T02:00:00.000Z',
    );
    expect(computeFirstResponseDue(created, 'MEDIUM').toISOString()).toBe(
      '2026-01-01T08:00:00.000Z',
    );
    expect(computeFirstResponseDue(created, 'LOW').toISOString()).toBe(
      '2026-01-02T00:00:00.000Z',
    );
  });

  it('treats exactly-at-deadline as on time and 1ms after as late', () => {
    const due = computeFirstResponseDue(created, 'HIGH');
    expect(computeSlaState(due, due)).toBe('MET');
    expect(computeSlaState(due, new Date(due.getTime() + 1))).toBe('LATE');
    expect(computeSlaState(due, null, due)).toBe('AWAITING_FIRST_RESPONSE');
    expect(
      computeSlaState(due, null, new Date(due.getTime() + 1)),
    ).toBe('LATE');
  });
});
