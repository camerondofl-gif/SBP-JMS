import { useEffect, useState } from "react";

interface ToastMessage {
  id: number;
  text: string;
  type: "info" | "success" | "error";
}

let _emit: ((msg: Omit<ToastMessage, "id">) => void) | null = null;
let _counter = 0;

/** Call from anywhere to show a toast. */
export function toast(text: string, type: ToastMessage["type"] = "info") {
  _emit?.({ text, type });
}

/** Mount once at the app root or page level. */
export function ToastContainer() {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  useEffect(() => {
    _emit = (msg) => {
      const id = ++_counter;
      setMessages((prev) => [...prev, { ...msg, id }]);
      setTimeout(() => {
        setMessages((prev) => prev.filter((m) => m.id !== id));
      }, 4000);
    };
    return () => { _emit = null; };
  }, []);

  if (!messages.length) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        zIndex: 9999,
        pointerEvents: "none",
      }}
    >
      {messages.map((m) => (
        <div
          key={m.id}
          style={{
            background: m.type === "error" ? "#b91c1c" : m.type === "success" ? "#15803d" : "#1e293b",
            color: "#fff",
            padding: "10px 18px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 500,
            boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
            whiteSpace: "nowrap",
            animation: "toast-in 0.18s ease",
          }}
        >
          {m.text}
        </div>
      ))}
    </div>
  );
}
