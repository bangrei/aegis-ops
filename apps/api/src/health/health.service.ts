import { Injectable } from "@nestjs/common";
import Redis from "ioredis";
import { DbService } from "../db/db.service";

@Injectable()
export class HealthService {
  private redis: Redis;

  constructor(private readonly db: DbService) {
    this.redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
  }

  async check() {
    let postgres: "ok" | "error" = "error";
    let redis: "ok" | "error" = "error";

    try {
      postgres = (await this.db.ping()) ? "ok" : "error";
    } catch {
      postgres = "error";
    }

    try {
      if (this.redis.status !== "ready") {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      redis = pong === "PONG" ? "ok" : "error";
    } catch {
      redis = "error";
    }

    const status = postgres === "ok" && redis === "ok" ? "ok" : "degraded";
    return {
      status,
      postgres,
      redis,
      timestamp: new Date().toISOString(),
    };
  }
}
