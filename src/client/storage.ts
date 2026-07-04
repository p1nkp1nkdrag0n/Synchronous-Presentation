import type { Participant } from "../shared/types.js";

const KEY = "lan-presentation-identity-v1";
const COLORS = ["#0f766e", "#2563eb", "#db2777", "#ea580c", "#7c3aed", "#16a34a"];

export interface LocalIdentity {
  id: string;
  name: string;
  color: string;
}

export function loadIdentity(): LocalIdentity {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "null") as LocalIdentity | null;
    if (parsed?.id && parsed.name && parsed.color) {
      return parsed;
    }
  } catch {
    // Ignore corrupt local storage and create a fresh identity.
  }
  const identity = {
    id: createClientId(),
    name: `访客${Math.floor(Math.random() * 900 + 100)}`,
    color: COLORS[Math.floor(Math.random() * COLORS.length)]
  };
  saveIdentity(identity);
  return identity;
}

export function saveIdentity(identity: LocalIdentity): void {
  localStorage.setItem(KEY, JSON.stringify(identity));
}

export function participantFromIdentity(identity: LocalIdentity): Partial<Participant> {
  return {
    id: identity.id,
    name: identity.name,
    color: identity.color
  };
}

export const colorOptions = COLORS;

function createClientId(): string {
  try {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch {
    return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}
