import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Query,
  UseGuards,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { JadwalTambahanService } from "./jadwal-tambahan.service";
import {
  CreateJadwalTambahanDto,
  SetujuiJadwalTambahanDto,
  TolakJadwalTambahanDto,
} from "./dto/jadwal-tambahan.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("jadwal-tambahan")
@UseGuards(JwtAuthGuard, RolesGuard)
export class JadwalTambahanController {
  constructor(private svc: JadwalTambahanService) {}

  @Get()
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR", "ASISTEN_DOSEN")
  findAll(@Query() q: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.svc.findAll(q, {
      sub: user.sub,
      role: user.role,
      nama: user.nama,
    });
  }

  @Post()
  @Roles("ADMIN_SYSTEM", "INSTRUKTUR", "ASISTEN_DOSEN")
  create(@Body() body: CreateJadwalTambahanDto, @Query() q: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.svc.create(
      body,
      {
        sub: user.sub,
        role: user.role,
        nama: user.nama,
      },
      q.periodeId,
    );
  }

  @Patch(":id/setujui")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  setujui(
    @Param("id") id: string,
    @Body() body: SetujuiJadwalTambahanDto,
    @Req() req: Request,
  ) {
    return this.svc.setujui(id, body.catatan, (req as any).user.sub);
  }

  @Patch(":id/tolak")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  tolak(
    @Param("id") id: string,
    @Body() body: TolakJadwalTambahanDto,
    @Req() req: Request,
  ) {
    return this.svc.tolak(id, body.alasan, (req as any).user.sub);
  }
}
