CREATE TYPE "VehicleCheckMode" AS ENUM ('FULL', 'SIMPLE');

ALTER TABLE "User" ADD COLUMN "vehicleCheckMode" "VehicleCheckMode" NOT NULL DEFAULT 'FULL';
ALTER TABLE "VehicleCheck" ADD COLUMN "mode" "VehicleCheckMode" NOT NULL DEFAULT 'FULL';

-- An internal category for observations that do not prescribe a repair.
INSERT INTO "RepairType" ("id", "code", "name", "isActive", "updatedAt")
VALUES ('8b599093-8059-4f02-9fd1-064c9dc80b92', 'READYLINE_OBSERVED_DAMAGE', 'Dégât constaté', FALSE, CURRENT_TIMESTAMP);
