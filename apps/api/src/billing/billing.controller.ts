import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { BillingService } from "./billing.service";

type RequestWithRawBody = Request & { rawBody?: Buffer };

@Controller("billing")
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async status(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.billing.getStatus(ctx);
  }

  @Post("checkout")
  @UseGuards(JwtAuthGuard)
  async checkout(
    @Req() req: Request,
    @Body() body: { plan?: string },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.billing.createCheckoutSession(ctx, body.plan ?? "");
  }

  @Post("portal")
  @UseGuards(JwtAuthGuard)
  async portal(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.billing.createPortalSession(ctx);
  }

  /** Stripe CLI / Dashboard webhook — no JWT; verified via stripe-signature. */
  @Post("webhook")
  async webhook(
    @Req() req: RequestWithRawBody,
    @Headers("stripe-signature") signature: string | undefined,
  ) {
    const raw =
      req.rawBody ??
      (Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {})));
    return this.billing.handleWebhook(raw, signature);
  }
}
