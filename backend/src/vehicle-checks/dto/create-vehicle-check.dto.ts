import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { VehicleCheckMode } from '../../../prisma/generated/client.cjs';
import { VehicleCheckItemDto } from './vehicle-check-item.dto';

export class CreateVehicleCheckDto {
  @IsOptional()
  @IsEnum(VehicleCheckMode)
  expectedMode?: VehicleCheckMode;

  @IsOptional()
  @IsBoolean()
  finalizeSimpleCheck?: boolean;

  @IsUUID()
  agencyId: string;

  @IsUUID()
  manufacturerId: string;

  @IsOptional()
  @IsUUID()
  vehicleModelId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  licensePlate: string;

  @IsOptional()
  @IsString()
  @Matches(/^(UNKNOWN|[A-Za-z]{2})$/)
  licensePlateCountry?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  licensePlateRecognitionConfidence?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  mileage?: number;

  @IsOptional()
  @IsDateString()
  checkDate?: string;

  @IsString()
  city: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VehicleCheckItemDto)
  items: VehicleCheckItemDto[];
}
