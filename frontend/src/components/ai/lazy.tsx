"use client";
import dynamic from "next/dynamic";

/** Loaded on first open so KaTeX and the chat UI stay out of the page bundle. */
export const LazyAskAiPanel = dynamic(() => import("./ask-ai-panel").then((m) => m.AskAiPanel), { ssr: false });
