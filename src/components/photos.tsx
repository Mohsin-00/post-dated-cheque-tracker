"use client";

import { removePhotoAction } from "@/app/actions/register";
import type { PhotoInfo } from "@/server/photos";
import { ActionButton } from "./form";
import { PhotoButton } from "./photo-editor";

export function PhotoPanel({ chequeId, photos, writable, isDemo }: { chequeId: string; photos: PhotoInfo[]; writable: boolean; isDemo: boolean }) {
  if (photos.length === 0 && !writable) return null;
  return (
    <section className="section">
      <div className="section-head">
        <h2>Photos</h2>
        {writable && photos.length > 0 && <PhotoButton chequeId={chequeId} isDemo={isDemo} />}
      </div>
      {photos.length === 0 ? (
        <div className="row" style={{ "--gap": "14px 20px" } as React.CSSProperties}>
          <PhotoButton chequeId={chequeId} isDemo={isDemo} />
          <p className="soft small" style={{ maxWidth: "46ch" }}>You black out the account number before it is saved. The original never leaves this device.</p>
        </div>
      ) : (
        <div className="photo-list">
          {photos.map((photo) => (
            <figure key={photo.id}>
              <a href={`/api/photos/${photo.id}`} target="_blank" rel="noopener noreferrer">
                {/* Served to signed-in people only, so the image optimiser cannot fetch it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/photos/${photo.id}`} width={photo.width} height={photo.height} alt={`${photo.side === "front" ? "Front" : "Back"} of the cheque, account number blacked out`} loading="lazy" />
              </a>
              <figcaption>
                {photo.side === "front" ? "Front" : "Back"}
                {writable && (
                  <ActionButton action={removePhotoAction} values={{ id: photo.id }} className="text-button" confirm={{ title: "Delete this photo?", text: "This cannot be undone.", yes: "Delete" }}>Delete</ActionButton>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
