import type { Role } from '../generated/prisma/enums';

/** Identity resolved from the DB on every protected request (never from client input). */
export interface CurrentUser {
  id: number;
  companyId: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export function toCurrentUser(user: {
  id: number;
  companyId: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}): CurrentUser {
  return {
    id: user.id,
    companyId: user.companyId,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
  };
}
