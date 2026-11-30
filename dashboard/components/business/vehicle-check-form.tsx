"use client";

import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { isAxiosError } from "axios";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { LicensePlateScanner } from "@/components/business/license-plate-scanner";
import { VehicleExteriorSelector } from "@/components/business/vehicle-exterior-selector";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  cloudinaryStorageUrl,
  cloudinaryThumbnailUrl,
  optimizeDamagePhoto,
} from "@/lib/damage-photo";
import { formatDate, formatLicensePlate, normalizeLicensePlate } from "@/lib/format";
import { licensePlateCountries, sanitizeLicensePlateInput } from "@/lib/license-plate";
import { businessService } from "@/services/business.service";
import type { VehicleCheckMode } from "@/types/auth";
import {
  Agency,
  CreateVehicleCheckPayload,
  DamagePhoto,
  Manufacturer,
  RepairType,
  VehicleCheckEditData,
  VehiclePart,
} from "@/types/business";

type DraftRepairLine = {
  id: string;
  repairTypeId: string;
  vehiclePartId: string;
  quantity: number;
  comment: string;
  partOrderRequired: boolean;
  retained: boolean;
  photos: DamagePhoto[];
};

type RepairLineErrors = Partial<Record<"repairType" | "vehiclePart" | "quantity" | "photos", string>>;

type VehicleCheckFormProps = {
  initialVehicleCheck?: VehicleCheckEditData;
  mode?: VehicleCheckMode;
};

type DuplicateVehicleCheck = {
  checkDate: string;
  checkNumber: string;
  id: string;
  status: string;
};

type QueuedDamagePhoto = {
  file: File;
  id: string;
  previewUrl: string;
  status: "queued" | "optimizing" | "uploading" | "cancelling" | "error";
};

const formSteps = [
  { title: "Vehicule", description: "Scanner ou saisir la plaque d'immatriculation." },
  { title: "Informations", description: "Agence, date et identification du vehicule." },
  { title: "Dégâts", description: "Dégâts constatés, photos et commentaires." },
  { title: "Récapitulatif", description: "Dégâts relevés, observations et enregistrement." },
];
const simpleFormSteps = formSteps.slice(0, 3);

const repairTypeCodesWithoutVehiclePart = new Set(["SERVICING"]);
const lastSelectedAgencyStorageKey = "vehicle-control:last-selected-agency-id";
const maximumDamagePhotosPerZone = 6;
const maximumConcurrentPhotoUploads = 2;
let activeDamagePhotoUploads = 0;
const damagePhotoUploadWaiters: Array<() => void> = [];

function acquireDamagePhotoUploadSlot() {
  if (activeDamagePhotoUploads < maximumConcurrentPhotoUploads) {
    activeDamagePhotoUploads += 1;
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    damagePhotoUploadWaiters.push(() => {
      activeDamagePhotoUploads += 1;
      resolve();
    });
  });
}

function releaseDamagePhotoUploadSlot() {
  activeDamagePhotoUploads = Math.max(0, activeDamagePhotoUploads - 1);
  damagePhotoUploadWaiters.shift()?.();
}

function createDraftId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function suggestedRepairTypeId(vehiclePart: VehiclePart | undefined, repairTypes: RepairType[]) {
  if (!vehiclePart) return "";

  const exactRepairTypeCodes: Record<string, string> = {
    CHARGING_CABLE: "CABLE",
    LUGGAGE_COVER: "LUGGAGE_COVER",
    WINDSHIELD: "WINDSHIELD_REPAIR",
  };
  const categoryRepairTypeCodes: Record<string, string> = {
    BAGUETTE: "BODYWORK",
    CARROSSERIE: "BODYWORK",
    JANTE: "RIM",
    OPTIQUE: "OPTIC",
    PNEU: "TIRE",
    RETROVISEUR: "BODYWORK",
    SELLERIE: "UPHOLSTERY",
  };
  const repairTypeCode =
    exactRepairTypeCodes[vehiclePart.code] ??
    categoryRepairTypeCodes[vehiclePart.category ?? ""];

  return repairTypes.find((repairType) => repairType.code === repairTypeCode)?.id ?? "";
}

export function VehicleCheckForm({ initialVehicleCheck, mode = "FULL" }: VehicleCheckFormProps) {
  const router = useRouter();
  const checkMode = initialVehicleCheck?.mode ?? mode;
  const isSimple = checkMode === "SIMPLE";
  const steps = isSimple ? simpleFormSteps : formSteps;
  const isCompletedEdit = Boolean(
    initialVehicleCheck && initialVehicleCheck.status !== "DRAFT",
  );
  const formRef = useRef<HTMLFormElement | null>(null);
  const didMountRef = useRef(false);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [manufacturers, setManufacturers] = useState<Pick<Manufacturer, "id" | "name">[]>([]);
  const [repairTypes, setRepairTypes] = useState<RepairType[]>([]);
  const [vehicleParts, setVehicleParts] = useState<VehiclePart[]>([]);
  const [agencyId, setAgencyId] = useState("");
  const [agencySearch, setAgencySearch] = useState("");
  const [manufacturerId, setManufacturerId] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [licensePlateCountry, setLicensePlateCountry] = useState("FR");
  const [licensePlateRecognitionConfidence, setLicensePlateRecognitionConfidence] = useState<
    number | undefined
  >();
  const [checkDate, setCheckDate] = useState(
    initialVehicleCheck?.checkDate
      ? new Date(initialVehicleCheck.checkDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  );
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftRepairLine[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  const [showRepairErrors, setShowRepairErrors] = useState(false);
  const [showRepairSheetErrors, setShowRepairSheetErrors] = useState(false);
  const [repairZoneToChoose, setRepairZoneToChoose] = useState<VehiclePart | null>(null);
  const [repairSheetLine, setRepairSheetLine] = useState<DraftRepairLine | null>(null);
  const [repairSheetEditingId, setRepairSheetEditingId] = useState<string | null>(null);
  const [repairSheetRemovedPhotos, setRepairSheetRemovedPhotos] = useState<DamagePhoto[]>([]);
  const [isLicensePlateScannerOpen, setIsLicensePlateScannerOpen] = useState(false);
  const [duplicateVehicleCheck, setDuplicateVehicleCheck] = useState<DuplicateVehicleCheck | null>(null);
  const [hasDuplicateVehicleCheck, setHasDuplicateVehicleCheck] = useState(false);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [photoUploadCounts, setPhotoUploadCounts] = useState<Record<string, number>>({});

  const pendingPhotoUploadCount = useMemo(
    () => Object.values(photoUploadCounts).reduce((total, count) => total + count, 0),
    [photoUploadCounts],
  );
  const hasPendingPhotoUploads = pendingPhotoUploadCount > 0;
  const handlePhotoUploadCountChange = useCallback((key: string, count: number) => {
    setPhotoUploadCounts((current) => {
      if ((current[key] ?? 0) === count) return current;

      const next = { ...current };
      if (count > 0) {
        next[key] = count;
      } else {
        delete next[key];
      }
      return next;
    });
  }, []);

  useEffect(() => {
    void Promise.all([
      businessService.agencies(),
      businessService.manufacturerOptions(),
      isSimple ? Promise.resolve([]) : businessService.repairTypes(),
      businessService.vehicleParts(),
    ]).then(([agenciesData, manufacturersData, repairTypesData, vehiclePartsData]) => {
      const preferredAgencyId = initialVehicleCheck?.agencyId ?? getLastSelectedAgencyId();
      const preferredAgency = agenciesData.find((agency) => agency.id === preferredAgencyId);
      const fallbackAgency = preferredAgency ?? agenciesData[0];

      setAgencies(agenciesData);
      setManufacturers(manufacturersData);
      setRepairTypes(repairTypesData);
      setVehicleParts(vehiclePartsData);
      setAgencyId(fallbackAgency?.id ?? "");
      setManufacturerId(initialVehicleCheck?.manufacturerId ?? manufacturersData[0]?.id ?? "");
      setLicensePlate(
        initialVehicleCheck?.licensePlateRaw ??
          formatLicensePlate(
            initialVehicleCheck?.licensePlate,
            initialVehicleCheck?.licensePlateCountry,
          ),
      );
      setLicensePlateCountry(initialVehicleCheck?.licensePlateCountry ?? "FR");
      setLicensePlateRecognitionConfidence(
        initialVehicleCheck?.licensePlateRecognitionConfidence ?? undefined,
      );
      setCheckDate(
        initialVehicleCheck?.checkDate
          ? new Date(initialVehicleCheck.checkDate).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
      );
      setCity(initialVehicleCheck?.city ?? fallbackAgency?.city ?? "");
      setNotes(initialVehicleCheck?.notes ?? "");
      setLines(
        initialVehicleCheck?.items?.length
          ? initialVehicleCheck.items.map((item) => ({
              id: item.id,
              repairTypeId: item.repairTypeId,
              vehiclePartId: item.vehiclePartId,
              quantity: item.quantity,
              comment: item.comment ?? "",
              partOrderRequired: item.partOrderRequired,
              retained: isSimple && item.selectedForSummary,
              photos: item.photos ?? [],
            }))
          : [],
      );
    });
  }, [initialVehicleCheck, isSimple]);

  function isVehiclePartOptional(repairTypeId: string) {
    const repairType = repairTypes.find((item) => item.id === repairTypeId);
    return repairType ? repairTypeCodesWithoutVehiclePart.has(repairType.code) : false;
  }

  function getOtherZonePhotoCount(line: DraftRepairLine, includePending = false) {
    if (!line.vehiclePartId || (!isSimple && vehicleParts.find((part) => part.id === line.vehiclePartId)?.code === "UNKNOWN")) {
      return 0;
    }

    return lines.reduce((count, otherLine) => {
      if (otherLine.id === line.id || otherLine.vehiclePartId !== line.vehiclePartId) return count;

      const pendingCount = includePending ? (photoUploadCounts[`line:${otherLine.id}`] ?? 0) : 0;
      return count + otherLine.photos.length + pendingCount;
    }, 0);
  }

  function getRepairLineErrors(line: DraftRepairLine): RepairLineErrors {
    const errors: RepairLineErrors = {};
    if (!isSimple && !line.repairTypeId) errors.repairType = "Choisis un type de réparation.";
    if (!line.vehiclePartId && (isSimple || !isVehiclePartOptional(line.repairTypeId))) {
      errors.vehiclePart = "Choisis un élément.";
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      errors.quantity = "La quantité doit être un entier supérieur ou égal à 1.";
    }
    if (line.photos.length > 0 && line.photos.length + getOtherZonePhotoCount(line) > maximumDamagePhotosPerZone) {
      errors.photos = `Retire des photos pour respecter la limite de ${maximumDamagePhotosPerZone} par zone.`;
    }
    return errors;
  }

  function isRepairLineIncomplete(line: DraftRepairLine) {
    return Object.keys(getRepairLineErrors(line)).length > 0;
  }

  const incompleteRepairCount = lines.filter(isRepairLineIncomplete).length;
  const damageByPart = useMemo(
    () =>
      lines.reduce<Record<string, { damageCount: number; photoCount: number }>>((summaries, line) => {
        if (line.vehiclePartId) {
          const summary = summaries[line.vehiclePartId] ??= { damageCount: 0, photoCount: 0 };
          summary.damageCount += 1;
          summary.photoCount += line.photos.length;
        }
        return summaries;
      }, {}),
    [lines],
  );
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeStep]);

  const selectedAgency = agencies.find((agency) => agency.id === agencyId);
  const filteredAgencies = useMemo(() => {
    const query = normalizeSearchText(agencySearch);
    const matches = query
      ? agencies.filter((agency) =>
          normalizeSearchText(`${agency.city} ${agency.name} ${agency.code} ${agency.region}`).includes(query),
        )
      : agencies;

    if (selectedAgency && !matches.some((agency) => agency.id === selectedAgency.id)) {
      return [selectedAgency, ...matches];
    }

    return matches;
  }, [agencies, agencySearch, selectedAgency]);
  const selectedManufacturer = manufacturers.find((manufacturer) => manufacturer.id === manufacturerId);

  function createBlankRepairLine(): DraftRepairLine {
    return {
      id: createDraftId(),
      repairTypeId: "",
      vehiclePartId: "",
      quantity: 1,
      comment: "",
      partOrderRequired: false,
      retained: false,
      photos: [],
    };
  }

  function getVehiclePartIdForRepairType(repairTypeId: string, currentVehiclePartId: string) {
    return repairTypeCodesWithoutVehiclePart.has(
      repairTypes.find((item) => item.id === repairTypeId)?.code ?? "",
    )
      ? ""
      : currentVehiclePartId;
  }

  function openRepairSheet(line?: DraftRepairLine) {
    if (line && (photoUploadCounts[`line:${line.id}`] ?? 0) > 0) {
      toast.error("Termine l’envoi des photos de ce dégât avant de l’ouvrir.");
      return;
    }

    setRepairZoneToChoose(null);
    setRepairSheetLine(line ? { ...line } : createBlankRepairLine());
    setRepairSheetEditingId(line?.id ?? null);
    setRepairSheetRemovedPhotos([]);
    setShowRepairSheetErrors(Boolean(line && showRepairErrors));
  }

  function openRepairSheetForVehiclePart(vehiclePart: VehiclePart) {
    const existingLines = lines.filter((line) => line.vehiclePartId === vehiclePart.id);
    if (existingLines.length > 1) {
      setRepairZoneToChoose(vehiclePart);
      return;
    }
    if (existingLines.length === 1) {
      openRepairSheet(existingLines[0]);
      return;
    }

    setRepairSheetLine({
      ...createBlankRepairLine(),
      vehiclePartId: vehiclePart.id,
      repairTypeId: suggestedRepairTypeId(vehiclePart, repairTypes),
    });
    setRepairSheetEditingId(null);
    setRepairSheetRemovedPhotos([]);
    setShowRepairSheetErrors(false);
  }

  function closeRepairSheet(cleanupPhotos = true) {
    if (cleanupPhotos) {
      const originalPhotoIds = new Set(
        lines
          .find((line) => line.id === repairSheetEditingId)
          ?.photos.map((photo) => photo.publicId) ?? [],
      );
      const discardedPhotos =
        repairSheetLine?.photos.filter((photo) => !originalPhotoIds.has(photo.publicId)) ?? [];
      const removedNewPhotos = repairSheetRemovedPhotos.filter(
        (photo) => !originalPhotoIds.has(photo.publicId),
      );
      void removeUnpersistedPhotos([...discardedPhotos, ...removedNewPhotos]);
    }
    setRepairSheetLine(null);
    setRepairSheetEditingId(null);
    setRepairSheetRemovedPhotos([]);
  }

  function patchRepairSheetLine(patch: Partial<DraftRepairLine>) {
    setRepairSheetLine((current) => (current ? { ...current, ...patch } : current));
  }

  async function uploadDamagePhoto(file: File) {
    return businessService.uploadDamagePhoto(file);
  }

  async function deleteUploadedPhoto(photo: DamagePhoto) {
    try {
      await businessService.deleteDamagePhoto(photo.publicId);
    } catch {
      toast.error("Impossible de supprimer cette photo de Cloudinary.");
    }
  }

  async function removeUnpersistedPhotos(photos: DamagePhoto[]) {
    await Promise.allSettled(photos.filter((photo) => !photo.id).map(deleteUploadedPhoto));
  }

  async function addPhotoToRepairLine(id: string, file: File) {
    const photo = await uploadDamagePhoto(file);
    setLines((current) =>
      current.map((line) =>
        line.id === id
          ? { ...line, photos: [...line.photos, photo] }
          : line,
      ),
    );
    return photo;
  }

  async function addPhotoToRepairSheet(file: File) {
    const photo = await uploadDamagePhoto(file);
    setRepairSheetLine((current) =>
      current
        ? {
            ...current,
            photos: [...current.photos, photo],
          }
        : current,
    );
    return photo;
  }

  async function removePhotoFromRepairLine(id: string, photo: DamagePhoto) {
    if (!photo.id) await deleteUploadedPhoto(photo);
    setLines((current) =>
      current.map((line) =>
        line.id === id
          ? { ...line, photos: line.photos.filter((item) => item.publicId !== photo.publicId) }
          : line,
      ),
    );
  }

  async function removePhotoFromRepairSheet(photo: DamagePhoto) {
    setRepairSheetRemovedPhotos((current) => [...current, photo]);
    setRepairSheetLine((current) =>
      current
        ? { ...current, photos: current.photos.filter((item) => item.publicId !== photo.publicId) }
        : current,
    );
  }

  function changeRepairSheetType(repairTypeId: string) {
    setRepairSheetLine((current) =>
      current
        ? {
            ...current,
            repairTypeId,
            vehiclePartId: getVehiclePartIdForRepairType(repairTypeId, current.vehiclePartId),
          }
        : current,
    );
  }

  function changeRepairSheetVehiclePart(vehiclePartId: string) {
    const vehiclePart = vehicleParts.find((part) => part.id === vehiclePartId);
    setRepairSheetLine((current) =>
      current
        ? {
            ...current,
            vehiclePartId,
            repairTypeId:
              suggestedRepairTypeId(vehiclePart, repairTypes) || current.repairTypeId,
          }
        : current,
    );
  }

  function saveRepairSheetLine() {
    if (!repairSheetLine) return;

    const errors = getRepairLineErrors(repairSheetLine);
    const originalLine = lines.find((line) => line.id === repairSheetEditingId);
    if (
      originalLine?.vehiclePartId === repairSheetLine.vehiclePartId &&
      repairSheetLine.photos.length < originalLine.photos.length
    ) {
      delete errors.photos;
    }
    if (Object.keys(errors).length > 0) {
      setShowRepairSheetErrors(true);
      return;
    }

    if (repairSheetEditingId) {
      setLines((current) =>
        current.map((line) => (line.id === repairSheetEditingId ? repairSheetLine : line)),
      );
    } else {
      setLines((current) => [...current, repairSheetLine]);
    }

    void removeUnpersistedPhotos(repairSheetRemovedPhotos);
    closeRepairSheet(false);
  }

  function updateLine(id: string, patch: Partial<DraftRepairLine>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function changeRepairType(id: string, repairTypeId: string) {
    setLines((current) =>
      current.map((line) => {
        if (line.id !== id) {
          return line;
        }

        return {
          ...line,
          repairTypeId,
          vehiclePartId: getVehiclePartIdForRepairType(repairTypeId, line.vehiclePartId),
        };
      }),
    );
  }

  function changeVehiclePart(id: string, vehiclePartId: string) {
    const vehiclePart = vehicleParts.find((part) => part.id === vehiclePartId);
    setLines((current) =>
      current.map((line) =>
        line.id === id
          ? {
              ...line,
              vehiclePartId,
              repairTypeId:
                suggestedRepairTypeId(vehiclePart, repairTypes) || line.repairTypeId,
            }
          : line,
      ),
    );
  }

  function removeLine(id: string) {
    if ((photoUploadCounts[`line:${id}`] ?? 0) > 0) {
      toast.error("Attends la fin de l'envoi des photos avant de supprimer cette reparation.");
      return;
    }

    const removedLine = lines.find((line) => line.id === id);
    if (removedLine) void removeUnpersistedPhotos(removedLine.photos);
    setLines((current) => current.filter((line) => line.id !== id));
  }

  function buildPayload(): CreateVehicleCheckPayload {
    return {
      agencyId,
      manufacturerId,
      licensePlate,
      licensePlateCountry,
      licensePlateRecognitionConfidence,
      checkDate,
      city,
      notes: notes || undefined,
      items: lines.map((line) => ({
        ...(isSimple ? { retained: line.retained } : { repairTypeId: line.repairTypeId, partOrderRequired: line.partOrderRequired }),
        vehiclePartId: line.vehiclePartId || undefined,
        quantity: line.quantity,
        comment: line.comment || undefined,
        photos: line.photos.map((photo) => ({
          publicId: photo.publicId,
          assetId: photo.assetId,
          secureUrl: cloudinaryStorageUrl(photo.secureUrl),
          width: photo.width,
          height: photo.height,
          bytes: photo.bytes,
          format: photo.format,
        })),
      })),
    };
  }

  function validateRequiredFields() {
    if (!agencyId || !manufacturerId || !licensePlate || !city) {
      toast.error("Renseigne les informations vehicule obligatoires.");
      return false;
    }

    return true;
  }

  function validateCurrentStep() {
    if (activeStep === 0 && !licensePlate) {
      toast.error("Scanne ou renseigne l'immatriculation.");
      return false;
    }

    if (activeStep === 1 && (!agencyId || !manufacturerId || !city)) {
      toast.error("Renseigne l'agence, le constructeur et la ville.");
      return false;
    }

    return activeStep !== 2 || validateRepairLines();
  }

  function validateRepairLines() {
    if (!incompleteRepairCount) return true;

    setShowRepairErrors(true);
    setIsRecapOpen(false);
    setActiveStep(2);
    return false;
  }

  async function saveVehicleCheck(shouldComplete: boolean) {
    if (isSaving) return;
    if (hasPendingPhotoUploads) {
      toast.error(
        pendingPhotoUploadCount > 1
          ? `${pendingPhotoUploadCount} photos doivent encore etre envoyees ou retirees.`
          : "Une photo doit encore etre envoyee ou retiree.",
      );
      return;
    }

    if (!validateRequiredFields() || !validateRepairLines()) {
      return;
    }

    setIsSaving(true);
    try {
      const payload = { ...buildPayload(), finalizeSimpleCheck: isSimple && shouldComplete ? true : undefined };
      const existingItemIds = new Set(initialVehicleCheck?.items.map((item) => item.id));
      const savedVehicleCheck = initialVehicleCheck
        ? await businessService.updateVehicleCheck(initialVehicleCheck.id, {
            ...payload,
            expectedUpdatedAt: initialVehicleCheck.updatedAt,
            notes,
            items: payload.items.map((item, index) => ({
              ...item,
              id: existingItemIds.has(lines[index].id) ? lines[index].id : null,
            })),
          })
        : await businessService.createVehicleCheck({ ...payload, expectedMode: checkMode });

      const finalVehicleCheck = shouldComplete && !isSimple
        ? await businessService.completeVehicleCheck(savedVehicleCheck.id)
        : savedVehicleCheck;

      toast.success(
        shouldComplete
          ? isSimple ? "Contrôle terminé." : "Contrôle terrain terminé. Il est maintenant à analyser."
          : isCompletedEdit
            ? "Controle modifie avec succes."
            : "Brouillon enregistre avec succes.",
      );
      router.replace(`/dashboard/vehicle-checks/${finalVehicleCheck.id}`);
    } catch (error) {
      const duplicateConflict = duplicateVehicleCheckConflictFromError(error);
      if (duplicateConflict) {
        setHasDuplicateVehicleCheck(true);
        setDuplicateVehicleCheck(duplicateConflict.existingVehicleCheck ?? null);
        setActiveStep(0);
        toast.error("Ce vehicule possede deja un controle.");
        return;
      }

      const conflictMessage = isAxiosError(error) && error.response?.status === 409
        ? error.response.data?.message
        : undefined;
      toast.error(
        typeof conflictMessage === "string" ? conflictMessage :
        shouldComplete
          ? "Impossible de terminer ce controle terrain."
          : "Impossible d'enregistrer le controle.",
      );
    } finally {
      setIsSaving(false);
      setIsRecapOpen(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (repairSheetLine) return;
    await saveVehicleCheck(false);
  }

  function openValidationRecap() {
    if (hasPendingPhotoUploads) {
      toast.error(
        pendingPhotoUploadCount > 1
          ? `${pendingPhotoUploadCount} photos doivent encore etre envoyees ou retirees.`
          : "Une photo doit encore etre envoyee ou retiree.",
      );
      return;
    }

    if (!validateRequiredFields() || !validateRepairLines()) {
      return;
    }

    setIsRecapOpen(true);
  }

  async function goToNextStep() {
    if (hasPendingPhotoUploads) {
      toast.error("Attends la fin de l'envoi des photos avant de continuer.");
      return;
    }

    if (isCheckingDuplicate) {
      return;
    }

    if (!validateCurrentStep()) {
      return;
    }

    if (activeStep === 0) {
      setIsCheckingDuplicate(true);

      try {
        const result = await businessService.checkVehicleCheckDuplicate({
          excludedVehicleCheckId: initialVehicleCheck?.id,
          licensePlate,
          licensePlateCountry,
        });

        setHasDuplicateVehicleCheck(result.exists);
        setDuplicateVehicleCheck(result.existingVehicleCheck ?? null);

        if (result.exists) {
          toast.error("Ce vehicule possede deja un controle.");
          return;
        }
      } catch {
        toast.error("Impossible de verifier l'immatriculation pour le moment.");
        return;
      } finally {
        setIsCheckingDuplicate(false);
      }
    }

    setActiveStep((current) => Math.min(current + 1, steps.length - 1));
  }

  function goToPreviousStep() {
    if (hasPendingPhotoUploads) {
      toast.error("Attends la fin de l'envoi des photos avant de changer d'etape.");
      return;
    }

    setActiveStep((current) => Math.max(current - 1, 0));
  }

  function goToStep(step: number) {
    if (hasPendingPhotoUploads && step !== activeStep) {
      toast.error("Attends la fin de l'envoi des photos avant de changer d'etape.");
      return;
    }

    if (step <= activeStep) {
      setActiveStep(step);
      return;
    }

    if (step === activeStep + 1) {
      void goToNextStep();
    }
  }

  const isLastStep = activeStep === steps.length - 1;
  const repairRecap = <RecordedRepairs isSimple={isSimple} lines={lines} repairTypes={repairTypes} vehicleParts={vehicleParts} />;

  return (
    <form className="scroll-mt-16 space-y-4 pb-24 md:space-y-6 md:pb-0" ref={formRef} onSubmit={handleSubmit}>
      <StepHeader
        activeStep={activeStep}
        isSimple={isSimple}
        steps={steps}
        manufacturerName={selectedManufacturer?.name}
        vehiclePlate={
          licensePlate
            ? formatLicensePlate(
                normalizeLicensePlate(licensePlate),
                licensePlateCountry,
                licensePlate,
              )
            : ""
        }
        onEditVehicle={() => goToStep(0)}
        onStepClick={goToStep}
      />

      {activeStep === 0 ? (
        <Card className="relative z-0">
          <CardContent className="mx-auto max-w-xl space-y-5 p-4 md:p-8">
            <Button
              className="h-14 w-full text-base"
              disabled={isCheckingDuplicate}
              type="button"
              onClick={() => setIsLicensePlateScannerOpen(true)}
            >
              <Camera className="h-5 w-5" />
              Scanner la plaque
            </Button>

            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-gray-200" />
              <span className="text-xs font-medium uppercase text-gray-400">ou saisir manuellement</span>
              <span className="h-px flex-1 bg-gray-200" />
            </div>

            <div className="space-y-2">
              <Label>Immatriculation</Label>
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
                <select
                  aria-label="Pays de la plaque"
                  className="h-12 min-w-0 rounded-md border border-gray-200 bg-white px-2 text-sm text-gray-950 shadow-sm"
                  disabled={isCheckingDuplicate}
                  value={licensePlateCountry}
                  onChange={(event) => {
                    setLicensePlateCountry(event.target.value);
                    setLicensePlateRecognitionConfidence(undefined);
                    setDuplicateVehicleCheck(null);
                    setHasDuplicateVehicleCheck(false);
                  }}
                >
                  {licensePlateCountries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.code === "UNKNOWN" ? "Autre" : country.code}
                    </option>
                  ))}
                </select>
                <Input
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="h-12 min-w-0 text-base font-semibold uppercase tracking-wide"
                  disabled={isCheckingDuplicate}
                  maxLength={20}
                  value={licensePlate}
                  onChange={(event) => {
                    setLicensePlate(sanitizeLicensePlateInput(event.target.value));
                    setLicensePlateRecognitionConfidence(undefined);
                    setDuplicateVehicleCheck(null);
                    setHasDuplicateVehicleCheck(false);
                  }}
                  placeholder="Plaque"
                />
              </div>
              <p className="text-xs text-gray-500">
                {licensePlateRecognitionConfidence !== undefined
                  ? `Detection : ${Math.round(licensePlateRecognitionConfidence)} %, verifie la plaque avant de continuer.`
                  : "Selectionne le pays ou choisis Autre pour une plaque non referencee."}
              </p>
            </div>

            {licensePlate ? (
              <div className="rounded-md border border-avis-blue/20 bg-avis-blue-surface p-4 text-center">
                <p className="text-xs font-medium uppercase text-avis-blue">Vehicule identifie</p>
                <p className="mt-1 text-2xl font-semibold text-gray-950">
                  {formatLicensePlate(
                    normalizeLicensePlate(licensePlate),
                    licensePlateCountry,
                    licensePlate,
                  )}
                </p>
              </div>
            ) : null}

            {hasDuplicateVehicleCheck ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Ce vehicule possede deja un controle.</p>
                {duplicateVehicleCheck ? (
                  <>
                    <p className="mt-1">
                      {duplicateVehicleCheck.checkNumber} · {formatDate(duplicateVehicleCheck.checkDate)}
                    </p>
                    <Button asChild className="mt-3" size="sm" variant="outline">
                      <Link href={`/dashboard/vehicle-checks/${duplicateVehicleCheck.id}`}>
                        Ouvrir le controle existant
                      </Link>
                    </Button>
                  </>
                ) : (
                  <p className="mt-1">Ce controle appartient a un autre utilisateur.</p>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {activeStep === 1 ? (
        <Card className="relative z-0">
          <CardHeader className="p-4 md:p-6">
            <CardTitle>Informations du controle</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 p-4 pt-0 md:grid-cols-2 md:p-6 md:pt-0 xl:grid-cols-3">
            <div className="space-y-2">
              <Label>Agence</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  className="h-12 pl-9 text-base md:h-10 md:text-sm"
                  placeholder="Rechercher une ville ou une agence"
                  value={agencySearch}
                  onChange={(event) => setAgencySearch(event.target.value)}
                />
              </div>
              <select
                className="h-12 w-full rounded-md border border-gray-200 bg-white px-3 text-base text-gray-950 shadow-sm md:h-10 md:text-sm"
                value={agencyId}
                onChange={(event) => {
                  const nextAgencyId = event.target.value;
                  setAgencyId(nextAgencyId);
                  setLastSelectedAgencyId(nextAgencyId);
                  const agency = agencies.find((item) => item.id === nextAgencyId);
                  if (agency) setCity(agency.city);
                }}
              >
                {filteredAgencies.map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {formatAgencyOption(agency)}
                  </option>
                ))}
              </select>
              {!filteredAgencies.length ? (
                <p className="text-xs text-gray-500">Aucune agence ne correspond a cette recherche.</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label>Ville</Label>
              <Input
                className="h-12 text-base md:h-10 md:text-sm"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>

            <div className="min-w-0 space-y-2">
              <Label>Date du controle</Label>
              <Input
                className="h-12 min-w-0 max-w-full text-base md:h-10 md:text-sm"
                type="date"
                value={checkDate}
                onChange={(event) => setCheckDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Constructeur</Label>
              <select
                className="h-12 w-full rounded-md border border-gray-200 bg-white px-3 text-base text-gray-950 shadow-sm md:h-10 md:text-sm"
                value={manufacturerId}
                onChange={(event) => setManufacturerId(event.target.value)}
              >
                {manufacturers.map((manufacturer) => (
                  <option key={manufacturer.id} value={manufacturer.id}>
                    {manufacturer.name}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {activeStep === 2 ? (
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 p-4 md:p-6">
          <div className="min-w-0">
            <CardTitle>Dégâts constatés</CardTitle>
            <p aria-live="polite" className="mt-1 text-sm text-slate-600">
              {lines.length === 0 ? "Aucun dégât saisi" : lines.length === 1 ? "1 dégât saisi" : `${lines.length} dégâts saisis`}
            </p>
          </div>
          <Button className="shrink-0 border-avis-blue/25 text-avis-blue hover:bg-avis-blue/5 focus-visible:outline-2 focus-visible:outline-avis-blue" disabled={isSimple ? !vehicleParts.length : !repairTypes.length} type="button" variant="outline" onClick={() => openRepairSheet()}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Ajouter manuellement
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-0 md:p-6 md:pt-0">
          <VehicleExteriorSelector
            damageByPart={damageByPart}
            maximumPhotosPerZone={maximumDamagePhotosPerZone}
            vehicleParts={vehicleParts}
            onSelect={openRepairSheetForVehiclePart}
          />
          {showRepairErrors && incompleteRepairCount > 0 ? (
            <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              {incompleteRepairCount === 1
                ? "Complète ou retire le dégât signalé pour continuer."
                : `Complète ou retire les ${incompleteRepairCount} dégâts signalés pour continuer.`}
            </p>
          ) : null}
          {!lines.length ? (
            <p className="text-sm text-slate-600">
              {isSimple ? "Tu peux terminer le contrôle si tu n’as relevé aucun dégât." : "Tu peux passer à l’étape suivante si tu n’as relevé aucun dégât."}
            </p>
          ) : null}
          {lines.length > 0 ? <h3 className="pt-1 text-sm font-semibold text-slate-900">Détail des dégâts saisis</h3> : null}
          {lines.map((line, index) => {
            const lineRequiresNoVehiclePart = isVehiclePartOptional(line.repairTypeId);
            const errors = showRepairErrors ? getRepairLineErrors(line) : {};
            const errorMessages = Object.values(errors);
            const borderClass = errorMessages.length ? "border-red-300" : "border-gray-200";
            const repairTypeName = repairTypes.find((repairType) => repairType.id === line.repairTypeId)?.name ?? "-";
            const vehiclePartName = lineRequiresNoVehiclePart
              ? "Aucun element requis"
              : vehicleParts.find((vehiclePart) => vehiclePart.id === line.vehiclePartId)?.name ?? "Element non selectionne";
            const firstPhoto = line.photos[0];

            return (
              <div key={line.id}>
                <div className={`flex min-h-28 overflow-hidden rounded-lg border bg-white ${isSimple ? "" : "md:hidden"} ${borderClass}`}>
                  <button
                    aria-label={
                      firstPhoto
                        ? `Modifier le dégât : ${vehiclePartName}`
                        : `Ajouter une photo : ${vehiclePartName}`
                    }
                    className="relative w-24 shrink-0 overflow-hidden border-r border-gray-100 bg-gray-50"
                    type="button"
                    onClick={() => openRepairSheet(line)}
                  >
                    {firstPhoto ? (
                      <img
                        alt={`Dégât : ${vehiclePartName}`}
                        className="h-full w-full object-cover"
                        decoding="async"
                        loading="lazy"
                        src={cloudinaryThumbnailUrl(firstPhoto, 240)}
                      />
                    ) : (
                      <span className="flex h-full flex-col items-center justify-center gap-1 text-gray-400">
                        <Camera className="h-5 w-5" />
                        <span className="text-[10px] font-medium">
                          Sans photo
                        </span>
                      </span>
                    )}
                    {line.photos.length > 1 ? (
                      <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        +{line.photos.length - 1}
                      </span>
                    ) : null}
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                        Dégât {index + 1}
                      </p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-gray-950">
                        {vehiclePartName}
                      </p>
                      {isSimple ? (
                        <RetainedCheckbox checked={line.retained} label={vehiclePartName} onChange={(retained) => updateLine(line.id, { retained })} />
                      ) : <p className="truncate text-xs text-gray-500">{repairTypeName}</p>}
                    </div>
                    {errorMessages.length > 0 ? (
                      <p className="text-xs font-medium text-red-700">{errorMessages.join(" ")}</p>
                    ) : null}

                    <div className="flex min-w-0 items-end justify-between gap-2">
                      <div className="min-w-0">
                        {line.comment.trim() ? (
                          <p className="truncate text-xs text-gray-500">
                            {line.comment}
                          </p>
                        ) : null}
                        {line.partOrderRequired ? <PartOrderDraftBadge /> : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          aria-label="Modifier le dégât"
                          className="h-8 w-8 p-0"
                          type="button"
                          variant="ghost"
                          onClick={() => openRepairSheet(line)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          aria-label="Retirer le dégât"
                          className="h-8 w-8 p-0 text-red-600 hover:bg-red-50"
                          type="button"
                          variant="ghost"
                          onClick={() => removeLine(line.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {!isSimple ? <details className={`group hidden overflow-hidden rounded-lg border bg-white md:block ${borderClass}`}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition hover:bg-gray-50">
                    <span className="flex h-12 w-12 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-50">
                      {firstPhoto ? (
                        <img
                          alt={`Dégât : ${vehiclePartName}`}
                          className="h-full w-full object-cover"
                          decoding="async"
                          loading="lazy"
                          src={cloudinaryThumbnailUrl(firstPhoto, 160)}
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-gray-400">
                          <Camera className="h-4 w-4" />
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                        Dégât {index + 1}
                      </span>
                      <span className="block truncate text-sm font-semibold text-gray-950">
                        {vehiclePartName}
                      </span>
                      <span className="block truncate text-xs text-gray-500">
                        {repairTypeName}
                      </span>
                      {line.comment.trim() ? (
                        <span className="mt-0.5 block truncate text-xs text-gray-400">
                          {line.comment}
                        </span>
                      ) : null}
                      {errorMessages.length > 0 ? (
                        <span className="mt-1 block text-xs font-medium text-red-700">{errorMessages.join(" ")}</span>
                      ) : null}
                    </span>

                    <span className="flex shrink-0 items-center gap-3">
                      {line.partOrderRequired ? <PartOrderDraftBadge inline /> : null}
                      <span className="text-xs text-gray-500">
                        {line.photos.length} photo
                        {line.photos.length > 1 ? "s" : ""}
                      </span>
                      <ChevronDown className="h-4 w-4 text-gray-400 transition-transform group-open:rotate-180" />
                    </span>
                  </summary>

                  <div className="space-y-3 border-t border-gray-100 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-medium text-gray-500">
                        Modifier le dégât
                      </p>
                      <Button
                        aria-label="Retirer le dégât"
                        className="h-8 px-2 text-red-600 hover:bg-red-50"
                        type="button"
                        variant="ghost"
                        onClick={() => removeLine(line.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Supprimer
                      </Button>
                    </div>

                    <RepairEditorFields
                      errors={errors}
                      otherZonePhotoCount={getOtherZonePhotoCount(line, true)}
                      photoUploadKey={`line:${line.id}`}
                      line={line}
                      repairTypes={repairTypes}
                      vehicleParts={vehicleParts}
                      isVehiclePartOptional={isVehiclePartOptional}
                      onPatch={(patch) => updateLine(line.id, patch)}
                      onAddPhoto={(file) => addPhotoToRepairLine(line.id, file)}
                      onRemovePhoto={(photo) => removePhotoFromRepairLine(line.id, photo)}
                      onPhotoUploadCountChange={handlePhotoUploadCountChange}
                      onVehiclePartChange={(vehiclePartId) => changeVehiclePart(line.id, vehiclePartId)}
                      onRepairTypeChange={(repairTypeId) => changeRepairType(line.id, repairTypeId)}
                    />

                  </div>
                </details> : null}
              </div>
            );
          })}
        </CardContent>
      </Card>
      ) : null}

      {activeStep === 3 ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="p-4 md:p-6">
              <CardTitle>Dégâts relevés</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-4 pt-0 md:p-6 md:pt-0">
              {repairRecap}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-3 p-4 md:p-5">
              <Label>Observations</Label>
              <textarea
                className="min-h-28 w-full rounded-md border border-gray-200 px-3 py-2 text-base text-gray-950 shadow-sm md:text-sm"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 p-3 shadow-lg backdrop-blur md:hidden">
        <StepActions
          activeStep={activeStep}
          isCheckingDuplicate={isCheckingDuplicate}
          isLastStep={isLastStep}
          isSaving={isSaving}
          isCompletedEdit={isCompletedEdit}
          onBack={goToPreviousStep}
          onNext={goToNextStep}
          onValidate={openValidationRecap}
        />
      </div>

      <div className="hidden border-t border-gray-100 pt-4 md:block">
        <StepActions
          activeStep={activeStep}
          isCheckingDuplicate={isCheckingDuplicate}
          isLastStep={isLastStep}
          isSaving={isSaving}
          isCompletedEdit={isCompletedEdit}
          onBack={goToPreviousStep}
          onNext={goToNextStep}
          onValidate={openValidationRecap}
        />
      </div>

      {repairZoneToChoose ? (
        <RepairZonePicker
          isSimple={isSimple}
          zone={repairZoneToChoose}
          lines={lines.filter((line) => line.vehiclePartId === repairZoneToChoose.id)}
          repairTypes={repairTypes}
          onSelect={openRepairSheet}
          onClose={() => setRepairZoneToChoose(null)}
        />
      ) : null}

      {repairSheetLine ? (
        <RepairBottomSheet
          errors={showRepairSheetErrors
            ? getRepairLineErrors(repairSheetLine)
            : {}}
          otherZonePhotoCount={getOtherZonePhotoCount(repairSheetLine, true)}
          isPhotoUploading={
            (photoUploadCounts[`repair-sheet:${repairSheetLine.id}`] ?? 0) > 0
          }
          isEditing={Boolean(repairSheetEditingId)}
          isSimple={isSimple}
          line={repairSheetLine}
          repairTypes={repairTypes}
          vehicleParts={vehicleParts}
          isVehiclePartOptional={isVehiclePartOptional}
          onCancel={closeRepairSheet}
          onConfirm={saveRepairSheetLine}
          onPatch={patchRepairSheetLine}
          onAddPhoto={addPhotoToRepairSheet}
          onRemovePhoto={removePhotoFromRepairSheet}
          onPhotoUploadCountChange={handlePhotoUploadCountChange}
          photoUploadKey={`repair-sheet:${repairSheetLine.id}`}
          onVehiclePartChange={changeRepairSheetVehiclePart}
          onRepairTypeChange={changeRepairSheetType}
        />
      ) : null}

      {isLicensePlateScannerOpen ? (
        <LicensePlateScanner
          country={licensePlateCountry}
          onClose={() => setIsLicensePlateScannerOpen(false)}
          onConfirm={(result) => {
            setLicensePlate(sanitizeLicensePlateInput(result.value));
            setLicensePlateCountry(result.country);
            setLicensePlateRecognitionConfidence(result.confidence);
            setDuplicateVehicleCheck(null);
            setHasDuplicateVehicleCheck(false);
            setIsLicensePlateScannerOpen(false);
          }}
        />
      ) : null}

      {isRecapOpen ? (
        <ValidationRecap
          city={city}
          isSimple={isSimple}
          isSaving={isSaving}
          licensePlate={licensePlate}
          licensePlateCountry={licensePlateCountry}
          manufacturerName={selectedManufacturer?.name ?? "-"}
          notes={notes}
          selectedAgencyName={selectedAgency ? formatAgencyOption(selectedAgency) : "-"}
          onCancel={() => setIsRecapOpen(false)}
          onConfirm={() => void saveVehicleCheck(true)}
        >
          {repairRecap}
        </ValidationRecap>
      ) : null}
    </form>
  );
}

function StepHeader({
  activeStep,
  isSimple,
  steps,
  manufacturerName,
  vehiclePlate,
  onEditVehicle,
  onStepClick,
}: {
  activeStep: number;
  isSimple: boolean;
  steps: typeof formSteps;
  manufacturerName?: string;
  vehiclePlate: string;
  onEditVehicle: () => void;
  onStepClick: (step: number) => void;
}) {
  const showsVehicleContext = activeStep > 0 && Boolean(vehiclePlate);

  return (
    <Card className="sticky top-14 z-20 -mx-4 -mt-4 mb-2 rounded-none border-x-0 bg-white shadow-sm md:static md:mx-0 md:mt-0 md:mb-0 md:rounded-lg md:border-x">
      <CardContent className="space-y-1.5 p-2.5 md:space-y-4 md:p-5">
        <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 md:hidden">
              <p className="shrink-0 text-[10px] font-semibold uppercase text-gray-500">
                {activeStep + 1}/{steps.length}
              </p>
              <h2 className="truncate text-sm font-semibold text-gray-950">
                {steps[activeStep].title}
              </h2>
              {isSimple ? <span className="ml-auto text-[10px] font-semibold text-avis-blue">Contrôle simple</span> : null}
            </div>
            <div className="hidden md:block">
              <p className="text-xs font-medium uppercase text-gray-500">
                {isSimple ? "Contrôle simple · " : ""}Étape {activeStep + 1} sur {steps.length}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-gray-950">
                {steps[activeStep].title}
              </h2>
              <p className="mt-1 text-sm text-gray-500">{steps[activeStep].description}</p>
            </div>
          </div>

          {showsVehicleContext ? (
            <div className="flex min-w-0 items-center gap-2 rounded-md border border-avis-blue/20 bg-avis-blue-surface px-2.5 py-1.5 md:min-w-72 md:gap-3 md:px-3 md:py-2">
              <div className="min-w-0 flex-1">
                <p className="hidden text-[9px] font-semibold uppercase tracking-wide text-avis-blue md:block">
                  Véhicule en cours
                </p>
                <div className="flex min-w-0 items-baseline gap-2">
                  <p className="shrink-0 text-[13px] font-semibold text-gray-950 md:text-sm">
                    {vehiclePlate}
                  </p>
                  {manufacturerName ? (
                    <p className="truncate text-[10px] text-gray-500 md:text-[11px]">
                      {manufacturerName}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-avis-blue hover:bg-white/70"
                title="Modifier le véhicule"
                type="button"
                onClick={onEditVehicle}
              >
                <Pencil className="h-3 w-3" />
                <span className="hidden sm:inline">Modifier</span>
              </button>
            </div>
          ) : null}
        </div>
        <div className={`grid gap-1.5 md:gap-2 ${isSimple ? "grid-cols-3" : "grid-cols-4"}`}>
          {steps.map((step, index) => {
            const isActive = index === activeStep;
            const isDone = index < activeStep;

            return (
              <button
                className="min-w-0 text-left"
                key={step.title}
                type="button"
                onClick={() => onStepClick(index)}
              >
                <span
                  className={[
                    "mb-0.5 block h-1 rounded-full md:mb-2 md:h-1.5",
                    isActive || isDone ? "bg-avis-blue" : "bg-gray-200",
                  ].join(" ")}
                />
                <span
                  className={[
                    "block truncate text-[10px] font-medium md:text-xs",
                    isActive ? "text-avis-blue" : "text-gray-500",
                  ].join(" ")}
                >
                  {step.title}
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function StepActions({
  activeStep,
  isCheckingDuplicate,
  isLastStep,
  isSaving,
  isCompletedEdit,
  onBack,
  onNext,
  onValidate,
}: {
  activeStep: number;
  isCheckingDuplicate: boolean;
  isLastStep: boolean;
  isSaving: boolean;
  isCompletedEdit: boolean;
  onBack: () => void;
  onNext: () => void;
  onValidate: () => void;
}) {
  if (!isLastStep) {
    return (
      <div className="grid grid-cols-2 gap-2 md:flex md:justify-between">
        <Button disabled={activeStep === 0 || isSaving} type="button" variant="outline" onClick={onBack}>
          <ChevronLeft className="h-4 w-4" />
          Retour
        </Button>
        <Button disabled={isSaving || isCheckingDuplicate} type="button" onClick={onNext}>
          {isCheckingDuplicate ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Verification...
            </>
          ) : (
            <>
              Suivant
              <ChevronRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </div>
    );
  }

  return (
    <div
      className={
        isCompletedEdit
          ? "grid grid-cols-2 gap-2 md:flex md:justify-between"
          : "grid grid-cols-[0.85fr_1fr_1fr] gap-2 md:flex md:justify-between"
      }
    >
      <Button disabled={isSaving} type="button" variant="outline" onClick={onBack}>
        <ChevronLeft className="h-4 w-4" />
        Retour
      </Button>
      <div className="contents md:flex md:gap-2">
        <Button disabled={isSaving} type="submit" variant={isCompletedEdit ? "default" : "outline"}>
          <Save className="h-4 w-4" />
          {isSaving ? "Enregistrement..." : isCompletedEdit ? "Enregistrer" : "Brouillon"}
        </Button>
        {!isCompletedEdit ? (
          <Button disabled={isSaving} type="button" onClick={onValidate}>
            <CheckCircle2 className="h-4 w-4" />
            <span className="sm:hidden">Terminer</span>
            <span className="hidden sm:inline">Terminer le contrôle</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function RepairZonePicker({
  isSimple,
  zone,
  lines,
  repairTypes,
  onSelect,
  onClose,
}: {
  isSimple: boolean;
  zone: VehiclePart;
  lines: DraftRepairLine[];
  repairTypes: RepairType[];
  onSelect: (line: DraftRepairLine) => void;
  onClose: () => void;
}) {
  const titleId = useId();

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 sm:items-center sm:justify-center sm:p-4">
      <section aria-labelledby={titleId} aria-modal="true" className="max-h-[85vh] w-full overflow-y-auto rounded-t-xl bg-white p-4 shadow-xl sm:max-w-md sm:rounded-xl" role="dialog">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-gray-950" id={titleId}>{zone.name}</h2>
            <p className="text-sm text-gray-600">Choisis le dégât à modifier.</p>
          </div>
          <Button aria-label="Fermer" size="icon" type="button" variant="ghost" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
          {lines.map((line, index) => (
            <li key={line.id}>
              <button className="flex min-h-12 w-full items-center justify-between gap-3 p-3 text-left hover:bg-avis-blue/5" type="button" onClick={() => onSelect(line)}>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-gray-950">
                    {isSimple ? `Dégât ${index + 1}` : repairTypes.find((type) => type.id === line.repairTypeId)?.name ?? "Réparation"}
                  </span>
                  {line.comment.trim() ? <span className="block truncate text-xs text-gray-600">{line.comment}</span> : null}
                </span>
                <span className="shrink-0 text-xs text-gray-600">
                  {line.photos.length} photo{line.photos.length > 1 ? "s" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function RepairBottomSheet({
  errors,
  isEditing,
  isSimple,
  isPhotoUploading,
  line,
  otherZonePhotoCount,
  repairTypes,
  vehicleParts,
  photoUploadKey,
  isVehiclePartOptional,
  onCancel,
  onConfirm,
  onPatch,
  onAddPhoto,
  onRemovePhoto,
  onPhotoUploadCountChange,
  onVehiclePartChange,
  onRepairTypeChange,
}: {
  errors: RepairLineErrors;
  isEditing: boolean;
  isSimple: boolean;
  isPhotoUploading: boolean;
  line: DraftRepairLine;
  otherZonePhotoCount: number;
  repairTypes: RepairType[];
  vehicleParts: VehiclePart[];
  photoUploadKey: string;
  isVehiclePartOptional: (repairTypeId: string) => boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onPatch: (patch: Partial<DraftRepairLine>) => void;
  onAddPhoto: (file: File) => Promise<DamagePhoto>;
  onRemovePhoto: (photo: DamagePhoto) => Promise<void>;
  onPhotoUploadCountChange: (key: string, count: number) => void;
  onVehiclePartChange: (vehiclePartId: string) => void;
  onRepairTypeChange: (repairTypeId: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 motion-safe:animate-[vehicle-check-sheet-overlay-in_160ms_ease-out] md:items-stretch md:justify-end">
      <div className="max-h-[94vh] w-full overflow-hidden rounded-t-xl bg-white shadow-xl motion-safe:animate-[vehicle-check-sheet-in_220ms_cubic-bezier(0.22,1,0.36,1)] md:h-full md:max-h-none md:max-w-xl md:rounded-none">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-gray-950">
              {isEditing ? "Modifier le dégât" : "Nouveau dégât"}
            </h2>
          </div>
          <button
            aria-label="Fermer la fiche du dégât"
            className="rounded-md p-2 text-gray-500 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={isPhotoUploading}
            type="button"
            onClick={onCancel}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[calc(94vh-112px)] space-y-3 overflow-x-hidden overflow-y-auto p-4 pt-3 md:max-h-[calc(100dvh-112px)]">
          <RepairEditorFields
            errors={errors}
            isSimple={isSimple}
            layout="sheet"
            line={line}
            otherZonePhotoCount={otherZonePhotoCount}
            photoUploadKey={photoUploadKey}
            repairTypes={repairTypes}
            vehicleParts={vehicleParts}
            isVehiclePartOptional={isVehiclePartOptional}
            onPatch={onPatch}
            onAddPhoto={onAddPhoto}
            onRemovePhoto={onRemovePhoto}
            onPhotoUploadCountChange={onPhotoUploadCountChange}
            onVehiclePartChange={onVehiclePartChange}
            onRepairTypeChange={onRepairTypeChange}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-gray-100 bg-white p-3">
          <Button disabled={isPhotoUploading} type="button" variant="outline" onClick={onCancel}>
            Annuler
          </Button>
          <Button disabled={isPhotoUploading} type="button" onClick={onConfirm}>
            {isPhotoUploading
              ? "Photos en cours..."
              : isEditing
                ? "Enregistrer"
                : "Ajouter"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function RepairEditorFields({
  errors,
  isSimple = false,
  layout = "default",
  line,
  otherZonePhotoCount,
  photoUploadKey,
  repairTypes,
  vehicleParts,
  isVehiclePartOptional,
  onPatch,
  onAddPhoto,
  onRemovePhoto,
  onPhotoUploadCountChange,
  onVehiclePartChange,
  onRepairTypeChange,
}: {
  errors: RepairLineErrors;
  isSimple?: boolean;
  layout?: "default" | "sheet";
  line: DraftRepairLine;
  otherZonePhotoCount: number;
  photoUploadKey: string;
  repairTypes: RepairType[];
  vehicleParts: VehiclePart[];
  isVehiclePartOptional: (repairTypeId: string) => boolean;
  onPatch: (patch: Partial<DraftRepairLine>) => void;
  onAddPhoto: (file: File) => Promise<DamagePhoto>;
  onRemovePhoto: (photo: DamagePhoto) => Promise<void>;
  onPhotoUploadCountChange: (key: string, count: number) => void;
  onVehiclePartChange: (vehiclePartId: string) => void;
  onRepairTypeChange: (repairTypeId: string) => void;
}) {
  const fieldId = useId();
  const lineRequiresNoVehiclePart = isVehiclePartOptional(line.repairTypeId);
  const selectedPart = vehicleParts.find((part) => part.id === line.vehiclePartId);
  const isSuggestedType = Boolean(line.repairTypeId && line.repairTypeId === suggestedRepairTypeId(selectedPart, repairTypes));
  const gridClass =
    layout === "sheet" ? "grid gap-3" : "grid gap-3 lg:grid-cols-2";

  return (
    <div className="space-y-3">
      <div className={gridClass}>
        <div className="min-w-0 space-y-2">
          <Label htmlFor={lineRequiresNoVehiclePart ? undefined : `${fieldId}-part`}>Élément</Label>
          {lineRequiresNoVehiclePart ? (
            <p className="text-sm text-gray-500">Aucun élément requis pour ce type.</p>
          ) : (
            <VehiclePartAutocomplete
              compact={layout === "sheet"}
              id={`${fieldId}-part`}
              errorId={errors.vehiclePart ? `${fieldId}-part-error` : undefined}
              vehicleParts={vehicleParts}
              value={line.vehiclePartId}
              onChange={onVehiclePartChange}
            />
          )}
          {errors.vehiclePart ? (
            <p className="text-xs font-medium text-red-700" id={`${fieldId}-part-error`} role="alert">
              {errors.vehiclePart}
            </p>
          ) : null}
        </div>

        {!isSimple ? <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${fieldId}-type`}>Type de réparation</Label>
            {isSuggestedType ? <span className="text-xs font-medium text-avis-blue">Suggéré pour cet élément</span> : null}
          </div>
          <select
            aria-describedby={errors.repairType ? `${fieldId}-type-error` : undefined}
            aria-invalid={Boolean(errors.repairType)}
            className={`h-12 w-full rounded-md border px-3 text-base text-gray-950 shadow-sm md:h-10 md:text-sm ${
              errors.repairType ? "border-red-400 bg-white" : isSuggestedType ? "border-avis-blue bg-avis-blue-surface font-medium" : "border-gray-200 bg-white"
            }`}
            id={`${fieldId}-type`}
            value={line.repairTypeId}
            onChange={(event) => onRepairTypeChange(event.target.value)}
          >
            <option value="">Sélectionner un type</option>
            {repairTypes.map((repairType) => (
              <option key={repairType.id} value={repairType.id}>
                {repairType.name}
              </option>
            ))}
          </select>
          {errors.repairType ? (
            <p className="text-xs font-medium text-red-700" id={`${fieldId}-type-error`} role="alert">
              {errors.repairType}
            </p>
          ) : null}
        </div> : null}
      </div>

      {errors.quantity ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2">
          <p className="text-xs font-medium text-red-700" role="alert">{errors.quantity}</p>
          <Button size="sm" type="button" variant="outline" onClick={() => onPatch({ quantity: 1 })}>
            Remettre la quantité à 1
          </Button>
        </div>
      ) : null}

      <RepairPhotoField
        compact={layout === "sheet"}
        otherZonePhotoCount={otherZonePhotoCount}
        photoUploadKey={photoUploadKey}
        photos={line.photos}
        onAdd={onAddPhoto}
        onRemove={onRemovePhoto}
        onUploadCountChange={onPhotoUploadCountChange}
      />
      {errors.photos ? <p className="text-xs font-medium text-red-700" role="alert">{errors.photos}</p> : null}

      {isSimple ? (
        <div className="rounded-md border border-avis-blue/20 bg-avis-blue-surface px-3">
          <RetainedCheckbox checked={line.retained} onChange={(retained) => onPatch({ retained })} />
        </div>
      ) : null}

      <details className="group/repair-options rounded-md border border-gray-200">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-gray-700">
          <span>{isSimple ? "Commentaire" : line.partOrderRequired ? "Détails · Pièce à commander" : line.comment.trim() ? "Détails · Commentaire ajouté" : "Commentaire ou pièce à commander"}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 group-open/repair-options:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-gray-100 p-3">
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-comment`}>Commentaire</Label>
            <Input
              className="h-12 text-base md:h-10 md:text-sm"
              id={`${fieldId}-comment`}
              placeholder="Ex. : rayure profonde"
              value={line.comment}
              onChange={(event) => onPatch({ comment: event.target.value })}
            />
          </div>
          {!isSimple ? <label className="flex min-h-11 items-center gap-3 text-sm text-gray-700">
            <input
              checked={line.partOrderRequired}
              className="h-4 w-4 accent-avis-blue"
              type="checkbox"
              onChange={(event) => onPatch({ partOrderRequired: event.target.checked })}
            />
            <span>Pièce à commander</span>
          </label> : null}
        </div>
      </details>
    </div>
  );
}

function RepairPhotoField({
  compact = false,
  otherZonePhotoCount,
  photoUploadKey,
  photos,
  onAdd,
  onRemove,
  onUploadCountChange,
}: {
  compact?: boolean;
  otherZonePhotoCount: number;
  photoUploadKey: string;
  photos: DamagePhoto[];
  onAdd: (file: File) => Promise<DamagePhoto>;
  onRemove: (photo: DamagePhoto) => Promise<void>;
  onUploadCountChange: (key: string, count: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const processingIdsRef = useRef(new Set<string>());
  const cancelledIdsRef = useRef(new Set<string>());
  const queueRef = useRef<QueuedDamagePhoto[]>([]);
  const [queue, setQueue] = useState<QueuedDamagePhoto[]>([]);

  useEffect(() => {
    queueRef.current = queue;
    onUploadCountChange(photoUploadKey, queue.length);
  }, [onUploadCountChange, photoUploadKey, queue]);

  useEffect(
    () => () => {
      queueRef.current.forEach((item) => {
        cancelledIdsRef.current.add(item.id);
        URL.revokeObjectURL(item.previewUrl);
      });
      onUploadCountChange(photoUploadKey, 0);
    },
    [onUploadCountChange, photoUploadKey],
  );

  const processQueuedPhoto = useCallback(
    async (item: QueuedDamagePhoto) => {
      if (processingIdsRef.current.has(item.id)) return;

      let hasUploadSlot = false;
      processingIdsRef.current.add(item.id);
      setQueue((current) =>
        current.map((queued) =>
          queued.id === item.id ? { ...queued, status: "optimizing" } : queued,
        ),
      );

      try {
        const optimized = await optimizeDamagePhoto(item.file);
        if (cancelledIdsRef.current.has(item.id)) {
          URL.revokeObjectURL(item.previewUrl);
          setQueue((current) => current.filter((queued) => queued.id !== item.id));
          return;
        }

        setQueue((current) =>
          current.map((queued) =>
            queued.id === item.id ? { ...queued, status: "queued" } : queued,
          ),
        );
        await acquireDamagePhotoUploadSlot();
        hasUploadSlot = true;

        if (cancelledIdsRef.current.has(item.id)) {
          URL.revokeObjectURL(item.previewUrl);
          setQueue((current) => current.filter((queued) => queued.id !== item.id));
          return;
        }

        setQueue((current) =>
          current.map((queued) =>
            queued.id === item.id ? { ...queued, status: "uploading" } : queued,
          ),
        );
        const uploadedPhoto = await onAdd(optimized);

        if (cancelledIdsRef.current.has(item.id)) {
          await onRemove(uploadedPhoto);
        }

        URL.revokeObjectURL(item.previewUrl);
        setQueue((current) => current.filter((queued) => queued.id !== item.id));
      } catch {
        if (cancelledIdsRef.current.has(item.id)) {
          URL.revokeObjectURL(item.previewUrl);
          setQueue((current) => current.filter((queued) => queued.id !== item.id));
        } else {
          toast.error("L'envoi d'une photo a echoue. Tu peux la reessayer.");
          setQueue((current) =>
            current.map((queued) =>
              queued.id === item.id ? { ...queued, status: "error" } : queued,
            ),
          );
        }
      } finally {
        if (hasUploadSlot) {
          releaseDamagePhotoUploadSlot();
        }
        processingIdsRef.current.delete(item.id);
        cancelledIdsRef.current.delete(item.id);
      }
    },
    [onAdd, onRemove],
  );

  useEffect(() => {
    const availableSlots =
      maximumConcurrentPhotoUploads - processingIdsRef.current.size;
    if (availableSlots <= 0) return;

    queue
      .filter(
        (item) =>
          item.status === "queued" && !processingIdsRef.current.has(item.id),
      )
      .slice(0, availableSlots)
      .forEach((item) => void processQueuedPhoto(item));
  }, [processQueuedPhoto, queue]);

  function handleFiles(files: FileList | null) {
    if (!files?.length) return;

    const remainingSlots = Math.max(
      0,
      maximumDamagePhotosPerZone - otherZonePhotoCount - photos.length - queue.length,
    );
    const selectedFiles = Array.from(files);
    const imageFiles = selectedFiles.filter((file) => file.type.startsWith("image/"));
    const validFiles = imageFiles.slice(0, remainingSlots);

    if (validFiles.length < selectedFiles.length) {
      toast.error(
        imageFiles.length > remainingSlots
          ? `${maximumDamagePhotosPerZone} photos maximum par zone.`
          : "Certains fichiers ne sont pas des images.",
      );
    }

    if (validFiles.length) {
      setQueue((current) => [
        ...current,
        ...validFiles.map((file) => ({
          file,
          id: createDraftId(),
          previewUrl: URL.createObjectURL(file),
          status: "queued" as const,
        })),
      ]);
    }

    if (inputRef.current) inputRef.current.value = "";
  }

  function retryPhoto(id: string) {
    setQueue((current) =>
      current.map((item) =>
        item.id === id ? { ...item, status: "queued" } : item,
      ),
    );
  }

  function cancelQueuedPhoto(item: QueuedDamagePhoto) {
    if (processingIdsRef.current.has(item.id)) {
      cancelledIdsRef.current.add(item.id);
      setQueue((current) =>
        current.map((queued) =>
          queued.id === item.id ? { ...queued, status: "cancelling" } : queued,
        ),
      );
      return;
    }

    URL.revokeObjectURL(item.previewUrl);
    setQueue((current) => current.filter((queued) => queued.id !== item.id));
  }

  const displayedPhotoCount = photos.length + queue.length;
  const zonePhotoCount = displayedPhotoCount + otherZonePhotoCount;
  const canAddPhoto = zonePhotoCount < maximumDamagePhotosPerZone;
  const activeUploadCount = queue.filter((item) =>
    ["optimizing", "uploading", "cancelling"].includes(item.status),
  ).length;

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      <div className="flex items-center justify-between gap-3">
        <Label>Photos du dégât</Label>
        <span className="text-xs text-gray-500">
          {zonePhotoCount}/{maximumDamagePhotosPerZone} par zone
        </span>
      </div>
      <input
        accept="image/*"
        capture="environment"
        className="hidden"
        multiple
        ref={inputRef}
        type="file"
        onChange={(event) => handleFiles(event.target.files)}
      />
      {canAddPhoto ? (
        <Button
          className="h-12 w-full justify-center border-avis-blue/20 bg-avis-blue-surface text-avis-blue hover:bg-avis-blue-tint hover:text-avis-blue-dark"
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
        >
          <Camera className="h-5 w-5" />
          <span className="md:hidden">Prendre une photo</span>
          <span className="hidden md:inline">Ajouter une photo</span>
        </Button>
      ) : null}
      <div
        className={
          displayedPhotoCount === 0
            ? "hidden"
            : compact
              ? "flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              : "flex flex-wrap gap-2"
        }
      >
        {photos.map((photo) => (
          <div
            className={[
              "relative shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-100",
              compact ? "h-16 w-16" : "h-28 w-28",
            ].join(" ")}
            key={photo.publicId}
          >
            <img
              alt="Degat du vehicule"
              className="h-full w-full object-cover"
              src={cloudinaryThumbnailUrl(photo)}
            />
            <button
              aria-label="Supprimer la photo"
              className={[
                "absolute right-1 top-1 flex cursor-pointer items-center justify-center rounded-full bg-black/70 text-white",
                compact ? "h-7 w-7" : "h-8 w-8",
              ].join(" ")}
              type="button"
              onClick={() => void onRemove(photo)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        {queue.map((item) => {
          const isError = item.status === "error";
          const statusLabel =
            item.status === "queued"
              ? "En attente"
              : item.status === "optimizing"
                ? "Optimisation"
                : item.status === "uploading"
                  ? "Envoi"
                  : item.status === "cancelling"
                    ? "Annulation"
                    : "Echec";

          return (
            <div
              className={[
                "relative shrink-0 overflow-hidden rounded-md border bg-gray-100",
                isError ? "border-red-300" : "border-avis-blue/20",
                compact ? "h-16 w-16" : "h-28 w-28",
              ].join(" ")}
              key={item.id}
            >
              <img
                alt="Photo en cours d'envoi"
                className="h-full w-full object-cover"
                src={item.previewUrl}
              />
              <div
                className={[
                  "absolute inset-0 flex flex-col items-center justify-center gap-1 text-center text-white",
                  isError ? "bg-red-950/65" : "bg-black/55",
                ].join(" ")}
              >
                {isError ? (
                  <AlertTriangle className="h-5 w-5" />
                ) : (
                  <LoaderCircle className="h-5 w-5 animate-spin" />
                )}
                <span className="px-1 text-[10px] font-semibold">{statusLabel}</span>
                {isError ? (
                  <button
                    className="rounded bg-white/95 px-2 py-1 text-[10px] font-semibold text-red-700"
                    type="button"
                    onClick={() => retryPhoto(item.id)}
                  >
                    Reessayer
                  </button>
                ) : null}
              </div>
              <button
                aria-label="Annuler cette photo"
                className={[
                  "absolute right-1 top-1 flex cursor-pointer items-center justify-center rounded-full bg-black/70 text-white",
                  compact ? "h-7 w-7" : "h-8 w-8",
                ].join(" ")}
                disabled={item.status === "cancelling"}
                type="button"
                onClick={() => cancelQueuedPhoto(item)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      {activeUploadCount > 0 ? (
        <p className="flex items-center gap-1.5 text-xs font-medium text-avis-blue">
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          {activeUploadCount} photo{activeUploadCount > 1 ? "s" : ""} en cours
          {canAddPhoto
            ? " d'envoi. Tu peux en ajouter une autre sans attendre."
            : " d'envoi en arriere-plan."}
        </p>
      ) : null}
    </div>
  );
}

function VehiclePartAutocomplete({
  compact = false,
  id,
  errorId,
  vehicleParts,
  value,
  onChange,
}: {
  compact?: boolean;
  id: string;
  errorId?: string;
  vehicleParts: VehiclePart[];
  value: string;
  onChange: (vehiclePartId: string) => void;
}) {
  const selectedPart = vehicleParts.find((vehiclePart) => vehiclePart.id === value);
  const [query, setQuery] = useState(selectedPart?.name ?? "");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setQuery(selectedPart?.name ?? "");
  }, [selectedPart?.name]);

  const filteredVehicleParts = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    const visibleVehicleParts = vehicleParts.filter((vehiclePart) => vehiclePart.code !== "UNKNOWN");

    if (!normalizedQuery) {
      return visibleVehicleParts.slice(0, 10);
    }

    return visibleVehicleParts
      .filter((vehiclePart) =>
        normalizeSearchText(`${vehiclePart.name} ${vehiclePart.code} ${vehiclePart.category ?? ""}`).includes(
          normalizedQuery,
        ),
      )
      .slice(0, 10);
  }, [query, vehicleParts]);
  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set(
          vehicleParts
            .map((vehiclePart) => vehiclePart.category)
            .filter((category): category is string => Boolean(category) && category !== "GENERAL"),
        ),
      ),
    [vehicleParts],
  );

  function selectVehiclePart(vehiclePart: VehiclePart) {
    onChange(vehiclePart.id);
    setQuery(vehiclePart.name);
    setIsOpen(false);
  }

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input
          aria-describedby={errorId}
          aria-invalid={Boolean(errorId)}
          autoComplete="off"
          className={`h-12 pl-9 text-base md:h-10 md:text-sm ${errorId ? "border-red-400" : ""}`}
          id={id}
          placeholder="Rechercher un élément…"
          value={query}
          onBlur={() => {
            window.setTimeout(() => {
              setIsOpen(false);
              setQuery(selectedPart?.name ?? "");
            }, 120);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
        />
      </div>

      {isOpen ? (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
          {filteredVehicleParts.length ? (
            filteredVehicleParts.map((vehiclePart) => (
              <button
                className={[
                  "flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-avis-blue-surface",
                  vehiclePart.id === value ? "bg-avis-blue-surface text-avis-blue-dark" : "text-gray-800",
                ].join(" ")}
                key={vehiclePart.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectVehiclePart(vehiclePart)}
              >
                <span className="font-medium">{vehiclePart.name}</span>
                {vehiclePart.category ? (
                  <span className="shrink-0 rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                    {vehiclePart.category.toLowerCase()}
                  </span>
                ) : null}
              </button>
            ))
          ) : (
            <div className="px-3 py-2 text-sm text-gray-500">Aucun element trouve</div>
          )}
        </div>
      ) : null}

      {availableCategories.length > 0 && !selectedPart ? (
        <div
          className={
            compact
              ? "mt-2 flex w-full min-w-0 flex-nowrap gap-1.5 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [touch-action:pan-x] [&::-webkit-scrollbar]:hidden"
              : "mt-2 flex flex-wrap gap-1.5"
          }
        >
          {availableCategories.map((category) => (
            <button
              className={[
                compact ? "shrink-0 whitespace-nowrap" : "",
                "rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-avis-blue-surface hover:text-avis-blue",
              ].join(" ")}
              key={category}
              type="button"
              onClick={() => {
                setQuery(category.toLowerCase());
                setIsOpen(true);
              }}
            >
              {category.toLowerCase()}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RetainedCheckbox({ checked, label, onChange }: { checked: boolean; label?: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-medium text-avis-blue">
      <input
        aria-label={label ? `À retenir — ${label}` : undefined}
        checked={checked}
        className="size-4 accent-avis-blue"
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      À retenir
    </label>
  );
}

function RecordedRepairs({
  isSimple,
  lines,
  repairTypes,
  vehicleParts,
}: {
  isSimple: boolean;
  lines: DraftRepairLine[];
  repairTypes: RepairType[];
  vehicleParts: VehiclePart[];
}) {
  if (!lines.length) {
    return <p className="text-sm text-gray-600">Aucun dégât signalé.</p>;
  }

  return (
    <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
      {lines.map((line) => {
        const repairType = repairTypes.find((type) => type.id === line.repairTypeId);
        const vehiclePart = vehicleParts.find((part) => part.id === line.vehiclePartId);
        const photoCount = line.photos.length;

        return (
          <li className="space-y-1 p-3" key={line.id}>
            {isSimple ? (
              <p className="text-sm font-semibold text-gray-950">{vehiclePart?.name ?? "Dégât"} · <span className="font-medium text-slate-600">{line.retained ? "Retenu" : "Non retenu"}</span></p>
            ) : (
              <>
                {vehiclePart ? <p className="text-sm text-gray-500">{vehiclePart.name}</p> : null}
                <p className="text-sm font-semibold text-gray-950">{repairType?.name ?? "Réparation"}</p>
              </>
            )}
            {line.comment.trim() ? <p className="text-sm text-gray-600">{line.comment}</p> : null}
            {photoCount > 0 ? <p className="text-xs text-gray-500">{photoCount} photo{photoCount > 1 ? "s" : ""}</p> : null}
            {line.partOrderRequired ? <PartOrderDraftBadge /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function PartOrderDraftBadge({ inline = false }: { inline?: boolean }) {
  return (
    <span className={`${inline ? "" : "mt-2"} inline-flex rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800`}>
      A commander
    </span>
  );
}

function ValidationRecap({
  children,
  city,
  isSimple,
  isSaving,
  licensePlate,
  licensePlateCountry,
  manufacturerName,
  notes,
  selectedAgencyName,
  onCancel,
  onConfirm,
}: {
  children: ReactNode;
  city: string;
  isSimple: boolean;
  isSaving: boolean;
  licensePlate: string;
  licensePlateCountry: string;
  manufacturerName: string;
  notes: string;
  selectedAgencyName: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-xl bg-white shadow-xl sm:mx-auto sm:max-w-2xl sm:rounded-lg">
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-gray-100 bg-white p-4">
          <div>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-md bg-avis-blue-surface text-avis-blue">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-semibold text-gray-950">Récapitulatif du contrôle</h2>
            <p className="mt-1 text-sm text-gray-500">
              {isSimple ? "Vérifie les dégâts retenus avant de terminer." : "Vérifie les informations avant de valider le contrôle."}
            </p>
          </div>
          <button
            aria-label="Fermer le recapitulatif"
            className="rounded-md p-2 text-gray-500 hover:bg-gray-100"
            type="button"
            onClick={onCancel}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <RecapLine
              label="Immatriculation"
              value={formatLicensePlate(
                normalizeLicensePlate(licensePlate),
                licensePlateCountry,
                licensePlate,
              )}
            />
            <RecapLine label="Constructeur" value={manufacturerName} />
            <RecapLine label="Agence" value={selectedAgencyName} />
            <RecapLine label="Ville" value={city} />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-950">Dégâts relevés</p>
            {children}
          </div>

          {!isSimple || notes.trim() ? (
            <div className="rounded-md bg-gray-50 p-3">
              <p className="text-xs font-medium uppercase text-gray-500">Observations</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{notes.trim() ? notes : "-"}</p>
            </div>
          ) : null}
        </div>

        <div className="sticky bottom-0 grid grid-cols-2 gap-2 border-t border-gray-100 bg-white p-4">
          <Button disabled={isSaving} type="button" variant="outline" onClick={onCancel}>
            Retour
          </Button>
          <Button disabled={isSaving} type="button" onClick={onConfirm}>
            <CheckCircle2 className="h-4 w-4" />
            {isSaving ? "Finalisation..." : "Confirmer la fin du contrôle"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function RecapLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-gray-100 bg-gray-50 p-3">
      <p className="text-xs font-medium uppercase text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-gray-950">{value || "-"}</p>
    </div>
  );
}

function duplicateVehicleCheckConflictFromError(error: unknown) {
  if (!error || typeof error !== "object" || !("response" in error)) {
    return null;
  }

  const data = (error as {
    response?: {
      data?: {
        code?: string;
        existingVehicleCheck?: DuplicateVehicleCheck;
      };
    };
  }).response?.data;

  return data?.code === "VEHICLE_CHECK_DUPLICATE"
    ? { existingVehicleCheck: data.existingVehicleCheck }
    : null;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatAgencyOption(agency: Agency) {
  return `${agency.city} - ${agency.name}`;
}

function getLastSelectedAgencyId() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage.getItem(lastSelectedAgencyStorageKey);
}

function setLastSelectedAgencyId(agencyId: string) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(lastSelectedAgencyStorageKey, agencyId);
}
