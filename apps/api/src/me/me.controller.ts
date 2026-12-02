import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { MeService, type AuthUser } from "./me.service";

@Controller("me")
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async getMe(@Req() req: Request) {
    const user = req.user as AuthUser;
    return this.me.syncAndGet(user);
  }
}
