import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import {
  DEFAULT_CONTENT,
  DEFAULT_SETTINGS,
  mergeDefaults,
  type SiteContentData,
  type SiteSettingsData,
} from "./site-defaults";

const CONTENT_KEY = "site-content";
const SETTINGS_KEY = "site-settings";

type Actor = { sub: string; role?: string };

@Injectable()
export class ContentService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private async readDoc(key: string) {
    return this.prisma.siteContent.findUnique({ where: { key } });
  }

  async getContent(): Promise<SiteContentData> {
    const doc = await this.readDoc(CONTENT_KEY);
    return mergeDefaults(DEFAULT_CONTENT, doc?.value);
  }

  async saveContent(payload: unknown, actor: Actor): Promise<SiteContentData> {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new BadRequestException("Konten tidak valid");
    }
    const before = await this.readDoc(CONTENT_KEY);
    const value = mergeDefaults(DEFAULT_CONTENT, payload);
    const saved = await this.prisma.siteContent.upsert({
      where: { key: CONTENT_KEY },
      create: { key: CONTENT_KEY, value: value as any, updatedBy: actor.sub },
      update: { value: value as any, updatedBy: actor.sub },
    });
    await this.audit.log({
      actorId: actor.sub,
      action: "SITE_CONTENT_UPDATE",
      objectType: "SiteContent",
      objectId: CONTENT_KEY,
      oldValue: (before?.value ?? null) as any,
      newValue: saved.value as any,
    });
    return mergeDefaults(DEFAULT_CONTENT, saved.value);
  }

  async getSettings(): Promise<SiteSettingsData> {
    const doc = await this.readDoc(SETTINGS_KEY);
    return mergeDefaults(DEFAULT_SETTINGS, doc?.value);
  }

  async saveSettings(payload: unknown, actor: Actor): Promise<SiteSettingsData> {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new BadRequestException("Pengaturan tidak valid");
    }
    const raw = payload as Record<string, unknown>;
    const value = mergeDefaults(DEFAULT_SETTINGS, raw);
    for (const [key, val] of Object.entries(value)) {
      if (typeof val !== "string") {
        throw new BadRequestException(`Nilai pengaturan ${key} harus berupa teks`);
      }
    }
    const before = await this.readDoc(SETTINGS_KEY);
    const saved = await this.prisma.siteContent.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, value: value as any, updatedBy: actor.sub },
      update: { value: value as any, updatedBy: actor.sub },
    });
    await this.audit.log({
      actorId: actor.sub,
      action: "SITE_SETTINGS_UPDATE",
      objectType: "SiteContent",
      objectId: SETTINGS_KEY,
      oldValue: (before?.value ?? null) as any,
      newValue: saved.value as any,
    });
    return mergeDefaults(DEFAULT_SETTINGS, saved.value);
  }
}
