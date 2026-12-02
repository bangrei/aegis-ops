import "express";

declare global {
  namespace Express {
    interface User {
      sub: string;
      email?: string;
      username?: string;
      name?: string;
      givenName?: string;
      familyName?: string;
      roles: string[];
      tenantId?: string;
    }
  }
}

export {};
