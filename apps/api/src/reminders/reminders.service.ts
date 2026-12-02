import { Injectable, Logger } from "@nestjs/common";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { DbService } from "../db/db.service";

type OverdueControl = {
  id: string;
  code: string;
  title: string;
  due_at: Date;
  owner_email: string | null;
  tenant_id: string;
  tenant_name: string;
};

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly db: DbService) {}

  private mailEnabled(): boolean {
    return (process.env.SMTP_ENABLED ?? "true").toLowerCase() !== "false";
  }

  private getTransporter(): Transporter | null {
    if (!this.mailEnabled()) return null;
    if (this.transporter) return this.transporter;
    const host = process.env.SMTP_HOST ?? "localhost";
    const port = Number(process.env.SMTP_PORT ?? 1025);
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: false,
      tls: { rejectUnauthorized: false },
    });
    return this.transporter;
  }

  async listRecent(tenantId: string, limit = 30) {
    return this.db.withTenant(tenantId, async (client) => {
      const result = await client.query(
        `SELECT r.id, r.kind, r.channel, r.status, r.payload, r.error_message,
                r.created_at, r.sent_at,
                c.code AS control_code, c.title AS control_title
         FROM reminders r
         LEFT JOIN controls c ON c.id = r.control_id
         WHERE r.tenant_id = $1
         ORDER BY r.created_at DESC
         LIMIT $2`,
        [tenantId, limit],
      );
      return {
        reminders: result.rows.map((r) => ({
          id: r.id,
          kind: r.kind,
          channel: r.channel,
          status: r.status,
          payload: r.payload,
          errorMessage: r.error_message,
          control: r.control_code
            ? { code: r.control_code, title: r.control_title }
            : null,
          createdAt: new Date(r.created_at).toISOString(),
          sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
        })),
      };
    });
  }

  async sweepOverdue(tenantId?: string) {
    const overdue = await this.db.pool.query<OverdueControl>(
      `SELECT c.id, c.code, c.title, c.due_at, c.tenant_id,
              u.email AS owner_email, t.name AS tenant_name
       FROM controls c
       JOIN tenants t ON t.id = c.tenant_id
       LEFT JOIN users u ON u.id = c.owner_user_id
       WHERE c.status <> 'done'
         AND c.due_at IS NOT NULL
         AND c.due_at < now()
         AND ($1::uuid IS NULL OR c.tenant_id = $1::uuid)
       ORDER BY c.due_at ASC
       LIMIT 200`,
      [tenantId ?? null],
    );

    const results: Array<{ controlId: string; status: string }> = [];

    for (const control of overdue.rows) {
      const status = await this.sendOverdueReminder(control);
      results.push({ controlId: control.id, status });
    }

    this.logger.log(
      `Overdue reminder sweep: ${results.length} control(s) processed` +
        (tenantId ? ` for tenant ${tenantId}` : ""),
    );
    return { processed: results.length, results };
  }

  private async sendOverdueReminder(control: OverdueControl) {
    const channel =
      this.mailEnabled() && control.owner_email ? "email" : "log";
    const payload = {
      controlCode: control.code,
      controlTitle: control.title,
      dueAt: new Date(control.due_at).toISOString(),
      ownerEmail: control.owner_email,
      tenantName: control.tenant_name,
    };

    return this.db.withTenant(control.tenant_id, async (client) => {
      // Skip if we already reminded this control in the last 24h
      const recent = await client.query(
        `SELECT id FROM reminders
         WHERE tenant_id = $1 AND control_id = $2 AND kind = 'overdue_control'
           AND created_at > now() - interval '24 hours'
         LIMIT 1`,
        [control.tenant_id, control.id],
      );
      if (recent.rows[0]) {
        return "skipped";
      }

      const insert = await client.query<{ id: string }>(
        `INSERT INTO reminders (tenant_id, control_id, kind, channel, status, payload)
         VALUES ($1, $2, 'overdue_control', $3, 'pending', $4::jsonb)
         RETURNING id`,
        [control.tenant_id, control.id, channel, JSON.stringify(payload)],
      );
      const reminderId = insert.rows[0].id;

      try {
        if (channel === "email" && control.owner_email) {
          const transport = this.getTransporter();
          if (!transport) {
            throw new Error("SMTP transporter unavailable");
          }
          const from =
            process.env.SMTP_FROM ?? "Aegis Ops <reminders@aegis-ops.local>";
          await transport.sendMail({
            from,
            to: control.owner_email,
            subject: `[Aegis Ops] Overdue control ${control.code}`,
            text: [
              `Tenant: ${control.tenant_name}`,
              `Control: ${control.code} — ${control.title}`,
              `Due: ${new Date(control.due_at).toISOString()}`,
              "",
              "This is a stub reminder from Aegis Ops (Mailhog in local Compose).",
            ].join("\n"),
          });
        } else {
          this.logger.log(
            `Reminder stub (log): ${control.code} overdue for ${control.tenant_name}` +
              (control.owner_email ? ` → ${control.owner_email}` : " (no owner)"),
          );
        }

        await client.query(
          `UPDATE reminders SET status = 'sent', sent_at = now() WHERE id = $1`,
          [reminderId],
        );
        return "sent";
      } catch (err) {
        const message = err instanceof Error ? err.message : "send failed";
        await client.query(
          `UPDATE reminders SET status = 'failed', error_message = $2 WHERE id = $1`,
          [reminderId, message],
        );
        this.logger.warn(`Reminder failed for ${control.code}: ${message}`);
        return "failed";
      }
    });
  }
}
