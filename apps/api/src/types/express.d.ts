import "express";

declare global {
  namespace Express {
    interface User {
      sub: string;
      email?: string;
      username?: string;
      roles: string[];
      tenantId?: string;
    }
  }
}

export {};
