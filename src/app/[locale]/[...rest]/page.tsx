import { notFound } from "next/navigation";

// Unknown URLs render [locale]/not-found.tsx
export default function CatchAll() {
  notFound();
}
