import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { AuthUser } from "../me/me.service";
import { MeService } from "../me/me.service";
import type { TenantRole } from "./roles";

export type TenantContext = {
  auth: AuthUser;
  tenantId: string;
  userId: string;
  role: TenantRole;
  email: string;
};

const WRITE_ROLES: TenantRole[] = ["owner", "admin", "contributor"];

@Injectable()
export class TenantUserService {
  constructor(private readonly me: MeService) {}

  async resolve(auth: AuthUser | undefined): Promise<TenantContext> {
    if (!auth?.sub) {
      throw new UnauthorizedException("Missing authenticated user");
    }
    const synced = await this.me.syncAndGet(auth);
    if (!synced.tenant) {
      throw new ForbiddenException("No tenant membership");
    }
    return {
      auth,
      tenantId: synced.tenant.id,
      userId: synced.user.id,
      role: synced.user.role as TenantRole,
      email: synced.user.email,
    };
  }

  assertCanWrite(ctx: TenantContext) {
    if (!WRITE_ROLES.includes(ctx.role)) {
      throw new ForbiddenException("Auditor role is read-only");
    }
  }
}
