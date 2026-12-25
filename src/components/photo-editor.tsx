"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Dialog } from "./dialog";
import { Problem } from "./form";
import { CameraIcon, CloseIcon } from "./icons";
import { useToast } from "./toast";

/** Fractions of the picture, so the boxes fit whatever size it is shown at. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const LONGEST_SIDE = 1800;
const SMALLEST = 0.012;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function PhotoButton({ chequeId, isDemo }: { chequeId: string; isDemo: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button" onClick={() => setOpen(true)}><CameraIcon />Add a photo</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add a photo of the cheque" width={820}>
        <PhotoEditor chequeId={chequeId} isDemo={isDemo} onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/**
 * The picture is opened, covered and flattened here in the browser. Only the covered copy is sent,
 * so the account number never leaves the device.
 */
function PhotoEditor({ chequeId, isDemo, onDone }: { chequeId: string; isDemo: boolean; onDone: () => void }) {
  const [picture, setPicture] = useState<HTMLCanvasElement | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [side, setSide] = useState<"front" | "back">("front");
  const [nothingToHide, setNothingToHide] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const router = useRouter();
  const toast = useToast();

  async function openPicture(file: Blob | undefined | null) {
    if (!file) return;
    setError(undefined);
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      setPicture(canvas);
      setBoxes([]);
    } catch {
      setError("That file could not be opened as a photo. Try a JPG or PNG.");
    }
  }

  async function save() {
    if (!picture) return;
    setSaving(true);
    setError(undefined);
    const flat = document.createElement("canvas");
    flat.width = picture.width;
    flat.height = picture.height;
    const context = flat.getContext("2d")!;
    context.drawImage(picture, 0, 0);
    context.fillStyle = "#000";
    for (const box of boxes) {
      context.fillRect(Math.floor(box.x * flat.width), Math.floor(box.y * flat.height), Math.ceil(box.width * flat.width), Math.ceil(box.height * flat.height));
    }
    const image = await new Promise<Blob | null>((resolve) => flat.toBlob(resolve, "image/jpeg", 0.86));
    const form = new FormData();
    form.set("chequeId", chequeId);
    form.set("side", side);
    form.set("boxes", JSON.stringify(boxes));
    form.set("nothingToHide", String(nothingToHide));
    if (image) form.set("image", image, "cheque.jpg");
    try {
      const response = await fetch("/api/photos", { method: "POST", body: form });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error);
      toast("Photo saved, with the account number blacked out");
      onDone();
      router.refresh();
    } catch (problem) {
      setError((problem instanceof Error && problem.message) || "The photo could not be sent. Check your connection and try again.");
      setSaving(false);
    }
  }

  if (!picture) {
    return (
      <div className="form">
        <label className="drop">
          <CameraIcon size={30} />
          <strong>Take or choose a photo</strong>
          <span className="soft">It stays on this device until you have covered the account number.</span>
          <input className="visually-hidden" type="file" accept="image/*" onChange={(event) => openPicture(event.target.files?.[0])} />
        </label>
        {isDemo && (
          <p>
            No cheque at hand?{" "}
            <button type="button" className="text-button" onClick={async () => openPicture(await (await fetch("/sample-cheque.jpg")).blob())}>Use a sample photo</button>
          </p>
        )}
        {error && <Problem>{error}</Problem>}
      </div>
    );
  }

  const covered = boxes.length > 0 || nothingToHide;
  return (
    <div className="form">
      <p>Drag across the account number to black it out. Many banks print it twice, so check the middle and the bottom line.</p>
      <Canvas picture={picture} boxes={boxes} onChange={setBoxes} />
      <div className="form-actions">
        <button type="button" className="button small" onClick={() => setBoxes((list) => [...list, { x: 0.3, y: 0.42, width: 0.4, height: 0.1 }])}>Add a box</button>
        <button type="button" className="text-button" onClick={() => setPicture(null)}>Choose another photo</button>
      </div>
      <div className="row" style={{ "--gap": "14px 28px" } as React.CSSProperties}>
        <div className="choice" role="group" aria-label="Side of the cheque">
          <button type="button" aria-pressed={side === "front"} onClick={() => setSide("front")}>Front</button>
          <button type="button" aria-pressed={side === "back"} onClick={() => setSide("back")}>Back</button>
        </div>
        {/* These two keep their space when they are not needed. Otherwise the picture would jump while the first box is drawn. */}
        <label className="check" style={{ visibility: boxes.length > 0 ? "hidden" : undefined }}>
          <input type="checkbox" checked={nothingToHide} onChange={(event) => setNothingToHide(event.target.checked)} />
          <span>No account number can be seen in this photo</span>
        </label>
      </div>
      {error && <Problem>{error}</Problem>}
      <div className="form-actions">
        <button type="button" className="button primary" disabled={!covered || saving} aria-busy={saving} onClick={save}>{saving ? "Saving…" : "Save photo"}</button>
        <span className="soft small" style={{ visibility: covered ? "hidden" : undefined }}>Cover the account number first.</span>
      </div>
    </div>
  );
}

type Drag = { kind: "draw" | "move" | "resize"; index: number; startX: number; startY: number; from: Box };

function Canvas({ picture, boxes, onChange }: { picture: HTMLCanvasElement; boxes: Box[]; onChange: (boxes: Box[]) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const canvas = shown.current!;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext("2d")!.drawImage(picture, 0, 0);
  }, [picture]);

  const at = (event: PointerEvent) => {
    const area = frame.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - area.left) / area.width, 0, 1), y: clamp((event.clientY - area.top) / area.height, 0, 1) };
  };

  function begin(event: PointerEvent, kind: Drag["kind"], index: number) {
    event.preventDefault();
    event.stopPropagation();
    frame.current!.setPointerCapture(event.pointerId);
    const { x, y } = at(event);
    if (kind === "draw") {
      const box = { x, y, width: 0, height: 0 };
      drag.current = { kind, index: boxes.length, startX: x, startY: y, from: box };
      setSelected(boxes.length);
      onChange([...boxes, box]);
    } else {
      drag.current = { kind, index, startX: x, startY: y, from: boxes[index]! };
      setSelected(index);
    }
  }

  function move(event: PointerEvent) {
    const current = drag.current;
    if (!current) return;
    const { x, y } = at(event);
    const { from, startX, startY } = current;
    let next: Box;
    if (current.kind === "draw") next = { x: Math.min(x, startX), y: Math.min(y, startY), width: Math.abs(x - startX), height: Math.abs(y - startY) };
    else if (current.kind === "move") next = { ...from, x: clamp(from.x + x - startX, 0, 1 - from.width), y: clamp(from.y + y - startY, 0, 1 - from.height) };
    else next = { ...from, width: clamp(from.width + x - startX, SMALLEST, 1 - from.x), height: clamp(from.height + y - startY, SMALLEST, 1 - from.y) };
    onChange(boxes.map((box, index) => (index === current.index ? next : box)));
  }

  function end() {
    // A tap leaves a box too small to cover anything.
    if (drag.current?.kind === "draw") onChange(boxes.filter((box) => box.width >= SMALLEST && box.height >= SMALLEST));
    drag.current = null;
  }

  function nudge(event: KeyboardEvent, index: number) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (event.key === "Delete" || event.key === "Backspace") return onChange(boxes.filter((_, other) => other !== index));
    if (!step) return;
    event.preventDefault();
    const [dx, dy] = [step[0]! * 0.01, step[1]! * 0.01];
    onChange(boxes.map((box, other) => {
      if (other !== index) return box;
      if (event.shiftKey) return { ...box, width: clamp(box.width + dx, SMALLEST, 1 - box.x), height: clamp(box.height + dy, SMALLEST, 1 - box.y) };
      return { ...box, x: clamp(box.x + dx, 0, 1 - box.width), y: clamp(box.y + dy, 0, 1 - box.height) };
    }));
  }

  return (
    <div ref={frame} className="redact" onPointerDown={(event) => begin(event, "draw", -1)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <canvas ref={shown} role="img" aria-label="Your photo of the cheque" />
      {boxes.map((box, index) => (
        <div
          key={index} tabIndex={0} role="group" aria-label={`Black box ${index + 1}. Arrow keys move it, Shift and arrow keys change its size, Delete removes it.`}
          className={`cover-box ${selected === index ? "selected" : ""}`}
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }}
          onPointerDown={(event) => begin(event, "move", index)} onFocus={() => setSelected(index)} onKeyDown={(event) => nudge(event, index)}
        >
          {selected === index && box.width >= SMALLEST && (
            <>
              <button type="button" aria-label="Remove this box" onPointerDown={(event) => event.stopPropagation()} onClick={() => onChange(boxes.filter((_, other) => other !== index))}>
                <CloseIcon size={14} />
              </button>
              <span className="corner" onPointerDown={(event) => begin(event, "resize", index)} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
