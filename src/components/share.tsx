"use client";

import { useState } from "react";
import { whatsAppLink } from "@/lib/messages";
import { toWhatsAppNumber } from "@/lib/phone";
import { Dialog } from "./dialog";
import { WhatsAppIcon } from "./icons";
import { useRegister } from "./money";

/** Shows the message first, so it can be changed, then hands it to WhatsApp. Nothing is sent from here. */
export function ShareButton({
  message, name, phone, children = "WhatsApp", className = "button small", title = "Send on WhatsApp",
}: {
  message: string;
  name?: string;
  phone?: string | null;
  children?: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const { dialCode } = useRegister();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(message);
  const number = toWhatsAppNumber(phone, dialCode);
  return (
    <>
      <button type="button" className={className} onClick={() => { setText(message); setOpen(true); }}>
        <WhatsAppIcon size={18} />{children}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <div className="form">
          <div className="field">
            <label htmlFor="share-text">Message</label>
            <textarea id="share-text" className="input" rows={9} value={text} onChange={(event) => setText(event.target.value)} />
          </div>
          <div className="form-actions">
            <a className="button primary" href={whatsAppLink(number, text)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
              <WhatsAppIcon size={18} />Open WhatsApp
            </a>
            <span className="soft small">
              {number ? `Goes to ${name ?? "them"}, +${number}` : "WhatsApp will ask who to send it to."}
            </span>
          </div>
        </div>
      </Dialog>
    </>
  );
}
