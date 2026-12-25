"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

const ToastContext = createContext<(message: string) => void>(() => {});

export const useToast = () => useContext(ToastContext);

/** Short confirmations at the foot of the screen. Sits above the pages, so a message survives going to the next one. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<{ id: number; text: string }[]>([]);

  const show = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setMessages((list) => [...list.slice(-1), { id, text }]);
    // Longer messages stay longer.
    setTimeout(() => setMessages((list) => list.filter((message) => message.id !== id)), 2600 + text.length * 45);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {messages.map((message) => <div key={message.id} className="toast">{message.text}</div>)}
      </div>
    </ToastContext>
  );
}
