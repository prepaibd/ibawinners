import { ImageResponse } from "next/og";

export const alt = "IBA Winners: IBA BBA & MBA admission test preparation";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#1d4ed8",
          color: "#ffffff",
        }}
      >
        <div style={{ fontSize: 104, fontWeight: 700 }}>IBA Winners</div>
        <div style={{ width: 160, height: 12, marginTop: 24, borderRadius: 6, background: "#f59e0b" }} />
        <div style={{ marginTop: 40, fontSize: 44 }}>IBA BBA & MBA admission test preparation</div>
        <div style={{ marginTop: 16, fontSize: 34, opacity: 0.85 }}>Real past papers with worked solutions</div>
      </div>
    ),
    size,
  );
}
