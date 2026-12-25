import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ReelToRead — Read more, scroll less",
  description:
    "Read a short story scene, answer a character's call, and share your theory to unlock what happens next.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
