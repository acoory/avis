import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { Role, VehicleCheckMode } from '../../../prisma/generated/client.cjs';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  firstName: string;

  @IsString()
  lastName: string;

  @IsEnum(Role)
  role: Role;

  @IsOptional()
  @IsEnum(VehicleCheckMode)
  vehicleCheckMode?: VehicleCheckMode;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  managerIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  agencyIds?: string[];
}
