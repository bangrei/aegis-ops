import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import { memoryStorage } from "multer";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { EvidenceService } from "./evidence.service";

@Controller("evidence")
@UseGuards(JwtAuthGuard)
export class EvidenceController {
  constructor(
    private readonly evidence: EvidenceService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  async list(@Req() req: Request, @Query("controlId") controlId?: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.evidence.list(ctx, controlId);
  }

  @Get(":id")
  async get(@Req() req: Request, @Param("id") id: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.evidence.get(ctx, id);
  }

  @Get(":id/download")
  async download(
    @Req() req: Request,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    const file = await this.evidence.openDownload(ctx, id);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename.replace(/"/g, "")}"`,
    );
    file.stream.pipe(res);
  }

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: {
        fileSize: Number(process.env.EVIDENCE_MAX_BYTES ?? 15 * 1024 * 1024),
      },
    }),
  )
  async upload(
    @Req() req: Request,
    @UploadedFile()
    file: Express.Multer.File | undefined,
    @Body()
    body: {
      title?: string;
      controlId?: string;
      retentionPolicy?: string;
      legalHold?: string;
    },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    if (!file) {
      return this.evidence.createFile(ctx, {
        title: body.title ?? "",
        controlId: body.controlId,
        retentionPolicy: body.retentionPolicy,
        legalHold: body.legalHold === "true",
        file: {
          originalname: "missing",
          mimetype: "application/octet-stream",
          buffer: Buffer.alloc(0),
          size: 0,
        },
      });
    }
    return this.evidence.createFile(ctx, {
      title: body.title?.trim() || file.originalname,
      controlId: body.controlId || undefined,
      retentionPolicy: body.retentionPolicy,
      legalHold: body.legalHold === "true",
      file: {
        originalname: file.originalname,
        mimetype: file.mimetype,
        buffer: file.buffer,
        size: file.size,
      },
    });
  }

  @Post()
  async create(
    @Req() req: Request,
    @Body()
    body: {
      kind: "link" | "note";
      title: string;
      uri?: string;
      controlId?: string;
      retentionPolicy?: string;
      legalHold?: boolean;
    },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.evidence.createLinkOrNote(ctx, body);
  }
}
