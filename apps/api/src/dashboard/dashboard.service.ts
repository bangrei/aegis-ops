import { Injectable } from "@nestjs/common";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";

@Injectable()
export class DashboardService {
  constructor(private readonly db: DbService) {}

  async coverage(ctx: TenantContext) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const totals = await client.query<{
        total: string;
        done: string;
        overdue: string;
        in_progress: string;
        open: string;
        evidence_needed: string;
      }>(
        `SELECT
           COUNT(*)::text AS total,
           COUNT(*) FILTER (WHERE status = 'done')::text AS done,
           COUNT(*) FILTER (
             WHERE status <> 'done'
               AND due_at IS NOT NULL
               AND due_at < now()
           )::text AS overdue,
           COUNT(*) FILTER (WHERE status = 'in_progress')::text AS in_progress,
           COUNT(*) FILTER (WHERE status = 'open')::text AS open,
           COUNT(*) FILTER (WHERE status = 'evidence_needed')::text AS evidence_needed
         FROM controls
         WHERE tenant_id = $1`,
        [ctx.tenantId],
      );

      const byFramework = await client.query<{
        code: string;
        name: string;
        total: string;
        done: string;
        overdue: string;
      }>(
        `SELECT f.code, f.name,
                COUNT(c.id)::text AS total,
                COUNT(c.id) FILTER (WHERE c.status = 'done')::text AS done,
                COUNT(c.id) FILTER (
                  WHERE c.status <> 'done'
                    AND c.due_at IS NOT NULL
                    AND c.due_at < now()
                )::text AS overdue
         FROM frameworks f
         LEFT JOIN controls c ON c.framework_id = f.id AND c.tenant_id = f.tenant_id
         WHERE f.tenant_id = $1
         GROUP BY f.id, f.code, f.name
         ORDER BY f.code`,
        [ctx.tenantId],
      );

      const t = totals.rows[0];
      const total = Number(t?.total ?? 0);
      const done = Number(t?.done ?? 0);
      const percentComplete =
        total === 0 ? 0 : Math.round((done / total) * 1000) / 10;

      return {
        total,
        done,
        overdue: Number(t?.overdue ?? 0),
        inProgress: Number(t?.in_progress ?? 0),
        open: Number(t?.open ?? 0),
        evidenceNeeded: Number(t?.evidence_needed ?? 0),
        percentComplete,
        byFramework: byFramework.rows.map((f) => {
          const fTotal = Number(f.total);
          const fDone = Number(f.done);
          return {
            code: f.code,
            name: f.name,
            total: fTotal,
            done: fDone,
            overdue: Number(f.overdue),
            percentComplete:
              fTotal === 0 ? 0 : Math.round((fDone / fTotal) * 1000) / 10,
          };
        }),
      };
    });
  }
}
