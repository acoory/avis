"use client";

import { Armchair, Car, CarFront, ChevronDown, ChevronRight, List, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { VehiclePart } from "@/types/business";

type VehicleView = "FRONT" | "LEFT" | "RIGHT" | "REAR";
type VehicleArea = "EXTERIOR" | "INTERIOR";
type WheelPosition = "FRONT_LEFT" | "FRONT_RIGHT" | "REAR_LEFT" | "REAR_RIGHT";

type Outline = {
  path: string;
  marker: [number, number];
};

type PartZone = Outline & { code: string };
type WheelZone = Outline & { position: WheelPosition };
type PartSummary = { damageCount: number; photoCount: number };

type VehicleExteriorSelectorProps = {
  damageByPart: Record<string, PartSummary>;
  maximumPhotosPerZone: number;
  vehicleParts: VehiclePart[];
  onSelect: (vehiclePart: VehiclePart) => void;
};

const areas = [
  { id: "EXTERIOR", label: "Extérieur", icon: Car },
  { id: "INTERIOR", label: "Intérieur", icon: Armchair },
] as const;

const views: Record<VehicleView, { label: string; image: string; zones: PartZone[]; wheels: WheelZone[] }> = {
  FRONT: {
    label: "Avant",
    image: "front",
    zones: [
      { code: "WINDSHIELD", path: "M231 38 Q320 27 408 38 L438 96 Q320 101 202 96 Z", marker: [320, 65] },
      { code: "HOOD", path: "M200 102 Q320 106 440 102 L459 128 Q422 132 397 150 H243 Q213 133 181 128 Z", marker: [320, 126] },
      { code: "FRONT_RIGHT_FENDER", path: "M192 106 L181 125 L165 138 L164 173 L157 174 Q155 134 175 119 Z", marker: [169, 124] },
      { code: "FRONT_LEFT_FENDER", path: "M448 106 L459 125 L475 138 L476 173 L483 174 Q485 134 465 119 Z", marker: [471, 124] },
      { code: "FRONT_RIGHT_HEADLIGHT", path: "M172 134 Q205 133 235 151 L229 158 Q189 164 169 155 Z", marker: [194, 148] },
      { code: "FRONT_LEFT_HEADLIGHT", path: "M468 134 Q435 133 405 151 L411 158 Q451 164 471 155 Z", marker: [446, 148] },
      { code: "FRONT_BUMPER", path: "M166 176 Q212 176 238 162 H402 Q428 176 474 176 L476 231 Q470 250 443 255 H197 Q170 250 164 231 Z", marker: [320, 220] },
    ],
    wheels: [
      { position: "FRONT_RIGHT", path: "M157 231 Q164 249 199 257 L196 281 Q194 292 186 292 H169 Q156 288 155 270 Z", marker: [175, 271] },
      { position: "FRONT_LEFT", path: "M483 231 Q476 249 441 257 L444 281 Q446 292 454 292 H471 Q484 288 485 270 Z", marker: [465, 271] },
    ],
  },
  LEFT: {
    label: "Côté gauche",
    image: "left",
    zones: [
      { code: "ROOF", path: "M270 72 Q320 49 474 57 L505 64 Q385 57 318 68 L273 80 Z", marker: [392, 61] },
      { code: "WINDSHIELD", path: "M190 119 Q222 98 267 76 L271 83 Q246 94 229 108 L219 117 Z", marker: [231, 98] },
      { code: "LEFT_MIRROR", path: "M230 112 Q235 100 250 103 L259 109 L257 120 L245 123 L243 132 L230 132 L227 127 Z", marker: [246, 116] },
      { code: "FRONT_LEFT_FENDER", path: "M90 146 Q127 132 208 122 Q211 148 210 187 L207 218 L201 217 C202 190 188 170 164 165 C139 160 115 172 106 194 L98 180 Q93 163 84 157 Z", marker: [174, 148] },
      { code: "FRONT_LEFT_DOOR", path: "M214 124 L225 123 L225 133 L246 135 L249 124 L357 120 Q351 157 350 201 L223 208 L212 216 Q216 175 214 124 Z", marker: [297, 159] },
      { code: "REAR_LEFT_DOOR", path: "M362 120 L481 116 Q478 139 473 154 Q443 166 432 200 L355 200 Q355 151 362 120 Z", marker: [414, 151] },
      { code: "REAR_LEFT_FENDER", path: "M487 112 Q516 108 523 94 L534 114 L531 119 Q544 135 586 139 Q597 158 593 176 L548 204 Q535 165 502 159 Q486 155 477 158 Z", marker: [539, 158] },
      { code: "FRONT_LEFT_SIDE_MOLDING", path: "M222 212 L350 204 L350 215 L222 220 Z", marker: [289, 212] },
      { code: "REAR_LEFT_SIDE_MOLDING", path: "M355 204 L418 204 L433 208 L428 215 H355 Z", marker: [392, 210] },
    ],
    wheels: [
      { position: "FRONT_LEFT", path: "M154 169 A46 46 0 1 1 154 261 A46 46 0 1 1 154 169 Z", marker: [154, 215] },
      { position: "REAR_LEFT", path: "M493 171 A45 45 0 1 1 493 261 A45 45 0 1 1 493 171 Z", marker: [493, 216] },
    ],
  },
  RIGHT: {
    label: "Côté droit",
    image: "right",
    zones: [
      { code: "ROOF", path: "M137 66 Q236 51 339 63 L371 74 L362 78 Q308 61 143 73 Z", marker: [251, 62] },
      { code: "WINDSHIELD", path: "M368 77 Q410 92 449 122 L423 119 L414 111 Q393 93 364 82 Z", marker: [415, 102] },
      { code: "RIGHT_MIRROR", path: "M389 108 Q398 102 408 111 L413 120 L411 135 L403 138 L393 132 L389 126 Z", marker: [401, 123] },
      { code: "REAR_RIGHT_FENDER", path: "M92 100 L162 112 Q162 130 169 153 Q136 143 112 157 Q86 171 82 198 L74 189 L49 178 L53 156 L51 138 L89 137 L80 118 Z", marker: [123, 132] },
      { code: "REAR_RIGHT_DOOR", path: "M167 116 L280 120 L286 194 Q228 193 195 206 Q189 176 173 156 Q166 139 167 116 Z", marker: [224, 150] },
      { code: "FRONT_RIGHT_DOOR", path: "M285 120 L386 126 L390 136 L402 142 L416 139 L417 127 L423 128 Q428 156 419 205 L291 194 Z", marker: [344, 157] },
      { code: "FRONT_RIGHT_FENDER", path: "M428 128 Q483 130 516 140 L532 156 L553 164 L550 180 L536 208 Q524 172 499 164 Q462 151 435 178 L425 199 Q431 153 428 128 Z", marker: [481, 149] },
      { code: "REAR_RIGHT_SIDE_MOLDING", path: "M199 209 Q231 194 286 199 V216 L199 217 Z", marker: [247, 208] },
      { code: "FRONT_RIGHT_SIDE_MOLDING", path: "M291 199 L419 208 L416 218 L291 216 Z", marker: [352, 209] },
    ],
    wheels: [
      { position: "REAR_RIGHT", path: "M137 171 A45 45 0 1 1 137 261 A45 45 0 1 1 137 171 Z", marker: [137, 216] },
      { position: "FRONT_RIGHT", path: "M484 173 A44 44 0 1 1 484 261 A44 44 0 1 1 484 173 Z", marker: [484, 217] },
    ],
  },
  REAR: {
    label: "Arrière",
    image: "rear",
    zones: [
      { code: "REAR_WINDOW", path: "M226 52 Q320 37 414 52 Q428 63 437 98 Q394 105 320 105 Q246 105 203 98 Q212 63 226 52 Z", marker: [320, 77] },
      { code: "TAILGATE", path: "M248 112 Q320 108 392 112 L386 124 Q404 144 429 146 Q429 177 419 196 Q320 203 219 196 Q212 179 212 146 Q236 142 252 124 Z", marker: [320, 154] },
      { code: "REAR_LEFT_FENDER", path: "M178 142 L205 142 Q205 174 216 197 L187 197 L171 210 L164 196 Q164 157 178 142 Z", marker: [186, 170] },
      { code: "REAR_RIGHT_FENDER", path: "M462 142 L435 142 Q435 174 424 197 L453 197 L469 210 L476 196 Q476 157 462 142 Z", marker: [454, 170] },
      { code: "REAR_LEFT_LIGHT", path: "M185 115 Q227 110 245 122 Q230 137 212 138 H179 Z", marker: [211, 125] },
      { code: "REAR_RIGHT_LIGHT", path: "M455 115 Q413 110 395 122 Q410 137 428 138 H461 Z", marker: [429, 125] },
      { code: "REAR_BUMPER", path: "M168 216 L189 203 Q320 207 451 203 L472 216 L469 249 L431 260 H209 L171 249 Z", marker: [320, 234] },
    ],
    wheels: [
      { position: "REAR_LEFT", path: "M166 252 L205 262 L210 287 Q204 297 192 298 H177 Q166 295 165 281 Z", marker: [186, 277] },
      { position: "REAR_RIGHT", path: "M474 252 L435 262 L430 287 Q436 297 448 298 H463 Q474 295 475 281 Z", marker: [454, 277] },
    ],
  },
};

const interiorZones: PartZone[] = [
  { code: "PASSENGER_SEAT", path: "M228 80 Q242 73 268 79 L279 82 Q300 60 326 76 Q340 82 336 113 Q331 133 318 143 Q294 152 273 143 H231 Q209 139 214 113 L218 91 Z", marker: [273, 112] },
  { code: "DRIVER_SEAT", path: "M229 182 Q246 175 273 181 Q306 170 327 182 Q341 194 336 225 Q330 247 314 250 Q287 253 274 243 H230 Q209 236 214 207 L218 192 Z", marker: [273, 216] },
  { code: "REAR_BENCH", path: "M370 83 Q384 73 413 78 L439 68 Q466 65 470 81 L471 237 Q462 253 441 249 L414 243 L367 244 Q355 238 358 215 L359 112 Q360 94 370 83 Z", marker: [407, 156] },
  { code: "LUGGAGE_COVER", path: "M477 80 H553 Q566 85 570 110 V213 Q568 238 553 246 H477 Z", marker: [528, 160] },
];

const wheelLabels: Record<WheelPosition, string> = {
  FRONT_LEFT: "Roue avant gauche",
  FRONT_RIGHT: "Roue avant droite",
  REAR_LEFT: "Roue arrière gauche",
  REAR_RIGHT: "Roue arrière droite",
};

const accessoryCodes = ["KEY", "CHARGING_CABLE", "WHEEL_COVER"];

function formatDamageCount(count: number) {
  return count === 1 ? "1 dégât" : `${count} dégâts`;
}

function getWheelPartCodes(position: WheelPosition) {
  return [`${position}_TIRE`, `${position}_RIM`];
}

export function VehicleExteriorSelector({
  damageByPart,
  maximumPhotosPerZone,
  vehicleParts,
  onSelect,
}: VehicleExteriorSelectorProps) {
  const [activeArea, setActiveArea] = useState<VehicleArea>("EXTERIOR");
  const [activeView, setActiveView] = useState<VehicleView>("LEFT");
  const [isListOpen, setIsListOpen] = useState(false);
  const [wheelToChoose, setWheelToChoose] = useState<WheelPosition | null>(null);
  const listId = useId();
  const partsByCode = new Map(vehicleParts.map((part) => [part.code, part]));
  const view = views[activeView];
  const isExterior = activeArea === "EXTERIOR";
  const zones = isExterior ? view.zones : interiorZones;
  const wheels = isExterior ? view.wheels : [];
  const extraPartCodes = isExterior
    ? wheels.flatMap((wheel) => getWheelPartCodes(wheel.position))
    : accessoryCodes;

  function getParts(codes: string[]) {
    return codes
      .map((code) => partsByCode.get(code))
      .filter((part): part is VehiclePart => part !== undefined);
  }

  const partsInView = getParts([...zones.map((zone) => zone.code), ...extraPartCodes]);
  const recordedParts = partsInView.filter((part) => damageByPart[part.id]?.damageCount);
  const otherParts = partsInView.filter((part) => !damageByPart[part.id]?.damageCount);
  const toggleClass = "flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md px-1 text-center text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-avis-blue";
  const activeToggleClass = "bg-white text-avis-blue shadow-sm";
  const inactiveToggleClass = "text-slate-600 hover:text-avis-blue";

  function renderPart(part: VehiclePart) {
    const summary = damageByPart[part.id];
    return (
      <PartListItem
        key={part.id}
        maximumPhotosPerZone={maximumPhotosPerZone}
        part={part}
        summary={summary}
        onSelect={onSelect}
      />
    );
  }

  return (
    <div className="@container/inspection rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 p-2.5 sm:p-3">
        <div aria-label="Zone du véhicule" className="grid w-full grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto sm:min-w-56" role="group">
          {areas.map(({ id, label, icon: Icon }) => (
            <button
              aria-pressed={activeArea === id}
              className={cn(toggleClass, activeArea === id ? activeToggleClass : inactiveToggleClass)}
              key={id}
              type="button"
              onClick={() => setActiveArea(id)}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </button>
          ))}
        </div>
        {isExterior ? (
          <div aria-label="Vue extérieure" className="grid w-full grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto sm:min-w-76" role="group">
            {(Object.keys(views) as VehicleView[]).map((id) => (
              <button
                aria-pressed={activeView === id}
                className={cn(toggleClass, activeView === id ? activeToggleClass : inactiveToggleClass)}
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
              >
                {views[id].label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid items-start gap-3 p-2.5 sm:p-3 @3xl/inspection:grid-cols-[minmax(0,1fr)_minmax(15rem,30%)]">
        <div className="min-w-0">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-linear-to-b from-white to-slate-50">
            <svg
              aria-label={isExterior ? `Véhicule, vue ${view.label.toLowerCase()}` : "Intérieur du véhicule"}
              className="block h-auto w-full"
              role="group"
              viewBox="0 0 640 320"
            >
              <image aria-hidden="true" height="320" href={`/vehicle-inspection/${isExterior ? view.image : "interior"}.png`} width="640" />
              {zones.map((zone) => {
                const part = partsByCode.get(zone.code);
                if (!part) return null;
                return (
                  <VehicleHotspot
                    damageCount={damageByPart[part.id]?.damageCount ?? 0}
                    key={zone.code}
                    label={part.name}
                    outline={zone}
                    onSelect={() => onSelect(part)}
                  />
                );
              })}
              {wheels.map((wheel) => {
                const parts = getParts(getWheelPartCodes(wheel.position));
                if (!parts.length) return null;
                const damageCount = parts.reduce(
                  (count, part) => count + (damageByPart[part.id]?.damageCount ?? 0),
                  0,
                );
                return (
                  <VehicleHotspot
                    damageCount={damageCount}
                    key={wheel.position}
                    label={wheelLabels[wheel.position]}
                    opensDialog={parts.length > 1}
                    outline={wheel}
                    onSelect={() => {
                      if (parts.length === 1) onSelect(parts[0]);
                      else setWheelToChoose(wheel.position);
                    }}
                  />
                );
              })}
            </svg>
          </div>
          <p className="mt-2 text-xs text-slate-600">Sélectionne une pièce sur le véhicule pour ajouter ou modifier un dégât.</p>
        </div>

        <div className="min-w-0 rounded-lg border border-slate-200 @3xl/inspection:max-h-[clamp(17rem,35cqw,27rem)] @3xl/inspection:overflow-y-auto @3xl/inspection:overscroll-contain">
          {recordedParts.length ? (
            <div>
              <h3 className="border-b border-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-900">Dégâts sur cette vue</h3>
              <ul className="divide-y divide-slate-100">{recordedParts.map(renderPart)}</ul>
            </div>
          ) : null}
          {otherParts.length ? (
            <div className={cn(recordedParts.length > 0 && "border-t border-slate-200")}>
              <button
                aria-controls={listId}
                aria-expanded={isListOpen}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-semibold text-avis-blue hover:bg-avis-blue/5 focus-visible:outline-2 focus-visible:outline-avis-blue @3xl/inspection:hidden"
                type="button"
                onClick={() => setIsListOpen((open) => !open)}
              >
                <span className="flex items-center gap-2"><List aria-hidden="true" className="size-4" />Choisir dans la liste</span>
                <ChevronDown aria-hidden="true" className={cn("size-4", isListOpen && "rotate-180")} />
              </button>
              <h3 className="hidden border-b border-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-900 @3xl/inspection:block">
                {recordedParts.length ? "Autres pièces de cette vue" : "Pièces de cette vue"}
              </h3>
              <ul className={cn("divide-y divide-slate-100 @3xl/inspection:block", !isListOpen && "hidden")} id={listId}>
                {otherParts.map(renderPart)}
              </ul>
            </div>
          ) : null}
          {!partsInView.length ? (
            <p className="px-3 py-2.5 text-sm text-slate-600">Aucune pièce disponible dans cette vue.</p>
          ) : null}
        </div>
      </div>

      {wheelToChoose ? (
        <WheelPartPicker
          maximumPhotosPerZone={maximumPhotosPerZone}
          parts={getParts(getWheelPartCodes(wheelToChoose))}
          summaries={damageByPart}
          title={wheelLabels[wheelToChoose]}
          onDismiss={() => setWheelToChoose(null)}
          onSelect={onSelect}
        />
      ) : null}
    </div>
  );
}

function VehicleHotspot({ damageCount, label, opensDialog, outline, onSelect }: {
  damageCount: number;
  label: string;
  opensDialog?: boolean;
  outline: Outline;
  onSelect: () => void;
}) {
  const [markerX, markerY] = outline.marker;
  const accessibleLabel = damageCount ? `${label}, ${formatDamageCount(damageCount)}` : label;

  return (
    <g
      aria-haspopup={opensDialog ? "dialog" : undefined}
      aria-label={accessibleLabel}
      className="group cursor-pointer outline-none"
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <title>{accessibleLabel}</title>
      <path
        className={cn(
          "transition-colors group-focus-visible:stroke-[3]",
          damageCount > 0
            ? "fill-avis-red/20 stroke-avis-red group-hover:fill-avis-red/35 group-focus-visible:fill-avis-red/35"
            : "fill-avis-blue/10 stroke-avis-blue/75 group-hover:fill-avis-blue/25 group-focus-visible:fill-avis-blue/25",
        )}
        d={outline.path}
        pointerEvents="fill"
        strokeLinejoin="round"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
      {damageCount > 0 ? (
        <g aria-hidden="true" pointerEvents="none">
          <circle className="fill-avis-red stroke-white" cx={markerX} cy={markerY} r="13" strokeWidth="2" />
          <text className="fill-white" dominantBaseline="central" fontSize="15" fontWeight="700" textAnchor="middle" x={markerX} y={markerY}>
            {damageCount}
          </text>
        </g>
      ) : null}
    </g>
  );
}

function PartListItem({ maximumPhotosPerZone, part, summary, onSelect }: {
  maximumPhotosPerZone: number;
  part: VehiclePart;
  summary?: PartSummary;
  onSelect: (part: VehiclePart) => void;
}) {
  return (
    <li>
      <button
        className={cn(
          "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm text-slate-900 hover:bg-avis-blue/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-avis-blue",
          summary && "bg-avis-red-surface/60",
        )}
        type="button"
        onClick={() => onSelect(part)}
      >
        <span className="flex min-w-0 items-start gap-2">
          {summary ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-avis-red" /> : null}
          <span className="min-w-0">
            <span className={cn("block", summary && "font-medium")}>{part.name}</span>
            {summary ? (
              <span className="block text-xs text-slate-600">
                {formatDamageCount(summary.damageCount)} · {summary.photoCount}/{maximumPhotosPerZone} photos
              </span>
            ) : null}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-avis-blue" />
      </button>
    </li>
  );
}

function WheelPartPicker({ maximumPhotosPerZone, parts, summaries, title, onDismiss, onSelect }: {
  maximumPhotosPerZone: number;
  parts: VehiclePart[];
  summaries: Record<string, PartSummary>;
  title: string;
  onDismiss: () => void;
  onSelect: (part: VehiclePart) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function dismiss() {
    dialogRef.current?.close();
    onDismiss();
  }

  return (
    <dialog
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto my-0 w-full max-w-none rounded-t-xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/40 sm:inset-y-0 sm:my-auto sm:max-w-sm sm:rounded-xl"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold" id={titleId}>{title}</h2>
          <button
            aria-label="Fermer le choix de la roue"
            className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-avis-blue"
            type="button"
            onClick={dismiss}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
          {parts.map((part) => (
            <PartListItem
              key={part.id}
              maximumPhotosPerZone={maximumPhotosPerZone}
              part={part}
              summary={summaries[part.id]}
              onSelect={(pickedPart) => {
                dismiss();
                onSelect(pickedPart);
              }}
            />
          ))}
        </ul>
      </div>
    </dialog>
  );
}
