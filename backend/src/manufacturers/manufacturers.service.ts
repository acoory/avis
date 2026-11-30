import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../prisma/generated/client.cjs';
import { PrismaService } from '../prisma/prisma.service';
import { CreateManufacturerDto } from './dto/create-manufacturer.dto';
import { UpdateManufacturerDto } from './dto/update-manufacturer.dto';

@Injectable()
export class ManufacturersService {
  constructor(private readonly prisma: PrismaService) {}

  findOptions() {
    return this.prisma.manufacturer.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  findAll() {
    return this.prisma.manufacturer.findMany({
      include: {
        _count: { select: { models: true, repairRules: true, checks: true } },
        rule: true,
        repairRules: {
          include: { repairType: true, vehiclePart: true },
          orderBy: [
            { repairType: { name: 'asc' } },
            { vehiclePart: { displayOrder: 'asc' } },
          ],
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const manufacturer = await this.prisma.manufacturer.findUnique({
      where: { id },
      include: {
        models: { orderBy: { name: 'asc' } },
        rule: true,
        repairRules: {
          include: { repairType: true, vehiclePart: true },
          orderBy: [
            { repairType: { name: 'asc' } },
            { vehiclePart: { displayOrder: 'asc' } },
          ],
        },
      },
    });

    if (!manufacturer) {
      throw new NotFoundException('Manufacturer not found');
    }

    return manufacturer;
  }

  async create(dto: CreateManufacturerDto) {
    const manufacturers = await this.prisma.manufacturer.findMany({
      select: { name: true },
    });
    const normalizedName = this.normalizedName(dto.name);

    if (
      manufacturers.some(
        (manufacturer) =>
          this.normalizedName(manufacturer.name) === normalizedName,
      )
    ) {
      throw new ConflictException('Manufacturer already exists');
    }

    try {
      return await this.prisma.manufacturer.create({ data: dto });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Manufacturer already exists');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateManufacturerDto) {
    await this.findOne(id);

    try {
      return await this.prisma.manufacturer.update({
        where: { id },
        data: dto,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Manufacturer already exists');
      }
      throw error;
    }
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.manufacturer.delete({ where: { id } });
    return { success: true };
  }

  private normalizedName(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr')
      .replace(/[^a-z0-9]+/g, '');
  }
}
