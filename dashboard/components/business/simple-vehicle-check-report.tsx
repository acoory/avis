"use client";

import { Camera } from "lucide-react";
import { useState } from "react";
import { PhotoCarousel, type PhotoCarouselItem } from "@/components/business/photo-carousel";
import { Badge } from "@/components/ui/badge";
import { cloudinaryOriginalUrl, cloudinaryThumbnailUrl } from "@/lib/damage-photo";
import type { VehicleCheck, VehicleCheckItem } from "@/types/business";

export function SimpleVehicleCheckReport({ vehicleCheck, printable = false }: { vehicleCheck: VehicleCheck; printable?: boolean }) {
  const [gallery, setGallery] = useState<{ item: VehicleCheckItem; index: number } | null>(null);
  const items = vehicleCheck.items ?? [];
  const retainedCount = items.filter((item) => item.selectedForSummary).length;
  const galleryPhotos: PhotoCarouselItem[] = (gallery?.item.photos ?? []).map((photo) => ({
    id: photo.publicId,
    label: gallery?.item.vehiclePart.name ?? "Dégât constaté",
    previewUrl: cloudinaryOriginalUrl(photo),
    thumbnailUrl: cloudinaryThumbnailUrl(photo, 200),
  }));

  return (
    <section aria-labelledby="simple-check-damage" className="rounded-lg border border-slate-200 bg-white">
      <header className="border-b border-slate-200 p-4">
        <h2 className="text-base font-semibold text-slate-950" id="simple-check-damage">Dégâts relevés</h2>
        <p className="mt-1 text-sm text-slate-600">
          {items.length ? `${retainedCount} dégât${retainedCount === 1 ? "" : "s"} retenu${retainedCount === 1 ? "" : "s"} sur ${items.length}` : "Aucun dégât relevé"}
        </p>
      </header>
      {items.length > 0 ? (
        <ul className="divide-y divide-slate-200">
          {items.map((item) => (
            <li className="space-y-3 p-4 print:break-inside-avoid" key={item.id}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-950">{item.vehiclePart.name}</p>
                <Badge variant={item.selectedForSummary ? "default" : "outline"}>{item.selectedForSummary ? "Retenu" : "Non retenu"}</Badge>
              </div>
              {item.comment ? <p className="whitespace-pre-wrap text-sm text-slate-700">{item.comment}</p> : null}
              {item.photos?.length ? (
                <div className="flex flex-wrap gap-2">
                  {item.photos.map((photo, index) => {
                    const label = `${item.vehiclePart.name}, photo ${index + 1}`;
                    const thumbnail = <img alt={printable ? label : ""} className="size-16 rounded-md object-cover" loading={printable ? "eager" : "lazy"} src={cloudinaryThumbnailUrl(photo, 200)} />;
                    return printable ? <span key={photo.publicId}>{thumbnail}</span> : (
                      <button
                        aria-label={label}
                        className="rounded-md border border-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-avis-blue"
                        key={photo.publicId}
                        type="button"
                        onClick={() => setGallery({ item, index })}
                      >
                        {thumbnail}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs text-slate-500"><Camera aria-hidden="true" className="size-4" />Sans photo</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {vehicleCheck.notes?.trim() ? (
        <div className="border-t border-slate-200 p-4 text-sm">
          <h3 className="font-semibold text-slate-950">Observations</h3>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{vehicleCheck.notes}</p>
        </div>
      ) : null}
      {gallery ? (
        <PhotoCarousel
          currentIndex={gallery.index}
          items={galleryPhotos}
          onClose={() => setGallery(null)}
          onIndexChange={(index) => setGallery({ ...gallery, index })}
        />
      ) : null}
    </section>
  );
}
