import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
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
import { VehicleCheckItemDto } from './vehicle-check-item.dto';

class UpdateVehicleCheckItemDto extends VehicleCheckItemDto {
  @IsOptional()
  @IsUUID()
  id?: string | null;
}

export class UpdateVehicleCheckDto {
  @IsOptional()
  @IsBoolean()
  finalizeSimpleCheck?: boolean;

  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @IsOptional()
  @IsUUID()
  manufacturerId?: string;

  @IsOptional()
  @IsUUID()
  vehicleModelId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  licensePlate?: string;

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

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateVehicleCheckItemDto)
  items?: UpdateVehicleCheckItemDto[];
}
